/**
 * Kopia poza serwerem — „Pobierz kopię” (24.12.2026). Trener, po awarii
 * z wygasłym abonamentem serwera: „przygotuj kopię bazy poza serwerem”.
 * Najważniejsze: pobrana baza otwiera się i ma w sobie plany, a paczka
 * nagrań rozpakowuje się do tych samych plików, bajt w bajt.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { czytajTar } from "../paczka-tar.ts";
import { naglowekTar, rozmiarTar } from "../kopia-pobrana.ts";

test("tar: nagłówek ustar czyta się z powrotem, także długa ścieżka (prefix)", () => {
  const dluga = `nagrania/1/${"a".repeat(90)}/${"b".repeat(60)}.mp4`;
  const tresc = Buffer.from("film");
  const paczka = Buffer.concat([naglowekTar(dluga, tresc.length, new Date()), tresc, Buffer.alloc(512 - tresc.length), Buffer.alloc(1024)]);
  assert.equal(paczka.length, rozmiarTar([tresc.length]));
  const [w] = czytajTar(paczka);
  assert.equal(w!.nazwa, dluga);
  assert.equal(w!.tresc.toString(), "film");
});

describe("kopia poza serwerem — trasy serwera", () => {
  const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
  const KATALOG = mkdtempSync(join(tmpdir(), "kopia-pobrana-test-"));
  const BAZA = join(KATALOG, "craftmyplan.db");
  const NAGRANIA = join(KATALOG, "nagrania");
  let konsola: ChildProcess;
  let adres = "";
  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown) => {
    const r = await fetch(`${adres}${sciezka}`, {
      method: metoda, headers: { "content-type": "application/json" },
      body: cialo ? JSON.stringify(cialo) : undefined,
    });
    return r;
  };

  /** Data zapisuje się tuż po ostatnim bajcie — przeglądarka bywa szybsza. */
  const stanPo = async (rodzaj: "baza" | "nagrania") => {
    for (let i = 0; i < 50; i++) {
      const s = await (await zapytaj("/api/kopia/stan")).json() as any;
      if (s[rodzaj]) return s;
      await new Promise((g) => setTimeout(g, 50));
    }
    throw new Error(`Brak daty pobrania: ${rodzaj}`);
  };

  before(async () => {
    const wolny = createServer();
    await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
    const port = (wolny.address() as AddressInfo).port;
    await new Promise<void>((g) => { wolny.close(() => g()); });
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _bezKlucza, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA,
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: BAZA, KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie"),
        NAGRANIA_CRAFTMYPLAN: NAGRANIA },
      stdio: "ignore",
    });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 150));
    }
    assert.ok((await zapytaj("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).ok);
    // Po starcie — serwer przy starcie sprząta pliki nagrań, których nie ma w bazie.
    mkdirSync(join(NAGRANIA, "1"), { recursive: true });
    writeFileSync(join(NAGRANIA, "1", "przysiad.mp4"), Buffer.alloc(1300, 7));
    writeFileSync(join(NAGRANIA, "1", "pusty.webm"), Buffer.alloc(0));
  });

  after(async () => {
    if (konsola?.exitCode === null) { konsola.kill("SIGKILL"); await once(konsola, "exit"); }
    rmSync(KATALOG, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test("stan: bez pobranej kopii — przypomnienie, rozmiary bazy i nagrań", async () => {
    const s = await (await zapytaj("/api/kopia/stan")).json() as any;
    assert.equal(s.baza, null);
    assert.deepEqual([s.przypomnijBaza, s.przypomnijNagrania, s.przypomnij], [true, true, true]);
    assert.ok(s.rozmiarBazy > 0);
    assert.deepEqual([s.plikowNagran, s.rozmiarNagran], [2, 1300]);
  });

  test("baza: plik .db otwiera się i ma plan; po pobraniu znika przypomnienie o bazie, o nagraniach zostaje", async () => {
    const r = await zapytaj("/api/kopia/baza");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition") ?? "", /attachment; filename="craftmyplan-baza-\d{4}-\d{2}-\d{2}\.db"/);
    const dane = Buffer.from(await r.arrayBuffer());
    assert.equal(dane.length, Number(r.headers.get("content-length")));
    const plik = join(KATALOG, "pobrana.db");
    writeFileSync(plik, dane);
    const d = new DatabaseSync(plik, { readOnly: true });
    const plany = d.prepare("SELECT COUNT(*) AS ile FROM plan").get() as { ile: number };
    const klient = d.prepare("SELECT nazwa FROM klient").get() as { nazwa: string };
    d.close();
    assert.equal(plany.ile, 1);
    assert.equal(klient.nazwa, "Jan Przykładowy");
    const s = await stanPo("baza");
    assert.equal(s.dniOdBazy, 0);
    assert.deepEqual([s.przypomnijBaza, s.nagrania, s.przypomnijNagrania, s.przypomnij], [false, null, true, true]);
  });

  test("nagrania: paczka .tar rozpakowuje się do tych samych plików, rozmiar zgodny z nagłówkiem", async () => {
    const r = await zapytaj("/api/kopia/nagrania");
    assert.equal(r.status, 200);
    const dane = Buffer.from(await r.arrayBuffer());
    assert.equal(dane.length, Number(r.headers.get("content-length")));
    const wpisy = czytajTar(dane).filter((w) => !w.katalog);
    assert.deepEqual(wpisy.map((w) => w.nazwa), ["nagrania/1/przysiad.mp4", "nagrania/1/pusty.webm"]);
    assert.ok(wpisy[0]!.tresc.equals(Buffer.alloc(1300, 7)));
    assert.equal(wpisy[1]!.tresc.length, 0);
    const s = await stanPo("nagrania");
    assert.deepEqual([s.dniOdNagran, s.przypomnijNagrania, s.przypomnij], [0, false, false]);
  });

  test("kilku trenerów w instalacji — odmowa zamiast cudzych danych", async () => {
    const d = new DatabaseSync(BAZA);
    d.prepare("INSERT INTO trener (email, nazwa, hash_hasla, utworzony) VALUES (?, ?, NULL, ?)").run("drugi@example.com", "Drugi", new Date().toISOString());
    d.close();
    assert.equal((await zapytaj("/api/kopia/baza")).status, 403);
    assert.equal((await zapytaj("/api/kopia/nagrania")).status, 403);
  });
});
