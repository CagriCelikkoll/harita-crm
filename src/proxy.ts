// 1) Tünel koruması: geçici tünelden (Host *.trycloudflare.com ya da GENEL_ADRES'in alanı) gelen istek yalnızca
//    /api/whatsapp/webhook/* yoluna ulaşır; diğer her yol 404 (ayrıntı ve Host başlığı uyarıları: src/lib/tunel.ts).
//    Bu yüzden proxy her istekte çalışır (statik dosyalar dahil); localhost'tan gelen istekler bu adımdan geçer.
// 2) Canlı sunucu koruması (yalnızca NODE_ENV=production): izinli alan adı (UYGULAMA_ALANLARI, boşsa BETTER_AUTH_URL'in
//    alanı) ve yerel adresler dışındaki Host'a (ör. sunucunun IP'si) 404.
// 3) Demo ortamı (yalnızca DEMO_MODU=1): DEMO_BITIS geçtiyse sayfalar "Demo süresi doldu"ya, API 403; Meta bağlantı
//    ayarlarını ve SMS/e-posta sağlayıcı ayarlarını değiştiren istekler 403 (src/lib/demo.ts). DEMO_MODU tanımsızken bu adım hiçbir şey yapmaz.
// 4) İyimser yönlendirme: oturum çerezi yoksa giriş sayfasına gönder (yalnızca aşağıdaki sayfa yollarında).
// Bu GÜVENLİK KONTROLÜ DEĞİLDİR; asıl doğrulama her sayfada/route'ta src/server/oturum.ts ile yapılır.
import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { DEMO_KAPALI, DEMO_SURESI_DOLDU_YOLU, demoKarari, type DemoKarari } from "@/lib/demo";
import { izinsizHostMu, tunelIstegiMi, tuneldenIzinliMi } from "@/lib/tunel";

const bulunamadi = () =>
  new NextResponse("Bulunamadı.", { status: 404, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });

/** Yalnızca DEMO_MODU=1 iken (src/lib/demo.ts demoKarari): süresi dolan demo ve kapalı Meta ayarları. */
function demoYaniti(karar: NonNullable<DemoKarari>, request: NextRequest) {
  const basliklar = { "Cache-Control": "no-store" };
  if (karar === "sure-doldu-sayfa") return NextResponse.redirect(new URL(DEMO_SURESI_DOLDU_YOLU, request.url));
  if (karar === "sure-doldu-api") return NextResponse.json({ hata: "Demo süresi doldu." }, { status: 403, headers: basliklar });
  if (karar === "saglayici-kapali") return NextResponse.json({ hata: `${DEMO_KAPALI}: SMS ve e-posta ayarları değiştirilemez.` }, { status: 403, headers: basliklar });
  return NextResponse.json({ hata: `${DEMO_KAPALI}: Meta bağlantı ayarları değiştirilemez.` }, { status: 403, headers: basliklar });
}

/** Oturum çerezi yoksa girişe yönlendirilen sayfalar (Next matcher biçiminde: "/x/:path*" hem /x'i hem altını kapsar). */
const OTURUM_YOLLARI = ["/", "/panel/:path*", "/tarama/:path*", "/kayitlar/:path*", "/kampanyalar/:path*", "/gelen-kutusu/:path*", "/iletisim/:path*", "/ayarlar/:path*", "/kurulum", "/sifre-degistir"];

export function oturumYoluMu(yol: string): boolean {
  return OTURUM_YOLLARI.some((y) => {
    if (!y.endsWith("/:path*")) return yol === y;
    const kok = y.slice(0, -"/:path*".length);
    return yol === kok || yol.startsWith(`${kok}/`);
  });
}

export function proxy(request: NextRequest) {
  const yol = request.nextUrl.pathname;
  if (tunelIstegiMi(request.headers)) {
    if (tuneldenIzinliMi(yol)) return NextResponse.next();
    return bulunamadi();
  }
  if (izinsizHostMu(request.headers)) return bulunamadi();
  const demo = demoKarari(yol, request.method);
  if (demo) return demoYaniti(demo, request);
  if (oturumYoluMu(yol) && !getSessionCookie(request)) {
    const giris = new URL("/giris", request.url);
    giris.searchParams.set("sonra", yol + request.nextUrl.search);
    return NextResponse.redirect(giris);
  }
  return NextResponse.next();
}

// Matcher yok: tünel koruması statik dosyalar ve tüm API'ler dahil her isteği görmeli.
