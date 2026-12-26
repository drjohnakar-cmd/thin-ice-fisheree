# Thin Ice Fisheree sunucusu

Tek bir ASP.NET Core 8 uygulaması. Oyunu yayınlar ve oyuncuları WebSocket ile birbirine bağlar. Veritabanı yok.

## Yerelde dene
    dotnet run
Konsolda yazan adresi iki tarayıcı penceresinde aç.

## Yayına al
Şunlardan biri yeterli:

- **IIS / Plesk:** `dotnet publish -c Release -o out`, sonra `out` klasörünü siteye kopyala. Sunucuda .NET 8 Hosting Bundle kurulu ve Windows'ta "WebSocket Protocol" özelliği açık olmalı.
- **Azure App Service:** .NET 8 uygulaması olarak yükle. Configuration > General settings altında Web sockets ve Always On açık olsun.
- **Docker (Render, Fly.io, Railway vb.):** Dockerfile hazır, port 8080.

## Bilmen gerekenler
- **Tek kopya çalıştır.** Oyuncular bellekte tutulur. İki sunucu kopyası açılırsa oyuncular birbirini göremez. IIS'te Maximum Worker Processes 1 olmalı.
- **HTTPS kullan.** X bağlantıları ve telefonlar için gerekli.
- nginx veya Cloudflare arkasındaysan WebSocket ve `Host` başlığı aynen iletilmeli. nginx için:
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
- Bir gölde 24 kişi dolunca aynı gölün ikinci kopyası kendiliğinden açılır. Toplam sınır 3000 oyuncu. İkisi de Program.cs'in başında.
- Uygulama yeniden başlarsa oyuncular kendiliğinden geri bağlanır.
- X önizleme kartı `wwwroot/card.jpg` dosyasından gelir ve alan adını kendisi bulur.

## Şu anki yayın (Railway)
Canlı sürüm Railway Functions üzerinde `railway/server.ts` ile çalışır. Railway'deki küçük başlatıcı, bu deponun belirli bir commit'ini indirip çalıştırır. Güncellemek için yeni commit'i gönderip başlatıcıdaki commit numarasını değiştir.
