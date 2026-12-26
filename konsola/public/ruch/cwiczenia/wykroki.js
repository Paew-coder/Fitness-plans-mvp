/**
 * Wykroki, zakroki, przysiad bułgarski i split squat (26.12.2026).
 *
 * Sygnał: mniejsze ze zgięć obu kolan. Na dole ugięte są oba, a przy samym
 * przestawianiu nogi tylko jedno — więc krok nie liczy się jako powtórzenie.
 * Przy przysiadzie bułgarskim tylna noga jest ugięta cały czas i ruch niesie
 * przednia.
 *
 * Przednia noga — z obrazu, osobno w każdym powtórzeniu: ta, której staw
 * skokowy jest dalej w stronę, w którą osoba jest zwrócona. Nie ta bliżej
 * kamery. Kąty w tabeli są z przedniej nogi, niezależnie od „Strony ciała”.
 */
import { cykle, przygotujSygnal } from "./powtorzenia.js";
import {
  drugaStrona, golenOdPionu, katWKlatce, kierunek, medianaLiczb, nadStopa, nagranie, punktWOkolicy, sekundy, stopaWZakresie, tulowZeZnakiem,
  widacPrzodTyl, wOkolicy,
} from "./pomiary.js";

const PROG_KOLANA_ST = 30;
/** Stopy bliżej siebie niż ta część długości nogi — nie widać, która jest z przodu. */
const MIN_ROZSTAW = 0.25;

function wykryj(sesja, katy) {
  const czasy = sesja.klatki.map((k) => k.t);
  // Bez progu widoczności: dalsza noga bywa słabo widoczna, a do liczenia wystarczy, że się zgina.
  const kolano = (s, i) => katy[i]?.[`kolano_${s}`]?.wartosc ?? null;
  const sygnal = katy.map((_, i) => {
    const [l, p] = [kolano("l", i), kolano("p", i)];
    return l === null || p === null ? null : Math.min(l, p);
  });
  return { powtorzenia: cykle(przygotujSygnal(sygnal, czasy), czasy, { prog: PROG_KOLANA_ST }), uwagi: [] };
}

/** Klatka z najniższym środkiem bioder w dolnej części powtórzenia. */
function najnizsza(n, p) {
  let naj = null;
  for (let i = p.srodekOd; i <= p.srodekDo; i++) {
    const b = n.surowy(i, "srodek_bioder");
    if (b && (naj === null || b.y > naj.y)) naj = { i, y: b.y };
  }
  return naj?.i ?? p.szczyt;
}

const dlugoscNogi = (n, i, s) => {
  const [b, k, a] = ["hip", "knee", "ankle"].map((r) => n.surowy(i, r, s));
  return b && k && a ? Math.hypot(b.x - k.x, b.y - k.y) + Math.hypot(k.x - a.x, k.y - a.y) : null;
};

/** Noga, która w tej klatce jest z przodu na obrazie; `null`, gdy stopy są blisko siebie. */
function zPrzoduWKlatce(n, i, przod) {
  const [l, p] = [n.surowy(i, "ankle", "L"), n.surowy(i, "ankle", "P")];
  const noga = Math.max(dlugoscNogi(n, i, "L") ?? 0, dlugoscNogi(n, i, "P") ?? 0);
  if (!l || !p || !noga || Math.abs(l.x - p.x) < MIN_ROZSTAW * noga) return null;
  return (l.x - p.x) * przod > 0 ? "L" : "P";
}

/**
 * „L” / „P” — noga z przodu w większości klatek powtórzenia; `null`, gdy tego
 * nie widać (np. film z przodu). Całe powtórzenie, nie sam dół: tam nogi się
 * zasłaniają i MediaPipe zamienia lewą z prawą (prawdziwy film, 26.12.2026).
 */
function przedniaNoga(n, p, przod) {
  if (!widacPrzodTyl(n)) return null;
  const glosy = { L: 0, P: 0 };
  let zDolu = false;
  for (let i = p.poczatek; i <= p.koniec; i++) {
    const noga = zPrzoduWKlatce(n, i, przod);
    if (!noga) continue;
    glosy[noga]++;
    if (i >= p.srodekOd && i <= p.srodekDo) zDolu = true;
  }
  return !zDolu || glosy.L === glosy.P ? null : glosy.L > glosy.P ? "L" : "P";
}

/**
 * To samo nagranie, w którym noga przednia i tylna są zawsze tymi z obrazu:
 * w klatkach z zamienionymi nogami punkty bierze się z drugiej strony.
 */
function bezZamian(n, noga, przod) {
  const strona = (i, s) => (s && noga && (zPrzoduWKlatce(n, i, przod) ?? noga) !== noga ? drugaStrona(s) : s);
  return { ...n, strona, punkt: (i, rdzen, s) => n.punkt(i, rdzen, strona(i, s)), surowy: (i, rdzen, s) => n.surowy(i, rdzen, strona(i, s)) };
}

function podsumowanie(sesja, katy, strona, powtorzenia) {
  const film = nagranie(sesja);
  return powtorzenia.map((p, nr) => {
    const przod = kierunek(film, p.poczatek, p.koniec);
    const noga = przedniaNoga(film, p, przod);
    const n = bezZamian(film, noga, przod);
    const s = noga ?? strona;
    const zBoku = widacPrzodTyl(n);
    const dol = najnizsza(n, p);
    // Przednia stopa stoi tylko w dolnej części ruchu — wcześniej jest w powietrzu.
    const stopa = zBoku && noga ? stopaWZakresie(n, p.srodekOd, p.srodekDo, s) : null;
    const nadPalcami = nadStopa(punktWOkolicy(n, dol, "knee", s), stopa);
    const [a, b] = [punktWOkolicy(n, dol, "ankle", s), punktWOkolicy(n, dol, "ankle", drugaStrona(s))];
    const kat = (grupa, str) => wOkolicy(n, dol, (k) => katWKlatce(katy, k, grupa, n.strona(k, str)));
    const tulow = kat("tulow");
    const wartosci = {
      dol_kolano: kat("kolano", s),
      dol_biodro: kat("biodro", s),
      dol_tulow: tulow !== null && zBoku && (wOkolicy(n, dol, (k) => tulowZeZnakiem(n, k, przod)) ?? 0) < 0 ? -tulow : tulow,
      dol_golen: zBoku ? wOkolicy(n, dol, (k) => golenOdPionu(n, k, s, przod)) : null,
      dol_kolanoTylne: noga ? kat("kolano", drugaStrona(s)) : null,
      kolanoPalce: nadPalcami === null ? null : nadPalcami - 100,
      dlugoscKroku: noga && a && b ? (Math.abs(a.x - b.x) / wOkolicy(n, dol, (k) => dlugoscNogi(n, k, s))) * 100 : null,
    };
    return {
      numer: nr + 1, ...p, noga, klatki: { dol }, wartosci,
      czas: sekundy(n, p.poczatek, p.koniec),
      czasy: { wDol: sekundy(n, p.poczatek, p.srodekOd), naDole: sekundy(n, p.srodekOd, p.srodekDo), wGore: sekundy(n, p.srodekDo, p.koniec) },
      uwaga: noga ? null : `nie widać, która noga jest z przodu — kąty ze strony ${s === "L" ? "lewej" : "prawej"}`,
    };
  });
}

export const WYKROKI = {
  id: "wykroki",
  nazwa: "Wykroki / przysiad bułgarski",
  krotko: "Wykroki / przysiad bułgarski",
  ujecie: "Dokładnie z boku, kamera nieruchomo na wysokości bioder; obie stopy w kadrze przez cały ruch. Przednią nogę program rozpoznaje sam, "
    + "osobno w każdym powtórzeniu (także przy zmianie nóg). Wykroki w miejscu, zakroki i przysiad bułgarski liczą się najpewniej; "
    + "wykroki chodzone tylko wtedy, gdy osoba idzie w poprzek kadru i cała się w nim mieści — kroki przy brzegu obrazu mogą się nie policzyć. "
    + "Z przodu nie widać, która noga jest z przodu.",
  wykres: ["kolano", "biodro", "skokowy", "tulow"],
  trajektorie: ["hip", "knee"],
  powtorzenia: { wykryj },
  podsumowanie,
  tabela: {
    noga: true,
    chwile: [{ id: "dol", nazwa: "w najniższym punkcie", w: "w dole" }],
    kolumny: [
      { id: "kolano", nazwa: "zgięcie kolana (przednia noga)", krotko: "kolano przednie", jednostka: "°", csv: "kolano_przednie", opis: "0° = wyprost." },
      { id: "biodro", nazwa: "zgięcie biodra (przednia noga)", krotko: "biodro przednie", jednostka: "°", csv: "biodro_przednie",
        opis: "0° = tułów w linii z udem." },
      { id: "golen", nazwa: "pochylenie goleni (przednia noga)", krotko: "goleń przednia", jednostka: "°", kierunki: ["", "w tył"],
        csv: "golen_przednia", opis: "Goleń względem pionu: 0° = pionowo; bez dopisku — w przód, czyli kolano przed stawem skokowym." },
      { id: "kolanoTylne", nazwa: "zgięcie kolana (tylna noga)", krotko: "kolano tylne", jednostka: "°", csv: "kolano_tylne", opis: "0° = wyprost." },
      { id: "tulow", nazwa: "pochylenie tułowia", jednostka: "°", kierunki: ["", "w tył"],
        opis: "Linia biodra–barki względem pionu: 0° = pionowo; bez dopisku — w przód." },
    ],
    ruch: [
      { id: "kolanoPalce", nazwa: "kolano względem palców przedniej stopy", krotko: "kolano względem palców", jednostka: "%",
        kierunki: ["przed palcami", "za palcami"], csv: "kolano_do_palcow",
        opis: "W najniższym punkcie, w % długości stopy." },
      { id: "dlugoscKroku", nazwa: "rozstaw stóp przód–tył", jednostka: "%", csv: "rozstaw_stop",
        opis: "W najniższym punkcie, od stawu skokowego do stawu skokowego, w % długości przedniej nogi. "
          + "Gdy kamera stoi choć trochę skośnie, wychodzi inaczej dla lewej i prawej nogi, nawet przy takim samym kroku — "
          + "porównuj powtórzenia tej samej nogi." },
    ],
    czasy: [{ id: "wDol", nazwa: "w dół" }, { id: "naDole", nazwa: "w dole" }, { id: "wGore", nazwa: "w górę" }],
    glowne: ["dol_kolano", "dol_biodro", "dol_golen", "dol_kolanoTylne", "dol_tulow", "kolanoPalce"],
    puste: "Nie znalazłem pełnego powtórzenia (zejście i powrót).",
    opis: "Kąty z przedniej nogi — program rozpoznaje ją w każdym powtórzeniu, więc „Strona ciała” ich nie zmienia. "
      + "„W najniższym punkcie” — klatka, w której biodra są najniżej; wiersz przenosi do niej.",
    ograniczenia: "Dalsza od kamery noga jest częściowo zasłonięta, więc jej kąty są mniej pewne; słabo widoczne — „—”. "
      + "Przy wykrokach chodzonych długość kroku i czasy są przybliżone.",
  },
};
