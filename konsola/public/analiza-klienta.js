/**
 * Zakładka „Analiza” w profilu klienta: bieżący cykl, dziennik treningów
 * i historia przez kolejne cykle. Wydzielone z `app.js` (25.12.2026).
 */
import { $, dataKrotko, el, liczba, odmiana, RZYMSKIE } from "./wspolne.js";
import { kartoteka } from "./stan.js";
import { otworzPlan } from "./nawigacja.js";
import { rysujSkoki, rysujStresCwiczen } from "./analiza-stresu.js";
import { otworzHistorieCwiczenia } from "./historia-cwiczenia.js";
import { cyklNazwa, opisSerii, opisSerii1, szczegolyHistoriiCwiczenia } from "./opis-cwiczenia.js";
import { rysujRealizacje } from "./realizacja.js";
import { wykresStresu } from "./wykres-stresu.js";

/** Analiza, bieżący cykl: realizacja, ciężary i 1RM, oceny, stres, uwagi. */
export function rysujTeraz(t) {
  const puste = (id, tekst) => $(id).replaceChildren(el("p", "wskazowka", tekst));
  if (!t) {
    $("#teraz-tytul").textContent = "Bieżący cykl";
    for (const id of ["#teraz-realizacja", "#teraz-ciezary", "#teraz-oceny", "#teraz-stres", "#teraz-uwagi"]) {
      puste(id, "Klient nie ma jeszcze wysłanego planu ani wpisów z treningu.");
    }
    return;
  }
  const nazwa = t.nazwaPlanu ?? `${kartoteka.klient.nazwa} ${t.wersja}.0`;
  const tydzienCyklu = t.cykl?.tydzien ? ` · T${t.cykl.tydzien} z ${t.cykl.tygodni}`
    : t.cykl?.doStartu ? ` · start za ${t.cykl.doStartu} dni` : "";
  $("#teraz-tytul").textContent = `Bieżący cykl: ${nazwa}${tydzienCyklu}${t.aktywny ? "" : " (nie u klienta)"}`;

  // Realizacja — ta sama karta co przy planie, plus wejście do planu.
  const realizacja = $("#teraz-realizacja");
  rysujRealizacje(t.realizacja, realizacja, t.stres.plan);
  const otworz = el("button", "", "Otwórz plan");
  otworz.type = "button";
  otworz.onclick = () => otworzPlan(t.planId);
  realizacja.append(otworz);

  // Ciężary względem planu i zmiany 1RM w cyklu.
  const ciezary = $("#teraz-ciezary");
  ciezary.replaceChildren();
  if (t.ciezaryCwiczen.length === 0 && t.oneRMCwiczen.length === 0) {
    ciezary.append(el("p", "wskazowka", "W tym cyklu nie ma jeszcze serii z ciężarem, z których dałoby się policzyć 1RM."));
  }
  // Dwa osobne bloki (23.11.2026, trener: „te dwie sekcje bardzo zlewają się
  // ze sobą i są mało przejrzyste”): każdy z nagłówkiem i jednym zdaniem,
  // 1RM w kolumnach „na początku → najwyższy” ze zmianą w kolorze,
  // inne ciężary — znacznikami „lżej” / „ciężej”.
  const blok = (tytul, opis) => {
    const b = el("section", "blok-ciezarow");
    b.append(el("h3", "tytul-bloku", tytul), el("p", "opis-bloku", opis));
    ciezary.append(b);
    return b;
  };
  // 1RM z treningów bez RPE: pierwszy trening → najwyższy w cyklu (23.11.2026,
  // trener: „jeżeli na początku robiłem 100 × 4, a na końcu 105 × 3, to z tego
  // porównuj maxa, chyba że z top setu wyszło więcej — wtedy top set”).
  if (t.oneRMCwiczen.length > 0) {
    const b = blok("1RM z treningów",
      "Na początku cyklu → najwyższy w cyklu. Z ciężaru i powtórzeń, bez RPE (seria liczona jak do upadku); TOP SET i maksy — ciężar wprost.");
    const kg = (n) => `${liczba(n, 1)} kg`;
    const skad = (z) => `${z.rodzaj === "top set" ? "TOP SET " : z.rodzaj === "maksy" ? "maksy " : ""}`
      + `T${z.tydzien}: ${liczba(z.ciezar)} kg × ${z.powtorzenia}`;
    const komorka = (etykieta, wartosc, zrodlo) => {
      const k = el("div", "komorka-1rm");
      k.append(el("span", "etykieta-1rm", etykieta), el("strong", "wartosc-1rm", wartosc), el("span", "zrodlo-1rm", zrodlo));
      return k;
    };
    for (const c of t.oneRMCwiczen) {
      const proc = Math.round((c.najwyzszy.oneRM / c.poczatek.oneRM - 1) * 1000) / 10;
      const w = el("div", "wiersz-1rm");
      const strzalka = el("span", "strzalka-1rm", "→");
      strzalka.setAttribute("aria-hidden", "true");
      w.append(
        el("div", "nazwa-1rm", c.nazwa),
        komorka("na początku", kg(c.poczatek.oneRM), skad(c.poczatek.zrodlo)),
        strzalka,
        komorka("najwyższy", kg(c.najwyzszy.oneRM), skad(c.najwyzszy.zrodlo)),
        el("span", `zmiana-1rm ${proc > 0 ? "plus" : proc < 0 ? "minus" : "zero"}`,
          `${proc > 0 ? "+" : proc < 0 ? "−" : "±"}${liczba(Math.abs(proc), 1)}%`),
      );
      b.append(w);
    }
  }
  if (t.ciezaryCwiczen.length > 0) {
    const b = blok("Inny ciężar niż w planie",
      "Najcięższa seria treningu różniła się od ciężaru z planu tego tygodnia o ponad 2%.");
    for (const c of t.ciezaryCwiczen) {
      const w = el("div", "wiersz-odchylen");
      const znaczniki = el("div", "znaczniki-odchylen");
      if (c.lzej) znaczniki.append(el("span", "znacznik-odchylenia lzej", `lżej · ${c.lzej} z ${c.wpisow}`));
      if (c.ciezej) znaczniki.append(el("span", "znacznik-odchylenia ciezej", `ciężej · ${c.ciezej} z ${c.wpisow}`));
      w.title = `${c.wpisow} ${odmiana(c.wpisow, ["trening", "treningi", "treningów"])} z tym ćwiczeniem w cyklu`;
      w.append(el("div", "nazwa-1rm", c.nazwa), znaczniki);
      b.append(w);
    }
  }

  // Więcej z liczenia stresu (23.11.2026): ranking, zaplanowany a zrobiony, skoki.
  rysujStresCwiczen($("#teraz-stres-cwiczen"), t.stresCwiczen);
  rysujSkoki($("#teraz-skoki"), t.skoki);

  // Oceny: razem i ćwiczenia, przy których się powtarzają.
  const oceny = $("#teraz-oceny");
  oceny.replaceChildren();
  const { trudne, ok, latwe } = t.oceny;
  if (trudne + ok + latwe === 0) oceny.append(el("p", "wskazowka", "Brak ocen w tym cyklu."));
  else {
    oceny.append(el("p", "poziom-modulu", `${trudne}× za trudne · ${ok}× OK · ${latwe}× za łatwe`));
    for (const c of t.ocenyCwiczen.slice(0, 8)) {
      const w = el("div", "wiersz-miary");
      w.append(el("span", "etykieta etykieta-szeroka", c.nazwa));
      w.append(el("span", "wartosc", [c.trudne ? `${c.trudne}× trudne` : null, c.latwe ? `${c.latwe}× łatwe` : null]
        .filter(Boolean).join(" · ")));
      oceny.append(w);
    }
  }

  // Stres — ten sam wykres co przy planie.
  $("#teraz-stres").replaceChildren(wykresStresu({
    wynik: t.stres.wynik, plan: t.stres.plan, normy: kartoteka.normy, biezacy: null,
  }));

  // Uwagi do ćwiczeń, które klient widzi.
  const uwagi = $("#teraz-uwagi");
  uwagi.replaceChildren();
  if (t.uwagi.length === 0) uwagi.append(el("p", "wskazowka", "Brak uwag w planie."));
  for (const u of t.uwagi) {
    const p = el("p", "uwaga-profilu");
    p.append(el("b", "", `D${u.dzien} ${u.lp} ${u.nazwa}: `), document.createTextNode(u.uwaga));
    uwagi.append(p);
  }
}

/** Analiza, dziennik treningów: trening po treningu, od najnowszego, rozwijany. */
export function rysujDziennik(treningi) {
  const kontener = $("#dziennik-treningow");
  kontener.replaceChildren();
  if (treningi.length === 0) {
    kontener.append(el("p", "wskazowka", "Klient nie wpisał jeszcze żadnego treningu."));
    return;
  }
  kontener.append(el("p", "wskazowka", "Dotknij treningu, żeby zobaczyć serie. Plan — tak, jak stoi teraz "
    + "(po ocenach i zmianach). „lżej / ciężej” — najcięższa seria różni się od planu o ponad 2%."));
  for (const tr of treningi) {
    const blok = el("details", "trening-dziennika");
    const nazwa = tr.nazwaPlanu ?? `${tr.wersja}.0`;
    const trudne = tr.cwiczenia.filter((c) => c.feedback === "za trudne").length;
    const latwe = tr.cwiczenia.filter((c) => c.feedback === "za łatwe").length;
    const inne = tr.cwiczenia.filter((c) => c.roznica).length;
    const naglowek = el("summary", "");
    naglowek.append(
      el("span", "data", dataKrotko(tr.data)),
      el("span", "gdzie", `${nazwa} · T${tr.tydzien}${tr.rodzaj ? ` ${tr.rodzaj}` : ""} · dzień ${RZYMSKIE[tr.dzien - 1] ?? tr.dzien}`),
      el("span", `stan ${tr.domkniety ? "domkniety" : "zaczety"}`, tr.domkniety ? "✓ domknięty" : "◐ zaczęty"),
      el("span", "meta", [`${tr.cwiczenia.length} ćw.`, trudne ? `${trudne}× za trudne` : null,
        latwe ? `${latwe}× za łatwe` : null, inne ? `${inne}× inny ciężar` : null].filter(Boolean).join(" · ")),
    );
    blok.append(naglowek);
    const tabela = el("table", "tabela-dziennika");
    const gl = el("tr");
    for (const n of ["", "Ćwiczenie", "Zrobione", "Plan", "Ocena"]) gl.append(el("th", "", n));
    tabela.append(gl);
    for (const c of tr.cwiczenia) {
      const w = el("tr");
      const zrobione = el("td", "mono", opisSerii(c.serie) || "—");
      if (c.roznica) zrobione.append(el("span", `znacznik-roznicy ${c.roznica === "lżej" ? "lzej" : "ciezej"}`, c.roznica));
      if (c.topSet) {
        zrobione.append(el("div", "drobne-ts", `TOP SET ${c.topSet.kg ? `${liczba(c.topSet.kg)} kg` : "jak w planie"}`
          + `${c.topSet.plan ? ` (plan ${liczba(c.topSet.plan)})` : ""}${c.topSet.feedback ? ` · ${c.topSet.feedback}` : ""}`));
      }
      w.append(el("td", "lp", c.lp), el("td", "", c.nazwa), zrobione,
        el("td", "mono", c.plan ? `${c.plan.serie} × ${c.plan.powtorzenia}${c.plan.ciezar ? ` · ${liczba(c.plan.ciezar)} kg` : ""}` : "—"),
        el("td", `ocena-dziennika ${c.feedback === "za trudne" ? "trudne" : c.feedback === "za łatwe" ? "latwe" : ""}`, c.feedback ?? "—"));
      tabela.append(w);
    }
    if (tr.cwiczenia.length === 0) {
      const w = el("tr");
      const td = el("td", "wskazowka", "Trening domknięty bez wpisów przy ćwiczeniach.");
      td.colSpan = 5;
      w.append(td);
      tabela.append(w);
    }
    const przewijanie = el("div", "przewijanie-tabeli");
    przewijanie.append(tabela);
    blok.append(przewijanie);
    kontener.append(blok);
  }
}

/** Ciąg wartości ze strzałkami: `100 → 110 → 125`. */
function ciag(wartosci, jednostka = "") {
  return wartosci.map((w) => liczba(w).replace(",0", "")).join(" → ") + (jednostka ? ` ${jednostka}` : "");
}

function zeZnakiemProc(procent) {
  if (procent === null) return "";
  return `${procent > 0 ? "+" : ""}${String(procent).replace(".", ",")}%`;
}

/**
 * Co się dzieje z siłą przez kolejne cykle.
 *
 * Bierzemy 1RM na wejściu w cykl, czyli to, co trener wpisał albo przyjął
 * z serii roboczych. W kolejnych tygodniach ciężar rusza się mnożnikiem
 * adaptacji i przestaje być tą samą miarą.
 */
/** Mała linia 1RM cykl po cyklu (profil klienta, 20.11.2026) — kształt trendu obok liczb. */
function linia1RM(wartosci) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 64 20");
  svg.setAttribute("class", "linia-1rm");
  svg.setAttribute("aria-hidden", "true");
  const min = Math.min(...wartosci), max = Math.max(...wartosci);
  const y = (v) => (max === min ? 10 : 17 - ((v - min) / (max - min)) * 14);
  const x = (i) => (wartosci.length === 1 ? 32 : 3 + (i * 58) / (wartosci.length - 1));
  const linia = document.createElementNS(NS, "polyline");
  linia.setAttribute("points", wartosci.map((v, i) => `${x(i)},${y(v)}`).join(" "));
  svg.append(linia);
  const koniec = document.createElementNS(NS, "circle");
  koniec.setAttribute("cx", String(x(wartosci.length - 1)));
  koniec.setAttribute("cy", String(y(wartosci.at(-1))));
  koniec.setAttribute("r", "2");
  svg.append(koniec);
  return svg;
}

export function rysujSciezki1RM(cwiczeniaHistorii) {
  const kontener = $("#sciezki-1rm");
  kontener.replaceChildren();

  const zTrendem = cwiczeniaHistorii.filter((c) => c.wCyklach >= 2);
  const jednorazowe = cwiczeniaHistorii.filter((c) => c.wCyklach < 2);
  // Ta sama miara co „Progress 1RM” (23.11.2026): najwyższy szacunek
  // z treningów w cyklu, bez RPE — nie 1RM z planu.
  kontener.append(el("p", "opis-bloku",
    "W każdym cyklu najwyższy 1RM z treningów — z ciężaru i powtórzeń, bez RPE (TOP SET i maksy — ciężar wprost)."));

  if (zTrendem.length === 0) {
    kontener.append(el("p", "wskazowka",
      jednorazowe.length === 0
        ? "Nie ma jeszcze ani jednego 1RM do pokazania."
        : "Trend pokaże się przy drugim cyklu z tym samym ćwiczeniem."));
  }

  for (const c of zTrendem) {
    const wiersz = el("div", "wiersz-sciezki");
    const nazwa = el("button", "link etykieta-szeroka", c.nazwa);
    nazwa.type = "button";
    nazwa.title = "Historia tego ćwiczenia przez cykle";
    if (c.cwiczenieId) nazwa.onclick = () => otworzHistorieCwiczenia(c.cwiczenieId);
    wiersz.append(nazwa);
    wiersz.append(el("span", "tresc mono", ciag(c.punkty.map((p) => p.oneRM), "kg")));
    wiersz.append(linia1RM(c.punkty.map((p) => p.oneRM)));
    const klasa = c.zmianaKg > 0 ? "wzrost" : c.zmianaKg < 0 ? "spadek" : "";
    wiersz.append(el("span", `wartosc ${klasa}`, zeZnakiemProc(c.zmianaProc)));
    wiersz.title = c.punkty.map((p) => `${p.wersja}.0: ${liczba(p.oneRM, 1)} kg`
      + (p.zrodlo ? ` (${p.zrodlo.rodzaj === "top set" ? "TOP SET " : p.zrodlo.rodzaj === "maksy" ? "maksy " : ""}`
        + `T${p.zrodlo.tydzien}: ${liczba(p.zrodlo.ciezar)} kg × ${p.zrodlo.powtorzenia})` : "")).join("\n");
    kontener.append(wiersz);
  }

  if (jednorazowe.length > 0) {
    kontener.append(el("p", "wskazowka",
      `Tylko w jednym cyklu: ${jednorazowe.map((c) => c.nazwa).join(", ")}.`));
  }
}

export function rysujHistorieObciazenia(cykle) {
  const kontener = $("#historia-obciazenia");
  kontener.replaceChildren();
  if (cykle.length === 0) return;

  for (const c of cykle) {
    const wiersz = el("div", "wiersz-miary");
    wiersz.append(el("span", "etykieta", `${c.wersja}.0`));
    wiersz.append(el("span", "tresc mono", `${liczba(c.stresNaTydzien, 1)} stresu`));
    wiersz.append(el("span", "wartosc", `${liczba(c.serieNaTydzien, 0)} serii`));
    wiersz.title = `${c.dniTreningowe} dni treningowe · ${c.cwiczen} ćwiczeń · `
      + `${liczba(c.powtorzeniaNaTydzien, 0)} powtórzeń na tydzień`;
    kontener.append(wiersz);
  }
  kontener.append(el("p", "wskazowka", "Średnia z sześciu tygodni cyklu."));
}

export function rysujHistorieWzorcow(wzorce) {
  const kontener = $("#historia-wzorcow");
  kontener.replaceChildren();

  const ruszone = wzorce.filter((w) => w.punkty.some((p) => p.serie > 0));
  if (ruszone.length === 0) {
    kontener.append(el("p", "wskazowka", "Brak danych o wzorcach."));
    return;
  }
  for (const w of ruszone) {
    const wiersz = el("div", "wiersz-miary");
    wiersz.append(el("span", "etykieta", w.nazwa));
    wiersz.append(el("span", "tresc mono", ciag(w.punkty.map((p) => p.serie))));
    kontener.append(wiersz);
  }
  kontener.append(el("p", "wskazowka", "Serie na tydzień, cykl po cyklu."));
}

export function rysujHistorieFrekwencji(cykle) {
  const kontener = $("#historia-frekwencji");
  kontener.replaceChildren();
  if (cykle.length === 0) return;

  for (const c of cykle) {
    const wiersz = el("div", "wiersz-miary");
    wiersz.append(el("span", "etykieta", `${c.wersja}.0`));
    wiersz.append(el("span", "tresc mono", `${c.ukonczonych}/${c.zaplanowanych}`));
    wiersz.append(el("span", "wartosc", c.frekwencja === null ? "—"
      : `${Math.round(c.frekwencja * 100)}%`));
    kontener.append(wiersz);
  }
}

export function rysujHistorieWagi(waga) {
  const kontener = $("#historia-wagi");
  kontener.replaceChildren();
  if (waga.length === 0) {
    kontener.append(el("p", "wskazowka", "Klient nie wpisał jeszcze żadnego pomiaru."));
    return;
  }

  const zmiana = liczba(waga.at(-1).kg - waga[0].kg, 1);
  kontener.append(el("p", "poziom-modulu",
    `${liczba(waga.at(-1).kg)} kg${waga.length > 1 ? ` (${zmiana > 0 ? "+" : ""}${zmiana} kg)` : ""}`));
  kontener.append(el("p", "wskazowka",
    `${waga.length} ${odmiana(waga.length, ["pomiar", "pomiary", "pomiarów"])} od ${waga[0].data}. `
    + "Historia jest ciągła — nie zeruje się przy nowym cyklu."));
}

/** Profil klienta → Analiza: „Ćwiczenia, które robił” (24.11.2026). */
export function rysujCwiczeniaKlienta(lista) {
  const kontener = $("#cwiczenia-klienta");
  kontener.replaceChildren();
  if (!lista?.length) {
    kontener.append(el("p", "wskazowka", "Klient nie zrobił jeszcze żadnego ćwiczenia."));
    return;
  }
  kontener.append(el("p", "opis-bloku",
    "Wszystkie ćwiczenia z jego treningów, od ostatnio robionych. Przy rozpisywaniu planu te same ćwiczenia mają ↺ na liście i „↺ robił…” pod nazwą."));
  for (const h of lista) {
    const w = el("div", "wiersz-cwiczenia-klienta");
    const opis = [h.ostatnio ? `ostatnio ${opisSerii1(h.ostatnio.serie)} (${cyklNazwa(h.ostatnio.wersja)} T${h.ostatnio.tydzien})` : "bez serii z ciężarem",
      h.najwyzszy ? `1RM ~${liczba(h.najwyzszy.oneRM, 1)} kg` : null,
      h.oneRMPlanu ? `w planie ${liczba(h.oneRMPlanu.oneRM, 1)} kg` : null].filter(Boolean).join(" · ");
    const nazwa = el("button", "link nazwa-1rm", h.nazwa);
    nazwa.type = "button";
    nazwa.title = "Historia tego ćwiczenia przez cykle";
    nazwa.onclick = () => otworzHistorieCwiczenia(h.cwiczenieId);
    w.append(nazwa,
      el("span", "zrodlo-1rm", `${opis} · cykle ${h.cykle.map(cyklNazwa).join(", ")}`));
    w.title = szczegolyHistoriiCwiczenia(h);
    kontener.append(w);
  }
}
