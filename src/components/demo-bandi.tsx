// Her sayfanın üstündeki ince "Demo ortamı" bandı (kök layout). Yalnızca DEMO_MODU=1 iken görünür; aksi halde
// hiçbir şey çizilmez (canlı sistemin HTML'i değişmez). Sunucu bileşenidir: ortam değişkeni sunucuda okunur.
import { demoModu } from "@/lib/demo";

export function DemoBandi() {
  if (!demoModu()) return null;
  return (
    <div role="note" className="bg-uyari-acik px-4 py-1 text-center text-xs font-semibold text-uyari">
      Demo ortamı · Örnek veriler uydurmadır; WhatsApp mesajları gerçekten gönderilmez.
    </div>
  );
}
