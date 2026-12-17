// npm run alan-sil: silinecekleri sayan özet; çalışma alanının bütün satırlarının (çöpteki sohbetler, mesajlar, medya,
// kampanyalar, şablonlar, WhatsApp bağlantıları, şifreli anahtarlar, denetim kayıtları, davetler, üyelikler) ve diskteki
// medya dosyalarının silinmesi; yalnızca bu alana üye hesapların silinip başka alana da üye olanın kalması; başka
// çalışma alanının verisine dokunulmaması; doğrulama sayımı. Betik: argüman, veritabanı yoksa oluşturmama, yanlış
// onayda hiçbir şey silmeme, silmeden önce yedek alma.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { alanOzeti, alanSil, argumanCoz, dogrula, dogrulamaMetni, kiraciTablolari, ozetMetni } from "../scripts/alan-sil-islem";
import { veritabaniAc } from "@/server/db";
import { migrasyonlariUygula } from "@/server/db/migrasyon";

const KOK = path.resolve(__dirname, "..");
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "harita-crm-alan-sil-"));

let sira = 0;
const yeniId = (on: string) => `${on}-${++sira}`;

/** Migration'ları uygulanmış ayrı bir veritabanı dosyası (testin kendi veritabanına dokunmaz). */
function veritabaniKur(ad: string): { yol: string; sqlite: Database.Database } {
  const yol = path.join(gecici, `${ad}.db`);
  const d = veritabaniAc(yol);
  migrasyonlariUygula(d, path.join(KOK, "drizzle"));
  d.$client.close();
  const sqlite = new Database(yol);
  sqlite.pragma("foreign_keys = ON");
  return { yol, sqlite };
}

function kullanici(s: Database.Database, ad: string): string {
  const id = yeniId("k");
  const t = Date.now();
  s.prepare("insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)").run(id, ad, `${id}@ornek.test`, t, t);
  s.prepare("insert into session (id, expires_at, token, created_at, updated_at, user_id) values (?, ?, ?, ?, ?, ?)").run(
    yeniId("o"),
    t + 86_400_000,
    yeniId("jeton"),
    t,
    t,
    id,
  );
  s.prepare("insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at) values (?, ?, 'credential', ?, 'x', ?, ?)").run(
    yeniId("h"),
    id,
    id,
    t,
    t,
  );
  return id;
}

function uyeYap(s: Database.Database, userId: string, tenantId: string, rol = "uye") {
  s.prepare("insert into memberships (user_id, tenant_id, rol) values (?, ?, ?)").run(userId, tenantId, rol);
}

/** Çalışma alanı ve her türden verisi; medya dosyası medyaKoku/<tenant>/ altına yazılır. */
function alanKur(s: Database.Database, slug: string, yonetici: string, medyaKoku: string) {
  const t = yeniId("alan");
  const simdi = Date.now();
  s.prepare("insert into tenants (id, ad, slug) values (?, ?, ?)").run(t, `${slug} Ltd`, slug);
  uyeYap(s, yonetici, t, "yonetici");
  const kayit = (silindi: number | null = null) => {
    const id = yeniId("kayit");
    s.prepare("insert into leads (id, tenant_id, kaynak, silindi_tarihi) values (?, ?, 'elle', ?)").run(id, t, silindi);
    s.prepare("insert into whatsapp_kisileri (tenant_id, lead_id) values (?, ?)").run(t, id);
    s.prepare("insert into lead_events (id, tenant_id, lead_id, tur) values (?, ?, ?, 'not')").run(yeniId("olay"), t, id);
    return id;
  };
  const k1 = kayit();
  const k2 = kayit();
  kayit(simdi); // çöpte
  const baglanti = yeniId("bag");
  s.prepare(
    "insert into whatsapp_baglantilari (id, tenant_id, ad, webhook_kimligi, waba_id, phone_number_id, sifreli_veri) values (?, ?, 'Merkez', ?, 'waba', ?, 'sifreli')",
  ).run(baglanti, t, yeniId("wh"), yeniId("pn"));
  s.prepare(
    "insert into whatsapp_sablonlari (id, tenant_id, waba_id, meta_id, ad, dil, kategori, durum, bilesenler, degiskenler, abonelik_butonu) values (?, ?, 'waba', 'm', 'hosgeldin', 'tr', 'MARKETING', 'APPROVED', '[]', '[]', 0)",
  ).run(yeniId("sab"), t);
  s.prepare("insert into saglayici_ayarlari (tenant_id, kanal, saglayici, sifreli_veri) values (?, 'eposta', 'smtp', 'sifreli')").run(t);
  s.prepare("insert into denetim_kayitlari (id, tenant_id, kullanici_id, olay) values (?, ?, ?, 'iys_kontrolu')").run(yeniId("den"), t, yonetici);
  s.prepare("insert into invitations (id, tenant_id, eposta, rol, token, davet_eden, son_gecerlilik) values (?, ?, 'yeni@ornek.test', 'uye', ?, ?, ?)").run(
    yeniId("dav"),
    t,
    yeniId("tok"),
    yonetici,
    simdi + 86_400_000,
  );
  const kampanya = yeniId("kamp");
  s.prepare("insert into kampanyalar (id, tenant_id, kanal, ad, sablon, filtre, sandbox, durum) values (?, ?, 'eposta', 'Kasım', 'Merhaba', '{}', 0, 'tamamlandi')").run(
    kampanya,
    t,
  );
  s.prepare("insert into message_queue (id, tenant_id, kampanya_id, lead_id, kanal, durum) values (?, ?, ?, ?, 'eposta', 'gonderildi')").run(yeniId("q"), t, kampanya, k1);

  const sohbetler: string[] = [];
  for (const [lead, silindi] of [
    [k1, null],
    [k2, simdi], // çöpteki sohbet
  ] as const) {
    const sohbet = yeniId("sohbet");
    sohbetler.push(sohbet);
    s.prepare("insert into sohbetler (id, tenant_id, baglanti_id, lead_id, silindi_tarihi) values (?, ?, ?, ?, ?)").run(sohbet, t, baglanti, lead, silindi);
    s.prepare("insert into sohbet_notlari (id, tenant_id, sohbet_id, metin) values (?, ?, ?, 'not')").run(yeniId("not"), t, sohbet);
    for (let i = 0; i < 2; i++) {
      const mesaj = yeniId("mesaj");
      s.prepare("insert into sohbet_mesajlari (id, tenant_id, sohbet_id, yon, kaynak, tur, metin, tarih) values (?, ?, ?, 'gelen', 'musteri', 'image', 'x', ?)").run(
        mesaj,
        t,
        sohbet,
        simdi,
      );
      const yol = `${t}/2026-12/${yeniId("dosya")}`;
      fs.mkdirSync(path.join(medyaKoku, path.dirname(yol)), { recursive: true });
      fs.writeFileSync(path.join(medyaKoku, yol), "foto");
      s.prepare("insert into sohbet_medyalari (id, tenant_id, mesaj_id, yol, durum) values (?, ?, ?, ?, 'indirildi')").run(yeniId("medya"), t, mesaj, yol);
    }
  }
  // Satırı olmayan artakalan dosya (ör. yarıda kalan indirme) da alanın klasöründe.
  fs.writeFileSync(path.join(medyaKoku, t, "2026-12", "artakalan.part"), "x");
  return { t, sohbetler };
}

const say = (s: Database.Database, sorgu: string, ...p: unknown[]) => (s.prepare(sorgu).get(...p) as { n: number }).n;

describe("alan-sil işlemi", () => {
  it("argüman: tek slug", () => {
    expect(argumanCoz(["ege"])).toEqual({ slug: "ege" });
    expect(argumanCoz([])).toHaveProperty("hata");
    expect(argumanCoz(["--evet"])).toHaveProperty("hata");
    expect(argumanCoz(["ege", "fazla"])).toHaveProperty("hata");
  });

  it("özet sayar; silme yalnızca o alanın satırlarını, dosyalarını ve yalnızca orada üye hesapları siler", () => {
    const { sqlite: s } = veritabaniKur("islem");
    const medya = path.join(gecici, "medya-islem");
    const yoneticiA = kullanici(s, "A yönetici");
    const ortak = kullanici(s, "Ortak");
    const yalnizA = kullanici(s, "Yalnız A");
    const yoneticiB = kullanici(s, "B yönetici");
    const a = alanKur(s, "silinecek", yoneticiA, medya);
    const b = alanKur(s, "kalacak", yoneticiB, medya);
    uyeYap(s, ortak, a.t);
    uyeYap(s, ortak, b.t);
    uyeYap(s, yalnizA, a.t);
    // B'deki ortak kişiye A'nın yöneticisinin verdiği geçici şifre: hesap kalır, şifre isteği sürer.
    s.prepare("insert into gecici_sifreler (user_id, tanimlayan, tenant_id) values (?, ?, ?)").run(ortak, yoneticiA, a.t);
    s.prepare("insert into gecici_sifreler (user_id, tanimlayan, tenant_id) values (?, ?, ?)").run(yalnizA, yoneticiA, a.t);
    s.prepare("insert into push_abonelikleri (id, tenant_id, user_id, endpoint, p256dh, auth) values (?, ?, ?, 'https://push.ornek/1', 'p', 'a')").run(
      yeniId("push"),
      a.t,
      ortak,
    );

    const tablolarOnce = (t: string) => Object.fromEntries(kiraciTablolari(s).filter((x) => x !== "tenants").map((x) => [x, say(s, `select count(*) n from "${x}" where tenant_id = ?`, t)]));
    const bOnce = tablolarOnce(b.t);
    const bDosyalari = fs.readdirSync(path.join(medya, b.t, "2026-12")).length;

    const ozet = alanOzeti(s, "silinecek", medya)!;
    expect(ozet).toMatchObject({
      ad: "silinecek Ltd",
      kayit: 3,
      copKayit: 1,
      sohbet: 2,
      copSohbet: 1,
      mesaj: 4,
      medyaKaydi: 4,
      medyaDosyasi: 5,
      uye: 3,
      kampanya: 1,
      sablon: 1,
      whatsappBaglantisi: 1,
      saglayiciAnahtari: 1,
      denetimKaydi: 1,
      davet: 1,
      silinecekKullanici: 2,
      kalanKullanici: 1,
    });
    expect(ozet.tablolar.gecici_sifreler).toBe(2);
    const metin = ozetMetni(ozet).join("\n");
    expect(metin).toMatch(/Kayıt \(çöptekiler dahil\)\s+3/);
    expect(metin).toMatch(/Medya dosyası \(diskte\)\s+5/);
    // Kişisel veri yok.
    expect(metin).not.toMatch(/@ornek\.test|Yalnız A|Ortak/);
    expect(alanOzeti(s, "yok-boyle-alan", medya)).toBeNull();

    const sonuc = alanSil(s, "silinecek", medya)!;
    expect(sonuc.silinenKullaniciIdleri.sort()).toEqual([yalnizA, yoneticiA].sort());
    expect(sonuc.silinenDosya).toBe(5);
    expect(fs.existsSync(path.join(medya, a.t))).toBe(false);

    const d = dogrula(s, a.t, sonuc.silinenKullaniciIdleri, medya);
    expect(d.temiz).toBe(true);
    expect(Object.keys(d.tablolar)).toEqual(expect.arrayContaining(["leads", "sohbetler", "sohbet_mesajlari", "sohbet_medyalari", "kampanyalar", "memberships"]));
    expect(dogrulamaMetni(d).at(-1)).toMatch(/hiçbir satır ve dosya kalmadı/);
    expect(say(s, "select count(*) n from tenants where id = ?", a.t)).toBe(0);

    // Hesaplar: yalnızca A'daki iki kişi silindi (oturum ve giriş bilgileriyle); ortak ve B yöneticisi duruyor.
    for (const u of [yoneticiA, yalnizA]) {
      expect(say(s, 'select count(*) n from "user" where id = ?', u)).toBe(0);
      expect(say(s, "select count(*) n from session where user_id = ?", u)).toBe(0);
      expect(say(s, "select count(*) n from account where user_id = ?", u)).toBe(0);
    }
    for (const u of [ortak, yoneticiB]) {
      expect(say(s, 'select count(*) n from "user" where id = ?', u)).toBe(1);
      expect(say(s, "select count(*) n from session where user_id = ?", u)).toBe(1);
    }
    expect(say(s, "select count(*) n from memberships where user_id = ?", ortak)).toBe(1);
    expect(s.prepare("select tenant_id, tanimlayan from gecici_sifreler where user_id = ?").get(ortak)).toEqual({ tenant_id: null, tanimlayan: null });

    // B'ye dokunulmadı: satırlar ve dosyalar aynı. (Ortak kişinin B üyeliği zaten öncesinde vardı.)
    expect(tablolarOnce(b.t)).toEqual(bOnce);
    expect(fs.readdirSync(path.join(medya, b.t, "2026-12")).length).toBe(bDosyalari);
    expect(alanSil(s, "silinecek", medya)).toBeNull();
    s.close();
  });

  it("doğrulama kalan satırı yakalar", () => {
    const { sqlite: s } = veritabaniKur("dogrulama");
    const y = kullanici(s, "Y");
    const { t } = alanKur(s, "yarim", y, path.join(gecici, "medya-dogrulama"));
    const d = dogrula(s, t, [y], path.join(gecici, "medya-dogrulama"));
    expect(d.temiz).toBe(false);
    expect(d.tablolar.leads).toBe(3);
    expect(dogrulamaMetni(d).at(-1)).toMatch(/HATA/);
    s.close();
  });
});

describe("npm run alan-sil (betik)", { timeout: 90_000 }, () => {
  const yedekKlasoru = path.join(gecici, "gunluk-yedek");
  const medya = path.join(gecici, "medya-betik");

  function calistir(args: string[], databasePath: string, girdi = "") {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_PATH: databasePath,
      MEDYA_KLASORU: medya,
      YEDEK_KLASORU: yedekKlasoru,
      TSX_TSCONFIG_PATH: path.join(KOK, "tsconfig.json"),
    };
    for (const k of Object.keys(env)) if (k.startsWith("VITEST")) delete env[k];
    try {
      const cikti = execFileSync(
        process.execPath,
        ["--import", pathToFileURL(path.join(KOK, "node_modules", "tsx", "dist", "loader.mjs")).href, path.join(KOK, "scripts", "alan-sil.ts"), ...args],
        { cwd: gecici, env, encoding: "utf8", stdio: "pipe", input: girdi },
      );
      return { kod: 0, cikti };
    } catch (h) {
      const e = h as { status: number; stdout: string; stderr: string };
      return { kod: e.status, cikti: `${e.stdout ?? ""}${e.stderr ?? ""}` };
    }
  }

  it("argüman yoksa kullanım; veritabanı yoksa oluşturmadan durur", () => {
    const yok = path.join(gecici, "yok", "crm.db");
    const k = calistir([], yok);
    expect(k.kod).toBe(1);
    expect(k.cikti).toContain("Kullanım: npm run alan-sil -- <tenant-slug>");
    const r = calistir(["ege"], yok);
    expect(r.kod).toBe(1);
    expect(r.cikti).toContain(`Veritabanı yok, oluşturulmadı: ${yok}`);
    expect(fs.existsSync(path.dirname(yok))).toBe(false);
  });

  it("yanlış onayda hiçbir şey silinmez ve yedek alınmaz; doğru onayda önce yedek, sonra silme ve doğrulama", () => {
    const { yol, sqlite: s } = veritabaniKur("betik");
    const y = kullanici(s, "Y");
    const { t } = alanKur(s, "betik-alan", y, medya);
    s.close();

    const bilinmeyen = calistir(["olmayan"], yol);
    expect(bilinmeyen.kod).toBe(1);
    expect(bilinmeyen.cikti).toMatch(/bulunamadı/);

    for (const girdi of ["yanlis\n", ""]) {
      const r = calistir(["betik-alan"], yol, girdi);
      expect(r.kod).toBe(1);
      expect(r.cikti).toContain(`Veritabanı: ${yol}`);
      expect(r.cikti).toMatch(/Kayıt \(çöptekiler dahil\)\s+3/);
      expect(r.cikti).toContain("Onaylanmadı; hiçbir şey silinmedi.");
    }
    expect(fs.existsSync(yedekKlasoru)).toBe(false);
    const kontrol = new Database(yol, { readonly: true });
    expect(say(kontrol, "select count(*) n from leads where tenant_id = ?", t)).toBe(3);
    kontrol.close();
    expect(fs.existsSync(path.join(medya, t))).toBe(true);

    const r = calistir(["betik-alan"], yol, "betik-alan\n");
    expect(r.cikti).toMatch(/Yedek alındı: .*betik-.*\.db\.gz/);
    expect(r.cikti).toContain("Tamam: çalışma alanına ait hiçbir satır ve dosya kalmadı.");
    expect(r.kod).toBe(0);
    expect(r.cikti.indexOf("Yedek alındı")).toBeLessThan(r.cikti.indexOf("Silindi:"));
    const yedekler = fs.readdirSync(yedekKlasoru).filter((d) => d.endsWith(".db.gz"));
    expect(yedekler).toHaveLength(1);
    expect(fs.existsSync(path.join(medya, t))).toBe(false);

    const sonra = new Database(yol, { readonly: true });
    expect(say(sonra, "select count(*) n from tenants where id = ?", t)).toBe(0);
    expect(say(sonra, "select count(*) n from leads where tenant_id = ?", t)).toBe(0);
    expect(say(sonra, 'select count(*) n from "user" where id = ?', y)).toBe(0);
    sonra.close();
  });
});
