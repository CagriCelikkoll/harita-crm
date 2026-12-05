/** Yönlendirme hedefini yalnızca site içi yollarla sınırlar (açık yönlendirme engeli). */
export function guvenliYol(yol: string | null | undefined, varsayilan = "/panel") {
  return yol && yol.startsWith("/") && !yol.startsWith("//") && !yol.startsWith("/\\") ? yol : varsayilan;
}

/**
 * Dış kaynaktan (Google Places vb.) gelen adresi tıklanabilir bağlantı yapmadan önce denetler: yalnızca http/https.
 * javascript:, data:, vbscript: ya da çözülemeyen adres null döner; arayüz bunu düz metin gösterir.
 */
export function disBaglanti(adres: string | null | undefined): string | null {
  if (!adres) return null;
  try {
    const u = new URL(adres.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}
