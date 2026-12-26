/**
 * Widełki po stronie serwera (26.12.2026): wyniki klienta w planie, włączanie
 * i wyłączanie z konsoli. Sama reguła ciężaru jest w `silnik/src/widelki.ts`.
 *
 * Silnik nie widzi historii treningów, a w widełkach to z niej wynika ciężar.
 * Dlatego przy **każdym** zapisie planu serwer przepisuje serie klienta
 * z wykonań do `tygodnie[t].wynikWidelek` — nie tylko, gdy klient właśnie coś
 * wpisał. Trener może włączyć widełki w środku cyklu, przestawić ćwiczenie ▲▼
 * albo zresetować plan i za każdym razem w planie stoi to, co w historii.
 */
import type { Plan, SlotPlanu } from "../silnik/src/plan.ts";
import { przeliczPlan } from "../silnik/src/plan.ts";
import { katalog } from "../silnik/src/katalog.ts";
import { seriaRobocza } from "../silnik/src/seria-robocza.ts";
import { kolejnosc, numerRoboczy, tygodnieRobocze } from "../silnik/src/tygodnie.ts";
import type { Tydzien } from "../silnik/src/typy.ts";
import { bladWidelek, odcinekWidelek, powtorzeniaPoSkoku, wlaczWidelki, wWidelkach, wylaczWidelki, widelkiMozliwe } from "../silnik/src/widelki.ts";
import { serieWpisu } from "./serie-wykonane.ts";
import type { Wykonanie } from "./magazyn.ts";

/** Plan z wynikami klienta przepisanymi z historii. Bez widełek w planie — ten sam obiekt. */
export function zWynikamiWidelek(plan: Plan, wykonania: readonly Wykonanie[]): Plan {
  const maPole = (s: SlotPlanu) => Object.values(s.tygodnie ?? {}).some((p) => p?.wynikWidelek !== undefined);
  if (!Array.isArray(plan.sloty) || !plan.sloty.some((s) => s.widelki || maPole(s))) return plan;
  return {
    ...plan,
    sloty: plan.sloty.map((slot) => {
      if (!slot.widelki && !maPole(slot)) return slot;
      const tygodnie: Record<string, any> = {};
      for (const [t, p] of Object.entries(slot.tygodnie ?? {})) {
        const { wynikWidelek: _w, ...reszta } = (p ?? {}) as any;
        // Tydzień, w którym był tylko wynik, znika razem z nim — pusty zostawiałby „zmianę” bez treści.
        if (p?.wynikWidelek === undefined || Object.keys(reszta).length) tygodnie[t] = reszta;
      }
      if (slot.widelki) {
        for (const w of wykonania) {
          if (w.positionId !== slot.positionId || numerRoboczy(w.tydzien) === null) continue;
          const serie = (serieWpisu(w) ?? []).map((s) => ({ ciezar: s.ciezar ?? null, powtorzenia: s.powtorzenia ?? null }));
          const cwiczenieId = w.cwiczenieId ?? tygodnie[w.tydzien]?.cwiczenieIdOverride ?? slot.cwiczenieId;
          if (!cwiczenieId || !serie.some((s) => s.ciezar && s.powtorzenia)) continue;
          (tygodnie[w.tydzien] ??= {}).wynikWidelek = { cwiczenieId, serie };
        }
      }
      return { ...slot, tygodnie };
    }),
  };
}

/** Ostatni (w czasie) tydzień roboczy, który klient zrobił na tej pozycji. */
export function ostatniZrobionyTydzien(plan: Plan, wykonania: readonly Wykonanie[], positionId: string): Tydzien | null {
  return tygodnieRobocze(plan)
    .filter((t) => wykonania.some((w) => w.positionId === positionId && w.tydzien === t)).at(-1) ?? null;
}

/** Pierwszy niezrobiony tydzień pozycji; `null` — cykl jest już zrobiony. */
export function najblizszyTydzien(plan: Plan, wykonania: readonly Wykonanie[], positionId: string): Tydzien | null {
  const ostatni = ostatniZrobionyTydzien(plan, wykonania, positionId);
  return tygodnieRobocze(plan).find((t) => ostatni === null || kolejnosc(t) > kolejnosc(ostatni)) ?? null;
}

/** Ciężar, na którym klient ostatnio pracował przy tym ćwiczeniu na tej pozycji. */
export function ostatniCiezar(slot: SlotPlanu, wykonania: readonly Wykonanie[], cwiczenieId: string): number | null {
  const wpisy = wykonania.filter((w) => w.positionId === slot.positionId && numerRoboczy(w.tydzien) !== null
    && (w.cwiczenieId ?? slot.cwiczenieId) === cwiczenieId)
    .sort((a, b) => kolejnosc(b.tydzien) - kolejnosc(a.tydzien));
  for (const w of wpisy) {
    const kg = seriaRobocza((serieWpisu(w) ?? []) as { ciezar: number | null; powtorzenia: number | null }[])?.ciezar;
    if (kg) return kg;
  }
  return null;
}

/** Ćwiczenie, które klient zrobi na tej pozycji następnym razem — po podmianie w środku cyklu to nowe. */
function cwiczenieNaTeraz(plan: Plan, wykonania: readonly Wykonanie[], slot: SlotPlanu) {
  const t = najblizszyTydzien(plan, wykonania, slot.positionId) ?? tygodnieRobocze(plan).at(-1)!;
  const id = slot.tygodnie?.[t]?.cwiczenieIdOverride ?? slot.cwiczenieId;
  return id ? katalog.poId(id) ?? null : null;
}

/** Czy obecny odcinek widełek ma już wpisane serie klienta — wtedy ciężar startowy nic by nie zmienił. */
function klientWWidelkach(plan: Plan, slot: SlotPlanu): boolean {
  return tygodnieRobocze(plan).some((t) => slot.tygodnie?.[t]?.wynikWidelek && odcinekWidelek(slot, t, plan) === slot.widelki);
}

/**
 * Wyłączone w tym cyklu, a potem klient trenował zwykłym planem albo trener daje
 * inny zakres — kolejne „Włącz” zaczyna od nowa, zrobione tygodnie zostają swoje.
 */
function nowyOdcinek(slot: SlotPlanu, ostatni: Tydzien | null, zakres: { od: number; do: number }): boolean {
  const { doTygodnia: koniec, od, do: gora } = slot.widelki ?? {};
  return koniec !== undefined && ostatni !== null
    && (kolejnosc(ostatni) > kolejnosc(koniec) || od !== zakres.od || gora !== zakres.do);
}

/**
 * „W” z konsoli: włącza widełki, zmienia ich zakres albo je wyłącza (`od`
 * puste). Tygodnie, które klient już zrobił, zostają takie, jakie były.
 */
export function ustawWidelki(
  plan: Plan, wykonania: readonly Wykonanie[], positionId: string,
  ustawienie: { od?: unknown; do?: unknown; startKg?: unknown } | null,
): Plan | { blad: string } {
  const slot = plan.sloty.find((s) => s.positionId === positionId);
  const cwiczenie = slot ? cwiczenieNaTeraz(plan, wykonania, slot) : null;
  if (!slot || !cwiczenie) return { blad: "Nie ma takiego ćwiczenia w planie." };
  const podmien = (nowy: SlotPlanu): Plan => ({ ...plan, sloty: plan.sloty.map((s) => s === slot ? nowy : s) });
  const ostatni = ostatniZrobionyTydzien(plan, wykonania, positionId);

  if (!ustawienie) return podmien(wylaczWidelki(slot, ostatni ?? undefined));

  if (!widelkiMozliwe(slot, cwiczenie)) {
    return { blad: "Widełki działają tylko przy ćwiczeniach na kilogramy (także z dodatkowym ciężarem), nie przy dwuboju, "
      + "masie ciała, czasie, gumie i ciężarze ustawianym ręcznie." };
  }
  const startKg = ustawienie.startKg == null || ustawienie.startKg === "" ? undefined : Number(ustawienie.startKg);
  const zakres = { od: ustawienie.od as number, do: ustawienie.do as number, ...(startKg !== undefined ? { startKg } : {}) };
  const blad = bladWidelek(zakres, cwiczenie.naprzemienne);
  if (blad) return { blad };

  // W środku cyklu zaczynamy od ciężaru, na którym klient stoi, nie od 1RM.
  const zeStartem = () => {
    const start = zakres.startKg ?? ostatniCiezar(slot, wykonania, cwiczenie.id) ?? undefined;
    return { ...zakres, ...(start !== undefined ? { startKg: start } : {}),
      ...(cwiczenie.id !== slot.cwiczenieId ? { startCwiczenie: cwiczenie.id } : {}) };
  };
  const w = slot.widelki;
  if (w && !nowyOdcinek(slot, ostatni, zakres)) {
    // Klient już trenuje w widełkach: ciężar startowy ma swoje za sobą.
    return podmien(wlaczWidelki(slot, klientWWidelkach(plan, slot)
      ? { od: zakres.od, do: zakres.do, startKg: w.startKg, startCwiczenie: w.startCwiczenie }
      : w.odTygodnia !== undefined ? zeStartem() : zakres, plan));
  }
  if (ostatni === null) return podmien(wlaczWidelki(slot, zakres, plan));
  const od = najblizszyTydzien(plan, wykonania, positionId);
  if (od === null) return { blad: "Klient zrobił już wszystkie tygodnie tego ćwiczenia — włącz widełki w kolejnym cyklu." };
  return podmien(wlaczWidelki(slot, zeStartem(), plan, od));
}

/**
 * „+2,5 kg” z historii ćwiczenia: przy widełkach nie rusza 1RM (nic by nie
 * zmieniło), tylko wpisuje ciężar w najbliższy niezrobiony tydzień.
 */
export function przesunCiezaryWidelek(plan: Plan, wykonania: readonly Wykonanie[], cwiczenieId: string, kg: number): Plan {
  if (!kg || !plan.sloty.some((s) => s.widelki)) return plan;
  const wynik = przeliczPlan(plan);
  return {
    ...plan,
    sloty: plan.sloty.map((slot) => {
      const t = slot.widelki ? najblizszyTydzien(plan, wykonania, slot.positionId) : null;
      const teraz = t === null ? undefined
        : wynik.tygodnie.find((x) => x.tydzien === t)?.sloty.find((s) => s.positionId === slot.positionId);
      if (t === null || !teraz?.widelki || teraz.cwiczenie?.id !== cwiczenieId || typeof teraz.ciezar !== "number"
        || !(teraz.ciezar + kg > 0) || !wWidelkach(slot, t, teraz.cwiczenie, plan)) return slot;
      const po = Math.round((teraz.ciezar + kg) * 100) / 100;
      return { ...slot, tygodnie: { ...slot.tygodnie, [t]: { ...slot.tygodnie?.[t], ciezarOverride: po } } };
    }),
  };
}

/**
 * Do okienka „W”: od jakiego ciężaru klient zacznie przy tym zakresie i ile
 * powtórzeń wyjdzie po pierwszym skoku ciężaru. `waski` — mniej niż dół
 * zakresu; podwyżka kończyłaby się wtedy od razu obniżką. Niczego nie zapisuje.
 */
export function podgladWidelek(
  plan: Plan, wykonania: readonly Wykonanie[], positionId: string, ustawienie: { od?: unknown; do?: unknown; startKg?: unknown },
) {
  const po = ustawWidelki(plan, wykonania, positionId, ustawienie);
  if ("blad" in po) return po;
  const slot = po.sloty.find((s) => s.positionId === positionId)!;
  const cwiczenie = cwiczenieNaTeraz(po, wykonania, slot)!;
  const t = najblizszyTydzien(po, wykonania, positionId) ?? tygodnieRobocze(po).at(-1)!;
  const w = przeliczPlan(po).tygodnie.find((x) => x.tydzien === t)?.sloty.find((s) => s.positionId === positionId);
  const kg = typeof w?.ciezar === "number" ? w.ciezar : null;
  const { od, do: gora } = slot.widelki!;
  const skok = kg ? powtorzeniaPoSkoku(gora, kg, cwiczenie.skokKg, w!.rpe) : null;
  let szerszy: { od: number; do: number } | null = null;
  if (skok && skok.powtorzenia < od) {
    const krok = cwiczenie.naprzemienne ? 2 : 1;
    const nizej = Math.max(krok, skok.powtorzenia - 1 - (krok === 2 ? (skok.powtorzenia - 1) % 2 : 0));
    if (nizej < od) szerszy = { od: nizej, do: gora };
  }
  return {
    /** Klient trenuje już w tych widełkach — okienko nie pyta o ciężar startowy. */
    zWynikiem: klientWWidelkach(po, slot),
    kg, od1RM: slot.widelki!.startKg === undefined, odTygodnia: slot.widelki!.odTygodnia ?? null,
    waski: skok && skok.powtorzenia < od
      ? { skok: Math.round((skok.kg - kg!) * 100) / 100, kg, powtorzenia: skok.powtorzenia, szerszy } : null,
  };
}
