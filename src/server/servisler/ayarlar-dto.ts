// Mesajlaşma ayarlarının istemciye giden biçimi. Sağlayıcı kimlik bilgileri YOKTUR: yalnızca "tanımlı mı".
import { DENETIM_DUSUK_KALITE_SAAT_SINIRI } from "@/lib/kalite-onay";
import { DENETIM_IYS_KONTROLU, KANALLAR, type Kanal } from "@/lib/mesajlasma";
import type { TenantContext } from "../repo/baglam";
import { denetimKayitlariListele } from "../repo/denetim";
import { iletiAyarlariGetir } from "../repo/ileti-ayarlari";
import { saglayiciDurumlari } from "../repo/saglayicilar";
import { gunlukSinir, ticariIletiEksikleri } from "./ileti";
import { whatsappSiniri } from "./whatsapp";

export type MesajlasmaAyarlariDto = {
  gonderenUnvani: string | null;
  iletisimBilgisi: string | null;
  iysNo: string | null;
  smsRetNumarasi: string | null;
  yetkiliTelefonu: string | null;
  whatsappSablonu: string | null;
  /** Kullanıcı başına geçerli günlük WhatsApp sınırı ve çalışma alanına özel değer (null = varsayılan). */
  whatsappGunlukSinir: number;
  whatsappSinirOzel: number | null;
  sorumlulukOnayi: boolean;
  sorumlulukOnayTarihi: string | null;
  /** Çalışma alanının İYS kontrolü (varsayılan açık) ve son değişikliğin denetim kaydı (kim, ne zaman). */
  iysKontrolu: boolean;
  iysKontroluSonDegisiklik: { acik: boolean; kullanici: string | null; tarih: string } | null;
  gonderimBaslangicDk: number;
  gonderimBitisDk: number;
  gunlukSinirlar: Record<Kanal, number>;
  saglayicilar: Record<Kanal, { tanimli: boolean; saglayici: string | null; guncellemeTarihi: string | null }>;
  eksikAyarlar: string[];
  /** SMS için ayrıca eksik olanlar (ret numarası). */
  smsEksikAyarlar: string[];
};

export type DusukKaliteSaatSiniriDto = {
  acik: boolean;
  sonDegisiklik: { acik: boolean; kullanici: string | null; tarih: string } | null;
};

/** Ayarlar → WhatsApp anahtarı ve son denetim kaydı. Satır yoksa açık sayılır. */
export function dusukKaliteSaatSiniriDto(ctx: TenantContext): DusukKaliteSaatSiniriDto {
  const son = denetimKayitlariListele(ctx, { olay: DENETIM_DUSUK_KALITE_SAAT_SINIRI, limit: 1 })[0];
  return {
    acik: iletiAyarlariGetir(ctx).dusukKaliteSaatSiniri,
    sonDegisiklik: son ? { acik: son.deger === "acik", kullanici: son.kullaniciAdi, tarih: son.tarih.toISOString() } : null,
  };
}

export function mesajlasmaAyarlariDto(ctx: TenantContext): MesajlasmaAyarlariDto {
  const a = iletiAyarlariGetir(ctx);
  const s = saglayiciDurumlari(ctx);
  return {
    gonderenUnvani: a.gonderenUnvani,
    iletisimBilgisi: a.iletisimBilgisi,
    iysNo: a.iysNo,
    smsRetNumarasi: a.smsRetNumarasi,
    yetkiliTelefonu: a.yetkiliTelefonu,
    whatsappSablonu: a.whatsappSablonu,
    whatsappGunlukSinir: whatsappSiniri(a),
    whatsappSinirOzel: a.whatsappGunlukSinir,
    sorumlulukOnayi: Boolean(a.sorumlulukOnayTarihi),
    sorumlulukOnayTarihi: a.sorumlulukOnayTarihi?.toISOString() ?? null,
    iysKontrolu: a.iysKontrolu,
    iysKontroluSonDegisiklik: ((d) => (d ? { acik: d.deger === "acik", kullanici: d.kullaniciAdi, tarih: d.tarih.toISOString() } : null))(
      denetimKayitlariListele(ctx, { olay: DENETIM_IYS_KONTROLU, limit: 1 })[0],
    ),
    gonderimBaslangicDk: a.gonderimBaslangicDk,
    gonderimBitisDk: a.gonderimBitisDk,
    gunlukSinirlar: Object.fromEntries(KANALLAR.map((k) => [k, gunlukSinir(a, k)])) as Record<Kanal, number>,
    saglayicilar: Object.fromEntries(
      KANALLAR.map((k) => [
        k,
        { tanimli: s[k].tanimli, saglayici: s[k].saglayici, guncellemeTarihi: s[k].guncellemeTarihi?.toISOString() ?? null },
      ]),
    ) as MesajlasmaAyarlariDto["saglayicilar"],
    eksikAyarlar: ticariIletiEksikleri(a),
    smsEksikAyarlar: ticariIletiEksikleri(a, "sms"),
  };
}
