# Harita CRM — Güvenlik incelemesi

Yalnızca okuma ve raporlama; kod değiştirilmedi. Tarih: 2026-12-05.

## Tamamlanan aşamalar

- [x] A) Workspace (tenant) izolasyonu
- [x] B) Rol ve yetki
- [x] C) Kimlik doğrulama
- [x] D) Girdi ve dosyalar
- [x] E) Sırlar
- [x] F) Excel/CSV içe ve dışa aktarma
- [x] Özet

---

## A) Workspace (tenant) izolasyonu

### Genel durum (olumlu)

- `src/` altında veritabanına doğrudan erişen tek dosyalar `src/server/repo/**`, `src/server/db/**` ve `src/server/auth.ts`.
  Route, sayfa, server action ve servisler veritabanına yalnızca repo fonksiyonlarıyla ulaşıyor.
- Kiracılı repo fonksiyonlarının tamamı `TenantContext` alıyor ve `tenant_id` ile filtreliyor. `tests/izolasyon.test.ts`,
  `src/server/repo/` altındaki her modülün **her** dışa aktarılan fonksiyonu için "A, B'nin verisine erişemez" testi
  zorunlu kılıyor (yeni fonksiyon testsiz eklenirse kapsam testi kırılıyor). `sistem/` ve `baglam.ts` bunun dışında.
- Alt tablolarda bileşik yabancı anahtar `(tenant_id, lead_id) → leads(tenant_id, id)` var; başka kiracının kaydına
  olay / kuyruk / sohbet bağlanması veritabanı düzeyinde de reddediliyor (izolasyon testinde doğrulanıyor).
- 70 API route'unun 66'sı `apiBaglami()` ile oturum ve aktif çalışma alanını sunucuda belirliyor; çalışma alanı
  kimliği istemciden alınmıyor. Oturumsuz 4 route bilinçli olarak herkese açık: `auth/[...all]` (Better Auth),
  `abonelik/[belirtec]` (e-posta abonelikten çıkma, belirteçli), `saglik` (sağlık kontrolü), `webhook/sms/[anahtar]`
  ve `whatsapp/webhook/[kimlik]` (sağlayıcı webhook'ları; D aşamasında incelendi).
- Durum değiştiren route'ların hepsinde `ayniKaynakMi` (Origin denetimi, CSRF) var.
- Medya dosyası (`src/app/api/medya/[id]/route.ts`) `medyaDosyasi(ctx, id)` ile çalışma alanı denetimli; başka
  çalışma alanının medyası 404.

### Bulgular

**A1. Push aboneliği adresiyle başka kullanıcının aboneliğinin silinmesi**
- **Durum: Ertelendi: bu turun listesinde yok (Düşük; push uç adresi tahmin edilemez, yalnızca bildirim aboneliği silinir).**
- Dosya: `src/server/repo/sistem/bildirim.ts:107` (`pushAdresiniDevral`), çağıran `src/app/api/bildirim/abonelik/route.ts:39`
- Seviye: Düşük
- Senaryo: Başka bir kullanıcının (başka çalışma alanından da olabilir) push `endpoint` URL'sini bilen oturumlu
  kullanıcı bu adresle POST atarsa, o kullanıcının o cihazdaki bildirim aboneliği silinir (kiracı filtresi yok).
- Neden düşük: endpoint push sunucusunun verdiği tahmin edilemez uzun bir URL; ancak ortak cihaz ya da sızan log
  yoluyla öğrenilebilir. Etki yalnızca bildirimin kesilmesi (veri okunmuyor).
- Öneri: Devralmayı yalnızca istek, aboneliğin `p256dh`/`auth` anahtarlarını da birebir aynı gönderdiğinde yapın
  (yalnızca tarayıcının bildiği değerler), ya da silmeyi aynı tenant ile sınırlayıp diğerlerini işçinin 404/410
  temizliğine bırakın.

**A2. Çöp kutusundaki kayda WhatsApp kimliği (BSUID) ile eşleşme**
- **Durum: Ertelendi: bu turun listesinde yok (yalnızca not; sohbetin gelen kutusunda görünmesi bilinçli karar).**
- Dosya: `src/server/repo/whatsapp-kisileri.ts:140` (`bsuidIleBul`), `src/server/servisler/whatsapp-webhook.ts:276`
- Seviye: Düşük (izolasyon değil, veri yaşam döngüsü)
- Senaryo: Kiracı içi; çöpe taşınan kişiye gelen mesaj aynı kayda bağlanır. Başka kiracıya sızma yok.
- Öneri: Bilinçli davranış olarak belgelendi; değişiklik gerekmez. Yalnızca not.

### Doğrulanmadı

- Yok. (Route'lardan çağrılan kiracısız sistem fonksiyonları: `pushAdresiniDevral` (A1) ve `isciSonNabiz`; ikincisi
  yalnızca işçinin son nabız zamanını döndürüyor, kiracı verisi içermiyor.)

---

## B) Rol ve yetki

### Genel durum (olumlu)

Rol kontrolü sunucuda, çoğunlukla repo katmanında (`yoneticiOlmali(ctx)`), bir kısmında ek olarak route'ta yapılıyor.
Arayüzde gizleme ayrıca var ama tek savunma değil. İstenen işlemler:

| İşlem | Sunucu kontrolü |
|---|---|
| Çalışma alanı ayarları | `calismaAlaniGuncelle` (repo) |
| İleti ayarları, İYS kontrolü, düşük kalite saat sınırı | `iletiAyarlariGuncelle`, `iysKontroluDegistir`, `dusukKaliteSaatSiniriDegistir` (repo) |
| E-posta/SMS sağlayıcıları | route + `saglayiciKaydet` / `saglayiciSil` (repo) |
| Meta (WhatsApp API) bağlantısı | route + `baglantiEkle/Guncelle/Sil`, `testModuAyarla` vb. (repo) ve `servisler/whatsapp-api.ts` |
| Üye davet / iptal / çıkarma | `davetOlustur`, `davetIptal`, `uyeCikar` (repo) |
| Kalite onayı (WhatsApp kampanyası) | `kampanyaBaslat` (WhatsApp kanalında yönetici), `kampanyayiDevamEttir` |
| Toplu silme, çöp kutusu, KVKK silme | route + `cop-kutusu.ts` repo fonksiyonlarının hepsi |
| İçe aktarma geri alma | route + `iceAktarmaGeriAl`, `iceAktarmaGeriAlmaEtkisi` (repo) |
| Mükerrer birleştirme, toplu işlem | route + repo |
| Dışa aktarma, denetim kayıtları | yalnızca route (B2) |
| Sohbet silme | `sohbetiSil` (servis) + `sohbetSil` (repo) |

Not olaylarını yalnızca yazan kullanıcı düzenleyip silebiliyor (`src/server/repo/olaylar.ts:74-75`).
"Kota" için çalışma alanı içinden değiştirilebilen bir ayar bulunamadı; kota sunucu komutuyla (`scripts/kota.ts`)
ayarlanıyor.

### Bulgular

**B1. Üye, kayıtları tek tek çöp kutusuna taşıyabiliyor (toplu silme yalnızca yöneticide)**
- **Durum: Düzeltildi (aşama 2): tek kayıt silme repo ve API'de yalnızca yönetici; arayüzde üyeye silme bölümü görünmüyor.**
- Dosya: `src/app/api/kayitlar/[id]/route.ts:123` (DELETE), `src/server/repo/kayitlar.ts` `kayitSil`
- Seviye: Orta
- Senaryo: Kötü niyetli bir üye kayıt kimliklerini döngüyle DELETE ederek tüm kayıtları çöpe taşır; çöp kutusunu
  yalnızca yönetici görebildiği için fark edilmezse 30 gün sonra günlük bakım hepsini kalıcı siler.
- Öneri: Tek kayıt silmeyi de yöneticiye sınırlayın (ya da üyenin yalnızca kendi eklediği kayıtları silmesine izin
  verin); en azından üye silmelerinde yöneticiye bildirim / panelde "son silinenler" uyarısı gösterin.

**B2. Bazı yönetici okumaları yalnızca route katmanında korunuyor**
- **Durum: Ertelendi: bu turun listesinde yok (route kontrolü çalışıyor; repo katmanına taşınması sonraki tur).**
- Dosya: `src/app/api/kayitlar/disa-aktar/route.ts` (rol kontrolü route'ta; repo `disaAktarilacakKayitlar` kontrol
  etmiyor), `src/app/api/denetim/route.ts` (repo `denetimKayitlariListele` kontrol etmiyor)
- Seviye: Düşük (bugün açık yok; savunma derinliği)
- Senaryo: İleride bu repo fonksiyonları bir sayfa ya da yeni route'tan rol kontrolü unutularak çağrılırsa üye tüm
  kayıtları dışa aktarabilir / denetim kayıtlarını okuyabilir.
- Öneri: Rol kontrolünü diğer yönetici işlemlerindeki gibi repo fonksiyonunun içine taşıyın.

**B3. İçe aktarma geçmişi üyeye de görünüyor**
- **Durum: Ertelendi: bu turun listesinde yok (geçmiş yalnızca okuma; geri alma zaten yalnızca yönetici).**
- Dosya: `src/app/(app)/kayitlar/ice-aktar/page.tsx:14`
- Seviye: Düşük (bilgi)
- Senaryo: Üye, aynı çalışma alanındaki diğer kullanıcıların içe aktardığı dosya adlarını ve sayıları görür
  (geri alma düğmesi ve API'si yöneticiye kapalı).
- Öneri: İstenmiyorsa listeyi yöneticiye ya da kullanıcının kendi içe aktarmalarına sınırlayın.

### Doğrulanmadı (B)

- E-posta / SMS kampanyalarını üye başlatabiliyor (`kampanyaBaslat` yalnızca WhatsApp'ta yönetici istiyor). Bunun
  ürün kararı mı yoksa eksik mi olduğu koddan anlaşılamadı.

---

## C) Kimlik doğrulama

### Genel durum (olumlu)

- Better Auth, e-posta + şifre; en az 10 karakter şifre (`src/server/auth.ts:12-15`).
- Oturum çerezleri httpOnly ve Secure (`useSecureCookies`; yalnızca `AUTH_INSECURE_COOKIES=true` ile kapanır).
- Kaba kuvvet koruması (`src/server/giris-siniri.ts`): giriş için IP başına dakikada 10 / saatte 50, e-posta başına
  15 dakikada 5; kayıt için IP başına saatte 5, e-posta başına saatte 3. Better Auth'un kendi sınırına ek.
- Canlı ortam örneği `KAYIT_KIPI=davetle` (`.env.production.example:26`): yalnızca ilk yönetici ve geçerli daveti olan
  e-postalar kayıt olabiliyor.
- Davet kabulü hem davet belirtecini hem oturumdaki e-postanın davet e-postasıyla aynı olmasını istiyor
  (`src/server/repo/sistem/uyelik.ts:112-131`); belirteç tek kullanımlık ve süreli.
- Çıkış (`src/app/eylemler/oturum.ts:16-25`) `auth.api.signOut` çağırıyor: oturum veritabanından silinir, çerez
  temizlenir; aktif çalışma alanı çerezi ve bu cihazın push aboneliği de siliniyor.
- Giriş formu şifreyi hiçbir koşulda URL'e yazmıyor (`method="post"`, hidrasyona kadar pasif düğme).
- Çalışma alanından çıkarılan üye açık oturumuyla da hemen yetkisini kaybediyor: `src/server/oturum.ts:24-33`
  üyelikleri her istekte veritabanından okuyor.
- Canlıda uygulama yalnızca `127.0.0.1:3000`'de, önünde Caddy var (`deploy/Caddyfile:27`); `X-Forwarded-For`'u Caddy
  yazıyor. C4'teki IP atlatma yalnızca bu kurulumun dışında geçerli.

### Bulgular

**C1. Davetli e-postayla, belirteç olmadan ve e-posta doğrulaması olmadan hesap açılabiliyor (hesap önceden ele geçirme / engelleme)**
- **Durum: Düzeltildi (aşama 1): kayıt yalnızca geçerli davet belirteci ve davetteki e-postanın aynısıyla; kayıtla davet kabul edilir, bağlantı ikinci kez kullanılamaz.**
- Dosya: `src/server/repo/sistem/uyelik.ts:83-89` (`kayitIzni` yalnızca e-postaya geçerli davet var mı diye bakıyor),
  `src/server/auth.ts:12-15` (`requireEmailVerification` yok)
- Seviye: Orta
- Senaryo: Bir çalışanın davet edildiğini bilen saldırgan, belirteç olmadan o e-postayla kendi şifresiyle kayıt olur;
  gerçek çalışan artık aynı e-postayla kayıt olamaz (şifre sıfırlama da yok, bkz. C2), daveti kabul edemez ve
  yönetici fark etmeden saldırganın hesabına bir gün davet bağlantısı iletilirse saldırgan çalışma alanına girer.
- Öneri: Davetle kayıtta e-postanın yanında davet belirtecini de zorunlu tutun (kayıt yalnızca `/davet/[token]`
  sayfasından ve belirteç doğrulanarak yapılsın) ya da e-posta doğrulamasını açın.

**C2. Şifre sıfırlama akışı yok**
- **Durum: Düzeltildi (aşama 3): e-posta yerine yönetici geçici şifre tanımlar (oturumlar kapanır, ilk girişte yeni şifre zorunlu); herkes kendi şifresini Ayarlar > Ekip ve roller'den değiştirebilir.**
- Dosya: `src/server/auth.ts` (`sendResetPassword` tanımlı değil); arayüzde "şifremi unuttum" yok
- Seviye: Düşük (doğrudan açık değil; kurtarma ve C1'in etkisini büyütüyor)
- Senaryo: Şifresini unutan ya da hesabı C1 ile işgal edilen kullanıcı hesabını geri alamaz; yönetici sunucuda elle
  müdahale etmek zorunda kalır.
- Öneri: E-postayla, kısa süreli ve tek kullanımlık belirteçle şifre sıfırlama ekleyin; sıfırlamada diğer oturumları
  kapatın (`revokeSessionsOnPasswordReset`).

**C3. `KAYIT_KIPI` varsayılanı "açık"**
- **Durum: Düzeltildi (aşama 1): KAYIT_KIPI tanımsızsa canlıda davetle; hazırlık denetimi canlıda açık kipte uyarır.**
- Dosya: `src/server/repo/sistem/uyelik.ts:69-70`
- Seviye: Düşük (yapılandırma riski)
- Senaryo: Canlı sunucuda `KAYIT_KIPI` unutulursa internetteki herkes kayıt olup kendi çalışma alanını açar
  (Places kotası ve sunucu kaynakları kullanılır; başka çalışma alanına erişim yok).
  Ayrıca `davetle` kipinde hiç kullanıcı yokken `ILK_YONETICI_EPOSTASI`'nı bilen biri kurulumdan önce ilk yönetici
  olarak kayıt olabilir (kurulum anı yarışı).
- Öneri: `NODE_ENV=production` iken varsayılanı `davetle` yapın ya da `scripts/hazirlik-kontrolleri.ts`'e
  `KAYIT_KIPI=davetle` denetimi ekleyin (bugün yalnızca `BETTER_AUTH_SECRET` denetleniyor).

**C4. Giriş sınırı e-posta başına: başkasının hesabını geçici kilitleme; IP, ters vekile bağlı**
- **Durum: Ertelendi: bu turun listesinde yok (IP doğruluğu ters vekil ayarına bağlı; deploy tarafında ele alınmalı).**
- Dosya: `src/server/giris-siniri.ts:15-27, 51-59`
- Seviye: Düşük
- Senaryo: Saldırgan bir kullanıcının e-postasıyla 15 dakikada 5 yanlış giriş yaparak onun girişini sürekli engeller.
  Uygulama Caddy olmadan doğrudan açılırsa `X-Forwarded-For` istemciden geldiği için IP sınırı atlatılabilir
  (e-posta sınırı yine çalışır).
- Öneri: E-posta sayacını IP + e-posta çiftine bağlamayı ya da kilitlenmede artan bekleme süresi uygulamayı
  değerlendirin; 3000 portunun yalnızca localhost'ta dinlediğini kurulum denetimine ekleyin. Sayaçlar bellekte
  olduğundan yeniden başlatmada sıfırlanıyor (tek süreç için kabul edilebilir).

**C5. Oturum süresi açıkça ayarlanmamış**
- **Durum: Düzeltildi (aşama 4): süre (7 gün, günde bir uzar) auth.ts'de açıkça yazıldı; çerez httpOnly / SameSite=Lax / Secure testle doğrulandı.**
- Dosya: `src/server/auth.ts` (`session` ayarı yok)
- Seviye: Düşük (bilgi)
- Senaryo: Better Auth varsayılanları kullanılıyor (7 gün, her gün kayan yenileme); paylaşılan bilgisayarda çıkış
  yapılmazsa oturum uzun süre açık kalır.
- Öneri: `session.expiresIn` / `updateAge` değerlerini ürün kararına göre açıkça yazın; yöneticinin bir üyenin tüm
  oturumlarını kapatabilmesi (üye çıkarıldığında) değerlendirilebilir.

### Doğrulanmadı (C)

- Better Auth 1.7.x varsayılanları (oturum süresi, kendi hız sınırı) belgelerden doğrulanmadı; koddaki yorumlara
  dayanıyor.
  → Aşama 4'te kontrol edildi (oturum ve çerez): `node_modules/better-auth` kaynağında varsayılan 7 gün / 1 gün,
  çerez httpOnly + SameSite=Lax; değerler artık `auth.ts`'de açık ve `tests/oturum-ve-baglanti.test.ts` doğruluyor.
  Better Auth'un kendi hız sınırı yine doğrulanmadı.

---

## D) Girdi ve dosyalar

### Genel durum (olumlu)

- **Dosya yükleme** (içe aktarma, sohbet medyası, kampanya görseli): gövde akış halinde sayaçla okunuyor
  (`govdeOku`, Content-Length'e güvenilmiyor), üst sınır aşılınca 413. Dosyalar diske kullanıcı adıyla değil
  `<tenant>/<yyyy-mm>/<uuid>` yoluyla yazılıyor (`src/server/servisler/medya-dosyalari.ts:28-31`); tam yol klasör
  dışına çıkarsa reddediliyor (`medyaTamYolu`, aynı dosya :20-25). Kullanıcının dosya adı yalnızca indirmede
  `Content-Disposition`'da ASCII'ye indirgenip + RFC 5987 kodlanarak kullanılıyor. Path traversal yolu bulunamadı.
- **Kampanya görseli** türü uzantıdan değil dosya imzasından (magic bytes) belirleniyor
  (`src/server/servisler/kampanya-gorseli.ts:49-56`), 5 MB sınırı var.
- **Excel içe aktarma**: yalnızca `csv/txt/xlsx`; XLSX açılmadan önce zip bombası denetimi (açılmış boyut ve dosya
  sayısı sınırı, `zipDenetle`) yapılıyor (`src/server/servisler/ice-aktarma.ts:86-100`).
- **Medya sunumu** (`src/app/api/medya/[id]/route.ts`): MIME kayıttaki beyaz listeden, `nosniff`,
  `Content-Security-Policy: default-src 'none'; sandbox`, görsel dışı her şey `attachment`. Yüklenen HTML/SVG
  tarayıcıda betik çalıştıramaz.
- **XSS**: kodda `dangerouslySetInnerHTML`, `innerHTML`, `eval` / `new Function` yok; mesaj içerikleri React ile metin
  olarak basılıyor.
- **CSV dışa aktarma**: Excel formül enjeksiyonuna karşı `= + - @ \t \r` ile başlayan hücreler kaçırılıyor
  (`src/app/api/kayitlar/disa-aktar/route.ts:34-37`, `src/server/servisler/google-kisiler.ts:165`).
- **WhatsApp webhook imzası**: `X-Hub-Signature-256` HMAC-SHA256(App Secret, ham gövde) sabit zamanlı karşılaştırmayla
  doğrulanıyor; App Secret yoksa ya da imza yanlışsa 401 ve gövde işlenmiyor
  (`src/server/servisler/whatsapp-webhook.ts:93-98, 183`). Bilinmeyen webhook kimliğinde gövde hiç okunmuyor; verify
  token da sabit zamanlı karşılaştırılıyor; gövde 1 MB ile sınırlı.
- **Ham SQL**: `sql.raw` ve `$client.prepare/exec` uygulama kodunda yok (yalnızca migration çalıştırıcısında sabit
  metinlerle). `sql\`...\`` şablonlarındaki değerler parametre olarak bağlanıyor; LIKE desenleri `likeKacir` ile
  kaçırılıyor.

### Bulgular

**D1. SMS webhook'u yalnızca URL'deki gizli anahtarla korunuyor, istek imzası yok**
- **Durum: Ertelendi: bu turun listesinde yok (SMS sağlayıcısının imza / IP desteği belirlenmeden yapılamaz).**
- Dosya: `src/app/api/webhook/sms/[anahtar]/route.ts` (kodda da "DOĞRULANMADI" notu var)
- Seviye: Düşük
- Senaryo: Webhook adresini (ör. sunucu / vekil loglarından ya da ekran görüntüsünden) öğrenen biri istediği
  numaralar için "RET" SMS'i taklit eder; bu numaralar engel listesine girer ve kampanya alamaz (yalnızca gönderimi
  durdurur, veri okumaz).
- Öneri: Sağlayıcı imza ya da IP aralığı sunuyorsa doğrulayın; anahtarı yenileme (döndürme) seçeneği ekleyin;
  erişim loglarında yol parametresini maskeleyin.

**D2. Uygulama sayfalarında içerik güvenlik politikası (CSP) yok**
- **Durum: Ertelendi: bu turda yapılmayacak (karar). Nonce tabanlı CSP, önce Report-Only ile ayrı bir turda.**
- Dosya: `next.config.ts:25-36` (CSP yalnızca `/sw.js` için), `deploy/Caddyfile:19-25` (HSTS, nosniff,
  X-Frame-Options var; CSP yok)
- Seviye: Düşük (bugün bilinen XSS yok; savunma derinliği)
- Senaryo: İleride bir XSS hatası çıkarsa (ör. bir kütüphane ya da yeni bir `href`), tarayıcıda dış betik
  yüklenmesini ya da veri sızdırmayı engelleyen ikinci bir katman olmaz.
- Öneri: Nonce tabanlı bir CSP ekleyin (`script-src 'self' 'nonce-…'`, `object-src 'none'`, `base-uri 'none'`,
  `frame-ancestors 'none'`); önce `Report-Only` ile deneyin.

### Doğrulanmadı (D)

- `src/app/(app)/kayitlar/detay-paneli.tsx:492`: `href={yer.webSitesi}` Google Places'ten gelen web sitesi adresi;
  `javascript:` şemalı bir değerin gelip gelmeyeceği ve React 19'un bunu engellediği doğrulanmadı. Kayıt sahibi
  işletme Google'da kendi web sitesini yazdığı için teorik bir yol; `https?:` dışındaki şemaları reddetmek ucuz bir
  önlem olur.
  → Düzeltildi (aşama 4): `disBaglanti` (`src/lib/yol.ts`) yalnızca http/https'i bağlantı yapar; web sitesi ve Google
  Haritalar bağlantısı buna bağlı, diğer şemalar düz metin.
- Sohbet medyası gönderiminde (`src/app/api/sohbetler/[id]/medya/route.ts`) türün imzadan mı uzantıdan mı belirlendiği
  satır satır incelenmedi (dosya diske uuid adıyla yazılıyor ve `sandbox` CSP ile sunuluyor; risk düşük).
  → Aşama 4'te kontrol edildi: giden medya türü içerik imzasından (`src/server/servisler/giden-medya.ts`); gelen medya
  türü dosya adından değil Meta'nın bildirdiği MIME'dan, beyaz listeden (HTML/SVG yok). Ek savunma: görsel yalnızca
  ilk baytları beyan edilen türle uyuşursa satır içi, değilse indirme (`gorselImzasiUyuyor`).

---

## E) Sırlar

### Genel durum (olumlu)

- `NEXT_PUBLIC_` ile başlayan yalnızca iki değişken var: `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` ve
  `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`. İkisi de tarayıcıda harita için tasarlanmış, gizli olmayan değerler. Sunucu
  anahtarları (`BETTER_AUTH_SECRET`, `GOOGLE_PLACES_API_KEY`, `ILETI_SIFRELEME_ANAHTARI`, `ILETI_IMZA_ANAHTARI`,
  `VAPID_GIZLI_ANAHTAR`) `NEXT_PUBLIC_` değil.
- `"use client"` dosyalarının hiçbiri `NEXT_PUBLIC_` dışında `process.env` okumuyor ve `@/server/...`'dan değer içe
  aktarmıyor (yalnızca tip). 30 sunucu modülünde `import "server-only"` var.
- WhatsApp erişim anahtarı, App Secret ve verify token veritabanında AES-256-GCM ile şifreli (`sifreli_veri`,
  `src/server/messaging/anahtarlar.ts`). İstemciye giden bağlantı DTO'sunda yalnızca "tanımlı mı" bilgileri var
  (`src/lib/whatsapp-baglanti.ts:14-16`). Verify token yalnızca yöneticiye, Meta paneline yapıştırılması için
  gösteriliyor.
- Meta ve Places anahtarları URL'de değil başlıkta gönderiliyor (`Authorization: Bearer`, `X-Goog-Api-Key`); proxy
  ya da erişim loglarına yazılmıyor.
- Webhook hata logunda gövde ve hata ayrıntısı yazılmıyor, yalnızca hata adı
  (`src/app/api/whatsapp/webhook/[kimlik]/route.ts:33-36`).
- Sağlık ucu dışarıya yalnızca `{ durum }` veriyor; ayrıntı yalnızca sunucunun kendisine
  (`src/app/api/saglik/route.ts`).
- Depoda `.env.example` ve `.env.production.example` dışında env, `.db`, anahtar dosyası yok; `.env.local`
  git tarafından yok sayılıyor.

### Bulgular

**E1. Tarayıcı harita anahtarı herkese açık; kısıtlaması koddan denetlenemiyor**
- **Durum: Ertelendi: kod değil, Google Cloud konsolunda anahtar kısıtlaması (HTTP referrer + yalnızca Maps JS API) yapılmalı.**
- Dosya: `.env.example` / `.env.production.example` (`NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`)
- Seviye: Düşük (yapılandırma)
- Senaryo: Anahtar sayfa kaynağından okunur; Google Cloud'da HTTP referrer ve API kısıtlaması yoksa başka sitelerde
  kullanılarak faturaya yük bindirilir.
- Öneri: Anahtarı yalnızca canlı alan adına (referrer) ve yalnızca Maps JavaScript API'ye kısıtlayın; Places sunucu
  anahtarıyla aynı anahtarı kullanmayın. Kurulum belgesine bir denetim maddesi ekleyin.

**E2. Tarama hatasının ham mesajı kullanıcıya ve loga yazılıyor**
- **Durum: Ertelendi: bu turun listesinde yok.**
- Dosya: `src/server/servisler/tarama.ts:86-89`
- Seviye: Düşük
- Senaryo: Beklenmeyen bir hata (ör. dış servisin ayrıntılı hata metni) tarama satırına `hataMesaji` olarak yazılıp
  çalışma alanındaki kullanıcılara gösterilir; tam hata nesnesi sunucu loguna düşer.
- Öneri: Kullanıcıya genel bir mesaj gösterin, ayrıntıyı yalnızca sunucu loguna, hassas alanlardan arındırarak yazın.

### Doğrulanmadı (E)

- `tarama.ts`'deki hata nesnesinin Places anahtarını içerip içermediği: anahtar başlıkta gönderildiği için
  `fetch` hatalarında görünmemesi beklenir, ancak çalışma anında doğrulanmadı.

---

## F) Excel/CSV içe ve dışa aktarma

### Kütüphaneler

- XLSX okuma: **exceljs 4.4.0** (`package.json:39`, sabit sürüm). CSV: **papaparse 5.7.0**. exceljs'in zip/geçici
  dosya bağımlılıkları kilit dosyasında: jszip 3.10.2, unzipper 0.10.14, archiver 5.3.2, saxes 5.0.1, tmp 0.2.7.
- npm **"xlsx" (SheetJS) paketi projede yok** (ne `package.json`'da ne `package-lock.json`'da). Bu yüzden xlsx
  0.18.x'in bilinen açıkları (prototype pollution CVE-2023-30533, ReDoS CVE-2024-22363) bu projeyi etkilemiyor.
- Eski `.xls` (BIFF) biçimi kabul edilmiyor; yalnızca `.csv`, `.txt`, `.xlsx` (`src/server/servisler/ice-aktarma.ts:89-123`).

### Sınırlar (olumlu)

| Sınır | Değer | Yer |
|---|---|---|
| Dosya boyutu | 10 MB (gövde akışla sayılır, aşınca 413) | `src/lib/ice-aktarma.ts:11`, `src/app/api/ice-aktarma/route.ts:10-18` |
| Satır | 20.000 veri satırı | `src/lib/ice-aktarma.ts:10`, `ice-aktarma.ts:126` |
| Sütun | 50 (Google Kişiler biçiminde 250) | `ice-aktarma.ts:41-42, 129-131` |
| XLSX açılmış boyut | 50 MB | `src/lib/ice-aktarma.ts:14` |
| XLSX iç dosya sayısı | 1000 | `src/lib/ice-aktarma.ts:16` |
| İşletme adı / ad / not | 160 / 120 / 5000 karakter | `ice-aktarma.ts` satır doğrulaması |
| Etiket | en fazla 20, her biri 40 karakter | aynı |
| Dosya adı | 200 karakter | `ice-aktarma.ts:147` |
| İzin tarihi | en fazla 1 gün ileri | `tarihCoz` (`ice-aktarma.ts:228-241`) |

- **Zip bombası:** `src/server/zip-denetimi.ts` exceljs'ten önce çalışıyor: merkez dizindeki dosya sayısını ve beyan
  edilen açılmış boyutu sınırlıyor, ayrıca beyana güvenmeyip gerçek açılmış boyutu sayarak 50 MB'ı aşınca kesiyor.
  Klasik zip bombası (küçük dosya → GB'larca veri) exceljs'e ulaşmıyor.

### Sahiplik ve eşlenebilen alanlar (olumlu)

- `tenant_id`, `kullanici_id`, kayıt `kaynak`'ı ("ice_aktarma"), parti kimliği, beyan tarihi oturumdan / sunucudan
  geliyor; dosyadan alınmıyor.
- Dosya sütunları yalnızca şu 10 alana eşlenebiliyor: `isletmeAdi, yetkiliAdi, telefon, eposta, etiketler,
  aliciTuru, whatsappIzni, izinTarihi, izinKaynagi, not` (`src/lib/ice-aktarma.ts:27-38`); eşleme şeması zod ile bu
  listeye kilitli (`src/server/ice-aktarma-semasi.ts`). `workspace_id`, rol, durum, ileti izni (e-posta/SMS), RET,
  engel listesi gibi iç alanlara eşleme yok.
- İzin kaynağı ve alıcı türü serbest metin değil; bilinen değerlere çevriliyor, anlaşılamazsa satır hatalı sayılıyor.
  "İzin var" yazmak için kullanıcının beyan onayı zorunlu; engel listesindeki adrese ve RET'li kayda izin
  yazılmıyor; dosyadaki "ret" yalnızca ret yönünde (gönderimi durdurarak) işliyor.

### SQL ve XSS (olumlu)

- Hücre değerleri drizzle `insert/update` ile parametreli yazılıyor; içe aktarma yolunda ham SQL ya da string
  birleştirme yok (`src/server/repo/ice-aktarmalar.ts`, `src/server/repo/kayitlar.ts` `kisileriEkle`).
- İçe aktarılan ad, not, etiket ve dosya adı React ile metin olarak basılıyor; projede `dangerouslySetInnerHTML` /
  `innerHTML` yok. `<script>` içeren bir ad arayüzde düz metin görünür, çalışmaz.

### Dışa aktarma — formül enjeksiyonu (olumlu)

- Kayıtlar CSV'si: `= + - @ \t \r` ile başlayan hücrelerin başına `'` ekleniyor (`src/app/api/kayitlar/disa-aktar/route.ts:34-37`).
- Google Kişiler CSV'si: ad, soyad, şirket, e-posta, etiket ve not aynı kuralla kaçışlanıyor
  (`src/server/servisler/google-kisiler.ts:165, 191-198`); telefon yalnızca uygulamanın ürettiği `+90 …` biçiminde
  ya da kaçışlanmış ham değer.
- "Sorunlu satırlar" CSV'si (kullanıcının dosyasındaki hücreler aynen döner): papaparse `escapeFormulae: true`
  (`src/server/servisler/ice-aktarma.ts:553-558`).
- Excel (`.xlsx`) dışa aktarma yok.

### Başka çalışma alanına dokunma (olumlu)

- "Mevcut kaydı güncelle" modunda güncellenecek kayıtlar sunucuda, oturumun kiracısıyla bulunuyor
  (`telefonlaKayitAyrintilari(ctx, …)`); istemci kayıt kimliği göndermiyor. Uygulama sırasındaki her güncelleme
  `tenant_id` filtreli. Başka kiracının oturum kimliğiyle `iceAktarmaUygula` çağrısı null dönüyor
  (`tests/izolasyon.test.ts`, `iceAktarmaUygula` testi: A, B'nin kaydını dolduramıyor).
- Geri almada parti ve parti izi (`ice_aktarma_degisiklikleri`) `tenant_id` ile okunuyor; bileşik yabancı anahtar
  `(tenant_id, ice_aktarma_id)` başka kiracının partisine iz bağlanmasını engelliyor. A'nın B'nin partisini geri
  alamadığı izolasyon testinde var (`iceAktarmaGeriAl`, `iceAktarmaGeriAlmaEtkisi`).

### Bulgular

**F1. Büyük XLSX tek süreçli sunucuyu bellek ve CPU açısından zorlayabiliyor**
- **Durum: Düzeltildi (aşama 5): kullanıcı başına 1, çalışma alanı başına 2 eşzamanlı dosya; fazlası 429 "Önceki yükleme bitince tekrar deneyin". Akış okuyucu (streaming) yapılmadı.**
- Dosya: `src/server/servisler/ice-aktarma.ts:106-122`, `src/app/api/ice-aktarma/route.ts`
- Seviye: Düşük
- Senaryo: Oturumlu bir kullanıcı (üye de olabilir) 50 MB'a açılan, satırları boş olmayan bir XLSX'i art arda ve
  paralel yükler; exceljs dosyanın tamamını belleğe açıp ayrıştırdığı için her istek yüzlerce MB bellek ve birkaç saniye
  CPU kullanır, diğer kullanıcılar yavaşlar ya da süreç bellek sınırına takılır. Ayrıca satır sınırı aşıldıktan sonra
  `eachRow` döngüsü durmuyor, yalnızca satır eklemeyi bırakıyor.
- Öneri: İçe aktarma yüklemesine kullanıcı / çalışma alanı başına eşzamanlılık (aynı anda 1) ve dakikalık sınır koyun;
  açılmış boyut sınırını (50 MB) 10 MB dosya için daha düşük tutmayı değerlendirin; mümkünse exceljs'in akış okuyucusunu
  (`stream.xlsx.WorkbookReader`) kullanıp satır sınırında okumayı kesin.

**F2. Ayrıştırılmış satırlar oturum boyunca veritabanında; oturum sayısı sınırsız**
- **Durum: Düzeltildi (aşama 5): çalışma alanında en fazla 5 açık oturum; yeni yüklemede süresi dolanlar kapatılır (satırlar silinir).**
- Dosya: `src/server/repo/ice-aktarmalar.ts` (`iceAktarmaOlustur`; `satirlar` sütunu), bakım 60 dakikada kapatıyor
- Seviye: Düşük
- Senaryo: Bir kullanıcı bir saat içinde çok sayıda 10 MB'lık dosya yükleyerek veritabanı dosyasını ve yedekleri
  geçici olarak şişirir.
- Öneri: Kullanıcı başına açık ("hazırlanıyor") oturum sayısını sınırlayın (ör. 3; yenisi eskisini kapatsın).

**F3. "Mevcut kaydı güncelle" modunda not alanı sınırsız büyüyebiliyor**
- **Durum: Düzeltildi (aşama 5): birleşik not 5000 karakteri aşarsa en eski kısım kırpılır, başına "(önceki notlar kırpıldı)" eklenir.**
- Dosya: `src/lib/kayit-birlestirme.ts` (`notBirlestir`), `src/server/repo/mukerrer.ts` (birleştirmede not birleşimi)
- Seviye: Düşük
- Senaryo: Her satırın notu 5000 karakterle sınırlı, ama aynı kayda farklı notlarla tekrar tekrar içe aktarma
  (ya da çok üyeli mükerrer birleştirme) birleşik notu sınırsız uzatır; kayıt paneli ve dışa aktarma şişer.
- Öneri: Birleşik not için de üst sınır koyun (ör. 20.000 karakter); aşılırsa eklemeyi atlayıp raporda belirtin.

**F4. İzin tarihi dosyadan geriye dönük yazılabiliyor**
- **Durum: Düzeltildi (aşama 5): gelecek tarih satırı hatalı; geçmiş tarih kabul, önizlemede "Geriye dönük izin tarihi" uyarısı.**
- Dosya: `src/server/servisler/ice-aktarma.ts:228-241` (`tarihCoz` yalnızca ileri tarihi reddediyor)
- Seviye: Düşük (kötüye kullanım / uyum)
- Senaryo: Kullanıcı izni olmayan kişiler için dosyaya yıllar önceki bir izin tarihi yazıp beyanı onaylayarak eski
  tarihli "izin var" kaydı oluşturur.
- Neden düşük: Beyan onayı ve kayıt üzerinde parti kimliği (`izinIceAktarmaId`) ile kimin yazdığı izlenebiliyor;
  bu bir yetki aşımı değil, beyan sorumluluğu.
- Öneri: Çok eski tarihleri (ör. 5 yıldan eski) uyarı olarak gösterin; denetim kaydında dosyadan gelen tarih ile
  içe aktarma anını birlikte saklayın.

### Doğrulanmadı (F)

- exceljs 4.4.0 ve bağımlılıkları (unzipper 0.10.14, archiver 5.3.2, jszip 3.10.2, tmp 0.2.7) için güncel bilinen
  açık listesi bu incelemede bir açık veritabanına (npm audit / GitHub Advisory) sorularak kontrol edilmedi (dış
  servise istek ve paket değişikliği kapsam dışı). exceljs yalnızca okumada kullanıldığı için archiver/tmp yazma
  yolları çalışmıyor. Önerilen: `npm audit --omit=dev` çıktısını ayrıca gözden geçirin.
- `zip-denetimi.ts`'nin gerçek açılmış boyutu sayarken açma işlemini de 50 MB'ta kestiği (yani 50 MB'tan fazla bellek
  ayırmadığı) satır satır doğrulanmadı; kod yorumları ve 58-75. satırlar bu yönde.

---

## En önemli 5 bulgu

1. **[Düzeltildi] C1 (Orta): Davet hesabı önceden ele geçirilebiliyor.** Davetli e-postayla belirteçsiz ve e-posta doğrulaması
   olmadan kayıt olunabiliyor; gerçek çalışan hesabını açamıyor, davet bağlantısı yanlış kişiye ulaşırsa saldırgan
   çalışma alanına giriyor. Kayıtta davet belirtecini zorunlu tutun ya da e-posta doğrulamasını açın.
2. **[Düzeltildi] B1 (Orta): Üye, kayıtları tek tek çöpe taşıyabiliyor.** Toplu silme yönetici işi ama tek kayıt DELETE herkese açık;
   çöp kutusunu yalnızca yönetici gördüğü için fark edilmezse 30 gün sonra kalıcı silinir. Tek kayıt silmeyi de
   yöneticiye sınırlayın ya da üye silmelerini yöneticiye bildirin.
3. **[Düzeltildi] C2 (Düşük): Şifre sıfırlama yok.** Kurtarma imkânsız; C1'in etkisini büyütüyor.
4. **[Düzeltildi] C3 (Düşük): `KAYIT_KIPI` varsayılanı açık.** Canlıda unutulursa herkes kayıt olup çalışma alanı açar; hazırlık
   denetimine ekleyin ya da canlıda varsayılanı `davetle` yapın.
5. **[Ertelendi] D2 (Düşük): Uygulama sayfalarında CSP yok.** Bugün bilinen bir XSS yok, ama ileride çıkacak bir hata için ikinci
   savunma katmanı eksik.

Genel değerlendirme: kiracı izolasyonu (tüm veritabanı erişimi kiracı filtreli repo katmanında ve her fonksiyon için
izolasyon testi), yönetici işlemlerinin sunucu tarafı kontrolü, webhook imzası, dosya yükleme ve sırların saklanması
sağlam. Kritik ya da Yüksek seviyede bulgu çıkmadı.

---

## Düzeltme turu (aşama 1–5) sonucu

Ayrıntılı ilerleme: `docs/guvenlik-duzeltme-ilerleme.md`. Son durum: `npm run typecheck`, `npm run lint` temiz;
`npm run test` 79 dosya / 1059 test geçti.

### Değişen dosyalar

- Kayıt ve davet: `src/lib/kayit-kipi.ts` (yeni), `src/server/repo/sistem/uyelik.ts`, `src/server/auth.ts`,
  `src/lib/sabitler.ts`, `src/app/(auth)/giris/giris-formu.tsx`, `src/app/davet/[token]/page.tsx`,
  `scripts/hazirlik-kontrolleri.ts`
- Kayıt silme: `src/server/repo/kayitlar.ts`, `src/app/api/kayitlar/[id]/route.ts`, `src/app/(app)/kayitlar/detay-paneli.tsx`
- Şifre: `src/server/db/schema.ts`, `drizzle/0038_gecici_sifre.sql` (yeni), `drizzle/meta/_journal.json`,
  `src/server/repo/calisma-alani.ts`, `src/server/oturum.ts`, `src/proxy.ts`, `src/lib/denetim.ts`,
  `src/app/(app)/ayarlar/{eylemler.ts,formlar.tsx,ekip/page.tsx}`, `src/app/(auth)/sifre-degistir/{page.tsx,eylemler.ts,sifre-formu.tsx}` (yeni)
- Bağlantı ve medya: `src/lib/yol.ts`, `src/server/servisler/medya-dosyalari.ts`, `src/app/api/medya/[id]/route.ts`
- İçe aktarma: `src/lib/ice-aktarma.ts`, `src/lib/kayit-birlestirme.ts`, `src/server/repo/ice-aktarmalar.ts`,
  `src/server/servisler/ice-aktarma.ts`, `src/app/api/ice-aktarma/route.ts`, `src/app/(app)/kayitlar/ice-aktar/sihirbaz.tsx`,
  `docs/TEST-REHBERI.md` (örnek dosyanın 12. satırının yeni nedeni)

### Eklenen / güncellenen testler

- Yeni: `tests/gecici-sifre.test.ts`, `tests/oturum-ve-baglanti.test.ts`
- Güncellenen: `tests/kayit-kipi.test.ts`, `tests/hazirlik.test.ts`, `tests/cop-kutusu.test.ts`, `tests/izolasyon.test.ts`,
  `tests/sema.test.ts`, `tests/gelen-medya.test.ts`, `tests/ice-aktarma.test.ts`, `tests/mukerrer.test.ts`,
  `tests/demo-ortami.test.ts`

### Migration

- `drizzle/0038_gecici_sifre.sql`: `gecici_sifreler` tablosu. Yalnızca dosya olarak yazıldı; hiçbir `.db` dosyasına
  uygulanmadı. Deploy'da mevcut migration adımıyla uygulanmalı (yoksa geçici şifre ve şifre değişimi sayfası çalışmaz).

### Deploy sonrası ortam değişkenleri

- Yeni zorunlu değişken yok.
- `KAYIT_KIPI` canlıda tanımsızsa artık `davetle` davranır: kayıt yalnızca davet bağlantısıyla. Sunucuda açıkça
  `KAYIT_KIPI=acik` yazılıysa hazırlık denetimi ✗ verir; silin ya da `davetle` yapın.
- Sunucuda hiç kullanıcı yoksa (ilk kurulum) `ILK_YONETICI_EPOSTASI` dolu olmalı; mevcut kurulumlar etkilenmez.
