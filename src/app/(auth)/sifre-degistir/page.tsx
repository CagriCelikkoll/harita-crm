import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { oturumGetir } from "@/server/oturum";
import { sifreDegistirmeli } from "@/server/repo/sistem/uyelik";
import { SifreFormu } from "./sifre-formu";

export const metadata: Metadata = { title: "Yeni şifre belirleyin" };

// Yönetici geçici şifre tanımladıysa kullanıcı uygulamaya girmeden önce buraya yönlendirilir (oturum.ts).
export default async function SifreDegistirSayfasi() {
  const oturum = await oturumGetir();
  if (!oturum) redirect("/giris");
  if (!sifreDegistirmeli(oturum.user.id)) redirect("/");
  return (
    <div className="kart">
      <h1 className="text-xl font-semibold">Yeni şifre belirleyin</h1>
      <p className="mt-1 mb-4 text-sm text-soluk">
        Yöneticiniz size geçici bir şifre tanımladı. Devam etmek için kendi şifrenizi belirleyin.
      </p>
      <SifreFormu zorunlu />
    </div>
  );
}
