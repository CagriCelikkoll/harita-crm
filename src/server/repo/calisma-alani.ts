import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { DENETIM_GECICI_SIFRE, DENETIM_ROL_DEGISIKLIGI } from "@/lib/denetim";
import { yakinZamandaYoneticiydi } from "@/lib/gecici-sifre";
import { ROL_ADLARI, type Rol } from "@/lib/sabitler";
import { db } from "../db";
import { account, denetimKayitlari, geciciSifreler, invitations, memberships, session, tenants, user } from "../db/schema";
import { type TenantContext, YetkiHatasi, yoneticiOlmali } from "./baglam";

export const DAVET_GECERLILIK_GUN = 7;

export function calismaAlaniGetir(ctx: TenantContext) {
  return db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).get() ?? null;
}

export function calismaAlaniGuncelle(ctx: TenantContext, alanlar: { ad?: string; veriSaklamaGun?: number | null }) {
  yoneticiOlmali(ctx);
  return db.update(tenants).set(alanlar).where(eq(tenants.id, ctx.tenantId)).returning().get() ?? null;
}

export function uyeleriListele(ctx: TenantContext) {
  return db
    .select({
      userId: memberships.userId,
      rol: memberships.rol,
      ad: user.name,
      eposta: user.email,
      yoneticiliktenDusme: memberships.yoneticiliktenDusme,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.tenantId, ctx.tenantId))
    .orderBy(asc(user.name))
    .all();
}

/** Üyeyi çalışma alanından çıkarır. Son yönetici çıkarılamaz. Üye bu kiracıda değilse false. */
export function uyeCikar(ctx: TenantContext, userId: string): boolean {
  yoneticiOlmali(ctx);
  return db.transaction((tx) => {
    const uye = tx
      .select({ rol: memberships.rol })
      .from(memberships)
      .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.userId, userId)))
      .get();
    if (!uye) return false;
    if (uye.rol === "yonetici") {
      const yoneticiSayisi =
        tx
          .select({ n: count() })
          .from(memberships)
          .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.rol, "yonetici")))
          .get()?.n ?? 0;
      if (yoneticiSayisi <= 1) throw new YetkiHatasi("Çalışma alanının son yöneticisi çıkarılamaz.");
    }
    tx.delete(memberships)
      .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.userId, userId)))
      .run();
    return true;
  });
}

export type RolDegisikligiSonucu = "tamam" | "bulunamadi" | "ayni";

/**
 * Yönetici, bu çalışma alanındaki birinin rolünü Yönetici ya da Üye yapar (kendisi dahil). Son yönetici üyeye
 * düşürülemez. Değişiklik denetim kaydına yazılır.
 */
function islemYapanYonetici(tx: Pick<typeof db, "select">, ctx: TenantContext) {
  const yapan = tx
    .select({ rol: memberships.rol })
    .from(memberships)
    .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.userId, ctx.userId)))
    .get();
  if (yapan?.rol !== "yonetici") throw new YetkiHatasi();
}

export function uyeRoluDegistir(ctx: TenantContext, userId: string, rol: Rol): RolDegisikligiSonucu {
  yoneticiOlmali(ctx);
  return db.transaction((tx) => {
    islemYapanYonetici(tx, ctx);
    const uye = tx
      .select({ rol: memberships.rol, ad: user.name })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.userId, userId)))
      .get();
    if (!uye) return "bulunamadi";
    if (uye.rol === rol) return "ayni";
    if (uye.rol === "yonetici" && rol === "uye") {
      const yoneticiSayisi =
        tx
          .select({ n: count() })
          .from(memberships)
          .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.rol, "yonetici")))
          .get()?.n ?? 0;
      if (yoneticiSayisi <= 1) throw new YetkiHatasi("Çalışma alanının son yöneticisi üye yapılamaz.");
    }
    tx.update(memberships)
      .set(uye.rol === "yonetici" && rol === "uye" ? { rol, yoneticiliktenDusme: new Date() } : { rol })
      .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.userId, userId)))
      .run();
    tx.insert(denetimKayitlari)
      .values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        kullaniciId: ctx.userId,
        kullaniciAdi: tx.select({ ad: user.name }).from(user).where(eq(user.id, ctx.userId)).get()?.ad ?? null,
        olay: DENETIM_ROL_DEGISIKLIGI,
        deger: userId,
        aciklama: `${uye.ad}: ${ROL_ADLARI[uye.rol]} → ${ROL_ADLARI[rol]}`,
        tarih: new Date(),
      })
      .run();
    return "tamam";
  });
}

export function davetOlustur(ctx: TenantContext, girdi: { eposta: string; rol: Rol }) {
  yoneticiOlmali(ctx);
  return db
    .insert(invitations)
    .values({
      id: crypto.randomUUID(),
      tenantId: ctx.tenantId,
      eposta: girdi.eposta.trim().toLowerCase(),
      rol: girdi.rol,
      token: randomBytes(32).toString("base64url"),
      davetEden: ctx.userId,
      sonGecerlilik: new Date(Date.now() + DAVET_GECERLILIK_GUN * 24 * 60 * 60 * 1000),
    })
    .returning()
    .get();
}

/** Bekleyen (kabul edilmemiş, süresi dolmamış) davetler. */
export function davetleriListele(ctx: TenantContext) {
  return db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.tenantId, ctx.tenantId),
        isNull(invitations.kabulTarihi),
        gt(invitations.sonGecerlilik, new Date()),
      ),
    )
    .orderBy(desc(invitations.olusturmaTarihi))
    .all();
}

export function davetIptal(ctx: TenantContext, id: string): boolean {
  yoneticiOlmali(ctx);
  return Boolean(
    db
      .delete(invitations)
      .where(and(eq(invitations.id, id), eq(invitations.tenantId, ctx.tenantId), isNull(invitations.kabulTarihi)))
      .returning({ id: invitations.id })
      .get(),
  );
}

export type GeciciSifreSonucu = "tamam" | "bulunamadi" | "kendisi" | "yonetici" | "yakin-yonetici" | "baska-alan" | "hesap-yok";

/**
 * Yönetici, bu çalışma alanındaki başka bir kullanıcıya geçici şifre tanımlar (şifre özeti çağırandan; e-posta altyapısı
 * yok). Kullanıcının tüm oturumları kapanır; ilk girişte yeni şifre belirlemesi istenir (gecici_sifreler).
 * Başka bir çalışma alanına da üye olan kullanıcının şifresi değiştirilemez: bir alanın yöneticisi başka alandaki
 * hesabı ele geçiremesin. Başka bir yöneticinin şifresi de değiştirilemez: eşit yetkili yönetici geçici şifreyle
 * diğerinin hesabına girip kendi seçtiği şifreyi koyamasın. Son 30 günde yöneticilikten düşürülen kişiye de verilemez;
 * şifresi yalnızca sunucu komutuyla sıfırlanır. Kendi şifresi için Ayarlar'daki şifre değiştirme kullanılır.
 */
export function uyeyeGeciciSifreTanimla(ctx: TenantContext, userId: string, sifreOzeti: string, simdi = new Date()): GeciciSifreSonucu {
  yoneticiOlmali(ctx);
  if (userId === ctx.userId) return "kendisi";
  return db.transaction((tx) => {
    islemYapanYonetici(tx, ctx);
    const uye = tx
      .select({ ad: user.name, rol: memberships.rol, yoneticiliktenDusme: memberships.yoneticiliktenDusme })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.tenantId, ctx.tenantId), eq(memberships.userId, userId)))
      .get();
    if (!uye) return "bulunamadi";
    if (uye.rol === "yonetici") return "yonetici";
    if (yakinZamandaYoneticiydi(uye.yoneticiliktenDusme, simdi)) return "yakin-yonetici";
    const baskaAlan = tx
      .select({ n: count() })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), ne(memberships.tenantId, ctx.tenantId)))
      .get();
    if (baskaAlan?.n) return "baska-alan";
    const guncellenen = tx
      .update(account)
      .set({ password: sifreOzeti, updatedAt: simdi })
      .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
      .returning({ id: account.id })
      .all().length;
    if (!guncellenen) return "hesap-yok";
    tx.delete(session).where(eq(session.userId, userId)).run();
    tx.insert(geciciSifreler)
      .values({ userId, tanimlayan: ctx.userId, tenantId: ctx.tenantId, tarih: simdi })
      .onConflictDoUpdate({ target: geciciSifreler.userId, set: { tanimlayan: ctx.userId, tenantId: ctx.tenantId, tarih: simdi } })
      .run();
    tx.insert(denetimKayitlari)
      .values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        kullaniciId: ctx.userId,
        kullaniciAdi: tx.select({ ad: user.name }).from(user).where(eq(user.id, ctx.userId)).get()?.ad ?? null,
        olay: DENETIM_GECICI_SIFRE,
        deger: userId,
        aciklama: `${uye.ad} için geçici şifre tanımlandı; oturumları kapatıldı.`,
        tarih: simdi,
      })
      .run();
    return "tamam";
  });
}
