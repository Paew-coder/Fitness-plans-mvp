/**
 * Kontrola kształtu planu na wejściu do serwera.
 *
 * To jest granica między tym, co przyszło z sieci, a tym, co idzie do silnika
 * i do bazy. Silnik zakłada, że dostaje plan — i ma pełne prawo zakładać, bo
 * jest czystą matematyką. Sprawdzenie, czy to naprawdę plan, należy tutaj.
 *
 * Dwa rodzaje szkody, które to zatrzymuje:
 *
 *   1. **Awaria zamiast odmowy.** `sloty` jako tekst dawało „plan.sloty.filter
 *      is not a function" z kodem 500 — czyli komunikat z wnętrza Node'a
 *      zamiast zdania po polsku.
 *   2. **Cichy zapis czegoś, co nie jest planem.** Plan bez `sloty` albo z
 *      `serieMaksymalne` jako tekstem zapisywał się bez słowa i psuł dopiero
 *      przy odczycie — czyli trener tracił dostęp do cyklu, którego przed
 *      chwilą używał.
 *
 * Sprawdzamy **kształt**, nie sens. Czy plan ma sens — czy ćwiczenia są z BAZY,
 * czy da się policzyć ciężary — mówi `sprawdzPlan` w silniku, i to jest osobne
 * pytanie, zadawane po wczytaniu.
 */
import { TRYBY_AKCESORIOW, CZESCI_PLANU } from "../silnik/src/typy.ts";
import { bladWidelek } from "../silnik/src/widelki.ts";
import { TYGODNI_MAX, TYGODNI_MIN } from "../silnik/src/tygodnie.ts";

/** Szkielet to 5 dni po 12 pozycji; zapas na wypadek zmiany układu. */
const MAX_SLOTOW = 100;
const MAX_SERII = 300;
const MAX_TOPSETOW = 60;   // od 27.09.2026 TOP SET może stać przy każdym ćwiczeniu dnia
/** Uwaga trenera do ćwiczenia — kilka zdań, nie instrukcja na stronę. */
export const UWAGA_MAKS = 500;

const jestObiektem = (w: unknown): w is Record<string, unknown> =>
  typeof w === "object" && w !== null && !Array.isArray(w);

const jestLiczba = (w: unknown): w is number =>
  typeof w === "number" && Number.isFinite(w);

/**
 * Zwraca komunikat po polsku albo `null`, gdy kształt jest w porządku.
 * Komunikat trafia wprost do trenera, więc mówi, co jest nie tak, a nie
 * którą funkcję to wywróciło.
 */
export function bladKsztaltuPlanu(plan: unknown): string | null {
  if (!jestObiektem(plan)) return "Plan musi być obiektem";

  // Nazwa planu z konsoli (06.11.2026).
  if (plan.tytul != null && (typeof plan.tytul !== "string" || plan.tytul.length > 60)) {
    return "Nazwa planu musi być tekstem do 60 znaków";
  }

  // ── sloty ─────────────────────────────────────────────────────────
  if (!Array.isArray(plan.sloty)) return "Plan musi mieć listę slotów";
  if (plan.sloty.length > MAX_SLOTOW) {
    return `Plan może mieć najwyżej ${MAX_SLOTOW} slotów`;
  }
  for (const [i, slot] of plan.sloty.entries()) {
    const gdzie = `Slot ${i + 1}`;
    if (!jestObiektem(slot)) return `${gdzie} nie jest obiektem`;
    if (typeof slot.positionId !== "string" || !slot.positionId) {
      return `${gdzie} nie ma identyfikatora pozycji`;
    }
    if (!jestLiczba(slot.dzien)) return `${gdzie} nie ma numeru dnia`;
    // Numer pozycji (Lp.) — od 10.10.2026 trener ustawia go w konsoli.
    if (slot.lp != null && (typeof slot.lp !== "string" || slot.lp.length > 20)) {
      return `${gdzie}: numer pozycji (Lp.) musi być krótkim tekstem, np. „A2.”`;
    }
    if (slot.cwiczenieId != null && typeof slot.cwiczenieId !== "string") {
      return `${gdzie}: ćwiczenie musi być identyfikatorem albo pustką`;
    }
    if (slot.tygodnie != null && !jestObiektem(slot.tygodnie)) {
      return `${gdzie}: tygodnie muszą być obiektem`;
    }
    // Bój główny z decyzji trenera („G"); pusto = reguła z silnika.
    if (slot.bojGlowny != null && typeof slot.bojGlowny !== "boolean") {
      return `${gdzie}: bój główny musi być prawdą albo fałszem`;
    }
    // Bój siłowy w hipertrofii („S"); pusto = jak cały plan.
    if (slot.bojSilowy != null && typeof slot.bojSilowy !== "boolean") {
      return `${gdzie}: bój siłowy musi być prawdą albo fałszem`;
    }
    // Przesunięcie powtórzeń („±”, 19.10.2026); pusto = 0.
    if (slot.przesunieciePowtorzen != null && (!Number.isInteger(slot.przesunieciePowtorzen)
        || Math.abs(slot.przesunieciePowtorzen as number) > 30)) {
      return `${gdzie}: przesunięcie powtórzeń musi być liczbą całkowitą od −30 do 30`;
    }
    // Widełki („W”, 26.12.2026) — zakres powtórzeń; z niego liczy się ciężar.
    if (slot.widelki != null) {
      const zly = bladWidelek(slot.widelki);
      if (zly) return `${gdzie}: ${zly}`;
    }
    if (slot.przedWidelkami != null && (!jestObiektem(slot.przedWidelkami)
        || !Object.values(slot.przedWidelkami).every((x: any) => jestObiektem(x)
          && ["serie", "powtorzenia", "rpe"].every((p) => x[p] == null || (jestLiczba(x[p]) && x[p] >= 0 && x[p] <= 1000))))) {
      return `${gdzie}: stan sprzed widełek jest uszkodzony`;
    }
    // Uwaga trenera do ćwiczenia (30.10.2026) — klient widzi ją przy ćwiczeniu.
    if (slot.uwaga != null && (typeof slot.uwaga !== "string" || slot.uwaga.length > UWAGA_MAKS)) {
      return `${gdzie}: uwaga do ćwiczenia musi być tekstem do ${UWAGA_MAKS} znaków`;
    }
    // Stan sprzed „↗” — przywracany przy jego wyłączeniu.
    if (slot.przedRpeRosnacym != null && !jestObiektem(slot.przedRpeRosnacym)) {
      return `${gdzie}: stan sprzed RPE 7,5 → 10 jest uszkodzony`;
    }
    // Tryb liczenia ciężaru dla tego jednego ćwiczenia; pusto = jak w planie.
    if (slot.trybCiezaru != null && !TRYBY_AKCESORIOW.includes(slot.trybCiezaru as never)) {
      return `${gdzie}: tryb ciężaru musi być jednym z: ${TRYBY_AKCESORIOW.join(", ")}`;
    }
    for (const [tydzien, parametry] of Object.entries(slot.tygodnie ?? {})) {
      if (!jestObiektem(parametry)) {
        return `${gdzie}, tydzień ${tydzien}: parametry muszą być obiektem`;
      }
      // Ciężar wybrany przez klienta — silnik niesie go na kolejne tygodnie.
      const k = parametry.ciezarKlienta;
      if (k != null && (!jestObiektem(k) || !jestLiczba(k.kg) || k.kg <= 0
          || typeof k.cwiczenieId !== "string")) {
        return `${gdzie}, tydzień ${tydzien}: ciężar wybrany przez klienta jest uszkodzony`;
      }
      // Serie klienta przy widełkach — silnik liczy z nich kolejny tydzień.
      const ww = parametry.wynikWidelek;
      if (ww != null && (!jestObiektem(ww) || typeof ww.cwiczenieId !== "string" || !Array.isArray(ww.serie)
          || !ww.serie.every((x: any) => jestObiektem(x) && (x.ciezar == null || jestLiczba(x.ciezar))
            && (x.powtorzenia == null || jestLiczba(x.powtorzenia))))) {
        return `${gdzie}, tydzień ${tydzien}: wynik klienta przy widełkach jest uszkodzony`;
      }
      // % 1RM przy dwuboju (16.10.2026) — z niego idzie ciężar.
      if (parametry.procent != null && (!jestLiczba(parametry.procent)
          || parametry.procent < 20 || parametry.procent > 120)) {
        return `${gdzie}, tydzień ${tydzien}: procent 1RM musi być liczbą z zakresu 20–120`;
      }
      // TOP SET z telefonu — ocena i ciężar, które czyta konsola.
      const ts = parametry.topSetKlienta;
      if (ts != null && (!jestObiektem(ts)
          || (ts.feedback != null && ts.feedback !== "za trudne" && ts.feedback !== "za łatwe")
          || (ts.kg != null && (!jestLiczba(ts.kg) || ts.kg <= 0)))) {
        return `${gdzie}, tydzień ${tydzien}: TOP SET klienta jest uszkodzony`;
      }
    }
  }

  // ── serie maksymalne ──────────────────────────────────────────────
  if (!Array.isArray(plan.serieMaksymalne)) {
    return "Plan musi mieć listę serii maksymalnych";
  }
  if (plan.serieMaksymalne.length > MAX_SERII) {
    return `Plan może mieć najwyżej ${MAX_SERII} serii maksymalnych`;
  }
  for (const [i, seria] of plan.serieMaksymalne.entries()) {
    const gdzie = `Seria maksymalna ${i + 1}`;
    if (!jestObiektem(seria)) return `${gdzie} nie jest obiektem`;
    if (typeof seria.cwiczenieId !== "string" || !seria.cwiczenieId) {
      return `${gdzie} nie wskazuje ćwiczenia`;
    }
    if (!jestLiczba(seria.ciezar) || !jestLiczba(seria.powtorzenia)) {
      return `${gdzie}: ciężar i powtórzenia muszą być liczbami`;
    }
    // Opis kalibracji silnik pomija, ale czytają go oba ekrany. Tekst zamiast
    // liczby przeszedłby tu bez słowa i wysypał dopiero konsolę u trenera.
    if (seria.kalibracja != null) {
      const k = seria.kalibracja;
      if (!jestObiektem(k) || !jestLiczba(k.ciezar) || !jestLiczba(k.powtorzenia)
        || !jestLiczba(k.rpe) || !jestLiczba(k.tydzien)
        || (k.oneRMPrzed != null && !jestLiczba(k.oneRMPrzed))
        || (k.ciezarPlanu != null && !jestLiczba(k.ciezarPlanu))
        || (k.pierwotne != null && (!Array.isArray(k.pierwotne) || k.pierwotne.length > 20
          || !k.pierwotne.every((p: any) => jestObiektem(p) && typeof p.cwiczenieId === "string"
            && jestLiczba(p.ciezar) && jestLiczba(p.powtorzenia))))) {
        return `${gdzie}: opis serii, z której policzono 1RM, jest uszkodzony`;
      }
    }
    // 1RM sprzed zmiany w środku cyklu, tydzień po tygodniu (17.10.2026).
    if (seria.wczesniej != null && (!Array.isArray(seria.wczesniej) || seria.wczesniej.length > 8
      || !seria.wczesniej.every((w: any) => jestObiektem(w) && Number.isInteger(w.doTygodnia)
        && w.doTygodnia >= 1 && w.doTygodnia <= 8 && jestLiczba(w.oneRM) && w.oneRM >= 0))) {
      return `${gdzie}: 1RM z wcześniejszych tygodni jest uszkodzone`;
    }
    // 1RM z treningu, które ta seria zastąpiła — wraca, gdy klient ją usunie.
    if (seria.zastapionaKalibracja != null) {
      const z = seria.zastapionaKalibracja;
      const k = jestObiektem(z) ? z.kalibracja : null;
      if (!jestObiektem(z) || !jestLiczba(z.ciezar) || !jestLiczba(z.powtorzenia)
        || !jestObiektem(k) || !jestLiczba(k.ciezar) || !jestLiczba(k.powtorzenia)
        || !jestLiczba(k.rpe) || !jestLiczba(k.tydzien)) {
        return `${gdzie}: zapamiętane 1RM z treningu jest uszkodzone`;
      }
    }
    // Numer cyklu, w którego tygodniu maksów padł ten wynik — czyta go konsola.
    if (seria.zTygodniaMaksow != null && !jestLiczba(seria.zTygodniaMaksow)) {
      return `${gdzie}: numer cyklu z tygodnia maksów musi być liczbą`;
    }
  }

  // ── TOP SETY ──────────────────────────────────────────────────────
  if (plan.topSety != null && !Array.isArray(plan.topSety)) {
    return "TOP SETY muszą być listą";
  }
  if (((plan.topSety as unknown[]) ?? []).length > MAX_TOPSETOW) {
    return `Plan może mieć najwyżej ${MAX_TOPSETOW} TOP SETÓW`;
  }
  for (const [i, top] of ((plan.topSety as unknown[]) ?? []).entries()) {
    if (!jestObiektem(top)) return `TOP SET ${i + 1} nie jest obiektem`;
    if (!jestLiczba(top.dzien)) return `TOP SET ${i + 1} nie ma numeru dnia`;
    if (top.wlaczony != null && typeof top.wlaczony !== "boolean") {
      return `TOP SET ${i + 1}: włączony musi być prawdą albo fałszem`;
    }
    /*
     * Włączony TOP SET musi wiedzieć, ile i przy czym.
     *
     * Odkąd TOP SET stawia się kliknięciem przy dowolnym ćwiczeniu, obie te
     * rzeczy przychodzą z przeglądarki przy każdym zapisie — a niekompletny
     * wpis nie wywraca niczego głośno, tylko po cichu daje klientowi wiersz
     * „TOP SET — RPE undefined". Wyłączony wpis może być pusty: nic nie znaczy
     * i nigdzie się nie pokazuje.
     */
    if (top.wlaczony === true
        && (typeof top.slotPositionId !== "string" || !top.slotPositionId)) {
      return `TOP SET ${i + 1} nie wskazuje ćwiczenia`;
    }
    if (top.slotPositionId != null && typeof top.slotPositionId !== "string") {
      return `TOP SET ${i + 1}: wskazanie ćwiczenia musi być identyfikatorem`;
    }
    /*
     * RPE per tydzień. Pusto znaczy „z szablonu" i tak jest normalnie —
     * wpis pojawia się dopiero wtedy, gdy trener zmieni liczbę w konkretnym
     * tygodniu. Sprawdzamy więc typy, nie obecność.
     */
    if (top.rpeTygodni != null) {
      if (!jestObiektem(top.rpeTygodni)) {
        return `TOP SET ${i + 1}: RPE tygodni musi być obiektem`;
      }
      for (const [tydzien, rpe] of Object.entries(top.rpeTygodni)) {
        if (!jestLiczba(rpe)) {
          return `TOP SET ${i + 1}, tydzień ${tydzien}: RPE musi być liczbą`;
        }
      }
    }
  }

  // % 1RM TOP SETU przy dwuboju (16.10.2026), per tydzień jak RPE.
  for (const [i, top] of (Array.isArray(plan.topSety) ? plan.topSety : []).entries()) {
    if (!jestObiektem(top) || top.procentTygodni == null) continue;
    if (!jestObiektem(top.procentTygodni)) return `TOP SET ${i + 1}: procent tygodni musi być obiektem`;
    for (const [tydzien, procent] of Object.entries(top.procentTygodni)) {
      if (!jestLiczba(procent) || procent < 20 || procent > 120) {
        return `TOP SET ${i + 1}, tydzień ${tydzien}: procent 1RM musi być liczbą z zakresu 20–120`;
      }
    }
  }

  // ── przełączniki ──────────────────────────────────────────────────
  if (!TRYBY_AKCESORIOW.includes(plan.trybAkcesoriow as never)) {
    return `Tryb akcesoriów musi być jednym z: ${TRYBY_AKCESORIOW.join(", ")}`;
  }
  if (!CZESCI_PLANU.includes(plan.czescPlanu as never)) {
    return `Część planu musi być jedną z: ${CZESCI_PLANU.join(", ")}`;
  }

  // ── rozgrzewki ────────────────────────────────────────────────────
  // Tekst idzie do telefonu klienta, a link do filmu wprost w `href` —
  // dlatego tylko http(s): „javascript:" w linku byłoby furtką.
  if (plan.rozgrzewki != null) {
    if (!Array.isArray(plan.rozgrzewki) || plan.rozgrzewki.length > 5) {
      return "Rozgrzewki muszą być listą, najwyżej jedna na dzień";
    }
    for (const r of plan.rozgrzewki as unknown[]) {
      if (!jestObiektem(r) || !jestLiczba(r.dzien) || r.dzien < 1 || r.dzien > 5) {
        return "Rozgrzewka musi wskazywać dzień 1–5";
      }
      if (typeof r.tekst !== "string" || r.tekst.length > 1000) {
        return `Rozgrzewka dnia ${r.dzien}: tekst najwyżej 1000 znaków`;
      }
      if (r.film != null && (typeof r.film !== "string" || r.film.length > 500
          || !/^https?:\/\/\S+$/.test(r.film))) {
        return `Rozgrzewka dnia ${r.dzien}: link do filmu musi zaczynać się od https://`;
      }
    }
  }

  // ── liczba tygodni (22.11.2026) ───────────────────────────────────
  if (plan.tygodni != null && !(Number.isInteger(plan.tygodni)
      && (plan.tygodni as number) >= TYGODNI_MIN && (plan.tygodni as number) <= TYGODNI_MAX)) {
    return `Liczba tygodni planu musi być liczbą całkowitą od ${TYGODNI_MIN} do ${TYGODNI_MAX}`;
  }

  // ── tygodnie po cyklu ─────────────────────────────────────────────
  for (const pole of ["deload", "tydzienMaksow"] as const) {
    if (plan[pole] != null && typeof plan[pole] !== "boolean") {
      return `${pole === "deload" ? "Deload" : "Tydzień maksów"} musi być prawdą albo fałszem`;
    }
  }
  if (plan.cwiczeniaMaksow != null) {
    if (!Array.isArray(plan.cwiczeniaMaksow)
        || plan.cwiczeniaMaksow.some((id) => typeof id !== "string" || !id)) {
      return "Boje do maksowania muszą być listą identyfikatorów ćwiczeń";
    }
    if (plan.cwiczeniaMaksow.length > MAX_SLOTOW) {
      return `Boi do maksowania może być najwyżej ${MAX_SLOTOW}`;
    }
  }

  return null;
}

/** Data w formacie, który rozumie i baza, i pole `<input type="date">`. */
export function bladDatyStartu(data: unknown): string | null {
  if (data == null || data === "") return null;
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return "Data startu musi być w formacie RRRR-MM-DD";
  }
  // `Date.parse` przyjmuje 30 lutego i po cichu przesuwa na 2 marca — czyli
  // cykl zaczynałby się innego dnia, niż trener wpisał. Porównanie po powrocie
  // do tekstu wychwytuje każdą taką datę.
  const data_ = new Date(`${data}T00:00:00Z`);
  const wroconaData = Number.isNaN(data_.getTime())
    ? "" : data_.toISOString().slice(0, 10);
  return wroconaData === data ? null : "Data startu nie istnieje w kalendarzu";
}

// ── propozycja asystenta ─────────────────────────────────────────────
//
// Propozycja przychodzi z przeglądarki tak samo, jak każde inne ciało
// żądania — i tak samo nie wolno jej wierzyć. To, że po drodze była
// odpowiedzią modelu, nie czyni jej zaufaną: do serwera wraca przez tę samą
// sieć, co wszystko inne.
//
// Sprawdzone na działającej konsoli: `dni` podane jako tekst dawało kod 500
// z komunikatem „((intermediate value) ?? []).map is not a function" — czyli
// wnętrze Node'a na ekranie trenera, zamiast zdania po polsku.
//
// Sprawdzamy sam kształt. Czy ćwiczenia istnieją i czy dzień się mieści —
// rozstrzyga `przeliczPropozycje`, które składa propozycję od nowa z BAZY
// i po drodze wyrzuca wszystko, czego nie zna.

/** Dni w planie to najwyżej 5; zapas na wypadek zmiany szkieletu. */
const MAX_DNI_PROPOZYCJI = 50;
const MAX_CWICZEN_W_DNIU = 60;

export function bladKsztaltuPropozycji(propozycja: unknown): string | null {
  if (!jestObiektem(propozycja)) return "Propozycja musi być obiektem";
  if (!Array.isArray(propozycja.dni)) return "Propozycja musi mieć listę dni";
  if (propozycja.dni.length === 0) return "Pusta propozycja";
  if (propozycja.dni.length > MAX_DNI_PROPOZYCJI) {
    return `Propozycja może mieć najwyżej ${MAX_DNI_PROPOZYCJI} dni`;
  }

  for (const [i, dzien] of propozycja.dni.entries()) {
    const gdzie = `Dzień ${i + 1} propozycji`;
    if (!jestObiektem(dzien)) return `${gdzie} nie jest obiektem`;
    if (!jestLiczba(dzien.dzien)) return `${gdzie} nie ma numeru`;
    if (dzien.cwiczenia != null && !Array.isArray(dzien.cwiczenia)) {
      return `${gdzie}: ćwiczenia muszą być listą`;
    }
    const cwiczenia = (dzien.cwiczenia ?? []) as unknown[];
    if (cwiczenia.length > MAX_CWICZEN_W_DNIU) {
      return `${gdzie} ma za dużo ćwiczeń (najwyżej ${MAX_CWICZEN_W_DNIU})`;
    }
    for (const [j, c] of cwiczenia.entries()) {
      if (!jestObiektem(c)) return `${gdzie}, pozycja ${j + 1} nie jest obiektem`;
    }
  }
  return null;
}
