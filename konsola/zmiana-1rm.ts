/**
 * Zmiana 1RM od następnego treningu (18.12.2026).
 *
 * Trener, w „Historii ćwiczenia”: „jak widzę coś takiego i chciałbym na tej
 * podstawie zwiększyć mu ciężary w obecnym planie — jak najłatwiej? Np. wszystkie
 * dni w 9.0 o 2,5 kg”. Ciężary liczą się z 1RM, więc „+2,5 kg” to najmniejsze
 * 1RM, przy którym każdy niezrobiony tydzień ma co najmniej o 2,5 kg więcej.
 * Tygodnie, które klient już zrobił, zostają przy starym 1RM (`wczesniej`) —
 * historia nie przepisuje się po fakcie.
 *
 * Czysta logika na planie — trasy w serwer/trasy-planu.ts, testy w testy/zmiana-1rm.test.ts.
 */
import { numerTygodniaNaEkranie, przeliczPlan, TYDZIEN_MAKSOW, tygodniePlanu, type Plan } from "../silnik/src/plan.ts";
import { rozwiaz1RM, type SeriaMaksymalna } from "../silnik/src/rpe.ts";
import { kolejnosc, tygodnieRobocze } from "../silnik/src/tygodnie.ts";

type Wpis = { positionId: string; tydzien: number; cwiczenieId?: string };

/** Ostatni tydzień (w czasie), w którym klient zrobił to ćwiczenie — `null`, gdy żaden. */
function ostatniZrobiony(plan: Plan, wykonania: readonly Wpis[], cwiczenieId: string): number | null {
  const wynik = przeliczPlan(plan);
  let ostatni: number | null = null;
  for (const w of wykonania) {
    if (w.tydzien === TYDZIEN_MAKSOW) continue;
    const t = [...wynik.tygodnie, ...(wynik.tygodnieDodatkowe ?? [])].find((x) => x.tydzien === w.tydzien);
    const id = w.cwiczenieId ?? t?.sloty.find((s) => s.positionId === w.positionId)?.cwiczenie?.id;
    if (id !== cwiczenieId) continue;
    if (ostatni === null || kolejnosc(w.tydzien) > kolejnosc(ostatni)) ostatni = w.tydzien;
  }
  return ostatni;
}

/** Serie maksymalne z nowym 1RM od tygodnia po ostatnim zrobionym. */
export function noweSerieMaksymalne(plan: Plan, wykonania: readonly Wpis[], cwiczenieId: string, oneRM: number): SeriaMaksymalna[] {
  const wpisy = plan.serieMaksymalne.filter((s) => s.cwiczenieId === cwiczenieId);
  const ostatni = ostatniZrobiony(plan, wykonania, cwiczenieId);
  const wczesniej: { doTygodnia: number; oneRM: number }[] = [];
  if (ostatni !== null) {
    for (const t of tygodnieRobocze(plan).filter((x) => kolejnosc(x) <= kolejnosc(ostatni))) {
      const w = rozwiaz1RM(cwiczenieId, wpisy, t);
      if (!(w > 0)) continue;
      const poprzedni = wczesniej.at(-1);
      if (poprzedni && poprzedni.oneRM === w) poprzedni.doTygodnia = t;
      else wczesniej.push({ doTygodnia: t, oneRM: w });
    }
  }
  return [
    ...plan.serieMaksymalne.filter((s) => s.cwiczenieId !== cwiczenieId),
    { cwiczenieId, ciezar: Math.round(oneRM * 10) / 10, powtorzenia: 1, ...(wczesniej.length ? { wczesniej } : {}) },
  ];
}

export type WierszPodgladu = {
  tydzien: number; klucz: number; positionId: string; dzien: number; lp: string;
  przed: number | null; po: number | null; zrobiony: boolean;
  /** Ćwiczenie w widełkach — ciężar nie zależy od 1RM (26.12.2026). */
  widelki?: true;
};

/** Ciężary ćwiczenia tydzień po tygodniu — teraz i przy nowym 1RM. */
export function podglad1RM(
  plan: Plan, wykonania: readonly Wpis[], cwiczenieId: string, oneRM: number,
  /** Plan z ciężarami wpisanymi przy widełkach („+2,5 kg”). */
  zWidelkami: Plan = plan,
) {
  const teraz = Math.round(rozwiaz1RM(cwiczenieId, plan.serieMaksymalne) * 10) / 10;
  const przed = przeliczPlan(plan);
  const po = przeliczPlan({ ...zWidelkami, serieMaksymalne: oneRM > 0 && (zWidelkami === plan || oneRM !== teraz)
    ? noweSerieMaksymalne(plan, wykonania, cwiczenieId, oneRM) : plan.serieMaksymalne });
  const ostatni = ostatniZrobiony(plan, wykonania, cwiczenieId);
  const wiersze: WierszPodgladu[] = [];
  for (const klucz of tygodniePlanu(plan)) {
    if (klucz === TYDZIEN_MAKSOW) continue;
    const tPrzed = [...przed.tygodnie, ...(przed.tygodnieDodatkowe ?? [])].find((t) => t.tydzien === klucz);
    const tPo = [...po.tygodnie, ...(po.tygodnieDodatkowe ?? [])].find((t) => t.tydzien === klucz);
    for (const s of tPrzed?.sloty ?? []) {
      if (s.cwiczenie?.id !== cwiczenieId) continue;
      const sPo = tPo?.sloty.find((x) => x.positionId === s.positionId);
      wiersze.push({
        tydzien: numerTygodniaNaEkranie(plan, klucz), klucz, positionId: s.positionId, dzien: s.dzien, lp: s.lp.replace(/\.$/, ""),
        przed: typeof s.ciezar === "number" ? s.ciezar : null,
        po: typeof sPo?.ciezar === "number" ? sPo.ciezar : null,
        // W widełkach każde miejsce w planie prowadzi własny ciężar — liczy się jego historia.
        zrobiony: s.widelki ? wykonania.some((w) => w.positionId === s.positionId && w.tydzien !== TYDZIEN_MAKSOW
            && kolejnosc(w.tydzien) >= kolejnosc(klucz))
          : ostatni !== null && kolejnosc(klucz) <= kolejnosc(ostatni),
        ...(s.widelki ? { widelki: true as const } : {}),
      });
    }
  }
  return {
    oneRMTeraz: Math.round(rozwiaz1RM(cwiczenieId, plan.serieMaksymalne) * 10) / 10,
    oneRM: Math.round(oneRM * 10) / 10,
    wiersze,
  };
}

/**
 * Najmniejsze 1RM, przy którym każdy niezrobiony tydzień ma ciężar zmieniony
 * co najmniej o `kg` (w górę albo w dół). `null`, gdy w ±30 % się nie da
 * (ćwiczenie bez ciężaru z 1RM, wszystko już zrobione).
 */
export function oneRMNaZmiane(plan: Plan, wykonania: readonly Wpis[], cwiczenieId: string, kg: number): number | null {
  const teraz = rozwiaz1RM(cwiczenieId, plan.serieMaksymalne);
  if (!(teraz > 0) || !kg) return null;
  const spelnia = (oneRM: number) => {
    const p = podglad1RM(plan, wykonania, cwiczenieId, oneRM).wiersze.filter((w) => !w.zrobiony && w.przed !== null && !w.widelki);
    if (!p.length) return false;
    return p.every((w) => w.po !== null && (kg > 0 ? w.po - w.przed! >= kg - 0.01 : w.po - w.przed! <= kg + 0.01));
  };
  let blisko = teraz;
  let daleko = kg > 0 ? teraz * 1.3 : teraz * 0.7;
  if (!spelnia(daleko)) return null;
  for (let i = 0; i < 30 && Math.abs(daleko - blisko) > 0.05; i++) {
    const srodek = (blisko + daleko) / 2;
    if (spelnia(srodek)) daleko = srodek; else blisko = srodek;
  }
  // Do 0,1 kg, w stronę, która na pewno spełnia warunek.
  const wynik = kg > 0 ? Math.ceil(daleko * 10) / 10 : Math.floor(daleko * 10) / 10;
  return spelnia(wynik) ? wynik : Math.round(daleko * 10) / 10;
}
