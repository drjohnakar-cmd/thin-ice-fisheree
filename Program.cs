using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;

// Thin Ice Fisheree game server.
// Serves the game from wwwroot and relays player state over WebSockets.
// Everything lives in memory: no database, one process. Run a single instance.

const int Lakes = 5;
const int MaxPerRoom = 24;         // a full lake opens a second copy of itself
const int MaxPlayers = 3000;
const int MaxMessage = 4096;       // bytes per message from a player
const int TickMs = 125;            // 8 updates a second

var builder = WebApplication.CreateBuilder(args);
// Railway, Render and similar hosts say which port to listen on.
if (Environment.GetEnvironmentVariable("PORT") is { Length: > 0 } port) builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
builder.Logging.SetMinimumLevel(LogLevel.Warning);
builder.Services.AddResponseCompression(o => o.EnableForHttps = true);
var app = builder.Build();
var rooms = new List<Room>();
var gate = new object();
var total = 0;

app.UseResponseCompression();
app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20) });
// The page itself, with link-preview tags for X and other apps filled in for whatever domain this runs on.
var page = File.ReadAllText(Path.Combine(app.Environment.WebRootPath, "index.html"));
IResult Home(HttpContext c)
{
    var proto = c.Request.Headers["X-Forwarded-Proto"].ToString() == "https" ? "https" : c.Request.Scheme;
    var url = System.Net.WebUtility.HtmlEncode($"{proto}://{c.Request.Host}/");
    const string about = "Multiplayer ice fishing on Wisconsin lakes. Find open ice, pitch camp, and get home before it breaks.";
    var tags = $"""
        <meta name="description" content="{about}">
        <meta property="og:type" content="website"><meta property="og:url" content="{url}">
        <meta property="og:title" content="Thin Ice Fisheree"><meta property="og:description" content="{about}">
        <meta property="og:image" content="{url}card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
        <meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Thin Ice Fisheree">
        <meta name="twitter:description" content="{about}"><meta name="twitter:image" content="{url}card.jpg">
        """;
    c.Response.Headers.CacheControl = "no-cache";
    return Results.Content(page.Replace("</title>", "</title>\n" + tags), "text/html; charset=utf-8");
}
app.MapGet("/", Home);
app.MapGet("/index.html", Home);
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = c => c.Context.Response.Headers.CacheControl =
        c.File.Name.EndsWith(".html") ? "no-cache" : "public,max-age=86400"
});

app.MapGet("/health", () => "ok");
app.MapGet("/api/lakes", (HttpContext c) =>
{
    c.Response.Headers.CacheControl = "no-store";
    var counts = new int[Lakes];
    lock (gate) foreach (var r in rooms) counts[r.Lake] += r.Players.Count;
    return Results.Json(new { now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), lakes = counts });
});

app.Map("/ws", async (HttpContext ctx) =>
{
    if (!ctx.WebSockets.IsWebSocketRequest) { ctx.Response.StatusCode = 400; return; }
    // Browsers always send Origin. Only pages served from this host may connect.
    var origin = ctx.Request.Headers.Origin.ToString();
    if (!Uri.TryCreate(origin, UriKind.Absolute, out var o) ||
        !string.Equals(o.Authority, ctx.Request.Host.Value, StringComparison.OrdinalIgnoreCase))
    { ctx.Response.StatusCode = 403; return; }
    if (!int.TryParse(ctx.Request.Query["lake"], out var lake) || lake < 0 || lake >= Lakes)
    { ctx.Response.StatusCode = 400; return; }
    if (Interlocked.Increment(ref total) > MaxPlayers)
    { Interlocked.Decrement(ref total); ctx.Response.StatusCode = 503; return; }

    try
    {
        using var socket = await ctx.WebSockets.AcceptWebSocketAsync();
        var me = new Player(socket);
        Room room;
        lock (gate)
        {
            room = rooms.Where(r => r.Lake == lake && r.Players.Count < MaxPerRoom)
                        .OrderByDescending(r => r.Players.Count).FirstOrDefault() ?? NewRoom(lake);
            room.Join(me);
        }
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(app.Lifetime.ApplicationStopping);
        var sender = me.SendLoop(stop.Token);
        try { await Receive(me, room, stop.Token); }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException or IOException) { }
        finally
        {
            lock (gate) { room.Leave(me); if (room.Players.IsEmpty) rooms.Remove(room); }
            me.Out.Writer.TryComplete();
            stop.Cancel();
            try { await sender; } catch { /* connection is gone */ }
        }
    }
    finally { Interlocked.Decrement(ref total); }
});

_ = Task.Run(async () =>
{
    using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(TickMs));
    while (await timer.WaitForNextTickAsync(app.Lifetime.ApplicationStopping))
    {
        Room[] live;
        lock (gate) live = rooms.ToArray();
        foreach (var r in live)
        {
            try { r.Tick(); }
            catch (Exception e) { app.Logger.LogError(e, "Tick failed"); }
        }
    }
});

app.Run();

Room NewRoom(int lake) { var r = new Room(lake); rooms.Add(r); return r; }

static async Task Receive(Player me, Room room, CancellationToken stop)
{
    var buffer = new byte[MaxMessage];
    double allowance = 30; var last = Environment.TickCount64;
    while (me.Socket.State == WebSocketState.Open)
    {
        // A game client talks many times a second. Drop anyone silent for two minutes.
        using var idle = CancellationTokenSource.CreateLinkedTokenSource(stop);
        idle.CancelAfter(TimeSpan.FromMinutes(2));
        var size = 0; WebSocketReceiveResult part;
        do
        {
            if (size == buffer.Length) return;
            part = await me.Socket.ReceiveAsync(new ArraySegment<byte>(buffer, size, buffer.Length - size), idle.Token);
            if (part.MessageType != WebSocketMessageType.Text) return;
            size += part.Count;
        } while (!part.EndOfMessage);

        var now = Environment.TickCount64;
        allowance = Math.Min(30, allowance + (now - last) * 0.015); last = now;   // 15 a second, bursts of 30
        if (--allowance < 0) { if (allowance < -100) return; continue; }

        JsonObject? patch;
        try { patch = JsonNode.Parse(new ReadOnlySpan<byte>(buffer, 0, size), null, new JsonDocumentOptions { MaxDepth = 5 }) as JsonObject; }
        catch (JsonException) { return; }
        if (patch is null) continue;
        try { room.Apply(me, patch); }
        catch (ArgumentException) { return; }   // duplicate keys
    }
}

sealed class Player(WebSocket socket)
{
    public readonly string Id = Guid.NewGuid().ToString("N")[..10];
    public readonly WebSocket Socket = socket;
    public readonly Dictionary<string, string> State = new();
    public readonly Dictionary<string, string> Changed = new();
    public readonly Channel<string> Out = Channel.CreateBounded<string>(new BoundedChannelOptions(80) { SingleReader = true });

    // A player whose connection cannot keep up is cut off; the game reconnects by itself.
    public void Send(string text) { if (!Out.Writer.TryWrite(text)) Socket.Abort(); }

    public async Task SendLoop(CancellationToken stop)
    {
        await foreach (var text in Out.Reader.ReadAllAsync(stop))
            await Socket.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, stop);
    }
}

sealed class Room(int lake)
{
    static readonly HashSet<string> Keys = ["n", "c", "rd", "x", "l", "y", "f", "m", "w", "r", "hd", "lb", "cp", "sn", "tp", "oh", "bk", "ch", "v", "a", "pt", "lc", "rc"];
    readonly object _lock = new();
    public readonly int Lake = lake;
    public readonly ConcurrentDictionary<string, Player> Players = new();

    public void Join(Player p)
    {
        lock (_lock)
        {
            var sb = new StringBuilder($"{{\"t\":\"hi\",\"id\":\"{p.Id}\",\"now\":{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()},\"peers\":{{");
            sb.AppendJoin(',', Players.Values.Where(q => q.State.Count > 0).Select(q => $"\"{q.Id}\":{Json(q.State)}"));
            p.Send(sb.Append("}}").ToString());
            Players[p.Id] = p;
        }
    }

    public void Leave(Player p)
    {
        lock (_lock)
        {
            Players.TryRemove(p.Id, out _);
            foreach (var q in Players.Values) q.Send($"{{\"t\":\"bye\",\"id\":\"{p.Id}\"}}");
        }
    }

    public void Apply(Player p, JsonObject patch)
    {
        lock (_lock)
        {
            foreach (var (k, v) in patch)
            {
                if (!Keys.Contains(k)) continue;
                var text = v?.ToJsonString() ?? "null";
                var size = text.Length + p.State.Where(s => s.Key != k).Sum(s => s.Value.Length);
                if (size > MaxState) continue;
                p.State[k] = text;
                p.Changed[k] = text;
            }
        }
    }

    const int MaxState = 6144;

    public void Tick()
    {
        lock (_lock)
        {
            var moved = Players.Values.Where(p => p.Changed.Count > 0).Select(p => (p.Id, Text: $"\"{p.Id}\":{Json(p.Changed)}")).ToArray();
            if (moved.Length == 0) return;
            foreach (var p in Players.Values)
            {
                var rest = moved.Where(m => m.Id != p.Id).Select(m => m.Text).ToArray();
                if (rest.Length > 0) p.Send($"{{\"t\":\"up\",\"d\":{{{string.Join(',', rest)}}}}}");
            }
            foreach (var p in Players.Values) p.Changed.Clear();
        }
    }

    static string Json(Dictionary<string, string> d) => "{" + string.Join(',', d.Select(k => $"\"{k.Key}\":{k.Value}")) + "}";
}
