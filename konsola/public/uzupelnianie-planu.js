/**
 * Wypełnianie planu jednym kliknięciem: tygodnie, szablony i dobór ćwiczeń.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el, odmiana } from "./wspolne.js";
import { obraz, tydzien, ustawObraz, ustawPoZapisie, ustawTydzien } from "./stan.js";
import { rysujPlan } from "./nawigacja.js";
import { opiszZmianeSerwera } from "./cofanie.js";
import { liczbaTygodni, numerTygodnia, wszystkichTygodni } from "./tygodnie-planu.js";

/**
 * Wypełnianie sześciu tygodni naraz.
 *
 * To jedyne miejsce, w którym konsola była gorsza od arkusza: szablon 5.18
 * przychodzi z wypełnionymi parametrami na cały cykl, a konsola kazała wpisać
 * je od zera — przy planie na trzy dni po piętnaście pozycji to około
 * dziewięćdziesięciu pól.
 *
 * Wartości lądują w polach **widocznie**, jako zwykłe liczby do poprawienia.
 * Żadnej ukrytej domyślności: ta sama zasada, po której eksport wpisuje do
 * arkusza liczby policzone, a nie puste komórki.
 */
export async function wypelnijTygodnie(tryb, positionId) {
  const opis = tryb === "progresja"
    // Nazwa przycisku bez „5.18" (trener, 27.09.2026: „tak się nazywał mój
    // ostatni arkusz, ale dziwnie to tam wygląda"). Liczby i tak bierze
    // z „Części planu", więc pytanie mówi, z której.
    ? `Progresja „${CZESC_NA_EKRANIE[obraz.zapisany.plan.czescPlanu] ?? obraz.zapisany.plan.czescPlanu}” `
      + `nadpisze serie, powtórzenia i RPE we wszystkich ${wszystkichTygodni()}.`
    : `Parametry tego ćwiczenia z tygodnia ${numerTygodnia(obraz.zapisany.plan, tydzien)} nadpiszą pozostałe `
      + `${liczbaTygodni(obraz.zapisany.plan) === 6 ? "pięć" : liczbaTygodni(obraz.zapisany.plan) - 1} `
      + `${liczbaTygodni(obraz.zapisany.plan) <= 5 ? "tygodnie" : "tygodni"}.`;
  if (!confirm(`${opis}\n\nOceny klienta, podmienione ćwiczenia i ręcznie ustawione ciężary zostają. Na pewno?`)) return;

  try {
    opiszZmianeSerwera(tryb === "kopiuj" ? "rozniesienie na tygodnie" : "wypełnienie tygodni");
    ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/tygodnie`, {
      method: "POST",
      body: { tryb, zrodlo: tydzien, positionId },
    }));
    rysujPlan();
  } catch (err) {
    alert(err.message);
  }
}

$("#progresja-szablonu").onclick = () => wypelnijTygodnie("progresja");

/**
 * Szablony z Base44 — układ dni, numeracja, kategorie i TOP SET, pod nazwami
 * z ekranu Base44 i w jego rodzinach (26.09.2026). Ćwiczeń nie wstawiają:
 * dobór z zapisanych planów w Base44 trener odrzucił. Serie, powtórzenia
 * i RPE dalej liczy „Część planu" — szablon ustawia ją tylko na start.
 */
export const CZESC_NA_EKRANIE = {
  "objętość": "objętość (cz.1)", "intensywność": "intensywność (cz.2)",
  "hipertrofia": "hipertrofia (cz.1)", "hipertrofia 2": "hipertrofia (cz.2)",
};
export function wypelnijListeSzablonow(szablony) {
  const lista = $("#szablon-planu");
  lista.replaceChildren(el("option", "", "— wybierz —"));
  lista.firstChild.value = "";
  const grupy = new Map();
  for (const sz of szablony) {
    if (!grupy.has(sz.rodzina)) {
      const g = el("optgroup");
      g.label = sz.rodzina;
      grupy.set(sz.rodzina, g);
      lista.append(g);
    }
    const o = el("option", "", sz.nazwa);
    o.value = sz.id;
    o.title = `${sz.opis} · na start: ${CZESC_NA_EKRANIE[sz.czesc] ?? sz.czesc}`;
    grupy.get(sz.rodzina).append(o);
  }
  lista.onchange = async () => {
    const sz = szablony.find((x) => x.id === lista.value);
    if (!sz) return;
    const maCwiczenia = obraz.zapisany.plan.sloty.some((x) => x.cwiczenieId);
    if (maCwiczenia && !confirm(`„${sz.nazwa}" rozpisze plan od nowa: dni i kategorie. `
      + "Obecny dobór ćwiczeń zniknie. Wstawić?")) {
      lista.value = "";
      return;
    }
    try {
      opiszZmianeSerwera(`szablon „${sz.nazwa}”`);
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/szablon`, {
        method: "POST", body: { szablonId: sz.id },
      }));
      ustawTydzien(1);
      rysujPlan();
      const puste = obraz.zapisany.plan.sloty.filter((x) => x.kategoriaSzkieletu && !x.cwiczenieId).length;
      $("#szablon-info").textContent = `wstawiono „${sz.nazwa}" · część: ${CZESC_NA_EKRANIE[sz.czesc]}`
        + (puste ? ` · ${puste} ${odmiana(puste, ["pozycja czeka", "pozycje czekają", "pozycji czeka"])} na ćwiczenie` : "");
    } catch (err) {
      alert(err.message);
    }
    lista.value = "";
  };
}

/**
 * Dobór ćwiczeń jednym kliknięciem (trener, 02.10.2026: „miałem już taką
 * funkcję w Base44”). Reguła z Base44 w silniku (`dobor-cwiczen.ts`):
 * w kategorii ze „Szkieletu” A dostaje bój (coeff 1,0, najpierw klasyczne),
 * B — złożone (0,75), C–E — akcesoria (0,5 i mniej); nigdy dwa razy w dniu,
 * akcesoria bez powtórek w planie, bez ćwiczeń „DO WERYFIKACJI”. To losowanie
 * według reguły, nie AI — każde ćwiczenie da się potem zmienić ręcznie.
 */
async function dobierzCwiczenia(odNowa) {
  const zKategoria = obraz.zapisany.plan.sloty.filter((s) => s.kategoriaSzkieletu);
  if (zKategoria.length === 0) {
    alert("Najpierw ustaw kategorie w kolumnie „Szkielet” albo wybierz szablon — "
      + "ćwiczenia losuję w obrębie kategorii.");
    return;
  }
  if (odNowa && zKategoria.some((s) => s.cwiczenieId) && !confirm(
    "Wylosować ćwiczenia od nowa we wszystkich pozycjach z kategorią? Twoje "
    + "dotychczasowe wybory zostaną zastąpione. Pozycje, przy których klient już "
    + "coś zapisał, zostają bez zmian.")) return;
  // Najpierw dokończony zapis trenera — inaczej spóźniony zapis nadpisałby losowanie.
  const wykonaj = async () => {
    try {
      opiszZmianeSerwera(odNowa ? "losowanie ćwiczeń od nowa" : "losowanie ćwiczeń");
      const { dobor, ...nowy } = await api(`/api/plany/${obraz.zapisany.id}/dobierz`, {
        method: "POST", body: { odNowa },
      });
      ustawObraz(nowy);
      rysujPlan();
      const czesci = [dobor.dobrane
        ? `wstawiono ${dobor.dobrane} ${odmiana(dobor.dobrane, ["ćwiczenie", "ćwiczenia", "ćwiczeń"])}`
        : "nie było pustych pozycji z kategorią"];
      if (dobor.bezKandydata.length) {
        czesci.push(`${dobor.bezKandydata.length} bez pasującego ćwiczenia w BAZIE`);
      }
      if (dobor.zablokowane) {
        czesci.push(`${dobor.zablokowane} z wpisami klienta bez zmian`);
      }
      $("#dobor-info").textContent = `${czesci.join(" · ")} — każde zmienisz ręcznie`;
    } catch (err) {
      alert(err.message);
    }
  };
  if ($("#zapis").textContent === "zapisywanie…") ustawPoZapisie(wykonaj);
  else await wykonaj();
}
$("#dobierz-puste").onclick = () => dobierzCwiczenia(false);
$("#dobierz-od-nowa").onclick = () => dobierzCwiczenia(true);
