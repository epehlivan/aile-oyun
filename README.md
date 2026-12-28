# Aile Oyun

Büyük ekranda (TV veya bilgisayar) ve cep telefonlarında ailecek oynanan canlı oyun merkezi.

- Canlı adres: https://epehlivan.github.io/aile-oyun/
- Altyapı: Vite, React, TypeScript, Tailwind CSS ve Supabase Realtime (Broadcast + Presence).
- Hızlı Bilgi Yarışması — 5 kategoride 120 Türkçe soru.
- Çiz ve Tahmin Et — 157 çizilecek Türkçe kelime.
- Kelime & Emoji Tahmin — 121 emoji bulmacası.
- Ajan Kim? — 6 kategoride 90 gizli kelime.
- Kelime Avı — 3 zorluk seviyesinde 542 beş harfli Türkçe kelime.
- Harf Çemberi — 26 harflik çemberde 3 sette 78 Türkçe soru.
- Veritabanı tablosu gerekmez; oyun durumu ana ekranda tutulur ve oyunculara anlık iletilir.

## Geliştirme

\`\`\`bash
npm ci
npm run dev
npm run build
\`\`\`

## Yayınlama

GitHub deposunda **Settings → Pages → Build and deployment → Source** ayarını **GitHub Actions** olarak seçin. \`main\` dalına yapılan her gönderim \`.github/workflows/deploy.yml\` ile otomatik yayınlanır.

## Yeni oyun ekleme

Oyunları \`src/games/registry.ts\` dosyasından yönetebilirsiniz. Ortak oda, lobi ve bağlantı sistemi tüm oyunlar için aynıdır.

## Notlar

Tarayıcıda kullanılan Supabase anahtarı herkese açık olacak şekilde tasarlanmış yayınlanabilir (publishable) anahtardır. Gizli veya \`service_role\` anahtarlarını asla ön yüze eklemeyin.
