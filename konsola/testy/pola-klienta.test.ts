/**
 * Pola klienta w planie — konsola i serwer muszą mieć tę samą listę (25.12.2026).
 *
 * Konsola znała trzy z pięciu. Gdy zapis trenera minął się z oceną klienta,
 * ginęło „wliczone w 1RM” i ten sam sygnał podnosił klientowi ciężar drugi raz.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { POLA_KLIENTA as POLA_SERWERA } from "../wersja-robocza.ts";
// @ts-ignore — plik przeglądarki, bez typów
import { POLA_KLIENTA, przepiszWpisyKlienta } from "../public/wpisy-klienta.js";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const plan = (tygodnie: Record<string, any>, cwiczenieId = "EX-0016") =>
  ({ sloty: [{ positionId: "D1-S01", cwiczenieId, tygodnie }] });
const WPISY = {
  feedback: "za łatwe", ciezarKlienta: 62.5, topSetKlienta: { kg: 90 },
  sygnalCiezaru: "za łatwe", wliczoneW1RM: "za łatwe",
  wynikWidelek: { cwiczenieId: "EX-0016", serie: [{ ciezar: 60, powtorzenia: 8 }] },
};

describe("pola klienta", () => {
  test("ta sama lista w konsoli, na serwerze i w kopii na nowy cykl", () => {
    const serwera = [...POLA_SERWERA].sort();
    assert.deepEqual([...POLA_KLIENTA].sort(), serwera);
    // Dwa miejsca na serwerze wypisują te pola z ręki przy rozkładaniu tygodnia.
    for (const plik of ["wersja-robocza.ts", "magazyn.ts"]) {
      const wypisane = [...readFileSync(join(KONSOLA, plik), "utf-8").matchAll(/const \{ (feedback,[^}]*), \.\.\.reszta \}/g)];
      assert.equal(wypisane.length, 1, `${plik}: rozkładanie tygodnia wygląda inaczej — popraw ten test`);
      const pola = wypisane[0]![1]!.split(",").map((p) => p.trim()).filter((p) => p !== "ciezarOverride");
      assert.deepEqual(pola.sort(), serwera, plik);
    }
  });

  test("minięte zapisy: przechodzi komplet wpisów klienta, a zmiany trenera zostają", () => {
    const moj: any = plan({ 1: { serie: 5 }, 14: {} });
    przepiszWpisyKlienta(moj, plan({ 1: { serie: 3, ...WPISY }, 9: { feedback: "OK" }, 14: { ...WPISY } }));
    assert.deepEqual(moj.sloty[0].tygodnie, { 1: { serie: 5, ...WPISY }, 9: { feedback: "OK" }, 14: WPISY });
  });

  test("co klient zdjął, nie wraca z ekranu trenera", () => {
    const moj: any = plan({ 1: { serie: 5, ...WPISY } });
    przepiszWpisyKlienta(moj, plan({ 1: { serie: 3, feedback: "OK" } }));
    assert.deepEqual(moj.sloty[0].tygodnie[1], { serie: 5, feedback: "OK" });
    // To samo przy cofaniu zmiany trenera.
    const krok: any = plan({ 1: { serie: 5, ...WPISY } });
    przepiszWpisyKlienta(krok, plan({ 1: {} }), { cofanie: true });
    assert.deepEqual(krok.sloty[0].tygodnie[1], { serie: 5 });
  });

  test("trener podmienił ćwiczenie: ocena starego nie przechodzi na nowe", () => {
    const moj: any = plan({ 1: { serie: 5 } }, "EX-0010");
    przepiszWpisyKlienta(moj, plan({ 1: { ...WPISY } }));
    assert.deepEqual(moj.sloty[0].tygodnie[1], { serie: 5 });
    // Podmiana od T5: pierwsze tygodnie to dalej to samo ćwiczenie.
    const od5: any = plan({ 1: {}, 5: { cwiczenieIdOverride: "EX-0010" } });
    przepiszWpisyKlienta(od5, plan({ 1: { feedback: "OK" }, 5: { feedback: "OK" } }));
    assert.deepEqual(od5.sloty[0].tygodnie, { 1: { feedback: "OK" }, 5: { cwiczenieIdOverride: "EX-0010" } });
  });

  test("cofnięcie podmiany oddaje oceny skasowane przy podmianie", () => {
    const krok: any = plan({ 1: { feedback: "OK" }, 2: {} });
    przepiszWpisyKlienta(krok, plan({ 1: {}, 2: { feedback: "za trudne" } }, "EX-0010"), { cofanie: true });
    assert.deepEqual(krok.sloty[0].tygodnie, { 1: { feedback: "OK" }, 2: { feedback: "za trudne" } });
  });
});
