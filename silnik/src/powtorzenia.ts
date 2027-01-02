import { type Coeff, type CzescPlanu, type Progresja, type Tydzien } from "./typy.ts";
import { numerRoboczy } from "./tygodnie.ts";
import { ogranicz } from "./pomocnicze.ts";
import { POWT_MAX_PLANU, POWT_MIN } from "./rpe.ts";
import { CZAS_MAKS_S, naCzas } from "./czas.ts";

/**
 * Górna granica automatu bez tabeli %1RM (masa ciała, czas, guma…). Przy
 * ciężarze granicą jest `POWT_MAX_PLANU`; tu tylko zabezpieczenie przed
 * liczbą od czapy (19.10.2026: „10–15 → wpiszę 12 → ma iść 12–17”).
 */
export const POWT_MAX_BEZ_TABELI = 30;
/** To samo przy naprzemiennych — liczba jest łączna, więc to po 20 na stronę. */
export const POWT_MAX_NA_STRONY = 40;

/** Najwięcej, co automat i „±” dadzą w tygodniu (przy czasie — sekundy). */
export const granicaPowtorzen = (o: { czas?: boolean; bezTabeli?: boolean; naStrone?: boolean }): number =>
  o.czas ? CZAS_MAKS_S : !o.bezTabeli ? POWT_MAX_PLANU : o.naStrone ? POWT_MAX_NA_STRONY : POWT_MAX_BEZ_TABELI;

/**
 * Przesunięcie powtórzeń w obrębie bloku. Blok pierwszy to T1–T3, drugi T4–T6 —
 * objętość rośnie wewnątrz bloku, a T4 restartuje.
 */
export function offsetTygodnia(tydzien: number): 0 | 1 | 2 {
  return (((numerRoboczy(tydzien) ?? tydzien) - 1) % 3) as 0 | 1 | 2;
}

/**
 * Powtórzenia bazowe akcesorium — wynikają z coeff i przełącznika części planu
 * (Analiza!B5). Bój główny nie przechodzi przez ten automat: jego serie,
 * powtórzenia i RPE ustawia trener wprost.
 */
export function powtorzeniaBazowe(coeff: Coeff, czesc: CzescPlanu): number {
  // Hipertrofia — trener, 27.09.2026: cz. 1 złożone 10–12, izolacje 12–14;
  // cz. 2 złożone 8–10, izolacje 10–12. Ćwiczenie złożone idzie tu razem
  // z pomocniczymi (≥ 0,75), nie na 6 jak w części siłowej. Do 27.09
  // hipertrofia miała jedną część: 12/14.
  if (czesc === "hipertrofia") return coeff >= 0.75 ? 10 : 12;
  if (czesc === "hipertrofia 2") return coeff >= 0.75 ? 8 : 10;
  if (coeff >= 1) return 6;
  if (coeff >= 0.75) return czesc === "objętość" ? 8 : 6;
  return czesc === "objętość" ? 10 : 8;
}

/**
 * Przesunięcie powtórzeń przez cały cykl — dla ćwiczeń z masą ciała.
 *
 * Trener, 10.10.2026: „glute crusher na tygodnie 1–3 ma progresję 10–12
 * powtórzeń, bo jest z masą ciała, ale na tygodnie 4–6 znowu ma 10–12, co jest
 * bez sensu, bo ktoś powtarza to samo. W tego typu ćwiczeniu powinno być od T1
 * do T6 10–15 powtórzeń”. Restart w T4 ma sens przy ciężarze: blok II podnosi
 * RPE, czyli kilogramy. Przy masie ciała nie ma czego dociążyć — rosnąć mogą
 * tylko powtórzenia, więc rosną przez cały cykl. Deload (T7) wraca do T1 —
 * patrz `przeliczPlan`.
 */
export function offsetCyklu(tydzien: number): number {
  // Klucz tygodnia — T7–T12 to 9–14 (`tygodnie.ts`); poza cyklem jak ostatni z sześciu.
  return (numerRoboczy(tydzien) ?? 6) - 1;
}

/**
 * Pełny automat powtórzeń akcesorium (kolumna E w arkuszu):
 * baza z coeff, plus przesunięcie tygodnia w bloku (przy masie ciała — w całym
 * cyklu, `offsetCyklu`), plus korekta z odczuć (tylko dla progresji
 * bezciężarowych), plus przesunięcie trenera („±”, 19.10.2026) — obcięte do
 * 1–20 (`POWT_MAX_PLANU`), a bez tabeli %1RM wyżej (`granicaPowtorzen`).
 */
export function powtorzeniaAkcesorium(args: {
  coeff: Coeff;
  czesc: CzescPlanu;
  tydzien: Tydzien;
  korekta?: number;
  /** Ćwiczenie z masą ciała: powtórzenia rosną T1→T6 bez restartu w T4. */
  przezCalyCykl?: boolean;
  /** „±” w konsoli — o tyle idzie cała progresja tego ćwiczenia. */
  przesuniecieTrenera?: number;
  /** Ciężar nie idzie z tabeli %1RM — powtórzeń może być więcej niż 20. */
  bezTabeli?: boolean;
  /**
   * Naprzemienne (02.01.2027): progresja idzie o jedno powtórzenie na stronę,
   * czyli o 2 łącznie — 12 · 14 · 16. Po jednym łącznie dawało po zaokrągleniu
   * 12 · 14 · 14, czyli T3 bez postępu.
   */
  naStrone?: boolean;
  /** Ćwiczenie na czas (27.10.2026): liczba to sekundy, górna granica `CZAS_MAKS_S`. */
  czas?: boolean;
}): number {
  const { coeff, czesc, tydzien, korekta = 0, przezCalyCykl = false,
    przesuniecieTrenera = 0, bezTabeli = false, czas = false, naStrone = false } = args;
  const baza = powtorzeniaBazowe(coeff, czesc);
  const przesuniecie = (przezCalyCykl ? offsetCyklu(tydzien) : offsetTygodnia(tydzien)) * (naStrone ? 2 : 1);
  return ogranicz(baza + przesuniecie + korekta + przesuniecieTrenera, POWT_MIN,
    granicaPowtorzen({ czas, bezTabeli, naStrone }));
}

/**
 * Powtórzenia ćwiczenia naprzemiennego (20.11.2026) — łącznie na obie strony,
 * więc parzyste. Nieparzyste zawsze w górę (13 → 14, 15 → 16): progresja nie
 * cofa się ani o tydzień, decyzja trenera. Do 02.01.2027 przy ciężarze 15 szło
 * w dół, na 14, bo tabela %1RM kończyła się na 15.
 */
export function parzystePowtorzenia(powtorzenia: number): number {
  return powtorzenia % 2 === 0 ? powtorzenia : powtorzenia + 1;
}

/**
 * Czy progresja idzie po jednym na stronę (`naStrone`): każde naprzemienne
 * poza ćwiczeniami na czas. Najpierw tylko przy ciężarze — trener przy Goblet
 * Cossack Squat (masa ciała): „w T3 znowu nie zmienił się na 16 z 14 w T2,
 * popraw wszędzie ten błąd”.
 */
export const progresjaNaStrone = (c: { naprzemienne?: boolean; progresja: Progresja }): boolean =>
  !!c.naprzemienne && !naCzas(c.progresja);
