/**
 * Ćwiczenia naprzemienne — powtórzenia łącznie na obie strony, zawsze parzyste
 * (20.11.2026). Trener: „w T1 robię 12 powtórzeń na przemian, a w T2 muszę
 * zrobić 14, żeby strony były symetryczne — licznik przeskakuje z 12 na 13”.
 * Decyzje: liczba łącznie, nieparzyste w górę, „alternating” z bibliotek to
 * naprzemienne, nie jednostronne.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { katalog } from "../src/katalog.ts";
import { przeliczPlan, type Plan } from "../src/plan.ts";
import { parzystePowtorzenia } from "../src/powtorzenia.ts";
import { powtorzeniaOdT1 } from "../src/progresja.ts";

const BENCH_ALT = "EX-0060";   // Dumbbell bench press alternating — kg
const CURL_ALT = "EX-0496";    // 2DB Alt. Bicep Curl — biblioteka, dotąd jednostronne
const LUNGE_ALT = "EX-0975";   // Alt. Drop Lunge — masa ciała

const plan = (cwiczenieId: string, tygodnie = {}): Plan => ({
  nazwa: "nap", trybAkcesoriow: "trzymaj z bloku", czescPlanu: "objętość",
  serieMaksymalne: [{ cwiczenieId, ciezar: 30, powtorzenia: 10 }],
  sloty: [{ positionId: "D1-S04", dzien: 1, lp: "C1.", cwiczenieId, tygodnie }],
} as unknown as Plan);
const ARNOLD_ALT = "EX-2268";  // Seated Alt. Arnold Press — kg
const powt = (p: Plan) => przeliczPlan(p).tygodnie.map((t) => t.sloty[0]!.powtorzenia);

test("parzyste: nieparzyste zawsze w górę", () => {
  assert.deepEqual([12, 13, 14, 15].map((n) => parzystePowtorzenia(n)), [12, 14, 14, 16]);
  assert.deepEqual([16, 17, 19].map((n) => parzystePowtorzenia(n)), [16, 18, 20]);
});

test("z nazwy: naprzemienne, a nie jednostronne", () => {
  for (const id of [BENCH_ALT, CURL_ALT, LUNGE_ALT]) {
    const c = katalog.poId(id)!;
    assert.ok(c.naprzemienne && !c.jednostronne, c.nazwa);
  }
  assert.ok(!katalog.poId("EX-0010")!.naprzemienne, "przysiad nie");
});

test("progresja i wpis trenera — same parzyste; nieparzyste w górę", () => {
  assert.ok(powt(plan(CURL_ALT)).every((n) => n % 2 === 0), powt(plan(CURL_ALT)).join(" "));
  assert.deepEqual(powt(plan(LUNGE_ALT, { 1: { powtorzenia: 12 }, 2: { powtorzenia: 13 } })).slice(0, 2), [12, 14]);
});

test("16 w T1 — po 8 na stronę, z ciężarem w każdym tygodniu (trener, 02.01.2027)", () => {
  const p = powtorzeniaOdT1(plan(ARNOLD_ALT), "D1-S04", 16);
  assert.ok(!("blad" in p), JSON.stringify(p));
  assert.deepEqual(powt(p), [16, 18, 20, 16, 18, 20]);
  for (const t of przeliczPlan(p).tygodnie) assert.equal(typeof t.sloty[0]!.ciezar, "number", `T${t.tydzien}: ${t.sloty[0]!.ciezar}`);
  assert.deepEqual(powt(plan(ARNOLD_ALT, { 3: { powtorzenia: 16 } })), [10, 12, 16, 10, 12, 14], "wpisane w jednym tygodniu");
});

test("„±” od 12 w T1: 12 · 14 · 16, nie 14 dwa tygodnie z rzędu (trener, 02.01.2027)", () => {
  const p = powtorzeniaOdT1(plan(ARNOLD_ALT), "D1-S04", 12);
  assert.ok(!("blad" in p), JSON.stringify(p));
  assert.deepEqual(powt(p), [12, 14, 16, 12, 14, 16]);
  for (const t of przeliczPlan(p).tygodnie) assert.equal(typeof t.sloty[0]!.ciezar, "number", `T${t.tydzien}`);
});

test("z ciężarem bez „±” też po jednym na stronę", () => {
  assert.deepEqual(powt(plan(ARNOLD_ALT)), [10, 12, 14, 10, 12, 14]);
  const nieparzyste = powtorzeniaOdT1(plan(ARNOLD_ALT), "D1-S04", 13);
  assert.ok(!("blad" in nieparzyste) && powt(nieparzyste).join() === "14,16,18,14,16,18");
  const zaDuzo = powtorzeniaOdT1(plan(ARNOLD_ALT), "D1-S04", 18);
  assert.ok("blad" in zaDuzo && /18 · 20 · 22/.test(zaDuzo.blad), JSON.stringify(zaDuzo));
});

test("masa ciała: po jednym na stronę co tydzień, przez cały cykl (trener, 02.01.2027)", () => {
  assert.deepEqual(powt(plan(LUNGE_ALT)), [8, 10, 12, 14, 16, 18]);
  const p = powtorzeniaOdT1(plan(LUNGE_ALT), "D1-S04", 12);
  assert.ok(!("blad" in p), JSON.stringify(p));
  assert.deepEqual(powt(p), [12, 14, 16, 18, 20, 22]);
});

test("każde naprzemienne z bazy rośnie z tygodnia na tydzień w bloku, przy każdym „±”", () => {
  const naprzemienne = katalog.wszystkie.filter((c) => c.naprzemienne && c.progresja !== "czas");
  assert.ok(naprzemienne.length > 100, String(naprzemienne.length));
  for (const c of naprzemienne) {
    for (const t1 of [null, 6, 9, 12]) {
      const p = powtorzeniaOdT1(plan(c.id), "D1-S04", t1);
      assert.ok(!("blad" in p), `${c.nazwa}: ${JSON.stringify(p)}`);
      const [a, b, d, e, f, g] = powt(p) as [number, number, number, number, number, number];
      assert.ok(b === a + 2 && d === b + 2 && f === e + 2 && g === f + 2, `${c.nazwa} od ${t1}: ${powt(p)}`);
    }
  }
});

test("granice: masa ciała do 40 łącznie, czyli po 20 na stronę", () => {
  const p = powtorzeniaOdT1(plan(LUNGE_ALT), "D1-S04", 30);
  assert.ok(!("blad" in p) && powt(p).at(-1) === 40, JSON.stringify(p));
  assert.ok("blad" in powtorzeniaOdT1(plan(LUNGE_ALT), "D1-S04", 32));
});

test("ocena przy masie ciała zmienia o 2 (po jednym na stronę)", () => {
  const bez = powt(plan(LUNGE_ALT));
  const trudne = powt(plan(LUNGE_ALT, { 1: { feedback: "za trudne" } }));
  const latwe = powt(plan(LUNGE_ALT, { 1: { feedback: "za łatwe" } }));
  assert.equal(bez[1]! - trudne[1]!, 2);
  assert.equal(latwe[1]! - bez[1]!, 2);
});
