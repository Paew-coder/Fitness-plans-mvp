/**
 * Progresja z szablonu 5.18.
 *
 * Liczby w `progresja.ts` nie są niczyim pomysłem — zostały odczytane
 * z arkusza. Te testy pilnują, żeby nikt ich po drodze nie „poprawił",
 * i żeby wypełnianie planu nie kasowało tego, co należy do klienta.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import type { Plan } from "../src/plan.ts";
import { POLA_KLIENTA, przeliczPlan } from "../src/plan.ts";
import { BOJE } from "../src/szablon-boju.ts";
import { katalog } from "../src/katalog.ts";

const PRZYSIAD = { id: "EX-0010" };     // Barbell back squat
const WIOSLOWANIE = { id: "EX-0016" };  // akcesorium, coeff 0,75
import {
  PROGRESJA_BOJU, RPE_AKCESORIUM, SERIE_AKCESORIUM,
  progresjaSlotu, skopiujTydzien, zastosujProgresje,
} from "../src/progresja.ts";

function planTestowy(): Plan {
  const LP = ["A1.", "B1.", "B2.", "C1.", "C2.", "D1.", "D2.", "E1.", "E2.", "", "", ""];
  const sloty = [];
  for (let dzien = 1; dzien <= 5; dzien++) {
    for (let poz = 1; poz <= 12; poz++) {
      sloty.push({
        positionId: `D${dzien}-S${String(poz).padStart(2, "0")}`,
        dzien, lp: LP[poz - 1] ?? "",
        cwiczenieId: dzien === 1 && poz <= 7
          ? ["EX-0010", "EX-0016", "EX-0003", "EX-0011", "EX-0012", "EX-0042", "EX-0029"][poz - 1]!
          : null,
        kategoriaSzkieletu: null,
        tygodnie: {} as Plan["sloty"][number]["tygodnie"],
      });
    }
  }
  return {
    nazwa: "test", trybAkcesoriow: "trzymaj z bloku", czescPlanu: "objętość",
    serieMaksymalne: [{ cwiczenieId: "EX-0010", ciezar: 120, powtorzenia: 1 }],
    sloty,
    topSety: [1, 2, 3, 4, 5].map((dzien) => ({
      dzien, wlaczony: true, rpe: 7, slotPositionId: `D${dzien}-S01`,
    })),
  };
}

const slot = (plan: Plan, positionId: string) => plan.sloty.find((s) => s.positionId === positionId)!;

describe("progresja — liczby zgodne z szablonem 5.18", () => {
  test("bój główny idzie blokiem: objętość w dół, intensywność w górę", () => {
    // Odczytane z „Szablon 3 dni, 3 złożone cz.1", Day I, sześć tygodni.
    assert.deepEqual(PROGRESJA_BOJU["objętość"], [
      { serie: 6, powtorzenia: 6, rpe: 6.5 },
      { serie: 5, powtorzenia: 6, rpe: 7 },
      { serie: 5, powtorzenia: 5, rpe: 7 },
      { serie: 4, powtorzenia: 5, rpe: 7.5 },
      { serie: 5, powtorzenia: 4, rpe: 7.5 },
      { serie: 6, powtorzenia: 3, rpe: 7.5 },
    ]);
  });

  test("drugi cykl ma własną progresję boju — to jest cz.2 z arkusza", () => {
    /*
     * Dotąd aplikacja znała tylko cz.1, więc kontynuacja wychodziła
     * z liczbami pierwszego cyklu: te same 6×6 na RPE 6,5, mimo że klient
     * ma już za sobą sześć tygodni i wyższy 1RM. W arkuszu cz.2 zaczyna
     * od czwórek i kończy na dwójkach.
     *
     * Liczby z „Szablon - 3 dni, 3 złożone cz.2", Day I; ten sam bój stoi
     * w „3 dni, 6 złożonych, 6 akcesoriów cz.2".
     */
    assert.deepEqual(PROGRESJA_BOJU["intensywność"], [
      { serie: 6, powtorzenia: 4, rpe: 7 },
      { serie: 6, powtorzenia: 4, rpe: 7 },
      { serie: 5, powtorzenia: 4, rpe: 7.5 },
      { serie: 5, powtorzenia: 3, rpe: 7.5 },
      { serie: 5, powtorzenia: 3, rpe: 8 },
      { serie: 6, powtorzenia: 2, rpe: 8 },
    ]);
  });

  test("przełącznik części planu zmienia bój, nie tylko akcesoria", () => {
    assert.deepEqual(progresjaSlotu("A1.", 1, PRZYSIAD), { serie: 6, powtorzenia: 6, rpe: 6.5 },
      "bez podania części planu zostaje objętość — tak było do tej pory");
    assert.deepEqual(progresjaSlotu("A1.", 1, PRZYSIAD, "objętość"), { serie: 6, powtorzenia: 6, rpe: 6.5 });
    assert.deepEqual(progresjaSlotu("A1.", 1, PRZYSIAD, "intensywność"), { serie: 6, powtorzenia: 4, rpe: 7 });
    assert.deepEqual(progresjaSlotu("A1.", 6, PRZYSIAD, "intensywność"), { serie: 6, powtorzenia: 2, rpe: 8 });
    // Akcesorium części planu w tym miejscu nie czyta — powtórzenia liczy
    // automat, a on ma ją osobno.
    assert.deepEqual(progresjaSlotu("B1.", 1, WIOSLOWANIE, "intensywność"), { serie: 3, rpe: 8 });
  });

  test("akcesorium: trzy serie, RPE 8 w pierwszym bloku i 9 w drugim", () => {
    assert.deepEqual(progresjaSlotu("B1.", 1), { serie: SERIE_AKCESORIUM, rpe: RPE_AKCESORIUM.blokI });
    assert.deepEqual(progresjaSlotu("B1.", 3), { serie: 3, rpe: 8 });
    assert.deepEqual(progresjaSlotu("B1.", 4), { serie: 3, rpe: 9 }, "T4 otwiera drugi blok");
    assert.deepEqual(progresjaSlotu("B1.", 6), { serie: 3, rpe: 9 });
  });

  test("C2 i D2 chodzą o stopień wyżej, B2 nie — tak jest w arkuszu", () => {
    assert.equal(progresjaSlotu("C2.", 1).rpe, 9);
    assert.equal(progresjaSlotu("D2.", 4).rpe, 10);
    assert.equal(progresjaSlotu("B2.", 1).rpe, 8, "B2 zostaje na ósemce");
  });

  test("akcesorium nie dostaje powtórzeń — liczy je automat", () => {
    assert.equal(progresjaSlotu("C1.", 2).powtorzenia, undefined);
    assert.equal(progresjaSlotu("A1.", 2, PRZYSIAD).powtorzenia, 6);
  });

  test("bojem głównym jest ćwiczenie złożone, nie samo miejsce w tabeli", () => {
    /*
     * Zgłoszone z używania: „SLDL balance" wstawiony jako pierwszy w dniu
     * dostawał progresję bloku i TOP SET. W BAZIE ma coeff 0,25 i progresję
     * „ręczne ustawienie" — 6 serii po 6 powtórzeń na RPE 6,5 jest dla niego
     * poleceniem bez sensu. Arkusz rozstrzygał miejscem w tabeli, bo trener
     * po prostu nie wstawiał tam takich rzeczy; aplikacja pozwala, więc musi
     * patrzeć na ćwiczenie.
     */
    assert.deepEqual(progresjaSlotu("A1.", 1, PRZYSIAD), { serie: 6, powtorzenia: 6, rpe: 6.5 });
    assert.deepEqual(progresjaSlotu("A1.", 1, { id: "EX-0183" }), { serie: 3, rpe: 8 }, "SLDL balance");
    assert.deepEqual(progresjaSlotu("A1.", 1, WIOSLOWANIE), { serie: 3, rpe: 8 });
  });

  // Trener, 16.10.2026: bench na B1 liczył się jak akcesorium — „ćwiczenia,
  // które mają swoją własną progresję, zawsze mają ją mieć niezależnie od
  // miejsca w rozpisce”, a potem: „zostaw jako boje tylko przysiady, martwe
  // ciągi, bench — te mniej oczywiste mogą liczyć się jako akcesoria”.
  test("bojem są przysiady, martwe ciągi i bench — na każdej pozycji, inne złożone nie", () => {
    assert.deepEqual(progresjaSlotu("B1.", 1, { id: "EX-0011" }), { serie: 6, powtorzenia: 6, rpe: 6.5 }, "bench na B1");
    assert.deepEqual(progresjaSlotu("C1.", 1, { id: "EX-0053" }), { serie: 6, powtorzenia: 6, rpe: 6.5 }, "deadlift na C1");
    for (const [id, nazwa] of [["EX-0165", "Push press"], ["EX-0102", "Hip thrust"], ["EX-0168", "RDL"],
      ["EX-0186", "Squat izo"], ["EX-0201", "Walking lunges"], ["EX-0162", "Pull up weighted"]]) {
      assert.deepEqual(progresjaSlotu("A1.", 1, { id: id! }), { serie: 3, rpe: 8 }, `${nazwa} na A1 — akcesorium`);
    }
  });

  test("lista bojów: każdy to przysiad, martwy ciąg albo bench ze sztangą, coeff 1,0", () => {
    for (const id of BOJE) {
      const c = katalog.poId(id);
      assert.ok(c, id);
      assert.match(c.nazwa, /squat|deadlift|bench press/i, c.nazwa);
      assert.equal(c.coeff, 1, c.nazwa);
    }
    // I żaden przysiad / martwy / bench z coeff 1,0 nie zgubił się po drodze.
    const pominiete = katalog.wszystkie.filter((c) => c.coeff === 1 && c.progresja === "kg"
      && /squat|deadlift|bench press/i.test(c.nazwa) && !/izo|jerk|push press|clean/i.test(c.nazwa)
      && !BOJE.has(c.id));
    assert.deepEqual(pominiete.map((c) => c.nazwa), []);
  });
});

describe("progresja — wypełnianie planu", () => {
  test("wypełnia wszystkie sześć tygodni, tylko tam, gdzie stoi ćwiczenie", () => {
    const plan = zastosujProgresje(planTestowy());
    const boj = slot(plan, "D1-S01");
    assert.deepEqual(boj.tygodnie![1], { serie: 6, powtorzenia: 6, rpe: 6.5 });
    assert.deepEqual(boj.tygodnie![6], { serie: 6, powtorzenia: 3, rpe: 7.5 });
    assert.deepEqual(slot(plan, "D1-S02").tygodnie![4], { serie: 3, rpe: 9 });
    assert.deepEqual(slot(plan, "D1-S08").tygodnie, {}, "pusty slot zostaje pusty");
  });

  test("odczucia klienta i nadpisany ciężar zostają nietknięte", () => {
    const wejscie = planTestowy();
    wejscie.sloty[0]!.tygodnie = {
      1: { serie: 99, rpe: 5, feedback: "za trudne" },
      2: { ciezarOverride: 123 },
    };
    const plan = zastosujProgresje(wejscie);
    const boj = slot(plan, "D1-S01");

    assert.equal(boj.tygodnie![1]!.feedback, "za trudne", "odczucie należy do wykonanego treningu");
    assert.equal(boj.tygodnie![1]!.serie, 6, "ale szkielet planu wypełnia się na nowo");
    assert.equal(boj.tygodnie![2]!.ciezarOverride, 123, "ręczny ciężar zostaje");
  });

  test("oryginalny plan zostaje nietknięty", () => {
    const wejscie = planTestowy();
    zastosujProgresje(wejscie);
    assert.deepEqual(wejscie.sloty[0]!.tygodnie, {});
  });

  test("plan po wypełnieniu liczy się normalnie", () => {
    const wynik = przeliczPlan(zastosujProgresje(planTestowy()));
    const t1 = wynik.tygodnie[0]!.sloty.find((s) => s.positionId === "D1-S01")!;
    assert.equal(t1.serie, 6);
    assert.equal(t1.rpe, 6.5);
    assert.ok(typeof t1.ciezar === "number" && t1.ciezar > 0, `ciężar: ${t1.ciezar}`);
    // Szósty tydzień: mniej powtórzeń przy wyższym RPE musi dać większy ciężar.
    const t6 = wynik.tygodnie[5]!.sloty.find((s) => s.positionId === "D1-S01")!;
    assert.ok((t6.ciezar as number) > (t1.ciezar as number), `${t1.ciezar} → ${t6.ciezar}`);
  });
});

describe("progresja — kopiowanie tygodnia", () => {
  test("rozprowadza parametry źródłowego tygodnia na pozostałe", () => {
    const wejscie = planTestowy();
    wejscie.sloty[1]!.tygodnie = { 1: { serie: 4, powtorzenia: 12, rpe: 7 } };
    const plan = skopiujTydzien(wejscie, 1);

    for (const t of [2, 3, 4, 5, 6] as const) {
      assert.deepEqual(slot(plan, "D1-S02").tygodnie![t], { serie: 4, powtorzenia: 12, rpe: 7 },
        `tydzień ${t}`);
    }
  });

  test("nie kopiuje odczuć ani nadpisanego ciężaru", () => {
    const wejscie = planTestowy();
    wejscie.sloty[1]!.tygodnie = {
      1: { serie: 4, rpe: 7, feedback: "za łatwe", ciezarOverride: 50 },
      3: { feedback: "za trudne" },
    };
    const plan = skopiujTydzien(wejscie, 1);
    const s = slot(plan, "D1-S02");

    assert.equal(s.tygodnie![2]!.feedback, undefined, "odczucie z T1 nie jedzie do T2");
    assert.equal(s.tygodnie![2]!.ciezarOverride, undefined);
    assert.equal(s.tygodnie![3]!.feedback, "za trudne", "cudze odczucie zostaje na miejscu");
    assert.equal(s.tygodnie![3]!.serie, 4, "a szkielet i tak się nadpisuje");
    assert.equal(s.tygodnie![1]!.feedback, "za łatwe", "źródłowy tydzień bez zmian");
  });
});

/*
 * 29.12.2026: jedna cięższa seria w T1 po „»” podnosiła ciężar w każdym tygodniu
 * (87,5 zamiast 80 w T6), a po „wpisz progresję” nie podnosiła wcale.
 */
describe("wpisy klienta należą do swojego tygodnia", () => {
  const WPISY = {
    feedback: "za łatwe", ciezarKlienta: { kg: 60, cwiczenieId: "EX-0016" }, topSetKlienta: { kg: 90 },
    sygnalCiezaru: "za łatwe", wliczoneW1RM: "za łatwe",
    wynikWidelek: { cwiczenieId: "EX-0016", serie: [{ ciezar: 60, powtorzenia: 8 }] },
  } as const;

  test("żaden nie jedzie z „»” do innych tygodni i żaden nie ginie", () => {
    assert.deepEqual(Object.keys(WPISY).sort(), [...POLA_KLIENTA].sort(), "nowe pole klienta — dopisz je tutaj");
    const plan = planTestowy();
    plan.sloty[1]!.tygodnie = { 1: { serie: 4, ...WPISY }, 3: { serie: 2, ...WPISY } } as never;
    const zT1 = slot(skopiujTydzien(plan, 1, "D1-S02"), "D1-S02").tygodnie!;
    assert.deepEqual([zT1[1], zT1[2], zT1[3]], [{ serie: 4, ...WPISY }, { serie: 4 }, { serie: 4, ...WPISY }]);
    const zT2 = slot(skopiujTydzien(plan, 2, "D1-S02"), "D1-S02").tygodnie!;
    assert.deepEqual([zT2[1], zT2[3]], [WPISY, WPISY], "z pustego tygodnia: wpisy zostają");
    const poProgresji = slot(zastosujProgresje(plan), "D1-S02").tygodnie!;
    for (const t of [1, 3] as const) for (const [k, v] of Object.entries(WPISY)) {
      assert.deepEqual((poProgresji[t] as Record<string, unknown>)[k], v, `T${t}: ${k}`);
    }
  });

  for (const [nazwa, wpis] of [
    ["cięższa seria", { sygnalCiezaru: "za łatwe" }], ["lżejsza seria", { sygnalCiezaru: "za trudne" }],
    ["ocena wliczona już w 1RM", { feedback: "za łatwe", wliczoneW1RM: "za łatwe" }],
  ] as const) {
    test(`${nazwa} w T1: ciężary po „»” i po „wpisz progresję” takie same jak bez nich`, () => {
      const plan = planTestowy();
      plan.sloty[1]!.tygodnie = { 1: { ...wpis } };
      plan.serieMaksymalne = [{ cwiczenieId: WIOSLOWANIE.id, ciezar: 100, powtorzenia: 1 }];
      const kg = (p: Plan) => przeliczPlan(p).tygodnie.map((t) => t.sloty.find((s) => s.positionId === "D1-S02")!.ciezar);
      const wzor = kg(plan);
      assert.ok(wzor.every((x) => typeof x === "number"), String(wzor));
      assert.deepEqual(kg(zastosujProgresje(plan)), wzor);
      assert.deepEqual(kg(skopiujTydzien(plan, 1, "D1-S02")), wzor);
      assert.deepEqual(kg(skopiujTydzien(plan, 2, "D1-S02")), wzor);
    });
  }
});

describe("podmiana ćwiczenia od wybranego tygodnia (02.01.2027)", () => {
  // Wiosłowanie do T4, od T5 przysiad z własnym 1RM.
  const PRZYSIAD_ID = "EX-0010";
  const podmieniony = (): Plan => {
    const plan = planTestowy();
    plan.serieMaksymalne = [{ cwiczenieId: WIOSLOWANIE.id, ciezar: 100, powtorzenia: 1 }];
    plan.sloty[1]!.tygodnie = Object.fromEntries([5, 6].map((t) =>
      [t, { cwiczenieIdOverride: PRZYSIAD_ID, oneRMReczny: 150 }])) as never;
    return plan;
  };
  const wiersz = (p: Plan) => przeliczPlan(p).tygodnie.map((t) => {
    const s = t.sloty.find((x) => x.positionId === "D1-S02")!;
    return `${s.cwiczenie!.id} ${s.serie}×${s.powtorzenia} @${s.rpe} ${s.ciezar}`;
  });

  test("„wpisz progresję” niczego nie zmienia — każdy tydzień dostaje liczby swojego ćwiczenia", () => {
    const wzor = wiersz(podmieniony());
    assert.deepEqual(wzor.map((x) => x.split(" ")[0]), [...Array(4).fill(WIOSLOWANIE.id), PRZYSIAD_ID, PRZYSIAD_ID]);
    assert.deepEqual(wiersz(zastosujProgresje(podmieniony())), wzor);
    assert.deepEqual(wiersz(zastosujProgresje(podmieniony(), undefined, { tylkoBoje: true })), wzor);
  });

  test("„»” nie zdejmuje podmiany i nie przenosi jej na zrobione tygodnie", () => {
    for (const zrodlo of [1, 5] as const) {
      const po = skopiujTydzien(podmieniony(), zrodlo, "D1-S02");
      assert.deepEqual(wiersz(po).map((x) => x.split(" ")[0]),
        [...Array(4).fill(WIOSLOWANIE.id), PRZYSIAD_ID, PRZYSIAD_ID], `„»” z T${zrodlo}`);
      assert.ok(wiersz(po).every((x) => /\d$/.test(x)), `ciężar w każdym tygodniu: ${wiersz(po)}`);
    }
  });
});

describe("plan, którego trener nie wypełnił", () => {
  /**
   * Zgłoszone z prawdziwego użycia, nie wymyślone.
   *
   * Trener wybrał ćwiczenia, wysłał plan i otworzył go na tablecie. Bój główny
   * pokazał `1 × 6` — jedną serię. Silnik miał w tym miejscu liczby wzięte
   * znikąd: jedna seria i sześć powtórzeń dla boju, trzy serie i RPE 8 dla
   * reszty. Dla akcesoriów wychodziło to przypadkiem na szablon, dla boju —
   * nie: szablon mówi w T1 sześć serii po sześć powtórzeń na RPE 6,5.
   *
   * Dla klienta nie ma czegoś takiego jak „wartość domyślna". Na jego telefonie
   * każda liczba jest poleceniem do wykonania.
   */
  test("bój główny nigdy nie schodzi do jednej serii", () => {
    const wynik = przeliczPlan(planTestowy());
    for (const t of wynik.tygodnie) {
      const boj = t.sloty.find((s) => s.lp === "A1." && s.cwiczenie)!;
      assert.equal(boj.serie, PROGRESJA_BOJU["objętość"][t.tydzien - 1]!.serie,
        `T${t.tydzien}: bój główny ma ${boj.serie} serii zamiast szablonowych`);
      assert.ok(boj.serie >= 4, `T${t.tydzien}: ${boj.serie} serii to nie jest plan`);
    }
  });

  test("cykl na intensywność liczy bój z drugiej kolumny szablonu", () => {
    // Droga, którą trener idzie naprawdę: zakłada nowy cykl z poprzedniego,
    // przestawia część planu i nic nie wpisuje. Bój ma wtedy wyjść z cz.2.
    const plan = { ...planTestowy(), czescPlanu: "intensywność" as const };
    const wynik = przeliczPlan(plan);
    const boj = (t: number) => wynik.tygodnie[t - 1]!.sloty.find((x) => x.lp === "A1." && x.cwiczenie)!;
    assert.equal(`${boj(1).serie}×${boj(1).powtorzenia}@${boj(1).rpe}`, "6×4@7");
    assert.equal(`${boj(6).serie}×${boj(6).powtorzenia}@${boj(6).rpe}`, "6×2@8");
    // Ciężar idzie za tym sam: mniej powtórzeń przy wyższym RPE to wyższy %1RM.
    const naObjetosc = przeliczPlan(planTestowy());
    assert.ok((boj(6).ciezar as number) > (naObjetosc.tygodnie[5]!.sloty
      .find((x) => x.lp === "A1." && x.cwiczenie)!.ciezar as number),
      "T6 na intensywność musi być cięższe niż T6 na objętość");
  });

  test("przycisk progresji niczego nie zmienia — tylko pokazuje", () => {
    // Najmocniejsza postać tej samej zasady: liczba niewpisana i liczba
    // wpisana przyciskiem mają być tą samą liczbą. Gdy się rozjadą, trener
    // widzi w konsoli co innego niż klient na telefonie — a to jest dokładnie
    // ta pułapka, przez którą arkusz pokazywał kiedyś inne ciężary niż konsola.
    zgodneObiePlany(planTestowy());
    // To samo dla kontynuacji — przycisk musi znać tę samą kolumnę szablonu,
    // co automat. Gdyby znał tylko cz.1, kliknięcie zmieniłoby plan zamiast
    // go pokazać, i to po cichu.
    zgodneObiePlany({ ...planTestowy(), czescPlanu: "intensywność" });
  });

  function zgodneObiePlany(wejscie: Plan): void {
    const goly = przeliczPlan(wejscie);
    const wypelniony = przeliczPlan(zastosujProgresje(wejscie));

    for (const [i, t] of goly.tygodnie.entries()) {
      for (const s of t.sloty) {
        if (!s.cwiczenie) continue;
        const po = wypelniony.tygodnie[i]!.sloty.find((x) => x.positionId === s.positionId)!;
        assert.deepEqual(
          { serie: s.serie, powtorzenia: s.powtorzenia, rpe: s.rpe, ciezar: s.ciezar },
          { serie: po.serie, powtorzenia: po.powtorzenia, rpe: po.rpe, ciezar: po.ciezar },
          `T${t.tydzien} ${s.lp} ${s.cwiczenie.nazwa}`);
      }
    }
  }

  test("wpisana liczba zawsze wygrywa z szablonem", () => {
    // Druga strona umowy: szablon jest podkładem, nie nadpisywaczem.
    const plan = planTestowy();
    plan.sloty.find((s) => s.positionId === "D1-S01")!.tygodnie = {
      1: { serie: 2, powtorzenia: 12, rpe: 9 },
    } as Plan["sloty"][number]["tygodnie"];

    const boj = przeliczPlan(plan).tygodnie[0]!.sloty.find((s) => s.lp === "A1.")!;
    assert.equal(boj.serie, 2);
    assert.equal(boj.powtorzenia, 12);
    assert.equal(boj.rpe, 9);
  });
});

describe("kopiowanie tygodnia na jedno ćwiczenie", () => {
  /**
   * Kopiowanie obejmowało kiedyś cały plan. Trener sprawdził, co to robi,
   * i nazwał rzecz po imieniu: rozniesienie jednego tygodnia na pozostałe
   * to sześć identycznych tygodni, czyli blok bez progresji. Dla jednego
   * ćwiczenia bywa potrzebne; dla całego cyklu nie ma zastosowania.
   */
  test("rusza wskazane ćwiczenie i zostawia resztę", () => {
    const plan = zastosujProgresje(planTestowy());
    const wynik = skopiujTydzien(plan, 1, "D1-S01");

    const boj = slot(wynik, "D1-S01");
    for (const t of [2, 3, 4, 5, 6] as const) {
      assert.deepEqual(boj.tygodnie![t], boj.tygodnie![1],
        `T${t} boju głównego miał dostać parametry z T1`);
    }

    // Sąsiad z tego samego dnia ma zostać przy swojej progresji.
    const sasiad = slot(wynik, "D1-S02");
    assert.notDeepEqual(sasiad.tygodnie![4], sasiad.tygodnie![1],
      "akcesorium nie miało być ruszone — drugi blok ma inne RPE");
    assert.deepEqual(sasiad.tygodnie, slot(plan, "D1-S02").tygodnie);
  });

  test("bez wskazania rusza cały plan — i dlatego konsola tego nie robi", () => {
    // Zachowanie zostaje w silniku, ale droga przez API wymaga wskazania
    // ćwiczenia. Ten test pilnuje, żeby różnica między jednym a drugim
    // była widoczna, a nie domyślna.
    const plan = zastosujProgresje(planTestowy());
    const wszystko = skopiujTydzien(plan, 1);
    const sasiad = slot(wszystko, "D1-S02");
    assert.deepEqual(sasiad.tygodnie![4], sasiad.tygodnie![1]);
  });

  test("oceny klienta przeżywają kopiowanie jednego ćwiczenia", () => {
    const plan = zastosujProgresje(planTestowy());
    slot(plan, "D1-S01").tygodnie![2] = {
      ...slot(plan, "D1-S01").tygodnie![2], feedback: "za łatwe",
    };
    const wynik = skopiujTydzien(plan, 1, "D1-S01");
    assert.equal(slot(wynik, "D1-S01").tygodnie![2]!.feedback, "za łatwe");
  });
});

/*
 * Po zmianie „Części planu" konsola pyta, czy przepisać liczby boju
 * (27.09.2026). Przepisuje wtedy wyłącznie boje — ręczne poprawki przy
 * akcesoriach zostają.
 */
describe("progresja tylko boju głównego", () => {
  test("bój dostaje liczby nowej części, akcesorium zostaje z ręczną poprawką", () => {
    const LP = ["A1.", "B1."];
    const plan = {
      nazwa: "x", trybAkcesoriow: "trzymaj z bloku" as const, czescPlanu: "objętość" as const,
      serieMaksymalne: [], topSety: [],
      sloty: LP.map((lp, i) => ({ positionId: `D1-S0${i + 1}`, dzien: 1, lp,
        cwiczenieId: ["EX-0010", "EX-0016"][i]!, kategoriaSzkieletu: null, tygodnie: {} as any })),
    };
    const wpisana = zastosujProgresje(plan as any);
    wpisana.sloty[1]!.tygodnie[2]!.rpe = 7;              // ręczna poprawka przy akcesorium
    const cz2 = zastosujProgresje({ ...wpisana, czescPlanu: "intensywność" }, undefined, { tylkoBoje: true });
    assert.deepEqual([1, 6].map((t) => {
      const p = cz2.sloty[0]!.tygodnie[t as 1]!;
      return [p.serie, p.powtorzenia, p.rpe];
    }), [[6, 4, 7], [6, 2, 8]], "bój z kolumny intensywności");
    assert.equal(cz2.sloty[1]!.tygodnie[2]!.rpe, 7, "akcesorium nietknięte");
  });
});
