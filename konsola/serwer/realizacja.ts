/**
 * Co klient zrobił i gdzie jest w cyklu — liczone z zapisanego planu.
 * Bez żądań i odpowiedzi; korzystają z tego ekrany trenera i widok klienta.
 */
import {
  przeliczPlan, tydzienWyliczony, tygodniePlanu, numerTygodniaNaEkranie, TYDZIEN_DELOADU, TYDZIEN_MAKSOW,
  type Plan,
} from "../../silnik/src/plan.ts";
import { dniOd } from "../czas.ts";
import * as magazyn from "../magazyn.ts";

/**
 * Realizacja planu — co klient faktycznie zrobił.
 *
 * Tego arkusz nie potrafi w ogóle: przechowuje plan, nie wykonanie. Dopiero
 * odkąd klient odhacza treningi w telefonie, da się odpowiedzieć na pytanie
 * „czy on w ogóle ćwiczy".
 */
export function realizacja(zapisany: magazyn.ZapisanyPlan, klient?: magazyn.Klient | null) {
  const ukonczone = zapisany.ukonczoneDni ?? [];
  const wykonania = zapisany.wykonania ?? [];
  const dniWPlanie = new Set(zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien));

  const daty = [...ukonczone.map((u) => u.data), ...wykonania.map((w) => w.data)].sort();
  const ostatniaAktywnosc = daty.at(-1) ?? null;

  // W dniach kalendarzowych, nie w dobach: trening z wczorajszego wieczoru ma
  // być „wczoraj", a nie „dziś" tylko dlatego, że nie minęły jeszcze 24 godziny.
  const dniOdOstatniej = dniOd(ostatniaAktywnosc);

  // Dzień „rozpoczęty" to taki, w którym klient cokolwiek ocenił — nawet jeśli
  // zapomniał kliknąć „Zakończ trening". Na siłowni to się zdarza notorycznie,
  // a licząc tylko domknięte dni widzielibyśmy zero przy klientach, którzy ćwiczą.
  // Wykonanie zna tylko slot, więc dzień trzeba odczytać z planu.
  const dzienSlotu = new Map(zapisany.plan.sloty.map((s) => [s.positionId, s.dzien]));
  const kluczDnia = (tydzien: number, dzien: number | undefined) => `${tydzien}/${dzien}`;
  const domkniete = new Set(ukonczone.map((u) => kluczDnia(u.tydzien, u.dzien)));
  // Tydzień maksów to jeden dzień, choć boje stoją w planie w różnych dniach.
  const dzienWpisu = (w: magazyn.Wykonanie) =>
    w.tydzien === TYDZIEN_MAKSOW ? 1 : dzienSlotu.get(w.positionId);
  const rozpoczete = new Set(
    wykonania
      .map((w) => kluczDnia(w.tydzien, dzienWpisu(w)))
      .filter((k) => !k.endsWith("/undefined") && !domkniete.has(k)),
  );
  const tygodnie = tygodnieRealizacji(zapisany.plan, dniWPlanie.size);
  /*
   * Który dzień, nie tylko ile (26.12.2026, trener: „żeby było widoczne, które
   * tygodnie / dni danego planu zostały już zrobione”). Data: zakończenia
   * treningu, a bez „Zakończ trening” — ostatniego wpisu z tego dnia.
   */
  const najpozniej = (lista: { klucz: string; data: string }[]) => {
    const m = new Map<string, string>();
    for (const { klucz, data } of lista) if (!m.has(klucz) || m.get(klucz)! < data) m.set(klucz, data);
    return m;
  };
  const datyKonca = najpozniej(ukonczone.map((u) => ({ klucz: kluczDnia(u.tydzien, u.dzien), data: u.data })));
  const datyWpisow = najpozniej(wykonania.map((w) => ({ klucz: kluczDnia(w.tydzien, dzienWpisu(w)), data: w.data })));
  const kolejneDni = [...dniWPlanie].sort((a, b) => a - b);
  const dniTygodnia = (tydzien: number) => (tydzien === TYDZIEN_MAKSOW ? [1] : kolejneDni).map((dzien) => {
    const k = kluczDnia(tydzien, dzien);
    return domkniete.has(k) ? { dzien, stan: "zrobiony" as const, data: datyKonca.get(k) ?? null }
      : rozpoczete.has(k) ? { dzien, stan: "zaczety" as const, data: datyWpisow.get(k) ?? null }
        : { dzien, stan: null, data: null };
  });
  const wTygodniu = (zbior: Set<string>, tydzien: number) =>
    [...zbior].filter((k) => k.startsWith(`${tydzien}/`)).length;

  return {
    // Link jest jeden na klienta i przeżywa cykle, więc pytamy o klienta.
    maDostep: Boolean((klient ?? magazyn.wczytajKlienta(zapisany.trenerId, zapisany.klientId))?.token),
    trenowaneDni: dniWPlanie.size,
    zaplanowanych: tygodnie.reduce((a, t) => a + t.zDnia, 0),
    ukonczonych: domkniete.size,
    rozpoczetych: rozpoczete.size,
    // Cykl zakończony przed czasem (23.11.2026) — reszta to pominięte. Kto:
    // trener (przycisk w konsoli) albo klient (w aplikacji, z datą).
    zakonczony: zapisany.status === "zakończony",
    zakonczonyPrzezKlienta: zapisany.status === "zakończony" ? zapisany.zakonczonyPrzezKlienta ?? null : null,
    ostatniaAktywnosc,
    dniOdOstatniej,
    odczucia: {
      latwe: wykonania.filter((w) => w.feedback === "za łatwe").length,
      ok: wykonania.filter((w) => w.feedback === "OK").length,
      trudne: wykonania.filter((w) => w.feedback === "za trudne").length,
    },
    tygodnie: tygodnie.map((t) => ({
      ...t,
      ukonczonych: wTygodniu(domkniete, t.tydzien),
      rozpoczetych: wTygodniu(rozpoczete, t.tydzien),
      dni: dniTygodnia(t.tydzien),
    })),
  };
}

/**
 * Tygodnie, które klient ma do zrobienia: sześć roboczych i te po cyklu.
 * Deload ma tyle dni co plan, tydzień maksów — jeden (wszystkie boje naraz).
 */
export function tygodnieRealizacji(plan: Plan, dniWPlanie: number) {
  const maksy = plan.tydzienMaksow
    ? (tydzienWyliczony(przeliczPlan(plan), TYDZIEN_MAKSOW)?.sloty.length ?? 0) > 0
    : false;
  return tygodniePlanu(plan)
    .filter((tydzien) => tydzien !== TYDZIEN_MAKSOW || maksy)
    .map((tydzien) => ({
      tydzien,
      numer: numerTygodniaNaEkranie(plan, tydzien),
      rodzaj: tydzien === TYDZIEN_DELOADU ? "deload" : tydzien === TYDZIEN_MAKSOW ? "maksy" : null,
      zDnia: tydzien === TYDZIEN_MAKSOW ? 1 : dniWPlanie,
    }));
}

/**
 * Gdzie w cyklu jest klient, licząc od daty startu.
 * Cykl to sześć tygodni; po ostatnim czas na nową wersję planu.
 */
export function cyklWCzasie(zapisany: magazyn.ZapisanyPlan) {
  // Z deloadem i maksami cykl ma siedem albo osiem tygodni, nie sześć.
  const tygodni = tygodniePlanu(zapisany.plan).length;
  const dlugosc = tygodni * 7;
  const dni = dniOd(zapisany.dataStartu);
  if (dni === null) return { tydzien: null, tygodni, doStartu: null, doKonca: null, poCyklu: false };
  // Data startu w przyszłości — plan czeka, cykl jeszcze się nie zaczął.
  if (dni < 0) {
    return { tydzien: null, tygodni, doStartu: -dni, doKonca: dlugosc - dni, poCyklu: false };
  }
  return {
    // Numer na ekranie (1…7 albo 8), nie klucz tygodnia.
    tydzien: Math.min(Math.floor(dni / 7) + 1, tygodni),
    tygodni,
    doStartu: null,
    doKonca: dlugosc - dni,
    poCyklu: dni >= dlugosc,
  };
}

/**
 * Nazwa planu nadana przez trenera (06.11.2026) albo `null`. Osobne pole
 * `tytul`: `nazwa` każdy plan ma od założenia (imię klienta z tamtego dnia),
 * więc po zmianie imienia klienta wyglądałaby jak nazwa planu.
 */
export function nazwaPlanu(zapisany: magazyn.ZapisanyPlan): string | null {
  return zapisany.plan.tytul?.trim() || null;
}
