// Geçici şifre alfabesi. 0/O ve 1/l/I yok; 14 karakter yaklaşık 80 bit.
import { randomInt } from "node:crypto";

export const GECICI_SIFRE_UZUNLUK = 14;
export const GECICI_SIFRE_KARAKTERLERI = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Yöneticilikten düşürülen kişiye arayüzden geçici şifre verilmeyen süre. */
export const YAKIN_YONETICI_GUN = 30;
const YAKIN_YONETICI_MS = YAKIN_YONETICI_GUN * 24 * 60 * 60 * 1000;
export const YAKIN_YONETICI_HATASI = "Bu kişi yakın zamanda yöneticiydi; şifresi yalnızca sunucudan sıfırlanabilir.";

export function yakinZamandaYoneticiydi(tarih: Date | null | undefined, simdi = new Date()): boolean {
  return Boolean(tarih && simdi.getTime() - tarih.getTime() < YAKIN_YONETICI_MS);
}

export function geciciSifreUret(): string {
  return Array.from({ length: GECICI_SIFRE_UZUNLUK }, () => GECICI_SIFRE_KARAKTERLERI[randomInt(GECICI_SIFRE_KARAKTERLERI.length)]).join("");
}
