/**
 * Limit prób logowania (24.12.2026). Trener: „czy ktoś z linkiem do planu
 * mógłby z pomocą AI dostać się do konsoli?”. Hasło jest liczone scryptem,
 * ale bez limitu dało się je zgadywać bez końca. Teraz po 8 nieudanych
 * próbach z jednego adresu — 15 minut przerwy (429).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, wolnyPort, zatrzymaj } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const KATALOG = mkdtempSync(join(tmpdir(), "limit-logowania-test-"));
let konsola: ChildProcess;
let adres = "";

before(async () => {
  const wolny = createServer();
  await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
  const port = (wolny.address() as AddressInfo).port;
  await new Promise<void>((g) => { wolny.close(() => g()); });
  adres = `http://127.0.0.1:${port}`;
  const { ANTHROPIC_API_KEY: _bezKlucza, ...env } = process.env;
  konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
    cwd: KONSOLA,
    env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie") },
    stdio: "ignore",
  });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
    await new Promise((g) => setTimeout(g, 150));
  }
});
after(async () => {
  await zatrzymaj(konsola);
  await usunKatalog(KATALOG);
});

const probuj = (naglowki: Record<string, string> = {}) => fetch(`${adres}/api/logowanie`, {
  method: "POST", headers: { "content-type": "application/json", ...naglowki },
  body: JSON.stringify({ email: "kto@example.com", haslo: "zgaduje" }),
});

test("8 nieudanych prób — 401; dziewiąta — 429 z czasem do końca blokady", async () => {
  for (let i = 0; i < 8; i++) assert.equal((await probuj()).status, 401, `próba ${i + 1}`);
  const zablokowana = await probuj();
  assert.equal(zablokowana.status, 429);
  assert.match(((await zablokowana.json()) as { blad: string }).blad, /Spróbuj ponownie za \d+ min/);
});

test("bez HTTPS za proxy podany x-forwarded-for nie omija blokady", async () => {
  assert.equal((await probuj({ "x-forwarded-for": "203.0.113.7" })).status, 429);
});

test("próby wysłane naraz też się liczą — najwyżej 8 sprawdzeń hasła", async () => {
  // Inny serwer niż wyżej: tam limit jest już wyczerpany.
  const port = await wolnyPort();
  const drugi = spawn(process.execPath, ["--no-warnings", "serwer.ts"], { cwd: KONSOLA, stdio: "ignore",
    env: { ...process.env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "drugi.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie2") } });
  try {
    adres = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 150));
    }
    const kody = (await Promise.all(Array.from({ length: 30 }, () => probuj()))).map((o) => o.status);
    assert.equal(kody.filter((k) => k === 401).length, 8);
    assert.equal(kody.filter((k) => k === 429).length, 22);
  } finally {
    await zatrzymaj(drugi);
  }
});
