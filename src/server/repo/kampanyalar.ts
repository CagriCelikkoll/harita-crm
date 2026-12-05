// Kampanyalar ve kuyruğa ekleme. Alıcı kuralları çağıran serviste (servisler/kampanya.ts) uygulanır;
// burada yalnızca bu kiracının kayıtları kuyruğa yazılır.
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import {
  KAMPANYA_AZAMI_ALICI,
  TESLIM_SUZGECLERI,
  teslimSuzgeciMi,
  type AliciSuzgeci,
  type HaricNedeni,
  type MesajDurumu,
} from "@/lib/mesajlasma";
import { DENETIM_KAMPANYA_KALITE_ONAYI } from "@/lib/denetim";
import { SAYFA_BOYUTU } from "@/lib/sabitler";
import { sayfaSayisiHesapla, sayfaSinirla } from "@/lib/sayfalama";
import { ayAnahtari, istanbulAni } from "@/lib/zaman";
import { db } from "../db";
import { denetimKayitlari, kampanyalar, leads, messageQueue, user, type Kampanya, type KampanyaFiltresi, type Kayit } from "../db/schema";
import { yoneticiOlmali, type TenantContext } from "./baglam";

export type { Kampanya, KampanyaFiltresi };

export type KampanyaAdayi = Pick<
  Kayit,
  "id" | "placeId" | "durum" | "iletiIzni" | "aliciTuru" | "eposta" | "ekTelefon" | "isletmeAdi" | "yetkiliAdi" | "telefonE164" | "inceleme"
>;

function adayKosulu(ctx: TenantContext, f: KampanyaFiltresi): SQL {
  const kosullar: SQL[] = [eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi)];
  if (f.durum) kosullar.push(eq(leads.durum, f.durum));
  if (f.aliciTuru) kosullar.push(eq(leads.aliciTuru, f.aliciTuru));
  if (f.etiket) {
    kosullar.push(sql`exists (select 1 from json_each(${leads.etiketler}) where json_each.value = ${f.etiket})`);
  }
  return and(...kosullar)!;
}

const ADAY_ALANLARI = {
  id: leads.id,
  placeId: leads.placeId,
  durum: leads.durum,
  iletiIzni: leads.iletiIzni,
  aliciTuru: leads.aliciTuru,
  eposta: leads.eposta,
  ekTelefon: leads.ekTelefon,
  isletmeAdi: leads.isletmeAdi,
  yetkiliAdi: leads.yetkiliAdi,
  telefonE164: leads.telefonE164,
  inceleme: leads.inceleme,
};

/** Tek alıcılı kampanyanın adayı: bu kiracının kaydı (yoksa null). */
export function kampanyaAdayiGetir(ctx: TenantContext, leadId: string): KampanyaAdayi | null {
  return (
    db
      .select(ADAY_ALANLARI)
      .from(leads)
      .where(and(eq(leads.tenantId, ctx.tenantId), eq(leads.id, leadId), isNull(leads.silindiTarihi)))
      .get() ?? null
  );
}

/** Filtreye uyan kayıtlar (en fazla KAMPANYA_AZAMI_ALICI + 1: fazlası "çok fazla alıcı" demektir). */
export function kampanyaAdaylari(ctx: TenantContext, f: KampanyaFiltresi): KampanyaAdayi[] {
  return db
    .select({
      id: leads.id,
      placeId: leads.placeId,
      durum: leads.durum,
      iletiIzni: leads.iletiIzni,
      aliciTuru: leads.aliciTuru,
      eposta: leads.eposta,
      ekTelefon: leads.ekTelefon,
      isletmeAdi: leads.isletmeAdi,
      yetkiliAdi: leads.yetkiliAdi,
      telefonE164: leads.telefonE164,
      inceleme: leads.inceleme,
    })
    .from(leads)
    .where(adayKosulu(ctx, f))
    .orderBy(leads.olusturmaTarihi, leads.id)
    .limit(KAMPANYA_AZAMI_ALICI + 1)
    .all();
}

export type YeniKampanya = Pick<Kampanya, "kanal" | "ad" | "konu" | "sablon" | "bosIsimHitabi" | "filtre" | "sandbox"> & {
  planlananTarih: Date | null;
  /** Yalnızca WhatsApp (Cloud API). */
  sablonId?: string | null;
  degiskenEslem?: Kampanya["degiskenEslem"];
  /** Yalnızca WhatsApp: gönderen numara (bu çalışma alanının bağlantısı; servis denetler). */
  baglantiId?: string | null;
  /** Yalnızca görselli WhatsApp şablonu: kampanya görseli (bu çalışma alanının; servis denetler). */
  gorselMedyaId?: string | null;
  /** Tek alıcılı kampanya (gelen kutusu "Şablon gönder"; listede "Tekil"). */
  tekil?: boolean;
  /** Düşük (RED) ya da 100 üstü orta (YELLOW) kalite onayı. Tekil gönderimde verilmez. */
  kaliteOnayi?: { kalite: "RED" | "YELLOW"; alici: number } | null;
};
export type KuyrukGirdisi = { leadId: string; haric?: HaricNedeni };

type Yazici = Pick<typeof db, "select" | "insert">;

function kullaniciAdi(tx: Yazici, userId: string): string {
  return tx.select({ ad: user.name }).from(user).where(eq(user.id, userId)).get()?.ad ?? "yönetici";
}

/** Kalite onayı: kim, kampanya, alıcı sayısı, o anki kalite. */
function kaliteDenetimiYaz(
  tx: Yazici,
  ctx: TenantContext,
  simdi: Date,
  g: { kampanyaId: string; kalite: string; alici: number; islem: "baslat" | "devam"; ad: string | null },
) {
  tx.insert(denetimKayitlari)
    .values({
      id: crypto.randomUUID(),
      tenantId: ctx.tenantId,
      kullaniciId: ctx.userId || null,
      kullaniciAdi: g.ad,
      olay: DENETIM_KAMPANYA_KALITE_ONAYI,
      deger: g.kalite,
      aciklama: `islem=${g.islem}; kampanya=${g.kampanyaId}; alici=${g.alici}; kalite=${g.kalite}`,
      tarih: simdi,
    })
    .run();
}

/** Kampanyayı ve kuyruk satırlarını tek işlemde yazar. Başka kiracının kayıtları sessizce atlanır. Kalite onayı varsa denetim kaydı aynı işlemde yazılır. */
export function kampanyaOlustur(ctx: TenantContext, k: YeniKampanya, alicilar: KuyrukGirdisi[], simdi = new Date()): Kampanya {
  const { kaliteOnayi, ...alanlar } = k;
  return db.transaction((tx) => {
    const zamanlandi = k.planlananTarih !== null && k.planlananTarih > simdi;
    const onaylayan = kaliteOnayi ? kullaniciAdi(tx, ctx.userId) : null;
    const kampanya = tx
      .insert(kampanyalar)
      .values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        olusturan: ctx.userId,
        ...alanlar,
        kaliteOnayKalite: kaliteOnayi?.kalite ?? null,
        kaliteOnayIslemi: kaliteOnayi ? "baslat" : null,
        kaliteOnaylayanAdi: onaylayan,
        kaliteOnayTarihi: kaliteOnayi ? simdi : null,
        kaliteOnayAlici: kaliteOnayi?.alici ?? null,
        durum: zamanlandi ? "zamanlandi" : "calisiyor",
        planlananTarih: k.planlananTarih,
        baslamaTarihi: zamanlandi ? null : simdi,
        olusturmaTarihi: simdi,
      })
      .returning()
      .get();
    if (kaliteOnayi) {
      kaliteDenetimiYaz(tx, ctx, simdi, {
        kampanyaId: kampanya.id,
        kalite: kaliteOnayi.kalite,
        alici: kaliteOnayi.alici,
        islem: "baslat",
        ad: onaylayan,
      });
    }
    for (let i = 0; i < alicilar.length; i += 200) {
      const parca = alicilar.slice(i, i + 200);
      const gecerli = new Set(
        tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.tenantId, ctx.tenantId), isNull(leads.silindiTarihi), inArray(leads.id, parca.map((a) => a.leadId))))
          .all()
          .map((s) => s.id),
      );
      const satirlar = parca
        .filter((a) => gecerli.has(a.leadId))
        .map((a) => ({
          id: crypto.randomUUID(),
          tenantId: ctx.tenantId,
          kampanyaId: kampanya.id,
          leadId: a.leadId,
          kanal: k.kanal,
          durum: (a.haric ? "haric" : "kuyrukta") as MesajDurumu,
          neden: a.haric ?? null,
        }));
      if (satirlar.length) tx.insert(messageQueue).values(satirlar).onConflictDoNothing().run();
    }
    return kampanya;
  });
}

type Sayilar = Record<MesajDurumu, number>;
const bosSayilar = (): Sayilar => ({ kuyrukta: 0, gonderiliyor: 0, gonderildi: 0, basarisiz: 0, haric: 0, iptal: 0 });

function sayilariGetir(ctx: TenantContext, kampanyaIdleri: string[]): Map<string, Sayilar> {
  const sonuc = new Map<string, Sayilar>();
  if (!kampanyaIdleri.length) return sonuc;
  const satirlar = db
    .select({ kampanyaId: messageQueue.kampanyaId, durum: messageQueue.durum, n: count() })
    .from(messageQueue)
    .where(and(eq(messageQueue.tenantId, ctx.tenantId), inArray(messageQueue.kampanyaId, kampanyaIdleri)))
    .groupBy(messageQueue.kampanyaId, messageQueue.durum)
    .all();
  for (const s of satirlar) {
    const say = sonuc.get(s.kampanyaId) ?? bosSayilar();
    say[s.durum] = s.n;
    sonuc.set(s.kampanyaId, say);
  }
  return sonuc;
}

export function kampanyalariListele(ctx: TenantContext, limit = 50) {
  const liste = db
    .select()
    .from(kampanyalar)
    .where(eq(kampanyalar.tenantId, ctx.tenantId))
    .orderBy(desc(kampanyalar.olusturmaTarihi))
    .limit(limit)
    .all();
  const sayilar = sayilariGetir(ctx, liste.map((k) => k.id));
  return liste.map((k) => ({ ...k, sayilar: sayilar.get(k.id) ?? bosSayilar() }));
}

/** Kampanyalar ekranı: sayfalı liste (yeniden eskiye, sayfa başına SAYFA_BOYUTU); aralık dışı sayfa en yakına çekilir. */
export function kampanyaSayfasi(ctx: TenantContext, f: { sayfa?: number } = {}) {
  const kosul = eq(kampanyalar.tenantId, ctx.tenantId);
  const toplam = db.select({ n: count() }).from(kampanyalar).where(kosul).get()?.n ?? 0;
  const sayfaSayisi = sayfaSayisiHesapla(toplam, SAYFA_BOYUTU);
  const sayfa = sayfaSinirla(f.sayfa ?? 1, sayfaSayisi);
  const liste = db
    .select()
    .from(kampanyalar)
    .where(kosul)
    .orderBy(desc(kampanyalar.olusturmaTarihi), desc(kampanyalar.id))
    .limit(SAYFA_BOYUTU)
    .offset((sayfa - 1) * SAYFA_BOYUTU)
    .all();
  const sayilar = sayilariGetir(ctx, liste.map((k) => k.id));
  return {
    kampanyalar: liste.map((k) => ({ ...k, sayilar: sayilar.get(k.id) ?? bosSayilar() })),
    toplam,
    sayfa,
    sayfaSayisi,
    boyut: SAYFA_BOYUTU,
  };
}

/** Kullanıcının bu andan sonra oluşturduğu tekil (gelen kutusu "Şablon gönder") kampanya sayısı: günlük sınır için. */
export function tekilKampanyaSayisi(ctx: TenantContext, sonra: Date): number {
  return (
    db
      .select({ n: count() })
      .from(kampanyalar)
      .where(
        and(
          eq(kampanyalar.tenantId, ctx.tenantId),
          eq(kampanyalar.olusturan, ctx.userId),
          eq(kampanyalar.tekil, true),
          gte(kampanyalar.olusturmaTarihi, sonra),
        ),
      )
      .get()?.n ?? 0
  );
}

/** Panel: bu ay (İstanbul takvimi) gönderilen kampanya mesajı sayısı (tüm kanallar). */
export function buAyGonderilenMesaj(ctx: TenantContext, simdi = new Date()): number {
  const ayBasi = istanbulAni(`${ayAnahtari(simdi)}-01`);
  return (
    db
      .select({ n: count() })
      .from(messageQueue)
      .where(
        and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.durum, "gonderildi"), gte(messageQueue.gonderimTarihi, ayBasi)),
      )
      .get()?.n ?? 0
  );
}

export function kampanyaGetir(ctx: TenantContext, id: string) {
  const kampanya = db
    .select()
    .from(kampanyalar)
    .where(and(eq(kampanyalar.id, id), eq(kampanyalar.tenantId, ctx.tenantId)))
    .get();
  if (!kampanya) return null;
  const nedenler = db
    .select({ durum: messageQueue.durum, neden: messageQueue.neden, n: count() })
    .from(messageQueue)
    .where(and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.kampanyaId, id)))
    .groupBy(messageQueue.durum, messageQueue.neden)
    .all();
  // WhatsApp: Meta teslim bildirimleri (webhook) ve ücretlendirilen iletiler (kategori bazında).
  const teslim =
    kampanya.kanal === "whatsapp_api"
      ? db
          .select({ durum: messageQueue.teslimDurumu, kod: messageQueue.teslimHataKodu, n: count() })
          .from(messageQueue)
          .where(and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.kampanyaId, id), isNotNull(messageQueue.teslimDurumu)))
          .groupBy(messageQueue.teslimDurumu, messageQueue.teslimHataKodu)
          .all()
      : [];
  const ucretli =
    kampanya.kanal === "whatsapp_api"
      ? db
          .select({ kategori: messageQueue.ucretKategorisi, n: count() })
          .from(messageQueue)
          .where(and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.kampanyaId, id), eq(messageQueue.ucretli, true)))
          .groupBy(messageQueue.ucretKategorisi)
          .all()
      : [];
  return { ...kampanya, sayilar: sayilariGetir(ctx, [id]).get(id) ?? bosSayilar(), nedenler, teslim, ucretli };
}

/** Alıcı listesinin durum sırası (kampanyaMesajlari). */
const ALICI_DURUM_SIRASI = sql`case ${messageQueue.durum}
  when 'gonderildi' then 0 when 'basarisiz' then 1 when 'gonderiliyor' then 2 when 'kuyrukta' then 3
  when 'iptal' then 4 when 'haric' then 5 else 6 end`;

/**
 * Kampanyanın alıcı bazında durumu (sayfalı) ve WhatsApp'ta mesajın Meta'dan gelen son teslim durumu (+ hata kodu).
 * Süzgeç mesaj durumu ya da teslim durumu olabilir (lib/mesajlasma ALICI_SUZGECLERI). Alıcı adresi gösterilmez; kaydın
 * kullanıcı verisi gösterilir.
 */
export function kampanyaMesajlari(ctx: TenantContext, id: string, f: { sayfa?: number; durum?: AliciSuzgeci } = {}) {
  const kosul = and(
    eq(messageQueue.tenantId, ctx.tenantId),
    eq(messageQueue.kampanyaId, id),
    teslimSuzgeciMi(f.durum)
      ? eq(messageQueue.teslimDurumu, TESLIM_SUZGECLERI[f.durum])
      : f.durum
        ? eq(messageQueue.durum, f.durum)
        : undefined,
  );
  const toplam = db.select({ n: count() }).from(messageQueue).where(kosul).get()?.n ?? 0;
  const sayfaSayisi = sayfaSayisiHesapla(toplam, SAYFA_BOYUTU);
  const sayfa = sayfaSinirla(f.sayfa ?? 1, sayfaSayisi);
  const mesajlar = db
    .select({
      id: messageQueue.id,
      leadId: messageQueue.leadId,
      isletmeAdi: leads.isletmeAdi,
      yetkiliAdi: leads.yetkiliAdi,
      kaynak: leads.kaynak,
      durum: messageQueue.durum,
      neden: messageQueue.neden,
      hata: messageQueue.hata,
      denemeSayisi: messageQueue.denemeSayisi,
      sonrakiDeneme: messageQueue.sonrakiDeneme,
      gonderimTarihi: messageQueue.gonderimTarihi,
      sandboxIcerik: messageQueue.sandboxIcerik,
      teslimDurumu: messageQueue.teslimDurumu,
      teslimHataKodu: messageQueue.teslimHataKodu,
      saglayiciKimligi: messageQueue.saglayiciKimligi,
    })
    .from(messageQueue)
    .innerJoin(leads, and(eq(leads.id, messageQueue.leadId), eq(leads.tenantId, messageQueue.tenantId)))
    .where(kosul)
    // Varsayılan sıra: önce gönderilenler, sonra başarısız, gönderimde ve bekleyenler; iptal ve hariçler sonda.
    // Aynı durumdakiler eklenme sırasıyla (rowid; eşit zamanlı satırlarda da kararlı, sayfalar arasında tekrar yok).
    .orderBy(ALICI_DURUM_SIRASI, messageQueue.olusturmaTarihi, sql`message_queue.rowid`)
    .limit(SAYFA_BOYUTU)
    .offset((sayfa - 1) * SAYFA_BOYUTU)
    .all();
  return { mesajlar, toplam, sayfa, sayfaSayisi, boyut: SAYFA_BOYUTU };
}

/** Bekleyen mesajlar iptal edilir; gönderilmiş olanlar etkilenmez. Tamamlanmış kampanya iptal edilemez. */
export function kampanyaIptal(ctx: TenantContext, id: string): boolean {
  return db.transaction((tx) => {
    const k = tx
      .update(kampanyalar)
      .set({ durum: "iptal", tamamlanmaTarihi: new Date() })
      .where(
        and(
          eq(kampanyalar.id, id),
          eq(kampanyalar.tenantId, ctx.tenantId),
          inArray(kampanyalar.durum, ["zamanlandi", "calisiyor", "duraklatildi"]),
        ),
      )
      .returning({ id: kampanyalar.id })
      .get();
    if (!k) return false;
    tx.update(messageQueue)
      .set({ durum: "iptal", neden: "iptal" })
      .where(and(eq(messageQueue.tenantId, ctx.tenantId), eq(messageQueue.kampanyaId, id), eq(messageQueue.durum, "kuyrukta")))
      .run();
    return true;
  });
}

/**
 * Sistem duraklatması (WhatsApp): çalışan WhatsApp kampanyalarını durdurur — kampanyaId verilirse yalnızca onu,
 * verilmezse çalışma alanının tümünü (ör. numaranın kalitesi düştü). Bekleyen mesajlar kuyrukta kalır.
 */
/**
 * Çalışan WhatsApp kampanyalarını duraklatır. kapsam: tek kampanya, ya da bu numaralardan gönderen bütün kampanyalar
 * (Meta hesap kilidi: aynı WABA'daki numaralar; kalite kırmızı: yalnızca o numara). Diğer numaraların kampanyaları
 * sürer.
 */
export function whatsappKampanyalariniDuraklat(
  ctx: TenantContext,
  neden: string,
  kapsam: { kampanyaId: string } | { baglantiIdler: string[] },
): number {
  const hedef = "kampanyaId" in kapsam ? eq(kampanyalar.id, kapsam.kampanyaId) : kapsam.baglantiIdler.length ? inArray(kampanyalar.baglantiId, kapsam.baglantiIdler) : null;
  if (!hedef) return 0;
  // Kalite kuralı yalnızca toplu kampanyada (lib/kalite-onay kaliteKuraliGecerli). Tekil yönlendirme ve onaylı kampanya durmaz.
  // Diğer nedenler (şablon, hesap kilidi) tekil kampanyayı da durdurur.
  const kaliteMuaf =
    neden === "kalite_dusuk"
      ? and(eq(kampanyalar.tekil, false), or(isNull(kampanyalar.kaliteOnayKalite), ne(kampanyalar.kaliteOnayKalite, "RED")))
      : undefined;
  return db
    .update(kampanyalar)
    .set({ durum: "duraklatildi", duraklatmaNedeni: neden })
    .where(and(eq(kampanyalar.tenantId, ctx.tenantId), eq(kampanyalar.kanal, "whatsapp_api"), eq(kampanyalar.durum, "calisiyor"), hedef, kaliteMuaf))
    .returning({ id: kampanyalar.id })
    .all().length;
}

/**
 * Bu numarada, pencerede (genelde son 24 saat) düşük kalite onayı almış toplu kampanya sayısı. Başlatma ve devam
 * ettirme aynı sayacı kullanır. Başka kiracının kampanyaları ve tekil gönderimler sayılmaz. haricId: kendi onayı
 * devam ettirmeyi kilitlemesin.
 */
export function redKaliteOnaySayisi(ctx: TenantContext, baglantiId: string, baslangic: Date, haricId?: string): number {
  return (
    db
      .select({ n: count() })
      .from(kampanyalar)
      .where(
        and(
          eq(kampanyalar.tenantId, ctx.tenantId),
          eq(kampanyalar.baglantiId, baglantiId),
          eq(kampanyalar.kaliteOnayKalite, "RED"),
          gte(kampanyalar.kaliteOnayTarihi, baslangic),
          eq(kampanyalar.tekil, false),
          haricId ? ne(kampanyalar.id, haricId) : undefined,
        ),
      )
      .get()?.n ?? 0
  );
}

/**
 * Duraklatılmış kampanyayı devam ettirir (yalnızca yönetici). Kalite koşullarını çağıran servis denetler.
 * redOnay verilirse düşük kalite onayı kampanyaya ve denetim kaydına yazılır (başlatma notu varsa korunur).
 */
export function kampanyaDevamEttir(ctx: TenantContext, id: string, redOnay?: { alici: number; simdi: Date }): boolean {
  yoneticiOlmali(ctx);
  return db.transaction((tx) => {
    const mevcut = tx
      .select()
      .from(kampanyalar)
      .where(and(eq(kampanyalar.id, id), eq(kampanyalar.tenantId, ctx.tenantId), eq(kampanyalar.durum, "duraklatildi")))
      .get();
    if (!mevcut) return false;
    const ad = redOnay ? kullaniciAdi(tx, ctx.userId) : null;
    const notuKorur = Boolean(redOnay && mevcut.kaliteOnayKalite === "RED" && mevcut.kaliteOnayIslemi === "baslat" && mevcut.kaliteOnaylayanAdi);
    tx.update(kampanyalar)
      .set({
        durum: "calisiyor",
        duraklatmaNedeni: null,
        ...(redOnay
          ? {
              kaliteOnayKalite: "RED" as const,
              kaliteOnayIslemi: notuKorur ? mevcut.kaliteOnayIslemi : "devam",
              kaliteOnaylayanAdi: notuKorur ? mevcut.kaliteOnaylayanAdi : ad,
              kaliteOnayTarihi: notuKorur ? mevcut.kaliteOnayTarihi : redOnay.simdi,
              kaliteOnayAlici: notuKorur ? mevcut.kaliteOnayAlici : redOnay.alici,
            }
          : {}),
      })
      .where(and(eq(kampanyalar.id, id), eq(kampanyalar.tenantId, ctx.tenantId), eq(kampanyalar.durum, "duraklatildi")))
      .run();
    if (redOnay) {
      kaliteDenetimiYaz(tx, ctx, redOnay.simdi, { kampanyaId: id, kalite: "RED", alici: redOnay.alici, islem: "devam", ad });
    }
    return true;
  });
}
