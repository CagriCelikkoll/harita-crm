// npm run istatistik: çalışma alanının toplu istatistikleri (salt okunur). Kayıt kaynakları, izin / RET / engel,
// kampanya mesajları (gönderilen, teslim, okunan, cevap, RET; şablon bazında, test modu hariç), gelen kutusu (sohbet,
// müşterinin başlattığı, mesaj sayıları, ilk yanıt süresi), durumlar, reklam, Google tarama hunisi; çöpteki kayıt ve
// sohbetlerin sayılmaması ve ayrıca yazılması; dönem süzgeci (İstanbul günü, bitiş dahil); başka çalışma alanının
// verisinin karışmaması; çıktıda kişisel veri olmaması; veritabanının salt okunur açılması; betiğin dosya yoksa
// oluşturmadan durması ve açtığı yolu yazması.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { argumanlariCoz, istatistikMetni, istatistikRaporu, oran, sureYaz } from "../scripts/istatistik-raporu";
import { saltOkunurAc } from "../scripts/salt-okunur-db";
import { istanbulAni } from "@/lib/zaman";
import { kiraciOlustur } from "./yardimci/fabrika";

const { db } = await import("@/server/db");
const s = db.$client;
const KOK = path.resolve(__dirname, "..");

const T = istanbulAni("2026-11-10", 12 * 60).getTime();
const SA = 3_600_000;
const EKIM = istanbulAni("2026-10-05", 12 * 60).getTime();

let sira = 0;
const id = (on: string) => `${on}-${++sira}`;

function kur(ad: string) {
  const { ctx } = kiraciOlustur(ad);
  const t = ctx.tenantId;
  const { slug } = s.prepare("select slug from tenants where id = ?").get(t) as { slug: string };

  const kayit = (o: {
    kaynak: string;
    durum?: string;
    inceleme?: string;
    iletiIzni?: string;
    tarih?: number;
    silindi?: number | null;
    kalici?: boolean;
  }) => {
    const k = id("lead");
    s.prepare(
      `insert into leads (id, tenant_id, kaynak, place_id, durum, inceleme, ileti_izni, isletme_adi, ek_telefon, olusturma_tarihi, guncelleme_tarihi, silindi_tarihi, kalici_silindi)
       values (?, ?, ?, ?, ?, ?, ?, 'Gizli Ad Ltd', '0532 111 22 33', ?, ?, ?, ?)`,
    ).run(
      k,
      t,
      o.kaynak,
      o.kaynak === "google" ? `P-${k}` : null,
      o.durum ?? "yeni",
      o.inceleme ?? "ilgileniyor",
      o.iletiIzni ?? "bekliyor",
      o.tarih ?? T,
      o.tarih ?? T,
      o.silindi ?? null,
      o.kalici ? 1 : 0,
    );
    return k;
  };
  const wk = (leadId: string, o: { izin?: string; kaynak?: string | null; reklam?: string | null }) =>
    s.prepare("insert into whatsapp_kisileri (tenant_id, lead_id, izin, izin_kaynagi, reklam_kimligi) values (?, ?, ?, ?, ?)").run(
      t,
      leadId,
      o.izin ?? "yok",
      o.kaynak ?? null,
      o.reklam ?? null,
    );

  // Kayıtlar
  const L1 = kayit({ kaynak: "google", durum: "gorusme" });
  wk(L1, { izin: "var", kaynak: "dogrudan_izin" });
  const L2 = kayit({ kaynak: "google", inceleme: "incelenmedi" });
  const L3 = kayit({ kaynak: "ice_aktarma", durum: "kazanildi", iletiIzni: "ret" });
  const L4 = kayit({ kaynak: "meta_reklam" });
  wk(L4, { izin: "var", kaynak: "form", reklam: "reklam-1" });
  const L5 = kayit({ kaynak: "elle", silindi: T }); // çöpte
  kayit({ kaynak: "elle", tarih: EKIM }); // L6: dönem dışı
  const L7 = kayit({ kaynak: "elle", silindi: T, kalici: true }); // kalıcı silinmiş (iz)

  // Google tarama
  const tarama = (tarih: number, bulunan: number, kayitlar: string[]) => {
    const sc = id("scan");
    s.prepare("insert into scans (id, tenant_id, yaricap_m, kategori, durum, bulunan_sayisi, olusturma_tarihi) values (?, ?, 1000, 'cafe', 'tamamlandi', ?, ?)").run(
      sc,
      t,
      bulunan,
      tarih,
    );
    for (const l of kayitlar) s.prepare("insert into tarama_sonuclari (tenant_id, scan_id, lead_id) values (?, ?, ?)").run(t, sc, l);
  };
  tarama(T, 3, [L1, L2, L5]);
  tarama(EKIM, 1, [L1]);

  // Kampanyalar
  const sablon = id("sablon");
  s.prepare(
    `insert into whatsapp_sablonlari (id, tenant_id, waba_id, meta_id, ad, dil, kategori, durum, bilesenler, degiskenler, abonelik_butonu)
     values (?, ?, 'w', ?, 'randevu_hatirlatma', 'tr', 'MARKETING', 'APPROVED', '[]', '[]', 0)`,
  ).run(sablon, t, id("meta"));
  const kampanya = (kanal: string, sandbox: boolean, sablonId: string | null) => {
    const k = id("kamp");
    s.prepare(
      `insert into kampanyalar (id, tenant_id, kanal, ad, sablon, filtre, sandbox, durum, sablon_id, olusturma_tarihi)
       values (?, ?, ?, 'Kasım', 'metin', '{}', ?, 'tamamlandi', ?, ?)`,
    ).run(k, t, kanal, sandbox ? 1 : 0, sablonId, T);
    return k;
  };
  const K1 = kampanya("whatsapp_api", false, sablon);
  const K2 = kampanya("whatsapp_api", true, sablon);
  const K3 = kampanya("eposta", false, null);
  const kuyruk = (k: string, kanal: string, leadId: string, durum: string, teslim: string | null, ozet: string | null = null) =>
    s.prepare(
      `insert into message_queue (id, tenant_id, kampanya_id, lead_id, kanal, durum, gonderim_tarihi, teslim_durumu, adres_ozeti)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id("q"), t, k, leadId, kanal, durum, durum === "gonderildi" ? T : null, teslim, ozet);
  kuyruk(K1, "whatsapp_api", L1, "gonderildi", "read");
  kuyruk(K1, "whatsapp_api", L3, "gonderildi", "delivered", "ozet-3");
  kuyruk(K1, "whatsapp_api", L4, "gonderildi", "failed");
  kuyruk(K1, "whatsapp_api", L5, "gonderildi", "read"); // çöpteki kayıt: sayılmaz
  kuyruk(K1, "whatsapp_api", L7, "gonderildi", "delivered"); // kalıcı silinmiş: istatistikte kalır
  kuyruk(K1, "whatsapp_api", L2, "basarisiz", null);
  kuyruk(K2, "whatsapp_api", L1, "gonderildi", "read"); // test modu: sayılmaz
  kuyruk(K3, "eposta", L4, "gonderildi", null);

  // Engel listesi: L3'ün adresi gönderimden sonra RET; Ekim'de kalıcı silmeden gelen bir engel.
  const engel = (ozet: string, kaynak: string, tarih: number, leadId: string | null) =>
    s.prepare("insert into engel_listesi (id, tenant_id, tur, ozet, kaynak, lead_id, tarih) values (?, ?, 'telefon', ?, ?, ?, ?)").run(
      id("e"),
      t,
      ozet,
      kaynak,
      leadId,
      tarih,
    );
  engel("ozet-3", "whatsapp_ret", T + SA, null);
  engel("ozet-x", "kayit_silme", EKIM, null);

  // Gelen kutusu
  const sohbet = (leadId: string, o: { tarih?: number; silindi?: number | null; teklif?: number | null } = {}) => {
    const c = id("sohbet");
    s.prepare(
      "insert into sohbetler (id, tenant_id, baglanti_id, lead_id, olusturma_tarihi, teklif_istegi_tarihi, silindi_tarihi) values (?, ?, 'numara-1', ?, ?, ?, ?)",
    ).run(c, t, leadId, o.tarih ?? T, o.teklif ?? null, o.silindi ?? null);
    return c;
  };
  const mesaj = (sohbetId: string, yon: "gelen" | "giden", kaynak: string, tarih: number) =>
    s.prepare("insert into sohbet_mesajlari (id, tenant_id, sohbet_id, yon, kaynak, tur, metin, tarih) values (?, ?, ?, ?, ?, 'text', 'gizli mesaj içeriği', ?)").run(
      id("m"),
      t,
      sohbetId,
      yon,
      kaynak,
      tarih,
    );
  const C1 = sohbet(L1);
  mesaj(C1, "giden", "kampanya", T);
  mesaj(C1, "gelen", "musteri", T + 2 * SA); // kampanyaya cevap
  mesaj(C1, "giden", "temsilci", T + 2 * SA + 30 * 60_000); // ilk yanıt 30 dk
  const C2 = sohbet(L4, { tarih: T - SA });
  mesaj(C2, "gelen", "musteri", T - SA); // kampanyadan önce: cevap sayılmaz
  mesaj(C2, "giden", "temsilci", T - SA + 10 * 60_000); // ilk yanıt 10 dk
  const C3 = sohbet(L3, { teklif: T + SA });
  mesaj(C3, "gelen", "musteri", T + SA); // yanıtsız
  const C4 = sohbet(L4, { silindi: T + 5 * SA }); // çöpteki sohbet
  mesaj(C4, "gelen", "musteri", T + 3 * SA); // çöpte: L4 için cevap sayılmaz
  const C5 = sohbet(L5); // çöpteki kayıt
  mesaj(C5, "gelen", "musteri", T);
  return { slug, t };
}

const kasim = { baslangic: "2026-11-01", bitis: "2026-11-30" };

describe("istatistik raporu", () => {
  it("dönemdeki sayılar: kayıtlar, kampanyalar, gelen kutusu, Google; çöp ve test modu hariç, ayrıca yazılır", () => {
    const a = kur("IstatA");
    kur("IstatB"); // aynı veri başka çalışma alanında: A'ya karışmaz
    const r = istatistikRaporu(s, a.slug, kasim)!;

    expect(r.donem).toEqual({ ...kasim, saatDilimi: "Europe/Istanbul" });
    expect(r.cop).toEqual({ kayit: 1, sohbet: 1 });
    expect(r.kayitlar).toEqual({
      toplam: 4,
      kaynaklar: { google: 2, ice_aktarma: 1, elle: 0, elle_sohbet: 0, meta_reklam: 1, whatsapp_gelen: 0, yonlendirme: 0 },
      whatsappIzniOlan: 2,
      retVeren: 1,
      engelListesindekiAdres: 1,
      durumlar: { yeni: 2, iletisimde: 0, gorusme: 1, kazanildi: 1, ilgilenmiyor: 0 },
      inceleme: { incelenmedi: 1, ilgileniyor: 3, ilgilenmiyor: 0 },
      reklamdanGelen: { kaynagiReklam: 1, reklamBilgisiOlan: 1 },
    });

    expect(r.kampanyalar.sayi).toBe(2);
    expect(r.kampanyalar.testModunda).toBe(1);
    expect(r.kampanyalar.genel).toEqual({
      gonderilen: 5,
      teslimEdilen: 3,
      okunan: 1,
      cevapGelen: 2, // L1 (2 saat sonra) ve L3 (1 saat sonra); L4'ün cevabı önce ya da çöpteki sohbette
      retAlan: 1,
      oranlar: { teslim: 60, okunma: 20, cevap: 40, ret: 20 },
    });
    expect(r.kampanyalar.sablonlar).toEqual([
      { sablon: "randevu_hatirlatma (tr)", gonderilen: 4, teslimEdilen: 3, okunan: 1, cevapGelen: 2, retAlan: 1, oranlar: { teslim: 75, okunma: 25, cevap: 50, ret: 25 } },
      { sablon: "E-posta", gonderilen: 1, teslimEdilen: 0, okunan: 0, cevapGelen: 0, retAlan: 0, oranlar: { teslim: 0, okunma: 0, cevap: 0, ret: 0 } },
    ]);

    expect(r.gelenKutusu).toEqual({
      sohbet: 3,
      musterininBaslattigi: 2,
      teklifIlgi: 1,
      gelenMesaj: 3,
      gidenMesaj: 3,
      gidenKaynaga: { musteri: 0, temsilci: 2, bot: 0, kampanya: 1, telefon: 0, gecmis: 0 },
      ilkYanit: { yanitlanan: 2, yanitsiz: 1, ortalamaSn: 1200 },
    });
    expect(r.googleTarama).toEqual({ tarama: 1, bulunanIsletme: 2, kaydaAlinan: 1, gorusmeSonucuGirilen: 1, onayAlinan: 1 });
  });

  it("dönem verilmezse tümü; bitiş günü dahil (İstanbul); dönem dışı boş; bilinmeyen slug null", () => {
    const a = kur("IstatTum");
    const tum = istatistikRaporu(s, a.slug)!;
    expect(tum.donem.baslangic).toBeNull();
    expect(tum.kayitlar.toplam).toBe(5);
    expect(tum.kayitlar.kaynaklar.elle).toBe(1);
    expect(tum.kayitlar.engelListesindekiAdres).toBe(2);
    expect(tum.googleTarama).toMatchObject({ tarama: 2, bulunanIsletme: 2 });

    // 10 Kasım 12:00 İstanbul: bitiş günü 10 Kasım dahil, 9 Kasım'da bitince yok.
    expect(istatistikRaporu(s, a.slug, { baslangic: "2026-11-10", bitis: "2026-11-10" })!.kayitlar.toplam).toBe(4);
    expect(istatistikRaporu(s, a.slug, { baslangic: null, bitis: "2026-11-09" })!.kayitlar.toplam).toBe(1);
    const bos = istatistikRaporu(s, a.slug, { baslangic: "2026-12-01", bitis: null })!;
    expect(bos.kayitlar.toplam).toBe(0);
    expect(bos.kampanyalar.genel.oranlar.teslim).toBeNull();
    expect(bos.gelenKutusu.ilkYanit.ortalamaSn).toBeNull();
    expect(bos.cop).toEqual({ kayit: 1, sohbet: 1 }); // çöp dönemden bağımsız

    expect(istatistikRaporu(s, "olmayan-alan")).toBeNull();
  });

  it("metin ve JSON'da kişisel veri yok; okunur Türkçe metin; salt okunur veritabanında çalışır", () => {
    const a = kur("IstatGizli");
    const salt = saltOkunurAc(process.env.DATABASE_PATH);
    const r = istatistikRaporu(salt, a.slug, kasim)!;
    expect(() => salt.prepare("update tenants set ad = 'x'").run()).toThrow(/readonly/);
    salt.close();

    const metin = istatistikMetni(r).join("\n");
    const json = JSON.stringify(r);
    for (const cikti of [metin, json]) {
      expect(cikti).not.toContain("Gizli Ad Ltd");
      expect(cikti).not.toContain("0532");
      expect(cikti).not.toContain("111 22 33");
      expect(cikti).not.toContain("gizli mesaj");
    }
    const sade = metin.split("\n").map((x) => x.trim().replace(/\s+/g, " "));
    expect(sade[1]).toBe("Dönem: 2026-11-01 – 2026-11-30 (İstanbul saati, bitiş günü dahil)");
    expect(sade[2]).toBe("Çöp kutusundakiler sayılmadı: 1 kayıt, 1 sohbet (şu an çöpte).");
    expect(sade).toContain("Toplam kayıt 4");
    expect(sade).toContain("Excel / CSV içe aktarma 1");
    expect(sade).toContain("Google tarama 2");
    expect(sade).toContain("Reklamdan yazdı 1");
    expect(sade).toContain("Tümü: gönderilen 5 · teslim 3 (%60,0) · okunan 1 (%20,0) · cevap 2 (%40,0) · RET 1 (%20,0)");
    expect(sade).toContain("randevu_hatirlatma (tr): gönderilen 4 · teslim 3 (%75,0) · okunan 1 (%25,0) · cevap 2 (%50,0) · RET 1 (%25,0)");
    expect(sade).toContain("Giden mesaj 3 (temsilci 2, kampanya 1)");
    expect(sade).toContain("Ortalama ilk yanıt süresi: 20 dk (yanıtlanan 2 sohbet, yanıtsız 1)");
    expect(sade).toContain("Onay alınan (WhatsApp izni) 1");
  });

  it("argümanlar, oran ve süre biçimi", () => {
    expect(argumanlariCoz(["ege"])).toEqual({ slug: "ege", aralik: { baslangic: null, bitis: null } });
    expect(argumanlariCoz(["ege", "2026-11-01", "2026-11-30"])).toEqual({ slug: "ege", aralik: kasim });
    expect(argumanlariCoz([])).toHaveProperty("hata");
    expect(argumanlariCoz(["ege", "2026-02-30"])).toHaveProperty("hata");
    expect(argumanlariCoz(["ege", "1.11.2026"])).toHaveProperty("hata");
    expect(argumanlariCoz(["ege", "2026-11-30", "2026-11-01"])).toEqual({ hata: "Bitiş tarihi başlangıçtan önce olamaz." });
    expect(argumanlariCoz(["ege", "2026-11-01", "2026-11-30", "fazla"])).toHaveProperty("hata");
    expect(oran(1, 3)).toBe(33.3);
    expect(oran(1, 0)).toBeNull();
    expect([sureYaz(null), sureYaz(45), sureYaz(1200), sureYaz(3 * 3600), sureYaz(3 * 86_400)]).toEqual(["—", "45 sn", "20 dk", "3 saat", "3 gün"]);
  });
});

describe("npm run istatistik (betik)", () => {
  const calistir = (arg: string[], dbYolu: string) => {
    try {
      const cikti = execFileSync(process.execPath, ["--import", "tsx", "scripts/istatistik.ts", ...arg], {
        cwd: KOK,
        env: { ...process.env, DATABASE_PATH: dbYolu },
        stdio: "pipe",
        encoding: "utf8",
      });
      return { kod: 0, cikti, hata: "" };
    } catch (e) {
      const h = e as { status: number; stdout: string; stderr: string };
      return { kod: h.status, cikti: h.stdout, hata: h.stderr };
    }
  };

  it("veritabanı yoksa oluşturmadan durur ve yolu yazar; argüman yanlışsa kullanım", () => {
    const yok = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "istatistik-")), "yok.db");
    const y = calistir(["ege"], yok);
    expect(y.kod).toBe(1);
    expect(y.hata).toContain(`Veritabanı yok, oluşturulmadı: ${path.resolve(yok)}`);
    expect(fs.existsSync(yok)).toBe(false);

    const k = calistir([], yok);
    expect(k.kod).toBe(1);
    expect(k.hata).toContain("Kullanım: npm run istatistik");
  });

  it("açtığı yolu yazar, metni ve JSON'u basar; bilinmeyen slug hata", () => {
    const a = kur("IstatBetik");
    const dosya = process.env.DATABASE_PATH!;
    const y = calistir([a.slug, "2026-11-01", "2026-11-30"], dosya);
    expect(y.kod).toBe(0);
    const satirlar = y.cikti.split("\n");
    expect(satirlar[0]).toBe(`Veritabanı: ${path.resolve(dosya)} (salt okunur)`);
    expect(y.cikti).toContain("Toplam kayıt");
    const json = JSON.parse(y.cikti.slice(y.cikti.indexOf("JSON:") + 5));
    expect(json.kayitlar.toplam).toBe(4);
    expect(json.calismaAlani.slug).toBe(a.slug);

    const yok = calistir(["olmayan-alan"], dosya);
    expect(yok.kod).toBe(1);
    expect(yok.hata).toContain(`"olmayan-alan" slug'ına sahip çalışma alanı bulunamadı.`);
  }, 60_000);
});
