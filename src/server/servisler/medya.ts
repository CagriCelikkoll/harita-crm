// Gelen medya (fotoğraf, video, belge, ses): işçinin indirmesi ve gösterim. Webhook yalnızca "bekliyor" satırı ekler.
//
// İndirme (her işçi turunda, sırası gelenler):
//  1. Meta'daki ömrü (7 gün) dolduysa "hata". Kota (MEDYA_KOTA_BAYT) doluysa satır bekler, saatte bir yeniden bakılır.
//  2. GET /{media-id} → kısa ömürlü adres, tür, boyut, özet. Tür MIME beyaz listesinde olmalı (SVG, HTML yok); bildirilen
//     boyut türün sınırını aşmamalı; adres Meta'nın medya alanında olmalı (metaMedyaAdresiGecerli). Aksi "reddedildi".
//  3. Adrese erişim anahtarıyla GET (yönlendirme izlenmez); gövde parça parça ".part" dosyasına yazılır, sınır aşılırsa
//     indirme kesilir ve dosya silinir. Yazılan baytların sha256 özeti Meta'nınkiyle karşılaştırılır (hex ya da base64).
//  4. Dosya son adına taşınır, satır "indirildi" olur (mesaj ve sohbet sürümü artar: açık sohbet canlı yenilenir).
// Geçici hata (ağ, HTTP 429, 5xx, hız sınırı, disk) 8 beklemeden sonra bir kez daha denenir (~2 saat:
// 10 sn, 30 sn, 1 dk, 2 dk, 5 dk, 15 dk, 30 dk, 60 dk); o da düşerse ya da mesaj 24 saatten eskiyse "alinamadi".
// Kullanıcıya yalnızca sabit Türkçe neden yazılır. Günlükte HTTP durumu, Meta kodu ve hata.code vardır.
// İndirmeden önce satır 5 dakikalığına sahiplenilir (sonraki deneme ileri alınır); sahiplenamayan taraf indirmez.
// Gelen kutusundaki "Tekrar dene" adresi yeniden alır; deneme sayacını sıfırlamaz, hız sınırına uyar.
import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { MEDYA_AZAMI_BAYT, MEDYA_KOTA_BAYT, MEDYA_MIME_TURLERI, medyaIndirilir, medyaMimeSadelestir, type MedyaDto, type MedyaGorunumu } from "@/lib/gelen-kutusu";
import { desteklenmeyenTurMetni, MEDYA_DENEME_ARALIKLARI_MS, medyaDenemeAraligiMs, medyaKullaniciMetni, medyaLogSatiri, medyaTuruBelirsiz } from "@/lib/medya-indirme";
import type { TenantContext } from "../repo/baglam";
import { medyaGetir, mesajSatiriGetir, sohbetGetir, type SohbetMedyasi } from "../repo/gelen-kutusu";
import { indirilecekMedyaGetir, indirilecekMedyalar, medyaKotaKullanimi, medyaSahipYaz, medyaSahiplen, type IndirilecekMedya } from "../repo/sistem/medya";
import { hizSiniriOlustur } from "../hiz-siniri";
import { GraphHatasi, whatsappApiIstemcisi } from "../whatsapp-api";
import { metaMedyaAdresiGecerli } from "../whatsapp-api/medya-adresi";
import { dosyaBasi, gorselImzasiUyuyor, medyaTamYolu, yeniMedyaYolu } from "./medya-dosyalari";
import { whatsappBaglantisiCoz } from "./whatsapp-api";

/** İlk deneme + 8 bekleme. Son beklemeden sonraki deneme de düşerse "alınamadı". */
export const MEDYA_AZAMI_DENEME = MEDYA_DENEME_ARALIKLARI_MS.length + 1;
/** Bu süreden sonra geçici hata bir daha kendiliğinden denenmez ("alınamadı"). */
export const MEDYA_VAZGEC_MS = 24 * 3600_000;
/** Meta'nın webhook'ta verdiği medya kimliği bu süre geçerlidir. */
const META_MEDYA_OMRU_MS = 7 * 24 * 3600_000;
const KOTA_BEKLEME_MS = 3600_000;
/** Bir işçi turunda en fazla bu kadar medya indirilir (tur kısa kalsın). */
const TUR_BASINA_MEDYA = 10;

const MB = (b: number) => `${Math.ceil(b / (1024 * 1024))} MB`;

export type MedyaTurSonucu = { indirilen: number; reddedilen: number; hata: number; bekletilen: number };

class Ret extends Error {}

export class MedyaIslemHatasi extends Error {
  constructor(
    mesaj: string,
    readonly durum: 404 | 409 | 429,
  ) {
    super(mesaj);
    this.name = "MedyaIslemHatasi";
  }
}

/** Aynı medyaya 30 sn'de bir, aynı çalışma alanına dakikada 10 elle deneme. */
export const medyaTekrarMedyaSiniri = hizSiniriOlustur([{ azami: 1, sureMs: 30_000 }]);
export const medyaTekrarAlanSiniri = hizSiniriOlustur([{ azami: 10, sureMs: 60_000 }]);

function turReddi(mime: string | null | undefined): string | null {
  if (medyaTuruBelirsiz(mime)) return null;
  const ham = (mime ?? "").split(";")[0].trim().toLowerCase();
  if (medyaMimeSadelestir(ham)) return null;
  return desteklenmeyenTurMetni(ham);
}

function hataAlanlari(hata: unknown) {
  const errno = hata instanceof Error ? (hata as NodeJS.ErrnoException) : null;
  return {
    http: hata instanceof GraphHatasi ? hata.http : undefined,
    kod: hata instanceof GraphHatasi ? hata.kod : null,
    code: errno?.code ?? null,
    name: hata instanceof Error ? hata.name : undefined,
    message: hata instanceof Error ? hata.message : undefined,
  };
}

/** Yazılan dosyanın özeti Meta'nın bildirdiğiyle uyuşuyor mu (Meta özeti vermediyse geçer). */
function ozetUyusuyor(hex: string, meta: string | null): boolean {
  if (!meta) return true;
  const m = meta.trim();
  return m.toLowerCase() === hex || m === Buffer.from(hex, "hex").toString("base64");
}

/** Kayıt indirildiyse hiçbir dosyaya dokunma (işçinin başarılı indirmesi silinmesin). */
function yetimDosyayiSil(m: IndirilecekMedya, yol: string, tam: string) {
  const kayit = medyaGetir(m.ctx, m.id, { copDahil: true });
  if (kayit?.durum === "indirildi" || kayit?.yol === yol) return;
  fs.rmSync(tam, { force: true });
}

async function indir(m: IndirilecekMedya, simdi: Date): Promise<keyof MedyaTurSonucu | null> {
  const sahip = medyaSahiplen(m, simdi);
  if (!sahip) return null;
  if (simdi.getTime() - m.mesajTarihi.getTime() > META_MEDYA_OMRU_MS) {
    return medyaSahipYaz(m, sahip, { durum: "hata", neden: "Meta'daki süresi doldu (7 gün); telefondan bakın", sonrakiDeneme: null }) ? "hata" : null;
  }
  if (!medyaIndirilir(m.tur)) {
    return medyaSahipYaz(m, sahip, { durum: "reddedildi", neden: "Bu tür indirilmiyor; telefondan bakın", sonrakiDeneme: null }) ? "reddedilen" : null;
  }
  const erkenTur = turReddi(m.mime);
  if (erkenTur) {
    console.error(medyaLogSatiri(m.id, m.deneme + 1, {}, erkenTur));
    return medyaSahipYaz(m, sahip, { durum: "reddedildi", neden: erkenTur, sonrakiDeneme: null }) ? "reddedilen" : null;
  }
  const sinir = MEDYA_AZAMI_BAYT[m.tur];
  const kullanim = medyaKotaKullanimi(m.tenantId);
  if (kullanim >= MEDYA_KOTA_BAYT) {
    return medyaSahipYaz(m, sahip, { durum: "bekliyor", neden: "Medya için ayrılan disk alanı doldu", sonrakiDeneme: new Date(simdi.getTime() + KOTA_BEKLEME_MS) }) ? "bekletilen" : null;
  }
  if (!m.metaMedyaId) {
    return medyaSahipYaz(m, sahip, { durum: "hata", neden: "Meta medya kimliği yok; telefondan bakın", sonrakiDeneme: null }) ? "hata" : null;
  }
  const metaMedyaId = m.metaMedyaId;
  const c = whatsappBaglantisiCoz(m.ctx, m.baglantiId);
  if (!c) {
    return medyaSahipYaz(m, sahip, { durum: "hata", neden: "Numara kaldırılmış ya da doğrulanmamış; telefondan bakın", sonrakiDeneme: null }) ? "hata" : null;
  }
  const istemci = whatsappApiIstemcisi({ wabaId: c.baglanti.wabaId, phoneNumberId: c.baglanti.phoneNumberId, erisimAnahtari: c.gizli.erisimAnahtari });

  let parcaYolu: string | null = null;
  let tamYol: { yol: string; tam: string } | null = null;
  try {
    const bilgi = await istemci.medyaBilgisi(metaMedyaId);
    const bildirilen = medyaTuruBelirsiz(m.mime) ? bilgi.mime : (bilgi.mime ?? m.mime);
    const mime = medyaMimeSadelestir(bildirilen);
    if (!mime) throw new Ret(desteklenmeyenTurMetni(bildirilen));
    if (bilgi.boyut !== null && bilgi.boyut > sinir) throw new Ret(`Dosya çok büyük (${MB(bilgi.boyut)}; sınır ${MB(sinir)}); telefondan bakın`);
    if (kullanim + (bilgi.boyut ?? 0) > MEDYA_KOTA_BAYT) {
      const yazildi = medyaSahipYaz(m, sahip, { neden: "Medya için ayrılan disk alanı doldu", sonrakiDeneme: new Date(simdi.getTime() + KOTA_BEKLEME_MS) });
      return yazildi ? "bekletilen" : null;
    }
    if (!metaMedyaAdresiGecerli(bilgi.url)) throw new Ret("İndirme adresi Meta'nın alanında değil; indirilmedi");

    const yol = yeniMedyaYolu(m.tenantId, simdi);
    const tam = medyaTamYolu(yol);
    fs.mkdirSync(path.dirname(tam), { recursive: true });
    parcaYolu = `${tam}.part`;
    const akis = await istemci.medyaAkisi(bilgi.url);
    if (akis.boyut !== null && akis.boyut > sinir) {
      akis.iptal();
      throw new Ret(`Dosya çok büyük (${MB(akis.boyut)}; sınır ${MB(sinir)}); telefondan bakın`);
    }
    const ozet = createHash("sha256");
    let toplam = 0;
    const fd = fs.openSync(parcaYolu, "w", 0o600);
    try {
      for await (const parca of akis.parcalar) {
        toplam += parca.byteLength;
        if (toplam > sinir) {
          akis.iptal();
          throw new Ret(`Dosya çok büyük (sınır ${MB(sinir)}); indirme kesildi, telefondan bakın`);
        }
        ozet.update(parca);
        fs.writeSync(fd, parca);
      }
    } finally {
      fs.closeSync(fd);
    }
    const hex = ozet.digest("hex");
    if (!ozetUyusuyor(hex, bilgi.sha256 ?? m.metaSha256)) throw new Ret("Dosya doğrulanamadı (özet uyuşmuyor); indirilmedi");
    fs.renameSync(parcaYolu, tam);
    parcaYolu = null;
    tamYol = { yol, tam };
    if (medyaTuruBelirsiz(m.mime) && mime.startsWith("image/") && !gorselImzasiUyuyor(mime, dosyaBasi(tam))) {
      throw new Ret(desteklenmeyenTurMetni(mime));
    }
    const yazildi = medyaSahipYaz(m, sahip, {
      durum: "indirildi",
      neden: null,
      yol,
      mime,
      boyut: toplam,
      sha256: hex,
      gorselImza: gorselImzasiUyuyor(mime, dosyaBasi(tam)),
      indirmeTarihi: simdi,
      sonrakiDeneme: null,
    });
    if (!yazildi) yetimDosyayiSil(m, yol, tam);
    return yazildi ? "indirilen" : null;
  } catch (hata) {
    if (tamYol) yetimDosyayiSil(m, tamYol.yol, tamYol.tam);
    if (hata instanceof Ret) {
      console.error(medyaLogSatiri(m.id, m.deneme + 1, {}, hata.message));
      return medyaSahipYaz(m, sahip, { durum: "reddedildi", neden: hata.message, sonrakiDeneme: null }) ? "reddedilen" : null;
    }
    const alan = hataAlanlari(hata);
    const metin = medyaKullaniciMetni(alan);
    const deneme = m.deneme + 1;
    console.error(medyaLogSatiri(m.id, deneme, alan));
    const gecici = !(hata instanceof GraphHatasi) || hata.gecici;
    const vazgec = !gecici || deneme >= MEDYA_AZAMI_DENEME || simdi.getTime() - m.mesajTarihi.getTime() >= MEDYA_VAZGEC_MS;
    const durum = !gecici ? "hata" : vazgec ? "alinamadi" : "bekliyor";
    const yazildi = medyaSahipYaz(m, sahip, {
      durum,
      deneme,
      neden: metin,
      sonrakiDeneme: durum === "bekliyor" ? new Date(simdi.getTime() + medyaDenemeAraligiMs(deneme)) : null,
    });
    if (!yazildi) return null;
    return durum === "bekliyor" ? "bekletilen" : "hata";
  } finally {
    if (parcaYolu) fs.rmSync(parcaYolu, { force: true });
  }
}

/**
 * Gelen kutusundaki "Tekrar dene": bekleyen ya da alınamayan medyayı hemen indirir (Meta'dan adres yeniden alınır).
 * Başka çalışma alanının ya da başka sohbetin medyası 404. Dönüş: güncellenecek mesajın kimliği.
 */
export async function gelenMedyayiYenidenIndir(ctx: TenantContext, sohbetId: string, medyaId: string, simdi = new Date()): Promise<string> {
  const sohbet = sohbetGetir(ctx, sohbetId);
  const kayit = medyaGetir(ctx, medyaId);
  const mesaj = kayit?.mesajId ? mesajSatiriGetir(ctx, kayit.mesajId) : null;
  if (!sohbet || !kayit || !mesaj || mesaj.sohbetId !== sohbet.id) throw new MedyaIslemHatasi("Medya bulunamadı.", 404);
  if (kayit.durum !== "bekliyor" && kayit.durum !== "alinamadi") throw new MedyaIslemHatasi("Bu medya yeniden denenemez.", 409);
  const an = simdi.getTime();
  if (!medyaTekrarMedyaSiniri.izinVer(`${ctx.tenantId}:${medyaId}`, an) || !medyaTekrarAlanSiniri.izinVer(ctx.tenantId, an)) {
    throw new MedyaIslemHatasi("Biraz sonra tekrar deneyin", 429);
  }
  const satir = indirilecekMedyaGetir(kayit.id);
  if (!satir) throw new MedyaIslemHatasi("Medya bulunamadı.", 404);
  await indir(satir, simdi);
  return mesaj.id;
}

/** İşçi turu: sırası gelen medyaları sırayla indirir. */
export async function medyalariIndir(s: { simdi?: () => Date; adet?: number } = {}): Promise<MedyaTurSonucu> {
  const simdi = s.simdi ?? (() => new Date());
  const sonuc: MedyaTurSonucu = { indirilen: 0, reddedilen: 0, hata: 0, bekletilen: 0 };
  for (const m of indirilecekMedyalar(simdi(), s.adet ?? TUR_BASINA_MEDYA)) {
    const anahtar = await indir(m, simdi());
    if (anahtar) sonuc[anahtar]++;
  }
  return sonuc;
}

/** Sohbette gösterilecek medya bilgisi. */
export function medyaDto(m: SohbetMedyasi): MedyaDto {
  const mime = medyaMimeSadelestir(m.mime);
  const neden =
    m.durum === "silindi"
      ? "Medya saklama süresi doldu"
      : m.durum === "bekliyor"
        ? (m.neden ?? "Yükleniyor…")
        : m.durum === "indirildi"
          ? null
          : (m.neden ?? "Görüntülenemiyor; telefondan bakın");
  return {
    id: m.id,
    durum: m.durum,
    gorunum: mime ? MEDYA_MIME_TURLERI[mime].gorunum : null,
    dosyaAdi: m.dosyaAdi,
    boyut: m.boyut,
    neden,
  };
}

/** Sunulacak dosya: yalnızca bu çalışma alanının indirilmiş medyası; tür beyaz listeden. Yoksa null (404). */
export function medyaDosyasi(
  ctx: TenantContext,
  id: string,
): { tam: string; mime: string; boyut: number; gorunum: MedyaGorunumu; dosyaAdi: string; etiket: string } | null {
  const m = medyaGetir(ctx, id);
  if (!m || m.durum !== "indirildi" || !m.yol) return null;
  const mime = medyaMimeSadelestir(m.mime);
  if (!mime) return null;
  let tam: string;
  try {
    tam = medyaTamYolu(m.yol);
  } catch {
    return null;
  }
  let boyut: number;
  let degisme: number;
  try {
    const st = fs.statSync(tam);
    boyut = st.size;
    degisme = Math.trunc(st.mtimeMs);
  } catch {
    return null;
  }
  // ETag: dosya aynı kaldıkça aynı (tarayıcı her açılışta sunucuya sorar; çöpe giden dosya 404 alır).
  const etiket = `"${boyut.toString(36)}-${degisme.toString(36)}"`;
  const { gorunum, uzanti } = MEDYA_MIME_TURLERI[mime];
  const ad = (m.dosyaAdi?.trim() || `whatsapp-${m.id.slice(0, 8)}`).replace(/[\u0000-\u001f\u007f"\\/]/g, "_").slice(0, 200);
  const dosyaAdi = ad.toLowerCase().endsWith(`.${uzanti}`) ? ad : `${ad}.${uzanti}`;
  return { tam, mime, boyut, gorunum, dosyaAdi, etiket };
}
