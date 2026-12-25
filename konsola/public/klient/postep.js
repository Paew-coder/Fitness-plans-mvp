/**
 * Historia przez wszystkie cykle na ekranie „Twój postęp”. Resztę ekranu —
 * razem z zapisem wagi — rysuje `rysujPostep` w `app.js`. Przycisk do niego
 * jest na razie schowany: `POSTEP_WIDOCZNY` w `oddech-bieg.js`.
 */

import { czytaj, el, liczba } from "./pomocnicze.js";
import { TOKEN } from "./stan.js";

export const KLUCZ_HISTORII = `historia-${TOKEN}`;
let historia = null;           // wszystkie cykle — dociągana przy otwarciu postępu

/**
 * Historia przez wszystkie cykle.
 *
 * Pobierana osobno i tylko przy otwarciu ekranu postępu: widok treningu wraca
 * z serwera przy każdym dotknięciu oceny, a historii nie ma po co przeliczać
 * dwadzieścia razy w trakcie jednego treningu. Zapisujemy ją lokalnie, więc
 * przy następnym wejściu widać ją od razu, także bez zasięgu.
 */
export async function wczytajHistorie() {
  const zapamietana = czytaj(KLUCZ_HISTORII);
  if (zapamietana && !historia) {
    try { historia = JSON.parse(zapamietana); } catch { /* uszkodzone — pobierzemy */ }
  }
  try {
    const odp = await fetch(`/api/klient/${TOKEN}/historia`);
    if (odp.ok) {
      historia = await odp.json();
      try { localStorage.setItem(KLUCZ_HISTORII, JSON.stringify(historia)); } catch { /* pełna pamięć */ }
    }
  } catch { /* brak sieci — zostaje zapamiętana */ }
}

/** `100 → 112,5 → 125` */
function ciagLiczb(wartosci) {
  return wartosci.map((w) => liczba(w)).join(" → ");
}

export function rysujHistorie(kontener) {
  if (!historia || historia.razem.cykli < 2) return;

  const blok = el("div", "cwiczenie");
  blok.append(el("div", "modul-tytul", "Przez wszystkie cykle"));

  const miesiace = historia.razem.dniWspolpracy === null
    ? null : Math.round(historia.razem.dniWspolpracy / 30);
  const czesci = [`${historia.razem.cykli} cykle`];
  if (miesiace) czesci.push(`${miesiace} ${miesiace === 1 ? "miesiąc" : "miesięcy"}`);
  if (historia.razem.zaplanowanych > 0) {
    czesci.push(`${historia.razem.ukonczonych} z ${historia.razem.zaplanowanych} treningów`);
  }
  blok.append(el("div", "modul-poziom", czesci.join(" · ")));

  if (historia.cwiczenia.length === 0) {
    blok.append(el("p", "brama",
      "Gdy to samo ćwiczenie wróci w kolejnym cyklu, zobaczysz tu, jak zmienił się ciężar."));
  }
  for (const c of historia.cwiczenia) {
    const w = el("div", "modul-blok");
    w.append(el("span", "nazwa", c.nazwa));
    const zmiana = c.zmianaProc === null ? ""
      : `  (${c.zmianaProc > 0 ? "+" : ""}${String(c.zmianaProc).replace(".", ",")}%)`;
    w.append(el("span", "tresc", `${ciagLiczb(c.punkty.map((p) => p.oneRM))} kg${zmiana}`));
    blok.append(w);
  }
  blok.append(el("p", "brama", "Szacowany ciężar maksymalny na wejściu w każdy cykl."));
  kontener.append(blok);
}
