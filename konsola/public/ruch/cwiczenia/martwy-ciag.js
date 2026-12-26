/**
 * Martwy ciąg — klasyczny i sumo (26.12.2026).
 *
 * Powtórzenie zaczyna się od DOŁU: ziemia → wyprost → ziemia. Pierwsza faza to
 * podnoszenie, odwrotnie niż w przysiadzie. Sygnał: wyprost biodra (barki,
 * biodro i kolano widać nad talerzami; dłonie i stopy talerz często zasłania).
 *
 * Stanie przed serią i schylenie się do sztangi to nie powtórzenie — musi być
 * najpierw dół. Ostatnie podniesienie, po którym film się kończy, liczy się
 * z uwagą, że opuszczania nie widać — chyba że dłonie na górze są gdzie indziej
 * niż w pełnych powtórzeniach: wtedy to wyprostowanie się po odłożeniu sztangi.
 */
import { cykle, przygotujSygnal } from "./powtorzenia.js";
import {
  golenOdPionu, katWKlatce, kierunek, medianaLiczb, nadStopa, nagranie, pewneNogi, sekundy, seriaZZapasem, stopaWZakresie,
  torDloni, tulowZeZnakiem, UWAGA_ZASLONIETE, widacPrzodTyl,
} from "./pomiary.js";

/** Mniejsza zmiana zgięcia biodra to poprawianie ustawienia, nie powtórzenie. */
const PROG_BIODRA_ST = 35;
/** Gryf trzyma dłonie przed udami; puste ręce wiszą obok. Różnica w długościach tułowia. */
const INNE_DLONIE = 0.12;

function wykryj(sesja, katy, strona) {
  const czasy = sesja.klatki.map((k) => k.t);
  const zgiecie = przygotujSygnal(seriaZZapasem(katy, "biodro", strona), czasy);
  const wyprost = zgiecie.map((v) => (v === null ? null : -v));
  const powtorzenia = cykle(wyprost, czasy, { prog: PROG_BIODRA_ST, bezPowrotu: true });
  const ostatnie = powtorzenia.at(-1);
  if (powtorzenia.length < 2 || ostatnie.pelne || !bezSztangi(nagranie(sesja), powtorzenia, strona)) return { powtorzenia, uwagi: [] };
  return { powtorzenia: powtorzenia.slice(0, -1),
    uwagi: ["Nie liczę ostatniego wyprostowania się: dłonie są wtedy w innym miejscu niż przy podnoszeniu — wygląda na wstanie po odłożeniu sztangi."] };
}

/** Czy ostatnie podniesienie ma dłonie na górze gdzie indziej (względem biodra) niż pełne powtórzenia. */
function bezSztangi(n, powtorzenia, strona) {
  const dlonie = (p) => {
    const w = [];
    for (let i = p.srodekOd; i <= p.szczyt; i++) {
      const [d, b, r] = ["wrist", "hip", "shoulder"].map((x) => n.punkt(i, x, strona));
      const tulow = d && b && r ? Math.hypot(b.x - r.x, b.y - r.y) : 0;
      if (tulow) w.push({ x: (d.x - b.x) / tulow, y: (d.y - b.y) / tulow });
    }
    return w.length ? { x: medianaLiczb(w.map((q) => q.x)), y: medianaLiczb(w.map((q) => q.y)) } : null;
  };
  const pelne = powtorzenia.slice(0, -1).map(dlonie).filter(Boolean);
  const ostatnie = dlonie(powtorzenia.at(-1));
  if (!pelne.length || !ostatnie) return false;
  return Math.hypot(ostatnie.x - medianaLiczb(pelne.map((q) => q.x)), ostatnie.y - medianaLiczb(pelne.map((q) => q.y))) > INNE_DLONIE;
}

/** Pierwsza klatka podnoszenia, w której dłonie (czyli gryf) są na wysokości kolan. */
function przyKolanach(n, p, strona) {
  for (let i = p.poczatek; i <= p.srodekOd; i++) {
    const dlon = n.punkt(i, "wrist", strona), kolano = n.punkt(i, "knee", strona);
    if (dlon && kolano && dlon.y <= kolano.y) return i > p.poczatek ? i : null;
  }
  return null;
}

function podsumowanie(sesja, katy, strona, powtorzenia) {
  const n = nagranie(sesja);
  return powtorzenia.map((p, nr) => {
    const przod = kierunek(n, p.poczatek, p.koniec);
    const zBoku = widacPrzodTyl(n);
    const pewne = pewneNogi(n, p.poczatek, p.koniec, strona);
    const stopa = zBoku && !pewne.zasloniete ? stopaWZakresie(n, p.poczatek, p.koniec, strona) : null;
    const dlonie = (i) => nadStopa(n.punkt(i, "wrist", strona), stopa);
    const klatki = { start: p.poczatek, kolana: przyKolanach(n, p, strona), gora: p.szczyt };
    const wartosci = {};
    for (const [chwila, i] of Object.entries(klatki)) {
      const jest = i !== null;
      wartosci[`${chwila}_kolano`] = jest && pewne(i) ? katWKlatce(katy, i, "kolano", strona) : null;
      wartosci[`${chwila}_biodro`] = jest ? katWKlatce(katy, i, "biodro", strona) : null;
      wartosci[`${chwila}_tulow`] = jest ? katWKlatce(katy, i, "tulow") : null;
      wartosci[`${chwila}_golen`] = jest && zBoku && pewne(i) ? golenOdPionu(n, i, strona, przod) : null;
      wartosci[`${chwila}_dlonie`] = jest ? dlonie(i) : null;
    }
    // Na górze tułów bywa odchylony w tył — tam potrzebny znak, a nie sama wielkość.
    if (zBoku && wartosci.gora_tulow !== null && (tulowZeZnakiem(n, klatki.gora, przod) ?? 0) < 0) wartosci.gora_tulow *= -1;
    wartosci.tulowDoKolan = wartosci.kolana_tulow === null || wartosci.start_tulow === null ? null
      : wartosci.kolana_tulow - wartosci.start_tulow;
    wartosci.biodraBarki = klatki.kolana === null ? null : biodraDoBarkow(n, klatki.start, klatki.kolana, strona);
    wartosci.torDloni = torDloni(n, p.poczatek, p.srodekOd, strona);
    return {
      numer: nr + 1, ...p, klatki, wartosci,
      czas: sekundy(n, p.poczatek, p.pelne ? p.koniec : p.srodekOd),
      czasy: { wGore: sekundy(n, p.poczatek, p.srodekOd), naGorze: sekundy(n, p.srodekOd, p.srodekDo),
        wDol: p.pelne ? sekundy(n, p.srodekDo, p.koniec) : null },
      bezStopy: !stopa,
      uwaga: [p.pelne ? null : "film nie pokazuje opuszczania — jeśli to było tylko wyprostowanie się po odłożeniu sztangi, pomiń to powtórzenie",
        pewne.zasloniete ? UWAGA_ZASLONIETE : null].filter(Boolean).join("; ") || null,
    };
  });
}

/**
 * Ile razy więcej podniosły się biodra niż barki od startu do kolan.
 * 1 — razem; więcej — biodra uciekają w górę szybciej, tułów się kładzie.
 */
function biodraDoBarkow(n, od, doK, strona) {
  const [b0, b1] = [n.punkt(od, "hip", strona), n.punkt(doK, "hip", strona)];
  const [r0, r1] = [n.punkt(od, "shoulder", strona), n.punkt(doK, "shoulder", strona)];
  if (!b0 || !b1 || !r0 || !r1) return null;
  const barki = r0.y - r1.y;
  // Barki prawie nie ruszyły — iloraz byłby przypadkowy.
  return barki > 0.08 * Math.hypot(b0.x - r0.x, b0.y - r0.y) ? (b0.y - b1.y) / barki : null;
}

export const MARTWY_CIAG = {
  id: "martwy-ciag",
  nazwa: "Martwy ciąg (klasyczny / sumo)",
  krotko: "Martwy ciąg",
  ujecie: "Z boku, kamera nieruchomo na wysokości bioder, 3–4 m; cała sylwetka i sztanga w kadrze przez cały ruch. "
    + "Zostaw na filmie chwilę po odłożeniu sztangi na ziemię. "
    + "Program nie ocenia zaokrąglenia pleców — sylwetka ma tylko punkt barku i biodra, nic na kręgosłupie; to zobaczysz sam na filmie.",
  wykres: ["kolano", "biodro", "skokowy", "tulow"],
  trajektorie: ["wrist", "hip", "shoulder"],
  miejsceObciazenia: "dlonie",
  powtorzenia: { wykryj },
  podsumowanie,
  tabela: {
    chwile: [
      { id: "start", nazwa: "na starcie (sztanga na ziemi)", w: "na starcie" },
      { id: "kolana", nazwa: "sztanga na wysokości kolan", w: "przy kolanach" },
      { id: "gora", nazwa: "na górze (wyprost)", w: "na górze" },
    ],
    srodek: true,
    kolumny: [
      { id: "kolano", nazwa: "zgięcie kolana", jednostka: "°", opis: "0° = wyprost." },
      { id: "biodro", nazwa: "zgięcie biodra", jednostka: "°", opis: "0° = tułów w linii z udem." },
      { id: "tulow", nazwa: "pochylenie tułowia", jednostka: "°", kierunki: ["", "w tył"],
        opis: "Linia biodra–barki względem pionu: 0° = pionowo, 90° = poziomo; bez dopisku — w przód." },
      { id: "golen", nazwa: "pochylenie goleni", krotko: "goleń", jednostka: "°", kierunki: ["", "w tył"],
        opis: "Goleń względem pionu: 0° = pionowo; bez dopisku — w przód, czyli kolano przed stawem skokowym." },
      { id: "dlonie", nazwa: "dłonie (gryf) nad stopą", krotko: "dłonie nad stopą", jednostka: "%", csv: "dlonie_nad_stopa",
        opis: "Nad którym miejscem stopy są dłonie, czyli gryf: pięta 0%, środek stopy 50%, palce 100%." },
    ],
    ruch: [
      { id: "tulowDoKolan", nazwa: "zmiana pochylenia tułowia od startu do kolan", krotko: "tułów od startu do kolan", jednostka: "°",
        zmiana: true, csv: "tulow_zmiana_start_kolana",
        opis: "+ = tułów bardziej się pochylił, zanim sztanga minęła kolana (biodra poszły w górę przed barkami)." },
      { id: "biodraBarki", nazwa: "biodra względem barków od startu do kolan", krotko: "biodra / barki od startu do kolan", jednostka: "×",
        miejsc: 1, csv: "biodra_do_barkow_start_kolana",
        opis: "Ile razy więcej podniosły się biodra niż barki: 1,0× = razem, więcej = biodra szybciej." },
      { id: "torDloni", nazwa: "tor dłoni przód–tył w podnoszeniu", krotko: "tor dłoni przód–tył", jednostka: "%", csv: "tor_dloni_przod_tyl",
        opis: "O ile dłonie (gryf) przesunęły się w przód i w tył od ziemi do wyprostu, w % długości tułowia." },
    ],
    czasy: [{ id: "wGore", nazwa: "w górę" }, { id: "naGorze", nazwa: "na górze" }, { id: "wDol", nazwa: "w dół" }],
    glowne: ["start_kolano", "start_biodro", "start_tulow", "start_dlonie", "gora_kolano", "gora_biodro", "tulowDoKolan", "torDloni", "start_srodek"],
    puste: "Nie znalazłem pełnego powtórzenia (z ziemi do wyprostu).",
    opis: "„Na starcie” — ostatnia klatka przed oderwaniem, „sztanga na wysokości kolan” — dłonie na wysokości kolana w drodze w górę, "
      + "„na górze” — największy wyprost bioder. Wiersz przenosi do swojej klatki.",
    ograniczenia: "Zaokrąglenia pleców ta tabela nie pokazuje: model nie ma punktów na kręgosłupie, „pochylenie tułowia” to prosta linia od bioder do barków. "
      + "Duże talerze zasłaniają golenie i stopy — wtedy zamiast zgięcia kolana, goleni i dłoni nad stopą jest „—”, a biodro, tułów, tor dłoni i czasy zostają.",
  },
};
