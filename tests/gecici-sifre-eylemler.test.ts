// Geçici şifreyle giriş yapan kullanıcı, sayfaBaglami dışından çalışan oturum eylemleriyle de (çalışma alanı kurma,
// davet kabulü, aktif alan seçimi) yeni şifre belirlemeden ilerleyemez: önce /sifre-degistir'e yönlendirilir (B-2).
import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const durum = vi.hoisted(() => ({ userId: "", cerezler: [] as string[] }));
vi.mock("@/server/auth", () => ({ auth: {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ set: (ad: string) => durum.cerezler.push(ad), delete: () => {}, get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  redirect: (yol: string) => {
    throw new Error(`YONLENDIR:${yol}`);
  },
}));
vi.mock("@/server/oturum", () => {
  const oturum = () => ({ user: { id: durum.userId } });
  return {
    AKTIF_ALAN_CEREZI: "hc_aktif_alan",
    oturumGetir: async () => oturum(),
    baglamGetir: async () => ({ durum: "uyelik-yok", oturum: oturum() }),
  };
});

const { db } = await import("@/server/db");
const { geciciSifreler, invitations, memberships } = await import("@/server/db/schema");
const { davetOlustur } = await import("@/server/repo/calisma-alani");
const { geciciSifreyiKaldir } = await import("@/server/repo/sistem/uyelik");
const { aktifAlanSec, calismaAlaniOlustur, davetiKabulEt } = await import("@/app/eylemler/oturum");
const { kiraciOlustur, kullaniciOlustur } = await import("./yardimci/fabrika");

const form = (alanlar: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(alanlar)) f.set(k, v);
  return f;
};
const uyelikSayisi = (userId: string) => db.select().from(memberships).where(eq(memberships.userId, userId)).all().length;

describe("geçici şifreyle oturum eylemleri (B-2)", () => {
  it("çalışma alanı kurma, davet kabulü ve aktif alan seçimi /sifre-degistir'e yönlenir; işaret kalkınca çalışır", async () => {
    const { ctx } = kiraciOlustur("GeciciEylemAlan");
    const k = kullaniciOlustur("GeciciEylem");
    db.insert(memberships).values({ userId: k.id, tenantId: ctx.tenantId, rol: "uye" }).run();
    const davet = davetOlustur(kiraciOlustur("GeciciEylemDavetci").ctx, { eposta: k.email, rol: "uye" });
    const token = davet.token;
    db.insert(geciciSifreler).values({ userId: k.id, tanimlayan: ctx.userId, tenantId: ctx.tenantId }).run();
    durum.userId = k.id;

    await expect(calismaAlaniOlustur({}, form({ ad: "Gizli Alan" }))).rejects.toThrow("YONLENDIR:/sifre-degistir");
    await expect(davetiKabulEt({}, form({ token }))).rejects.toThrow("YONLENDIR:/sifre-degistir");
    await expect(aktifAlanSec(form({ tenantId: ctx.tenantId }))).rejects.toThrow("YONLENDIR:/sifre-degistir");
    expect(uyelikSayisi(k.id)).toBe(1);
    expect(db.select().from(invitations).where(eq(invitations.id, davet.id)).get()?.kabulTarihi).toBeNull();
    expect(durum.cerezler).toEqual([]);

    // Yeni şifre belirlendi (işaret kalktı): eylemler normal çalışır.
    geciciSifreyiKaldir(k.id);
    await expect(davetiKabulEt({}, form({ token }))).rejects.toThrow("YONLENDIR:/panel");
    await expect(aktifAlanSec(form({ tenantId: ctx.tenantId }))).rejects.toThrow("YONLENDIR:/panel");
    expect(uyelikSayisi(k.id)).toBe(2);
    expect(durum.cerezler).toEqual(["hc_aktif_alan", "hc_aktif_alan"]);
  });
});
