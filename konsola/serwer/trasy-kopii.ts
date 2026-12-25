/** „Pobierz kopię” w konsoli — `/api/kopia/…`; samo pakowanie w `kopia-pobrana.ts`. */
import { dzisiaj } from "../czas.ts";
import { stanKopii, wyslijBaze, wyslijNagraniaTar } from "../kopia-pobrana.ts";
import { baza } from "../baza/polaczenie.ts";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";

/** Stan kopii, baza, nagrania. */
export async function trasyKopii({ req, res, sciezka, json, blad }: Zadanie): Promise<Wynik> {
  /*
   * Kopia poza serwerem (24.12.2026) — „Pobierz kopię” w konsoli. Baza
   * obejmuje wszystkich trenerów instalacji, więc tylko tam, gdzie trener
   * jest jeden (tak jest u nas); przy kilku — odmowa zamiast cudzych danych.
   */
  if (sciezka.startsWith("/api/kopia/") && req.method === "GET") {
    const trenerow = (baza().prepare("SELECT COUNT(*) AS ile FROM trener").get() as { ile: number }).ile;
    if (trenerow > 1) return blad(res, "Kopia całej bazy działa tylko w instalacji z jednym trenerem.", 403);
    const dzis = dzisiaj();
    if (sciezka === "/api/kopia/stan") return json(res, stanKopii());
    if (sciezka === "/api/kopia/baza") return void await wyslijBaze(res, `craftmyplan-baza-${dzis}.db`);
    if (sciezka === "/api/kopia/nagrania") return void await wyslijNagraniaTar(res, `craftmyplan-nagrania-${dzis}.tar`);
    return blad(res, "Nie ma takiej kopii", 404);
  }

  return DALEJ;
}
