// Yönetici üyenin rolünü değiştirir. Son yönetici üyeye düşürülemez. Üye bu işlemi yapamaz. Denetim kaydı yazılır.
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { DENETIM_ROL_DEGISIKLIGI } from "@/lib/denetim";
import { YAKIN_YONETICI_HATASI } from "@/lib/gecici-sifre";
import { db } from "@/server/db";
import { denetimKayitlari, memberships } from "@/server/db/schema";
import { _baglamDamgala, YetkiHatasi } from "@/server/repo/baglam";
import { uyeRoluDegistir, uyeyeGeciciSifreTanimla } from "@/server/repo/calisma-alani";
import { baglamUret } from "@/server/repo/sistem/uyelik";
import { kiraciOlustur, kullaniciOlustur } from "./yardimci/fabrika";

describe("rol değiştirme", () => {
  it("yönetici üyeyi yönetici yapar ve denetler; son yönetici düşürülemez; üye yapamaz", () => {
    const { ctx } = kiraciOlustur("RolAlan");
    const uye = kullaniciOlustur("RolUye");
    db.insert(memberships).values({ userId: uye.id, tenantId: ctx.tenantId, rol: "uye" }).run();
    const uyeBaglam = baglamUret(uye.id, ctx.tenantId)!;

    expect(() => uyeRoluDegistir(uyeBaglam, ctx.userId, "uye")).toThrow(YetkiHatasi);
    expect(uyeRoluDegistir(ctx, uye.id, "yonetici")).toBe("tamam");
    expect(db.select().from(memberships).where(and(eq(memberships.userId, uye.id), eq(memberships.tenantId, ctx.tenantId))).get()?.rol).toBe("yonetici");
    expect(uyeRoluDegistir(ctx, uye.id, "yonetici")).toBe("ayni");

    const baska = kiraciOlustur("RolBaska");
    expect(uyeRoluDegistir(ctx, baska.kullanici.id, "uye")).toBe("bulunamadi");

    expect(uyeRoluDegistir(ctx, uye.id, "uye")).toBe("tamam");
    expect(() => uyeRoluDegistir(ctx, ctx.userId, "uye")).toThrow(/son yönetici/);
    expect(db.select().from(memberships).where(and(eq(memberships.userId, ctx.userId), eq(memberships.tenantId, ctx.tenantId))).get()?.rol).toBe("yonetici");

    const denetim = db.select().from(denetimKayitlari).where(and(eq(denetimKayitlari.tenantId, ctx.tenantId), eq(denetimKayitlari.olay, DENETIM_ROL_DEGISIKLIGI))).all();
    expect(denetim).toHaveLength(2);
    expect(denetim[0].aciklama).toContain("Üye → Yönetici");
    expect(denetim[1].aciklama).toContain("Yönetici → Üye");
  });

  it("A, B'yi üye yapınca B'ye geçici şifre reddedilir; 31 gün sonra bu engel kalkar", () => {
    const { ctx } = kiraciOlustur("RolSifre");
    const b = kullaniciOlustur("RolSifreB");
    db.insert(memberships).values({ userId: b.id, tenantId: ctx.tenantId, rol: "yonetici" }).run();
    expect(uyeRoluDegistir(ctx, b.id, "uye")).toBe("tamam");
    const dusme = db.select().from(memberships).where(eq(memberships.userId, b.id)).get()?.yoneticiliktenDusme;
    expect(dusme).toBeInstanceOf(Date);
    expect(uyeyeGeciciSifreTanimla(ctx, b.id, "ozet")).toBe("yakin-yonetici");
    expect(YAKIN_YONETICI_HATASI).toBe("Bu kişi yakın zamanda yöneticiydi; şifresi yalnızca sunucudan sıfırlanabilir.");
    const sonra = new Date(dusme!.getTime() + 31 * 24 * 60 * 60 * 1000);
    expect(uyeyeGeciciSifreTanimla(ctx, b.id, "ozet", sonra)).toBe("hesap-yok");
  });

  it("işlemi yapanın rolü transaction'da üye ise rol ve geçici şifre reddedilir", () => {
    const { ctx } = kiraciOlustur("RolBayat");
    const b = kullaniciOlustur("RolBayatB");
    db.insert(memberships).values({ userId: b.id, tenantId: ctx.tenantId, rol: "uye" }).run();
    db.update(memberships).set({ rol: "uye" }).where(eq(memberships.userId, ctx.userId)).run();
    const bayat = _baglamDamgala({ tenantId: ctx.tenantId, userId: ctx.userId, rol: "yonetici" });
    expect(() => uyeRoluDegistir(bayat, b.id, "yonetici")).toThrow(YetkiHatasi);
    expect(db.select().from(memberships).where(eq(memberships.userId, b.id)).get()?.rol).toBe("uye");
    expect(() => uyeyeGeciciSifreTanimla(bayat, b.id, "ozet")).toThrow(YetkiHatasi);
  });

  it("iki yönetici varken biri diğerini üyeye düşürebilir", () => {
    const { ctx } = kiraciOlustur("RolIki");
    const ikinci = kullaniciOlustur("RolIkinci");
    db.insert(memberships).values({ userId: ikinci.id, tenantId: ctx.tenantId, rol: "yonetici" }).run();
    expect(uyeRoluDegistir(ctx, ctx.userId, "uye")).toBe("tamam");
    expect(db.select().from(memberships).where(eq(memberships.userId, ctx.userId)).get()?.rol).toBe("uye");
  });
});
