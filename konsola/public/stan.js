/**
 * Co konsola ma teraz na ekranie — jedno miejsce dla całego `public/`.
 *
 * Czyta się wprost (`import { obraz } from "./stan.js"` pokazuje zawsze
 * bieżącą wartość), a podmienia tylko przez `ustaw…`: przeglądarka nie
 * pozwala przypisać zmiennej z innego pliku. Zmiany w środku planu
 * (`obraz.zapisany.plan…`) idą jak dotąd, wprost. Wydzielone z `app.js`
 * (25.12.2026).
 */

/** Co zrobić po najbliższym udanym zapisie — np. przerysować zakładki tygodni. */
export let poZapisie = null;

export let obraz = null;      // { zapisany, klient, wynik, uwagi, gotowy, normy }
export let kartoteka = null;  // { klient, historia, plany, waga } — ekran klienta
export let tydzien = 1;
export let zakladkaProfilu = "plany";

export function ustawPoZapisie(f) { poZapisie = f; }
export function ustawObraz(o) { obraz = o; }
export function ustawKartoteke(k) { kartoteka = k; }
export function ustawTydzien(t) { tydzien = t; }
export function ustawZakladkeProfilu(z) { zakladkaProfilu = z; }
