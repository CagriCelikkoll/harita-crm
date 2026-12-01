// Tarama oturumunun ad/adres önbelleği. Yalnızca bu sekmenin belleği (modül Map'i); sayfa yenilenince silinir.
// Tarayıcı depolamasına ve veritabanına yazılmaz.
export type TaramaIsmi = { ad: string; adres: string | null };

const bellek = new Map<string, Record<string, TaramaIsmi>>();
const dinleyiciler = new Set<() => void>();
let surum = 0;
const anliklar = new Map<string, { surum: number; metin: string }>();

export function taramaIsimAbone(dinle: () => void) {
  dinleyiciler.add(dinle);
  return () => dinleyiciler.delete(dinle);
}

/** useSyncExternalStore için kararlı anlık görüntü. */
export function taramaIsimAnlik(taramaId: string): string {
  const kayit = anliklar.get(taramaId);
  if (kayit?.surum === surum) return kayit.metin;
  const metin = JSON.stringify(bellek.get(taramaId) ?? {});
  anliklar.set(taramaId, { surum, metin });
  return metin;
}

export function taramaIsimleriOku(taramaId: string): Record<string, TaramaIsmi> {
  return bellek.get(taramaId) ?? {};
}

export function taramaIsimleriYaz(taramaId: string, ek: Record<string, TaramaIsmi>) {
  if (!Object.keys(ek).length) return;
  bellek.set(taramaId, { ...(bellek.get(taramaId) ?? {}), ...ek });
  surum += 1;
  for (const dinle of dinleyiciler) dinle();
}
