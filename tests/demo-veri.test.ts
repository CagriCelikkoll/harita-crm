// npm run demo-veri: yalnızca DEMO_MODU=1 iken ve app.db / demo.db / gercek-test.db DIŞINDAKİ boş (migration'ları
// uygulanmış) veritabanına örnek veri yükler; şifreler rastgeledir ve yalnızca çıktıda görünür; Meta'ya gidilmez.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { verifyPassword } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { veritabaniAc } from "@/server/db";
import { migrasyonlariUygula } from "@/server/db/migrasyon";
import { demoVeriOnKontrolu } from "../scripts/demo-veri-kontrol";

const KOK = path.resolve(__dirname, "..");

describe("demo-veri ön denetimi", () => {
  it("DEMO_MODU=1 olmadan çalışmaz", () => {
    expect(demoVeriOnKontrolu({ DATABASE_PATH: "/var/lib/harita-demo/demo-sunum.db" })).toMatch(/DEMO_MODU=1/);
    expect(demoVeriOnKontrolu({ DEMO_MODU: "0", DATABASE_PATH: "/x/demo-sunum.db" })).toMatch(/DEMO_MODU=1/);
  });

  it("app.db, demo.db, gercek-test.db (ve tanımsız yol = ./data/app.db) reddedilir", () => {
    for (const yol of ["/var/lib/harita-crm/app.db", "./data/demo.db", "C:\\veri\\gercek-test.db", "/x/APP.DB", ":memory:"]) {
      expect(demoVeriOnKontrolu({ DEMO_MODU: "1", DATABASE_PATH: yol }), yol).not.toBeNull();
    }
    expect(demoVeriOnKontrolu({ DEMO_MODU: "1" })).toMatch(/app\.db/);
    expect(demoVeriOnKontrolu({ DEMO_MODU: "1", DATABASE_PATH: "/var/lib/harita-demo/demo-sunum.db" })).toBeNull();
  });
});

describe("npm run demo-veri", () => {
  const klasor = fs.mkdtempSync(path.join(os.tmpdir(), "harita-crm-demo-veri-"));
  // Testin ortamı (anahtarlar) geçer; VITEST, testin DATABASE_PATH'i ve DEMO_MODU geçmez (betik üretimdeki gibi çalışsın).
  const ortam = (ek: Record<string, string>) => {
    const e: NodeJS.ProcessEnv = { ...process.env, TSX_TSCONFIG_PATH: path.join(KOK, "tsconfig.json") };
    for (const k of Object.keys(e)) if (k.startsWith("VITEST") || k === "DATABASE_PATH" || k === "DEMO_MODU") delete e[k];
    return Object.assign(e, ek);
  };
  const calistir = (ek: Record<string, string>) => {
    try {
      const cikti = execFileSync(
        process.execPath,
        ["--conditions=react-server", "--import", pathToFileURL(path.join(KOK, "node_modules", "tsx", "dist", "loader.mjs")).href, path.join(KOK, "scripts", "demo-veri.ts")],
        { cwd: klasor, env: ortam(ek), encoding: "utf8", stdio: "pipe" },
      );
      return { kod: 0, cikti };
    } catch (h) {
      const e = h as { status: number; stdout: string; stderr: string };
      return { kod: e.status, cikti: e.stdout + e.stderr };
    }
  };
  const goc = (dosya: string) => {
    const d = veritabaniAc(dosya);
    migrasyonlariUygula(d, path.join(KOK, "drizzle"));
    d.$client.close();
  };

  it("DEMO_MODU yoksa ya da veritabanı adı yasaksa durur ve dosyaya dokunmaz", () => {
    const appDb = path.join(klasor, "app.db");
    expect(calistir({ DATABASE_PATH: path.join(klasor, "demo-sunum.db") })).toMatchObject({ kod: 1, cikti: expect.stringMatching(/DEMO_MODU=1/) });
    expect(fs.existsSync(path.join(klasor, "demo-sunum.db"))).toBe(false);
    for (const ad of ["app.db", "demo.db", "gercek-test.db"]) {
      const r = calistir({ DEMO_MODU: "1", DATABASE_PATH: path.join(klasor, ad) });
      expect(r.kod).toBe(1);
      expect(r.cikti).toContain(ad);
      expect(fs.existsSync(path.join(klasor, ad))).toBe(false);
    }
    // DATABASE_PATH tanımsız: ./data/app.db açılmaz.
    expect(calistir({ DEMO_MODU: "1" }).kod).toBe(1);
    expect(fs.existsSync(path.join(klasor, "data"))).toBe(false);
    expect(fs.existsSync(appDb)).toBe(false);
  });

  it("boş demo veritabanına örnek veriyi yükler; ikinci çalıştırmada durur", async () => {
    const dosya = path.join(klasor, "demo-sunum.db");
    // Migration'sız veritabanı: uyarıyla durur.
    expect(calistir({ DEMO_MODU: "1", DATABASE_PATH: dosya })).toMatchObject({ kod: 1, cikti: expect.stringMatching(/db:migrate/) });
    fs.rmSync(dosya, { force: true });
    goc(dosya);

    const r = calistir({ DEMO_MODU: "1", DATABASE_PATH: dosya });
    expect(r.cikti).toContain("Demo örnek verisi yüklendi");
    expect(r.kod).toBe(0);

    const d = new Database(dosya, { readonly: true });
    const say = (sql: string) => (d.prepare(sql).get() as { n: number }).n;
    try {
      expect(say("select count(*) n from tenants")).toBe(1);
      expect(say("select count(*) n from leads")).toBe(30);
      expect(say("select count(distinct etiketler) n from leads")).toBeGreaterThan(5);
      expect(say("select count(*) n from leads where notlar is not null")).toBeGreaterThan(5);
      expect(say("select count(*) n from leads where ek_telefon not like '+90 555 000 %'")).toBe(0);
      expect(say("select count(*) n from sohbetler")).toBe(6);
      expect(say("select count(*) n from sohbet_mesajlari where yon = 'gelen'")).toBeGreaterThan(0);
      expect(say("select count(*) n from sohbet_mesajlari where yon = 'giden'")).toBeGreaterThan(0);
      expect(say("select count(*) n from whatsapp_sablonlari")).toBe(2);
      const kampanyalar = d.prepare("select ad, durum from kampanyalar order by olusturma_tarihi").all() as { ad: string; durum: string }[];
      expect(kampanyalar.map((k) => k.durum)).toEqual(["tamamlandi", "zamanlandi"]);
      // Gönderilen kampanya mesajları demo kimliğiyle (Meta'ya gitmedi).
      expect(say("select count(*) n from message_queue where durum = 'gonderildi'")).toBe(2);
      expect(say("select count(*) n from message_queue where durum = 'haric' and kampanya_id = (select id from kampanyalar where durum = 'tamamlandi')")).toBe(2);
      expect(say("select count(*) n from message_queue where durum = 'gonderildi' and saglayici_kimligi not like 'wamid.DEMO.%'")).toBe(0);

      // Şifreler rastgele, çıktıda bir kez; veritabanındaki özetle eşleşir, düz metin hiçbir tabloda yok.
      const hesaplar = [...r.cikti.matchAll(/(\S+@ornek\.test)\s+şifre: (\S+)/g)].map((m) => ({ eposta: m[1], parola: m[2] }));
      expect(hesaplar.map((h) => h.eposta)).toEqual(["yonetici@ornek.test", "uye@ornek.test"]);
      const roller = d
        .prepare("select u.email, a.password, m.rol from user u join account a on a.user_id = u.id join memberships m on m.user_id = u.id")
        .all() as { email: string; password: string; rol: string }[];
      for (const h of hesaplar) {
        const k = roller.find((x) => x.email === h.eposta)!;
        expect(h.parola.length).toBeGreaterThanOrEqual(16);
        expect(await verifyPassword({ hash: k.password, password: h.parola })).toBe(true);
      }
      expect(roller.map((k) => k.rol).sort()).toEqual(["uye", "yonetici"]);
      expect(hesaplar[0].parola).not.toBe(hesaplar[1].parola);
    } finally {
      d.close();
    }
    expect(fs.readFileSync(dosya).includes(Buffer.from(/şifre: (\S+)/.exec(r.cikti)![1]))).toBe(false);

    const ikinci = calistir({ DEMO_MODU: "1", DATABASE_PATH: dosya });
    expect(ikinci.kod).toBe(1);
    expect(ikinci.cikti).toMatch(/zaten 2 kullanıcı/);
  }, 120_000);
});
