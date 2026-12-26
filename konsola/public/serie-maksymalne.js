/**
 * Serie maksymalne, z których liczy się 1RM, i tydzień maksów na końcu cyklu.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, el, liczba, RZYMSKIE } from "./wspolne.js";
import { obraz } from "./stan.js";
import { znacznikDnia } from "./realizacja.js";
import { cwiczenie } from "./katalog-cwiczen.js";
import { ostatniRoboczy, tNr, TYDZIEN_MAKSOW, wyliczonyTydzienNr } from "./tygodnie-planu.js";
import { zapiszPozniej } from "./zapis-planu.js";

/** Tabela RPE kończy się na piętnastu powtórzeniach — tyle, co POWT_MAX w silniku. */
const MAKS_POWTORZEN_SERII = 15;

/**
 * Dlaczego przy tym ćwiczeniu nie ma serii maksymalnej. Te same zdania, co
 * `dlaczegoBezSeriiMaksymalnej` w silniku — przeglądarka nie importuje modułów
 * silnika, więc jedno powtórzenie jest tu ceną za brak zaplecza budującego.
 */
const POWODY_BEZ_SERII = {
  "masa ciała": "Ćwiczenie na masie ciała — nie ma czego zmierzyć ani dołożyć.",
  "czas": "Ćwiczenie na czas — liczy się utrzymanie pozycji, nie kilogramy.",
  "dystans": "Ćwiczenie na dystans — liczy się odległość, nie kilogramy.",
  "ręczne ustawienie": "Ciężar do tego ćwiczenia ustala się wprost, nie z 1RM.",
};
const POWOD_GUMY = "Ćwiczenie z gumą — opór dobiera się gumą, nie kilogramami.";

/**
 * Tydzień maksów — jeden dzień, 1 × 1 @ RPE 10 w zaznaczonych bojach.
 *
 * Domyślnie zaznaczone są przysiady, wyciskanie leżąc i martwe ciągi z planu
 * (lista od TOP SETU). Trener może odznaczyć albo dołożyć każde ćwiczenie na
 * kilogramy. Wynik klienta wchodzi do nowej wersji planu jako seria
 * maksymalna — dlatego stoi tu obok obecnego 1RM.
 */
export function rysujTydzienMaksow(kontener, t8) {
  const plan = obraz.zapisany.plan;
  const blok = el("section", "dzien maksy");
  const naglowek = el("div", "dzien-naglowek");
  const stanDnia = znacznikDnia(TYDZIEN_MAKSOW, 1);
  naglowek.append(el("span", "tytul", "Dzień maksów"), ...(stanDnia ? [stanDnia] : []),
    el("span", "suma", "1 × 1 @ RPE 10 · wszystkie boje jednego dnia"));
  blok.append(naglowek);
  blok.append(el("p", "wskazowka opis-po-cyklu",
    "Zaznacz boje do sprawdzenia. Klient robi rozgrzewkę i jedno powtórzenie na maksa. "
    + "Wynik wejdzie do nowej wersji planu jako seria maksymalna."));

  const wybrane = t8.sloty.map((s) => s.cwiczenie.id);
  // Kandydaci: ćwiczenia z T6 (po podmianach), po razie, tylko na kilogramy.
  const kandydaci = [];
  for (const s of wyliczonyTydzienNr(ostatniRoboczy(obraz.zapisany.plan)).sloty) {
    const c = s.cwiczenie;
    if (!c || c.progresja in POWODY_BEZ_SERII || s.ciezar === "guma"
      || kandydaci.some((k) => k.id === c.id)) continue;
    kandydaci.push({ id: c.id, nazwa: c.nazwa, oneRM: s.oneRM, positionId: s.positionId });
  }
  if (kandydaci.length === 0) {
    blok.append(el("p", "wskazowka", "W planie nie ma ćwiczeń na kilogramy do zmaksowania."));
  }

  const tabela = el("table", "sloty maksy");
  const glowa = el("tr");
  for (const [tekst, klasa] of [["", ""], ["Bój", ""], ["1RM teraz", ""], ["Wynik klienta", ""]]) {
    glowa.append(el("th", klasa, tekst));
  }
  tabela.append(el("thead"));
  tabela.firstChild.append(glowa);
  const cialo = el("tbody");
  for (const k of kandydaci) {
    const wiersz = el("tr", wybrane.includes(k.id) ? "wybrany" : "");
    const pole = el("input");
    pole.type = "checkbox";
    pole.checked = wybrane.includes(k.id);
    pole.setAttribute("aria-label", `Maksuj: ${k.nazwa}`);
    pole.onchange = () => {
      // Kolejność prób jak w planie — zwykle przysiad, wyciskanie, martwy.
      plan.cwiczeniaMaksow = kandydaci
        .filter((x) => (x.id === k.id ? pole.checked : wybrane.includes(x.id)))
        .map((x) => x.id);
      zapiszPozniej();
    };
    const zaznacz = el("td", "");
    zaznacz.append(pole);
    const wSlot = t8.sloty.find((s) => s.cwiczenie.id === k.id);
    const oneRM = typeof wSlot?.ciezar === "number" ? wSlot.ciezar : k.oneRM;
    const wynik = (obraz.zapisany.wykonania ?? []).find((w) => w.tydzien === TYDZIEN_MAKSOW
      && w.cwiczenieId === k.id && w.ciezarWykonany);
    wiersz.append(zaznacz, el("td", "cwiczenie", k.nazwa),
      el("td", "ciezar", oneRM ? `${liczba(oneRM)} kg` : "brak 1RM"),
      el("td", "", wynik
        ? `${liczba(wynik.ciezarWykonany)} kg × ${wynik.powtorzeniaWykonane ?? "—"}` : "—"));
    cialo.append(wiersz);
  }
  tabela.append(cialo);
  blok.append(tabela);
  kontener.append(blok);
}

// Panel serii maksymalnych zależy od tego, jakie ćwiczenia są w planie — więc
// musi się odświeżać po każdej zmianie doboru, nie tylko przy otwarciu planu.
// Przebudowa całości zabrałaby jednak fokus temu, kto właśnie wpisuje ciężar,
// dlatego przy niezmienionym zestawie ćwiczeń odświeża się samo 1RM.
let podpisSerieMax = null;

export function rysujSerieMax(pelne = false) {
  const kontener = $("#serie-max");

  const uzyte = [...new Set(obraz.zapisany.plan.sloty
    .map((s) => s.cwiczenieId).filter(Boolean))];
  const podpis = `${obraz.zapisany.id}|${uzyte.join(",")}`;
  if (!pelne && podpis === podpisSerieMax) {
    odswiezObliczone1RM(kontener);
    return;
  }
  podpisSerieMax = podpis;
  kontener.replaceChildren();

  if (uzyte.length === 0) {
    kontener.append(el("p", "wskazowka", "Najpierw dobierz ćwiczenia."));
    return;
  }

  for (const id of uzyte) {
    const c = cwiczenie(id);
    if (!c) continue;
    const istniejaca = obraz.zapisany.plan.serieMaksymalne.find((s) => s.cwiczenieId === id);

    const wiersz = el("div", "serie-max-wiersz");
    wiersz.dataset.cwiczenie = id;
    wiersz.append(el("div", "nazwa", c.nazwa));

    /*
     * Ćwiczenia, przy których seria maksymalna nic nie policzy.
     *
     * Zgłoszone z używania: wpisana seria przy „SLDL balance" i „Dead bug
     * izo + OH" nie dawała ciężaru, a nigdzie nie było napisane dlaczego.
     * Wygląda to jak awaria, a jest zgodne z BAZĄ — więc wiersz mówi to
     * wprost i dopowiada, co zrobić zamiast.
     */
    const bezSerii = c.guma ? POWOD_GUMY : POWODY_BEZ_SERII[c.progresja];
    if (bezSerii) {
      const powod = el("div", "powod-bez-serii", bezSerii
        + (c.progresja === "ręczne ustawienie" && !c.guma
          ? " Wpisz kilogramy wprost w kolumnie Ciężar."
          : ""));
      wiersz.append(powod);
      wiersz.classList.add("bez-serii");
      kontener.append(wiersz);
      continue;
    }

    // Seria maksymalna ma sens tylko w komplecie: sam ciężar bez powtórzeń
    // niczego nie liczy. Dlatego stan czyta się z obu pól wiersza naraz —
    // gdyby każde pole zapisywało się osobno, pierwsze kasowałoby drugie.
    const zmien = () => {
      const [wCiezar, wPowt] = [...wiersz.querySelectorAll("input")]
        .map((i) => (i.value === "" ? 0 : Number(i.value)));
      const pozostale = obraz.zapisany.plan.serieMaksymalne
        .filter((s) => s.cwiczenieId !== id);
      obraz.zapisany.plan.serieMaksymalne = wCiezar > 0 && wPowt > 0
        ? [...pozostale, { cwiczenieId: id, ciezar: wCiezar, powtorzenia: wPowt }]
        : pozostale;
      zapiszPozniej();
    };

    for (const [wartosc, tytul] of [
      [istniejaca?.ciezar, "kg"], [istniejaca?.powtorzenia, "powt."],
    ]) {
      const input = el("input");
      input.type = "number"; input.min = "0"; input.placeholder = tytul;
      input.title = tytul;
      // Tabela RPE kończy się na piętnastu powtórzeniach. Powyżej nie ma
      // z czego policzyć 1RM, więc lepiej zatrzymać to przy polu.
      if (tytul === "powt.") {
        input.max = String(MAKS_POWTORZEN_SERII);
        input.title = `Seria maksymalna do ${MAKS_POWTORZEN_SERII} powtórzeń — `
          + "przy większej liczbie dołóż kilogramów.";
      }
      input.value = wartosc || "";
      input.onchange = zmien;
      wiersz.append(input);
    }

    wiersz.append(el("div", "rm", tekst1RM(id)));

    /*
     * 1RM, którego nikt nie zmierzył serią do odmowy: klient zaczął cykl od
     * razu i dobrał ciężar według RPE, a z pierwszej serii policzył się plan.
     * W polach stoi „1RM × 1" — prawda dla silnika i dla arkusza, ale bez tego
     * zdania wyglądałoby jak seria, której nie było. Nadpisanie pól zamienia
     * wpis w zwykłą serię maksymalną i zdanie znika.
     */
    const k = istniejaca?.kalibracja;
    if (k) {
      const bezZera = (n) => liczba(n).replace(",0", "");
      wiersz.append(el("div", "kalibracja-zrodlo",
        `z serii roboczej klienta: ${bezZera(k.ciezar)} kg × ${k.powtorzenia} `
        + `przy RPE ${bezZera(k.rpe)} · ${tNr(k.tydzien)}, dzień ${RZYMSKIE[k.dzien - 1] ?? k.dzien}`
        // Inny ciężar niż w planie w środku cyklu (17.10.2026) — od tego
        // tygodnia; wcześniejsze zostały przy starym 1RM.
        + (k.oneRMPrzed != null && k.ciezarPlanu != null
          ? ` (w planie było ${bezZera(k.ciezarPlanu)} kg) · od ${tNr(k.tydzien)} do końca planu, `
            + `wcześniej 1RM ${bezZera(k.oneRMPrzed)} kg`
          : "")));
    }
    // Wynik z tygodnia maksów poprzedniego cyklu — wszedł sam, bez przyjmowania.
    if (istniejaca?.zTygodniaMaksow != null && !k) {
      wiersz.append(el("div", "kalibracja-zrodlo",
        `z tygodnia maksów w cyklu ${istniejaca.zTygodniaMaksow}.0`));
    }
    kontener.append(wiersz);
  }
}

function tekst1RM(cwiczenieId) {
  // Obecne 1RM — z ostatniego tygodnia z tym ćwiczeniem. Po zmianie serią
  // w środku cyklu (17.10.2026) T1 zostaje przy starym.
  const wyliczony = [...obraz.wynik.tygodnie].reverse().map((t) => t.sloty
    .find((s) => s.cwiczenie?.id === cwiczenieId && s.oneRM)).find(Boolean)
    ?? obraz.wynik.tygodnie[0].sloty.find((s) => s.cwiczenie?.id === cwiczenieId);
  return wyliczony?.oneRM ? `${liczba(wyliczony.oneRM)}` : "—";
}

function odswiezObliczone1RM(kontener) {
  for (const wiersz of kontener.querySelectorAll(".serie-max-wiersz")) {
    wiersz.querySelector(".rm").textContent = tekst1RM(wiersz.dataset.cwiczenie);
  }
}
