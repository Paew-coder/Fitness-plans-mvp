/** Propozycje nowego 1RM dla trenera — z tego i z poprzedniego cyklu. */
import { przeliczPlan } from "../../silnik/src/plan.ts";
import { kolejnosc } from "../../silnik/src/tygodnie.ts";
import { katalog } from "../../silnik/src/katalog.ts";
import { rozwiaz1RM, type SeriaMaksymalna } from "../../silnik/src/rpe.ts";
import { propozycja1RM, ocenPropozycje, type SeriaRobocza } from "../../silnik/src/odczyt-1rm.ts";
import * as magazyn from "../magazyn.ts";

/**
 * Propozycje nowego 1RM odczytane z serii roboczych.
 *
 * Arkusz umie tylko jedno: seria maksymalna na starcie cyklu. Tu zamiast tego
 * czytamy, co klient faktycznie podnosił przez sześć tygodni. Trener dostaje
 * propozycję i decyduje — nic nie zmienia się samo.
 */
/**
 * Propozycje nowego 1RM policzone z serii roboczych.
 *
 * `zrodlo` to cykl, z którego bierzemy wykonania; `serieObecne` to serie
 * maksymalne planu, który ma być poprawiony. Zwykle jedno i drugie pochodzi
 * z tego samego planu — ale przy pierwszym tygodniu nowego cyklu wykonań
 * jeszcze nie ma, a te z cyklu poprzedniego są najlepszym, co mamy.
 */
export function propozycje1RM(
  zrodlo: magazyn.ZapisanyPlan,
  wynikZrodla: ReturnType<typeof przeliczPlan>,
  serieObecne: readonly SeriaMaksymalna[] = zrodlo.plan.serieMaksymalne,
) {
  const zapisany = zrodlo;
  const wynik = wynikZrodla;
  const wykonania = (zapisany.wykonania ?? [])
    .filter((w) => w.ciezarWykonany && w.powtorzeniaWykonane)
    .sort((a, b) => a.data.localeCompare(b.data));
  if (wykonania.length === 0) return [];

  // 1RM ustalone serią z treningu (kalibracja, zmiana w środku cyklu) już
  // zawiera serie do tego tygodnia — nie wracają jako propozycja tego samego.
  const ustaloneDoTygodnia = new Map(serieObecne
    .flatMap((s) => s.kalibracja ? [[s.cwiczenieId, s.kalibracja.tydzien] as const] : []));
  // Sloty grupujemy po ćwiczeniu — to samo ćwiczenie może stać w kilku dniach.
  const wgCwiczenia = new Map<string, SeriaRobocza[]>();
  for (const w of wykonania) {
    // Tylko sześć tygodni pracy: deload idzie celowo lżej, a wynik z tygodnia
    // maksów wchodzi do nowego cyklu wprost (`serieZTygodniaMaksow`).
    const slot = wynik.tygodnie.find((t) => t.tydzien === w.tydzien)?.sloty.find((s) => s.positionId === w.positionId);
    if (!slot?.cwiczenie || typeof slot.rpe !== "number") continue;
    // Dwubój (16.10.2026) nie: seria techniczna na 70 % nic nie mówi o maksimum,
    // a jego RPE to tylko odpowiednik procentu. 1RM daje próba pojedynczego.
    if (slot.dwuboj) continue;
    // Ćwiczenie z wpisu, nie ze slotu. Po podmianie w środku cyklu slot mówi,
    // co klient robi **teraz** — a te kilogramy podniósł na czymś innym
    // i policzone jako nowe ćwiczenie wróciłyby na sztangę w kolejnym cyklu.
    // Stare wpisy nie mają tej informacji; dla nich slot to nadal najlepsze,
    // co mamy.
    const cwiczenieWykonane = w.cwiczenieId ?? slot.cwiczenie.id;
    if (kolejnosc(w.tydzien) <= kolejnosc(ustaloneDoTygodnia.get(cwiczenieWykonane) ?? 0)) continue;
    const lista = wgCwiczenia.get(cwiczenieWykonane) ?? [];
    lista.push({
      ciezar: w.ciezarWykonany!,
      powtorzenia: w.powtorzeniaWykonane!,
      rpePlanowane: slot.rpe,
      feedback: w.feedback ?? null,
    });
    wgCwiczenia.set(cwiczenieWykonane, lista);
  }

  return [...wgCwiczenia].flatMap(([cwiczenieId, serie]) => {
    const obecne = rozwiaz1RM(cwiczenieId, serieObecne);
    const p = propozycja1RM(serie, obecne);
    if (!p || p.oneRM === obecne) return [];   // przyjęte albo bez zmiany — nie ma o czym mówić
    return [{
      cwiczenieId,
      nazwa: katalog.poId(cwiczenieId)?.nazwa ?? cwiczenieId,
      obecne1RM: obecne || null,
      ...p,
      ocena: ocenPropozycje(p),
    }];
  }).sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));
}

export function scalPropozycje<T extends { cwiczenieId: string }>(wlasne: T[], starsze: T[]): T[] {
  // Świeższe dane wygrywają: wykonanie z tego cyklu mówi więcej niż sprzed sześciu tygodni.
  const juzJest = new Set(wlasne.map((p) => p.cwiczenieId));
  return [...wlasne, ...starsze.filter((p) => !juzJest.has(p.cwiczenieId))];
}

/**
 * Nowy cykl zaczyna z 1RM sprzed sześciu tygodni — bo serie maksymalne
 * przechodzą z poprzedniego planu razem z doborem ćwiczeń. Klient przez ten
 * czas urósł, więc każdy ciężar wychodzi za lekki, a na ekranie nie widać
 * nawet, że liczby są stare.
 *
 * Konsola umie policzyć nowy 1RM z tego, co klient faktycznie podnosił — tyle
 * że te dane zostały w poprzednim cyklu. Wyciągamy je stamtąd i pokazujemy
 * przy nowym planie. Nic się nie zmienia samo: to dalej propozycja z przyciskiem.
 */
export function propozycjeZPoprzedniegoCyklu(zapisany: magazyn.ZapisanyPlan) {
  if (!zapisany.poprzedniId) return [];
  const poprzedni = magazyn.wczytaj(zapisany.trenerId, zapisany.poprzedniId);
  if (!poprzedni?.wykonania?.length) return [];

  // Boje zmaksowane w tygodniu maksów mają już 1RM z próby — szacunek
  // z serii roboczych tego samego cyklu mógłby go tylko po cichu zaniżyć.
  const zMaksow = new Set(zapisany.plan.serieMaksymalne
    .filter((s) => s.zTygodniaMaksow != null).map((s) => s.cwiczenieId));
  return propozycje1RM(poprzedni, przeliczPlan(poprzedni.plan), zapisany.plan.serieMaksymalne)
    .filter((p) => zapisany.plan.sloty.some((s) => s.cwiczenieId === p.cwiczenieId))
    .filter((p) => !zMaksow.has(p.cwiczenieId))
    .map((p) => ({ ...p, zPoprzedniegoCyklu: poprzedni.wersja }));
}
