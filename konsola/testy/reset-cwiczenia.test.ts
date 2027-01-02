/** Inne ćwiczenie w wierszu zaczyna bez uwagi i opcji poprzedniego (02.01.2027). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { wyczyscUstawieniaCwiczenia } from "../public/reset-cwiczenia.js";

const plan = (slot: any, topSety: any[] = []) => ({ sloty: [slot], topSety }) as any;
const slot = (x: object): any => ({ positionId: "D1-S01", dzien: 1, lp: "A1.", cwiczenieId: "EX-0010", ...x });

test("znikają uwaga, TOP SET i opcje; TOP SET innego wiersza zostaje", () => {
  const s = slot({ uwaga: "łokcie", bojGlowny: true, bojSilowy: true, trybCiezaru: "licz z RPE", przesunieciePowtorzen: 2,
    tygodnie: { 1: { serie: 5, powtorzenia: 3, rpe: 8, feedback: "za łatwe" } } });
  const p = plan(s, [
    { dzien: 1, wlaczony: true, slotPositionId: "D1-S01", rpeTygodni: { 1: 7 } },
    { dzien: 1, wlaczony: true, slotPositionId: "D1-S02" },
  ]);
  assert.equal(wyczyscUstawieniaCwiczenia(p, s), true);
  assert.deepEqual(s, slot({ tygodnie: { 1: { feedback: "za łatwe" } } }));
  assert.deepEqual(p.topSety, [
    { dzien: 1, wlaczony: false, slotPositionId: "D1-S01" },
    { dzien: 1, wlaczony: true, slotPositionId: "D1-S02" },
  ]);
  assert.equal(wyczyscUstawieniaCwiczenia(p, s), false, "drugi raz nie ma czego czyścić");
});

test("serie, powtórzenia i RPE wpisane ręcznie zostają; podmiana, jej 1RM i ciężar na sztywno — nie", () => {
  const s = slot({ tygodnie: {
    1: { serie: 4, powtorzenia: 9, rpe: 8, ciezarOverride: 60 },
    5: { serie: 3, cwiczenieIdOverride: "EX-0013", oneRMReczny: 100 } } });
  wyczyscUstawieniaCwiczenia(plan(s), s);
  assert.deepEqual(s.tygodnie, { 1: { serie: 4, powtorzenia: 9, rpe: 8 }, 5: { serie: 3 } });
});

test("„↗” oddaje RPE i powtórzenia, także w planie 12-tygodniowym; poprawka trenera zostaje", () => {
  const tygodnie = [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14];
  const s = slot({
    trybCiezaru: "licz z RPE",
    tygodnie: Object.fromEntries(tygodnie.map((t, i) => [t, { powtorzenia: 12, rpe: Math.round((7.5 + 2.5 * i / 11) * 2) / 2 }])),
    przedRpeRosnacym: { rpe: Object.fromEntries(tygodnie.map((t) => [t, t === 2 ? 6 : null])),
      powtorzenia: Object.fromEntries(tygodnie.map((t) => [t, 12])), trybCiezaru: null },
  });
  s.tygodnie[3].powtorzenia = 10;
  wyczyscUstawieniaCwiczenia(plan(s), s);
  assert.deepEqual(s, slot({ tygodnie: Object.fromEntries(tygodnie.map((t) => [t, t === 2 ? { rpe: 6 } : t === 3 ? { powtorzenia: 10 } : {}])) }));
});

test("„W” wyłącza się i oddaje liczby sprzed włączenia", () => {
  const s = slot({ widelki: { od: 8, do: 12, startKg: 20 }, przedWidelkami: { 1: { serie: 4, rpe: 8 } }, tygodnie: { 1: {} } });
  wyczyscUstawieniaCwiczenia(plan(s), s);
  assert.deepEqual(s, slot({ tygodnie: { 1: { serie: 4, rpe: 8 } } }));
});

test("losowanie (`topSet: false`) zostawia TOP SET szablonu", () => {
  const s = slot({ uwaga: "x" });
  const p = plan(s, [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S01" }]);
  wyczyscUstawieniaCwiczenia(p, s, { topSet: false });
  assert.equal(s.uwaga, undefined);
  assert.equal(p.topSety[0].wlaczony, true);
});
