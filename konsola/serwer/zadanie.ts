/**
 * Umowa między `serwer.ts` a modułami tras.
 *
 * Trasa zwraca `DALEJ`, gdy żądanie nie jest dla niej — wtedy `serwer.ts` pyta
 * następną. Każde inne zakończenie znaczy „odpowiedź już poszła”. Dlatego
 * funkcja trasy zawsze kończy się `return DALEJ;`: bez tego żądanie, którego
 * nie zna, wisiałoby bez odpowiedzi.
 *
 * `json`, `blad`, `cialo` i `wyslijNagranie` mieszkają jeszcze w `serwer.ts`,
 * którego nie da się importować (import postawiłby nasłuch) — trasy dostają je
 * razem z żądaniem. Gdy dostaną własny plik, wystarczy je stamtąd importować.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

/** „To nie moja trasa — pytaj dalej”. */
export const DALEJ = Symbol("dalej");
export type Wynik = void | typeof DALEJ;

/** Żądanie na trasie bez logowania — nie ma tu trenera i nie ma go skąd wziąć. */
export type ZadaniePubliczne = { req: IncomingMessage; res: ServerResponse; sciezka: string };

/** Żądanie zalogowanego trenera — za bramką w `serwer.ts`. */
export type Zadanie = ZadaniePubliczne & {
  url: URL;
  trenerId: number;
  json: (res: ServerResponse, dane: unknown, kod?: number) => void;
  blad: (res: ServerResponse, wiadomosc: string, kod?: number) => void;
  cialo: (req: IncomingMessage) => Promise<any>;
  wyslijNagranie: (req: IncomingMessage, res: ServerResponse, sciezka: string, typ: string) => void;
};
