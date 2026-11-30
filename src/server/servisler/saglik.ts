// Sağlık denetimi (GET /api/saglik). Canlıda güncelleme scripti ve isteğe bağlı dış izleme kullanır.
// Denetlenenler: veritabanı cevap veriyor, gönderim işçisinin son nabzı 5 dakikadan yeni, son günlük yedek 26 saatten
// yeni (yalnızca YEDEK_KLASORU tanımlıysa; geliştirmede atlanır), veritabanı diskinde en az %5 ve 1 GB boş yer,
// şifreli dış kopya: en yeni arşiv 26 saatten yeni ve son çekme 8 günden yeni (açık anahtar yoksa "kurulmadi").
// İkisinden kötü olanı yazılır. dis_yedek "uyari", "hata" ve "kurulmadi" genel durumu sorunlu yapmaz: 503 gitmez.
// Yanıtta gizli değer, kayıt sayısı, yol ya da kiracı bilgisi YOKTUR.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { acikAnahtarYolu, enYeniSifreliArsiv, SON_CEKME_AZAMI_BAYT, SON_CEKME_DOSYASI, sonCekmeTarihiOku } from "../dis-yedek";
import { isciSonNabiz } from "../repo/sistem/isci";
import { veritabaniCevapVeriyor, veritabaniYolu } from "../repo/sistem/saglik";
import { gunlukYedekleri } from "../yedek-saklama";

export const ISCI_NABIZ_SINIRI_MS = 5 * 60_000;
export const YEDEK_YAS_SINIRI_MS = 26 * 3600_000;
export const DIS_CEKME_YAS_SINIRI_MS = 8 * 24 * 3600_000;
/** Günlük şifreli arşiv. 26 saati aşan en yeni harita-*.tar.gpg "şifreli arşiv üretilmiyor" uyarısıdır. */
export const DIS_ARSIV_YAS_SINIRI_MS = YEDEK_YAS_SINIRI_MS;
export const DISK_EN_AZ_ORAN = 0.05;
export const DISK_EN_AZ_BAYT = 1024 ** 3;

export type KontrolDurumu = "ok" | "sorunlu" | "atlandi" | "uyari" | "hata" | "kurulmadi";
export type Kontrol = { ad: "veritabani" | "isci" | "yedek" | "disk" | "dis_yedek"; durum: KontrolDurumu; ayrinti: string };
export type SaglikSonucu = { durum: "ok" | "sorunlu"; kontroller: Kontrol[] };

export type SonCekmeHatasi = "okunamadi" | "bicim" | "gelecek" | "buyuk";

/**
 * kurulu: açık anahtar dosyası var.
 * sonCekme null: işaret yok, boş, ya da cekmeHatasi dolu.
 * sonArsiv null: harita-*.tar.gpg yok. Doluysa en yeni arşivin mtime'ı (içerik değil).
 */
export type DisYedekGirdisi =
  | { kurulu: false }
  | { kurulu: true; sonCekme: Date | null; sonArsiv: Date | null; cekmeHatasi?: SonCekmeHatasi };

export type SaglikGirdisi = {
  veritabani: boolean;
  isciSonNabiz: Date | null;
  /** undefined: yedek denetlenmiyor (YEDEK_KLASORU yok). null: hiç yedek yok. */
  sonYedek: Date | null | undefined;
  disk: { bos: number; toplam: number } | null;
  disYedek: DisYedekGirdisi;
};

const dakika = (ms: number) => `${Math.round(ms / 60_000)} dk`;

export function saglikDegerlendir(g: SaglikGirdisi, simdi = new Date()): SaglikSonucu {
  const k: Kontrol[] = [];
  k.push({ ad: "veritabani", durum: g.veritabani ? "ok" : "sorunlu", ayrinti: g.veritabani ? "cevap veriyor" : "cevap vermiyor" });

  if (!g.isciSonNabiz) k.push({ ad: "isci", durum: "sorunlu", ayrinti: "hiç çalışmamış" });
  else {
    const yas = simdi.getTime() - g.isciSonNabiz.getTime();
    k.push({ ad: "isci", durum: yas <= ISCI_NABIZ_SINIRI_MS ? "ok" : "sorunlu", ayrinti: `son nabız ${dakika(Math.max(0, yas))} önce` });
  }

  if (g.sonYedek === undefined) k.push({ ad: "yedek", durum: "atlandi", ayrinti: "YEDEK_KLASORU tanımlı değil" });
  else if (g.sonYedek === null) k.push({ ad: "yedek", durum: "sorunlu", ayrinti: "hiç günlük yedek yok" });
  else {
    const yas = simdi.getTime() - g.sonYedek.getTime();
    k.push({ ad: "yedek", durum: yas <= YEDEK_YAS_SINIRI_MS ? "ok" : "sorunlu", ayrinti: `son yedek ${Math.round(yas / 3600_000)} sa önce` });
  }

  if (!g.disk || g.disk.toplam <= 0) k.push({ ad: "disk", durum: "atlandi", ayrinti: "ölçülemedi" });
  else {
    const oran = g.disk.bos / g.disk.toplam;
    const yeterli = oran >= DISK_EN_AZ_ORAN && g.disk.bos >= DISK_EN_AZ_BAYT;
    k.push({ ad: "disk", durum: yeterli ? "ok" : "sorunlu", ayrinti: `%${Math.round(oran * 100)} boş (${(g.disk.bos / 1024 ** 3).toFixed(1)} GB)` });
  }

  k.push(disYedekKontrol(g.disYedek, simdi));

  return { durum: k.some((x) => x.durum === "sorunlu") ? "sorunlu" : "ok", kontroller: k };
}

const DIS_DERECE = { ok: 0, uyari: 1, hata: 2 } as const;

function cekmeDenetle(g: Extract<DisYedekGirdisi, { kurulu: true }>, simdi: Date): { durum: "ok" | "uyari" | "hata"; ayrinti: string } {
  if (g.cekmeHatasi === "buyuk") return { durum: "hata", ayrinti: "son çekme işareti çok büyük" };
  if (g.cekmeHatasi === "gelecek") return { durum: "hata", ayrinti: "son çekme tarihi gelecekte" };
  if (g.cekmeHatasi) return { durum: "hata", ayrinti: "son çekme işareti okunamadı" };
  if (!g.sonCekme) return { durum: "uyari", ayrinti: "henüz çekilmemiş" };
  const yas = simdi.getTime() - g.sonCekme.getTime();
  const gun = Math.max(0, Math.floor(yas / 86_400_000));
  return { durum: yas <= DIS_CEKME_YAS_SINIRI_MS ? "ok" : "uyari", ayrinti: `son çekme ${gun} gün önce` };
}

function arsivDenetle(son: Date | null, simdi: Date): { durum: "ok" | "uyari"; ayrinti: string } {
  if (!son || simdi.getTime() - son.getTime() > DIS_ARSIV_YAS_SINIRI_MS) {
    return { durum: "uyari", ayrinti: "şifreli arşiv üretilmiyor" };
  }
  return { durum: "ok", ayrinti: "" };
}

function disYedekKontrol(g: DisYedekGirdisi | undefined, simdi: Date): Kontrol {
  if (!g?.kurulu) return { ad: "dis_yedek", durum: "kurulmadi", ayrinti: "açık anahtar yok" };
  const cekme = cekmeDenetle(g, simdi);
  const arsiv = arsivDenetle(g.sonArsiv, simdi);
  const durum = DIS_DERECE[cekme.durum] >= DIS_DERECE[arsiv.durum] ? cekme.durum : arsiv.durum;
  let ayrinti: string;
  if (arsiv.durum !== "ok" && cekme.durum !== "ok") {
    ayrinti = DIS_DERECE[cekme.durum] > DIS_DERECE[arsiv.durum] ? `${cekme.ayrinti}; ${arsiv.ayrinti}` : `${arsiv.ayrinti}; ${cekme.ayrinti}`;
  } else if (arsiv.durum !== "ok") ayrinti = arsiv.ayrinti;
  else ayrinti = cekme.ayrinti;
  return { ad: "dis_yedek", durum, ayrinti };
}

/**
 * Açık anahtar yoksa kurulmamış. İşaret boşsa henüz çekilmemiş.
 * Saat damgası kullanılmaz: içerik ISO tarih olmalı, 256 baytı aşan dosya okunmaz, 10 dakikadan ileri tarih hatadır.
 * `simdi` testler içindir.
 */
export function disYedekGirdisiOku(ortam: NodeJS.ProcessEnv, yedekKlasoru: string | undefined, simdi = new Date()): DisYedekGirdisi {
  const anahtarIstegi = ortam.DIS_YEDEK_ACIK_ANAHTAR?.trim();
  const disKlasorIstegi = ortam.DIS_YEDEK_KLASORU?.trim();
  if (!yedekKlasoru && !disKlasorIstegi && !anahtarIstegi) return { kurulu: false };
  const anahtar = acikAnahtarYolu(ortam);
  if (!fs.existsSync(anahtar)) return { kurulu: false };
  const klasor = disKlasorIstegi
    ? path.resolve(disKlasorIstegi)
    : yedekKlasoru
      ? path.join(path.resolve(yedekKlasoru), "dis")
      : undefined;
  if (!klasor) return { kurulu: true, sonCekme: null, sonArsiv: null, cekmeHatasi: "okunamadi" };
  const sonArsiv = enYeniSifreliArsiv(klasor);
  const isaret = path.join(klasor, SON_CEKME_DOSYASI);
  try {
    const bilgi = fs.statSync(isaret);
    if (!bilgi.isFile()) return { kurulu: true, sonCekme: null, sonArsiv, cekmeHatasi: "okunamadi" };
    if (bilgi.size > SON_CEKME_AZAMI_BAYT) return { kurulu: true, sonCekme: null, sonArsiv, cekmeHatasi: "buyuk" };
    if (bilgi.size === 0) return { kurulu: true, sonCekme: null, sonArsiv };
    const okunan = sonCekmeTarihiOku(fs.readFileSync(isaret, "utf8"), simdi);
    if ("hata" in okunan) return { kurulu: true, sonCekme: null, sonArsiv, cekmeHatasi: okunan.hata };
    return { kurulu: true, sonCekme: okunan.tarih, sonArsiv };
  } catch (hata) {
    if ((hata as NodeJS.ErrnoException).code === "ENOENT") return { kurulu: true, sonCekme: null, sonArsiv };
    return { kurulu: true, sonCekme: null, sonArsiv, cekmeHatasi: "okunamadi" };
  }
}

/** Gerçek değerleri toplar. */
export function saglikGirdisiTopla(ortam = process.env): SaglikGirdisi {
  const veritabani = veritabaniCevapVeriyor();
  let nabiz: Date | null = null;
  try {
    nabiz = veritabani ? isciSonNabiz() : null;
  } catch {
    nabiz = null;
  }
  const dbYolu = veritabaniYolu();
  const klasor = ortam.YEDEK_KLASORU?.trim();
  const sonYedek = klasor && dbYolu ? (gunlukYedekleri(path.resolve(klasor), dbYolu)[0]?.an ?? null) : undefined;
  let disk: SaglikGirdisi["disk"] = null;
  if (dbYolu) {
    try {
      const s = fs.statfsSync(path.dirname(dbYolu));
      disk = { bos: s.bavail * s.bsize, toplam: s.blocks * s.bsize };
    } catch {
      disk = null;
    }
  }
  return { veritabani, isciSonNabiz: nabiz, sonYedek, disk, disYedek: disYedekGirdisiOku(ortam, klasor ? path.resolve(klasor) : undefined) };
}

const YEREL = new Set(["localhost", "127.0.0.1", "[::1]"]);

const loopback = (ip: string) => {
  const a = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return a === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a) || /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a);
};

/**
 * Ayrıntı yalnızca sunucunun kendisinden (curl http://127.0.0.1:3000/api/saglik) gelen isteğe verilir: Host yerel ve
 * X-Forwarded-For'daki her adres loopback. `next start` her isteğe bağlantının adresini X-Forwarded-For olarak ekler
 * (yerel istekte 127.0.0.1 / ::1). Caddy'den gelen istekte Host alan adıdır ve Caddy, güvenilmeyen istemcinin
 * gönderdiği X-Forwarded-For'u istemcinin gerçek adresiyle değiştirir; uygulama yalnızca 127.0.0.1'i dinler.
 */
export function yerelIstekMi(basliklar: Headers): boolean {
  if (basliklar.get("forwarded")) return false;
  const host = basliklar.get("host")?.trim().toLowerCase() ?? "";
  const alan = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  if (!YEREL.has(alan)) return false;
  const iletilen = basliklar.get("x-forwarded-for");
  return iletilen === null || iletilen.split(",").every(loopback);
}
