// Gelen kutusu ve hazır cevap yazma alanının emoji seçicisi. Liste elle derlenir (ek paket yok):
// yaygın tek emojiler, Türkçe arama kelimeleri. Bayrak, birleşik aile ve ten rengi yok.
// "Son kullanılanlar" kullanıcı başına localStorage'da tutulur; depo yoksa ya da yazılamazsa sessizce boş kalır.

export type EmojiKategoriId = "sik" | "yuz" | "el" | "kalp" | "is";

export const EMOJI_KATEGORILERI: readonly { id: EmojiKategoriId; ad: string }[] = [
  { id: "sik", ad: "Sık kullanılanlar" },
  { id: "yuz", ad: "Yüzler" },
  { id: "el", ad: "El işaretleri" },
  { id: "kalp", ad: "Kalp ve semboller" },
  { id: "is", ad: "İş ve nesneler" },
];

export type EmojiKaydi = {
  karakter: string;
  /** Düğmenin title / aria-label metni. */
  ad: string;
  /** Türkçe arama kelimeleri, boşlukla ayrılmış. */
  anahtar: string;
  kategori: Exclude<EmojiKategoriId, "sik">;
  /** "Sık kullanılanlar" sekmesinde de gösterilir. */
  sik: boolean;
};

type Satir = readonly [karakter: string, ad: string, anahtar: string, sik: 0 | 1];

const grup = (kategori: EmojiKaydi["kategori"], satirlar: readonly Satir[]): EmojiKaydi[] =>
  satirlar.map(([karakter, ad, anahtar, sik]) => ({ karakter, ad, anahtar, kategori, sik: sik === 1 }));

const YUZLER = grup("yuz", [
  ["😀", "Gülen yüz", "gülme mutlu tebessüm", 1],
  ["😃", "Sevinç", "sevinç mutlu", 0],
  ["😄", "Neşe", "neşe gülme", 0],
  ["😁", "Sırıtma", "sırıtma gülme", 0],
  ["😆", "Kısık göz", "gülme kısık", 0],
  ["😅", "Rahatlama", "ter gülme rahat", 1],
  ["🤣", "Kahkaha", "kahkaha gülme", 0],
  ["😂", "Sevinç gözyaşı", "gülme gözyaşı", 1],
  ["🙂", "Hafif gülümseme", "gülümseme tebessüm", 0],
  ["😉", "Göz kırpma", "göz kırpma şaka", 1],
  ["😊", "Gülümseyen", "gülümseme mutlu tebessüm", 1],
  ["😇", "Melek", "melek masum", 0],
  ["🥰", "Seven yüz", "sevgi sevmek aşk", 0],
  ["😍", "Kalpli göz", "aşk kalp sevgi", 1],
  ["🤩", "Hayran", "hayran yıldız", 0],
  ["😘", "Öpücük", "öpücük sevgi", 0],
  ["😗", "Öpen yüz", "öpücük", 0],
  ["😚", "Kapalı öpücük", "öpücük", 0],
  ["😋", "Lezzetli", "lezzet yemek", 0],
  ["😛", "Dil çıkaran", "dil şaka", 0],
  ["😜", "Şaka", "şaka göz", 0],
  ["🤪", "Çılgın", "çılgın şaka", 0],
  ["🤗", "Kucaklayan", "kucak sarılma", 0],
  ["🤭", "Utanan", "utanma gizleme", 0],
  ["🤫", "Sus işareti", "sus sessiz", 0],
  ["🤔", "Düşünen", "düşünmek soru", 0],
  ["🫡", "Selam", "selam saygı", 0],
  ["😐", "İfadesiz", "ifadesiz nötr", 0],
  ["😑", "Donuk", "donuk nötr", 0],
  ["😏", "İmalı", "ima alay", 0],
  ["😒", "Keyifsiz", "keyifsiz sıkılma", 0],
  ["🙄", "Göz devirme", "göz devirme", 0],
  ["😮", "Şaşkın", "şaşkın hayret", 0],
  ["😲", "Afallamış", "afallama şok", 0],
  ["😳", "Utanmış", "utanç kızarma", 0],
  ["🥺", "Yalvaran", "yalvarma lütfen", 0],
  ["😢", "Üzgün", "üzgün ağlama", 0],
  ["😭", "Ağlayan", "ağlama üzgün", 0],
  ["😤", "Sinirli", "öfke sinir", 0],
  ["😠", "Kızgın", "kızgın sinir", 0],
  ["😡", "Öfkeli", "öfke kızgın", 0],
  ["🤯", "Şok", "şok şaşkın", 0],
  ["😱", "Korkmuş", "korku çığlık", 0],
  ["😴", "Uyuyan", "uyku yorgun", 0],
  ["😷", "Maskeli", "maske hasta", 0],
  ["😎", "Havalı", "havalı gözlük", 0],
]);

const ELLER = grup("el", [
  ["👋", "El sallama", "merhaba veda el", 1],
  ["👍", "Beğeni", "beğen tamam evet", 1],
  ["👎", "Beğenmeme", "beğenmeme hayır", 0],
  ["👏", "Alkış", "alkış tebrik", 1],
  ["🙌", "Kutlama", "kutlama yaşasın", 0],
  ["👐", "Açık eller", "açık el", 0],
  ["🤲", "Avuç", "rica lütfen", 0],
  ["🤝", "Tokalaşma", "anlaşma tokalaşma", 0],
  ["🙏", "Teşekkür", "teşekkür rica lütfen dua", 1],
  ["🤞", "Şans", "şans", 0],
  ["🤟", "Seni seviyorum", "sevgi el", 0],
  ["🤘", "Boynuz işareti", "rock el", 0],
  ["👌", "Tamam işareti", "tamam ok", 1],
  ["🤌", "Parmak işareti", "parmak işaret", 0],
  ["👈", "Sol", "sol yön", 0],
  ["👉", "Sağ", "sağ yön", 0],
  ["👆", "Yukarı", "yukarı yön", 0],
  ["👇", "Aşağı", "aşağı yön", 0],
  ["✋", "Dur", "dur el", 0],
  ["🤚", "Kaldırılmış el", "el dur", 0],
  ["🖐️", "Açık el", "el beş", 0],
  ["🖖", "Selam işareti", "selam el", 0],
  ["💪", "Güç", "güç kas", 0],
  ["✊", "Yumruk", "yumruk güç", 0],
  ["👊", "Vuruş", "yumruk", 0],
  ["🫶", "Kalp eli", "kalp sevgi el", 0],
]);

const KALPLER = grup("kalp", [
  ["❤️", "Kırmızı kalp", "kalp sevgi aşk", 1],
  ["💖", "Parlayan kalp", "kalp sevgi", 0],
  ["💗", "Büyüyen kalp", "kalp sevgi", 0],
  ["💓", "Atan kalp", "kalp sevgi", 0],
  ["💕", "İki kalp", "kalp sevgi", 0],
  ["💘", "Aşk oku", "kalp aşk", 0],
  ["💝", "Hediye kalp", "kalp hediye", 0],
  ["💞", "Dönen kalpler", "kalp sevgi", 0],
  ["💟", "Kalp süsü", "kalp", 0],
  ["💔", "Kırık kalp", "kalp üzgün ayrılık", 0],
  ["🧡", "Turuncu kalp", "kalp turuncu", 0],
  ["💛", "Sarı kalp", "kalp sarı", 0],
  ["💚", "Yeşil kalp", "kalp yeşil", 0],
  ["💙", "Mavi kalp", "kalp mavi", 0],
  ["💜", "Mor kalp", "kalp mor", 0],
  ["🖤", "Siyah kalp", "kalp siyah", 0],
  ["🤍", "Beyaz kalp", "kalp beyaz", 0],
  ["🤎", "Kahverengi kalp", "kalp", 0],
  ["💯", "Yüz puan", "yüz harika tam", 0],
  ["✨", "Parıltı", "parıltı yeni", 1],
  ["⭐", "Yıldız", "yıldız", 0],
  ["🌟", "Parlak yıldız", "yıldız", 0],
  ["⚡", "Şimşek", "şimşek hızlı", 0],
  ["🔥", "Ateş", "ateş harika", 0],
  ["🎉", "Kutlama", "kutlama tebrik parti", 1],
  ["🎊", "Konfeti", "kutlama", 0],
  ["🎁", "Hediye", "hediye", 0],
  ["🏆", "Kupa", "başarı ödül", 0],
  ["✅", "Onay", "tamam evet onay", 1],
  ["❌", "Çarpı", "hayır iptal yanlış", 1],
  ["💡", "Fikir", "fikir öneri", 0],
  ["💬", "Mesaj", "mesaj sohbet", 0],
  ["🔔", "Bildirim", "bildirim zil", 0],
]);

const ISLER = grup("is", [
  ["📦", "Koli", "koli paket kargo", 1],
  ["📬", "Dolu kutu", "gelen posta", 0],
  ["📭", "Boş kutu", "boş posta", 0],
  ["📮", "Posta kutusu", "posta", 0],
  ["📧", "E-posta", "e-posta mail", 0],
  ["📨", "Mektup", "mektup", 0],
  ["📩", "Zarf", "zarf mesaj", 0],
  ["📤", "Giden kutusu", "giden kutu", 0],
  ["📥", "Gelen kutusu", "gelen kutu", 0],
  ["🚚", "Kamyon", "kargo teslimat kamyon", 1],
  ["🚛", "Tır", "nakliye kamyon", 0],
  ["🚗", "Araba", "araba teslimat", 0],
  ["🏪", "Dükkan", "dükkan mağaza", 0],
  ["🏬", "Mağaza", "mağaza", 0],
  ["🛒", "Sepet", "sepet alışveriş", 0],
  ["💳", "Kart", "kart ödeme", 0],
  ["💰", "Para", "para ücret fiyat", 1],
  ["💵", "Nakit", "nakit dolar", 0],
  ["💶", "Euro", "euro para", 0],
  ["🧾", "Fiş", "fiş fatura makbuz", 1],
  ["📌", "Raptiye", "raptiye sabitle", 0],
  ["📎", "Ataş", "ataş dosya", 0],
  ["📝", "Not", "not yazı", 0],
  ["📋", "Liste", "liste pano", 0],
  ["📅", "Takvim", "takvim tarih randevu", 0],
  ["⏰", "Saat", "saat zaman randevu", 1],
  ["📞", "Telefon", "telefon ara arama", 1],
  ["📱", "Cep telefonu", "telefon cep", 0],
  ["💻", "Bilgisayar", "bilgisayar", 0],
  ["📷", "Fotoğraf", "fotoğraf kamera", 0],
  ["📍", "Konum", "konum adres yer", 1],
  ["🏠", "Ev", "ev adres", 0],
  ["🏢", "Ofis", "ofis iş", 0],
  ["🏭", "Fabrika", "fabrika üretim", 0],
  ["🎨", "Boya", "boya renk tasarım", 1],
  ["👕", "Tişört", "tişört gömlek tekstil", 1],
  ["👖", "Pantolon", "pantolon tekstil", 0],
  ["👗", "Elbise", "elbise tekstil", 0],
  ["🧥", "Mont", "mont ceket tekstil", 0],
  ["🧢", "Şapka", "şapka", 0],
  ["👟", "Ayakkabı", "ayakkabı", 0],
  ["👜", "Çanta", "çanta", 0],
  ["🧵", "İplik", "iplik dikiş tekstil", 1],
  ["🪡", "İğne", "iğne dikiş tekstil", 0],
  ["🧶", "Yün", "yün ip tekstil", 0],
  ["✂️", "Makas", "makas kesim tekstil", 0],
]);

export const EMOJI_LISTESI: readonly EmojiKaydi[] = [...YUZLER, ...ELLER, ...KALPLER, ...ISLER];

const GECERLI = new Set(EMOJI_LISTESI.map((e) => e.karakter));

/** Arama: Türkçe büyük/küçük harf ve şapkalı harf farkı yok sayılır ("Teşekkür" = "tesekkur"). */
const katla = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");

/** Sorgu boşsa tüm liste; değilse ad ya da anahtar kelimede geçenler. */
export function emojiSuz(sorgu: string, liste: readonly EmojiKaydi[] = EMOJI_LISTESI): EmojiKaydi[] {
  const q = katla(sorgu.trim());
  if (!q) return [...liste];
  return liste.filter((e) => e.karakter.includes(sorgu.trim()) || katla(`${e.ad} ${e.anahtar}`).includes(q));
}

export function kategoridekiler(id: EmojiKategoriId, liste: readonly EmojiKaydi[] = EMOJI_LISTESI): EmojiKaydi[] {
  return liste.filter((e) => (id === "sik" ? e.sik : e.kategori === id));
}

/**
 * Tek bir emoji karakteri: bir grafem, resimli karakter. Bayrak, ZWJ ailesi, tuş başlığı ve ten rengi değil.
 * İsteğe bağlı çeşit sunumu (U+FE0F) tek karakter sayılır (ör. kırmızı kalp).
 */
export function tekEmojiKarakteriMi(s: string): boolean {
  if (!s || s.includes("\u200D") || s.includes("\u20E3")) return false;
  if (/\p{Regional_Indicator}/u.test(s)) return false;
  if (/[\u{1F3FB}-\u{1F3FF}]/u.test(s)) return false;
  const adet = [...new Intl.Segmenter("tr", { granularity: "grapheme" }).segment(s)].length;
  return adet === 1 && /\p{Extended_Pictographic}/u.test(s);
}

/** Emojiyi imlecin olduğu yere (ya da seçili aralığın yerine) koyar. Sınırı aşan kuyruk kesilir; emoji yarım kalmaz. */
export function imleceEmojiEkle(
  metin: string,
  bas: number,
  bit: number,
  emoji: string,
  azami: number,
): { metin: string; imlec: number } {
  const sinir = Math.max(0, azami);
  const govde = metin.slice(0, sinir);
  const uzunluk = govde.length;
  const a = Math.max(0, Math.min(Number.isFinite(bas) ? Math.trunc(bas) : uzunluk, uzunluk));
  const b = Math.max(a, Math.min(Number.isFinite(bit) ? Math.trunc(bit) : a, uzunluk));
  const sol = govde.slice(0, a);
  const sag = govde.slice(b);
  if (sol.length + emoji.length > sinir) return { metin: govde, imlec: a };
  return { metin: (sol + emoji + sag).slice(0, sinir), imlec: sol.length + emoji.length };
}

export const SON_EMOJI_AZAMI = 24;

export const sonEmojiAnahtari = (kullaniciId: string) => `harita-crm:son-emoji:v1:${kullaniciId}`;

export type EmojiDeposu = { getItem(anahtar: string): string | null; setItem(anahtar: string, deger: string): void };

/** En yeni başta, en fazla SON_EMOJI_AZAMI, listede olanlar. */
export function sonEmojiEkle(mevcut: readonly string[], emoji: string, azami = SON_EMOJI_AZAMI): string[] {
  if (!GECERLI.has(emoji)) return [...mevcut].slice(0, azami);
  return [emoji, ...mevcut.filter((e) => e !== emoji)].slice(0, azami);
}

/** Depo yoksa, okunamazsa ya da değer bozuksa boş dizi (çökmez). */
export function sonEmojileriOku(depo: EmojiDeposu | null, anahtar: string): string[] {
  try {
    if (!depo) return [];
    const ham = depo.getItem(anahtar);
    if (!ham) return [];
    const veri: unknown = JSON.parse(ham);
    if (!Array.isArray(veri)) return [];
    const gorulen = new Set<string>();
    const sonuc: string[] = [];
    for (const x of veri) {
      if (typeof x !== "string" || !GECERLI.has(x) || gorulen.has(x)) continue;
      gorulen.add(x);
      sonuc.push(x);
      if (sonuc.length >= SON_EMOJI_AZAMI) break;
    }
    return sonuc;
  } catch {
    return [];
  }
}

/** Yazılamazsa false (kota, kapalı depolama). */
export function sonEmojileriYaz(depo: EmojiDeposu | null, anahtar: string, liste: readonly string[]): boolean {
  try {
    if (!depo) return false;
    depo.setItem(anahtar, JSON.stringify(liste.filter((e) => GECERLI.has(e)).slice(0, SON_EMOJI_AZAMI)));
    return true;
  } catch {
    return false;
  }
}
