// Demo (tanıtım) modu: DEMO_MODU=1 iken WhatsApp istemcisi Meta'ya hiç çıkmaz, gönderimler "Gönderildi (demo)" olur,
// Meta bağlantı ayarları kapalıdır, DEMO_BITIS sonrası sayfalar "Demo süresi doldu"ya gider. DEMO_MODU tanımsızken
// hiçbir şey değişmez (sahte/gerçek istemci seçimi, proxy kararları, DTO'lar aynı).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import {
  DEMO_KIMLIK_ONEKI,
  demoBitisi,
  demoGonderimiMi,
  demoKarari,
  demoModu,
  demoSuresiDoldu,
} from "@/lib/demo";
import { postaciAl } from "@/server/eposta/postaci";
import { iletiAyarlariGuncelle } from "@/server/repo/ileti-ayarlari";
import { gercekSaglayici, saglayiciAl, saglayiciBilgisiKaydet, SaglayiciHatasi, testGonder } from "@/server/servisler/saglayici";
import { kampanyaMesajlari } from "@/server/repo/kampanyalar";
import { kisileriEkle } from "@/server/repo/kayitlar";
import { sablonlariListele } from "@/server/repo/whatsapp-sablonlari";
import { whatsappIzniAyarla } from "@/server/repo/whatsapp-kisileri";
import { gelenMesajYaz } from "@/server/repo/gelen-kutusu";
import { isciTuru } from "@/server/servisler/isci";
import { kampanyaBaslat } from "@/server/servisler/kampanya";
import { mesajDto } from "@/server/servisler/kampanya-dto";
import { sohbetAyrintisi, sohbetMesajiGonder } from "@/server/servisler/gelen-kutusu";
import * as wa from "@/server/servisler/whatsapp-api";
import { whatsappApiIstemcisi } from "@/server/whatsapp-api";
import { DEMO_SABLONLARI } from "@/server/whatsapp-api/demo";
import { mockWhatsapp, mockWhatsappSifirla } from "@/server/whatsapp-api/mock";
import { kiraciOlustur } from "./yardimci/fabrika";

const SIMDI = new Date("2026-10-29T09:00:00Z"); // 12:00 İstanbul
const ONCEKI = { DEMO_MODU: process.env.DEMO_MODU, DEMO_BITIS: process.env.DEMO_BITIS };

afterEach(() => {
  for (const [k, v] of Object.entries(ONCEKI)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.restoreAllMocks();
});

describe("demo ortam değişkenleri (saf)", () => {
  it("DEMO_MODU yalnızca '1' iken açık", () => {
    expect(demoModu({})).toBe(false);
    expect(demoModu({ DEMO_MODU: "" })).toBe(false);
    expect(demoModu({ DEMO_MODU: "0" })).toBe(false);
    expect(demoModu({ DEMO_MODU: "true" })).toBe(false);
    expect(demoModu({ DEMO_MODU: "1" })).toBe(true);
  });

  it("DEMO_BITIS: gün sonu İstanbul saatiyle; tam tarih-saat olduğu gibi; geçersiz → doldu", () => {
    expect(demoBitisi({})).toBeNull();
    expect(demoBitisi({ DEMO_BITIS: "2027-01-15" })!.toISOString()).toBe("2027-01-15T21:00:00.000Z");
    expect(demoBitisi({ DEMO_BITIS: "2027-01-15T18:00:00+03:00" })!.toISOString()).toBe("2027-01-15T15:00:00.000Z");
    const o = { DEMO_MODU: "1", DEMO_BITIS: "2027-01-15" };
    expect(demoSuresiDoldu(new Date("2027-01-15T20:59:59Z"), o)).toBe(false);
    expect(demoSuresiDoldu(new Date("2027-01-15T21:00:00Z"), o)).toBe(true);
    expect(demoSuresiDoldu(new Date("2020-01-01"), { DEMO_MODU: "1", DEMO_BITIS: "2027-02-30" })).toBe(true);
    expect(demoSuresiDoldu(new Date("2020-01-01"), { DEMO_MODU: "1", DEMO_BITIS: "yarın" })).toBe(true);
    expect(demoSuresiDoldu(new Date("2099-01-01"), { DEMO_MODU: "1" })).toBe(false);
    // Demo modu kapalıyken DEMO_BITIS hiçbir şey yapmaz.
    expect(demoSuresiDoldu(new Date("2099-01-01"), { DEMO_BITIS: "2020-01-01" })).toBe(false);
  });

  it("demo gönderim kimliği", () => {
    expect(demoGonderimiMi(`${DEMO_KIMLIK_ONEKI}ABC`)).toBe(true);
    expect(demoGonderimiMi("wamid.HBgLOTA1MzIxMjM0NTY3FQIAERgSQUFB")).toBe(false);
    expect(demoGonderimiMi("wamid.MOCK000001")).toBe(false);
    expect(demoGonderimiMi(null)).toBe(false);
  });
});

describe("proxy kararı (demoKarari)", () => {
  const yollar = [
    "/",
    "/giris",
    "/panel",
    "/api/kayitlar",
    "/api/ayarlar/whatsapp-api",
    "/api/ayarlar/whatsapp-api/x/test",
    "/api/whatsapp/sablonlar",
    "/api/ayarlar/saglayicilar/sms",
    "/api/ayarlar/saglayicilar/eposta/test",
  ];

  it("DEMO_MODU tanımsızken hiçbir isteğe dokunmaz (DEMO_BITIS geçmiş olsa da)", () => {
    for (const ortam of [{}, { DEMO_BITIS: "2000-01-01" }, { DEMO_MODU: "0", DEMO_BITIS: "2000-01-01" }]) {
      for (const y of yollar) for (const m of ["GET", "POST", "PATCH", "DELETE"]) expect(demoKarari(y, m, SIMDI, ortam)).toBeNull();
    }
  });

  it("demo: Meta bağlantı ayarlarını değiştiren istekler kapalı, okuma açık", () => {
    const o = { DEMO_MODU: "1" };
    expect(demoKarari("/api/ayarlar/whatsapp-api", "POST", SIMDI, o)).toBe("meta-kapali");
    expect(demoKarari("/api/ayarlar/whatsapp-api/abc", "PATCH", SIMDI, o)).toBe("meta-kapali");
    expect(demoKarari("/api/ayarlar/whatsapp-api/abc", "DELETE", SIMDI, o)).toBe("meta-kapali");
    expect(demoKarari("/api/ayarlar/whatsapp-api/abc/abonelik", "POST", SIMDI, o)).toBe("meta-kapali");
    expect(demoKarari("/api/ayarlar/whatsapp-api/abc/verify-token", "post", SIMDI, o)).toBe("meta-kapali");
    expect(demoKarari("/api/whatsapp/sablonlar", "POST", SIMDI, o)).toBe("meta-kapali");
    expect(demoKarari("/api/whatsapp/sablonlar", "GET", SIMDI, o)).toBeNull();
    expect(demoKarari("/api/ayarlar/whatsapp-api", "GET", SIMDI, o)).toBeNull();
    expect(demoKarari("/api/sohbetler/abc/mesaj", "POST", SIMDI, o)).toBeNull();
    expect(demoKarari("/api/kampanyalar", "POST", SIMDI, o)).toBeNull();
    expect(demoKarari("/api/taramalar", "POST", SIMDI, o)).toBeNull();
  });

  it("demo: SMS ve e-posta sağlayıcı ayarlarını değiştiren istekler (kaydet, kaldır, test) kapalı, okuma açık", () => {
    const o = { DEMO_MODU: "1" };
    for (const k of ["sms", "eposta"]) {
      expect(demoKarari(`/api/ayarlar/saglayicilar/${k}`, "PUT", SIMDI, o)).toBe("saglayici-kapali");
      expect(demoKarari(`/api/ayarlar/saglayicilar/${k}`, "DELETE", SIMDI, o)).toBe("saglayici-kapali");
      expect(demoKarari(`/api/ayarlar/saglayicilar/${k}/test`, "post", SIMDI, o)).toBe("saglayici-kapali");
      expect(demoKarari(`/api/ayarlar/saglayicilar/${k}`, "GET", SIMDI, o)).toBeNull();
    }
    expect(demoKarari("/api/ayarlar/ileti", "PUT", SIMDI, o)).toBeNull();
    expect(demoKarari("/api/ayarlar/saglayicilar-x", "PUT", SIMDI, o)).toBeNull();
  });

  it("demo süresi dolunca: sayfalar süre doldu sayfasına, API 403; varlıklar ve sağlık açık", () => {
    const o = { DEMO_MODU: "1", DEMO_BITIS: "2026-10-28" };
    expect(demoKarari("/giris", "GET", SIMDI, o)).toBe("sure-doldu-sayfa");
    expect(demoKarari("/panel", "GET", SIMDI, o)).toBe("sure-doldu-sayfa");
    expect(demoKarari("/", "GET", SIMDI, o)).toBe("sure-doldu-sayfa");
    expect(demoKarari("/api/auth/sign-in/email", "POST", SIMDI, o)).toBe("sure-doldu-api");
    expect(demoKarari("/api/kayitlar", "GET", SIMDI, o)).toBe("sure-doldu-api");
    expect(demoKarari("/demo-suresi-doldu", "GET", SIMDI, o)).toBeNull();
    expect(demoKarari("/_next/static/chunks/a.js", "GET", SIMDI, o)).toBeNull();
    expect(demoKarari("/api/saglik", "GET", SIMDI, o)).toBeNull();
    expect(demoKarari("/favicon.ico", "GET", SIMDI, o)).toBeNull();
    // Süre dolmadan önce sayfalar açık.
    expect(demoKarari("/panel", "GET", SIMDI, { DEMO_MODU: "1", DEMO_BITIS: "2026-10-29" })).toBeNull();
  });
});

describe("WhatsApp istemci seçimi", () => {
  const b = { wabaId: "w1", phoneNumberId: "p1", erisimAnahtari: "gecersiz" };

  it("DEMO_MODU tanımsızken testlerde sahte istemci (eski davranış)", async () => {
    delete process.env.DEMO_MODU;
    mockWhatsappSifirla();
    await expect(whatsappApiIstemcisi(b).numaraBilgisi()).rejects.toThrow(/Invalid OAuth/);
    await expect(whatsappApiIstemcisi({ ...b, erisimAnahtari: "x" }).mesajGonder({ alici: { tur: "telefon", deger: "905550000001" }, sablonAdi: "s", dil: "tr", bilesenler: [] })).resolves.toMatchObject({
      wamid: expect.stringMatching(/^wamid\.MOCK/),
    });
    expect(mockWhatsapp.gonderilenler).toHaveLength(1);
  });

  it("DEMO_MODU=1: demo istemci; ağa çıkılmaz, sahte istemci de kullanılmaz", async () => {
    process.env.DEMO_MODU = "1";
    mockWhatsappSifirla();
    const fetchCasusu = vi.spyOn(globalThis, "fetch");
    const i = whatsappApiIstemcisi(b);
    const alici = { tur: "telefon" as const, deger: "905550000001" };
    const g1 = await i.mesajGonder({ alici, sablonAdi: "demo_tanitim", dil: "tr", bilesenler: [] });
    const g2 = await i.metinGonder({ alici, metin: "Merhaba" });
    const g3 = await i.medyaGonder({ alici, tur: "image", medyaId: await i.medyaYukle({ icerik: new Uint8Array([1]), mime: "image/png", dosyaAdi: "a.png" }) });
    for (const g of [g1, g2, g3]) expect(demoGonderimiMi(g.wamid)).toBe(true);
    expect(new Set([g1.wamid, g2.wamid, g3.wamid]).size).toBe(3);
    await i.okunduBildir("wamid.X");
    expect((await i.numaraBilgisi()).kalite).toBe("GREEN");
    expect(await i.wabaNumaralari()).toEqual(["p1"]);
    expect((await i.sablonlar()).map((s) => s.name)).toEqual(DEMO_SABLONLARI.map((s) => s.name));
    await expect(i.uygulamayiAboneEt()).rejects.toThrow(/Demo ortamında kapalı/);
    await expect(i.medyaBilgisi("1")).rejects.toThrow(/Demo ortamında kapalı/);
    expect(fetchCasusu).not.toHaveBeenCalled();
    expect(mockWhatsapp.gonderilenler).toHaveLength(0);
    expect(mockWhatsapp.metinler).toHaveLength(0);
  });
});

describe("DEMO_MODU=1: kampanya ve gelen kutusu gönderimleri simüle edilir", () => {
  beforeEach(() => {
    process.env.DEMO_MODU = "1";
    mockWhatsappSifirla();
  });

  let sayac = 0;
  async function kur(ad: string) {
    const { ctx } = kiraciOlustur(ad);
    iletiAyarlariGuncelle(ctx, { gonderenUnvani: "Demo Ltd.", iletisimBilgisi: "Bursa", iysNo: "123456", sorumlulukOnayi: true });
    const { baglanti } = await wa.whatsappBaglantisiEkle(ctx, { ad: "Merkez", wabaId: "300001", phoneNumberId: String(600100 + ++sayac), erisimAnahtari: "demo", appSecret: "demo" });
    await wa.sablonlariSenkronizeEt(ctx, baglanti.id!);
    db.$client
      .prepare("update whatsapp_baglantilari set webhook_dogrulama_tarihi = ?, son_imzali_durum_tarihi = ? where tenant_id = ?")
      .run(Date.now(), Date.now(), ctx.tenantId);
    wa.testModuDegistir(ctx, baglanti.id!, false);
    return { ctx, baglantiId: baglanti.id! };
  }

  it("kampanya: mesaj 'gönderildi' + demo kimliği, arayüzde demo işareti; Meta'ya ve sahte istemciye gidilmez", async () => {
    const fetchCasusu = vi.spyOn(globalThis, "fetch");
    const { ctx, baglantiId } = await kur("Demo Kampanya");
    expect(sablonlariListele(ctx).map((s) => s.ad).sort()).toEqual(["demo_randevu_hatirlatma", "demo_tanitim"]);
    const [k1, k2] = kisileriEkle(
      ctx,
      [
        { kaynak: "ice_aktarma", isletmeAdi: "Ayşe Kırtasiye", ekTelefon: "0555 000 00 01", etiketler: ["wa"], aliciTuru: "tacir_esnaf" },
        { kaynak: "ice_aktarma", isletmeAdi: "Mehmet Fırın", ekTelefon: "0555 000 00 02", etiketler: ["wa"], aliciTuru: "tacir_esnaf" },
      ],
      "test",
    );
    for (const k of [k1, k2]) whatsappIzniAyarla(ctx, k.id, { izin: "var", kaynak: "form" });
    const sablon = sablonlariListele(ctx).find((s) => s.ad === "demo_tanitim")!;
    const kampanya = kampanyaBaslat(
      ctx,
      {
        kanal: "whatsapp_api",
        ad: "Demo kampanyası",
        filtre: { etiket: "wa" },
        testModu: false,
        baglantiId,
        sablonId: sablon.id,
        degiskenEslem: { "body:1": { kaynak: "isletme_adi", yedek: "Merhaba" } },
      },
      SIMDI,
    );
    const sonuc = await isciTuru({ simdi: () => SIMDI, parti: 50, whatsappAralikMs: 0 });
    expect(sonuc.gonderilen).toBe(2);
    const { mesajlar } = kampanyaMesajlari(ctx, kampanya.id);
    expect(mesajlar.every((m) => m.durum === "gonderildi" && demoGonderimiMi(m.saglayiciKimligi))).toBe(true);
    const dto = mesajlar.map(mesajDto);
    expect(dto.every((m) => m.demo === true)).toBe(true);
    expect(dto.some((m) => "saglayiciKimligi" in m)).toBe(false);
    expect(mockWhatsapp.gonderilenler).toHaveLength(0);
    expect(fetchCasusu).not.toHaveBeenCalled();
  });

  it("gelen kutusu yanıtı: demo kimliğiyle kaydedilir, DTO'da demo işareti", async () => {
    const { ctx, baglantiId } = await kur("Demo Sohbet");
    const [k] = kisileriEkle(ctx, [{ kaynak: "elle", isletmeAdi: "Elif Kuaför", ekTelefon: "0555 000 00 03" }], "test");
    const simdi = new Date();
    gelenMesajYaz(ctx, { baglantiId, leadId: k.id, wamid: "wamid.GELEN.1", tur: "text", metin: "Merhaba", medyaId: null, metaZamani: simdi }, simdi);
    const sohbetId = (db.$client.prepare("select id from sohbetler where tenant_id = ?").get(ctx.tenantId) as { id: string }).id;
    const g = await sohbetMesajiGonder(ctx, sohbetId, { tur: "metin", metin: "Hoş geldiniz", istemciKimligi: crypto.randomUUID() });
    expect(g.mesaj.teslimDurumu).toBe("gonderildi");
    expect(g.mesaj.demo).toBe(true);
    const ayrinti = sohbetAyrintisi(ctx, sohbetId)!;
    const gelen = ayrinti.mesajlar.find((m) => m.yon === "gelen")!;
    expect(gelen.demo).toBeUndefined();
    expect(mockWhatsapp.metinler).toHaveLength(0);
  });
});

describe("SMS (Netgsm) ve e-posta (SMTP / davet)", () => {
  const NETGSM = { kullanici: "u", sifre: "p", baslik: "BASLIK" };
  const SMTP = { sunucu: "smtp.ornek.com.tr", port: 587, kullanici: "u", sifre: "p", gonderen: "bilgi@ornek.com.tr" };
  const cozucu = async () => [{ address: "93.184.216.34", family: 4 as const }];

  function kiraci(ad: string) {
    const { ctx } = kiraciOlustur(ad);
    iletiAyarlariGuncelle(ctx, {
      gonderenUnvani: "Demo Ltd.",
      iletisimBilgisi: "Bursa",
      iysNo: "123456",
      sorumlulukOnayi: true,
      smsRetNumarasi: "0850 111 22 33",
      yetkiliTelefonu: "0533 777 66 55",
    });
    return ctx;
  }

  it("DEMO_MODU tanımsızken: kayıt, gerçek sağlayıcı ve test SMS'i eskisi gibi (Netgsm'e istek gider)", async () => {
    delete process.env.DEMO_MODU;
    const ctx = kiraci("Canlı SMS");
    await saglayiciBilgisiKaydet(ctx, "sms", NETGSM);
    await saglayiciBilgisiKaydet(ctx, "eposta", SMTP, { cozucu });
    expect(gercekSaglayici(ctx, "sms")?.ad).toBe("netgsm");
    expect(gercekSaglayici(ctx, "eposta")?.ad).toBe("smtp");
    expect(saglayiciAl(ctx, "sms", false).sandbox).toBe(false);
    expect(saglayiciAl(ctx, "sms", true).sandbox).toBe(true);
    const sahte = vi.fn(async () => Response.json({ code: "00", jobid: "1" })) as unknown as typeof fetch;
    expect((await testGonder(ctx, "sms", { netgsm: { fetch: sahte } })).durum).toBe("gonderildi");
    expect(sahte).toHaveBeenCalledTimes(1);
  });

  it("DEMO_MODU=1: gerçek adaptör kurulmaz, gönderim sandbox; kayıt ve test gönderimi 403, dışarı istek yok", async () => {
    delete process.env.DEMO_MODU;
    const ctx = kiraci("Demo SMS");
    // Demo veritabanında önceden kayıtlı sağlayıcı olsa bile (ör. kopyalanmış veri) kullanılmaz.
    await saglayiciBilgisiKaydet(ctx, "sms", NETGSM);
    await saglayiciBilgisiKaydet(ctx, "eposta", SMTP, { cozucu });
    process.env.DEMO_MODU = "1";
    const fetchCasusu = vi.spyOn(globalThis, "fetch");
    const sahte = vi.fn(async () => Response.json({ code: "00" })) as unknown as typeof fetch;
    const dnsCasusu = vi.fn(cozucu);

    for (const kanal of ["sms", "eposta"] as const) {
      expect(gercekSaglayici(ctx, kanal)).toBeNull();
      const s = saglayiciAl(ctx, kanal, false);
      expect(s.sandbox).toBe(true);
      expect(s.ad).toBe("sandbox");
      await expect(testGonder(ctx, kanal, { netgsm: { fetch: sahte }, cozucu: dnsCasusu })).rejects.toMatchObject({ durumKodu: 403, message: /Demo ortamında kapalı/ });
    }
    const kaydet = saglayiciBilgisiKaydet(ctx, "eposta", SMTP, { cozucu: dnsCasusu });
    await expect(kaydet).rejects.toBeInstanceOf(SaglayiciHatasi);
    await expect(kaydet).rejects.toMatchObject({ durumKodu: 403 });
    await expect(saglayiciBilgisiKaydet(ctx, "sms", NETGSM)).rejects.toMatchObject({ durumKodu: 403 });
    expect(dnsCasusu).not.toHaveBeenCalled();
    expect(sahte).not.toHaveBeenCalled();
    expect(fetchCasusu).not.toHaveBeenCalled();
  });

  it("Netgsm kayıtlıyken başlatılan gerçek SMS kampanyası demo modunda sandbox'ta gönderilir, Netgsm'e gidilmez", async () => {
    delete process.env.DEMO_MODU;
    const ctx = kiraci("Demo SMS Kampanya");
    await saglayiciBilgisiKaydet(ctx, "sms", NETGSM);
    kisileriEkle(ctx, [{ kaynak: "ice_aktarma", isletmeAdi: "Ayşe Kırtasiye", ekTelefon: "0533 000 00 01", etiketler: ["demo-sms"], aliciTuru: "tacir_esnaf" }], "test");
    const kampanya = kampanyaBaslat(ctx, { kanal: "sms", ad: "SMS", sablon: "Merhaba {isletme}", filtre: { etiket: "demo-sms" }, testModu: false }, SIMDI);
    expect(kampanya.sandbox).toBe(false);
    process.env.DEMO_MODU = "1";
    const fetchCasusu = vi.spyOn(globalThis, "fetch");
    await isciTuru({ simdi: () => SIMDI, parti: 50, whatsappAralikMs: 0 });
    const { mesajlar } = kampanyaMesajlari(ctx, kampanya.id);
    expect(mesajlar).toHaveLength(1);
    expect(mesajlar[0]).toMatchObject({ durum: "gonderildi" });
    expect(mesajlar[0].saglayiciKimligi).toMatch(/^sandbox-/);
    expect(fetchCasusu).not.toHaveBeenCalled();
  });

  it("davet e-postası: demo modunda gönderilmez ve günlüğe yazılmaz; kapalıyken konsol postacısı", async () => {
    const gunluk = vi.spyOn(console, "info").mockImplementation(() => {});
    const e = { kime: "a@ornek.test", konu: "Davet", metin: "http://x/davet/abc" };
    delete process.env.DEMO_MODU;
    expect(postaciAl().ad).toBe("konsol");
    await postaciAl().gonder(e);
    expect(gunluk).toHaveBeenCalledTimes(1);
    process.env.DEMO_MODU = "1";
    expect(postaciAl().ad).toBe("demo");
    await postaciAl().gonder(e);
    expect(gunluk).toHaveBeenCalledTimes(1);
  });
});

describe("DEMO_MODU tanımsızken DTO'lar değişmez", () => {
  it("sahte istemciyle gönderilen kampanya mesajında demo alanı yok", async () => {
    delete process.env.DEMO_MODU;
    mockWhatsappSifirla();
    const { ctx } = kiraciOlustur("Canlı Benzeri");
    iletiAyarlariGuncelle(ctx, { gonderenUnvani: "Ege Ltd.", iletisimBilgisi: "İzmir", iysNo: "123456", sorumlulukOnayi: true });
    const { baglanti } = await wa.whatsappBaglantisiEkle(ctx, { ad: "Merkez", wabaId: "300002", phoneNumberId: "600002", erisimAnahtari: "x", appSecret: "y" });
    await wa.sablonlariSenkronizeEt(ctx, baglanti.id!);
    db.$client
      .prepare("update whatsapp_baglantilari set webhook_dogrulama_tarihi = ?, son_imzali_durum_tarihi = ? where tenant_id = ?")
      .run(Date.now(), Date.now(), ctx.tenantId);
    wa.testModuDegistir(ctx, baglanti.id!, false);
    const [k] = kisileriEkle(ctx, [{ kaynak: "ice_aktarma", isletmeAdi: "Ege Büfe", ekTelefon: "0555 000 00 09", etiketler: ["wa"], aliciTuru: "tacir_esnaf" }], "test");
    whatsappIzniAyarla(ctx, k.id, { izin: "var", kaynak: "form" });
    const sablon = sablonlariListele(ctx).find((s) => s.ad === "kampanya_tanitim")!;
    const kampanya = kampanyaBaslat(
      ctx,
      {
        kanal: "whatsapp_api",
        ad: "K",
        filtre: { etiket: "wa" },
        testModu: false,
        baglantiId: baglanti.id!,
        sablonId: sablon.id,
        degiskenEslem: {
          "header:1": { kaynak: "isletme_adi", yedek: "Merhaba" },
          "body:1": { kaynak: "isletme_adi", yedek: "Merhaba" },
          "body:2": { kaynak: "sabit", deger: "ornek.com.tr" },
        },
      },
      SIMDI,
    );
    await isciTuru({ simdi: () => SIMDI, parti: 50, whatsappAralikMs: 0 });
    const [m] = kampanyaMesajlari(ctx, kampanya.id).mesajlar.map(mesajDto);
    expect(m.durum).toBe("gonderildi");
    expect("demo" in m).toBe(false);
    expect(mockWhatsapp.gonderilenler).toHaveLength(1);
  });
});
