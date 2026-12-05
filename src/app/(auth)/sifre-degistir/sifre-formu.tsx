"use client";
// Şifre değiştirme formu: geçici şifreyle ilk girişte (zorunlu) ve Ayarlar > Ekip ve roller'de.
import { useActionState } from "react";
import { sifreDegistir } from "./eylemler";

export function SifreFormu({ zorunlu = false }: { zorunlu?: boolean }) {
  const [durum, eylem, bekliyor] = useActionState(sifreDegistir, {});
  return (
    <form action={eylem} className="flex flex-col gap-3">
      {zorunlu && <input type="hidden" name="zorunlu" value="1" />}
      <label className="etiket">
        {zorunlu ? "Geçici şifre" : "Mevcut şifre"}
        <input name="mevcut" type="password" required autoComplete="current-password" className="girdi" />
      </label>
      <label className="etiket">
        Yeni şifre
        <input name="yeni" type="password" required minLength={10} autoComplete="new-password" className="girdi" />
        <span className="text-xs font-normal text-soluk">En az 10 karakter.</span>
      </label>
      <label className="etiket">
        Yeni şifre (tekrar)
        <input name="tekrar" type="password" required minLength={10} autoComplete="new-password" className="girdi" />
      </label>
      {durum.hata && (
        <p role="alert" className="text-sm text-tehlike">
          {durum.hata}
        </p>
      )}
      {durum.tamam && (
        <p role="status" className="text-sm text-ana">
          {durum.tamam}
        </p>
      )}
      <button type="submit" className="dugme-ana self-start" disabled={bekliyor}>
        Şifreyi değiştir
      </button>
    </form>
  );
}
