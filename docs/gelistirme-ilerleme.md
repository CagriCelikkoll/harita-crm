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
