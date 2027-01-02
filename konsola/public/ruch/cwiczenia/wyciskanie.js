/**
 * Wyciskanie nad głowę stojąc (26.12.2026): z barków w górę i z powrotem.
 *
 * Sygnał: wysokość dłoni nad barkiem (w długościach ręki), a nie sam kąt
 * łokcia. Ręce opuszczone przed serią i ręce wyprostowane nad głową to ten sam
 * kąt łokcia, a z boku łokcie rozchodzą się w stronę kamery i ich zgięcie na
 * obrazie bywa przypadkowe. Kąt łokcia jest w tabeli.
 */
import { cykle, przygotujSygnal } from "./powtorzenia.js";
import {
  drugaStrona, katWKlatce, kierunek, nadStopa, nagranie, najwiekszaW, punktWOkolicy, sekundy, stopaWZakresie, torDloni, tulowZeZnakiem, widacPrzodTyl,
  wOkolicy,
} from "./pomiary.js";

/** Najmniejszy ruch dłoni w górę, który jest wyciskaniem (w długościach ręki). */
const PROG_REKI = 0.45;
/** Dłonie niżej niż tyle pod barkiem to już nie pozycja startowa — sygnał się tam nie zmienia. */
const POD_BARKIEM = -0.25;

function wykryj(sesja, _katy, strona) {
  const n = nagranie(sesja);
  const reka = (s) => {
    const dl = [];
    for (let i = 0; i < n.ile; i++) {
      const [b, l, d] = ["shoulder", "elbow", "wrist"].map((r) => n.punkt(i, r, s));
      if (b && l && d) dl.push(Math.hypot(b.x - l.x, b.y - l.y) + Math.hypot(l.x - d.x, l.y - d.y));
    }
    // Ręka skrócona na obrazie (łokieć w stronę kamery) zaniża długość — stąd górna część rozkładu.
    dl.sort((a, b) => a - b);
    return dl.length ? dl[Math.floor((dl.length - 1) * 0.9)] : null;
  };
  const dlugosc = { L: reka("L"), P: reka("P") };
  const wysokosc = (i, s) => {
    const [b, d] = [n.punkt(i, "shoulder", s), n.punkt(i, "wrist", s)];
    return b && d && dlugosc[s] ? Math.max(POD_BARKIEM, (b.y - d.y) / dlugosc[s]) : null;
  };
  const sygnal = Array.from({ length: n.ile }, (_, i) => wysokosc(i, strona) ?? wysokosc(i, drugaStrona(strona)));
  // `blisko` większe niż gdzie indziej: przed zarzuceniem na barki dłonie są niżej niż pozycja startowa.
  return { powtorzenia: cykle(przygotujSygnal(sygnal, n.czasy), n.czasy, { prog: PROG_REKI, bezPowrotu: true, blisko: 0.35 }), uwagi: [] };
}

function podsumowanie(sesja, katy, strona, powtorzenia) {
  const n = nagranie(sesja);
  return powtorzenia.map((p, nr) => {
    const przod = kierunek(n, p.poczatek, p.koniec);
    const zBoku = widacPrzodTyl(n);
    const stopa = zBoku ? stopaWZakresie(n, p.poczatek, p.koniec, strona) : null;
    const wTyl = (i) => {
      const v = zBoku ? wOkolicy(n, i, (k) => tulowZeZnakiem(n, k, przod)) : null;
      return v === null ? null : -v;
    };
    const kat = (i, grupa) => wOkolicy(n, i, (k) => katWKlatce(katy, k, grupa, strona));
    const klatki = { start: p.poczatek, gora: p.szczyt };
    const wartosci = {};
    for (const [chwila, i] of Object.entries(klatki)) {
      wartosci[`${chwila}_lokiec`] = kat(i, "lokiec");
      wartosci[`${chwila}_ramie`] = kat(i, "ramie");
      wartosci[`${chwila}_tulow`] = wTyl(i);
      wartosci[`${chwila}_dlonie`] = nadStopa(punktWOkolicy(n, i, "wrist", strona), stopa);
    }
    const doGory = p.pelne ? p.koniec : p.srodekOd;
    const [bark, dlon, biodro] = ["shoulder", "wrist", "hip"].map((r) => punktWOkolicy(n, p.szczyt, r, strona));
    const tulow = bark && biodro ? Math.hypot(bark.x - biodro.x, bark.y - biodro.y) : 0;
    wartosci.dlonieBark = zBoku && dlon && tulow ? (((dlon.x - bark.x) * przod) / tulow) * 100 : null;
    wartosci.odchylenieMaks = najwiekszaW(p.poczatek, doGory, wTyl)?.wartosc ?? null;
    wartosci.kolanoMaks = najwiekszaW(p.poczatek, doGory, (i) => kat(i, "kolano"))?.wartosc ?? null;
    wartosci.torDloni = torDloni(n, p.poczatek, p.srodekOd, strona);
    return {
      numer: nr + 1, ...p, klatki, wartosci,
      czas: sekundy(n, p.poczatek, doGory),
      czasy: { wGore: sekundy(n, p.poczatek, p.srodekOd), naGorze: sekundy(n, p.srodekOd, p.srodekDo),
        wDol: p.pelne ? sekundy(n, p.srodekDo, p.koniec) : null },
      bezStopy: !stopa,
      uwaga: p.pelne ? null : "film kończy się na górze — opuszczania nie widać",
    };
  });
}

export const WYCISKANIE = {
  id: "wyciskanie-nad-glowe",
  nazwa: "Wyciskanie nad głowę (stojąc)",
  krotko: "Wyciskanie nad głowę",
  ujecie: "Z boku, kamera nieruchomo na wysokości klatki piersiowej; w kadrze cała sylwetka i dłonie nad głową. "
    + "Film zaczyna się ze sztangą albo hantlami na barkach. Z boku łokcie idą trochę w stronę kamery, więc ich zgięcie na dole jest przybliżone. "
    + "Program mierzy odchylenie całego tułowia, nie wygięcie w lędźwiach — nie ma punktów na kręgosłupie.",
  wykres: ["lokiec", "ramie", "tulow", "kolano"],
  trajektorie: ["wrist", "shoulder", "hip"],
  miejsceObciazenia: "dlonie",
  powtorzenia: { wykryj },
  podsumowanie,
  tabela: {
    chwile: [
      { id: "start", nazwa: "na starcie (przy barkach)", w: "na starcie" },
      { id: "gora", nazwa: "na górze", w: "na górze" },
    ],
    srodek: true,
    kolumny: [
      { id: "lokiec", nazwa: "zgięcie łokcia", jednostka: "°", opis: "0° = wyprost." },
      { id: "ramie", nazwa: "ramię względem tułowia", jednostka: "°", opis: "0° = ramię wzdłuż tułowia, 180° = pionowo nad głową." },
      { id: "tulow", nazwa: "odchylenie tułowia w tył", jednostka: "°", kierunki: ["", "w przód"], csv: "tulow_w_tyl",
        opis: "Linia biodra–barki względem pionu: 0° = pionowo; „w przód” — tułów pochylony, nie odchylony." },
      { id: "dlonie", nazwa: "dłonie (gryf) nad stopą", krotko: "dłonie nad stopą", jednostka: "%", csv: "dlonie_nad_stopa",
        opis: "Nad którym miejscem stopy są dłonie: pięta 0%, środek stopy 50%, palce 100%." },
    ],
    ruch: [
      { id: "odchylenieMaks", nazwa: "największe odchylenie tułowia w tył", krotko: "tułów najbardziej w tył", jednostka: "°", kierunki: ["", "w przód"],
        csv: "tulow_w_tyl_maks", opis: "Największe w całym powtórzeniu." },
      { id: "dlonieBark", nazwa: "dłonie względem barku na górze", jednostka: "%", kierunki: ["przed barkiem", "za barkiem"], csv: "dlonie_do_barku_gora",
        opis: "Poziomo, w % długości tułowia; 0% = dłonie dokładnie nad barkiem." },
      { id: "torDloni", nazwa: "tor dłoni przód–tył w wyciskaniu", krotko: "tor dłoni przód–tył", jednostka: "%", csv: "tor_dloni_przod_tyl",
        opis: "O ile dłonie przesunęły się w przód i w tył w drodze w górę, w % długości tułowia." },
      { id: "kolanoMaks", nazwa: "największe zgięcie kolana", jednostka: "°", csv: "kolano_maks",
        opis: "Pokazuje, czy wyciskanie było z pomocą nóg." },
    ],
    czasy: [{ id: "wGore", nazwa: "w górę" }, { id: "naGorze", nazwa: "na górze" }, { id: "wDol", nazwa: "w dół" }],
    glowne: ["start_lokiec", "gora_lokiec", "gora_ramie", "odchylenieMaks", "dlonieBark", "gora_dlonie", "torDloni", "kolanoMaks", "gora_srodek"],
    puste: "Nie znalazłem pełnego powtórzenia (wyciśnięcie i powrót).",
    opis: "„Na starcie” — klatka tuż przed ruszeniem w górę, „na górze” — dłonie najwyżej. Wiersz przenosi do swojej klatki.",
    ograniczenia: "Odchylenie tułowia to linia biodra–barki: nie rozróżnia wygięcia w lędźwiach od odchylenia całego ciała.",
  },
};
