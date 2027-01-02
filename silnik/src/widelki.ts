/**
 * Widełki — podwójna progresja przy pojedynczym ćwiczeniu (26.12.2026).
 *
 * Trener: „zamiast stałej liczby powtórzeń ćwiczenie ma zakres, np. 3 × 8–12
 * @8. Klient trzyma ten sam ciężar i dokłada powtórzenia. Gdy we wszystkich
 * seriach dojdzie do góry zakresu, ciężar rośnie o jeden skok, a powtórzenia
 * wracają w dół zakresu”. O podwyżce decyduje wynik klienta, nie numer tygodnia.
 *
 * Czyste funkcje. Ciężar tygodnia zawsze liczy się od pierwszego tygodnia
 * z widełkami, z wpisanych serii (`ParametryTygodnia.wynikWidelek`) — spóźniony
 * zapis z telefonu albo poprawka starego tygodnia dają ten sam wynik,
 * niezależnie od kolejności.
 *
 * Kroki w górę i w dół ma też telefon (`konsola/public/klient/widelki.js`);
 * zgodność pilnuje `konsola/testy/telefon-i-silnik.test.ts`.
 */
import type { ParametryTygodnia, SlotPlanu } from "./plan.ts";
import type { Cwiczenie, Feedback, Tydzien } from "./typy.ts";
import { PROGRESJE_Z_TABELI, zGuma } from "./typy.ts";
import { krokWidoczny, MALY_CIEZAR_KG, SKOK_MINIMALNY } from "./ciezar.ts";
import { mround, zaokraglij } from "./pomocnicze.ts";
import { seriaRobocza, type SeriaZapisana } from "./seria-robocza.ts";
import { kolejnosc, numerRoboczy, tygodnieRobocze, TYDZIEN_DELOADU } from "./tygodnie.ts";
import { katalog } from "./katalog.ts";
import { dwubojSlotu } from "./szablon-boju.ts";
import { POWT_MAX_PLANU, POWT_MIN, procentPlanu } from "./rpe.ts";

/** Ustawienie trenera przy ćwiczeniu. */
export type Widelki = {
  /** Dół i góra zakresu powtórzeń. */
  od: number;
  do: number;
  /** Ciężar na pierwszy tydzień z widełkami. Puste = z 1RM, na środek zakresu. */
  startKg?: number;
  /** Którego ćwiczenia dotyczy `startKg`, gdy nie tego ze slotu (włączone po podmianie w środku cyklu). */
  startCwiczenie?: string;
  /**
   * Pierwszy tydzień z widełkami (klucz) — gdy trener włączył je w trakcie
   * cyklu. Tygodnie, które klient już zrobił, zostają takie, jakie były.
   */
  odTygodnia?: Tydzien;
  /** Ostatni tydzień z widełkami (klucz) — trener wyłączył je w trakcie cyklu. */
  doTygodnia?: Tydzien;
  /**
   * Zamknięte odcinki tego samego cyklu: trener wyłączył widełki, klient
   * trenował zwykłym planem i trener włączył je znowu. Każdy odcinek liczy się
   * osobno — treningi spomiędzy nie są wynikiem w widełkach.
   */
  wczesniejsze?: Widelki[];
};

/** Serie, powtórzenia i RPE sprzed włączenia — wracają przy „Wyłącz”. */
export type PrzedWidelkami = Record<string, { serie?: number; powtorzenia?: number; rpe?: number }>;

export type WynikWidelek = { cwiczenieId: string; serie: SeriaZapisana[] };

/** Domyślnie w każdym tygodniu, bez podwyżek z szablonu. Wpis trenera wygrywa. */
export const SERIE_WIDELEK = 3;
export const RPE_WIDELEK = 8;
/** Cel na serię to lista — literówka w liczbie serii nie może jej rozdmuchać. */
const SERIE_MAX = 50;
/** Najmniejsza rozpiętość zakresu. */
export const ROZPIETOSC_MIN = 2;
/** Ile powtórzeń może zabraknąć do dołu zakresu tuż po podwyżce, żeby ciężar został. */
export const LUZ_PO_PODWYZCE = 2;
/** Ciężar deloadu wobec ostatniego. */
const DELOAD_WIDELEK = 0.9;

/** Czy przy tym ćwiczeniu da się włączyć widełki. */
export function widelkiMozliwe(slot: Pick<SlotPlanu, "bojGlowny">, cwiczenie: Cwiczenie | null | undefined): boolean {
  return !!cwiczenie && PROGRESJE_Z_TABELI.includes(cwiczenie.progresja) && !zGuma(cwiczenie)
    && !dwubojSlotu(slot as SlotPlanu, cwiczenie.id);
}

/** Powód, dla którego zakres jest zły — po polsku, dla trenera. `null` = dobry. */
export function bladWidelek(w: unknown, naprzemienne = false): string | null {
  const x = w as Partial<Widelki> | null;
  if (!x || typeof x !== "object" || Array.isArray(x)) return "Widełki muszą mieć zakres powtórzeń „od–do”.";
  const calkowita = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= POWT_MIN && (n as number) <= POWT_MAX_PLANU;
  if (!calkowita(x.od) || !calkowita(x.do)) return `Zakres powtórzeń musi być liczbami całkowitymi od ${POWT_MIN} do ${POWT_MAX_PLANU}.`;
  if (x.do - x.od < ROZPIETOSC_MIN) return `Górna liczba musi być większa od dolnej co najmniej o ${ROZPIETOSC_MIN}.`;
  if (naprzemienne && (x.od % 2 || x.do % 2)) return "To ćwiczenie jest naprzemienne — obie liczby muszą być parzyste.";
  if (x.startKg !== undefined && !(typeof x.startKg === "number" && x.startKg > 0 && x.startKg <= 1000)) {
    return "Ciężar startowy musi być większy od 0 i nie większy niż 1000 kg.";
  }
  if (x.startCwiczenie !== undefined && typeof x.startCwiczenie !== "string") return "Ciężar startowy widełek jest uszkodzony.";
  if (x.wczesniejsze !== undefined) {
    if (!Array.isArray(x.wczesniejsze)) return "Wcześniejsze widełki są uszkodzone.";
    const zly = x.wczesniejsze.map((o) => o?.wczesniejsze !== undefined ? "Wcześniejsze widełki są uszkodzone." : bladWidelek(o)).find(Boolean);
    if (zly) return zly;
  }
  for (const t of [x.odTygodnia, x.doTygodnia]) {
    if (t !== undefined && numerRoboczy(t) === null) return "Widełki wskazują tydzień, którego nie ma.";
  }
  return null;
}

/** Zakres dla tego ćwiczenia — przy naprzemiennych zawsze parzysty (po podmianie mógł zostać nieparzysty). */
export function zakresWidelek(w: Widelki, naprzemienne = false): { od: number; do: number; srodek: number } {
  const od = naprzemienne ? Math.max(2, w.od - (w.od % 2)) : w.od;
  const gora = naprzemienne ? Math.max(od + 2, w.do - (w.do % 2)) : w.do;
  const srodek = Math.round((od + gora) / 2);
  return { od, do: gora, srodek: naprzemienne ? srodek - (srodek % 2) : srodek };
}

/**
 * Ustawienie widełek, które obejmuje ten tydzień. Deload — to samo co ostatni
 * tydzień roboczy, chyba że widełki są już wyłączone: wtedy idzie zwykłym planem,
 * bo „Wyłącz” oddało mu jego liczby.
 */
export function odcinekWidelek(slot: SlotPlanu, tydzien: number, plan?: { tygodni?: unknown }): Widelki | undefined {
  const w = slot.widelki;
  if (!w || (tydzien === TYDZIEN_DELOADU && w.doTygodnia !== undefined)) return undefined;
  const t = tydzien === TYDZIEN_DELOADU ? tygodnieRobocze(plan).at(-1)! : tydzien;
  if (numerRoboczy(t) === null) return undefined;
  return [w, ...(w.wczesniejsze ?? [])].find((o) =>
    (o.odTygodnia === undefined || kolejnosc(t) >= kolejnosc(o.odTygodnia))
    && (o.doTygodnia === undefined || kolejnosc(t) <= kolejnosc(o.doTygodnia)));
}

/** Czy w tym tygodniu ćwiczenie idzie widełkami. Deload — gdy szedł nimi ostatni tydzień. */
export function wWidelkach(
  slot: SlotPlanu, tydzien: number, cwiczenie: Cwiczenie | null | undefined, plan?: { tygodni?: unknown },
): boolean {
  return widelkiMozliwe(slot, cwiczenie) && odcinekWidelek(slot, tydzien, plan) !== undefined;
}

const krokKg = (skok: number) => Math.max(skok, SKOK_MINIMALNY);

/**
 * Ciężar o jeden krok w górę: do 10 kg o 1 kg (`krokWidoczny`), wyżej skok
 * ćwiczenia albo 2,5 % — co większe. Zawsze na wielokrotności skoku: 11 kg
 * przy skoku 2,5 idzie na 12,5, a nie na 13,5, którego nie ma na sprzęcie.
 */
export function wGoreWidelek(kg: number, skok: number): number {
  if (kg <= MALY_CIEZAR_KG) return krokWidoczny(kg, 1, skok);
  const s = krokKg(skok);
  return doWielokrotnosci(kg + Math.max(s, mround(kg * 0.025, s)), s, Math.floor);
}

/** O krok w dół: do 10 kg o 1 kg, wyżej 5 %, ale co najmniej jeden skok. */
export function wDolWidelek(kg: number, skok: number): number {
  if (kg <= MALY_CIEZAR_KG) return krokWidoczny(kg, -1, skok);
  const s = krokKg(skok);
  return Math.max(SKOK_MINIMALNY, doWielokrotnosci(kg - Math.max(s, mround(kg * 0.05, s)), s, Math.ceil));
}

function doWielokrotnosci(kg: number, s: number, zaokr: (x: number) => number): number {
  return zaokraglij(zaokr(zaokraglij(kg / s, 6)) * s, 2);
}

/** Skąd ciężar na ten tydzień. */
export type PowodWidelek =
  /** Wszystkie serie na górze zakresu. */
  | "gora"
  /** Pierwsza seria poniżej dołu zakresu. */
  | "pierwsza seria"
  /** Drugi raz z rzędu „za trudne” przy tym samym ciężarze. */
  | "za trudne"
  /** Ciężar wpisany przez trenera w tym tygodniu albo w niezrobionym wcześniej. */
  | "trener";

export type StanWidelek = {
  od: number;
  do: number;
  /** Środek zakresu — od niego klient zaczyna, gdy nie ma jeszcze wyniku. */
  srodek: number;
  /** O ile powtórzeń idzie cel: 1, a przy naprzemiennych 2. */
  krok: number;
  rodzaj: "start" | "dalej" | "gora" | "dol";
  /** Cel na każdą serię. */
  cel: number[];
  powod?: PowodWidelek;
  /** Tydzień (klucz), z którego wynika ciężar. Brak = klient nic jeszcze nie zrobił. */
  zTygodnia?: Tydzien;
  /** Poprzedni tydzień nie jest jeszcze zrobiony — ciężar może się zmienić. */
  odWyniku?: true;
  /** Ciężar to jeszcze `startKg` z okienka „W”, a nie policzony z 1RM. */
  zeStartu?: true;
  /** Ostatni zrobiony trening: ciężar roboczy i wszystkie serie. */
  ostatnio?: { ciezar: number; serie: SeriaZapisana[] };
};

type TydzienWidelek = { tydzien: Tydzien; serie: number; feedback?: Feedback; override?: number; wynik?: readonly SeriaZapisana[] };

/** Stan po wszystkich tygodniach z wejścia: co klient ma robić w następnym. */
type Przebieg = {
  ciezar: number | null;
  rodzaj: StanWidelek["rodzaj"];
  powod?: PowodWidelek;
  zTygodnia?: Tydzien;
  /** Powtórzenia, od których idzie cel, i o ile kroków w górę. */
  podstawa: number[] | null;
  dodaj: number;
  ostatnio?: { ciezar: number; serie: SeriaZapisana[] };
  /** Ile razy z rzędu „za trudne” przy ciężarze `ostatnio.ciezar`. */
  trudneZRzedu: number;
};

/**
 * Jeden tydzień z wynikiem → co dalej. Kolejność sprawdzania z opisu trenera:
 *
 * 1. pierwsza seria poniżej dołu — lżej („za łatwe” — bez zmian; tuż po
 *    podwyżce, gdy brakuje 1–2 powtórzeń — bez zmian, inaczej ciężar skakałby
 *    co tydzień w górę i w dół);
 * 2. wszystkie zaplanowane serie na górze zakresu — ciężej („za trudne” —
 *    tydzień do powtórzenia);
 * 3. reszta — ten sam ciężar, cel +1 powtórzenie („za łatwe” +2; „za trudne”
 *    cel jak ostatnio, a drugi raz z rzędu przy tym samym ciężarze — lżej).
 *
 * Seria cięższa niż robocza, zrobiona w zakresie, liczy się jak seria na górze:
 * 20 × 12, 20 × 12 „za łatwe”, 22 × 8 to nie jest powód, żeby podwyżki nie było.
 */
function poTygodniu(przed: Przebieg, t: TydzienWidelek, zakres: { od: number; do: number }, skok: number): Przebieg {
  const pelne = (t.wynik ?? []).filter((s): s is { ciezar: number; powtorzenia: number } =>
    (s.ciezar ?? 0) > 0 && (s.powtorzenia ?? 0) > 0);
  if (pelne.length === 0) {
    // Bez serii nic się nie zmienia — chyba że trener wpisał ciężar: to jest
    // wtedy ostatni znany, dopóki klient nie zrobi swojego.
    return t.override !== undefined && t.override !== przed.ciezar
      ? { ...przed, ...zWpisuTrenera(przed, t.override) } : przed;
  }
  const kg = seriaRobocza(pelne)!.ciezar!;
  const robocze = pelne.filter((s) => s.ciezar === kg);
  const powt = robocze.map((s) => s.powtorzenia);
  const licza = pelne.filter((s) => s.ciezar === kg || (s.ciezar > kg && s.powtorzenia >= zakres.od)).slice(0, t.serie);
  const ostatnio = { ciezar: kg, serie: (t.wynik ?? []).map((s) => ({ ciezar: s.ciezar, powtorzenia: s.powtorzenia })) };
  const poPodwyzce = przed.ostatnio !== undefined && kg > przed.ostatnio.ciezar;
  const wspolne = { zTygodnia: t.tydzien, ostatnio, trudneZRzedu: 0 };
  const zostaje = (dodaj: number, trudneZRzedu = 0): Przebieg =>
    ({ ...wspolne, ciezar: kg, rodzaj: "dalej", podstawa: powt, dodaj, trudneZRzedu });
  const lzej = (powod: PowodWidelek): Przebieg =>
    ({ ...wspolne, ciezar: wDolWidelek(kg, skok), rodzaj: "dol", powod, podstawa: null, dodaj: 0 });

  const brakuje = zakres.od - powt[0]!;
  if (brakuje > 0) {
    if (t.feedback === "za łatwe") return zostaje(1);
    if (t.feedback !== "za trudne" && poPodwyzce && brakuje <= LUZ_PO_PODWYZCE) return zostaje(1);
    return lzej("pierwsza seria");
  }
  const naGorze = licza.length >= t.serie
    && licza.every((s) => s.ciezar > kg || s.powtorzenia >= zakres.do);
  if (naGorze) {
    if (t.feedback === "za trudne") return zostaje(0);
    return { ...wspolne, ciezar: wGoreWidelek(kg, skok), rodzaj: "gora", powod: "gora", podstawa: null, dodaj: 0 };
  }
  if (t.feedback === "za trudne") {
    const zRzedu = przed.ostatnio?.ciezar === kg ? przed.trudneZRzedu + 1 : 1;
    return zRzedu >= 2 ? lzej("za trudne") : zostaje(0, zRzedu);
  }
  return zostaje(t.feedback === "za łatwe" ? 2 : 1);
}

function zWpisuTrenera(przed: Przebieg, kg: number): Pick<Przebieg, "ciezar" | "rodzaj" | "powod" | "podstawa" | "dodaj"> {
  const bylo = przed.ostatnio;
  if (bylo?.ciezar === kg) {
    return { ciezar: kg, powod: "trener", rodzaj: "dalej", dodaj: 1,
      podstawa: bylo.serie.filter((s) => s.ciezar === kg && s.powtorzenia).map((s) => s.powtorzenia!) };
  }
  return { ciezar: kg, powod: "trener", podstawa: null, dodaj: 0,
    rodzaj: bylo === undefined ? "start" : kg > bylo.ciezar ? "gora" : "dol" };
}

/**
 * Ciężar i cel na tydzień. `ciezarStartu` — z 1RM albo `startKg` (liczy plan);
 * `null`, gdy nie ma z czego i klient dobiera sam.
 */
export function stanWidelek(args: {
  widelki: Widelki;
  cwiczenie: Pick<Cwiczenie, "skokKg" | "naprzemienne">;
  ciezarStartu: number | null;
  /** Tygodnie z widełkami przed tym, po kolei. */
  wczesniej: readonly TydzienWidelek[];
  tydzien: number;
  serie: number;
  override?: number;
}): { ciezar: number | null; stan: StanWidelek } {
  const zakres = zakresWidelek(args.widelki, args.cwiczenie.naprzemienne);
  const krok = args.cwiczenie.naprzemienne ? 2 : 1;
  let p: Przebieg = { ciezar: args.ciezarStartu, rodzaj: "start", podstawa: null, dodaj: 0, trudneZRzedu: 0 };
  for (const t of args.wczesniej) p = poTygodniu(p, t, zakres, args.cwiczenie.skokKg);
  if (args.override !== undefined && args.override !== p.ciezar) p = { ...p, ...zWpisuTrenera(p, args.override) };
  const cel = Array.from({ length: Math.min(SERIE_MAX, Math.max(1, args.serie)) }, (_, i) => {
    if (!p.podstawa) return p.rodzaj === "start" ? zakres.srodek : zakres.od;
    const bylo = p.podstawa[Math.min(i, p.podstawa.length - 1)]!;
    return Math.min(zakres.do, bylo + p.dodaj * krok);
  });
  const poprzedni = args.wczesniej.at(-1);
  return {
    ciezar: p.ciezar,
    stan: {
      ...zakres, krok, rodzaj: p.rodzaj, cel,
      ...(p.powod ? { powod: p.powod } : {}),
      ...(p.zTygodnia !== undefined ? { zTygodnia: p.zTygodnia } : {}),
      ...(poprzedni && poprzedni.tydzien !== p.zTygodnia ? { odWyniku: true as const } : {}),
      ...(p.ostatnio ? { ostatnio: p.ostatnio } : {}),
    },
  };
}

/** Tygodnie z widełkami (tego samego odcinka) przed tym, z wynikami tego ćwiczenia (cudze kilogramy po podmianie się nie liczą). */
export function historiaWidelek(
  slot: SlotPlanu, tydzien: number, cwiczenie: Cwiczenie, plan: { tygodni?: unknown },
): TydzienWidelek[] {
  const odcinek = tydzien === Infinity ? slot.widelki : odcinekWidelek(slot, tydzien, plan);
  return tygodnieRobocze(plan)
    .filter((t) => kolejnosc(t) < kolejnosc(tydzien) && wWidelkach(slot, t, cwiczenie, plan)
      && odcinekWidelek(slot, t, plan) === odcinek)
    .map((t) => ({ t, p: slot.tygodnie?.[t] ?? ({} as ParametryTygodnia) }))
    .filter(({ p }) => (p.cwiczenieIdOverride ?? slot.cwiczenieId) === cwiczenie.id)
    .map(({ t, p }) => ({
      tydzien: t, serie: p.serie ?? SERIE_WIDELEK, feedback: p.feedback, override: p.ciezarOverride,
      wynik: p.wynikWidelek?.cwiczenieId === cwiczenie.id ? p.wynikWidelek.serie : undefined,
    }));
}

/**
 * Deload przy widełkach: 90 % ostatniego ciężaru, do skoku ćwiczenia. Gdy po
 * zaokrągleniu nie wyszłoby lżej (7 kg przy skoku 4 → 8 kg) — o krok w dół.
 */
export function ciezarDeloaduWidelek(ostatni: number, skok: number): number {
  const kg = Math.max(SKOK_MINIMALNY, mround(ostatni * DELOAD_WIDELEK, krokKg(skok)));
  return kg < ostatni ? kg : wDolWidelek(ostatni, skok);
}

/**
 * Ile powtórzeń wyjdzie z góry zakresu po jednym skoku ciężaru — z tabeli RPE,
 * przy RPE widełek. Do ostrzeżenia o za wąskim zakresie. `null` — nie ma z czego.
 */
export function powtorzeniaPoSkoku(gora: number, kg: number, skok: number, rpe = RPE_WIDELEK): { kg: number; powtorzenia: number } | null {
  const teraz = procentPlanu(gora, rpe);
  if (!teraz || !(kg > 0)) return null;
  const nowy = wGoreWidelek(kg, skok);
  const potrzeba = (teraz * nowy) / kg;
  let powtorzenia = 0;
  for (let i = POWT_MIN; i <= gora; i++) if ((procentPlanu(i, rpe) ?? 0) >= potrzeba - 1e-9) powtorzenia = i;
  return { kg: nowy, powtorzenia };
}

// ── włączanie i wyłączanie ───────────────────────────────────────────

/** Tygodnie, które widełki w ogóle dotyczą: robocze i deload (maksy nie). */
const zWidelkami = (t: number) => numerRoboczy(t) !== null || t === TYDZIEN_DELOADU;

/** Tydzień w zakresie widełek, ale z podmienionym ćwiczeniem bez kilogramów — idzie zwykłym planem. */
function bezKilogramow(slot: SlotPlanu, klucz: string): boolean {
  const id = (slot.tygodnie as Record<string, ParametryTygodnia> | undefined)?.[klucz]?.cwiczenieIdOverride;
  return !!id && !widelkiMozliwe(slot, katalog.poId(id));
}

/**
 * Włącza widełki (albo zmienia zakres już włączonych). `odTygodnia` — pierwszy
 * tydzień, którego klient jeszcze nie zrobił; bez niego — cały cykl. Serie,
 * powtórzenia i RPE trenera z tych tygodni idą do `przedWidelkami`.
 *
 * Wyłączone w tym cyklu wracają na dwa sposoby: bez `odTygodnia` — ten sam
 * przebieg biegnie dalej; z nim — nowy odcinek, bo klient w międzyczasie
 * trenował zwykłym planem albo zakres jest inny niż w zrobionych tygodniach.
 */
export function wlaczWidelki(
  slot: SlotPlanu, ustawienie: { od: number; do: number; startKg?: number; startCwiczenie?: string },
  plan: { tygodni?: unknown }, odTygodnia?: Tydzien,
): SlotPlanu {
  const { od, do: gora, startKg, startCwiczenie } = ustawienie;
  const start = startKg === undefined ? {} : { startKg, ...(startCwiczenie !== undefined ? { startCwiczenie } : {}) };
  if (slot.widelki && (slot.widelki.doTygodnia === undefined || odTygodnia === undefined)) {
    const { startKg: staryStart, startCwiczenie: stare, doTygodnia, ...bez } = slot.widelki;
    // Wracają po wyłączeniu — zrobione już tygodnie mają się liczyć od tego samego ciężaru.
    const zostaje = startKg === undefined && doTygodnia !== undefined && staryStart !== undefined
      ? { startKg: staryStart, ...(stare !== undefined ? { startCwiczenie: stare } : {}) } : start;
    const nowy: SlotPlanu = { ...slot, widelki: { ...bez, od, do: gora, ...zostaje } };
    return doTygodnia === undefined ? nowy : odlozParametry(nowy, (t) => kolejnosc(t) > kolejnosc(doTygodnia));
  }
  const { wczesniejsze = [], ...zamkniety } = slot.widelki ?? ({} as Partial<Widelki>);
  const odcinki = slot.widelki ? [...wczesniejsze, zamkniety as Widelki] : [];
  // „±”, „R” i „↗” zostają w slocie, ale widełki ich nie czytają; liczby wpisane
  // przez „↗” odchodzą razem z resztą — po wyłączeniu wszystko wraca, jak było.
  return odlozParametry({
    ...slot,
    widelki: { od, do: gora, ...start, ...(odTygodnia !== undefined ? { odTygodnia } : {}),
      ...(odcinki.length ? { wczesniejsze: odcinki } : {}) },
  }, (t) => odTygodnia === undefined || kolejnosc(t) >= kolejnosc(odTygodnia));
}

function odlozParametry(slot: SlotPlanu, ktore: (t: Tydzien) => boolean): SlotPlanu {
  const przed: PrzedWidelkami = { ...(slot.przedWidelkami ?? {}) };
  const tygodnie: Record<string, ParametryTygodnia> = { ...(slot.tygodnie ?? {}) } as Record<string, ParametryTygodnia>;
  // Wszystkie zapisane tygodnie, także poza końcem planu: po wydłużeniu cyklu wracają.
  for (const klucz of Object.keys(tygodnie)) {
    const t = Number(klucz) as Tydzien;
    if (!zWidelkami(t) || !ktore(t) || bezKilogramow(slot, klucz)) continue;
    const { serie, powtorzenia, rpe, ...reszta } = tygodnie[klucz]!;
    const stare = { ...(serie !== undefined ? { serie } : {}), ...(powtorzenia !== undefined ? { powtorzenia } : {}), ...(rpe !== undefined ? { rpe } : {}) };
    if (Object.keys(stare).length === 0) continue;
    przed[klucz] = stare;
    tygodnie[klucz] = reszta;
  }
  return { ...slot, tygodnie: tygodnie as SlotPlanu["tygodnie"], ...(Object.keys(przed).length ? { przedWidelkami: przed } : {}) };
}

/** Slot bez widełek; w tygodniach `ktore` wracają parametry sprzed włączenia, reszta odłożonych — w `odlozone`. */
function przywrocParametry(slot: SlotPlanu, ktore: (t: Tydzien) => boolean): { slot: SlotPlanu; odlozone: PrzedWidelkami } {
  const { widelki: _w, przedWidelkami, ...bez } = slot;
  const tygodnie: Record<string, ParametryTygodnia> = {};
  const odlozone: PrzedWidelkami = {};
  for (const klucz of new Set([...Object.keys(slot.tygodnie ?? {}), ...Object.keys(przedWidelkami ?? {})])) {
    const p = (slot.tygodnie as Record<string, ParametryTygodnia> | undefined)?.[klucz];
    const stare = przedWidelkami?.[klucz];
    const t = Number(klucz) as Tydzien;
    if (!zWidelkami(t) || !ktore(t)) {
      if (p) tygodnie[klucz] = p;
      if (stare) odlozone[klucz] = stare;
      continue;
    }
    const { serie: _s, powtorzenia: _p, rpe: _r, wynikWidelek: _x, ...inne } = p ?? {};
    // Liczby wpisane przy ćwiczeniu bez kilogramów należą do zwykłego planu.
    const { wynikWidelek: _y, ...cale } = p ?? {};
    tygodnie[klucz] = { ...stare, ...(bezKilogramow(slot, klucz) ? cale : inne) };
  }
  return {
    slot: { ...bez, ...(slot.tygodnie || Object.keys(tygodnie).length ? { tygodnie: tygodnie as SlotPlanu["tygodnie"] } : {}) },
    odlozone,
  };
}

/**
 * Wyłącza widełki. `zrobione` — ostatni tydzień, który klient z nimi zrobił:
 * do niego włącznie wszystko zostaje (tak trenował), dalej wraca plan sprzed
 * włączenia. Bez niego — plan dokładnie jak przed włączeniem.
 */
export function wylaczWidelki(slot: SlotPlanu, zrobione?: Tydzien): SlotPlanu {
  // Już wyłączone — zrobione tygodnie zostają zamknięte tam, gdzie były.
  if (!slot.widelki || slot.widelki.doTygodnia !== undefined) return slot;
  const { odTygodnia, wczesniejsze = [] } = slot.widelki;
  const zostaje = zrobione !== undefined && (odTygodnia === undefined || kolejnosc(zrobione) >= kolejnosc(odTygodnia));
  const { slot: bez, odlozone } = przywrocParametry(slot, (t) =>
    (!zostaje || kolejnosc(t) > kolejnosc(zrobione!)) && (odTygodnia === undefined || kolejnosc(t) >= kolejnosc(odTygodnia)));
  const poprzedni = wczesniejsze.at(-1);
  const widelki: Widelki | undefined = zostaje ? { ...slot.widelki, doTygodnia: zrobione! }
    : poprzedni && { ...poprzedni, ...(wczesniejsze.length > 1 ? { wczesniejsze: wczesniejsze.slice(0, -1) } : {}) };
  return widelki ? { ...bez, widelki, ...(Object.keys(odlozone).length ? { przedWidelkami: odlozone } : {}) } : bez;
}

/**
 * Slot na nowy cykl albo po „Resetuj plan”: widełki obejmują cykl od T1.
 * Wyłączone w trakcie poprzedniego — nie wracają. `startKg` — ciężar, od
 * którego klient zaczyna (z ostatniego tygodnia); bez niego zostaje stary.
 */
export function widelkiOdPoczatku(slot: SlotPlanu, plan: { tygodni?: unknown }, startKg?: number): SlotPlanu {
  if (!slot.widelki) return slot;
  const wOdcinku = (t: Tydzien) => odcinekWidelek(slot, t, plan) !== undefined;
  if (slot.widelki.doTygodnia !== undefined) return przywrocParametry(slot, wOdcinku).slot;
  const { od, do: gora, odTygodnia, startCwiczenie } = slot.widelki;
  // Ciężar startowy podmienionego ćwiczenia nie jest ciężarem tego ze slotu.
  const start = startKg ?? (startCwiczenie !== undefined && startCwiczenie !== slot.cwiczenieId ? undefined : slot.widelki.startKg);
  const widelki: Widelki = { od, do: gora, ...(start !== undefined ? { startKg: start } : {}) };
  // Tygodnie sprzed włączenia oddają swoje liczby; te z wcześniejszych odcinków oddały je już wtedy.
  return odTygodnia === undefined ? { ...slot, widelki }
    : { ...odlozParametry(slot, (t) => kolejnosc(t) < kolejnosc(odTygodnia) && !wOdcinku(t)), widelki };
}

/** Po zmianie ćwiczenia w całym slocie: zakres zostaje, kilogramy starego nie. */
export function widelkiPoPodmianie(slot: SlotPlanu, cwiczenie: Cwiczenie | null | undefined): SlotPlanu {
  if (!slot.widelki) return slot;
  if (!widelkiMozliwe(slot, cwiczenie)) return wylaczWidelki(slot);
  const { startKg: _s, startCwiczenie: _c, ...w } = slot.widelki;
  return { ...slot, widelki: { ...w, ...zakresOdDo(w, cwiczenie!.naprzemienne) } };
}
const zakresOdDo = (w: Widelki, naprzemienne?: boolean) => {
  const z = zakresWidelek(w, naprzemienne);
  return { od: z.od, do: z.do };
};

/**
 * Ciężar, który wyszedłby w następnym tygodniu po wszystkich zrobionych —
 * start kolejnego cyklu. `null`, gdy klient tego ćwiczenia jeszcze nie zrobił
 * (wtedy zostaje ciężar startowy trenera albo 1RM).
 */
export function nastepnyCiezarWidelek(slot: SlotPlanu, cwiczenie: Cwiczenie, plan: { tygodni?: unknown }): number | null {
  if (!slot.widelki) return null;
  const wczesniej = historiaWidelek(slot, Infinity, cwiczenie, plan);
  const { ciezar, stan } = stanWidelek({ widelki: slot.widelki, cwiczenie, ciezarStartu: null, wczesniej, tydzien: Infinity, serie: SERIE_WIDELEK });
  return stan.zTygodnia !== undefined ? ciezar : null;
}
