# yedek-cek.ps1 için Görev Zamanlayıcı kaydı: her pazar 10:00 ve her oturum açılışında.
# Bilgisayar uyurken çalıştırılmaz ve uyandırmak için açılmaz. Pazar çalışması kaçtıysa
# (makine uyuyordu) bir sonraki uyanışta telafi edilir. İki tetik çakışırsa ikincisi bekler.
#
# Görevi kendiniz çalıştırırsınız; bu betik yalnızca kaydı yazar. Yönetici olarak açmayın:
# görev sizin kullanıcınızla, sizin SSH anahtarınızla çalışsın.
#
# Örnek:
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\gorev-kaydet.ps1 -Sunucu SUNUCU_ADRESI
param(
  [Parameter(Mandatory = $true)]
  [string]$Sunucu,

  [string]$Kullanici = "yedekci",

  [int]$Port = 22,

  [string]$Anahtar = $(Join-Path $env:USERPROFILE ".ssh\id_ed25519_harita_yedek"),

  [string]$Hedef = $(Join-Path $env:USERPROFILE "HaritaCRM-Yedek"),

  [int]$Saklama = 12,

  [string]$UzakDizin = ".",

  [string]$GorevAdi = "Harita CRM dis yedek"
)

$ErrorActionPreference = "Stop"

if ($Sunucu -notmatch '^[A-Za-z0-9]([A-Za-z0-9.-]{0,253}[A-Za-z0-9])?$') {
  throw "Sunucu adresi yalnızca harf, rakam, nokta ve tire olabilir."
}
if ($Kullanici -notmatch '^[a-z_][a-z0-9_-]{0,31}$') {
  throw "Kullanıcı adı geçersiz."
}
if ($Port -lt 1 -or $Port -gt 65535) { throw "Port geçersiz." }
if ($Saklama -lt 1 -or $Saklama -gt 100) { throw "Saklama adedi geçersiz." }
if ($GorevAdi -notmatch '^[A-Za-z0-9][A-Za-z0-9 ._-]{0,80}$') { throw "Görev adı geçersiz." }

if (-not (Get-Command Register-ScheduledTask -ErrorAction SilentlyContinue)) {
  throw "Görev Zamanlayıcı cmdlet'i yok. Windows PowerShell ile çalıştırın."
}

$betik = Join-Path $PSScriptRoot "yedek-cek.ps1"
if (-not (Test-Path -LiteralPath $betik -PathType Leaf)) {
  throw "yedek-cek.ps1 bulunamadı: $betik"
}

$arguman = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$betik`" -Sunucu $Sunucu -Kullanici $Kullanici -Port $Port -Saklama $Saklama -UzakDizin $UzakDizin -Anahtar `"$Anahtar`" -Hedef `"$Hedef`""
$eylem = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arguman
$haftalik = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At "10:00"
$oturum = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$ayar = New-ScheduledTaskSettingsSet -WakeToRun:$false -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45)
$asil = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $GorevAdi -Action $eylem -Trigger @($haftalik, $oturum) -Settings $ayar -Principal $asil -Description "Harita CRM şifreli yedeklerini sunucudan indirir. Bilgisayarı uyandırmaz." -Force | Out-Null

Write-Host "Görev kaydedildi: $GorevAdi"
Write-Host "Pazar 10:00 ve her oturum açılışında. Makine uyuyorsa uyandırılmaz; kaçan pazar çalışması uyanınca yapılır."
Write-Host "İlk indirmenin elle yapılması gerekir (sunucu parmak izi bir kez onaylanır). docs/DIS-YEDEK.md"
