/** Pełny obraz planu dla konsoli trenera — to, co wraca po każdym zapisie planu. */
import {
  przeliczPlan, porownajLiczenieJednostronnych, numerTygodniaNaEkranie, type Plan,
} from "../../silnik/src/plan.ts";
import { liczbaTygodni } from "../../silnik/src/tygodnie.ts";
import { sprawdzPlan, planGotowyDoWyslania } from "../../silnik/src/walidacja.ts";
import { skokiStresu, stresCwiczen } from "../../silnik/src/analiza-stresu.ts";
import { podsumujZmiany } from "../wersja-robocza.ts";
import { katalog } from "../../silnik/src/katalog.ts";
import { PRZECIWWSKAZANIA, dawkaOddechowa, OBJASNIENIA_ODDECHU } from "../../silnik/src/oddech.ts";
import {
  planBiegowy, strefyTetna, tempaTreningowe, hrMax, tempoTestowe, tempoTekst,
} from "../../silnik/src/bieg.ts";
import { NORMY } from "../../silnik/src/stres.ts";
import { cwiczeniaKlienta } from "../profil-klienta.ts";
import * as odKlienta from "../od-klienta.ts";
import * as konwersja from "../konwersja-nagran.ts";
import { porownajCykle, podsumujPorownanie } from "../../silnik/src/porownanie-cykli.ts";
import * as magazyn from "../magazyn.ts";
import { stan as stanAI } from "../ai/klient.ts";
import { tekstyTrenera } from "../plan-po-angielsku.ts";
import { realizacja, nazwaPlanu } from "./realizacja.ts";
import { propozycje1RM, scalPropozycje, propozycjeZPoprzedniegoCyklu } from "./propozycje-1rm.ts";

/** Notatki i nagrania klienta z nazwami ćwiczeń i numerami tygodni — do konsoli. */
export function odKlientaPlanu(zapisany: magazyn.ZapisanyPlan) {
  const nazwa = (id: string | null, positionId: string) =>
    katalog.poId(id ?? zapisany.plan.sloty.find((x) => x.positionId === positionId)?.cwiczenieId ?? "")?.nazwa ?? "—";
  const lp = (positionId: string) => (zapisany.plan.sloty.find((x) => x.positionId === positionId)?.lp ?? "").replace(/\.$/, "");
  const opis = <T extends { id?: string; positionId: string; tydzien: number; cwiczenieId: string | null }>(x: T) => ({
    ...x, planId: zapisany.id,
    // Serwer przerabia je właśnie na H.264 (`konwersja-nagran.ts`).
    ...(x.id && konwersja.przygotowywane(x.id) ? { przygotowywane: true } : {}),
    wersja: zapisany.wersja, nazwaPlanu: nazwaPlanu(zapisany),
    numer: numerTygodniaNaEkranie(zapisany.plan, x.tydzien), nazwa: nazwa(x.cwiczenieId, x.positionId), lp: lp(x.positionId),
    dzien: zapisany.plan.sloty.find((y) => y.positionId === x.positionId)?.dzien ?? null,
  });
  return {
    notatki: odKlienta.notatkiPlanu(zapisany.trenerId, zapisany.id).map(opis),
    nagrania: odKlienta.nagraniaPlanu(zapisany.trenerId, zapisany.id).map(opis),
  };
}

/**
 * Dlaczego plan innej długości niż 6 tygodni nie ma arkusza (22.11.2026).
 * Konsola pokazuje to samo zdanie zamiast przycisku pobierania.
 */
export function bezArkuszaPowod(plan: Plan): string {
  return `Arkusz jest tylko dla planów sześciotygodniowych: szablon trenera ma zakładki T1–T6, `
    + `a ten plan ma ${liczbaTygodni(plan)} tygodni — część z nich by się nie zmieściła albo zostałaby pusta. `
    + `Plan działa normalnie w konsoli i w telefonie klienta.`;
}

/**
 * Moduły towarzyszące planowi siłowemu: oddech i bieg.
 * Oba są niezależne od reszty — liczą się z własnych pól i niczego nie zmieniają
 * w planie. Jeśli trener ich nie wypełni, po prostu ich nie ma.
 */
export function moduly(zapisany: magazyn.ZapisanyPlan) {
  const o = zapisany.oddech;
  const b = zapisany.bieg;
  const tempoBazowe = b ? tempoTestowe(b) : null;
  return {
    oddech: {
      wejscie: o ?? { twot: null, przeciwwskazania: false },
      dawka: o?.twot != null ? dawkaOddechowa(o.twot, o.przeciwwskazania) : null,
      // Lista idzie z silnika, a nie z szablonu strony. Przepisana do HTML-a
      // rozjechałaby się z tą, według której moduł faktycznie się zatrzymuje —
      // a to jest pole, przy którym rozjazd znaczy zdrowie klienta.
      przeciwwskazaniaLista: PRZECIWWSKAZANIA,
      // Technika bloków, pomiar TWOT, retest, kiedy przerwać — teksty trenera
      // z arkusza, żeby klient wiedział, co ma robić (27.09.2026).
      objasnienia: OBJASNIENIA_ODDECHU,
    },
    bieg: {
      wejscie: b ?? {},
      hrMax: b ? hrMax(b) : null,
      tempoTestowe: tempoBazowe === null ? null : tempoTekst(tempoBazowe),
      strefy: b ? strefyTetna(b) : [],
      tempa: b ? tempaTreningowe(b) : [],
      tygodnie: b ? planBiegowy(b) : [],
    },
  };
}

/**
 * Porównanie z poprzednim cyklem klienta.
 *
 * Arkusz widzi jeden plan naraz — żeby odpowiedzieć na pytanie „czy w tym
 * cyklu robi więcej", trzeba było otworzyć dwa pliki obok siebie. Przy
 * czwartej wersji planu to przestaje działać.
 *
 * `null`, gdy plan nie wskazuje poprzedniego cyklu albo poprzedni zniknął.
 */
export function porownanieZPoprzednim(
  zapisany: magazyn.ZapisanyPlan,
  wynik: ReturnType<typeof przeliczPlan>,
) {
  if (!zapisany.poprzedniId) return null;
  const poprzedni = magazyn.wczytaj(zapisany.trenerId, zapisany.poprzedniId);
  if (!poprzedni) return null;

  const porownanie = porownajCykle(przeliczPlan(poprzedni.plan), wynik);
  return {
    ...porownanie,
    nazwaPoprzednia: `${poprzedni.klient} ${poprzedni.wersja}.0`,
    nazwaObecna: `${zapisany.klient} ${zapisany.wersja}.0`,
    podsumowanie: podsumujPorownanie(porownanie),
  };
}

/**
 * Zmiany trenera, które czekają na zatwierdzenie (`wersja-robocza.ts`) —
 * do paska nad planem: od kiedy, ile i jakie. `null`, gdy nic nie czeka.
 */
function zmianyDlaKlienta(zapisany: magazyn.ZapisanyPlan) {
  const w = zapisany.wersjaKlienta;
  if (!w) return null;
  const zmiany = podsumujZmiany(w.plan, zapisany.plan, w.pozycje, (id) => katalog.poId(id)?.nazwa ?? id);
  return { od: w.od, liczba: zmiany.length, zmiany: zmiany.slice(0, 40), wiecej: Math.max(0, zmiany.length - 40) };
}

/** Pełny obraz planu dla interfejsu: wynik, uwagi, gotowość. */
export function obrazPlanu(zapisany: magazyn.ZapisanyPlan) {
  const klient = magazyn.wczytajKlienta(zapisany.trenerId, zapisany.klientId);
  const wynik = przeliczPlan(zapisany.plan);
  const uwagi = sprawdzPlan(zapisany.plan, wynik, {
    cwiczeniaZPoprzedniegoCyklu: magazyn.cwiczeniaZPoprzedniegoCyklu(zapisany),
  });
  // Wersja klienta zostaje na serwerze — konsola dostaje z niej tylko listę zmian.
  const { wersjaKlienta, ...bezWersjiKlienta } = zapisany;
  return {
    zapisany: bezWersjiKlienta,
    zmianyDlaKlienta: zmianyDlaKlienta(zapisany),
    klient,
    wynik,
    uwagi,
    gotowy: planGotowyDoWyslania(uwagi),
    jednostronne: porownajLiczenieJednostronnych(zapisany.plan),
    realizacja: realizacja(zapisany, klient),
    propozycje1RM: scalPropozycje(
      propozycje1RM(zapisany, wynik), propozycjeZPoprzedniegoCyklu(zapisany)),
    porownanie: porownanieZPoprzednim(zapisany, wynik),
    moduly: moduly(zapisany),
    normy: NORMY,
    // Notatki i nagrania klienta w tym planie (29.11.2026).
    odKlienta: odKlientaPlanu(zapisany),
    // Ćwiczenia, które klient robił w innych cyklach (24.11.2026) — konsola
    // pokazuje przy ćwiczeniu „↺ robił…”, ostatni ciężar i 1RM.
    historiaCwiczen: Object.fromEntries(
      cwiczeniaKlienta(magazyn.planyKlienta(zapisany.trenerId, zapisany.klientId), zapisany.id)
        .map((c) => [c.cwiczenieId, c])),
    // Ranking ćwiczeń po stresie i skoki stresu planu (23.11.2026).
    stresCwiczen: stresCwiczen(wynik),
    skokiPlanu: skokiStresu(wynik.tygodnie.map((t) => Math.round(t.bilans.razem * 100) / 100)),
    // Plan innej długości niż 6 tygodni nie ma arkusza — konsola mówi dlaczego.
    bezArkusza: liczbaTygodni(zapisany.plan) !== 6 ? bezArkuszaPowod(zapisany.plan) : null,
  };
}

/** Okienko „Link dla klienta”: język planu, teksty trenera z tłumaczeniami i czy AI może zaproponować resztę. */
export function jezykPlanu(zapisany: magazyn.ZapisanyPlan) {
  return { planId: zapisany.id, jezyk: zapisany.jezyk ?? "pl", teksty: tekstyTrenera(zapisany), ai: stanAI().dostepna };
}
