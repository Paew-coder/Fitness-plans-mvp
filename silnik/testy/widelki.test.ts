/**
 * Widełki — podwójna progresja (26.12.2026). Tabela przypadków z opisu trenera
 * i pilnowanie, że plan bez widełek liczy się jak dotąd.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { przeliczPlan, tydzienWyliczony, type Plan, type SlotPlanu } from "../src/plan.ts";
import { Katalog, katalog } from "../src/katalog.ts";
import { powtorzeniaOdT1, skopiujTydzien, zastosujProgresje } from "../src/progresja.ts";
import { rozwiaz1RM } from "../src/rpe.ts";
import { kluczTygodnia } from "../src/tygodnie.ts";
import {
  bladWidelek, powtorzeniaPoSkoku, wDolWidelek, wGoreWidelek, widelkiMozliwe, widelkiOdPoczatku, widelkiPoPodmianie,
  wlaczWidelki, wylaczWidelki,
} from "../src/widelki.ts";
import type { Cwiczenie, Feedback } from "../src/typy.ts";

/** Zmyślone ćwiczenie z żądanym skokiem — reszta jak wiosłowanie z BAZY. */
const WZOR = katalog.poId("EX-0016")!;
const cwiczenie = (id: string, zmiany: Partial<Cwiczenie>): Cwiczenie => ({ ...WZOR, id, nazwa: `Próbne ${id}`, ...zmiany });
const KATALOG = new Katalog([
  katalog.poId("EX-0010")!, WZOR,
  cwiczenie("X-2", { skokKg: 2, progresja: "kg" }),
  cwiczenie("X-2B", { skokKg: 2, progresja: "kg" }),
  cwiczenie("X-25", { skokKg: 2.5, progresja: "kg" }),
  cwiczenie("X-NAP", { skokKg: 2, progresja: "kg", naprzemienne: true }),
  cwiczenie("X-CZAS", { progresja: "czas" }),
]);

type Tydz = { serie?: number[]; kg?: number; kgSerii?: number[]; ocena?: Feedback };
function slot(id: string, widelki: SlotPlanu["widelki"], tygodnie: Tydz[] = []): SlotPlanu {
  return {
    positionId: "D1-S01", dzien: 1, lp: "B1.", cwiczenieId: id, kategoriaSzkieletu: null, widelki,
    tygodnie: Object.fromEntries(tygodnie.map((t, i) => [kluczTygodnia(i + 1), {
      ...(t.ocena ? { feedback: t.ocena } : {}),
      ...(t.serie ? { wynikWidelek: { cwiczenieId: id, serie: t.serie.map((p, j) => ({ ciezar: t.kgSerii?.[j] ?? t.kg ?? 20, powtorzenia: p })) } } : {}),
    }])),
  };
}
const plan = (s: SlotPlanu, reszta: Partial<Plan> = {}): Plan => ({
  nazwa: "x", trybAkcesoriow: "trzymaj z bloku", czescPlanu: "objętość", serieMaksymalne: [], sloty: [s], ...reszta,
});
const licz = (p: Plan) => przeliczPlan(p, KATALOG);
const ciezary = (p: Plan) => licz(p).tygodnie.map((t) => t.sloty[0]!.ciezar);
const W = { od: 8, do: 12, startKg: 20 };

/** Klient robi serie na ciężarze, który pokazuje plan; zwraca ciężary kolejnych tygodni. */
function przebieg(id: string, widelki: SlotPlanu["widelki"], tygodnie: Tydz[]): (number | string)[] {
  const zrobione: Tydz[] = [];
  for (const [i, t] of tygodnie.entries()) {
    const kg = ciezary(plan(slot(id, widelki, zrobione)))[i] as number;
    zrobione.push({ kg, ...t });
  }
  return ciezary(plan(slot(id, widelki, zrobione))).slice(0, tygodnie.length + 1) as number[];
}

describe("ciężar w kolejnych tygodniach (3 × 8–12, start 20 kg, skok 2 kg)", () => {
  const przypadki: [string, Tydz[], number[]][] = [
    ["przykład z opisu", [[10, 9, 8], [11, 10, 10], [12, 12, 11], [12, 12, 12], [9, 8, 8]].map((serie) => ({ serie })), [20, 20, 20, 20, 22, 22]],
    ["12,12,12 „za trudne” wstrzymuje podwyżkę", [{ serie: [12, 12, 12], ocena: "za trudne" }, { serie: [12, 12, 12] }], [20, 20, 22]],
    ["pierwsza seria poniżej dołu", [{ serie: [7, 6, 6] }], [20, 18]],
    ["po podwyżce raz wolno mniej", [{ serie: [12, 12, 12] }, { serie: [7, 7, 6] }, { serie: [7, 7, 6] }], [20, 22, 22, 20]],
    ["po podwyżce brakuje 3 — od razu lżej", [{ serie: [12, 12, 12] }, { serie: [5, 5, 5] }], [20, 22, 20]],
    ["„za trudne” dwa razy z rzędu", [{ serie: [10, 9, 8], ocena: "za trudne" }, { serie: [10, 9, 8], ocena: "za trudne" }], [20, 20, 18]],
    ["„za trudne” z przerwą na OK", [{ serie: [10, 9, 8], ocena: "za trudne" }, { serie: [10, 9, 8] }, { serie: [10, 9, 8], ocena: "za trudne" }], [20, 20, 20, 20]],
    ["tydzień bez serii nie przerywa „z rzędu”", [{ serie: [10, 9, 8], ocena: "za trudne" }, { ocena: "OK" }, { serie: [10, 9, 8], ocena: "za trudne" }], [20, 20, 20, 18]],
    ["„za trudne” na górze zakresu się nie liczy do „z rzędu”", [{ serie: [12, 12, 12], ocena: "za trudne" }, { serie: [11, 11, 11], ocena: "za trudne" }], [20, 20, 20]],
    ["klient sam wziął 24 kg", [{ serie: [10, 9, 8], kg: 24 }], [20, 24]],
    ["tylko 2 serie z 3", [{ serie: [12, 12] }], [20, 20]],
    ["tydzień bez serii, potem podwyżka", [{ ocena: "OK" }, { serie: [12, 12, 12] }], [20, 20, 22]],
    ["„za łatwe” poniżej dołu — bez zmian", [{ serie: [7, 7, 7], ocena: "za łatwe" }], [20, 20]],
    ["cięższa ostatnia seria w zakresie nie blokuje podwyżki", [{ serie: [12, 12, 8], kgSerii: [20, 20, 22], ocena: "za łatwe" }], [20, 22]],
    ["cięższa ostatnia seria poniżej zakresu — podwyżki nie ma", [{ serie: [12, 12, 6], kgSerii: [20, 20, 22] }], [20, 20]],
    ["czwarta, słabsza seria ponad plan nie odbiera podwyżki", [{ serie: [12, 12, 12, 9] }], [20, 22]],
    ["zejście z ciężaru w trakcie — nie liczy się drugi raz", [{ serie: [7, 9, 9], kgSerii: [22, 20, 20] }], [20, 20]],
  ];
  for (const [nazwa, tygodnie, oczekiwane] of przypadki) {
    test(nazwa, () => assert.deepEqual(przebieg("X-2", W, tygodnie), oczekiwane));
  }
  test("3 × 4–6, start 100, skok 2,5", () => assert.deepEqual(
    przebieg("X-25", { od: 4, do: 6, startKg: 100 }, [{ serie: [6, 6, 6] }, { serie: [3, 3, 3], ocena: "za trudne" }]),
    [100, 102.5, 97.5]));
});

test("cel: +1, przy „za łatwe” +2 i nie wyżej niż góra; „za trudne” jak ostatnio; naprzemienne co 2", () => {
  const cel = (id: string, w: any, t: Tydz[]) => licz(plan(slot(id, w, t))).tygodnie[t.length]!.sloty[0]!.widelki!.cel;
  assert.deepEqual(cel("X-2", W, []), [10, 10, 10]);
  assert.deepEqual(cel("X-2", W, [{ serie: [10, 9, 8] }]), [11, 10, 9]);
  assert.deepEqual(cel("X-2", W, [{ serie: [10, 10, 10], ocena: "za łatwe" }]), [12, 12, 12]);
  assert.deepEqual(cel("X-2", W, [{ serie: [12, 12, 11] }]), [12, 12, 12]);
  assert.deepEqual(cel("X-2", W, [{ serie: [10, 9, 8], ocena: "za trudne" }]), [10, 9, 8]);
  assert.deepEqual(cel("X-2", W, [{ serie: [12, 12, 12] }]), [8, 8, 8]);
  assert.deepEqual(cel("X-2", W, [{ serie: [10, 9] }]), [11, 10, 10], "brakująca seria — jak ostatnia");
  assert.deepEqual(cel("X-NAP", { od: 8, do: 12, startKg: 20 }, [{ serie: [10, 8, 8] }]), [12, 10, 10]);
});

test("krok w górę i w dół — zawsze ciężar, który jest na sprzęcie", () => {
  const gora = [[20, 2, 22], [100, 2.5, 102.5], [200, 2.5, 205], [10, 2.5, 11], [11, 2.5, 12.5], [24, 2.5, 25], [7.5, 2.5, 8]];
  const dol = [[20, 2, 18], [22, 2, 20], [102.5, 2.5, 97.5], [140, 2.5, 132.5], [11, 2.5, 10], [10, 2.5, 9], [5, 2.5, 4], [20, 4, 16]];
  for (const [kg, skok, po] of gora) assert.equal(wGoreWidelek(kg!, skok!), po, `↑ ${kg} skok ${skok}`);
  for (const [kg, skok, po] of dol) assert.equal(wDolWidelek(kg!, skok!), po, `↓ ${kg} skok ${skok}`);
  for (const skok of [0.5, 1, 1.25, 2, 2.5, 4, 5]) for (let kg = 1; kg < 250; kg += 0.5) {
    assert.ok(wGoreWidelek(kg, skok) > kg, `↑ ${kg}/${skok}`);
    assert.ok(kg <= 1 || wDolWidelek(kg, skok) < kg, `↓ ${kg}/${skok}: ${wDolWidelek(kg, skok)}`);
  }
});

describe("domyślne wartości i wpisy trenera", () => {
  test("3 serie @8 w każdym tygodniu, powtórzenia to środek zakresu, deload 90 % i dół zakresu", () => {
    const w = licz(plan(slot("X-2", W, [{ serie: [12, 12, 12] }]), { deload: true, tygodni: 9 }));
    for (const t of w.tygodnie) {
      const s = t.sloty[0]!;
      assert.deepEqual([s.serie, s.powtorzenia, s.rpe, s.mnoznik], [3, 10, 8, 1], `T${t.tydzien}`);
    }
    const d = w.tygodnieDodatkowe[0]!.sloty[0]!;
    assert.deepEqual([d.serie, d.powtorzenia, d.rpe, d.ciezar], [3, 8, 7, 18]);
  });
  test("bój główny też: 3 × 5 @8, bez progresji z szablonu", () => {
    const s = licz(plan(slot("EX-0010", { od: 4, do: 6, startKg: 100 }))).tygodnie.map((t) => t.sloty[0]!);
    assert.ok(s.every((x) => x.serie === 3 && x.powtorzenia === 5 && x.rpe === 8 && x.ciezar === 100));
  });
  test("bez ciężaru startowego — z 1RM na środek zakresu; bez 1RM klient dobiera sam", () => {
    const max = [{ cwiczenieId: "X-2", ciezar: 100, powtorzenia: 1 }];
    const bez = slot("X-2", { od: 8, do: 12 });
    const wzor = licz(plan({ ...bez, widelki: undefined, tygodnie: { 1: { serie: 3, powtorzenia: 10, rpe: 8 } } }, { serieMaksymalne: max }));
    assert.equal(ciezary(plan(bez, { serieMaksymalne: max }))[0], wzor.tygodnie[0]!.sloty[0]!.ciezar);
    assert.equal(ciezary(plan(bez))[0], "— brak 1RM");
  });
  test("wpis trenera wygrywa w swoim tygodniu, dalej liczy się wynik klienta", () => {
    const s = slot("X-2", W, [{ serie: [10, 9, 8] }]);
    s.tygodnie![2] = { ciezarOverride: 26, rpe: 9, serie: 4 };
    const w = licz(plan(s)).tygodnie.map((t) => t.sloty[0]!);
    assert.deepEqual(w.map((x) => x.ciezar), [20, 26, 26, 26, 26, 26]);
    assert.deepEqual([w[1]!.rpe, w[1]!.serie, w[2]!.rpe, w[1]!.widelki!.rodzaj, w[1]!.widelki!.powod], [9, 4, 8, "gora", "trener"]);
    s.tygodnie![2]!.wynikWidelek = { cwiczenieId: "X-2", serie: [10, 10, 10, 10].map((p) => ({ ciezar: 22, powtorzenia: p })) };
    assert.deepEqual(ciezary(plan(s)), [20, 26, 22, 22, 22, 22]);
  });
  test("oceny nie ruszają mnożnika, a 1RM zmienione gdzie indziej nie zmienia ciężaru", () => {
    const s = slot("X-2", W, [{ serie: [10, 9, 8], ocena: "za łatwe" }, { serie: [11, 10, 9], ocena: "za łatwe" }]);
    s.tygodnie![1]!.sygnalCiezaru = "za łatwe";
    const p = (kg: number) => plan(s, { serieMaksymalne: [{ cwiczenieId: "X-2", ciezar: kg, powtorzenia: 1 }] });
    assert.deepEqual(ciezary(p(40)), ciezary(p(80)));
    assert.deepEqual(ciezary(p(40)).slice(0, 4), [20, 20, 20, 20]);
  });
});

test("to samo ćwiczenie w dwóch dniach — każde miejsce prowadzi własny ciężar", () => {
  const a = slot("X-2", W, [{ serie: [12, 12, 12] }]);
  const b = { ...slot("X-2", { ...W, startKg: 16 }, [{ serie: [7, 7, 7], kg: 16 }]), positionId: "D2-S01", dzien: 2 };
  const t2 = licz({ ...plan(a), sloty: [a, b] }).tygodnie[1]!.sloty;
  assert.deepEqual(t2.map((s) => s.ciezar), [22, 14]);
});

test("kolejność zapisów z telefonu nie zmienia wyniku", () => {
  const pelny = slot("X-2", W, [{ serie: [12, 12, 12] }, { serie: [12, 12, 12], kg: 22 }, { serie: [7, 7, 7], kg: 24 }]);
  const klucze = Object.keys(pelny.tygodnie!);
  for (const porzadek of [[0, 1, 2], [2, 1, 0], [1, 2, 0], [2, 0, 1]]) {
    const s: SlotPlanu = { ...pelny, tygodnie: Object.fromEntries(porzadek.map((i) => [klucze[i]!, (pelny.tygodnie as any)[klucze[i]!]])) };
    assert.deepEqual(ciezary(plan(s)), [20, 22, 24, 24, 24, 24]);
  }
});

test("plan 12-tygodniowy: z T6 (klucz 6) na T7 (klucz 9)", () => {
  const t: Tydz[] = Array.from({ length: 6 }, () => ({ serie: [10, 10, 10] }));
  t[5] = { serie: [12, 12, 12] };
  const w = licz(plan(slot("X-2", W, t), { tygodni: 12, deload: true }));
  assert.deepEqual(w.tygodnie.slice(5, 8).map((x) => [x.tydzien, x.sloty[0]!.ciezar]), [[6, 20], [9, 22], [10, 22]]);
  assert.equal(w.tygodnie[6]!.sloty[0]!.widelki!.zTygodnia, 6);
  const t7 = [...t, { serie: [12, 12, 12], kg: 22 }];
  assert.equal(licz(plan(slot("X-2", W, t7), { tygodni: 12 })).tygodnie[7]!.sloty[0]!.ciezar, 24);
});

test("podmiana od T4: nowe ćwiczenie zaczyna od początku, stare tygodnie bez zmian", () => {
  const s = slot("X-2", W, [{ serie: [12, 12, 12] }, { serie: [9, 9, 9], kg: 22 }, { serie: [9, 9, 9], kg: 22 }]);
  const przed = ciezary(plan(s)).slice(0, 3);
  for (const k of [4, 5, 6] as const) s.tygodnie![k] = { cwiczenieIdOverride: "X-2B" };
  assert.deepEqual(ciezary(plan(s)), [...przed, "— ustaw ręcznie", "— ustaw ręcznie", "— ustaw ręcznie"]);
  s.tygodnie![4]!.wynikWidelek = { cwiczenieId: "X-2B", serie: [12, 12, 12].map((p) => ({ ciezar: 30, powtorzenia: p })) };
  assert.deepEqual(ciezary(plan(s)).slice(3), ["— ustaw ręcznie", 32, 32]);
  assert.deepEqual(widelkiPoPodmianie(s, KATALOG.poId("X-2B")).widelki, { od: 8, do: 12 });
  assert.equal(widelkiPoPodmianie(s, KATALOG.poId("X-CZAS")).widelki, undefined);
  assert.deepEqual(widelkiPoPodmianie(slot("X-2", { od: 7, do: 11 }), KATALOG.poId("X-NAP")).widelki, { od: 6, do: 10 });
});

describe("włączanie i wyłączanie", () => {
  const max = [{ cwiczenieId: "X-2", ciezar: 60, powtorzenia: 1 }];
  const zwykly: SlotPlanu = {
    positionId: "D1-S01", dzien: 1, lp: "B1.", cwiczenieId: "X-2", kategoriaSzkieletu: null, przesunieciePowtorzen: 1,
    tygodnie: { 1: { serie: 4, powtorzenia: 9, rpe: 7 }, 2: { rpe: 7.5 }, 3: {}, 5: { ciezarOverride: 40 }, 7: { serie: 2 }, 8: { serie: 1 } },
  };
  const p = plan(zwykly, { serieMaksymalne: max, deload: true });
  test("włącz → wyłącz = plan bez różnic", () => {
    const po = wylaczWidelki(wlaczWidelki(zwykly, { od: 8, do: 12, startKg: 20 }, p));
    assert.deepEqual(po, zwykly);
    assert.deepEqual(licz({ ...p, sloty: [po] }), licz(p));
  });
  test("włączone w T3: T1–T2 jak były; wyłączone po T4: T3–T4 zostają, dalej plan sprzed „W”", () => {
    const zOcena = structuredClone(zwykly);
    zOcena.tygodnie![1]!.feedback = "za łatwe";
    const p0 = { ...p, sloty: [zOcena] };
    const wl = wlaczWidelki(zOcena, { od: 8, do: 12, startKg: 44 }, p0, 3);
    assert.deepEqual(ciezary({ ...p0, sloty: [wl] }).slice(0, 2), ciezary(p0).slice(0, 2));
    assert.deepEqual(wl.tygodnie![1], zOcena.tygodnie![1]);
    wl.tygodnie![3] = { feedback: "za trudne", wynikWidelek: { cwiczenieId: "X-2", serie: [10, 9, 8].map((x) => ({ ciezar: 44, powtorzenia: x })) } };
    wl.tygodnie![4] = { feedback: "za trudne", wynikWidelek: { cwiczenieId: "X-2", serie: [10, 9, 8].map((x) => ({ ciezar: 44, powtorzenia: x })) } };
    assert.deepEqual(ciezary({ ...p0, sloty: [wl] }).slice(2), [44, 44, 40, 40], "T5 — wpis trenera i dalej, dopóki nie ma wyniku");
    const wyl = wylaczWidelki(wl, 4);
    const po = licz({ ...p0, sloty: [wyl] });
    const wzor = licz(p0);
    assert.ok(po.tygodnie[2]!.sloty[0]!.widelki && po.tygodnie[3]!.sloty[0]!.widelki);
    for (const i of [0, 1, 4, 5]) assert.deepEqual(po.tygodnie[i]!.sloty[0], wzor.tygodnie[i]!.sloty[0], `T${i + 1}`);
    // Ponowne „W” — ten sam przebieg wraca.
    assert.deepEqual(ciezary({ ...p0, sloty: [wlaczWidelki(wyl, { od: 8, do: 12 }, p0)] }).slice(2, 4), [44, 44]);
    // Nowy cykl po wyłączeniu — bez widełek, z parametrami sprzed nich.
    const nowy = widelkiOdPoczatku(wyl, p0);
    assert.equal(nowy.widelki, undefined);
    assert.equal(nowy.przedWidelkami, undefined);
  });
  test("nowy cykl przy włączonych w trakcie: widełki od T1, stare serie i RPE odłożone", () => {
    const nowy = widelkiOdPoczatku(wlaczWidelki(zwykly, { od: 8, do: 12, startKg: 44 }, p, 3), p, 48);
    assert.deepEqual(nowy.widelki, { od: 8, do: 12, startKg: 48 });
    const w = licz({ ...p, sloty: [nowy] }).tygodnie.map((t) => t.sloty[0]!);
    assert.deepEqual(w.slice(0, 4).map((x) => [x.serie, x.rpe, x.ciezar]), Array(4).fill([3, 8, 48]));
    assert.deepEqual(wylaczWidelki(nowy), zwykly);
  });
  test("„Progresja 5.18” omija widełki, kopiowanie tygodnia nie przenosi wyniku, „±” odmawia", () => {
    const s = slot("X-2", W, [{ serie: [12, 12, 12] }]);
    assert.deepEqual(zastosujProgresje(plan(s), KATALOG).sloty[0], s);
    const kopia = skopiujTydzien(plan(s), 1, "D1-S01").sloty[0]!;
    assert.ok(kopia.tygodnie![1]!.wynikWidelek);
    assert.ok([2, 3, 4, 5, 6].every((t) => !(kopia.tygodnie as any)[t].wynikWidelek));
    assert.ok("blad" in powtorzeniaOdT1(plan(s), "D1-S01", 9, KATALOG));
  });
});

test("gdzie można: kg i dodatkowy ciężar; nie: czas, masa ciała, dwubój", () => {
  for (const [id, tak] of [["EX-0010", true], ["X-2", true], ["X-CZAS", false]] as const) {
    assert.equal(widelkiMozliwe({}, KATALOG.poId(id)), tak, id);
  }
  assert.equal(widelkiMozliwe({}, cwiczenie("X", { progresja: "dodatkowy ciężar" })), true);
  for (const progresja of ["masa ciała", "dystans", "asysta", "ręczne ustawienie"] as const) {
    assert.equal(widelkiMozliwe({}, cwiczenie("X", { progresja })), false, progresja);
  }
  // Widełki przy ćwiczeniu, które ich nie zna, nic nie robią.
  const czas = slot("X-CZAS", W);
  assert.deepEqual(licz(plan(czas)), licz(plan({ ...czas, widelki: undefined })));
});

test("zły zakres dostaje polskie zdanie", () => {
  assert.equal(bladWidelek({ od: 8, do: 12 }), null);
  assert.equal(bladWidelek({ od: 16, do: 20 }, true), null, "do 20 powtórzeń (02.01.2027)");
  assert.equal(bladWidelek({ od: 8, do: 12, startKg: 22.5 }, true), null);
  for (const zly of [null, {}, { od: 8 }, { od: 8, do: 9 }, { od: 8.5, do: 12 }, { od: 0, do: 5 }, { od: 10, do: 21 },
    { od: 8, do: 12, startKg: 0 }, { od: 8, do: 12, startKg: 1001 }, { od: 8, do: 12, odTygodnia: 7 }]) {
    assert.match(bladWidelek(zly) ?? "", /\.$/, JSON.stringify(zly));
  }
  assert.match(bladWidelek({ od: 7, do: 12 }, true)!, /parzyste/);
});

test("za wąski zakres: skok 4 kg przy 20 kg → ok. 7 powtórzeń", () => {
  assert.deepEqual(powtorzeniaPoSkoku(12, 20, 4), { kg: 24, powtorzenia: 7 });
  assert.deepEqual(powtorzeniaPoSkoku(12, 20, 2), { kg: 22, powtorzenia: 9 });
  assert.equal(powtorzeniaPoSkoku(12, 0, 2), null);
});

test("TOP SET obok widełek liczy się jak dotąd", () => {
  const max = [{ cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
  const topSety = [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S01" }];
  const bez = licz(plan(slot("EX-0010", undefined), { serieMaksymalne: max, topSety }));
  const z = licz(plan(slot("EX-0010", { od: 4, do: 6 }), { serieMaksymalne: max, topSety }));
  assert.deepEqual(z.tygodnie.map((t) => t.topSety), bez.tygodnie.map((t) => t.topSety));
  assert.equal(rozwiaz1RM("EX-0010", max), 100);
  assert.equal(tydzienWyliczony(z, 1)!.sloty[0]!.widelki!.srodek, 5);
});

describe("po niezależnym sprawdzeniu", () => {
  test("deload zawsze lżejszy niż ostatni ciężar", async () => {
    const { ciezarDeloaduWidelek } = await import("../src/widelki.ts");
    for (const skok of [0.5, 1, 2, 2.5, 4, 5, 10]) for (let kg = 1; kg <= 200; kg += 0.5) {
      const d = ciezarDeloaduWidelek(kg, skok);
      assert.ok(d < kg && d > 0, `${kg} kg, skok ${skok} → ${d}`);
    }
    assert.equal(ciezarDeloaduWidelek(7, 4), 6);
    assert.equal(ciezarDeloaduWidelek(100, 2.5), 90);
  });

  test("RPE wpisane w dalszym tygodniu nie zmienia ciężaru startowego z 1RM", () => {
    const s = slot("X-25", { od: 8, do: 12 });
    s.tygodnie = { 4: { rpe: 9 } } as never;
    const c = ciezary(plan(s, { serieMaksymalne: [{ cwiczenieId: "X-25", ciezar: 100, powtorzenia: 1 }] }));
    assert.deepEqual(c, Array(6).fill(c[0]));
  });

  test("wyłączone po ostatnim tygodniu: deload i nowy cykl mają liczby trenera", () => {
    const przed = slot("X-2", undefined);
    delete przed.widelki;
    przed.tygodnie = { 7: { serie: 2, powtorzenia: 5, rpe: 6 } } as never;
    const max = { serieMaksymalne: [{ cwiczenieId: "X-2", ciezar: 60, powtorzenia: 1 }], deload: true };
    const deload = (x: SlotPlanu) => { const d = tydzienWyliczony(licz(plan(x, max)), 7)!.sloty[0]!; return [d.serie, d.powtorzenia, d.rpe, d.ciezar]; };
    const wl = wlaczWidelki(przed, { od: 8, do: 12, startKg: 20 }, {});
    for (const t of [1, 2, 3, 4, 5, 6] as const) {
      wl.tygodnie![t] = { wynikWidelek: { cwiczenieId: "X-2", serie: [10, 9, 8].map((powtorzenia) => ({ ciezar: 20, powtorzenia })) } };
    }
    const wyl = wylaczWidelki(wl, 6);
    assert.deepEqual(deload(wyl), deload(przed));
    const nowy = widelkiOdPoczatku(wyl, {});
    assert.deepEqual(nowy.tygodnie![7], przed.tygodnie![7]);
    assert.equal(nowy.widelki, undefined);
  });

  test("podmiana na ćwiczenie bez kilogramów: serie trenera wracają od razu i przeżywają „Wyłącz”", () => {
    const przed = slot("X-2", undefined);
    przed.tygodnie = { 5: { serie: 5 }, 6: { serie: 5 } } as never;
    delete przed.widelki;
    const s = wlaczWidelki(przed, { od: 8, do: 12, startKg: 20 }, {});
    for (const t of [5, 6] as const) s.tygodnie![t] = { ...s.tygodnie![t], cwiczenieIdOverride: "X-CZAS" };
    const serie = (x: SlotPlanu) => licz(plan(x)).tygodnie.map((t) => t.sloty[0]!.serie).slice(4);
    assert.deepEqual(serie(s), [5, 5]);
    s.tygodnie![6] = { ...s.tygodnie![6], serie: 4 };
    assert.deepEqual(serie(s), [5, 4]);
    assert.deepEqual(serie(wylaczWidelki(s)), [5, 4]);
  });
});
