// Kayıt çöp kutusu (yalnızca yönetici). Çöpe taşınan kayıt (silindi_tarihi dolu) listelerde, kampanyada ve gönderimde
// yoktur; COP_KUTUSU_GUN gün içinde geri yüklenebilir, sonra günlük bakım kalıcı siler (repo/sistem/kalici-silme.ts).
// KVKK "Kişinin tüm verisini sil" çöp kutusunu atlar. Her işlem denetim kaydına yazılır (kim, ne zaman, kaç kayıt).
import { and, count, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { DENETIM_KAYIT_COP, DENETIM_KAYIT_GERI_YUKLEME, DENETIM_KAYIT_KALICI_SILME } from "@/lib/denetim";
import { COP_KUTUSU_GUN, SAYFA_BOYUTU, TOPLU_ISLEM_AZAMI, TOPLU_ISLEM_SINIRI_METNI } from "@/lib/sabitler";
import { sayfaSayisiHesapla, sayfaSinirla } from "@/lib/sayfalama";
import { db } from "../db";
import { denetimKayitlari, engelListesi, leads, messageQueue, sohbetler, user, whatsappKisileri } from "../db/schema";
import { KayitKuraliHatasi, yoneticiOlmali, type TenantContext } from "./baglam";
import { kayitlariKaliciSilTx, type KaliciSilmeSonucu } from "./sistem/kalici-silme";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const GUN_MS = 86_400_000;

function denetimYaz(tx: Tx, ctx: TenantContext, olay: string, deger: string, aciklama: string, simdi: Date) {
  tx.insert(denetimKayitlari)
    .values({
      id: crypto.randomUUID(),
      tenantId: ctx.tenantId,
      kullaniciId: ctx.userId || null,
      kullaniciAdi: tx.select({ ad: user.name }).from(user).where(eq(user.id, ctx.userId)).get()?.ad ?? null,
      olay,
      deger,
      aciklama,
      tarih: simdi,
    })
    .run();
}

function benzersiz(idler: string[]): string[] {
  const b = [...new Set(idler)];
  if (b.length > TOPLU_ISLEM_AZAMI) throw new KayitKuraliHatasi(TOPLU_ISLEM_SINIRI_METNI, 400);
  return b;
}

/** Onay pencereleri: kaç kayıt kampanya almış, kaçının sohbeti var, kaçı RET / engelli (kalıcı silmede engelde kalır). */
export function silmeEtkisi(ctx: TenantContext, idler: string[]): { kayit: number; kampanyali: number; sohbetli: number; retli: number } {
  yoneticiOlmali(ctx);
  const ids = db
    .select({ id: leads.id, iletiIzni: leads.iletiIzni })
    .from(leads)
    .where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.kaliciSilindi, false), inArray(leads.id, benzersiz(idler))))
    .all();
  if (!ids.length) return { kayit: 0, kampanyali: 0, sohbetli: 0, retli: 0 };
  const liste = ids.map((k) => k.id);
  const farkli = (rows: { leadId: string | null }[]) => new Set(rows.map((r) => r.leadId)).size;
  const kampanyali = farkli(
    db.selectDistinct({ leadId: messageQueue.leadId }).from(messageQueue).where(and(eq(messageQueue.tenantId, ctx.tenantId), inArray(messageQueue.leadId, liste))).all(),
  );
  const sohbetli = farkli(
    db.selectDistinct({ leadId: sohbetler.leadId }).from(sohbetler).where(and(eq(sohbetler.tenantId, ctx.tenantId), inArray(sohbetler.leadId, liste))).all(),
  );
  const retli = new Set([
    ...ids.filter((k) => k.iletiIzni === "ret").map((k) => k.id),
    ...db
      .select({ leadId: whatsappKisileri.leadId })
      .from(whatsappKisileri)
      .where(and(eq(whatsappKisileri.tenantId, ctx.tenantId), inArray(whatsappKisileri.leadId, liste), eq(whatsappKisileri.izin, "ret")))
      .all()
      .map((w) => w.leadId),
    ...db
      .select({ leadId: engelListesi.leadId })
      .from(engelListesi)
      .where(and(eq(engelListesi.tenantId, ctx.tenantId), inArray(engelListesi.leadId, liste)))
      .all()
      .flatMap((e) => (e.leadId ? [e.leadId] : [])),
  ]).size;
  return { kayit: ids.length, kampanyali, sohbetli, retli };
}

/** Kayıtları çöp kutusuna taşır (yalnızca aktif olanlar). Taşınan sayısı. */
export function kayitlariCopeTasi(ctx: TenantContext, idler: string[], simdi = new Date(), aciklama?: string): number {
  yoneticiOlmali(ctx);
  const ids = benzersiz(idler);
  return db.transaction((tx) => {
    const tasinan = tx
      .update(leads)
      .set({ silindiTarihi: simdi, guncellemeTarihi: simdi })
      .where(and(eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi), inArray(leads.id, ids)))
      .returning({ id: leads.id })
      .all().length;
    if (tasinan) {
      denetimYaz(tx, ctx, DENETIM_KAYIT_COP, String(tasinan), aciklama ?? `${tasinan} kayıt çöp kutusuna taşındı.`, simdi);
    }
    return tasinan;
  });
}

export type CopKaydi = { id: string; ad: string; telefon: string | null; silindiTarihi: string; kalanGun: number };

/** Çöp kutusu görünümü: en son silinen önce, sayfalı. Kalıcı silinmiş izler görünmez. */
export function copKutusu(ctx: TenantContext, f: { sayfa?: number } = {}, simdi = new Date()) {
  yoneticiOlmali(ctx);
  const kosul = and(eq(leads.tenantId, ctx.tenantId), isNotNull(leads.silindiTarihi), eq(leads.kaliciSilindi, false));
  const toplam = db.select({ n: count() }).from(leads).where(kosul).get()?.n ?? 0;
  const sayfaSayisi = sayfaSayisiHesapla(toplam, SAYFA_BOYUTU);
  const sayfa = sayfaSinirla(f.sayfa ?? 1, sayfaSayisi);
  const satirlar = db
    .select({ id: leads.id, isletmeAdi: leads.isletmeAdi, yetkiliAdi: leads.yetkiliAdi, ekTelefon: leads.ekTelefon, silindiTarihi: leads.silindiTarihi })
    .from(leads)
    .where(kosul)
    .orderBy(desc(leads.silindiTarihi), leads.id)
    .limit(SAYFA_BOYUTU)
    .offset((sayfa - 1) * SAYFA_BOYUTU)
    .all();
  const kayitlar: CopKaydi[] = satirlar.map((s) => {
    const silindi = s.silindiTarihi!;
    return {
      id: s.id,
      ad: s.isletmeAdi?.trim() || s.yetkiliAdi?.trim() || "Adsız kayıt",
      telefon: s.ekTelefon,
      silindiTarihi: silindi.toISOString(),
      kalanGun: Math.max(0, Math.ceil((silindi.getTime() + COP_KUTUSU_GUN * GUN_MS - simdi.getTime()) / GUN_MS)),
    };
  });
  return { toplam, sayfa, sayfaSayisi, kayitlar };
}

/** Çöp kutusundan geri yükler. Geri yüklenen sayısı. */
export function copGeriYukle(ctx: TenantContext, idler: string[], simdi = new Date()): number {
  yoneticiOlmali(ctx);
  const ids = benzersiz(idler);
  return db.transaction((tx) => {
    const n = tx
      .update(leads)
      .set({ silindiTarihi: null, guncellemeTarihi: simdi })
      .where(and(eq(leads.tenantId, ctx.tenantId), isNotNull(leads.silindiTarihi), eq(leads.kaliciSilindi, false), inArray(leads.id, ids)))
      .returning({ id: leads.id })
      .all().length;
    if (n) denetimYaz(tx, ctx, DENETIM_KAYIT_GERI_YUKLEME, String(n), `${n} kayıt çöp kutusundan geri yüklendi.`, simdi);
    return n;
  });
}

/**
 * Çöp kutusundaki kayıtları hemen kalıcı siler. RET vermiş / engelli kayıtların numarası engel listesinde kimliksiz kalır.
 * Silinen medya dosyalarının yolları döner (çağıran diskten siler).
 */
export function copKaliciSil(ctx: TenantContext, idler: string[], simdi = new Date()): KaliciSilmeSonucu {
  yoneticiOlmali(ctx);
  const ids = benzersiz(idler);
  return db.transaction((tx) => {
    const copte = tx
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.tenantId, ctx.tenantId), isNotNull(leads.silindiTarihi), eq(leads.kaliciSilindi, false), inArray(leads.id, ids)))
      .all()
      .map((k) => k.id);
    const sonuc = kayitlariKaliciSilTx(tx, ctx.tenantId, copte, "ret", simdi);
    if (sonuc.silinen) {
      denetimYaz(
        tx,
        ctx,
        DENETIM_KAYIT_KALICI_SILME,
        String(sonuc.silinen),
        `${sonuc.silinen} kayıt çöp kutusundan kalıcı silindi (${sonuc.engeldeKalan} kaydın numarası engel listesinde kaldı).`,
        simdi,
      );
    }
    return sonuc;
  });
}

/**
 * KVKK silme talebi: kaydı (aktif ya da çöpte) çöp kutusunu atlayarak hemen kalıcı siler. engeldeKalsin (varsayılan):
 * numara ve diğer adresler engel listesinde kimliksiz kalır, tekrar mesaj gönderilmez. Hayır: kaydın engel satırları da
 * silinir. Kayıt yoksa null.
 */
export function kisiyiTamamenSil(ctx: TenantContext, id: string, secenek: { engeldeKalsin: boolean }, simdi = new Date()): KaliciSilmeSonucu | null {
  yoneticiOlmali(ctx);
  return db.transaction((tx) => {
    const kayit = tx
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, id), eq(leads.kaliciSilindi, false)))
      .get();
    if (!kayit) return null;
    const sonuc = kayitlariKaliciSilTx(tx, ctx.tenantId, [id], secenek.engeldeKalsin ? "hepsi" : "hicbiri", simdi);
    denetimYaz(
      tx,
      ctx,
      DENETIM_KAYIT_KALICI_SILME,
      id,
      `Kişinin tüm verisi silindi (KVKK talebi). Numara engel listesinde ${secenek.engeldeKalsin ? "kaldı" : "kalmadı"}.`,
      simdi,
    );
    return sonuc;
  });
}

/** Testler ve denetim: kayıt çöpte mi / kalıcı silinmiş mi (aktifse "aktif"). */
export function kayitSilmeDurumu(ctx: TenantContext, id: string): "aktif" | "cop" | "kalici" | null {
  const k = db
    .select({ silindi: leads.silindiTarihi, kalici: leads.kaliciSilindi })
    .from(leads)
    .where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, id)))
    .get();
  if (!k) return null;
  return k.kalici ? "kalici" : k.silindi ? "cop" : "aktif";
}
