// KAYIT_KIPI=davetle (canlı): yalnızca hiç kullanıcı yokken ILK_YONETICI_EPOSTASI ile ve geçerli daveti olan e-postayla
// kayıt olunur. Varsayılan (acik) geliştirme ve testlerde eskisi gibi. Kural Better Auth'un kullanıcı oluşturma
// kancasında uygulanır: kayıt ucu (sign-up) reddedilen e-postayla kullanıcı oluşturmaz.
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { invitations, memberships, user } from "@/server/db/schema";
import { DAVET_BASLIGI } from "@/lib/sabitler";
import { davetOlustur } from "@/server/repo/calisma-alani";
import { kayitIzni, kayitKipi } from "@/server/repo/sistem/uyelik";
import { kiraciOlustur } from "./yardimci/fabrika";

const davetle = { KAYIT_KIPI: "davetle", ILK_YONETICI_EPOSTASI: "Patron@Bursali.test" };
const kayitOl = (email: string, belirtec?: string) =>
  auth.api.signUpEmail({
    body: { email, password: "cok-gizli-sifre-123", name: "Deneme" },
    headers: new Headers(belirtec ? { [DAVET_BASLIGI]: belirtec } : {}),
  });
const belirteci = (eposta: string) => db.select().from(invitations).where(eq(invitations.eposta, eposta)).get()!.token;
const kullaniciVar = (email: string) => Boolean(db.select().from(user).where(eq(user.email, email)).get());

afterEach(() => {
  vi.unstubAllEnvs();
});

// Kayıt ucu parola özetini (scrypt) hesaplar: tam paket koşarken 5 sn varsayılan süreyi aşabiliyor.
describe("kayıt kipi", { timeout: 30_000 }, () => {
  it("varsayılan açık; yalnızca 'davetle' değeri kayıt kapatır; tanımsızsa canlıda davetle", () => {
    expect(kayitKipi({})).toBe("acik");
    expect(kayitKipi({ NODE_ENV: "development" })).toBe("acik");
    expect(kayitKipi({ NODE_ENV: "production" })).toBe("davetle");
    expect(kayitKipi({ NODE_ENV: "production", KAYIT_KIPI: " " })).toBe("davetle");
    expect(kayitKipi({ NODE_ENV: "production", KAYIT_KIPI: "acik" })).toBe("acik");
    expect(kayitKipi({ KAYIT_KIPI: " DAVETLE " })).toBe("davetle");
    expect(kayitKipi({ KAYIT_KIPI: "kapali" })).toBe("acik");
    expect(kayitIzni("kim@ornek.test", {})).toEqual({ izinli: true });
  });

  // Bu blok boş veritabanıyla başlar (test dosyasının kendi veritabanı); sıra önemlidir.
  it("hiç kullanıcı yokken yalnızca ilk yönetici adresi; adres tanımlı değilse kimse", () => {
    expect(db.select().from(user).all()).toHaveLength(0);
    expect(kayitIzni("patron@bursali.test", davetle)).toEqual({ izinli: true });
    expect(kayitIzni(" PATRON@bursali.test ", davetle)).toEqual({ izinli: true });
    expect(kayitIzni("yabanci@ornek.test", davetle).izinli).toBe(false);
    expect(kayitIzni("patron@bursali.test", { KAYIT_KIPI: "davetle" })).toMatchObject({
      izinli: false,
      mesaj: expect.stringContaining("ILK_YONETICI_EPOSTASI"),
    });
  });

  it("kayıt ucu: davetle kipinde yabancı reddedilir, ilk yönetici kayıt olur, sonra ilk yönetici adresi de ayrıcalık taşımaz", async () => {
    vi.stubEnv("KAYIT_KIPI", "davetle");
    vi.stubEnv("ILK_YONETICI_EPOSTASI", "patron@bursali.test");
    await expect(kayitOl("yabanci@ornek.test")).rejects.toMatchObject({ body: { code: "KAYIT_KAPALI" } });
    expect(kullaniciVar("yabanci@ornek.test")).toBe(false);

    await kayitOl("patron@bursali.test");
    expect(kullaniciVar("patron@bursali.test")).toBe(true);

    // Artık kullanıcı var: davetsiz kayıt yok.
    await expect(kayitOl("ikinci@ornek.test")).rejects.toMatchObject({ body: { code: "KAYIT_KAPALI" } });
    expect(kullaniciVar("ikinci@ornek.test")).toBe(false);
  });

  it("geçerli davet bağlantısı: kayıt olunur, davet kabul edilir ve bağlantı bir daha kullanılamaz; süresi dolmuş, kullanılmış ya da belirteçsiz: olunmaz", async () => {
    vi.stubEnv("KAYIT_KIPI", "davetle");
    const { ctx } = kiraciOlustur("Davetci");
    davetOlustur(ctx, { eposta: "uye@ornek.test", rol: "uye" });
    davetOlustur(ctx, { eposta: "suresi-dolan@ornek.test", rol: "uye" });
    davetOlustur(ctx, { eposta: "kullanilmis@ornek.test", rol: "uye" });
    db.update(invitations).set({ sonGecerlilik: new Date(Date.now() - 1000) }).where(eq(invitations.eposta, "suresi-dolan@ornek.test")).run();
    db.update(invitations).set({ kabulTarihi: new Date() }).where(eq(invitations.eposta, "kullanilmis@ornek.test")).run();

    const uyeBelirteci = belirteci("uye@ornek.test");
    // Davet edilmiş e-posta, belirteç olmadan: reddedilir.
    await expect(kayitOl("uye@ornek.test")).rejects.toMatchObject({ body: { code: "KAYIT_KAPALI" } });
    // Belirteç doğru, e-posta farklı: reddedilir.
    await expect(kayitOl("baskasi@ornek.test", uyeBelirteci)).rejects.toMatchObject({ body: { code: "KAYIT_KAPALI" } });
    expect(kullaniciVar("baskasi@ornek.test")).toBe(false);

    await kayitOl("Uye@Ornek.test", uyeBelirteci);
    const yeni = db.select().from(user).where(eq(user.email, "uye@ornek.test")).get()!;
    expect(db.select().from(memberships).where(eq(memberships.userId, yeni.id)).get()).toMatchObject({ tenantId: ctx.tenantId, rol: "uye" });
    expect(db.select().from(invitations).where(eq(invitations.token, uyeBelirteci)).get()?.kabulTarihi).not.toBeNull();
    // Kullanılmış bağlantı tekrar kullanılamaz (başka bir e-postayla da).
    await expect(kayitOl("ikinci-uye@ornek.test", uyeBelirteci)).rejects.toMatchObject({ body: { code: "KAYIT_KAPALI" } });

    for (const e of ["suresi-dolan@ornek.test", "kullanilmis@ornek.test", "davetsiz@ornek.test"]) {
      const b = e === "davetsiz@ornek.test" ? "uydurma-belirtec" : belirteci(e);
      await expect(kayitOl(e, b), e).rejects.toMatchObject({ body: { code: "KAYIT_KAPALI" } });
      expect(kullaniciVar(e), e).toBe(false);
    }
  });

  it("açık kipte (varsayılan) herkes kayıt olur", async () => {
    await kayitOl("serbest@ornek.test");
    expect(kullaniciVar("serbest@ornek.test")).toBe(true);
  });

  it("kayıt sonrası davet kabul edilmezse yalnızca userId ve sonuç loglanır; kabulde log yok (B-3)", async () => {
    const uyari = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { ctx } = kiraciOlustur("DavetLog");
      // Açık kipte belirteç ön denetlenmez: geçersiz belirteç ve başka e-postanın daveti kayıttan sonra kabul edilmez.
      davetOlustur(ctx, { eposta: "davetli-log@ornek.test", rol: "uye" });
      const baskasininBelirteci = belirteci("davetli-log@ornek.test");
      await kayitOl("log-gecersiz@ornek.test", "uydurma-belirtec-log");
      await kayitOl("log-uyusmayan@ornek.test", baskasininBelirteci);
      const id = (e: string) => db.select().from(user).where(eq(user.email, e)).get()!.id;

      expect(uyari.mock.calls).toEqual([
        ["Kayıt sonrası davet kabul edilmedi", { userId: id("log-gecersiz@ornek.test"), sonuc: "gecersiz" }],
        ["Kayıt sonrası davet kabul edilmedi", { userId: id("log-uyusmayan@ornek.test"), sonuc: "eposta-uyusmuyor" }],
      ]);
      const metin = JSON.stringify(uyari.mock.calls);
      for (const gizli of ["log-gecersiz@", "log-uyusmayan@", "uydurma-belirtec-log", baskasininBelirteci, "cok-gizli-sifre-123"]) {
        expect(metin).not.toContain(gizli);
      }

      uyari.mockClear();
      await kayitOl("davetli-log@ornek.test", baskasininBelirteci);
      expect(db.select().from(memberships).where(eq(memberships.userId, id("davetli-log@ornek.test"))).get()?.tenantId).toBe(ctx.tenantId);
      expect(uyari).not.toHaveBeenCalled();
    } finally {
      uyari.mockRestore();
    }
  });
});
