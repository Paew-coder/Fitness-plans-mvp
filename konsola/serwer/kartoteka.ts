/** Kartoteka klienta (wszystkie cykle) i wiersz listy klientów. */
import { przeliczPlan } from "../../silnik/src/plan.ts";
import { NORMY } from "../../silnik/src/stres.ts";
import {
  cwiczeniaKlienta, cwiczeniaPlanow, dziennikTreningow, terazKlienta, oneRMPrzezCykle,
} from "../profil-klienta.ts";
import * as odKlienta from "../od-klienta.ts";
import * as powiadomienia from "../powiadomienia.ts";
import * as konwersja from "../konwersja-nagran.ts";
import * as analizyBiegu from "../analizy-biegu.ts";
import { historiaKlienta, podsumujHistorie } from "../../silnik/src/historia-klienta.ts";
import * as magazyn from "../magazyn.ts";
import { realizacja, cyklWCzasie, nazwaPlanu } from "./realizacja.ts";
import { odKlientaPlanu } from "./obraz-planu.ts";

/**
 * Kartoteka klienta — wszystkie jego cykle naraz.
 *
 * Konsola przez pierwsze fazy myślała planami: lista planów, ekran planu,
 * porównanie z poprzednim. Trener myśli ludźmi. Przy czwartej wersji planu
 * płaska lista przestaje odpowiadać na pytanie „jak idzie Zofii" —
 * odpowiada na nie dopiero cała seria cykli obok siebie.
 */
export function kartotekaKlienta(trenerId: number, klientId: string) {
  const klient = magazyn.wczytajKlienta(trenerId, klientId);
  if (!klient) return null;

  const plany = magazyn.planyKlienta(trenerId, klientId);
  const historia = historiaKlienta(plany.map((zapisany) => {
    const r = realizacja(zapisany, klient);
    return {
      wersja: zapisany.wersja,
      status: zapisany.status,
      dataStartu: zapisany.dataStartu,
      wynik: przeliczPlan(zapisany.plan),
      ukonczonych: r.ukonczonych,
      zaplanowanych: r.zaplanowanych,
    };
  }));

  const aktywny = magazyn.aktywnyPlan(trenerId, klientId);
  // Profil klienta (20.11.2026): „Teraz” — aktywny plan, a gdy go nie ma
  // (szkic po cyklu), najnowszy z wpisami klienta; „Dziennik” — wszystkie cykle.
  const biezacy = aktywny ?? [...plany].reverse().find((p) => (p.wykonania ?? []).length > 0) ?? null;
  return {
    // Analizy ruchu i biegu przy kliencie, od najnowszych (05.12.2026, przysiad 25.12.2026).
    analizyBiegu: analizyBiegu.analizyKlienta(trenerId, klientId)
      .map((a) => ({ ...a, ...(konwersja.przygotowywane(a.id) ? { przygotowywane: true } : {}) })),
    // Czy klient ma włączone powiadomienia na telefonie (29.11.2026); kiedy
    // trener ostatnio przejrzał jego notatki i nagrania (08.12.2026).
    klient: { ...klient, powiadomienia: powiadomienia.maPowiadomienia(trenerId, klientId),
      przejrzaneOdKlienta: odKlienta.przejrzaneOdKlienta(trenerId, klientId) },
    historia,
    podsumowanie: podsumujHistorie(historia),
    teraz: biezacy ? {
      ...terazKlienta(biezacy),
      aktywny: biezacy.id === aktywny?.id,
      cykl: cyklWCzasie(biezacy),
      realizacja: realizacja(biezacy, klient),
    } : null,
    dziennik: dziennikTreningow(plany),
    // Notatki i nagrania klienta ze wszystkich cykli, od najnowszych (29.11.2026).
    odKlienta: (() => {
      const wszystko = plany.map(odKlientaPlanu);
      return {
        notatki: wszystko.flatMap((x) => x.notatki).sort((a, b) => b.data.localeCompare(a.data)),
        nagrania: wszystko.flatMap((x) => x.nagrania).sort((a, b) => b.data.localeCompare(a.data)),
      };
    })(),
    // Ćwiczenia, które klient robił — z ostatnim ciężarem i 1RM (24.11.2026).
    cwiczeniaKlienta: cwiczeniaKlienta(plany),
    // Do wyboru w „Historii ćwiczenia” (18.12.2026).
    cwiczeniaPlanow: cwiczeniaPlanow(plany),
    // 1RM przez cykle z treningów, bez RPE — jak „Progress 1RM” (23.11.2026).
    sciezki1RM: oneRMPrzezCykle(plany),
    normy: NORMY,
    waga: magazyn.wagaKlienta(trenerId, klientId),
    aktywnyPlanId: aktywny?.id ?? null,
    plany: plany.map((zapisany) => ({
      id: zapisany.id,
      wersja: zapisany.wersja,
      nazwaPlanu: nazwaPlanu(zapisany),
      status: zapisany.status,
      dataStartu: zapisany.dataStartu,
      zmieniony: zapisany.zmieniony,
      // Zmiany trenera czekają na zatwierdzenie — klient ich jeszcze nie widzi.
      zmianyCzekaja: Boolean(zapisany.wersjaKlienta),
      cwiczen: zapisany.plan.sloty.filter((slot) => slot.cwiczenieId).length,
      cykl: cyklWCzasie(zapisany),
      realizacja: realizacja(zapisany, klient),
    })),
  };
}

/** Wiersz listy klientów: kto to, ile cykli, co się z nim dzieje teraz. */
export function pozycjaListyKlientow(trenerId: number, klient: magazyn.Klient) {
  const plany = magazyn.planyKlienta(trenerId, klient.id);
  const aktywny = magazyn.aktywnyPlan(trenerId, klient.id);
  const najnowszy = plany.at(-1) ?? null;
  return {
    id: klient.id,
    nazwa: klient.nazwa,
    maLink: Boolean(klient.token),
    cykli: plany.length,
    najnowszaWersja: najnowszy?.wersja ?? null,
    statusNajnowszego: najnowszy?.status ?? null,
    aktywnyPlanId: aktywny?.id ?? null,
    // Sygnał i tydzień cyklu bierzemy z planu, po którym klient dziś trenuje.
    realizacja: aktywny ? realizacja(aktywny, klient) : null,
    cykl: aktywny ? cyklWCzasie(aktywny) : null,
  };
}
