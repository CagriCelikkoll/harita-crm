// Sunucu komutu (npm run sifre-sifirla): e-posta ile kullanıcı bulunur, geçici şifre yazılır, oturumlar kapanır.
// Şifrenin kendisi bu modülde loglanmaz; çağıran yalnızca başarıdan sonra bir kez ekrana yazar.
import { and, eq, sql } from "drizzle-orm";
import { DENETIM_SUNUCU_SIFRE } from "@/lib/denetim";
import { db } from "../../db";
import { account, denetimKayitlari, geciciSifreler, memberships, session, user } from "../../db/schema";

export type SifreSifirlaSonucu =
  | { tamam: true; ad: string; eposta: string; denetim: number }
  | { tamam: false; hata: string };

/**
 * Yöneticiler dahil herkes. İlk girişte yeni şifre istenir (gecici_sifreler). Üye olduğu her çalışma alanının
 * denetim kaydına "sunucudan sıfırlandı" yazılır; şifre yazılmaz. Kullanıcı yoksa hiçbir şey değişmez.
 */
export function sunucudanSifreSifirla(eposta: string, sifreOzeti: string, simdi = new Date()): SifreSifirlaSonucu {
  const email = eposta.trim().toLowerCase();
  if (!email) return { tamam: false, hata: "E-posta gerekli. Kullanım: npm run sifre-sifirla -- <eposta>" };
  return db.transaction((tx) => {
    const bulunan = tx
      .select({ id: user.id, ad: user.name, email: user.email })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .all();
    if (bulunan.length === 0) return { tamam: false, hata: `Bu e-posta ile kullanıcı yok: ${email}` };
    if (bulunan.length > 1) return { tamam: false, hata: `Bu e-posta birden fazla kullanıcıya ait: ${email}` };
    const kisi = bulunan[0];
    const guncellenen = tx
      .update(account)
      .set({ password: sifreOzeti, updatedAt: simdi })
      .where(and(eq(account.userId, kisi.id), eq(account.providerId, "credential")))
      .returning({ id: account.id })
      .all().length;
    if (!guncellenen) return { tamam: false, hata: "Bu kullanıcının e-posta ve şifreyle giriş hesabı yok." };
    tx.delete(session).where(eq(session.userId, kisi.id)).run();
    tx.insert(geciciSifreler)
      .values({ userId: kisi.id, tanimlayan: null, tenantId: null, tarih: simdi })
      .onConflictDoUpdate({ target: geciciSifreler.userId, set: { tanimlayan: null, tenantId: null, tarih: simdi } })
      .run();
    const alanlar = tx.select({ tenantId: memberships.tenantId }).from(memberships).where(eq(memberships.userId, kisi.id)).all();
    for (const alan of alanlar) {
      tx.insert(denetimKayitlari)
        .values({
          id: crypto.randomUUID(),
          tenantId: alan.tenantId,
          kullaniciId: null,
          kullaniciAdi: "sunucu",
          olay: DENETIM_SUNUCU_SIFRE,
          deger: kisi.id,
          aciklama: `${kisi.ad} için şifre sunucudan sıfırlandı; oturumları kapatıldı.`,
          tarih: simdi,
        })
        .run();
    }
    return { tamam: true, ad: kisi.ad, eposta: kisi.email, denetim: alanlar.length };
  });
}
