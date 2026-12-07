// npm run sifre-sifirla: argüman veritabanından önce denetlenir; dosya yoksa oluşturulmaz; açılan yol yazılır.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { veritabaniAc } from "@/server/db";
import { migrasyonlariUygula } from "@/server/db/migrasyon";

const KOK = path.resolve(__dirname, "..");
const klasor = fs.mkdtempSync(path.join(os.tmpdir(), "harita-crm-sifre-"));

function calistir(args: string[], databasePath: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_PATH: databasePath, TSX_TSCONFIG_PATH: path.join(KOK, "tsconfig.json") };
  for (const k of Object.keys(env)) if (k.startsWith("VITEST")) delete env[k];
  try {
    const cikti = execFileSync(
      process.execPath,
      ["--import", pathToFileURL(path.join(KOK, "node_modules", "tsx", "dist", "loader.mjs")).href, path.join(KOK, "scripts", "sifre-sifirla.ts"), ...args],
      { cwd: klasor, env, encoding: "utf8", stdio: "pipe" },
    );
    return { kod: 0, cikti };
  } catch (h) {
    const e = h as { status: number; stdout: string; stderr: string };
    return { kod: e.status, cikti: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}

describe("sifre-sifirla komutu", { timeout: 60_000 }, () => {
  it("argüman yoksa kullanımı yazar ve veritabanı oluşturmaz", () => {
    const yok = path.join(klasor, "olusmasin.db");
    const r = calistir([], yok);
    expect(r.kod).toBe(1);
    expect(r.cikti).toMatch(/Kullanım: npm run sifre-sifirla/);
    expect(fs.existsSync(yok)).toBe(false);
  });

  it("veritabanı yoksa oluşturmadan durur; varsa yolu yazar", () => {
    const yok = path.join(klasor, "yok", "crm.db");
    const eksik = calistir(["kimse@ornek.test"], yok);
    expect(eksik.kod).toBe(1);
    expect(eksik.cikti).toContain(yok);
    expect(eksik.cikti).toMatch(/oluşturulmadı/);
    expect(fs.existsSync(yok)).toBe(false);
    expect(fs.existsSync(path.dirname(yok))).toBe(false);

    const varOlan = path.join(klasor, "var.db");
    const acik = veritabaniAc(varOlan);
    migrasyonlariUygula(acik, path.join(KOK, "drizzle"));
    acik.$client.close();
    const r = calistir(["kimse@ornek.test"], varOlan);
    expect(r.kod).toBe(1);
    expect(r.cikti).toContain(`Veritabanı: ${varOlan}`);
    expect(r.cikti).toMatch(/kullanıcı yok/);
    expect(r.cikti).not.toMatch(/Geçici şifre/);
    expect(fs.existsSync(varOlan)).toBe(true);
  });
});
