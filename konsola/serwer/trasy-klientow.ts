/**
 * Klienci trenera: listy, kartoteka, link, scalanie, „Wymaga uwagi”,
 * „Od klientów”. Usunięcie klienta jest w `serwer.ts`.
 */
import * as odKlienta from "../od-klienta.ts";
import * as magazyn from "../magazyn.ts";
import { nazwaKlienta } from "./wartosci.ts";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";
import { realizacja, cyklWCzasie, nazwaPlanu } from "./realizacja.ts";
import { kartotekaKlienta, pozycjaListyKlientow } from "./kartoteka.ts";
import { skrzynka, wymagajaUwagi } from "./uwaga.ts";

/** `GET /api/plany` i `GET /api/klienci`. */
export async function trasyList({ req, res, sciezka, trenerId, json }: Zadanie): Promise<Wynik> {
  // ── lista planów ─────────────────────────────────────────────────
  if (sciezka === "/api/plany" && req.method === "GET") {
    const plany = magazyn.lista(trenerId).map((zapisany) => {
      const { plan, wykonania, ukonczoneDni, waga, wersjaKlienta, ...reszta } = zapisany;
      return {
        ...reszta,
        zmianyCzekaja: Boolean(wersjaKlienta),
        nazwaPlanu: nazwaPlanu(zapisany),
        cwiczen: plan.sloty.filter((s) => s.cwiczenieId).length,
        realizacja: realizacja(zapisany),
        cykl: cyklWCzasie(zapisany),
      };
    });
    return json(res, plany);
  }

  // ── klienci ──────────────────────────────────────────────────────
  if (sciezka === "/api/klienci" && req.method === "GET") {
    return json(res, magazyn.listaKlientow(trenerId)
      .map((k) => pozycjaListyKlientow(trenerId, k)));
  }

  return DALEJ;
}

/** Trasa jednego klienta: sprawdzone, że istnieje i należy do trenera. */
type ZadanieKlienta = Zadanie & { klientId: string | undefined; klient: magazyn.Klient; akcja: string | undefined };

/** Jeden klient — `/api/klienci/ID…`; klienta i akcję ustala `serwer.ts`. */
export async function trasyKlienta(
  { req, res, trenerId, json, blad, cialo, klientId, klient, akcja }: ZadanieKlienta,
): Promise<Wynik> {
  if (!akcja && req.method === "GET") {
    return json(res, kartotekaKlienta(trenerId, klientId!));
  }

  // Trener przejrzał notatki i nagrania klienta (08.12.2026) — znika z „Wymaga uwagi”.
  if (akcja === "/przejrzane" && req.method === "POST") {
    if (!magazyn.wczytajKlienta(trenerId, klientId!)) return blad(res, "Nie ma takiego klienta", 404);
    odKlienta.oznaczPrzejrzane(trenerId, klientId!);
    return json(res, { przejrzane: true });
  }
  // Włącznik nagrań od klienta (29.11.2026). Wyłączenie chowa przycisk
  // w telefonie; nagrania, które już są, zostają w konsoli.
  if (akcja === "/nagrania" && req.method === "PUT") {
    const { wlaczone } = await cialo(req);
    if (typeof wlaczone !== "boolean") return blad(res, "Podaj „wlaczone”: prawda albo fałsz.");
    magazyn.ustawNagrania(trenerId, klientId!, wlaczone);
    return json(res, kartotekaKlienta(trenerId, klientId!));
  }

  // Zmiana nazwy nie rusza identyfikatora — inaczej poprawienie literówki
  // rozdzieliłoby historię klienta na dwie osoby.
  if (!akcja && req.method === "PUT") {
    const sprawdzona = nazwaKlienta((await cialo(req)).nazwa);
    if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
    const nazwa = sprawdzona.nazwa;

    // Dwie kartoteki o tej samej nazwie to stan, w którym trener nie wie,
    // którą otwiera. Od łączenia jest osobna operacja, która zachowuje
    // historię — a nie zmiana nazwy, która by ją zdublowała.
    const kolizja = magazyn.wczytajKlienta(trenerId, magazyn.idKlienta(nazwa));
    if (kolizja && kolizja.id !== klient.id) {
      return blad(res, `Klient „${kolizja.nazwa}" już istnieje. `
        + "Jeśli to ta sama osoba, użyj „Połącz z innym klientem” — historia zostanie zachowana.");
    }

    magazyn.zapiszKlienta({ ...klient, nazwa });
    return json(res, kartotekaKlienta(trenerId, klientId!));
  }

  // Scalenie dwóch kartotek tej samej osoby. Powstają z literówki
  // w nazwisku, a zauważa się je zwykle po cyklu pracy — wtedy „usuń
  // i wpisz od nowa" znaczyłoby stratę wykonań, wagi i historii.
  if (akcja === "/polacz" && req.method === "POST") {
    const { celId } = await cialo(req);
    try {
      const wynik = magazyn.scalKlientow(trenerId, klientId!, String(celId ?? ""));
      return json(res, { ...wynik, celId, kartoteka: kartotekaKlienta(trenerId, String(celId)) });
    } catch (e) {
      return blad(res, e instanceof Error ? e.message : "Nie udało się scalić klientów");
    }
  }

  if (akcja === "/link" && req.method === "POST") {
    const token = klient.token ?? magazyn.nowyToken();
    magazyn.zapiszKlienta({ ...klient, token });
    return json(res, {
      token,
      sciezka: `/k/${token}`,
      widocznyPlan: magazyn.aktywnyPlan(trenerId, klientId!)?.id ?? null,
    });
  }

  if (akcja === "/link" && req.method === "DELETE") {
    magazyn.zapiszKlienta({ ...klient, token: undefined });
    return json(res, { uniewazniony: true });
  }

  return DALEJ;
}

/** `/api/uwaga` i `/api/od-klientow`. */
export async function trasyUwagi({ req, res, sciezka, trenerId, json }: Zadanie): Promise<Wynik> {
  /** Krótka lista tego, na co trener powinien dziś spojrzeć. */
  if (sciezka === "/api/uwaga" && req.method === "GET") {
    return json(res, wymagajaUwagi(trenerId));
  }
  if (sciezka === "/api/od-klientow" && req.method === "GET") {
    return json(res, skrzynka(trenerId));
  }

  return DALEJ;
}
