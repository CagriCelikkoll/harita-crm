// Görüşme sonucu (WhatsApp onayı): yalnızca "Onay verdi" satırları yazılır; beyan zorunlu; Google numarası
// işaretsiz satırda kayda geçmez; en fazla 20 kayıt; RET ve engel pasif; kota yetmezse getirme yok; kiracı izolasyonu.
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bosGorusmeNedenleri, gorusmeBosGoogleIdler, gorusmeOnaySonucMetni, gorusmePasifNedeni, gorusmeSatirSorunu, gorusmeSayfasi } from "@/lib/gorusme-onay";
import { gorusmeOturumNumarasi, gorusmeOturumYaz } from "@/lib/gorusme-oturum";
import { GORUSME_ONAY_BEYANI, GORUSME_ONAY_SINIRI_METNI } from "@/lib/mesajlasma";
import { PLACES_BIRIMLERI, telefonGetirTahmini } from "@/lib/places-birimleri";
import { KayitKuraliHatasi, type TenantContext } from "@/server/repo/baglam";
import type { GorusmeOnaySatiri } from "@/lib/gorusme-onay";

const oturum = vi.hoisted(() => ({ ctx: null as TenantContext | null }));
vi.mock("@/server/oturum", () => ({ apiBaglami: async () => oturum.ctx }));

const { db } = await import("@/server/db");
const kayitlar = await import("@/server/repo/kayitlar");
const { engelEkle } = await import("@/server/repo/engel-listesi");
const { whatsappKisisiGetir } = await import("@/server/repo/whatsapp-kisileri");
const { olaylariListele } = await import("@/server/repo/olaylar");
const { denetimKayitlariListele } = await import("@/server/repo/denetim");
const { aylikPlacesBirimi } = await import("@/server/repo/kullanim");
const { taramaOlustur } = await import("@/server/repo/taramalar");
const { baglamUret } = await import("@/server/repo/sistem/uyelik");
const { adresOzeti } = await import("@/server/messaging/adres");
const { telefonNormallestir } = await import("@/lib/adres-normal");
const { topluDenetimOzeti } = await import("@/lib/denetim");
const rota = await import("@/app/api/kayitlar/gorusme-onayi/route");
const telefonRotasi = await import("@/app/api/kayitlar/gorusme-onayi/telefon/route");
const { kiraciOlustur, kullaniciOlustur } = await import("./yardimci/fabrika");

let sayac = 0;
const telefon = () => `0533${String(1_000_000 + ++sayac).slice(-7)}`;

beforeEach(() => {
  oturum.ctx = null;
});

function kisiler(ctx: TenantContext, adet: number) {
  return kayitlar.kisileriEkle(
    ctx,
    Array.from({ length: adet }, (_, i) => ({
      kaynak: "elle" as const,
      isletmeAdi: `İşletme ${i + 1}`,
      ekTelefon: null,
      aliciTuru: "tacir_esnaf" as const,
    })),
    "Test",
  );
}

function googleKaydi(ctx: TenantContext) {
  const t = taramaOlustur(ctx, { merkezLat: 41, merkezLng: 29, yaricapM: 1000, kategori: "emlak_ofisi" });
  const placeId = `mock_real_estate_agency_${20000 + ++sayac}_${21000 + sayac}`;
  kayitlar.kayitlariEkle(ctx, t.id, [placeId]);
  return kayitlar.taramaKayitlari(ctx, t.id)[0];
}

function kota(ctx: TenantContext, birim: number) {
  db.$client.prepare("update tenants set aylik_places_kotasi = ? where id = ?").run(birim, ctx.tenantId);
}

const U = "https://crm.ornek.test";
const post = (yol: string, govde: unknown) =>
  new Request(`${U}${yol}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: U },
    body: JSON.stringify(govde),
  });

const satir = (id: string, tel: string, onay: boolean): GorusmeOnaySatiri => ({ id, telefon: tel, onay });

describe("görüşme sonucu metni ve pasif satır", () => {
  it("sonuç cümlesi ve pasif nedeni", () => {
    const neden = bosGorusmeNedenleri();
    expect(gorusmeOnaySonucMetni({ kaydedilen: 12, nedenler: { ...neden, numara_yok: 2 } })).toBe("12 kaydedildi; 2 atlandı: numara yok");
    expect(gorusmeOnaySonucMetni({ kaydedilen: 12, nedenler: neden })).toBe("12 kaydedildi");
    expect(
      gorusmeOnaySonucMetni({ kaydedilen: 9, nedenler: { ...neden, numara_yok: 2, engel: 1 } }),
    ).toBe("9 kaydedildi; 3 atlandı: 2 numara yok, 1 engel listesinde");
    expect(telefonGetirTahmini(3)).toBe(3 * PLACES_BIRIMLERI.placeDetailsEnterprise);
    expect(telefonGetirTahmini(25)).toBe(25 * PLACES_BIRIMLERI.placeDetailsEnterprise);
    expect(telefonGetirTahmini(250)).toBe(200 * PLACES_BIRIMLERI.placeDetailsEnterprise);
    expect(gorusmeSayfasi([1, 2, 3], 0)).toHaveLength(3);
    expect(gorusmeSayfasi(Array.from({ length: 25 }, (_, i) => i), 1)).toEqual(Array.from({ length: 5 }, (_, i) => i + 20));
    expect(
      gorusmeBosGoogleIdler([
        { id: "a", kaynak: "google", telefon: "", pasif: false },
        { id: "b", kaynak: "google", telefon: "0532", pasif: false },
        { id: "c", kaynak: "elle", telefon: "", pasif: false },
        { id: "d", kaynak: "google", telefon: "", pasif: true },
      ]),
    ).toEqual(["a"]);
    expect(gorusmeSatirSorunu({ pasif: null, onay: true, telefon: "  " })).toBe("numara yok");
    expect(gorusmeSatirSorunu({ pasif: null, onay: true, telefon: "abc" })).toBe("numara geçersiz");
    expect(gorusmeSatirSorunu({ pasif: null, onay: false, telefon: "" })).toBeNull();
    gorusmeOturumYaz("oturum-kaydi", "+90 532 000 11 22");
    expect(gorusmeOturumNumarasi("oturum-kaydi")).toBe("+90 532 000 11 22");
    expect(gorusmePasifNedeni({ iletiIzni: "ret", whatsappIzni: "yok", engelli: false })).toBe("RET vermiş");
    expect(gorusmePasifNedeni({ iletiIzni: "bekliyor", whatsappIzni: "ret", engelli: false })).toBe("RET vermiş");
    expect(gorusmePasifNedeni({ iletiIzni: "bekliyor", whatsappIzni: "yok", engelli: true })).toBe("Engel listesinde");
    expect(gorusmePasifNedeni({ iletiIzni: "bekliyor", whatsappIzni: "yok", engelli: false })).toBeNull();
  });
});

describe("yalnızca işaretli satırlar, beyan, Google numarası", () => {
  it("işaretsiz satırın numarası (Google'dan gelse de) yazılmaz; işaretli satıra numara, izin, tarih, kaydeden, olay ve denetim yazılır", async () => {
    const { ctx, kullanici } = kiraciOlustur(`GorusmeYaz${++sayac}`);
    kota(ctx, 10_000);
    const [yazilacak, atlanan, google] = [...kisiler(ctx, 2), googleKaydi(ctx)];
    const iysTarihi = new Date("2026-02-01T00:00:00Z");
    db.$client
      .prepare("insert into whatsapp_kisileri (tenant_id, lead_id, izin, iys_beyan_tarihi) values (?, ?, 'yok', ?)")
      .run(ctx.tenantId, yazilacak.id, iysTarihi.getTime());
    oturum.ctx = ctx;

    const getir = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [google.id] }));
    expect(getir.status).toBe(200);
    const govde = (await getir.json()) as { sonuclar: Record<string, { telefon: string | null }> };
    const googleNo = govde.sonuclar[google.id].telefon;
    expect(googleNo).toEqual(expect.any(String));
    expect(kayitlar.kayitGetir(ctx, google.id)).toMatchObject({ ekTelefon: null, isletmeAdi: null });
    expect(aylikPlacesBirimi(ctx)).toBe(PLACES_BIRIMLERI.placeDetailsEnterprise);

    const birak = await rota.POST(
      post("/api/kayitlar/gorusme-onayi", {
        beyan: true,
        satirlar: [satir(google.id, googleNo!, false), satir(atlanan.id, telefon(), false)],
      }),
    );
    expect(birak.status).toBe(200);
    expect((await birak.json()).metin).toBe("0 kaydedildi");
    expect(kayitlar.kayitGetir(ctx, google.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(ctx, google.id)?.izin ?? "yok").toBe("yok");
    expect(aylikPlacesBirimi(ctx)).toBe(PLACES_BIRIMLERI.placeDetailsEnterprise);

    const no = telefon();
    const bas = Date.now();
    const y = await rota.POST(
      post("/api/kayitlar/gorusme-onayi", {
        beyan: true,
        satirlar: [satir(yazilacak.id, no, true), satir(atlanan.id, telefon(), false), satir(google.id, googleNo!, false)],
      }),
    );
    expect(y.status).toBe(200);
    expect(await y.json()).toMatchObject({
      metin: "1 kaydedildi",
      sonuc: { istenen: 3, kaydedilen: 1, atlanan: 0 },
    });
    expect(kayitlar.kayitGetir(ctx, yazilacak.id)).toMatchObject({ ekTelefon: no, telefonE164: telefonNormallestir(no) });
    expect(whatsappKisisiGetir(ctx, yazilacak.id)).toMatchObject({
      izin: "var",
      izinKaynagi: "dogrudan_izin",
      izinKaydedenId: kullanici.id,
    });
    expect(whatsappKisisiGetir(ctx, yazilacak.id)!.izinTarihi!.getTime()).toBeGreaterThanOrEqual(bas);
    expect(whatsappKisisiGetir(ctx, yazilacak.id)!.iysBeyanTarihi).toEqual(iysTarihi);
    expect(kayitlar.kayitGetir(ctx, atlanan.id)?.ekTelefon).toBeNull();
    expect(kayitlar.kayitGetir(ctx, google.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(ctx, atlanan.id)).toBeNull();
    expect(olaylariListele(ctx, yazilacak.id).some((o) => o.aciklama?.includes("görüşme sonucu"))).toBe(true);
    expect(olaylariListele(ctx, atlanan.id).some((o) => o.aciklama?.includes("görüşme sonucu"))).toBe(false);
    expect(olaylariListele(ctx, google.id).some((o) => o.aciklama?.includes("görüşme sonucu"))).toBe(false);

    const denetim = denetimKayitlariListele(ctx, { olay: "toplu_kayit_islemi" });
    const son = denetim[0];
    expect(son.aciklama).toContain(GORUSME_ONAY_BEYANI);
    expect(son.aciklama).toContain("İzin kaydedilen kişi sayısı: 1");
    expect(topluDenetimOzeti(son.deger, son.aciklama)).toMatchObject({
      islem: "Görüşme sonucu: WhatsApp onayı",
      hedef: 3,
      degisen: 1,
      beyan: true,
      izinKaynagi: "Kişi doğrudan izin verdi (telefonda/yüz yüze)",
    });
    expect(aylikPlacesBirimi(ctx)).toBe(PLACES_BIRIMLERI.placeDetailsEnterprise);
  });

  it("beyan yoksa hiçbir şey yazılmaz", async () => {
    const { ctx } = kiraciOlustur(`GorusmeBeyan${++sayac}`);
    const [k] = kisiler(ctx, 1);
    oturum.ctx = ctx;
    expect((await rota.POST(post("/api/kayitlar/gorusme-onayi", { satirlar: [satir(k.id, telefon(), true)] }))).status).toBe(400);
    expect((await rota.POST(post("/api/kayitlar/gorusme-onayi", { beyan: false, satirlar: [satir(k.id, telefon(), true)] }))).status).toBe(400);
    expect(() => kayitlar.gorusmeOnayiKaydet(ctx, [satir(k.id, telefon(), true)], false)).toThrow(KayitKuraliHatasi);
    expect(kayitlar.kayitGetir(ctx, k.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(ctx, k.id)).toBeNull();
    expect(denetimKayitlariListele(ctx, { olay: "toplu_kayit_islemi" })).toHaveLength(0);
  });

  it("boş ve geçersiz numara diğer satırları durdurmaz; nedenleri döner", () => {
    const { ctx } = kiraciOlustur(`GorusmeNo${++sayac}`);
    const [iyi, bos, kotu, isaretsiz] = kisiler(ctx, 4);
    const no = telefon();
    const s = kayitlar.gorusmeOnayiKaydet(
      ctx,
      [satir(iyi.id, no, true), satir(bos.id, "  ", true), satir(kotu.id, "abc", true), satir(isaretsiz.id, telefon(), false)],
      true,
    );
    expect(gorusmeOnaySonucMetni(s)).toBe("1 kaydedildi; 2 atlandı: 1 numara yok, 1 numara geçersiz");
    expect(s.sorunlar.map((x) => x.neden).sort()).toEqual(["numara_gecersiz", "numara_yok"]);
    expect(kayitlar.kayitGetir(ctx, iyi.id)?.ekTelefon).toBe(no);
    expect(whatsappKisisiGetir(ctx, iyi.id)?.izin).toBe("var");
    for (const k of [bos, kotu, isaretsiz]) {
      expect(kayitlar.kayitGetir(ctx, k.id)?.ekTelefon).toBeNull();
      expect(whatsappKisisiGetir(ctx, k.id)).toBeNull();
    }
    expect(denetimKayitlariListele(ctx, { olay: "toplu_kayit_islemi" })).toHaveLength(1);
  });
});

describe("200 sınırı, RET ve engel", () => {
  it("201 kayıt reddedilir; 200 kayıt tek işlemde yazılır", async () => {
    const { ctx } = kiraciOlustur(`GorusmeSinir${++sayac}`);
    const liste = kisiler(ctx, 201);
    const no = telefon();
    const govde = liste.map((k) => satir(k.id, no, true));
    expect(() => kayitlar.gorusmeOnayiKaydet(ctx, govde, true)).toThrow(GORUSME_ONAY_SINIRI_METNI);
    expect(kayitlar.kayitGetir(ctx, liste[0].id)?.ekTelefon).toBeNull();
    expect(kayitlar.kayitGetir(ctx, liste[200].id)?.ekTelefon).toBeNull();
    oturum.ctx = ctx;
    expect((await rota.POST(post("/api/kayitlar/gorusme-onayi", { beyan: true, satirlar: govde }))).status).toBe(400);
    expect(denetimKayitlariListele(ctx, { olay: "toplu_kayit_islemi" })).toHaveLength(0);

    const s = kayitlar.gorusmeOnayiKaydet(ctx, govde.slice(0, 200), true);
    expect(s).toMatchObject({ istenen: 200, kaydedilen: 200, atlanan: 0 });
    expect(gorusmeOnaySonucMetni(s)).toBe("200 kaydedildi");
    expect(kayitlar.kayitGetir(ctx, liste[0].id)?.ekTelefon).toBe(no);
    expect(kayitlar.kayitGetir(ctx, liste[199].id)?.ekTelefon).toBe(no);
    expect(kayitlar.kayitGetir(ctx, liste[200].id)?.ekTelefon).toBeNull();
  });

  it("RET ve engel listesi onaylansa da pasiftir", () => {
    const { ctx } = kiraciOlustur(`GorusmeRet${++sayac}`);
    const [normal, iletiRet, waRet, engelli] = kisiler(ctx, 4);
    const eski = telefon();
    db.$client.prepare("update leads set ek_telefon = ?, telefon_e164 = ? where id = ?").run(eski, telefonNormallestir(eski), engelli.id);
    db.$client.prepare("update leads set ileti_izni = 'ret' where id = ?").run(iletiRet.id);
    db.$client.prepare("insert into whatsapp_kisileri (tenant_id, lead_id, izin) values (?, ?, 'ret')").run(ctx.tenantId, waRet.id);
    engelEkle(ctx, [{ tur: "telefon", ozet: adresOzeti(ctx.tenantId, "telefon", telefonNormallestir(eski)!) }], "sms_ret");

    const yeni = telefon();
    const s = kayitlar.gorusmeOnayiKaydet(
      ctx,
      [satir(normal.id, yeni, true), satir(iletiRet.id, telefon(), true), satir(waRet.id, telefon(), true), satir(engelli.id, telefon(), true)],
      true,
    );
    expect(s).toMatchObject({ istenen: 4, kaydedilen: 1, atlanan: 3 });
    expect(kayitlar.kayitGetir(ctx, normal.id)?.ekTelefon).toBe(yeni);
    expect(kayitlar.kayitGetir(ctx, iletiRet.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(ctx, iletiRet.id)).toBeNull();
    expect(kayitlar.kayitGetir(ctx, waRet.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(ctx, waRet.id)?.izin).toBe("ret");
    expect(kayitlar.kayitGetir(ctx, engelli.id)?.ekTelefon).toBe(eski);
    expect(whatsappKisisiGetir(ctx, engelli.id)).toBeNull();
    expect(gorusmeOnaySonucMetni(s)).toBe("1 kaydedildi; 3 atlandı: 1 engel listesinde, 2 RET vermiş");
  });

  it("yazılacak numara engel listesindeyse o satır atlanır, diğerleri yazılır", () => {
    const { ctx } = kiraciOlustur(`GorusmeYeniEngel${++sayac}`);
    const [bloklu, temiz] = kisiler(ctx, 2);
    const yasakNo = telefon();
    const serbest = telefon();
    engelEkle(ctx, [{ tur: "telefon", ozet: adresOzeti(ctx.tenantId, "telefon", telefonNormallestir(yasakNo)!) }], "sms_ret");
    const s = kayitlar.gorusmeOnayiKaydet(ctx, [satir(bloklu.id, yasakNo, true), satir(temiz.id, serbest, true)], true);
    expect(s).toMatchObject({ kaydedilen: 1, atlanan: 1, nedenler: { engel: 1 } });
    expect(kayitlar.kayitGetir(ctx, bloklu.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(ctx, bloklu.id)).toBeNull();
    expect(kayitlar.kayitGetir(ctx, temiz.id)?.ekTelefon).toBe(serbest);
  });

  it("üye kaydedebilir ve numara getirebilir", async () => {
    const { ctx } = kiraciOlustur(`GorusmeUye${++sayac}`);
    const [k] = kisiler(ctx, 1);
    const uye = kullaniciOlustur(`GorusmeUyeK${++sayac}`);
    db.$client.prepare("insert into memberships (user_id, tenant_id, rol) values (?, ?, 'uye')").run(uye.id, ctx.tenantId);
    const uyeCtx = baglamUret(uye.id, ctx.tenantId)!;
    const no = telefon();
    oturum.ctx = uyeCtx;
    const y = await rota.POST(post("/api/kayitlar/gorusme-onayi", { beyan: true, satirlar: [satir(k.id, no, true)] }));
    expect(y.status).toBe(200);
    expect(kayitlar.kayitGetir(ctx, k.id)?.ekTelefon).toBe(no);
    expect(whatsappKisisiGetir(ctx, k.id)).toMatchObject({ izin: "var", izinKaynagi: "dogrudan_izin", izinKaydedenId: uye.id });
    const g = googleKaydi(ctx);
    kota(ctx, 10_000);
    const tel = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [g.id] }));
    expect(tel.status).toBe(200);
    expect(kayitlar.kayitGetir(ctx, g.id)?.ekTelefon).toBeNull();
  });
});

describe("kota ve izolasyon", () => {
  it("tahmin kotayı aşarsa hiçbir çağrı yok; yeterse yalnızca yanıtta numara döner", async () => {
    const { ctx } = kiraciOlustur(`GorusmeKota${++sayac}`);
    const bir = googleKaydi(ctx);
    const iki = googleKaydi(ctx);
    oturum.ctx = ctx;
    const birim = PLACES_BIRIMLERI.placeDetailsEnterprise;

    kota(ctx, birim * 2 - 1);
    const yetmez = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [bir.id, iki.id] }));
    expect(yetmez.status).toBe(409);
    expect(aylikPlacesBirimi(ctx)).toBe(0);
    expect(kayitlar.kayitGetir(ctx, bir.id)?.ekTelefon).toBeNull();

    kota(ctx, birim * 2);
    const yeter = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [bir.id, iki.id] }));
    expect(yeter.status).toBe(200);
    expect(aylikPlacesBirimi(ctx)).toBe(birim * 2);
    const sonuclar = ((await yeter.json()) as { sonuclar: Record<string, { telefon: string }> }).sonuclar;
    expect(sonuclar[bir.id].telefon).toEqual(expect.any(String));
    expect(sonuclar[iki.id].telefon).toEqual(expect.any(String));
    expect(kayitlar.kayitGetir(ctx, bir.id)).toMatchObject({ ekTelefon: null, isletmeAdi: null });
    expect(kayitlar.kayitGetir(ctx, iki.id)?.ekTelefon).toBeNull();

    const dolu = googleKaydi(ctx);
    db.$client.prepare("update leads set ek_telefon = ? where id = ?").run("0532 000 11 22", dolu.id);
    const once = aylikPlacesBirimi(ctx);
    kota(ctx, once + PLACES_BIRIMLERI.placeDetailsEnterprise);
    const karisik = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [bir.id, dolu.id] }));
    expect(karisik.status).toBe(200);
    expect(aylikPlacesBirimi(ctx)).toBe(once + PLACES_BIRIMLERI.placeDetailsEnterprise);
    const karisikGovde = (await karisik.json()) as { sonuclar: Record<string, { hata?: string }> };
    expect(karisikGovde.sonuclar[dolu.id]).toMatchObject({ hata: "Numarası olan satır getirilmez" });
    expect(kayitlar.kayitGetir(ctx, dolu.id)?.ekTelefon).toBe("0532 000 11 22");
    expect(kayitlar.kayitGetir(ctx, bir.id)?.ekTelefon).toBeNull();
  });

  it("RET ve engel listesindeki kayıt için Places çağrısı yapılmaz", async () => {
    const { ctx } = kiraciOlustur(`GorusmePasif${++sayac}`);
    kota(ctx, 10_000);
    const retli = googleKaydi(ctx);
    const engelli = googleKaydi(ctx);
    const bos = googleKaydi(ctx);
    db.$client.prepare("update leads set ileti_izni = 'ret' where id = ?").run(retli.id);
    engelEkle(ctx, [{ tur: "telefon", ozet: adresOzeti(ctx.tenantId, "telefon", "905550000000") }], "sms_ret", engelli.id);
    oturum.ctx = ctx;
    const birim = PLACES_BIRIMLERI.placeDetailsEnterprise;
    const y = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [retli.id, engelli.id, bos.id] }));
    expect(y.status).toBe(200);
    expect(aylikPlacesBirimi(ctx)).toBe(birim);
    const sonuclar = ((await y.json()) as { sonuclar: Record<string, { hata?: string; telefon?: string }> }).sonuclar;
    expect(sonuclar[retli.id]).toMatchObject({ hata: "RET vermiş" });
    expect(sonuclar[engelli.id]).toMatchObject({ hata: "Engel listesinde" });
    expect(sonuclar[bos.id].telefon).toEqual(expect.any(String));
    for (const k of [retli, engelli, bos]) expect(kayitlar.kayitGetir(ctx, k.id)?.ekTelefon).toBeNull();
  });

  it("başka çalışma alanının kaydına numara yazılmaz ve numarası getirilmez", async () => {
    const { ctx: a } = kiraciOlustur(`GorusmeA${++sayac}`);
    const { ctx: b } = kiraciOlustur(`GorusmeB${++sayac}`);
    kota(a, 10_000);
    kota(b, 10_000);
    const bGoogle = googleKaydi(b);
    const [bElle] = kisiler(b, 1);
    oturum.ctx = a;

    const getir = await telefonRotasi.POST(post("/api/kayitlar/gorusme-onayi/telefon", { idler: [bGoogle.id] }));
    expect(getir.status).toBe(200);
    expect(await getir.json()).toMatchObject({ sonuclar: {} });
    expect(aylikPlacesBirimi(a)).toBe(0);
    expect(aylikPlacesBirimi(b)).toBe(0);
    expect(kayitlar.kayitGetir(b, bGoogle.id)).toMatchObject({ ekTelefon: null, isletmeAdi: null });

    const y = await rota.POST(
      post("/api/kayitlar/gorusme-onayi", { beyan: true, satirlar: [satir(bElle.id, telefon(), true), satir(bGoogle.id, telefon(), true)] }),
    );
    expect(y.status).toBe(200);
    expect((await y.json()).sonuc).toMatchObject({ istenen: 2, kaydedilen: 0, atlanan: 0 });
    expect(kayitlar.kayitGetir(b, bElle.id)?.ekTelefon).toBeNull();
    expect(kayitlar.kayitGetir(b, bGoogle.id)?.ekTelefon).toBeNull();
    expect(whatsappKisisiGetir(b, bElle.id)).toBeNull();
    expect(denetimKayitlariListele(b, { olay: "toplu_kayit_islemi" })).toHaveLength(0);
  });
});

describe("pencere metinleri", () => {
  it("toplu işlemde görüşme sonucu ve penceredeki satır, getirme ve beyan vardır", () => {
    const kok = path.resolve(__dirname, "..");
    const cubuk = fs.readFileSync(path.join(kok, "src/app/(app)/kayitlar/toplu-islem.tsx"), "utf8");
    const pencere = fs.readFileSync(path.join(kok, "src/app/(app)/kayitlar/gorusme-penceresi.tsx"), "utf8");
    expect(cubuk).toContain('gorusme_onayi: "Görüşme sonucu gir"');
    expect(pencere).toContain("Görüşme sonucu: WhatsApp onayı");
    expect(pencere).toContain("Onay verdi");
    expect(pencere).toContain('{"Google\'dan numarayı getir"}');
    expect(pencere).toContain("Tümünün numarasını Google'dan getir");
    expect(pencere).toContain("GORUSME_ONAY_BEYANI");
    expect(pencere).toContain("Kaydet");
    expect(pencere).toContain("Tümünü işaretle");
    expect(pencere).toContain("Tümünü kaldır");
    expect(pencere).toContain("Önceki");
    expect(pencere).toContain("Sonraki");
    expect(pencere).toContain("border-tehlike-kenar");
    expect(pencere).toContain("gorusmeSayfasi");
    expect(pencere).toContain("gorusmeOturumNumarasi");
    expect(pencere).not.toMatch(/sessionStorage|localStorage/);
    expect(fs.readFileSync(path.join(kok, "src/app/(app)/gelen-kutusu/gelen-kutusu.tsx"), "utf8")).toContain("Yeni sohbet");
    expect(fs.readFileSync(path.join(kok, "src/app/(app)/kayitlar/detay-paneli.tsx"), "utf8")).toContain("Şablon gönder");
    expect(pencere).not.toMatch(/localStorage|sessionStorage/);
  });
});
