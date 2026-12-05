"use client";
import { Dugme } from "@/components/arayuz/dugme";
import { useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authIstemci } from "@/lib/auth-istemci";
import { googleOnbellekleriniTemizle } from "@/lib/google-onbellegi";
import { guvenliYol } from "@/lib/yol";
import { DAVET_BASLIGI } from "@/lib/sabitler";

type Mod = "giris" | "kayit";

// Sayfa yüklenip React devreye girmeden (hidrasyon) önce form gönderilirse tarayıcı formu kendisi gönderir: alanlar
// uyarısız boşalır ve (method verilmezse) e-posta ile şifre adres çubuğuna yazılırdı. Bu yüzden düğme hidrasyona kadar
// pasiftir ve form method="post" taşır (şifre hiçbir koşulda URL'e düşmez).
const bosAbone = () => () => {};
const useHazir = () => useSyncExternalStore(bosAbone, () => true, () => false);

export function GirisFormu() {
  const router = useRouter();
  const parametreler = useSearchParams();
  const sonra = guvenliYol(parametreler.get("sonra"));
  // Davet bağlantısından gelindiyse kayıt belirteçle yapılır (canlıda belirteçsiz kayıt reddedilir); kayıtla davet kabul
  // edilir, bu yüzden kayıttan sonra davet sayfasına değil ana sayfaya gidilir.
  const davet = parametreler.get("davet")?.slice(0, 200) || null;
  const [mod, setMod] = useState<Mod>(davet ? "kayit" : "giris");
  const [hata, setHata] = useState<string | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const hazir = useHazir();

  async function gonder(olay: React.FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    const veri = new FormData(olay.currentTarget);
    const eposta = String(veri.get("eposta"));
    const sifre = String(veri.get("sifre"));
    setHata(null);
    setBekliyor(true);
    const { error } =
      mod === "giris"
        ? await authIstemci.signIn.email({ email: eposta, password: sifre })
        : await authIstemci.signUp.email(
            { email: eposta, password: sifre, name: String(veri.get("ad")) },
            davet ? { headers: { [DAVET_BASLIGI]: davet } } : undefined,
          );
    setBekliyor(false);
    if (error) {
      setHata(hataMetni(error.code, error.message, error.status));
      return;
    }
    // Davet bağlantısıyla kayıt: davet kayıtla kabul edildi, davet sayfasına dönmeye gerek yok.
    if (mod === "kayit" && davet) {
      googleOnbellekleriniTemizle();
      router.replace("/");
      router.refresh();
      return;
    }
    // Aynı sekmede önceki oturumdan kalmış Google bilgileri yeni oturumda kullanılmaz.
    googleOnbellekleriniTemizle();
    router.replace(sonra);
    router.refresh();
  }

  return (
    <div className="kart">
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-md bg-zemin p-1" role="tablist">
        {(["giris", "kayit"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mod === m}
            onClick={() => {
              setMod(m);
              setHata(null);
            }}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${mod === m ? "bg-white text-ana ring-1 ring-kenar" : "text-soluk"}`}
          >
            {m === "giris" ? "Giriş yap" : "Kayıt ol"}
          </button>
        ))}
      </div>

      <form method="post" onSubmit={gonder} className="flex flex-col gap-3">
        {mod === "kayit" && (
          <label className="etiket">
            Ad soyad
            <input name="ad" required minLength={2} autoComplete="name" className="girdi" />
          </label>
        )}
        <label className="etiket">
          E-posta
          <input name="eposta" type="email" required autoComplete="email" className="girdi" />
        </label>
        <label className="etiket">
          Şifre
          <input
            name="sifre"
            type="password"
            required
            minLength={10}
            autoComplete={mod === "giris" ? "current-password" : "new-password"}
            className="girdi"
          />
          {mod === "kayit" && <span className="text-xs font-normal text-soluk">En az 10 karakter.</span>}
        </label>
        {hata && (
          <p role="alert" className="text-sm text-tehlike">
            {hata}
          </p>
        )}
        <Dugme type="submit" tur="ana" className="mt-1" yukleniyor={bekliyor || !hazir}>
          {mod === "giris" ? "Giriş yap" : "Hesap oluştur"}
        </Dugme>
      </form>
    </div>
  );
}

function hataMetni(kod: string | undefined, mesaj: string | undefined, durum?: number) {
  // Better Auth'un kendi hız sınırı (production) kodsuz ve İngilizce 429 döner.
  if (durum === 429 && kod !== "COK_FAZLA_DENEME") return "Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar deneyin.";
  switch (kod) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "E-posta veya şifre hatalı.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "Bu e-posta ile kayıtlı bir hesap var.";
    case "PASSWORD_TOO_SHORT":
      return "Şifre en az 10 karakter olmalı.";
    default:
      return mesaj ?? "İşlem başarısız oldu.";
  }
}
