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

- Uygulama aynı sayfayı içinde taşır; `<!--app-config-->` yerine `window.THIN_ICE_APP={base,store}` konur ve canlı sunucuya bağlanır.
- Sunucu, kendi sitesi dışında yalnızca `capacitor://localhost` adresini kabul eder.
- `PROTO` / `MINPROTO` (ortak kural bölümünde) kural sürümüdür; görünüm değişiklikleri bunu etkilemez. Yayından önce `bun run check` çalıştır.

### Rules version: rollout and rollback

The server accepts `MINPROTO` to `PROTO` of the page it serves. A client outside that range is refused before it sends its career key, so nothing is written. Too old: close 4001, "update the app". Newer than the server: close 4002, "back soon", and it recovers by itself. Clients and servers from before versions existed count as version 1. Checks: `node tests/version-gate.cjs` (setup at the top of the file).

1. Raise `PROTO`, keep `MINPROTO`. Deploy the server first, then release the app.
2. Raise `MINPROTO` (or set `THIN_ICE_MIN_PROTO`) only after the new app is widely installed.
3. To roll back, first undo a raised minimum, then redeploy the earlier commit. Installed apps newer than that commit wait and return when the server does; the solo season stays open. Web pages reload once into the older page.
4. The version check changes no tables and no career or catch ids, so a rollback needs no data change.
