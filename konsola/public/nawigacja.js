/**
 * Przejścia między ekranami konsoli.
 *
 * Lista klientów otwiera kartotekę, kartoteka plan, a plan wraca do kartoteki
 * — gdyby te pliki brały funkcje wprost od siebie, każdy musiałby wczytać się
 * przed każdym. Tu stoją same nazwy; prawdziwe funkcje podaje `app.js` raz,
 * przy starcie (`podlaczEkrany`). Dlatego wolno ich używać dopiero
 * w odpowiedzi na kliknięcie albo dane z serwera, nie podczas wczytywania
 * pliku. Wydzielone z `app.js` (25.12.2026).
 */

const ekrany = {};
export function podlaczEkrany(funkcje) { Object.assign(ekrany, funkcje); }

export const pokazListe = (...a) => ekrany.pokazListe(...a);
export const otworzKlienta = (...a) => ekrany.otworzKlienta(...a);
export const pokazZakladke = (...a) => ekrany.pokazZakladke(...a);
export const otworzPlan = (...a) => ekrany.otworzPlan(...a);
export const rysujPlan = (...a) => ekrany.rysujPlan(...a);
export const rysujDni = (...a) => ekrany.rysujDni(...a);
export const rysujAnalize = (...a) => ekrany.rysujAnalize(...a);
export const rysujSerieMax = (...a) => ekrany.rysujSerieMax(...a);
export const zapiszPozniej = (...a) => ekrany.zapiszPozniej(...a);
