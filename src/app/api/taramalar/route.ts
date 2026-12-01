import { NextResponse } from "next/server";
import { z } from "zod";
import { aramaMetniDogrula, metinTaramaKotaMesaji } from "@/lib/arama-metni";
import { kategoriBul } from "@/lib/kategoriler";
import { taramaTahmini } from "@/lib/places-birimleri";
import { MERKEZ_KAYNAKLARI, YARICAP_MAX_KM, YARICAP_MIN_KM } from "@/lib/sabitler";
import { ayniKaynakMi, gecersiz, yetkisiz, yasak } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { kotaDurumu } from "@/server/repo/kullanim";
import { taramaOlustur } from "@/server/repo/taramalar";
import { taramaButcesi } from "@/server/servisler/tarama";

const Govde = z.object({
  merkezLat: z.number("Enlem sayı olmalı.").min(-90, "Geçersiz enlem.").max(90, "Geçersiz enlem."),
  merkezLng: z.number("Boylam sayı olmalı.").min(-180, "Geçersiz boylam.").max(180, "Geçersiz boylam."),
  yaricapKm: z
    .number("Yarıçap sayı olmalı.")
    .min(YARICAP_MIN_KM, `Yarıçap en az ${YARICAP_MIN_KM} km olmalı.`)
    .max(YARICAP_MAX_KM, `Yarıçap en fazla ${YARICAP_MAX_KM} km olabilir.`),
  kategori: z.string().optional(),
  aramaMetni: z.string().optional(),
  /** Ad ve adres tarama maskesine eklensin. Varsayılan açık. Veritabanına yazılmaz. */
  isimGetir: z.boolean().optional(),
  // 'harita': kullanıcının haritadan seçtiği nokta. 'adres': adres aramasıyla bulunan nokta (30 gün saklanır).
  merkezKaynagi: z.enum(MERKEZ_KAYNAKLARI).default("harita"),
  adresMetni: z.string().trim().max(200, "Adres en fazla 200 karakter olabilir.").optional(),
}).refine((g) => g.merkezKaynagi !== "adres" || Boolean(g.adresMetni), {
  message: "Adres kaynaklı merkez için adres metni gerekli.",
});

/** Taramayı "kuyrukta" olarak oluşturur; çalıştırma ayrı istekle yapılır (ilerleme izlenebilsin diye). */
export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const sonuc = Govde.safeParse(await istek.json().catch(() => null));
  if (!sonuc.success) return gecersiz(sonuc.error.issues.map((i) => i.message).join("; "));
  const { merkezLat, merkezLng, yaricapKm, merkezKaynagi, adresMetni } = sonuc.data;
  const hamMetin = sonuc.data.aramaMetni?.trim() ?? "";
  const metin = hamMetin ? aramaMetniDogrula(hamMetin) : null;
  if (metin && !metin.tamam) return gecersiz(metin.hata);
  const kategori = kategoriBul(sonuc.data.kategori ?? "") ? sonuc.data.kategori!.trim() : "";
  if (!metin?.tamam && !kategori) return gecersiz("Kategori seçin ya da ne aradığınızı yazın.");
  const isimGetir = sonuc.data.isimGetir !== false;
  const butce = taramaButcesi();
  if (kotaDurumu(ctx).kalan < taramaTahmini(butce, isimGetir)) {
    return NextResponse.json({ hata: metin?.tamam ? metinTaramaKotaMesaji(butce) : `Bu tarama yaklaşık ${taramaTahmini(butce, isimGetir)} birim harcar; aylık kotanız yetmiyor.` }, { status: 409 });
  }
  const tarama = taramaOlustur(ctx, {
    merkezLat,
    merkezLng,
    yaricapM: Math.round(yaricapKm * 1000),
    kategori: kategori || "",
    aramaMetni: metin?.tamam ? metin.metin : null,
    merkezKaynagi,
    adresMetni,
  });
  return NextResponse.json(tarama, { status: 201 });
}
