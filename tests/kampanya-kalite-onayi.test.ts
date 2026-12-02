// Düşük (RED) ve orta (YELLOW / ORANGE) kalitede toplu kampanya: yönetici onayı, 50 / 100 alıcı, 24 saat,
// duraklamış kampanyayı devam ettirme, denetim kaydı. Gelen kutusu yanıtı, Fayda ile yeniden başlatma ve tekil
// yönlendirme bu kuralın dışındadır; hesap kilidi onları da durdurur.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TenantContext } from "@/server/repo/baglam";

const oturum = vi.hoisted(() => ({ ctx: null as TenantContext | null }));
vi.mock("@/server/oturum", () => ({ apiBaglami: async () => oturum.ctx }));

import { DENETIM_KAMPANYA_KALITE_ONAYI, GECMIS_OLAYLARI } from "@/lib/denetim";
import {
  DENETIM_DUSUK_KALITE_SAAT_SINIRI,
  kaliteBaslatKarari,
  kaliteOnayNotu,
  KALITE_ONAY_GEREKLI,
  KALITE_RED_ALICI_UYARISI,
  KALITE_RED_AZAMI_ALICI,
  KALITE_RED_DEVAM_ENGELI,
  KALITE_RED_ONAY_PENCERE_MS,
  KALITE_RED_SURE_UYARISI,
} from "@/lib/kalite-onay";
import { tarihYaz } from "@/lib/bicim";
import { db } from "@/server/db";
import { YetkiHatasi } from "@/server/repo/baglam";
import { denetimKayitlariListele } from "@/server/repo/denetim";
import { sohbetBaslat } from "@/server/repo/gelen-kutusu";
import { kampanyaAdayiGetir, kampanyaGetir, redKaliteOnaySayisi } from "@/server/repo/kampanyalar";
import { kisileriEkle } from "@/server/repo/kayitlar";
import { baglamUret } from "@/server/repo/sistem/uyelik";
import { sablonlariListele } from "@/server/repo/whatsapp-sablonlari";
import { whatsappIzniAyarla } from "@/server/repo/whatsapp-kisileri";
import { isciTuru } from "@/server/servisler/isci";
import { sohbetMesajiGonder } from "@/server/servisler/gelen-kutusu";
import { kampanyaBaslat, kampanyaOzeti, kampanyayiDevamEttir, tekilKampanyaBaslat, type KampanyaGirdisi } from "@/server/servisler/kampanya";
import * as wa from "@/server/servisler/whatsapp-api";
import { mockWhatsapp, mockWhatsappSifirla } from "@/server/whatsapp-api/mock";
import { dusukKaliteSaatSiniriDegistir, iletiAyarlariGetir, iletiAyarlariGuncelle } from "@/server/repo/ileti-ayarlari";
import { POST as saatSiniriPost } from "@/app/api/ayarlar/dusuk-kalite-saat-siniri/route";
import { kiraciOlustur, kullaniciOlustur } from "./yardimci/fabrika";

const SIMDI = new Date("2026-10-29T09:00:00Z");
const tur = (simdi = SIMDI) => isciTuru({ simdi: () => simdi, parti: 80, whatsappAralikMs: 0 });
const ONAY = { kaliteOnayi: true };

let numaraSayaci = 0;
const NUMARALAR = new Map<string, string>();
const SABLON_NUMARASI = new Map<string, string>();
const N = (ctx: TenantContext) => NUMARALAR.get(ctx.tenantId)!;

async function kur(ad: string) {
  const { ctx, kullanici } = kiraciOlustur(ad);
  iletiAyarlariGuncelle(ctx, { gonderenUnvani: "Ege Emlak Ltd.", iletisimBilgisi: "İzmir", iysNo: "123456", sorumlulukOnayi: true });
  const { baglanti } = await wa.whatsappBaglantisiEkle(ctx, {
    ad: "Merkez",
    wabaId: "200001",
    phoneNumberId: String(610000 + ++numaraSayaci),
    erisimAnahtari: "anahtar",
    appSecret: "secret",
  });
  NUMARALAR.set(ctx.tenantId, baglanti.id!);
  await wa.sablonlariSenkronizeEt(ctx, baglanti.id!);
  for (const s of sablonlariListele(ctx)) SABLON_NUMARASI.set(s.id, baglanti.id!);
  const sablon = (adi: string) => sablonlariListele(ctx).find((s) => s.ad === adi)!;
  return { ctx, kullanici, sablon };
}

function testModunuKapat(ctx: TenantContext) {
  db.$client
    .prepare("update whatsapp_baglantilari set webhook_dogrulama_tarihi = ?, son_imzali_durum_tarihi = ? where tenant_id = ?")
    .run(Date.now(), Date.now(), ctx.tenantId);
  wa.testModuDegistir(ctx, N(ctx), false);
}

function kaliteAyarla(ctx: TenantContext, kalite: string, simdi = SIMDI) {
  db.$client.prepare("update whatsapp_baglantilari set kalite = ?, son_kontrol = ? where tenant_id = ?").run(kalite, simdi.getTime(), ctx.tenantId);
  mockWhatsapp.numara = {
    id: "1",
    gorunenNumara: "+90",
    dogrulanmisAd: "X",
    kalite,
    limitKatmani: "TIER_10K",
    gonderimDurumu: "AVAILABLE",
    metaDurumu: "CONNECTED",
    kodDogrulamaDurumu: "VERIFIED",
  };
}

function telefon(i: number) {
  const p = String(i).padStart(7, "0");
  return `0532 ${p.slice(0, 3)} ${p.slice(3, 5)} ${p.slice(5)}`;
}

function kisiler(ctx: TenantContext, adet: number, bas = 1) {
  const eklenen = kisileriEkle(
    ctx,
    Array.from({ length: adet }, (_, i) => ({
      kaynak: "ice_aktarma" as const,
      ekTelefon: telefon(bas + i),
      etiketler: ["wa"],
      aliciTuru: "tacir_esnaf" as const,
    })),
    "test",
  );
  for (const k of eklenen) whatsappIzniAyarla(ctx, k.id, { izin: "var", kaynak: "form" });
  return eklenen;
}

const girdi = (sablonId: string, ek: Partial<KampanyaGirdisi> = {}): KampanyaGirdisi => ({
  kanal: "whatsapp_api",
  ad: "WA kampanyası",
  filtre: { etiket: "wa" },
  testModu: false,
  baglantiId: SABLON_NUMARASI.get(sablonId),
  sablonId,
  degiskenEslem: {
    "header:1": { kaynak: "isletme_adi", yedek: "Değerli müşterimiz" },
    "body:1": { kaynak: "isletme_adi", yedek: "Merhaba" },
    "body:2": { kaynak: "sabit", deger: "ornek.com.tr" },
  },
  ...ek,
});

/** Bu dosyadaki önceki kampanyalar aynı kuyrukta bekler; tur yalnızca bu örneği işlemeli. */
function kuyruguTemizle() {
  db.$client.prepare("update kampanyalar set durum = 'iptal' where durum in ('calisiyor', 'zamanlandi', 'duraklatildi')").run();
  db.$client.prepare("update message_queue set durum = 'iptal' where durum in ('kuyrukta', 'gonderiliyor')").run();
}

beforeEach(() => {
  mockWhatsappSifirla();
  oturum.ctx = null;
});

describe("kalite kararı", () => {
  const temel = { sandbox: false, gonderilecek: 10, kalite: "GREEN", redOnayHakkiDoldu: false };
  it("yeşil ve sandbox serbest; kırmızıda 50 ve 24 saat; sarıda 100; turuncu sarı sayılır", () => {
    expect(kaliteBaslatKarari(temel)).toEqual({ tur: "serbest" });
    expect(kaliteBaslatKarari({ ...temel, sandbox: true, kalite: "RED", gonderilecek: 80 })).toEqual({ tur: "serbest" });
    expect(kaliteBaslatKarari({ ...temel, kalite: "RED", gonderilecek: 50 })).toEqual({ tur: "red", engel: null });
    expect(kaliteBaslatKarari({ ...temel, kalite: "RED", gonderilecek: 51 })).toEqual({ tur: "red", engel: "alici" });
    expect(kaliteBaslatKarari({ ...temel, kalite: "RED", redOnayHakkiDoldu: true })).toEqual({ tur: "red", engel: "sure" });
    expect(kaliteBaslatKarari({ ...temel, kalite: "YELLOW", gonderilecek: 100 })).toEqual({ tur: "orta", onayGerekli: false });
    expect(kaliteBaslatKarari({ ...temel, kalite: "YELLOW", gonderilecek: 101 })).toEqual({ tur: "orta", onayGerekli: true });
    expect(kaliteBaslatKarari({ ...temel, kalite: "ORANGE", gonderilecek: 101 })).toEqual({ tur: "orta", onayGerekli: true });
  });
});

describe("düşük kalite", () => {
  it("üye onaylayamaz; onaysız başlatılamaz; kutu onayı denetim ve nota yazılır ve gönderilir", async () => {
    kuyruguTemizle();
    const { ctx, kullanici, sablon } = await kur("Uye");
    testModunuKapat(ctx);
    kisiler(ctx, 1);
    const uye = kullaniciOlustur("UyeKisi");
    db.$client.prepare("insert into memberships (user_id, tenant_id, rol) values (?, ?, 'uye')").run(uye.id, ctx.tenantId);
    const uyeCtx = baglamUret(uye.id, ctx.tenantId)!;
    const id = sablon("kampanya_tanitim").id;
    expect(() => kampanyaBaslat(uyeCtx, girdi(id, ONAY), SIMDI)).toThrow(/yönetici/);
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })).toEqual([]);

    kaliteAyarla(ctx, "RED");
    expect(() => kampanyaBaslat(ctx, girdi(id), SIMDI)).toThrow(/kalite puanı düşük/);
    expect(() => kampanyaBaslat(ctx, girdi(id, { kaliteOnayi: false }), SIMDI)).toThrow(/kalite puanı düşük/);

    const k = kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI);
    expect(kaliteOnayNotu(kampanyaGetir(ctx, k.id)!)).toBe(
      `Düşük kalitede yönetici onayıyla başlatıldı — ${kullanici.name}, ${tarihYaz(SIMDI)}`,
    );
    const denetim = denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI });
    expect(denetim).toHaveLength(1);
    expect(denetim[0]).toMatchObject({ kullaniciAdi: kullanici.name, deger: "RED", tarih: SIMDI });
    expect(denetim[0].aciklama).toBe(`islem=baslat; kampanya=${k.id}; alici=1; kalite=RED`);
    expect(GECMIS_OLAYLARI).toContain(DENETIM_KAMPANYA_KALITE_ONAYI);

    await tur();
    expect(mockWhatsapp.gonderilenler).toHaveLength(1);
    expect(kampanyaGetir(ctx, k.id)?.durum).not.toBe("duraklatildi");
  });

  it("50 alıcı onaylanır, 51 alıcı reddedilir", async () => {
    const { ctx, sablon } = await kur("Sinir50");
    testModunuKapat(ctx);
    kaliteAyarla(ctx, "RED");
    const liste = kisiler(ctx, KALITE_RED_AZAMI_ALICI + 1);
    const id = sablon("kampanya_tanitim").id;
    expect(() => kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI)).toThrow(KALITE_RED_ALICI_UYARISI);
    expect(kampanyaOzeti(ctx, girdi(id), SIMDI).gonderilecek).toBe(51);
    db.$client.prepare("delete from leads where id = ?").run(liste[liste.length - 1].id);
    const k = kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI);
    expect(k.kaliteOnayAlici).toBe(50);
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })[0].aciklama).toContain("alici=50");
  });

  it("aynı numarada 24 saatte bir onay; süre dolunca ve başka numarada yeniden başlar", async () => {
    const { ctx, sablon } = await kur("Sure");
    const { baglanti } = await wa.whatsappBaglantisiEkle(ctx, {
      ad: "Şube",
      wabaId: "200001",
      phoneNumberId: String(610000 + ++numaraSayaci),
      erisimAnahtari: "anahtar",
      appSecret: "secret",
    });
    testModunuKapat(ctx);
    wa.testModuDegistir(ctx, baglanti.id!, false);
    kaliteAyarla(ctx, "RED");
    kisiler(ctx, 1);
    const id = sablon("kampanya_tanitim").id;
    kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI);
    expect(() => kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "İkinci" }), SIMDI)).toThrow(KALITE_RED_SURE_UYARISI);
    expect(kampanyaOzeti(ctx, girdi(id), SIMDI).whatsapp?.redOnayHakkiDoldu).toBe(true);

    const diger = kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "Şube", baglantiId: baglanti.id! }), SIMDI);
    expect(diger.baglantiId).toBe(baglanti.id);

    const sonra = new Date(SIMDI.getTime() + KALITE_RED_ONAY_PENCERE_MS + 1);
    expect(redKaliteOnaySayisi(ctx, N(ctx), new Date(sonra.getTime() - KALITE_RED_ONAY_PENCERE_MS))).toBe(0);
    expect(kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "Ertesi" }), sonra).kaliteOnayKalite).toBe("RED");
  });

  it("onaylı kampanya kırmızıda gönderilir; onaysız kardeş kampanya durur", async () => {
    const { ctx, sablon } = await kur("Kardes");
    testModunuKapat(ctx);
    kisiler(ctx, 1);
    const id = sablon("kampanya_tanitim").id;
    kuyruguTemizle();
    const onaysiz = kampanyaBaslat(ctx, girdi(id, { ad: "Önce" }), SIMDI);
    kaliteAyarla(ctx, "RED");
    const onayli = kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "Sonra" }), SIMDI);
    await tur();
    expect(mockWhatsapp.gonderilenler).toHaveLength(1);
    expect(kampanyaGetir(ctx, onaysiz.id)).toMatchObject({ durum: "duraklatildi", duraklatmaNedeni: "kalite_dusuk" });
    expect(kampanyaGetir(ctx, onayli.id)?.durum).not.toBe("duraklatildi");
  });
});

describe("orta kalite", () => {
  it("YELLOW ve ORANGE 100'e kadar onaysız; 101 yalnızca onay kutusu ister", async () => {
    const { ctx, sablon } = await kur("Orta");
    testModunuKapat(ctx);
    kaliteAyarla(ctx, "ORANGE");
    kisiler(ctx, 1, 1);
    const turuncu = girdi(sablon("kampanya_tanitim").id);
    expect(kampanyaOzeti(ctx, turuncu, SIMDI).whatsapp?.kalite).toBe("YELLOW");
    expect(kampanyaBaslat(ctx, turuncu, SIMDI).kaliteOnayKalite).toBeNull();

    const { ctx: c2, sablon: s2 } = await kur("Yuz");
    testModunuKapat(c2);
    kaliteAyarla(c2, "YELLOW");
    const liste = kisiler(c2, 101, 200);
    const id = s2("kampanya_tanitim").id;
    expect(kampanyaOzeti(c2, girdi(id), SIMDI).gonderilecek).toBe(101);
    expect(() => kampanyaBaslat(c2, girdi(id), SIMDI)).toThrow(/100 alıcıdan fazlası/);
    const onayli = kampanyaBaslat(c2, girdi(id, ONAY), SIMDI);
    expect(onayli.kaliteOnayKalite).toBe("YELLOW");
    expect(kaliteOnayNotu(onayli)).toBeNull();
    const denetim = denetimKayitlariListele(c2, { olay: DENETIM_KAMPANYA_KALITE_ONAYI });
    expect(denetim[0]).toMatchObject({ deger: "YELLOW" });
    expect(denetim[0].aciklama).toContain(`kampanya=${onayli.id}`);
    expect(denetim[0].aciklama).toContain("alici=101");
    expect(denetim[0].aciklama).toContain("kalite=YELLOW");

    db.$client.prepare("delete from leads where id = ?").run(liste[0].id);
    expect(kampanyaOzeti(c2, girdi(id), SIMDI).gonderilecek).toBe(100);
    const yuz = kampanyaBaslat(c2, girdi(id, { ad: "Yüz" }), SIMDI);
    expect(yuz.kaliteOnayKalite).toBeNull();
  });
});

describe("devam ettirme", () => {
  it("kırmızıda onaysız devam etmez; onayla devam eder ve gönderir", async () => {
    const { ctx, kullanici, sablon } = await kur("Devam");
    testModunuKapat(ctx);
    kuyruguTemizle();
    kisiler(ctx, 1, 400);
    const id = sablon("kampanya_tanitim").id;
    const k = kampanyaBaslat(ctx, girdi(id), SIMDI);
    kaliteAyarla(ctx, "RED");
    await tur();
    expect(kampanyaGetir(ctx, k.id)).toMatchObject({ durum: "duraklatildi", duraklatmaNedeni: "kalite_dusuk" });
    await expect(kampanyayiDevamEttir(ctx, k.id, { simdi: SIMDI })).rejects.toMatchObject({
      message: expect.stringMatching(/hâlâ düşük/),
      kod: KALITE_ONAY_GEREKLI,
    });
    await kampanyayiDevamEttir(ctx, k.id, { onay: true, simdi: SIMDI });
    expect(kaliteOnayNotu(kampanyaGetir(ctx, k.id)!)).toBe(
      `Düşük kalitede yönetici onayıyla devam ettirildi — ${kullanici.name}, ${tarihYaz(SIMDI)}`,
    );
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })[0].aciklama).toContain("islem=devam");
    await tur();
    expect(mockWhatsapp.gonderilenler).toHaveLength(1);
    expect(kampanyaGetir(ctx, k.id)?.durum).not.toBe("duraklatildi");
  });

  it("kalan alıcı 50'den fazlaysa onayla da devam ettirilemez", async () => {
    const { ctx, sablon } = await kur("Devam50");
    testModunuKapat(ctx);
    kuyruguTemizle();
    kisiler(ctx, 51, 500);
    const k = kampanyaBaslat(ctx, girdi(sablon("kampanya_tanitim").id), SIMDI);
    kaliteAyarla(ctx, "RED");
    await tur();
    expect(kampanyaGetir(ctx, k.id)).toMatchObject({ durum: "duraklatildi", duraklatmaNedeni: "kalite_dusuk", sayilar: { kuyrukta: 51 } });
    await expect(kampanyayiDevamEttir(ctx, k.id, { onay: true, simdi: SIMDI })).rejects.toThrow(
      KALITE_RED_ALICI_UYARISI,
    );
    expect(kampanyaGetir(ctx, k.id)?.durum).toBe("duraklatildi");
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })).toEqual([]);
  });

  it("kırmızıda devam ettirme başlatmayla aynı 24 saat sayacına girer", async () => {
    const { ctx, sablon } = await kur("DevamSure");
    testModunuKapat(ctx);
    kuyruguTemizle();
    kisiler(ctx, 1, 900);
    const id = sablon("kampanya_tanitim").id;
    const k = kampanyaBaslat(ctx, girdi(id), SIMDI);
    kaliteAyarla(ctx, "RED");
    await tur();
    await kampanyayiDevamEttir(ctx, k.id, { onay: true, simdi: SIMDI });
    expect(() => kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "Sonra" }), SIMDI)).toThrow(KALITE_RED_SURE_UYARISI);

    const { ctx: c2, sablon: s2 } = await kur("DevamDolu");
    testModunuKapat(c2);
    kuyruguTemizle();
    kisiler(c2, 1, 910);
    const id2 = s2("kampanya_tanitim").id;
    const duran = kampanyaBaslat(c2, girdi(id2, { ad: "Önce" }), SIMDI);
    kaliteAyarla(c2, "RED");
    await tur();
    kampanyaBaslat(c2, girdi(id2, { ...ONAY, ad: "Onaylı" }), SIMDI);
    await expect(kampanyayiDevamEttir(c2, duran.id, { onay: true, simdi: SIMDI })).rejects.toThrow(KALITE_RED_SURE_UYARISI);
    expect(kampanyaGetir(c2, duran.id)?.durum).toBe("duraklatildi");
    expect(denetimKayitlariListele(c2, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })).toHaveLength(1);
  });
});

describe("izolasyon", () => {
  it("kırmızıda gelen kutusu, Fayda ve tekil gider; hesap kilidinde gitmez; başka kiracı sayılmaz", async () => {
    kuyruguTemizle();
    const { ctx, sablon } = await kur("Izole");
    testModunuKapat(ctx);
    const [kisi] = kisiler(ctx, 1, 700);
    kaliteAyarla(ctx, "RED");
    const id = sablon("kampanya_tanitim").id;
    const aday = kampanyaAdayiGetir(ctx, kisi.id)!;
    const tekil = tekilKampanyaBaslat(ctx, girdi(id), aday, SIMDI);
    expect(tekil.tekil).toBe(true);
    await tur();
    expect(kampanyaGetir(ctx, tekil.id)?.durum).not.toBe("duraklatildi");
    expect(mockWhatsapp.gonderilenler.map((g) => g.sablonAdi)).toEqual(["kampanya_tanitim"]);

    const fayda = sablon("randevu_hatirlatma").id;
    const sohbet = sohbetBaslat(ctx, N(ctx), kisi.id, SIMDI);
    db.$client.prepare("update sohbetler set son_gelen_tarihi = ? where id = ?").run(SIMDI.getTime(), sohbet.id);
    await expect(
      sohbetMesajiGonder(ctx, sohbet.id, { tur: "metin", metin: "merhaba", istemciKimligi: "istemci-metin" }, SIMDI),
    ).resolves.toMatchObject({ tekrar: false });
    expect(mockWhatsapp.metinler).toHaveLength(1);
    await expect(
      sohbetMesajiGonder(
        ctx,
        sohbet.id,
        { tur: "sablon", sablonId: fayda, degiskenler: { "body:ad": "Ayşe", "body:tarih": "Pazartesi" }, istemciKimligi: "istemci-fayda" },
        SIMDI,
      ),
    ).resolves.toMatchObject({ tekrar: false });
    expect(mockWhatsapp.gonderilenler.map((g) => g.sablonAdi)).toContain("randevu_hatirlatma");
    expect(redKaliteOnaySayisi(ctx, N(ctx), new Date(0))).toBe(0);
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })).toEqual([]);

    db.$client.prepare("update whatsapp_baglantilari set hesap_kilidi_kodu = 131031 where tenant_id = ?").run(ctx.tenantId);
    expect(() => tekilKampanyaBaslat(ctx, girdi(id, { ad: "Kilitli tekil" }), aday, SIMDI)).toThrow(/kilitlendi/);
    await expect(
      sohbetMesajiGonder(ctx, sohbet.id, { tur: "metin", metin: "olmaz", istemciKimligi: "istemci-kilit-metin" }, SIMDI),
    ).rejects.toThrow(/kilitlendi/);
    await expect(
      sohbetMesajiGonder(
        ctx,
        sohbet.id,
        { tur: "sablon", sablonId: fayda, degiskenler: { "body:ad": "Ayşe", "body:tarih": "Pazartesi" }, istemciKimligi: "istemci-kilit-fayda" },
        SIMDI,
      ),
    ).rejects.toThrow(/kilitlendi/);

    const { ctx: b } = await kur("IzoleB");
    testModunuKapat(b);
    kisiler(b, 1, 800);
    kaliteAyarla(b, "RED");
    const kb = kampanyaBaslat(b, girdi(sablonlariListele(b).find((s) => s.ad === "kampanya_tanitim")!.id, ONAY), SIMDI);
    expect(redKaliteOnaySayisi(ctx, N(ctx), new Date(0))).toBe(0);
    expect(kb.tenantId).toBe(b.tenantId);
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })).toEqual([]);
    expect(denetimKayitlariListele(b, { olay: DENETIM_KAMPANYA_KALITE_ONAYI })).toHaveLength(1);
  });
});

describe("24 saat anahtarı", () => {
  const istek = (govde: unknown) =>
    saatSiniriPost(
      new Request("https://crm.ornek.test/api/ayarlar/dusuk-kalite-saat-siniri", { method: "POST", body: JSON.stringify(govde) }),
    );

  it("yeni alanda açık; kapalıyken başlatma ve devam sayacı uygulamaz, açıkken uygular", async () => {
    const { ctx, sablon } = await kur("AnahtarAcik");
    expect(iletiAyarlariGetir(ctx).dusukKaliteSaatSiniri).toBe(true);
    testModunuKapat(ctx);
    kuyruguTemizle();
    kisiler(ctx, 1, 1200);
    const id = sablon("kampanya_tanitim").id;
    kaliteAyarla(ctx, "RED");
    kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI);
    expect(kampanyaOzeti(ctx, girdi(id), SIMDI).whatsapp?.redOnayHakkiDoldu).toBe(true);
    expect(() => kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "İkinci açık" }), SIMDI)).toThrow(KALITE_RED_SURE_UYARISI);

    const { ctx: duranCtx, sablon: duranSablon } = await kur("AnahtarDevam");
    testModunuKapat(duranCtx);
    kuyruguTemizle();
    kisiler(duranCtx, 1, 1300);
    const duranId = duranSablon("kampanya_tanitim").id;
    const duran = kampanyaBaslat(duranCtx, girdi(duranId), SIMDI);
    kaliteAyarla(duranCtx, "RED");
    await tur();
    kampanyaBaslat(duranCtx, girdi(duranId, { ...ONAY, ad: "Sayacı dolduran" }), SIMDI);
    await expect(kampanyayiDevamEttir(duranCtx, duran.id, { onay: true, simdi: SIMDI })).rejects.toThrow(KALITE_RED_SURE_UYARISI);

    expect(dusukKaliteSaatSiniriDegistir(duranCtx, false, SIMDI)).toBe(true);
    expect(kampanyaOzeti(duranCtx, girdi(duranId), SIMDI).whatsapp?.redOnayHakkiDoldu).toBe(false);
    await kampanyayiDevamEttir(duranCtx, duran.id, { onay: true, simdi: SIMDI });
    expect(kampanyaGetir(duranCtx, duran.id)?.durum).toBe("calisiyor");
    const ikinci = kampanyaBaslat(duranCtx, girdi(duranId, { ...ONAY, ad: "Kapalıyken ikinci" }), SIMDI);
    expect(ikinci.kaliteOnayKalite).toBe("RED");

    expect(dusukKaliteSaatSiniriDegistir(duranCtx, true, SIMDI)).toBe(true);
    expect(kampanyaOzeti(duranCtx, girdi(duranId), SIMDI).whatsapp?.redOnayHakkiDoldu).toBe(true);
    expect(() => kampanyaBaslat(duranCtx, girdi(duranId, { ...ONAY, ad: "Yeniden açık" }), SIMDI)).toThrow(KALITE_RED_SURE_UYARISI);
  });

  it("kapalıyken yönetici, onay kutusu ve 50 alıcı durur; üye başlatamaz", async () => {
    const { ctx, sablon } = await kur("AnahtarKapali");
    testModunuKapat(ctx);
    kuyruguTemizle();
    dusukKaliteSaatSiniriDegistir(ctx, false, SIMDI);
    const liste = kisiler(ctx, 51, 1400);
    const id = sablon("kampanya_tanitim").id;
    kaliteAyarla(ctx, "RED");
    const uye = kullaniciOlustur("AnahtarUye");
    db.$client.prepare("insert into memberships (user_id, tenant_id, rol) values (?, ?, 'uye')").run(uye.id, ctx.tenantId);
    const uyeCtx = baglamUret(uye.id, ctx.tenantId)!;
    expect(() => kampanyaBaslat(uyeCtx, girdi(id, ONAY), SIMDI)).toThrow(/yönetici/);
    expect(() => kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI)).toThrow(KALITE_RED_ALICI_UYARISI);
    db.$client.prepare("delete from leads where id = ?").run(liste[liste.length - 1].id);
    expect(() => kampanyaBaslat(ctx, girdi(id), SIMDI)).toThrow(/kalite puanı düşük/);
    kaliteAyarla(ctx, "GREEN");
    const yesil = kampanyaBaslat(ctx, girdi(id, { ad: "Duracak" }), SIMDI);
    kaliteAyarla(ctx, "RED");
    await tur();
    expect(kampanyaGetir(ctx, yesil.id)?.durum).toBe("duraklatildi");
    await expect(kampanyayiDevamEttir(ctx, yesil.id, { simdi: SIMDI })).rejects.toMatchObject({
      message: KALITE_RED_DEVAM_ENGELI,
      kod: KALITE_ONAY_GEREKLI,
    });
    await kampanyayiDevamEttir(ctx, yesil.id, { onay: true, simdi: SIMDI });
    expect(kampanyaGetir(ctx, yesil.id)?.durum).toBe("calisiyor");
  });

  it("51 kuyruk kapalıyken de devam etmez", async () => {
    const { ctx, sablon } = await kur("AnahtarDevam50");
    testModunuKapat(ctx);
    kuyruguTemizle();
    dusukKaliteSaatSiniriDegistir(ctx, false, SIMDI);
    kisiler(ctx, 51, 1600);
    const k = kampanyaBaslat(ctx, girdi(sablon("kampanya_tanitim").id), SIMDI);
    kaliteAyarla(ctx, "RED");
    await tur();
    await expect(kampanyayiDevamEttir(ctx, k.id, { onay: true, simdi: SIMDI })).rejects.toThrow(KALITE_RED_ALICI_UYARISI);
    expect(kampanyaGetir(ctx, k.id)?.durum).toBe("duraklatildi");
  });

  it("yalnızca yönetici değiştirir; her değişim denetlenir; aynı değer yazılmaz; başka alan etkilenmez", async () => {
    const { ctx, kullanici } = await kur("AnahtarYetki");
    const { ctx: b } = await kur("AnahtarB");
    expect(iletiAyarlariGetir(ctx).dusukKaliteSaatSiniri).toBe(true);
    expect(iletiAyarlariGetir(b).dusukKaliteSaatSiniri).toBe(true);
    const uye = kullaniciOlustur("AnahtarYetkiUye");
    db.$client.prepare("insert into memberships (user_id, tenant_id, rol) values (?, ?, 'uye')").run(uye.id, ctx.tenantId);
    const uyeCtx = baglamUret(uye.id, ctx.tenantId)!;
    expect(() => dusukKaliteSaatSiniriDegistir(uyeCtx, false)).toThrow(YetkiHatasi);
    oturum.ctx = uyeCtx;
    const yasak = await istek({ acik: false });
    expect(yasak.status).toBe(403);
    expect(iletiAyarlariGetir(ctx).dusukKaliteSaatSiniri).toBe(true);
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_DUSUK_KALITE_SAAT_SINIRI })).toEqual([]);

    expect(dusukKaliteSaatSiniriDegistir(ctx, false, SIMDI)).toBe(true);
    expect(dusukKaliteSaatSiniriDegistir(ctx, false, SIMDI)).toBe(false);
    const acildi = new Date(SIMDI.getTime() + 60_000);
    expect(dusukKaliteSaatSiniriDegistir(ctx, true, acildi)).toBe(true);
    const kayitlar = denetimKayitlariListele(ctx, { olay: DENETIM_DUSUK_KALITE_SAAT_SINIRI });
    expect(kayitlar.map((d) => d.deger)).toEqual(["acik", "kapali"]);
    expect(kayitlar[0].tarih).toEqual(acildi);

    oturum.ctx = ctx;
    const gecersiz = await istek({ acik: "hayir" });
    expect(gecersiz.status).toBe(400);
    const kapali = await istek({ acik: false });
    expect(kapali.status).toBe(200);
    expect(await kapali.json()).toMatchObject({
      acik: false,
      mesaj: "Düşük kalitede 24 saat sınırı kapatıldı.",
      sonDegisiklik: { acik: false, kullanici: kullanici.name },
    });
    expect(denetimKayitlariListele(ctx, { olay: DENETIM_DUSUK_KALITE_SAAT_SINIRI })[0].deger).toBe("kapali");
    expect(kayitlar.every((d) => d.kullaniciAdi === kullanici.name && d.tenantId === ctx.tenantId)).toBe(true);
    expect(GECMIS_OLAYLARI).toContain(DENETIM_DUSUK_KALITE_SAAT_SINIRI);
    expect(iletiAyarlariGetir(b).dusukKaliteSaatSiniri).toBe(true);
    expect(denetimKayitlariListele(b, { olay: DENETIM_DUSUK_KALITE_SAAT_SINIRI })).toEqual([]);
  });

  it("kapalı anahtar başka kiracının sayacını ve toplu dışındaki yolları değiştirmez", async () => {
    kuyruguTemizle();
    const { ctx, sablon } = await kur("AnahtarIzoleA");
    const { ctx: b, sablon: sb } = await kur("AnahtarIzoleB");
    testModunuKapat(ctx);
    testModunuKapat(b);
    dusukKaliteSaatSiniriDegistir(ctx, false, SIMDI);
    const [kisi] = kisiler(ctx, 1, 1700);
    kisiler(b, 1, 1800);
    kaliteAyarla(ctx, "RED");
    kaliteAyarla(b, "RED");
    const id = sablon("kampanya_tanitim").id;
    const idb = sb("kampanya_tanitim").id;
    kampanyaBaslat(ctx, girdi(id, ONAY), SIMDI);
    expect(kampanyaBaslat(ctx, girdi(id, { ...ONAY, ad: "A2" }), SIMDI).kaliteOnayKalite).toBe("RED");
    kampanyaBaslat(b, girdi(idb, ONAY), SIMDI);
    expect(() => kampanyaBaslat(b, girdi(idb, { ...ONAY, ad: "B2" }), SIMDI)).toThrow(KALITE_RED_SURE_UYARISI);
    expect(redKaliteOnaySayisi(b, N(b), new Date(0))).toBe(1);
    expect(redKaliteOnaySayisi(ctx, N(ctx), new Date(0))).toBe(2);

    const aday = kampanyaAdayiGetir(ctx, kisi.id)!;
    const tekil = tekilKampanyaBaslat(ctx, girdi(id, { ad: "Tekil" }), aday, SIMDI);
    expect(tekil.tekil).toBe(true);
    expect(tekil.kaliteOnayKalite).toBeNull();
    expect(redKaliteOnaySayisi(ctx, N(ctx), new Date(0))).toBe(2);
  });
});