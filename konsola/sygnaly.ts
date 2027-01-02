/**
 * Sygnał z ciężaru tylko tam, gdzie klient trenował (02.01.2027).
 *
 * `sygnalCiezaru` i `wliczoneW1RM` zapisuje serwer z serii klienta — razem
 * z wykonaniem tego tygodnia. Do 29.12.2026 „»” kopiowało je na pozostałe
 * tygodnie, więc jedna cięższa seria podnosiła ciężar w każdym kolejnym.
 * Kopiowanie jest naprawione, ale takie wpisy zostały w planach. Sprząta je raz
 * migracja 25, a każdy zapis planu pilnuje, żeby nie wróciły — na przykład
 * z konsoli otwartej na starej wersji planu.
 */
import type { Plan } from "../silnik/src/plan.ts";
import { serieWpisu, type SeriaWykonana } from "./serie-wykonane.ts";

type Wpis = {
  positionId: string; tydzien: number;
  serie?: SeriaWykonana[]; ciezarWykonany?: number; powtorzeniaWykonane?: number;
};

/**
 * Plan bez sygnałów w tygodniach, których klient nie zrobił. Gdy nie ma czego
 * usuwać — ten sam obiekt.
 *
 * Sygnał bez wpisanych kilogramów jest zawsze cudzy. „Wliczone w 1RM” zostaje
 * przy każdym wpisie klienta: gdy skasuje serie, 1RM dalej jest z nich — chyba
 * że `sprzatanie`: w starych planach ocena bez kilogramów z takim dopiskiem to
 * prawie zawsze kopia, a przez nią ta ocena nic nie zmieniała.
 */
export function bezCudzychSygnalow(plan: Plan, wykonania: readonly Wpis[], sprzatanie = false): Plan {
  if (!Array.isArray(plan.sloty)) return plan;
  const klucz = (pozycja: string, tydzien: number | string) => `${pozycja}|${tydzien}`;
  const wpisy = new Set(wykonania.map((w) => klucz(w.positionId, w.tydzien)));
  const zCiezarem = new Set(wykonania.filter((w) => w.ciezarWykonany || serieWpisu(w).some((s) => s.ciezar))
    .map((w) => klucz(w.positionId, w.tydzien)));

  let zmienione = false;
  const sloty = plan.sloty.map((slot) => {
    const tygodnie: Record<string, any> = { ...(slot.tygodnie ?? {}) };
    let wSlocie = false;
    for (const [t, p] of Object.entries(tygodnie)) {
      if (!p) continue;
      const k = klucz(slot.positionId, t);
      const usun = [
        ...(p.sygnalCiezaru !== undefined && !zCiezarem.has(k) ? ["sygnalCiezaru"] : []),
        ...(p.wliczoneW1RM !== undefined && !(sprzatanie ? zCiezarem : wpisy).has(k) ? ["wliczoneW1RM"] : []),
      ];
      if (!usun.length) continue;
      tygodnie[t] = Object.fromEntries(Object.entries(p).filter(([pole]) => !usun.includes(pole)));
      wSlocie = true;
    }
    if (!wSlocie) return slot;
    zmienione = true;
    return { ...slot, tygodnie };
  });
  return zmienione ? { ...plan, sloty } : plan;
}
