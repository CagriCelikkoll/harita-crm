// Kayıtlar > Dışa aktar (yalnızca yönetici). Yalnızca bu çalışma alanının, çöpte olmayan ve kalıcı silinmemiş kayıtları;
// yalnızca kullanıcının kendi verisi ve place_id (Places içeriği zaten saklanmaz; lib/kayit-disa-aktarma.ts).
// Her dışa aktarma, satırlar okunduğu işlemde denetim kaydına yazılır (kim, ne zaman, hangi dosya, kaç satır).
//
// RET: kaydın ileti izni RET ya da WhatsApp izni RET (npm run istatistik "RET veren" ile aynı tanım).
// Mesaj sayısı ve son mesaj tarihi: kaydın çöpte olmayan sohbetlerindeki gelen + giden mesajlar.
import { eq, sql } from "drizzle-orm";
import { DENETIM_KAYIT_DISA_AKTARMA } from "@/lib/denetim";
import type { DisaAktarmaSatiri, DisaAktarmaTuru } from "@/lib/kayit-disa-aktarma";
import type { KayitDurumu } from "@/lib/sabitler";
import { db } from "../db";
import { denetimKayitlari, user } from "../db/schema";
import { yoneticiOlmali, type TenantContext } from "./baglam";

type HamSatir = {
  isletme_adi: string | null;
  ek_telefon: string | null;
  durum: KayitDurumu;
  ret: number;
  etiketler: string | null;
  notlar: string | null;
  mesaj_sayisi: number;
  son_mesaj: number | null;
  olusturma_tarihi: number;
  place_id: string | null;
};

export function kayitlariDisaAktar(ctx: TenantContext, tur: DisaAktarmaTuru, simdi = new Date()): DisaAktarmaSatiri[] {
  yoneticiOlmali(ctx);
  return db.transaction((tx) => {
    const ham = tx.all<HamSatir>(sql`
      select l.isletme_adi, l.ek_telefon, l.durum,
        (l.ileti_izni = 'ret' or coalesce(w.izin = 'ret', 0)) ret,
        l.etiketler, l.notlar,
        coalesce(m.n, 0) mesaj_sayisi, m.son son_mesaj,
        l.olusturma_tarihi, l.place_id
      from leads l
      left join whatsapp_kisileri w on w.tenant_id = l.tenant_id and w.lead_id = l.id
      left join (
        select s.lead_id, count(*) n, max(sm.tarih) son
        from sohbet_mesajlari sm
        join sohbetler s on s.tenant_id = sm.tenant_id and s.id = sm.sohbet_id
        where sm.tenant_id = ${ctx.tenantId} and s.silindi_tarihi is null
        group by s.lead_id
      ) m on m.lead_id = l.id
      where l.tenant_id = ${ctx.tenantId} and l.silindi_tarihi is null and l.kalici_silindi = 0
        ${tur === "ret" ? sql`and (l.ileti_izni = 'ret' or coalesce(w.izin = 'ret', 0))` : sql``}
      order by l.olusturma_tarihi desc, l.id`);
    const satirlar = ham.map(
      (r): DisaAktarmaSatiri => ({
        isletmeAdi: r.isletme_adi,
        ekTelefon: r.ek_telefon,
        durum: r.durum,
        ret: Boolean(r.ret),
        etiketler: r.etiketler ? (JSON.parse(r.etiketler) as string[]) : [],
        notlar: r.notlar,
        mesajSayisi: r.mesaj_sayisi,
        sonMesajTarihi: r.son_mesaj === null ? null : new Date(r.son_mesaj),
        olusturmaTarihi: new Date(r.olusturma_tarihi),
        placeId: r.place_id,
      }),
    );
    tx.insert(denetimKayitlari)
      .values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        kullaniciId: ctx.userId || null,
        kullaniciAdi: tx.select({ ad: user.name }).from(user).where(eq(user.id, ctx.userId)).get()?.ad ?? null,
        olay: DENETIM_KAYIT_DISA_AKTARMA,
        deger: tur,
        aciklama: `${tur === "ret" ? "Yalnızca RET olanlar" : "Tüm kayıtlar"} CSV olarak dışa aktarıldı (${satirlar.length} kayıt)`,
        tarih: simdi,
      })
      .run();
    return satirlar;
  });
}
