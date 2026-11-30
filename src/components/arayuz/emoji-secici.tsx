"use client";
// Yazma alanının yanındaki emoji seçici. Dışarı tıklama ve Esc kapatır (lib/disari-tiklama).
// Seçilen emoji imlecin olduğu yere eklenir; panel açık kalır. Son kullanılanlar kullanıcı başına
// localStorage'da (en fazla 24); depo yoksa bölüm gösterilmez.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { ekranaSigdir } from "@/components/arayuz/acilir-panel";
import { Dugme, YAZMA_ARAC_SINIFI, YazmaAracEtiketi } from "@/components/arayuz/dugme";
import { useDisariTiklama } from "@/lib/disari-tiklama";
import {
  EMOJI_KATEGORILERI,
  EMOJI_LISTESI,
  emojiSuz,
  imleceEmojiEkle,
  kategoridekiler,
  sonEmojiAnahtari,
  sonEmojiEkle,
  sonEmojileriOku,
  sonEmojileriYaz,
  type EmojiKategoriId,
} from "@/lib/emoji-listesi";
import { tarayiciDeposu } from "@/lib/liste-tercihi";

const AD = new Map(EMOJI_LISTESI.map((e) => [e.karakter, e.ad]));

export function EmojiSecici(props: {
  kullaniciId: string;
  metin: string;
  azami: number;
  hedef: RefObject<HTMLTextAreaElement | null>;
  onMetin: (metin: string, imlec: number) => void;
  disabled?: boolean;
}) {
  const [acik, setAcik] = useState(false);
  const [sorgu, setSorgu] = useState("");
  const [kategori, setKategori] = useState<EmojiKategoriId>("sik");
  const [son, setSon] = useState<string[]>([]);
  const kok = useRef<HTMLDivElement>(null);
  const dugme = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const imlec = useRef({ bas: 0, bit: 0 });
  const panelId = useId();
  const anahtar = sonEmojiAnahtari(props.kullaniciId);

  useDisariTiklama(
    acik,
    [kok],
    (neden) => {
      setAcik(false);
      setSorgu("");
      if (neden === "esc") dugme.current?.focus();
    },
    { tiklamayiYut: true },
  );

  useEffect(() => {
    const el = props.hedef.current;
    if (!el) return;
    const kaydet = () => {
      imlec.current = { bas: el.selectionStart ?? el.value.length, bit: el.selectionEnd ?? el.value.length };
    };
    kaydet();
    el.addEventListener("keyup", kaydet);
    el.addEventListener("click", kaydet);
    el.addEventListener("select", kaydet);
    el.addEventListener("blur", kaydet);
    return () => {
      el.removeEventListener("keyup", kaydet);
      el.removeEventListener("click", kaydet);
      el.removeEventListener("select", kaydet);
      el.removeEventListener("blur", kaydet);
    };
  }, [props.hedef]);

  useLayoutEffect(() => {
    const el = panel.current;
    const dugmeEl = dugme.current;
    if (!acik || !el || !dugmeEl) return;
    const yerlestir = () => {
      el.style.translate = "";
      const ust = dugmeEl.getBoundingClientRect().top;
      el.style.maxHeight = `${Math.max(0, Math.floor(ust - 8))}px`;
      const r = el.getBoundingClientRect();
      const dx = ekranaSigdir(r.left, r.right, document.documentElement.clientWidth);
      if (dx) el.style.translate = `${Math.round(dx)}px 0`;
    };
    yerlestir();
    window.addEventListener("resize", yerlestir);
    window.visualViewport?.addEventListener("resize", yerlestir);
    return () => {
      window.removeEventListener("resize", yerlestir);
      window.visualViewport?.removeEventListener("resize", yerlestir);
    };
  }, [acik, sorgu, kategori, son]);

  const arama = sorgu.trim().length > 0;
  const gorunen = useMemo(() => (arama ? emojiSuz(sorgu) : kategoridekiler(kategori)), [arama, sorgu, kategori]);
  const sonKayitlar = son.map((karakter) => ({ karakter, ad: AD.get(karakter) ?? karakter }));

  const sec = (karakter: string) => {
    const el = props.hedef.current;
    const canli = el !== null && document.activeElement === el;
    const bas = canli ? el.selectionStart : imlec.current.bas;
    const bit = canli ? el.selectionEnd : imlec.current.bit;
    const sonuc = imleceEmojiEkle(props.metin, bas, bit, karakter, props.azami);
    imlec.current = { bas: sonuc.imlec, bit: sonuc.imlec };
    props.onMetin(sonuc.metin, sonuc.imlec);
    if (sonuc.metin === props.metin) return;
    const yeni = sonEmojiEkle(son, karakter);
    setSon(yeni);
    sonEmojileriYaz(tarayiciDeposu(), anahtar, yeni);
  };

  return (
    <div ref={kok} className="relative">
      <Dugme
        ref={dugme}
        tur="metin"
        className={YAZMA_ARAC_SINIFI}
        aria-label="Emoji ekle"
        aria-haspopup="dialog"
        aria-expanded={acik}
        aria-controls={panelId}
        disabled={props.disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setSon(sonEmojileriOku(tarayiciDeposu(), anahtar));
          setAcik((x) => !x);
        }}
      >
        <span aria-hidden="true" className="inline-flex size-4 items-center justify-center text-base leading-none">
          😊
        </span>
        <YazmaAracEtiketi>Emoji</YazmaAracEtiketi>
      </Dugme>
      {acik && (
        <div
          ref={panel}
          id={panelId}
          role="dialog"
          aria-label="Emoji seç"
          className="absolute bottom-full left-0 z-30 mb-1 flex w-[min(22rem,calc(100vw-1rem))] flex-col overflow-y-auto rounded-lg border border-kenar bg-white p-2 shadow-yukselti"
        >
          <input
            type="text"
            value={sorgu}
            onChange={(e) => setSorgu(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            placeholder="Emoji ara"
            aria-label="Emoji ara"
            autoComplete="off"
            className="girdi sticky top-0 z-10 mb-2 bg-white"
          />
          {!arama && sonKayitlar.length > 0 && (
            <Bolum baslik="Son kullanılanlar">
              <Izgara kayitlar={sonKayitlar} onSec={sec} />
            </Bolum>
          )}
          {!arama && (
            <div role="tablist" aria-label="Emoji kategorileri" className="mb-1 flex gap-1 overflow-x-auto pb-1">
              {EMOJI_KATEGORILERI.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="tab"
                  aria-selected={kategori === k.id}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium max-[640px]:min-h-11 ${kategori === k.id ? "bg-ana-acik text-ana-koyu" : "text-metin-ikincil hover:bg-uzerine-gelme"}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setKategori(k.id)}
                >
                  {k.ad}
                </button>
              ))}
            </div>
          )}
          {gorunen.length === 0 ? (
            <p className="px-1 py-3 text-center text-xs text-soluk">Eşleşen emoji yok</p>
          ) : (
            <Izgara kayitlar={gorunen} onSec={sec} />
          )}
        </div>
      )}
    </div>
  );
}

function Bolum(props: { baslik: string; children: ReactNode }) {
  return (
    <div className="mb-2">
      <p className="mb-1 px-0.5 text-xs font-semibold text-soluk">{props.baslik}</p>
      {props.children}
    </div>
  );
}

function Izgara(props: { kayitlar: readonly { karakter: string; ad: string }[]; onSec: (karakter: string) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(2rem,1fr))] gap-0.5 max-[640px]:grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))]" role="group" aria-label="Emojiler">
      {props.kayitlar.map((e) => (
        <button
          key={e.karakter}
          type="button"
          className="inline-flex size-8 items-center justify-center rounded-md text-xl hover:bg-uzerine-gelme active:bg-basili max-[640px]:size-11"
          title={e.ad}
          aria-label={e.ad}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => props.onSec(e.karakter)}
        >
          {e.karakter}
        </button>
      ))}
    </div>
  );
}
