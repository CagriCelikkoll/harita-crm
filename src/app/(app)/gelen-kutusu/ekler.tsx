"use client";
// Gelen kutusu yazma alanının dosya ekleri: ataş menüsü (Fotoğraf/Video, Belge; çoklu seçim), sürükle-bırak ve panodan
// yapıştırma (ekran görüntüsü). Göndermeden önce önizleme şeridi (küçük resim / dosya adı + boyut, tek tek kaldırma).
// Tür ve boyut yüklemeden önce denetlenir (lib/gelen-kutusu gidenMedyaOnKontrol; sunucu içerikten ayrıca doğrular).
// Gönderim: her dosya ayrı mesaj, sırayla (/api/sohbetler/[id]/medya); yükleme ilerlemesi XHR ile; hata olan dosyada
// "Tekrar dene" (aynı istemci kimliğiyle: sunucu ikinci kez göndermez).
// Fotoğraf (JPEG / PNG; seçme, sürükle-bırak, yapıştırma) önce düzenleyiciye gider (gorsel-duzenleyici.tsx): orada JPEG'e
// çevrilir (EXIF silinir) ya da "Belge olarak gönder" ile orijinali belge olarak gider. Ataş → Belge ile seçilen fotoğraf
// doğrudan belge olarak eklenir (dönüştürülmez; belge kuralları, 20 MB).
import { useEffect, useRef, useState } from "react";
import { Dugme, MENU_OGESI_SINIFI, YAZMA_ARAC_SINIFI, YazmaAracEtiketi } from "@/components/arayuz/dugme";
import { Simge } from "@/components/arayuz/simge";
import { boyutYaz } from "@/lib/bicim";
import { useDisariTiklama } from "@/lib/disari-tiklama";
import {
  BELGE_MENUSU_ACCEPT,
  DUZENLEME_GIRDI_AZAMI,
  EK_AZAMI,
  GORSEL_VIDEO_ACCEPT,
  gidenMedyaOnKontrol,
  uzantiTuru,
  type GidenMedyaTuru,
} from "@/lib/gelen-kutusu";
import { ONIZLEME_UZUN_KENAR, ciktiBoyutu } from "@/lib/gorsel-duzenleme";
import type { GonderimSonucu } from "@/server/servisler/gelen-kutusu";

export type Ek = {
  kimlik: string;
  istemciKimligi: string;
  dosya: File;
  tur: GidenMedyaTuru | null;
  onizleme: string | null;
  /** Yüklemeden önce reddedildi (tür / boyut): gönderilemez, yalnızca kaldırılır. */
  onHata: string | null;
  durum: "hazir" | "yukleniyor" | "hata";
  ilerleme: number;
  hata: string | null;
  /** Gönderim başlayınca sabitlenir: ilk dosyanın açıklaması ve yanıtlanan mesajı (yeniden denemede aynı kalır). */
  aciklama?: string;
  yanitlananId?: string | null;
  /** Fotoğraf düzenleyicide bekliyor (henüz JPEG'e çevrilmedi): gönderilmez. */
  duzenlenecek?: boolean;
  /** Fotoğraf belge olarak, orijinal haliyle gider (sunucu: belgeOlarak). */
  belgeOlarak?: boolean;
};

const yeniKimlik = () => crypto.randomUUID().replace(/-/g, "");

const fotografMi = (dosya: File) => uzantiTuru(dosya.name || "dosya")?.tur === "image";

/**
 * Yeni ek. Fotoğraf: belge seçeneğiyle belge olarak (orijinal), değilse düzenleyiciye (5 MB sınırı çıktıya uygulanır;
 * yalnızca DUZENLEME_GIRDI_AZAMI'nın üstü baştan reddedilir). Diğerleri: tür ve boyut hemen denetlenir.
 */
export function ekOlustur(dosya: File, secenek: { belge?: boolean } = {}): Ek {
  const ortak = { kimlik: yeniKimlik(), istemciKimligi: yeniKimlik(), dosya, durum: "hazir" as const, ilerleme: 0, hata: null };
  if (fotografMi(dosya)) {
    if (secenek.belge) return { ...ortak, ...belgeOlarakAlanlari(dosya), onizleme: null };
    const bos = dosya.size <= 0 ? "Dosya boş." : null;
    const buyuk =
      dosya.size > DUZENLEME_GIRDI_AZAMI
        ? `Fotoğraf düzenlemek için çok büyük (en fazla ${DUZENLEME_GIRDI_AZAMI / 1024 / 1024} MB). Belge olarak gönderebilirsiniz.`
        : null;
    return { ...ortak, tur: "image", onizleme: null, onHata: bos ?? buyuk, duzenlenecek: !bos && !buyuk };
  }
  const k = gidenMedyaOnKontrol(dosya.name || "dosya", dosya.size);
  const tur = k.tamam ? k.tur : null;
  return { ...ortak, tur, onizleme: tur === "video" ? URL.createObjectURL(dosya) : null, onHata: k.tamam ? null : k.hata };
}

/** Fotoğrafı belge olarak gönderilecek hale getiren alanlar: orijinal dosya, belge sınırı (20 MB). */
export function belgeOlarakAlanlari(dosya: File): Pick<Ek, "tur" | "onHata" | "belgeOlarak" | "duzenlenecek"> {
  const k = gidenMedyaOnKontrol(dosya.name || "dosya", dosya.size, { belgeOlarak: true });
  return { tur: k.tamam ? k.tur : null, onHata: k.tamam ? null : k.hata, belgeOlarak: true, duzenlenecek: false };
}

/** Düzenleyiciden çıkan JPEG: görsel kuralları (5 MB) çıktıya uygulanır. */
export function duzenlenmisAlanlar(dosya: File): Pick<Ek, "dosya" | "tur" | "onHata" | "duzenlenecek" | "belgeOlarak"> {
  const k = gidenMedyaOnKontrol(dosya.name, dosya.size);
  return { dosya, tur: k.tamam ? k.tur : "image", onHata: k.tamam ? null : k.hata, duzenlenecek: false, belgeOlarak: false };
}

const ISTANBUL_ZAMANI = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Yapıştırılan ekran görüntüsünün adı, yerel saatle (Europe/Istanbul): "ekran-goruntusu-2026-11-25-16-17-01.png". */
export const panoDosyaAdi = (zaman: Date) => `ekran-goruntusu-${ISTANBUL_ZAMANI.format(zaman).replace(/[ :]/g, "-")}.png`;

/** Panodan yapıştırılan ekran görüntüsünün adı çoğu tarayıcıda "image.png": zamanla (İstanbul saati) ayırt edilir. */
export function panoDosyalari(veri: DataTransfer | null, simdi = new Date()): File[] {
  if (!veri) return [];
  return [...veri.files].map((f) => (f.name && f.name !== "image.png" ? f : new File([f], panoDosyaAdi(simdi), { type: f.type })));
}

type Yanit = { ok: true; veri: GonderimSonucu } | { ok: false; hata: string };

/** Dosyayı ilerlemeyle gönderir (fetch yükleme ilerlemesi vermez). */
export function ekGonder(sohbetId: string, ek: Ek, ilerleme: (oran: number) => void): Promise<Yanit> {
  return new Promise((coz) => {
    const form = new FormData();
    form.set("dosya", ek.dosya, ek.dosya.name || "dosya");
    form.set("istemciKimligi", ek.istemciKimligi);
    if (ek.aciklama) form.set("aciklama", ek.aciklama);
    if (ek.yanitlananId) form.set("yanitlananId", ek.yanitlananId);
    if (ek.belgeOlarak) form.set("belgeOlarak", "1");
    const x = new XMLHttpRequest();
    x.open("POST", `/api/sohbetler/${sohbetId}/medya`);
    x.responseType = "json";
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) ilerleme(e.loaded / e.total);
    };
    x.onload = () => {
      const govde = x.response as (GonderimSonucu & { hata?: string }) | null;
      if (x.status >= 200 && x.status < 300 && govde?.mesaj) coz({ ok: true, veri: govde });
      else coz({ ok: false, hata: govde?.hata ?? (x.status === 413 ? "Dosya çok büyük." : `Gönderilemedi (HTTP ${x.status}).`) });
    };
    x.onerror = () => coz({ ok: false, hata: "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin." });
    x.send(form);
  });
}

/** Önizlemeler aynı anda değil, bu kuyrukta teker teker üretilir (bir bitmap bitmeden diğeri açılmaz). */
let onizlemeKuyrugu: Promise<unknown> = Promise.resolve();

/** İşleri sırayla çalıştırır; biri bitmeden diğeri başlamaz. Kuyruk hata yüzünden kırılmaz. */
export function onizlemeSirasi<T>(is: () => Promise<T>): Promise<T> {
  const sonuc = onizlemeKuyrugu.then(is, is);
  onizlemeKuyrugu = sonuc.then(
    () => undefined,
    () => undefined,
  );
  return sonuc;
}

/**
 * Şerit için küçük JPEG önizleme (uzun kenar ≤ ONIZLEME_UZUN_KENAR). Tam boyutlu dosya blob'u açılmaz.
 * Aynı anda tek bitmap; bitince hemen bırakılır. Üretilemezse null.
 */
export async function kucukOnizleme(dosya: Blob): Promise<string | null> {
  return onizlemeSirasi(() => kucukOnizlemeUret(dosya));
}

async function kucukOnizlemeUret(dosya: Blob): Promise<string | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(dosya, { imageOrientation: "from-image" });
    const boyut = ciktiBoyutu({ w: bitmap.width, h: bitmap.height }, ONIZLEME_UZUN_KENAR);
    const canvas = document.createElement("canvas");
    canvas.width = boyut.w;
    canvas.height = boyut.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, boyut.w, boyut.h);
    ctx.drawImage(bitmap, 0, 0, boyut.w, boyut.h);
    const blob = await new Promise<Blob | null>((coz) => canvas.toBlob(coz, "image/jpeg", 0.8));
    return blob ? URL.createObjectURL(blob) : null;
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

/** Ek listede yoksa yeni önizleme adresi bırakılır (setEkler güncelleyicisi bunu döner). */
export function kaldirilmisOnizleme(kimlikler: readonly string[], kimlik: string, url: string | null): string | null {
  if (!url) return null;
  return kimlikler.includes(kimlik) ? null : url;
}

/** Ek listesi: ekleme (en fazla EK_AZAMI), kaldırma, güncelleme; önizleme adresleri bırakılır. */
export function useEkler(uyari: (metin: string) => void) {
  const [ekler, setEkler] = useState<Ek[]>([]);
  const ref = useRef(ekler);
  useEffect(() => {
    ref.current = ekler;
  }, [ekler]);
  useEffect(() => () => ref.current.forEach((e) => e.onizleme && URL.revokeObjectURL(e.onizleme)), []);

  const ekle = (dosyalar: File[], secenek: { belge?: boolean } = {}) => {
    if (!dosyalar.length) return;
    const yer = EK_AZAMI - ref.current.length;
    if (yer <= 0) return uyari(`En fazla ${EK_AZAMI} dosya eklenebilir.`);
    if (dosyalar.length > yer) uyari(`En fazla ${EK_AZAMI} dosya eklenebilir; ilk ${yer} dosya eklendi.`);
    const yeni = dosyalar.slice(0, yer).map((d) => ekOlustur(d, secenek));
    setEkler((o) => [...o, ...yeni]);
    for (const e of yeni) {
      if (e.onHata || !fotografMi(e.dosya)) continue;
      void kucukOnizleme(e.dosya).then((url) => {
        if (!url) return;
        setEkler((o) => {
          const birak = kaldirilmisOnizleme(o.map((x) => x.kimlik), e.kimlik, url);
          if (birak) {
            URL.revokeObjectURL(birak);
            return o;
          }
          return o.map((x) => {
            if (x.kimlik !== e.kimlik) return x;
            if (x.onizleme && x.onizleme !== url) URL.revokeObjectURL(x.onizleme);
            return { ...x, onizleme: url };
          });
        });
      });
    }
  };
  const kaldir = (kimlik: string) =>
    setEkler((o) => {
      const e = o.find((x) => x.kimlik === kimlik);
      if (e?.onizleme) URL.revokeObjectURL(e.onizleme);
      return o.filter((x) => x.kimlik !== kimlik);
    });
  const guncelle = (kimlik: string, d: Partial<Ek>) =>
    setEkler((o) => {
      const birak = kaldirilmisOnizleme(
        o.map((x) => x.kimlik),
        kimlik,
        d.onizleme ?? null,
      );
      if (birak) {
        URL.revokeObjectURL(birak);
        return o;
      }
      return o.map((x) => {
        if (x.kimlik !== kimlik) return x;
        // Önizleme değişiyorsa (düzenlenmiş dosya) eskisi bırakılır.
        if (d.onizleme !== undefined && x.onizleme && x.onizleme !== d.onizleme) URL.revokeObjectURL(x.onizleme);
        return { ...x, ...d };
      });
    });
  return { ekler, ref, ekle, kaldir, guncelle };
}

/** Ataş düğmesi: Fotoğraf/Video (telefonda kamera / galeri) ve Belge; çoklu seçim. Dışarı tıklayınca / Esc ile kapanır. */
export function EkDugmesi(props: { disabled?: boolean; onDosyalar: (d: File[], secenek?: { belge?: boolean }) => void }) {
  const [acik, setAcik] = useState(false);
  const gorsel = useRef<HTMLInputElement>(null);
  const belge = useRef<HTMLInputElement>(null);
  const kok = useRef<HTMLDivElement>(null);
  const dugme = useRef<HTMLButtonElement>(null);
  useDisariTiklama(acik, [kok], (neden) => {
    setAcik(false);
    if (neden === "esc") dugme.current?.focus();
  });
  const sec = (e: React.ChangeEvent<HTMLInputElement>, belge = false) => {
    props.onDosyalar([...(e.target.files ?? [])], { belge });
    e.target.value = "";
    setAcik(false);
  };
  return (
    <div ref={kok} className="relative">
      <Dugme
        ref={dugme}
        tur="metin"
        className={YAZMA_ARAC_SINIFI}
        aria-label="Dosya ekle"
        aria-haspopup="menu"
        aria-expanded={acik}
        disabled={props.disabled}
        onClick={() => setAcik((x) => !x)}
      >
        <Simge ad="atac" boyut={16} />
        <YazmaAracEtiketi>Dosya</YazmaAracEtiketi>
      </Dugme>
      {acik && (
        <div role="menu" className="absolute bottom-full left-0 z-20 mb-1 flex min-w-44 flex-col rounded-lg border border-kenar bg-white p-1 text-sm shadow-yukselti">
          <Dugme tur="metin" role="menuitem" className={MENU_OGESI_SINIFI} onClick={() => gorsel.current?.click()}>
            Fotoğraf / Video
          </Dugme>
          <Dugme tur="metin" role="menuitem" className={MENU_OGESI_SINIFI} onClick={() => belge.current?.click()}>
            Belge (fotoğraf orijinal haliyle)
          </Dugme>
        </div>
      )}
      <input ref={gorsel} type="file" multiple accept={GORSEL_VIDEO_ACCEPT} className="hidden" onChange={sec} aria-label="Fotoğraf ya da video seç" />
      <input ref={belge} type="file" multiple accept={BELGE_MENUSU_ACCEPT} className="hidden" onChange={(e) => sec(e, true)} aria-label="Belge seç" />
    </div>
  );
}

/** Önizleme şeridi: küçük resim ya da dosya adı + boyut, ilerleme, hata ve "Tekrar dene". */
export function EkSeridi(props: { ekler: Ek[]; gonderiliyor: boolean; onKaldir: (kimlik: string) => void; onTekrar: (kimlik: string) => void }) {
  if (!props.ekler.length) return null;
  return (
    <ul className="flex min-w-0 gap-2 overflow-x-auto pb-1" aria-label="Eklenen dosyalar">
      {props.ekler.map((e) => (
        <li
          key={e.kimlik}
          className={`relative flex w-36 shrink-0 flex-col gap-1 rounded-lg border p-1.5 text-xs ${e.onHata || e.durum === "hata" ? "border-tehlike-kenar bg-tehlike-acik" : "border-kenar bg-white"}`}
        >
          {(e.tur === "image" || e.belgeOlarak) && e.onizleme ? (
            // eslint-disable-next-line @next/next/no-img-element -- yerel önizleme (blob: adresi)
            <img src={e.onizleme} alt="" className="h-20 w-full rounded-md object-cover" />
          ) : e.tur === "video" && e.onizleme ? (
            <video src={e.onizleme} muted preload="metadata" className="h-20 w-full rounded-md bg-black object-cover" />
          ) : (
            <div className="flex h-20 items-center justify-center rounded-md bg-zemin px-1 text-center font-semibold text-metin-ikincil uppercase">
              {(e.dosya.name.split(".").pop() ?? "dosya").slice(0, 5)}
            </div>
          )}
          <span className="truncate font-medium" title={e.dosya.name}>
            {e.dosya.name || "dosya"}
          </span>
          <span className="text-soluk">
            {boyutYaz(e.dosya.size)}
            {e.belgeOlarak && " · belge olarak"}
          </span>
          {e.durum === "yukleniyor" && (
            <span className="h-1.5 overflow-hidden rounded-md bg-segment" role="progressbar" aria-valuenow={Math.round(e.ilerleme * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Yükleniyor">
              <span className="block h-full bg-ana transition-[width]" style={{ width: `${Math.round(e.ilerleme * 100)}%` }} />
            </span>
          )}
          {(e.onHata ?? e.hata) && (
            <span role="alert" className="text-tehlike">
              {e.onHata ?? e.hata}
            </span>
          )}
          {e.durum === "hata" && !e.onHata && (
            <button type="button" className="dugme-metin self-start" disabled={props.gonderiliyor} onClick={() => props.onTekrar(e.kimlik)}>
              Tekrar dene
            </button>
          )}
          {e.durum !== "yukleniyor" && (
            <button
              type="button"
              className="dugme-ikon absolute top-1 right-1 !size-7 rounded-full bg-white/90 ring-1 ring-kenar"
              aria-label={`Kaldır: ${e.dosya.name}`}
              onClick={() => props.onKaldir(e.kimlik)}
            >
              <Simge ad="kapat" boyut={14} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
