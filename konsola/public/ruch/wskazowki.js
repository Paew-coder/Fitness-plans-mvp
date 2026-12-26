/**
 * Wskazówki do przysiadu — WERSJA TESTOWA (26.12.2026).
 *
 * Trener: „na przykładzie samego przysiadu spróbować dodać automatyczne
 * instrukcje (…) które będą powodowały lepsze jego wykonanie i optymalniejsze
 * ustawienie środka ciężkości”. I o tym, co poprawia najczęściej:
 * „najczęstsze błędy to cofanie kolan, odrywanie pięt, koślawienie kolan
 * i zwiększanie pochylenia tułowia podczas wstawania z przysiadu”.
 * Te cztery rzeczy sprawdza ten moduł — i środek ciężkości nad stopą,
 * na który wpływają.
 *
 * Same reguły na punktach z analizy — bez AI. Każda mierzy jedną rzecz
 * w każdym powtórzeniu i porównuje z progiem z `PROGI`. Opis reguł, źródła
 * i pytania do trenera: `docs/09-wskazowki-przysiad.md`.
 *
 * Zasady:
 * - punkt słabo widoczny (poniżej `PROG_WIDOCZNOSCI`) nie bierze udziału; gdy
 *   przez to nie da się czegoś policzyć, wynik mówi, czego brakuje,
 * - liczy się to, co trwa kilka klatek z rzędu, a nie jedna klatka,
 * - samo duże pochylenie tułowia to NIE błąd (zależy od budowy i ruchomości
 *   stawu skokowego) — liczy się, czy ROŚNIE w trakcie wstawania,
 * - bez oceny ryzyka urazu, bez rad o ciężarach i seriach.
 *
 * Czysty moduł: bez DOM, działa w przeglądarce i w testach Node.
 */
import { punktyWUkladzie, ujecieNagrania } from "./geometria.js";
import { PASMO_SRODSTOPIA } from "./miary-srodka.js";
import { fpsZKlatek, wygladzTrajektorie } from "./srodek.js";
import { PROG_WIDOCZNOSCI, rozwiazywacz } from "./szkielet.js";

/**
 * Wszystkie progi w jednym miejscu — do strojenia przez trenera.
 * `zrodlo`: „badania” (kierunek i rząd wielkości z publikacji), „praktyka”
 * (zasada trenerska opisana w literaturze, liczba nasza), „nasz” (przyjęty
 * przez nas). Adresy publikacji: `docs/09-wskazowki-przysiad.md`.
 */
export const PROGI = {
  /* ── fazy wstawania ── */
  // Start wstawania: ostatnia klatka, w której biodro jest jeszcze najwyżej o tyle nad dołem (pauza w dole się nie liczy).
  poczatekWstawania: { wartosc: 0.03, jednostka: "drogi biodra", zrodlo: "nasz", skad: "odcięcie drżenia i pauzy w dole" },
  // Kolana: od startu do tej części drogi biodra w górę („gdy zaczynasz wstawać z pozycji dolnej”).
  oknoKolan: { wartosc: 1 / 3, jednostka: "drogi biodra", zrodlo: "nasz", skad: "przykład trenera" },
  // Tułów: od startu do tej części drogi — dalej i tak się prostuje.
  oknoTulowia: { wartosc: 2 / 3, jednostka: "drogi biodra", zrodlo: "nasz", skad: "obejmuje najtrudniejsze miejsce wstawania" },

  /* ── 1. cofanie kolan ── */
  // Kolana MUSZĄ wrócić — błędem jest dopiero to, że cofają się dużo na samym początku.
  kolanoWTyl: { wartosc: 12, jednostka: "% stopy", zrodlo: "nasz", skad: "ok. 3 cm przy stopie 27 cm; samo w sobie zwykłe przy dużym ciężarze, dlatego potrzebny też warunek niżej" },
  // …i są wtedy o tyle bardziej z tyłu niż w zejściu na tej samej wysokości bioder (nie wracają tą samą drogą)…
  kolanoNizWZejsciu: { wartosc: 8, jednostka: "% stopy", zrodlo: "nasz", skad: "ok. 2 cm — ponad drżenie punktów" },
  // Gdy w tym samym powtórzeniu rośnie pochylenie tułowia, wystarczy mniej: to dwa pomiary jednego błędu, a z geometrii
  // cofnięcie kolan o kilka % stopy wymusza kilkanaście stopni pochylenia, żeby środek ciężkości został nad stopą.
  kolanoNizWZejsciuZTulowiem: { wartosc: 4, jednostka: "% stopy", zrodlo: "nasz", skad: "ok. 1 cm; policzone na sylwetce" },

  /* ── 2. pięty ── */
  // Punkt pięty z modelu „podjeżdża”, gdy goleń się pochyla: na czterech prawdziwych filmach z boku, ze stopą płasko
  // na podłodze, pokazywał bliżej kamery 9–21% stopy. Dlatego sama pięta musi pokazać dużo więcej…
  pietaWGore: { wartosc: 30, jednostka: "% stopy", zrodlo: "praktyka",
    skad: "zasada „cała stopa na podłodze” — Myer i in. 2014; liczba nasza, z czterech filmów ze stopą płasko" },
  // …albo trochę mniej, gdy razem z nią idzie w górę kostka (przy stopie płasko prawie stoi).
  pietaZKostka: { wartosc: 25, jednostka: "% stopy", zrodlo: "praktyka", skad: "jak wyżej" },
  kostkaWGore: { wartosc: 12, jednostka: "% stopy", zrodlo: "praktyka", skad: "przy stopie płasko kostka pokazywała zwykle 0–7%" },

  /* ── 3. koślawienie kolan (z przodu) ── */
  // Rozstaw kolan do rozstawu stawów skokowych w dolnej połowie wstawania…
  kolanaDoStop: { wartosc: 0.8, jednostka: "rozstawu stóp", zrodlo: "praktyka",
    skad: "zasada „kolana nad palcami” — Myer i in. 2014; liczba nasza (Foley i in. 2017: w zejściu ze sztangą średnio 0,71 u trenujących, więc samo 0,8 to za mało)" },
  // …albo jedno kolano o tyle do środka od swojej kostki (drugie zostaje na miejscu)…
  kolanoJednoStronnie: { wartosc: 0.15, jednostka: "rozstawu stóp", zrodlo: "nasz", skad: "ok. 5–6 cm przy stopach na szerokość barków" },
  // …i w obu wypadkach o tyle węziej niż w zejściu na tej samej wysokości bioder.
  kolanaNizWZejsciu: { wartosc: 0.1, jednostka: "rozstawu stóp", zrodlo: "nasz", skad: "odróżnia schodzenie kolan do środka od stałego ustawienia" },
  // Tak wąsko — wskazówka także bez różnicy z zejściem.
  kolanaBardzoWasko: { wartosc: 0.65, jednostka: "rozstawu stóp", zrodlo: "nasz", skad: "poniżej średniej 0,71 trenujących (Foley i in. 2017)" },

  /* ── 4. pochylenie tułowia rośnie przy wstawaniu ── */
  tulowWiecej: { wartosc: 6, jednostka: "°", zrodlo: "badania",
    skad: "Larsen i in. 2021: przy ciężarze na 3 powtórzenia pochylenie rosło średnio o 3,3° na początku wstawania i o 7,8° do najwolniejszego miejsca" },
  // …i o tyle więcej niż w zejściu na tej samej wysokości bioder. Bez tego głęboki przysiad dawałby fałszywy
  // alarm: biodra są najdalej z tyłu, gdy udo mija poziom, więc tułów trochę się tam pochyla w obie strony.
  tulowWiecejNizWZejsciu: { wartosc: 4, jednostka: "°", zrodlo: "nasz", skad: "ponad drżenie punktów; odróżnia błąd wstawania od budowy ciała" },
  // Od tylu — wskazówka także wtedy, gdy zejście wyglądało tak samo: trener mówi o pochyleniu większym niż w dole.
  tulowWyraznie: { wartosc: 10, jednostka: "°", zrodlo: "nasz", skad: "ponad średnie 7,8° z ciężkich serii (Larsen i in. 2021)" },
  // …ale tylko, gdy tułów naprawdę się kładzie. Kto w dole siedzi prawie pionowo, pochyla się w połowie drogi w obie strony
  // i wciąż jest blisko pionu (prawdziwy film, osoba trzyma się ławki: w dole 7°, najwięcej 21°).
  tulowPolozony: { wartosc: 40, jednostka: "° od pionu", zrodlo: "nasz", skad: "poniżej tego tułów jest wciąż bliżej pionu niż skłonu" },

  /* ── środek ciężkości ── */
  // O tyle poza pasmem śródstopia (pasmo z panelu „Środek ciężkości”, domyślnie 40–60%).
  srodekPozaPasmem: { wartosc: 10, jednostka: "% stopy", zrodlo: "nasz",
    skad: "na czterech filmach spokojnego przysiadu z boku środek wychodził na chwilę do 8% poza pasmo — to jeszcze błąd punktów" },
  // …i o tyle dalej niż na początku tego samego powtórzenia (stały błąd punktów to nie ruch).
  srodekPrzesuniecie: { wartosc: 5, jednostka: "% stopy", zrodlo: "nasz", skad: "stały błąd punktów to nie ruch" },
  // Środek ciężkości przed palcami albo za piętą przez tyle czasu: tak się nie da ustać — ktoś siedzi, podpiera się albo punkt jest błędny.
  pozaStopaS: { wartosc: 0.5, jednostka: "s", zrodlo: "nasz", skad: "fizyka: bez podparcia środek musi być nad stopą" },

  /* ── jakość danych ── */
  minFps: { wartosc: 12, jednostka: "kl./s", zrodlo: "nasz", skad: "przy mniejszej liczbie na początek wstawania zostają 2–3 klatki" },
  minKlatekOkna: { wartosc: 4, jednostka: "klatki", zrodlo: "nasz", skad: "żeby zmianę odróżnić od jednej złej klatki" },
  utrzymanieS: { wartosc: 0.1, jednostka: "s", zrodlo: "nasz", skad: "tyle musi trwać przekroczenie progu (co najmniej 2 klatki; pięty i środek ciężkości dwa razy dłużej)" },
  // Drżenie punktów: zmiana musi być większa niż tyle odchyleń drżenia w tym powtórzeniu.
  krotnoscSzumu: { wartosc: 3, jednostka: "× drżenie", zrodlo: "nasz", skad: "reguła trzech odchyleń" },
  // „Wyraźnie” — tyle razy powyżej progu; poniżej „lekko”.
  wyraznie: { wartosc: 1.65, jednostka: "× próg", zrodlo: "nasz", skad: "dla tułowia ok. 10° — ponad to, co średnio widać przy ciężkiej serii" },
  najwyzejWskazowek: { wartosc: 3, jednostka: "", zrodlo: "nasz", skad: "więcej naraz trudno wykonać" },
};

/**
 * Waga skutku (większa = wyżej na liście), mnożona przez część powtórzeń,
 * w których to widać. Kolejność do potwierdzenia przez trenera.
 */
export const WAGI = { "kolana-w-tyl": 5, "tulow": 5, "piety": 5, "kolana-do-srodka": 5, "srodek": 3 };

/** Co jest sprawdzane — stała kolejność na ekranie. */
export const SPRAWDZENIA = [
  { id: "kolana-w-tyl", nazwa: "Cofanie kolan" },
  { id: "piety", nazwa: "Odrywanie pięt" },
  { id: "kolana-do-srodka", nazwa: "Koślawienie kolan" },
  { id: "tulow", nazwa: "Pochylenie tułowia przy wstawaniu" },
  { id: "srodek", nazwa: "Środek ciężkości nad stopą" },
];

/** Skąd próg — krótko, na ekran. */
export const OPIS_ZRODLA = {
  badania: "kierunek z badań, próg wstępny",
  praktyka: "zasada trenerska z literatury, próg nasz",
  nasz: "próg nasz, wstępny",
};

const Z_BOKU = "tego nie widać z przodu — nagraj film dokładnie z boku";
const Z_PRZODU = "tego nie widać z boku — nagraj film z przodu";

/* ── drobne narzędzia ───────────────────────────────────────────── */

const mediana = (w) => {
  const s = w.filter((v) => v !== null && v !== undefined && Number.isFinite(v)).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const l = (v, m = 0) => Number(v).toFixed(m).replace(".", ",").replace(/^-(0(,0+)?)$/, "$1");
const zakres = (od, doK) => Array.from({ length: Math.max(0, doK - od + 1) }, (_, k) => od + k);
const roznica = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a - b);

/** Największa wartość, która trwa `n` klatek z rzędu, i środkowa klatka tego miejsca. */
export function utrzymane(f, od, doK, n) {
  let naj = null;
  for (let i = od; i + n - 1 <= doK; i++) {
    const okno = zakres(i, i + n - 1).map(f);
    if (okno.some((v) => v === null || v === undefined)) continue;
    const min = Math.min(...okno);
    if (naj === null || min > naj.wartosc) naj = { wartosc: min, klatka: i + Math.floor((n - 1) / 2) };
  }
  return naj;
}

/** Drżenie: odchylenie surowych pomiarów od wygładzonych (odporne na pojedyncze skoki). */
function drzenie(surowe, gladkie, od, doK) {
  return 1.4826 * (mediana(zakres(od, doK).map((i) => { const r = roznica(surowe(i), gladkie(i)); return r === null ? null : Math.abs(r); })) ?? 0);
}

/** „w 3 z 5 powtórzeń (1, 2, 5)”, „tylko w powtórzeniu 2 (z 5)”, „w jedynym powtórzeniu”. */
export function opisPowtorzen(numery, wszystkich) {
  if (wszystkich === 1) return "w jedynym powtórzeniu";
  if (numery.length === wszystkich) return `w każdym z ${wszystkich} powtórzeń`;
  if (numery.length === 1) return `tylko w powtórzeniu ${numery[0]} (z ${wszystkich})`;
  return `w ${numery.length} z ${wszystkich} powtórzeń (${numery.join(", ")})`;
}

/**
 * Pojedyncze skoki punktu (model na klatkę–dwie „przeskakuje” na coś innego)
 * → `null`; wygładzanie rozlałoby taki skok na sąsiednie klatki. Filtr
 * Hampela: odległość od mediany siedmiu klatek większa niż cztery odchylenia.
 */
export function bezSkokow(w) {
  return w.map((v, i) => {
    if (v === null) return null;
    const okno = w.slice(Math.max(0, i - 3), i + 4);
    const m = mediana(okno);
    const mad = 1.4826 * mediana(okno.map((q) => (q === null ? null : Math.abs(q - m))));
    return Math.abs(v - m) > 4 * mad + 3 ? null : v;
  });
}

/** Tory punktów: surowe i wygładzone; `null` tam, gdzie punktu nie widać. `tor("left_knee").gx(i)`. */
function toryPunktow(sesja, fps) {
  const wymiary = { szerokosc: sesja.wideo.szerokosc, wysokosc: sesja.wideo.wysokosc };
  const klatki = sesja.klatki.map((k) => {
    const p = punktyWUkladzie(k, wymiary, "2d");
    return p && rozwiazywacz(p);
  });
  return (id) => {
    const q = klatki.map((p) => { const w = p?.(id); return w && w.v >= PROG_WIDOCZNOSCI ? w : null; });
    const [x, y] = [q.map((w) => w?.x ?? null), q.map((w) => w?.y ?? null)];
    const [gx, gy] = [x, y].map((w) => wygladzTrajektorie(bezSkokow(w), fps));
    return { x: (i) => x[i], y: (i) => y[i], gx: (i) => gx[i], gy: (i) => gy[i] };
  };
}

/**
 * Dół, góra i początek wstawania z wygładzonego toru biodra (oś Y obrazu
 * w dół). `doCzesci(c)` — pierwsza klatka, w której biodro przeszło w górę
 * część `c` drogi. `null`, gdy biodra nie widać.
 *
 * Granice powtórzenia z tabeli pochodzą ze zgięcia kolana, a ono z przodu
 * jest niedokładne (widać je dopiero głęboko w przysiadzie) — dlatego
 * początek i koniec rozszerzają się do klatki, w której biodro jest już na
 * górze: najwyżej o sekundę i nie dalej niż do sąsiedniego powtórzenia.
 */
function fazy(y, p, { P, fps, powtorzenia, sesja }) {
  const klatki = zakres(p.poczatek, p.koniec);
  if (klatki.some((i) => y(i) === null)) return null;
  const dol = klatki.reduce((a, i) => (y(i) > y(a) ? i : a), p.poczatek);
  const n = powtorzenia.indexOf(p);
  const doGory = (od, krok, granica) => {
    let naj = od;
    for (let i = od + krok; (i - granica) * krok <= 0 && Math.abs(i - od) <= fps; i += krok) {
      if (y(i) === null || y(i) > y(naj) + 0.05 * (y(dol) - y(naj))) break;
      if (y(i) < y(naj)) naj = i;
    }
    return naj;
  };
  const poczatek = doGory(p.poczatek, -1, powtorzenia[n - 1]?.koniec ?? 0);
  const koniec = doGory(p.koniec, 1, powtorzenia[n + 1]?.poczatek ?? sesja.klatki.length - 1);
  const droga = y(dol) - Math.min(...zakres(dol, koniec).map(y));
  if (!(droga > 0)) return null;
  const wzniesienie = (i) => (y(dol) - y(i)) / droga;
  // Film zaczyna się w trakcie zejścia — nie ma z czym porównać wstawania.
  if (wzniesienie(poczatek) < P.oknoTulowia) return null;
  const doCzesci = (c) => zakres(dol, koniec).find((i) => wzniesienie(i) >= c) ?? koniec;
  const start = zakres(dol, doCzesci(P.oknoKolan)).filter((i) => wzniesienie(i) <= P.poczatekWstawania).pop() ?? dol;
  // Klatka zejścia, w której biodro było na tej samej wysokości co w klatce wstawania `i`.
  const wZejsciu = (i) => zakres(poczatek, dol).filter((j) => wzniesienie(j) >= wzniesienie(i)).pop() ?? poczatek;
  return { poczatek, dol, koniec, start, wzniesienie, doCzesci, wZejsciu };
}

/* ── główna funkcja ─────────────────────────────────────────────── */

/**
 * Wskazówki do przysiadu.
 *
 * @param {object} d
 * @param d.sesja        sesja analizy (klatki z 33 punktami)
 * @param d.strona       "L" / "P" — strona z pola „Strona ciała”
 * @param d.powtorzenia  z tabeli powtórzeń: `[{ numer, poczatek, koniec }]`
 * @param d.srodek       wynik `srodekSesji` albo `null` (nie wybrano płci)
 * @param d.pasmo        pasmo śródstopia `[od, do]` w % stopy
 * @param d.ujecie       "bok" / "przod" / "skos"; bez niego — z nagrania
 * @param d.progi        nadpisane progi: `{ kolanoWTyl: 20 }`
 *
 * Zwraca `{ stan, powod, wskazowki, sprawdzenia, ujecie }`:
 * - `stan`: "wskazowki" | "stabilnie" | "brak-danych" (wtedy `powod`),
 * - `wskazowki` — najwyżej trzy, od najważniejszej:
 *   `{ id, tekst, dlaczego, srodek, pomiar, widac, wiersze: [{ numer, tekst, klatka, naFilmie }],
 *      powtorzenia, klatka, pewnosc, zrodlo }`,
 * - `sprawdzenia` — każda pozycja z `SPRAWDZENIA` ze stanem „wskazowka” /
 *   „ok” / „nie” (nie do sprawdzenia na tym filmie) i zdaniem, co zmierzono
 *   albo czego brakuje.
 */
export function wskazowkiPrzysiadu({ sesja, strona, powtorzenia, srodek = null, pasmo = PASMO_SRODSTOPIA, ujecie = null, progi = {} }) {
  const P = { ...Object.fromEntries(Object.entries(PROGI).map(([k, p]) => [k, p.wartosc])), ...progi };
  const wynik = { stan: "brak-danych", powod: null, wskazowki: [], ujecie: null,
    sprawdzenia: SPRAWDZENIA.map((s) => ({ ...s, stan: "nie", tekst: "" })) };
  const zapisz = (id, stan, tekst) => { Object.assign(wynik.sprawdzenia.find((s) => s.id === id), { stan, tekst }); };
  const bezDanych = (powod) => { wynik.powod = powod; return wynik; };

  if (!sesja?.klatki?.length) return bezDanych("Brak analizy.");
  wynik.ujecie = ujecie ?? ujecieNagrania(sesja.klatki, sesja.wideo);
  const fps = fpsZKlatek(sesja.klatki);
  if (!powtorzenia?.length) return bezDanych("Nie widać pełnego powtórzenia. Nagraj ruch od stania, przez dół, z powrotem do stania."
    + (wynik.ujecie === "bok" ? "" : " Gdy film nie jest z boku, a „Kąty” są ustawione na 2D, przełącz je na 3D — zgięcie kolan widać wtedy pewniej."));
  if (fps < P.minFps) {
    return bezDanych(`Za mało klatek: ${l(fps)} na sekundę, a potrzeba co najmniej ${P.minFps}. W polu „Klatki” wybierz każdą klatkę filmu i policz jeszcze raz.`);
  }
  if (wynik.ujecie !== "bok" && wynik.ujecie !== "przod") {
    return bezDanych("Film nagrany pod skosem — ustawienie kolan, tułowia i środka ciężkości wychodzi wtedy przekłamane. "
      + "Ustaw kamerę dokładnie z boku (cofanie kolan, pięty, tułów, środek ciężkości) albo dokładnie z przodu (koślawienie kolan).");
  }

  const k = { sesja, strona, powtorzenia, srodek, pasmo, P, fps, zapisz, tor: toryPunktow(sesja, fps),
    n: Math.max(2, Math.round(P.utrzymanieS * fps)) };
  const wskazowki = wynik.ujecie === "bok" ? zBoku(k) : zPrzodu(k);
  const waga = (w) => WAGI[w.id] * (0.5 + 0.5 * (w.powtorzenia.length / powtorzenia.length));
  wynik.wskazowki = wskazowki.sort((a, b) => waga(b) - waga(a)).slice(0, P.najwyzejWskazowek);
  wynik.stan = wskazowki.length ? "wskazowki" : wynik.sprawdzenia.some((s) => s.stan === "ok") ? "stabilnie" : "brak-danych";
  if (wynik.stan === "brak-danych") wynik.powod = "Na tym filmie nie dało się sprawdzić żadnej rzeczy — powody niżej.";
  return wynik;
}

/**
 * Wskazówka z powtórzeń, w których próg przekroczony. `wiersze`:
 * `[{ numer, klatka, tekst, ileRazy, naFilmie }]`, `ileRazy` — zmierzone / próg,
 * `naFilmie` — krótkie hasło i miejsce na ciele na obraz: `{ tekst, zaznacz }`.
 */
function zloz(k, d, wiersze) {
  const naj = wiersze.reduce((a, b) => (b.ileRazy > a.ileRazy ? b : a));
  const numery = wiersze.map((w) => w.numer);
  const wszystkie = k.powtorzenia.map((p) => p.numer);
  // Pojawia się dopiero w drugiej części serii i trzyma do końca — warto wiedzieć (zmęczenie, rozluźnienie).
  const dopieroPod = wszystkie.length >= 3 && numery[0] > wszystkie[Math.ceil(wszystkie.length / 2) - 1]
    && numery.join() === wszystkie.slice(-numery.length).join();
  k.zapisz(d.id, "wskazowka", opisPowtorzen(numery, wszystkie.length));
  return {
    ...d, klatka: naj.klatka, powtorzenia: numery,
    widac: opisPowtorzen(numery, wszystkie.length) + (dopieroPod ? ", dopiero pod koniec serii" : ""),
    pewnosc: mediana(wiersze.map((w) => w.ileRazy)) >= k.P.wyraznie ? "wyraźnie" : "lekko — sprawdź na filmie",
    wiersze: wiersze.map(({ numer, tekst, klatka, naFilmie }) => ({ numer, tekst, klatka, naFilmie })),
  };
}

/** Dopisek, gdy części powtórzeń nie dało się zmierzyć. */
const zIlu = (zmierzonych, wszystkich) => (zmierzonych < wszystkich ? ` Zmierzone w ${zmierzonych} z ${wszystkich} powtórzeń.` : "");

/* ── ujęcie z boku ──────────────────────────────────────────────── */

function zBoku(k) {
  const { sesja, strona, powtorzenia, P, fps, zapisz, tor, n } = k;
  const s = strona === "P" ? "right" : "left";
  const [biodro, kolano, bark, kostka, pieta, palce] = ["hip", "knee", "shoulder", "ankle", "heel", "foot_index"].map((c) => tor(`${s}_${c}`));
  const klatki = zakres(0, sesja.klatki.length - 1);
  zapisz("kolana-do-srodka", "nie", Z_PRZODU);

  // Stopa: długość i kierunek z całego nagrania — jedna miara do wszystkich procentów.
  const dl = klatki.map((i) => roznica(palce.x(i), pieta.x(i)));
  const stopa = Math.abs(mediana(dl) ?? 0);
  const kierunek = Math.sign(mediana(dl) ?? 0);
  const golen = mediana(klatki.map((i) => (kolano.x(i) === null || kostka.x(i) === null ? null
    : Math.hypot(kolano.x(i) - kostka.x(i), kolano.y(i) - kostka.y(i)))));
  const saStopy = kierunek !== 0 && golen > 0 && stopa >= 0.4 * golen && dl.filter((v) => v !== null).length >= 0.7 * dl.length;
  k.stopaCala = (i) => dl[i] !== null && dl[i] * kierunek >= 0.6 * stopa;
  const BEZ_STOP = "stopy słabo widoczne — nagraj tak, żeby pięta i palce były cały czas w kadrze i nic ich nie zasłaniało";

  const reps = powtorzenia.map((p) => ({ p, f: fazy(biodro.gy, p, k) })).filter((r) => r.f);
  if (!reps.length) {
    const powod = `biodro po stronie ${strona === "P" ? "prawej" : "lewej"} słabo widoczne — w polu „Strona ciała” wybierz stronę bliżej kamery albo nagraj tak, żeby nic nie zasłaniało bioder`;
    for (const id of ["kolana-w-tyl", "piety", "tulow", "srodek"]) zapisz(id, "nie", powod);
    return [];
  }

  // Pochylenie tułowia od pionu, + = w stronę palców; bez stóp — sama wielkość.
  const pochylenie = (g) => (i) => {
    const [bx, by, hx, hy] = g ? [bark.gx(i), bark.gy(i), biodro.gx(i), biodro.gy(i)] : [bark.x(i), bark.y(i), biodro.x(i), biodro.y(i)];
    if (bx === null || hx === null) return null;
    return (Math.atan2(kierunek ? (bx - hx) * kierunek : Math.abs(bx - hx), hy - by) * 180) / Math.PI;
  };
  // Kolano względem środka stopy w % jej długości, + = w stronę palców — lekki ruch kamery się znosi.
  const polozenieKolana = (g) => (i) => {
    const [kx, px, fx] = g ? [kolano.gx(i), pieta.gx(i), palce.gx(i)] : [kolano.x(i), pieta.x(i), palce.x(i)];
    return !saStopy || kx === null || px === null || fx === null ? null : ((kx - (px + fx) / 2) * kierunek / stopa) * 100;
  };
  const [tulow, kol] = [pochylenie(true), polozenieKolana(true)];

  const wstawanie = reps.map(({ p, f }) => {
    const [doKolan, doTulowia] = [f.doCzesci(P.oknoKolan), f.doCzesci(P.oknoTulowia)];
    const w = { p, f, zaMalo: doKolan - f.start + 1 < P.minKlatekOkna };
    if (w.zaMalo) return w;
    w.tulowDol = tulow(f.start);
    w.tulow = utrzymane((i) => roznica(tulow(i), w.tulowDol), f.start, doTulowia, n);
    const drzTulowia = P.krotnoscSzumu * drzenie(pochylenie(false), tulow, f.poczatek, f.koniec);
    const drzKolana = P.krotnoscSzumu * drzenie(polozenieKolana(false), kol, f.poczatek, f.koniec);
    w.progTulowia = Math.max(P.tulowWiecej, drzTulowia);
    w.kolano = utrzymane((i) => roznica(kol(f.start), kol(i)), f.start, doKolan, n);
    w.progKolana = Math.max(P.kolanoWTyl, drzKolana);
    w.nizWZejsciu = w.tulow && roznica(tulow(w.tulow.klatka), tulow(f.wZejsciu(w.tulow.klatka)));
    w.tulowZle = !!w.tulow && w.tulow.wartosc >= w.progTulowia && ((w.tulow.wartosc >= P.tulowWyraznie && w.tulowDol + w.tulow.wartosc >= P.tulowPolozony)
      || w.nizWZejsciu >= Math.max(P.tulowWiecejNizWZejsciu, drzTulowia));
    // Zejście tą samą drogą: raczej nawyk ruchu niż utrata pozycji przy wstawaniu.
    w.jakWZejsciu = w.tulowZle && w.nizWZejsciu !== null && w.nizWZejsciu < P.tulowWiecejNizWZejsciu;
    w.kolanoZejscie = w.kolano && roznica(kol(f.wZejsciu(w.kolano.klatka)), kol(w.kolano.klatka));
    w.kolanaZle = !!w.kolano && w.kolano.wartosc >= w.progKolana
      && (w.jakWZejsciu || w.kolanoZejscie >= (w.tulowZle ? P.kolanoNizWZejsciuZTulowiem : Math.max(P.kolanoNizWZejsciu, drzKolana)));
    return w;
  });
  const wskazowki = [];
  const zaMalo = wstawanie.every((w) => w.zaMalo);
  const ZA_MALO = "początek wstawania trwa za krótko na tyle klatek — nagraj w 60 klatkach na sekundę albo licz każdą klatkę filmu";
  const opisKolana = (w) => `kolano cofnęło się o ${l(w.kolano.wartosc)}% długości stopy`
    + (w.kolanoZejscie >= P.kolanoNizWZejsciuZTulowiem ? ` (o ${l(w.kolanoZejscie)}% bardziej z tyłu niż w zejściu na tej wysokości)` : "");
  const opisTulowia = (w) => `tułów pochylił się jeszcze o ${l(w.tulow.wartosc)}° (w dole ${l(w.tulowDol)}°)${w.jakWZejsciu ? ", w zejściu tak samo" : ""}`;
  const nawyk = (lista) => (lista.length && lista.every((w) => w.jakWZejsciu)
    ? " W zejściu ruch wygląda tak samo, więc to raczej nawyk niż utrata pozycji przy wstawaniu." : "");
  const razy = (w) => Math.max(w.kolanaZle ? w.kolano.wartosc / w.progKolana : 0, w.tulowZle ? w.tulow.wartosc / w.progTulowia : 0);
  const wiersz = (w) => ({ numer: w.p.numer, klatka: w.kolanaZle ? w.kolano.klatka : w.tulow.klatka, ileRazy: razy(w),
    tekst: [w.kolanaZle ? opisKolana(w) : null, w.tulowZle ? opisTulowia(w) : null].filter(Boolean).join(", "),
    naFilmie: { tekst: !w.kolanaZle ? "Unoś klatkę razem z biodrami" : w.tulowZle ? "Nie cofaj kolan, klatka w górę" : "Nie cofaj kolan",
      zaznacz: [...(w.kolanaZle ? [`${s}_knee`] : []), ...(w.tulowZle ? [[`${s}_hip`, `${s}_shoulder`]] : [])] } });
  const progKolan = `kolano ${P.kolanoWTyl}% długości stopy w tył i ${P.kolanoNizWZejsciu}% dalej niż w zejściu na tej samej wysokości bioder`
    + ` (${P.kolanoNizWZejsciuZTulowiem}%, gdy pochyla się też tułów)`;
  const progTulowia = `tułów ${P.tulowWiecej}° bardziej pochylony niż w dole i ${P.tulowWiecejNizWZejsciu}° bardziej niż w zejściu na tej samej wysokości bioder, a od ${P.tulowWyraznie}° także bez różnicy, gdy tułów jest pochylony o co najmniej ${P.tulowPolozony}°`;

  /*
   * 1 i 4: cofanie kolan i rosnące pochylenie tułowia. Gdy choć raz widać je
   * w tym samym powtórzeniu, to jeden błąd — jedna wskazówka na wszystkie
   * powtórzenia, o tym, co przeważa. Inaczej każde osobno.
   */
  const zKolanem = wstawanie.filter((w) => w.kolanaZle);
  const zTulowiem = wstawanie.filter((w) => w.tulowZle);
  const razem = zKolanem.filter((w) => w.tulowZle);
  const suma = wstawanie.filter((w) => w.kolanaZle || w.tulowZle);
  const kolanaPrzewazaja = razem.length > 0 && zKolanem.length >= suma.length / 2;

  if (zKolanem.length && (razem.length === 0 || kolanaPrzewazaja)) {
    wskazowki.push(zloz(k, {
      id: "kolana-w-tyl", zrodlo: razem.length ? "badania" : "nasz",
      tekst: razem.length
        ? "Zaczynając wstawać, nie cofaj kolan — odepchnij podłogę całą stopą i unoś klatkę razem z biodrami."
        : "Zaczynając wstawać, nie cofaj kolan — zostaw je nad stopami i odepchnij podłogę całą stopą.",
      dlaczego: razem.length
        ? "Gdy kolana od razu się cofają, biodra uciekają w tył, a tułów musi się bardziej pochylić, żeby utrzymać równowagę — więcej pracy przechodzi z kolan na biodra i plecy." + nawyk(zTulowiem)
        : "Gdy kolana od razu się cofają, biodra uciekają w tył i więcej pracy przechodzi z kolan na biodra."
          + (zKolanem.every((w) => w.tulow) ? " Tułów nie pochylił się przy tym ponad próg." : ""),
      srodek: przesuniecieSrodka(k, razem.length ? suma : zKolanem),
      pomiar: `Od najniższego punktu do ⅓ drogi w górę${razem.length ? " (tułów do ⅔)" : ""}. Próg: ${progKolan}${razem.length ? `; ${progTulowia}` : ""}.`,
    }, (razem.length ? suma : zKolanem).map(wiersz)));
  }
  if (zTulowiem.length && (razem.length === 0 || !kolanaPrzewazaja)) {
    wskazowki.push(zloz(k, {
      id: "tulow", zrodlo: "badania",
      tekst: "Wstając, unoś klatkę i biodra w tym samym tempie — nie pochylaj się bardziej niż w dole.",
      dlaczego: "Biodra idą w górę szybciej niż barki, więc tułów zamiast się prostować, pochyla się jeszcze bardziej. Samo pochylenie w dole nie jest błędem — zależy od budowy ciała." + nawyk(zTulowiem),
      srodek: przesuniecieSrodka(k, razem.length ? suma : zTulowiem),
      pomiar: `Od najniższego punktu do ⅔ drogi w górę. Próg: ${progTulowia}${razem.length ? `; do ⅓ drogi ${progKolan}` : ""}.`,
    }, (razem.length ? suma : zTulowiem).map(wiersz)));
  }
  // Stan rzeczy, której nie opisuje własna karta: razem z drugą, w porządku albo nie do sprawdzenia.
  const wKtorych = (lista) => opisPowtorzen(lista.map((w) => w.p.numer), powtorzenia.length);
  const najwiecej = (lista, pole) => Math.max(0, ...lista.map((w) => w[pole].wartosc));
  const zmKolan = wstawanie.filter((w) => w.kolano);
  const zmTulowia = wstawanie.filter((w) => w.tulow);
  if (zKolanem.length) zapisz("kolana-w-tyl", "wskazowka", wKtorych(zKolanem) + (razem.length ? ", razem z pochylaniem tułowia" : ""));
  else if (zmKolan.length) {
    const naj = najwiecej(zmKolan, "kolano");
    zapisz("kolana-w-tyl", "ok", (naj < 1 ? "na początku wstawania zostają w miejscu" : `na początku wstawania najwyżej ${l(naj)}% długości stopy`
      + (naj >= P.kolanoWTyl ? ", ale prawie tak samo jak w zejściu na tej samej wysokości" : "")) + `.${zIlu(zmKolan.length, powtorzenia.length)}`);
  } else zapisz("kolana-w-tyl", "nie", !saStopy ? BEZ_STOP : zaMalo ? ZA_MALO : "kolano słabo widoczne na początku wstawania");
  if (zTulowiem.length) zapisz("tulow", "wskazowka", wKtorych(zTulowiem) + (razem.length ? ", razem z cofaniem kolan" : ""));
  else if (zmTulowia.length) {
    const naj = najwiecej(zmTulowia, "tulow");
    zapisz("tulow", "ok", (naj < P.tulowWiecejNizWZejsciu ? "nie pochyla się bardziej niż w dole" : `najwyżej ${l(naj)}° więcej niż w dole`
      + (naj >= P.tulowWiecej ? ", ale prawie tak samo jak w zejściu na tej samej wysokości" : "")) + `.${zIlu(zmTulowia.length, powtorzenia.length)}`);
  } else zapisz("tulow", "nie", zaMalo ? ZA_MALO : "bark albo biodro słabo widoczne przy wstawaniu");

  /* 2. Pięty. */
  // Pięta i kostka względem palców, w % stopy ponad to, co w staniu przed powtórzeniem.
  const wGore = !saStopy ? [] : reps.map(({ p, f }) => {
    const stanie = zakres(Math.max(0, f.poczatek - Math.round(0.3 * fps)), Math.min(f.dol, f.poczatek + Math.round(0.1 * fps)));
    const wzrost = (t) => {
      const [g, sur] = [(i) => roznica(palce.gy(i), t.gy(i)), (i) => roznica(palce.y(i), t.y(i))];
      const baza = mediana(stanie.map(g));
      return { v: (i) => { const r = roznica(g(i), baza); return r === null || baza === null ? null : (r / stopa) * 100; },
        drz: (P.krotnoscSzumu * drzenie(sur, g, f.poczatek, f.koniec) / stopa) * 100 };
    };
    const [pi, ko] = [wzrost(pieta), wzrost(kostka)];
    // 1 = próg: sama pięta wysoko albo pięta razem z kostką.
    const razyProg = (i) => (pi.v(i) === null ? null : Math.max(pi.v(i) / Math.max(P.pietaWGore, pi.drz),
      ko.v(i) === null ? 0 : Math.min(pi.v(i) / Math.max(P.pietaZKostka, pi.drz), ko.v(i) / Math.max(P.kostkaWGore, ko.drz))));
    const u = utrzymane(razyProg, f.poczatek, f.koniec, 2 * n);
    return u && { p, u, ile: pi.v(u.klatka) };
  }).filter(Boolean);
  const piety = wGore.filter((w) => w.u.wartosc >= 1);
  if (piety.length) {
    wskazowki.push(zloz(k, {
      id: "piety", zrodlo: "praktyka",
      tekst: "Trzymaj całą stopę na podłodze — pięta zostaje dociśnięta przez cały ruch.",
      dlaczego: "Gdy pięta się odrywa, stoisz tylko na przodzie stopy: podparcie robi się krótsze i trudniej utrzymać środek ciężkości nad śródstopiem.",
      srodek: przesuniecieSrodka(k, reps.filter((r) => piety.some((w) => w.p === r.p)), true),
      pomiar: `Wysokość pięty względem palców w porównaniu ze staniem. Próg: ${P.pietaWGore}% długości stopy albo ${P.pietaZKostka}%, gdy unosi się też kostka (o ${P.kostkaWGore}%). Przy stopie płasko punkt pięty i tak pokazuje w dole do ok. 20%.`,
    }, piety.map((w) => ({ numer: w.p.numer, klatka: w.u.klatka, ileRazy: w.u.wartosc,
      tekst: `pięta wyżej o ${l(w.ile)}% długości stopy`,
      naFilmie: { tekst: "Pięty na podłodze", zaznacz: [`${s}_heel`] } }))));
  } else if (wGore.length) {
    zapisz("piety", "ok", `nie widać wyraźnego oderwania (mniejszego niż ok. 4–5 cm ten pomiar nie pokaże).${zIlu(wGore.length, powtorzenia.length)}`);
  } else zapisz("piety", "nie", BEZ_STOP);

  /* Środek ciężkości — skutek; osobna wskazówka tylko tam, gdzie nie ma żadnej z powyższych. */
  if (saStopy) wskazowki.push(...srodekCiezkosci(k, reps, new Set(wskazowki.flatMap((w) => w.powtorzenia))));
  else zapisz("srodek", "nie", BEZ_STOP);
  return wskazowki;
}

/* ── środek ciężkości ───────────────────────────────────────────── */

/** Seria środka ciężkości do wskazówek: układ z ciężarem, a bez obciążenia — samo ciało. */
function seriaSrodka(k) {
  // Stopa na obrazie dużo krótsza niż zwykle (odwrócona, oderwana) — procent stopy traci sens.
  const zeStopa = (w) => (i) => (k.stopaCala(i) ? w.wzgledemGladkie[i] ?? null : null);
  const w = k.srodek?.wyniki;
  // Sztanga na filmie, ale bez kilogramów albo masy ciała — środek samego ciała nie mówi, jak stoi cały układ.
  if (!w || (w.sztanga && !w.uklad)) return null;
  return w.uklad ? { v: zeStopa(w.uklad), nazwa: "środek ciężkości ciała z obciążeniem" }
    : { v: zeStopa(w.cialo), nazwa: "środek ciężkości ciała" };
}

/** Środek poza stopą na dłużej — tak się nie da ustać, więc podparcie albo błędne punkty. */
function pozaStopa(k, s, f) {
  const dlugo = Math.max(3, Math.round(k.P.pozaStopaS * k.fps));
  return Math.max(...[(i) => roznica(s.v(i), 100), (i) => roznica(0, s.v(i))].map((d) => utrzymane(d, f.poczatek, f.koniec, dlugo)?.wartosc ?? -1)) > 0;
}

/**
 * Zmierzony związek błędu ze środkiem ciężkości w tych samych powtórzeniach:
 * przesunięcie od dołu do ⅓ drogi w górę (kolana, tułów) albo od stania do
 * dołu (pięty). `null`, gdy środka nie ma albo jest niepewny.
 */
function przesuniecieSrodka(k, reps, odStania = false) {
  const s = seriaSrodka(k);
  const m = s && mediana(reps.filter(({ f }) => !pozaStopa(k, s, f)).map(({ p, f }) => (odStania ? roznica(s.v(f.dol), s.v(f.poczatek))
    : roznica(s.v(f.doCzesci(k.P.oknoKolan)), s.v(f.start)))));
  if (m === null) return null;
  const kiedy = odStania ? "od stania do dołu" : "na początku wstawania";
  return Math.abs(m) >= k.P.srodekPrzesuniecie
    ? `W tych powtórzeniach ${s.nazwa} przesunął się ${kiedy} o ${l(Math.abs(m))}% długości stopy w stronę ${m > 0 ? "palców" : "pięt"}.`
    : `W tych powtórzeniach ${s.nazwa} został ${kiedy} prawie w miejscu (zmiana ${l(Math.abs(m))}% długości stopy)${odStania ? "." : " — to częste, bo pochylenie tułowia wyrównuje cofnięcie bioder. Nie znaczy, że błędu nie ma."}`;
}

function srodekCiezkosci(k, reps, opisane) {
  const { P, pasmo, srodek, zapisz, powtorzenia, n } = k;
  if (!srodek) {
    zapisz("srodek", "nie", "wybierz płeć osoby w panelu „Środek ciężkości”, wtedy też się policzy");
    return [];
  }
  const s = seriaSrodka(k);
  if (!s) {
    zapisz("srodek", "nie", "na filmie jest sztanga — wpisz jej ciężar i masę ciała w panelu „Środek ciężkości”");
    return [];
  }
  let podparty = false;
  const zm = reps.map(({ p, f }) => {
    const znane = zakres(f.poczatek, f.koniec).filter((i) => s.v(i) !== null);
    if (znane.length < 0.7 * (f.koniec - f.poczatek + 1)) return null;
    if (pozaStopa(k, s, f)) {
      podparty = true;
      return null;
    }
    const wart = znane.map(s.v);
    return { p, f, start: mediana(wart.slice(0, Math.max(3, n))), min: Math.min(...wart), max: Math.max(...wart),
      palce: utrzymane((i) => roznica(s.v(i), pasmo[1]), f.poczatek, f.koniec, 2 * n),
      piety: utrzymane((i) => roznica(pasmo[0], s.v(i)), f.poczatek, f.koniec, 2 * n) };
  }).filter(Boolean);
  if (!zm.length) {
    zapisz("srodek", "nie", podparty ? "wychodzi poza stopę na dłużej — tak się nie da ustać bez podparcia (krzesło, skrzynia) albo punkty są błędne"
      : "niepewny w większości klatek (zasłonięte ręce, nogi albo sztanga)");
    return [];
  }
  const kierunki = ["palce", "piety"].map((strona) => ({ strona, zle: zm.filter((w) => {
    const poza = w[strona]?.wartosc ?? -Infinity;
    const przesuniecie = strona === "palce" ? pasmo[1] + poza - w.start : w.start - (pasmo[0] - poza);
    return poza >= P.srodekPozaPasmem && przesuniecie >= P.srodekPrzesuniecie;
  }) })).sort((a, b) => b.zle.length - a.zle.length);
  const { strona, zle } = kierunki[0];
  const zakresTekst = `${l(Math.min(...zm.map((w) => w.min)))}–${l(Math.max(...zm.map((w) => w.max)))}% stopy (pięta 0%, palce 100%)`;
  if (!zle.length) {
    zapisz("srodek", "ok", `nie ucieka poza śródstopie bardziej niż o błąd pomiaru: ${zakresTekst}.${zIlu(zm.length, powtorzenia.length)}`);
    return [];
  }
  const palce = strona === "palce";
  const gdzie = (w) => (palce ? pasmo[1] + w.palce.wartosc : pasmo[0] - w.piety.wartosc);
  const bezPrzyczyny = zle.filter((w) => !opisane.has(w.p.numer));
  zapisz("srodek", "wskazowka", `${opisPowtorzen(zle.map((w) => w.p.numer), powtorzenia.length)} ucieka w stronę ${palce ? "palców" : "pięt"} (${zakresTekst})`
    + (bezPrzyczyny.length ? "" : " — razem z błędem opisanym wyżej"));
  if (!bezPrzyczyny.length) return [];
  return [zloz(k, {
    id: "srodek", zrodlo: "nasz", srodek: null,
    tekst: palce ? "Trzymaj ciężar nad środkiem stopy — nie daj się przeciągnąć na palce."
      : "Trzymaj ciężar nad środkiem stopy — dociskaj podłogę także przodem stopy.",
    dlaczego: palce ? "Środek ciężkości wychodzi przed śródstopie i ciągnie cały ruch do przodu."
      : "Środek ciężkości cofa się za śródstopie i zaczyna brakować podparcia z tyłu.",
    pomiar: `Liczony ${s.nazwa}. Próg: ${P.srodekPozaPasmem}% długości stopy poza pasmem śródstopia ${l(pasmo[0])}–${l(pasmo[1])}% (pięta 0%, palce 100%).`,
  }, zle.map((w) => {
    const { klatka, wartosc } = w[strona];
    const faza = Math.abs(klatka - w.f.dol) <= n ? "w dole" : klatka < w.f.dol ? "w zejściu" : "przy wstawaniu";
    return { numer: w.p.numer, klatka, ileRazy: wartosc / P.srodekPozaPasmem,
      tekst: `${faza} na ${l(gdzie(w))}% stopy (na początku ruchu ${l(w.start)}%)`,
      naFilmie: { tekst: "Ciężar nad środek stopy", zaznacz: [] } };
  }))];
}

/* ── ujęcie z przodu (albo z tyłu) ──────────────────────────────── */

function zPrzodu(k) {
  const { powtorzenia, P, zapisz, tor, n } = k;
  for (const id of ["kolana-w-tyl", "piety", "tulow", "srodek"]) zapisz(id, "nie", Z_BOKU);
  const biodro = tor("srodek_bioder");
  const [kl, kp, sl, sp] = ["left_knee", "right_knee", "left_ankle", "right_ankle"].map(tor);
  // Rozstaw kolan do rozstawu stawów skokowych, ze znakiem: kolana skrzyżowane dałyby wartość ujemną.
  const rozstaw = (g) => (i) => {
    const [a, b, c, d] = [kl, kp, sl, sp].map((q) => (g ? q.gx(i) : q.x(i)));
    return a === null || b === null || c === null || d === null || Math.abs(c - d) < 5 ? null : (a - b) / (c - d);
  };
  // O ile kolano jest do środka od swojej kostki, w częściach rozstawu stóp (+ = do środka).
  const doSrodka = (kol, kos) => (i) => {
    const [a, b, c, d] = [kol.gx(i), kos.gx(i), sl.gx(i), sp.gx(i)];
    return a === null || b === null || c === null || d === null || Math.abs(c - d) < 5 ? null : ((b - a) / (c - d)) * (kos === sl ? 1 : -1);
  };
  const boki = [{ nazwa: "lewe", v: doSrodka(kl, sl) }, { nazwa: "prawe", v: doSrodka(kp, sp) }];
  const zm = powtorzenia.map((p) => ({ p, f: fazy(biodro.gy, p, k) })).filter((r) => r.f).map(({ p, f }) => {
    // Tylko dolna połowa drogi: w staniu kolana i tak są bliżej siebie niż szeroko ustawione stopy.
    const wDole = zakres(f.poczatek, f.koniec).filter((i) => f.wzniesienie(i) <= 0.5);
    if (wDole.length < P.minKlatekOkna) return null;
    const s = rozstaw(true);
    const drz = P.krotnoscSzumu * drzenie(rozstaw(false), s, f.poczatek, f.koniec);
    const wezej = (i) => (i <= f.dol ? 0 : roznica(s(f.wZejsciu(i)), s(i)) ?? 0);
    // 1 = próg: bardzo wąsko albo (wąsko lub jedno kolano wyraźnie do środka) i węziej niż w zejściu.
    const razyProg = (i) => (s(i) === null ? null : Math.max((1 - s(i)) / Math.max(1 - P.kolanaBardzoWasko, drz),
      Math.min(wezej(i) / Math.max(P.kolanaNizWZejsciu, drz),
        Math.max((1 - s(i)) / Math.max(1 - P.kolanaDoStop, drz), ...boki.map((b) => (b.v(i) ?? 0) / Math.max(P.kolanoJednoStronnie, drz))))));
    const u = utrzymane(razyProg, wDole[0], wDole[wDole.length - 1], n);
    const najwezej = utrzymane((i) => roznica(1, s(i)), wDole[0], wDole[wDole.length - 1], n);
    if (!u || !najwezej) return null;
    // Jedno kolano: jego ruch do środka względem zejścia jest co najmniej trzy razy większy niż drugiego.
    const ruch = boki.map((b) => ({ nazwa: b.nazwa, o: roznica(b.v(u.klatka), b.v(f.wZejsciu(u.klatka))) ?? 0 })).sort((a, b) => b.o - a.o);
    const jedno = u.klatka > f.dol && ruch[0].o >= P.kolanaNizWZejsciu && ruch[0].o >= 3 * Math.abs(ruch[1].o) ? ruch[0].nazwa : null;
    return { p, f, u, najwezej: 1 - najwezej.wartosc, rozstaw: s(u.klatka), wezej: wezej(u.klatka), jedno };
  }).filter(Boolean);
  if (!zm.length) {
    zapisz("kolana-do-srodka", "nie", "kolana albo stopy słabo widoczne — nagraj całą sylwetkę od przodu, razem ze stopami");
    return [];
  }
  const zle = zm.filter((w) => w.u.wartosc >= 1);
  if (!zle.length) {
    const naj = Math.min(...zm.map((w) => w.najwezej));
    zapisz("kolana-do-srodka", "ok", `${naj < P.kolanaDoStop ? "kolana są wąsko, ale podobnie w zejściu i przy wstawaniu — obejrzyj na filmie" : "kolana nie schodzą wyraźnie do środka"} (najwęziej ${l(naj, 2)} rozstawu stóp).${zIlu(zm.length, powtorzenia.length)}`);
    return [];
  }
  return [zloz(k, {
    id: "kolana-do-srodka", zrodlo: "praktyka", srodek: null,
    tekst: "Prowadź kolana nad palcami stóp — wstając, rozpychaj podłogę na boki.",
    dlaczego: "Kolana schodzą bliżej siebie niż stopy, więc udo i podudzie nie pracują w jednej linii ze stopą.",
    pomiar: `Rozstaw kolan do rozstawu stawów skokowych w dolnej połowie ruchu (1 = kolana nad stopami). Próg: poniżej ${l(P.kolanaDoStop, 2)} albo jedno kolano o ${l(P.kolanoJednoStronnie, 2)} do środka od kostki, i do tego o ${l(P.kolanaNizWZejsciu, 2)} węziej niż w zejściu na tej samej wysokości bioder; poniżej ${l(P.kolanaBardzoWasko, 2)} — zawsze.`,
  }, zle.map((w) => ({ numer: w.p.numer, klatka: w.u.klatka, ileRazy: w.u.wartosc,
    tekst: `${Math.abs(w.u.klatka - w.f.dol) <= n ? "w dole" : w.u.klatka < w.f.dol ? "w zejściu" : "przy wstawaniu"} rozstaw kolan ${l(w.rozstaw, 2)} rozstawu stóp`
      + (w.wezej >= P.kolanaNizWZejsciu ? ` (o ${l(w.wezej, 2)} węziej niż w zejściu na tej wysokości)` : "")
      + (w.jedno ? `, do środka schodzi kolano ${w.jedno}` : ""),
    naFilmie: { tekst: "Kolana nad palce stóp", zaznacz: w.jedno ? [w.jedno === "lewe" ? "left_knee" : "right_knee"] : ["left_knee", "right_knee"] } })))];
}
