/**
 * Ćwiczenia, z których konsola układa plan: lista po wczytaniu, szukanie po
 * id, kategorie i znaki przy nazwach. Wydzielone z `app.js` (25.12.2026).
 */
import { obraz } from "./stan.js";

/**
 * Kategorie siłowe z BAZY, plyometria (30.10.2026) i mobilność stawów
 * (27.10.2026) — te same co `KATEGORIE` w `silnik/src/typy.ts`. Ćwiczenie
 * stoi w kategorii głównej i w dodatkowych (`kategorieDodatkowe`): Front foot
 * elevated split squat jest w „Lower push” i w „Ankle mobility”, Box jump —
 * w „Lower push” i w „Plyometria”.
 */
export const KATEGORIE = [
  "Lower push", "Lower pull", "Upper push horizontal", "Upper push vertical",
  "Upper pull horizontal", "Upper pull vertical", "Core", "Bicep", "Tricep",
  "Plyometria",
  "Spine mobility", "Shoulder mobility", "Elbow mobility", "Wrist mobility",
  "Hip mobility", "Knee mobility", "Ankle mobility",
];
/** „↔” — jednostronne (na stronę), „⇄” — naprzemienne (łącznie, parzyste; 20.11.2026). */
export const znakStron = (c) => (c.naprzemienne ? "  ⇄" : c.jednostronne ? "  ↔" : "");
/** Ćwiczenie w kategorii — głównej albo dodatkowej. */
export const wKategorii = (c, k) => c.kategoria === k || (c.kategorieDodatkowe ?? []).includes(k);

export let cwiczenia = [];
/**
 * Ćwiczenia po id. Po imporcie bibliotek filmów baza ma kilka tysięcy
 * pozycji, a wiersz planu pyta o swoje ćwiczenie kilka razy przy każdym
 * rysowaniu — `find` po całej liście byłoby tu odczuwalne na iPadzie.
 */
let cwiczeniaPoId = new Map();
export const cwiczenie = (id) => (id ? cwiczeniaPoId.get(id) : undefined);
/**
 * Ćwiczenie tylko do innego planu (27.10.2026) — nie na liście wyboru. Trener:
 * „wpisuję ćwiczenie do planu, który tworzę, ale nie dodaje się ono do bazy
 * ćwiczeń”. W planie, dla którego powstało, i w tym, w którym już stoi
 * (np. następny cykl), lista je pokazuje.
 */
export const zInnegoPlanu = (c) => !!c.jednorazowe && c.planId !== obraz?.zapisany.id
  && !obraz?.zapisany.plan.sloty.some((s) => s.cwiczenieId === c.id);
export const dopisekWlasnego = (c) => (c.jednorazowe ? "  · tylko w tym planie" : c.wlasne ? "  · własne" : "");
/** Nowe albo poprawione własne ćwiczenie trenera (17.10.2026) — do listy na miejscu starego. */
export function dolaczCwiczenie(c) {
  cwiczenia = [...cwiczenia.filter((x) => x.id !== c.id), c]
    .sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));
  cwiczeniaPoId = new Map(cwiczenia.map((x) => [x.id, x]));
}

/** Cała lista naraz — przy starcie konsoli. */
export function ustawCwiczenia(lista) { cwiczenia = lista; }
export function ustawCwiczeniaPoId(mapa) { cwiczeniaPoId = mapa; }
