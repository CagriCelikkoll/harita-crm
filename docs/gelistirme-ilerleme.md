# Geliştirme ilerlemesi

Üç iş. Kod değişikliği bu turda; commit yok. `app.db`, `demo.db` ve `gercek-test.db` açılmadı.

## 1. Yönetici kurtarma ve rol değiştirme

- [x] `npm run sifre-sifirla -- <eposta>` (`scripts/sifre-sifirla.ts`). Yöneticiler dahil 14 karakterlik geçici şifre, bir kez ekrana, tüm oturumlar kapanır, ilk girişte yeni şifre (`gecici_sifreler`). Denetim: `sunucu_sifre_sifirlama`, açıklamada "sunucudan sıfırlandı"; şifre yazılmaz. Kullanıcı yoksa hata, veritabanı değişmez.
- [x] Ayarlar → Ekip ve roller: yönetici rolü Yönetici/Üye yapar (`uyeRoluDegistir`). Son yönetici üyeye düşürülemez (kendisi dahil). Denetim: `uye_rol_degisikligi`.
- [x] `docs/SUNUCU-KURULUM.md` içinde "Şifre unutuldu": üye için arayüz, yönetici için sunucu komutu.

## 2. Reklam kaynağı (Click-to-WhatsApp)

- [x] `referral` (source_url, source_type, headline, body, ctwa_clid) mesaja (`sohbet_mesajlari.referral`) ve reklam kaydına (`whatsapp_kisileri`) yazılır. `source_type` ad değilse kişi oluşturma akışı aynı kalır; referral yine mesaja yazılır. Referral yoksa önceki davranış.
- [x] İlk reklam mesajında bir kez `kaynak-reklam` etiketi ve not "Reklamdan geldi: …". Kayıtlar etiket süzgeci bunu zaten listeler.
- [x] Gelen kutusu sohbetinin başında "Reklamdan geldi: …". Adres yalnızca http/https ise bağlantı.
- [x] Migration dosyası: `drizzle/0039_reklam_kaynagi.sql` (veritabanına uygulanmadı).

## 3. Demo Caddy notu

- [x] `docs/DEMO-KURULUM.md` 8. adım: `caddy validate` sonrası log dosyasının sahibi ve reload öncesi `chown`.

## İnceleme düzeltmeleri

- [x] Üyelikte `yoneticilikten_dusme`. Son 30 günde düşürülen kişiye arayüzden geçici şifre yok; hata metni sabit. Senaryo: A, B'yi üye yapar, geçici şifre reddedilir.
- [x] `whatsapp_kisileri.ilk_reklam_tarihi`. Etiket ve not yalnızca bu alan boşken; sonra dolar. Kullanıcı silerse geri eklenmez.
- [x] Reklam notu 5000 karakteri aşacaksa not değişmez, etiket eklenir.
- [x] Bakım: süresi dolan metinsiz mesajın referral'ı silinir; `icerik_silindi` değişmez. Metinli mesajda işaret yine konur.
- [x] Rol ve geçici şifre, işlemi yapanın rolünü transaction içinde yeniden okur.
- [x] `sifre-sifirla` önce argümanı denetler; veritabanı yoksa oluşturmaz; açılan yolu yazar.
- [x] Yönetici kendi rolünü düşürürken onay sorulur.
- [x] Migration dosyası: `drizzle/0040_yonetici_dusme_ilk_reklam.sql` (veritabanına uygulanmadı).

## Doğrulama

- [x] `npm run test`: 1094 geçti, 7 atlandı (85 dosya geçti, 1 atlandı).
- [x] `npm run lint`: hata yok.
- [x] `npm run typecheck`: geçti.

---

# Gelen kutusu: fotoğraf görüntüleyici ve göndermeden önce düzenleme

Kod değişikliği; commit yok, paket kurulmadı, migration yok. Veritabanı dosyaları açılmadı.

Kararlar (kullanıcı onayı): çoklu görselde tek düzenleme ekranı + küçük resim şeridi; "Düzenlemeden gönder" de JPEG'e
çevirir (EXIF/konum silinir, uzun kenar ≤ 2048 px); 5 MB üstü görsel düzenleyicide açılır, sınır çıktıya uygulanır.
Orijinali dönüştürmeden göndermek için "Belge olarak gönder" (belge kuralları uygulanır).

## Aşama 1: Görüntüleyici

- [x] Saf hesaplar (`src/lib/gorsel-goruntuleyici.ts`): ekrana sığdırma, noktada yakınlaştırma (1x–4x), kaydırma
  sınırı, çift dokunma (1x ↔ 2.5x), tekerlek, hareket (yana geçiş, aşağı kapat), galeri (yalnızca indirilmiş görsel),
  yeni sekme isteği.
- [x] Bileşen (`src/app/(app)/gelen-kutusu/gorsel-goruntuleyici.tsx`): sayaç, gönderen, tarih, İndir, Kapat, ‹ ›, ← / →,
  Esc; iPhone için yalnızca görüntüleyicide `touch-action: none` ve `gesture*` engeli (viewport değişmedi); açıkken sayfa
  kaymaz; `motion-reduce`. Görsel bağlantısı korunur: Ctrl / Cmd / orta tuş yeni sekmede açar.
- [x] Proje kuralı (tek modal, elle `<dialog>` yok): `components/arayuz/diyalog.tsx` içinde ortak çekirdek
  `ModalPencere`; `Diyalog` ve görüntüleyici bunu kullanır. Ek: pencere açıkken bileşen kaldırılırsa da odak geri döner.
- [x] Testler (`tests/gorsel-goruntuleyici.test.ts`, 11 test).
- [x] `npm run test`: 88 dosya, 1123 test geçti. Lint ve typecheck temiz.

Aşama 1 tamam.

Not: "Belge olarak gönder" şu an yok. Sunucu türü dosya adı ve içerikten belirliyor; JPEG/PNG her zaman görsel gider,
belge listesinde görsel uzantısı yok. Aşama 2'de eklenecek.

## Aşama 2: Göndermeden önce düzenleme

- [x] Saf hesaplar (`src/lib/gorsel-duzenleme.ts`): kaynak ↔ görünüm dönüşümü ve canvas matrisi (90° adımlar),
  döndürmede kırpmanın taşınması, oranlı kırpma (serbest, 1:1, 4:3, 16:9), köşe / taşıma sürüklemesi (sınır, en az
  boyut, oran), çıktı boyutu (uzun kenar ≤ 2048), `.jpg` adı, yazı kutusu.
- [x] Düzenleyici (`src/app/(app)/gelen-kutusu/gorsel-duzenleyici.tsx`): Kırp, Döndür, Kalem (4 renk, 2 kalınlık), Yazı
  (renk, sürükleme), Geri al, Sıfırla; çoklu fotoğrafta küçük resim şeridi; açıklama (yazma alanınınki); Gönder,
  Düzenlemeden gönder (yine JPEG'e çevrilir), Belge olarak gönder, İptal / Esc. Çıktı canvas → JPEG 0,85, beyaz zemin;
  orijinal dosyaya dokunulmaz. Ortak modal (`ModalPencere`), dokunmatik için `touch-action: none` ve ≥ 44 px düğmeler.
- [x] Yazma alanı (`gelen-kutusu.tsx`, `ekler.tsx`): fotoğraf (seçme, sürükle-bırak, yapıştırma) düzenleyiciye gider;
  sonuç mevcut gönderim yolundan geçer (form gönderimi, geri al, sunucudaki tür / boyut / 24 saat kontrolleri). 5 MB
  üstü fotoğraf düzenleyicide açılır, sınır çıktıya uygulanır; 40 MB üstü baştan reddedilir. Video ve belge değişmedi.
- [x] Belge olarak gönder: istekte `belgeOlarak=1`; sunucuda JPEG / PNG belge (document) olarak kabul edilir, dosya
  dönüştürülmez, içerik imzası yine uzantıyla eşleşmeli, belge sınırı 20 MB (`gidenMedyaOnKontrol`,
  `gidenMedyaDogrula`). Arayüz: düzenleyicide düğme; Ataş → "Belge (fotoğraf orijinal haliyle)" seçicisi fotoğrafı da
  kabul eder ve doğrudan belge olarak ekler. Sohbette belge olarak gönderilen fotoğraf indirme bağlantısıyla görünür.
- [x] Testler: `tests/gorsel-duzenleme.test.ts` (yeni), `tests/gelen-kutusu-medya.test.ts` (belge olarak, 1 test).
- [x] Proje belirteç kuralları: kırpma maskesi `shadow-[…]` yerine `outline` (köşe / gölge ölçeği testi).
- [x] `npm run test`: 89 dosya, 1142 test geçti. Lint ve typecheck temiz.

Aşama 2 tamam.

Elle denenmesi gerekenler (testler DOM'suz; canvas JPEG kodlaması node'da çalışmaz): telefonda kırpma tutamaçları, kalem,
yazı sürükleme, iPhone fotoğrafının yönü (EXIF), çıktı boyutu. Belge olarak gönderilen fotoğrafın Meta'da teslimi
(görsel MIME'lı belge) gerçek numarada doğrulanmalı.

## İnceleme: görüntüleyici ve düzenleyici

Kod değişikliği; commit yok, paket kurulmadı. Veritabanı dosyaları açılmadı.

- [x] Esc: dialog `cancel` yakalanır. Yazı alanı odaklıyken yalnızca yazıdan çıkılır. İşlem sürerken Esc ve kapatma yok.
  Kaydedilmemiş düzenleme ya da birden çok fotoğraf varsa uygulama içi onay ("Fotoğraflar ve düzenlemeler silinsin mi?");
  `confirm()` yok. Düzenleme yoksa (tek fotoğraf) doğrudan kapanır.
- [x] Bitince ekler kalkmışsa `onGonder` çağrılmaz. `duzenlemedenSonraGonder` yalnızca en az bir ek güncellendiyse dolar.
  Ek yoksa `requestSubmit` yok (açıklama ayrı metin gitmez).
- [x] Düzenleyicide yalnız seçili fotoğraf tam çözünürlükte (`ImageBitmap`); seçim değişince `close()`. Şerit ve ek
  önizlemesi en fazla 200 px. Gönderirken fotoğraflar sırayla açılıp JPEG'e çevrilir, her biri hemen bırakılır.
- [x] Belge olarak inen ya da giden, indirilmiş JPEG/PNG/WebP (içerik imzası uyuyorsa) sohbette görsel ve galeride;
  yanında "Belge" ve indirme. İmza görsel değilse yalnızca indirme.
- [x] `ModalPencere` odak dönüşü `props.donus` değişince güncellenir.

## Doğrulama

- [x] `npm run test`: 88 dosya geçti, 1 atlandı; 1141 test geçti, 7 atlandı.
- [x] `npm run lint`: hata yok.
- [x] `npm run typecheck`: geçti.
