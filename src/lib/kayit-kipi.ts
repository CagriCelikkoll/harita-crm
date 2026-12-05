// Kayıt kipi (veritabanına bağımlı değil): uygulama (repo/sistem/uyelik.ts) ve hazırlık denetimi aynı kuralı kullanır.
// KAYIT_KIPI tanımsızsa NODE_ENV=production iken "davetle", geliştirme ve testlerde "acik".
export type KayitKipi = "acik" | "davetle";

export function kayitKipi(ortam: Readonly<Record<string, string | undefined>> = process.env): KayitKipi {
  const deger = ortam.KAYIT_KIPI?.trim().toLowerCase();
  if (!deger) return ortam.NODE_ENV === "production" ? "davetle" : "acik";
  return deger === "davetle" ? "davetle" : "acik";
}
