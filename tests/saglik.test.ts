// Sağlık ucu (GET /api/saglik): veritabanı, işçi nabzı, son günlük yedek ve disk. Dışarıya yalnızca { durum } (200/503);
// ayrıntı yalnızca sunucunun kendisinden gelen isteğe (Host yerel ve X-Forwarded-For yok).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isciKilidiAl, isciKilidiBirak } from "@/server/repo/sistem/isci";
import { SON_CEKME_AZAMI_BAYT } from "@/server/dis-yedek";
import { DIS_ARSIV_YAS_SINIRI_MS, DIS_CEKME_YAS_SINIRI_MS, disYedekGirdisiOku, saglikDegerlendir, saglikGirdisiTopla, yerelIstekMi, type SaglikGirdisi } from "@/server/servisler/saglik";
import { GET } from "@/app/api/saglik/route";

const SIMDI = new Date("2026-11-15T10:00:00.000Z");
const DAKIKA = 60_000;
const GB = 1024 ** 3;
const GUN = 24 * 3600_000;
const tazeArsiv = new Date(SIMDI.getTime() - 3600_000);
function disKurulu(ek: Partial<Extract<SaglikGirdisi["disYedek"], { kurulu: true }>> = {}): Extract<SaglikGirdisi["disYedek"], { kurulu: true }> {
  return { kurulu: true, sonCekme: new Date(SIMDI.getTime() - GUN), sonArsiv: tazeArsiv, ...ek };
}
const iyi: SaglikGirdisi = {
  veritabani: true,
  isciSonNabiz: new Date(SIMDI.getTime() - DAKIKA),
  sonYedek: new Date(SIMDI.getTime() - 3 * 3600_000),
  disk: { bos: 20 * GB, toplam: 40 * GB },
  disYedek: disKurulu(),
};
const durumu = (g: Partial<SaglikGirdisi>, ad: string) =>
  saglikDegerlendir({ ...iyi, ...g }, SIMDI).kontroller.find((k) => k.ad === ad)!.durum;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("saglikDegerlendir", () => {
  it("hepsi iyiyse ok", () => {
    expect(saglikDegerlendir(iyi, SIMDI)).toMatchObject({ durum: "ok" });
  });

  it("veritabanı cevap vermiyor → sorunlu", () => {
    expect(saglikDegerlendir({ ...iyi, veritabani: false }, SIMDI).durum).toBe("sorunlu");
  });

  it("işçi: hiç çalışmamış ya da son nabız 5 dakikadan eski → sorunlu", () => {
    expect(durumu({ isciSonNabiz: null }, "isci")).toBe("sorunlu");
    expect(durumu({ isciSonNabiz: new Date(SIMDI.getTime() - 5 * DAKIKA) }, "isci")).toBe("ok");
    expect(durumu({ isciSonNabiz: new Date(SIMDI.getTime() - 5 * DAKIKA - 1) }, "isci")).toBe("sorunlu");
  });

  it("yedek: klasör tanımlı değilse atlanır; hiç yoksa ya da 26 saatten eskiyse sorunlu", () => {
    expect(durumu({ sonYedek: undefined }, "yedek")).toBe("atlandi");
    expect(saglikDegerlendir({ ...iyi, sonYedek: undefined }, SIMDI).durum).toBe("ok");
    expect(durumu({ sonYedek: null }, "yedek")).toBe("sorunlu");
    expect(durumu({ sonYedek: new Date(SIMDI.getTime() - 26 * 3600_000) }, "yedek")).toBe("ok");
    expect(durumu({ sonYedek: new Date(SIMDI.getTime() - 26 * 3600_000 - 1) }, "yedek")).toBe("sorunlu");
  });

  it("dış yedek: kurulmamış, 8 günden eski ya da okunamayan işaret 503 yapmaz", () => {
    expect(durumu({ disYedek: { kurulu: false } }, "dis_yedek")).toBe("kurulmadi");
    expect(saglikDegerlendir({ ...iyi, disYedek: { kurulu: false } }, SIMDI).durum).toBe("ok");

    expect(durumu({ disYedek: disKurulu({ sonCekme: null }) }, "dis_yedek")).toBe("uyari");
    expect(durumu({ disYedek: disKurulu({ sonCekme: new Date(SIMDI.getTime() - DIS_CEKME_YAS_SINIRI_MS) }) }, "dis_yedek")).toBe("ok");
    expect(durumu({ disYedek: disKurulu({ sonCekme: new Date(SIMDI.getTime() - DIS_CEKME_YAS_SINIRI_MS - 1) }) }, "dis_yedek")).toBe("uyari");
    const eski = saglikDegerlendir({ ...iyi, disYedek: disKurulu({ sonCekme: new Date(SIMDI.getTime() - 9 * GUN) }) }, SIMDI);
    expect(eski.durum).toBe("ok");
    expect(eski.kontroller.find((k) => k.ad === "dis_yedek")?.ayrinti).toBe("son çekme 9 gün önce");

    const bozuk = saglikDegerlendir({ ...iyi, disYedek: disKurulu({ sonCekme: null, cekmeHatasi: "okunamadi" }) }, SIMDI);
    expect(bozuk.kontroller.find((k) => k.ad === "dis_yedek")?.durum).toBe("hata");
    expect(bozuk.durum).toBe("ok");
  });

  it("şifreli arşiv 26 saatten eskiyse uyarı; çekme ile arşivden kötü olanı döner", () => {
    const sinir = new Date(SIMDI.getTime() - DIS_ARSIV_YAS_SINIRI_MS);
    const eskiArsiv = new Date(sinir.getTime() - 1);
    expect(durumu({ disYedek: disKurulu({ sonArsiv: sinir }) }, "dis_yedek")).toBe("ok");

    const arsiv = saglikDegerlendir({ ...iyi, disYedek: disKurulu({ sonArsiv: eskiArsiv }) }, SIMDI);
    expect(arsiv.kontroller.find((k) => k.ad === "dis_yedek")).toMatchObject({ durum: "uyari", ayrinti: "şifreli arşiv üretilmiyor" });
    expect(arsiv.durum).toBe("ok");

    const yok = saglikDegerlendir({ ...iyi, disYedek: disKurulu({ sonArsiv: null }) }, SIMDI);
    expect(yok.kontroller.find((k) => k.ad === "dis_yedek")?.ayrinti).toBe("şifreli arşiv üretilmiyor");
    expect(yok.durum).toBe("ok");

    const ikisi = saglikDegerlendir({ ...iyi, disYedek: disKurulu({ sonCekme: new Date(SIMDI.getTime() - 9 * GUN), sonArsiv: eskiArsiv }) }, SIMDI);
    expect(ikisi.kontroller.find((k) => k.ad === "dis_yedek")).toMatchObject({
      durum: "uyari",
      ayrinti: "şifreli arşiv üretilmiyor; son çekme 9 gün önce",
    });
    expect(ikisi.durum).toBe("ok");

    const gelecek = saglikDegerlendir({ ...iyi, disYedek: disKurulu({ sonCekme: null, cekmeHatasi: "gelecek", sonArsiv: eskiArsiv }) }, SIMDI);
    const satir = gelecek.kontroller.find((k) => k.ad === "dis_yedek");
    expect(satir?.durum).toBe("hata");
    expect(satir?.ayrinti).toContain("gelecekte");
    expect(satir?.ayrinti).toContain("şifreli arşiv üretilmiyor");
    expect(gelecek.durum).toBe("ok");
  });

  it("disk: %5'ten az ya da 1 GB'tan az boş yer → sorunlu; ölçülemezse atlanır", () => {
    expect(durumu({ disk: { bos: 1.9 * GB, toplam: 40 * GB } }, "disk")).toBe("sorunlu"); // %4,75
    expect(durumu({ disk: { bos: 0.9 * GB, toplam: 4 * GB } }, "disk")).toBe("sorunlu"); // %22 ama < 1 GB
    expect(durumu({ disk: { bos: 2 * GB, toplam: 40 * GB } }, "disk")).toBe("ok");
    expect(durumu({ disk: null }, "disk")).toBe("atlandi");
  });
});

describe("disYedekGirdisiOku", () => {
  let klasor = "";
  afterEach(() => {
    if (klasor) fs.rmSync(klasor, { recursive: true, force: true });
    klasor = "";
  });

  it("işaretin içeriği okunur; saat damgası, büyük dosya ve gelecek tarih sağlığı kandırmaz", () => {
    klasor = fs.mkdtempSync(path.join(os.tmpdir(), "harita-dis-saglik-"));
    const anahtar = path.join(klasor, "anahtar.asc");
    const dis = path.join(klasor, "dis");
    fs.mkdirSync(dis);
    const ortam: NodeJS.ProcessEnv = { ...process.env, YEDEK_KLASORU: klasor, DIS_YEDEK_ACIK_ANAHTAR: anahtar };
    delete ortam.DIS_YEDEK_KLASORU;

    expect(disYedekGirdisiOku(ortam, klasor).kurulu).toBe(false);

    fs.writeFileSync(anahtar, "acik anahtar");
    expect(disYedekGirdisiOku(ortam, klasor, SIMDI)).toEqual({ kurulu: true, sonCekme: null, sonArsiv: null });

    const isaret = path.join(dis, ".son-cekme");
    fs.writeFileSync(isaret, "");
    expect(disYedekGirdisiOku(ortam, klasor, SIMDI)).toEqual({ kurulu: true, sonCekme: null, sonArsiv: null });

    fs.writeFileSync(isaret, "2026-11-14T10:00:00.000Z\n");
    const eskiDamga = new Date(SIMDI.getTime() - 30 * GUN);
    fs.utimesSync(isaret, eskiDamga, eskiDamga);
    const taze = disYedekGirdisiOku(ortam, klasor, SIMDI);
    expect(taze.kurulu && taze.sonCekme?.toISOString()).toBe("2026-11-14T10:00:00.000Z");
    expect(taze.kurulu && taze.cekmeHatasi).toBeUndefined();

    const arsiv = path.join(dis, "harita-20261114.tar.gpg");
    fs.writeFileSync(arsiv, "x");
    const eskiArsiv = new Date(SIMDI.getTime() - DIS_ARSIV_YAS_SINIRI_MS - 1);
    fs.utimesSync(arsiv, eskiArsiv, eskiArsiv);
    const girdi = disYedekGirdisiOku(ortam, klasor, SIMDI);
    const sonuc = saglikDegerlendir({ ...iyi, disYedek: girdi }, SIMDI);
    expect(sonuc.kontroller.find((k) => k.ad === "dis_yedek")).toMatchObject({ durum: "uyari", ayrinti: "şifreli arşiv üretilmiyor" });
    expect(sonuc.durum).toBe("ok");
    expect(JSON.stringify(sonuc)).not.toContain(klasor);

    fs.utimesSync(arsiv, SIMDI, SIMDI);
    fs.writeFileSync(isaret, "2099-01-01T00:00:00.0000000Z\n");
    const gelecek = disYedekGirdisiOku(ortam, klasor, SIMDI);
    expect(gelecek.kurulu && gelecek.cekmeHatasi).toBe("gelecek");
    expect(saglikDegerlendir({ ...iyi, disYedek: gelecek }, SIMDI).durum).toBe("ok");

    fs.writeFileSync(isaret, "x".repeat(SON_CEKME_AZAMI_BAYT));
    expect(disYedekGirdisiOku(ortam, klasor, SIMDI)).toMatchObject({ cekmeHatasi: "bicim" });
    fs.writeFileSync(isaret, "x".repeat(SON_CEKME_AZAMI_BAYT + 1));
    expect(disYedekGirdisiOku(ortam, klasor, SIMDI)).toMatchObject({ cekmeHatasi: "buyuk" });

    fs.rmSync(isaret);
    fs.rmSync(arsiv);
    fs.mkdirSync(isaret);
    expect(disYedekGirdisiOku(ortam, klasor, SIMDI)).toEqual({ kurulu: true, sonCekme: null, sonArsiv: null, cekmeHatasi: "okunamadi" });
  });

  it("YEDEK_KLASORU yokken varsayılan /etc yoluna bakılmaz", () => {
    expect(disYedekGirdisiOku({} as NodeJS.ProcessEnv, undefined)).toEqual({ kurulu: false });
    const girdi = saglikGirdisiTopla({} as NodeJS.ProcessEnv).disYedek;
    expect(girdi).toEqual({ kurulu: false });
  });
});

describe("yerelIstekMi", () => {
  const b = (o: Record<string, string>) => new Headers(o);
  it("yalnızca Host'u yerel ve X-Forwarded-For'u yalnızca loopback olan istek yereldir", () => {
    expect(yerelIstekMi(b({ host: "127.0.0.1:3000" }))).toBe(true);
    expect(yerelIstekMi(b({ host: "localhost:3000" }))).toBe(true);
    expect(yerelIstekMi(b({ host: "[::1]:3000" }))).toBe(true);
    // next start bağlantının adresini ekler.
    expect(yerelIstekMi(b({ host: "127.0.0.1:3000", "x-forwarded-for": "127.0.0.1" }))).toBe(true);
    expect(yerelIstekMi(b({ host: "127.0.0.1:3000", "x-forwarded-for": "::ffff:127.0.0.1, ::1" }))).toBe(true);
    expect(yerelIstekMi(b({ host: "127.0.0.1:3000", "x-forwarded-for": "203.0.113.7" }))).toBe(false);
    expect(yerelIstekMi(b({ host: "127.0.0.1:3000", "x-forwarded-for": "203.0.113.7, 127.0.0.1" }))).toBe(false);
    expect(yerelIstekMi(b({ host: "127.0.0.1:3000", "x-forwarded-for": "127.0.0.1.saldirgan.test" }))).toBe(false);
    // Caddy'den gelen istek: Host alan adı (X-Forwarded-For'a 127.0.0.1 yazılsa bile).
    expect(yerelIstekMi(b({ host: "deneme.bursalidagitim.com", "x-forwarded-for": "127.0.0.1" }))).toBe(false);
    expect(yerelIstekMi(b({ host: "localhost", forwarded: "for=203.0.113.7" }))).toBe(false);
    expect(yerelIstekMi(b({ host: "deneme.bursalidagitim.com" }))).toBe(false);
    expect(yerelIstekMi(b({}))).toBe(false);
  });
});

describe("GET /api/saglik", () => {
  const disaridan = () =>
    new Request("https://deneme.bursalidagitim.com/api/saglik", { headers: { host: "deneme.bursalidagitim.com", "x-forwarded-for": "203.0.113.7" } });
  const yerelden = () => new Request("http://127.0.0.1:3000/api/saglik", { headers: { host: "127.0.0.1:3000" } });

  it("işçi hiç çalışmamışsa 503; dışarıya yalnızca durum, sunucuya ayrıntı", async () => {
    const d = GET(disaridan());
    expect(d.status).toBe(503);
    expect(d.headers.get("cache-control")).toBe("no-store");
    expect(await d.json()).toEqual({ durum: "sorunlu" });

    const y = GET(yerelden());
    expect(y.status).toBe(503);
    const govde = (await y.json()) as { kontroller: { ad: string; durum: string }[] };
    expect(govde.kontroller.find((k) => k.ad === "veritabani")?.durum).toBe("ok");
    expect(govde.kontroller.find((k) => k.ad === "isci")?.durum).toBe("sorunlu");
  });

  it("işçi nabzı yeniyse ve yedek klasöründe güncel yedek varsa 200", async () => {
    expect(isciKilidiAl("saglik-testi", 60_000)).toBe(true);
    isciKilidiBirak("saglik-testi");
    const klasor = fs.mkdtempSync(path.join(os.tmpdir(), "harita-crm-saglik-"));
    try {
      vi.stubEnv("YEDEK_KLASORU", klasor);
      // Yedek yok → sorunlu.
      expect(GET(yerelden()).status).toBe(503);
      const damga = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "").replace("Z", "");
      fs.writeFileSync(path.join(klasor, `test-${damga}.db.gz`), "x");
      const y = GET(yerelden());
      const govde = (await y.json()) as { durum: string; kontroller: { ad: string; durum: string }[] };
      // Disk test makinesinde dolu olabilir: yalnızca o kontrol sorunluysa 503 kabul edilir.
      const sorunlu = govde.kontroller.filter((k) => k.durum === "sorunlu").map((k) => k.ad);
      expect(sorunlu.filter((a) => a !== "disk")).toEqual([]);
      expect(y.status).toBe(sorunlu.length ? 503 : 200);
      expect(govde.kontroller.find((k) => k.ad === "yedek")?.durum).toBe("ok");
      // Yanıtta gizli değer ya da yol yok.
      expect(JSON.stringify(govde)).not.toContain(klasor);
      expect(JSON.stringify(govde)).not.toContain(process.env.DATABASE_PATH!);
    } finally {
      fs.rmSync(klasor, { recursive: true, force: true });
    }
  });
});
