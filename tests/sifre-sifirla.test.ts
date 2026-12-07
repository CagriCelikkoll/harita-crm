// Sunucu komutu: yöneticiler dahil herkese geçici şifre, oturumlar kapanır, denetimde "sunucudan sıfırlandı", şifre yazılmaz.
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { DENETIM_SUNUCU_SIFRE } from "@/lib/denetim";
import { GECICI_SIFRE_KARAKTERLERI, GECICI_SIFRE_UZUNLUK, geciciSifreUret } from "@/lib/gecici-sifre";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { denetimKayitlari, session, user } from "@/server/db/schema";
import { sunucudanSifreSifirla } from "@/server/repo/sistem/sifre-sifirla";
import { calismaAlaniKur, sifreDegistirmeli } from "@/server/repo/sistem/uyelik";

const ESKI = "eski-sifre-12345";
const GECICI = "GeciciSifre99ab";

describe("sunucudan şifre sıfırlama", () => {
  it("üretilen şifre 14 karakter ve karışmayan alfabededir", () => {
    const sifre = geciciSifreUret();
    expect(sifre).toHaveLength(GECICI_SIFRE_UZUNLUK);
    expect([...sifre].every((k) => GECICI_SIFRE_KARAKTERLERI.includes(k))).toBe(true);
  });

  it("yönetici dahil: eski şifre geçmez, oturum kapanır, denetimde şifre yoktur; olmayan e-posta hiçbir şey değiştirmez", async () => {
    const eposta = `sifirla-${crypto.randomUUID().slice(0, 8)}@ornek.test`;
    await auth.api.signUpEmail({ body: { email: eposta, password: ESKI, name: "Sıfır Yönetici" }, headers: new Headers() });
    const id = db.select().from(user).where(eq(user.email, eposta)).get()!.id;
    const alan = calismaAlaniKur(id, "Sıfır Alanı");
    await auth.api.signInEmail({ body: { email: eposta, password: ESKI }, headers: new Headers() });
    expect(db.select().from(session).where(eq(session.userId, id)).all().length).toBeGreaterThan(0);

    const yok = sunucudanSifreSifirla("yok-boyle-biri@ornek.test", await hashPassword(GECICI));
    expect(yok).toEqual({ tamam: false, hata: "Bu e-posta ile kullanıcı yok: yok-boyle-biri@ornek.test" });

    const sonuc = sunucudanSifreSifirla(`  ${eposta.toUpperCase()}  `, await hashPassword(GECICI));
    expect(sonuc).toMatchObject({ tamam: true, ad: "Sıfır Yönetici", denetim: 1 });
    expect(db.select().from(session).where(eq(session.userId, id)).all()).toHaveLength(0);
    expect(sifreDegistirmeli(id)).toBe(true);
    await expect(auth.api.signInEmail({ body: { email: eposta, password: ESKI }, headers: new Headers() })).rejects.toBeTruthy();
    expect((await auth.api.signInEmail({ body: { email: eposta, password: GECICI }, headers: new Headers() })).user.id).toBe(id);

    const denetim = db
      .select()
      .from(denetimKayitlari)
      .where(and(eq(denetimKayitlari.tenantId, alan.tenantId), eq(denetimKayitlari.olay, DENETIM_SUNUCU_SIFRE)))
      .get()!;
    expect(denetim.aciklama).toContain("sunucudan sıfırlandı");
    expect(denetim.aciklama).not.toContain(GECICI);
    expect(JSON.stringify(denetim)).not.toContain(GECICI);
  });
});
