# Demo (tanıtım) ortamı kurulumu

Bu rehber, müşterilere gösterilecek **demo ortamını** canlı sistemden tamamen ayrı kurar:

| | Canlı | Demo |
|---|---|---|
| Kod klasörü | `/opt/harita-crm` | `/opt/harita-demo` |
| Sistem kullanıcısı | `harita` | `harita-demo` |
| Veritabanı | `/var/lib/harita-crm/app.db` | `/var/lib/harita-demo/demo-sunum.db` |
| Port (yalnızca 127.0.0.1) | 3000 | 3100 |
| Servisler | `harita-web`, `harita-worker` | `harita-demo-web`, `harita-demo-worker` |
| Alan adı | `deneme.bursalidagitim.com` | `demo.bursalidagitim.com` |
| Güncelleme | `deploy/guncelle.sh` | bu rehberin 9. adımı (elle, ayrı) |

Demo `DEMO_MODU=1` ile çalışır:

- **WhatsApp:** Meta'ya (Graph API) hiçbir istek gitmez. Gelen kutusundan yanıtlar ve kampanyalar simüle edilir:
  kayıt "gönderildi" olur, ekranda **"Gönderildi (demo)"** (kampanya alıcıları) ve **"✓ demo"** (gelen kutusu)
  görünür. Ayarlar → WhatsApp sayfasında **"Demo ortamında kapalı"** yazar; Meta bağlantı ayarlarını değiştiren
  istekler reddedilir.
- **Google Places taraması açıktır** (gerçek Google API'si, gerçek ücret). Masraf, demo çalışma alanının kotasıyla
  sınırlanır (6. adım). Kota dolunca uygulamanın her zamanki "kota doldu" mesajı görünür.
- **Her sayfanın üstünde** ince bir "Demo ortamı" bandı vardır.
- **`DEMO_BITIS`** tarihinden sonra bütün sayfalar (giriş dahil) **"Demo süresi doldu"** sayfasına gider; API
  istekleri reddedilir.

Aşağıdaki komutlar, canlı sunucunun [SUNUCU-KURULUM.md](SUNUCU-KURULUM.md) ile kurulduğunu varsayar (Node.js 22,
Caddy, ufw hazır). Demo aynı sunucuda ya da ayrı bir sunucuda çalışabilir; ikisinde de adımlar aynıdır.

> **Canlıdan ayrım kuralları**
> - `deploy/guncelle.sh` yalnızca canlı kurulum içindir; demoyu onunla güncellemeyin. Betik servis adlarını sabit
>   kullanır (`harita-web`, `harita-worker`). Bu yüzden başta kendi klasörünü denetler: betiğin bulunduğu klasör ya da
>   uygulama klasörü (`UYGULAMA_DIZINI`) `/opt/harita-crm` değilse açık bir hata mesajıyla, **hiçbir servise dokunmadan**
>   durur. `/opt/harita-demo/deploy/guncelle.sh` yanlışlıkla çalıştırılırsa yalnızca bu hatayı verir. (Bu koruma, demo
>   klasöründe korumalı sürümün bulunmasına bağlıdır; demo en az bu sürüme güncellenmiş olmalı.)
> - Canlıdaki `sudo bash /opt/harita-crm/deploy/guncelle.sh` yalnızca `/opt/harita-crm` klasörüne,
>   `/var/lib/harita-crm` veritabanına ve `harita-web` / `harita-worker` servislerine dokunur. Demo bundan
>   etkilenmez; demo kendi adımıyla (9. adım) güncellenir.
> - Demo, canlının gizli anahtarlarını, veritabanını, yedek klasörünü ve Google anahtarlarını **kullanmaz**.

---

## 1. DNS

Alan adı yönetim panelinde `demo.bursalidagitim.com` için bir **A kaydı** açın. Değeri demonun çalışacağı sunucunun
IP adresi olsun.

**Kontrol:** `dig +short demo.bursalidagitim.com` → sunucunun IP adresi.

## 2. Kullanıcı ve klasörler

Demo kendi kullanıcısıyla çalışır. Bu kullanıcı canlının klasörlerini okuyamaz (`/opt/harita-crm` ve
`/var/lib/harita-crm` 750, sahibi `harita`).

```bash
sudo useradd --system --create-home --home-dir /home/harita-demo --shell /usr/sbin/nologin harita-demo
sudo install -d -o harita-demo -g harita-demo -m 750 /opt/harita-demo /var/lib/harita-demo
```

**Kontrol:** `ls -ld /opt/harita-demo /var/lib/harita-demo` → ikisinin de sahibi `harita-demo harita-demo`.
`sudo -u harita-demo ls /var/lib/harita-crm` → `Permission denied` (doğru davranış).

## 3. Kodu indirme

Demo kullanıcısına ayrı, **yalnızca okuma** yetkili bir deploy key verin:

```bash
sudo -u harita-demo install -d -m 700 /home/harita-demo/.ssh
sudo -u harita-demo ssh-keygen -t ed25519 -N "" -C "harita-crm demo" -f /home/harita-demo/.ssh/id_ed25519
sudo cat /home/harita-demo/.ssh/id_ed25519.pub
```

Çıkan satırı GitHub'a ekleyin: **harita-crm deposu → Settings → Deploy keys → Add deploy key**. Başlık
"demo sunucusu" olsun. **"Allow write access" işaretlemeyin.**

```bash
sudo -u harita-demo ssh -o StrictHostKeyChecking=accept-new -T git@github.com || true
sudo -u harita-demo git clone git@github.com:CagriCelikkoll/harita-crm.git /opt/harita-demo
sudo -u harita-demo -H bash -c 'cd /opt/harita-demo && npm ci --no-audit --no-fund'
```

## 4. Ortam dosyası

```bash
sudo -u harita-demo touch /opt/harita-demo/.env.production.local
sudo -u harita-demo chmod 600 /opt/harita-demo/.env.production.local
sudo -u harita-demo nano /opt/harita-demo/.env.production.local
```

Aşağıdaki içeriği yapıştırın. Gizli değerler **boş** kalır; bir sonraki komut onları üretir.

```dotenv
# --- Demo modu ---
# Derlemede ve çalışırken okunur. Kapatmak/açmak için yeniden derleyin (9. adım).
DEMO_MODU=1
# Bu günün sonunda (İstanbul saati) demo kapanır: sayfalar "Demo süresi doldu" gösterir.
# Biçim: YYYY-AA-GG ya da tam tarih-saat (2027-01-15T18:00:00+03:00). Yanlış yazılırsa demo kapalı sayılır.
# Boş bırakılırsa süre sınırı yoktur.
DEMO_BITIS=2027-01-31

# --- Veri (canlıdan ayrı) ---
DATABASE_PATH=/var/lib/harita-demo/demo-sunum.db
# YEDEK_KLASORU bilerek tanımsız: demo için günlük yedek alınmaz, sağlık ucu yedeği denetlemez.

# --- Adres ve oturum ---
BETTER_AUTH_URL=https://demo.bursalidagitim.com
GENEL_ADRES=https://demo.bursalidagitim.com
UYGULAMA_ALANLARI=demo.bursalidagitim.com
AUTH_INSECURE_COOKIES=false
# Yalnızca davetle kayıt. Örnek veri betiği kullanıcıları kendisi oluşturur; ilk yönetici e-postası gerekmez.
KAYIT_KIPI=davetle
ILK_YONETICI_EPOSTASI=

# --- Gizli anahtarlar: npm run anahtar:uret doldurur. CANLININ DEĞERLERİNİ KOPYALAMAYIN. ---
BETTER_AUTH_SECRET=
ILETI_SIFRELEME_ANAHTARI=
ILETI_IMZA_ANAHTARI=
VAPID_ACIK_ANAHTAR=
VAPID_GIZLI_ANAHTAR=
VAPID_ILETISIM=

# --- Google Places (tarama açık; gerçek ücret) ---
# Demo için AYRI bir anahtar önerilir: Places API (New) + sunucu IP kısıtı + Google Cloud'da düşük bütçe uyarısı.
GOOGLE_PLACES_API_KEY=
PLACES_MOCK=false
SCAN_MAX_REQUESTS=50
# Demoda sonradan açılan çalışma alanları da bu düşük kotayla başlar (birim).
PLACES_AYLIK_KOTA=1000

# --- Google Maps JavaScript API (tarayıcı; derlemede gömülür) ---
# Ayrı anahtar: yalnızca Maps JavaScript API, HTTP referrer https://demo.bursalidagitim.com/*
NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=
NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID=

# --- Mesajlaşma ---
# WhatsApp demoda Meta'ya hiç gitmez (DEMO_MODU). WHATSAPP_API_MOCK tanımlamayın; gerek yok.
# SMTP / Netgsm demoda kurulmaz: Ayarlar'dan e-posta ya da SMS sağlayıcısı GİRMEYİN (bunlar gerçek gönderim yapar).
GUNLUK_EPOSTA_SINIRI=20
GUNLUK_SMS_SINIRI=20
WHATSAPP_GUNLUK_VARSAYILAN=30
GUNLUK_WHATSAPP_API_SINIRI=1000
WHATSAPP_SANIYE_BASI=20

# --- Gönderim işçisi ---
WORKER_ARALIK_SN=30
WORKER_PARTI=20
ISCI_KILIT_SN=120
```

Kaydedip çıkın, sonra gizli anahtarları üretin (ekrana yazılmaz):

```bash
sudo -u harita-demo -H bash -c 'cd /opt/harita-demo && npm run --silent anahtar:uret -- .env.production.local'
```

Ardından `GOOGLE_PLACES_API_KEY` ve `NEXT_PUBLIC_GOOGLE_MAPS_*` değerlerini doldurun.

**Kontrol:**
- `sudo -u harita-demo grep -c '^DEMO_MODU=1$' /opt/harita-demo/.env.production.local` → `1`
- `sudo -u harita-demo grep -c '^DATABASE_PATH=/var/lib/harita-demo/demo-sunum.db$' /opt/harita-demo/.env.production.local` → `1`
- `sudo ls -l /opt/harita-demo/.env.production.local` → `-rw-------`, sahibi `harita-demo`

## 5. Derleme, veritabanı ve örnek veri

```bash
sudo -u harita-demo -H bash -c 'cd /opt/harita-demo && npm run build < /dev/null && npm run db:migrate'
sudo -u harita-demo -H bash -c 'cd /opt/harita-demo && npm run demo-veri'
```

`npm run demo-veri`:

- Yalnızca `DEMO_MODU=1` iken çalışır. Veritabanı dosyasının adı `app.db`, `demo.db` ya da `gercek-test.db` ise
  hiçbir şey yapmadan durur. Veritabanında kullanıcı varsa da durur (ikinci kez çalıştırılamaz; hiçbir şey silmez).
- Uydurma bir işletme ("Yeşil Vadi Ev Tekstili (Demo)") kurar: 30 kayıt (farklı etiket, durum ve notlarla;
  numaralar +90 555 000 xx xx), 6 örnek sohbet, 2 WhatsApp şablonu, 1 gönderilmiş (demo) ve 1 taslak (iki hafta
  sonraya zamanlanmış) kampanya, 1 yönetici ve 1 üye.
- **Şifreler rastgele üretilir ve yalnızca bu çıktıda bir kez gösterilir.** Hemen parola yöneticisine kaydedin.
- Çıktıda çalışma alanının **slug**'ı ve kota komutu da yazar (6. adım).

**Kontrol:** çıktı `Demo örnek verisi yüklendi: /var/lib/harita-demo/demo-sunum.db` ile başlamalı.
`ls -l /var/lib/harita-demo/demo-sunum.db` → sahibi `harita-demo`.

## 6. Demo çalışma alanının Places kotası

`demo-veri` çıktısındaki slug ile (örnek: `yesil-vadi-ev-tekstili-demo`):

```bash
sudo -u harita-demo -H bash -c 'cd /opt/harita-demo && npm run kota -- yesil-vadi-ev-tekstili-demo 1000'
```

**Kontrol:** `Yeşil Vadi Ev Tekstili (Demo) (yesil-vadi-ev-tekstili-demo) aylık Places kotası: 1000`.

Kotayı artırmak ya da sıfırlamak için aynı komutu başka sayıyla çalıştırın (`0` taramayı tamamen kapatır). Kota
dolunca uygulama mevcut "kota doldu" mesajını gösterir; ek bir şey yapılmaz.

## 7. Servisler (systemd)

**İşçi gerekiyor mu? Evet.** Kampanyaları işçi gönderir (demoda simüle eder): işçi yoksa yeni kampanyalar
"kuyrukta" kalır ve hiç "Gönderildi (demo)" olmaz. Zamanlanmış kampanyaları başlatma, yarıda kalan taramaları ve
eski kayıtları temizleme de işçidedir. Günlük yedek servisi (`harita-yedek`) demo için **kurulmaz**.

Web servisi:

```bash
sudo tee /etc/systemd/system/harita-demo-web.service > /dev/null <<'EOF'
# Harita CRM DEMO web sunucusu. Rehber: docs/DEMO-KURULUM.md
[Unit]
Description=Harita CRM demo web (Next.js)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=harita-demo
Group=harita-demo
WorkingDirectory=/opt/harita-demo
Environment=NODE_ENV=production
ExecStart=/usr/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3100
Restart=always
RestartSec=5
TimeoutStopSec=30
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
UMask=0077

[Install]
WantedBy=multi-user.target
EOF
```

İşçi servisi:

```bash
sudo tee /etc/systemd/system/harita-demo-worker.service > /dev/null <<'EOF'
# Harita CRM DEMO gönderim işçisi (DEMO_MODU=1: WhatsApp gönderimleri simüle edilir). Rehber: docs/DEMO-KURULUM.md
[Unit]
Description=Harita CRM demo gönderim işçisi
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=harita-demo
Group=harita-demo
WorkingDirectory=/opt/harita-demo
Environment=NODE_ENV=production
ExecStart=/usr/bin/node --conditions=react-server --import tsx scripts/worker.ts
Restart=always
RestartSec=10
KillSignal=SIGTERM
TimeoutStopSec=150
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now harita-demo-web harita-demo-worker
```

Port 3100 yalnızca `127.0.0.1`'i dinler; güvenlik duvarında yeni kural gerekmez (dışarıya Caddy açılır).

**Kontrol:**

```bash
systemctl is-active harita-demo-web harita-demo-worker
curl -s http://127.0.0.1:3100/api/saglik; echo
```

- İki kez `active`.
- Sağlık çıktısında `"veritabani","durum":"ok"` ve `"isci","durum":"ok"`; `yedek` → `atlandi`.
- Canlı etkilenmedi: `systemctl is-active harita-web harita-worker` → iki kez `active`.

Loglar: `journalctl -u harita-demo-web -f`, `journalctl -u harita-demo-worker -f`.

## 8. Caddy (HTTPS)

Demo bloğunu **ayrı dosyaya** yazın; canlının Caddyfile'ına yalnızca bir `import` satırı eklenir. Böylece canlı
blok değişmez, demo tek satırla kapatılabilir.

```bash
sudo tee /etc/caddy/harita-demo.caddy > /dev/null <<'EOF'
# Harita CRM DEMO ortamı. Rehber: /opt/harita-demo/docs/DEMO-KURULUM.md
demo.bursalidagitim.com {
	encode zstd gzip

	request_body {
		max_size 25MB
	}

	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		X-Frame-Options "DENY"
		# Demo arama motorlarında görünmesin.
		X-Robots-Tag "noindex, nofollow"
		-Server
	}

	reverse_proxy 127.0.0.1:3100

	log {
		output file /var/log/caddy/harita-demo.log {
			roll_size 20MiB
			roll_keep 5
			roll_keep_for 168h
		}
	}
}
EOF

echo 'import /etc/caddy/harita-demo.caddy' | sudo tee -a /etc/caddy/Caddyfile > /dev/null
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

> `caddy validate` sudo ile çalıştırılınca log dosyası root sahipliğinde oluşur; reload'dan önce `sudo chown caddy:caddy /var/log/caddy/harita-demo.log` çalıştırın.

> Canlının Caddyfile'ı ileride `deploy/Caddyfile`'dan yeniden kopyalanırsa `import` satırı silinir; satırı yeniden
> ekleyin (`grep -c harita-demo /etc/caddy/Caddyfile` → `1` olmalı).

**Kontrol:**
- `curl -sI https://demo.bursalidagitim.com/giris | head -1` → `HTTP/2 200`
- Tarayıcıda `https://demo.bursalidagitim.com` → üstte "Demo ortamı" bandı; 5. adımdaki bilgilerle giriş.
- Ayarlar → WhatsApp → "Demo ortamında kapalı".
- Kampanyalar → "Otel ve havlu müşterilerine kasım indirimi" → alıcılarda "Gönderildi (demo)".
- Canlı adres (`https://deneme.bursalidagitim.com`) bant **göstermez**.

## 9. Demoyu güncelleme (ayrı adım)

Canlı güncellemesi demoyu güncellemez. Demoyu güncellemek için (kısa kesinti olur):

```bash
sudo systemctl stop harita-demo-web harita-demo-worker
sudo -u harita-demo -H bash -c 'cd /opt/harita-demo && test -z "$(git status --porcelain --untracked-files=no)" && git pull --ff-only && npm ci --no-audit --no-fund && npm run build < /dev/null && npm run db:migrate'
sudo systemctl start harita-demo-worker harita-demo-web
curl -s http://127.0.0.1:3100/api/saglik; echo
```

- İkinci komut hiçbir şey yazmadan hemen biterse sunucuda elle değiştirilmiş dosya vardır:
  `sudo -u harita-demo git -C /opt/harita-demo status --short` ile bakın, çözüp yeniden çalıştırın.
- Derleme hata verirse önceki sürüme dönüp yeniden derleyin
  (`git -C /opt/harita-demo reset --hard HEAD@{1}`, sonra `npm ci` ve `npm run build`), ardından servisleri başlatın.
  Bu yalnızca demoyu etkiler.
- `db:migrate` önce `/var/lib/harita-demo/yedek/` altına yedek alır.
- **`DEMO_MODU`, `DEMO_BITIS` ya da `NEXT_PUBLIC_*` değiştiyse** de bu adımı uygulayın (derleme + yeniden başlatma).
- Demoyu baştan kurmak (verileri sıfırlamak) için: servisleri durdurun,
  `sudo -u harita-demo rm /var/lib/harita-demo/demo-sunum.db*`, sonra 5. ve 6. adımlar ve servisleri başlatın.
  Yeni şifreler üretilir.

## 10. Demoyu kapatma

**Geçici kapatma (veri kalır):** `.env.production.local` içinde `DEMO_BITIS`'i geçmiş bir tarihe çekin ve 9. adımı
uygulayın. Bütün sayfalar "Demo süresi doldu" gösterir. Tamamen durdurmak için:

```bash
sudo systemctl disable --now harita-demo-web harita-demo-worker
```

**Kalıcı kaldırma:**

```bash
sudo systemctl disable --now harita-demo-web harita-demo-worker
sudo rm /etc/systemd/system/harita-demo-web.service /etc/systemd/system/harita-demo-worker.service
sudo systemctl daemon-reload
sudo sed -i '\#^import /etc/caddy/harita-demo.caddy$#d' /etc/caddy/Caddyfile
sudo rm /etc/caddy/harita-demo.caddy
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
sudo rm -rf /opt/harita-demo /var/lib/harita-demo
sudo userdel -r harita-demo
```

Ardından:
- GitHub → Deploy keys → "demo sunucusu" anahtarını silin.
- Google Cloud'da demo için açılan Places ve Maps anahtarlarını silin.
- DNS'te `demo.bursalidagitim.com` kaydını silin.

**Kontrol:** `systemctl is-active harita-web harita-worker` → iki kez `active` (canlı etkilenmedi);
`curl -sI https://deneme.bursalidagitim.com/giris | head -1` → `HTTP/2 200`.
