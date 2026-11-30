// Şifreli dış yedek: açık anahtar yokken günlük yedek dosyasına dokunulmaz; anahtar varken tar.gpg üretilir,
// içinde yalnızca veritabanı yedeği ve (varsa) ortam dosyası vardır, dis/ altında en fazla 8 arşiv kalır.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { disYedekGun, disYedekOlustur, eskiDisArsivleriSil, SON_CEKME_AZAMI_BAYT, SON_CEKME_SAAT_PAYI_MS, sonCekmeTarihiOku, sonCekmeTasmaSifirla } from "@/server/dis-yedek";

const KOK = path.resolve(__dirname, "..");
const GIT_GPG = "C:\\Program Files\\Git\\usr\\bin\\gpg.exe";
const GIT_BASH = "C:\\Program Files\\Git\\bin\\bash.exe";
const UID_TEST = "Harita Yedek Test <yedek-test@example.invalid>";

const geciciler: string[] = [];
afterEach(() => {
  for (const d of geciciler.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function koku(): string {
  const taban = process.platform === "win32" ? "C:\\Windows\\Temp" : os.tmpdir();
  const d = fs.mkdtempSync(path.join(taban, "harita-dis-"));
  geciciler.push(d);
  return d;
}

describe("disYedekGun", () => {
  it("Europe/Istanbul gününü kullanır (UTC gece yarısından sonra ertesi gün)", () => {
    expect(disYedekGun(new Date("2026-06-15T12:00:00Z"))).toBe("20260615");
    expect(disYedekGun(new Date("2026-06-15T21:30:00Z"))).toBe("20260616");
    expect(disYedekGun(new Date("2026-01-01T00:30:00Z"))).toBe("20260101");
  });
});

describe("eskiDisArsivleriSil", () => {
  it("en yeni 8 arşivi bırakır; işaret dosyasına ve başka adlara dokunmaz", () => {
    const klasor = koku();
    for (let i = 1; i <= 10; i++) fs.writeFileSync(path.join(klasor, `harita-202501${String(i).padStart(2, "0")}.tar.gpg`), "x");
    fs.writeFileSync(path.join(klasor, ".son-cekme"), "");
    fs.writeFileSync(path.join(klasor, "harita-20250111.tar.gpg.gecici"), "yarim");
    fs.writeFileSync(path.join(klasor, "notlar.txt"), "kalir");

    const silinen = eskiDisArsivleriSil(klasor);
    expect(silinen.map((y) => path.basename(y)).sort()).toEqual(["harita-20250101.tar.gpg", "harita-20250102.tar.gpg"]);
    const kalan = fs.readdirSync(klasor).filter((a) => a.endsWith(".tar.gpg")).sort();
    expect(kalan).toHaveLength(8);
    expect(kalan[0]).toBe("harita-20250103.tar.gpg");
    expect(kalan.at(-1)).toBe("harita-20250110.tar.gpg");
    expect(fs.existsSync(path.join(klasor, ".son-cekme"))).toBe(true);
    expect(fs.existsSync(path.join(klasor, "notlar.txt"))).toBe(true);
    expect(fs.existsSync(path.join(klasor, "harita-20250111.tar.gpg.gecici"))).toBe(true);
  });
});

describe("açık anahtar yokken", () => {
  it("günlük yedek dosyasını olduğu gibi bırakır ve şifreli arşiv üretmez", async () => {
    const kok = koku();
    const yedek = path.join(kok, "app-20260615.db.gz");
    fs.writeFileSync(yedek, "veritabani-baytlari");
    const dis = path.join(kok, "dis");
    fs.mkdirSync(dis);
    fs.writeFileSync(path.join(dis, "harita-20250101.tar.gpg"), "eski-arsiv");
    const once = fs.readFileSync(yedek);

    const sonuc = await disYedekOlustur({
      yedekDosyasi: yedek,
      ortamDosyasi: path.join(kok, "yok.env"),
      klasor: dis,
      acikAnahtar: path.join(kok, "olmayan.asc"),
      simdi: new Date("2026-06-15T12:00:00Z"),
    });
    expect(sonuc).toEqual({ atlandi: expect.stringContaining("açık anahtar yok") });
    expect(fs.readFileSync(yedek)).toEqual(once);
    expect(fs.readdirSync(dis)).toEqual(["harita-20250101.tar.gpg"]);
    expect(fs.readFileSync(path.join(dis, "harita-20250101.tar.gpg"), "utf8")).toBe("eski-arsiv");
  });
});

describe("yedek betiği", () => {
  it("şifreli kopya hata verse de süreç yalnızca günlük yedek alınamazsa çıkar", () => {
    const kaynak = fs.readFileSync(path.join(KOK, "scripts", "yedek-al.ts"), "utf8");
    expect(kaynak.match(/process\.exit\(1\)/g)).toHaveLength(1);
    expect(kaynak).toContain("UYARI: şifreli kopya");
    expect(kaynak).toContain("sonCekmeTasmaSifirla");
    const ssh = fs.readFileSync(path.join(KOK, "deploy", "sshd-yedekci.conf"), "utf8");
    const aktif = ssh.split(/\r?\n/).filter((s) => s.trim() && !s.trim().startsWith("#")).join("\n");
    expect(aktif.startsWith("Match User yedekci")).toBe(true);
    expect(aktif).not.toMatch(/^UsePAM /m);
    expect(aktif).not.toMatch(/^Subsystem /m);
    expect(aktif).not.toMatch(/^Match all$/m);
    expect(aktif).toContain("ForceCommand internal-sftp -d /dis -P remove,mkdir,rmdir,rename,posix-rename,symlink,hardlink,readlink");
    expect(aktif).not.toMatch(/setstat|fsetstat|lsetstat/);
    expect(aktif).toContain("ChrootDirectory /var/chroot/yedekci");
    expect(aktif).toContain("AllowTcpForwarding no");
    expect(aktif).toContain("X11Forwarding no");
    expect(aktif).toContain("PermitTTY no");
    expect(ssh).toMatch(/OpenSSH 9\.6/);
    expect(ssh).not.toMatch(/PasswordAuthentication\s+yes/);
    expect(ssh).not.toMatch(/PermitRootLogin\s+yes/);
    const birim = fs.readFileSync(path.join(KOK, "deploy", "var-chroot-yedekci-dis.mount"), "utf8");
    expect(birim).toContain("What=/var/backups/harita-crm/dis");
    expect(birim).toContain("Where=/var/chroot/yedekci/dis");
    expect(birim).toContain("ConditionPathIsDirectory=/var/backups/harita-crm/dis");
    expect(birim).not.toContain("DefaultDependencies=no");
  });
});

describe("son çekme işareti", () => {
  it("yalnızca ISO tarih kabul edilir; 10 dakikadan ileri an reddedilir", () => {
    const simdi = new Date("2026-11-15T10:00:00.000Z");
    const sinir = new Date(simdi.getTime() + SON_CEKME_SAAT_PAYI_MS);
    const fazla = new Date(sinir.getTime() + 1);
    expect(sonCekmeTarihiOku("2026-11-14T10:00:00.1234567Z\n", simdi)).toEqual({ tarih: new Date("2026-11-14T10:00:00.123Z") });
    expect(sonCekmeTarihiOku(sinir.toISOString(), simdi)).toEqual({ tarih: sinir });
    expect(sonCekmeTarihiOku(fazla.toISOString(), simdi)).toEqual({ hata: "gelecek" });
    expect(sonCekmeTarihiOku("2099-01-01T00:00:00.000Z", simdi)).toEqual({ hata: "gelecek" });
    expect(sonCekmeTarihiOku("2026-11-14", simdi)).toEqual({ hata: "bicim" });
    expect(sonCekmeTarihiOku("2026-02-31T00:00:00.000Z", simdi)).toEqual({ hata: "bicim" });
  });

  it("256 bayttan büyük dosyayı boşaltır, sınırdaki dosyaya dokunmaz", () => {
    const klasor = fs.mkdtempSync(path.join(os.tmpdir(), "harita-son-cekme-"));
    try {
      const yol = path.join(klasor, ".son-cekme");
      fs.writeFileSync(yol, "x".repeat(SON_CEKME_AZAMI_BAYT));
      expect(sonCekmeTasmaSifirla(klasor)).toBe(false);
      expect(fs.statSync(yol).size).toBe(SON_CEKME_AZAMI_BAYT);
      fs.writeFileSync(yol, "x".repeat(SON_CEKME_AZAMI_BAYT + 1));
      expect(sonCekmeTasmaSifirla(klasor)).toBe(true);
      expect(fs.statSync(yol).size).toBe(0);
      expect(sonCekmeTasmaSifirla(path.join(klasor, "yok"))).toBe(false);
    } finally {
      fs.rmSync(klasor, { recursive: true, force: true });
    }
  });
});

type Arac = { gpg: string; bash: string | null };

function araclariBul(): Arac | null {
  if (process.platform === "win32" && fs.existsSync(GIT_GPG) && fs.existsSync(GIT_BASH)) return { gpg: GIT_GPG, bash: GIT_BASH };
  if (spawnSync("gpg", ["--version"], { encoding: "utf8" }).status === 0) return { gpg: "gpg", bash: null };
  return null;
}

const arac = araclariBul();
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

function bashCalistir(bash: string, komut: string): string {
  const r = spawnSync(bash, ["-c", komut], { encoding: "utf8" });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || "bash hata").slice(0, 800));
  return r.stdout;
}

describe.skipIf(!arac)("gpg ile şifreli arşiv", { timeout: 120_000 }, () => {
  const home = `/tmp/harita-dis-${process.pid}`;
  let pub = "";
  const artan: string[] = [];

  afterAll(() => {
    if (arac?.bash) bashCalistir(arac.bash, `rm -rf ${q(home)}`);
    else if (fs.existsSync(home)) fs.rmSync(home, { recursive: true, force: true });
    for (const d of artan.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  function hazirla() {
    if (!arac) return;
    const taban = process.platform === "win32" ? "C:\\Windows\\Temp" : os.tmpdir();
    const kok = fs.mkdtempSync(path.join(taban, "harita-dis-anahtar-"));
    artan.push(kok);
    if (arac.bash) {
      bashCalistir(
        arac.bash,
        `rm -rf ${q(home)} && mkdir -p ${q(home)} && gpg --batch --pinentry-mode loopback --passphrase '' --homedir ${q(home)} --quick-gen-key ${q(UID_TEST)} default default never && gpg --batch --homedir ${q(home)} --armor --export --output ${q(`${home}/pub.asc`)} ${q(UID_TEST)}`,
      );
      pub = path.join(kok, "pub.asc");
      fs.writeFileSync(pub, bashCalistir(arac.bash, `cat ${q(`${home}/pub.asc`)}`));
      return;
    }
    const ev = path.join(kok, "gnupg");
    fs.mkdirSync(ev, { mode: 0o700 });
    const uret = spawnSync(arac.gpg, [
      "--batch", "--pinentry-mode", "loopback", "--passphrase", "",
      "--homedir", ev,
      "--quick-gen-key", UID_TEST, "default", "default", "never",
    ], { encoding: "utf8" });
    if (uret.status !== 0) throw new Error(uret.stderr);
    pub = path.join(kok, "pub.asc");
    const disa = spawnSync(arac.gpg, ["--batch", "--homedir", ev, "--armor", "--export", "--output", pub, UID_TEST], { encoding: "utf8" });
    if (disa.status !== 0) throw new Error(disa.stderr);
    (arac as Arac & { ev?: string }).ev = ev;
  }

  function coz(gpgDosya: string, tarCikti: string) {
    if (!arac) throw new Error("gpg yok");
    if (arac.bash) {
      const kaynak = bashCalistir(arac.bash, `cygpath -u ${q(gpgDosya)}`).trim();
      const hedef = bashCalistir(arac.bash, `cygpath -u ${q(tarCikti)}`).trim();
      bashCalistir(
        arac.bash,
        `gpg --batch --yes --pinentry-mode loopback --passphrase '' --homedir ${q(home)} --output ${q(hedef)} --decrypt ${q(kaynak)}`,
      );
      return;
    }
    const ev = (arac as Arac & { ev?: string }).ev!;
    const r = spawnSync(arac.gpg, [
      "--batch", "--yes", "--pinentry-mode", "loopback", "--passphrase", "",
      "--homedir", ev, "--output", tarCikti, "--decrypt", gpgDosya,
    ], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(r.stderr);
  }

  function ac(tarDosya: string): string[] {
    const dizin = path.dirname(tarDosya);
    const ad = path.basename(tarDosya);
    const r = spawnSync("tar", ["-tf", ad], { cwd: dizin, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.split(/\r?\n/).map((s) => s.replace(/^\.\//, "")).filter(Boolean).sort();
  }

  it("anahtar varken arşivi üretir, ortam ve veritabanını taşır, 8 arşivden fazlasını siler", async () => {
    hazirla();
    const kok = koku();
    const yedek = path.join(kok, "app.db.gz");
    const ortam = path.join(kok, ".env.production.local");
    fs.writeFileSync(yedek, "VERITABANI-ICERIK");
    fs.writeFileSync(ortam, "GIZLI=1\n");
    const yedekOnce = fs.readFileSync(yedek);
    const dis = path.join(kok, "dis");
    fs.mkdirSync(dis);
    for (let i = 1; i <= 9; i++) fs.writeFileSync(path.join(dis, `harita-202501${String(i).padStart(2, "0")}.tar.gpg`), "eski");
    fs.writeFileSync(path.join(dis, ".son-cekme"), "eski-isaret\n");

    const sonuc = await disYedekOlustur({
      yedekDosyasi: yedek,
      ortamDosyasi: ortam,
      klasor: dis,
      acikAnahtar: pub,
      simdi: new Date("2026-06-15T12:00:00Z"),
      gpg: arac!.gpg,
      geciciKok: kok,
    });
    expect("atlandi" in sonuc).toBe(false);
    if ("atlandi" in sonuc) return;
    expect(path.basename(sonuc.yol)).toBe("harita-20260615.tar.gpg");
    expect(sonuc.ortamVar).toBe(true);
    expect(fs.readFileSync(yedek)).toEqual(yedekOnce);
    const arsivler = fs.readdirSync(dis).filter((a) => a.endsWith(".tar.gpg")).sort();
    expect(arsivler).toHaveLength(8);
    expect(arsivler).toContain("harita-20260615.tar.gpg");
    expect(arsivler).not.toContain("harita-20250101.tar.gpg");
    expect(arsivler).not.toContain("harita-20250102.tar.gpg");
    expect(fs.readFileSync(path.join(dis, ".son-cekme"), "utf8")).toBe("eski-isaret\n");
    expect(fs.readdirSync(dis).some((a) => a.endsWith(".gecici"))).toBe(false);

    const tar = path.join(kok, "acilan.tar");
    coz(sonuc.yol, tar);
    expect(ac(tar)).toEqual([".env.production.local", "veritabani.db.gz"]);
    const acilan = path.join(kok, "acilan");
    fs.mkdirSync(acilan);
    const cik = spawnSync("tar", ["-xf", path.basename(tar), "-C", "acilan"], { cwd: kok, encoding: "utf8" });
    expect(cik.status, cik.stderr).toBe(0);
    expect(fs.readFileSync(path.join(acilan, "veritabani.db.gz"), "utf8")).toBe("VERITABANI-ICERIK");
    expect(fs.readFileSync(path.join(acilan, ".env.production.local"), "utf8")).toBe("GIZLI=1\n");
    expect(fs.readdirSync(acilan).sort()).toEqual([".env.production.local", "veritabani.db.gz"]);
  }, 120_000);

  it("ortam dosyası yoksa yalnızca veritabanı yedeğini şifreler", async () => {
    if (!pub) hazirla();
    const kok = koku();
    const yedek = path.join(kok, "app.db.gz");
    fs.writeFileSync(yedek, "SADECE-DB");
    const dis = path.join(kok, "dis");
    const sonuc = await disYedekOlustur({
      yedekDosyasi: yedek,
      ortamDosyasi: path.join(kok, "yok.env"),
      klasor: dis,
      acikAnahtar: pub,
      simdi: new Date("2026-07-01T12:00:00Z"),
      gpg: arac!.gpg,
      geciciKok: kok,
    });
    if ("atlandi" in sonuc) throw new Error(sonuc.atlandi);
    const tar = path.join(kok, "tek.tar");
    coz(sonuc.yol, tar);
    expect(ac(tar)).toEqual(["veritabani.db.gz"]);
  }, 120_000);

  it("bozuk açık anahtar günlük yedeği ve eski arşivi bozmaz", async () => {
    const kok = koku();
    const yedek = path.join(kok, "app.db.gz");
    fs.writeFileSync(yedek, "SAGLAM");
    const anahtar = path.join(kok, "bozuk.asc");
    fs.writeFileSync(anahtar, "-----BEGIN PGP PUBLIC KEY BLOCK-----\nbu anahtar degil\n-----END PGP PUBLIC KEY BLOCK-----\n");
    const dis = path.join(kok, "dis");
    fs.mkdirSync(dis);
    fs.writeFileSync(path.join(dis, "harita-20240101.tar.gpg"), "duruyor");
    await expect(disYedekOlustur({
      yedekDosyasi: yedek,
      ortamDosyasi: path.join(kok, "yok.env"),
      klasor: dis,
      acikAnahtar: anahtar,
      simdi: new Date("2026-08-01T12:00:00Z"),
      gpg: arac!.gpg,
      geciciKok: kok,
    })).rejects.toThrow(/gpg/);
    expect(fs.readFileSync(yedek, "utf8")).toBe("SAGLAM");
    expect(fs.readdirSync(dis).filter((a) => a.endsWith(".tar.gpg"))).toEqual(["harita-20240101.tar.gpg"]);
    expect(fs.readdirSync(dis).some((a) => a.includes("gecici"))).toBe(false);
  }, 60_000);
});
