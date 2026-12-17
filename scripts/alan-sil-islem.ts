// npm run alan-sil işlemleri (saf; testler doğrudan çağırır). Çağıran veritabanını yazılabilir ve foreign_keys = ON
// açar; onay ve yedek betikte (scripts/alan-sil.ts) yapılır.
//
// Silinenler: tenant_id sütunu olan BÜTÜN tablolardaki o çalışma alanının satırları (tablolar şemadan okunur; yeni bir
// tablo eklenince kendiliğinden kapsanır), çalışma alanı satırı, diskteki medya dosyaları ve yalnızca bu alana üye olan
// kullanıcı hesapları (oturum ve giriş bilgileriyle). Başka bir alana da üye olan hesaba dokunulmaz; o kişinin bu alanın
// yöneticisinin verdiği geçici şifresi (gecici_sifreler) silinmez, yalnızca alan bağı boşaltılır (ilk girişte yeni
// şifre isteği sürer).
//
// Not: silinen kullanıcının başka alanlarda kalmış satırları (eskiden üye olduğu bir alanda gönderdiği davet, WhatsApp
// günlük listesi) yabancı anahtarın "cascade" kuralıyla birlikte silinir; atıf sütunları (olusturan, kullanici_id …)
// "set null" ile boşalır. Çıktıda kişisel veri yoktur: yalnızca sayılar, çalışma alanının adı ve slug'ı.
import fs from "node:fs";
import path from "node:path";
import type { Database } from "better-sqlite3";

export const ALAN_SIL_KULLANIMI = "Kullanım: npm run alan-sil -- <tenant-slug>";

/** Ayrı işlenen tablolar: çalışma alanının kendisi ve kullanıcıya ait geçici şifre. */
const OZEL_TABLOLAR = new Set(["tenants", "gecici_sifreler"]);

export function argumanCoz(argv: string[]): { slug: string } | { hata: string } {
  const [slug, ...fazla] = argv;
  if (!slug || slug.startsWith("-") || fazla.length) return { hata: ALAN_SIL_KULLANIMI };
  return { slug };
}

/** tenant_id sütunu olan tablolar (şemadan; alfabetik). */
export function kiraciTablolari(sqlite: Database): string[] {
  return (
    sqlite
      .prepare(
        `select m.name from sqlite_master m, pragma_table_info(m.name) p
         where m.type = 'table' and m.name not like 'sqlite_%' and p.name = 'tenant_id' order by m.name`,
      )
      .all() as { name: string }[]
  ).map((r) => r.name);
}

const tablo = (ad: string) => `"${ad.replace(/"/g, '""')}"`;

/** Diskteki medya dosyaları (tam yol): "<kök>/<tenant>/" altındakiler ve satırlarda yolu kayıtlı olup klasör dışında kalanlar. */
export function medyaDosyalari(sqlite: Database, tenantId: string, medyaKoku: string): string[] {
  const kok = path.resolve(medyaKoku);
  const icinde = (tam: string) => tam.startsWith(kok + path.sep);
  const sonuc = new Set<string>();
  const klasor = alanMedyaKlasoru(tenantId, kok);
  const gez = (k: string) => {
    let girdiler: fs.Dirent[];
    try {
      girdiler = fs.readdirSync(k, { withFileTypes: true });
    } catch {
      return;
    }
    for (const g of girdiler) {
      const tam = path.join(k, g.name);
      if (g.isDirectory()) gez(tam);
      else sonuc.add(tam);
    }
  };
  if (klasor) gez(klasor);
  const yollar = sqlite.prepare("select yol from sohbet_medyalari where tenant_id = ? and yol is not null").all(tenantId) as { yol: string }[];
  for (const { yol } of yollar) {
    const tam = path.resolve(kok, yol);
    if (icinde(tam) && fs.existsSync(tam)) sonuc.add(tam);
  }
  return [...sonuc].sort();
}

/** Çalışma alanının medya klasörü ("<kök>/<tenant>"); kimlik tek, güvenli bir klasör adı değilse null. */
function alanMedyaKlasoru(tenantId: string, kok: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(tenantId)) return null;
  return path.join(path.resolve(kok), tenantId);
}

export type AlanOzeti = {
  tenantId: string;
  ad: string;
  slug: string;
  kayit: number;
  copKayit: number;
  sohbet: number;
  copSohbet: number;
  mesaj: number;
  medyaKaydi: number;
  medyaDosyasi: number;
  uye: number;
  kampanya: number;
  sablon: number;
  whatsappBaglantisi: number;
  saglayiciAnahtari: number;
  denetimKaydi: number;
  davet: number;
  /** Yalnızca bu alana üye olan, silinecek hesaplar. */
  silinecekKullanici: number;
  /** Başka bir alana da üye olan, dokunulmayacak hesaplar. */
  kalanKullanici: number;
  /** tenant_id'li her tablodaki satır sayısı (çalışma alanı satırı hariç). */
  tablolar: Record<string, number>;
  toplamSatir: number;
};

function silinecekKullanicilar(sqlite: Database, tenantId: string): string[] {
  return (
    sqlite
      .prepare(
        `select m.user_id id from memberships m where m.tenant_id = ?
         and not exists (select 1 from memberships o where o.user_id = m.user_id and o.tenant_id <> m.tenant_id)
         order by m.user_id`,
      )
      .all(tenantId) as { id: string }[]
  ).map((r) => r.id);
}

/** Silinecekler. Slug yoksa null. Yalnızca okur. */
export function alanOzeti(sqlite: Database, slug: string, medyaKoku: string): AlanOzeti | null {
  const k = sqlite.prepare("select id, ad from tenants where slug = ?").get(slug) as { id: string; ad: string } | undefined;
  if (!k) return null;
  const say = (sorgu: string) => (sqlite.prepare(sorgu).get(k.id) as { n: number }).n;
  const tablolar: Record<string, number> = {};
  for (const t of kiraciTablolari(sqlite)) {
    if (t === "tenants") continue;
    tablolar[t] = say(`select count(*) n from ${tablo(t)} where tenant_id = ?`);
  }
  const uye = tablolar.memberships ?? 0;
  const silinecek = silinecekKullanicilar(sqlite, k.id).length;
  return {
    tenantId: k.id,
    ad: k.ad,
    slug,
    kayit: tablolar.leads ?? 0,
    copKayit: say("select count(*) n from leads where tenant_id = ? and silindi_tarihi is not null"),
    sohbet: tablolar.sohbetler ?? 0,
    copSohbet: say("select count(*) n from sohbetler where tenant_id = ? and silindi_tarihi is not null"),
    mesaj: tablolar.sohbet_mesajlari ?? 0,
    medyaKaydi: tablolar.sohbet_medyalari ?? 0,
    medyaDosyasi: medyaDosyalari(sqlite, k.id, medyaKoku).length,
    uye,
    kampanya: tablolar.kampanyalar ?? 0,
    sablon: tablolar.whatsapp_sablonlari ?? 0,
    whatsappBaglantisi: tablolar.whatsapp_baglantilari ?? 0,
    saglayiciAnahtari: tablolar.saglayici_ayarlari ?? 0,
    denetimKaydi: tablolar.denetim_kayitlari ?? 0,
    davet: tablolar.invitations ?? 0,
    silinecekKullanici: silinecek,
    kalanKullanici: uye - silinecek,
    tablolar,
    toplamSatir: Object.values(tablolar).reduce((t, n) => t + n, 0) + 1,
  };
}

export type SilmeSonucu = {
  ozet: AlanOzeti;
  silinenKullaniciIdleri: string[];
  silinenDosya: number;
  silinemeyenDosya: string[];
};

/**
 * Çalışma alanını tek işlemde siler, ardından medya dosyalarını. Slug yoksa null. Sayılar silme anındaki durumdur
 * (özet ile onay arasında gelen yeni satırlar da silinir).
 */
export function alanSil(sqlite: Database, slug: string, medyaKoku: string): SilmeSonucu | null {
  const islem = sqlite.transaction(() => {
    const ozet = alanOzeti(sqlite, slug, medyaKoku);
    if (!ozet) return null;
    const t = ozet.tenantId;
    const kullanicilar = silinecekKullanicilar(sqlite, t);
    const dosyalar = medyaDosyalari(sqlite, t, medyaKoku);
    const idler = JSON.stringify(kullanicilar);
    const kullaniciKosulu = "user_id in (select value from json_each(?))";

    // Başka alanda kalan kişinin geçici şifresi sürer; yalnızca bu alanla bağı boşalır.
    sqlite.prepare(`delete from gecici_sifreler where ${kullaniciKosulu}`).run(idler);
    sqlite.prepare("update gecici_sifreler set tenant_id = null where tenant_id = ?").run(t);
    // Önce çocuk tablolar (bağımlı satırlar cascade ile zaten gider; açık silme foreign_keys kapalı olsa da yeter).
    const tablolar = kiraciTablolari(sqlite).filter((x) => !OZEL_TABLOLAR.has(x));
    for (const x of tablolar) sqlite.prepare(`delete from ${tablo(x)} where tenant_id = ?`).run(t);
    for (const x of ["session", "account"]) sqlite.prepare(`delete from ${tablo(x)} where ${kullaniciKosulu}`).run(idler);
    sqlite.prepare(`delete from "user" where id in (select value from json_each(?))`).run(idler);
    sqlite.prepare("delete from tenants where id = ?").run(t);
    return { ozet, kullanicilar, dosyalar };
  });
  const s = islem.immediate();
  if (!s) return null;

  let silinenDosya = 0;
  const silinemeyenDosya: string[] = [];
  for (const d of s.dosyalar) {
    try {
      fs.rmSync(d, { force: true });
      silinenDosya++;
    } catch {
      silinemeyenDosya.push(d);
    }
  }
  const klasor = alanMedyaKlasoru(s.ozet.tenantId, medyaKoku);
  if (klasor) {
    try {
      fs.rmSync(klasor, { recursive: true, force: true });
    } catch {
      // boş kalan klasör: günlük bakım dosyaları zaten siler
    }
  }
  return { ozet: s.ozet, silinenKullaniciIdleri: s.kullanicilar, silinenDosya, silinemeyenDosya };
}

export type Dogrulama = {
  tablolar: Record<string, number>;
  calismaAlani: number;
  kullanici: number;
  medyaDosyasi: number;
  temiz: boolean;
};

/** Silmeden sonra: o alana ait kalan satırlar, silinen hesaplar ve medya dosyaları (hepsi 0 olmalı). */
export function dogrula(sqlite: Database, tenantId: string, kullaniciIdleri: string[], medyaKoku: string): Dogrulama {
  const tablolar: Record<string, number> = {};
  for (const t of kiraciTablolari(sqlite)) {
    if (t === "tenants") continue;
    tablolar[t] = (sqlite.prepare(`select count(*) n from ${tablo(t)} where tenant_id = ?`).get(tenantId) as { n: number }).n;
  }
  const calismaAlani = (sqlite.prepare("select count(*) n from tenants where id = ?").get(tenantId) as { n: number }).n;
  const kullanici = (
    sqlite.prepare(`select count(*) n from "user" where id in (select value from json_each(?))`).get(JSON.stringify(kullaniciIdleri)) as { n: number }
  ).n;
  const medyaDosyasi = medyaDosyalari(sqlite, tenantId, medyaKoku).length;
  const temiz = calismaAlani === 0 && kullanici === 0 && medyaDosyasi === 0 && Object.values(tablolar).every((n) => n === 0);
  return { tablolar, calismaAlani, kullanici, medyaDosyasi, temiz };
}

// --- Okunur metin ---

const sayiYaz = (n: number) => n.toLocaleString("tr-TR");
const satir = (ad: string, n: number) => `  ${ad.padEnd(44)}${sayiYaz(n).padStart(9)}`;

export function ozetMetni(o: AlanOzeti): string[] {
  return [
    `Silinecek çalışma alanı: ${o.ad} (${o.slug})`,
    satir("Kayıt (çöptekiler dahil)", o.kayit),
    satir("  çöp kutusunda", o.copKayit),
    satir("Sohbet (çöptekiler dahil)", o.sohbet),
    satir("  çöp kutusunda", o.copSohbet),
    satir("Mesaj", o.mesaj),
    satir("Medya kaydı", o.medyaKaydi),
    satir("Medya dosyası (diskte)", o.medyaDosyasi),
    satir("Üye", o.uye),
    satir("Kampanya", o.kampanya),
    satir("WhatsApp şablonu", o.sablon),
    satir("WhatsApp bağlantısı (şifreli anahtarlarıyla)", o.whatsappBaglantisi),
    satir("Sağlayıcı anahtarı (SMTP / SMS, şifreli)", o.saglayiciAnahtari),
    satir("Denetim kaydı", o.denetimKaydi),
    satir("Davet", o.davet),
    satir("Silinecek kullanıcı hesabı", o.silinecekKullanici),
    satir("Kalan hesap (başka alana da üye)", o.kalanKullanici),
    satir("Toplam satır (tüm tablolar)", o.toplamSatir),
  ];
}

export function dogrulamaMetni(d: Dogrulama): string[] {
  return [
    "Doğrulama (silmeden sonra kalan):",
    ...Object.entries(d.tablolar).map(([t, n]) => satir(t, n)),
    satir("tenants (çalışma alanı satırı)", d.calismaAlani),
    satir("Silinen kullanıcı hesapları", d.kullanici),
    satir("Medya dosyası (diskte)", d.medyaDosyasi),
    d.temiz ? "Tamam: çalışma alanına ait hiçbir satır ve dosya kalmadı." : "HATA: yukarıda 0 olmayan satırlar kaldı.",
  ];
}
