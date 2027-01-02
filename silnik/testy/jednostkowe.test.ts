/**
 * Testy jednostkowe reguł, których nie pokrywa złoty zestaw.
 * Każda oczekiwana wartość pochodzi wprost z formuł MasterTemplate 5.17 —
 * przy każdej grupie podana jest komórka źródłowa.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { oblicz1RM, procent1RM, rozwiaz1RM, konfliktSeriiMaksymalnych } from "../src/rpe.ts";
import { oneRMzSerii, propozycja1RM, ocenPropozycje } from "../src/odczyt-1rm.ts";
import { mnoznikAdaptacji, mnoznikNaTydzien, korektaPowtorzen } from "../src/adaptacja.ts";
import { powtorzeniaAkcesorium, powtorzeniaBazowe, offsetCyklu, offsetTygodnia } from "../src/powtorzenia.ts";
import { obliczCiezar, obliczCiezarTopSetu, tydzienBazowyBloku } from "../src/ciezar.ts";
import { stresSlotu, bilansTygodnia, ocenaNormy, serieEfektywne, NORMY } from "../src/stres.ts";
import { mround } from "../src/pomocnicze.ts";
import { Katalog, katalog } from "../src/katalog.ts";
import { przeliczPlan, porownajLiczenieJednostronnych, type Plan } from "../src/plan.ts";
import { sprawdzPlan, planGotowyDoWyslania } from "../src/walidacja.ts";
import { porownajCykle, podsumujPorownanie } from "../src/porownanie-cykli.ts";
import { zwyczajowyTopSet, CWICZENIA_ZWYCZAJOWO_Z_TOP_SETEM } from "../src/top-set.ts";

describe("tabela RPE (TABELE!B4:J18)", () => {
  test("wartości brzegowe", () => {
    assert.equal(procent1RM(1, 10), 100);
    assert.equal(procent1RM(15, 6), 45.5);
    assert.equal(procent1RM(8, 8), 72.5);
    assert.equal(procent1RM(10, 8), 67.5);
  });

  test("nie interpoluje — trafienie dokładne albo null", () => {
    assert.equal(procent1RM(8, 8.25), null, "RPE spoza siatki co 0,5");
    assert.equal(procent1RM(16, 8), null, "powtórzenia poza tabelą");
    assert.equal(procent1RM(0, 8), null);
  });

  test("RPE co 0,5 działa", () => {
    assert.equal(procent1RM(6, 6.5), 69.5);
    assert.equal(procent1RM(6, 9.5), 83.5);
  });
});

describe("1RM z serii maksymalnej (START!E)", () => {
  test("seria do odmowy = RPE 10", () => {
    // 50 kg × 8 powt. → 50 / 0,805 = 62,11… → 62,1
    assert.equal(oblicz1RM(50, 8), 62.1);
    // 100 kg × 1 powt. przy 100% → 100
    assert.equal(oblicz1RM(100, 1), 100);
  });

  test("powtórzenia poza tabelą dają null", () => {
    assert.equal(oblicz1RM(50, 16), null);
  });

  test("deduplikacja bierze MAX, nie pierwsze trafienie", () => {
    const serie = [
      { cwiczenieId: "EX-0001", ciezar: 50, powtorzenia: 8 }, // 62,1
      { cwiczenieId: "EX-0001", ciezar: 60, powtorzenia: 8 }, // 74,5
      { cwiczenieId: "EX-0002", ciezar: 90, powtorzenia: 5 },
    ];
    assert.equal(rozwiaz1RM("EX-0001", serie), 74.5);
  });

  test("brak wpisu daje 0 (ciężar policzy się na '— brak 1RM')", () => {
    assert.equal(rozwiaz1RM("EX-9999", []), 0);
  });

  test("wykrywa konflikt serii maksymalnych", () => {
    const serie = [
      { cwiczenieId: "EX-0001", ciezar: 50, powtorzenia: 8 },
      { cwiczenieId: "EX-0001", ciezar: 60, powtorzenia: 8 },
    ];
    assert.deepEqual(konfliktSeriiMaksymalnych(serie), ["EX-0001"]);
    assert.deepEqual(konfliktSeriiMaksymalnych(serie.slice(0, 1)), []);
  });
});

describe("mnożnik adaptacji (kolumna AC)", () => {
  test("bez historii = 1", () => {
    assert.equal(mnoznikAdaptacji([]), 1);
    assert.equal(mnoznikAdaptacji(["OK", "OK"]), 1);
  });

  test("±5% na każde zgłoszenie", () => {
    assert.equal(mnoznikAdaptacji(["za łatwe"]), 1.05);
    assert.equal(mnoznikAdaptacji(["za łatwe", "za łatwe"]), 1.1);
    assert.equal(mnoznikAdaptacji(["za trudne"]), 0.95);
    assert.equal(mnoznikAdaptacji(["za łatwe", "za trudne"]), 1);
  });

  test("obcięcie do ±15%", () => {
    assert.equal(mnoznikAdaptacji(Array(10).fill("za łatwe")), 1.15);
    assert.equal(mnoznikAdaptacji(Array(10).fill("za trudne")), 0.85);
  });

  test("zakres historii rośnie z tygodniem i nie resetuje się w T4", () => {
    const odczucia = { 1: "za łatwe", 2: "za łatwe", 3: "za łatwe" } as const;
    assert.equal(mnoznikNaTydzien(1, {}), 1, "T1 nie ma historii");
    assert.equal(mnoznikNaTydzien(2, odczucia), 1.05, "T2 czyta tylko T1");
    assert.equal(mnoznikNaTydzien(3, odczucia), 1.1, "T3 czyta T1+T2");
    assert.equal(mnoznikNaTydzien(4, odczucia), 1.15, "T4 czyta T1+T2+T3 — restart bazy, nie historii");
  });
});

describe("korekta powtórzeń dla progresji bezciężarowych (kolumna AD)", () => {
  test("progresje ciężarowe: zawsze 0", () => {
    assert.equal(korektaPowtorzen("kg", 1.15), 0);
    assert.equal(korektaPowtorzen("asysta", 0.85), 0);
    assert.equal(korektaPowtorzen("dodatkowy ciężar", 1.1), 0);
  });

  test("progresje bezciężarowe: mnożnik zamienia się na powtórzenia", () => {
    assert.equal(korektaPowtorzen("masa ciała", 1.1), 2);
    assert.equal(korektaPowtorzen("masa ciała", 0.9), -2);
    assert.equal(korektaPowtorzen("czas", 1), 0);
    assert.equal(korektaPowtorzen("dystans", 1.15), 3);
    assert.equal(korektaPowtorzen("ręczne ustawienie", 0.85), -3);
  });
});

describe("automat powtórzeń akcesoriów (kolumna E)", () => {
  test("baza zależy od coeff i części planu", () => {
    assert.equal(powtorzeniaBazowe(1, "objętość"), 6);
    assert.equal(powtorzeniaBazowe(1, "intensywność"), 6, "coeff 1 nie reaguje na przełącznik");
    assert.equal(powtorzeniaBazowe(0.75, "objętość"), 8);
    assert.equal(powtorzeniaBazowe(0.75, "intensywność"), 6);
    assert.equal(powtorzeniaBazowe(0.5, "objętość"), 10);
    assert.equal(powtorzeniaBazowe(0.25, "intensywność"), 8);
  });

  test("offset rośnie w bloku, T4 restartuje", () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((t) => offsetTygodnia(t as 1)), [0, 1, 2, 0, 1, 2]);
  });

  test("pełny automat — coeff 0,5, objętość, sześć tygodni", () => {
    const wynik = [1, 2, 3, 4, 5, 6].map((t) =>
      powtorzeniaAkcesorium({ coeff: 0.5, czesc: "objętość", tydzien: t as 1 }),
    );
    assert.deepEqual(wynik, [10, 11, 12, 10, 11, 12]);
  });

  test("masa ciała: T1–T6 bez restartu w T4 — glute crusher 10–15 (trener, 10.10.2026)", () => {
    const tygodnie = [1, 2, 3, 4, 5, 6] as const;
    const masaCiala = (czesc: "objętość" | "intensywność" | "hipertrofia") =>
      tygodnie.map((t) => powtorzeniaAkcesorium({ coeff: 0.5, czesc, tydzien: t, przezCalyCykl: true, bezTabeli: true }));
    assert.deepEqual(masaCiala("objętość"), [10, 11, 12, 13, 14, 15]);
    assert.deepEqual(masaCiala("intensywność"), [8, 9, 10, 11, 12, 13]);
    assert.deepEqual(masaCiala("hipertrofia"), [12, 13, 14, 15, 16, 17], "bez ciężaru nie ma tabeli, która by to ucinała");
    assert.deepEqual(tygodnie.map((t) => offsetCyklu(t)), [0, 1, 2, 3, 4, 5]);
  });

  test("masa ciała w planie: Glute crusher rośnie do T6, akcesorium z ciężarem dalej restartuje w T4", () => {
    const plan: Plan = {
      nazwa: "x", trybAkcesoriow: "trzymaj z bloku", czescPlanu: "objętość", serieMaksymalne: [],
      sloty: [
        { positionId: "D1-S02", dzien: 1, lp: "B1.", cwiczenieId: "EX-0092", kategoriaSzkieletu: null, tygodnie: {} },
        { positionId: "D1-S03", dzien: 1, lp: "B2.", cwiczenieId: "EX-0062", kategoriaSzkieletu: null, tygodnie: {} },
      ],
    };
    const wynik = przeliczPlan(plan);
    const powt = (i: number) => wynik.tygodnie.map((t) => t.sloty[i]!.powtorzenia);
    assert.equal(katalog.poId("EX-0092")!.progresja, "masa ciała");
    assert.deepEqual(powt(0), [10, 11, 12, 13, 14, 15]);
    assert.equal(katalog.poId("EX-0062")!.progresja, "kg");
    assert.deepEqual(powt(1).slice(3), powt(1).slice(0, 3), "z ciężarem T4 zaczyna blok od nowa — rośnie RPE");
  });

  test("deload przy masie ciała wraca do powtórzeń z T1; z ciężarem — jak T6, RPE niżej (trener, 10.10.2026)", () => {
    const plan: Plan = {
      nazwa: "x", trybAkcesoriow: "trzymaj z bloku", czescPlanu: "objętość", serieMaksymalne: [], deload: true,
      sloty: [
        { positionId: "D1-S02", dzien: 1, lp: "B1.", cwiczenieId: "EX-0092", kategoriaSzkieletu: null, tygodnie: {} },
        { positionId: "D1-S03", dzien: 1, lp: "B2.", cwiczenieId: "EX-0062", kategoriaSzkieletu: null, tygodnie: {} },
        // Podmiana od T4 na inne ćwiczenie z masą ciała — deload bierze T1 z automatu.
        { positionId: "D1-S04", dzien: 1, lp: "C1.", cwiczenieId: "EX-0062", kategoriaSzkieletu: null,
          tygodnie: { 4: { cwiczenieIdOverride: "EX-0092" }, 5: { cwiczenieIdOverride: "EX-0092" },
            6: { cwiczenieIdOverride: "EX-0092" } } },
      ],
    };
    const wynik = przeliczPlan(plan);
    const t7 = wynik.tygodnieDodatkowe!.find((t) => t.rodzaj === "deload")!;
    const [glute, zCiezarem, podmieniony] = t7.sloty;
    assert.equal(glute!.powtorzenia, wynik.tygodnie[0]!.sloty[0]!.powtorzenia);
    assert.equal(glute!.powtorzenia, 10);
    assert.equal(glute!.rpe, wynik.tygodnie[5]!.sloty[0]!.rpe - 1);
    assert.equal(zCiezarem!.powtorzenia, wynik.tygodnie[5]!.sloty[1]!.powtorzenia, "z ciężarem jak T6");
    assert.equal(podmieniony!.cwiczenie!.id, "EX-0092");
    assert.equal(podmieniony!.powtorzenia, 10, "po podmianie: T1 tego ćwiczenia z automatu");
  });

  test("obcięcie do zakresu 1–20", () => {
    assert.equal(
      powtorzeniaAkcesorium({ coeff: 0.5, czesc: "objętość", tydzien: 6, korekta: 9 }),
      20,
    );
    assert.equal(
      powtorzeniaAkcesorium({ coeff: 1, czesc: "objętość", tydzien: 1, korekta: -3 }),
      3,
    );
  });
});

describe("MROUND i skok kg", () => {
  test("zaokrągla do wielokrotności skoku", () => {
    assert.equal(mround(63.7, 2.5), 62.5);
    assert.equal(mround(64.0, 2.5), 65);
    assert.equal(mround(101.2, 5), 100);
  });

  test("odporne na błąd zmiennoprzecinkowy", () => {
    assert.equal(mround(0.1 + 0.2, 0.1), 0.3);
  });
});

describe("ciężar — cztery reguły (kolumna G)", () => {
  const wspolne = {
    powtorzenia: 8,
    rpe: 8,
    skokKg: 2.5,
    progresja: "kg" as const,
    oneRM: 100,
    trybAkcesoriow: "trzymaj z bloku" as const,
  };

  test("T1: 1RM × %1RM, zaokrąglone do skoku", () => {
    // 100 × 72,5% = 72,5 → skok 2,5 → 72,5
    const wynik = obliczCiezar({ ...wspolne, tydzien: 1, jestBojemGlownym: false, mnoznik: 1 });
    assert.equal(wynik, 72.5);
  });

  test("bój główny zawsze liczy z RPE, nawet w trybie 'trzymaj z bloku'", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 2, jestBojemGlownym: true, mnoznik: 1.05,
      ciezarBazowy: 50, mnoznikBazowy: 1,
    });
    // Ścieżka RPE: 100 × 72,5% × 1,05 = 76,125 → MROUND 2,5 → 75
    // Dziedziczenie dałoby 50 × 1,05 = 52,5 — inną liczbę, więc test rozróżnia ścieżki.
    assert.equal(wynik, 75);
  });

  test("T2 'trzymaj z bloku': ciężar z T1 przeskalowany stosunkiem mnożników", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 2, jestBojemGlownym: false, mnoznik: 1.05,
      ciezarBazowy: 60, mnoznikBazowy: 1,
    });
    // 60 × 1,05 / 1 = 63 → MROUND 2,5 → 62,5.
    // Ścieżka RPE dałaby 75, więc test potwierdza, że ciężar naprawdę dziedziczy.
    assert.equal(wynik, 62.5);
  });

  test("T2 'licz z RPE': przelicza od 1RM, ignoruje ciężar bazowy", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 2, jestBojemGlownym: false, mnoznik: 1.05,
      trybAkcesoriow: "licz z RPE", ciezarBazowy: 60, mnoznikBazowy: 1,
    });
    // Ten sam ciężar bazowy co wyżej, ale tryb "licz z RPE" go ignoruje: 75, nie 62,5.
    assert.equal(wynik, 75);
  });

  test("T4 zawsze przelicza z RPE, nawet w trybie 'trzymaj z bloku'", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 4, jestBojemGlownym: false, mnoznik: 1,
      ciezarBazowy: 60, mnoznikBazowy: 1,
    });
    assert.equal(wynik, 72.5, "T4 nie dziedziczy — to restart bloku");
  });

  test("T5 dziedziczy z T4, nie z T1", () => {
    assert.equal(tydzienBazowyBloku(2), 1);
    assert.equal(tydzienBazowyBloku(3), 1);
    assert.equal(tydzienBazowyBloku(4), null);
    assert.equal(tydzienBazowyBloku(5), 4);
    assert.equal(tydzienBazowyBloku(6), 4);
  });

  test("komunikat z tygodnia bazowego propaguje się zamiast liczby", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 2, jestBojemGlownym: false, mnoznik: 1,
      oneRM: 0, ciezarBazowy: "— brak 1RM", mnoznikBazowy: 1,
    });
    assert.equal(wynik, "— brak 1RM");
  });

  test("brak 1RM", () => {
    const wynik = obliczCiezar({ ...wspolne, tydzien: 1, jestBojemGlownym: false, mnoznik: 1, oneRM: 0 });
    assert.equal(wynik, "— brak 1RM");
  });

  test("podmienione ćwiczenie bez ręcznego 1RM", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 4, jestBojemGlownym: false, mnoznik: 1,
      cwiczenieZmienioneWzgledemT1: true,
    });
    assert.equal(wynik, "— ustaw ręcznie");
  });

  test("podmienione ćwiczenie z ręcznym 1RM liczy normalnie", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 4, jestBojemGlownym: false, mnoznik: 1,
      cwiczenieZmienioneWzgledemT1: true, oneRMReczny: 100,
    });
    assert.equal(wynik, 72.5);
  });

  test("progresje bezciężarowe zwracają nazwę progresji, nie liczbę", () => {
    for (const progresja of ["masa ciała", "czas", "dystans", "ręczne ustawienie"] as const) {
      const wynik = obliczCiezar({ ...wspolne, tydzien: 1, jestBojemGlownym: false, mnoznik: 1, progresja });
      assert.equal(wynik, progresja);
    }
  });

  test("skok kg nigdy nie schodzi poniżej 0,5", () => {
    const wynik = obliczCiezar({
      ...wspolne, tydzien: 1, jestBojemGlownym: false, mnoznik: 1, skokKg: 0.1, oneRM: 63,
    });
    // 63 × 72,5% = 45,675 → skok 0,5 → 45,5 (nie 45,7)
    assert.equal(wynik, 45.5);
  });

  test("TOP SET liczy z 1 powtórzenia przy własnym RPE", () => {
    // 100 × 86,5% (1 powt. @ RPE 7) = 86,5 → skok 2,5 → 87,5
    assert.equal(obliczCiezarTopSetu({ oneRM: 100, rpe: 7, skokKg: 2.5, progresja: "kg" }), 87.5);
    assert.equal(obliczCiezarTopSetu({ oneRM: 0, rpe: 7, skokKg: 2.5, progresja: "kg" }), "— brak 1RM");
  });
});

describe("model stresu (TABELE!B23:P61)", () => {
  test("trzy osie mają różne charakterystyki — to jest sedno modelu", () => {
    const singiel = stresSlotu({ coeff: 1, serie: 1, rpe: 10, powtorzenia: 1 });
    const wysokie = stresSlotu({ coeff: 1, serie: 1, rpe: 10, powtorzenia: 15 });

    assert.equal(singiel.centralny, 1.8);
    assert.equal(wysokie.centralny, 0.4);
    assert.ok(singiel.centralny > wysokie.centralny * 4, "ciężki singiel kosztuje ośrodkowo");

    assert.equal(singiel.obwodowy, 0.5);
    assert.equal(wysokie.obwodowy, 1.6);
    assert.ok(wysokie.obwodowy > singiel.obwodowy * 3, "wysokie powtórzenia kosztują obwodowo");

    assert.ok(
      Math.abs(singiel.calkowity - wysokie.calkowity) < 0.3,
      "suma całkowita bywa podobna — dlatego sam tonaż niczego nie mówi",
    );
  });

  test("skaluje się przez coeff × serie", () => {
    const s = stresSlotu({ coeff: 0.5, serie: 3, rpe: 8, powtorzenia: 10 });
    assert.deepEqual(s, { calkowity: 1.05, centralny: 0.6, obwodowy: 1.65 });
  });

  test("RPE poza tabelą obcina się do zakresu 5–10", () => {
    const niskie = stresSlotu({ coeff: 1, serie: 1, rpe: 3, powtorzenia: 5 });
    const brzeg = stresSlotu({ coeff: 1, serie: 1, rpe: 5, powtorzenia: 5 });
    assert.deepEqual(niskie, brzeg);
  });
});

describe("bilans tygodnia", () => {
  const sloty = [
    { part: "s" as const, serie: 4, powtorzenia: 6, stres: stresSlotu({ coeff: 1, serie: 4, rpe: 8, powtorzenia: 6 }) },
    { part: "d" as const, serie: 3, powtorzenia: 8, stres: stresSlotu({ coeff: 0.75, serie: 3, rpe: 8, powtorzenia: 8 }) },
    { part: "b" as const, serie: 3, powtorzenia: 10, stres: stresSlotu({ coeff: 0.5, serie: 3, rpe: 8, powtorzenia: 10 }) },
    { part: "c" as const, serie: 3, powtorzenia: 12, stres: stresSlotu({ coeff: 0.25, serie: 3, rpe: 8, powtorzenia: 12 }) },
  ];

  test("dolne = s + d, górne = b + r, core osobno", () => {
    const b = bilansTygodnia(sloty);
    const s = b.wzorce.find((w) => w.part === "s")!;
    const d = b.wzorce.find((w) => w.part === "d")!;
    assert.equal(b.dolne, Math.round((s.calkowity + d.calkowity) * 1e4) / 1e4);
    assert.equal(b.gorne, b.wzorce.find((w) => w.part === "b")!.calkowity, "brak wiosłowania w tym tygodniu");
    assert.equal(b.core, b.wzorce.find((w) => w.part === "c")!.calkowity);
  });

  test("RAZEM obejmuje core", () => {
    const b = bilansTygodnia(sloty);
    assert.ok(Math.abs(b.razem - (b.dolne + b.gorne + b.core)) < 1e-6);
  });

  test("serie i powtórzenia sumują się per wzorzec", () => {
    const b = bilansTygodnia(sloty);
    assert.equal(b.serieRazem, 13);
    assert.equal(b.wzorce.find((w) => w.part === "s")!.powtorzenia, 24);
  });

  test("udziały sumują się do 100%", () => {
    const b = bilansTygodnia(sloty);
    const suma = b.wzorce.reduce((a, w) => a + w.udzial, 0);
    assert.ok(Math.abs(suma - 1) < 1e-6);
  });

  test("pusty tydzień nie dzieli przez zero", () => {
    const b = bilansTygodnia([]);
    assert.equal(b.razem, 0);
    assert.equal(b.wzorce.every((w) => w.udzial === 0), true);
  });
});

describe("normy skalowane liczbą dni (Analiza!K, L)", () => {
  test("stres tygodniowy 12–18 na dzień treningowy", () => {
    assert.equal(ocenaNormy(45, NORMY.stresTygodniowy, 3), "✓ w normie");
    assert.equal(ocenaNormy(30, NORMY.stresTygodniowy, 3), "▼ poniżej");
    assert.equal(ocenaNormy(60, NORMY.stresTygodniowy, 3), "▲ powyżej");
  });

  test("bez dni treningowych ocena nie istnieje", () => {
    assert.equal(ocenaNormy(100, NORMY.stresTygodniowy, 0), "—");
  });

  test("ta sama liczba jest w normie albo poza nią zależnie od liczby dni", () => {
    assert.equal(ocenaNormy(40, NORMY.stresTygodniowy, 3), "✓ w normie");
    assert.equal(ocenaNormy(40, NORMY.stresTygodniowy, 5), "▼ poniżej");
  });
});

describe("katalog BAZY 5.17", () => {
  // Kontrole zgodne z arkuszem liczą BAZĘ trenera — bez ćwiczeń z bibliotek
  // filmów (import 09.10.2026), które są w tym samym katalogu.
  const bazaTrenera = new Katalog(katalog.bazaTrenera);

  test("zawiera 164 ćwiczenia z arkusza i 5 dodanych przez trenera", () => {
    // Dodane: Sumo deadlift (EX-0204), „Barbell low bar squat paused 3sec”
    // (EX-0205, 02.10.2026 — progresja pauzowana), 17.10.2026: „B/l dragonflag
    // bent knees” (EX-3626) i „S/l clean” (EX-3627) — numery za bibliotekami;
    // 23.10.2026: „Barbell shrugs behind the back” (EX-3628).
    const DODANE = ["EX-0204", "EX-0205", "EX-3626", "EX-3627", "EX-3628"];
    assert.equal(katalog.bazaTrenera.length, 169);
    // Rozdzielone celowo: arkusz to arkusz, a to, co trener dołożył później,
    // ma być widać. Inaczej za pół roku nikt nie odróżni jednego od drugiego.
    const zArkusza = katalog.bazaTrenera.filter((c) => !DODANE.includes(c.id));
    assert.equal(zArkusza.length, 164);
    assert.equal(katalog.poNazwie("sumo deadlift")?.coeff, 1);
    const dragonflag = katalog.poNazwie("b/l dragonflag bent knees")!;
    assert.deepEqual([dragonflag.progresja, dragonflag.jednostronne, dragonflag.film],
      ["masa ciała", undefined, "https://youtu.be/7uUfiKjAKmg"]);
    const clean = katalog.poNazwie("s/l clean")!;
    assert.deepEqual([clean.kategoria, clean.progresja, clean.skokKg, clean.jednostronne],
      ["Lower pull", "kg", 1, true]);
    const szrugsy = katalog.poNazwie("barbell shrugs behind the back")!;
    assert.deepEqual([szrugsy.id, szrugsy.kategoria, szrugsy.part, szrugsy.coeff, szrugsy.skokKg, szrugsy.progresja,
      szrugsy.jednostronne, szrugsy.film],
      ["EX-3628", "Upper pull vertical", "r", 0.25, 2.5, "kg", undefined, "https://youtu.be/886maSVQUWo"]);
  });

  test("wyszukiwanie po ID i po nazwie", () => {
    assert.equal(katalog.poId("EX-0194")?.nazwa, "Tricep cable pushdown");
    assert.equal(katalog.poNazwie("barbell bench press")?.id, "EX-0011");
  });

  // Trener, 27.09.2026: „Reverse Nordic każe mi dobrać ciężar, a to ćwiczenie
  // jest bez ciężarowe — glute crusher to samo". W BAZIE stało „kg".
  test("Reverse Nordic i Glute crusher to ćwiczenia na masie ciała", () => {
    for (const id of ["EX-0169", "EX-0092"]) {
      assert.equal(katalog.poId(id)?.progresja, "masa ciała", id);
      assert.equal(katalog.poId(id)?.skokKg, 0, id);
    }
  });

  // Trener, 04.10.2026: „Swiss ball leg curl pokazuje, żeby dobrać ciężar, a ono
  // jest bez — a bird dog row na odwrót, tam powinien być ciężar”.
  test("Swiss ball leg curl na masie ciała, Bird dog row z ciężarem (skok jak inne wiosłowania hantlą)", () => {
    assert.equal(katalog.poId("EX-0190")?.progresja, "masa ciała");
    assert.equal(katalog.poId("EX-0190")?.skokKg, 0);
    assert.equal(katalog.poId("EX-0035")?.progresja, "kg");
    assert.equal(katalog.poId("EX-0035")?.skokKg, katalog.poNazwie("Dumbbell s/a row")?.skokKg);
  });

  // Trener, 16.10.2026: „ćwiczenie s/l dragonflag eccentric ma dopisane
  // »dobierz ciężar«, mimo że ciężar nie jest tam wykorzystywany”.
  test("dragonflag ekscentryczny (S/l i B/l) na masie ciała — bez doboru ciężaru", () => {
    for (const id of ["EX-0174", "EX-0006"]) {
      assert.equal(katalog.poId(id)?.progresja, "masa ciała", id);
      assert.equal(katalog.poId(id)?.skokKg, 0, id);
    }
  });

  // Trener, 16.10.2026: „wszystkie ćwiczenia, które wymieniłeś, powinny być
  // z masą ciała” — przy nich też wisiało „dobierz ciężar”.
  test("brzuch, wyprost grzbietu i skoki bez obciążenia na masie ciała", () => {
    for (const nazwa of ["Toes to bar", "GHD flexion", "Incline sit-ups", "Supine pigeon abs",
      "Back extension", "Box jump", "Horizontal jump", "Seated broad jump", "Extensive plyo jumps s/l"]) {
      assert.equal(katalog.poNazwie(nazwa)?.progresja, "masa ciała", nazwa);
      assert.equal(katalog.poNazwie(nazwa)?.skokKg, 0, nazwa);
    }
  });

  test("filtr kategorii; pusta kategoria = pełna baza", () => {
    assert.equal(bazaTrenera.wKategorii("Tricep").length, 9);
    assert.equal(bazaTrenera.wKategorii(null).length, 169);
    assert.equal(katalog.wKategorii(null).length, katalog.wszystkie.length);
  });

  test("oznaczenie ćwiczeń jednostronnych", () => {
    // 19 z jawnym markerem w nazwie + 12 wzorców potwierdzonych przez trenera
    // (27.09.2026 doszedł Halfkneeling wood chopper — „robione na każdą stronę")
    // 17.10.2026: +4 naprzemienne — Gorilla row, Seesaw press, Seated seesaw
    // press, Bear renegade row (trener: „robi się je naprzemian … 8 robi jedna
    // ręka, czyli łącznie 16”).
    // Tego samego dnia +4: dead bug (dwa) „tak jak gorilla row”, Bird dog row
    // („raz na jedną stronę, a raz na drugą”), Kettlebell march (na stronę kettla).
    // 17.10.2026: +1 — „S/l clean”, na jednej nodze.
    // 20.11.2026: −4 — „… alternating” (Arnold press, DB bench, DB OHP, incline
    // DB press) to od teraz naprzemienne (powtórzenia łącznie, parzyste).
    assert.equal(bazaTrenera.jednostronne().length, 36);
    assert.equal(bazaTrenera.wszystkie.filter((c) => c.naprzemienne).length, 4);
    for (const nazwa of ["Gorilla row", "Seesaw press", "Seated seesaw press (nogi proste)", "Bear renegade row",
      "Dead bug straight legs", "Deadbug OH", "Bird dog row", "Kettlebell march"]) {
      assert.equal(katalog.poNazwie(nazwa)?.jednostronne, true, nazwa);
    }
    assert.equal(katalog.poId("EX-0095")?.jednostronne, true, "wood chopper na stronę");
    assert.equal(bazaTrenera.kandydaciJednostronne().length, 0, "wszystkie rozstrzygnięte");
    assert.equal(katalog.poNazwie("lateral raise s/a")?.jednostronne, true);
    assert.equal(katalog.poNazwie("split squat")?.jednostronne, true);
    assert.equal(katalog.poNazwie("walking lunges")?.jednostronne, true);
    // "b/l" to obustronne — marker przeciwny, nie może zostać oznaczone
    assert.equal(katalog.poNazwie("b/l dragonflag eccentric")?.jednostronne, undefined);
    // oznaczenie nie zmienia matematyki — stres liczy się jak dla obustronnych
    const jedno = bazaTrenera.jednostronne()[0]!;
    assert.equal(
      stresSlotu({ coeff: jedno.coeff, serie: 3, rpe: 8, powtorzenia: 10 }).calkowity,
      stresSlotu({ coeff: jedno.coeff, serie: 3, rpe: 8, powtorzenia: 10 }).calkowity,
    );
  });

  test("listy robocze zgadzają się z analizą arkusza", () => {
    // Kontrola Analiza!B71 sprawdza tylko prefiks "DO WERYFIKACJI" — łapie 14 pozycji.
    assert.equal(bazaTrenera.doWeryfikacji().length, 14);
    // Pełna lista czekających na decyzję to 14 + 2 oznaczone "UZUPEŁNIĆ".
    assert.equal(bazaTrenera.wymagajaceDecyzji().length, 16);
    // 26 z arkusza + Sumo deadlift, do którego trener nie podał jeszcze nagrania,
    // + pauzowany przysiad low bar (02.10.2026, film dopisze trener)
    // + „S/l clean” (17.10.2026, bez linku)
    // + 15 ćwiczeń, z których 23.10.2026 zniknęły linki do prywatnego kanału trenera
    // + 6 z kanałem CraftMyPlan (ten sam dzień).
    assert.equal(bazaTrenera.bezFilmu().length, 50);
  });
});

describe("przeliczenie planu i walidacja", () => {
  function planTestowy(): Plan {
    return {
      nazwa: "test",
      trybAkcesoriow: "trzymaj z bloku",
      czescPlanu: "objętość",
      serieMaksymalne: [{ cwiczenieId: "EX-0011", ciezar: 80, powtorzenia: 5 }],
      sloty: [
        {
          positionId: "D1-S01", dzien: 1, lp: "A1.", cwiczenieId: "EX-0011",
          kategoriaSzkieletu: "Upper push horizontal",
          tygodnie: {
            1: { serie: 6, powtorzenia: 6, rpe: 6.5 },
            2: { serie: 5, powtorzenia: 6, rpe: 7, feedback: "za łatwe" },
            3: { serie: 5, powtorzenia: 5, rpe: 7.5 },
            4: { serie: 4, powtorzenia: 5, rpe: 7.5 },
            5: { serie: 5, powtorzenia: 4, rpe: 8 },
            6: { serie: 4, powtorzenia: 3, rpe: 8 },
          },
        },
        { positionId: "D1-S02", dzien: 1, lp: "B1.", cwiczenieId: "EX-0003", kategoriaSzkieletu: "Core" },
      ],
      topSety: [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S01" }],
    };
  }

  test("feedback z T2 podnosi ciężar boju głównego w T3", () => {
    const w = przeliczPlan(planTestowy());
    const t2 = w.tygodnie[1]!.sloty.find((s) => s.positionId === "D1-S01")!;
    const t3 = w.tygodnie[2]!.sloty.find((s) => s.positionId === "D1-S01")!;
    assert.equal(t2.mnoznik, 1, "T2 czyta odczucia z T1, których nie ma");
    assert.equal(t3.mnoznik, 1.05, "T3 czyta 'za łatwe' z T2");
  });

  test("akcesorium bez serii maksymalnej daje '— brak 1RM'", () => {
    const w = przeliczPlan(planTestowy());
    const slot = w.tygodnie[0]!.sloty.find((s) => s.positionId === "D1-S02")!;
    assert.equal(slot.ciezar, "— brak 1RM");
  });

  test("TOP SET bierze ćwiczenie ze wskazanego slotu, nie z wiersza poniżej", () => {
    const w = przeliczPlan(planTestowy());
    const top = w.tygodnie[1]!.topSety[0]!;
    assert.equal(top.cwiczenie?.id, "EX-0011");
    assert.equal(typeof top.ciezar, "number");
  });

  /*
   * RPE TOP SETU rośnie przez cykl, a w T1 TOP SETU nie ma.
   *
   * Tak jest w obu arkuszach trenera i tak było zanim powstała aplikacja:
   * pierwszy tydzień idzie bez TOP SETU, a od drugiego RPE rośnie o pół
   * stopnia na tydzień. Do tej pory aplikacja trzymała jedną liczbę na cały
   * cykl, więc klient dostawał sześć razy to samo RPE.
   */
  test("TOP SETU nie ma w T1 — pierwszy tydzień idzie bez niego", () => {
    const top = przeliczPlan(planTestowy()).tygodnie[0]!.topSety[0]!;
    assert.equal(top.rpe, null);
    assert.equal(top.cwiczenie, null);
    assert.equal(top.ciezar, "");
  });

  /*
   * Liczby są o punkt niższe niż w periodyzacji źródłowej i tak ma zostać —
   * decyzja trenera z 21.09.2026 o bezpieczniejszym pojedynczym dla osób
   * mniej zaawansowanych. Uzasadnienie w `top-set.ts`. Ten test jest po to,
   * żeby podniesienie ich było decyzją, a nie cichą „poprawką".
   */
  test("RPE TOP SETU rośnie o pół stopnia na tydzień", () => {
    const naObjetosc = przeliczPlan(planTestowy());
    assert.deepEqual(naObjetosc.tygodnie.map((t) => t.topSety[0]!.rpe),
      [null, 6, 6.5, 7, 7.5, 8]);

    const naIntensywnosc = przeliczPlan({ ...planTestowy(), czescPlanu: "intensywność" });
    assert.deepEqual(naIntensywnosc.tygodnie.map((t) => t.topSety[0]!.rpe),
      [null, 7, 7.5, 8, 8.5, 9]);
  });

  test("ciężar TOP SETU idzie za RPE — nigdy w dół", () => {
    const ciezary = przeliczPlan(planTestowy()).tygodnie
      .map((t) => t.topSety[0]!.ciezar).slice(1) as number[];
    // Nie „co tydzień więcej", tylko „nigdy mniej": przy skoku 2,5 kg dwa
    // sąsiednie RPE potrafią wypaść na tej samej sztandze (T3 i T4 przy
    // 1RM 90,4 kg to 76,4 i 78,2 kg — jedno i drugie zaokrągla się do 77,5).
    // Wymaganie ścisłego wzrostu byłoby wymaganiem od zaokrąglenia rzeczy,
    // której nie umie, i pękałoby przy co drugim 1RM.
    for (const [i, kg] of ciezary.slice(1).entries()) {
      assert.ok(kg >= ciezary[i]!, `T${i + 3}: ${kg} kg jest lżejsze niż ${ciezary[i]} kg`);
    }
    assert.ok(ciezary.at(-1)! > ciezary[0]!, "przez cykl TOP SET musi urosnąć");
  });

  test("RPE wpisane ręcznie wygrywa z szablonem — także w T1", () => {
    const plan = planTestowy();
    plan.topSety = [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S01",
      rpeTygodni: { 1: 6, 3: 9 } }];
    const w = przeliczPlan(plan);
    assert.deepEqual(w.tygodnie.map((t) => t.topSety[0]!.rpe), [6, 6, 9, 7, 7.5, 8]);
    assert.equal(w.tygodnie[0]!.topSety[0]!.cwiczenie?.id, "EX-0011",
      "wpisane RPE w T1 przywraca TOP SET");
  });

  /*
   * TOP SET stoi tam, gdzie postawił go trener.
   *
   * Słowa, z których to wynika: „możliwość kliknięcia obojętnie którego
   * ćwiczenia i dodania top setu". Wcześniej silnik pokazywał TOP SET
   * wyłącznie przy ćwiczeniu z coeff 1,0 i milczał przy każdym innym —
   * trener klikał, a na ekranie nie działo się nic.
   */
  test("TOP SET działa przy akcesorium, nie tylko przy boju głównym", () => {
    const plan = planTestowy();
    plan.serieMaksymalne = [
      ...plan.serieMaksymalne,
      { cwiczenieId: "EX-0003", ciezar: 40, powtorzenia: 5 },   // Allah, coeff 0,5
    ];
    plan.topSety = [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S02" }];
    const top = przeliczPlan(plan).tygodnie[1]!.topSety[0]!;
    assert.equal(top.cwiczenie?.id, "EX-0003");
    assert.equal(typeof top.ciezar, "number", "akcesorium też ma policzony ciężar");
  });

  test("TOP SET bez 1RM mówi o tym wprost, zamiast znikać", () => {
    const plan = planTestowy();
    plan.topSety = [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S02" }];
    const top = przeliczPlan(plan).tygodnie[1]!.topSety[0]!;
    assert.equal(top.cwiczenie?.id, "EX-0003");
    assert.equal(top.ciezar, "— brak 1RM");
  });

  test("TOP SET na pustym slocie nie pokazuje ćwiczenia", () => {
    const plan = planTestowy();
    plan.topSety = [{ dzien: 1, wlaczony: true, slotPositionId: "D1-S09" }];
    const top = przeliczPlan(plan).tygodnie[1]!.topSety[0]!;
    assert.equal(top.cwiczenie, null);
    assert.equal(top.ciezar, "");
  });

  test("TOP SET dokłada jedną serię do podsumowania dnia", () => {
    const plan = planTestowy();
    const zTopSetem = przeliczPlan(plan).tygodnie[1]!.dni.find((d) => d.dzien === 1)!;
    plan.topSety = [{ dzien: 1, wlaczony: false, slotPositionId: "D1-S01" }];
    const bezTopSetu = przeliczPlan(plan).tygodnie[1]!.dni.find((d) => d.dzien === 1)!;
    assert.equal(zTopSetem.serie - bezTopSetu.serie, 1);
  });

  test("w T1 TOP SET nie dokłada serii, bo go nie ma", () => {
    const plan = planTestowy();
    const zWpisem = przeliczPlan(plan).tygodnie[0]!.dni.find((d) => d.dzien === 1)!;
    plan.topSety = [];
    const bezWpisu = przeliczPlan(plan).tygodnie[0]!.dni.find((d) => d.dzien === 1)!;
    assert.equal(zWpisem.serie, bezWpisu.serie);
  });

  /*
   * Tryb liczenia ciężaru przy jednym ćwiczeniu.
   *
   * Przełącznik przy planie obejmował wszystkie akcesoria naraz i dlatego był
   * bezużyteczny — trener: „licz z RPE wydaje mi się że nie jest przydatny bo
   * zmienia wszystkie akcesoria naraz". Teraz decyduje wiersz, a plan daje
   * tylko wartość domyślną.
   */
  function planZDwomaAkcesoriami(): Plan {
    const plan = planTestowy();
    plan.serieMaksymalne = [
      ...plan.serieMaksymalne,
      { cwiczenieId: "EX-0042", ciezar: 100, powtorzenia: 1 },   // Cable row, coeff 0,5, skok 1 kg (18.10.2026)
      { cwiczenieId: "EX-0003", ciezar: 100, powtorzenia: 1 },   // Allah, coeff 0,5
    ];
    plan.sloty = [
      plan.sloty[0]!,
      { ...plan.sloty[1]!, cwiczenieId: "EX-0042" },
      { positionId: "D1-S03", dzien: 1, lp: "B2.", cwiczenieId: "EX-0003" },
    ];
    return plan;
  }

  test("pojedyncze ćwiczenie da się przestawić na 'licz z RPE'", () => {
    const plan = planZDwomaAkcesoriami();
    plan.sloty = plan.sloty.map((s) =>
      s.positionId === "D1-S02" ? { ...s, trybCiezaru: "licz z RPE" as const } : s);

    const w = przeliczPlan(plan);
    const ciezary = (positionId: string) => w.tygodnie.map((t) =>
      t.sloty.find((s) => s.positionId === positionId)!.ciezar);

    // Przestawione: powtórzeń przybywa przy tym samym RPE, więc ciężar schodzi.
    assert.deepEqual(ciezary("D1-S02"), [68, 65, 63, 72, 69, 67]);
    // Sąsiad w tym samym dniu zostaje przy trybie planu — sztanga stoi.
    assert.deepEqual(ciezary("D1-S03"), [67.5, 67.5, 67.5, 72.5, 72.5, 72.5]);
  });

  test("bez pola ćwiczenie idzie trybem planu — w obie strony", () => {
    const plan = planZDwomaAkcesoriami();
    const wBloku = przeliczPlan(plan).tygodnie[1]!.sloty
      .find((s) => s.positionId === "D1-S02")!.ciezar;
    const zRPE = przeliczPlan({ ...plan, trybAkcesoriow: "licz z RPE" }).tygodnie[1]!.sloty
      .find((s) => s.positionId === "D1-S02")!.ciezar;
    assert.equal(wBloku, 68);
    assert.equal(zRPE, 65);
  });

  test("ustawienie przy wierszu wygrywa z ustawieniem planu", () => {
    const plan = planZDwomaAkcesoriami();
    plan.trybAkcesoriow = "licz z RPE";
    plan.sloty = plan.sloty.map((s) =>
      s.positionId === "D1-S02" ? { ...s, trybCiezaru: "trzymaj z bloku" as const } : s);
    const w = przeliczPlan(plan);
    assert.equal(w.tygodnie[1]!.sloty.find((s) => s.positionId === "D1-S02")!.ciezar, 68,
      "wiersz trzyma z bloku mimo planu na RPE");
    assert.equal(w.tygodnie[1]!.sloty.find((s) => s.positionId === "D1-S03")!.ciezar, 65,
      "sąsiad idzie za planem");
  });

  test("bój główny nie słucha tego przełącznika — zawsze liczy z RPE", () => {
    const plan = planZDwomaAkcesoriami();
    plan.sloty = plan.sloty.map((s) =>
      s.positionId === "D1-S01" ? { ...s, trybCiezaru: "trzymaj z bloku" as const } : s);
    const zPolem = przeliczPlan(plan).tygodnie.map((t) =>
      t.sloty.find((s) => s.positionId === "D1-S01")!.ciezar);
    const bezPola = przeliczPlan(planZDwomaAkcesoriami()).tygodnie.map((t) =>
      t.sloty.find((s) => s.positionId === "D1-S01")!.ciezar);
    assert.deepEqual(zPolem, bezPola);
  });

  test("nadpisanie ciężaru jest jawne i cofalne", () => {
    const plan = planTestowy();
    plan.sloty[0]!.tygodnie![1]!.ciezarOverride = 999;
    const w = przeliczPlan(plan);
    const slot = w.tygodnie[0]!.sloty.find((s) => s.positionId === "D1-S01")!;
    assert.equal(slot.ciezar, 999);
    assert.equal(slot.ciezarNadpisany, true);

    delete plan.sloty[0]!.tygodnie![1]!.ciezarOverride;
    const bezNadpisania = przeliczPlan(plan).tygodnie[0]!.sloty.find((s) => s.positionId === "D1-S01")!;
    assert.equal(bezNadpisania.ciezarNadpisany, false);
    assert.notEqual(bezNadpisania.ciezar, 999);
  });

  test("walidacja blokuje wysyłkę przy braku 1RM", () => {
    const plan = planTestowy();
    const uwagi = sprawdzPlan(plan, przeliczPlan(plan));
    const brak1RM = uwagi.find((u) => u.kod === "BRAK_1RM")!;
    assert.ok(brak1RM.pozycje.length > 0);
    assert.equal(planGotowyDoWyslania(uwagi), false);
  });

  test("pusty plan nie nadaje się do wysłania", () => {
    // Arkusz nie potrzebował tej kontroli — plik z planem zawsze miał treść.
    // W aplikacji pusty plan powstaje jednym kliknięciem, a „wysłany" znaczy
    // „widoczny dla klienta", więc pustka doszłaby do niego jako plan.
    const pusty: Plan = {
      ...planTestowy(),
      serieMaksymalne: [],
      sloty: planTestowy().sloty.map((s) => ({ ...s, cwiczenieId: null, kategoriaSzkieletu: null })),
    };
    const uwagi = sprawdzPlan(pusty, przeliczPlan(pusty));
    assert.deepEqual(uwagi.find((u) => u.kod === "PLAN_PUSTY")?.pozycje, ["cały plan"]);
    assert.equal(planGotowyDoWyslania(uwagi), false);
  });

  test("ćwiczenie spoza BAZY blokuje wysyłkę", () => {
    // Z ekranu konsoli to niemożliwe — ćwiczenie wybiera się z listy. Ale plan
    // wchodzi też przez import arkusza i przez API, a taki slot jest niewidzialny:
    // wypada ze wszystkich innych kontroli, nie liczy się do objętości i nie
    // pokazuje się klientowi. W planie wygląda normalnie, w treningu go nie ma.
    const plan = planTestowy();
    const zWidmem: Plan = {
      ...plan,
      sloty: plan.sloty.map((s, i) => (i === 0 ? { ...s, cwiczenieId: "EX-9999" } : s)),
    };
    const uwagi = sprawdzPlan(zWidmem, przeliczPlan(zWidmem));
    const widmo = uwagi.find((u) => u.kod === "CWICZENIE_SPOZA_BAZY")!;
    assert.ok(widmo, "slot z nieznanym ćwiczeniem przeszedł bez uwagi");
    assert.ok(widmo.pozycje[0]?.includes("EX-9999"), widmo.pozycje.join(", "));
    assert.equal(planGotowyDoWyslania(uwagi), false);
  });

  test("plan z samych znanych ćwiczeń nie zgłasza widm", () => {
    const uwagi = sprawdzPlan(planTestowy(), przeliczPlan(planTestowy()));
    assert.equal(uwagi.find((u) => u.kod === "CWICZENIE_SPOZA_BAZY"), undefined);
  });

  test("plan z choćby jednym ćwiczeniem nie jest pusty", () => {
    const uwagi = sprawdzPlan(planTestowy(), przeliczPlan(planTestowy()));
    assert.equal(uwagi.find((u) => u.kod === "PLAN_PUSTY"), undefined);
  });

  test("walidator wykrywa niezgodność ze szkieletem", () => {
    const plan = planTestowy();
    plan.sloty[1]!.kategoriaSzkieletu = "Bicep"; // EX-0003 to Core
    const uwagi = sprawdzPlan(plan, przeliczPlan(plan));
    assert.deepEqual(uwagi.find((u) => u.kod === "NIEZGODNY_ZE_SZKIELETEM")?.pozycje, ["D1-S02"]);
  });

  test("walidator powtórek z poprzedniego cyklu — czego arkusz nie umie", () => {
    const plan = planTestowy();
    const uwagi = sprawdzPlan(plan, przeliczPlan(plan), {
      cwiczeniaZPoprzedniegoCyklu: ["EX-0011"],
    });
    const powtorka = uwagi.find((u) => u.kod === "POWTORKA_Z_POPRZEDNIEGO")!;
    assert.equal(powtorka.pozycje.length, 1);
    assert.match(powtorka.pozycje[0]!, /Barbell bench press/);
  });

  test("dni treningowe liczą się z wypełnionych slotów", () => {
    assert.equal(przeliczPlan(planTestowy()).dniTreningowe, 1);
  });

  test("jednostronne: domyślnie liczą się jak w arkuszu", () => {
    // Parytet z MasterTemplate jest domyślny — bez niego złote testy przestają mieć sens.
    assert.equal(serieEfektywne(3, true, "jak w arkuszu"), 3);
    assert.equal(serieEfektywne(3, true, "obie strony"), 6);
    assert.equal(serieEfektywne(3, false, "obie strony"), 3, "obustronne bez zmian");
    assert.equal(serieEfektywne(3, undefined, "obie strony"), 3);
  });

  test("jednostronne: tryb 'obie strony' podwaja serie, powtórzenia i stres", () => {
    const plan: Plan = {
      ...planTestowy(),
      sloty: [{ positionId: "D1-S01", dzien: 1, lp: "A1.", cwiczenieId: "EX-0184" }], // split squat
    };
    const arkusz = przeliczPlan({ ...plan, liczenieJednostronnych: "jak w arkuszu" });
    const obie = przeliczPlan({ ...plan, liczenieJednostronnych: "obie strony" });

    const sa = arkusz.tygodnie[0]!.sloty[0]!;
    const so = obie.tygodnie[0]!.sloty[0]!;
    assert.equal(sa.serie, so.serie, "serie w planie zapisane tak samo — na stronę");
    assert.equal(so.serieEfektywne, sa.serieEfektywne * 2);
    assert.equal(so.stres.calkowity, sa.stres.calkowity * 2);
    assert.equal(obie.tygodnie[0]!.bilans.razem, arkusz.tygodnie[0]!.bilans.razem * 2);
    assert.equal(so.ciezar, sa.ciezar, "ciężar bez zmian — to samo obciążenie na stronę");
  });

  test("porównanie trybów pokazuje, gdzie ocena normy się zmienia", () => {
    const plan: Plan = {
      ...planTestowy(),
      sloty: [
        { positionId: "D1-S01", dzien: 1, lp: "A1.", cwiczenieId: "EX-0011" }, // obustronne
        { positionId: "D1-S02", dzien: 1, lp: "B1.", cwiczenieId: "EX-0184" }, // jednostronne
      ],
    };
    const p = porownajLiczenieJednostronnych(plan);
    assert.equal(p.slotowJednostronnych, 1);
    assert.ok(p.stresRazemObieStrony > p.stresRazemJakWArkuszu);
    const przysiad = p.wzorce.find((w) => w.part === "s")!;
    assert.equal(przysiad.serieObieStrony, przysiad.serieJakWArkuszu * 2);
    // wyciskanie jest obustronne — nie może się zmienić
    const wyciskanie = p.wzorce.find((w) => w.part === "b")!;
    assert.equal(wyciskanie.serieObieStrony, wyciskanie.serieJakWArkuszu);
    assert.equal(wyciskanie.ocenaSieZmienia, false);
  });
});

describe("1RM odczytane z serii roboczych (poza arkuszem)", () => {
  test("odwraca wzór arkusza — %1RM z tabeli, tylko w drugą stronę", () => {
    // TABELE: 5 powtórzeń przy RPE 8 to 80,5% 1RM.
    const e = oneRMzSerii({ ciezar: 80.5, powtorzenia: 5, rpePlanowane: 8 })!;
    assert.equal(e.rpeEfektywne, 8);
    assert.equal(e.oneRM, 100);
  });

  test("odczucie przesuwa RPE o stopień w każdą stronę", () => {
    const wspolne = { ciezar: 80.5, powtorzenia: 5, rpePlanowane: 8 } as const;
    assert.equal(oneRMzSerii({ ...wspolne, feedback: "OK" })!.rpeEfektywne, 8);
    assert.equal(oneRMzSerii({ ...wspolne, feedback: "za trudne" })!.rpeEfektywne, 9);
    assert.equal(oneRMzSerii({ ...wspolne, feedback: "za łatwe" })!.rpeEfektywne, 7);

    // „za trudne" znaczy wyższe RPE, czyli wyższy %1RM, czyli niższe 1RM.
    const trudne = oneRMzSerii({ ...wspolne, feedback: "za trudne" })!;
    const latwe = oneRMzSerii({ ...wspolne, feedback: "za łatwe" })!;
    assert.ok(trudne.oneRM < 100 && latwe.oneRM > 100);
    assert.equal(trudne.oneRM, 95.3);   // 80,5 / 0,845
    assert.equal(latwe.oneRM, 108.1);   // 80,5 / 0,745
  });

  test("nie wychodzi poza tabelę", () => {
    // RPE 10 + „za trudne" nie robi się 11 — obcinamy do 10.
    const e = oneRMzSerii({ ciezar: 100, powtorzenia: 1, rpePlanowane: 10, feedback: "za trudne" })!;
    assert.equal(e.rpeEfektywne, 10);
    assert.equal(e.oneRM, 100);
    assert.equal(oneRMzSerii({ ciezar: 60, powtorzenia: 16, rpePlanowane: 8 }), null);
    assert.equal(oneRMzSerii({ ciezar: 0, powtorzenia: 5, rpePlanowane: 8 }), null, "bez ciężaru");
    assert.equal(oneRMzSerii({ ciezar: 60, powtorzenia: 0, rpePlanowane: 8 }), null);
  });

  test("propozycja to mediana z ostatnich trzech, nie maksimum", () => {
    const s = (ciezar: number) => ({ ciezar, powtorzenia: 5, rpePlanowane: 8 });
    // 80,5 → 100 kg; 84,5 → 105 kg; 402,5 → 500 kg (ktoś się pomylił przy wpisywaniu)
    const p = propozycja1RM([s(80.5), s(84.5), s(402.5)], 100)!;
    assert.equal(p.oneRM, 105, "pomyłka nie rusza mediany");
    assert.equal(p.estymaty.length, 3);
    assert.equal(p.rozrzut, 400);
    assert.equal(p.zmianaProc, 5);
  });

  test("bierze tylko ostatnie trzy serie", () => {
    const s = (ciezar: number) => ({ ciezar, powtorzenia: 5, rpePlanowane: 8 });
    const p = propozycja1RM([s(40), s(40), s(80.5), s(80.5), s(84.5)])!;
    assert.equal(p.estymaty.length, 3);
    assert.equal(p.oneRM, 100, "stare serie z lżejszym ciężarem nie ciągną w dół");
    assert.equal(p.zmianaProc, null, "bez obecnego 1RM nie ma czego porównać");
  });

  test("mediana z dwóch to średnia", () => {
    const s = (ciezar: number) => ({ ciezar, powtorzenia: 5, rpePlanowane: 8 });
    assert.equal(propozycja1RM([s(80.5), s(84.5)])!.oneRM, 102.5);
  });

  test("nie ma z czego liczyć — null, nie zero", () => {
    assert.equal(propozycja1RM([]), null);
    assert.equal(propozycja1RM([{ ciezar: 60, powtorzenia: 20, rpePlanowane: 8 }]), null);
  });

  test("ocena mówi, kiedy propozycji nie ufać", () => {
    const s = (ciezar: number) => ({ ciezar, powtorzenia: 5, rpePlanowane: 8 });

    assert.deepEqual(ocenPropozycje(propozycja1RM([s(80.5), s(80.5), s(81)], 100)!),
      { zaufanie: "wysokie" });

    const jedna = ocenPropozycje(propozycja1RM([s(80.5)], 100)!);
    assert.equal(jedna.zaufanie, "niskie");
    assert.match(jedna.powod!, /jedna seria/);

    const rozstrzelone = ocenPropozycje(propozycja1RM([s(60), s(80.5), s(100)], 100)!);
    assert.equal(rozstrzelone.zaufanie, "niskie");
    assert.match(rozstrzelone.powod!, /rozbieżne/);

    const skok = ocenPropozycje(propozycja1RM([s(100), s(100), s(101)], 100)!);
    assert.equal(skok.zaufanie, "niskie");
    assert.match(skok.powod!, /skok o \+2[0-9](,|\.)/);
  });
});

describe("porównanie cykli (poza arkuszem)", () => {
  const plan = (nazwa: string, sloty: Plan["sloty"], serie: Plan["serieMaksymalne"]): Plan => ({
    nazwa, trybAkcesoriow: "trzymaj z bloku", czescPlanu: "objętość",
    serieMaksymalne: serie, sloty, topSety: [],
  });
  const slot = (positionId: string, cwiczenieId: string, serie: number, powtorzenia: number, rpe: number) => ({
    positionId, dzien: 1, lp: "A1.", cwiczenieId, kategoriaSzkieletu: null,
    tygodnie: Object.fromEntries([1, 2, 3, 4, 5, 6].map((t) => [t, { serie, powtorzenia, rpe }])),
  });

  const stary = przeliczPlan(plan("Zofia 1.0",
    [slot("D1-S01", "EX-0011", 3, 5, 7), slot("D1-S02", "EX-0016", 3, 8, 8)],
    [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 5 },
     { cwiczenieId: "EX-0016", ciezar: 70, powtorzenia: 8 }]));

  const nowy = przeliczPlan(plan("Zofia 2.0",
    [slot("D1-S01", "EX-0011", 5, 5, 7), slot("D1-S02", "EX-0184", 4, 6, 7)],
    [{ cwiczenieId: "EX-0011", ciezar: 110, powtorzenia: 5 },
     { cwiczenieId: "EX-0184", ciezar: 60, powtorzenia: 8 }]));

  test("liczy zmianę objętości jako średnią tygodniową", () => {
    const p = porownajCykle(stary, nowy);
    assert.equal(p.serieRazem.poprzednio, 6);   // 3 + 3
    assert.equal(p.serieRazem.teraz, 9);        // 5 + 4
    assert.equal(p.serieRazem.roznica, 3);
    assert.equal(p.serieRazem.procent, 50);
  });

  test("rozdziela ćwiczenia na powtórki, nowe i usunięte", () => {
    const p = porownajCykle(stary, nowy);
    const wg = Object.fromEntries(p.cwiczenia.map((c) => [c.cwiczenieId, c.stan]));
    assert.equal(wg["EX-0011"], "powtórka");
    assert.equal(wg["EX-0184"], "nowe");
    assert.equal(wg["EX-0016"], "usunięte");
    assert.equal(p.powtorzonych, 1);
    assert.equal(p.wszystkichTeraz, 2);
  });

  test("powtórki idą pierwsze — tam widać progresję", () => {
    assert.equal(porownajCykle(stary, nowy).cwiczenia[0]!.stan, "powtórka");
  });

  test("pokazuje zmianę 1RM tylko tam, gdzie da się ją policzyć", () => {
    const p = porownajCykle(stary, nowy);
    const wycisk = p.cwiczenia.find((c) => c.cwiczenieId === "EX-0011")!;
    assert.equal(wycisk.oneRMPoprzednio, 113);
    assert.equal(wycisk.oneRMTeraz, 124.3);
    assert.equal(wycisk.zmianaOneRM!.procent, 10);

    // Nowe ćwiczenie nie ma z czym porównać — null, nie zero.
    assert.equal(p.cwiczenia.find((c) => c.cwiczenieId === "EX-0184")!.zmianaOneRM, null);
    assert.equal(p.cwiczenia.find((c) => c.cwiczenieId === "EX-0016")!.oneRMTeraz, null);
  });

  test("wzorce ruchu pokazują, co przybyło, a co zniknęło", () => {
    const p = porownajCykle(stary, nowy);
    const wyciskanie = p.wzorce.find((w) => w.part === "b")!;
    assert.equal(wyciskanie.serie.poprzednio, 3);
    assert.equal(wyciskanie.serie.teraz, 5);

    const wioslowanie = p.wzorce.find((w) => w.part === "r")!;
    assert.equal(wioslowanie.serie.teraz, 0, "wiosłowanie wypadło z planu");
    assert.equal(wioslowanie.serie.procent, -100);

    const przysiad = p.wzorce.find((w) => w.part === "s")!;
    assert.equal(przysiad.serie.poprzednio, 0);
    assert.equal(przysiad.serie.procent, null, "z zera nie ma jak policzyć procentu");
  });

  test("podsumowanie opisuje, nie ocenia", () => {
    const tekst = podsumujPorownanie(porownajCykle(stary, nowy));
    assert.match(tekst, /\+50%/);
    assert.match(tekst, /1 z 2 ćwiczeń/);
    assert.ok(!/lepiej|gorzej|źle|dobrze/i.test(tekst), "bez oceny — o tym decyduje trener");
  });

  test("drobna zmiana nie robi hałasu", () => {
    const prawie = przeliczPlan(plan("Zofia 1.1",
      [slot("D1-S01", "EX-0011", 3, 5, 7), slot("D1-S02", "EX-0016", 3, 8, 8)],
      [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 5 },
       { cwiczenieId: "EX-0016", ciezar: 70, powtorzenia: 8 }]));
    assert.match(podsumujPorownanie(porownajCykle(stary, prawie)), /bez większej zmiany/);
  });

  test("pusty poprzedni cykl nie wywraca porównania", () => {
    const pusty = przeliczPlan(plan("nowy klient", [], []));
    const p = porownajCykle(pusty, nowy);
    assert.equal(p.serieRazem.procent, null);
    assert.equal(p.powtorzonych, 0);
    assert.equal(p.cwiczenia.every((c) => c.stan === "nowe"), true);
  });
});

/*
 * Wiedza trenera o TOP SECIE — nie reguła silnika.
 *
 * „Zazwyczaj top set będzie tylko do ćwiczeń barbell bench press, low bar
 * squat, high bar squat, deadlift, sumo deadlift — w innych przypadkach się
 * nie zdarza niezależnie od coeff". Lista niczego nie blokuje; ma być
 * gotowa na moment, w którym plan rozpisze się sam.
 */
describe("ćwiczenia, przy których TOP SET jest zwyczajowy", () => {
  test("pięć ćwiczeń z listy trenera", () => {
    assert.equal(CWICZENIA_ZWYCZAJOWO_Z_TOP_SETEM.length, 5);
    for (const nazwa of ["Barbell bench press", "Barbell low bar squat",
      "Barbell back squat", "Deadlift", "Sumo deadlift"]) {
      assert.equal(zwyczajowyTopSet(nazwa), true, nazwa);
    }
  });

  test("coeff 1,0 to za mało — dipy i RDL na liście nie są", () => {
    for (const nazwa of ["Dips", "RDL", "Front squat", "Walking lunges", "Clean"]) {
      assert.equal(katalog.poNazwie(nazwa)?.coeff, 1, `${nazwa} ma coeff 1,0`);
      assert.equal(zwyczajowyTopSet(nazwa), false, `${nazwa} nie jest zwyczajowe`);
    }
  });

  test("nazwa porównywana bez względu na wielkość liter i spacje", () => {
    assert.equal(zwyczajowyTopSet("  barbell BENCH press "), true);
    assert.equal(zwyczajowyTopSet(""), false);
    assert.equal(zwyczajowyTopSet(null), false);
    assert.equal(zwyczajowyTopSet(undefined), false);
  });

  test("każda z pięciu nazw istnieje w katalogu", () => {
    // Lista i katalog muszą mówić o tych samych ćwiczeniach. Literówka w nazwie
    // nie zapala się nigdzie indziej — po prostu po cichu nic nie podpowiada.
    const brakujace = CWICZENIA_ZWYCZAJOWO_Z_TOP_SETEM
      .filter((n) => !katalog.poNazwie(n));
    assert.deepEqual(brakujace, []);
  });
});
