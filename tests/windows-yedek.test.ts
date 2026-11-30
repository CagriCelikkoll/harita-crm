// Windows çekme betikleri: bu makinede sftp oturumu açılmaz. Sözdizimi ve parametre adları denetlenir.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const KOK = path.resolve(__dirname, "..", "scripts", "windows");
const powershell = process.platform === "win32" ? "powershell.exe" : "powershell";
const psVar = spawnSync(powershell, ["-NoProfile", "-Command", "Write-Output ok"], { encoding: "utf8" }).stdout.trim() === "ok";

function coz(dosya: string): { kod: number; satirlar: string[]; cikti: string } {
  const denetci = path.join(os.tmpdir(), `harita-ps-denet-${process.pid}.ps1`);
  const icerik = [
    "param([string]$Yol)",
    "$h = $null",
    "$t = $null",
    "$ast = [System.Management.Automation.Language.Parser]::ParseFile($Yol, [ref]$t, [ref]$h)",
    "if ($h -and @($h).Count -gt 0) {",
    "  @($h) | ForEach-Object { Write-Output $_.ToString() }",
    "  exit 1",
    "}",
    "if ($ast.ParamBlock) {",
    "  $ast.ParamBlock.Parameters | ForEach-Object { Write-Output $_.Name.VariablePath.UserPath }",
    "}",
    "exit 0",
    "",
  ].join("\r\n");
  fs.writeFileSync(denetci, `\uFEFF${icerik}`, "utf8");
  try {
    const r = spawnSync(powershell, ["-NoProfile", "-File", denetci, dosya], { encoding: "utf8" });
    return { kod: r.status ?? 1, satirlar: r.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean), cikti: `${r.stdout}\n${r.stderr}` };
  } finally {
    fs.rmSync(denetci, { force: true });
  }
}

describe.skipIf(!psVar)("windows yedek betikleri", () => {
  it("yedek-cek.ps1 sözdizimi geçerli, zorunlu parametreler duruyor", () => {
    const dosya = path.join(KOK, "yedek-cek.ps1");
    const kaynak = fs.readFileSync(dosya, "utf8");
    const r = coz(dosya);
    expect(r.cikti, r.cikti).not.toMatch(/ParseException|hata/);
    expect(r.kod, r.cikti).toBe(0);
    expect(r.satirlar).toEqual(expect.arrayContaining(["Sunucu", "Kullanici", "Anahtar", "Hedef", "Saklama", "UzakDizin"]));
    expect(kaynak).toContain("HaritaCRM-Yedek");
    expect(kaynak).toContain(".son-cekme");
    expect(kaynak).toContain("StrictHostKeyChecking=yes");
    expect(kaynak).toContain('$ErrorActionPreference = "Continue"');
    expect(kaynak).toContain("$LASTEXITCODE");
    expect(kaynak).toContain("ConvertTo-SftpYol");
    expect(kaynak).toContain("Get-AylikTutulacak");
    expect(kaynak).toContain("aylik");
    expect(kaynak).not.toMatch(/\d{1,3}(\.\d{1,3}){3}/);
    expect(kaynak).not.toContain("BEGIN OPENSSH PRIVATE KEY");
    expect(kaynak).not.toContain("BEGIN PGP PRIVATE KEY");
  });

  it("Türkçe yol korunur; her ayın ilk arşivi 12 ay tutulur", () => {
    const betik = path.join(KOK, "yedek-cek.ps1");
    const cikti = path.join(os.tmpdir(), `harita-aylik-${process.pid}.txt`);
    const govde = [
      "$ErrorActionPreference = 'Stop'",
      `. '${betik.replace(/'/g, "''")}' -Sunucu localhost`,
      "$yol = ConvertTo-SftpYol -Yol 'C:\\Users\\Çağrı\\HaritaCRM-Yedek\\harita-20261130.tar.gpg'",
      "$tut = @(Get-AylikTutulacak -Adlar @(",
      "  'harita-20251101.tar.gpg',",
      "  'harita-20251115.tar.gpg',",
      "  'harita-20251201.tar.gpg',",
      "  'harita-20251220.tar.gpg',",
      "  'harita-20261102.tar.gpg',",
      "  'harita-20261130.tar.gpg',",
      "  'notlar.txt'",
      ") -Bugun ([datetime]'2026-11-30') -AySayisi 12)",
      "$utf8 = New-Object System.Text.UTF8Encoding $false",
      `[System.IO.File]::WriteAllLines('${cikti.replace(/'/g, "''")}', @($yol) + $tut, $utf8)`,
      "",
    ].join("\r\n");
    const denetci = path.join(os.tmpdir(), `harita-ps-aylik-${process.pid}.ps1`);
    fs.writeFileSync(denetci, `\uFEFF${govde}`, "utf8");
    try {
      const r = spawnSync(powershell, ["-NoProfile", "-File", denetci], { encoding: "utf8" });
      expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
      const satirlar = fs.readFileSync(cikti, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      expect(satirlar[0]).toBe("C:/Users/Çağrı/HaritaCRM-Yedek/harita-20261130.tar.gpg");
      expect(satirlar.slice(1)).toEqual(["harita-20251201.tar.gpg", "harita-20261102.tar.gpg"]);
    } finally {
      fs.rmSync(denetci, { force: true });
      fs.rmSync(cikti, { force: true });
    }
  });

  it("ls -l yalnızca tam arşiv adını alır; boyut uyuşmazsa dosya silinir", () => {
    const betik = path.join(KOK, "yedek-cek.ps1");
    const cikti = path.join(os.tmpdir(), `harita-ls-${process.pid}.txt`);
    const deneme = path.join(os.tmpdir(), `harita-boyut-${process.pid}.bin`);
    const govde = [
      "$ErrorActionPreference = 'Stop'",
      `. '${betik.replace(/'/g, "''")}' -Sunucu localhost`,
      "$liste = @'",
      "-rw-r-----    1 harita   yedekci      4096 Nov 30 06:33 harita-20261130.tar.gpg",
      "-rw-------    1 harita   yedekci       128 Nov 30 06:33 harita-20261130.tar.gpg.gecici",
      "-rw-rw----    1 harita   yedekci        32 Nov 30 06:33 .son-cekme",
      "notlar.txt",
      "'@",
      "$arsiv = @(Get-UzakArsivler -Liste $liste)",
      "if ($arsiv.Count -ne 1) { throw \"adet $($arsiv.Count)\" }",
      "if ($arsiv[0].Ad -ne 'harita-20261130.tar.gpg' -or $arsiv[0].Boyut -ne 4096) { throw 'ayristirma' }",
      `$deneme = '${deneme.replace(/'/g, "''")}'`,
      "[System.IO.File]::WriteAllBytes($deneme, (New-Object byte[] 4))",
      "Test-IndirmeBoyutu -Yol $deneme -Beklenen 4",
      "if (-not (Test-Path -LiteralPath $deneme)) { throw 'dosya durmali' }",
      "$silindi = $false",
      "try { Test-IndirmeBoyutu -Yol $deneme -Beklenen 9 } catch { $silindi = $true }",
      "if (-not $silindi -or (Test-Path -LiteralPath $deneme)) { throw 'uyusmazlik silinmedi' }",
      "$utf8 = New-Object System.Text.UTF8Encoding $false",
      `[System.IO.File]::WriteAllText('${cikti.replace(/'/g, "''")}', 'tamam', $utf8)`,
      "",
    ].join("\r\n");
    const denetci = path.join(os.tmpdir(), `harita-ps-ls-${process.pid}.ps1`);
    fs.writeFileSync(denetci, `\uFEFF${govde}`, "utf8");
    try {
      const r = spawnSync(powershell, ["-NoProfile", "-File", denetci], { encoding: "utf8" });
      expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
      expect(fs.readFileSync(cikti, "utf8")).toBe("tamam");
    } finally {
      fs.rmSync(denetci, { force: true });
      fs.rmSync(cikti, { force: true });
      fs.rmSync(deneme, { force: true });
    }
  });

  it("gorev-kaydet.ps1 sözdizimi geçerli; haftalık, oturum açılışı, uyandırmama", () => {
    const dosya = path.join(KOK, "gorev-kaydet.ps1");
    const kaynak = fs.readFileSync(dosya, "utf8");
    const r = coz(dosya);
    expect(r.kod, r.cikti).toBe(0);
    expect(r.satirlar).toEqual(expect.arrayContaining(["Sunucu", "Hedef", "GorevAdi"]));
    expect(kaynak).toContain("-Weekly");
    expect(kaynak).toContain("-AtLogOn");
    expect(kaynak).toContain("-WakeToRun:$false");
    expect(kaynak).toContain("-StartWhenAvailable");
    expect(kaynak).toContain("-WindowStyle Hidden");
    expect(kaynak).toContain("-NonInteractive");
    expect(kaynak).not.toMatch(/\d{1,3}(\.\d{1,3}){3}/);
    expect(kaynak).not.toContain("BEGIN OPENSSH PRIVATE KEY");
  });
});
