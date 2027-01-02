/**
 * Eksport planu do arkusza w formacie 5.18.
 *
 * Klient dostaje dokładnie taki plik, jaki dostawał zawsze — z żywymi formułami,
 * walidacjami i zakładkami ODDECH/BIEG. Zmienia się tylko to, że plan powstał
 * w konsoli, a nie przez ręczne wypełnianie szablonu.
 *
 * Wypełniamy wyłącznie komórki wejściowe trenera. Formuły zostają nietknięte —
 * arkusz przelicza się sam po otwarciu.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { katalog } from "../silnik/src/katalog.ts";
import { przeliczPlan, numerTygodniaNaEkranie, TYGODNIE, type Plan, type TopSet } from "../silnik/src/plan.ts";
import { bojGlownySlotu, pozycjaBoju } from "../silnik/src/szablon-boju.ts";
import { POWT_MAX } from "../silnik/src/rpe.ts";
import { jestHipertrofia } from "../silnik/src/typy.ts";
import type { ZapisanyPlan } from "./magazyn.ts";
import { SCIEZKA_BAZY } from "./baza/sciezka.ts";
import { bladBezWyjasnienia, bladSrodowiskaPythona, pierwszaLiniaBledu }
  from "./blad-pythona.ts";
import { uruchomPythona } from "./python.ts";

const KATALOG = dirname(fileURLToPath(import.meta.url));
const SZABLON = join(KATALOG, "..", "arkusz", "MasterTemplate-5-18.xlsx");

/**
 * Awaria, za którą odpowiada środowisko, nie serwer.
 *
 * Rozróżnienie ma skutek: kod 500 znaczy „spróbuj za chwilę", a brakującego
 * Pythona żadne czekanie nie doinstaluje. Trener klikałby „Eksportuj" w kółko.
 */
export class BladEksportu extends Error {}

/** `D3-S07` → `{ dzien: 3, pozycja: 7 }` */
function rozbijPositionId(positionId: string): { dzien: number; pozycja: number } {
  const m = positionId.match(/^D(\d+)-S(\d+)$/);
  if (!m) throw new Error(`Nieznany position_id: ${positionId}`);
  return { dzien: Number(m[1]), pozycja: Number(m[2]) };
}

function bezpiecznaNazwa(tekst: string): string {
  return tekst.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "plan";
}

/**
 * Nagłówek pobrania pliku (18.10.2026). Polskie litery idą w `filename*`
 * (UTF-8); `filename` to zapas bez ogonków dla przeglądarek, które `*`
 * nie znają. Nazwa przeszła już przez `bezpiecznaNazwa`, więc cudzysłowu
 * ani średnika w niej nie ma.
 */
export function naglowekZalacznika(nazwa: string): string {
  const bezOgonkow = nazwa.replace(/ł/g, "l").replace(/Ł/g, "L")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${bezOgonkow}"; filename*=UTF-8''${encodeURIComponent(nazwa)}`;
}

/**
 * Co dokładnie wpisujemy do arkusza.
 *
 * Wydzielone z `eksportujDoArkusza`, żeby dało się to sprawdzić testem bez
 * Pythona i bez LibreOffice — a jest co sprawdzać: to tutaj rozstrzyga się,
 * czy klient dostanie te same liczby, które trener widział na ekranie.
 */
/**
 * Jeden TOP SET na dzień dla arkusza: pierwszy włączony w kolejności tabeli,
 * a bez włączonego — wpis dnia taki, jaki jest (wyłączony).
 */
function topSetyDoArkusza(plan: Plan): TopSet[] {
  const kolejnosc = new Map(plan.sloty.map((s, i) => [s.positionId, i]));
  const dni = [...new Set((plan.topSety ?? []).map((t) => t.dzien))].sort((a, b) => a - b);
  return dni.map((dzien) => {
    const wDniu = (plan.topSety ?? []).filter((t) => t.dzien === dzien);
    const wlaczone = wDniu.filter((t) => t.wlaczony)
      .sort((a, b) => (kolejnosc.get(a.slotPositionId) ?? 999) - (kolejnosc.get(b.slotPositionId) ?? 999));
    return wlaczone[0] ?? wDniu[0]!;
  });
}

export function daneDoArkusza(zapisany: ZapisanyPlan) {
  const { plan } = zapisany;

  /**
   * Do arkusza wpisujemy wartości **policzone**, a nie surowe pola planu.
   *
   * Powód wyszedł przy pełnym kółku konsola → arkusz → konsola: slot, w którym
   * trener nie ruszył serii ani RPE, wychodził z konsoli jako „nie ustawione".
   * Wypełniacz pomijał puste pola, więc w arkuszu zostawały wartości szablonu
   * (6 serii, RPE 6,5 dla boju głównego w T1), a silnik liczył swoje domyślne
   * (1 seria, RPE 8). Klient dostawał inne liczby niż te, które trener widział
   * na ekranie — a cała umowa tej aplikacji brzmi „klient nie zauważa zmiany".
   */
  const wynik = przeliczPlan(plan);
  // Arkusz 5.18 zna dwie części planu. Przy hipertrofii jego automat
  // powtórzeń akcesoriów liczyłby 8/10 albo 6/8 zamiast zakresów
  // hipertroficznych — więc wpisujemy powtórzenia wprost, tak jak przy boju.
  const bezAutomatuArkusza = jestHipertrofia(plan.czescPlanu);
  const policzony = (positionId: string, tydzien: number) =>
    wynik.tygodnie[tydzien - 1]?.sloty.find((s) => s.positionId === positionId);

  const sloty = plan.sloty.map((slot) => {
    const { dzien, pozycja } = rozbijPositionId(slot.positionId);
    const cwiczenie = slot.cwiczenieId ? katalog.poId(slot.cwiczenieId) : null;
    // Z `coeff`, nie z samej pozycji. Bez niego `jestBojemGlownym` zwraca zawsze
    // fałsz, więc bój główny wychodził do arkusza bez powtórzeń i arkusz liczył
    // mu je automatem akcesorium — czyli inaczej, niż pokazuje konsola.
    //
    // Do 26.09 szła tu funkcja z importu arkusza, która patrzy tylko na literę
    // A i `coeff` po cichu pomijała — więc powyższy komentarz nie był prawdą.
    // Teraz ta sama reguła co w silniku, razem z decyzją trenera („G").
    const bojGlowny = bojGlownySlotu(slot, cwiczenie);
    // 1RM zmienione serią w środku cyklu (17.10.2026): arkusz ma jedno 1RM
    // na ćwiczenie, a tygodnie sprzed zmiany liczą się ze starego. Liczby wprost.
    const zmiana1RM = (id: string | undefined) =>
      !!id && plan.serieMaksymalne.some((s) => s.cwiczenieId === id && s.wczesniej?.length);

    const tygodnie: Record<string, unknown> = {};
    for (const t of TYGODNIE) {
      if (!cwiczenie) continue;
      const p = slot.tygodnie?.[t] ?? {};
      const obliczony = policzony(slot.positionId, t);
      tygodnie[`T${t}`] = {
        serie: obliczony?.serie ?? p.serie ?? null,
        rpe: obliczony?.rpe ?? p.rpe ?? null,
        // Bój główny zawsze ma powtórzenia wpisane wprost; akcesorium tylko
        // wtedy, gdy trener świadomie nadpisał automat — inaczej nadpisalibyśmy
        // formułę, która w arkuszu liczy je sama.
        // Pauzowane (02.10.2026) też — arkusz nie zna ich progresji i policzyłby
        // im powtórzenia automatem akcesorium (8 zamiast 3).
        // Masa ciała (10.10.2026) też: w aplikacji powtórzenia rosną T1–T6
        // bez restartu w T4, a formuła arkusza zaczęłaby blok od nowa.
        // Dwubój (16.10.2026) też — jego tabela jest tylko w aplikacji.
        // Arkusz w pozycji A liczy bój i czeka na wpisane powtórzenia — także
        // gdy aplikacja liczy tam akcesorium (16.10.2026: push press na A1).
        // Przesunięcie powtórzeń („±”, 19.10.2026) też — formuła arkusza
        // liczy automat bez niego.
        powtorzenia_reczne: bojGlowny || bezAutomatuArkusza || obliczony?.pauza || obliczony?.dwuboj
          || pozycjaBoju(slot.lp)
          || cwiczenie.progresja === "masa ciała"
          || Boolean(slot.przesunieciePowtorzen)
          // Naprzemienne (02.01.2027): arkusz nie zaokrągla do parzystych i dokłada po 1, nie po 1 na stronę.
          || Boolean(obliczony?.cwiczenie?.naprzemienne)
          // Widełki (26.12.2026): arkusz ich nie zna — środek zakresu i ciężar wprost.
          || Boolean(obliczony?.widelki)
          ? (obliczony?.powtorzenia ?? p.powtorzenia ?? null)
          : (p.powtorzenia ?? null),
        // Odczucia klienta jadą razem z planem. Bez nich arkusz startowałby
        // od mnożnika 1 i od T2 pokazywał inne ciężary niż konsola.
        feedback: p.feedback ?? null,
        // Ciężar wpisany ręcznie zastępuje w arkuszu formułę — dokładnie tak,
        // jak robił to trener, wpisując liczbę do komórki. Bez tego klient
        // zobaczyłby w arkuszu ciężar policzony, a w konsoli stoi inny.
        // Przy „ręcznym ustawieniu" także ciężar przeniesiony z wcześniejszego
        // tygodnia albo wybrany przez klienta — plik ma pokazać to, co konsola.
        // Pauzowane (02.10.2026): arkusz liczyłby im ciężar jak akcesorium
        // (trzymany z bloku), konsola — z RPE co tydzień. Mały ciężar po
        // ocenie (5 → 4 kg) arkusz zaokrągliłby z powrotem. Liczba wprost.
        // Dwubój (16.10.2026): ciężar z % 1RM — arkusz zna tylko RPE, więc
        // liczba wprost (RPE w arkuszu to wtedy odpowiednik dla stresu).
        // Arkusz rozstrzyga o boju pozycją (A), aplikacja ćwiczeniem
        // (16.10.2026). Gdy się rozjeżdżają — bój poza A, akcesorium w A —
        // arkusz policzyłby ciężar inaczej. Liczba wprost.
        ciezar_reczny: p.ciezarOverride
          // Tryb ciężaru przy jednym ćwiczeniu („R”, „↗” — 17.10.2026): arkusz zna
          // tylko tryb całego planu i trzymałby ciężar z bloku. Liczba wprost.
          // Widoczny postęp (18.10.2026): skok w górę, którego arkusz nie robi — też wprost.
          ?? ((obliczony?.ciezarZrodlo || obliczony?.pauza || obliczony?.zmianaPoOcenie || obliczony?.dwuboj
            || obliczony?.widocznyPostep
            // Widełki, a po ich wyłączeniu w środku cyklu też reszta tygodni: arkusz
            // trzymałby ciężar z bloku i dołożył ±5 % z ocen, których konsola już nie liczy.
            || slot.widelki
            // Powyżej 15 powtórzeń tabela arkusza nie ma wiersza (02.01.2027).
            || (obliczony?.powtorzenia ?? 0) > POWT_MAX
            || bojGlowny !== pozycjaBoju(slot.lp) || zmiana1RM(obliczony?.cwiczenie?.id)
            || (!bojGlowny && slot.trybCiezaru !== undefined && slot.trybCiezaru !== plan.trybAkcesoriow))
            && typeof obliczony.ciezar === "number" ? obliczony.ciezar : null),
        // Podmiana ćwiczenia w środku cyklu — w arkuszu wyraża się po prostu
        // inną nazwą w kolumnie ĆWICZENIE tego tygodnia. Bez tego arkusz
        // klienta pokazywałby ćwiczenie i ciężar sprzed podmiany.
        cwiczenie_podmienione: p.cwiczenieIdOverride
          && p.cwiczenieIdOverride !== slot.cwiczenieId
          ? (katalog.poId(p.cwiczenieIdOverride)?.nazwa ?? null)
          : null,
        // 1RM podmienionego ćwiczenia (kolumna AA) — arkusz nie sięga po jego
        // serię maksymalną, tylko po tę liczbę.
        one_rm_reczny: p.oneRMReczny ?? null,
      };
    }

    return {
      position_id: slot.positionId,
      dzien,
      pozycja,
      lp: slot.lp,
      nazwa: cwiczenie?.nazwa ?? null,
      kategoria_szkieletu: slot.kategoriaSzkieletu ?? null,
      tygodnie,
    };
  });

  // Seria maksymalna trafia do wiersza START odpowiadającego slotowi ćwiczenia.
  const pierwszySlotDla = new Map<string, string>();
  for (const slot of plan.sloty) {
    if (slot.cwiczenieId && !pierwszySlotDla.has(slot.cwiczenieId)) {
      pierwszySlotDla.set(slot.cwiczenieId, slot.positionId);
    }
  }
  const serieMaksymalne = plan.serieMaksymalne
    .map((s) => {
      const positionId = pierwszySlotDla.get(s.cwiczenieId);
      if (!positionId) return null;
      const { dzien, pozycja } = rozbijPositionId(positionId);
      return { dzien, pozycja, ciezar: s.ciezar, powtorzenia: s.powtorzenia };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  /*
   * Deload i maksy — osobne zakładki z liczbami policzonymi w konsoli.
   *
   * Szablon 5.18 zna sześć tygodni i ich formuły wzajemnie się do siebie
   * odwołują (T2/T3 z T1, T5/T6 z T4). Kopia zakładki T6 niosłaby formuły T6,
   * czyli policzyłaby T6, a nie deload. Uczciwiej jest wpisać gotowe wartości
   * i napisać nad tabelą, że formuł tu nie ma.
   */
  const tygodnieDodatkowe = wynik.tygodnieDodatkowe.map((t) => ({
    nazwa: `T${numerTygodniaNaEkranie(plan, t.tydzien)} ${t.rodzaj === "deload" ? "deload" : "maksy"}`,
    rodzaj: t.rodzaj,
    wiersze: t.sloty.filter((s) => s.cwiczenie).map((s) => ({
      dzien: s.dzien,
      lp: s.lp,
      cwiczenie: s.cwiczenie!.nazwa,
      serie: s.serie,
      powtorzenia: s.powtorzenia,
      rpe: s.rpe,
      ciezar: s.ciezar,
    })),
  }));

  /*
   * Ćwiczenia planu z kompletem pól BAZY — wypełniacz dopisze do zakładki
   * BAZA te, których szablon nie zna (biblioteki filmów, ćwiczenia dodane
   * przez trenera poza arkuszem 5.17). Formuły T1–T6 szukają po nazwie
   * kategorii, coeff i progresji; bez wiersza w BAZIE ciężar byłby pusty.
   */
  const uzyte = new Set<string>();
  for (const slot of plan.sloty) {
    if (slot.cwiczenieId) uzyte.add(slot.cwiczenieId);
    for (const t of Object.values(slot.tygodnie ?? {})) if (t?.cwiczenieIdOverride) uzyte.add(t.cwiczenieIdOverride);
  }
  const cwiczeniaBazy = [...uzyte].map((id) => katalog.poId(id)).filter((c) => c !== undefined).map((c) => ({
    nazwa: c.nazwa, kategoria: c.kategoria, part: c.part, coeff: c.coeff, skok_kg: c.skokKg,
    progresja: c.progresja, film: c.film ?? null, id: c.id, uwagi: c.uwagi ?? null,
  }));

  return {
    cwiczenia_bazy: cwiczeniaBazy,
    tygodnie_dodatkowe: tygodnieDodatkowe,
    ustawienia: {
      tryb_akcesoriow: plan.trybAkcesoriow,
      czesc_planu: plan.czescPlanu,
    },
    data_startu: zapisany.dataStartu,
    sloty,
    serie_maksymalne: serieMaksymalne,
    /*
     * TOP SETY — RPE osobno na każdy tydzień.
     *
     * Przełącznik jest w arkuszu jeden na cykl (stoi w T1, reszta go lustrzy),
     * ale RPE ma każdy tydzień własne i to tam siedzi rampa 6 → 6,5 → 7 →
     * 7,5 → 8. Wcześniej wypełniacz pisał RPE tylko do T1, więc sześć tygodni
     * dostawało jedną liczbę — plik pokazywał klientowi co innego niż konsola.
     *
     * `null` **czyści** komórkę i to jest jego sens: pusty RPE znaczy
     * w poprawionym arkuszu „w tym tygodniu TOP SETU nie ma", czyli dokładnie
     * to, co silnik mówi o T1.
     */
    // Arkusz ma jeden wiersz TOP SETU na dzień, a konsola od 27.09.2026
    // pozwala na kilka. Do arkusza idzie pierwszy w kolejności tabeli —
    // pozostałych plik nie ma gdzie zapisać (klient i tak ćwiczy z aplikacji).
    top_sety: topSetyDoArkusza(plan).map((t) => ({
      dzien: t.dzien,
      wlaczony: t.wlaczony,
      rpe_tygodni: Object.fromEntries(TYGODNIE.map((w) => [
        `T${w}`,
        wynik.tygodnie[w - 1]?.topSety.find((x) => x.positionId === t.slotPositionId)?.rpe ?? null,
      ])),
    })),
  };
}

/**
 * Gotowy arkusz: nazwa dla przeglądarki i treść.
 *
 * Na dysku nic po nim nie zostaje (25.12.2026): dotąd każdy eksport odkładał
 * plik z imieniem klienta w nazwie, który przeżywał nawet usunięcie klienta.
 * W trakcie pracy plik nazywa się `plan.xlsx`, więc imienia nie ma też w logu,
 * gdy Python padnie i wypisze ścieżkę.
 */
export async function eksportujDoArkusza(zapisany: ZapisanyPlan): Promise<{ nazwa: string; tresc: Buffer }> {
  const wypelnienie = daneDoArkusza(zapisany);
  const nazwa = `${bezpiecznaNazwa(zapisany.klient)} ${zapisany.wersja}.0.xlsx`;

  const tymczasowy = mkdtempSync(join(tmpdir(), "eksport-"));
  const plikDanych = join(tymczasowy, "wypelnienie.json");
  const cel = join(tymczasowy, "plan.xlsx");
  try {
    writeFileSync(plikDanych, JSON.stringify(wypelnienie), "utf-8");
    try {
      await uruchomPythona([join(KATALOG, "narzedzia", "wypelnij-arkusz.py"), SZABLON, plikDanych, cel]);
    } catch (blad) {
      // Pełny ślad zostaje w logu serwera; do trenera idzie jedno zdanie.
      console.error(blad);
      const powod = pierwszaLiniaBledu(blad);
      throw new BladEksportu(bladSrodowiskaPythona(blad)
        ?? (powod === "nieznany błąd"
          ? bladBezWyjasnienia()
          : `Nie udało się zapisać arkusza: ${powod}`));
    }
    return { nazwa, tresc: readFileSync(cel) };
  } finally {
    rmSync(tymczasowy, { recursive: true, force: true });
  }
}

/**
 * Arkusze z dawnych eksportów (`dane/eksport/`, do 25.12.2026) — przy usuwaniu
 * klienta znikają i one. Zwraca, ile usunięto.
 */
export function usunDawneArkusze(klient: string): number {
  const katalog = join(dirname(SCIEZKA_BAZY), "eksport");
  if (!existsSync(katalog)) return 0;
  const poczatek = `${bezpiecznaNazwa(klient)} `;
  const jego = readdirSync(katalog)
    .filter((f) => f.startsWith(poczatek) && /^\d+\.0\.xlsx$/.test(f.slice(poczatek.length)));
  for (const f of jego) rmSync(join(katalog, f), { force: true });
  return jego.length;
}
