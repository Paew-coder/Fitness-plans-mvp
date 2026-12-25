/** Nowy, pusty plan. Plan z arkusza (`/api/import`) jest w `serwer.ts`. */
import { TYGODNI_MAX, TYGODNI_MIN } from "../../silnik/src/tygodnie.ts";
import * as magazyn from "../magazyn.ts";
import { tekst, nazwaKlienta, liczbaZadania } from "./wartosci.ts";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";
import { obrazPlanu } from "./obraz-planu.ts";

/** `POST /api/plany`. */
export async function trasyNowegoPlanu({ req, res, sciezka, trenerId, json, blad, cialo }: Zadanie): Promise<Wynik> {
  // ── nowy plan ────────────────────────────────────────────────────
  if (sciezka === "/api/plany" && req.method === "POST") {
    const c = await cialo(req);
    const sprawdzona = nazwaKlienta(c.klient);
    if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
    const klient = sprawdzona.nazwa;
    // Numer cyklu przychodzi z sieci, więc musi być liczbą całkowitą z tego
    // świata — inaczej trafiłby do identyfikatora planu i do bazy.
    const wersja = Math.trunc(liczbaZadania(c.wersja) ?? 1);
    if (!(wersja >= 1 && wersja <= 999)) return blad(res, "Numer cyklu musi być z zakresu 1–999");
    const poprzedniId = tekst(c.poprzedniId) || undefined;
    // Liczba tygodni nowego planu (22.11.2026) — pusto = 6.
    const tygodni = c.tygodni == null || c.tygodni === "" ? null : liczbaZadania(c.tygodni);
    if (tygodni !== null && !(Number.isInteger(tygodni) && tygodni >= TYGODNI_MIN && tygodni <= TYGODNI_MAX)) {
      return blad(res, `Liczba tygodni musi być od ${TYGODNI_MIN} do ${TYGODNI_MAX}`);
    }
    const id = magazyn.nowyId(klient, wersja);
    if (magazyn.wczytaj(trenerId, id)) return blad(res, `Plan „${id}" już istnieje`);

    // Ten sam klient przy drugim cyklu nie powstaje drugi raz — dopasowanie
    // idzie po slugu, więc „Zofia K" i „zofia k." to jedna osoba.
    const osoba = magazyn.zapewnijKlienta(trenerId, klient);
    const zapisany = magazyn.zapisz({
      id, trenerId, klientId: osoba.id, klient: osoba.nazwa, wersja, status: "szkic",
      dataStartu: null, utworzony: "", zmieniony: "",
      poprzedniId,
      plan: { ...magazyn.pustyPlan(osoba.nazwa), ...(tygodni !== null && tygodni !== 6 ? { tygodni } : {}) },
    });
    return json(res, obrazPlanu(zapisany), 201);
  }

  return DALEJ;
}
