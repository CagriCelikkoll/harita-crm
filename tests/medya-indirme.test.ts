// Gelen medya: yeniden deneme aralığı, işçi beklemesi, log metninden gizli ayıklama, alıntı etiketi.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { alintiEtiketi } from "@/lib/gelen-kutusu";
import { MEDYA_DENEME_ARALIKLARI_MS, medyaBeklemeMs, medyaDenemeAraligiMs, medyaKullaniciMetni, medyaLogMetni, medyaLogSatiri } from "@/lib/medya-indirme";

const oku = (d: string) => fs.readFileSync(path.resolve(__dirname, "..", d), "utf8");

describe("medya yeniden deneme", () => {
  it("bekleme 10 sn'den 60 dk'ya (~2 saat); 8 aralık", () => {
    expect(MEDYA_DENEME_ARALIKLARI_MS).toEqual([10_000, 30_000, 60_000, 120_000, 300_000, 900_000, 1_800_000, 3_600_000]);
    expect(MEDYA_DENEME_ARALIKLARI_MS.reduce((a, b) => a + b, 0)).toBe(6_820_000);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(medyaDenemeAraligiMs)).toEqual([...MEDYA_DENEME_ARALIKLARI_MS, 3_600_000]);
  });

  it("sıradaki deneme tur aralığından önceyse o kadar beklenir; yoksa tur aralığı", () => {
    const simdi = Date.parse("2026-12-08T12:42:00.000Z");
    expect(medyaBeklemeMs(30_000, null, simdi)).toBe(30_000);
    expect(medyaBeklemeMs(30_000, new Date(simdi + 10_000), simdi)).toBe(10_000);
    expect(medyaBeklemeMs(30_000, new Date(simdi + 120_000), simdi)).toBe(30_000);
    expect(medyaBeklemeMs(30_000, new Date(simdi - 1000), simdi)).toBe(0);
  });

  it("işçi, erken medya denemesinde tur aralığından önce uyanır; sorgu hatası işçiyi düşürmez", () => {
    const isci = oku("scripts/worker.ts");
    expect(isci).toContain("medyaBeklemeMs(aralikMs, sonraki, Date.now())");
    expect(isci).toContain("sonrakiMedyaDenemesi(new Date())");
    expect(isci).toContain('console.error("[işçi] medya deneme zamanı okunamadı:"');
    const cagri = isci.indexOf("const sonraki = sonrakiMedyaDenemesi(new Date())");
    const govde = isci.slice(cagri - 40, isci.indexOf("await bekle(sure"));
    expect(govde).toContain("try {");
    expect(govde).toContain("catch");
  });

  it("kullanıcı metni sabittir; EAA anahtarı ve dosya yolu logda da maskelenir", () => {
    const errno = { code: "ENOSPC", message: "ENOSPC: no space left on device, write '/data/medya/gizli/EAAAsupersecret123.jpg'" };
    expect(medyaKullaniciMetni(errno)).toBe("Dosya yazılamadı");
    expect(medyaKullaniciMetni(errno)).not.toContain("EAAA");
    expect(medyaKullaniciMetni(errno)).not.toContain("/data/medya");
    expect(medyaKullaniciMetni({ http: 503, kod: 1, message: "token EAAAsupersecret123" })).toBe("Meta medyayı vermedi (HTTP 503)");
    expect(medyaKullaniciMetni({ http: 0, message: "zaman aşımı" })).toBe("Bağlantı zaman aşımı");
    expect(medyaKullaniciMetni({ http: 429, message: "slow" })).toBe("Meta medyayı vermedi (HTTP 429)");
    const satir = medyaLogSatiri("m1", 1, { http: 503, kod: 1, code: "ENOSPC" }, errno.message);
    expect(satir).toContain("HTTP 503");
    expect(satir).toContain("Meta 1");
    expect(satir).toContain("code ENOSPC");
    expect(satir).not.toContain("EAAA");
    expect(satir).not.toContain("/data/medya");
    const maskeli = medyaLogMetni("C:\\veri\\medya\\EAAAabc token=gizli Bearer xyz");
    expect(maskeli).not.toContain("EAAA");
    expect(maskeli).not.toContain("xyz");
    expect(maskeli).not.toContain("veri");
  });

  it("log metninde adres, imza ve anahtar kalmaz", () => {
    const temiz = medyaLogMetni(
      "HTTP 503: bak https://lookaside.fbsbx.com/a?mid=1&signature=gizli-imza&access_token=anahtar Bearer abcdef",
    );
    expect(temiz).not.toContain("gizli-imza");
    expect(temiz).not.toContain("anahtar");
    expect(temiz).not.toContain("abcdef");
    expect(temiz).not.toMatch(/https?:\/\//);
    expect(temiz).toContain("HTTP 503");
    expect(temiz).toContain("[adres]");
  });
});

describe("alıntı etiketi", () => {
  it("'Siz' yalnızca giden mesajda; gelen mesajda ad, yoksa numara", () => {
    expect(alintiEtiketi("giden", { ad: "Ege Emlak", telefon: "0532" })).toBe("Siz");
    expect(alintiEtiketi("gelen", { ad: "Ayşe Yılmaz", telefon: "+905321112233" })).toBe("Ayşe Yılmaz");
    expect(alintiEtiketi("gelen", { ad: "İsimsiz kişi", telefon: "+905321112233" })).toBe("+905321112233");
    expect(alintiEtiketi("gelen", { ad: "", telefon: null })).toBe("Müşteri");
    expect(alintiEtiketi(null, { ad: "Ayşe" })).toBeNull();
    const ekran = oku("src/app/(app)/gelen-kutusu/gelen-kutusu.tsx");
    expect(ekran).toContain("alintiEtiketi(yanit.yon, kisi)");
    expect(ekran).toContain("alintiEtiketi(props.yanitlanan.yon, { ad: props.a.sohbet.ad, telefon: props.a.sohbet.telefon })");
    expect(ekran).not.toContain('yanit.yon === "giden" ? "Siz"');
    expect(ekran).toContain("için indirmeyi tekrar dene");
    expect(ekran).toContain('y.durum === 429 ? "Biraz sonra tekrar deneyin"');
    expect(ekran).toContain('d?.neden === "İndiriliyor"');
    expect(ekran).toContain('bildir("Fotoğraf zaten indiriliyor")');
    expect(ekran).toContain('medya.neden !== "İndiriliyor"');
  });
});
