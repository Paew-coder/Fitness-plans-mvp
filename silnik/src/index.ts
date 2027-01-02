/**
 * Silnik CraftMyPlan — jądro obliczeniowe przeniesione z MasterTemplate 5.17.
 *
 * Wszystko tutaj to funkcje czyste: te same wejścia dają ten sam wynik,
 * bez zapytań do bazy, dat i losowości. To warunek, żeby dało się je
 * przetestować co do grosza przeciwko arkuszowi.
 */

export * from "./typy.ts";
export * from "./pomocnicze.ts";
export * from "./rpe.ts";
export * from "./rampa.ts";
export * from "./odczyt-1rm.ts";
export * from "./adaptacja.ts";
export * from "./powtorzenia.ts";
export * from "./ciezar.ts";
export * from "./stres.ts";
export * from "./katalog.ts";
export * from "./porownanie-cykli.ts";
export * from "./historia-klienta.ts";
export * from "./progresja.ts";
export * from "./seria-robocza.ts";
export * from "./widelki.ts";
export * from "./oddech.ts";
export * from "./bieg.ts";
export * from "./seria-maksymalna.ts";
export * from "./przerwa.ts";
export * from "./top-set.ts";
export * from "./plan.ts";
export * from "./szablony-planow.ts";
export { SZABLONY_BASE44 } from "./dane/szablony.ts";
export * from "./walidacja.ts";
export { TABELA_RPE, TABELA_STRES_CALKOWITY, TABELA_STRES_CENTRALNY, TABELA_STRES_OBWODOWY } from "./dane/tabele.ts";
export { BAZA_CWICZEN } from "./dane/cwiczenia.ts";
export * from "./wideo.ts";
export { FILMY_CWICZEN, ZRODLA_WIDEO } from "./dane/filmy.ts";
