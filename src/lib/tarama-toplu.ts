// Tarama sonuçlarında toplu İlgilen / Geç: sonuç metni ve son toplu işlemin Geri al grupları (saf).
import { sayiYaz } from "./bicim";
import type { IncelemeDurumu } from "./sabitler";

/** "12 kayda eklendi, 3 zaten kayıtlıydı" / "5 kayıt geçildi". */
export function topluSonucMetni(inceleme: IncelemeDurumu, guncellenen: number, zatenAyni: number): string {
  if (inceleme === "ilgileniyor") {
    return `${sayiYaz(guncellenen)} kayda eklendi${zatenAyni ? `, ${sayiYaz(zatenAyni)} zaten kayıtlıydı` : ""}`;
  }
  if (inceleme === "ilgilenmiyor") {
    return `${sayiYaz(guncellenen)} kayıt geçildi${zatenAyni ? `, ${sayiYaz(zatenAyni)} zaten geçilmişti` : ""}`;
  }
  return `${sayiYaz(guncellenen)} kaydın kararı geri alındı`;
}

/**
 * Son toplu işlemi geri almak için: kararı değişen her kayıt işlemden önceki kararına döner. Önceki karara göre
 * gruplanır (her grup tek istek). Önceki kararı bilinmeyen kayıt "incelenmedi"ye döner.
 */
export function geriAlGruplari(onceki: Record<string, IncelemeDurumu>, idler: string[]): [IncelemeDurumu, string[]][] {
  const gruplar = new Map<IncelemeDurumu, string[]>();
  for (const id of idler) {
    const d = onceki[id] ?? "incelenmedi";
    gruplar.set(d, [...(gruplar.get(d) ?? []), id]);
  }
  return [...gruplar.entries()];
}
