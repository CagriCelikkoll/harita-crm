# Güvenlik düzeltmeleri — ilerleme

Kaynak: docs/guvenlik-inceleme.md. Her aşama sonunda `npm run test`.

## Aşama 1 – Kayıt ve davet (C1, C3)

- Davetle kipinde kayıt yalnızca geçerli davet bağlantısının belirteciyle (`x-davet-belirteci` başlığı) ve davetteki
  e-postanın aynısıyla. Belirteçsiz kayıt, davetli e-postayla da reddediliyor (`src/server/repo/sistem/uyelik.ts`
  `kayitIzni`, `src/server/auth.ts` kancaları).
- Kayıt olunca davet hemen kabul ediliyor (üyelik + `kabul_tarihi`); bağlantı ikinci kez kullanılamıyor.
- Davet sayfası kayıt bağlantısına belirteci ekliyor; giriş formu belirteci gönderiyor, kayıttan sonra ana sayfaya gidiyor.
- `KAYIT_KIPI` tanımsızsa: `NODE_ENV=production` → `davetle`, aksi halde `acik` (`src/lib/kayit-kipi.ts`).
- Hazırlık denetimi (`scripts/hazirlik-kontrolleri.ts`): canlıda kayıt herkese açıksa ✗.
- Testler: `tests/kayit-kipi.test.ts` (belirteçsiz/yanlış e-posta/kullanılmış bağlantı reddi, kabul, canlı varsayılanı),
  `tests/hazirlik.test.ts` (KAYIT_KIPI uyarısı).

Aşama 1 tamam.

## Aşama 2 – Kayıt silme yetkisi (B1)

- `kayitSil` (`src/server/repo/kayitlar.ts`) `yoneticiOlmali`; `DELETE /api/kayitlar/[id]` üyeye 403.
- Kayıt ayrıntısında silme bölümü yalnızca yöneticiye görünüyor (`detay-paneli.tsx`).
- Test: `tests/cop-kutusu.test.ts` yetki testi (üye tek kayıt silemez, kayıt aktif kalır).

Aşama 2 tamam.

## Aşama 3 – Şifre sıfırlama (C2)

- Ayarlar > Ekip ve roller: yönetici başka bir üyeye "Geçici şifre" tanımlar (sunucu rastgele 14 karakter üretir,
  yalnızca bir kez gösterilir). Üyenin tüm oturumları kapanır; denetim kaydı (`uye_gecici_sifre`, şifre yazılmaz).
  Kendisine ve başka çalışma alanına da üye olan kullanıcıya uygulanmaz (çapraz alan hesap ele geçirme önlemi).
  Repo: `uyeyeGeciciSifreTanimla` (`src/server/repo/calisma-alani.ts`).
- Geçici şifreyle giren kullanıcı `/sifre-degistir`'e yönlendirilir (`sayfaBaglami`); API'ler 401 (`apiBaglami`).
  Yeni şifre belirleyince işaret kalkar (`gecici_sifreler` tablosu, migration `0038_gecici_sifre.sql`).
- Ayarlar > Ekip ve roller'de "Şifrenizi değiştirin" (herkes; mevcut şifre doğrulanır, diğer oturumlar kapanır).
- Testler: `tests/gecici-sifre.test.ts`, `tests/izolasyon.test.ts` (uyeyeGeciciSifreTanimla), `tests/sema.test.ts`.

Aşama 3 tamam.

## Aşama 4 – Bağlantı ve medya

- Dış bağlantılar: `disBaglanti` (`src/lib/yol.ts`) yalnızca http/https döner. Kayıt ayrıntısındaki web sitesi
  (Places) ve "Google Haritalar'da aç" bağlantısı buna bağlı; başka şema düz metin. Arayüzdeki diğer `href`'ler site içi
  yollar (`/api/whatsapp/ac/...`, `/api/medya/...`) ya da sabit adresler.
- Sohbet medyası (kontrol): gelen medyanın türü dosya adından değil Meta'nın bildirdiği MIME'dan, beyaz listeden
  (HTML/SVG yok); özet (sha256) doğrulanıyor; yanıt `nosniff` + `sandbox` CSP; görsel dışındaki her şey indirme.
  Eklenen savunma: görsel yalnızca ilk baytları (JPEG/PNG/WebP imzası) beyanla uyuşursa satır içi, değilse indirme
  (`gorselImzasiUyuyor`, `src/app/api/medya/[id]/route.ts`). Giden medya zaten içerik imzasından doğrulanıyor.
- Better Auth oturumu (kontrol): 7 gün, günde bir uzar; çerez httpOnly, SameSite=Lax, Secure (AUTH_INSECURE_COOKIES
  yalnızca yerel); çerez önbelleği kapalı. Makul; değerler `auth.ts`'de açıkça yazıldı (davranış aynı).
- Testler: `tests/oturum-ve-baglanti.test.ts`, `tests/gelen-medya.test.ts` (sahte görsel indirme olarak).

Aşama 4 tamam.

## Aşama 5 – İçe aktarma sınırları (F1–F4)

- F1: dosya işleme yeri (`iceAktarmaYeriAl`, `src/server/servisler/ice-aktarma.ts`): kullanıcı başına 1, çalışma alanı
  başına 2 eşzamanlı; fazlası 429 "Önceki yükleme bitince tekrar deneyin." Yer hata olsa da bırakılır.
- F2: `iceAktarmaOlustur` (`src/server/repo/ice-aktarmalar.ts`) önce alanın süresi dolmuş açık oturumlarını kapatır
  (satırlar silinir), sonra en fazla 5 açık oturum; fazlası 409.
- F3: `notBirlestir` (`src/lib/kayit-birlestirme.ts`) 5000 karakteri aşan notun en eski kısmını kırpar, başına
  "(önceki notlar kırpıldı)" ekler (içe aktarma güncellemesi ve mükerrer birleştirme ikisi de kullanır).
- F4: dosyadaki izin tarihi gelecek gün ise satır hatalı ("İzin tarihi gelecekte olamaz"; önceden 1 gün pay vardı);
  geçmiş tarih kabul, önizlemede "Geriye dönük izin tarihi" sayısı ve satırları (`geriyeDonukTarih`).
- Testler: `tests/ice-aktarma.test.ts` (F1, F2, F4), `tests/mukerrer.test.ts` (F3), `tests/demo-ortami.test.ts` ve
  `docs/TEST-REHBERI.md` (örnek dosyanın 12. satırının yeni nedeni).

Aşama 5 tamam.

## Aşama 6 – Rapor

- `docs/guvenlik-inceleme.md`: her bulguya "Durum: Düzeltildi (aşama X)" ya da "Ertelendi: neden" eklendi; D2 ertelendi;
  aşama 4'te kontrol edilen "Doğrulanmadı" maddeleri işaretlendi; sona değişen dosyalar, testler, migration ve ortam
  değişkeni notu eklendi.

Aşama 6 tamam.
