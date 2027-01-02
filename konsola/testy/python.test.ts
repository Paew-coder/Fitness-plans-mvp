/** Pod jaką nazwą szukamy Pythona — na Windowsie `python3` zwykle nie ma. */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { bladSrodowiskaPythona } from "../blad-pythona.ts";
import { uruchomPythona, ZA_DLUGO, znajdzPythona, type Proba } from "../python.ts";
import { usunKatalog, wolnyPort, zatrzymaj } from "./pomoc.ts";

/** Udaje komputer: które polecenia działają i które mają openpyxl. */
const komputer = (dziala: string[], zBiblioteka: string[] = []): Proba => (p, kod) =>
  (kod.includes("openpyxl") ? zBiblioteka : dziala).includes(p.polecenie);

describe("Python na Windowsie", () => {
  test("instalator z python.org: jest `python` i `py`, `python3` to zaślepka", () => {
    assert.equal(znajdzPythona("win32", komputer(["python", "py"], ["python", "py"]))?.polecenie, "python");
  });

  test("tylko `py` — woła Pythona 3", () => {
    assert.deepEqual(znajdzPythona("win32", komputer(["py"], ["py"])), { polecenie: "py", argumenty: ["-3"] });
  });

  test("z kilku wybiera tego, który ma openpyxl", () => {
    assert.equal(znajdzPythona("win32", komputer(["python3", "python"], ["python"]))?.polecenie, "python");
  });

  test("żaden nie ma openpyxl — bierze działający, żeby komunikat mówił o bibliotece", () => {
    assert.equal(znajdzPythona("win32", komputer(["py"]))?.polecenie, "py");
  });

  test("nie ma Pythona wcale", () => {
    assert.equal(znajdzPythona("win32", komputer([])), null);
  });

  test("Linux i Mac: zawsze `python3`, bez sprawdzania", () => {
    const nieWolno: Proba = () => { throw new Error("zbędna próba"); };
    assert.equal(znajdzPythona("linux", nieWolno)?.polecenie, "python3");
    assert.equal(znajdzPythona("darwin", nieWolno)?.polecenie, "python3");
  });
});

/**
 * Do 25.12.2026 serwer na czas eksportu stawał w miejscu: przez ~2 sekundy
 * nie odpowiadał nikomu, także klientom na siłowni. A zawieszony Python
 * zatrzymałby go na zawsze.
 */
describe("Python obok serwera", {
  skip: process.platform === "win32" ? "udawany `python3` to skrypt powłoki" : false,
}, () => {
  test("zawieszony skrypt jest przerywany, a trener dostaje zdanie po polsku", async () => {
    const kiedy = Date.now();
    const katalog = mkdtempSync(join(tmpdir(), "python-wisi-"));
    const skrypt = join(katalog, "wisi.py");
    writeFileSync(skrypt, "import time\ntime.sleep(30)\n");
    try {
      await assert.rejects(() => uruchomPythona([skrypt], 400), (e: any) => {
        assert.equal(e.code, ZA_DLUGO);
        assert.match(bladSrodowiskaPythona(e)!, /dłużej niż minutę i został przerwany/);
        return true;
      });
    } finally { await usunKatalog(katalog); }
    assert.ok(Date.now() - kiedy < 5_000);
  });

  test("w trakcie eksportu serwer odpowiada innym", async () => {
    const katalog = mkdtempSync(join(tmpdir(), "python-obok-"));
    const programy = join(katalog, "programy");
    mkdirSync(programy);
    // Udawany Python: daje znać, że ruszył, po 2 sekundach kończy się błędem.
    const ruszyl = join(katalog, "ruszyl");
    writeFileSync(join(programy, "python3"), `#!/bin/sh\ntouch "${ruszyl}"\nsleep 2\necho "ValueError: na niby" >&2\nexit 1\n`);
    chmodSync(join(programy, "python3"), 0o755);
    const port = await wolnyPort();
    const adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _a, ...env } = process.env;
    const serwer = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: join(dirname(fileURLToPath(import.meta.url)), ".."), stdio: "ignore",
      env: { ...env, PORT: String(port), PATH: `${programy}${delimiter}${process.env.PATH}`,
        BAZA_CRAFTMYPLAN: join(katalog, "test.db"), KOPIE_CRAFTMYPLAN: join(katalog, "kopie") },
    });
    try {
      for (let i = 0; i < 80; i++) {
        try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
        await new Promise((g) => setTimeout(g, 100));
      }
      const nowy = await (await fetch(`${adres}/api/plany`, { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ klient: "Jan Przykładowy", wersja: 1 }) })).json() as any;
      const eksport = fetch(`${adres}/api/plany/${nowy.zapisany.id}/eksport`);
      for (let i = 0; i < 100 && !existsSync(ruszyl); i++) await new Promise((g) => setTimeout(g, 20));
      const kiedy = Date.now();
      assert.ok((await fetch(`${adres}/zdrowie`)).ok);
      const czekal = Date.now() - kiedy;
      const odp = await eksport;
      assert.equal(odp.status, 503);
      assert.match(((await odp.json()) as { blad: string }).blad, /ValueError: na niby/);
      assert.ok(czekal < 1_000, `odpowiedź w trakcie eksportu po ${czekal} ms`);
    } finally {
      await zatrzymaj(serwer);
      await usunKatalog(katalog);
    }
  });
});
