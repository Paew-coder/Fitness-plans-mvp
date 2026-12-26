/**
 * Martwy ciąg rumuński (26.12.2026): stanie → skłon w biodrach → stanie.
 * Sygnał: zgięcie biodra. Podniesienie sztangi z ziemi przed serią i odłożenie
 * jej po serii to też skłon z wyprostem, ale z mocno ugiętymi kolanami —
 * takie powtórzenie na brzegu serii się nie liczy (z uwagą pod tabelą).
 */
import { cykle, przygotujSygnal } from "./powtorzenia.js";
import {
  golenOdPionu, katWKlatce, kierunek, medianaLiczb, nadStopa, nagranie, najwiekszaW, pewneNogi, punktWOkolicy, sekundy, seriaZZapasem, stopaWZakresie,
  UWAGA_ZASLONIETE, widacPrzodTyl, wOkolicy,
} from "./pomiary.js";

const PROG_BIODRA_ST = 30;
/** O tyle więcej kolana ugięte niż w reszcie serii = podnoszenie sztangi z ziemi, nie RDL. */
const PODNIESIENIE_KOLANA_ST = 30;

function wykryj(sesja, katy, strona) {
  const czasy = sesja.klatki.map((k) => k.t);
  const biodro = przygotujSygnal(seriaZZapasem(katy, "biodro", strona), czasy);
  const kolano = przygotujSygnal(seriaZZapasem(katy, "kolano", strona), czasy);
  const wszystkie = cykle(biodro, czasy, { prog: PROG_BIODRA_ST });
  const zgiecie = (p) => kolano[p.szczyt];
  const uwagi = [];
  let lista = wszystkie;
  // Tylko pierwszy i ostatni skłon i tylko przy co najmniej dwóch innych — inaczej nie ma z czym porównać.
  if (wszystkie.length >= 3) {
    const typowe = medianaLiczb(wszystkie.map(zgiecie).filter((v) => v !== null));
    lista = wszystkie.filter((p, i) => (i > 0 && i < wszystkie.length - 1) || !(zgiecie(p) - typowe >= PODNIESIENIE_KOLANA_ST));
    const pominiete = wszystkie.length - lista.length;
    if (pominiete) {
      uwagi.push(`Nie liczę ${pominiete === 1 ? "jednego skłonu" : "dwóch skłonów"} na brzegu serii z mocno ugiętymi kolanami — `
        + "to wygląda na podniesienie albo odłożenie sztangi.");
    }
  }
  return { powtorzenia: lista, uwagi };
}

/**
 * Jak daleko dłonie są od nogi, w % długości stopy: poziomo od nadgarstka do
 * linii biodro–kolano–staw skokowy na tej samej wysokości.
 */
function odNogi(n, i, strona, przod, dlStopy) {
  const [dlon, biodro, kolano, kostka] = ["wrist", "hip", "knee", "ankle"].map((r) => n.punkt(i, r, strona));
  if (!dlon || !biodro || !kolano || !kostka || !dlStopy) return null;
  const [a, b] = dlon.y <= kolano.y ? [biodro, kolano] : [kolano, kostka];
  if (dlon.y < biodro.y || dlon.y > kostka.y || b.y === a.y) return null;
  const xNogi = a.x + ((b.x - a.x) * (dlon.y - a.y)) / (b.y - a.y);
  return (((dlon.x - xNogi) * przod) / dlStopy) * 100;
}

function podsumowanie(sesja, katy, strona, powtorzenia) {
  const n = nagranie(sesja);
  return powtorzenia.map((p, nr) => {
    const przod = kierunek(n, p.poczatek, p.koniec);
    const zBoku = widacPrzodTyl(n);
    const pewne = pewneNogi(n, p.poczatek, p.koniec, strona);
    const stopa = zBoku && !pewne.zasloniete ? stopaWZakresie(n, p.poczatek, p.koniec, strona) : null;
    const dlStopy = stopa ? Math.abs(stopa.palce.x - stopa.pieta.x) : null;
    const klatki = { stanie: p.poczatek, dol: p.szczyt };
    const wartosci = {};
    for (const [chwila, i] of Object.entries(klatki)) {
      wartosci[`${chwila}_biodro`] = wOkolicy(n, i, (k) => katWKlatce(katy, k, "biodro", strona));
      wartosci[`${chwila}_kolano`] = wOkolicy(n, i, (k) => (pewne(k) ? katWKlatce(katy, k, "kolano", strona) : null));
      wartosci[`${chwila}_tulow`] = wOkolicy(n, i, (k) => katWKlatce(katy, k, "tulow"));
      wartosci[`${chwila}_golen`] = wOkolicy(n, i, (k) => (zBoku && pewne(k) ? golenOdPionu(n, k, strona, przod) : null));
      wartosci[`${chwila}_dlonie`] = nadStopa(punktWOkolicy(n, i, "wrist", strona), stopa);
    }
    const zmiana = (k) => (wartosci[`dol_${k}`] === null || wartosci[`stanie_${k}`] === null ? null : wartosci[`dol_${k}`] - wartosci[`stanie_${k}`]);
    wartosci.zakresBiodra = zmiana("biodro");
    wartosci.zmianaKolana = zmiana("kolano");
    wartosci.dlonieOdNogi = zBoku ? najwiekszaW(p.poczatek, p.koniec, (i) => wOkolicy(n, i, (k) => (pewne(k) ? odNogi(n, k, strona, przod, dlStopy) : null)))?.wartosc ?? null : null;
    return {
      numer: nr + 1, ...p, klatki, wartosci,
      czas: sekundy(n, p.poczatek, p.koniec),
      czasy: { wDol: sekundy(n, p.poczatek, p.srodekOd), naDole: sekundy(n, p.srodekOd, p.srodekDo), wGore: sekundy(n, p.srodekDo, p.koniec) },
      bezStopy: !stopa,
      uwaga: pewne.zasloniete ? UWAGA_ZASLONIETE : null,
    };
  });
}

export const RDL = {
  id: "rdl",
  nazwa: "Martwy ciąg rumuński (RDL)",
  krotko: "Martwy ciąg rumuński",
  ujecie: "Z boku, kamera nieruchomo na wysokości bioder, 3–4 m; cała sylwetka w kadrze. Film zaczyna się i kończy w staniu. "
    + "Program nie ocenia zaokrąglenia pleców — sylwetka ma tylko punkt barku i biodra, nic na kręgosłupie.",
  wykres: ["biodro", "kolano", "skokowy", "tulow"],
  trajektorie: ["wrist", "hip", "shoulder"],
  miejsceObciazenia: "dlonie",
  powtorzenia: { wykryj },
  podsumowanie,
  tabela: {
    chwile: [
      { id: "stanie", nazwa: "w staniu (początek)", w: "w staniu" },
      { id: "dol", nazwa: "w najniższym punkcie", w: "w dole" },
    ],
    srodek: true,
    kolumny: [
      { id: "biodro", nazwa: "zgięcie biodra", jednostka: "°", opis: "0° = tułów w linii z udem." },
      { id: "kolano", nazwa: "zgięcie kolana", jednostka: "°", opis: "0° = wyprost." },
      { id: "tulow", nazwa: "pochylenie tułowia", jednostka: "°", opis: "Linia biodra–barki względem pionu: 0° = pionowo, 90° = poziomo." },
      { id: "golen", nazwa: "pochylenie goleni", krotko: "goleń", jednostka: "°", kierunki: ["", "w tył"],
        opis: "Goleń względem pionu: 0° = pionowo; bez dopisku — w przód, czyli kolano przed stawem skokowym." },
      { id: "dlonie", nazwa: "dłonie (gryf) nad stopą", krotko: "dłonie nad stopą", jednostka: "%", csv: "dlonie_nad_stopa",
        opis: "Nad którym miejscem stopy są dłonie, czyli gryf: pięta 0%, środek stopy 50%, palce 100%." },
    ],
    ruch: [
      { id: "zakresBiodra", nazwa: "zakres ruchu w biodrze", jednostka: "°", csv: "zakres_biodra", opis: "Zgięcie w dole minus zgięcie w staniu." },
      { id: "zmianaKolana", nazwa: "dogięcie kolana w zejściu", jednostka: "°", zmiana: true, csv: "zmiana_kolana",
        opis: "O ile kolano ugięło się od stania do najniższego punktu; + = bardziej zgięte." },
      { id: "dlonieOdNogi", nazwa: "dłonie najdalej od nogi", jednostka: "%", csv: "dlonie_od_nogi_maks",
        opis: "Największa odległość dłoni w przód od osi nogi (linia biodro–kolano–staw skokowy), w % długości stopy. "
          + "Nawet gryf przy samej nodze daje tu więcej niż 0 — oś biegnie środkiem nogi." },
    ],
    czasy: [{ id: "wDol", nazwa: "w dół" }, { id: "naDole", nazwa: "w dole" }, { id: "wGore", nazwa: "w górę" }],
    glowne: ["dol_biodro", "dol_kolano", "dol_tulow", "zakresBiodra", "zmianaKolana", "dol_dlonie", "dlonieOdNogi", "dol_srodek"],
    puste: "Nie znalazłem pełnego powtórzenia (skłon i powrót do stania).",
    opis: "„W staniu” — klatka tuż przed zejściem, „w najniższym punkcie” — największe zgięcie bioder. Wiersz przenosi do swojej klatki.",
    ograniczenia: "Zaokrąglenia pleców ta tabela nie pokazuje: model nie ma punktów na kręgosłupie, „pochylenie tułowia” to prosta linia od bioder do barków, "
      + "a zaokrąglone plecy zawyżają zgięcie biodra.",
  },
};
