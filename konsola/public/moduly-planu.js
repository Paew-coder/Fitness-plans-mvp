/**
 * ODDECH i BIEG przy planie. Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el, liczba } from "./wspolne.js";
import { obraz, ustawObraz } from "./stan.js";

/**
 * ODDECH i BIEG — dwa kalkulatory towarzyszące planowi siłowemu.
 * Nie dotykają ciężarów ani stresu; liczą się z własnych pól i tyle.
 */
export function rysujModuly() {
  const m = obraz.moduly;

  $("#oddech-twot").value = m.oddech.wejscie.twot ?? "";
  $("#oddech-przeciwwskazania").checked = Boolean(m.oddech.wejscie.przeciwwskazania);

  // Pole „któreś z przeciwwskazań" jest twardym zatrzymaniem modułu, a przez
  // pierwsze wersje stało samo — trener musiał z pamięci wiedzieć, co się
  // liczy. Lista przychodzi z silnika, tego samego, który potem zatrzymuje
  // dawkę, więc nie ma jak się rozjechać.
  const lista = $("#oddech-lista");
  if (lista.children.length === 0) {
    lista.replaceChildren(
      ...(m.oddech.przeciwwskazaniaLista ?? []).map((p) => el("li", "", p)));
  }

  const wyOddech = $("#oddech-wynik");
  wyOddech.replaceChildren();
  const d = m.oddech.dawka;
  if (!d) {
    wyOddech.append(el("p", "wskazowka",
      "Wpisz wynik testu TWOT — dawka policzy się sama."));
  } else if (d.zatrzymane) {
    wyOddech.append(el("p", "wskazowka ostrzezenie", `⚠ ${d.brama}`));
  } else {
    wyOddech.append(el("p", "poziom-modulu", `${d.poziom} · ${d.czestotliwosc}`));
    for (const [etykieta, tresc] of [
      ["A — rozgrzewka", d.blokA], ["B — praca", d.blokB], ["C — wyciszenie", d.blokC],
    ]) {
      const w = el("div", "wiersz-modulu");
      w.append(el("span", "etykieta", etykieta), el("span", "tresc", tresc));
      wyOddech.append(w);
    }
    wyOddech.append(el("p", "wskazowka", d.brama));
  }

  const b = m.bieg.wejscie;
  $("#bieg-wiek").value = b.wiek ?? "";
  $("#bieg-hrmax").value = b.hrMaxZmierzone ?? "";
  $("#bieg-dystans").value = b.dystansTestowy ?? "";
  $("#bieg-czas").value = b.czasTestowy ?? "";
  $("#bieg-jednostek").value = b.jednostekWTygodniu ?? "";

  const wyBieg = $("#bieg-wynik");
  wyBieg.replaceChildren();
  if (m.bieg.tygodnie.length === 0) {
    wyBieg.append(el("p", "wskazowka",
      "Podaj liczbę jednostek w tygodniu — reszta wyliczy się sama."));
    return;
  }

  if (m.bieg.hrMax) {
    wyBieg.append(el("p", "poziom-modulu",
      `HR max ${m.bieg.hrMax} ud/min${m.bieg.tempoTestowe ? ` · test ${m.bieg.tempoTestowe} min/km` : ""}`));
  }
  // Tylko tempa, których używa zestaw jednostek — „tempowe (ciągłe)" od
  // 27.09.2026 nie ma swojej jednostki i wisiałoby tu bez sensu.
  const uzyteTempa = new Set(m.bieg.tygodnie.flatMap((t) => t.jednostki.map((j) => j.tempo)));
  for (const t of m.bieg.tempa.filter((x) => uzyteTempa.has(x.klucz))) {
    const w = el("div", "wiersz-modulu");
    w.append(el("span", "etykieta", t.nazwa), el("span", "tresc mono", `${t.tekst} min/km`));
    wyBieg.append(w);
  }

  const tabela = el("table", "sloty bieg");
  const glowa = el("tr");
  for (const n of ["", "jednostka", "czas", "dystans", "tempo", "tętno ≈"]) glowa.append(el("th", "", n));
  const glowica = el("thead");
  glowica.append(glowa);
  tabela.append(glowica);
  const cialo = el("tbody");
  // W tabeli krótka nazwa; pełny opis siedzi w tooltipie, bo w wąskiej
  // kolumnie cały przebieg zawijałby się na pięć linii.
  for (const t of m.bieg.tygodnie) {
    for (const [i, j] of t.jednostki.entries()) {
      const w = el("tr", t.tydzien === 4 ? "odciazenie" : "");
      w.append(el("td", "mono", i === 0 ? `T${t.tydzien}` : ""));
      const typ = el("td", "", j.powtorzen
        ? `${j.etykieta} ${j.powtorzen}×${j.odcinekMin}′`
        : j.etykieta ?? j.typ);
      typ.title = j.opis;
      w.append(typ);
      w.append(el("td", "mono", `${j.minutRazem} min`));
      w.append(el("td", "mono", j.dystansKm === null ? "—" : `≈ ${liczba(j.dystansKm)} km`));
      w.append(el("td", "mono", j.tempoTekst ?? "—"));
      // Bez wieku i bez zmierzonego HR max tętna nie da się policzyć.
      // Pytamy o liczbę, a nie o sam obiekt strefy — ta bywa i pełna,
      // i pusta, i z pustymi wartościami w środku.
      w.append(el("td", "mono",
        j.strefa?.odUd != null ? `${j.strefa.odUd}–${j.strefa.doUd}` : "—"));
      cialo.append(w);
    }
  }
  tabela.append(cialo);
  wyBieg.append(tabela);
  wyBieg.append(el("p", "wskazowka",
    "Tydzień 4 jest celowo lżejszy — to odciążenie, nie błąd. Czas jest zadaniem, " +
    "tempo celem, dystans szacunkiem."));
}

async function zapiszModuly() {
  const liczbaLubNull = (id) => {
    const v = $(id).value.trim();
    return v === "" ? null : Number(v);
  };
  ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/moduly`, {
    method: "PUT",
    body: {
      oddech: {
        twot: liczbaLubNull("#oddech-twot"),
        przeciwwskazania: $("#oddech-przeciwwskazania").checked,
      },
      bieg: {
        wiek: liczbaLubNull("#bieg-wiek"),
        hrMaxZmierzone: liczbaLubNull("#bieg-hrmax"),
        dystansTestowy: liczbaLubNull("#bieg-dystans"),
        czasTestowy: liczbaLubNull("#bieg-czas"),
        jednostekWTygodniu: liczbaLubNull("#bieg-jednostek"),
      },
    },
  }));
  rysujModuly();
}

for (const id of [
  "#oddech-twot", "#oddech-przeciwwskazania", "#bieg-wiek", "#bieg-hrmax",
  "#bieg-dystans", "#bieg-czas", "#bieg-jednostek",
]) {
  $(id).onchange = zapiszModuly;
}
