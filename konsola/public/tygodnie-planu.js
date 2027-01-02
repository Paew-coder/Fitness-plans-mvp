/**
 * Tygodnie planu w konsoli: ile ich jest, jakie mają klucze i jak się
 * nazywają na ekranie. Wydzielone z `app.js` (25.12.2026).
 */
import { obraz } from "./stan.js";

/**
 * Tygodnie planu — te same reguły co w silniku (`tygodnie.ts`). Plan ma od 4
 * do 12 tygodni roboczych (22.11.2026, pusto = 6). Klucze są stałe: T1–T6
 * to 1–6, T7–T12 to 9–14, 7 to deload, 8 to maksy — na ekranie deload
 * i maksy stoją zaraz po ostatnim tygodniu roboczym.
 */
export const TYDZIEN_DELOADU = 7;
export const TYDZIEN_MAKSOW = 8;
export const TYGODNI_MIN = 4;
export const TYGODNI_MAX = 12;
export const liczbaTygodni = (plan) => (Number.isInteger(plan?.tygodni)
  && plan.tygodni >= TYGODNI_MIN && plan.tygodni <= TYGODNI_MAX ? plan.tygodni : 6);
const kluczTygodnia = (n) => (n <= 6 ? n : n + 2);
export const numerRoboczy = (t) => (t >= 1 && t <= 6 ? t : t >= 9 && t <= TYGODNI_MAX + 2 ? t - 2 : null);
export const jestRoboczy = (t) => numerRoboczy(t) !== null;
export const tygodnieRobocze = (plan) => Array.from({ length: liczbaTygodni(plan) }, (_, i) => kluczTygodnia(i + 1));
export const ostatniRoboczy = (plan) => kluczTygodnia(liczbaTygodni(plan));
export const tygodniePlanu = (plan) => [...tygodnieRobocze(plan),
  ...(plan.deload ? [TYDZIEN_DELOADU] : []), ...(plan.tydzienMaksow ? [TYDZIEN_MAKSOW] : [])];
export const numerTygodnia = (plan, t) => t === TYDZIEN_DELOADU ? liczbaTygodni(plan) + 1
  : t === TYDZIEN_MAKSOW ? liczbaTygodni(plan) + (plan.deload ? 2 : 1) : numerRoboczy(t) ?? t;
export const etykietaTygodnia = (plan, t) => t === TYDZIEN_DELOADU ? `T${numerTygodnia(plan, t)} deload`
  : t === TYDZIEN_MAKSOW ? `T${numerTygodnia(plan, t)} maksy` : `T${numerTygodnia(plan, t)}`;
/** „sześciu tygodniach” albo „9 tygodniach” — długość otwartego planu w zdaniu. */
export const wszystkichTygodni = () => {
  const n = liczbaTygodni(obraz?.zapisany?.plan);
  return n === 6 ? "sześciu tygodniach" : `${n} tygodniach`;
};
/** „T7” dla klucza 9 — numer tygodnia w otwartym planie. */
export const tNr = (t) => `T${numerTygodnia(obraz?.zapisany?.plan ?? {}, t)}`;
/** Tydzień z wyniku — roboczy albo dodatkowy. `undefined`, gdy serwer jeszcze nie przeliczył. */
export const wyliczonyTydzienNr = (t) => obraz.wynik.tygodnie.find((x) => x.tydzien === t)
  ?? (obraz.wynik.tygodnieDodatkowe ?? []).find((x) => x.tydzien === t);
