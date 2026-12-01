// Bölge tara: serbest metin sorgusu (kullanıcının yazdığı metin; Google içeriği değil).
import { kategoriBul } from "./kategoriler";
import { sayiYaz } from "./bicim";
import { metinTaramaTahmini } from "./places-birimleri";

/** Kırpılmış metin 2–80 karakter ve en az bir harf ya da rakam içeriyorsa geçerlidir. */
export function aramaMetniDogrula(ham: string): { tamam: true; metin: string } | { tamam: false; hata: string } {
  const metin = ham.trim();
  if (!metin) return { tamam: false, hata: "Arama metni boş." };
  if (metin.length < 2 || metin.length > 80) return { tamam: false, hata: "Arama metni 2–80 karakter olmalı." };
  if (!/\p{L}|\p{N}/u.test(metin)) return { tamam: false, hata: "Arama metni yalnızca simge olamaz." };
  return { tamam: true, metin };
}

export function metinTaramaTahminMetni(butce: number): string {
  return `Bu arama yaklaşık ${sayiYaz(metinTaramaTahmini(butce))} birim harcar`;
}

export function metinTaramaKotaMesaji(butce: number): string {
  return `${metinTaramaTahminMetni(butce)}; aylık kotanız yetmiyor.`;
}

/** Tarama geçmişi ve sonuç başlığı. Serbest metinde: "Metin: … · yer · km". */
export function taramaGecmisMetni(t: {
  aramaMetni: string | null;
  kategori: string;
  adresMetni: string | null;
  yaricapM: number;
}): string {
  const km = `${t.yaricapM / 1000} km`;
  if (t.aramaMetni) {
    const yer = t.adresMetni?.trim() || "Haritadan seçilen nokta";
    return `Metin: ${t.aramaMetni} · ${yer} · ${km}`;
  }
  return `${kategoriBul(t.kategori)?.etiket ?? (t.kategori || "Kategori")} · ${km}`;
}
