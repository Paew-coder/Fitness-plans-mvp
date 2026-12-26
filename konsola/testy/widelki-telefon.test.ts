/**
 * Widełki w telefonie (26.12.2026): co stoi w polach kolejnej serii i jakie
 * zdanie z celem widzi klient.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { stanWidelek } from "../../silnik/src/widelki.ts";
const { celWidelek, podpowiedzWidelek, seriaWidelek } = await import("../public/klient/widelki.js" as string);

const c = (zmiany: object = {}, w: object = {}) => ({
  serie: 3, ciezar: 20, rpe: 8, skokKg: 2, ...zmiany,
  widelki: { od: 8, do: 12, srodek: 10, krok: 1, rodzaj: "start", cel: [10, 10, 10], ostatnio: null, ...w },
});
const o = (ciezar: number, ...powt: number[]) => ({ ciezar, serie: powt.map((powtorzenia) => ({ ciezar, powtorzenia })) });
const pola = (p: any) => [p.ciezar, p.powtorzenia];
const po = (cw: any, kg: number, powt: number, i = 1, ocena = 0) => pola(seriaWidelek(cw, { ciezar: kg, powtorzenia: powt }, i, ocena));

describe("widełki — podpowiedź serii", () => {
  test("pierwsza seria: ostatnio na tym ciężarze, po podwyżce dół, inaczej środek", () => {
    assert.deepEqual(pola(seriaWidelek(c(), null, 0)), [20, 10]);
    assert.deepEqual(pola(seriaWidelek(c({}, { rodzaj: "dalej", ostatnio: o(20, 11, 10, 9) }), null, 0)), [20, 11]);
    assert.deepEqual(pola(seriaWidelek(c({ ciezar: 22 }, { rodzaj: "gora", ostatnio: o(20, 12, 12, 12) }), null, 0)), [22, 8]);
    assert.deepEqual(pola(seriaWidelek(c({ ciezar: 18 }, { rodzaj: "dol", ostatnio: o(20, 7, 6, 6) }), null, 0)), [18, 10]);
    assert.deepEqual(pola(seriaWidelek(c({ ciezar: "— brak 1RM" }), null, 0)), [null, 10]);
  });

  test("bez oceny ten sam ciężar; pierwsza seria poniżej dołu — lżej, tuż po podwyżce nie", () => {
    const dalej = c({}, { rodzaj: "dalej", ostatnio: o(20, 11, 10, 9) });
    assert.deepEqual(po(dalej, 20, 12), [20, 10]);
    assert.deepEqual(po(c(), 20, 7), [18, 8]);
    assert.deepEqual(po(c(), 20, 7, 2), [20, 7], "druga seria poniżej dołu to nie powód");
    const poPodwyzce = c({ ciezar: 22 }, { rodzaj: "gora", ostatnio: o(20, 12, 12, 12) });
    assert.deepEqual(po(poPodwyzce, 22, 6), [22, 6]);
    assert.deepEqual(po(poPodwyzce, 22, 5), [20, 8]);
  });

  test("oceny: powtórzenie w dół albo lżej, powtórzenie w górę albo ciężej; naprzemienne o 2", () => {
    assert.deepEqual(po(c(), 20, 10, 1, -1), [20, 9]);
    assert.deepEqual(po(c(), 20, 8, 1, -1), [18, 8]);
    assert.deepEqual(po(c(), 20, 10, 1, 1), [20, 11]);
    assert.deepEqual(po(c(), 20, 12, 1, 1), [22, 8]);
    const naprz = c({}, { krok: 2 });
    assert.deepEqual(po(naprz, 20, 10, 1, -1), [20, 8]);
    assert.deepEqual(po(naprz, 20, 10, 1, 1), [20, 12]);
  });

  test("kolejne niewpisane serie idą jedna za drugą; ocena dotyczy najbliższej", () => {
    const serie = [{ ciezar: 20, powtorzenia: 8 }];
    assert.deepEqual(pola(podpowiedzWidelek(c(), 1, serie, { od: 2, kierunek: -1 })), [18, 8]);
    assert.deepEqual(pola(podpowiedzWidelek(c(), 2, serie, { od: 2, kierunek: -1 })), [18, 8]);
  });

  test("po „za trudne” kolejne serie nie wracają do wyższej liczby z ostatniego treningu", () => {
    const cw = c({}, { rodzaj: "dalej", ostatnio: o(20, 12, 12, 11) });
    const serie = [{ ciezar: 20, powtorzenia: 10 }, { ciezar: 20, powtorzenia: 9 }];
    assert.deepEqual(pola(podpowiedzWidelek(cw, 1, serie.slice(0, 1), { od: 2, kierunek: -1 })), [20, 9]);
    assert.deepEqual(pola(podpowiedzWidelek(cw, 2, serie, { od: 2, kierunek: -1 })), [20, 9]);
    assert.deepEqual(pola(podpowiedzWidelek(cw, 2, serie, undefined)), [20, 11], "bez oceny — jak ostatnio");
  });

  test("kto tylko zatwierdza podpowiedzi, nigdy nie dostaje podwyżki", () => {
    const cw = { skokKg: 2, naprzemienne: false };
    for (const serie of [1, 2, 3, 4]) for (const powt of [10, 11, 12, 14]) for (const krok of [1, 2]) {
      const cwiczenie = { ...cw, naprzemienne: krok === 2 };
      const wczesniej: any[] = [{ tydzien: 1, serie, wynik: Array(serie).fill({ ciezar: 20, powtorzenia: powt }), feedback: "za trudne" }];
      for (let t = 2; t <= 6; t++) {
        const { ciezar, stan } = stanWidelek({ widelki: { od: 8, do: 12 }, cwiczenie, ciezarStartu: 20, wczesniej, tydzien: t, serie });
        const zadanie = { serie, ciezar, rpe: 8, skokKg: 2, widelki: stan };
        const zrobione: any[] = [];
        for (let i = 0; i < serie; i++) {
          const [kg, p] = pola(podpowiedzWidelek(zadanie, i, zrobione, undefined));
          zrobione.push({ ciezar: kg, powtorzenia: p });
        }
        wczesniej.push({ tydzien: t, serie, wynik: zrobione });
        const dalej = stanWidelek({ widelki: { od: 8, do: 12 }, cwiczenie, ciezarStartu: 20, wczesniej, tydzien: 9, serie });
        assert.ok(dalej.ciezar! <= 20, `${serie} serie, start ${powt}, T${t}: ${dalej.ciezar}`);
      }
    }
  });
});

test("widełki — zdanie z celem", () => {
  assert.equal(celWidelek(c()), "Zrób tyle powtórzeń, żeby zostały Ci 2 w zapasie. Zacznij od ok. 10.");
  assert.equal(celWidelek(c({ rpe: 9 })), "Zrób tyle powtórzeń, żeby zostało Ci 1 w zapasie. Zacznij od ok. 10.");
  assert.equal(celWidelek(c({ rpe: 7.5 })), "Zrób tyle powtórzeń, żeby zostały Ci 2–3 w zapasie. Zacznij od ok. 10.");
  assert.equal(celWidelek(c({}, { rodzaj: "dalej", cel: [11, 10, 9], ostatnio: o(20, 10, 9, 8) })), "Ostatnio 10 · 9 · 8. Dziś spróbuj 11 · 10 · 9.");
  assert.equal(celWidelek(c({}, { rodzaj: "dalej", cel: [10, 9, 8], ostatnio: o(20, 10, 9, 8) })), "Ostatnio 10 · 9 · 8. Dziś powtórz 10 · 9 · 8.");
  assert.equal(celWidelek(c({ ciezar: 22 }, { rodzaj: "gora", ostatnio: o(20, 12, 12, 12) })),
    "Nowy ciężar: 22 kg (było 20). Powtórzeń będzie mniej, celuj w co najmniej 8.");
  assert.equal(celWidelek(c({ ciezar: 18 }, { rodzaj: "dol", ostatnio: o(20, 7, 6, 6) })), "Lżej niż ostatnio: 18 kg. Wróć do zakresu 8–12.");
});
