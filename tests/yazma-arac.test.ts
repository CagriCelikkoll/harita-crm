// Gelen kutusu yazma araç çubuğu: dört düğme ortak Dugme "metin" türü, aynı sınıf, telefonda yalnız ikon.
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { YAZMA_ARAC_SINIFI, YazmaAracEtiketi } from "@/components/arayuz/dugme";

const oku = (d: string) => fs.readFileSync(path.resolve(__dirname, "..", d), "utf8");

describe("yazma alanı araç çubuğu", () => {
  it("etiket telefonda gizlenir; düğmeler aynı sınıfı ve seçili aria-expanded zeminini paylaşır", () => {
    expect(renderToStaticMarkup(createElement(YazmaAracEtiketi, null, "Dosya"))).toBe('<span class="max-[640px]:sr-only">Dosya</span>');
    expect(YAZMA_ARAC_SINIFI).toContain("!min-h-11");
    expect(YAZMA_ARAC_SINIFI).toContain("max-[640px]:!min-w-11");
    expect(YAZMA_ARAC_SINIFI).toContain("aria-expanded:!bg-basili");
  });

  it("Dosya, Emoji, Hazır cevap ve Şablon Dugme metin türünde; 16 px ikon ve kısa etiket", () => {
    const ek = oku("src/app/(app)/gelen-kutusu/ekler.tsx");
    const emoji = oku("src/components/arayuz/emoji-secici.tsx");
    const kutu = oku("src/app/(app)/gelen-kutusu/gelen-kutusu.tsx");
    expect(ek).toContain('tur="metin"');
    expect(ek).toContain('aria-label="Dosya ekle"');
    expect(ek).toContain("<YazmaAracEtiketi>Dosya</YazmaAracEtiketi>");
    expect(ek).toContain('<Simge ad="atac" boyut={16} />');
    expect(emoji).toContain('tur="metin"');
    expect(emoji).toContain('aria-label="Emoji ekle"');
    expect(emoji).toContain("<YazmaAracEtiketi>Emoji</YazmaAracEtiketi>");
    expect(kutu).toContain('aria-label="Hazır cevap"');
    expect(kutu).toContain("<YazmaAracEtiketi>Hazır cevap</YazmaAracEtiketi>");
    expect(kutu).toContain('<Simge ad="yanitla" boyut={16} />');
    expect(kutu).toContain('aria-label="Şablon gönder"');
    expect(kutu).toContain("<YazmaAracEtiketi>Şablon</YazmaAracEtiketi>");
    expect(kutu).toContain('<Simge ad="sablon" boyut={16} />');
    expect(kutu).not.toContain("Hazır cevabı kapat");
    expect(kutu).not.toContain("Şablonu kapat");
    for (const kaynak of [ek, emoji, kutu]) expect(kaynak).toContain("YAZMA_ARAC_SINIFI");
  });

  it("koyu menü ve sohbet başlığı kendi görünümünde; hover, basılı ve odak var", () => {
    const menu = oku("src/components/menu.tsx");
    expect(menu).toContain("hover:bg-menu-acik");
    expect(menu).toContain("active:bg-menu-cizgi");
    expect(menu).toContain("[--odak-rengi:var(--color-menu-vurgu)]");
    expect(oku("src/app/globals.css")).toContain(":focus-visible");
    const kutu = oku("src/app/(app)/gelen-kutusu/gelen-kutusu.tsx");
    expect(kutu).toContain("hover:bg-uzerine-gelme active:bg-basili lg:hidden");
    expect(kutu).toContain("hover:underline active:text-metin");
    expect(kutu).toContain("active:bg-basili");
    expect(kutu).toContain('className="dugme-tehlike dugme-kucuk"');
  });
});
