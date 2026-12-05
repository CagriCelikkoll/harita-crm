// Aşama 4 (güvenlik düzeltmeleri): dış bağlantılar yalnızca http/https ise tıklanabilir; Better Auth oturum çerezi
// httpOnly + SameSite=Lax + Secure ve 7 günlük.
import { describe, expect, it } from "vitest";
import { auth } from "@/server/auth";
import { disBaglanti } from "@/lib/yol";

describe("dış bağlantı", () => {
  it("yalnızca http ve https bağlantı olur", () => {
    expect(disBaglanti("https://ornek.com.tr/")).toBe("https://ornek.com.tr/");
    expect(disBaglanti(" http://ornek.com ")).toBe("http://ornek.com/");
    for (const kotu of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>", "vbscript:x", "ornek.com", "", null, undefined]) {
      expect(disBaglanti(kotu), String(kotu)).toBeNull();
    }
  });
});

describe("oturum çerezi", { timeout: 30_000 }, () => {
  it("httpOnly, SameSite=Lax, Secure; süre 7 gün", async () => {
    expect(auth.options.session).toMatchObject({ expiresIn: 604_800, updateAge: 86_400 });
    await auth.api.signUpEmail({ body: { email: "cerez@ornek.test", password: "cok-gizli-sifre-123", name: "Çerez" }, headers: new Headers() });
    const y = await auth.api.signInEmail({ body: { email: "cerez@ornek.test", password: "cok-gizli-sifre-123" }, asResponse: true });
    const cerez = y.headers.get("set-cookie") ?? "";
    expect(cerez).toMatch(/session_token=/);
    expect(cerez).toMatch(/HttpOnly/i);
    expect(cerez).toMatch(/SameSite=Lax/i);
    expect(cerez).toMatch(/Secure/i);
    expect(cerez).toMatch(/Max-Age=604800/i);
  });
});
