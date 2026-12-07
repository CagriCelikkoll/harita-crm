"use server";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { YAKIN_YONETICI_HATASI, geciciSifreUret } from "@/lib/gecici-sifre";
import { ROLLER, ROL_ADLARI } from "@/lib/sabitler";
import { postaciAl } from "@/server/eposta/postaci";
import { sayfaBaglami } from "@/server/oturum";
import { YetkiHatasi } from "@/server/repo/baglam";
import { calismaAlaniGuncelle, davetIptal, davetOlustur, uyeCikar, uyeRoluDegistir, uyeyeGeciciSifreTanimla } from "@/server/repo/calisma-alani";
import { iletiAyarlariGuncelle } from "@/server/repo/ileti-ayarlari";

export type FormDurumu = { hata?: string; tamam?: string; baglanti?: string; geciciSifre?: string };

const yetkiMesaji = (h: unknown): FormDurumu => {
  if (h instanceof YetkiHatasi) return { hata: h.message };
  throw h;
};

/** Çalışma alanı adı (Ayarlar > Çalışma alanı) ya da veri saklama süresi (Ayarlar > Veri saklama); formda olmayan alan değişmez. */
export async function alanGuncelle(_o: FormDurumu, formData: FormData): Promise<FormDurumu> {
  const { ctx } = await sayfaBaglami();
  const sonuc = z
    .object({
      ad: z.string().trim().min(2, "Ad en az 2 karakter olmalı.").max(80).optional(),
      veriSaklamaGun: z
        .string()
        .trim()
        .transform((s) => (s === "" ? null : Number(s)))
        .refine((n) => n === null || (Number.isInteger(n) && n >= 30 && n <= 3650), "Saklama süresi 30–3650 gün olmalı (boş = süresiz).")
        .optional(),
    })
    .refine((d) => d.ad !== undefined || d.veriSaklamaGun !== undefined, "Değiştirilecek bir alan yok.")
    .safeParse(Object.fromEntries(formData));
  if (!sonuc.success) return { hata: sonuc.error.issues[0]?.message };
  try {
    calismaAlaniGuncelle(ctx, sonuc.data);
  } catch (h) {
    return yetkiMesaji(h);
  }
  revalidatePath("/", "layout");
  return { tamam: "Kaydedildi." };
}

/** Gelen kutusu (Ayarlar > Veri saklama): yazışma metni ve medya saklama süresi, okundu bildirimi. Yalnızca yönetici. */
export async function gelenKutusuAyarGuncelle(_o: FormDurumu, formData: FormData): Promise<FormDurumu> {
  const { ctx } = await sayfaBaglami();
  const gun = (alt: number, ad: string) =>
    z
      .string()
      .trim()
      .transform(Number)
      .refine((n) => Number.isInteger(n) && n >= alt && n <= 3650, `${ad} ${alt}–3650 gün olmalı.`);
  const sonuc = z
    .object({
      mesajSaklamaGun: gun(30, "Mesaj saklama süresi"),
      medyaSaklamaGun: gun(7, "Medya saklama süresi"),
      okunduBildirimi: z.literal("on").optional(),
    })
    .safeParse(Object.fromEntries(formData));
  if (!sonuc.success) return { hata: sonuc.error.issues[0]?.message };
  try {
    iletiAyarlariGuncelle(ctx, {
      mesajSaklamaGun: sonuc.data.mesajSaklamaGun,
      medyaSaklamaGun: sonuc.data.medyaSaklamaGun,
      okunduBildirimi: sonuc.data.okunduBildirimi === "on",
    });
  } catch (h) {
    return yetkiMesaji(h);
  }
  revalidatePath("/ayarlar/veri");
  return { tamam: "Kaydedildi." };
}

export async function davetGonder(_o: FormDurumu, formData: FormData): Promise<FormDurumu> {
  const b = await sayfaBaglami();
  const sonuc = z
    .object({ eposta: z.email("Geçerli bir e-posta girin."), rol: z.enum(ROLLER) })
    .safeParse(Object.fromEntries(formData));
  if (!sonuc.success) return { hata: sonuc.error.issues[0]?.message };
  try {
    const davet = davetOlustur(b.ctx, sonuc.data);
    const baglanti = `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/davet/${davet.token}`;
    await postaciAl().gonder({
      kime: davet.eposta,
      konu: `${b.aktif.ad} çalışma alanına davet`,
      metin:
        `${b.oturum.user.name} sizi Harita CRM'deki "${b.aktif.ad}" çalışma alanına ` +
        `${ROL_ADLARI[davet.rol]} olarak davet etti.\n\nDaveti kabul etmek için: ${baglanti}\n\n` +
        `Bağlantı 7 gün geçerlidir.`,
    });
    revalidatePath("/ayarlar", "layout");
    return { tamam: `${davet.eposta} davet edildi. Bağlantıyı paylaşabilirsiniz:`, baglanti };
  } catch (h) {
    return yetkiMesaji(h);
  }
}

export async function davetiIptalEt(formData: FormData) {
  const { ctx } = await sayfaBaglami();
  if (!davetIptal(ctx, String(formData.get("id")))) notFound();
  revalidatePath("/ayarlar", "layout");
}

export async function uyeyiCikar(_o: FormDurumu, formData: FormData): Promise<FormDurumu> {
  const { ctx } = await sayfaBaglami();
  try {
    if (!uyeCikar(ctx, String(formData.get("userId")))) notFound();
  } catch (h) {
    return yetkiMesaji(h);
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Üye çıkarıldı." };
}

/**
 * Yönetici bir üyeye geçici şifre tanımlar (e-posta altyapısı gerekmez). Şifre yalnızca bu yanıtta bir kez gösterilir;
 * üyenin oturumları kapanır, ilk girişte yeni şifre belirlemesi istenir.
 */
export async function geciciSifreTanimla(_o: FormDurumu, formData: FormData): Promise<FormDurumu> {
  const { ctx } = await sayfaBaglami();
  const sifre = geciciSifreUret();
  let sonuc;
  try {
    sonuc = uyeyeGeciciSifreTanimla(ctx, String(formData.get("userId")), await hashPassword(sifre));
  } catch (h) {
    return yetkiMesaji(h);
  }
  switch (sonuc) {
    case "tamam":
      return { tamam: "Geçici şifre tanımlandı; üyenin açık oturumları kapatıldı. Şifreyi üyeye güvenli bir yoldan iletin, bir daha gösterilmez.", geciciSifre: sifre };
    case "kendisi":
      return { hata: "Kendi şifrenizi aşağıdaki \"Şifrenizi değiştirin\" bölümünden değiştirin." };
    case "yonetici":
      return { hata: "Yöneticiler için kullanılamaz; yöneticinin şifresini yalnızca kendisi değiştirebilir." };
    case "yakin-yonetici":
      return { hata: YAKIN_YONETICI_HATASI };
    case "baska-alan":
      return { hata: "Bu kişi başka bir çalışma alanına da üye; şifresini yalnızca kendisi değiştirebilir." };
    case "hesap-yok":
      return { hata: "Bu kişinin e-posta ve şifreyle giriş hesabı yok." };
    default:
      notFound();
  }
}

/** Yönetici, bu çalışma alanındaki birinin rolünü değiştirir. Son yönetici üyeye düşürülemez. */
export async function rolDegistir(_o: FormDurumu, formData: FormData): Promise<FormDurumu> {
  const { ctx } = await sayfaBaglami();
  const sonuc = z.object({ userId: z.string().min(1), rol: z.enum(ROLLER) }).safeParse(Object.fromEntries(formData));
  if (!sonuc.success) return { hata: sonuc.error.issues[0]?.message ?? "Geçersiz rol." };
  try {
    const r = uyeRoluDegistir(ctx, sonuc.data.userId, sonuc.data.rol);
    if (r === "bulunamadi") return { hata: "Bu kişi bu çalışma alanında değil." };
    if (r === "ayni") return { tamam: "Rol zaten bu." };
  } catch (h) {
    return yetkiMesaji(h);
  }
  revalidatePath("/ayarlar/ekip");
  return { tamam: "Rol güncellendi." };
}
