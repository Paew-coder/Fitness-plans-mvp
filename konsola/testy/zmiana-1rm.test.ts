/**
 * Zmiana ciężarów od następnego treningu (18.12.2026) — „Historia ćwiczenia”.
 * Trener: „chciałbym zwiększyć mu ciężary w obecnym planie — np. wszystkie
 * dni w 9.0 o 2,5 kg”.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { pustyPlan } from "../uklad-planu.ts";
import { noweSerieMaksymalne, oneRMNaZmiane, podglad1RM } from "../zmiana-1rm.ts";
import { przeliczPlan } from "../../silnik/src/plan.ts";

const BOJ = "EX-0010";
const plan = () => {
  const p = pustyPlan("Zmiana 1RM");
  p.sloty[0]!.cwiczenieId = BOJ;
  p.serieMaksymalne = [{ cwiczenieId: BOJ, ciezar: 81.9, powtorzenia: 1 }];
  return p;
};
const zrobione = [{ positionId: "D1-S01", tydzien: 1 }, { positionId: "D1-S01", tydzien: 2 }];

test("+2,5 kg: każdy niezrobiony tydzień o co najmniej 2,5 kg w górę, zrobione bez zmian", () => {
  const p = plan();
  const oneRM = oneRMNaZmiane(p, zrobione, BOJ, 2.5)!;
  assert.ok(oneRM > 81.9);
  const { wiersze } = podglad1RM(p, zrobione, BOJ, oneRM);
  for (const w of wiersze) {
    if (w.zrobiony) assert.equal(w.po, w.przed, `T${w.tydzien} zrobiony — bez zmian`);
    else assert.ok(w.po! - w.przed! >= 2.5, `T${w.tydzien}: ${w.przed} → ${w.po}`);
  }
  assert.deepEqual(wiersze.filter((w) => w.zrobiony).map((w) => w.tydzien), [1, 2]);
});

test("zapis: zrobione tygodnie liczą się dalej ze starego 1RM (`wczesniej`)", () => {
  const p = plan();
  const przed = przeliczPlan(p).tygodnie.map((t) => t.sloty[0]!.ciezar);
  p.serieMaksymalne = noweSerieMaksymalne(p, zrobione, BOJ, 90);
  const po = przeliczPlan(p).tygodnie.map((t) => t.sloty[0]!.ciezar);
  assert.deepEqual(po.slice(0, 2), przed.slice(0, 2), "T1–T2 bez zmian");
  assert.ok((po[2] as number) > (przed[2] as number), "od T3 cięższe");
  assert.deepEqual(p.serieMaksymalne[0]!.wczesniej, [{ doTygodnia: 2, oneRM: 81.9 }]);
});

test("−2,5 kg w dół; bez zrobionych tygodni zmienia się cały plan", () => {
  const p = plan();
  const oneRM = oneRMNaZmiane(p, [], BOJ, -2.5)!;
  assert.ok(oneRM < 81.9);
  const { wiersze } = podglad1RM(p, [], BOJ, oneRM);
  assert.ok(wiersze.every((w) => !w.zrobiony && w.przed! - w.po! >= 2.5));
  assert.equal(noweSerieMaksymalne(p, [], BOJ, oneRM)[0]!.wczesniej, undefined);
});
