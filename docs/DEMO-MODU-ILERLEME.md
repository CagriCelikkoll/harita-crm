# Demo modu – ilerleme

Görev: `DEMO_MODU=1` ile çalışan, ayrı sunucu kurulumu ve ayrı veritabanıyla tanıtım (demo) ortamı.
`DEMO_MODU` tanımlı değilken uygulamanın davranışı değişmez.

> Not: Eski `npm run demo:hazirla` / `npm run demo` (yerel elle deneme ortamı, `data/demo.db`) bu işten bağımsızdır;
> ona dokunulmadı. Yeni tanıtım ortamı `DEMO_MODU=1` ile açılır, örnek verisi `npm run demo-veri` ile yüklenir.

## Aşama 1 – DEMO_MODU=1 davranışı

- [x] Tek merkez: `src/lib/demo.ts` (bayrak, DEMO_BITIS, demo gönderim kimliği, proxy kararı)
- [x] WhatsApp istemci fabrikası (`src/server/whatsapp-api/index.ts`) demo modunda `src/server/whatsapp-api/demo.ts`'i
      döner: Meta'ya hiçbir istek yok. Şablon/metin/medya gönderimi `wamid.DEMO.…` kimliği döner; kayıt "gönderildi"
      olur, arayüzde "Gönderildi (demo)" (kampanya alıcıları) ve "✓ demo" (gelen kutusu) görünür.
- [x] Meta bağlantı ayarları kapalı: Ayarlar → WhatsApp sayfası "Demo ortamında kapalı" notu; ayarları değiştiren
      API istekleri (`/api/ayarlar/whatsapp-api/**` POST/PATCH/DELETE, şablon senkronu POST) proxy'de 403.
- [x] Google Places taraması açık (dokunulmadı); kota `npm run kota -- <slug> 1000` ile düşük tutulur.
- [x] Demo bandı: `src/components/demo-bandi.tsx`, kök layout'ta (her sayfa).
- [x] DEMO_BITIS: süre dolunca sayfalar `/demo-suresi-doldu`'ya yönlenir (giriş sayfası dahil), API 403.
- [x] Testler: `tests/demo-modu.test.ts` (DEMO_MODU tanımsızken karar/DTO/istemci seçiminin değişmediği dahil).
- [x] `npm run test`: 81 dosya, 1075 test geçti. `npm run lint` ve `npm run typecheck` temiz.

**Aşama 1 tamam**

## Aşama 2 – Örnek veri (`npm run demo-veri`)

- [x] `scripts/demo-veri.ts` + `package.json` → `npm run demo-veri`
- [x] Ön denetim (`scripts/demo-veri-kontrol.ts`, veritabanı açılmadan önce): DEMO_MODU=1 değilse durur; dosya adı
      app.db / demo.db / gercek-test.db ise (DATABASE_PATH tanımsız = ./data/app.db dahil) durur.
- [x] Migration'sız veritabanında durur (`npm run db:migrate` önerir; betik migration çalıştırmaz); kullanıcı varsa durur.
- [x] Çalışma alanı "Yeşil Vadi Ev Tekstili (Demo)"; 30 kayıt (Türkçe isimler, +90 555 000 xx xx, farklı etiket/durum/not);
      13 kayda WhatsApp izni; demo numarası "Merkez" (Meta'ya gidilmez); 2 şablon (demo istemcinin şablonları,
      senkronla); 6 sohbet (gelen + giden); 1 gönderilmiş kampanya ("havlu" etiketi: 2 gönderildi (demo), 2 hariç),
      1 taslak kampanya (2 hafta sonraya zamanlanmış; uygulamada "taslak" durumu yok); 1 yönetici + 1 üye.
- [x] Şifreler `crypto.randomBytes` ile, yalnızca çıktıda bir kez; slug ve kota komutu çıktıda.
- [x] Testler: `tests/demo-veri.test.ts` (yasak adlar, DEMO_MODU yok, migration yok, başarılı yükleme, ikinci çalıştırma).
- [x] `npm run test`: 82 dosya, 1079 test geçti. `npm run lint`, `npm run typecheck` temiz.

**Aşama 2 tamam**

## Aşama 3 – docs/DEMO-KURULUM.md

- [x] /opt/harita-demo, ayrı kullanıcı (harita-demo), ayrı veritabanı /var/lib/harita-demo/demo-sunum.db, port 3100
- [x] Ayrı systemd servisleri: harita-demo-web ve harita-demo-worker (işçi GEREKLİ: kampanyaları o simüle eder);
      yedek servisi kurulmaz
- [x] demo.bursalidagitim.com Caddy bloğu (ayrı dosya + import satırı)
- [x] Örnek env (sırlar yok; KAYIT_KIPI=davetle, DEMO_MODU, DEMO_BITIS, PLACES_AYLIK_KOTA=1000)
- [x] Örnek veri yükleme, kota ayarı (`npm run kota -- <slug> 1000`), demo güncelleme (ayrı adım), kapatma/kaldırma
- [x] Uyarı: demo klasöründeki deploy/guncelle.sh çalıştırılmaz (servis adları sabit → canlıyı etkiler)
- [x] Sunucu komutu çalıştırılmadı (yalnızca doküman).
- [x] `npm run test`: 82 dosya, 1079 test geçti. `npm run lint` temiz.

**Aşama 3 tamam**

## Ek – SMS / e-posta demoda kapalı, guncelle.sh koruması

- [x] DEMO_MODU=1: Netgsm ve SMTP gerçek adaptörü hiç kurulmaz (servisler/saglayici.ts gercekSaglayici → null; kampanyalar
      sandbox'ta simüle edilir). Sağlayıcı kaydı (SMTP DNS denetimi dahil) ve test gönderimi 403.
- [x] Proxy: /api/ayarlar/saglayicilar/* değiştiren istekler 403 ("saglayici-kapali"); Ayarlar → SMS / E-posta "Demo ortamında kapalı".
- [x] Davet e-postası demoda gönderilmez/günlüğe yazılmaz (eposta/postaci.ts demo postacısı); bağlantı ekranda gösterilir.
- [x] deploy/guncelle.sh: betik ya da uygulama klasörü /opt/harita-crm değilse hiçbir servise dokunmadan durur (+ test).
- [x] `npm run test`: 82 dosya, 1086 test geçti. `npm run lint` ve `npm run typecheck` temiz.
