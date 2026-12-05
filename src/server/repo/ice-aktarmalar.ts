// Kişi içe aktarma oturumları. Ayrıştırılmış satırlar oturum boyunca burada (geçici) tutulur; uygulama tek
// transaction'da yapılır: yeni kişiler, WhatsApp izinleri, çakışan kayıtlarda boş alan doldurma, oturumun kapanması.
// Aynı oturum iki kez uygulanamaz (durum 'hazirlaniyor' → 'tamamlandi' atomik).
import { and, count, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { DENETIM_ICE_AKTARMA_GERI_AL } from "@/lib/denetim";
import { ICE_AKTARMA_AZAMI_ACIK, ICE_AKTARMA_OTURUM_DAKIKA, IZIN_BEYANI_SURUMU, type IceAktarmaBicimi, type SutunEslemi } from "@/lib/ice-aktarma";
import { iceAktarmaFarki, type AlanAnlik } from "@/lib/kayit-birlestirme";
import type { WhatsappIzinKaynagi } from "@/lib/mesajlasma";
import { db } from "../db";
import {
  denetimKayitlari,
  iceAktarmaDegisiklikleri,
  iceAktarmalar,
  leadEvents,
  leads,
  messageQueue,
  sohbetler,
  user,
  whatsappKisileri,
  type IceAktarma,
  type IceAktarmaAnlik,
} from "../db/schema";
import { KayitKuraliHatasi, yoneticiOlmali, type TenantContext } from "./baglam";
import { retliKayitAdresleriniEngelle } from "./engel-listesi";
import { kisileriEkle, type YeniKisi } from "./kayitlar";

export type { IceAktarma };

export function iceAktarmaOlustur(
  ctx: TenantContext,
  g: { dosyaAdi: string; satirlar: string[][]; bicim?: IceAktarmaBicimi; birlesen?: number },
  simdi = new Date(),
): IceAktarma {
  return db.transaction((tx) => {
    // Süresi dolan açık oturumlar kapanır (satırlar silinir), sonra açık oturum sınırı denetlenir.
    tx.update(iceAktarmalar)
      .set({ durum: "iptal", satirlar: null })
      .where(
        and(
          eq(iceAktarmalar.tenantId, ctx.tenantId),
          eq(iceAktarmalar.durum, "hazirlaniyor"),
          lt(iceAktarmalar.olusturmaTarihi, new Date(simdi.getTime() - ICE_AKTARMA_OTURUM_DAKIKA * 60_000)),
        ),
      )
      .run();
    if (acikIceAktarmaSayisiTx(tx, ctx) >= ICE_AKTARMA_AZAMI_ACIK) throw new KayitKuraliHatasi(ACIK_SINIR_METNI, 409);
    return tx
      .insert(iceAktarmalar)
      .values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        kullaniciId: ctx.userId || null,
        dosyaAdi: g.dosyaAdi,
        bicim: g.bicim ?? "genel",
        birlesen: g.birlesen ?? 0,
        satirlar: g.satirlar,
        toplam: Math.max(0, g.satirlar.length - 1),
        olusturmaTarihi: simdi,
      })
      .returning()
      .get();
  });
}

const ACIK_SINIR_METNI = `Bu çalışma alanında aynı anda en fazla ${ICE_AKTARMA_AZAMI_ACIK} içe aktarma hazırlanabilir. Açık olanları tamamlayın ya da iptal edin; ya da en geç ${ICE_AKTARMA_OTURUM_DAKIKA} dakika sonra tekrar deneyin.`;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const acikIceAktarmaSayisiTx = (tx: Tx | typeof db, ctx: TenantContext) =>
  tx
    .select({ n: count() })
    .from(iceAktarmalar)
    .where(and(eq(iceAktarmalar.tenantId, ctx.tenantId), eq(iceAktarmalar.durum, "hazirlaniyor")))
    .get()?.n ?? 0;

export function iceAktarmaGetir(ctx: TenantContext, id: string): IceAktarma | null {
  return (
    db
      .select()
      .from(iceAktarmalar)
      .where(and(eq(iceAktarmalar.id, id), eq(iceAktarmalar.tenantId, ctx.tenantId)))
      .get() ?? null
  );
}

/** Yalnızca hazırlanan oturum iptal edilir; satırlar silinir. */
export function iceAktarmaIptal(ctx: TenantContext, id: string): boolean {
  return Boolean(
    db
      .update(iceAktarmalar)
      .set({ durum: "iptal", satirlar: null })
      .where(and(eq(iceAktarmalar.id, id), eq(iceAktarmalar.tenantId, ctx.tenantId), eq(iceAktarmalar.durum, "hazirlaniyor")))
      .returning({ id: iceAktarmalar.id })
      .get(),
  );
}

export type IzinBilgisi = {
  izin: "var";
  kaynak: WhatsappIzinKaynagi;
  tarih: Date;
  iysBeyani: boolean;
};

export type IceAktarmaPlani = {
  eslem: SutunEslemi;
  yeniler: { kisi: YeniKisi; izin: IzinBilgisi | null }[];
  /**
   * Telefonu kayıtlı satırlar. mod null ise (atla) yalnızca sayılır. Güncellemede alan farkı uygulama anında,
   * kaydın o anki değerinden hesaplanır; izin yalnızca 'yok' ise yazılır, 'ret' hiç değişmez.
   */
  doldurmalar: {
    leadId: string;
    mod: "bos_doldur" | "dosya_oncelikli" | null;
    gelen: AlanAnlik;
    izin: IzinBilgisi | null;
  }[];
  sayilar: { hatali: number; cakisan: number; engelli: number; atlanan: number };
  /** true: izinli satır var ve kullanıcı beyanı onayladı. */
  beyanOnaylandi: boolean;
};

export type IceAktarmaSonucu = { eklenen: string[]; guncellenen: string[] };

/**
 * Planı uygular. Oturum bu kiracıya ait değilse ya da zaten uygulanmış/iptal edilmişse null.
 * İzin 'ret' olan mevcut kayıtlarda izin değiştirilmez (ret geri alınamaz).
 */
export function iceAktarmaUygula(ctx: TenantContext, id: string, plan: IceAktarmaPlani): IceAktarmaSonucu | null {
  return db.transaction((tx) => {
    const simdi = new Date();
    const oturum = tx
      .update(iceAktarmalar)
      .set({ durum: "tamamlandi", tamamlanmaTarihi: simdi, satirlar: null, eslem: plan.eslem })
      .where(and(eq(iceAktarmalar.id, id), eq(iceAktarmalar.tenantId, ctx.tenantId), eq(iceAktarmalar.durum, "hazirlaniyor")))
      .returning()
      .get();
    if (!oturum) return null;

    const aciklama = `İçe aktarma: ${oturum.dosyaAdi}`;
    const eklenenler = kisileriEkle(
      ctx,
      plan.yeniler.map((y) => y.kisi),
      aciklama,
      tx,
    );
    const izinSatiri = (leadId: string, izin: IzinBilgisi) => ({
      tenantId: ctx.tenantId,
      leadId,
      izin: izin.izin,
      izinTarihi: izin.tarih,
      izinKaynagi: izin.kaynak,
      izinIceAktarmaId: id,
      iysBeyanTarihi: izin.iysBeyani ? simdi : null,
    });
    const izinliYeniler = eklenenler.flatMap((k, i) => {
      const izin = plan.yeniler[i].izin;
      return izin ? [izinSatiri(k.id, izin)] : [];
    });
    for (let i = 0; i < izinliYeniler.length; i += 200) {
      tx.insert(whatsappKisileri).values(izinliYeniler.slice(i, i + 200)).run();
    }

    const parti: {
      id: string;
      tenantId: string;
      iceAktarmaId: string;
      leadId: string;
      tur: "eklendi" | "guncellendi";
      onceki: IceAktarmaAnlik | null;
      yazilan: IceAktarmaAnlik | null;
    }[] = eklenenler.map((k) => ({
      id: crypto.randomUUID(),
      tenantId: ctx.tenantId,
      iceAktarmaId: id,
      leadId: k.id,
      tur: "eklendi",
      onceki: null,
      yazilan: null,
    }));

    const guncellenen: string[] = [];
    let atlanan = 0;
    for (const d of plan.doldurmalar) {
      const kosul = and(eq(leads.id, d.leadId), eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi));
      const eski = tx.select().from(leads).where(kosul).get();
      if (!eski || !d.mod) {
        atlanan++;
        continue;
      }
      const fark = iceAktarmaFarki(
        {
          isletmeAdi: eski.isletmeAdi,
          yetkiliAdi: eski.yetkiliAdi,
          eposta: eski.eposta,
          notlar: eski.notlar,
          etiketler: eski.etiketler ?? [],
        },
        d.gelen,
        d.mod,
      );
      const wa = tx
        .select({ izin: whatsappKisileri.izin, kaynak: whatsappKisileri.izinKaynagi, tarih: whatsappKisileri.izinTarihi })
        .from(whatsappKisileri)
        .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, d.leadId)))
        .get();
      let izinVerildi = false;
      // İzin sütunu kendi kuralıyla: yalnızca 'yok' (satır yoksa da) dolar. 'var' korunur, 'ret' asla kalkmaz.
      if (d.izin && (wa?.izin ?? "yok") === "yok") {
        const sonuc = tx
          .insert(whatsappKisileri)
          .values(izinSatiri(d.leadId, d.izin))
          .onConflictDoUpdate({
            target: [whatsappKisileri.tenantId, whatsappKisileri.leadId],
            set: { ...izinSatiri(d.leadId, d.izin), guncellemeTarihi: simdi },
            setWhere: sql`${whatsappKisileri.izin} = 'yok'`,
          })
          .returning({ leadId: whatsappKisileri.leadId })
          .get();
        izinVerildi = Boolean(sonuc);
      }
      const alanSayisi = Object.keys(fark.yazilan).length;
      if (!alanSayisi && !izinVerildi) {
        atlanan++;
        continue;
      }
      if (alanSayisi) {
        tx.update(leads)
          .set({ ...fark.yazilan, guncellemeTarihi: simdi })
          .where(kosul)
          .run();
        if (fark.yazilan.eposta) retliKayitAdresleriniEngelle(tx, ctx, d.leadId);
      }
      const onceki: IceAktarmaAnlik = { ...fark.onceki };
      const yazilan: IceAktarmaAnlik = { ...fark.yazilan };
      if (izinVerildi && d.izin) {
        onceki.izin = wa ? { izin: wa.izin, kaynak: wa.kaynak, tarih: wa.tarih ? wa.tarih.toISOString() : null } : null;
        yazilan.izin = { izin: "var", kaynak: d.izin.kaynak, tarih: d.izin.tarih.toISOString() };
      }
      parti.push({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        iceAktarmaId: id,
        leadId: d.leadId,
        tur: "guncellendi",
        onceki,
        yazilan,
      });
      const ALAN_ADLARI = {
        isletmeAdi: "işletme adı",
        yetkiliAdi: "ad",
        eposta: "e-posta",
        notlar: "not",
        etiketler: "etiketler",
      } as const;
      const degisen = [
        ...Object.keys(fark.yazilan).map((a) => ALAN_ADLARI[a as keyof typeof ALAN_ADLARI]),
        ...(izinVerildi ? ["WhatsApp izni"] : []),
      ];
      tx.insert(leadEvents)
        .values({
          id: crypto.randomUUID(),
          tenantId: ctx.tenantId,
          leadId: d.leadId,
          tur: "not",
          aciklama: `${aciklama} — güncellendi (${d.mod === "dosya_oncelikli" ? "dosyadaki değerler" : "boş alanlar"}): ${degisen.join(", ")}`,
          kullaniciId: ctx.userId || null,
          sistem: true,
        })
        .run();
      guncellenen.push(d.leadId);
    }

    for (let i = 0; i < parti.length; i += 200) {
      tx.insert(iceAktarmaDegisiklikleri).values(parti.slice(i, i + 200)).run();
    }

    tx.update(iceAktarmalar)
      .set({
        eklenen: eklenenler.length,
        guncellenen: guncellenen.length,
        atlanan,
        hatali: plan.sayilar.hatali,
        cakisan: plan.sayilar.cakisan,
        engelli: plan.sayilar.engelli,
        ...(plan.beyanOnaylandi ? { beyanOnayTarihi: simdi, beyanSurumu: IZIN_BEYANI_SURUMU } : {}),
      })
      .where(eq(iceAktarmalar.id, id))
      .run();
    return { eklenen: eklenenler.map((k) => k.id), guncellenen };
  });
}


export type IceAktarmaGecmisSatiri = {
  id: string;
  dosyaAdi: string;
  kullaniciAdi: string | null;
  tarih: string;
  eklenen: number;
  guncellenen: number;
  atlanan: number;
  hatali: number;
  geriAlmaTarihi: string | null;
};

/** Tamamlanan içe aktarmalar (parti): kim, ne zaman, dosya adı ve sayılar; yeniden eskiye. */
export function iceAktarmaGecmisi(ctx: TenantContext, limit = 20): IceAktarmaGecmisSatiri[] {
  return db
    .select({
      id: iceAktarmalar.id,
      dosyaAdi: iceAktarmalar.dosyaAdi,
      kullaniciAdi: user.name,
      tarih: iceAktarmalar.tamamlanmaTarihi,
      olusturma: iceAktarmalar.olusturmaTarihi,
      eklenen: iceAktarmalar.eklenen,
      guncellenen: iceAktarmalar.guncellenen,
      atlanan: iceAktarmalar.atlanan,
      hatali: iceAktarmalar.hatali,
      geriAlmaTarihi: iceAktarmalar.geriAlmaTarihi,
    })
    .from(iceAktarmalar)
    .leftJoin(user, eq(user.id, iceAktarmalar.kullaniciId))
    .where(and(eq(iceAktarmalar.tenantId, ctx.tenantId), eq(iceAktarmalar.durum, "tamamlandi")))
    .orderBy(desc(iceAktarmalar.olusturmaTarihi))
    .limit(limit)
    .all()
    .map(({ olusturma, ...s }) => ({
      ...s,
      tarih: (s.tarih ?? olusturma).toISOString(),
      geriAlmaTarihi: s.geriAlmaTarihi?.toISOString() ?? null,
    }));
}

function partiSatirlari(ctx: TenantContext, id: string) {
  return db
    .select()
    .from(iceAktarmaDegisiklikleri)
    .where(and(eq(iceAktarmaDegisiklikleri.tenantId, ctx.tenantId), eq(iceAktarmaDegisiklikleri.iceAktarmaId, id)))
    .all();
}

/** Geri alma onay penceresi: çöpe gidecek yeni kayıtlar (kampanya almış / sohbeti olan) ve geri alınacak güncellemeler. */
export function iceAktarmaGeriAlmaEtkisi(
  ctx: TenantContext,
  id: string,
): { eklenen: number; kampanyali: number; sohbetli: number; guncellenen: number; geriAlindi: boolean } | null {
  yoneticiOlmali(ctx);
  const parti = db
    .select({ geriAlma: iceAktarmalar.geriAlmaTarihi })
    .from(iceAktarmalar)
    .where(and(eq(iceAktarmalar.tenantId, ctx.tenantId), eq(iceAktarmalar.id, id), eq(iceAktarmalar.durum, "tamamlandi")))
    .get();
  if (!parti) return null;
  const satirlar = partiSatirlari(ctx, id);
  const eklenenIdler = satirlar.filter((s) => s.tur === "eklendi").map((s) => s.leadId);
  const aktif: string[] = [];
  for (let i = 0; i < eklenenIdler.length; i += 500) {
    aktif.push(
      ...db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi), inArray(leads.id, eklenenIdler.slice(i, i + 500))))
        .all()
        .map((k) => k.id),
    );
  }
  const farkli = (tablo: "mq" | "sohbet") => {
    const s = new Set<string>();
    for (let i = 0; i < aktif.length; i += 500) {
      const parca = aktif.slice(i, i + 500);
      const rows =
        tablo === "mq"
          ? db.selectDistinct({ leadId: messageQueue.leadId }).from(messageQueue).where(and(eq(messageQueue.tenantId, ctx.tenantId), inArray(messageQueue.leadId, parca))).all()
          : db.selectDistinct({ leadId: sohbetler.leadId }).from(sohbetler).where(and(eq(sohbetler.tenantId, ctx.tenantId), inArray(sohbetler.leadId, parca))).all();
      for (const r of rows) s.add(r.leadId);
    }
    return s.size;
  };
  return {
    eklenen: aktif.length,
    kampanyali: farkli("mq"),
    sohbetli: farkli("sohbet"),
    guncellenen: satirlar.filter((s) => s.tur === "guncellendi").length,
    geriAlindi: Boolean(parti.geriAlma),
  };
}

export type IceAktarmaGeriAlmaSonucu = {
  copeTasinan: number;
  geriAlinanKayit: number;
  /** Sonradan elle değiştirildiği için geri alınmayan alanlar (kayıt adıyla). */
  korunan: { leadId: string; ad: string; alanlar: string[] }[];
};

const GERI_ALMA_ALAN_ADLARI: Record<string, string> = {
  isletmeAdi: "İşletme adı",
  yetkiliAdi: "Yetkili adı",
  eposta: "E-posta",
  notlar: "Not",
  etiketler: "Etiketler",
  izin: "WhatsApp izni",
};

const esit = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * "Bu içe aktarmayı geri al" (yalnızca yönetici, bir kez): partide yeni eklenen kayıtlar çöp kutusuna gider; güncellenen
 * kayıtlarda yazılan alanlar, kayıttaki değer hâlâ içe aktarmanın yazdığıyla aynıysa önceki değerine döner. Sonradan
 * elle değişmiş alan geri alınmaz, raporda listelenir. RET hiçbir koşulda kalkmaz (izin yalnızca 'var' ve aynı kaynak /
 * tarihle duruyorsa geri alınır). Bulunamazsa ya da zaten geri alındıysa null.
 */
export function iceAktarmaGeriAl(ctx: TenantContext, id: string, simdi = new Date()): IceAktarmaGeriAlmaSonucu | null {
  yoneticiOlmali(ctx);
  return db.transaction((tx) => {
    const parti = tx
      .update(iceAktarmalar)
      .set({ geriAlmaTarihi: simdi })
      .where(
        and(
          eq(iceAktarmalar.tenantId, ctx.tenantId),
          eq(iceAktarmalar.id, id),
          eq(iceAktarmalar.durum, "tamamlandi"),
          isNull(iceAktarmalar.geriAlmaTarihi),
        ),
      )
      .returning({ dosyaAdi: iceAktarmalar.dosyaAdi })
      .get();
    if (!parti) return null;
    const satirlar = partiSatirlari(ctx, id);
    const sonuc: IceAktarmaGeriAlmaSonucu = { copeTasinan: 0, geriAlinanKayit: 0, korunan: [] };

    const eklenen = satirlar.filter((s) => s.tur === "eklendi").map((s) => s.leadId);
    for (let i = 0; i < eklenen.length; i += 500) {
      sonuc.copeTasinan += tx
        .update(leads)
        .set({ silindiTarihi: simdi, guncellemeTarihi: simdi })
        .where(and(eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi), inArray(leads.id, eklenen.slice(i, i + 500))))
        .returning({ id: leads.id })
        .all().length;
    }

    for (const s of satirlar) {
      if (s.tur !== "guncellendi" || !s.yazilan) continue;
      const kosul = and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, s.leadId), isNull(leads.silindiTarihi));
      const kayit = tx.select().from(leads).where(kosul).get();
      if (!kayit) continue;
      const onceki = s.onceki ?? {};
      const set: Partial<typeof leads.$inferInsert> = {};
      const korunan: string[] = [];
      for (const alan of ["isletmeAdi", "yetkiliAdi", "eposta", "notlar", "etiketler"] as const) {
        if (!(alan in s.yazilan)) continue;
        if (esit(kayit[alan], s.yazilan[alan])) {
          if (alan === "etiketler") set.etiketler = onceki.etiketler ?? [];
          else set[alan] = onceki[alan] ?? null;
        } else korunan.push(GERI_ALMA_ALAN_ADLARI[alan]);
      }
      let izinGeriAlindi = false;
      if (s.yazilan.izin) {
        const wa = tx
          .select()
          .from(whatsappKisileri)
          .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, s.leadId)))
          .get();
        const ayni =
          wa?.izin === "var" &&
          (wa.izinKaynagi ?? null) === s.yazilan.izin.kaynak &&
          (wa.izinTarihi?.toISOString() ?? null) === s.yazilan.izin.tarih;
        if (ayni) {
          const o = onceki.izin ?? null;
          tx.update(whatsappKisileri)
            .set({
              izin: o?.izin ?? "yok",
              izinKaynagi: (o?.kaynak as typeof wa.izinKaynagi) ?? null,
              izinTarihi: o?.tarih ? new Date(o.tarih) : null,
              izinIceAktarmaId: null,
              guncellemeTarihi: simdi,
            })
            .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), eq(whatsappKisileri.leadId, s.leadId)))
            .run();
          izinGeriAlindi = true;
        } else korunan.push(GERI_ALMA_ALAN_ADLARI.izin);
      }
      if (Object.keys(set).length) tx.update(leads).set({ ...set, guncellemeTarihi: simdi }).where(kosul).run();
      if (Object.keys(set).length || izinGeriAlindi) {
        sonuc.geriAlinanKayit++;
        tx.insert(leadEvents)
          .values({
            id: crypto.randomUUID(),
            tenantId: ctx.tenantId,
            leadId: s.leadId,
            tur: "not",
            aciklama: `İçe aktarma geri alındı (${parti.dosyaAdi}).${korunan.length ? ` Elle değiştirildiği için korunan: ${korunan.join(", ")}.` : ""}`,
            kullaniciId: ctx.userId || null,
            sistem: true,
          })
          .run();
      }
      if (korunan.length) {
        sonuc.korunan.push({ leadId: s.leadId, ad: kayit.isletmeAdi?.trim() || kayit.yetkiliAdi?.trim() || "Adsız kayıt", alanlar: korunan });
      }
    }

    tx.insert(denetimKayitlari)
      .values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        kullaniciId: ctx.userId || null,
        kullaniciAdi: tx.select({ ad: user.name }).from(user).where(eq(user.id, ctx.userId)).get()?.ad ?? null,
        olay: DENETIM_ICE_AKTARMA_GERI_AL,
        deger: id,
        aciklama: `"${parti.dosyaAdi}" geri alındı: ${sonuc.copeTasinan} yeni kayıt çöp kutusuna, ${sonuc.geriAlinanKayit} kayıt eski değerine döndü, ${sonuc.korunan.length} kayıtta elle değişmiş alan korundu.`,
        tarih: simdi,
      })
      .run();
    return sonuc;
  });
}
