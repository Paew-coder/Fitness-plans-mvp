/**
 * Martwy ciąg, RDL, wykroki, wyciskanie nad głowę w analizie ruchu (26.12.2026).
 * Sztuczne sylwetki o znanej geometrii (`narzedzia/sztuczne-cwiczenia.ts`):
 * liczba powtórzeń, kąty w chwilach powtórzenia, noga z przodu, zapis i CSV.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  BARKI, NAD_GLOWA, SKLON, STANIE, sztuczneNagranie, typowyFilm, ZIEMIA, type Etap, type Opcje,
} from "../narzedzia/sztuczne-cwiczenia.ts";
import { CWICZENIA_ANALIZY } from "../analizy-biegu.ts";
import { miaryProfilu, sredniaMiary, wartoscMiary, zeSrodkiem } from "../public/ruch/cwiczenia/miary.js";
import { zygzak } from "../public/ruch/cwiczenia/powtorzenia.js";
import { stronaBlizejKamery } from "../public/ruch/geometria.js";
import { podsumowanieRuchu } from "../public/ruch/podsumowanie-ruchu.js";
import { katySesji, seria } from "../public/ruch/przebieg.js";
import { LANDMARKI } from "../public/ruch/szkielet.js";
import { PROFIL, PROFILE, przebiegProfilu } from "../public/ruch/profile.js";
import { doCSVMiar, doJSON, zJSON } from "../public/ruch/sesja.js";

const NOWE = ["martwy-ciag", "rdl", "wykroki", "wyciskanie-nad-glowe"] as const;

function analiza(id: string, etapy: Etap[], o: Opcje = {}, strona?: "L" | "P") {
  const sesja = sztuczneNagranie(id, etapy, o);
  const profil = PROFIL[id];
  const katy = katySesji(sesja);
  const s = strona ?? stronaBlizejKamery(sesja.klatki);
  const p = przebiegProfilu(profil, katy, s, sesja);
  return { sesja, profil, katy, uwagi: p.uwagi, powt: profil.podsumowanie(sesja, katy, s, p.powtorzenia) as any[] };
}
const okolo = (v: number | null, cel: number, tol = 3) =>
  assert.ok(v !== null && Math.abs(v - cel) <= tol, `${v} ≠ ${cel} (±${tol})`);
const razy = (n: number, e: Etap[]): Etap[] => Array.from({ length: n }, () => e).flat();

describe("liczenie powtórzeń — wspólne", () => {
  test("zygzak: na przemian dołki i szczyty, mniejsze ruchy niż próg pominięte, brzegi nagrania liczą się", () => {
    const p = zygzak([10, 9, 0, 4, 1, 20, 18, 19, 2, null, 3, 21], 8);
    assert.deepEqual(p.map((x) => [x.i, x.rodzaj]), [[0, "szczyt"], [2, "dolek"], [5, "szczyt"], [8, "dolek"], [11, "szczyt"]]);
    assert.deepEqual(zygzak([5, 6, 5, 6], 8), []);
  });

  for (const id of NOWE) {
    for (const [opis, o] of [["30 kl./s", {}], ["twarzą w lewo, punkty drżą ±5 px", { przod: -1, szum: 5 }],
      ["15 kl./s, drżenie", { fps: 15, szum: 4 }], ["60 kl./s, drżenie", { fps: 60, szum: 4 }]] as [string, Opcje][]) {
      test(`${id}: 5 powtórzeń z typowego filmu — ${opis}`, () => {
        const { powt, uwagi } = analiza(id, typowyFilm(id, 5), o);
        assert.equal(powt.length, 5);
        assert.deepEqual(uwagi, []);
        for (const [n, r] of powt.entries()) {
          assert.equal(r.numer, n + 1);
          assert.ok(r.poczatek < r.srodekOd && r.srodekOd <= r.szczyt && r.szczyt <= r.srodekDo && r.srodekDo < r.koniec, JSON.stringify(r));
          assert.ok(n === 0 || r.poczatek >= powt[n - 1].koniec, "powtórzenia nie zachodzą na siebie");
          assert.equal(r.uwaga, null);
        }
      });
    }

    test(`${id}: samo stanie i drobne ruchy — zero powtórzeń; brak sylwetki — bez błędu`, () => {
      assert.equal(analiza(id, [[2, STANIE], [0.5, { a: 5, b: 8, c: 6 }], [0.5, STANIE]], { szum: 5 }).powt.length, 0);
      assert.equal(analiza(id, [[1, STANIE]], { widocznosc: () => null }).powt.length, 0);
    });

    test(`${id}: zgubiona sylwetka na 5 klatek w ruchu nie rozcina powtórzenia`, () => {
      const { powt } = analiza(id, typowyFilm(id, 3), { widocznosc: (i) => (i % 47 < 5 && i > 30 ? null : undefined) });
      assert.equal(powt.length, 3);
    });
  }
});

describe("martwy ciąg", () => {
  test("zaczyna się od dołu: start, kolana, góra; czasy w górę i w dół osobno", () => {
    const { powt } = analiza("martwy-ciag", typowyFilm("martwy-ciag", 3));
    for (const { wartosci: w, czasy, klatki } of powt) {
      okolo(w.start_biodro, 145); okolo(w.start_kolano, 85); okolo(w.start_tulow, 75); okolo(w.start_golen, 15);
      okolo(w.gora_biodro, 1); okolo(w.gora_kolano, 2); okolo(w.gora_tulow, 0, 1);
      assert.ok(klatki.start < klatki.kolana && klatki.kolana < klatki.gora);
      okolo(czasy.wGore, 1.15, 0.1); okolo(czasy.naGorze, 0.45, 0.1); okolo(czasy.wDol, 1, 0.1);
      assert.ok(w.tulowDoKolan < 0, "tułów prostował się od początku");
      assert.ok(w.biodraBarki < 1);
      okolo(w.start_dlonie, 99, 2);
    }
  });

  test("biodra najpierw: tułów kładzie się do kolan, biodra podnoszą się szybciej niż barki", () => {
    // Najpierw prostują się kolana, a tułów kładzie z 60° na 72° — dłonie są wtedy przy kolanach; potem wyprost bioder.
    const nisko = { a: 20, b: 80, c: 60 }, biodraWGore = { a: 5, b: 35, c: 72 };
    const { powt } = analiza("martwy-ciag", [[0.5, nisko], ...razy(2, [[0.7, biodraWGore], [1, STANIE], [0.3, STANIE], [1, nisko], [0.4, nisko]] as Etap[])]);
    assert.equal(powt.length, 2);
    for (const { wartosci: w } of powt) {
      assert.ok(w.tulowDoKolan > 5, `${w.tulowDoKolan}`);
      assert.ok(w.biodraBarki > 1.3, `${w.biodraBarki}`);
    }
  });

  test("film zaczyna się już przy sztandze, a kończy na górze — ostatnie liczy się z uwagą", () => {
    const { powt } = analiza("martwy-ciag", [[0.5, ZIEMIA], [1, STANIE], [0.3, STANIE], [1, ZIEMIA], [0.3, ZIEMIA], [1, STANIE], [0.5, STANIE]]);
    assert.equal(powt.length, 2);
    assert.equal(powt[0].uwaga, null);
    assert.match(powt[1].uwaga, /nie pokazuje opuszczania/);
    assert.equal(powt[1].czasy.wDol, null);
  });

  test("wstanie z pustymi rękami po odłożeniu sztangi nie jest powtórzeniem; z gryfem w dłoniach — jest", () => {
    const zGryfem = { ...STANIE, dlonX: 30 }, puste = { ...STANIE, dlonX: -15 };
    const seria = razy(3, [[1, zGryfem], [0.4, zGryfem], [1, ZIEMIA], [0.4, ZIEMIA]] as Etap[]);
    for (const przod of [1, -1] as const) {
      const koniec = analiza("martwy-ciag", [[1, puste], [1, ZIEMIA], ...seria, [1, puste], [1, puste]], { przod, szum: 3 });
      assert.equal(koniec.powt.length, 3);
      assert.match(koniec.uwagi[0], /po odłożeniu sztangi/);
      assert.equal(analiza("martwy-ciag", [[1, puste], [1, ZIEMIA], ...seria, [1, zGryfem], [1, zGryfem]], { przod, szum: 3 }).powt.length, 4);
    }
  });

  test("bez zatrzymania na ziemi i z długim postojem — tak samo; próba oderwana do połowy i poprawianie ustawienia się nie liczą", () => {
    assert.equal(analiza("martwy-ciag", [[1, STANIE], [1, ZIEMIA], ...razy(4, [[0.8, STANIE], [0.7, ZIEMIA]] as Etap[])], { szum: 4 }).powt.length, 4);
    assert.equal(analiza("martwy-ciag", [[1, STANIE], [1, ZIEMIA], ...razy(2, [[1, STANIE], [1, ZIEMIA], [3, ZIEMIA]] as Etap[])], { szum: 4 }).powt.length, 2);
    const poprawka = { a: 12, b: 55, c: 70 }, polowa = { a: 6, b: 35, c: 60 };
    assert.equal(analiza("martwy-ciag", [[1, STANIE], [1, ZIEMIA], [0.4, poprawka], [0.4, ZIEMIA], [0.4, poprawka], [0.4, ZIEMIA],
      ...razy(3, [[1, STANIE], [1, ZIEMIA], [0.3, ZIEMIA]] as Etap[]), [0.6, polowa], [0.6, ZIEMIA], [0.4, ZIEMIA]]).powt.length, 3);
  });

  test("talerze zasłaniają dłonie i stopy na ziemi — powtórzenia są, zasłonięte miary puste, bez zgadywania", () => {
    const { powt } = analiza("martwy-ciag", typowyFilm("martwy-ciag", 2), { widocznosc: (_i, id) => (/wrist|heel|foot|ankle/.test(id) ? 0.2 : undefined) });
    assert.equal(powt.length, 2);
    okolo(powt[0].wartosci.start_biodro, 145);
    for (const k of ["start_dlonie", "start_golen", "torDloni", "biodraBarki", "kolana_biodro"]) assert.equal(powt[0].wartosci[k], null, k);
  });
});

describe("punkty zmyślone z wysoką pewnością (prawdziwe filmy, 26.12.2026)", () => {
  /** Przesuwa wybrane punkty w każdej klatce — jak model, który nie widzi nogi za talerzem, a wpisuje ją z pewnością 0,9. */
  const zaTalerzem = (sesja: any, co: RegExp, dx: (i: number) => number) => {
    for (const k of sesja.klatki) LANDMARKI.forEach((l: any, nr: number) => { if (co.test(l.id)) k.p[nr][0] += dx(k.i); });
    return sesja;
  };
  const policz = (id: string, sesja: any) => {
    const katy = katySesji(sesja);
    return PROFIL[id].podsumowanie(sesja, katy, "L", przebiegProfilu(PROFIL[id], katy, "L", sesja).powtorzenia) as any[];
  };

  for (const id of ["martwy-ciag", "rdl"]) {
    test(`${id}: goleń skacze za talerzami — miary z goleni i stopy puste z uwagą, biodro, tułów i czasy zostają`, () => {
      const powt = policz(id, zaTalerzem(sztuczneNagranie(id, typowyFilm(id, 3)), /ankle|heel|foot/, (i) => 0.08 * Math.sin(i / 5)));
      assert.equal(powt.length, 3);
      for (const r of powt) {
        assert.match(r.uwaga, /zasłonięte/);
        for (const [k, v] of Object.entries(r.wartosci)) {
          if (/kolano$|golen$|dlonie$|zmianaKolana|dlonieOdNogi/.test(k)) assert.equal(v, null, k);
          else assert.ok(Number.isFinite(v), k);
        }
        assert.equal(r.bezStopy, true);
      }
      const zSrodkiem = zeSrodkiem(PROFIL[id], powt, () => 48);
      assert.ok(Object.entries(zSrodkiem[0].wartosci).every(([k, v]) => !k.endsWith("_srodek") || v === null), "środek ciężkości nad zmyśloną stopą — pusty");
    });
  }

  test("jedna zła klatka na górze — odczyt z sąsiednich, bez uwagi", () => {
    const sesja = sztuczneNagranie("martwy-ciag", typowyFilm("martwy-ciag", 2));
    const { gora } = policz("martwy-ciag", sesja)[0].klatki;
    const [r] = policz("martwy-ciag", zaTalerzem(sesja, /ankle/, (i) => (i === gora ? 0.1 : 0)));
    assert.equal(r.uwaga, null);
    okolo(r.wartosci.gora_kolano, 2);
    okolo(r.wartosci.start_kolano, 85);
  });

  test("jedna klatka z odskokiem w każdej chwili powtórzenia nie zmienia żadnej miary", () => {
    for (const id of NOWE) {
      const film = () => sztuczneNagranie(id, typowyFilm(id, 3), { widocznoscP: 0.9 });
      const czyste = policz(id, film());
      const chwile = new Set(czyste.flatMap((r) => Object.values(r.klatki)));
      const zle = policz(id, zaTalerzem(film(), /knee|shoulder|wrist/, (i) => (chwile.has(i) ? 0.08 : 0)));
      assert.equal(zle.length, 3);
      // Odskok 0,08 obrazu to ok. 100 px — bez mediany kąty zmieniały się o 20–35°.
      for (const [nr, r] of zle.entries()) for (const [k, v] of Object.entries(r.wartosci)) {
        const przed = czyste[nr].wartosci[k];
        assert.ok(Math.abs((v as number) - przed) <= (k === "biodraBarki" ? 0.3 : 6), `${id} ${nr + 1} ${k}: ${v} zamiast ${przed}`);
      }
    }
  });

  test("film mocno skośny (stopa skrócona na obrazie) — bez miar w % stopy, reszta jest", () => {
    const sesja = sztuczneNagranie("wyciskanie-nad-glowe", typowyFilm("wyciskanie-nad-glowe", 2));
    const powt = policz("wyciskanie-nad-glowe", zaTalerzem(sesja, /foot_index/, () => -90 / 1280));
    assert.equal(powt[0].wartosci.gora_dlonie, null);
    assert.ok(Number.isFinite(powt[0].wartosci.torDloni) && Number.isFinite(powt[0].wartosci.dlonieBark));
  });
});

describe("martwy ciąg rumuński", () => {
  test("zakres w biodrze, dogięcie kolana, tułów w dole, dłonie od nogi", () => {
    const { powt } = analiza("rdl", typowyFilm("rdl", 3));
    for (const { wartosci: w, czasy } of powt) {
      okolo(w.dol_biodro, 105); okolo(w.dol_kolano, 25); okolo(w.dol_tulow, 80); okolo(w.stanie_biodro, 2);
      okolo(w.zakresBiodra, 103); okolo(w.zmianaKolana, 23);
      assert.ok(w.dlonieOdNogi > 50);
      okolo(czasy.wDol, 1.4, 0.12); okolo(czasy.wGore, 1.15, 0.12);
    }
  });

  test("podniesienie sztangi z ziemi przed serią i odłożenie po niej nie są powtórzeniami — z uwagą", () => {
    const zZiemi: Etap[] = [[1, STANIE], [1, ZIEMIA], [0.5, ZIEMIA], [1, STANIE], [0.5, STANIE]];
    const { powt, uwagi } = analiza("rdl", [...zZiemi, ...razy(4, [[1.4, SKLON], [1.2, STANIE], [0.3, STANIE]] as Etap[]), ...zZiemi], { szum: 3 });
    assert.equal(powt.length, 4);
    assert.match(uwagi[0], /dwóch skłonów/);
  });

  test("film ucięty w dole — niedokończone powtórzenie się nie liczy", () => {
    assert.equal(analiza("rdl", [[0.5, STANIE], [1.4, SKLON], [1.2, STANIE], [0.3, STANIE], [1.4, SKLON]]).powt.length, 1);
  });
});

describe("wykroki", () => {
  const dol = { krok: 260, wDol: 170 };
  // Twierdzenie cosinusów: biodro nad środkiem kroku, 190 px nad stawem skokowym, udo i podudzie po 180 px.
  const kolanoPrzednie = 180 - (Math.acos(1 - (130 ** 2 + 190 ** 2) / (2 * 180 ** 2)) * 180) / Math.PI;

  test("na zmianę: noga z przodu z obrazu w każdym powtórzeniu, kąty z niej — także gdy jest dalej od kamery", () => {
    for (const przod of [1, -1] as const) {
      const { powt } = analiza("wykroki", typowyFilm("wykroki", 4), { przod, widocznoscP: 0.7 });
      assert.deepEqual(powt.map((r) => r.noga), ["L", "P", "L", "P"]);
      for (const { wartosci: w } of powt) {
        okolo(w.dol_kolano, kolanoPrzednie, 2);
        okolo(w.dol_tulow, 0, 1);
        assert.ok(w.dol_kolanoTylne > 80);
        assert.ok(w.dol_golen > 0 && w.kolanoPalce < 0, "goleń w przód, kolano za palcami");
        okolo(w.dlugoscKroku, (260 / 360) * 100, 2);
      }
    }
  });

  test("split squat jedną nogą, stopy stoją: ta sama noga w każdym powtórzeniu, wybór „Strony ciała” jej nie zmienia", () => {
    const wKroku = { krok: 260, wDol: 60 };
    const etapy: Etap[] = [[0.6, wKroku, { noga: "P" }], ...razy(3, [[1, dol], [1, wKroku], [0.3, wKroku]] as Etap[])];
    for (const strona of ["L", "P"] as const) {
      const { powt } = analiza("wykroki", etapy, { widocznoscP: 0.7, szum: 3 }, strona);
      assert.deepEqual(powt.map((r) => r.noga), ["P", "P", "P"]);
      okolo(powt[1].wartosci.dol_kolano, kolanoPrzednie, 5);
    }
  });

  test("dalsza noga niewidoczna: powtórzenia się liczą, jej kąty puste zamiast zgadywanych", () => {
    const { powt } = analiza("wykroki", typowyFilm("wykroki", 2), { widocznoscP: 0.3 });
    assert.deepEqual(powt.map((r) => r.noga), ["L", "P"]);
    assert.equal(powt[0].wartosci.dol_kolanoTylne, null);
    assert.equal(powt[1].wartosci.dol_kolano, null);
  });

  test("model zamienia nogi na dole (prawdziwy film): przednia noga i jej kąty bez zmian", () => {
    const sesja = sztuczneNagranie("wykroki", typowyFilm("wykroki", 4), { widocznoscP: 0.7 });
    const licz = (s: typeof sesja) => {
      const katy = katySesji(s);
      return PROFIL.wykroki.podsumowanie(s, katy, "L", przebiegProfilu(PROFIL.wykroki, katy, "L", s).powtorzenia) as any[];
    };
    const dobre = licz(sesja);
    const zla = structuredClone(sesja);
    for (const r of dobre) {
      for (let i = r.srodekOd; i <= r.srodekDo; i++) {
        // Punkty 23–32 to biodra, kolana i stopy: nieparzyste — lewe, parzyste — prawe.
        const p = zla.klatki[i]!.p as unknown[];
        for (let j = 23; j < 33; j += 2) [p[j], p[j + 1]] = [p[j + 1], p[j]];
      }
    }
    const po = licz(zla);
    assert.deepEqual(po.map((r) => r.noga), ["L", "P", "L", "P"]);
    for (const [n, r] of po.entries()) {
      okolo(r.wartosci.dol_kolano, dobre[n].wartosci.dol_kolano, 1);
      okolo(r.wartosci.dol_kolanoTylne, dobre[n].wartosci.dol_kolanoTylne, 1);
    }
  });

  test("stopy obok siebie (przysiad zamiast wykroku) — nie zgaduje nogi, mówi o tym", () => {
    const { powt } = analiza("wykroki", [[0.5, STANIE], [1, { a: 25, b: 80, c: 40 }], [1, STANIE], [0.3, STANIE]]);
    assert.equal(powt[0].noga, null);
    assert.match(powt[0].uwaga, /nie widać, która noga jest z przodu/);
  });
});

describe("wyciskanie nad głowę", () => {
  test("ręce opuszczone przed serią to nie wyciskanie; łokieć, tułów w tył, dłonie nad barkiem", () => {
    const { powt } = analiza("wyciskanie-nad-glowe", typowyFilm("wyciskanie-nad-glowe", 3));
    for (const { wartosci: w } of powt) {
      assert.ok(w.start_lokiec > 150 && w.gora_lokiec < 20);
      okolo(w.gora_tulow, 4, 1); okolo(w.odchylenieMaks, 4, 1);
      okolo(w.dlonieBark, (10 / 240) * 100, 1.5);
      okolo(w.kolanoMaks, 0, 2);
    }
  });

  test("pomoc nóg widać w zgięciu kolan; film kończy się na górze — z uwagą", () => {
    const { powt } = analiza("wyciskanie-nad-glowe", [[0.6, BARKI], [0.4, { ...BARKI, a: 15, b: 20 }], [0.8, NAD_GLOWA], [0.4, NAD_GLOWA],
      [1, BARKI], [0.3, BARKI], [1, NAD_GLOWA], [0.4, NAD_GLOWA]]);
    assert.equal(powt.length, 2);
    assert.match(powt[1].uwaga, /kończy się na górze/);
    assert.ok(powt[1].wartosci.kolanoMaks < 5);
  });
});

describe("zapis i CSV z miar profilu", () => {
  test("serwer przyjmuje dokładnie te ćwiczenia, które są na liście analizy", () => {
    assert.deepEqual([...CWICZENIA_ANALIZY].sort(), PROFILE.map((p: any) => p.id).sort());
  });

  test("każda miara ma jednostkę, nazwę i niepowtarzalny klucz i kolumnę CSV; główne miary istnieją", () => {
    for (const id of NOWE) {
      const miary = miaryProfilu(PROFIL[id]);
      assert.equal(new Set(miary.map((m) => m.klucz)).size, miary.length);
      assert.equal(new Set(miary.map((m) => m.csv)).size, miary.length);
      for (const m of miary) assert.ok(m.nazwa && m.opis && !/undefined/.test(m.csv), JSON.stringify(m));
      for (const k of PROFIL[id].tabela.glowne) assert.ok(miary.some((m) => m.klucz === k), `${id}: ${k}`);
      // Każda zadeklarowana miara ma policzone pole — literówka w kluczu dawałaby ciche „—”.
      const { powt } = analiza(id, typowyFilm(id, 2), { widocznoscP: 0.9 });
      for (const m of miary) if (!m.klucz.endsWith("_srodek")) assert.ok(Number.isFinite(powt[0].wartosci[m.klucz]), `${id}: ${m.klucz}`);
    }
  });

  test("zapis u klienta: te same liczby co w tabeli, bez pustych miar, noga; 200 powtórzeń mieści się w limicie serwera", () => {
    for (const id of NOWE) {
      const { powt, profil, katy } = analiza(id, typowyFilm(id, 3), { widocznoscP: 0.9 });
      const zSrodkiem = zeSrodkiem(profil, powt, () => 48.123);
      const w = podsumowanieRuchu({ profil, powtorzenia: powt }) as any;
      assert.equal(w.liczbaPowtorzen, 3);
      assert.ok(!w.miary.some((k: string) => k.endsWith("_srodek")), "bez wybranej płci środka ciężkości nie ma w zapisie");
      for (const [n, r] of w.powtorzenia.entries()) {
        for (const [i, k] of w.miary.entries()) assert.ok(Math.abs(r.wartosci[i] - powt[n].wartosci[k]) <= 0.005, k);
        assert.equal(r.noga ?? null, id === "wykroki" ? ["L", "P"][n % 2] : null);
      }
      const duzy = podsumowanieRuchu({ profil, ujecie: "bok", strona: "L", powtorzenia: Array.from({ length: 200 }, (_, i) => zSrodkiem[i % 3]),
        serie: profil.wykres.map((nazwa: string) => ({ nazwa, wartosci: seria(katy, nazwa) })),
        ustawienia: { sztanga: { tryb: "wzorzec", punkty: Array.from({ length: 30 }, () => ({ t: 12345.6, x: 0.12345, y: 0.12345 })) } } });
      assert.equal(duzy.liczbaPowtorzen, 200);
      assert.ok(JSON.stringify(duzy).length < 15_000, `${id}: ${JSON.stringify(duzy).length} znaków`);
    }
  });

  test("CSV: jeden wiersz na powtórzenie, tyle pól co nagłówków, polski przecinek, przednia noga", () => {
    for (const id of NOWE) {
      const { sesja, profil, powt } = analiza(id, typowyFilm(id, 2), { widocznoscP: 0.9 });
      const [naglowek, ...wiersze] = doCSVMiar(sesja, profil, powt).trim().split("\r\n").map((w: string) => w.split(";"));
      assert.equal(wiersze.length, 2);
      const pole = (n: string) => wiersze[0]![naglowek!.indexOf(n)]!;
      assert.ok(wiersze.every((w) => w.length === naglowek!.length));
      assert.equal(new Set(naglowek).size, naglowek!.length);
      assert.equal(pole("cwiczenie"), id);
      assert.ok(naglowek!.every((n) => /^[a-z0-9_]+$/.test(n)), naglowek!.join(" "));
      if (id === "wykroki") assert.equal(pole("przednia_noga"), "L");
      if (id === "martwy-ciag") {
        assert.match(pole("biodro_start_st"), /^14[2-8],\d$/);
        assert.match(pole("czas_w_gore_s"), /^1,\d\d$/);
      }
    }
  });

  test("analiza zapisana do pliku i otwarta — te same powtórzenia", () => {
    const { sesja, profil, powt } = analiza("martwy-ciag", typowyFilm("martwy-ciag", 2));
    const s2 = zJSON(doJSON(sesja));
    assert.equal(s2.cwiczenie, "martwy-ciag");
    const katy = katySesji(s2);
    assert.deepEqual(profil.podsumowanie(s2, katy, "L", przebiegProfilu(profil, katy, "L", s2).powtorzenia), powt);
  });

  test("wartości słowem zamiast znaku, zmiana z plusem, średnia z zakresem", () => {
    const tulow = { jednostka: "°", kierunki: ["w przód", "w tył"] };
    assert.equal(wartoscMiary(tulow, 12.4), "12° w przód");
    assert.equal(wartoscMiary(tulow, -4), "4° w tył");
    assert.equal(wartoscMiary(tulow, -0.3), "0°");
    assert.equal(wartoscMiary({ jednostka: "°", zmiana: true }, 5), "+5°");
    assert.equal(wartoscMiary({ jednostka: "°", zmiana: true }, -5), "−5°");
    assert.equal(wartoscMiary({ jednostka: "×", miejsc: 1 }, 1.25), "1,3×");
    assert.equal(wartoscMiary(tulow, null), "—");
    assert.equal(sredniaMiary({ jednostka: "°" }, [90, null, 100]), "śr. 95° (od 90° do 100°)");
    assert.equal(sredniaMiary({ jednostka: "°" }, [90.1, 90.2]), "90°");
    assert.equal(sredniaMiary({ jednostka: "°" }, [null]), null);
    assert.equal(sredniaMiary(tulow, [-15.2, -16]), "śr. 16° w tył (od 15° do 16°)");
    assert.equal(sredniaMiary(tulow, [-3, 5]), "śr. 1° w przód (od 3° w tył do 5° w przód)");
    assert.equal(wartoscMiary({ jednostka: "°", kierunki: ["", "w tył"] }, 75), "75°");
  });
});
