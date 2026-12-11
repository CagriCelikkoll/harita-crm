"use client";
// Göndermeden önce fotoğraf düzenleyici (gelen kutusu). Yazma alanına eklenen her fotoğraf (seçme, sürükle-bırak,
// yapıştırma) burada açılır; birden çok fotoğrafta altta küçük resim şeridi, her biri ayrı düzenlenir.
// Araçlar: Kırp (serbest, 1:1, 4:3, 16:9), 90° döndür, kalem (4 renk, 2 kalınlık), yazı (renk, sürükleyerek konum),
// Geri al, Sıfırla. Açıklama yazma alanının açıklamasıdır (ilk dosyaya eklenir).
// Çıkış:
//  - Gönder: her fotoğraf canvas'ta çizilip JPEG'e çevrilir (kalite 0,85, uzun kenar ≤ 2048 px; EXIF ve konum bilgisi
//    düşer, saydam alan beyaz olur). Orijinal dosyaya dokunulmaz; sonuç yazma alanının mevcut gönderim yolundan geçer
//    (görsel türü ve 5 MB sınırı, geri al, 24 saat penceresi sunucuda).
//  - Düzenlemeden gönder: düzenlemeler uygulanmadan yine JPEG'e çevrilir (konum bilgisi gitmez).
//  - Belge olarak gönder: dönüştürme yok; orijinal dosya belge olarak gider (belge kuralları, 20 MB).
//  - İptal / Esc: yazı alanı odaklıyken Esc yalnızca yazıdan çıkar. İşlem sürerken kapanmaz. Kaydedilmemiş düzenleme
//    ya da birden çok fotoğraf varsa onay sorulur; düzenleme yoksa fotoğraflar yazma alanından çıkarılır.
// Hesaplar lib/gorsel-duzenleme'dedir (koordinat dönüşümü, kırpma, çıktı boyutu).
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Diyalog, ModalPencere } from "@/components/arayuz/diyalog";
import { Dugme } from "@/components/arayuz/dugme";
import { Simge } from "@/components/arayuz/simge";
import {
  BOS_DURUM,
  JPEG_KALITESI,
  KALEM_KALINLIKLARI,
  KALEM_RENK_ADLARI,
  KALEM_RENKLERI,
  KIRPMA_ORANLARI,
  YAZI_ORANI,
  alanaSigdir,
  ciktiAdi,
  ciktiBoyutu,
  donmeMatrisi,
  donmusBoyut,
  dondur,
  duzenlenmedi,
  gonderilecekSonuclar,
  gorunumdenKaynaga,
  kapatmaKarari,
  icinde,
  kirpmaSurukle,
  oranliKirpma,
  yaziKutusu,
  type Boyut,
  type Cizgi,
  type Dikdortgen,
  type DuzenlemeDurumu,
  type Nokta,
  type Tutamac,
} from "@/lib/gorsel-duzenleme";
import type { Ek } from "./ekler";

type Arac = "kirp" | "kalem" | "yazi" | null;
type Kayit = { durum: DuzenlemeDurumu; gecmis: DuzenlemeDurumu[] };
type Gorsel = { bitmap: ImageBitmap; boyut: Boyut };

const ARAC_DUGMESI = "flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-xs text-white hover:bg-white/10 aria-pressed:bg-white/20 disabled:opacity-40";
const TAM: (b: Boyut) => Dikdortgen = (b) => ({ x: 0, y: 0, w: b.w, h: b.h });

/** Dosyayı tam çözünürlükte açar (EXIF yönü uygulanır: boyutlar dik haldedir). Çağıran bitmap.close() ile bırakır. */
async function bitmapAc(dosya: Blob): Promise<Gorsel> {
  const bitmap = await createImageBitmap(dosya, { imageOrientation: "from-image" });
  return { bitmap, boyut: { w: bitmap.width, h: bitmap.height } };
}

/**
 * Düzenlemeyi verilen canvas bağlamına çizer: `alan` (görünüm uzayı) canvas'ın tamamına, k ölçeğiyle. Zemin beyaz
 * (PNG saydamlığı JPEG'de siyah olmasın).
 */
function ciz(ctx: CanvasRenderingContext2D, g: Gorsel, d: DuzenlemeDurumu, alan: Dikdortgen, k: number, ekCizgi: Cizgi | null) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, -alan.x * k, -alan.y * k);
  ctx.transform(...donmeMatrisi(g.boyut, d.ceyrek));
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(g.bitmap, 0, 0, g.boyut.w, g.boyut.h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const c of ekCizgi ? [...d.cizgiler, ekCizgi] : d.cizgiler) {
    ctx.strokeStyle = c.renk;
    ctx.lineWidth = c.kalinlik;
    ctx.beginPath();
    const [ilk, ...kalan] = c.noktalar;
    ctx.moveTo(ilk.x, ilk.y);
    // Tek dokunuş da nokta olarak görünsün.
    if (!kalan.length) ctx.lineTo(ilk.x + 0.01, ilk.y);
    for (const p of kalan) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  for (const y of d.yazilar) {
    if (!y.metin.trim()) continue;
    ctx.save();
    ctx.translate(y.merkez.x, y.merkez.y);
    ctx.rotate((-y.ceyrek * Math.PI) / 2);
    ctx.font = `bold ${y.boyut}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Okunurluk için zıt renkte kenar.
    ctx.lineWidth = y.boyut * 0.12;
    ctx.strokeStyle = y.renk === "#111111" ? "#ffffff" : "#111111";
    ctx.strokeText(y.metin, 0, 0);
    ctx.fillStyle = y.renk;
    ctx.fillText(y.metin, 0, 0);
    ctx.restore();
  }
}

/** Düzenlenmiş fotoğrafın JPEG dosyası (yeni dosya; orijinal değişmez). */
export async function jpegeCevir(g: Gorsel, d: DuzenlemeDurumu, ad: string): Promise<File> {
  const alan = d.kirpma ?? TAM(donmusBoyut(g.boyut, d.ceyrek));
  const cikti = ciktiBoyutu(alan);
  const canvas = document.createElement("canvas");
  canvas.width = cikti.w;
  canvas.height = cikti.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tarayıcı görseli işleyemedi.");
  ciz(ctx, g, d, alan, cikti.w / alan.w, null);
  const blob = await new Promise<Blob | null>((coz) => canvas.toBlob(coz, "image/jpeg", JPEG_KALITESI));
  if (!blob) throw new Error("Tarayıcı görseli JPEG'e çeviremedi.");
  return new File([blob], ciktiAdi(ad), { type: "image/jpeg", lastModified: Date.now() });
}

export function GorselDuzenleyici(props: {
  ekler: Ek[];
  aciklama: string;
  aciklamaAzami: number;
  onAciklama: (metin: string) => void;
  /** JPEG'e çevrilmiş dosyalar (her ek için). */
  onGonder: (sonuclar: { kimlik: string; dosya: File }[]) => void;
  onBelgeOlarak: () => void;
  onIptal: () => void;
}) {
  const { ekler } = props;
  const [seciliKimlik, setSeciliKimlik] = useState(ekler[0]?.kimlik ?? "");
  const secili = ekler.find((e) => e.kimlik === seciliKimlik) ?? ekler[0];
  const [kayitlar, setKayitlar] = useState<Record<string, Kayit>>({});
  const [arac, setArac] = useState<Arac>(null);
  const [oran, setOran] = useState<number | null>(null);
  const [renk, setRenk] = useState<string>(KALEM_RENKLERI[2]);
  const [kalinlik, setKalinlik] = useState(0);
  const [seciliYazi, setSeciliYazi] = useState<string | null>(null);
  const [canliCizgi, setCanliCizgi] = useState<Cizgi | null>(null);
  const [isleniyor, setIsleniyor] = useState(false);
  const isleniyorRef = useRef(false);
  const [hata, setHata] = useState<string | null>(null);
  const [onayAcik, setOnayAcik] = useState(false);
  const yaziGirdisi = useRef<HTMLInputElement>(null);
  const ekRef = useRef(ekler);
  useEffect(() => {
    ekRef.current = ekler;
  });

  // Yalnızca seçili fotoğraf tam çözünürlükte açık kalır; seçim değişince ya da kapanınca bir önceki bırakılır.
  const seciliId = secili?.kimlik ?? "";
  const seciliDosya = secili?.dosya ?? null;
  const [gorsel, setGorsel] = useState<Gorsel | "hata" | undefined>(undefined);
  const [gorselKimlik, setGorselKimlik] = useState(seciliId);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  if (gorselKimlik !== seciliId) {
    setGorselKimlik(seciliId);
    setGorsel(undefined);
  }
  useLayoutEffect(() => {
    if (!seciliDosya) return;
    let iptal = false;
    bitmapAc(seciliDosya).then(
      (g) => {
        if (iptal) {
          g.bitmap.close();
          return;
        }
        bitmapRef.current = g.bitmap;
        setGorsel(g);
      },
      () => {
        if (!iptal) setGorsel("hata");
      },
    );
    return () => {
      iptal = true;
      bitmapRef.current?.close();
      bitmapRef.current = null;
    };
  }, [seciliId, seciliDosya]);
  const g = gorsel && gorsel !== "hata" ? gorsel : null;
  const kayit = (secili && kayitlar[secili.kimlik]) || { durum: BOS_DURUM, gecmis: [] };
  const d = kayit.durum;
  const gorunum = g ? donmusBoyut(g.boyut, d.ceyrek) : { w: 0, h: 0 };
  // Kırpma aracında görselin tamamı (kırpma çerçevesiyle); diğerlerinde kırpılmış hali.
  const kirpmaAlani = d.kirpma ?? TAM(gorunum);
  const alan = arac === "kirp" ? TAM(gorunum) : kirpmaAlani;

  const yaz = (yeni: DuzenlemeDurumu, gecmiseEkle = true) => {
    if (!secili) return;
    setKayitlar((o) => {
      const k = o[secili.kimlik] ?? { durum: BOS_DURUM, gecmis: [] };
      return { ...o, [secili.kimlik]: { durum: yeni, gecmis: gecmiseEkle ? [...k.gecmis, k.durum].slice(-50) : k.gecmis } };
    });
  };
  const geriAl = () => {
    if (!secili || !kayit.gecmis.length) return;
    setKayitlar((o) => ({ ...o, [secili.kimlik]: { durum: kayit.gecmis.at(-1)!, gecmis: kayit.gecmis.slice(0, -1) } }));
    setSeciliYazi(null);
  };

  // --- Ön izleme canvas'ı: alana sığar, cihaz piksel oranıyla keskin.
  const sahne = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sahneBoyutu, setSahneBoyutu] = useState<Boyut>({ w: 0, h: 0 });
  useEffect(() => {
    const el = sahne.current;
    if (!el) return;
    const olc = () => setSahneBoyutu({ w: el.clientWidth, h: el.clientHeight });
    olc();
    const go = new ResizeObserver(olc);
    go.observe(el);
    return () => go.disconnect();
  }, []);
  const goster = g ? alanaSigdir(alan, { w: sahneBoyutu.w - 16, h: sahneBoyutu.h - 16 }) : { w: 0, h: 0 };
  useEffect(() => {
    const c = canvas.current;
    if (!c || !g || goster.w <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(goster.w * dpr);
    c.height = Math.round(goster.h * dpr);
    const ctx = c.getContext("2d");
    if (ctx) ciz(ctx, g, d, alan, (goster.w * dpr) / alan.w, canliCizgi);
  });

  /** Ekran noktası → görünüm uzayı. */
  const gorunumNoktasi = (e: { clientX: number; clientY: number }): Nokta => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: alan.x + ((e.clientX - r.left) / r.width) * alan.w, y: alan.y + ((e.clientY - r.top) / r.height) * alan.h };
  };

  // --- Kalem ve yazı (canvas üzerinde).
  const surukleme = useRef<{ kimlik: string; fark: Nokta } | null>(null);
  const canvasAsagi = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!g || (arac !== "kalem" && arac !== "yazi")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pv = gorunumNoktasi(e);
    const pk = gorunumdenKaynaga(pv, g.boyut, d.ceyrek);
    if (arac === "kalem") {
      setCanliCizgi({ renk, kalinlik: KALEM_KALINLIKLARI[kalinlik].oran * Math.max(g.boyut.w, g.boyut.h), noktalar: [pk] });
      return;
    }
    // Yazı: var olana dokunulduysa seç ve sürükle; boş yere dokunulduysa yeni yazı.
    const vurulan = [...d.yazilar].reverse().find((y) => icinde(pv, yaziKutusu(y, g.boyut, d.ceyrek)));
    if (vurulan) {
      setSeciliYazi(vurulan.kimlik);
      surukleme.current = { kimlik: vurulan.kimlik, fark: { x: vurulan.merkez.x - pk.x, y: vurulan.merkez.y - pk.y } };
      yaz(d);
      return;
    }
    const yeni = {
      kimlik: crypto.randomUUID(),
      metin: "",
      renk,
      merkez: pk,
      boyut: YAZI_ORANI * Math.min(g.boyut.w, g.boyut.h),
      ceyrek: d.ceyrek,
    };
    yaz({ ...d, yazilar: [...d.yazilar.filter((y) => y.metin.trim()), yeni] });
    setSeciliYazi(yeni.kimlik);
    requestAnimationFrame(() => yaziGirdisi.current?.focus());
  };
  const canvasHareket = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!g) return;
    if (canliCizgi) {
      const pk = gorunumdenKaynaga(gorunumNoktasi(e), g.boyut, d.ceyrek);
      setCanliCizgi({ ...canliCizgi, noktalar: [...canliCizgi.noktalar, pk] });
    } else if (surukleme.current) {
      const pk = gorunumdenKaynaga(gorunumNoktasi(e), g.boyut, d.ceyrek);
      const s = surukleme.current;
      yaz({ ...d, yazilar: d.yazilar.map((y) => (y.kimlik === s.kimlik ? { ...y, merkez: { x: pk.x + s.fark.x, y: pk.y + s.fark.y } } : y)) }, false);
    }
  };
  const canvasYukari = () => {
    if (canliCizgi) {
      yaz({ ...d, cizgiler: [...d.cizgiler, canliCizgi] });
      setCanliCizgi(null);
    }
    surukleme.current = null;
  };

  // --- Kırpma çerçevesi (görünüm uzayı ↔ ekran px).
  const kirpSurukleme = useRef<{ tutamac: Tutamac; x: number; y: number; bas: Dikdortgen; once: DuzenlemeDurumu } | null>(null);
  const kirpAsagi = (tutamac: Tutamac, e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    kirpSurukleme.current = { tutamac, x: e.clientX, y: e.clientY, bas: kirpmaAlani, once: d };
  };
  const kirpHareket = (e: ReactPointerEvent<HTMLElement>) => {
    const s = kirpSurukleme.current;
    if (!s || goster.w <= 0) return;
    const olcek = gorunum.w / goster.w;
    const enAz = Math.min(gorunum.w, gorunum.h) * 0.08;
    yaz({ ...d, kirpma: kirpmaSurukle(s.bas, s.tutamac, (e.clientX - s.x) * olcek, (e.clientY - s.y) * olcek, gorunum, oran, enAz) }, false);
  };
  const kirpYukari = () => {
    const s = kirpSurukleme.current;
    kirpSurukleme.current = null;
    if (!s || !secili) return;
    // Sürükleme tek adım olarak geri alınır.
    setKayitlar((o) => {
      const k = o[secili.kimlik];
      return k ? { ...o, [secili.kimlik]: { durum: k.durum, gecmis: [...k.gecmis, s.once].slice(-50) } } : o;
    });
  };

  const aracSec = (a: Arac) => {
    setSeciliYazi(null);
    // Kırpmadan çıkarken alan görselin tamamıysa kırpma yok sayılır.
    if (arac === "kirp" && d.kirpma && d.kirpma.x <= 0.5 && d.kirpma.y <= 0.5 && Math.abs(d.kirpma.w - gorunum.w) < 1 && Math.abs(d.kirpma.h - gorunum.h) < 1) {
      yaz({ ...d, kirpma: null }, false);
    }
    setArac((o) => (o === a ? null : a));
  };
  const oranSec = (o: number | null) => {
    setOran(o);
    if (o) yaz({ ...d, kirpma: oranliKirpma(gorunum, o) });
  };
  const renkSec = (r: string) => {
    setRenk(r);
    if (seciliYazi) yaz({ ...d, yazilar: d.yazilar.map((y) => (y.kimlik === seciliYazi ? { ...y, renk: r } : y)) });
  };
  const yazi = d.yazilar.find((y) => y.kimlik === seciliYazi) ?? null;

  const bitir = async (duzenlemeli: boolean) => {
    if (isleniyorRef.current) return;
    isleniyorRef.current = true;
    setIsleniyor(true);
    setHata(null);
    try {
      const sonuclar: { kimlik: string; dosya: File }[] = [];
      for (const e of ekler) {
        if (!ekRef.current.some((x) => x.kimlik === e.kimlik)) continue;
        let acik: Gorsel | null = null;
        try {
          acik = await bitmapAc(e.dosya);
          const durum = duzenlemeli ? (kayitlar[e.kimlik]?.durum ?? BOS_DURUM) : BOS_DURUM;
          sonuclar.push({ kimlik: e.kimlik, dosya: await jpegeCevir(acik, durum, e.dosya.name || "fotograf") });
        } finally {
          acik?.bitmap.close();
        }
      }
      const gecerli = gonderilecekSonuclar(sonuclar, ekRef.current.map((e) => e.kimlik));
      if (gecerli.length === 0) {
        isleniyorRef.current = false;
        setIsleniyor(false);
        return;
      }
      props.onGonder(gecerli);
      if (gecerli.length < ekler.length) {
        isleniyorRef.current = false;
        setIsleniyor(false);
      }
    } catch {
      isleniyorRef.current = false;
      setHata("Fotoğraf işlenemedi. Belge olarak gönderebilir ya da fotoğrafı kaldırabilirsiniz.");
      setIsleniyor(false);
    }
  };

  const duzenlemeVar = Object.values(kayitlar).some((k) => !duzenlenmedi(k.durum));
  const kapat = (neden: "esc" | "iptal" | "arka-plan") => {
    if (onayAcik) return;
    const karar = kapatmaKarari({
      isleniyor: isleniyorRef.current,
      yaziOdakta: neden === "esc" && yaziGirdisi.current !== null && document.activeElement === yaziGirdisi.current,
      fotoSayisi: ekler.length,
      duzenlemeVar,
    });
    if (karar === "engelle" || karar === "yazi") {
      if (karar === "yazi") setSeciliYazi(null);
      return;
    }
    if (karar === "onay") {
      setOnayAcik(true);
      return;
    }
    props.onIptal();
  };

  const acilamayan = gorsel === "hata";
  const sira = secili ? ekler.indexOf(secili) : 0;
  const kc = arac === "kirp" && goster.w > 0 ? goster.w / gorunum.w : 0;
  return (
    <ModalPencere
      acik
      onKapat={() => {
        // Silme yok. Chrome cancel'sız Esc buraya düşse de fotoğraf çıkmaz; karar onKapanisIstegi'dedir.
        // Silme yalnızca onaydaki Sil ya da İptal düğmesinin kapat() yoluyladır.
      }}
      onKapanisIstegi={(neden) => kapat(neden)}
      aria-label="Fotoğrafı düzenle"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden bg-neutral-900 p-0 text-white backdrop:bg-black/80 open:flex"
    >
      <header className="flex items-center gap-2 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button type="button" className={ARAC_DUGMESI} aria-label="İptal: fotoğrafları çıkar" title="İptal (Esc)" onClick={() => kapat("iptal")} disabled={isleniyor}>
          <Simge ad="kapat" boyut={20} />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
          Fotoğrafı düzenle{ekler.length > 1 ? ` (${sira + 1} / ${ekler.length})` : ""}
        </h2>
        <div role="toolbar" aria-label="Düzenleme araçları" className="flex flex-wrap items-center gap-1">
          <button type="button" className={ARAC_DUGMESI} aria-pressed={arac === "kirp"} disabled={!g} onClick={() => aracSec("kirp")}>
            <span aria-hidden="true">⛶</span>Kırp
          </button>
          <button
            type="button"
            className={ARAC_DUGMESI}
            disabled={!g}
            onClick={() => {
              if (!g) return;
              setSeciliYazi(null);
              yaz(dondur(d, g.boyut));
            }}
          >
            <span aria-hidden="true">⟳</span>Döndür
          </button>
          <button type="button" className={ARAC_DUGMESI} aria-pressed={arac === "kalem"} disabled={!g} onClick={() => aracSec("kalem")}>
            <span aria-hidden="true">✎</span>Kalem
          </button>
          <button type="button" className={ARAC_DUGMESI} aria-pressed={arac === "yazi"} disabled={!g} onClick={() => aracSec("yazi")}>
            <span aria-hidden="true">T</span>Yazı
          </button>
          <button type="button" className={ARAC_DUGMESI} disabled={!kayit.gecmis.length} onClick={geriAl}>
            <span aria-hidden="true">↶</span>Geri al
          </button>
          <button
            type="button"
            className={ARAC_DUGMESI}
            disabled={d === BOS_DURUM}
            onClick={() => {
              setSeciliYazi(null);
              setOran(null);
              yaz(BOS_DURUM);
            }}
          >
            <span aria-hidden="true">⌫</span>Sıfırla
          </button>
        </div>
      </header>

      {/* Aracın seçenekleri */}
      {arac && (
        <div className="flex flex-wrap items-center justify-center gap-2 px-3 pb-2 text-xs">
          {arac === "kirp" &&
            KIRPMA_ORANLARI.map((o) => (
              <button key={o.ad} type="button" className="min-h-9 rounded-full border border-white/40 px-3 aria-pressed:bg-white aria-pressed:text-black" aria-pressed={oran === o.oran} onClick={() => oranSec(o.oran)}>
                {o.ad}
              </button>
            ))}
          {(arac === "kalem" || arac === "yazi") && (
            <div role="group" aria-label="Renk" className="flex gap-2">
              {KALEM_RENKLERI.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="size-9 rounded-full border-2 border-white/60 aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-2 aria-pressed:ring-offset-neutral-900"
                  style={{ backgroundColor: r }}
                  aria-label={KALEM_RENK_ADLARI[r]}
                  aria-pressed={(yazi?.renk ?? renk) === r}
                  onClick={() => renkSec(r)}
                />
              ))}
            </div>
          )}
          {arac === "kalem" && (
            <div role="group" aria-label="Kalınlık" className="flex gap-1">
              {KALEM_KALINLIKLARI.map((k, i) => (
                <button key={k.ad} type="button" className="min-h-9 rounded-full border border-white/40 px-3 aria-pressed:bg-white aria-pressed:text-black" aria-pressed={kalinlik === i} onClick={() => setKalinlik(i)}>
                  {k.ad}
                </button>
              ))}
            </div>
          )}
          {arac === "yazi" &&
            (yazi ? (
              <input
                ref={yaziGirdisi}
                className="min-h-9 w-56 rounded-md border border-white/40 bg-black/40 px-2 text-sm text-white"
                aria-label="Yazı"
                placeholder="Yazınızı girin"
                maxLength={80}
                value={yazi.metin}
                onChange={(e) => yaz({ ...d, yazilar: d.yazilar.map((y) => (y.kimlik === yazi.kimlik ? { ...y, metin: e.target.value } : y)) }, false)}
              />
            ) : (
              <span className="text-white/70">Yazı eklemek için fotoğrafa dokunun; yazıyı sürükleyerek taşıyın.</span>
            ))}
        </div>
      )}

      <div ref={sahne} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {!g && <p className="text-sm text-white/70">{gorsel === "hata" ? "Bu fotoğraf açılamadı. Belge olarak gönderebilirsiniz." : "Fotoğraf açılıyor…"}</p>}
        {g && (
          <div className="relative" style={{ width: goster.w, height: goster.h }}>
            <canvas
              ref={canvas}
              className="block size-full"
              style={{ touchAction: "none", cursor: arac === "kalem" ? "crosshair" : arac === "yazi" ? "text" : "default" }}
              role="img"
              aria-label={`Düzenlenen fotoğraf: ${secili?.dosya.name ?? ""}`}
              onPointerDown={canvasAsagi}
              onPointerMove={canvasHareket}
              onPointerUp={canvasYukari}
              onPointerCancel={canvasYukari}
            />
            {arac === "kirp" && kc > 0 && (
              <div
                className="absolute cursor-move border-2 border-white outline-[9999px] outline-black/55 outline-solid"
                style={{ left: kirpmaAlani.x * kc, top: kirpmaAlani.y * kc, width: kirpmaAlani.w * kc, height: kirpmaAlani.h * kc, touchAction: "none" }}
                onPointerDown={(e) => kirpAsagi("tasi", e)}
                onPointerMove={kirpHareket}
                onPointerUp={kirpYukari}
                onPointerCancel={kirpYukari}
              >
                {(["sol-ust", "sag-ust", "sol-alt", "sag-alt"] as const).map((t) => (
                  <span
                    key={t}
                    aria-hidden="true"
                    className={`absolute size-8 ${t.startsWith("sol") ? "-left-4" : "-right-4"} ${t.endsWith("ust") ? "-top-4" : "-bottom-4"} flex items-center justify-center`}
                    style={{ touchAction: "none", cursor: t === "sol-ust" || t === "sag-alt" ? "nwse-resize" : "nesw-resize" }}
                    onPointerDown={(e) => kirpAsagi(t, e)}
                    onPointerMove={kirpHareket}
                    onPointerUp={kirpYukari}
                    onPointerCancel={kirpYukari}
                  >
                    <span className="size-4 rounded-md border-2 border-neutral-900 bg-white" />
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {ekler.length > 1 && (
        <ul className="flex justify-center gap-2 overflow-x-auto px-3 py-2" aria-label="Fotoğraflar">
          {ekler.map((e, i) => (
            <li key={e.kimlik}>
              <button
                type="button"
                className="block size-14 overflow-hidden rounded-md border-2 border-transparent aria-[current=true]:border-white"
                aria-label={`Fotoğraf ${i + 1}`}
                aria-current={e.kimlik === secili?.kimlik}
                disabled={isleniyor}
                onClick={() => {
                  setSeciliYazi(null);
                  setCanliCizgi(null);
                  setSeciliKimlik(e.kimlik);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- yerel önizleme (blob: adresi) */}
                {e.onizleme && <img src={e.onizleme} alt="" className="size-full object-cover" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      <footer className="flex flex-col gap-2 border-t border-white/10 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {hata && (
          <p role="alert" className="rounded-md bg-tehlike-acik px-2 py-1 text-xs text-tehlike">
            {hata}
          </p>
        )}
        <textarea
          className="min-h-11 w-full resize-none rounded-md border border-white/30 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/50"
          rows={2}
          aria-label={ekler.length > 1 ? "Açıklama (ilk fotoğrafa eklenir)" : "Açıklama"}
          placeholder={ekler.length > 1 ? "Açıklama ekleyin (ilk fotoğrafa eklenir)" : "Açıklama ekleyin"}
          maxLength={props.aciklamaAzami}
          value={props.aciklama}
          onChange={(e) => props.onAciklama(e.target.value)}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Dugme tur="metin" className="text-white" disabled={isleniyor} onClick={props.onBelgeOlarak} title="Dönüştürmeden, orijinal dosya belge olarak gider (en fazla 20 MB)">
            Belge olarak gönder
          </Dugme>
          <Dugme tur="metin" className="text-white" disabled={isleniyor || acilamayan} onClick={() => void bitir(false)}>
            Düzenlemeden gönder
          </Dugme>
          <Dugme tur="ana" yukleniyor={isleniyor} disabled={acilamayan} onClick={() => void bitir(true)}>
            Gönder{ekler.length > 1 ? ` (${ekler.length})` : ""}
          </Dugme>
        </div>
      </footer>
      <Diyalog
        acik={onayAcik}
        onKapat={() => setOnayAcik(false)}
        baslik="Fotoğraflar ve düzenlemeler silinsin mi?"
        eylemler={
          <>
            <Dugme tur="metin" onClick={() => setOnayAcik(false)}>
              Vazgeç
            </Dugme>
            <Dugme
              tur="tehlike"
              onClick={() => {
                setOnayAcik(false);
                props.onIptal();
              }}
            >
              Sil
            </Dugme>
          </>
        }
      >
        Eklenen fotoğraflar yazma alanından çıkar.
      </Diyalog>
    </ModalPencere>
  );
}
