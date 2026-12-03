// Kayıtların kalıcı silinmesi: çöp kutusundan "Kalıcı sil", 30 günlük bakım ve KVKK "Kişinin tüm verisini sil".
// Sohbetler (mesajlar, medya satırları, iç notlar, bildirim kuyruğu), olaylar, WhatsApp izin / kimlik satırı, tarama
// bağlantısı ve içe aktarma izi silinir; kişisel alanlar boşaltılır. Kayıt satırı kalici_silindi = 1 olarak kalır:
// message_queue satırları ona bağlıdır ve kampanya istatistikleri (gönderildi / teslim / ücret sayıları) bozulmaz.
// Gönderim içeriği (sandbox_icerik) de silinir. Medya dosyaları çağıran tarafından silinir (dönen yollar);
// silinemeyenleri günlük medya bakımı artakalan olarak temizler.
//
// Engel koruması: RET vermiş ya da adresi engel listesinde olan kaydın adresleri (normalize özet) engel listesinde
// kimliksiz (lead_id boş) satır olarak kalır; aynı numara yeniden içe aktarılsa da izin yazılamaz, gönderim yapılmaz.
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  engelListesi,
  iceAktarmaDegisiklikleri,
  leadEvents,
  leads,
  messageQueue,
  sohbetler,
  sohbetMedyalari,
  sohbetMesajlari,
  taramaSonuclari,
  whatsappKisileri,
} from "../../db/schema";
import type { TenantContext } from "../baglam";
import { kayitTumAdresOzetleri } from "../engel-listesi";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** ret: yalnızca RET / engelli kayıtların adresleri kalır. hepsi: tüm adresler engele eklenir. hicbiri: kaydın engel satırları da silinir. */
export type EngelKorumasi = "ret" | "hepsi" | "hicbiri";

export type KaliciSilmeSonucu = { silinen: number; engeldeKalan: number; dosyalar: string[] };

export function kayitlariKaliciSilTx(
  tx: Tx,
  tenantId: string,
  idler: string[],
  koruma: EngelKorumasi,
  simdi = new Date(),
): KaliciSilmeSonucu {
  const sonuc: KaliciSilmeSonucu = { silinen: 0, engeldeKalan: 0, dosyalar: [] };
  // kayitTumAdresOzetleri yalnızca tenantId'yi kullanır; çağıran kiracıyı zaten doğrulamıştır.
  const ctx = { tenantId } as TenantContext;
  for (let i = 0; i < idler.length; i += 200) {
    const parca = tx
      .select({ id: leads.id, iletiIzni: leads.iletiIzni })
      .from(leads)
      .where(and(eq(leads.tenantId, tenantId), eq(leads.kaliciSilindi, false), inArray(leads.id, idler.slice(i, i + 200))))
      .all();
    if (!parca.length) continue;
    const ids = parca.map((p) => p.id);
    const waRet = new Set(
      tx
        .select({ leadId: whatsappKisileri.leadId })
        .from(whatsappKisileri)
        .where(and(eq(whatsappKisileri.tenantId, tenantId), inArray(whatsappKisileri.leadId, ids), eq(whatsappKisileri.izin, "ret")))
        .all()
        .map((w) => w.leadId),
    );

    for (const k of parca) {
      const adresler = kayitTumAdresOzetleri(tx, ctx, k.id);
      const ozetler = adresler.map((a) => a.ozet);
      const bagli = or(eq(engelListesi.leadId, k.id), ozetler.length ? inArray(engelListesi.ozet, ozetler) : sql`0`);
      const engelde =
        tx
          .select({ id: engelListesi.id })
          .from(engelListesi)
          .where(and(eq(engelListesi.tenantId, tenantId), bagli))
          .get() !== undefined;
      const koru = koruma === "hepsi" || (koruma === "ret" && (k.iletiIzni === "ret" || waRet.has(k.id) || engelde));
      if (koru) {
        if (adresler.length) {
          tx.insert(engelListesi)
            .values(adresler.map((a) => ({ id: crypto.randomUUID(), tenantId, tur: a.tur, ozet: a.ozet, kaynak: "kayit_silme" as const, leadId: null, tarih: simdi })))
            .onConflictDoNothing({ target: [engelListesi.tenantId, engelListesi.tur, engelListesi.ozet] })
            .run();
        }
        sonuc.engeldeKalan++;
      } else if (koruma === "hicbiri") {
        tx.delete(engelListesi).where(and(eq(engelListesi.tenantId, tenantId), bagli)).run();
      }
      // Kalan engel satırları kimliksizdir.
      tx.update(engelListesi)
        .set({ leadId: null })
        .where(and(eq(engelListesi.tenantId, tenantId), eq(engelListesi.leadId, k.id)))
        .run();
    }

    sonuc.dosyalar.push(
      ...tx
        .select({ yol: sohbetMedyalari.yol })
        .from(sohbetMedyalari)
        .innerJoin(sohbetMesajlari, and(eq(sohbetMesajlari.tenantId, sohbetMedyalari.tenantId), eq(sohbetMesajlari.id, sohbetMedyalari.mesajId)))
        .innerJoin(sohbetler, and(eq(sohbetler.tenantId, sohbetMesajlari.tenantId), eq(sohbetler.id, sohbetMesajlari.sohbetId)))
        .where(and(eq(sohbetler.tenantId, tenantId), inArray(sohbetler.leadId, ids), isNotNull(sohbetMedyalari.yol)))
        .all()
        .map((m) => m.yol!),
    );
    // Mesajlar, medya satırları, iç notlar ve bildirim kuyruğu sohbetle birlikte (ON DELETE CASCADE) silinir.
    tx.delete(sohbetler).where(and(eq(sohbetler.tenantId, tenantId), inArray(sohbetler.leadId, ids))).run();
    tx.delete(leadEvents).where(and(eq(leadEvents.tenantId, tenantId), inArray(leadEvents.leadId, ids))).run();
    tx.delete(whatsappKisileri).where(and(eq(whatsappKisileri.tenantId, tenantId), inArray(whatsappKisileri.leadId, ids))).run();
    tx.delete(taramaSonuclari).where(and(eq(taramaSonuclari.tenantId, tenantId), inArray(taramaSonuclari.leadId, ids))).run();
    tx.delete(iceAktarmaDegisiklikleri)
      .where(and(eq(iceAktarmaDegisiklikleri.tenantId, tenantId), inArray(iceAktarmaDegisiklikleri.leadId, ids)))
      .run();
    // Kampanya satırları sayım için kalır; bekleyen gönderim iptal, içerik silinir.
    tx.update(messageQueue)
      .set({ durum: "iptal" })
      .where(and(eq(messageQueue.tenantId, tenantId), inArray(messageQueue.leadId, ids), eq(messageQueue.durum, "kuyrukta")))
      .run();
    tx.update(messageQueue)
      .set({ sandboxIcerik: null })
      .where(and(eq(messageQueue.tenantId, tenantId), inArray(messageQueue.leadId, ids)))
      .run();
    tx.update(leads)
      .set({
        yetkiliAdi: null,
        eposta: null,
        ekTelefon: null,
        telefonE164: null,
        notlar: null,
        etiketler: [],
        isletmeAdi: null,
        kaynakAyrintisi: null,
        yonlendirenSohbetId: null,
        kaliciSilindi: true,
        silindiTarihi: sql`coalesce(${leads.silindiTarihi}, ${simdi.getTime()})`,
        guncellemeTarihi: simdi,
      })
      .where(and(eq(leads.tenantId, tenantId), inArray(leads.id, ids)))
      .run();
    sonuc.silinen += ids.length;
  }
  return sonuc;
}
