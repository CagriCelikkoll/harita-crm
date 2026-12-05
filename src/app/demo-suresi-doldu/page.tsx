// Demo ortamının süresi (DEMO_BITIS) dolunca src/proxy.ts bütün sayfaları buraya yönlendirir. Demo modu kapalıyken
// (canlı sistem) bu sayfa yoktur: 404.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { demoModu } from "@/lib/demo";

export const metadata: Metadata = { title: "Demo süresi doldu" };

export default async function DemoSuresiDolduSayfasi() {
  await connection(); // ortam değişkeni derlemede değil, istek anında okunsun
  if (!demoModu()) notFound();
  return (
    <main className="flex min-h-[80vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-md text-center">
        <p className="mb-6 text-baslik font-semibold text-ana">Harita CRM</p>
        <h1 className="mb-3 text-xl font-semibold">Demo süresi doldu</h1>
        <p className="text-soluk">Bu tanıtım ortamının kullanım süresi sona erdi. Devam etmek için bizimle iletişime geçin.</p>
      </div>
    </main>
  );
}
