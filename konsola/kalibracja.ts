/**
 * 1RM z serii roboczej — kalibracja pierwszym treningiem i zmiana w środku
 * cyklu.
 *
 * Klient ma dwie drogi na start cyklu: zrobić serie maksymalne albo od razu
 * zacząć trening i dobierać ciężar według RPE z planu. Druga droga oszczędza
 * cały trening pomiarowy — ale tylko wtedy, gdy wpisana seria sama zamieni
 * się w 1RM. Inaczej klient przerobiłby cały pierwszy tydzień bez jednej
 * policzonej liczby, czekając, aż trener coś kliknie.
 *
 * Od 17.10.2026 tak samo w środku cyklu. Trener: „jeżeli ktoś wpisze inny
 * ciężar — np. miał zrobić 40 kg × 8, a zrobił 45 kg × 9 — to niech ta seria
 * będzie podstawą do wyliczenia obciążeń do całej reszty planu, a nie tylko
 * do końca tego dnia treningowego”. Dotąd taka seria szła tylko do propozycji
 * 1RM na kolejny cykl.
 *
 * **Dlaczego zapis, a nie propozycja dla trenera.** Serię maksymalną klient
 * i tak może wpisać z telefonu sam — to ta sama władza, tylko inne wejście.
 * Trener widzi przy wpisie, skąd się wziął, i może go nadpisać w każdej chwili.
 */
import { przeliczPlan, type Plan, type SlotWyliczony } from "../silnik/src/plan.ts";
import { oneRMzKalibracji } from "../silnik/src/odczyt-1rm.ts";
import { rozwiaz1RM, tabelaDlaPlanu, type SeriaMaksymalna } from "../silnik/src/rpe.ts";
import { zaokraglij } from "../silnik/src/pomocnicze.ts";
import { kolejnosc, numerRoboczy, tygodnieRobocze } from "../silnik/src/tygodnie.ts";

export type SeriaDoKalibracji = {
  positionId: string;
  tydzien: number;
  ciezarWykonany?: number;
  powtorzeniaWykonane?: number;
};

/**
 * Zmiana mniejsza niż 1 % to szum zaokrągleń, nie inna seria. Większa niż
 * 30 % to raczej pomyłka w wpisie (100 zamiast 40) albo inne ćwiczenie niż
 * w planie — taka idzie do propozycji 1RM, o niej decyduje trener.
 */
const ZMIANA_MIN = 0.01;
const ZMIANA_MAX = 0.3;

/**
 * Nowa lista serii maksymalnych albo `null`, gdy ta seria niczego nie zmienia.
 *
 * 1. **Ćwiczenie nie ma 1RM** — slot pokazuje „— brak 1RM". Żadnego innego
 *    komunikatu: „— ustaw ręcznie" znaczy, że ciężar ma przyjść od trenera,
 *    a nazwa progresji (masa ciała, czas…) — że kilogramów tu nie ma wcale.
 *
 * 2. **Inny ciężar niż w planie** (17.10.2026) — 1RM zmienia się tak, żeby
 *    ciężar w planie tego tygodnia był tym, co klient podniósł (przeliczonym
 *    na powtórzenia z planu). Od tego tygodnia do końca planu; minione
 *    tygodnie zostają przy starym 1RM (`wczesniej`). Sam inny wynik powtórzeń
 *    przy ciężarze z planu niczego nie zmienia — od tego jest ocena.
 *
 * 3. **Poprawka z tego samego treningu** — wpis z kalibracji albo zmiany
 *    w tym samym miejscu i tygodniu. Pierwsza seria bywa na próbę; każda
 *    kolejna poprawia wynik (ekran prowadzenia wysyła najcięższą).
 *
 * Prawdziwa seria maksymalna zawsze wygrywa — wpisana z telefonu czy
 * z konsoli zastępuje wpis kalibracji tego ćwiczenia w całości.
 */
export function skalibruj(
  plan: Plan,
  seria: SeriaDoKalibracji,
  data: string,
): SeriaMaksymalna[] | null {
  const { ciezarWykonany: ciezar, powtorzeniaWykonane: powtorzenia } = seria;
  if (!ciezar || !powtorzenia) return null;

  const wynik = przeliczPlan(plan);
  const slot = wynik.tygodnie.find((t) => t.tydzien === seria.tydzien)?.sloty
    .find((s) => s.positionId === seria.positionId);
  if (!slot?.cwiczenie || !(slot.rpe > 0)) return null;
  // Dwubój (16.10.2026) nie kalibruje 1RM pierwszym treningiem — bez 1RM
  // klient wpisuje próbę pojedynczego. W środku cyklu (18.12.2026) już tak:
  // trener — Clean w T1 6 × 2 po 43 kg przy planie 39 kg (80%), a T2 dalej
  // 40 kg (82% starego 1RM). Inny ciężar zmienia 1RM jak przy innych bojach.
  const id = slot.cwiczenie.id;

  const wpisy = plan.serieMaksymalne.filter((s) => s.cwiczenieId === id);
  const pozostale = plan.serieMaksymalne.filter((s) => s.cwiczenieId !== id);
  const k = wpisy.length === 1 ? wpisy[0]!.kalibracja : undefined;
  const poprawka = k?.positionId === seria.positionId && k.tydzien === seria.tydzien;

  /*
   * Widełki (26.12.2026): ciężar kolejnych tygodni idzie z wyniku, nie z 1RM —
   * zmiany w środku cyklu nie ma. Zostaje pierwsze ustalenie 1RM (także gdy
   * trener wpisał ciężar startowy, a 1RM nie ma — z niego liczy się TOP SET)
   * i poprawka z tego samego treningu.
   */
  if (slot.widelki) {
    const bez1RM = slot.ciezar === "— brak 1RM"
      || (typeof slot.ciezar === "number" && !(rozwiaz1RM(id, wpisy, seria.tydzien) > 0)
        && plan.sloty.find((s) => s.positionId === seria.positionId)?.cwiczenieId === id);
    if (!bez1RM && !(poprawka && k.oneRMPrzed === undefined)) return null;
  } else if (poprawka && k.oneRMPrzed !== undefined && k.ciezarPlanu !== undefined) {
    const wpis = zmiana(slot, seria, ciezar, powtorzenia, k.oneRMPrzed, k.ciezarPlanu, data,
      wpisy[0]!.wczesniej, k.pierwotne);
    return wpis ? [...pozostale, wpis] : null;
  }

  if (slot.widelki || slot.ciezar === "— brak 1RM" || poprawka) {
    if (slot.dwuboj) return null;
    const oneRM = oneRMzKalibracji(ciezar, powtorzenia, slot.rpe, slot.widelki?.do ?? slot.powtorzenia);
    if (oneRM === null) return null;
    return [
      ...pozostale,
      {
        cwiczenieId: id,
        // `1RM × 1` — jedno powtórzenie do odmowy to 100 % 1RM, więc wpis znaczy
        // dokładnie „tyle wynosi 1RM". Ta sama postać, w której trener przyjmuje
        // propozycję; arkusz i silnik czytają ją bez żadnego wyjątku.
        ciezar: oneRM,
        powtorzenia: 1,
        kalibracja: {
          ciezar, powtorzenia, rpe: slot.rpe,
          tydzien: seria.tydzien, dzien: slot.dzien, positionId: seria.positionId, data,
        },
      },
    ];
  }

  // ── zmiana w środku cyklu ──────────────────────────────────────────
  // Tylko ciężar liczony z 1RM: bez wpisu trenera na sztywno, bez ciężaru
  // ręcznego niesionego z tygodnia do tygodnia, w cyklu (nie deload, nie maksy).
  if (numerRoboczy(seria.tydzien) === null || typeof slot.ciezar !== "number" || ciezar === slot.ciezar) return null;
  if (slot.ciezarNadpisany || slot.ciezarZrodlo) return null;
  // Seria z tygodnia wcześniejszego niż ostatnia zmiana (klient uzupełnia
  // zaległy trening) nie cofa nowszej.
  if (wpisy.some((s) => kolejnosc(s.kalibracja?.tydzien ?? 0) > kolejnosc(seria.tydzien) && s.kalibracja?.oneRMPrzed)) {
    return null;
  }
  const oneRMPrzed = rozwiaz1RM(id, wpisy, seria.tydzien);
  if (!(oneRMPrzed > 0) || !zalezyOd1RM(plan, slot, seria.tydzien, oneRMPrzed)) return null;

  // Tygodnie przed tą serią — 1RM, które w nich obowiązywało, odcinkami.
  const wczesniej: { doTygodnia: number; oneRM: number }[] = [];
  // Klucze tygodni (T7 = 9) po kolei w czasie — `tygodnie.ts`.
  for (const t of tygodnieRobocze(plan).filter((x) => kolejnosc(x) < kolejnosc(seria.tydzien))) {
    const w = rozwiaz1RM(id, wpisy, t);
    const ostatni = wczesniej.at(-1);
    if (ostatni && ostatni.oneRM === w) ostatni.doTygodnia = t;
    else wczesniej.push({ doTygodnia: t, oneRM: w });
  }
  // Serie sprzed pierwszej zmiany — do „Resetuj plan”.
  const pierwotne = wpisy.flatMap((s) => s.kalibracja
    ? [...(s.kalibracja.pierwotne ?? [])]
    : [s]);

  const wpis = zmiana(slot, seria, ciezar, powtorzenia, oneRMPrzed, slot.ciezar, data,
    wczesniej, pierwotne);
  return wpis ? [...pozostale, wpis] : null;
}

/**
 * 1RM po zmianie: ciężar, który klient zrobiłby na powtórzenia z planu
 * (przy RPE z planu), do ciężaru z planu — w tej proporcji zmienia się 1RM.
 * 40 kg × 8 w planie, 45 kg × 9 zrobione → 1RM w górę o ok. 17 %.
 */
function zmiana(
  slot: SlotWyliczony, seria: SeriaDoKalibracji, ciezar: number, powtorzenia: number,
  oneRMPrzed: number, ciezarPlanu: number, data: string,
  wczesniej: readonly { doTygodnia: number; oneRM: number }[] | undefined,
  pierwotne: readonly SeriaMaksymalna[] | undefined,
): SeriaMaksymalna | null {
  const tabela = tabelaDlaPlanu(slot.powtorzenia);
  const naPlan = tabela(slot.powtorzenia, slot.rpe);
  const zrobione = tabela(powtorzenia, slot.rpe);
  if (!naPlan || !zrobione || !(ciezarPlanu > 0)) return null;
  // Dwubój (18.12.2026): procent jest dany wprost — 1RM dokładnie z ciężaru
  // klienta, nie z proporcji do zaokrąglonego ciężaru planu (34 zamiast 34,4
  // dawało o skok za dużo).
  const procentWprost = slot.dwuboj && slot.procent1RM ? (slot.procent1RM / 100) * (slot.mnoznik || 1) : null;
  const proporcja = procentWprost
    ? (ciezar * naPlan / zrobione) / procentWprost / oneRMPrzed
    : (ciezar * naPlan / zrobione) / ciezarPlanu;
  if (Math.abs(proporcja - 1) > ZMIANA_MAX) return null;
  const oneRM = Math.abs(proporcja - 1) < ZMIANA_MIN ? oneRMPrzed : zaokraglij(oneRMPrzed * proporcja, 1);
  return {
    cwiczenieId: slot.cwiczenie!.id,
    ciezar: oneRM,
    powtorzenia: 1,
    kalibracja: {
      ciezar, powtorzenia, rpe: slot.rpe,
      tydzien: seria.tydzien, dzien: slot.dzien, positionId: seria.positionId, data,
      oneRMPrzed, ciezarPlanu,
      ...(pierwotne?.length ? { pierwotne } : {}),
    },
    ...(wczesniej?.length ? { wczesniej } : {}),
  };
}

/**
 * Czy ciężar w tym miejscu w ogóle bierze się z 1RM ćwiczenia. Nie zawsze:
 * podmienione w środku bloku liczy z 1RM wpisanego przez trenera przy
 * podmianie. Najprościej sprawdzić wprost — przy dwa razy większym 1RM
 * ciężar musi się zmienić.
 */
function zalezyOd1RM(plan: Plan, slot: SlotWyliczony, tydzien: number, oneRM: number): boolean {
  const id = slot.cwiczenie!.id;
  const proba = przeliczPlan({
    ...plan,
    serieMaksymalne: [
      ...plan.serieMaksymalne.filter((s) => s.cwiczenieId !== id),
      { cwiczenieId: id, ciezar: oneRM * 2, powtorzenia: 1 },
    ],
  });
  const poProbie = proba.tygodnie.find((t) => t.tydzien === tydzien)?.sloty.find((s) => s.positionId === slot.positionId);
  return typeof poProbie?.ciezar === "number" && poProbie.ciezar !== slot.ciezar;
}

// ── sygnał z ciężaru (18.12.2026) ────────────────────────────────────

export type Sygnal = "za łatwe" | "za trudne";

/**
 * Trener: „jak ktoś robi w planie dany ciężar na dany zakres powtórzeń i nagle
 * w którejś serii zwiększy ciężar i zrobi założony zakres powtórzeń — to ma
 * być informacją, żeby delikatnie zwiększyć obciążenia, bo było trochę za
 * łatwo. Analogicznie, jeżeli ktoś np. na ostatnią serię zmniejszył ciężar —
 * było trochę za ciężko, mimo że to mogła być tylko ostatnia seria”.
 *
 * Cięższa seria liczy się, gdy powtórzeń jest co najmniej tyle, ile w planie
 * — albo mniej, ale po przeliczeniu na powtórzenia z planu (tabela RPE, RPE
 * planu) wychodzi więcej niż ciężar planu. Trener, 18.12.2026: „zamiast
 * 100 kg × 5 ktoś zrobił 120 kg × 4 — z tej serii zmieni się 1RM, więc
 * powinna wpłynąć na ciężary”. Lżejsza — zawsze. Gdy są i cięższe, i lżejsze
 * — decyduje późniejsza.
 */
export function sygnalZSerii(
  serie: readonly { ciezar: number | null; powtorzenia: number | null }[],
  ciezarPlanu: number, powtorzeniaPlanu: number, rpePlanu?: number,
): Sygnal | undefined {
  if (!(ciezarPlanu > 0)) return undefined;
  // Ciężar tej serii przeliczony na powtórzenia z planu (przy RPE planu).
  const naPlan = (ciezar: number, powtorzenia: number) => {
    if (!rpePlanu || !(powtorzenia > 0)) return null;
    const tabela = tabelaDlaPlanu(powtorzeniaPlanu);
    const p = tabela(powtorzenia, rpePlanu);
    const pPlan = tabela(powtorzeniaPlanu, rpePlanu);
    return p && pPlan ? (ciezar * pPlan) / p : null;
  };
  let sygnal: Sygnal | undefined;
  for (const s of serie) {
    if (!s.ciezar) continue;
    if (s.ciezar > ciezarPlanu + 0.01) {
      const powt = s.powtorzenia ?? 0;
      if (powt >= powtorzeniaPlanu || (naPlan(s.ciezar, powt) ?? 0) > ciezarPlanu + 0.01) sygnal = "za łatwe";
    } else if (s.ciezar < ciezarPlanu - 0.01) sygnal = "za trudne";
  }
  return sygnal;
}

/**
 * Ciężar z planu, od którego klient zaczynał ten trening: gdy seria z tego
 * samego treningu już przeliczyła 1RM, plan pokazuje dziś ciężar po zmianie —
 * porównujemy z tym sprzed niej.
 */
export function ciezarPlanuTreningu(plan: Plan, cwiczenieId: string, positionId: string, tydzien: number, obecny: unknown): number | null {
  const k = plan.serieMaksymalne.find((s) => s.cwiczenieId === cwiczenieId && s.kalibracja
    && s.kalibracja.positionId === positionId && s.kalibracja.tydzien === tydzien)?.kalibracja;
  if (k?.ciezarPlanu !== undefined) return k.ciezarPlanu;
  return typeof obecny === "number" ? obecny : null;
}

/** W którą stronę seria z tego treningu zmieniła 1RM — albo nic. */
export function kierunekZmiany1RM(plan: Plan, cwiczenieId: string, positionId: string, tydzien: number): Sygnal | undefined {
  const k = plan.serieMaksymalne.find((s) => s.cwiczenieId === cwiczenieId && s.kalibracja
    && s.kalibracja.positionId === positionId && s.kalibracja.tydzien === tydzien);
  const przed = k?.kalibracja?.oneRMPrzed;
  if (!k || przed === undefined || !(przed > 0)) return undefined;
  const po = k.ciezar;
  return po > przed * 1.001 ? "za łatwe" : po < przed * 0.999 ? "za trudne" : undefined;
}
