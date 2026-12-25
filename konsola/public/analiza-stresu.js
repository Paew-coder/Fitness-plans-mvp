/**
 * Skąd bierze się stres cyklu i gdzie skacze — listy pod wykresem.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { el, liczba, procentZnak } from "./wspolne.js";

/**
 * Więcej z liczenia stresu (23.11.2026). Trener: „czy możemy jakieś sensowne
 * dane jeszcze wyciągnąć z naszego systemu liczenia stresu? może jakieś
 * poszczególne o ćwiczeniach?”, potem „zrób punkty 1, 2 i 3”. Liczby —
 * `silnik/src/analiza-stresu.ts` i `konsola/profil-klienta.ts`.
 */
/** 1. Które ćwiczenia „robią” stres cyklu — pasek udziału, centralny / obwodowy. */
export function rysujStresCwiczen(kontener, lista, { ile = Infinity } = {}) {
  kontener.replaceChildren();
  if (!lista?.length) {
    kontener.append(el("p", "wskazowka", "W planie nie ma jeszcze ćwiczeń ze stresem."));
    return;
  }
  kontener.append(el("p", "opis-bloku",
    "Udział ćwiczenia w stresie całkowitym tygodni roboczych; pod spodem, ile z jego stresu to centralny (układ nerwowy), a ile obwodowy (mięśnie)."));
  const maks = lista[0].udzial || 1;
  for (const c of lista.slice(0, ile)) {
    const w = el("div", "wiersz-stresu-cwiczenia");
    const pasek = el("span", "pasek-udzialu");
    const wypelnienie = el("span", "wypelnienie-udzialu");
    wypelnienie.style.width = `${Math.round((c.udzial / maks) * 100)}%`;
    pasek.append(wypelnienie);
    const suma = c.centralny + c.obwodowy || 1;
    w.append(el("span", "nazwa-1rm", c.nazwa), el("strong", "udzial-stresu", `${liczba(c.udzial * 100, 0)}%`), pasek,
      el("span", "zrodlo-1rm", `${NAZWY_WZORCA[c.part] ?? c.part} · centralny ${liczba(c.centralny / suma * 100, 0)}% · obwodowy ${liczba(c.obwodowy / suma * 100, 0)}%`));
    kontener.append(w);
  }
  if (lista.length > ile) kontener.append(el("p", "wskazowka", `… i ${lista.length - ile} więcej — całość w profilu klienta, w Analizie.`));
}
const NAZWY_WZORCA = { s: "przysiad", d: "martwy ciąg", b: "wyciskanie", r: "wiosłowanie", c: "core" };

// Panel „Stres zaplanowany a zrobiony” zdjęty z Analizy (23.11.2026, trener:
// „tę zakładkę możemy usunąć”). Stres zrobiony liczy się dalej — do kolumny
// „Zrobione” w skokach obciążenia.

/** 3. Skoki obciążenia — plan i (gdzie klient trenował) zrobione. */
export function rysujSkoki(kontener, skoki) {
  kontener.replaceChildren();
  if (!skoki?.length) return;
  kontener.append(el("p", "opis-bloku",
    "Stres tygodnia względem poprzedniego i względem średniej z 3 poprzednich. ⚠ — wzrost o ponad 20% albo ponad 1,3× średniej "
      + "(jak stosunek obciążenia ostrego do przewlekłego: sygnał do spojrzenia, nie norma)."));
  const tabela = el("table", "tabela-skokow");
  const glowa = el("tr");
  for (const n of ["", "Plan", "zmiana", "do śr. 3 tyg.", "Zrobione", "zmiana"]) glowa.append(el("th", "", n));
  tabela.append(glowa);
  const komorki = (s) => s ? [
    el("td", "liczba", liczba(s.stres, 1)),
    el("td", `liczba ${s.skok && s.zmiana > 0.2 ? "skok" : ""}`, s.zmiana == null ? "—" : procentZnak(s.zmiana)),
    el("td", `liczba ${s.skok && s.doSredniej > 1.3 ? "skok" : ""}`, s.doSredniej == null ? "—" : `${liczba(s.doSredniej, 2)}×`),
  ] : [el("td", "liczba pusta", "—"), el("td", "liczba pusta", ""), el("td", "liczba pusta", "")];
  for (const t of skoki) {
    const w = el("tr", t.plan.skok || t.zrobiony?.skok ? "wiersz-skoku" : "");
    w.append(el("td", "", `${t.plan.skok || t.zrobiony?.skok ? "⚠ " : ""}T${t.tydzien}`), ...komorki(t.plan));
    const z = komorki(t.zrobiony);
    w.append(z[0], z[1]);
    tabela.append(w);
  }
  const zawijka = el("div", "przewijana-tabela");
  zawijka.append(tabela);
  kontener.append(zawijka);
}
