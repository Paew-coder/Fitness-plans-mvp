/**
 * Tabela powtórzeń ćwiczeń z zadeklarowanymi miarami (26.12.2026) — wszystko
 * z `profil.tabela` (`cwiczenia/miary.js`), bez warunków na konkretne
 * ćwiczenie. Tabelę przysiadu rysuje dalej `app.js`.
 *
 * Układ jak przy przysiadzie: wiersz z numerem i czasami, pod nim po wierszu na
 * chwilę powtórzenia (te same kolumny jedna pod drugą) i zdanie z miarami
 * całego ruchu.
 */
import { KOLUMNA_SRODKA, miaryProfilu, NAZWA_NOGI, wartoscMiary } from "./cwiczenia/miary.js";

const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};
const sekundy = (s) => `${s.toFixed(2).replace(".", ",")} s`;

/**
 * @param {object} d — `tabela` i `opis` (elementy), `profil`, `powtorzenia`,
 *   `zeSrodkiem` (czy pokazać kolumnę środka ciężkości), `doKlatki(i)`,
 *   `wstep` (strona i układ kątów), `uwagi` (z liczenia powtórzeń).
 */
export function rysujTabeleMiar({ tabela, opis, profil, powtorzenia, zeSrodkiem, doKlatki, wstep, uwagi = [] }) {
  const t = profil.tabela;
  const miary = Object.fromEntries(miaryProfilu(profil).map((m) => [m.klucz, m]));
  const kolumny = [...t.kolumny, ...(t.srodek && zeSrodkiem ? [KOLUMNA_SRODKA] : [])];
  const naglowek = el("tr");
  for (const k of [{ nazwa: "" }, ...kolumny]) {
    const th = el("th", "liczba", k.nazwa);
    if (k.opis) th.title = k.opis;
    naglowek.append(th);
  }
  const naCalaSzerokosc = (klasa, tekst) => {
    const w = el("tr", klasa);
    const td = el("td", "", tekst);
    td.colSpan = kolumny.length + 1;
    w.append(td);
    return w;
  };
  const klikalny = (w, klatka) => {
    if (klatka === null || klatka === undefined) return w;
    w.classList.add("klikalny");
    w.title = "Pokaż tę klatkę";
    w.addEventListener("click", () => doKlatki(klatka));
    return w;
  };

  const wiersze = powtorzenia.flatMap((r) => {
    const czasy = [["ruch", r.czas], ...t.czasy.map((c) => [c.nazwa, r.czasy[c.id]])].filter(([, s]) => s !== null && s !== undefined);
    const tytul = klikalny(naCalaSzerokosc("wiersz-powtorzenia", [`Powtórzenie ${r.numer}`,
      t.noga && r.noga ? `z przodu ${NAZWA_NOGI[r.noga]} noga` : null,
      ...czasy.map(([n, s]) => `${n} ${sekundy(s)}`)].filter(Boolean).join(" · ")), r.poczatek);
    const chwile = t.chwile.map((ch, n) => {
      const w = klikalny(el("tr", n < t.chwile.length - 1 ? "wiersz-chwili wiersz-maks" : "wiersz-chwili wiersz-dol"), r.klatki[ch.id]);
      w.append(el("td", "rodzaj-wiersza", ch.nazwa));
      for (const k of kolumny) w.append(el("td", "liczba", wartoscMiary(k, r.wartosci[`${ch.id}_${k.id}`])));
      return w;
    });
    const ruch = t.ruch.filter((m) => r.wartosci[m.id] !== null && r.wartosci[m.id] !== undefined)
      .map((m) => `${m.nazwa}: ${wartoscMiary(m, r.wartosci[m.id])}`);
    return [tytul, ...chwile,
      ...(ruch.length ? [naCalaSzerokosc("wiersz-opis-dolu", `${ruch.join(" · ")}.`)] : []),
      ...(r.uwaga ? [naCalaSzerokosc("wiersz-opis-dolu wiersz-uwagi", `Uwaga: ${r.uwaga}.`)] : [])];
  });
  if (!wiersze.length) {
    const w = naCalaSzerokosc("", t.puste);
    w.firstChild.className = "niepewny";
    wiersze.push(w);
  }
  tabela.replaceChildren(naglowek, ...wiersze);
  tabela.classList.add("z-miar"); // na telefonie nazwa chwili idzie nad liczby — `ruch.css`
  tabela.style.setProperty("--kolumn", kolumny.length);

  const punkty = Object.values(miary).filter((m, n, w) => m.opis && (m.chwila === null || w.findIndex((x) => x.id === m.id) === n)
    && (zeSrodkiem || m.id !== KOLUMNA_SRODKA.id));
  const slownik = el("details", "jak-liczone");
  const dl = el("dl", "opisy-katow");
  for (const m of punkty) {
    const kolumna = kolumny.find((k) => k.id === m.id);
    dl.append(el("dt", "", kolumna?.nazwa ?? m.nazwa), el("dd", "", m.opis));
  }
  slownik.append(el("summary", "", "Co oznaczają te liczby"), dl);
  opis.replaceChildren(...[wstep, ...uwagi, t.opis, t.ograniczenia].filter(Boolean).flatMap((x, n) => (n ? [" ", x] : [x])));
  // Słownik obok akapitu, nie w nim — lista opisów nie może stać w `<p>`.
  const poprzedni = opis.parentNode.querySelector(".slownik-miar");
  slownik.open = !!poprzedni?.open;   // zmiana strony czy ciężaru go nie zwija
  poprzedni?.remove();
  slownik.classList.add("slownik-miar");
  if (powtorzenia.length) opis.after(slownik);
}

/** Tabela przysiadu ma swój układ i nie ma słownika — ślady po miarach znikają przy zmianie ćwiczenia. */
export function usunSlownikMiar(tabela, opis) {
  if (tabela.classList.contains("z-miar")) {
    tabela.classList.remove("z-miar");
    tabela.removeAttribute("style");
  }
  opis.parentNode.querySelector(".slownik-miar")?.remove();
}
