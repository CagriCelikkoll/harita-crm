"use server";
// Kullanıcının kendi şifresini değiştirmesi (Ayarlar > Ekip ve roller, ve geçici şifreyle ilk girişte /sifre-degistir).
// Better Auth'un changePassword ucu mevcut şifreyi doğrular; diğer tüm oturumlar kapanır, bu cihaza yeni oturum çerezi
// yazılır (nextCookies). Başarıda yöneticinin tanımladığı geçici şifre işareti kalkar.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { auth } from "@/server/auth";
import { oturumGetir } from "@/server/oturum";
import { geciciSifreyiKaldir } from "@/server/repo/sistem/uyelik";

export type SifreDurumu = { hata?: string; tamam?: string };

export async function sifreDegistir(_o: SifreDurumu, formData: FormData): Promise<SifreDurumu> {
  const oturum = await oturumGetir();
  if (!oturum) redirect("/giris");
  const mevcut = String(formData.get("mevcut") ?? "");
  const yeni = String(formData.get("yeni") ?? "");
  if (yeni !== String(formData.get("tekrar") ?? "")) return { hata: "Yeni şifreler aynı değil." };
  if (yeni === mevcut) return { hata: "Yeni şifre mevcut şifreden farklı olmalı." };
  try {
    await auth.api.changePassword({
      body: { currentPassword: mevcut, newPassword: yeni, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch (h) {
    if (!(h instanceof APIError)) throw h;
    const kod = (h.body as { code?: string } | undefined)?.code;
    if (kod === "INVALID_PASSWORD") return { hata: "Mevcut şifre hatalı." };
    if (kod === "PASSWORD_TOO_SHORT") return { hata: "Yeni şifre en az 10 karakter olmalı." };
    if (kod === "PASSWORD_TOO_LONG") return { hata: "Yeni şifre çok uzun." };
    return { hata: h.message || "Şifre değiştirilemedi." };
  }
  geciciSifreyiKaldir(oturum.user.id);
  if (formData.get("zorunlu")) redirect("/");
  return { tamam: "Şifreniz değiştirildi. Diğer cihazlardaki oturumlar kapatıldı." };
}
