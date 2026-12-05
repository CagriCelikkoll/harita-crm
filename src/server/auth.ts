import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";
import * as authSchema from "./db/auth-schema";
import { davetKabulEt, kayitIzni } from "./repo/sistem/uyelik";
import { COK_FAZLA_DENEME_MESAJI, denemeIzinli, sinirliUc } from "./giris-siniri";
import { DAVET_BASLIGI } from "@/lib/sabitler";

const davetBelirteci = (c: { headers?: Headers; request?: Request } | null) =>
  (c?.headers ?? c?.request?.headers)?.get(DAVET_BASLIGI)?.trim().slice(0, 200) || null;

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  // Oturum: 7 gün; kullanıldıkça günde bir uzar (Better Auth varsayılanlarıyla aynı, burada açıkça). Çerez httpOnly,
  // SameSite=Lax, Secure (aşağıda useSecureCookies). Çerez önbelleği kapalı: çıkış, üyelikten çıkarma ve geçici şifre
  // (oturumların silinmesi) bir sonraki istekte geçerli olur.
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  // KAYIT_KIPI=davetle (canlı): yalnızca ilk yönetici ve geçerli davet bağlantısıyla (belirteç + aynı e-posta) kayıt
  // olunur (repo/sistem/uyelik.ts). Kayıt olunca davet hemen kabul edilir: bağlantı ikinci kez kullanılamaz.
  databaseHooks: {
    user: {
      create: {
        before: async (yeni, c) => {
          const karar = kayitIzni(yeni.email, process.env, new Date(), davetBelirteci(c));
          if (!karar.izinli) throw new APIError("FORBIDDEN", { message: karar.mesaj, code: "KAYIT_KAPALI" });
        },
        after: async (yeni, c) => {
          const belirtec = davetBelirteci(c);
          // davetKabulEt e-postanın davetle aynı olduğunu da denetler (açık kipte de). Kabul olmazsa (ör. davet kayıt
          // sırasında iptal edildi / süresi doldu) kullanıcı üyeliksiz kalır; yalnızca userId ve sonuç loglanır
          // (e-posta, belirteç, şifre yazılmaz).
          if (!belirtec) return;
          const sonuc = davetKabulEt(belirtec, yeni.id);
          if (sonuc.durum !== "kabul") console.warn("Kayıt sonrası davet kabul edilmedi", { userId: yeni.id, sonuc: sonuc.durum });
        },
      },
    },
  },
  // Kaba kuvvet koruması: giriş ve kayıtta IP ve e-posta başına sınır (giris-siniri.ts). Yalnızca HTTP isteği.
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const uc = sinirliUc(ctx.path);
      if (!uc || !ctx.request) return;
      const eposta = (ctx.body as { email?: unknown } | undefined)?.email;
      if (!denemeIzinli(uc, getIP(ctx.request, ctx.context.options), eposta)) {
        throw new APIError("TOO_MANY_REQUESTS", { message: COK_FAZLA_DENEME_MESAJI, code: "COK_FAZLA_DENEME" });
      }
    }),
  },
  advanced: {
    // Oturum çerezleri her zaman httpOnly'dir (Better Auth varsayılanı) ve Secure olarak işaretlenir.
    // Chrome/Firefox/Safari http://localhost üzerinde Secure çerezleri kabul eder. Yalnızca localhost
    // dışındaki düz HTTP bir geliştirme ortamı için AUTH_INSECURE_COOKIES=true verilebilir.
    useSecureCookies: process.env.AUTH_INSECURE_COOKIES !== "true",
  },
  plugins: [nextCookies()], // son eklenti olmalı
});
