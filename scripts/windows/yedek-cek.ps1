# Sunucudaki şifreli yedekleri (harita-YYYYMMDD.tar.gpg) bu bilgisayara indirir.
# Windows'un kendi OpenSSH istemcisi (sftp) kullanılır. Ayrıntı: docs/DIS-YEDEK.md
#
# Sunucu, yedekci kullanıcısını chroot içinde /dis dizinine bırakır (internal-sftp -d /dis).
# Bu yüzden -UzakDizin varsayılanı "." dir. -d kullanılmadıysa -UzakDizin dis verin.
#
# Zaten inmiş dosyalar atlanır. İndirme yarım kalırsa .kismi silinir, ertesi sefer yeniden alınır.
# Ana klasörde en fazla -Saklama (varsayılan 12) arşiv durur. Ek olarak her ayın ilk arşivi
# aylik\ altında 12 ay saklanır. Başarılı bitişte sunucudaki .son-cekme üzerine tek satır ISO
# tarih yazılır; sağlık bu içeriğe bakar, dosyanın saat damgasına değil.
#
# Türkçe karakterli profil yolu (C:\Users\Çağrı\...) ConvertTo-SftpYol ile düz bölüye çevrilir;
# harfler olduğu gibi kalır. Betik UTF-8 BOM ile durmalıdır (Windows PowerShell 5.1).
#
# Nokta ile yüklenirse (test) yalnız işlevler tanımlanır, sunucuya bağlanılmaz.
#
# Örnek:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\yedek-cek.ps1 -Sunucu SUNUCU_ADRESI
param(
  [Parameter(Mandatory = $true)]
  [string]$Sunucu,

  [string]$Kullanici = "yedekci",

  [int]$Port = 22,

  [string]$Anahtar = $(Join-Path $env:USERPROFILE ".ssh\id_ed25519_harita_yedek"),

  [string]$Hedef = $(Join-Path $env:USERPROFILE "HaritaCRM-Yedek"),

  [int]$Saklama = 12,

  [string]$UzakDizin = "."
)

function ConvertTo-SftpYol {
  param([Parameter(Mandatory = $true)][string]$Yol)
  if ([string]::IsNullOrWhiteSpace($Yol)) { throw "Yol boş." }
  $tam = [System.IO.Path]::GetFullPath($Yol)
  if ($tam.Contains('"')) { throw "Yolda çift tırnak olamaz." }
  return $tam.Replace('\', '/')
}

function Get-UzakArsivler {
  param([string]$Liste)
  $secilen = @{}
  foreach ($satir in ($Liste -split '\r?\n')) {
    $satir = $satir.Trim()
    if ($satir -notmatch '^\S+\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\d+\s+\S+\s+(\S+)$') { continue }
    $boyut = [long]$Matches[1]
    $ad = [string]$Matches[2]
    if ($ad -notmatch '^harita-\d{8}\.tar\.gpg$') { continue }
    $secilen[$ad] = $boyut
  }
  foreach ($ad in @($secilen.Keys | Sort-Object)) {
    [pscustomobject]@{ Ad = [string]$ad; Boyut = [long]$secilen[$ad] }
  }
}

function Test-IndirmeBoyutu {
  param([Parameter(Mandatory = $true)][string]$Yol, [Parameter(Mandatory = $true)][long]$Beklenen)
  $boy = (Get-Item -LiteralPath $Yol).Length
  if ($boy -ne $Beklenen) {
    [System.IO.File]::Delete($Yol)
    throw "Boyut uyuşmadı: indirilen $boy bayt, sunucu $Beklenen bayt."
  }
}

function Get-AylikTutulacak {
  param(
    [AllowEmptyCollection()]
    [string[]]$Adlar = @(),
    [datetime]$Bugun = (Get-Date),
    [int]$AySayisi = 12
  )
  if ($AySayisi -lt 1) { return @() }
  $sinir = $Bugun.Date.AddMonths(-($AySayisi - 1))
  $sinirAy = ($sinir.Year * 12) + $sinir.Month
  $secilen = @{}
  foreach ($ad in @($Adlar)) {
    if ($ad -notmatch '^harita-(\d{4})(\d{2})(\d{2})\.tar\.gpg$') { continue }
    $ayNo = ([int]$Matches[1] * 12) + [int]$Matches[2]
    if ($ayNo -lt $sinirAy) { continue }
    $var = [string]$secilen[$ayNo]
    if (-not $var -or ($ad -lt $var)) { $secilen[$ayNo] = $ad }
  }
  $liste = New-Object System.Collections.Generic.List[string]
  foreach ($anahtar in @($secilen.Keys)) { [void]$liste.Add([string]$secilen[$anahtar]) }
  return @($liste | Sort-Object)
}

function Yaz-Gunluk([string]$Mesaj) {
  $satir = "{0} {1}" -f (Get-Date).ToString("yyyy-MM-dd HH:mm:ss"), $Mesaj
  Write-Host $satir
  if ($script:HedefHazir) {
    $yol = Join-Path $Hedef "yedek-cekme.log"
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::AppendAllText($yol, $satir + "`r`n", $utf8)
  }
}

function Sftp-Calistir([string[]]$Satirlar) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  $batch = Join-Path $env:TEMP ("harita-sftp-" + [guid]::NewGuid().ToString("n") + ".txt")
  try {
    [System.IO.File]::WriteAllLines($batch, $Satirlar, $utf8)
    $arg = @(
      "-i", $Anahtar,
      "-P", "$Port",
      "-o", "BatchMode=yes",
      "-o", "StrictHostKeyChecking=yes",
      "-o", "IdentitiesOnly=yes",
      "-o", "PasswordAuthentication=no",
      "-b", $batch,
      "${Kullanici}@${Sunucu}"
    )
    # Windows PowerShell 5.1: Stop iken yerel komutun stderr'i (2>&1) ErrorRecord olur ve
    # $LASTEXITCODE okunmadan betiği keser. Çıkış kodu tek ölçüttür; stderr başarıda da yazılabilir.
    $onceki = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      $cikti = & $script:Sftp @arg 2>&1
      $kod = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $onceki
    }
    $metin = (@($cikti) | ForEach-Object { "$_" }) -join "`n"
    if ($kod -ne 0) {
      throw "sftp çıkış kodu ${kod}: $($metin.Trim())"
    }
    return $metin
  } finally {
    Remove-Item -LiteralPath $batch -Force -ErrorAction SilentlyContinue
  }
}

if ($MyInvocation.InvocationName -eq '.') { return }

$ErrorActionPreference = "Stop"
$script:HedefHazir = $false
try {
  if ($Sunucu -notmatch '^[A-Za-z0-9]([A-Za-z0-9.-]{0,253}[A-Za-z0-9])?$') {
    throw "Sunucu adresi yalnızca harf, rakam, nokta ve tire olabilir."
  }
  if ($Kullanici -notmatch '^[a-z_][a-z0-9_-]{0,31}$') {
    throw "Kullanıcı adı geçersiz."
  }
  if ($Port -lt 1 -or $Port -gt 65535) {
    throw "Port 1 ile 65535 arasında olmalı."
  }
  if ($Saklama -lt 1 -or $Saklama -gt 100) {
    throw "Saklama adedi 1 ile 100 arasında olmalı."
  }
  if ($UzakDizin -ne "." -and ($UzakDizin -notmatch '^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$' -or $UzakDizin -match '\.\.')) {
    throw "Uzak dizin geçersiz."
  }
  if (-not (Test-Path -LiteralPath $Anahtar -PathType Leaf)) {
    throw "SSH anahtarı bulunamadı: $Anahtar"
  }

  $aday = Join-Path $env:WINDIR "System32\OpenSSH\sftp.exe"
  if (Test-Path -LiteralPath $aday) {
    $script:Sftp = $aday
  } else {
    $bulunan = Get-Command sftp -ErrorAction SilentlyContinue
    if (-not $bulunan) {
      throw "OpenSSH istemcisi yok. Ayarlar, Uygulamalar, İsteğe bağlı özellikler: OpenSSH İstemcisi."
    }
    $script:Sftp = $bulunan.Source
  }

  New-Item -ItemType Directory -Force -Path $Hedef | Out-Null
  $script:HedefHazir = $true
  Get-ChildItem -LiteralPath $Hedef -Filter "*.tar.gpg.kismi" -File -ErrorAction SilentlyContinue |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }

  $onEk = @()
  if ($UzakDizin -ne ".") { $onEk += "cd $UzakDizin" }
  Yaz-Gunluk "Listeleniyor: ${Kullanici}@${Sunucu}"
  $liste = Sftp-Calistir ($onEk + @("ls -l"))
  # @() şart: tek sonuç PowerShell'de dizi olmaktan çıkar, foreach harf harf döner.
  # Yalnızca tam adı harita-YYYYMMDD.tar.gpg olan satırlar. .gecici ve .son-cekme yok sayılır.
  $uzak = @(Get-UzakArsivler -Liste $liste)
  if (-not $uzak -or $uzak.Count -eq 0) {
    throw "Sunucuda harita-YYYYMMDD.tar.gpg yok. Açık anahtar ve günlük yedek duruyor mu? (docs/DIS-YEDEK.md)"
  }

  $yeni = 0
  foreach ($arsiv in $uzak) {
    $ad = [string]$arsiv.Ad
    $uzakBoyut = [long]$arsiv.Boyut
    $yerel = Join-Path $Hedef $ad
    if ((Test-Path -LiteralPath $yerel) -and (Get-Item -LiteralPath $yerel).Length -eq $uzakBoyut) {
      Yaz-Gunluk "Atlandı (yerelde var, boyut aynı): $ad"
      continue
    }
    $kismi = "$yerel.kismi"
    $kismiSftp = ConvertTo-SftpYol -Yol $kismi
    if (Test-Path -LiteralPath $yerel) { Yaz-Gunluk "Yeniden indiriliyor (boyut değişti): $ad" }
    else { Yaz-Gunluk "İndiriliyor: $ad" }
    try {
      Sftp-Calistir ($onEk + @("get $ad `"$kismiSftp`"")) | Out-Null
      if (-not (Test-Path -LiteralPath $kismi) -or (Get-Item -LiteralPath $kismi).Length -eq 0) {
        throw "dosya inmedi"
      }
      Test-IndirmeBoyutu -Yol $kismi -Beklenen $uzakBoyut
      Move-Item -LiteralPath $kismi -Destination $yerel -Force
      $yeni++
    } catch {
      Remove-Item -LiteralPath $kismi -Force -ErrorAction SilentlyContinue
      throw "İndirilemedi ($ad): $($_.Exception.Message)"
    }
  }

  $aylikKlasor = Join-Path $Hedef "aylik"
  New-Item -ItemType Directory -Force -Path $aylikKlasor | Out-Null
  $yerelAdlar = @(Get-ChildItem -LiteralPath $Hedef -File |
    Where-Object { $_.Name -match '^harita-\d{8}\.tar\.gpg$' } |
    ForEach-Object { $_.Name })
  $aylikAdlar = @(Get-ChildItem -LiteralPath $aylikKlasor -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^harita-\d{8}\.tar\.gpg$' } |
    ForEach-Object { $_.Name })
  $aylikTut = @(Get-AylikTutulacak -Adlar @($yerelAdlar + $aylikAdlar) -Bugun (Get-Date) -AySayisi 12)
  foreach ($ad in $aylikTut) {
    $kaynak = Join-Path $Hedef $ad
    $aylikHedef = Join-Path $aylikKlasor $ad
    if ((Test-Path -LiteralPath $kaynak) -and -not (Test-Path -LiteralPath $aylikHedef)) {
      Copy-Item -LiteralPath $kaynak -Destination $aylikHedef
      Yaz-Gunluk "Aylık kopya: $ad"
    }
  }

  $yereller = @(Get-ChildItem -LiteralPath $Hedef -File |
    Where-Object { $_.Name -match '^harita-\d{8}\.tar\.gpg$' } |
    Sort-Object Name -Descending)
  $fazla = @($yereller | Select-Object -Skip $Saklama)
  foreach ($eski in $fazla) {
    Remove-Item -LiteralPath $eski.FullName -Force
    Yaz-Gunluk "Eski arşiv silindi: $($eski.Name)"
  }
  foreach ($eskiAylik in @(Get-ChildItem -LiteralPath $aylikKlasor -File -ErrorAction SilentlyContinue)) {
    if ($eskiAylik.Name -match '^harita-\d{8}\.tar\.gpg$' -and ($aylikTut -notcontains $eskiAylik.Name)) {
      Remove-Item -LiteralPath $eskiAylik.FullName -Force
      Yaz-Gunluk "Aylık arşiv silindi: $($eskiAylik.Name)"
    }
  }

  $isaret = Join-Path $Hedef ".son-cekme-gonder"
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($isaret, (Get-Date).ToUniversalTime().ToString("o") + "`n", $utf8)
  $isaretSftp = ConvertTo-SftpYol -Yol $isaret
  Sftp-Calistir ($onEk + @("put `"$isaretSftp`" .son-cekme")) | Out-Null
  Remove-Item -LiteralPath $isaret -Force -ErrorAction SilentlyContinue
  Yaz-Gunluk "Tamam. Yeni: $yeni, sunucudaki: $($uzak.Count). Son çekme işareti yazıldı."
  exit 0
} catch {
  Yaz-Gunluk "HATA: $($_.Exception.Message)"
  exit 1
}
