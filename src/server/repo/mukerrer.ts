// Mükerrer kayıtlar (yalnızca yönetici). Grup: aynı normalize telefon ya da aynı place_id.
// Birleştirme: seçilen alanlar ana kayda, etiket ve not birleşir, olay / sohbet / kampanya geçmişi taşınır,
// diğer kayıtlar çöp kutusuna (silindi_tarihi) gider. İzin: herhangi birinde RET varsa ana kayıt RET; engel listesi kalır;
// RET yoksa ve bir kayıtta kanıtlı "var" varsa o kaynak ve tarih ana kayda yazılır.
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { DENETIM_MUKERRER_BIRLESTIRME } from "@/lib/denetim";
import { doluAlanSayisi, etiketBirlestir, notBirlestir } from "@/lib/kayit-birlestirme";
import { mukerrerGrupla } from "@/lib/mukerrer";
import type { AliciTuru } from "@/lib/mesajlasma";
import { telefonNormallestir } from "@/lib/adres-normal";
import { db } from "../db";
import {
  bildirimKuyrugu,
  denetimKayitlari,
  engelListesi,
  leadEvents,
  leads,
  messageQueue,
  sohbetler,
  sohbetMesajlari,
  sohbetNotlari,
  taramaSonuclari,
  user,
  whatsappKisileri,
  whatsappListesi,
  type Kayit,
} from "../db/schema";
import { kayitTumAdresOzetleri } from "./engel-listesi";
import { yoneticiOlmali, type TenantContext } from "./baglam";

export type MukerrerSatiri = {
  id: string;
  isletmeAdi: string | null;
  yetkiliAdi: string | null;
  eposta: string | null;
  ekTelefon: string | null;
  notlar: string | null;
  etiketler: string[];
  aliciTuru: AliciTuru;
  iletiIzni: Kayit["iletiIzni"];
  izin: "yok" | "var" | "ret";
  izinKaynagi: string | null;
  olusturmaTarihi: string;
  dolu: number;
  placeId: string | null;
};

export type MukerrerGrupGorunumu = { anaId: string; kayitlar: MukerrerSatiri[] };

export type MukerrerAlan = "isletmeAdi" | "yetkiliAdi" | "eposta" | "ekTelefon" | "aliciTuru";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function aktifler(ctx: TenantContext) {
  return db
    .select({
      id: leads.id,
      telefonE164: leads.telefonE164,
      ekTelefon: leads.ekTelefon,
      placeId: leads.placeId,
      isletmeAdi: leads.isletmeAdi,
      yetkiliAdi: leads.yetkiliAdi,
      eposta: leads.eposta,
      notlar: leads.notlar,
      etiketler: leads.etiketler,
      olusturmaTarihi: leads.olusturmaTarihi,
    })
    .from(leads)
    .where(and(eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi)))
    .all();
}

function grupIdleri(ctx: TenantContext): string[][] {
  const kayitlar = aktifler(ctx);
  return mukerrerGrupla(
    kayitlar.map((k) => ({
      id: k.id,
      telefonE164: k.telefonE164,
      ekTelefon: k.ekTelefon,
      placeId: k.placeId,
      dolu: doluAlanSayisi(k),
      olusturmaMs: k.olusturmaTarihi.getTime(),
    })),
  );
}

export function mukerrerGruplari(ctx: TenantContext, limit = 50): { toplam: number; gruplar: MukerrerGrupGorunumu[] } {
  yoneticiOlmali(ctx);
  const idler = grupIdleri(ctx);
  const goster = idler.slice(0, limit);
  const duz = goster.flat();
  if (!duz.length) return { toplam: idler.length, gruplar: [] };
  const satirlar = db
    .select({
      id: leads.id,
      isletmeAdi: leads.isletmeAdi,
      yetkiliAdi: leads.yetkiliAdi,
      eposta: leads.eposta,
      ekTelefon: leads.ekTelefon,
      notlar: leads.notlar,
      etiketler: leads.etiketler,
      aliciTuru: leads.aliciTuru,
      iletiIzni: leads.iletiIzni,
      olusturmaTarihi: leads.olusturmaTarihi,
      placeId: leads.placeId,
      izin: whatsappKisileri.izin,
      izinKaynagi: whatsappKisileri.izinKaynagi,
    })
    .from(leads)
    .leftJoin(whatsappKisileri, and(eq(whatsappKisileri.tenantId, leads.tenantId), eq(whatsappKisileri.leadId, leads.id)))
    .where(and(eq(leads.tenantId, ctx.tenantId), inArray(leads.id, duz)))
    .all();
  const harita = new Map(satirlar.map((s) => [s.id, s]));
  const gruplar = goster.flatMap((ids) => {
    const kayitlar = ids.flatMap((id) => {
      const s = harita.get(id);
      if (!s) return [];
      const satir: MukerrerSatiri = {
        id: s.id,
        isletmeAdi: s.isletmeAdi,
        yetkiliAdi: s.yetkiliAdi,
        eposta: s.eposta,
        ekTelefon: s.ekTelefon,
        notlar: s.notlar,
        etiketler: s.etiketler ?? [],
        aliciTuru: s.aliciTuru,
        iletiIzni: s.iletiIzni,
        izin: s.izin ?? "yok",
        izinKaynagi: s.izinKaynagi,
        olusturmaTarihi: s.olusturmaTarihi.toISOString(),
        dolu: doluAlanSayisi(s),
        placeId: s.placeId,
      };
      return [satir];
    });
    return kayitlar.length > 1 ? [{ anaId: kayitlar[0].id, kayitlar }] : [];
  });
  return { toplam: idler.length, gruplar };
}

function denetim(tx: Tx, ctx: TenantContext, simdi: Date, aciklama: string) {
  tx.insert(denetimKayitlari)
    .values({
      id: crypto.randomUUID(),
      tenantId: ctx.tenantId,
      kullaniciId: ctx.userId || null,
      kullaniciAdi: tx.select({ ad: user.name }).from(user).where(eq(user.id, ctx.userId)).get()?.ad ?? null,
      olay: DENETIM_MUKERRER_BIRLESTIRME,
      deger: "birlestir",
      aciklama,
      tarih: simdi,
    })
    .run();
}

/**
 * Birleştirilen kaydın sohbetlerini ana kayda taşır. Çöpteki sohbet çöpte kalarak (silindi_tarihi korunur) ana kayda
 * bağlanır: kısmi benzersizlik index'i (sohbetler_kisi_numara_uq, yalnızca silindi_tarihi boş satırlar) çöptekini
 * kapsamaz, çakışma olmaz. Açık sohbet yalnızca ana kaydın aynı numaradaki AÇIK sohbetiyle birleşir (index gereği en
 * fazla bir tane); çöpteki sohbete hiç taşınmaz, çöpteki mesajlar da açık sohbete karışmaz.
 */
function sohbetTasi(tx: Tx, ctx: TenantContext, ana: string, diger: string) {
  const liste = tx
    .select()
    .from(sohbetler)
    .where(and(eq(sohbetler.tenantId, ctx.tenantId), eq(sohbetler.leadId, diger)))
    .orderBy(asc(sohbetler.olusturmaTarihi), asc(sohbetler.id))
    .all();
  for (const s of liste) {
    if (s.silindiTarihi) {
      tx.update(sohbetler).set({ leadId: ana }).where(and(eq(sohbetler.tenantId, ctx.tenantId), eq(sohbetler.id, s.id))).run();
      continue;
    }
    const cakisan = tx
      .select({ id: sohbetler.id })
      .from(sohbetler)
      .where(
        and(eq(sohbetler.tenantId, ctx.tenantId), eq(sohbetler.leadId, ana), eq(sohbetler.baglantiId, s.baglantiId), isNull(sohbetler.silindiTarihi)),
      )
      .orderBy(asc(sohbetler.olusturmaTarihi), asc(sohbetler.id))
      .get();
    if (!cakisan) {
      tx.update(sohbetler).set({ leadId: ana }).where(and(eq(sohbetler.tenantId, ctx.tenantId), eq(sohbetler.id, s.id))).run();
      continue;
    }
    tx.update(sohbetMesajlari)
      .set({ sohbetId: cakisan.id })
      .where(and(eq(sohbetMesajlari.tenantId, ctx.tenantId), eq(sohbetMesajlari.sohbetId, s.id)))
      .run();
    tx.update(sohbetNotlari)
      .set({ sohbetId: cakisan.id })
      .where(and(eq(sohbetNotlari.tenantId, ctx.tenantId), eq(sohbetNotlari.sohbetId, s.id)))
      .run();
    tx.delete(bildirimKuyrugu).where(and(eq(bildirimKuyrugu.tenantId, ctx.tenantId), eq(bildirimKuyrugu.sohbetId, s.id))).run();
    tx.delete(sohbetler).where(and(eq(sohbetler.tenantId, ctx.tenantId), eq(sohbetler.id, s.id))).run();
  }
}

function kuyrukTasi(tx: Tx, ctx: TenantContext, ana: string, diger: string) {
  const satirlar = tx
    .select()
    .from(messageQueue)
    .where(and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.leadId, diger)))
    .all();
  for (const r of satirlar) {
    const varOlan = tx
      .select({ id: messageQueue.id, durum: messageQueue.durum })
      .from(messageQueue)
      .where(and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.kampanyaId, r.kampanyaId), eq(messageQueue.leadId, ana)))
      .get();
    if (!varOlan) {
      tx.update(messageQueue).set({ leadId: ana }).where(eq(messageQueue.id, r.id)).run();
    } else if (r.durum === "gonderildi" && varOlan.durum !== "gonderildi") {
      tx.delete(messageQueue).where(eq(messageQueue.id, varOlan.id)).run();
      tx.update(messageQueue).set({ leadId: ana }).where(eq(messageQueue.id, r.id)).run();
    } else {
      tx.delete(messageQueue).where(eq(messageQueue.id, r.id)).run();
    }
  }
  const liste = tx
    .select()
    .from(whatsappListesi)
    .where(and(eq(whatsappListesi.tenantId, ctx.tenantId), eq(whatsappListesi.leadId, diger)))
    .all();
  for (const r of liste) {
    const varOlan = tx
      .select({ id: whatsappListesi.id })
      .from(whatsappListesi)
      .where(and(eq(whatsappListesi.tenantId, ctx.tenantId), eq(whatsappListesi.gun, r.gun), eq(whatsappListesi.leadId, ana)))
      .get();
    if (!varOlan) tx.update(whatsappListesi).set({ leadId: ana }).where(eq(whatsappListesi.id, r.id)).run();
    else tx.delete(whatsappListesi).where(eq(whatsappListesi.id, r.id)).run();
  }
  const taramalar = tx
    .select({ scanId: taramaSonuclari.scanId })
    .from(taramaSonuclari)
    .where(and(eq(taramaSonuclari.tenantId, ctx.tenantId), eq(taramaSonuclari.leadId, ana)))
    .all()
    .map((t) => t.scanId);
  if (taramalar.length) {
    tx.delete(taramaSonuclari)
      .where(and(eq(taramaSonuclari.tenantId, ctx.tenantId), eq(taramaSonuclari.leadId, diger), inArray(taramaSonuclari.scanId, taramalar)))
      .run();
  }
  tx.update(taramaSonuclari)
    .set({ leadId: ana })
    .where(and(eq(taramaSonuclari.tenantId, ctx.tenantId), eq(taramaSonuclari.leadId, diger)))
    .run();
}

function engelTasi(tx: Tx, ctx: TenantContext, ana: string, diger: string) {
  const satirlar = tx
    .select()
    .from(engelListesi)
    .where(and(eq(engelListesi.tenantId, ctx.tenantId), eq(engelListesi.leadId, diger)))
    .all();
  for (const e of satirlar) {
    const varOlan = tx
      .select({ id: engelListesi.id })
      .from(engelListesi)
      .where(and(eq(engelListesi.tenantId, ctx.tenantId), eq(engelListesi.tur, e.tur), eq(engelListesi.ozet, e.ozet)))
      .all();
    if (varOlan.length > 1 || (varOlan.length === 1 && varOlan[0].id !== e.id)) {
      tx.delete(engelListesi).where(eq(engelListesi.id, e.id)).run();
    } else {
      tx.update(engelListesi).set({ leadId: ana }).where(eq(engelListesi.id, e.id)).run();
    }
  }
}

function izinBirlestir(tx: Tx, ctx: TenantContext, uyeler: Kayit[], anaId: string, simdi: Date) {
  const idler = uyeler.map((u) => u.id);
  const wa = tx
    .select()
    .from(whatsappKisileri)
    .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), inArray(whatsappKisileri.leadId, idler)))
    .all();
  const ret = uyeler.some((u) => u.iletiIzni === "ret") || wa.some((w) => w.izin === "ret");
  if (ret) {
    tx.update(leads)
      .set({ iletiIzni: "ret", guncellemeTarihi: simdi })
      .where(and(eq(leads.tenantId, ctx.tenantId), inArray(leads.id, idler)))
      .run();
    for (const id of idler) {
      tx.insert(whatsappKisileri)
        .values({ tenantId: ctx.tenantId, leadId: id, izin: "ret", izinTarihi: simdi })
        .onConflictDoUpdate({
          target: [whatsappKisileri.tenantId, whatsappKisileri.leadId],
          set: { izin: "ret", izinTarihi: simdi, guncellemeTarihi: simdi },
        })
        .run();
      const adresler = kayitTumAdresOzetleri(tx, ctx, id);
      if (adresler.length) {
        tx.insert(engelListesi)
          .values(adresler.map((a) => ({ id: crypto.randomUUID(), tenantId: ctx.tenantId, tur: a.tur, ozet: a.ozet, kaynak: "kayit_ret" as const, leadId: anaId })))
          .onConflictDoNothing({ target: [engelListesi.tenantId, engelListesi.tur, engelListesi.ozet] })
          .run();
      }
    }
    return;
  }
  const kanit = wa
    .filter((w) => w.izin === "var" && (w.izinKaynagi || w.izinTarihi))
    .sort((a, b) => (a.izinTarihi?.getTime() ?? 0) - (b.izinTarihi?.getTime() ?? 0));
  const secilen = kanit.find((w) => w.leadId === anaId) ?? kanit[0];
  if (!secilen) return;
  const anaWa = wa.find((w) => w.leadId === anaId);
  if (anaWa?.izin === "var" && anaWa.izinKaynagi) return;
  tx.insert(whatsappKisileri)
    .values({
      tenantId: ctx.tenantId,
      leadId: anaId,
      izin: "var",
      izinTarihi: secilen.izinTarihi,
      izinKaynagi: secilen.izinKaynagi,
      izinNotu: secilen.izinNotu,
      izinIceAktarmaId: secilen.izinIceAktarmaId,
      izinKaydedenId: secilen.izinKaydedenId,
      iysBeyanTarihi: secilen.iysBeyanTarihi,
    })
    .onConflictDoUpdate({
      target: [whatsappKisileri.tenantId, whatsappKisileri.leadId],
      set: {
        izin: "var",
        izinTarihi: secilen.izinTarihi,
        izinKaynagi: secilen.izinKaynagi,
        izinNotu: secilen.izinNotu,
        izinIceAktarmaId: secilen.izinIceAktarmaId,
        izinKaydedenId: secilen.izinKaydedenId,
        iysBeyanTarihi: secilen.iysBeyanTarihi,
        guncellemeTarihi: simdi,
      },
    })
    .run();
}

function bsuidTasi(tx: Tx, ctx: TenantContext, ana: string, diger: string) {
  const ikincil = tx
    .select()
    .from(whatsappKisileri)
    .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, diger)))
    .get();
  if (!ikincil?.bsuid) {
    tx.delete(whatsappKisileri).where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, diger))).run();
    return;
  }
  const anaWa = tx
    .select({ bsuid: whatsappKisileri.bsuid })
    .from(whatsappKisileri)
    .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, ana)))
    .get();
  tx.update(whatsappKisileri)
    .set({ bsuid: null })
    .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, diger)))
    .run();
  if (!anaWa?.bsuid) {
    tx.insert(whatsappKisileri)
      .values({ tenantId: ctx.tenantId, leadId: ana, bsuid: ikincil.bsuid, waKullaniciAdi: ikincil.waKullaniciAdi })
      .onConflictDoUpdate({
        target: [whatsappKisileri.tenantId, whatsappKisileri.leadId],
        set: { bsuid: ikincil.bsuid, waKullaniciAdi: ikincil.waKullaniciAdi },
      })
      .run();
  }
  tx.delete(whatsappKisileri).where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, diger))).run();
}

function grupBirlestir(tx: Tx, ctx: TenantContext, idler: string[], anaId: string, alanlar: Partial<Record<MukerrerAlan, string>> | undefined, simdi: Date) {
  const uyeler = tx
    .select()
    .from(leads)
    .where(and(eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi), inArray(leads.id, idler)))
    .all();
  if (uyeler.length < 2 || !uyeler.some((u) => u.id === anaId)) return 0;
  const ana = uyeler.find((u) => u.id === anaId)!;
  const sec = <K extends MukerrerAlan>(alan: K): Kayit => {
    const istenen = alanlar?.[alan];
    const kaynak = istenen ? uyeler.find((u) => u.id === istenen) : undefined;
    if (kaynak) return kaynak;
    const deger = ana[alan];
    const dolu = typeof deger === "string" ? deger.trim() : deger;
    if (dolu) return ana;
    return uyeler.find((u) => {
      const v = u[alan];
      return typeof v === "string" ? v.trim() : v;
    }) ?? ana;
  };
  const ad = sec("isletmeAdi");
  const yetkili = sec("yetkiliAdi");
  const eposta = sec("eposta");
  const telefon = sec("ekTelefon");
  const tur = sec("aliciTuru");
  const telefonMetni = telefon.ekTelefon?.trim() ? telefon.ekTelefon : ana.ekTelefon;
  const digerTelefonlar = uyeler
    .map((u) => u.ekTelefon?.trim())
    .filter((t): t is string => Boolean(t) && t !== telefonMetni?.trim());
  // Ana kaydın notu ve etiketleri başta kalır; diğerleri onların sonuna eklenir.
  const sirali = [ana, ...uyeler.filter((u) => u.id !== anaId)];
  let notlar = sirali.reduce<string | null>((n, u) => notBirlestir(n, u.notlar), null);
  if (digerTelefonlar.length) notlar = notBirlestir(notlar, `Diğer telefon: ${[...new Set(digerTelefonlar)].join(", ")}`);
  const etiketler = sirali.reduce<string[]>((e, u) => etiketBirlestir(e, u.etiketler ?? []), []);
  tx.update(leads)
    .set({
      isletmeAdi: ad.isletmeAdi,
      yetkiliAdi: yetkili.yetkiliAdi,
      eposta: eposta.eposta,
      ekTelefon: telefonMetni,
      telefonE164: telefonNormallestir(telefonMetni),
      aliciTuru: tur.aliciTuru,
      notlar,
      etiketler,
      guncellemeTarihi: simdi,
    })
    .where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, anaId)))
    .run();
  const guncel = tx.select().from(leads).where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, anaId))).get()!;
  izinBirlestir(tx, ctx, uyeler.map((u) => (u.id === anaId ? guncel : u)), anaId, simdi);
  let cop = 0;
  for (const u of uyeler) {
    if (u.id === anaId) continue;
    tx.update(leadEvents).set({ leadId: anaId }).where(and(eq(leadEvents.tenantId, ctx.tenantId), eq(leadEvents.leadId, u.id))).run();
    sohbetTasi(tx, ctx, anaId, u.id);
    kuyrukTasi(tx, ctx, anaId, u.id);
    engelTasi(tx, ctx, anaId, u.id);
    bsuidTasi(tx, ctx, anaId, u.id);
    tx.update(leads)
      .set({ silindiTarihi: simdi, guncellemeTarihi: simdi })
      .where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, u.id)))
      .run();
    cop++;
  }
  tx.insert(leadEvents)
    .values({
      id: crypto.randomUUID(),
      tenantId: ctx.tenantId,
      leadId: anaId,
      tur: "bilgi",
      aciklama: `Mükerrer kayıtlar birleştirildi. ${cop} kayıt çöp kutusuna taşındı.`,
      kullaniciId: ctx.userId || null,
      sistem: true,
    })
    .run();
  return cop;
}

export function mukerrerBirlestir(
  ctx: TenantContext,
  istek: { tumu: true } | { anaId: string; alanlar?: Partial<Record<MukerrerAlan, string>> },
): { grup: number; cop: number } {
  yoneticiOlmali(ctx);
  const simdi = new Date();
  return db.transaction((tx) => {
    const hepsi = grupIdleri(ctx);
    const secilen =
      "tumu" in istek
        ? hepsi
        : hepsi.filter((g) => g.includes(istek.anaId)).map((g) => [istek.anaId, ...g.filter((id) => id !== istek.anaId)]);
    let cop = 0;
    let grup = 0;
    for (const g of secilen) {
      const n = grupBirlestir(tx, ctx, g, g[0], "tumu" in istek ? undefined : istek.alanlar, simdi);
      if (n > 0) {
        grup++;
        cop += n;
      }
    }
    if (grup) denetim(tx, ctx, simdi, `Mükerrer birleştirme: ${grup} grup, ${cop} kayıt çöp kutusuna taşındı.`);
    return { grup, cop };
  });
}
