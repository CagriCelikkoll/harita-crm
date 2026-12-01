# Tanıtım web sitesi

Harita CRM uygulamasından ayrıdır. `site/` klasörü düz HTML ve CSS'tir. Derleme, paket kurulumu ve `npx` yoktur. Uygulamanın kodu, veritabanı ve kendi Caddy bloğu bu siteyle birlikte güncellenmez.

Sayfalar `site/` içindedir. Sunucuda bu klasörün kopyası `/var/www/harita-site` olur.

## 1. Yerelde açma

`site/index.html` dosyasını Chrome'da açın. Yazı tipi Google Fonts'tan gelir. İnternet yoksa yedek yazı tipi kullanılır; metin yine okunur.

Kontrol: başlık «Müşterileriniz WhatsApp'ta, takibiniz Harita CRM'de» görünür. Altbilgiden Gizlilik, Kullanım şartları ve Çerezler açılır.

İsteğe bağlı, Python kuruluysa `site` klasöründe:

```
python -m http.server 8765
```

Adres: http://127.0.0.1:8765/

## 2. Sunucuya kopyalama

Alan adını aldıktan sonra yapın. Hedef, uygulamadan ayrı bir klasördür.

Sunucuda:

```
sudo mkdir -p /var/www/harita-site
sudo chown "$USER" /var/www/harita-site
```

Kendi bilgisayarınızdan, depo kökünde (`site` klasörünün bir üstü):

```
scp -r site/. KULLANICI@SUNUCU_IP:/var/www/harita-site/
```

Caddy'nin dosyaları okuyabilmesi için:

```
sudo chown -R caddy:caddy /var/www/harita-site
```

Kontrol: `ls /var/www/harita-site/index.html /var/www/harita-site/stil.css /var/www/harita-site/favicon.svg`

## 3. Caddy'ye ekleme

Uygulamanın durduğu site bloğunu silmeyin. `deploy/Caddyfile.site.ornek` içindeki bloğu `/etc/caddy/Caddyfile` dosyasının **sonuna** ekleyin. Dosyanın en üstünde e-posta bloğu varsa onu kopyalamayın; Caddy'de bu blok bir kez durur.

Eklemeden önce `ornek.alanadi` yazan her yeri aldığınız alan adıyla değiştirin:

- `deploy/Caddyfile.site.ornek` (eklediğiniz kopyada)
- `site/sitemap.xml`
- `site/robots.txt`
- dört HTML dosyasındaki `canonical` ve Open Graph adresleri

`iletisim@ornek.alanadi` adresi de bu değişince güncellenir. E-posta başka bir alanda kalacaksa `mailto:` satırlarını elle düzeltin.

DNS: yeni alan adının A kaydı bu sunucunun IP adresine bakar. Uygulamanın adresi (örneğin `deneme.bursalidagitim.com`) aynı kalır; iki site aynı makinede ayrı adlarla durabilir.

```
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Doğrulama hata basarsa site bloğunu kaydetmeyin; uygulama bloğu durduğu gibi kalsın.

Kontrol: `https://alan-adiniz` açılır, adres çubuğunda kilit vardır, ana başlık görünür.

Sıkıştırma bloktaki `encode zstd gzip` satırıdır. Güvenlik başlıkları aynı bloktadır. İçerik güvenlik kuralı Google Fonts'a izin verir ve sitede betik olmadığı için `script-src 'none'` der. İleride sayfaya JavaScript eklerseniz bu satırı güncelleyin.

## Yayından önce doldurun

WhatsApp düğmesi `90YERTUTUCU` dururken çalışmaz. Metinler ve şirket bilgisi boşken siteyi duyurmayın.

| Ne | Nerede | Şimdi ne yazıyor |
|---|---|---|
| WhatsApp numarası | Dört HTML dosyasında `wa.me/90YERTUTUCU` | `90YERTUTUCU` |
| E-posta | `mailto:iletisim@ornek.alanadi` | `iletisim@ornek.alanadi` |
| Alan adı | Caddy bloğu, `sitemap.xml`, `robots.txt`, canonical ve `og:url` | `ornek.alanadi` |
| Sunucunun ülkesi | `site/index.html` içinde `id="veri-konumu"` | Ülke yazılmıyor; Türkiye ya da AB kesinleşince |
| Ticaret unvanı, adres, telefon, vergi dairesi, vergi numarası | `gizlilik.html`, `kullanim-sartlari.html`, `cerez.html` | `YER TUTUCU` |
| Gizlilik, kullanım şartları, çerez metni | Aynı üç sayfa | «Bu metin hazırlanıyor.» |

Çerez sayfasındaki Google Fonts cümlesi yer tutucu değildir: sayfa yazı tipini oradan yükler. Asıl metni yazarken bu isteği de anlatın.
