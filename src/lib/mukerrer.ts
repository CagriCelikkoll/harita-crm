// Mükerrer kayıt gruplama. Aynı normalize telefon (telefonE164 ya da ek telefon) veya aynı place_id tek gruptadır
// (geçişli: A telefonu B ile, B place_id'si C ile ortaksa üçü bir gruptur). Veritabanına bağımlı değildir.
import { telefonNormallestir } from "@/lib/adres-normal";

export type MukerrerGirdi = {
  id: string;
  telefonE164: string | null;
  ekTelefon: string | null;
  placeId: string | null;
  /** Çok dolu alan önce; eşitlikte daha eski kayıt. */
  dolu: number;
  olusturmaMs: number;
};

/** Gruplar: ilk eleman önerilen ana kayıt (en çok dolu alan, eşitlikte en eski). Tekil kayıtlar dönmez. */
export function mukerrerGrupla(adaylar: readonly MukerrerGirdi[]): string[][] {
  const ebeveyn = new Map<string, string>();
  const bul = (id: string): string => {
    const p = ebeveyn.get(id) ?? id;
    if (p === id) return id;
    const k = bul(p);
    ebeveyn.set(id, k);
    return k;
  };
  const birlestir = (a: string, b: string) => {
    const ka = bul(a);
    const kb = bul(b);
    if (ka !== kb) ebeveyn.set(kb, ka);
  };
  for (const a of adaylar) ebeveyn.set(a.id, a.id);

  const telefon = new Map<string, string>();
  const yer = new Map<string, string>();
  const bagla = (harita: Map<string, string>, anahtar: string | null, id: string) => {
    if (!anahtar) return;
    const once = harita.get(anahtar);
    if (once) birlestir(once, id);
    else harita.set(anahtar, id);
  };
  for (const a of adaylar) {
    bagla(telefon, a.telefonE164, a.id);
    const ek = telefonNormallestir(a.ekTelefon);
    if (ek && ek !== a.telefonE164) bagla(telefon, ek, a.id);
    bagla(yer, a.placeId, a.id);
  }

  const gruplar = new Map<string, MukerrerGirdi[]>();
  for (const a of adaylar) {
    const k = bul(a.id);
    const g = gruplar.get(k);
    if (g) g.push(a);
    else gruplar.set(k, [a]);
  }
  const sonuc: string[][] = [];
  for (const uyeler of gruplar.values()) {
    if (uyeler.length < 2) continue;
    uyeler.sort((a, b) => b.dolu - a.dolu || a.olusturmaMs - b.olusturmaMs || (a.id < b.id ? -1 : 1));
    sonuc.push(uyeler.map((u) => u.id));
  }
  sonuc.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return sonuc;
}
