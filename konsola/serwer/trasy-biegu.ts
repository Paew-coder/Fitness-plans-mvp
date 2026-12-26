/** Analiza ruchu przy kliencie (bieg, przysiad, inne) — film i wyniki; zapis w `analizy-biegu.ts`. */
import * as odKlienta from "../od-klienta.ts";
import * as konwersja from "../konwersja-nagran.ts";
import * as analizyBiegu from "../analizy-biegu.ts";
import * as magazyn from "../magazyn.ts";
import { nazwaKlienta } from "./wartosci.ts";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";

/** `/api/analizy-biegu…`. */
export async function trasyBiegu(
  { req, res, url, sciezka, trenerId, json, blad, cialo, wyslijNagranie }: Zadanie,
): Promise<Wynik> {
  /*
   * Analiza biegu (05.12.2026): film z bieżni przy kliencie — istniejącym
   * (`?klientId=`) albo nowym (`?nowyKlient=Imię Nazwisko`). Ciało to film.
   * Potem `PUT` z wynikami (podsumowanie z przeglądarki) i notatką.
   * `?cwiczenie=` (25.12.2026; lista w `analizy-biegu.ts`); bez niego — bieg, jak dotąd.
   */
  if (sciezka === "/api/analizy-biegu" && req.method === "POST") {
    const cwiczenie = url.searchParams.get("cwiczenie") ?? "bieg";
    if (!analizyBiegu.toCwiczenieAnalizy(cwiczenie)) return blad(res, "Nieznane ćwiczenie analizy.");
    let klientId = url.searchParams.get("klientId") ?? "";
    const nowy = url.searchParams.get("nowyKlient");
    if (nowy !== null) {
      const sprawdzona = nazwaKlienta(nowy);
      if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
      klientId = magazyn.zapewnijKlienta(trenerId, sprawdzona.nazwa).id;
    }
    const klient = klientId ? magazyn.wczytajKlienta(trenerId, klientId) : null;
    if (!klient) return blad(res, "Wybierz klienta albo wpisz nowego.", 404);
    let a: analizyBiegu.AnalizaBiegu;
    try {
      a = await analizyBiegu.zapiszAnalize(req, trenerId, klient.id,
        String(req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase(), cwiczenie);
    } catch (e) {
      if (e instanceof odKlienta.BladNagrania) return blad(res, e.message, 413);
      throw e;
    }
    konwersja.sprawdz("analiza_biegu", trenerId, a.id);
    return json(res, { ...a, klient: klient.nazwa });
  }
  const analizaBiegu = sciezka.match(/^\/api\/analizy-biegu\/([A-Za-z0-9_-]{8,})(\/film)?$/);
  if (analizaBiegu) {
    const a = analizyBiegu.analiza(trenerId, analizaBiegu[1]!);
    if (!a) return blad(res, "Nie ma takiej analizy", 404);
    if (analizaBiegu[2] && req.method === "GET") return wyslijNagranie(req, res, a.sciezka, a.typ);
    const opis = () => {
      const b = analizyBiegu.analiza(trenerId, a.id)!;
      const { sciezka: _s, ...reszta } = b;
      return { ...reszta, klient: magazyn.wczytajKlienta(trenerId, b.klientId)?.nazwa ?? null,
        ...(konwersja.przygotowywane(b.id) ? { przygotowywane: true } : {}) };
    };
    if (!analizaBiegu[2] && req.method === "GET") return json(res, opis());
    if (!analizaBiegu[2] && req.method === "PUT") {
      const { wyniki, notatka, cwiczenie } = await cialo(req);
      if (wyniki !== undefined && (typeof wyniki !== "object" || JSON.stringify(wyniki).length > 20_000)) {
        return blad(res, "Wyniki analizy mają zły kształt.");
      }
      if (notatka !== undefined && notatka !== null && (typeof notatka !== "string" || notatka.length > analizyBiegu.NOTATKA_ANALIZY_MAKS)) {
        return blad(res, `Notatka może mieć najwyżej ${analizyBiegu.NOTATKA_ANALIZY_MAKS} znaków.`);
      }
      if (cwiczenie !== undefined && !analizyBiegu.toCwiczenieAnalizy(cwiczenie)) return blad(res, "Nieznane ćwiczenie analizy.");
      analizyBiegu.aktualizujAnalize(trenerId, a.id, { wyniki, notatka, cwiczenie });
      return json(res, opis());
    }
    if (!analizaBiegu[2] && req.method === "DELETE") {
      analizyBiegu.usunAnalize(trenerId, a.id);
      return json(res, { usuniete: a.id });
    }
  }

  return DALEJ;
}
