# Şifreli yedek: sunucudan Windows bilgisayarına

Günlük yedek sunucuda durur (`/var/backups/harita-crm`, 14 gün). Sunucu kaybolursa o klasör de gider. Bu rehber,
her günün yedeğinden **şifreli bir kopya** üretip onu sizin Windows bilgisayarınıza indirir.

Kopyanın içinde iki şey vardır:

- o günün veritabanı yedeği (`veritabani.db.gz`)
- `.env.production.local` (uygulamanın gizli anahtarları)

**Fotoğraf, video, belge ve ses yok.** Bunlar `/var/lib/harita-crm/medya/` altındadır; çalışma alanı başına 5 GB'a
çıkabilir. Her gün evdeki hatta ve diske sığmaz. Sunucu giderse sohbet metinleri yedekten gelir, ekli dosyalar
"görüntülenemiyor" olur. Ayrıntı `docs/SUNUCU-KURULUM.md` içinde, "Gelen medya yedeğe girmez".

Şifre **açık anahtarla** atılır. Sunucuda yalnızca açık anahtar durur. Özel anahtar sizin bilgisayarınızda (ve
ayrıca bir USB'de) kalır. Sunucuyu ele geçiren biri arşivi indirsek de açamaz.

Açık anahtar henüz konmadıysa günlük yedek eskisi gibi alınır; şifreli kopya atlanır ve günlüğe uyarı yazılır.

Bu rehberde gerçek adres, parola ve anahtar yok. `SUNUCU_ADRESI` yazan yere kurulumda kullandığınız adresi koyun
(IP ya da alan adı). Komutlardaki tırnakları silmeyin.

---

## 1. Windows'ta anahtar çifti

### 1.1 Gpg4win

1. Tarayıcıda [gpg4win.org](https://www.gpg4win.org) adresini açın. Kurulumu oradan indirin.
2. Kurulumda varsayılanlar yeter. Kleopatra da gelir; bu rehber PowerShell kullanır.
3. Kurulum bitince **PowerShell'i kapatıp yeniden açın** ki `gpg` komutu bulunsun.

**Kontrol:** `gpg --version` bir sürüm yazmalı.

OpenSSH istemcisi de lazım (indirme için). Denetleyin:

```powershell
Test-Path "$env:WINDIR\System32\OpenSSH\sftp.exe"
```

`False` ise: Ayarlar → Uygulamalar → İsteğe bağlı özellikler → Özellik ekle → **OpenSSH İstemcisi**.

### 1.2 Çifti üretin

PowerShell:

```powershell
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\HaritaCRM-Yedek" | Out-Null
gpg --quick-gen-key "Harita CRM Yedek <yedek@example.invalid>" default default 2y
```

Bir pencere parola sorar. Uzun bir parola seçin (bir cümle de olur). **Parolayı parola yöneticisine yazın.**
Parola olmadan özel anahtar işe yaramaz; parolayı unutursanız arşivler açılmaz.

`2y` anahtarın iki yıl sonra süresinin dolmasıdır. Süre dolmadan yeni çift üretip sunucudaki açık anahtarı
değiştirirsiniz. Eski arşivler eski özel anahtarla açılır; o anahtarı silmeyin.

### 1.3 Açık anahtarı dosyaya yazın

```powershell
gpg --armor --export "yedek@example.invalid" | Set-Content -Encoding ascii "$env:USERPROFILE\HaritaCRM-Yedek\yedek-acik-anahtar.asc"
```

Bu dosya gizlilik taşımaz. Sunucuya bunu koyacağız.

### 1.4 Özel anahtarı iki yere saklayın

```powershell
gpg --armor --export-secret-keys "yedek@example.invalid" | Set-Content -Encoding ascii "$env:USERPROFILE\HaritaCRM-Yedek\yedek-ozel-anahtar.asc"
```

Dosya parola ile korunur ama yine de özel anahtardır.

1. Parola yöneticisinde bir nota ek olarak saklayın (dosyanın kendisini).
2. Bir USB diske kopyalayın. İkinci bir kopyayı evden başka bir yerde (çekmece, kasa) tutun.
3. Kopyalar durunca bilgisayardaki dışa aktarılmış dosyayı silin. Anahtar, Gpg4win'in kendi kasasında kalır;
   indirdiğiniz yedekler onunla açılır.

```powershell
Remove-Item "$env:USERPROFILE\HaritaCRM-Yedek\yedek-ozel-anahtar.asc"
```

**Bu dosyayı GitHub'a, e-postaya, WhatsApp'a ya da sohbete koymayın.** Ekran görüntüsü de göndermeyin.
Açık anahtar dosyası (`yedek-acik-anahtar.asc`) gönderilebilir; özel olan (`yedek-ozel-anahtar.asc`) gönderilmez.

Kleopatra'da "Harita CRM Yedek" görünmeli. Görünmüyorsa 1.2'yi yeniden yapın; parola penceresini iptal etmediğinizden emin olun.

---

## 2. Açık anahtarı sunucuya koyun

Önce kod sunucuda bu sürümde olsun. Yönetici oturumunda:

```bash
sudo bash /opt/harita-crm/deploy/guncelle.sh
```

Windows'ta, açık anahtarı yönetici kullanıcısına gönderin (`yonetici` kurulumdaki SSH kullanıcısıdır):

```powershell
scp "$env:USERPROFILE\HaritaCRM-Yedek\yedek-acik-anahtar.asc" yonetici@SUNUCU_ADRESI:
```

Sunucuda:

```bash
sudo install -d -o root -g root -m 755 /etc/harita-crm
sudo install -m 644 -o root -g root /home/yonetici/yedek-acik-anahtar.asc /etc/harita-crm/yedek-acik-anahtar.asc
rm /home/yonetici/yedek-acik-anahtar.asc
```

**Kontrol:** `sudo head -1 /etc/harita-crm/yedek-acik-anahtar.asc` → `-----BEGIN PGP PUBLIC KEY BLOCK-----`.
Dosya herkesçe okunabilir (644); içinde gizli bir şey yoktur. `sudo gpg --show-keys /etc/harita-crm/yedek-acik-anahtar.asc` bir `pub` satırı göstermeli.

---

## 3. Çekme kullanıcısı (`yedekci`)

> **Uyarı — eski SSH oturumunu kapatmayın.** Bu bölüm sshd ayarını değiştirir. Komutlar bitene ve **yeni bir pencereden** `yonetici` ile girebildiğinizi görene kadar şu an açık olan oturumu kapatmayın. Giremezseniz eski pencereden: `sudo rm /etc/ssh/sshd_config.d/20-yedekci.conf && sudo systemctl reload ssh`

Bu kullanıcı yalnızca şifreli arşivleri SFTP ile okur. Kabuk yok, parola yok, tünel yok. Günlük `.db.gz`
dosyaları (şifresiz) bu kullanıcının görebileceği yerde durmaz.

### 3.1 Windows'ta SSH anahtarı

Yedekleri çekmek için ayrı bir SSH anahtarı. Parolasız olsun: Görev Zamanlayıcı pencere açıp parola soramaz.
Bu anahtarın yapabildiği tek şey şifreli dosyaları okumak ve bir işaret dosyasının üzerine yazmaktır.
Anahtar dosyasını başkasına vermeyin.

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\id_ed25519_harita_yedek" -C "harita-yedekci"
Get-Content "$env:USERPROFILE\.ssh\id_ed25519_harita_yedek.pub"
```

Parola sorarsa iki kez Enter'a basın (boş parola). Çıkan **tek satırı** kopyalayın. `.pub` olmayan dosya özel anahtardır; sunucuya gitmez.

### 3.2 Sunucuda kullanıcı, klasör ve chroot

Aşağıdaki bloğu sunucuda çalıştırın. `YAPIŞTIRIN` yerine 3.1'deki tek satırın tamamını koyun.
Bölümün başındaki uyarı duruyor: bu pencereyi kapatmayın.

```bash
sudo useradd --system --create-home --home-dir /home/yedekci --shell /usr/sbin/nologin yedekci
sudo passwd -l yedekci

sudo install -d -o yedekci -g yedekci -m 700 /home/yedekci/.ssh
echo 'restrict YAPIŞTIRIN' | sudo tee /home/yedekci/.ssh/authorized_keys >/dev/null
sudo chown yedekci:yedekci /home/yedekci/.ssh/authorized_keys
sudo chmod 600 /home/yedekci/.ssh/authorized_keys

# Arşiv klasörü: sahibi harita (yeni dosya yazar), grubu yedekci (okur).
# 2750 = setgid: harita'nın yazdığı dosya grubu yedekci olur.
# Klasör yedekci'ye yazılmaz. Yazılabilen tek şey, önceden duran .son-cekme dosyasıdır.
# 0620: sahibi harita okur ve yazar; grup yedekci yalnız yazar. root sahip olursa harita okuyamaz.
sudo install -d -o harita -g yedekci -m 2750 /var/backups/harita-crm/dis
sudo install -o harita -g yedekci -m 0620 /dev/null /var/backups/harita-crm/dis/.son-cekme

# Chroot kökü root'a ait ve başkasına yazılamaz olmalı. Üst klasörler de öyle (/ ve /var zaten öyledir).
# /var/backups/harita-crm harita'ya ait olduğu için chroot kökü OLAMAZ; günlük .db.gz de orada durur.
sudo install -d -o root -g root -m 755 /var/chroot /var/chroot/yedekci /var/chroot/yedekci/dis
```

Neden ayrı kök: sshd, chroot klasörünün root'a ait ve yazılamaz olmasını şart koşar. Yazılamaz klasöre
`harita` kullanıcısı her gece yeni arşiv koyamaz. O yüzden chroot kökü `/var/chroot/yedekci` dir; şifreli
dosyalar kendi klasörlerindedir ve içeri yalnızca bir bağlama noktasıyla görünür.

`restrict`, yapıştırdığınız açık anahtar satırının başında durur. Yönlendirmeyi, kabuğu ve kullanıcı
`rc` dosyasını kapatır. Satır yine tek satırdır; `restrict` ile anahtar arasında bir boşluk vardır.

Neden tek yazılabilir dosya: `yedekci` yeni dosya yaratamaz ve arşivi silemez. Klasör ona yazılmaz;
OpenSSH `put` yalnız var olan `.son-cekme` dosyasının üzerine yazar. `yedekci` sahip olmadığı için
dosyanın kipini değiştiremez ve saat damgasını istediği güne alamaz. Sağlık da damgaya bakmaz:
içerik tek satır ISO-8601 olmalıdır (örnek `2026-11-30T06:33:00.1234567Z`). Boş dosya "henüz
çekilmemiş"tir. 256 bayttan büyük, biçimi bozuk ya da 10 dakikadan fazla ileri tarih sağlığı `hata` yapar;
büyük dosyanın içi okunmaz.

Bu, diski doldurmayı bütünüyle kapatmaz. `yedekci` bir sonraki gece yedeğine kadar bu tek dosyayı
tek bir `put` ile şişirebilir. Sağlık bunu `hata` sayar. Yedek betiği her çalışmada 256 bayttan büyükse
dosyayı boşaltır. Yeni dosya yaratamadığı için arşivlerin yanına başka bir şey koyamaz.

Bağlama:

```bash
sudo cp /opt/harita-crm/deploy/var-chroot-yedekci-dis.mount /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now var-chroot-yedekci-dis.mount
findmnt /var/chroot/yedekci/dis
```

**Kontrol:** `findmnt` bir satır yazar. `ls -ld /var/chroot /var/chroot/yedekci` ikisi de `root root` ve `drwxr-xr-x`.
`ls -ld /var/backups/harita-crm/dis` → `drwxr-s---` ve `harita yedekci`.

### 3.3 SSH ayarı

`/etc/ssh/sshd_config.d/10-harita.conf` parola ile girişi zaten kapatır. O dosyayı değiştirmeyin.
Yeni dosya yalnız `Match User yedekci` bloğudur. OpenSSH 9.6, Include edilen dosyadaki Match'i o
dosyanın sonunda bitirir; ana `sshd_config` içindeki UsePAM ve Subsystem satırlarına taşmaz. Dosyaya
genel satır ya da `Match all` eklemeyin: `Match all` genel ayara dönüş değildir, her bağlantıya uygulanır.

```bash
sudo cp /opt/harita-crm/deploy/sshd-yedekci.conf /etc/ssh/sshd_config.d/20-yedekci.conf
sudo sshd -t
```

`sshd -t` hiçbir şey yazmadan bitmeli. Hata yazarsa **reload yapmayın**; dosyayı silin
(`sudo rm /etc/ssh/sshd_config.d/20-yedekci.conf`) ve metne bakın.

Hata yoksa, bölüm başındaki uyarı duruyor: eski oturumu kapatmadan şunu çalıştırın. Üç kullanıcı tek komutta okunur:

```bash
sudo sshd -t && echo "--- yonetici ---" && sudo sshd -T -C user=yonetici,host=localhost,addr=127.0.0.1 | grep -E '^(chrootdirectory|forcecommand|authenticationmethods|passwordauthentication|permitrootlogin) ' && echo "--- root ---" && sudo sshd -T -C user=root,host=localhost,addr=127.0.0.1 | grep -E '^(chrootdirectory|forcecommand|authenticationmethods|passwordauthentication|permitrootlogin) ' && echo "--- yedekci ---" && sudo sshd -T -C user=yedekci,host=localhost,addr=127.0.0.1 | grep -E '^(chrootdirectory|forcecommand|allowtcpforwarding|x11forwarding|permittty) '
```

Beklenen:

- `yonetici` ve `root`: `chrootdirectory none`, `forcecommand none`, `authenticationmethods any`, `passwordauthentication no`, `permitrootlogin no`
- `yedekci`: `chrootdirectory /var/chroot/yedekci`, `forcecommand internal-sftp -d /dis -P remove,mkdir,rmdir,rename,posix-rename,symlink,hardlink,readlink`, `allowtcpforwarding no`, `x11forwarding no`, `permittty no`

`yonetici` ya da `root` satırları böyle değilse dosyayı silin, `sudo systemctl reload ssh` yapmayın, bu pencereyi açık tutun.

Böyleyse:

```bash
sudo systemctl reload ssh
```

**Yeni bir pencereden** `ssh yonetici@SUNUCU_ADRESI` hâlâ girmeli. Girmezse eski pencereden:

```bash
sudo rm /etc/ssh/sshd_config.d/20-yedekci.conf && sudo systemctl reload ssh
```

### 3.4 İlk şifreli arşiv

```bash
sudo systemctl start harita-yedek
journalctl -u harita-yedek -n 30 --no-pager
```

Günlükte `Yedek alındı:` ve `Şifreli kopya: /var/backups/harita-crm/dis/harita-YYYYMMDD.tar.gpg` olmalı.
`UYARI: dis/ setgid değil` görürseniz 3.2'deki `install -d ... 2750` satırını yeniden çalıştırıp yedeği tekrar başlatın.

Dosya `harita` tarafından, grup `yedekci`, kip `640` olmalı. Değilse (kurulumdan önce alınmış bir kopya):

```bash
sudo find /var/backups/harita-crm/dis -name 'harita-*.tar.gpg' -exec chgrp yedekci {} \; -exec chmod 640 {} \;
```

**Kontrol:** `sudo ls -l /var/backups/harita-crm/dis`

---

## 4. Windows betiği

Depo bu bilgisayardaysa betikler `scripts\windows\` altındadır. Yoksa o iki dosyayı sunucudaki
`/opt/harita-crm/scripts/windows/` klasöründen kopyalayın (içlerinde parola ve adres yoktur).

### 4.1 Sunucuyu bir kez elle tanıyın

Betik, sunucu parmak izi değişirse durur. İlk seferde parmak izini siz onaylarsınız.

Sunucuda:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Windows'ta:

```powershell
sftp -i "$env:USERPROFILE\.ssh\id_ed25519_harita_yedek" yedekci@SUNUCU_ADRESI
```

Ekrandaki parmak izi sunucudakiyle aynıysa `yes` yazın. Sonra:

```
ls
bye
```

`ls` şifreli dosyayı göstermeli (`harita-YYYYMMDD.tar.gpg`). `Permission denied` ise 3.4'teki `chgrp` satırına bakın.
Parola sormamalı. Kabuk (`$`) açılmamalı; açılırsa ForceCommand uygulanmamıştır, 3.3'ü yeniden denetleyin.

### 4.2 İlk indiriş

PowerShell'i deponun (ya da betiklerin durduğu) klasöründe açın:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\yedek-cek.ps1 -Sunucu SUNUCU_ADRESI
```

Dosyalar `%USERPROFILE%\HaritaCRM-Yedek` altına iner. Aynı adlı dosya yerelde varsa ve boyutu sunucudakiyle
aynıysa atlanır. Sunucuda yeniden üretildiyse (boyut farklıysa) yeniden iner. İndirme bitince boyutlar
karşılaştırılır; uyuşmazsa dosya silinir, günlükte hata yazılır ve `.son-cekme` güncellenmez.
`.gecici` gibi başka dosyalar listeyi bozmaz. Ana klasörde en fazla
12 arşiv durur. Buna ek olarak her ayın elimizdeki ilk arşivi `aylik` klasöründe 12 ay saklanır
(o ayın en eski `harita-YYYYMMDD.tar.gpg` dosyası, ana klasördekiler silinmeden önce kopyalanır).
İkisi birden yerelde en çok 24 arşiv eder. Her dosya yaklaşık veritabanı yedeği boyundadır; veritabanı
büyürse bu klasörü de hesaba katın.

Yol `C:\Users\Çağrı\...` gibi Türkçe karakter taşıyorsa betik bunu bozmaz: tam yol alınır, ters bölüler
düz bölüye çevrilir, harfler olduğu gibi SFTP'ye gider.

Bitişte sunucudaki `.son-cekme` tek satır ISO tarih olur.

**Kontrol:** klasörde `.tar.gpg` dosyası ve `yedek-cekme.log` içinde `Tamam` satırı.
Sunucuda `sudo wc -c /var/backups/harita-crm/dis/.son-cekme` sıfırdan büyük bir sayı yazmalı.
Arşiv inmiş ama `.son-cekme` boş kalmışsa `20-yedekci.conf` içindeki `ForceCommand` satırından `-P …` listesini
bütünüyle silin, `sudo sshd -t` sonra `sudo systemctl reload ssh` yapın ve betiği yeniden çalıştırın.
`yedekci` dosyanın sahibi olmadığı için kipini değiştiremez; sağlık da saat damgasına bakmaz. Liste bazı
istemcilerde `put`u başarısız saydırabiliyor.

Başka klasör isterseniz: `-Hedef "D:\Yedekler\Harita"`.

### 4.3 Görev Zamanlayıcı

PowerShell'i **yönetici olarak değil**, kendi kullanıcınızla açın:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\gorev-kaydet.ps1 -Sunucu SUNUCU_ADRESI
```

Görev adı: `Harita CRM dis yedek`. Her pazar 10:00 ve her oturum açılışında çalışır. Bilgisayar uyuyorsa
uyandırılmaz; kaçan pazar çalışması makine uyanınca yapılır. Pil ve priz fark etmez.

**Kontrol:** Görev Zamanlayıcı'yı açın → Görev Zamanlayıcı Kitaplığı → `Harita CRM dis yedek`. Sağ tık → Çalıştır.
Bir iki dakika sonra `yedek-cekme.log` yeni bir `Tamam` satırı almalı.

---

## 5. Arşivi açmak ve geri yükleme provası

Bunu **önce deneme sunucusunda ya da boş bir veritabanında** yapın. `deploy/geri-yukle.sh` hedef veritabanının
yerine yedeği koyar.

### 5.1 Şifreyi açın

PowerShell, yedek klasöründe:

```powershell
cd $env:USERPROFILE\HaritaCRM-Yedek
gpg --output harita-TARIH.tar --decrypt .\harita-TARIH.tar.gpg
mkdir prova -Force
tar -xf harita-TARIH.tar -C prova
```

`TARIH` dosya adındaki sekiz rakamdır (örnek: `20261130`). `gpg` 1.2'de seçtiğiniz parolayı sorar.

`tar` `Cannot connect to C:` derse tam yol kullanmayın; yukarıdaki gibi önce `cd` ile klasöre girin.

`prova` içinde `veritabani.db.gz` ve `.env.production.local` durur. Başka dosya olmamalı (medya yok).

Açılmış dosyalar düz veridir: kişiler, yazışmalar, gizli anahtarlar. Prova bitince silin:

```powershell
Remove-Item -Recurse -Force .\prova, .\harita-TARIH.tar
```

`.tar.gpg` kalsın.

### 5.2 Deneme sunucusuna geri yükleme

`veritabani.db.gz` dosyasını deneme sunucusundaki `yonetici` evine kopyalayın (`scp`). Sonra sunucuda:

```bash
sudo bash /opt/harita-crm/deploy/geri-yukle.sh /home/yonetici/veritabani.db.gz
```

Betik onay ister; `evet` yazın. Web ve işçiyi durdurur, yedeği denetler, mevcut veritabanının bir kopyasını
alır, yedeği yerine koyar, migration çalıştırır, servisleri açar. Ayrıntı `docs/SUNUCU-KURULUM.md` bölüm 13.

`.env.production.local` arşivde, sunucuyu sıfırdan kurmak için durur. Çalışan sunucudaki dosyanın üzerine
körlemesine yazmayın: sunucudaki dosya daha yeni anahtar taşıyor olabilir. İkisini karşılaştırın; yalnız
sunucu yoksa bu kopyayı `/opt/harita-crm/.env.production.local` yapın, sahibi `harita`, kip `600` olsun.

### 5.3 Kendi bilgisayarınızda prova (sunucuya dokunmadan)

Proje klasöründe, geçici bir veritabanı yolu ile:

```powershell
$env:DATABASE_PATH = "$env:USERPROFILE\HaritaCRM-Yedek\prova\deneme.db"
npm run yedek:geri-yukle -- "$env:USERPROFILE\HaritaCRM-Yedek\prova\veritabani.db.gz" --evet
npm run db:migrate
```

`Geri yüklendi:` satırı yeter. Bu dosya canlı sunucudaki veritabanı değildir. Prova bitince `prova` klasörünü silin.

---

## 6. Sağlık

Sunucuda:

```bash
curl -s http://127.0.0.1:3000/api/saglik
```

`dis_yedek` alanı:

| durum | anlam |
|---|---|
| `ok` | Son çekme 8 günün içinde ve en yeni şifreli arşiv 26 saatten yeni |
| `uyari` | Arşiv yok ya da 26 saatten eski (`şifreli arşiv üretilmiyor`), ya da hiç çekilmemiş / 8 günden eski. İkisinden kötü olanı yazılır. 503 olmaz |
| `hata` | İşaret 256 bayttan büyük, tarihi 10 dakikadan fazla ileride, biçimi bozuk ya da okunamadı. Bu da 503 yapmaz |
| `kurulmadi` | Açık anahtar yok. Günlük yedek bundan etkilenmez |

Dışarıdan (alan adıyla) bakan izleme yalnızca `{"durum":"ok"}` görür. `uyari` onu bozmaz.

---

## 7. Sorun giderme

| Belirti | Ne yapılır |
|---|---|
| Günlükte `açık anahtar yok` | 2. adım. `ls /etc/harita-crm/yedek-acik-anahtar.asc` |
| `gpg bulunamadı` ya da `tar bulunamadı` | Ubuntu 24.04'te ikisi de kurulu gelir. `gpg --version`, `tar --version`. Paket eklemeyin; yol bozuksa `which gpg` |
| `setgid değil` | `sudo install -d -o harita -g yedekci -m 2750 /var/backups/harita-crm/dis` sonra `sudo systemctl start harita-yedek` |
| `bad ownership or modes for chroot directory` | `ls -ld / /var /var/chroot /var/chroot/yedekci` hepsi `root root` ve grubu yazılabilir olmamalı (`drwxr-xr-x`). `yedekci` evini chroot yapmayın |
| SFTP boş klasör | `findmnt /var/chroot/yedekci/dis` boşsa `sudo systemctl start var-chroot-yedekci-dis.mount` |
| SFTP `Permission denied` (indirme) | Arşiv `640` ve grup `yedekci` mi? 3.4'teki `find` |
| `.son-cekme` güncellenmiyor | Dosya `harita:yedekci` ve `0620` mi? Klasörün kendisi yedekci'ye yazılmamalı; yalnız bu dosya yazılır. Betik OpenSSH `put` kullanır. İlk çalıştırmada dosya yine boşsa `ForceCommand` satırındaki `-P` listesini bütünüyle kaldırıp ssh'ı yeniden yükleyin (bölüm 4.2). 256 bayttan büyükse sağlık `hata` der; gece yedeği dosyayı boşaltır |
| Windows `Host key verification failed` | 4.1'i yapın. Parmak izi değiştiyse sunucuyu yeniden kurmuşsunuzdur; eski satırı `known_hosts` içinden silip 4.1'i tekrarlayın |
| `OpenSSH istemcisi yok` | 1.1'deki isteğe bağlı özellik |
| Görev `Access is denied` | PowerShell'i yönetici yapmadan, kendi kullanıcınızla `gorev-kaydet.ps1` çalıştırın |
| Sağlık `uyari`, log `Tamam` | İki ayrı denetim var. `şifreli arşiv üretilmiyor` ise gece yedeği 26 saattir arşiv yazmamış. `son çekme` ise işaretin içindeki ISO tarih 8 günden eskidir; saat damgasına bakılmaz |
| `yonetici` SSH giremiyor | Eski oturumdan `sudo rm /etc/ssh/sshd_config.d/20-yedekci.conf && sudo systemctl reload ssh` |

Görevi kaldırmak için:

```powershell
Unregister-ScheduledTask -TaskName "Harita CRM dis yedek" -Confirm:$false
```

Sunucuda `yedekci`yi kapatmak (şifreli kopya üretimi açık anahtar durduğu sürece sürer; çekme biter):

```bash
sudo rm /etc/ssh/sshd_config.d/20-yedekci.conf
sudo sshd -t && sudo systemctl reload ssh
sudo systemctl disable --now var-chroot-yedekci-dis.mount
```

Açık anahtarı silerseniz (`sudo rm /etc/harita-crm/yedek-acik-anahtar.asc`) yeni şifreli kopya üretilmez.
Eski `.tar.gpg` dosyaları durur. Günlük `.db.gz` yedeği etkilenmez.
