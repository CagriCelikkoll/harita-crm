// Düğme: ortak türler ve boyutlar (globals.css dugme* sınıfları). Durumlar sınıflarda: üzerine gelme, basılı, devre dışı,
// odak (ortak halka). `yukleniyor`: düğme devre dışı + aria-busy, metnin önünde döner gösterge; metin korunur
// (düğmenin genişliği zıplamaz, ne yapıldığı okunur).
import type { ButtonHTMLAttributes, Ref } from "react";
import { DonerGosterge } from "./doner-gosterge";

export type DugmeTuru = "ana" | "ikincil" | "tehlike" | "metin" | "ikon";
export type DugmeBoyutu = "normal" | "kucuk";

const TUR_SINIFI: Record<DugmeTuru, string> = {
  ana: "dugme-ana",
  ikincil: "dugme",
  tehlike: "dugme-tehlike",
  metin: "dugme-metin",
  ikon: "dugme-ikon",
};

/** Sınıf adı (bağlantıları düğme gibi göstermek için de: <Link className={dugmeSinifi("ana")}>). */
export const dugmeSinifi = (tur: DugmeTuru = "ikincil", boyut: DugmeBoyutu = "normal") =>
  `${TUR_SINIFI[tur]}${boyut === "kucuk" && tur !== "metin" && tur !== "ikon" ? " dugme-kucuk" : ""}`;

/**
 * Gelen kutusu yazma araç çubuğu (Dosya, Emoji, Hazır cevap, Şablon): aynı yükseklik.
 * Telefonda kare dokunma hedefi. Açık panel `aria-expanded` ile seçili zeminde kalır.
 */
export const YAZMA_ARAC_SINIFI =
  "!mx-0 !min-h-11 shrink-0 !gap-1.5 !px-2 max-[640px]:!min-w-11 max-[640px]:justify-center aria-expanded:!bg-basili aria-expanded:hover:!bg-basili";

/** Araç çubuğu etiketi: telefonda (≤640 px) gizlenir; anlam düğmenin aria-label'ında kalır. */
export function YazmaAracEtiketi(props: { children: string }) {
  return <span className="max-[640px]:sr-only">{props.children}</span>;
}

/** Açılır menü satırı: metin düğmesinin üzerine gelme, basılı ve odak hali; satır sola hizalı kalır. */
export const MENU_OGESI_SINIFI =
  "!mx-0 w-full !justify-start !px-3 !py-2 text-left !font-normal !text-metin hover:!no-underline max-sm:!min-h-11";

export function Dugme({
  tur = "ikincil",
  boyut = "normal",
  yukleniyor = false,
  className,
  disabled,
  type = "button",
  children,
  ref,
  ...dugme
}: ButtonHTMLAttributes<HTMLButtonElement> & { tur?: DugmeTuru; boyut?: DugmeBoyutu; yukleniyor?: boolean; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type={type}
      disabled={disabled || yukleniyor}
      aria-busy={yukleniyor || undefined}
      className={`${dugmeSinifi(tur, boyut)}${className ? ` ${className}` : ""}`}
      {...dugme}
      ref={ref}
    >
      {yukleniyor && <DonerGosterge boyut={tur === "metin" ? 14 : 16} />}
      {children}
    </button>
  );
}
