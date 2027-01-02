/** Plan widziany w telefonie klienta. Trasy telefonu są w `serwer.ts`. */
import { przeliczPlan, tydzienWyliczony, numerTygodniaNaEkranie, type Plan } from "../../silnik/src/plan.ts";
import { kolejnosc, wczesniejszeRobocze } from "../../silnik/src/tygodnie.ts";
import { katalog } from "../../silnik/src/katalog.ts";
import { PROGRESJE_BEZ_CIEZARU } from "../../silnik/src/typy.ts";
import { dlaczegoBezSeriiMaksymalnej, POWOD_GUMY } from "../../silnik/src/seria-maksymalna.ts";
import { zGuma } from "../../silnik/src/typy.ts";
import { przerwaSekund } from "../../silnik/src/przerwa.ts";
import { krokiRampy, potrzebaRampy, SCHEMAT_RAMPY } from "../../silnik/src/rampa.ts";
import { TABELA_RPE } from "../../silnik/src/dane/tabele.ts";
import { kartaDlaKlienta, kartaRozgrzewki } from "../../silnik/src/wideo.ts";
import { bojGlownySlotu, DWUBOJ } from "../../silnik/src/szablon-boju.ts";
import { serieWpisu } from "../serie-wykonane.ts";
import { oblicz1RM, procent1RM, procentPlanu, rozwiaz1RM, POWT_MAX, POWT_MAX_PLANU } from "../../silnik/src/rpe.ts";
import { oneRMzSerii } from "../../silnik/src/odczyt-1rm.ts";
import { zaokraglij } from "../../silnik/src/pomocnicze.ts";
import * as odKlienta from "../od-klienta.ts";
import * as magazyn from "../magazyn.ts";
import { podmienTeksty } from "../plan-po-angielsku.ts";
import { tygodnieRealizacji } from "./realizacja.ts";
import { moduly } from "./obraz-planu.ts";

/** Tabela RPE razem z przedłużeniem do 20 powtórzeń — dla planu powyżej 15. */
const TABELA_RPE_PLANU = { ...TABELA_RPE, ...Object.fromEntries(
  Array.from({ length: POWT_MAX_PLANU - POWT_MAX }, (_, i) => POWT_MAX + 1 + i).map((powt) =>
    [powt, Object.fromEntries(Object.keys(TABELA_RPE[POWT_MAX]!).map((rpe) => [rpe, procentPlanu(powt, Number(rpe))]))])) };

/**
 * Postęp klienta w cyklu — do pokazania jemu, nie trenerowi.
 *
 * Trzy rzeczy, których arkusz nie umiał: co ćwiczenie robi w czasie, ile
 * treningów odhaczonych i jak idzie waga. Wszystkie trzy liczą się z historii
 * wykonań, która powstaje sama przy odhaczaniu.
 */
function postepKlienta(zapisany: magazyn.ZapisanyPlan, wynik: ReturnType<typeof przeliczPlan>) {
  const wykonania = zapisany.wykonania ?? [];
  const ukonczone = zapisany.ukonczoneDni ?? [];
  const dniWPlanie = new Set(zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien));

  // Co ćwiczenie zrobiło w czasie — tylko tam, gdzie klient wpisał ciężar.
  const wgCwiczenia = new Map<string, {
    nazwa: string;
    bez1RM: boolean;
    punkty: {
      tydzien: number; numer: number; rodzaj: string | null;
      ciezar: number; powtorzenia: number; oneRM: number | null;
    }[];
  }>();
  for (const w of wykonania) {
    if (!w.ciezarWykonany || !w.powtorzeniaWykonane) continue;
    // Także deload i maksy: jedno powtórzenie na RPE 10 to najczystszy
    // odczyt siły, jaki ten ekran może dostać.
    const slot = tydzienWyliczony(wynik, w.tydzien)?.sloty.find((s) => s.positionId === w.positionId);
    if (!slot?.cwiczenie || typeof slot.rpe !== "number") continue;
    // Ćwiczenie, które klient wtedy faktycznie robił — trener mógł później
    // wstawić w to miejsce inne, a cudze kilogramy nie są niczyim postępem.
    const cwiczenie = (w.cwiczenieId ? katalog.poId(w.cwiczenieId) : null) ?? slot.cwiczenie;
    // Ciężar ustawiany ręcznie (np. Dead bug z 2 kg) nie ma 1RM — tabela RPE
    // nic o takim ruchu nie wie, a „1RM ≈ 6 kg" przy dead bugu to bzdura.
    // Zostają same kilogramy.
    const bez1RM = PROGRESJE_BEZ_CIEZARU.includes(cwiczenie.progresja);
    const e = bez1RM ? null : oneRMzSerii({
      ciezar: w.ciezarWykonany,
      powtorzenia: w.powtorzeniaWykonane,
      rpePlanowane: slot.rpe,
      feedback: w.feedback ?? null,
    }, slot.widelki?.do ?? slot.powtorzenia);
    if (!bez1RM && !e) continue;
    const wpis = wgCwiczenia.get(cwiczenie.id)
      ?? { nazwa: cwiczenie.nazwa, bez1RM, punkty: [] };
    wpis.punkty.push({
      tydzien: w.tydzien,
      numer: numerTygodniaNaEkranie(zapisany.plan, w.tydzien),
      rodzaj: tydzienWyliczony(wynik, w.tydzien)?.rodzaj ?? null,
      ciezar: w.ciezarWykonany,
      powtorzenia: w.powtorzeniaWykonane,
      oneRM: e?.oneRM ?? null,
    });
    wgCwiczenia.set(cwiczenie.id, wpis);
  }

  const cwiczenia = [...wgCwiczenia]
    .map(([cwiczenieId, w]) => {
      const punkty = w.punkty.sort((a, b) => kolejnosc(a.tydzien) - kolejnosc(b.tydzien));
      const pierwszy = punkty[0]!;
      const ostatni = punkty.at(-1)!;
      /*
       * Zmiana liczona z szacowanego 1RM, a nie z kilogramów na sztandze.
       *
       * Kilogramy wynikają z programowania, nie z formy: plan zmienia ciężar
       * i powtórzenia tydzień po tygodniu, a w T4 restartuje blok niżej.
       * Zgłoszone z testów: przy 55 kg × 9 w T1 i 50 kg × 11 w T2 nagłówek
       * mówił „−5 kg (−9,1%)", czyli regres — a siła zmieniła się o 2%.
       * Kilogramy zostają w punktach tydzień po tygodniu, tam, gdzie mają sens.
       */
      return {
        cwiczenieId,
        nazwa: w.nazwa,
        bez1RM: w.bez1RM,
        punkty,
        // Ile różnych tygodni — przy jednym nie ma z czym porównać.
        tygodni: new Set(punkty.map((x) => x.tydzien)).size,
        oneRMPierwszy: pierwszy.oneRM,
        oneRMOstatni: ostatni.oneRM,
        zmiana1RMProc: pierwszy.oneRM && ostatni.oneRM
          ? zaokraglij(((ostatni.oneRM - pierwszy.oneRM) / pierwszy.oneRM) * 100, 1)
          : null,
        // Przy ciężarze bez 1RM porównuje się same kilogramy.
        ciezarPierwszy: pierwszy.ciezar,
        ciezarOstatni: ostatni.ciezar,
      };
    })
    .sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));

  const waga = [...(zapisany.waga ?? [])].sort((a, b) => a.data.localeCompare(b.data));

  return {
    frekwencja: (() => {
      const tygodnie = tygodnieRealizacji(zapisany.plan, dniWPlanie.size);
      return {
        ukonczonych: ukonczone.length,
        zaplanowanych: tygodnie.reduce((a, t) => a + t.zDnia, 0),
        tygodnie: tygodnie.map((t) => ({
          ...t,
          ukonczonych: ukonczone.filter((u) => u.tydzien === t.tydzien).length,
        })),
      };
    })(),
    cwiczenia,
    waga: {
      punkty: waga,
      zmianaKg: waga.length >= 2
        ? zaokraglij(waga.at(-1)!.kg - waga[0]!.kg, 1)
        : null,
    },
  };
}

/**
 * Widok dla telefonu. Plan po angielsku (27.10.2026): `jezyk: "en"` mówi
 * telefonowi, żeby przełączył aplikację, a teksty trenera przychodzą już
 * przetłumaczone (`podmienTeksty`).
 */
export function widokKlienta(zapisany: magazyn.ZapisanyPlan) {
  const widok = widokKlientaPoPolsku(zapisany);
  return zapisany.jezyk === "en"
    ? { ...podmienTeksty(widok, zapisany.tlumaczenia ?? {}), jezyk: "en" as const }
    : widok;
}

/**
 * Plan widziany oczami klienta — tylko to, co potrzebne na siłowni.
 * Bez analizy stresu, bez norm, bez nazwisk innych klientów.
 */
function widokKlientaPoPolsku(zapisany: magazyn.ZapisanyPlan) {
  const wynik = przeliczPlan(zapisany.plan);
  // Notatki od klienta — po kolei w czasie, żeby „ostatnia wcześniejsza” była ostatnia.
  const notatkiKlienta = odKlienta.notatkiPlanu(zapisany.trenerId, zapisany.id)
    .sort((a, b) => kolejnosc(a.tydzien) - kolejnosc(b.tydzien));
  const nagraniaKlienta = odKlienta.nagraniaPlanu(zapisany.trenerId, zapisany.id);
  const ukonczone = zapisany.ukonczoneDni ?? [];
  const wykonanie = (positionId: string, tydzien: number) =>
    (zapisany.wykonania ?? []).find((w) => w.positionId === positionId && w.tydzien === tydzien);

  /** Czy wpis dotyczy ćwiczenia, które w tym slocie stoi teraz. */
  const zTegoCwiczenia = (
    w: magazyn.Wykonanie, s: { cwiczenie?: { id: string } | null },
  ) =>
    // Wpisy sprzed wprowadzenia kolumny nie wiedzą, czego dotyczyły — wtedy
    // zostaje przy nich to, co dotąd: przyjmujemy, że to ten slot.
    !w.cwiczenieId || w.cwiczenieId === s.cwiczenie?.id;

  const wykonanieTegoCwiczenia = (
    s: { positionId: string; cwiczenie?: { id: string } | null }, tydzien: number,
  ) => {
    const w = wykonanie(s.positionId, tydzien);
    return w && zTegoCwiczenia(w, s) ? w : undefined;
  };

  /**
   * Co klient robił w tym miejscu, **zanim** trener podmienił ćwiczenie.
   *
   * Slot trzyma jedno ćwiczenie na cały cykl, więc po podmianie przerobione
   * tygodnie noszą nową nazwę. Ukrycie tamtych liczb było pierwszym krokiem —
   * lepsze od przypisania ich nowemu ćwiczeniu, ale klient tracił przez to
   * własną historię. Pokazujemy ją więc pod prawdziwą nazwą i **tylko do
   * odczytu**: gdyby wróciła do pól, dałoby się ją zapisać na nowo, już pod
   * ćwiczeniem, którego nie było.
   */
  const wczesniejWTymMiejscu = (
    s: { positionId: string; cwiczenie?: { id: string } | null }, tydzien: number,
  ) => {
    const w = wykonanie(s.positionId, tydzien);
    if (!w || zTegoCwiczenia(w, s)) return null;
    return {
      nazwa: katalog.poId(w.cwiczenieId!)?.nazwa ?? w.cwiczenieId!,
      ciezarWykonany: w.ciezarWykonany ?? null,
      powtorzeniaWykonane: w.powtorzeniaWykonane ?? null,
      feedback: w.feedback ?? null,
    };
  };

  /**
   * Co klient zrobił przy tym ćwiczeniu ostatnim razem — przed tym tygodniem.
   *
   * Punkt 5 z listy Base44 (25.09.2026): historia tam, gdzie klient stoi ze
   * sztangą, a nie na osobnym ekranie. Ćwiczenie liczy się po tym, co klient
   * faktycznie robił (`cwiczenieId` wpisu), więc to samo ćwiczenie z innego
   * dnia też się liczy — a cudze kilogramy po podmianie nie. Wpisy z samą
   * oceną pomijamy: „Zakończ trening" dopisuje „OK" każdemu ćwiczeniu dnia,
   * także niezrobionemu. W pierwszym tygodniu nowego cyklu sięgamy do
   * poprzedniego — tam jest to, od czego klient zaczyna.
   */
  const poprzedniCykl = zapisany.poprzedniId
    ? magazyn.wczytaj(zapisany.trenerId, zapisany.poprzedniId) : null;
  const cwiczenieWpisu = (w: magazyn.Wykonanie, plan: Plan) =>
    w.cwiczenieId ?? plan.sloty.find((x) => x.positionId === w.positionId)?.cwiczenieId;
  const zSeriami = (w: magazyn.Wykonanie) =>
    serieWpisu(w).some((x) => x.ciezar || x.powtorzenia);
  const najnowszy = (wpisy: magazyn.Wykonanie[], positionId: string) =>
    [...wpisy].sort((a, b) => kolejnosc(b.tydzien) - kolejnosc(a.tydzien)
      || Number(b.positionId === positionId) - Number(a.positionId === positionId)
      || b.data.localeCompare(a.data))[0];
  const ostatnio = (cwiczenieId: string, positionId: string, tydzien: number) => {
    const tutaj = najnowszy((zapisany.wykonania ?? []).filter((w) => kolejnosc(w.tydzien) < kolejnosc(tydzien)
      && cwiczenieWpisu(w, zapisany.plan) === cwiczenieId && zSeriami(w)), positionId);
    if (tutaj) {
      return { tydzien: numerTygodniaNaEkranie(zapisany.plan, tutaj.tydzien),
        serie: serieWpisu(tutaj), feedback: tutaj.feedback ?? null, cykl: null };
    }
    if (!poprzedniCykl) return null;
    const wczesniej = najnowszy((poprzedniCykl.wykonania ?? []).filter((w) =>
      cwiczenieWpisu(w, poprzedniCykl.plan) === cwiczenieId && zSeriami(w)), positionId);
    return wczesniej
      ? { tydzien: numerTygodniaNaEkranie(poprzedniCykl.plan, wczesniej.tydzien),
          serie: serieWpisu(wczesniej), feedback: wczesniej.feedback ?? null,
          cykl: poprzedniCykl.wersja }
      : null;
  };

  /**
   * TOP SET tydzień wcześniej (12.11.2026, trener: „dodajmy informację, ile kg
   * było w poprzednich tygodniach w top setach”). Ostatni tydzień cyklu,
   * w którym klient ten TOP SET zrobił — dzień domknięty albo wpis przy
   * TOP SECIE — z ciężarem klienta, a bez niego z planu.
   */
  const ostatniTopSet = (ts: { positionId: string; dzien: number; cwiczenie: { id: string } | null }, tydzien: number) => {
    for (const w of wczesniejszeRobocze(tydzien, zapisany.plan)) {
      const wtedy = wynik.tygodnie.find((t) => t.tydzien === w)?.topSety.find((x) => x.positionId === ts.positionId);
      if (!wtedy?.cwiczenie || wtedy.cwiczenie.id !== ts.cwiczenie?.id) continue;
      const klient = zapisany.plan.sloty.find((x) => x.positionId === ts.positionId)?.tygodnie?.[w]?.topSetKlienta;
      const zrobiony = klient || ukonczone.some((u) => u.dzien === ts.dzien && u.tydzien === w);
      if (!zrobiony) continue;
      const kg = klient?.kg || (typeof wtedy.ciezar === "number" ? wtedy.ciezar : null);
      return kg ? { tydzien: numerTygodniaNaEkranie(zapisany.plan, w), kg, zPlanu: !klient?.kg } : null;
    }
    return null;
  };

  /** Rozgrzewka dnia — wiersz po wierszu. Pusta albo brak = `null`. */
  const rozgrzewka = (dzien: number) => {
    const r = zapisany.plan.rozgrzewki?.find((x) => x.dzien === dzien);
    const linie = (r?.tekst ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    // Film rozgrzewki z YouTube też gra w aplikacji (16.10.2026).
    return r && (linie.length > 0 || r.film)
      ? { linie, film: r.film ?? null, karta: kartaRozgrzewki(r.film) }
      : null;
  };

  /**
   * Uwaga trenera do ćwiczenia (30.10.2026) — wiersz po wierszu, jak
   * rozgrzewka (tak też idzie do tłumaczenia). Pusta albo brak = `null`.
   */
  const uwagaSlotu = (positionId: string) => {
    const linie = (zapisany.plan.sloty.find((x) => x.positionId === positionId)?.uwaga ?? "")
      .split("\n").map((l) => l.trim()).filter(Boolean);
    return linie.length > 0 ? linie : null;
  };

  const kalibracjaW = (cwiczenieId: string, positionId: string, tydzien: number) => {
    const k = zapisany.plan.serieMaksymalne
      .find((x) => x.cwiczenieId === cwiczenieId)?.kalibracja;
    return k && k.positionId === positionId && k.tydzien === tydzien
      ? { ciezar: k.ciezar, powtorzenia: k.powtorzenia, rpe: k.rpe,
          ...(k.oneRMPrzed !== undefined ? { zmiana: true } : {}) }
      : null;
  };

  /*
   * Rozgrzewka rampą przed pierwszą ciężką serią ćwiczenia (trener,
   * 02.10.2026) — do TOP SETU, a bez niego do pierwszej serii roboczej.
   * Kiedy i jak liczyć, mówi silnik (`rampa.ts`); tu tylko kontekst dnia:
   * pierwsze wystąpienie ćwiczenia, TOP SET przy nim, flagi trenera G i S.
   * Tydzień maksów ma własną instrukcję rozgrzewki przy każdym boju.
   */
  const rampaDla = (
    s: (typeof wynik.tygodnie)[number]["sloty"][number],
    t: (typeof wynik.tygodnie)[number],
  ) => {
    const cw = s.cwiczenie;
    if (t.rodzaj === "maksy" || !cw) return null;
    const pierwsze = t.sloty.find((x) => x.dzien === s.dzien && x.cwiczenie?.id === cw.id);
    if (pierwsze?.positionId !== s.positionId) return null;
    const ts = t.topSety.find((x) => x.positionId === s.positionId && x.cwiczenie);
    const slotPlanu = zapisany.plan.sloty.find((x) => x.positionId === s.positionId);
    if (!potrzebaRampy({
      progresja: cw.progresja,
      coeff: cw.coeff,
      // Dwubój rozgrzewa się do ciężaru pierwszej serii jak bój (16.10.2026).
      bojGlowny: bojGlownySlotu(slotPlanu ?? s, cw) || !!s.dwuboj,
      bojSilowy: slotPlanu?.bojSilowy,
      maTopSet: !!ts,
    })) return null;
    const cel = ts ? ts.ciezar : s.ciezar;
    const ciezarCelu = typeof cel === "number" && cel > 0 ? cel : null;
    // Schemat i skok jadą razem z krokami: bez ciężaru docelowego (klient
    // dopiero dobiera) telefon pokazuje procenty, a gdy klient wpisze
    // planowany ciężar — przelicza je na kilogramy tą samą regułą.
    return { przed: ts ? "topset" : "seria", cel: ciezarCelu, kroki: krokiRampy(ciezarCelu, cw.skokKg),
      schemat: SCHEMAT_RAMPY, skok: cw.skokKg };
  };

  // Sześć tygodni pracy i te po cyklu, które trener włączył. Tydzień maksów
  // bez żadnego boju nie idzie do klienta — pusty kafelek niczego nie mówi.
  const dniPlanu = [...new Set(zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien))]
    .sort((a, b) => a - b);
  const tygodnie = [...wynik.tygodnie, ...wynik.tygodnieDodatkowe]
    .filter((t) => t.rodzaj !== "maksy" || t.sloty.length > 0)
    .map((t) => ({
    tydzien: t.tydzien,
    // Numer na ekranie: bez deloadu maksy są tygodniem siódmym.
    numer: numerTygodniaNaEkranie(zapisany.plan, t.tydzien),
    rodzaj: t.rodzaj ?? null,
    // Maksy to jeden dzień — wszystkie boje naraz, decyzja trenera z 25.09.
    dni: (t.rodzaj === "maksy" ? [1] : dniPlanu)
      .map((dzien) => ({
        dzien,
        ukonczony: ukonczone.some((u) => u.dzien === dzien && u.tydzien === t.tydzien),
        // Dzień maksów ma własną instrukcję rozgrzewki przy każdym boju.
        rozgrzewka: t.rodzaj === "maksy" ? null : rozgrzewka(dzien),
        // TOP SETY dnia — od 27.09.2026 może ich być kilka, każdy przy swoim
        // ćwiczeniu (`positionId`); telefon stawia każdy przed seriami tego
        // ćwiczenia. `topSet` (pierwszy) zostaje dla telefonów ze starą wersją
        // aplikacji w pamięci, dopóki nie pobiorą nowej.
        // `klient` — co klient zapisał przy TOP SECIE (ocena, ciężar).
        topSety: t.topSety.filter((x) => x.dzien === dzien)
          .map((ts) => ({ ...ts, przerwaSekundy: przerwaSekund(ts.cwiczenie?.coeff),
            klient: zapisany.plan.sloty.find((x) => x.positionId === ts.positionId)
              ?.tygodnie?.[t.tydzien]?.topSetKlienta ?? null,
            ostatnio: ostatniTopSet(ts, t.tydzien) })),
        topSet: (() => {
          const ts = t.topSety.find((x) => x.dzien === dzien);
          return ts ? { ...ts, przerwaSekundy: przerwaSekund(ts.cwiczenie?.coeff) } : null;
        })(),
        cwiczenia: t.sloty
          .filter((s) => s.dzien === dzien && s.cwiczenie)
          .map((s) => ({
            positionId: s.positionId,
            // Test 1RM dwuboju zapisuje się jako seria maksymalna ćwiczenia (16.10.2026).
            cwiczenieId: s.cwiczenie!.id,
            lp: s.lp,
            grupa: (s.lp || "").charAt(0),
            nazwa: s.cwiczenie!.nazwa,
            // Uwaga trenera — telefon pokazuje ją zwiniętą na liście i w panelu.
            uwaga: uwagaSlotu(s.positionId),
            // Notatka klienta z tego tygodnia i ostatnia wcześniejsza jako
            // przypomnienie; nagrania z Twoim komentarzem (29.11.2026).
            notatka: notatkiKlienta.find((n) => n.positionId === s.positionId && n.tydzien === t.tydzien)?.tekst ?? null,
            // Odpowiedź trenera na tę notatkę (11.12.2026).
            notatkaOdpowiedz: (() => {
              const n = notatkiKlienta.find((x) => x.positionId === s.positionId && x.tydzien === t.tydzien);
              return n?.odpowiedz ? { tekst: n.odpowiedz, data: n.odpowiedzData } : null;
            })(),
            notatkaWczesniej: (() => {
              const n = notatkiKlienta.filter((x) => x.positionId === s.positionId
                && x.cwiczenieId === s.cwiczenie!.id && kolejnosc(x.tydzien) < kolejnosc(t.tydzien)).at(-1);
              return n ? { tydzien: numerTygodniaNaEkranie(zapisany.plan, n.tydzien), tekst: n.tekst } : null;
            })(),
            nagrania: nagraniaKlienta.filter((x) => x.positionId === s.positionId && x.tydzien === t.tydzien)
              .map((x) => ({ id: x.id, data: x.data, komentarz: x.komentarz, ocena: x.ocena,
                odpowiedzi: x.odpowiedzi.map((o) => ({ id: o.id, typ: o.typ, data: o.data })),
                // Kiedy trener ostatnio odpowiedział — telefon pokazuje „nowe od trenera”.
                odpowiedzData: [x.komentarzData, ...x.odpowiedzi.map((o) => o.data)].filter(Boolean).sort().at(-1) ?? null })),
            film: s.cwiczenie!.film ?? null,
            // Karta ćwiczenia z filmem w aplikacji (09.10.2026, test OPEX):
            // opis i odtwarzacz zamiast linku do YouTube. Od 16.10.2026 także
            // dla linku YouTube z arkusza. `null` tylko bez filmu z YouTube —
            // tam zostaje `film`.
            karta: kartaDlaKlienta(s.cwiczenie!),
            jednostronne: s.cwiczenie!.jednostronne ?? false,
            // Naprzemienne (20.11.2026) — powtórzenia łącznie; telefon dopisuje „na stronę”.
            naprzemienne: s.cwiczenie!.naprzemienne ?? false,
            // Skok ciężaru z BAZY — telefon zaokrągla do niego korektę ±5 %
            // w trakcie treningu (ocena przy serii, 26.09.2026).
            skokKg: s.cwiczenie!.skokKg,
            // Ile odpocząć po serii. Liczy silnik z `coeff`, bo to jedyne
            // miejsce, w którym ta wiedza już jest — patrz `przerwa.ts`.
            przerwaSekundy: przerwaSekund(s.cwiczenie!.coeff),
            serie: s.serie,
            powtorzenia: s.powtorzenia,
            rpe: s.rpe,
            // Dwubój (16.10.2026): ciężar z % 1RM — telefon pokazuje procent
            // zamiast RPE (RPE to wtedy tylko odpowiednik dla stresu).
            dwuboj: !!s.dwuboj,
            procent: s.dwuboj ? s.procent1RM : null,
            ciezar: s.ciezar,
            // Widełki (26.12.2026): zakres zamiast jednej liczby, cel i skąd ciężar.
            // W deloadzie nie — tam jest zwykłe „3 × 8”, lżej.
            widelki: s.widelki && !t.rodzaj ? {
              od: s.widelki.od, do: s.widelki.do, srodek: s.widelki.srodek, krok: s.widelki.krok,
              rodzaj: s.widelki.rodzaj, cel: s.widelki.cel, ostatnio: s.widelki.ostatnio ?? null,
              // Ciężar startowy wpisał trener — nie „policzone z Twojej serii”.
              startTrenera: s.widelki.zeStartu === true,
            } : null,
            // Odczucie też należy do ćwiczenia, nie do miejsca: kopia
            // w parametrach tygodnia zostaje po podmianie przy slocie,
            // a opisuje to, co klient robił wcześniej.
            feedback: wykonanieTegoCwiczenia(s, t.tydzien) === undefined
              && wykonanie(s.positionId, t.tydzien)
              ? null
              : zapisany.plan.sloty.find((x) => x.positionId === s.positionId)
                ?.tygodnie?.[t.tydzien]?.feedback ?? null,
            // Tylko wtedy, gdy klient podniósł to na TYM ćwiczeniu. Po podmianie
            // w środku cyklu przerobione tygodnie pokazywały nową nazwę nad
            // kilogramami ze starego ćwiczenia — czyli własną historię klienta
            // opowiedzianą nieprawdziwie. Pustka jest tu uczciwsza.
            ciezarWykonany: wykonanieTegoCwiczenia(s, t.tydzien)?.ciezarWykonany ?? null,
            powtorzeniaWykonane:
              wykonanieTegoCwiczenia(s, t.tydzien)?.powtorzeniaWykonane ?? null,
            serieWykonane: serieWpisu(wykonanieTegoCwiczenia(s, t.tydzien)),
            wczesniej: wczesniejWTymMiejscu(s, t.tydzien),
            // Ciężaru nie ma, bo nie ma 1RM — klient dobiera go sam według
            // RPE, a pierwsza wpisana seria policzy resztę. Flaga zamiast
            // porównywania napisu w telefonie: komunikat silnika może się
            // kiedyś zmienić, a znaczenie zostaje.
            dobierzCiezar: t.rodzaj !== "maksy" && s.ciezar === "— brak 1RM" && !s.dwuboj,
            // Dwubój bez 1RM (16.10.2026): zamiast doboru według RPE — próba
            // najcięższego czystego powtórzenia w pierwszym treningu. Wpisana
            // idzie jako seria maksymalna (1 powtórzenie) i liczy cały plan.
            probaMaksu: t.rodzaj !== "maksy" && !!s.dwuboj && s.ciezar === "— brak 1RM",
            // Ciężar ustawiany ręcznie, a trener go jeszcze nie wpisał. Klient
            // dobiera go sam i zapisuje przy seriach; nic się z tego nie liczy
            // (to nie 1RM), ale trener widzi wpis w konsoli i może ustawić
            // ciężar na kolejne tygodnie. Bez tej flagi telefon pokazywał
            // w kolumnie ciężaru napis z BAZY — „ręczne ustawienie".
            ciezarWybieraKlient: t.rodzaj !== "maksy"
              && s.cwiczenie!.progresja === "ręczne ustawienie"
              && typeof s.ciezar !== "number" && s.ciezar !== "guma",
            // Przy gumie (17.10.2026) telefon dopisuje pod „guma”, czy to na czas,
            // z asystą… — progresja mówi, czym jest liczba w kolumnie powtórzeń.
            progresja: s.cwiczenie!.progresja,
            // Ręczny ciężar przeniesiony z wcześniejszego tygodnia — telefon
            // dopisuje „jak w T1", żeby było wiadomo, skąd ta liczba.
            ciezarZTygodnia: s.ciezarZrodlo && kolejnosc(s.ciezarZrodlo.tydzien) < kolejnosc(t.tydzien)
              ? numerTygodniaNaEkranie(zapisany.plan, s.ciezarZrodlo.tydzien) : null,
            // Próba maksymalna: jedno powtórzenie na RPE 10. Ciężar w planie to
            // obecne 1RM — punkt odniesienia, nie polecenie; wynik wpisuje klient.
            maks: t.rodzaj === "maksy",
            // Seria, z której policzono 1RM — tylko w tym treningu, w którym
            // to się stało. Klient widzi wtedy, skąd wziął się jego ciężar.
            kalibracja: kalibracjaW(s.cwiczenie!.id, s.positionId, t.tydzien),
            ostatnio: ostatnio(s.cwiczenie!.id, s.positionId, t.tydzien),
            rampa: rampaDla(s, t),
          })),
      })),
  }));

  /*
   * Ćwiczenia do zmierzenia — klient podaje ciężar i powtórzenia, z nich
   * wychodzi 1RM.
   *
   * Na liście zostają **wszystkie** ćwiczenia planu, także te, przy których
   * seria maksymalna nic nie policzy (masa ciała, czas, dystans, ciężar
   * ustawiany wprost). Wyrzucenie ich byłoby wygodniejsze w kodzie i gorsze
   * na ekranie: klient widzi w planie ćwiczenie, nie widzi go na liście
   * pomiarów i nie wie, czy o nim zapomniano. Zamiast pól dostaje jedno
   * zdanie, dlaczego nie ma czego mierzyć.
   */
  const doZmierzenia = [...new Set(zapisany.plan.sloty
    .filter((s) => s.cwiczenieId).map((s) => s.cwiczenieId!))]
    .map((id) => {
      const slot = wynik.tygodnie[0]!.sloty.find((s) => s.cwiczenie?.id === id);
      const seria = zapisany.plan.serieMaksymalne.find((s) => s.cwiczenieId === id);
      const progresja = slot?.cwiczenie?.progresja ?? null;
      return {
        cwiczenieId: id,
        nazwa: slot?.cwiczenie?.nazwa ?? id,
        film: slot?.cwiczenie?.film ?? null,
        karta: slot?.cwiczenie ? kartaDlaKlienta(slot.cwiczenie) : null,
        // Wpis z kalibracji to `1RM × 1` — prawda dla silnika, ale w polach
        // serii maksymalnej wyglądałby jak seria, której klient nie zrobił.
        // Pola zostają puste, a skąd jest 1RM, mówi `kalibracja`.
        ciezar: seria?.kalibracja ? null : seria?.ciezar ?? null,
        powtorzenia: seria?.kalibracja ? null : seria?.powtorzenia ?? null,
        kalibracja: seria?.kalibracja
          ? { ciezar: seria.kalibracja.ciezar, powtorzenia: seria.kalibracja.powtorzenia,
              rpe: seria.kalibracja.rpe }
          : null,
        // 1RM z treningu, które wpisana seria zastąpiła — klient widzi, że
        // usunięcie serii je przywróci, i ile wynosiło.
        zastapionaKalibracja: seria?.zastapionaKalibracja
          ? { oneRM: oblicz1RM(seria.zastapionaKalibracja.ciezar, seria.zastapionaKalibracja.powtorzenia),
              ciezar: seria.zastapionaKalibracja.kalibracja.ciezar,
              powtorzenia: seria.zastapionaKalibracja.kalibracja.powtorzenia,
              rpe: seria.zastapionaKalibracja.kalibracja.rpe }
          : null,
        // Obecne 1RM, nie z T1 — po zmianie serią w środku cyklu (17.10.2026)
        // T1 zostaje przy starym.
        oneRM: rozwiaz1RM(id, zapisany.plan.serieMaksymalne) || slot?.oneRM || null,
        // Dwubój: seria maksymalna to najcięższe czyste powtórzenie, nie seria
        // do odmowy (16.10.2026) — telefon mówi to przy polach.
        dwuboj: DWUBOJ.has(id),
        bezSerii: slot?.cwiczenie && zGuma(slot.cwiczenie) ? POWOD_GUMY
          : progresja ? dlaczegoBezSeriiMaksymalnej(progresja) : null,
      };
    });

  return {
    // Klient musi wiedzieć, którego cyklu dotyczy to, co widzi — inaczej ocena
    // wysłana po zmianie planu nie ma jak trafić tam, gdzie należy.
    planId: zapisany.id,
    // Znacznik „↺ Resetuj plan”: telefon porzuca postęp treningu sprzed niego.
    resetOd: zapisany.resetOd ?? null,
    // Nagrania od klienta — włącznik w profilu klienta (29.11.2026) i limity.
    nagrania: magazyn.wczytajKlienta(zapisany.trenerId, zapisany.klientId)?.nagrania
      ? { maksS: odKlienta.NAGRANIE_MAKS_S, maksMB: odKlienta.LIMITY_NAGRAN.plikMB } : null,
    // Cykl zakończony w konsoli albo przez klienta: telefon pokazuje zamiast
    // planu „Ten cykl jest już zakończony…” (02.01.2027). Plan i tak jedzie —
    // dla zaległych zapisów i odpowiedzi trenera na nagrania.
    zakonczony: zapisany.status === "zakończony",
    zakonczonyPrzez: zapisany.status !== "zakończony" ? null : zapisany.zakonczonyPrzezKlienta ? "klient" : "trener",
    klient: zapisany.klient,
    wersja: zapisany.wersja,
    dataStartu: zapisany.dataStartu,
    tygodnie,
    doZmierzenia,
    // %1RM przy RPE 10 dla 1–15 powtórzeń, z tabeli silnika. Telefon liczy
    // z tego podgląd 1RM, zanim klient zapisze serię maksymalną — także bez
    // zasięgu. Zapisane 1RM i tak liczy serwer.
    procent1RM: Object.fromEntries(Array.from({ length: POWT_MAX }, (_, i) =>
      [i + 1, procent1RM(i + 1, 10)])),
    // Cała tabela RPE (powtórzenia × RPE → %1RM). Gdy klient zrobi inną
    // liczbę powtórzeń niż w planie, telefon proponuje następną serię na
    // powtórzenia z planu z ciężarem o tym samym wysiłku (04.10.2026).
    tabelaRPE: TABELA_RPE,
    // To samo przy planie powyżej 15 powtórzeń — razem z przedłużeniem do 20
    // (02.01.2027). Osobno: przy planie do 15 telefon liczy jak dotąd.
    tabelaRPEPlanu: TABELA_RPE_PLANU,
    moduly: moduly(zapisany),
    postep: postepKlienta(zapisany, wynik),
  };
}

/**
 * Język klienta, gdy aktywnego planu nie ma (trener szykuje kolejny cykl):
 * jak w jego najnowszym planie — komunikat „trener przygotowuje plan”
 * po angielsku dla klienta, który ma plan po angielsku.
 */
export function jezykKlienta(osoba: { trenerId: number; id: string }): { jezyk?: "en" } {
  return magazyn.planyKlienta(osoba.trenerId, osoba.id).at(-1)?.jezyk === "en" ? { jezyk: "en" } : {};
}
