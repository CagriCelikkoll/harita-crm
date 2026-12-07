// Click-to-WhatsApp `referral` alanının saklanan ve ekranda gösterilen hali. Veritabanına bağımlı değildir.

export const KAYNAK_REKLAM_ETIKETI = "kaynak-reklam";
/** Kayıt notundaki ilk reklam satırının başı. İkinci reklamda not tekrar yazılmaz. */
export const REKLAM_NOT_ONEKI = "Reklamdan geldi";

export type MesajReferral = {
  source_url: string | null;
  source_type: string | null;
  headline: string | null;
  body: string | null;
  ctwa_clid: string | null;
};

const kes = (deger: string | undefined, uzunluk: number) => {
  const s = deger?.trim();
  return s ? s.slice(0, uzunluk) : null;
};

/** Webhook'taki referral nesnesi. Alan yoksa null (mevcut akış değişmez). */
export function referralOku(r: {
  source_url?: string;
  source_type?: string;
  headline?: string;
  body?: string;
  ctwa_clid?: string;
} | null | undefined): MesajReferral | null {
  if (!r) return null;
  return {
    source_url: kes(r.source_url, 2000),
    source_type: kes(r.source_type, 40),
    headline: kes(r.headline, 200),
    body: kes(r.body, 1000),
    ctwa_clid: kes(r.ctwa_clid, 200),
  };
}

export function reklamNotu(headline: string | null): string {
  return headline ? `${REKLAM_NOT_ONEKI}: ${headline}` : REKLAM_NOT_ONEKI;
}

/** Yalnızca http ve https tıklanabilir. javascript:, data: ve bozuk adresler bağlantı olmaz. */
export function guvenliBaglanti(url: string | null | undefined): string | null {
  if (!url) return null;
  let adres: URL;
  try {
    adres = new URL(url);
  } catch {
    return null;
  }
  if (adres.protocol !== "http:" && adres.protocol !== "https:") return null;
  return adres.href;
}
