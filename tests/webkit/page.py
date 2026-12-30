# Opens a page in WebKitGTK at a phone's size, runs a script in it and prints what it returns. Used by tests/webkit.cjs.
import gi,sys,json;gi.require_version('Gtk','3.0');gi.require_version('WebKit2','4.1');from gi.repository import Gtk,WebKit2,GLib
url,w,h,js,shot=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),open(sys.argv[4]).read(),(sys.argv[5] if len(sys.argv)>5 else '')
pre="window.Capacitor={nativePromise:async()=>({state:'empty'})};window.__v=[];(()=>{const t=()=>{const e=document.getElementById('title'),h=document.querySelector('h1');if(e&&h){const s=document.getElementById('studio'),r=h.getBoundingClientRect(),q=s?s.getBoundingClientRect():{},l=[getComputedStyle(e).visibility,Math.round(r.top*10)/10,Math.round(r.width),q.width,q.height].join(' ');if(__v.at(-1)!==l)__v.push(l)}requestAnimationFrame(t)};requestAnimationFrame(t)})();"
m=WebKit2.UserContentManager();m.add_script(WebKit2.UserScript.new(pre,WebKit2.UserContentInjectedFrames.TOP_FRAME,WebKit2.UserScriptInjectionTime.START,None,None))
v=WebKit2.WebView.new_with_user_content_manager(m);win=Gtk.Window();win.set_default_size(w,h);win.add(v);win.show_all();win.resize(w,h)
def got(v,r):
    try:print(v.call_async_javascript_function_finish(r).to_string())
    except Exception as e:print('ERR',e)
    if shot:v.get_snapshot(WebKit2.SnapshotRegion.VISIBLE,0,None,lambda v,r:(v.get_snapshot_finish(r).write_to_png(shot),Gtk.main_quit()))
    else:Gtk.main_quit()
def go():v.call_async_javascript_function(js,-1,None,None,None,None,got);return False
v.connect('load-changed',lambda v,e:e==WebKit2.LoadEvent.FINISHED and GLib.timeout_add(900,go));v.load_uri(url);GLib.timeout_add(25000,Gtk.main_quit);Gtk.main()
