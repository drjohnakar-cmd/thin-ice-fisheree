# Thin Ice Fisheree

Çok oyunculu buz balıkçılığı oyunu. Tek sayfa (`wwwroot/index.html`) ve tek sunucu (`railway/server.ts`, Bun).

## Parçalar
- **Sayfa** oyunun tamamıdır. İçindeki `shared:start` ile `shared:end` arası, sunucunun da okuduğu ortak kurallardır (türler, noktalar, etkinlikler, nadirlik, seviyeler).
- **Sunucu** oyuncuları birbirine bağlar, balıkları ve ağırlıklarını dağıtır, avları doğrular ve kariyerleri SQLite'ta tutar.

## Kariyer verisi
- Dosya: `careers.sqlite`, Railway'de `/data` biriminde (volume). **Bu birimi silme, bütün kariyerler ondadır.**
- Oyuncu kimliği cihazda duran rastgele bir anahtardır. Sunucu anahtarın kendisini değil özetini saklar.

## Yayın (Railway)
Railway'deki küçük başlatıcı bu deponun belirli bir commit'ini indirip çalıştırır. Güncellemek için commit'i gönder, başlatıcıdaki numarayı değiştir. Tek kopya çalışmalıdır.

## Yerelde dene
    THIN_ICE_BASE=file://$PWD/ THIN_ICE_DATA=. PORT=3000 bun railway/server.ts
Dockerfile ile başka bir yerde de çalışır; `/data` kalıcı bir birim olmalı.

## Efsane balıklar ve av kartları

- Her gölün bir efsanesi var. Bazı günlerde ortaya çıkar, ilk yakalayan alır ve göldeki herkese duyurulur.
- Her avın kartı `/c/<numara>` adresinde. Resmi sunucu `@napi-rs/canvas` ile çizer (`/c/<numara>.png`); çizim kodu `wwwroot/index.html` içindeki `art:start` bölümünde.
- Yazı tipleri `fonts/` içinde: Alfa Slab One ve VT323 (ikisi de SIL Open Font License).

## Yakındakilerle sohbet

- Mesaj yalnızca yaklaşık 100 yarda içindeki oyunculara gider; mesafeyi, hızı ve içerik kurallarını sunucu denetler. Mesajlar kaydedilmez.
- Kurallar `wwwroot/index.html` içindeki `cleanChat` işlevinde. Bir saat içinde üç farklı bağlantıdan susturulan oyuncunun sohbeti yarım saat kapanır.

## Turlar

- Online tur 5 dakika, ara 30 saniye (`DAY` ve `GAP`, `wwwroot/index.html`). Herkes için aynı saatle başlar.
- Son dakikada balıklar çift puan. Kupa için arkanda en az bir oyuncu bitirmeli: 2 kişide 1, 3 kişide 2, 4 ve üstünde 3 kupa.

## Paylaşım adresi

Kendi alan adını bağladıktan sonra Railway'de `THIN_ICE_PUBLIC_URL` değişkenini ayarla (örnek: `https://thinicefisheree.com`). Sunucu son üç av kartını o adresten çekip doğru karta gittiğini görmeden adresi kullanmaz; olmazsa linkler eski adreste kalır ve nedeni günlüğe yazılır. Kontrol 10 dakikada bir yinelenir.

## iPhone uygulaması için temel

- Uygulama aynı sayfayı içinde taşır; `<!--app-config-->` yerine `window.THIN_ICE_APP={base,store,rev,contact}` konur ve canlı sunucuya bağlanır.
- Sunucu, kendi sitesi dışında yalnızca `capacitor://localhost` adresini kabul eder.
- `PROTO` / `MINPROTO` (ortak kural bölümünde) kural sürümüdür; görünüm değişiklikleri bunu etkilemez. Yayından önce `bun run check` çalıştır.

### Rules version: rollout and rollback

The server accepts `MINPROTO` to `PROTO` of the page it serves. A client outside that range is refused before it sends its career key, so nothing is written. Too old: close 4001, "update the app". Newer than the server: close 4002, "back soon", and it recovers by itself. Clients and servers from before versions existed count as version 1. Checks: `node tests/version-gate.cjs` (setup at the top of the file).

1. Raise `PROTO`, keep `MINPROTO`. Deploy the server first, then release the app.
2. Raise `MINPROTO` (or set `THIN_ICE_MIN_PROTO`) only after the new app is widely installed.
3. To roll back, first undo a raised minimum, then redeploy the earlier commit. Installed apps newer than that commit wait and return when the server does; the solo season stays open. Web pages reload once into the older page.
4. The version check changes no tables and no career or catch ids, so a rollback needs no data change.

### Reports, blocks and review

Players can report a name or chat, and block anyone. Blocks belong to the career, not to the phone; the server passes no chat between the two. A block it has not confirmed yet is shown as "on this phone only so far". A report holds the reported name and only the lines the server really delivered to the reporter in the last 15 minutes. Chat is otherwise not written down.

| Variable | Effect | If not set |
| -- | -- | -- |
| `THIN_ICE_REVIEW_KEY` | At least 24 characters. Opens the review page at `/review` | The page does not exist; reports are stored and wait |
| `THIN_ICE_REPORT_HOOK` | https address told that a report is waiting, at most every 10 minutes, without names or text | No notice |
| `THIN_ICE_CONTACT` | Monitored address shown under How to play, in `/privacy` and on the support page `/support` | Nothing is shown, `/support` is not found |

The reviewer can replace a name, turn a player's chat off, or close the report. The first two can be undone. XP, catches and records are not touched. Settled reports are deleted after 90 days; the server checks at the start and every hour. Open reports stay until someone settles them. A notice that does not get through is tried again, and `/review` says so. **Draft, for John to decide:** who reviews, how fast (Apple expects a timely answer; 24 hours is the usual promise), and the 90 days.

Before going live: set all three variables, send a test report and open it. Three tables are added (`blocks`, `reports`, `holds`); existing ones do not change, and an earlier server version ignores them.

Tests: `node tests/safety.cjs`. Origins and catch pictures: `node tests/origins.cjs`. Every address the game talks to: `node tests/endpoints.cjs`.

### Deleting a career

`POST /api/delete` with `{key, id}`: the key proves the career, the id must be the one it opens. Everything of that career is deleted at once: profile, catches, species, junk, awards, blocks in both directions, limits, and reports about it. Reports it sent about others stay, without the sender. Boards are worked out again from what is left; nobody else's career, awards or catch numbers change. Devices that are online with it are told and disconnected.

Two things are remembered. `gone` holds a one-way fingerprint of each deleted key, so an old phone cannot bring the career back; it is not the public id and has no date or name. `marks` holds the highest catch number ever given out, so an old card link never leads to someone else's fish.

- **Rolling back** to a server from before this change: it ignores both tables. It could give out the highest deleted catch numbers again and let an old key start a new, empty career. Avoid it once careers have been deleted.
- **Restoring a backup** would bring deleted careers back and could give out old catch numbers again. Never open a restored copy directly. The proof of what happened since comes from two places:
  - **The export**, saved from time to time and once more right before the server is stopped. It holds only fingerprints and the highest catch number:
    `curl -s -X POST -H "x-review-key: $KEY" https://<server>/review/deletions > deletions.json`
  - **The host's log**, which lives apart from the store. The server writes a `store ...` line there at the start, with every deletion before it is confirmed, within a minute after catches, and `closed` when it stops.

  1. Stop the server, so that nothing is written any more. Save its log up to the last line as `log.txt`, and take the restored file away from the server.
  2. `bun railway/recover.ts old.sqlite deletions.json log.txt clean.sqlite` deletes those careers from a copy, carries the fingerprints and the highest number over, checks the result and only then writes `clean.sqlite`. Deletions newer than the export are taken from the log. If the two together do not match the newest log line, if there is no such line, or if the backup or export is newer than the log, it cannot tell what is current and writes nothing. The store lines have to be whole and in order, oldest first, and the newest one has to be a `closed` one with no other line at the same moment: after a crash nobody knows how many catch numbers went out since the last line. If the store the server used last still exists, start the server on it once more, stop it properly, and save export and log again. If that store is lost, the old careers cannot be reopened.
  3. Put `clean.sqlite` in place as `careers.sqlite`, without old `-wal` and `-shm` files, set `THIN_ICE_DELETIONS` to the two numbers the tool prints, start, and delete the restored original.

  The tool cannot know whether a newer log exists somewhere else: it prints the time of the newest line, which has to be the moment the server stopped. If neither the log nor the current store can be had, do not reopen the old careers.
  `THIN_ICE_DELETIONS` (`deletions:highest number`) makes the server refuse a store that knows of less. It protects against opening a raw old copy only as far as it was kept up to date.
- The privacy policy says that no backups of the volume are made. Before a backup or a schedule is turned on, change that sentence: the host keeps daily ones 6 days, weekly ones 27 and monthly ones 89.
- Card pictures may stay in other people's caches for up to an hour, card pages for five minutes. Copies that others saved or posted stay.

In the page: My career, Delete my career. The device forgets the key only after the server has confirmed; an unconfirmed attempt is never repeated by itself. A device that learns later that its career is gone removes the key too and starts no new career until the player asks.

Tests: `node tests/delete.cjs` (server), `node tests/delete-app.cjs` (app and web page).

### Privacy text

One source: the block between `privacy:start` and `privacy:end` in `wwwroot/index.html`. The app shows it without a connection (How to play, My career), the server serves the same words at `/privacy`. The address comes from `THIN_ICE_CONTACT`. As long as the draft line is in the text, it says so and stays out of search engines.

To do before publishing, each needs a decision or a check: how long the host keeps logs and backups, the legal name of the operator, whether an age statement is needed, the date, and the owner's approval. Then remove the draft line and the "to be checked" notes.

Before an upload, `node app/tools/check-release.mjs` compares the built page with the approved server, App Store link, address and commit. It also reads the privacy text: every section has to be there, with a real date and without a draft or open place, and its fingerprint has to be the approved one. The tool prints the fingerprint; write it down when the wording is approved and give it as `THIN_ICE_PRIVACY`. Test: `node tests/release.cjs`.

Tests: `node tests/privacy.cjs`. It also compares the promises with the code; if a table, a time limit or an outside service changes, it fails until the text is changed too.
