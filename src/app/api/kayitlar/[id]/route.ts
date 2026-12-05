// Tek kayıt: okuma, güncelleme, silme. Kayıt bağlamdaki kiracıya ait değilse 404.
// Her değişiklik depo fonksiyonu içinde lead_events'e yazılır.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ALICI_TURLERI, RET_ONAYI_GEREKLI } from "@/lib/mesajlasma";
import { ILETI_IZINLERI, KAYIT_DURUMLARI, KOTA_UYARI_ORANI } from "@/lib/sabitler";
import { ayniKaynakMi, bulunamadi, gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { KayitKuraliHatasi, YetkiHatasi } from "@/server/repo/baglam";
import { kayitGetir, kayitGuncelle, kayitSil } from "@/server/repo/kayitlar";
import { engelliKayitlar } from "@/server/repo/engel-listesi";
import { iletiAyarlariGetir } from "@/server/repo/ileti-ayarlari";
import { kotaDurumu } from "@/server/repo/kullanim";
import { olaylariListele } from "@/server/repo/olaylar";
import { cagriBirimi } from "@/server/places/istemci";
import { canliBilgiGetir, type CanliSonuc } from "@/server/servisler/canli-bilgi";
import { kayitDto, olayDto, whatsappKisiDto } from "@/server/servisler/kayit-dto";
import { whatsappKisisiGetir } from "@/server/repo/whatsapp-kisileri";

const BASLIK = { "Cache-Control": "no-store" };

/**
 * ?canli=oto → detay paneli açılışı: işletme bilgisi Places'tan canlı çekilir (Place Details Enterprise, tek çağrı);
 *   kayıt "ilgilenmiyor" işaretliyse ya da aylık kota %80'i geçtiyse çekilmez (canliAtlandi), panel düğme gösterir.
 * ?canli=1 → kullanıcı "Google bilgilerini göster" dedi: koşulsuz çekilir (kota kapısı yine geçerli).
 * Parametresiz → yalnızca kullanıcı verisi ve olaylar (Places çağrısı yok; işlemlerden sonra kullanılır).
 * canliBirim: bu istekte Places'a gidildiyse harcanan kullanım birimi (panel "Google'dan getirildi · ~X birim" yazar);
 * çağrı yapılmadıysa ya da birim iade edildiyse (ağ hatası, kota) yoktur.
 */
export async function GET(istek: Request, { params }: RouteContext<"/api/kayitlar/[id]">) {
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const kayit = kayitGetir(ctx, (await params).id);
  if (!kayit) return bulunamadi();
  let canli: CanliSonuc | undefined;
  let canliAtlandi: "ilgilenmiyor" | "kota" | undefined;
  const istenen = new URL(istek.url).searchParams.get("canli");
  // Google dışı kayıtta (place_id yok) Places çağrısı yapılmaz.
  if (kayit.placeId && istenen === "oto") {
    const kota = kotaDurumu(ctx);
    canliAtlandi = kayit.inceleme === "ilgilenmiyor" ? "ilgilenmiyor" : kota.uyari || kota.doldu ? "kota" : undefined;
  }
  if (kayit.placeId && (istenen === "1" || (istenen === "oto" && !canliAtlandi))) {
    // Otomatik açılış da eşiği atomik olarak uygular: eşzamanlı istekler kullanımı %80'in üstüne taşıyamaz.
    const otomatik = istenen === "oto";
    canli = (await canliBilgiGetir(ctx, [kayit.placeId], "detay", otomatik ? { esik: KOTA_UYARI_ORANI } : {})).get(kayit.placeId);
    if (otomatik && canli?.durum === "kota") {
      canli = undefined;
      canliAtlandi = "kota";
    }
  }
  return NextResponse.json(
    {
      kayit: kayitDto(kayit),
      whatsapp: whatsappKisiDto(whatsappKisisiGetir(ctx, kayit.id)),
      // Kendi adreslerinden biri engel listesinde (ör. ret vermiş bir adresle eklenmiş kişi): hiçbir kanaldan gönderilmez.
      engelli: engelliKayitlar(ctx, [kayit]).has(kayit.id),
      // Çalışma alanının İYS kontrolü: kapalıysa panel "İYS beyanı yok" uyarısı göstermez.
      iysKontrolu: iletiAyarlariGetir(ctx).iysKontrolu,
      olaylar: olaylariListele(ctx, kayit.id).map(olayDto),
      canli,
      canliAtlandi,
      ...(canli?.durum === "tamam" || canli?.durum === "bulunamadi" ? { canliBirim: cagriBirimi("detay") } : {}),
    },
    { headers: BASLIK },
  );
}

const metin = (azami: number, alan: string) =>
  z
    .string()
    .trim()
    .max(azami, `${alan} en fazla ${azami} karakter olabilir.`)
    .transform((s) => s || null)
    .nullable();

const Degisiklik = z
  .object({
    durum: z.enum(KAYIT_DURUMLARI),
    iletiIzni: z.enum(ILETI_IZINLERI),
    // Kullanıcının girdiği işletme adı (kampanyalardaki {isletme}). Places'tan gelen ad buraya yazılmaz.
    isletmeAdi: metin(160, "İşletme adı"),
    aliciTuru: z.enum(ALICI_TURLERI),
    yetkiliAdi: metin(120, "Yetkili adı"),
    eposta: z
      .string()
      .trim()
      .max(200)
      .refine((s) => s === "" || z.email().safeParse(s).success, "Geçerli bir e-posta adresi girin.")
      .transform((s) => s || null)
      .nullable(),
    ekTelefon: metin(40, "Ek telefon"),
    notlar: metin(5000, "Notlar"),
    etiketler: z
      .array(z.string().trim().toLowerCase().max(40))
      .max(20, "En fazla 20 etiket.")
      .transform((e) => [...new Set(e.filter(Boolean))]),
    // Kayıt alanı değil: WhatsApp izinli / reklamdan gelen kişinin alıcı türü değişikliğinin gerekçesi (olaya yazılır).
    aliciTuruAciklamasi: metin(500, "Açıklama"),
    // Kayıt alanı değil: ret geri alınamaz; arayüzdeki onay penceresinde onaylandığını gösterir (zorunlu).
    retOnayi: z.literal(true),
  })
  .partial()
  .strict();

export async function PATCH(istek: Request, { params }: RouteContext<"/api/kayitlar/[id]">) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  const sonuc = Degisiklik.safeParse(await istek.json().catch(() => null));
  if (!sonuc.success) return gecersiz(sonuc.error.issues[0]?.message ?? "Geçersiz değer.");
  const { aliciTuruAciklamasi, retOnayi, ...degisiklik } = sonuc.data;
  if (degisiklik.iletiIzni === "ret" && !retOnayi) return gecersiz(RET_ONAYI_GEREKLI);
  try {
    const kayit = kayitGuncelle(ctx, (await params).id, degisiklik, { aliciTuruAciklamasi });
    return kayit ? NextResponse.json({ kayit: kayitDto(kayit) }, { headers: BASLIK }) : bulunamadi();
  } catch (h) {
    if (h instanceof KayitKuraliHatasi) return NextResponse.json({ hata: h.message }, { status: h.durum, headers: BASLIK });
    throw h;
  }
}

export async function DELETE(istek: Request, { params }: RouteContext<"/api/kayitlar/[id]">) {
  if (!ayniKaynakMi(istek)) return yasak();
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  // Toplu silme gibi yalnızca yönetici (repo da denetler).
  if (ctx.rol !== "yonetici") return yasak(new YetkiHatasi().message);
  return kayitSil(ctx, (await params).id) ? new Response(null, { status: 204 }) : bulunamadi();
}
