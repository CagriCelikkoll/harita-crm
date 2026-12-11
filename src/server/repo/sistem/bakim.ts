// Zamanlanmış bakım işleri (npm run cleanup) ve uygulama başlangıcı. Kiracılar arası çalışır;
// HTTP'den çağrılmaz.
import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { COP_KUTUSU_GUN, PLACES_KONUM_SAKLAMA_GUN, YARIM_KALDI_MESAJI } from "@/lib/sabitler";
import { DENETIM_KAYIT_KALICI_SILME } from "@/lib/denetim";
import { kayitlariKaliciSilTx } from "./kalici-silme";
import { db } from "../../db";
import { VARSAYILAN_MESAJ_SAKLAMA_GUN } from "@/lib/gelen-kutusu";
import {
  denetimKayitlari,
  gelenKutusuSurumu,
  iceAktarmalar,
  iletiAyarlari,
  invitations,
  leads,
  placeLocations,
  scans,
  sohbetler,
  sohbetMesajlari,
  tenants,
  whatsappGelenKimlikleri,
} from "../../db/schema";
import { ICE_AKTARMA_OTURUM_DAKIKA } from "@/lib/ice-aktarma";
import { yarimKalanKosulu } from "./tarama-kosulu";
import { suresiDolanSohbetleriSil } from "../gelen-kutusu";

const GUN_MS = 24 * 60 * 60 * 1000;

/**
 * Uygulama başlarken: tüm kiracılarda 10 dakikadan uzun süredir "calisiyor" veya "kuyrukta" kalan
 * taramaları "hata" yapar (önceki süreç tarama sırasında kapanmış ya da çalıştırma isteği gelmemiş).
 */
export function tumYarimKalanTaramalariKapat(simdi = new Date()): number {
  return db
    .update(scans)
    .set({ durum: "hata", hataMesaji: YARIM_KALDI_MESAJI, tamamlanmaTarihi: simdi })
    .where(yarimKalanKosulu(simdi))
    .returning({ id: scans.id })
    .all().length;
}

/**
 * Süresi dolmuş (ICE_AKTARMA_OTURUM_DAKIKA) tamamlanmamış içe aktarma oturumları: dosya satırları (kişisel veri)
 * silinir, oturum 'iptal' olur. Gönderim işçisi saatte bir, günlük temizlik de çalıştırır.
 */
export function suresiDolanIceAktarmalariKapat(simdi = new Date(), tx: Pick<typeof db, "update"> = db): number {
  return tx
    .update(iceAktarmalar)
    .set({ durum: "iptal", satirlar: null })
    .where(
      and(
        eq(iceAktarmalar.durum, "hazirlaniyor"),
        lt(iceAktarmalar.olusturmaTarihi, new Date(simdi.getTime() - ICE_AKTARMA_OTURUM_DAKIKA * 60_000)),
      ),
    )
    .returning({ id: iceAktarmalar.id })
    .all().length;
}

export function temizlikYap(simdi = new Date()) {
  return db.transaction((tx) => {
    const konumSiniri = new Date(simdi.getTime() - PLACES_KONUM_SAKLAMA_GUN * GUN_MS);

    // 1) Google kuralı: Places enlem/boylamı 30 günden fazla tutulmaz.
    const silinenKonum = tx
      .delete(placeLocations)
      .where(lt(placeLocations.alinmaTarihi, konumSiniri))
      .returning({ placeId: placeLocations.placeId })
      .all().length;

    // 2) Tarama merkezlerinin koordinatları, kaynağı ne olursa olsun ('harita' veya 'adres') 30 gün sonra
    //    silinir. Kullanıcının yazdığı adres metni ve yarıçap kalır (tarama "Tekrar kullan" ile yeniden
    //    çalıştırılabilir: adres varsa yeniden aranır, yoksa haritada yeni nokta seçilir). Süre merkezin ilk
    //    alındığı andan (merkez_tarihi; "Tekrar kullan" kopyası en eskisini devralır) sayılır.
    const temizlenenMerkez = tx
      .update(scans)
      .set({ merkezLat: null, merkezLng: null })
      .where(and(lt(sql`coalesce(${scans.merkezTarihi}, ${scans.olusturmaTarihi})`, konumSiniri.getTime()), isNotNull(scans.merkezLat)))
      .returning({ id: scans.id })
      .all().length;

    // 3) Çalışma alanının veri saklama süresi: o süredir güncellenmeyen kayıtlar (olaylarıyla) silinir.
    let silinenKayit = 0;
    const sureliAlanlar = tx
      .select({ id: tenants.id, gun: tenants.veriSaklamaGun })
      .from(tenants)
      .where(isNotNull(tenants.veriSaklamaGun))
      .all();
    for (const alan of sureliAlanlar) {
      const sinir = new Date(simdi.getTime() - (alan.gun ?? 0) * GUN_MS);
      silinenKayit += tx
        .delete(leads)
        .where(and(eq(leads.tenantId, alan.id), lt(leads.guncellemeTarihi, sinir)))
        .returning({ id: leads.id })
        .all().length;
    }

    // 4) Süresi dolmuş, kabul edilmemiş davetler.
    const silinenDavet = tx
      .delete(invitations)
      .where(and(lt(invitations.sonGecerlilik, simdi), sql`${invitations.kabulTarihi} is null`))
      .returning({ id: invitations.id })
      .all().length;

    // 5) Tamamlanmamış içe aktarma oturumları (işçi bunu saatte bir de çalıştırır).
    const kapatilanIceAktarma = suresiDolanIceAktarmalariKapat(simdi, tx);

    // 6) Gelen WhatsApp ileti kimlikleri (yalnızca tekrar eleme için) 7 gün sonra.
    const silinenGelenKimlik = tx
      .delete(whatsappGelenKimlikleri)
      .where(lt(whatsappGelenKimlikleri.tarih, new Date(simdi.getTime() - 7 * GUN_MS)))
      .returning({ wamid: whatsappGelenKimlikleri.wamid })
      .all().length;

    // 7) Gelen kutusu: saklama süresi (ileti_ayarlari.mesaj_saklama_gun, satır yoksa varsayılan) dolan mesajların metni
    //    ve reklam referral'ı boşaltılır. Metni olan satırda icerik_silindi işaretlenir (sohbette "içerik saklama
    //    süresi doldu"). Metni hiç olmayan (ses, açıklamasız görsel) satırda yalnızca referral silinir; icerik_silindi
    //    değişmez. Satır, yön, tür ve teslim bilgisi kalır.
    const saklamaGunu = sql`coalesce((select a.mesaj_saklama_gun from ileti_ayarlari a where a.tenant_id = ${sohbetMesajlari.tenantId}), ${VARSAYILAN_MESAJ_SAKLAMA_GUN})`;
    const bosaltilanMesaj = tx
      .update(sohbetMesajlari)
      .set({
        metin: null,
        referral: null,
        icerikSilindi: sql`case when ${sohbetMesajlari.metin} is not null then 1 else ${sohbetMesajlari.icerikSilindi} end`,
      })
      .where(
        and(
          or(isNotNull(sohbetMesajlari.metin), isNotNull(sohbetMesajlari.referral)),
          sql`${sohbetMesajlari.tarih} < ${simdi.getTime()} - ${saklamaGunu} * ${GUN_MS}`,
        ),
      )
      .returning({ id: sohbetMesajlari.id })
      .all().length;

    // 8) Gelen kutusu otomatik kapatma (ileti_ayarlari.otomatik_kapatma_gun; null = kapalı).
    const kapatilanSohbet = sessizSohbetleriKapat(simdi, tx);

    // 9) Çöp kutusu: COP_KUTUSU_GUN günden eski kayıtlar kalıcı silinir (sohbetler, medya satırları, notlar, olaylar;
    //    kampanya sayıları için iz kalır). RET / engelli kaydın adresleri engel listesinde kimliksiz kalır. Dosyaları
    //    günlük medya bakımı artakalan olarak siler.
    let kaliciSilinen = 0;
    const copSiniri = new Date(simdi.getTime() - COP_KUTUSU_GUN * GUN_MS);
    const copteki = tx
      .select({ id: leads.id, tenantId: leads.tenantId })
      .from(leads)
      .where(and(eq(leads.kaliciSilindi, false), lt(leads.silindiTarihi, copSiniri)))
      .all();
    const kiraciya = new Map<string, string[]>();
    for (const k of copteki) kiraciya.set(k.tenantId, [...(kiraciya.get(k.tenantId) ?? []), k.id]);
    for (const [tenantId, idler] of kiraciya) {
      const n = kayitlariKaliciSilTx(tx, tenantId, idler, "ret", simdi);
      kaliciSilinen += n.silinen;
      tx.insert(denetimKayitlari)
        .values({
          id: crypto.randomUUID(),
          tenantId,
          kullaniciId: null,
          kullaniciAdi: "Günlük bakım",
          olay: DENETIM_KAYIT_KALICI_SILME,
          deger: String(n.silinen),
          aciklama: `Çöp kutusunda ${COP_KUTUSU_GUN} günü dolan ${n.silinen} kayıt kalıcı silindi (${n.engeldeKalan} kaydın numarası engel listesinde kaldı).`,
          tarih: simdi,
        })
        .run();
    }

    // 10) Çöp kutusunda süresi dolan sohbetler (mesaj, dosya satırı, not). Dosya yolları çağırana döner.
    const sohbet = suresiDolanSohbetleriSil(simdi, tx);

    return {
      silinenKonum,
      temizlenenMerkez,
      silinenKayit,
      silinenDavet,
      kapatilanIceAktarma,
      silinenGelenKimlik,
      bosaltilanMesaj,
      kapatilanSohbet,
      kaliciSilinen,
      silinenSohbet: sohbet.adet,
      sohbetDosyalari: sohbet.dosyalar,
    };
  });
}

/**
 * Otomatik kapatma: ayarı açık (3 / 7 / 14 gün) her çalışma alanında, o kadar gündür hiç mesaj olmayan (gelen ya da
 * giden; hiç mesajı yoksa açılış anından sayılır) açık sohbetler kapanır. Çalışma alanı başına tek sürüm: açık gelen
 * kutuları canlı yenilemeyle görür. Müşteri yeniden yazınca sohbet kendiliğinden açılır. Kapanan sayısı döner.
 */
export function sessizSohbetleriKapat(simdi = new Date(), tx: Pick<typeof db, "select" | "update" | "insert"> = db): number {
  let toplam = 0;
  const alanlar = tx
    .select({ tenantId: iletiAyarlari.tenantId, gun: iletiAyarlari.otomatikKapatmaGun })
    .from(iletiAyarlari)
    .where(isNotNull(iletiAyarlari.otomatikKapatmaGun))
    .all();
  for (const a of alanlar) {
    if (!a.gun || a.gun < 1) continue;
    const sinir = simdi.getTime() - a.gun * GUN_MS;
    const idler = tx
      .select({ id: sohbetler.id })
      .from(sohbetler)
      .where(and(eq(sohbetler.tenantId, a.tenantId), eq(sohbetler.durum, "acik"), isNull(sohbetler.silindiTarihi), sql`coalesce(${sohbetler.sonMesajTarihi}, ${sohbetler.olusturmaTarihi}) < ${sinir}`))
      .all()
      .map((r) => r.id);
    if (!idler.length) continue;
    const surum = tx
      .insert(gelenKutusuSurumu)
      .values({ tenantId: a.tenantId, surum: 1 })
      .onConflictDoUpdate({ target: gelenKutusuSurumu.tenantId, set: { surum: sql`${gelenKutusuSurumu.surum} + 1` } })
      .returning({ surum: gelenKutusuSurumu.surum })
      .get().surum;
    for (let i = 0; i < idler.length; i += 500) {
      toplam += tx
        .update(sohbetler)
        .set({ durum: "kapali", surum })
        .where(and(eq(sohbetler.tenantId, a.tenantId), inArray(sohbetler.id, idler.slice(i, i + 500))))
        .returning({ id: sohbetler.id })
        .all().length;
    }
  }
  return toplam;
}
