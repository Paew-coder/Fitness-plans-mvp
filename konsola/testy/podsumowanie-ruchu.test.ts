/**
 * Podsumowanie przysiadu i innych ćwiczeń zapisywane przy kliencie (25.12.2026).
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { podsumowanieRuchu, POWTORZEN_W_ZAPISIE, zakresyKatow } from "../public/ruch/podsumowanie-ruchu.js";

const powtorzenie = (numer: number, wiecej: object = {}) => ({
  numer, dol: 10 * numer, zejscie: 1.2345, wstawanie: 0.9876, udoDoPoziomu: 7.777,
  kolanoDol: { wartosc: 118.26, klatka: 1 }, biodroDol: { wartosc: 99.94, klatka: 1 }, skokowyDol: null,
  tulowDol: { wartosc: 41.05, klatka: 1 }, kolanoDoPalcow: null, kolanaDoStop: null, ...wiecej,
});

describe("podsumowanie analizy ruchu", () => {
  test("liczby z najniższego punktu, zaokrąglone; brak pomiaru zostaje pusty, nie zerem", () => {
    const w = podsumowanieRuchu({ powtorzenia: [powtorzenie(1)], srodekWKlatce: (i: number) => (i === 10 ? 48.04 : null),
      ujecie: "bok", strona: "P" });
    assert.deepEqual(w.powtorzenia[0], { numer: 1, zejscie: 1.23, wstawanie: 0.99, udoDoPoziomu: 7.78, kolano: 118.26,
      biodro: 99.94, skokowy: null, tulow: 41.05, kolanoDoPalcow: null, kolanaDoStop: null, srodek: 48 });
    assert.equal(w.liczbaPowtorzen, 1);
    assert.equal(w.nazwa, null);
  });

  test("bardzo długi film mieści się w limicie serwera (20 000 znaków), a liczba powtórzeń jest prawdziwa", () => {
    const w = podsumowanieRuchu({ powtorzenia: Array.from({ length: 200 }, (_, i) => powtorzenie(i + 1)), nazwa: "x".repeat(500) });
    assert.equal(w.powtorzenia.length, POWTORZEN_W_ZAPISIE);
    assert.equal(w.liczbaPowtorzen, 200);
    assert.ok(JSON.stringify(w).length < 20_000);
    assert.equal(w.nazwa!.length, 80);
  });

  test("zakresy kątów: od–do, puste klatki pominięte, kąt bez pomiaru wypada", () => {
    assert.deepEqual(zakresyKatow([
      { nazwa: "Łokieć", wartosci: [null, 12.34, 90.06, null] }, { nazwa: "Kolano", wartosci: [null, null] },
    ]), [{ nazwa: "Łokieć", min: 12.3, maks: 90.1 }]);
  });
});
