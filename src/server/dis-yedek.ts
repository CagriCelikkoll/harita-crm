// Sunucu dışı şifreli yedek. Günlük yedek (scripts/yedek-al.ts) başarılı olduktan sonra çağrılır.
//
// Veritabanı yedeği (.db.gz) ile .env.production.local tek bir tar'a konur ve sunucudaki AÇIK anahtarla
// şifrelenir: <klasör>/harita-YYYYMMDD.tar.gpg (tarih Europe/Istanbul). Özel anahtar sunucuya hiç konmaz.
// Medya klasörü arşive girmez: çalışma alanı başına 5 GB'a çıkabilir, her gün çekmek hattı ve diski doldurur;
// yazışma metni veritabanı yedeğindedir (docs/DIS-YEDEK.md).
//
// Açık anahtar dosyası yoksa { atlandi } döner; günlük yedek dosyasına dokunulmaz, klasörde silme yapılmaz.
// gpg ya da tar hata verirse fırlatır. Çağıran bunu yakalar, uyarı yazar ve süreci başarılı bitirir: şifreli
// kopya yüzünden günlük yedek kaybolmasın.
//
// dis/ altında son 8 harita-YYYYMMDD.tar.gpg kalır. .son-cekme (Windows'un çekme işareti) ve başka dosyalar
// silinmez. İşaret 256 bayttan büyükse gece yedeği onu boşaltır: yedekci tek put ile dosyayı şişirebilir.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DIS_ARSIV_SAKLAMA_ADET = 8;
export const VARSAYILAN_ACIK_ANAHTAR = "/etc/harita-crm/yedek-acik-anahtar.asc";
/** Chroot içinde yedekci'nin üzerine yazabildiği tek dosya. Boşsa henüz çekilmemiş sayılır. */
export const SON_CEKME_DOSYASI = ".son-cekme";
/** Sağlık bundan büyük işaret dosyasını okumaz. Yedek betiği de bu boyu aşanı boşaltır. */
export const SON_CEKME_AZAMI_BAYT = 256;
/** Windows ile sunucu saati bu kadar ayrışabilir. Bundan ileri tarih "gelecek" hatasıdır. */
export const SON_CEKME_SAAT_PAYI_MS = 10 * 60_000;
export const DIS_ARSIV_DESEN = /^harita-\d{8}\.tar\.gpg$/;

/**
 * .son-cekme içeriği: tek satır ISO-8601 (PowerShell "o", örn. 2026-11-30T06:33:00.1234567Z).
 * 10 dakikaya kadar ileri an kabul edilir; fazlası "gelecek". Biçim dışı "bicim". Saat damgasına bakılmaz.
 */
const ISO_TARIH = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

export function sonCekmeTarihiOku(metin: string, simdi = new Date()): { tarih: Date } | { hata: "bicim" | "gelecek" } {
  const satir = metin.replace(/^\uFEFF/, "").trim();
  const eslesen = ISO_TARIH.exec(satir);
  if (!eslesen) return { hata: "bicim" };
  const tarih = new Date(satir);
  if (Number.isNaN(tarih.getTime())) return { hata: "bicim" };
  const dilim = eslesen[8];
  if (dilim === "Z") {
    const yil = Number(eslesen[1]);
    const ay = Number(eslesen[2]);
    const gun = Number(eslesen[3]);
    const saat = Number(eslesen[4]);
    const dakika = Number(eslesen[5]);
    const saniye = Number(eslesen[6]);
    if (
      tarih.getUTCFullYear() !== yil ||
      tarih.getUTCMonth() + 1 !== ay ||
      tarih.getUTCDate() !== gun ||
      tarih.getUTCHours() !== saat ||
      tarih.getUTCMinutes() !== dakika ||
      tarih.getUTCSeconds() !== saniye
    ) {
      return { hata: "bicim" };
    }
  }
  if (tarih.getTime() > simdi.getTime() + SON_CEKME_SAAT_PAYI_MS) return { hata: "gelecek" };
  return { tarih };
}

/** Adı en yeni harita-YYYYMMDD.tar.gpg dosyasının değişiklik zamanı. Yoksa null. Yaş, addaki güne değil mtime'a bakar. */
export function enYeniSifreliArsiv(klasor: string): Date | null {
  let adlar: string[];
  try {
    adlar = fs.readdirSync(klasor);
  } catch {
    return null;
  }
  const ad = adlar.filter((a) => DIS_ARSIV_DESEN.test(a)).sort().at(-1);
  if (!ad) return null;
  try {
    const bilgi = fs.statSync(path.join(klasor, ad));
    return bilgi.isFile() ? bilgi.mtime : null;
  } catch {
    return null;
  }
}

/**
 * 256 bayttan büyük .son-cekme dosyasını boşaltır. Küçük dosyaya ve eksik dosyaya dokunmaz.
 * Sahip root ise (0620) harita kısamaz; klasör sahibi dosyayı silip harita:grup kip 0620 ile yeniden yaratır.
 */
export function sonCekmeTasmaSifirla(klasor: string): boolean {
  const yol = path.join(klasor, SON_CEKME_DOSYASI);
  let bilgi: fs.Stats;
  try {
    bilgi = fs.statSync(yol);
  } catch {
    return false;
  }
  if (!bilgi.isFile() || bilgi.size <= SON_CEKME_AZAMI_BAYT) return false;
  try {
    fs.truncateSync(yol, 0);
    return true;
  } catch {
    // root sahibi 0620: yazma izni yok. Klasörün sahibi (harita) dosyayı kaldırabilir.
  }
  try {
    fs.rmSync(yol, { force: true });
    const fd = fs.openSync(yol, "w", 0o620);
    fs.closeSync(fd);
    try {
      fs.chmodSync(yol, 0o620);
    } catch {
      // Windows'ta kip uygulanmaz.
    }
    return true;
  } catch {
    return false;
  }
}

export function disYedekGun(simdi = new Date()): string {
  const parcalar = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(simdi);
  const al = (tur: Intl.DateTimeFormatPartTypes) => parcalar.find((p) => p.type === tur)?.value ?? "";
  const gun = `${al("year")}${al("month")}${al("day")}`;
  if (!/^\d{8}$/.test(gun)) throw new Error("Yedek tarihi üretilemedi");
  return gun;
}

/** Şifreli arşiv klasörü: DIS_YEDEK_KLASORU, yoksa günlük yedek klasörünün dis/ altı. */
export function disYedekKlasoru(yedekKlasoru: string, ortam: NodeJS.ProcessEnv = process.env): string {
  const ozel = ortam.DIS_YEDEK_KLASORU?.trim();
  if (ozel) return path.resolve(ozel);
  return path.join(path.resolve(yedekKlasoru), "dis");
}

export function acikAnahtarYolu(ortam: NodeJS.ProcessEnv = process.env): string {
  return ortam.DIS_YEDEK_ACIK_ANAHTAR?.trim() || VARSAYILAN_ACIK_ANAHTAR;
}

/** En yeni `adet` arşivi bırakır (dosya adındaki tarihe göre). Silinenlerin yolunu döndürür. */
export function eskiDisArsivleriSil(klasor: string, adet = DIS_ARSIV_SAKLAMA_ADET): string[] {
  if (!fs.existsSync(klasor)) return [];
  const adlar = fs.readdirSync(klasor).filter((ad) => DIS_ARSIV_DESEN.test(ad)).sort().reverse();
  const silinen: string[] = [];
  for (const ad of adlar.slice(Math.max(1, adet))) {
    const yol = path.join(klasor, ad);
    fs.rmSync(yol, { force: true });
    silinen.push(yol);
  }
  return silinen;
}

function calistir(cmd: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cocuk = spawn(cmd, args, { cwd, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let hata = "";
    cocuk.stderr?.on("data", (parca: Buffer) => {
      hata += parca.toString("utf8");
      if (hata.length > 4000) hata = hata.slice(-4000);
    });
    cocuk.on("error", (err: NodeJS.ErrnoException) => {
      reject(new Error(err.code === "ENOENT" ? `${cmd} bulunamadı` : err.message));
    });
    cocuk.on("close", (kod) => {
      if (kod === 0) resolve();
      else reject(new Error(`${cmd} çıkış kodu ${kod}: ${hata.trim().slice(0, 500)}`));
    });
  });
}

export type DisYedekSonuc =
  | { atlandi: string }
  | { yol: string; silinen: string[]; ortamVar: boolean; setgid: boolean };

/**
 * Şifreli arşivi üretir. `yedekDosyasi` taşınmaz, kopyalanır. Açık anahtar yoksa atlanır.
 * `gpg` ve `geciciKok` testler içindir; canlıda PATH'teki gpg ve sistem geçici klasörü kullanılır.
 */
export async function disYedekOlustur(girdi: {
  yedekDosyasi: string;
  ortamDosyasi: string;
  klasor: string;
  acikAnahtar: string;
  simdi?: Date;
  gpg?: string;
  geciciKok?: string;
}): Promise<DisYedekSonuc> {
  const anahtar = path.resolve(girdi.acikAnahtar);
  if (!fs.existsSync(anahtar) || !fs.statSync(anahtar).isFile()) {
    return { atlandi: `açık anahtar yok (${anahtar})` };
  }
  const yedek = path.resolve(girdi.yedekDosyasi);
  if (!fs.existsSync(yedek) || !fs.statSync(yedek).isFile()) {
    throw new Error(`Yedek dosyası yok: ${yedek}`);
  }

  const klasor = path.resolve(girdi.klasor);
  fs.mkdirSync(klasor, { recursive: true });
  const gun = disYedekGun(girdi.simdi ?? new Date());
  const hedef = path.join(klasor, `harita-${gun}.tar.gpg`);
  const geciciCikti = `${hedef}.gecici`;
  const kok = girdi.geciciKok?.trim() || os.tmpdir();
  const sahne = fs.mkdtempSync(path.join(kok, "harita-dis-"));
  const gpg = girdi.gpg?.trim() || "gpg";

  try {
    for (const ad of fs.readdirSync(klasor)) {
      if (ad.endsWith(".tar.gpg.gecici")) fs.rmSync(path.join(klasor, ad), { force: true });
    }
    const icerik = path.join(sahne, "icerik");
    fs.mkdirSync(icerik, { mode: 0o700 });
    const adlar = ["veritabani.db.gz"];
    fs.copyFileSync(yedek, path.join(icerik, "veritabani.db.gz"));
    fs.chmodSync(path.join(icerik, "veritabani.db.gz"), 0o600);

    let ortamVar = false;
    const ortam = path.resolve(girdi.ortamDosyasi);
    if (fs.existsSync(ortam) && fs.statSync(ortam).isFile()) {
      fs.copyFileSync(ortam, path.join(icerik, ".env.production.local"));
      fs.chmodSync(path.join(icerik, ".env.production.local"), 0o600);
      adlar.push(".env.production.local");
      ortamVar = true;
    }

    // Arşiv adı göreli: Windows tar'ı "C:" görünce uzak sunucu sanmasın. cwd zaten sahne.
    await calistir("tar", ["-cf", "arsiv.tar", "-C", "icerik", "--", ...adlar], sahne);

    const gnupg = path.join(sahne, "gnupg");
    fs.mkdirSync(gnupg, { mode: 0o700 });
    try {
      fs.chmodSync(gnupg, 0o700);
    } catch {
      // Windows'ta kip kısıtlıdır; gpg yine de geçici klasörde çalışır.
    }
    await calistir(gpg, [
      "--batch",
      "--yes",
      "--trust-model",
      "always",
      "--homedir",
      gnupg,
      "--recipient-file",
      anahtar,
      "--output",
      geciciCikti,
      "--encrypt",
      path.join(sahne, "arsiv.tar"),
    ]);
    if (!fs.existsSync(geciciCikti) || fs.statSync(geciciCikti).size === 0) {
      throw new Error("gpg çıktı dosyası oluşmadı");
    }
    try {
      fs.chmodSync(geciciCikti, 0o640);
    } catch {
      // Aynı gerekçe: canlıda (Linux) chmod çalışır.
    }
    if (fs.existsSync(hedef)) fs.rmSync(hedef);
    fs.renameSync(geciciCikti, hedef);
    const silinen = eskiDisArsivleriSil(klasor);
    let setgid = false;
    try {
      setgid = (fs.statSync(klasor).mode & 0o2000) !== 0;
    } catch {
      setgid = false;
    }
    return { yol: hedef, silinen, ortamVar, setgid };
  } catch (hata) {
    fs.rmSync(geciciCikti, { force: true });
    throw hata;
  } finally {
    fs.rmSync(sahne, { recursive: true, force: true });
  }
}
