/**
 * Jeden wiersz tabeli planu — od numeru, przez wybór ćwiczenia, po ciężar.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { api, dataKrotko, el, liczba, odmiana } from "./wspolne.js";
import { obraz, tydzien } from "./stan.js";
import { rysujDni } from "./nawigacja.js";
import { przestaw } from "./cofanie.js";
import {
  cwiczenia, cwiczenie, dolaczCwiczenie, dopisekWlasnego, KATEGORIE, wKategorii, zInnegoPlanu, znakStron,
} from "./katalog-cwiczen.js";
import { komorkaCiezaru, zrobioneWTygodniu } from "./komorka-ciezaru.js";
import { opisHistoriiCwiczenia, szczegolyHistoriiCwiczenia } from "./opis-cwiczenia.js";
import { usunZPozycji, zapytajOPodmiane } from "./podmiana-cwiczenia.js";
import {
  bojGlowny, dwubojowe, jestTopSetem, liczonyDwuboj, liczonyPauza, maRpeRosnace, pauzowane,
  planHipertroficzny, przelaczBojGlowny, przelaczBojPauzy, przelaczBojSilowy, przelaczRpeRosnace,
  przelaczTopSet, przesuniecieMozliwe, przesunPowtorzenia, rpeRosnaceMozliwe, zeZnakiemPowt,
  zwyczajowyTopSet,
} from "./przyciski-wiersza.js";
import { jestRoboczy, liczbaTygodni, tNr, wyliczonyTydzienNr } from "./tygodnie-planu.js";
import { edytujUwage } from "./uwaga-do-cwiczenia.js";
import { wypelnijTygodnie } from "./uzupelnianie-planu.js";
import { otworzFormularzCwiczenia } from "./wlasne-cwiczenie.js";
import { opisFilmow, otworzWyszukiwarke, podgladFilmow } from "./wybor-cwiczenia.js";
import { zapiszPozniej } from "./zapis-planu.js";
import { komorkaZakresu, maWidelki, otworzWidelki, widelkiMozliwe, widelkiPoZmianieCwiczenia } from "./widelki.js";

export function slotWyliczony(positionId) {
  return wyliczonyTydzienNr(tydzien)?.sloty.find((s) => s.positionId === positionId);
}

/**
 * Backspace / Delete na liście wyboru czyści ją — ćwiczenie albo kategorię
 * (trener, 10.10.2026: „usuwanie ćwiczenia klawiszem backspace — nazwy
 * ćwiczenia albo nazwy kategorii”). Cofa się jak każda zmiana: ⌘Z.
 * Po przerysowaniu tabeli fokus wraca na tę samą listę w tym samym wierszu,
 * żeby od razu dało się cofnąć albo wybrać coś innego z klawiatury.
 */
function czyscKlawiszem(lista, positionId, selektor, wyczysc) {
  lista.addEventListener("keydown", (e) => {
    if ((e.key !== "Backspace" && e.key !== "Delete") || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (!lista.value) return;
    wyczysc();
    document.querySelector(`#dni tr[data-position="${positionId}"] ${selektor}`)?.focus();
  });
}

/**
 * Numer pozycji (Lp.) do zmiany w wierszu (10.10.2026).
 *
 * Trener: „co mogę zrobić, żeby w dniu 1 było ćwiczenie A1 i A2 i dopiero
 * później B1?”. Numeracja była stała jak w pustym arkuszu (A1 · B1 B2 · C1 C2
 * · D1 D2 · E1 E2), choć szablony z Base44 miały już układy z A2. W arkuszu
 * wystarczyło wpisać inny numer — tu tak samo: dotknięcie numeru i wybór.
 *
 * Co znaczy numer: wspólna litera = superseria (u klienta jedna grupa),
 * litera A = miejsce boju głównego (ćwiczenie z coeff 1,0 liczy się tam jak
 * bój, chyba że „G” mówi inaczej), C2 i D2 — o stopień wyżej w szablonie
 * akcesoriów, jak w arkuszu. Zmiana to zwykły krok do cofnięcia (⌘Z).
 */
const NUMERY_LP = [..."ABCDEFGH"].flatMap((litera) => [1, 2, 3, 4].map((n) => `${litera}${n}.`));
function wyborNumeru(slot) {
  const wybor = el("select", "lp-wybor");
  const opcje = ["", ...NUMERY_LP];
  if (slot.lp && !opcje.includes(slot.lp)) opcje.push(slot.lp);
  for (const lp of opcje) {
    const o = el("option", "", lp || "—");
    o.value = lp;
    wybor.append(o);
  }
  wybor.value = slot.lp || "";
  wybor.title = "Numer pozycji — wspólna litera to superseria, A — miejsce boju głównego";
  wybor.setAttribute("aria-label", `Numer pozycji ${slot.lp || "bez numeru"}`);
  wybor.onchange = () => {
    const bylo = (slot.lp || "—").replace(/\.$/, "");
    slot.lp = wybor.value;
    zapiszPozniej(`${bylo} → ${(slot.lp || "—").replace(/\.$/, "")}`);
    rysujDni();
  };
  return wybor;
}

export function rysujSlot(slot, pusty) {
  const wyliczony = slotWyliczony(slot.positionId);
  // Co druga grupa ciemniejsza: B, D, F, H… (29.11.2026 — wcześniej tylko B i D,
  // więc od E w dół odcień się nie zmieniał).
  const numerLitery = (slot.lp || "").toUpperCase().charCodeAt(0) - 65;
  const parzysta = numerLitery >= 0 && numerLitery < 26 && numerLitery % 2 === 1;
  const wiersz = el("tr", `${parzysta ? "grupa-b" : ""} ${pusty ? "pusty" : ""}`);
  wiersz.dataset.position = slot.positionId;

  // Widełki („W”, 26.12.2026): własne serie, RPE i ciężar z wyniku klienta —
  // przyciski innych progresji nic by przy nich nie robiły.
  const wWidelkach = maWidelki(slot);

  const komorkaLp = el("td", "lp");
  // Numer i znaczniki (TS, RPE) jeden pod drugim. Obok numeru wychodziły poza
  // komórkę i chowały się pod listą ćwiczeń — z „TS" zostawało samo „T"
  // (26.09.2026; wcześniej tak samo zniknął znacznik „BÓJ").
  const numer = el("span", "numer-lp");
  numer.append(wyborNumeru(slot));
  komorkaLp.append(numer);
  if (!pusty) {
    const strzalki = el("span", "strzalki");
    for (const [kierunek, znak, tytul] of [
      ["gora", "▲", "wyżej"], ["dol", "▼", "niżej"],
    ]) {
      const b = el("button", "mikro", znak);
      b.title = `Przenieś ${tytul}`;
      b.onclick = () => przestaw(slot.positionId, kierunek);
      strzalki.append(b);
    }
    /*
     * Rozniesienie parametrów TEGO ćwiczenia na pozostałe tygodnie.
     *
     * Wcześniej stał na to przycisk u góry ekranu, ale obejmował cały plan —
     * czyli robił sześć identycznych tygodni i kasował progresję. Trener nazwał
     * to wprost: „jedno ćwiczenie może i miałoby sens, ale na pewno nie cały
     * plan". Kopiowanie zostało więc tam, gdzie ma sens, i nigdzie indziej.
     */
    // Po cyklu (deload) », T i R nic nie znaczą: kopiowałyby deload na
    // tygodnie pracy, a TOP SETU i trybu ciężaru deload nie ma.
    const poCyklu = !jestRoboczy(tydzien);
    const rozniesc = el("button", "mikro", "»");
    rozniesc.title = `Skopiuj parametry tego ćwiczenia z ${tNr(tydzien)} na pozostałe tygodnie`;
    rozniesc.onclick = () => wypelnijTygodnie("kopiuj", slot.positionId);
    if (!poCyklu) strzalki.append(rozniesc);

    /*
     * TOP SET przy tym ćwiczeniu.
     *
     * Dotąd TOP SET siedział na sztywno przy pierwszym wierszu dnia i tylko
     * tam. Trener powiedział wprost, czego potrzebuje: „możliwość kliknięcia
     * obojętnie którego ćwiczenia i dodania top setu". Więc przycisk stoi
     * w każdym wypełnionym wierszu i przełącza: nie ma → jest tutaj,
     * jest tutaj → nie ma.
     *
     * Od 27.09.2026 TOP SETÓW w dniu może być kilka — kliknięcie w innym
     * wierszu dokłada drugi (A1 i B1 w Rozbudowanym), zamiast go przenosić.
     * Do arkusza idzie pierwszy, bo arkusz ma na dzień jeden wiersz.
     */
    const dodajTop = el("button", `mikro ${jestTopSetem(slot) ? "wlaczony" : ""}`, "T");
    dodajTop.title = jestTopSetem(slot)
      ? "Usuń TOP SET z tego ćwiczenia"
      : (zwyczajowyTopSet(slot)
          ? "Dodaj TOP SET — przy tym ćwiczeniu jest zwyczajowy"
          : "Dodaj TOP SET do tego ćwiczenia");
    dodajTop.onclick = () => przelaczTopSet(slot);
    if (!poCyklu) strzalki.append(dodajTop);

    /*
     * Tryb liczenia ciężaru dla TEGO ćwiczenia.
     *
     * Przełącznik przy planie zmieniał wszystkie akcesoria naraz i przez to
     * był bezużyteczny — trener powiedział wprost: „licz z RPE wydaje mi się
     * że nie jest przydatny bo zmienia wszystkie akcesoria naraz". Przy
     * wierszu ma sens: jednemu ćwiczeniu ciężar schodzi razem z rosnącymi
     * powtórzeniami, reszta trzyma sztangę z bloku.
     *
     * Bój główny i tak zawsze liczy z RPE, więc przy nim tego nie pokazujemy.
     */
    if (wWidelkach) { /* bez G, S, R, ↗ i ± */ }
    else if (!poCyklu && dwubojowe(slot)) {
      const g = el("button", `mikro ${slot.bojGlowny === true ? "wlaczony" : ""}`, "G");
      g.title = slot.bojGlowny === true
        ? "Liczone jak zwykły bój główny — kliknij, żeby wrócić do progresji dwuboju"
        : "Dwubój: ciężar z % 1RM (cz.1 blok objętościowy, cz.2 intensyfikujący). Kliknij, żeby liczyć jak zwykły bój";
      g.onclick = () => przelaczBojPauzy(slot);
      strzalki.append(g);
    } else if (!poCyklu && pauzowane(slot) && !planHipertroficzny()) {
      const g = el("button", `mikro ${slot.bojGlowny === true ? "wlaczony" : ""}`, "G");
      g.title = slot.bojGlowny === true
        ? "Liczone jak zwykły bój główny — kliknij, żeby wrócić do progresji pauzowanej"
        : "Pauzowane: własna progresja (cz.1 Blok I, cz.2 Blok II). Kliknij, żeby liczyć jak zwykły bój";
      g.onclick = () => przelaczBojPauzy(slot);
      strzalki.append(g);
    } else if (!poCyklu) {
      const g = el("button", `mikro ${bojGlowny(slot) ? "wlaczony" : ""}`, "G");
      g.title = bojGlowny(slot)
        ? "Liczone jak bój główny — kliknij, żeby liczyć jak akcesorium"
        : "Licz jak bój główny: progresja bloku, ciężar z RPE co tydzień";
      g.onclick = () => przelaczBojGlowny(slot);
      strzalki.append(g);
    }
    if (!wWidelkach && (bojGlowny(slot) || liczonyDwuboj(slot)) && planHipertroficzny() && !poCyklu) {
      const silowy = el("button", `mikro ${slot.bojSilowy ? "wlaczony" : ""}`, "S");
      silowy.title = slot.bojSilowy
        ? "Bój siłowy — kliknij, żeby liczyć go hipertroficznie jak resztę planu"
        : "Bój siłowy: progresja i TOP SET jak w części siłowej (cz.1 jak objętość, cz.2 jak intensywność)";
      silowy.onclick = () => przelaczBojSilowy(slot);
      strzalki.append(silowy);
    }
    // Pauzowane i tak liczy ciężar z RPE co tydzień, jak bój.
    if (!wWidelkach && !bojGlowny(slot) && !liczonyPauza(slot) && !liczonyDwuboj(slot) && !poCyklu) {
      const przelaczTryb = el("button", `mikro ${slot.trybCiezaru === "licz z RPE" ? "wlaczony" : ""}`, "R");
      przelaczTryb.title = slot.trybCiezaru === "licz z RPE"
        ? "Wróć do trybu z planu (ciężar trzymany z bloku)"
        : "Licz ciężar z RPE co tydzień — sztanga schodzi, gdy przybywa powtórzeń";
      przelaczTryb.onclick = () => {
        if (slot.trybCiezaru === "licz z RPE") delete slot.trybCiezaru;
        else slot.trybCiezaru = "licz z RPE";
        zapiszPozniej();
        rysujDni();
      };
      strzalki.append(przelaczTryb);
    }
    // ↗ — RPE 7,5 → 10 przy stałych powtórzeniach (trener, 17.10.2026: „przyda
    // mi się do ćwiczeń, w których będę chciał zostawić daną liczbę powtórzeń
    // i progresować ciężarem”). Tylko przy ćwiczeniach na kilogramy; dwubój
    // ma procenty, nie RPE.
    if (!wWidelkach && !poCyklu && rpeRosnaceMozliwe(slot)) {
      const wlaczone = maRpeRosnace(slot);
      const rosnace = el("button", `mikro ${wlaczone ? "wlaczony" : ""}`, "↗");
      rosnace.title = wlaczone
        ? "Zdejmij RPE 7,5 → 10 — RPE, powtórzenia i tryb ciężaru wracają do stanu sprzed ↗"
        : `RPE 7,5 → 10 od T1 do T${liczbaTygodni(obraz.zapisany.plan)}, ciężar liczony z RPE, powtórzenia stałe — progresja ciężarem`;
      rosnace.setAttribute("aria-label", rosnace.title);
      rosnace.onclick = () => przelaczRpeRosnace(slot);
      strzalki.append(rosnace);
    }
    // ± — przesunięcie powtórzeń całej progresji od T1 (19.10.2026). Nie przy
    // bojach, pauzowanych i dwuboju: mają własną periodyzację.
    if (!wWidelkach && !poCyklu && przesuniecieMozliwe(slot)) {
      const przesuniecie = slot.przesunieciePowtorzen ?? 0;
      const plusMinus = el("button", `mikro ${przesuniecie ? "wlaczony" : ""}`, "±");
      plusMinus.title = przesuniecie
        ? `Powtórzenia przesunięte o ${zeZnakiemPowt(przesuniecie)} — kliknij, żeby zmienić albo wrócić do planu`
        : "Przesuń powtórzenia: wpisujesz T1, pozostałe tygodnie idą o tyle samo";
      plusMinus.setAttribute("aria-label", plusMinus.title);
      plusMinus.onclick = () => przesunPowtorzenia(slot);
      strzalki.append(plusMinus);
    }
    if (!poCyklu && widelkiMozliwe(slot)) {
      const w = el("button", `mikro ${wWidelkach ? "wlaczony" : ""}`, "W");
      w.title = wWidelkach ? `Widełki ${slot.widelki.od}–${slot.widelki.do} powtórzeń — kliknij, żeby zmienić albo wyłączyć`
        : "Widełki: najpierw powtórzenia, potem ciężar (np. 8–12) — o podwyżce decyduje wynik klienta";
      w.setAttribute("aria-label", w.title);
      w.onclick = () => otworzWidelki(slot);
      strzalki.append(w);
    }
    komorkaLp.append(strzalki);
  }
  if (jestTopSetem(slot)) {
    // Sam przycisk „T" nie mówi, że TOP SET tu stoi — dopiero ramka po
    // włączeniu, i to drobna. Znacznik przy Lp. mówi to wprost.
    const znacznik = el("span", "znacznik-topset", "TS");
    znacznik.title = "To ćwiczenie ma TOP SET";
    numer.append(znacznik);
  }
  if (wWidelkach) {
    const znacznik = el("span", "znacznik-tryb znacznik-widelki", `${slot.widelki.od}–${slot.widelki.do}`);
    znacznik.title = "Widełki: klient dokłada powtórzenia na tym samym ciężarze, a po dojściu do górnej liczby we wszystkich seriach ciężar rośnie";
    numer.append(znacznik);
  }
  if (!wWidelkach && liczonyPauza(slot)) {
    const znacznik = el("span", "znacznik-tryb znacznik-pauza", "P");
    znacznik.title = "Pauzowane — własna progresja z Twojej periodyzacji: "
      + "cz.1 jak Blok I, cz.2 jak Blok II, T6 jak T5. „G” zrobi z niego zwykły bój.";
    numer.append(znacznik);
  }
  if (liczonyDwuboj(slot)) {
    const znacznik = el("span", "znacznik-tryb znacznik-dwuboj", "D");
    znacznik.title = "Dwubój — ciężar z % 1RM: cz.1 blok objętościowy, cz.2 intensyfikujący "
      + "(hipertrofia: objętościowy). Zamiast RPE wpisujesz procent. „G” zrobi z niego zwykły bój.";
    numer.append(znacznik);
  }
  if (!wWidelkach && slot.przesunieciePowtorzen && przesuniecieMozliwe(slot)) {
    const znacznik = el("span", "znacznik-tryb", `powt. ${zeZnakiemPowt(slot.przesunieciePowtorzen)}`);
    znacznik.title = `Powtórzenia przesunięte o ${zeZnakiemPowt(slot.przesunieciePowtorzen)} względem progresji z planu`;
    numer.append(znacznik);
  }
  if (wWidelkach) { /* tryb ciężaru widełek mówi znacznik wyżej */ }
  else if (maRpeRosnace(slot)) {
    const znacznik = el("span", "znacznik-tryb", "RPE↗");
    znacznik.title = `RPE 7,5 → 10 od T1 do T${liczbaTygodni(obraz.zapisany.plan)}, powtórzenia stałe — ciężar rośnie z RPE`;
    numer.append(znacznik);
  } else if (slot.trybCiezaru === "licz z RPE") {
    const znacznik = el("span", "znacznik-tryb", "RPE");
    znacznik.title = "Ciężar liczony z RPE co tydzień, nie trzymany z bloku";
    numer.append(znacznik);
  }
  wiersz.append(komorkaLp);

  // ── ćwiczenie: wybór z listy, nigdy wpisywanie ──
  // Lista w wierszu: BAZA trenera (z filtrem szkieletu). Ćwiczenia z bibliotek
  // filmów (kilka tysięcy) — przez wyszukiwarkę: 🔎 obok listy albo ostatnia
  // pozycja listy. Lista z tysiącami pozycji w każdym wierszu byłaby nie do
  // przewinięcia i ciężka do narysowania na iPadzie.
  const komorkaCwiczenia = el("td", "cwiczenie");
  const wybor = el("select");
  const pustaOpcja = el("option", "", "— wybierz —");
  pustaOpcja.value = "";
  wybor.append(pustaOpcja);
  const dostepne = cwiczenia.filter((c) => !c.biblioteka && !zInnegoPlanu(c)
    && (!slot.kategoriaSzkieletu || wKategorii(c, slot.kategoriaSzkieletu)));
  for (const c of dostepne) {
    // ↺ — klient robił to ćwiczenie w innym cyklu (24.11.2026).
    const o = el("option", "", c.nazwa + znakStron(c) + dopisekWlasnego(c)
      + (obraz.historiaCwiczen?.[c.id] ? " ↺" : ""));
    o.value = c.id;
    wybor.append(o);
  }
  // Ćwiczenie spoza listy (spoza szkieletu albo z biblioteki) zostaje widoczne,
  // żeby zmiana szkieletu go nie gubiła. Dopisek tylko „(spoza szkieletu)”,
  // gdy kategoria nie pasuje do pozycji — „(biblioteka)” trener kazał zdjąć
  // (17.10.2026): skąd jest ćwiczenie, w planie nic nie zmienia.
  if (slot.cwiczenieId && !dostepne.some((c) => c.id === slot.cwiczenieId)) {
    const c = cwiczenie(slot.cwiczenieId);
    if (c) {
      const spoza = slot.kategoriaSzkieletu && !wKategorii(c, slot.kategoriaSzkieletu);
      const o = el("option", "", `${c.nazwa}${znakStron(c)}${spoza ? " (spoza szkieletu)" : ""}`);
      o.value = c.id;
      wybor.append(o);
    }
  }
  const SZUKAJ = "__szukaj__";
  const opcjaSzukaj = el("option", "", "🔎 Szukaj w całej bazie i bibliotekach filmów…");
  opcjaSzukaj.value = SZUKAJ;
  wybor.append(opcjaSzukaj);
  // Własne ćwiczenie (trener, 17.10.2026: „możliwość wpisywania własnej nazwy
  // ćwiczenia podczas tworzenia planu — razem z coeff, part, kategorią”) —
  // od 27.10.2026 także tylko do tego planu, bez dopisywania do bazy.
  const JEDNORAZOWE = "__jednorazowe__";
  const opcjaJednorazowe = el("option", "", "＋ Ćwiczenie tylko do tego planu…");
  opcjaJednorazowe.value = JEDNORAZOWE;
  const WLASNE = "__wlasne__";
  const opcjaWlasne = el("option", "", "＋ Własne ćwiczenie do bazy…");
  opcjaWlasne.value = WLASNE;
  wybor.append(opcjaJednorazowe, opcjaWlasne);
  wybor.value = slot.cwiczenieId ?? "";
  const ustaw = (id) => {
    const poprzednie = slot.cwiczenieId;
    slot.cwiczenieId = id || null;
    // Uwaga należy do ćwiczenia — pusty wiersz jej nie trzyma (nie wróci przy następnym).
    if (!id) { delete slot.uwaga; widelkiPoZmianieCwiczenia(slot); }
    zapytajOPodmiane(slot, poprzednie);
    zapiszPozniej(`${slot.lp?.replace(/\.$/, "") || "ćwiczenie"} · ${id ? cwiczenie(id)?.nazwa ?? id : "usunięte ćwiczenie"}`);
    /*
     * Przerysowanie od razu, nie po powrocie z serwera.
     *
     * Wybranie ćwiczenia zmienia układ tabeli: wiersz przestaje być pusty
     * i dostaje pola parametrów, a pod nim ma się pojawić następny wolny.
     * Dotąd działo się to dopiero po zapisie — 350 ms zwłoki plus droga do
     * serwera i z powrotem. Na laptopie w tej samej sieci nie było tego widać;
     * na iPadzie, przez internet, trener zdążył uznać, że nic się nie stało,
     * i szukał wiersza przełączając tygodnie tam i z powrotem.
     *
     * Liczby (ciężar, stres) dojdą chwilę później, razem z odpowiedzią —
     * ale wiersz, o który chodzi, jest natychmiast.
     */
    rysujDni();
  };
  const wlasne = (nazwa = "", jednorazowe = false) => otworzFormularzCwiczenia({
    api, cwiczenia, kategorie: KATEGORIE, kategoria: slot.kategoriaSzkieletu ?? "", nazwa,
    jednorazowe, planId: obraz.zapisany.id,
    naZapis: (c) => { dolaczCwiczenie(c); ustaw(c.id); },
  });
  const szukaj = () => otworzWyszukiwarke({
    cwiczenia: cwiczenia.filter((c) => !zInnegoPlanu(c)), kategorie: KATEGORIE, kategoria: slot.kategoriaSzkieletu ?? "",
    wybraneId: slot.cwiczenieId, api, naWybor: ustaw, naWlasne: wlasne,
  });
  czyscKlawiszem(wybor, slot.positionId, "td.cwiczenie select", () => ustaw(""));
  wybor.onchange = () => {
    if (wybor.value === SZUKAJ) {
      wybor.value = slot.cwiczenieId ?? "";
      szukaj();
      return;
    }
    if (wybor.value === WLASNE || wybor.value === JEDNORAZOWE) {
      const jednorazowe = wybor.value === JEDNORAZOWE;
      wybor.value = slot.cwiczenieId ?? "";
      wlasne("", jednorazowe);
      return;
    }
    ustaw(wybor.value);
  };
  const lupa = el("button", "szukaj-cwiczenia", "🔎");
  lupa.type = "button";
  lupa.title = "Szukaj ćwiczenia w całej bazie i w bibliotekach filmów";
  lupa.setAttribute("aria-label", "Szukaj ćwiczenia");
  lupa.onclick = szukaj;
  // ▶ — filmy wybranego ćwiczenia jednym dotknięciem (trener, 10.10.2026:
  // „szybsza możliwość zobaczenia, jakie filmy są załączone do wybranych
  // ćwiczeń”). Liczba = ile nagrań w karcie; bez filmu przycisk jest
  // wyszarzony, w pustym wierszu niewidoczny — kolumna się nie przesuwa.
  const wybrane = cwiczenie(slot.cwiczenieId);
  const filmy = opisFilmow(wybrane);
  const film = el("button", "filmy-cwiczenia", filmy?.etykieta ?? "▶");
  film.type = "button";
  if (filmy) {
    film.title = filmy.tytul;
    film.setAttribute("aria-label", `${filmy.tytul}: ${wybrane.nazwa}`);
    film.onclick = () => podgladFilmow(wybrane.id, film, api);
  } else {
    film.disabled = true;
    film.title = wybrane ? "To ćwiczenie nie ma filmu" : "";
    if (!wybrane) film.classList.add("pusty");
    film.setAttribute("aria-label", wybrane ? "Brak filmu" : "Najpierw wybierz ćwiczenie");
  }
  // 🗑 — usunięcie ćwiczenia z pozycji, z pytaniem (trener, 17.10.2026:
  // „chciałbym możliwość usuwania wybranych ćwiczeń … przycisk x albo kosz,
  // może być z pytaniem o potwierdzenie”). W pustym wierszu niewidoczny —
  // kolumna się nie przesuwa.
  const usun = el("button", "usun-cwiczenie", "🗑");
  usun.type = "button";
  if (wybrane) {
    usun.title = `Usuń „${wybrane.nazwa}” z tej pozycji`;
    usun.setAttribute("aria-label", `Usuń ćwiczenie: ${wybrane.nazwa}`);
    usun.onclick = () => usunZPozycji(slot);
  } else {
    usun.disabled = true;
    usun.tabIndex = -1;
    usun.classList.add("pusty");
  }
  // 💬 — uwaga dla klienta do tego ćwiczenia (trener, 30.10.2026). Podświetlona,
  // gdy uwaga jest; w pustym wierszu niewidoczna — kolumna się nie przesuwa.
  const uwaga = el("button", `uwaga-cwiczenia ${wybrane && slot.uwaga ? "jest" : ""}`, "💬");
  uwaga.type = "button";
  if (wybrane) {
    uwaga.title = slot.uwaga ? `Uwaga dla klienta: ${slot.uwaga}\n\nKliknij, żeby zmienić albo usunąć`
      : "Dodaj uwagę dla klienta do tego ćwiczenia";
    uwaga.setAttribute("aria-label", `${slot.uwaga ? "Zmień uwagę" : "Dodaj uwagę"} do ćwiczenia: ${wybrane.nazwa}`);
    uwaga.onclick = () => edytujUwage(slot);
  } else {
    uwaga.disabled = true;
    uwaga.tabIndex = -1;
    uwaga.classList.add("pusty");
  }
  const rzad = el("div", "wybor-cwiczenia");
  rzad.append(wybor, lupa, film, uwaga, usun);
  // ✎ przy każdym ćwiczeniu — poprawka pól (zmiana idzie do każdego planu
  // z nim). Do 30.10.2026 tylko przy własnych; trener: „dodaj mi możliwość
  // edytowania wszystkich ćwiczeń tak, jak mogę edytować te swoje”. Ćwiczenie
  // z arkusza albo biblioteki dostaje poprawkę jak z ekranu „Baza ćwiczeń”.
  if (wybrane) {
    const edytuj = el("button", `edytuj-wlasne ${wybrane.wlasne ? "wlasne" : ""}`, "✎");
    edytuj.type = "button";
    edytuj.title = wybrane.jednorazowe
      ? "Popraw ćwiczenie tylko do tego planu (nazwa, kategoria, coeff, progresja… albo przenieś do bazy)"
      : wybrane.wlasne ? "Popraw własne ćwiczenie (nazwa, kategoria, coeff, progresja…)"
      : "Popraw ćwiczenie (kategoria, coeff, progresja…) — zmiana obejmie każdy plan z nim";
    edytuj.setAttribute("aria-label", `Popraw ćwiczenie: ${wybrane.nazwa}`);
    edytuj.onclick = () => otworzFormularzCwiczenia({
      api, cwiczenia, kategorie: KATEGORIE, cwiczenie: wybrane, planId: wybrane.wlasne ? obraz.zapisany.id : null,
      naZapis: (c) => {
        dolaczCwiczenie(c);
        rysujDni();
        // Coeff, progresja czy skok zmieniają ciężary i stres — przeliczy je serwer.
        zapiszPozniej(`${c.wlasne ? "własne " : ""}ćwiczenie · ${c.nazwa}`);
      },
    });
    rzad.append(edytuj);
  }
  komorkaCwiczenia.append(rzad);
  // Uwaga widoczna w wierszu — jedna linijka, ucięta; dotknięcie otwiera całą.
  if (wybrane && slot.uwaga) {
    const podglad = el("button", "uwaga-podglad");
    podglad.type = "button";
    podglad.title = "Uwaga dla klienta — kliknij, żeby zmienić";
    podglad.append(el("span", "ikona", "💬"), el("span", "tekst", slot.uwaga.replace(/\s*\n\s*/g, " · ")));
    podglad.onclick = () => edytujUwage(slot);
    komorkaCwiczenia.append(podglad);
  }
  // Notatki i nagrania klienta przy tym ćwiczeniu (29.11.2026): z tego
  // tygodnia wprost, z innych tygodni — w dymku.
  const odKl = wybrane ? {
    notatki: (obraz.odKlienta?.notatki ?? []).filter((n) => n.positionId === slot.positionId),
    nagrania: (obraz.odKlienta?.nagrania ?? []).filter((n) => n.positionId === slot.positionId),
  } : null;
  if (odKl && (odKl.notatki.length || odKl.nagrania.length)) {
    /*
     * Notatki z tygodniem (12.12.2026). Trener: „żeby w tym miejscu dało się
     * odczytać notatkę klienta z informacją, w którym tygodniu ją dodał” —
     * dotąd z innych tygodni było tylko „1 notatka klienta”. Każda w osobnej
     * linijce: najpierw z wybranego tygodnia, potem od najnowszego; długa —
     * dwie linijki, dotknięcie rozwija całą.
     */
    const notatki = [...odKl.notatki].sort((x, y) => (x.tydzien === tydzien ? -1 : y.tydzien === tydzien ? 1 : 0)
      || y.data.localeCompare(x.data));
    for (const n of notatki) {
      const w = el("div", `od-klienta-w-planie notatka-w-planie${n.tydzien === tydzien ? " ten-tydzien" : ""}`);
      w.append(el("strong", "", `📝 ${n.numer ? `T${n.numer}` : tNr(n.tydzien)}${n.tydzien === tydzien ? " (ten tydzień)" : ""}: `),
        document.createTextNode(n.tekst.replace(/\s*\n\s*/g, " · ")));
      if (n.odpowiedz) w.append(el("span", "odpisano", " · ↩ odpisałeś"));
      w.title = `Notatka klienta z tygodnia ${n.numer ?? n.tydzien}, ${dataKrotko(n.data)} — kliknij, żeby rozwinąć`
        + (n.odpowiedz ? `\nTwoja odpowiedź: ${n.odpowiedz}` : "");
      w.onclick = () => w.classList.toggle("rozwinieta");
      komorkaCwiczenia.append(w);
    }
    if (odKl.nagrania.length) {
      const nagraniaTu = odKl.nagrania.filter((n) => n.tydzien === tydzien).length;
      const bezKom = odKl.nagrania.filter((n) => !n.komentarz && !n.ocena && !n.odpowiedzi?.length).length;
      const linia = el("div", "od-klienta-w-planie",
        `🎥 ${odKl.nagrania.length} ${odmiana(odKl.nagrania.length, ["nagranie", "nagrania", "nagrań"])}`
          + ` (${[...new Set(odKl.nagrania.map((n) => `T${n.numer}`))].join(", ")})`
          + (nagraniaTu ? ` · w ${tNr(tydzien)}: ${nagraniaTu}` : "") + (bezKom ? ` · ${bezKom} bez komentarza` : ""));
      linia.title = "Nagrania — w profilu klienta, Analiza → „Notatki i nagrania klienta”.";
      komorkaCwiczenia.append(linia);
    }
  }
  // Klient robił to ćwiczenie w innym cyklu (24.11.2026): kiedy, ostatni
  // ciężar i 1RM — pod nazwą, szczegóły w dymku.
  const historiaCw = wybrane ? obraz.historiaCwiczen?.[slot.cwiczenieId] : null;
  if (historiaCw) {
    const h = el("div", "historia-cwiczenia", opisHistoriiCwiczenia(historiaCw));
    h.title = szczegolyHistoriiCwiczenia(historiaCw);
    komorkaCwiczenia.append(h);
  }
  // Na iPadzie w pionie i telefonie kolumny stresu nie ma — liczba pod nazwą.
  if (wybrane && wyliczony?.cwiczenie && wyliczony.stres) {
    komorkaCwiczenia.append(el("span", "stres-pod-nazwa", `stres ${liczba(wyliczony.stres.calkowity, 2)}`));
  }
  wiersz.append(komorkaCwiczenia);

  // ── kategoria szkieletu ──
  const komorkaSzkieletu = el("td", "szkielet");
  const wyborSzkieletu = el("select");
  const bezKategorii = el("option", "", "— pełna baza —");
  bezKategorii.value = "";
  wyborSzkieletu.append(bezKategorii);
  for (const k of KATEGORIE) {
    const o = el("option", "", k);
    o.value = k;
    wyborSzkieletu.append(o);
  }
  wyborSzkieletu.value = slot.kategoriaSzkieletu ?? "";
  wyborSzkieletu.onchange = () => {
    slot.kategoriaSzkieletu = wyborSzkieletu.value || null;
    zapiszPozniej();
  };
  czyscKlawiszem(wyborSzkieletu, slot.positionId, "td.szkielet select", () => {
    slot.kategoriaSzkieletu = null;
    zapiszPozniej(`${slot.lp?.replace(/\.$/, "") || "pozycja"} · bez kategorii`);
    rysujDni();   // lista ćwiczeń w wierszu przestaje być zawężona kategorią
  });
  komorkaSzkieletu.append(wyborSzkieletu);
  wiersz.append(komorkaSzkieletu);

  if (pusty) {
    wiersz.append(el("td", ""), el("td", ""), el("td", ""), el("td", ""), el("td", ""));
    return wiersz;
  }

  slot.tygodnie ??= {};
  slot.tygodnie[tydzien] ??= {};
  const parametry = slot.tygodnie[tydzien];
  const poleLiczbowe = (wartosc, przypisz, krok = "1", zastepczy = "") => {
    const komorka = el("td", "liczba");
    const input = el("input");
    input.type = "number"; input.step = krok; input.min = "0";
    input.value = wartosc ?? "";
    input.placeholder = zastepczy;
    input.onchange = () => {
      przypisz(input.value === "" ? undefined : Number(input.value));
      zapiszPozniej();
    };
    komorka.append(input);
    return komorka;
  };

  // Puste pole = licz automatem; szara podpowiedź pokazuje, co z tego wychodzi.
  // Musi to być liczba **policzona**, nie wpisana tu na sztywno: wcześniej
  // przy seriach stało „3", a bój główny liczył się z sześciu — trener widział
  // w podpowiedzi jedno, klient na telefonie dostawał drugie.
  wiersz.append(poleLiczbowe(
    parametry.serie,
    (v) => { parametry.serie = v; },
    "1",
    String(wyliczony?.serie ?? ""),
  ));
  const komorkaPowt = wyliczony?.widelki ? komorkaZakresu(slot, wyliczony) : poleLiczbowe(
    parametry.powtorzenia,
    (v) => { parametry.powtorzenia = v; },
    "1",
    String(wyliczony?.powtorzenia ?? ""),
  );
  // Ćwiczenie na czas (27.10.2026): w tym polu sekundy utrzymania; ocena
  // klienta zmienia je w kolejnych tygodniach krokiem rosnącym z czasem.
  if (wyliczony?.widelki) { /* zakres, nie pole */ }
  else if (wyliczony?.cwiczenie?.progresja === "czas") {
    komorkaPowt.classList.add("czas");
    komorkaPowt.title = "Czas utrzymania w sekundach. „Za trudne” u klienta skraca go w kolejnych tygodniach "
      + "(5 s → 4 s, 45 s → 40 s), „za łatwe” wydłuża.";
    komorkaPowt.append(el("span", "jednostka", "s"));
  } else if (wyliczony?.cwiczenie?.naprzemienne && wyliczony.powtorzenia > 0) {
    // Naprzemienne (20.11.2026): liczba łącznie, zawsze parzysta — obok ile na stronę.
    komorkaPowt.classList.add("naprzemienne");
    komorkaPowt.title = "Naprzemienne: powtórzenia łącznie na obie strony, zawsze parzyste — "
      + "nieparzysta liczba idzie w górę, 13 → 14. Z ciężarem progresja dokłada po 1 na stronę: 12 · 14 · 16.";
    komorkaPowt.append(el("span", "jednostka", `${wyliczony.powtorzenia / 2}/str.`));
  }
  wiersz.append(komorkaPowt);
  // Dwubój (16.10.2026): w kolumnie RPE procent 1RM — z niego idzie ciężar.
  const dwuboj = wyliczony?.dwuboj || liczonyDwuboj(slot);
  const komorkaRpe = dwuboj
    ? poleLiczbowe(parametry.procent, (v) => { parametry.procent = v; }, "1",
      String(wyliczony?.procent1RM ?? ""))
    // RPE co 0,5 (24.11.2026) — 7,3 zapisuje się jako 7,5, jak w tabeli.
    : poleLiczbowe(parametry.rpe, (v) => { parametry.rpe = v === undefined ? v : Math.round(v * 2) / 2; },
      "0.5", String(wyliczony?.rpe ?? ""));
  komorkaRpe.classList.add("rpe");
  if (dwuboj) {
    komorkaRpe.classList.add("procent");
    komorkaRpe.title = "% 1RM w tym tygodniu. Puste = z tabeli dwuboju.";
    komorkaRpe.append(el("span", "jednostka", "%"));
  }
  wiersz.append(komorkaRpe);

  const komorkaC = komorkaCiezaru(parametry, wyliczony);
  const zrobione = zrobioneWTygodniu(slot);
  if (zrobione) komorkaC.append(zrobione);
  wiersz.append(komorkaC);

  // Stres ćwiczenia w tym tygodniu (23.11.2026, trener: „dodaj liczbę stresu
  // przy każdym ćwiczeniu w tabeli planu” — jak cyferki w arkuszu): całkowity
  // wyraźnie, centralny i obwodowy drobno pod nim.
  const s = wyliczony?.cwiczenie ? wyliczony.stres : null;
  const komorkaStresu = el("td", "stres");
  if (s) {
    komorkaStresu.append(el("span", "stres-calkowity", liczba(s.calkowity, 2)),
      el("span", "stres-skladowe", `c ${liczba(s.centralny, 2)}`),
      el("span", "stres-skladowe", `o ${liczba(s.obwodowy, 2)}`));
    komorkaStresu.title = `Stres w ${tNr(tydzien)}: całkowity ${liczba(s.calkowity, 2)}, `
      + `centralny ${liczba(s.centralny, 2)}, obwodowy ${liczba(s.obwodowy, 2)}`;
  }
  wiersz.append(komorkaStresu);

  return wiersz;
}
