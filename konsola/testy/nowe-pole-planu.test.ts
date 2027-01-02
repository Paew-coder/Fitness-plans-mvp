/**
 * Nowe pole w planie — czy każde miejsce wie, co z nim zrobić (25.12.2026).
 *
 * Pole dopisane w `silnik/src/plan.ts` działa od razu w tabeli, a zapomniane
 * wychodzi dopiero po ▲▼ (zostaje na starym wierszu i liczy cudze ćwiczenie —
 * tak było z „G”, „S” i „±”), w nowym cyklu, po „Resetuj plan” albo w pasku
 * „Zatwierdź zmiany”, który milczy.
 *
 * Czerwony test po dodaniu pola to nie błąd, tylko pytanie: dopisz pole niżej,
 * z przykładową wartością i decyzją, a potem popraw to, co się nie zgadza.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { POLA_KLIENTA, podsumujZmiany } from "../wersja-robocza.ts";
import { usunKatalog, wolnyPort, zatrzymaj } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Należą do miejsca w tabeli — ▲▼ ich nie przenosi. */
const MIEJSCE = ["positionId", "dzien", "lp"];

/** Należą do ćwiczenia — ▲▼ i nowy cykl zabierają je razem z nim. */
const CWICZENIE: Record<string, unknown> = {
  cwiczenieId: "EX-0010",
  kategoriaSzkieletu: "Lower push",
  trybCiezaru: "licz z RPE",
  bojGlowny: true,
  bojSilowy: true,
  przesunieciePowtorzen: 2,
  uwaga: "Zmyślona uwaga",
  przedRpeRosnacym: { rpe: { 1: null }, powtorzenia: { 1: 8 }, trybCiezaru: null },
  widelki: { od: 8, do: 12, startKg: 60 },
  przedWidelkami: { 3: { serie: 5 } },
};
/** Zmiana, o której pasek „Zatwierdź” nie mówi: klient jej nie widzi. */
const BEZ_WZMIANKI = ["kategoriaSzkieletu", "przedRpeRosnacym", "przedWidelkami"];

/** Tydzień ćwiczenia: to, co wpisuje trener… */
const TYDZIEN_TRENERA: Record<string, unknown> = {
  serie: 4, powtorzenia: 6, rpe: 8, procent: 70, cwiczenieIdOverride: "EX-0016", oneRMReczny: 90, ciezarOverride: 72.5,
};
/** …i to, co należy do klienta (`POLA_KLIENTA`): znika w nowym cyklu i po resecie. */
const TYDZIEN_KLIENTA: Record<string, unknown> = {
  feedback: "za łatwe", ciezarKlienta: { kg: 60, cwiczenieId: "EX-0010" }, topSetKlienta: { feedback: "za trudne" },
  sygnalCiezaru: "za łatwe", wliczoneW1RM: "za łatwe",
  wynikWidelek: { cwiczenieId: "EX-0010", serie: [{ ciezar: 60, powtorzenia: 8 }] },
};
/** Serwer przepisuje je z historii treningów przy każdym zapisie — bez treningu w historii znika. */
const Z_HISTORII = ["wynikWidelek", "sygnalCiezaru", "wliczoneW1RM"];
/** Do nowego cyklu nie idzie: ciężar na sztywno był na tamten cykl. */
const TYLKO_TEN_CYKL = ["ciezarOverride"];

/** Pola typu z pliku silnika — tylko z pierwszego poziomu. */
function pola(typ: string): string[] {
  const zrodlo = readFileSync(join(KONSOLA, "..", "silnik", "src", "plan.ts"), "utf-8").replace(/\r\n/g, "\n");
  const blok = new RegExp(`^export type ${typ} = \\{\\n([\\s\\S]*?)^\\};`, "m").exec(zrodlo)?.[1];
  assert.ok(blok, `nie ma typu ${typ} w silnik/src/plan.ts`);
  return [...blok.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]!).sort();
}
const wybierz = (o: any, klucze: string[]) => Object.fromEntries(klucze.map((k) => [k, o?.[k]]));

describe("każde pole ma swoją decyzję", () => {
  test("slot", () => assert.deepEqual(pola("SlotPlanu"), [...MIEJSCE, ...Object.keys(CWICZENIE), "tygodnie"].sort()));
  test("tydzień ćwiczenia", () => {
    assert.deepEqual(pola("ParametryTygodnia"), [...Object.keys(TYDZIEN_TRENERA), ...Object.keys(TYDZIEN_KLIENTA)].sort());
    assert.deepEqual(Object.keys(TYDZIEN_KLIENTA).sort(), [...POLA_KLIENTA].sort());
  });
});

describe("pasek „Zatwierdź zmiany” mówi o każdej zmianie", () => {
  const slot = (pola: object = {}, tydzien: object = {}) =>
    ({ positionId: "D1-S01", dzien: 1, lp: "A1.", cwiczenieId: "EX-0010", ...pola, tygodnie: { 1: tydzien } });
  const plan = (s: object, reszta: object = {}) => ({ nazwa: "x", serieMaksymalne: [], sloty: [s], ...reszta }) as any;
  const zmiany = (po: any) => podsumujZmiany(plan(slot()), po, {}, (id) => id);

  test("ustawienia ćwiczenia i tygodni", () => {
    for (const [pole, wartosc] of Object.entries(CWICZENIE)) {
      if (pole === "cwiczenieId") continue;
      assert.equal(zmiany(plan(slot({ [pole]: wartosc }))).length, BEZ_WZMIANKI.includes(pole) ? 0 : 1, pole);
    }
    for (const [pole, wartosc] of Object.entries(TYDZIEN_TRENERA)) {
      assert.equal(zmiany(plan(slot({}, { [pole]: wartosc }))).length, 1, pole);
    }
  });

  test("ustawienia całego planu — po polsku, nie nazwą z kodu", () => {
    for (const pole of pola("Plan").filter((p) => p !== "sloty")) {
      const [zdanie] = zmiany(plan(slot(), { [pole]: [{ slotPositionId: "D1-S01" }] }));
      assert.ok(zdanie, `${pole}: pasek milczy`);
      assert.notEqual(zdanie, `Plan: ${pole}`, `${pole}: brak polskiej nazwy w ETYKIETY_PLANU (${zdanie})`);
    }
  });
});

describe("▲▼, nowy cykl i „Resetuj plan”", () => {
  const KATALOG = mkdtempSync(join(tmpdir(), "nowe-pole-"));
  let konsola: ChildProcess;
  let adres = "";
  const api = async (sciezka: string, metoda = "GET", cialo?: unknown) => {
    const r = await fetch(adres + sciezka, { method: metoda, headers: { "content-type": "application/json" },
      body: cialo ? JSON.stringify(cialo) : undefined });
    const tresc = await r.json() as any;
    assert.ok(r.ok, `${metoda} ${sciezka}: ${JSON.stringify(tresc)}`);
    return tresc;
  };
  /** Plan, w którym pierwszy slot ma ustawione wszystko, a drugi tylko ćwiczenie. */
  async function pelny(wersja: number) {
    const { zapisany } = await api("/api/plany", "POST", { klient: "Jan Przykładowy", wersja });
    const plan = zapisany.plan;
    Object.assign(plan.sloty[0], CWICZENIE, { tygodnie: { 2: { ...TYDZIEN_TRENERA, ...TYDZIEN_KLIENTA } } });
    plan.sloty[1].cwiczenieId = "EX-0016";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
    return (await api(`/api/plany/${zapisany.id}`, "PUT", { plan, status: "szkic" })).zapisany;
  }
  const calySlot = { ...CWICZENIE, tygodnie: { 2: { ...TYDZIEN_TRENERA,
    ...wybierz(TYDZIEN_KLIENTA, Object.keys(TYDZIEN_KLIENTA).filter((p) => !Z_HISTORII.includes(p))) } } };
  const naMiejscu = (s: any) => wybierz(s, MIEJSCE);

  before(async () => {
    const port = await wolnyPort();
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _a, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], { cwd: KONSOLA, stdio: "ignore",
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "test.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie") } });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) return; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 100));
    }
  });
  after(async () => { await zatrzymaj(konsola); await usunKatalog(KATALOG); });

  test("▲▼ przenosi wszystko, co należy do ćwiczenia, a miejsce zostaje", async () => {
    const przed = await pelny(1);
    const po = (await api(`/api/plany/${przed.id}/przenies`, "POST",
      { positionId: przed.plan.sloty[0].positionId, kierunek: "dol" })).zapisany.plan;
    assert.deepEqual(wybierz(po.sloty[1], Object.keys(calySlot)), calySlot);
    assert.deepEqual(naMiejscu(po.sloty[1]), naMiejscu(przed.plan.sloty[1]));
    assert.deepEqual(Object.keys(po.sloty[0]).filter((k) => po.sloty[0][k] != null && k in CWICZENIE), ["cwiczenieId"],
      "na starym wierszu nie zostaje żadne ustawienie");
  });

  test("nowy cykl bierze ustawienia trenera, bez wpisów klienta", async () => {
    const { id } = await pelny(2);
    const slot = (await api(`/api/plany/${id}/kopia`, "POST", { wersja: 3 })).zapisany.plan.sloty[0];
    assert.deepEqual(wybierz(slot, Object.keys(CWICZENIE)), CWICZENIE);
    assert.deepEqual(slot.tygodnie[2], wybierz(TYDZIEN_TRENERA,
      Object.keys(TYDZIEN_TRENERA).filter((p) => !TYLKO_TEN_CYKL.includes(p))));
  });

  test("„Resetuj plan” zabiera wpisy klienta, a ustawienia trenera zostawia", async () => {
    const { id } = await pelny(4);
    const slot = (await api(`/api/plany/${id}/reset`, "POST", {})).zapisany.plan.sloty[0];
    assert.deepEqual(wybierz(slot, Object.keys(CWICZENIE)), CWICZENIE);
    assert.deepEqual(slot.tygodnie[2], TYDZIEN_TRENERA);
  });
});
