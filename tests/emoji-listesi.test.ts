import { describe, expect, it } from "vitest";
import {
  EMOJI_KATEGORILERI,
  EMOJI_LISTESI,
  SON_EMOJI_AZAMI,
  emojiSuz,
  imleceEmojiEkle,
  sonEmojiAnahtari,
  sonEmojiEkle,
  sonEmojileriOku,
  sonEmojileriYaz,
  tekEmojiKarakteriMi,
  type EmojiDeposu,
} from "@/lib/emoji-listesi";

describe("emoji listesi", () => {
  it("yaklaşık 150 geçerli tek emoji karakterinden oluşur; bayrak ve tekrar yok", () => {
    expect(EMOJI_LISTESI.length).toBeGreaterThanOrEqual(140);
    expect(EMOJI_LISTESI.length).toBeLessThanOrEqual(170);
    const karakterler = EMOJI_LISTESI.map((e) => e.karakter);
    expect(new Set(karakterler).size).toBe(karakterler.length);
    for (const e of EMOJI_LISTESI) {
      expect(tekEmojiKarakteriMi(e.karakter), e.karakter).toBe(true);
      expect(e.ad.trim().length, e.karakter).toBeGreaterThan(0);
      expect(e.anahtar.trim().length, e.karakter).toBeGreaterThan(0);
    }
    expect(tekEmojiKarakteriMi("😀😀")).toBe(false);
    expect(tekEmojiKarakteriMi("🇹🇷")).toBe(false);
    expect(tekEmojiKarakteriMi("👨‍👩‍👧")).toBe(false);
    for (const id of EMOJI_KATEGORILERI.map((k) => k.id)) {
      const adet = id === "sik" ? EMOJI_LISTESI.filter((e) => e.sik).length : EMOJI_LISTESI.filter((e) => e.kategori === id).length;
      expect(adet, id).toBeGreaterThan(0);
    }
    for (const karakter of ["📦", "🚚", "🧾", "💰", "📞", "✅", "❌", "⏰", "📍", "🎨", "👕", "🧵"]) {
      expect(karakterler, karakter).toContain(karakter);
    }
  });

  it("Türkçe anahtar kelimeyle süzer", () => {
    expect(emojiSuz("kargo").map((e) => e.karakter)).toEqual(expect.arrayContaining(["📦", "🚚"]));
    expect(emojiSuz("KARGO").some((e) => e.karakter === "📦")).toBe(true);
    expect(emojiSuz("kalp").every((e) => /kalp|sevgi|aşk/i.test(`${e.ad} ${e.anahtar}`) || e.karakter === "😍")).toBe(true);
    expect(emojiSuz("kalp").length).toBeGreaterThan(5);
    expect(emojiSuz("tamam").map((e) => e.karakter)).toEqual(expect.arrayContaining(["✅", "👍"]));
    expect(emojiSuz("Teşekkür").map((e) => e.karakter)).toContain("🙏");
    expect(emojiSuz("tesekkur").map((e) => e.karakter)).toContain("🙏");
    expect(emojiSuz("")).toHaveLength(EMOJI_LISTESI.length);
    expect(emojiSuz("   ")).toHaveLength(EMOJI_LISTESI.length);
    expect(emojiSuz("böylebirkelimeyok")).toEqual([]);
  });

  it("emojiyi imlecin olduğu yere ekler, sona değil", () => {
    expect(imleceEmojiEkle("abcdef", 2, 2, "✅", 100)).toEqual({ metin: "ab✅cdef", imlec: 3 });
    expect(imleceEmojiEkle("abcdef", 2, 5, "✅", 100)).toEqual({ metin: "ab✅f", imlec: 3 });
    expect(imleceEmojiEkle("merhaba", 7, 7, "😊", 100).metin).toBe("merhaba😊");
    expect(imleceEmojiEkle("", 0, 0, "📦", 100)).toEqual({ metin: "📦", imlec: 2 });
    const yuz = "😀";
    expect(imleceEmojiEkle(`ab${yuz}cd`, 2, 2, "✅", 100).metin).toBe(`ab✅${yuz}cd`);
    expect(imleceEmojiEkle("abcdef", 2, 2, "✅", 6)).toEqual({ metin: "ab✅cde", imlec: 3 });
    expect(imleceEmojiEkle("abc", 3, 3, yuz, 4)).toEqual({ metin: "abc", imlec: 3 });
    expect(imleceEmojiEkle("abcdef", -5, 1, "✅", 100).metin).toBe("✅bcdef");
  });
});

describe("son kullanılan emojiler", () => {
  const bellek = (): EmojiDeposu & { veri: Map<string, string> } => {
    const veri = new Map<string, string>();
    return {
      veri,
      getItem: (k) => veri.get(k) ?? null,
      setItem: (k, v) => void veri.set(k, v),
    };
  };

  it("depo yokken ya da erişilemezken çökmez", () => {
    const anahtar = sonEmojiAnahtari("kullanici-1");
    expect(sonEmojileriOku(null, anahtar)).toEqual([]);
    expect(sonEmojileriYaz(null, anahtar, ["✅"])).toBe(false);
    const kapali: EmojiDeposu = {
      getItem() {
        throw new Error("depolama kapalı");
      },
      setItem() {
        throw new Error("depolama kapalı");
      },
    };
    expect(sonEmojileriOku(kapali, anahtar)).toEqual([]);
    expect(sonEmojileriYaz(kapali, anahtar, ["✅"])).toBe(false);
    const bozuk = bellek();
    bozuk.setItem(anahtar, "{bozuk");
    expect(sonEmojileriOku(bozuk, anahtar)).toEqual([]);
    bozuk.setItem(anahtar, JSON.stringify(["yok", "✅", "✅", "🇹🇷", 1]));
    expect(sonEmojileriOku(bozuk, anahtar)).toEqual(["✅"]);
  });

  it("kullanıcı başına en fazla 24 emoji tutar, en yenisi başta", () => {
    const depo = bellek();
    const anahtar = sonEmojiAnahtari("ali");
    const diger = sonEmojiAnahtari("ayse");
    let liste: string[] = [];
    for (const e of EMOJI_LISTESI.slice(0, SON_EMOJI_AZAMI + 3)) {
      liste = sonEmojiEkle(liste, e.karakter);
      expect(sonEmojileriYaz(depo, anahtar, liste)).toBe(true);
    }
    expect(liste).toHaveLength(SON_EMOJI_AZAMI);
    expect(liste[0]).toBe(EMOJI_LISTESI[SON_EMOJI_AZAMI + 2].karakter);
    expect(sonEmojileriOku(depo, anahtar)).toEqual(liste);
    expect(sonEmojileriOku(depo, diger)).toEqual([]);
    const tekrar = sonEmojiEkle(liste, liste[3]);
    expect(tekrar[0]).toBe(liste[3]);
    expect(tekrar.filter((e) => e === liste[3])).toHaveLength(1);
    expect(sonEmojiEkle(liste, "yok")).toEqual(liste);
  });
});
