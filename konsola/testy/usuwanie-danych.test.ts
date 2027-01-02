/**
 * Po usunięciu nic nie zostaje na dysku, a arkusz nie zostawia śladu (25.12.2026).
 *
 *  - usunięty plan zostawiał filmy klienta do następnego startu serwera,
 *  - każdy eksport zostawiał plik z imieniem klienta w nazwie — także po
 *    usunięciu klienta,
 *  - nieudany eksport wpisywał imię klienta do logu serwera.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, wolnyPort, zatrzymaj } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const KLIENT = "Jan Przykładowy";

describe("usuwanie danych klienta z dysku", () => {
  const KATALOG = mkdtempSync(join(tmpdir(), "usuwanie-danych-"));
  const EKSPORT = join(KATALOG, "eksport");
  const PROGRAMY = join(KATALOG, "programy");
  let serwer: ChildProcess;
  let adres = "";
  let dziennik = "";

  const api = async (sciezka: string, metoda = "GET", cialo?: unknown, typ = "application/json") => {
    const r = await fetch(adres + sciezka, { method: metoda, headers: { "content-type": typ },
      body: cialo instanceof Uint8Array ? cialo : cialo ? JSON.stringify(cialo) : undefined });
    return { kod: r.status, tresc: await r.json() as any };
  };
  const filmy = () => { const k = join(KATALOG, "nagrania", "1"); return existsSync(k) ? readdirSync(k) : []; };

  /** Wysłany plan z filmem klienta i odpowiedzią trenera. */
  async function planZFilmem(wersja: number) {
    const { zapisany } = (await api("/api/plany", "POST", { klient: KLIENT, wersja })).tresc;
    const plan = zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0010";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
    await api(`/api/plany/${zapisany.id}`, "PUT", { plan, status: "wysłany" });
    const { token } = (await api(`/api/plany/${zapisany.id}/link`, "POST")).tresc;
    await api(`/api/klienci/${zapisany.klientId}/nagrania`, "PUT", { wlaczone: true });
    const w = await api(`/api/klient/${token}/nagranie?planId=${zapisany.id}&positionId=${plan.sloty[0].positionId}&tydzien=1`,
      "POST", new Uint8Array(500), "video/mp4");
    assert.ok(w.kod < 300, JSON.stringify(w.tresc));
    const nagranie = (await api(`/api/plany/${zapisany.id}`)).tresc.odKlienta.nagrania[0].id;
    await api(`/api/nagrania/${nagranie}/odpowiedz`, "POST", new Uint8Array(500), "image/png");
    return zapisany as { id: string; klientId: string };
  }

  before(async () => {
    // Udawany Python: wypisuje swoje argumenty i pada — jak przy błędzie zapisu pliku.
    mkdirSync(PROGRAMY);
    writeFileSync(join(PROGRAMY, "python3"), `#!/bin/sh\necho "OSError: na niby: $*" >&2\nexit 1\n`);
    chmodSync(join(PROGRAMY, "python3"), 0o755);
    const port = await wolnyPort();
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _a, ...env } = process.env;
    serwer = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA, stdio: ["ignore", "pipe", "pipe"],
      env: { ...env, PORT: String(port), PATH: `${PROGRAMY}${delimiter}${process.env.PATH}`, NAGRANIA_BEZ_KONWERSJI: "1",
        BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie"),
        NAGRANIA_CRAFTMYPLAN: join(KATALOG, "nagrania") },
    });
    for (const s of [serwer.stdout!, serwer.stderr!]) s.on("data", (b) => { dziennik += b; });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) return; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 100));
    }
  });
  after(async () => { await zatrzymaj(serwer); await usunKatalog(KATALOG); });

  test("usunięty plan: jego film i odpowiedź trenera znikają od razu, film drugiego planu zostaje", async () => {
    const pierwszy = await planZFilmem(1);
    await planZFilmem(2);
    assert.equal(filmy().length, 4);
    assert.equal((await api(`/api/plany/${pierwszy.id}`, "DELETE")).kod, 200);
    assert.equal(filmy().length, 2);
  });

  test("usunięty klient: znikają też arkusze z dawnych eksportów, cudze zostają", async () => {
    const { klientId } = await planZFilmem(3);
    mkdirSync(EKSPORT, { recursive: true });
    for (const f of [`${KLIENT} 1.0.xlsx`, `${KLIENT} 12.0.xlsx`, `${KLIENT}-Zmyślony 1.0.xlsx`, `${KLIENT} Junior 1.0.xlsx`]) {
      writeFileSync(join(EKSPORT, f), "x");
    }
    assert.equal((await api(`/api/klienci/${klientId}`, "DELETE")).kod, 200);
    assert.deepEqual(readdirSync(EKSPORT).sort(), [`${KLIENT} Junior 1.0.xlsx`, `${KLIENT}-Zmyślony 1.0.xlsx`].sort());
    assert.deepEqual(filmy(), []);
  });

  test("nieudany eksport: powód w logu, ale bez imienia klienta", {
    skip: process.platform === "win32" ? "udawany `python3` to skrypt powłoki" : false,
  }, async () => {
    const { zapisany } = (await api("/api/plany", "POST", { klient: KLIENT, wersja: 7 })).tresc;
    dziennik = "";
    const w = await api(`/api/plany/${zapisany.id}/eksport`);
    assert.equal(w.kod, 503);
    await new Promise((g) => setTimeout(g, 200));
    assert.match(dziennik, /OSError: na niby/, "powód zostaje w logu");
    assert.ok(!/Przykładowy/.test(dziennik), dziennik);
  });
});

test("udany eksport nie zostawia pliku na serwerze", async (t) => {
  const katalog = mkdtempSync(join(tmpdir(), "arkusz-bez-sladu-"));
  process.env.BAZA_CRAFTMYPLAN = join(katalog, "test.db");
  process.env.TMPDIR = process.env.TEMP = process.env.TMP = katalog;   // pliki robocze też widać
  const magazyn = await import("../magazyn.ts");
  const { baza, zamknij } = await import("../baza/polaczenie.ts");
  const { BladEksportu, eksportujDoArkusza } = await import("../eksport-xlsx.ts");
  try {
    baza();
    const plan = { id: "jan-1", trenerId: 1, klientId: "jan", klient: KLIENT, wersja: 1, status: "szkic",
      dataStartu: null, utworzony: "", zmieniony: "", plan: magazyn.pustyPlan() } as any;
    const w = await eksportujDoArkusza(plan);
    assert.equal(w.nazwa, `${KLIENT} 1.0.xlsx`);
    assert.equal(w.tresc.subarray(0, 2).toString(), "PK");
    assert.deepEqual(readdirSync(katalog).filter((f) => !f.startsWith("test.db")), []);
  } catch (e) {
    if (e instanceof BladEksportu && /python|openpyxl/i.test(e.message)) t.skip(e.message);
    else throw e;
  } finally {
    zamknij();
    await usunKatalog(katalog);
  }
});
