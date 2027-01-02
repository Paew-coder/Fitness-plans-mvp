/**
 * Analizy biegu (05.12.2026), przysiadu i innych ćwiczeń (25.12.2026) przy
 * kliencie — trasy serwera: nowy albo
 * istniejący klient, wyniki i notatka, film, kartoteka, usuwanie.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readdirSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, zatrzymaj } from "./pomoc.ts";

describe("analizy biegu — trasy serwera", () => {
  const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
  const KATALOG = mkdtempSync(join(tmpdir(), "analizy-biegu-test-"));
  const NAGRANIA = join(KATALOG, "nagrania");
  let konsola: ChildProcess;
  let adres = "";
  let id = "";
  let klientId = "";

  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown, naglowki: Record<string, string> = {}) => {
    const r = await fetch(`${adres}${sciezka}`, { method: metoda, headers: { "content-type": "application/json", ...naglowki },
      body: cialo instanceof Uint8Array ? cialo : cialo ? JSON.stringify(cialo) : undefined });
    const typ = r.headers.get("content-type") ?? "";
    return { kod: r.status, tresc: typ.includes("json") ? await r.json() as any : Buffer.from(await r.arrayBuffer()) };
  };
  const film = (klient: string) => zapytaj(`/api/analizy-biegu?${klient}`, "POST",
    new Uint8Array(2000).map((_, i) => i % 251), { "content-type": "video/mp4" });

  before(async () => {
    const wolny = createServer();
    await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
    const port = (wolny.address() as AddressInfo).port;
    await new Promise<void>((g) => { wolny.close(() => g()); });
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _bez, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA,
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie"),
        NAGRANIA_CRAFTMYPLAN: NAGRANIA, NAGRANIA_BEZ_KONWERSJI: "1" },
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

  test("nowy klient z imieniem i nazwiskiem + film z bieżni; bez klienta — odmowa; nie film — odmowa", async () => {
    assert.equal((await film("klientId=nie-ma-takiego")).kod, 404);
    assert.equal((await film("nowyKlient=")).kod, 400);
    assert.equal((await zapytaj("/api/analizy-biegu?nowyKlient=Jan%20Przyk%C5%82adowy", "POST", new Uint8Array([1]),
      { "content-type": "text/plain" })).kod, 413);
    const r = await film("nowyKlient=Jan%20Przyk%C5%82adowy");
    assert.equal(r.kod, 200, JSON.stringify(r.tresc));
    assert.equal(r.tresc.klient, "Jan Przykładowy");
    id = r.tresc.id;
    klientId = r.tresc.klientId;
    const lista = (await zapytaj("/api/klienci")).tresc;
    assert.ok(lista.some((k: any) => k.id === klientId && k.cykli === 0), "nowy klient na liście, bez planu");
  });

  test("wyniki i notatka; zły kształt — odmowa; film do odtworzenia z Range", async () => {
    const wyniki = { kadencja: 172, oscylacjaBioder: 8.1, strony: { L: { pietaPrzedBiodrami: 14 }, P: { pietaPrzedBiodrami: 19 } } };
    assert.equal((await zapytaj(`/api/analizy-biegu/${id}`, "PUT", { wyniki: "x" })).kod, 400);
    assert.equal((await zapytaj(`/api/analizy-biegu/${id}`, "PUT", { notatka: "x".repeat(2001) })).kod, 400);
    const r = await zapytaj(`/api/analizy-biegu/${id}`, "PUT", { wyniki, notatka: "  Prawa stopa daleko przed biodrami.  " });
    assert.equal(r.kod, 200);
    assert.deepEqual(r.tresc.wyniki, wyniki);
    assert.equal(r.tresc.notatka, "Prawa stopa daleko przed biodrami.");
    assert.ok(!("sciezka" in r.tresc), "bez ścieżki na dysku");
    const f = await zapytaj(`/api/analizy-biegu/${id}/film`, "GET", undefined, { range: "bytes=0-9" });
    assert.equal(f.kod, 206);
    assert.equal((f.tresc as Buffer).length, 10);
  });

  test("kartoteka klienta pokazuje analizy; drugi film do istniejącego klienta", async () => {
    assert.equal((await film(`klientId=${klientId}`)).kod, 200);
    const k = (await zapytaj(`/api/klienci/${klientId}`)).tresc;
    assert.equal(k.analizyBiegu.length, 2);
    assert.equal(k.analizyBiegu.find((a: any) => a.id === id).wyniki.kadencja, 172);
  });

  test("przysiad: rodzaj zapisany i oddany; bez rodzaju — bieg; nieznany rodzaj — odmowa bez zakładania klienta", async () => {
    assert.equal((await zapytaj(`/api/analizy-biegu/${id}`)).tresc.cwiczenie, "bieg");
    assert.equal((await film("nowyKlient=Anna%20Zmy%C5%9Blona&cwiczenie=plywanie")).kod, 400);
    assert.ok(!(await zapytaj("/api/klienci")).tresc.some((k: any) => k.nazwa === "Anna Zmyślona"));
    const r = await film(`klientId=${klientId}&cwiczenie=przysiad`);
    assert.equal(r.kod, 200, JSON.stringify(r.tresc));
    assert.equal(r.tresc.cwiczenie, "przysiad");
    const adresAnalizy = `/api/analizy-biegu/${r.tresc.id}`;
    const wyniki = { liczbaPowtorzen: 1, powtorzenia: [{ numer: 1, kolano: 118 }] };
    const po = (await zapytaj(adresAnalizy, "PUT", { wyniki, notatka: "Kolana do środka.", cwiczenie: "ogolny" })).tresc;
    assert.equal(po.cwiczenie, "ogolny");
    assert.deepEqual(po.wyniki, wyniki);
    assert.equal((await zapytaj(adresAnalizy, "PUT", { cwiczenie: "plywanie" })).kod, 400);
    // Sama notatka nie rusza rodzaju ani wyników.
    assert.equal((await zapytaj(adresAnalizy, "PUT", { notatka: "x" })).tresc.cwiczenie, "ogolny");
    const k = (await zapytaj(`/api/klienci/${klientId}`)).tresc;
    assert.deepEqual(k.analizyBiegu.map((a: any) => a.cwiczenie).sort(), ["bieg", "bieg", "ogolny"]);
    assert.equal((await zapytaj(adresAnalizy, "DELETE")).kod, 200);
  });

  test("martwy ciąg, RDL, wykroki, wyciskanie: rodzaj i miary powtórzeń zapisane i oddane bez zmian", async () => {
    for (const cwiczenie of ["martwy-ciag", "rdl", "wykroki", "wyciskanie-nad-glowe"]) {
      const r = await film(`nowyKlient=Olga%20Przyk%C5%82adowa%20${cwiczenie}&cwiczenie=${cwiczenie}`);
      assert.equal(r.kod, 200, JSON.stringify(r.tresc));
      assert.equal(r.tresc.cwiczenie, cwiczenie);
      const wyniki = { liczbaPowtorzen: 1, miary: ["dol_kolano", "zakres"], powtorzenia: [{ numer: 1, noga: "P", czasy: [1, null, 0.8], wartosci: [95.5, null] }] };
      await zapytaj(`/api/analizy-biegu/${r.tresc.id}`, "PUT", { wyniki });
      const po = (await zapytaj(`/api/analizy-biegu/${r.tresc.id}`)).tresc;
      assert.equal(po.cwiczenie, cwiczenie);
      assert.deepEqual(po.wyniki, wyniki);
      await zapytaj(`/api/analizy-biegu/${r.tresc.id}`, "DELETE");
    }
  });

  test("usunięcie analizy — plik znika; usunięcie klienta — reszta też", async () => {
    const pliki = () => readdirSync(join(NAGRANIA, "1")).filter((p) => p.startsWith("b-"));
    assert.equal(pliki().length, 2);
    assert.equal((await zapytaj(`/api/analizy-biegu/${id}`, "DELETE")).kod, 200);
    assert.equal((await zapytaj(`/api/analizy-biegu/${id}`)).kod, 404);
    assert.equal(pliki().length, 1);
    assert.equal((await zapytaj(`/api/klienci/${klientId}`, "DELETE")).kod, 200);
    assert.equal(pliki().length, 0);
  });
});
