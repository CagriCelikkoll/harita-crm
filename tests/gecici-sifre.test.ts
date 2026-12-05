// Yöneticinin üyeye geçici şifre tanımlaması (C2): eski şifre geçersizleşir, oturumlar kapanır, ilk girişte yeni şifre
// istenir (gecici_sifreler); kullanıcı kendi şifresini değiştirince işaret kalkar. Başka alana da üye olan kullanıcı ve
// yöneticinin kendisi hariç; üye bu işlemi yapamaz.
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { denetimKayitlari, memberships, session, user } from "@/server/db/schema";
import { _baglamDamgala, YetkiHatasi } from "@/server/repo/baglam";
import { uyeyeGeciciSifreTanimla } from "@/server/repo/calisma-alani";
import { calismaAlaniKur, geciciSifreyiKaldir, sifreDegistirmeli } from "@/server/repo/sistem/uyelik";
import { DENETIM_GECICI_SIFRE } from "@/lib/denetim";
import { kiraciOlustur } from "./yardimci/fabrika";

const ESKI = "eski-sifre-12345";
const GECICI = "gecici-sifre-678";

async function hesapAc(email: string) {
  await auth.api.signUpEmail({ body: { email, password: ESKI, name: email.split("@")[0] }, headers: new Headers() });
  return db.select().from(user).where(eq(user.email, email)).get()!.id;
}
const girisYap = (email: string, password: string) => auth.api.signInEmail({ body: { email, password }, headers: new Headers() });
const oturumSayisi = (userId: string) => db.select().from(session).where(eq(session.userId, userId)).all().length;

describe("geçici şifre", { timeout: 60_000 }, () => {
  it("yönetici tanımlar: eski şifre geçmez, oturumlar kapanır, işaret konur ve denetime yazılır", async () => {
    const { ctx } = kiraciOlustur("GeciciAlan");
    const uyeId = await hesapAc("gecici-uye@ornek.test");
    db.insert(memberships).values({ userId: uyeId, tenantId: ctx.tenantId, rol: "uye" }).run();
    await girisYap("gecici-uye@ornek.test", ESKI);
    expect(oturumSayisi(uyeId)).toBeGreaterThan(0);

    expect(uyeyeGeciciSifreTanimla(ctx, uyeId, await hashPassword(GECICI))).toBe("tamam");
    expect(oturumSayisi(uyeId)).toBe(0);
    expect(sifreDegistirmeli(uyeId)).toBe(true);
    await expect(girisYap("gecici-uye@ornek.test", ESKI)).rejects.toBeTruthy();
    expect((await girisYap("gecici-uye@ornek.test", GECICI)).user.id).toBe(uyeId);
    const denetim = db
      .select()
      .from(denetimKayitlari)
      .where(and(eq(denetimKayitlari.tenantId, ctx.tenantId), eq(denetimKayitlari.olay, DENETIM_GECICI_SIFRE)))
      .all();
    expect(denetim).toHaveLength(1);
    expect(denetim[0].aciklama).not.toContain(GECICI);

    // Kullanıcı kendi şifresini değiştirir (Better Auth changePassword; eylem sonrasında işareti kaldırır).
    const yanit = await auth.api.signInEmail({ body: { email: "gecici-uye@ornek.test", password: GECICI }, asResponse: true });
    const cerez = yanit.headers.get("set-cookie")!.split(";")[0];
    await auth.api.changePassword({
      body: { currentPassword: GECICI, newPassword: "yepyeni-sifre-999", revokeOtherSessions: true },
      headers: new Headers({ cookie: cerez }),
    });
    geciciSifreyiKaldir(uyeId);
    expect(sifreDegistirmeli(uyeId)).toBe(false);
    await expect(girisYap("gecici-uye@ornek.test", "yepyeni-sifre-999")).resolves.toBeTruthy();
  });

  it("üye yapamaz; yönetici kendine ve başka alana da üye olana tanımlayamaz; başka alanın üyesi bulunamaz", async () => {
    const { ctx } = kiraciOlustur("GeciciYetki");
    const ikiAlanli = await hesapAc("iki-alanli@ornek.test");
    db.insert(memberships).values({ userId: ikiAlanli, tenantId: ctx.tenantId, rol: "uye" }).run();
    calismaAlaniKur(ikiAlanli, "Kendi Alanı");
    const yabanci = kiraciOlustur("GeciciYabanci");

    const ozet = await hashPassword(GECICI);
    const uye = _baglamDamgala({ tenantId: ctx.tenantId, userId: ikiAlanli, rol: "uye" });
    expect(() => uyeyeGeciciSifreTanimla(uye, ctx.userId, ozet)).toThrow(YetkiHatasi);
    expect(uyeyeGeciciSifreTanimla(ctx, ctx.userId, ozet)).toBe("kendisi");
    expect(uyeyeGeciciSifreTanimla(ctx, ikiAlanli, ozet)).toBe("baska-alan");
    expect(uyeyeGeciciSifreTanimla(ctx, yabanci.kullanici.id, ozet)).toBe("bulunamadi");
    expect(sifreDegistirmeli(ikiAlanli)).toBe(false);
    await expect(girisYap("iki-alanli@ornek.test", ESKI)).resolves.toBeTruthy();
  });

  it("başka bir yöneticiye tanımlanamaz: şifre, oturumlar ve işaret değişmez, denetime yazılmaz (B-1)", async () => {
    const { ctx } = kiraciOlustur("GeciciYonetici");
    const ikinciYonetici = await hesapAc("ikinci-yonetici@ornek.test");
    db.insert(memberships).values({ userId: ikinciYonetici, tenantId: ctx.tenantId, rol: "yonetici" }).run();
    await girisYap("ikinci-yonetici@ornek.test", ESKI);
    const oturumlar = oturumSayisi(ikinciYonetici);

    expect(uyeyeGeciciSifreTanimla(ctx, ikinciYonetici, await hashPassword(GECICI))).toBe("yonetici");
    expect(oturumSayisi(ikinciYonetici)).toBe(oturumlar);
    expect(sifreDegistirmeli(ikinciYonetici)).toBe(false);
    await expect(girisYap("ikinci-yonetici@ornek.test", ESKI)).resolves.toBeTruthy();
    await expect(girisYap("ikinci-yonetici@ornek.test", GECICI)).rejects.toBeTruthy();
    const denetim = db
      .select()
      .from(denetimKayitlari)
      .where(and(eq(denetimKayitlari.tenantId, ctx.tenantId), eq(denetimKayitlari.olay, DENETIM_GECICI_SIFRE)))
      .all();
    expect(denetim).toHaveLength(0);
  });
});
