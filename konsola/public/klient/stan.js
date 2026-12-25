/**
 * Stan aplikacji klienta wspólny dla wszystkich ekranów: plan i wybrany dzień.
 *
 * Czytać można wprost (`widok`, `biezacy`) — import w module przeglądarki jest
 * żywy, więc każdy ekran widzi bieżącą wartość. Zmienia się je tylko przez
 * `ustawWidok` i `ustawBiezacy`: przypisanie do zaimportowanej zmiennej jest
 * błędem, więc widać od razu, kto i gdzie podmienia plan.
 *
 * Zmienna `widok` leży na razie w `app.js`, przy zapisie i starcie, które ją
 * podmieniają — tu jest tylko przekazana dalej. `app.js` wykonuje się po
 * modułach, które importuje, więc `widok` wolno czytać w funkcjach, a nie
 * w chwili wczytywania pliku.
 */

import { widok } from "./app.js";

export { ustawWidok, widok } from "./app.js";

export const TOKEN = location.pathname.split("/")[2] ?? "";

export let biezacy = null;            // { tydzien, dzien }
export function ustawBiezacy(nowy) { biezacy = nowy; }

/**
 * Tygodnie po cyklu (decyzja trenera z 25.09.2026): deload — lżej, RPE niżej,
 * bez TOP SETU; maksy — jedno powtórzenie na maksa w każdym boju, jednego
 * dnia. Numer na ekranie przychodzi z serwera: bez deloadu maksy są siódme.
 */
export const tydzienWidoku = (nr) => widok.tygodnie.find((x) => x.tydzien === nr);

/** Pierwszy trening, którego klient jeszcze nie zrobił — tam prowadzi „zacznij od razu". */
export function pierwszyNiezrobiony() {
  for (const t of widok.tygodnie) {
    const d = t.dni.find((x) => !x.ukonczony);
    if (d) return { tydzien: t.tydzien, dzien: d.dzien };
  }
  return null;
}

export function dzienBiezacy() {
  const t = widok.tygodnie.find((x) => x.tydzien === biezacy.tydzien);
  return t?.dni.find((d) => d.dzien === biezacy.dzien) ?? null;
}
