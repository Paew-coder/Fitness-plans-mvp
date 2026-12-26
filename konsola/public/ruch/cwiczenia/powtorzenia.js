/**
 * Powtórzenia ćwiczeń innych niż przysiad (26.12.2026): martwy ciąg, RDL,
 * wykroki, wyciskanie nad głowę. Przysiad ma swoje liczenie w `przebieg.js`
 * i ono się nie zmienia (badanie trenera).
 *
 * Dlaczego osobno: przysiad zaczyna się i kończy na górze, a jego progi
 * (percentyle całego nagrania) zakładają, że film to głównie serie. Martwy
 * ciąg zaczyna się od dołu, film bywa z długim staniem przed serią, a koniec
 * bywa na górze. Tu szuka się kolejnych dołków i szczytów sygnału, które różnią
 * się o co najmniej `prog` („zygzak”) — bez progów z całego nagrania.
 *
 * Umowa: sygnał podaje się tak, żeby środek powtórzenia był WYSOKO:
 * RDL — zgięcie biodra (stanie nisko, skłon wysoko), martwy ciąg — wyprost
 * biodra (ziemia nisko, góra wysoko), wyciskanie — wysokość dłoni.
 *
 * Czysty moduł: bez DOM, działa w przeglądarce i w testach Node.
 */
import { wygladz, wypelnijLuki } from "../przebieg.js";

/** Odstęp klatek w ms (mediana) — filmy mają od 15 do 120 kl./s, więc okna liczymy w czasie. */
export function odstepKlatek(czasy) {
  const o = czasy.slice(1).map((t, i) => t - czasy[i]).filter((d) => d > 0).sort((a, b) => a - b);
  return o.length ? o[Math.floor(o.length / 2)] : 1000 / 30;
}

/** Mediana krocząca — pojedyncze skoki punktu (1–2 klatki) znikają, zbocza zostają. */
function mediana(wartosci, okno) {
  const pol = Math.floor(okno / 2);
  return wartosci.map((v, i) => {
    if (v === null) return null;
    const w = wartosci.slice(Math.max(0, i - pol), i + pol + 1).filter((x) => x !== null).sort((a, b) => a - b);
    return w[Math.floor((w.length - 1) / 2)] / 2 + w[Math.ceil((w.length - 1) / 2)] / 2;
  });
}

/** Sygnał do liczenia: luki do 0,3 s wypełnione, skoki usunięte, wygładzenie ok. 0,15 s. */
export function przygotujSygnal(wartosci, czasy) {
  const dt = odstepKlatek(czasy);
  const nieparzyste = (ms, naj) => Math.max(naj, 2 * Math.round(ms / dt / 2) + 1);
  return wygladz(mediana(wypelnijLuki(wartosci, Math.max(3, Math.round(300 / dt))), nieparzyste(130, 3)), nieparzyste(150, 3));
}

/**
 * Kolejne dołki i szczyty, na przemian, każdy oddalony od sąsiada o co najmniej
 * `prog`. Początek i koniec nagrania też mogą być dołkiem albo szczytem —
 * film bywa ucięty w pozycji startowej albo na górze.
 */
export function zygzak(sygnal, prog) {
  const punkty = [];
  let min = -1, maks = -1, kierunek = 0;
  for (let i = 0; i < sygnal.length; i++) {
    const v = sygnal[i];
    if (v === null) continue;
    if (min < 0 || v < sygnal[min]) min = i;
    if (maks < 0 || v > sygnal[maks]) maks = i;
    if (kierunek >= 0 && sygnal[maks] - v >= prog) {
      // Zeszło o próg od szczytu; gdy to pierwszy ruch w nagraniu, szczyt jest jego początkiem.
      punkty.push({ i: maks, rodzaj: "szczyt" });
      kierunek = -1;
      min = i;
    } else if (kierunek <= 0 && v - sygnal[min] >= prog) {
      punkty.push({ i: min, rodzaj: "dolek" });
      kierunek = 1;
      maks = i;
    }
  }
  if (kierunek > 0) punkty.push({ i: maks, rodzaj: "szczyt" });
  if (kierunek < 0) punkty.push({ i: min, rodzaj: "dolek" });
  return punkty;
}

/**
 * Gdzie ruch się zaczyna albo kończy: od `od` w stronę `krok` (−1 / +1), aż
 * sygnał jest blisko poziomu `cel` (różnica najwyżej `blisko`) i prawie się
 * nie zmienia. Sam poziom nie wystarcza (15% zakresu to jeszcze kilkanaście
 * stopni ruchu), samo zatrzymanie też nie — ciężkie powtórzenie potrafi
 * stanąć w połowie. `granica` — klatka, której nie przekraczamy.
 */
function doZatrzymania(sygnal, czasy, od, krok, { cel, blisko, predkosc, granica }) {
  let i = od;
  while (i !== granica) {
    const n = i + krok;
    if (sygnal[n] === null || sygnal[n] === undefined) break;
    const naS = Math.abs(sygnal[n] - sygnal[i]) / (Math.abs(czasy[n] - czasy[i]) / 1000 || 1);
    const zblizaSie = Math.abs(sygnal[n] - cel) < Math.abs(sygnal[i] - cel);
    if (Math.abs(sygnal[i] - cel) <= blisko && (naS < predkosc || !zblizaSie)) break;
    i = n;
  }
  return i;
}

/**
 * Cykle dołek → szczyt → dołek.
 *
 * `prog` — najmniejsza zmiana sygnału, która jest ruchem (mniejsze poprawki
 * ustawienia się nie liczą); `bezPowrotu` — czy liczyć ostatnie podniesienie,
 * po którym film się kończy (martwy ciąg na maksa: koniec nagrania na górze);
 * `blisko` — jaka część zakresu powtórzenia to jeszcze „pozycja krańcowa”.
 *
 * Zwraca `[{ poczatek, srodekOd, szczyt, srodekDo, koniec, pelne }]` —
 * początek i koniec ruchu, przedział postoju w środku i klatka skrajna.
 * Cykl mniejszy niż połowa typowego w tym nagraniu odpada (np. próbne
 * oderwanie, zejście do połowy).
 */
export function cykle(sygnal, czasy, { prog, bezPowrotu = false, blisko = 0.15 }) {
  const punkty = zygzak(sygnal, prog);
  const kandydaci = [];
  for (let n = 1; n < punkty.length; n++) {
    if (punkty[n].rodzaj !== "szczyt") continue;
    const przed = punkty[n - 1].i;
    const szczyt = punkty[n].i;
    const po = punkty[n + 1]?.i ?? null;
    if (po === null && !bezPowrotu) continue;
    kandydaci.push({ przed, szczyt, po, zakres: sygnal[szczyt] - sygnal[przed] });
  }
  const zakresy = kandydaci.map((k) => k.zakres).sort((a, b) => a - b);
  const typowy = zakresy[Math.floor(zakresy.length / 2)] ?? 0;

  return kandydaci.filter((k) => k.zakres >= typowy / 2).map(({ przed, szczyt, po, zakres }) => {
    const predkosc = 0.12 * zakres;
    const polowa = (od, doK, krok, poziom) => {
      let i = od;
      while (i !== doK && (sygnal[i] === null || sygnal[i] > poziom)) i += krok;
      return i;
    };
    const srodkowy = sygnal[przed] + zakres / 2;
    const wGore = polowa(szczyt, przed, -1, srodkowy);
    const poczatek = doZatrzymania(sygnal, czasy, wGore, -1,
      { cel: sygnal[przed], blisko: blisko * zakres, predkosc, granica: przed });
    const srodekOd = doZatrzymania(sygnal, czasy, wGore, 1,
      { cel: sygnal[szczyt], blisko: 0.1 * zakres, predkosc, granica: szczyt });
    if (po === null) {
      return { poczatek, srodekOd, szczyt, srodekDo: null, koniec: sygnal.length - 1, pelne: false };
    }
    const zakresPo = sygnal[szczyt] - sygnal[po];
    const wDol = polowa(szczyt, po, 1, sygnal[po] + zakresPo / 2);
    const srodekDo = doZatrzymania(sygnal, czasy, wDol, -1,
      { cel: sygnal[szczyt], blisko: 0.1 * zakresPo, predkosc: 0.12 * zakresPo, granica: szczyt });
    const koniec = doZatrzymania(sygnal, czasy, wDol, 1,
      { cel: sygnal[po], blisko: blisko * zakresPo, predkosc: 0.12 * zakresPo, granica: po });
    return { poczatek, srodekOd, szczyt, srodekDo, koniec, pelne: true };
  });
}
