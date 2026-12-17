// Kayıtlar > Dışa aktar (yalnızca yönetici): ?tur=tum (tüm kayıtlar) ya da ?tur=ret (yalnızca RET olanlar). Çöptekiler
// hariç; Google'dan yalnızca place_id. Her indirme denetim kaydına yazılır. Ayrıntı: lib/kayit-disa-aktarma.ts.
import { disaAktarmaCsv, disaAktarmaDosyaAdi, disaAktarmaTuruMu } from "@/lib/kayit-disa-aktarma";
import { gunAnahtari } from "@/lib/zaman";
import { gecersiz, yasak, yetkisiz } from "@/server/api-yardimci";
import { apiBaglami } from "@/server/oturum";
import { YetkiHatasi } from "@/server/repo/baglam";
import { kayitlariDisaAktar } from "@/server/repo/kayit-disa-aktarma";

const YALNIZCA_YONETICI = "Dışa aktarmayı yalnızca yönetici yapabilir.";

export async function GET(istek: Request) {
  const ctx = await apiBaglami();
  if (!ctx) return yetkisiz();
  if (ctx.rol !== "yonetici") return yasak(YALNIZCA_YONETICI);
  const tur = new URL(istek.url).searchParams.get("tur");
  if (!disaAktarmaTuruMu(tur)) return gecersiz("tur: tum ya da ret olmalı.");
  let satirlar;
  try {
    satirlar = kayitlariDisaAktar(ctx, tur);
  } catch (hata) {
    if (hata instanceof YetkiHatasi) return yasak(YALNIZCA_YONETICI);
    throw hata;
  }
  return new Response(disaAktarmaCsv(satirlar), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${disaAktarmaDosyaAdi(tur, gunAnahtari())}"`,
      "Cache-Control": "no-store",
    },
  });
}
