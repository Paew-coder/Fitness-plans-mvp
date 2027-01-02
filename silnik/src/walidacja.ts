import { PROGRESJE_Z_TABELI, wKategorii, type Uwaga } from "./typy.ts";
import { Katalog, katalog as katalogDomyslny } from "./katalog.ts";
import { numerLp, pozycjaBoju } from "./szablon-boju.ts";
import { konfliktSeriiMaksymalnych } from "./rpe.ts";
import { filmyCwiczenia } from "./wideo.ts";
import { POWT_MAX_PLANU } from "./rpe.ts";
import { numerRoboczy } from "./tygodnie.ts";
import type { Plan, PlanWyliczony } from "./plan.ts";

/**
 * Port 11 kontroli danych z zakładki Analiza, plus jedna, której arkusz mieć nie może:
 * powtórka ćwiczenia z poprzedniego cyklu klienta.
 *
 * Błąd blokuje wysyłkę planu. Ostrzeżenie wymaga świadomego potwierdzenia.
 */
export function sprawdzPlan(
  plan: Plan,
  wynik: PlanWyliczony,
  opcje: { katalog?: Katalog; cwiczeniaZPoprzedniegoCyklu?: readonly string[] } = {},
): Uwaga[] {
  const katalog = opcje.katalog ?? katalogDomyslny;
  const uwagi: Uwaga[] = [];
  const dodaj = (kod: string, poziom: Uwaga["poziom"], opis: string, pozycje: string[]) => {
    if (pozycje.length > 0 || poziom === "info") uwagi.push({ kod, poziom, opis, pozycje });
  };

  const t1 = wynik.tygodnie[0];
  const zCwiczeniem = t1.sloty.filter((s) => s.cwiczenie);

  dodaj("SLOTY_Z_CWICZENIEM", "info", "Sloty z ćwiczeniem", [String(zCwiczeniem.length)]);
  dodaj("SERIE_MAX_UZUPELNIONE", "info", "Serie maksymalne uzupełnione", [
    String(plan.serieMaksymalne.length),
  ]);
  dodaj("DNI_TRENINGOWE", "info", "Dni treningowe w planie", [String(wynik.dniTreningowe)]);

  /*
   * W pozycji A stoi coś, co nie jest bojem głównym.
   *
   * Aplikacja liczy to wtedy jak akcesorium — 3 serie, powtórzenia z coeff,
   * RPE 8, zamiast progresji bloku. To jest właściwe zachowanie, ale byłoby
   * ciche: trener widzi ćwiczenie na pierwszym miejscu dnia i ma prawo
   * zakładać, że prowadzi blok. Mówimy więc wprost, że nie prowadzi.
   *
   * Bojem głównym jest ćwiczenie z coeff 1,0 — w BAZIE ma je dokładnie
   * dziewiętnaście pozycji złożonych.
   */
  // Trener, który przy slocie sam rozstrzygnął „bój / akcesorium" (przycisk
  // „G"), wie, co robi — ostrzeżenie byłoby tylko szumem.
  const zdecydowane = new Set(plan.sloty.filter((s) => s.bojGlowny !== undefined).map((s) => s.positionId));
  // Tylko A1 — pierwsze miejsce dnia. A2 w superserii z bojem (od 10.10.2026
  // trener numeruje sam) to zwykle akcesorium, np. wiosłowanie do wyciskania.
  const pozycjaANieZlozona = zCwiczeniem
    .filter((s) => pozycjaBoju(s.lp) && numerLp(s.lp) === "A1" && s.cwiczenie!.coeff !== 1
      && !zdecydowane.has(s.positionId))
    .map((s) => `${s.positionId} ${s.cwiczenie!.nazwa}`);
  dodaj("POZYCJA_A_BEZ_BOJU", "ostrzezenie",
    "Na pierwszym miejscu dnia stoi ćwiczenie, które nie jest złożone — "
    + "liczy się jak akcesorium, nie jak bój główny",
    pozycjaANieZlozona);

  // Numeracja ustawiana przez trenera (10.10.2026): ten sam numer dwa razy
  // w jednym dniu to prawie na pewno pomyłka — klient zobaczy dwa „B1”.
  const powtorzone: string[] = [];
  for (const dzien of new Set(zCwiczeniem.map((s) => s.dzien))) {
    const numery = zCwiczeniem.filter((s) => s.dzien === dzien && numerLp(s.lp)).map((s) => numerLp(s.lp));
    for (const n of new Set(numery.filter((n, i) => numery.indexOf(n) !== i))) powtorzone.push(`dzień ${dzien}: ${n}`);
  }
  dodaj("NUMERACJA_POWTORZONA", "ostrzezenie",
    "Ten sam numer pozycji dwa razy w jednym dniu — zmień numer (Lp.) przy jednym z ćwiczeń",
    powtorzone);

  // Ciężar wpisany ręcznie nie reaguje ani na 1RM, ani na oceny klienta.
  // W tabeli widać go przy konkretnym tygodniu, ale trener patrzy zwykle na
  // jeden tydzień naraz — a nadpisanie z T5 działa przez cały cykl.
  const reczne = wynik.tygodnie.flatMap((t) =>
    t.sloty.filter((s) => s.cwiczenie && s.ciezarNadpisany)
      .map((s) => `T${numerRoboczy(t.tydzien) ?? t.tydzien} ${s.positionId}`));
  dodaj("CIEZAR_RECZNY", "info", "Ciężary wpisane ręcznie", reczne.length ? reczne : ["0"]);

  // Arkusz nie potrzebował tej kontroli: plik z planem zawsze miał treść, bo
  // powstawał przez wypełnianie. W aplikacji pusty plan da się utworzyć jednym
  // kliknięciem i — odkąd „wysłany" znaczy „widoczny dla klienta" — dałoby się
  // go wysłać. Klient zobaczyłby pusty ekran.
  dodaj(
    "PLAN_PUSTY",
    "blad",
    "Plan nie ma ani jednego ćwiczenia",
    zCwiczeniem.length === 0 ? ["cały plan"] : [],
  );

  /**
   * Slot wskazuje ćwiczenie, którego w BAZIE nie ma.
   *
   * Z ekranu konsoli to niemożliwe — ćwiczenie wybiera się z listy. Ale plan
   * wchodzi też przez import arkusza i przez API, a taki slot jest **niewidzialny**:
   * nie ma ćwiczenia, więc wypada ze wszystkich pozostałych kontroli, nie liczy
   * się do objętości i nie pokazuje się klientowi. W planie wygląda normalnie,
   * a w treningu go po prostu nie ma.
   */
  dodaj(
    "CWICZENIE_SPOZA_BAZY",
    "blad",
    "Slot wskazuje ćwiczenie, którego nie ma w BAZIE",
    plan.sloty
      .filter((s) => s.cwiczenieId && !katalog.poId(s.cwiczenieId))
      .map((s) => `${s.positionId} ${s.cwiczenieId}`),
  );

  dodaj(
    "SLOT_PUSTY_MIMO_SZKIELETU",
    "blad",
    "Slot ma wpisaną kategorię, ale nie ma ćwiczenia",
    plan.sloty.filter((s) => s.kategoriaSzkieletu && !s.cwiczenieId).map((s) => s.positionId),
  );

  dodaj(
    "NIEZGODNY_ZE_SZKIELETEM",
    "ostrzezenie",
    "Kategoria ćwiczenia nie zgadza się ze szkieletem",
    plan.sloty
      .filter((s) => {
        if (!s.cwiczenieId || !s.kategoriaSzkieletu) return false;
        const c = katalog.poId(s.cwiczenieId);
        // Kategoria dodatkowa też się liczy (FFE split squat w slocie „Ankle mobility”).
        return !c || !wKategorii(c, s.kategoriaSzkieletu);
      })
      .map((s) => s.positionId),
  );

  dodaj(
    "BEZ_FILMU",
    "ostrzezenie",
    "Ćwiczenie bez nagrania",
    // Film z bibliotek (filmy-cwiczen.json) też się liczy — link z arkusza
    // mógł zniknąć (23.10.2026: bez nagrań z prywatnego kanału trenera).
    zCwiczeniem
      .filter((s) => !s.cwiczenie!.film && filmyCwiczenia(s.cwiczenie!.id).length === 0)
      .map((s) => `${s.positionId} ${s.cwiczenie!.nazwa}`),
  );

  dodaj(
    "DO_WERYFIKACJI",
    "ostrzezenie",
    "Pozycja BAZY oznaczona DO WERYFIKACJI",
    zCwiczeniem
      .filter((s) => s.cwiczenie!.uwagi?.startsWith("DO WERYFIKACJI"))
      .map((s) => `${s.positionId} ${s.cwiczenie!.nazwa}`),
  );

  dodaj(
    "BRAK_1RM",
    "blad",
    "Brak serii maksymalnej — nie da się policzyć ciężaru",
    t1.sloty.filter((s) => s.ciezar === "— brak 1RM").map((s) => `${s.positionId} ${s.cwiczenie?.nazwa ?? ""}`),
  );

  dodaj(
    "USTAW_RECZNIE",
    "blad",
    "Podmienione ćwiczenie bez 1RM w T2–T6",
    wynik.tygodnie
      .slice(1)
      .flatMap((t) =>
        t.sloty
          .filter((s) => s.ciezar === "— ustaw ręcznie")
          .map((s) => `T${numerRoboczy(t.tydzien) ?? t.tydzien} ${s.positionId}`),
      ),
  );

  // Ciężar z %1RM liczymy do 20 powtórzeń (`procentPlanu`) — granica dotyczy ćwiczeń,
  // których ciężar z niej idzie (19.10.2026). Masa ciała, czas czy guma
  // mogą mieć więcej („10–15 → 12–17”).
  dodaj(
    "POWT_POZA_TABELA",
    "blad",
    `Za dużo powtórzeń przy ćwiczeniu z ciężarem (>${POWT_MAX_PLANU})`,
    wynik.tygodnie.flatMap((t) =>
      t.sloty
        .filter((s) => s.cwiczenie && PROGRESJE_Z_TABELI.includes(s.cwiczenie.progresja)
          && s.powtorzenia > POWT_MAX_PLANU)
        .map((s) => `T${numerRoboczy(t.tydzien) ?? t.tydzien} ${s.positionId}`),
    ),
  );

  dodaj(
    "KONFLIKT_SERII_MAX",
    "ostrzezenie",
    "Dwie serie maksymalne dają różny 1RM dla tego samego ćwiczenia",
    konfliktSeriiMaksymalnych(plan.serieMaksymalne),
  );

  // Tydzień maksów włączony, a nie ma w nim czego maksować — plan bez
  // przysiadu, wyciskania i martwego, a trener nie zaznaczył nic innego.
  // Klient dostałby pusty tydzień bez słowa wyjaśnienia.
  const maksy = wynik.tygodnieDodatkowe?.find((t) => t.rodzaj === "maksy");
  dodaj("MAKSY_BEZ_CWICZEN", "ostrzezenie",
    "Tydzień maksów nie ma ćwiczeń — zaznacz boje albo go wyłącz",
    plan.tydzienMaksow && maksy && maksy.sloty.length === 0 ? ["T8"] : []);

  const poprzednie = new Set(opcje.cwiczeniaZPoprzedniegoCyklu ?? []);
  dodaj(
    "POWTORKA_Z_POPRZEDNIEGO",
    "ostrzezenie",
    "Ćwiczenie było już w poprzednim cyklu tego klienta",
    zCwiczeniem
      .filter((s) => poprzednie.has(s.cwiczenie!.id))
      .map((s) => `${s.positionId} ${s.cwiczenie!.nazwa}`),
  );

  return uwagi;
}

/** Czy plan da się wysłać klientowi — brak otwartych błędów. */
export function planGotowyDoWyslania(uwagi: readonly Uwaga[]): boolean {
  return !uwagi.some((u) => u.poziom === "blad");
}
