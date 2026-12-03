// Kayıt çöp kutusu (yalnızca yönetici): liste, toplu "Sil" (çöpe taşı; onayda kayıt sayısı yazılır), geri yükle ve
// kalıcı sil. { onizleme: true }: onay penceresinin sayıları (kampanya almış, sohbeti olan, RET / engelli), yazmaz.
import { NextResponse } from "next/server";
import { z } from "zod";
import { kayitFiltresiCoz, topluSuzgec } from "@/lib/kayit-filtresi";
import { TOPLU_ISLEM_AZAMI, TOPLU_ISLEM_SINIRI_METNI } from "@/lib/sabitler";
import { ayniKaynakMi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { KayitKuraliHatasi, TopluSecimDegistiHatasi, YetkiHatasi } from "@/server/repo/baglam";
import { copGeriYukle, copKaliciSil, copKutusu, kayitlariCopeTasi, silmeEtkisi } from "@/server/repo/cop-kutusu";
import { topluSecimIdleri, type TopluSecim } from "@/server/repo/kayitlar";
import { medyaDosyalariniSil } from "@/server/servisler/medya-dosyalari";

const BASLIK = { "Cache-Control": "no-store" };

const Idler = z.array(z.string().min(1).max(64)).min(1, "Kayıt seçin.").max(TOPLU_ISLEM_AZAMI, TOPLU_ISLEM_SINIRI_METNI);

const Secim = z.discriminatedUnion("tur", [
  z.object({ tur: z.literal("idler"), idler: Idler }),
  z.object({ tur: z.literal("filtre"), sorgu: z.string().max(2000), beklenenToplam: z.number().int().min(0) }),
]);

const Istek = z.discriminatedUnion("islem", [
  z.object({ islem: z.literal("tasi"), secim: Secim, onizleme: z.literal(true) }).strict(),
  // onay: kullanıcının pencereye yazdığı kayıt sayısı; seçimdeki sayıyla aynı olmalı.
  z.object({ islem: z.literal("tasi"), secim: Secim, onay: z.number().int().min(1) }).strict(),
  z.object({ islem: z.literal("geri_yukle"), idler: Idler }).strict(),
  z.object({ islem: z.literal("kalici_sil"), idler: Idler, onizleme: z.literal(true).optional() }).strict(),
]);

export async function GET(istek: Request) {
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const sayfa = Number(new URL(istek.url).searchParams.get("sayfa") ?? "1") || 1;
  return NextResponse.json(copKutusu(ctx, { sayfa }), { headers: BASLIK });
}

export async function POST(istek: Request) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  const g = Istek.safeParse(await istek.json().catch(() => null));
  if (!g.success) return gecersiz(g.error.issues[0]?.message ?? "Geçersiz istek.");
  const d = g.data;
  try {
    if (d.islem === "geri_yukle") return NextResponse.json({ geriYuklenen: copGeriYukle(ctx, d.idler) }, { headers: BASLIK });
    if (d.islem === "kalici_sil") {
      if (d.onizleme) return NextResponse.json({ etki: silmeEtkisi(ctx, d.idler) }, { headers: BASLIK });
      const sonuc = copKaliciSil(ctx, d.idler);
      medyaDosyalariniSil(sonuc.dosyalar);
      return NextResponse.json({ silinen: sonuc.silinen, engeldeKalan: sonuc.engeldeKalan }, { headers: BASLIK });
    }
    let secim: TopluSecim;
    if (d.secim.tur === "idler") secim = { idler: d.secim.idler };
    else {
      const p = new URLSearchParams(d.secim.sorgu);
      secim = { filtre: topluSuzgec(kayitFiltresiCoz((ad) => p.get(ad) ?? undefined, "ilgi")), beklenenToplam: d.secim.beklenenToplam };
    }
    const idler = topluSecimIdleri(ctx, secim);
    if ("onizleme" in d) return NextResponse.json({ etki: silmeEtkisi(ctx, idler) }, { headers: BASLIK });
    if (d.onay !== idler.length) return gecersiz(`Onay için kayıt sayısını aynen yazın: ${idler.length}`);
    return NextResponse.json({ tasinan: kayitlariCopeTasi(ctx, idler) }, { headers: BASLIK });
  } catch (h) {
    if (h instanceof YetkiHatasi) return yasak(h.message);
    if (h instanceof KayitKuraliHatasi) return NextResponse.json({ hata: h.message }, { status: h.durum, headers: BASLIK });
    if (h instanceof TopluSecimDegistiHatasi) {
      return NextResponse.json({ hata: h.message, guncelToplam: h.guncelToplam }, { status: 409, headers: BASLIK });
    }
    throw h;
  }
}
