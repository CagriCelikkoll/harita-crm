// İçe aktarma güncellemesi ve mükerrer birleştirmede ortak alan kuralları. Veritabanına bağımlı değildir.

export type BirlestirmeAlani = "isletmeAdi" | "yetkiliAdi" | "eposta" | "notlar" | "etiketler";

export type AlanAnlik = {
  isletmeAdi: string | null;
  yetkiliAdi: string | null;
  eposta: string | null;
  notlar: string | null;
  etiketler: string[];
};

const bos = (v: string | null | undefined) => !v?.trim();

/** Etiket birleşimi: sırayı korur, tekrarı (Türkçe küçük harf) eklemez. */
export function etiketBirlestir(eski: readonly string[], ek: readonly string[]): string[] {
  const gorulen = new Set(eski.map((e) => e.toLocaleLowerCase("tr")));
  const sonuc = [...eski];
  for (const t of ek) {
    const k = t.trim().toLocaleLowerCase("tr");
    if (!k || gorulen.has(k)) continue;
    gorulen.add(k);
    sonuc.push(k);
  }
  return sonuc;
}

/** Birleştirme / güncelleme sonucu notun üst sınırı (içe aktarmada satır notu sınırıyla aynı). */
export const NOT_AZAMI = 5000;
export const NOT_KIRPMA_ISARETI = "(önceki notlar kırpıldı)";

/** Sınırı aşan notun en eski (baştaki) kısmı atılır, başına NOT_KIRPMA_ISARETI eklenir; işaret birikmez. */
export function notKirp(not: string): string {
  if (not.length <= NOT_AZAMI) return not;
  const isaret = `${NOT_KIRPMA_ISARETI}\n`;
  const govde = not.startsWith(isaret) ? not.slice(isaret.length) : not;
  let son = govde.slice(govde.length - (NOT_AZAMI - isaret.length));
  // Yarım satırla başlamasın: kesim yakınındaki ilk satır sonundan sonrası alınır.
  const satirSonu = son.indexOf("\n");
  if (satirSonu >= 0 && satirSonu < 200 && satirSonu < son.length - 1) son = son.slice(satirSonu + 1);
  return isaret + son;
}

/**
 * Not, mevcut notun sonuna eklenir. Gelen metin boşsa ya da mevcut notta zaten geçiyorsa not değişmez. Sonuç
 * NOT_AZAMI karakteri aşarsa en eski kısım kırpılır (notKirp).
 */
export function notBirlestir(eski: string | null, ek: string | null): string | null {
  const n = ek?.trim() ?? "";
  if (!n) return eski;
  const e = eski?.trim() ?? "";
  if (!e) return notKirp(n);
  if (e.includes(n)) return eski;
  return notKirp(`${eski!.trimEnd()}\n${n}`);
}

export type GuncellemeFarki = { onceki: Partial<AlanAnlik>; yazilan: Partial<AlanAnlik> };

/**
 * İçe aktarma güncellemesi. İzin, ret ve alıcı türü burada yoktur: izin sütununun kendi kuralı, ret hiç kalkmaz,
 * alıcı türü mevcut kayıtta boş olamayacağı için dosyadan yazılmaz.
 * bos_doldur: işletme adı / yetkili / e-posta yalnızca boşsa dolar.
 * dosya_oncelikli: bu üç alan dosyada doluysa üzerine yazılır (dosyada boşsa mevcut kalır).
 * Her iki modda etiket birleşir, not sona eklenir.
 */
export function iceAktarmaFarki(eski: AlanAnlik, gelen: AlanAnlik, mod: "bos_doldur" | "dosya_oncelikli"): GuncellemeFarki {
  const onceki: Partial<AlanAnlik> = {};
  const yazilan: Partial<AlanAnlik> = {};
  const yaz = <K extends "isletmeAdi" | "yetkiliAdi" | "eposta">(alan: K, deger: string) => {
    onceki[alan] = eski[alan];
    yazilan[alan] = deger;
  };
  for (const alan of ["isletmeAdi", "yetkiliAdi", "eposta"] as const) {
    const g = gelen[alan]?.trim() ? gelen[alan]!.trim() : null;
    const e = eski[alan];
    if (!g) continue;
    if (mod === "bos_doldur") {
      if (bos(e)) yaz(alan, g);
    } else if ((e ?? "") !== g) {
      yaz(alan, g);
    }
  }
  const etiketler = etiketBirlestir(eski.etiketler ?? [], gelen.etiketler ?? []);
  if (JSON.stringify(etiketler) !== JSON.stringify(eski.etiketler ?? [])) {
    onceki.etiketler = [...(eski.etiketler ?? [])];
    yazilan.etiketler = etiketler;
  }
  const notlar = notBirlestir(eski.notlar, gelen.notlar);
  if ((notlar ?? "") !== (eski.notlar ?? "")) {
    onceki.notlar = eski.notlar;
    yazilan.notlar = notlar ?? null;
  }
  return { onceki, yazilan };
}

/** Dolu kullanıcı alanı sayısı (mükerrer ana kayıt önerisi). */
export function doluAlanSayisi(k: {
  isletmeAdi?: string | null;
  yetkiliAdi?: string | null;
  eposta?: string | null;
  ekTelefon?: string | null;
  telefonE164?: string | null;
  notlar?: string | null;
  etiketler?: readonly string[] | null;
}): number {
  let n = 0;
  if (!bos(k.isletmeAdi)) n++;
  if (!bos(k.yetkiliAdi)) n++;
  if (!bos(k.eposta)) n++;
  if (!bos(k.ekTelefon) || !bos(k.telefonE164)) n++;
  if (!bos(k.notlar)) n++;
  if ((k.etiketler?.length ?? 0) > 0) n++;
  return n;
}

export const GUNCELLEME_ALAN_ADLARI: Record<BirlestirmeAlani | "izin", string> = {
  isletmeAdi: "İşletme adı",
  yetkiliAdi: "Yetkili adı",
  eposta: "E-posta",
  notlar: "Not",
  etiketler: "Etiketler",
  izin: "WhatsApp izni",
};

export function alanMetni(alan: string, deger: unknown): string {
  if (deger == null || deger === "") return "—";
  if (Array.isArray(deger)) return deger.length ? deger.join(", ") : "—";
  if (alan === "izin" && typeof deger === "object" && deger && "izin" in deger) return String((deger as { izin: string }).izin);
  return String(deger);
}
