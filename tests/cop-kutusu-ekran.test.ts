// Çöp kutusu ekranı: iki bölüm, boş durumlar ve "tümünü seç" kutusunun üç hali.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tumunuSecDurumu } from "@/app/(app)/kayitlar/cop-kutusu/ekran";

describe("çöp kutusu ekranı", () => {
  it("tümünü seç: seçim yoksa boş, kısmi seçimde ara durum, hepsi seçiliyse dolu", () => {
    expect(tumunuSecDurumu(0, 4)).toBe("bos");
    expect(tumunuSecDurumu(0, 0)).toBe("bos");
    expect(tumunuSecDurumu(1, 4)).toBe("kismi");
    expect(tumunuSecDurumu(3, 4)).toBe("kismi");
    expect(tumunuSecDurumu(4, 4)).toBe("dolu");
  });

  it("Kayıtlar ve Sohbetler başlıkları; boşta tablo ve düğme yok, ikisi de boşsa tek mesaj", () => {
    const e = fs.readFileSync(path.resolve(__dirname, "../src/app/(app)/kayitlar/cop-kutusu/ekran.tsx"), "utf8");
    expect(e).toContain(">Kayıtlar<");
    expect(e).toContain(">Sohbetler<");
    expect(e).toContain("Çöp kutusunda kayıt yok.");
    expect(e).toContain("Çöp kutusunda sohbet yok.");
    expect(e).toContain("Çöp kutusu boş. Silinen kayıtlar ve sohbetler burada 30 gün saklanır.");
    expect(e).toContain("{kayitVar ? (");
    expect(e).toContain('checked={tumu === "dolu"}');
    expect(e).toContain('belirsiz={tumu === "kismi"}');
  });
});
