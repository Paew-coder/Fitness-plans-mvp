/** Panel „Wymaga uwagi” i skrzynka „Od klientów”. */
import { numerTygodniaNaEkranie } from "../../silnik/src/plan.ts";
import { dniOd } from "../czas.ts";
import { katalog } from "../../silnik/src/katalog.ts";
import * as odKlienta from "../od-klienta.ts";
import { skrzynkaOdKlientow, type DaneKlienta } from "../skrzynka-od-klientow.ts";
import * as magazyn from "../magazyn.ts";
import { realizacja, cyklWCzasie, nazwaPlanu } from "./realizacja.ts";
import { odKlientaPlanu } from "./obraz-planu.ts";

/** Ile dni bez treningu znaczy „stanął". Tyle samo, co próg sygnału na liście. */
export const PROG_STANAL = 10;

export type Powod =
  | { rodzaj: "stanal"; dni: number }
  | { rodzaj: "zrobiony"; ukonczonych: number }
  | { rodzaj: "koniec cyklu"; doKonca: number }
  | { rodzaj: "po cyklu"; dni: number }
  | { rodzaj: "bez linku" }
  | { rodzaj: "nie zaczal"; dni: number }
  | { rodzaj: "zakonczyl klient"; ukonczonych: number; zaplanowanych: number; dni: number }
  | { rodzaj: "nagrania"; ile: number }
  | { rodzaj: "notatki"; ile: number };

/** Skrzynka „Od klientów” (24.12.2026) — dane z aktywnych planów; reguły w `skrzynka-od-klientow.ts`. */
export function skrzynka(trenerId: number) {
  const dane: DaneKlienta[] = [];
  for (const klient of magazyn.listaKlientow(trenerId)) {
    const zapisany = magazyn.aktywnyPlan(trenerId, klient.id);
    if (!zapisany || zapisany.status === "szkic") continue;
    const { notatki, nagrania } = odKlientaPlanu(zapisany);
    const slot = (positionId: string) => zapisany.plan.sloty.find((x) => x.positionId === positionId);
    const zaTrudne = (zapisany.wykonania ?? []).filter((w) => w.feedback === "za trudne").map((w) => ({
      positionId: w.positionId, tydzien: w.tydzien, data: w.data,
      numer: numerTygodniaNaEkranie(zapisany.plan, w.tydzien),
      nazwa: katalog.poId(w.cwiczenieId ?? slot(w.positionId)?.cwiczenieId ?? "")?.nazwa ?? "—",
      lp: (slot(w.positionId)?.lp ?? "").replace(/\.$/, ""),
    }));
    dane.push({
      klientId: klient.id, klient: klient.nazwa, nazwaPlanu: nazwaPlanu(zapisany), planId: zapisany.id,
      przejrzane: odKlienta.przejrzaneOdKlienta(trenerId, klient.id),
      notatki, nagrania, zaTrudne,
    });
  }
  return skrzynkaOdKlientow(dane);
}

/**
 * Kto dziś wymaga uwagi trenera.
 *
 * To jest odpowiedź na pytanie, którego arkusz nie umiał zadać: przy kilkunastu
 * klientach trzeba było otwierać kilkanaście plików, żeby zauważyć, że ktoś
 * zniknął.
 *
 * Jeden wiersz na **klienta**, nie na plan. Wcześniej lista liczyła każdy
 * wysłany plan osobno, więc klient z trzema zamkniętymi cyklami wołał o uwagę
 * trzy razy — a wołać ma o niego jego bieżący plan, ten sam, który widzi
 * pod swoim linkiem.
 */
export function wymagajaUwagi(trenerId: number) {
  const wynik: { id: string; klientId: string; klient: string; wersja: number; nazwaPlanu: string | null;
    powody: Powod[] }[] = [];

  for (const klient of magazyn.listaKlientow(trenerId)) {
    const zapisany = magazyn.aktywnyPlan(trenerId, klient.id);
    // Klient sam zakończył cykl w aplikacji (23.11.2026) — czas na kolejny plan.
    // Woła, dopóki trener nie wyśle następnego (wtedy aktywny jest nowy).
    if (zapisany?.status === "zakończony" && zapisany.zakonczonyPrzezKlienta) {
      const r = realizacja(zapisany, klient);
      wynik.push({
        id: zapisany.id, klientId: klient.id, klient: klient.nazwa, wersja: zapisany.wersja,
        nazwaPlanu: nazwaPlanu(zapisany),
        powody: [{ rodzaj: "zakonczyl klient", ukonczonych: r.ukonczonych, zaplanowanych: r.zaplanowanych,
          dni: Math.max(0, dniOd(zapisany.zakonczonyPrzezKlienta) ?? 0) }],
      });
      continue;
    }
    if (!zapisany || zapisany.status !== "wysłany") continue;

    const r = realizacja(zapisany, klient);
    const c = cyklWCzasie(zapisany);
    const powody: Powod[] = [];

    if (!r.maDostep) {
      powody.push({ rodzaj: "bez linku" });
    } else if (r.dniOdOstatniej === null) {
      const odWyslania = dniOd(zapisany.zmieniony);
      if (odWyslania !== null && odWyslania >= 3) {
        powody.push({ rodzaj: "nie zaczal", dni: odWyslania });
      }
    } else if (r.dniOdOstatniej > PROG_STANAL) {
      powody.push({ rodzaj: "stanal", dni: r.dniOdOstatniej });
    }

    /**
     * Cykl przerobiony do końca — najpilniejszy powód, jaki może się tu pojawić,
     * bo klient **nie ma już czego trenować**.
     *
     * Pozostałe powody „końca cyklu" liczą się z daty startu, a ta bywa pusta:
     * plan bez wpisanej daty nie wołał więc o uwagę nigdy. Sprawdzone —
     * klient z 12 z 12 domkniętych treningów nie pojawiał się na liście
     * ani razu, choć to jest dokładnie ta chwila, w której trener ma zadziałać.
     */
    if (r.zaplanowanych > 0 && r.ukonczonych >= r.zaplanowanych) {
      powody.push({ rodzaj: "zrobiony", ukonczonych: r.ukonczonych });
    } else if (c.poCyklu) {
      powody.push({ rodzaj: "po cyklu", dni: -c.doKonca! });
    } else if (c.doKonca !== null && c.doKonca <= 7) {
      powody.push({ rodzaj: "koniec cyklu", doKonca: c.doKonca });
    }

    // Nagrania klienta bez Twojego komentarza ani oceny (29.11.2026).
    const bezKomentarza = odKlienta.nagraniaPlanu(trenerId, zapisany.id).filter((n) => !n.komentarz && !n.ocena && !n.odpowiedzi.length).length;
    if (bezKomentarza > 0) powody.push({ rodzaj: "nagrania", ile: bezKomentarza });
    // Nowe notatki klienta od ostatniego przejrzenia (08.12.2026).
    const notatek = odKlienta.noweNotatki(trenerId, zapisany.id, odKlienta.przejrzaneOdKlienta(trenerId, klient.id));
    if (notatek > 0) powody.push({ rodzaj: "notatki", ile: notatek });

    if (powody.length > 0) {
      wynik.push({
        id: zapisany.id, klientId: klient.id,
        klient: klient.nazwa, wersja: zapisany.wersja, nazwaPlanu: nazwaPlanu(zapisany), powody,
      });
    }
  }

  // Najpierw ci, którzy skończyli — bo nie mają już czego robić. Potem ci,
  // którzy zniknęli. Reszta poczeka.
  const waga = (p: Powod) =>
    p.rodzaj === "zrobiony" || p.rodzaj === "zakonczyl klient" ? 0 : p.rodzaj === "nagrania" || p.rodzaj === "notatki" ? 0.5 : p.rodzaj === "stanal" ? 1
      : p.rodzaj === "nie zaczal" ? 2 : p.rodzaj === "bez linku" ? 3
        : p.rodzaj === "po cyklu" ? 4 : 5;
  return wynik.sort((a, b) => Math.min(...a.powody.map(waga)) - Math.min(...b.powody.map(waga)));
}
