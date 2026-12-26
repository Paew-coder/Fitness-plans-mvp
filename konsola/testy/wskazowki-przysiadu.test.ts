/**
 * Wskazówki do przysiadu — `public/ruch/wskazowki.js` (26.12.2026).
 *
 * Sztuczne sylwetki o znanej geometrii. Z boku: goleń, udo i tułów to
 * odcinki pod zadanym kątem, a pochylenie tułowia dobrane tak, żeby środek
 * ciężkości stał w zadanym miejscu stopy — jak u kogoś, kto się nie
 * przewraca. Dlatego cofnięcie kolan SAMO wymusza pochylenie tułowia,
 * dokładnie to, o czym mówi trener.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { LANDMARKI } from "../public/ruch/szkielet.js";
import { katySesji } from "../public/ruch/przebieg.js";
import { PROFIL, powtorzeniaProfilu } from "../public/ruch/profile.js";
import { doJSON, klatkaZWyniku, nowaSesja } from "../public/ruch/sesja.js";
import { srodekKlatki, srodekSesji, wzgledemStop } from "../public/ruch/srodek.js";
import { opisPowtorzen, PROGI, SPRAWDZENIA, utrzymane, wskazowkiPrzysiadu } from "../public/ruch/wskazowki.js";
import { chwileNaFilmie, PO_MS, PRZED_MS, wChwili } from "../public/ruch/wskazowki-na-filmie.js";

const W = 1280, H = 720, WYMIARY = { szerokosc: W, wysokosc: H };
const rad = (st: number) => (st * Math.PI) / 180;
const STOPA = 115;   // pięta → palce, piksele

type Poza = { a: number; b: number; c: number; pieta?: number };
type Opcje = { lewo?: boolean; widac?: (id: string, i: number) => number; dx?: number };

/** Sylwetka z boku; `a` goleń w przód, `b` udo w tył, `c` tułów w przód (° od pionu), `pieta` — ile px pięta w górze. */
function zBoku({ a, b, c, pieta = 0 }: Poza, { lewo = false, dx = 0 }: Opcje = {}) {
  const kostka = { x: 600 + dx, y: 620 - pieta * 0.8 };
  const kolano = { x: kostka.x + 180 * Math.sin(rad(a)), y: kostka.y - 180 * Math.cos(rad(a)) };
  const biodro = { x: kolano.x - 180 * Math.sin(rad(b)), y: kolano.y - 180 * Math.cos(rad(b)) };
  const bark = { x: biodro.x + 220 * Math.sin(rad(c)), y: biodro.y - 220 * Math.cos(rad(c)) };
  const glowa = { x: bark.x + 55 * Math.sin(rad(c)), y: bark.y - 55 * Math.cos(rad(c)) };
  const punkty: Record<string, { x: number; y: number }> = {
    shoulder: bark, elbow: { x: bark.x + 10, y: bark.y + 90 }, wrist: { x: bark.x + 40, y: bark.y + 10 },
    pinky: { x: bark.x + 42, y: bark.y }, index: { x: bark.x + 42, y: bark.y }, thumb: { x: bark.x + 42, y: bark.y },
    hip: biodro, knee: kolano, ankle: kostka,
    heel: { x: 570 + dx, y: 635 - pieta }, foot_index: { x: 570 + dx + STOPA, y: 635 },
  };
  return LANDMARKI.map((l) => {
    const q = punkty[l.id.replace(/^(left|right)_/, "")] ?? glowa;
    return { x: (lewo ? W - q.x : q.x) / W, y: q.y / H, z: 0, visibility: 0.95, presence: 0.95 };
  });
}

/** Pochylenie tułowia, przy którym środek ciężkości stoi w `gdzie` % stopy. */
function rownowaga(poza: Omit<Poza, "c">, gdzie: number): number {
  let [od, doK] = [-30, 100];
  for (let i = 0; i < 40; i++) {
    const c = (od + doK) / 2;
    const s = srodekKlatki(klatkaZWyniku(0, 0, zBoku({ ...poza, c }), null), WYMIARY, { model: "deleva-m", konczyny: "L" });
    if (wzgledemStop(s)! < gdzie) od = c; else doK = c;
  }
  return od;
}

/** Goleń i udo przy głębokości `g` (0 — stanie, 1 — dół). `cofniete` — kolana wracają zaraz po ruszeniu z dołu. */
const DOBRE = (g: number) => ({ a: 4 + 32 * g, b: -2 + 86 * g });
const COFNIETE = (g: number) => ({ a: 4 + 32 * Math.max(0.6 * g, (g - 0.45) / 0.55), b: -2 + 86 * g });

type Ruch = {
  powtorzen?: number; fps?: number; szum?: number; ziarno?: number; lewo?: boolean; utnij?: number;
  cofaKolana?: (n: number) => boolean;
  pieta?: (n: number, g: number) => number;
  srodek?: (n: number, g: number, wGore: boolean) => number;
  tulow?: (n: number, g: number, wGore: boolean) => number;     // dodatkowe pochylenie ponad równowagę
  widac?: (id: string, i: number) => number;
};

/** Przysiady: 0,5 s stania, 1,5 s w dół, 1,2 s w górę, 0,5 s stania — każde powtórzenie. */
function przysiady(r: Ruch = {}) {
  const { powtorzen = 3, fps = 30, szum = 0, lewo = false } = r;
  let z = r.ziarno ?? 7;
  const los = () => { z = (z * 16807) % 2147483647; return z / 2147483647; };
  const gauss = () => Math.sqrt(-2 * Math.log(los())) * Math.cos(2 * Math.PI * los());
  const sesja = nowaSesja({ cwiczenie: "przysiad", wideo: { nazwa: "test.webm", szerokosc: W, wysokosc: H }, analiza: { fps } });
  const OKRES = 3.7;
  const klatek = Math.floor((r.utnij ?? powtorzen * OKRES) * fps);
  const pamiec = new Map<string, number>();
  for (let i = 0; i < klatek; i++) {
    const t = i / fps, n = Math.floor(t / OKRES) + 1, u = t % OKRES;
    const wGore = u > 2;
    const g = u < 0.5 ? 0 : u < 2 ? (1 - Math.cos(Math.PI * (u - 0.5) / 1.5)) / 2 : u < 3.2 ? (1 + Math.cos(Math.PI * (u - 2) / 1.2)) / 2 : 0;
    const nogi = wGore && r.cofaKolana?.(n) ? COFNIETE(g) : DOBRE(g);
    const poza = { ...nogi, pieta: r.pieta?.(n, g) ?? 0 };
    const gdzie = r.srodek?.(n, g, wGore) ?? 48;
    const klucz = JSON.stringify([poza, gdzie]);
    if (!pamiec.has(klucz)) pamiec.set(klucz, rownowaga(poza, gdzie));
    const punkty = zBoku({ ...poza, c: pamiec.get(klucz)! + (r.tulow?.(n, g, wGore) ?? 0) }, { lewo })
      .map((q, j) => {
        const v = r.widac?.(LANDMARKI[j]!.id, i) ?? 0.95;
        return { ...q, x: q.x + (szum * gauss()) / W, y: q.y + (szum * gauss()) / H, visibility: v, presence: v };
      });
    sesja.klatki.push(klatkaZWyniku(i, Math.round(t * 1000), punkty, null));
  }
  return sesja;
}

/** Z przodu: `kolana` — rozstaw kolan do rozstawu stóp przy głębokości g. */
function zPrzodu(kolana: (n: number, g: number, wGore: boolean, lewa: boolean) => number, { powtorzen = 3, szum = 0, widac = (_: string) => 0.95 } = {}) {
  const sesja = nowaSesja({ cwiczenie: "przysiad", wideo: { nazwa: "przod.webm", szerokosc: W, wysokosc: H }, analiza: { fps: 30 } });
  let z = 11;
  const los = () => { z = (z * 16807) % 2147483647; return (z / 2147483647 - 0.5) * 2; };
  for (let i = 0; i < powtorzen * 111; i++) {
    const n = Math.floor(i / 111) + 1, u = (i % 111) / 30, wGore = u > 2;
    const g = u < 0.5 ? 0 : u < 2 ? (1 - Math.cos(Math.PI * (u - 0.5) / 1.5)) / 2 : u < 3.2 ? (1 + Math.cos(Math.PI * (u - 2) / 1.2)) / 2 : 0;
    const dy = 170 * g;
    const os: Record<string, [number, number]> = { shoulder: [90, 180 + dy], elbow: [110, 260 + dy], wrist: [95, 190 + dy],
      hip: [60, 400 + dy], knee: [0, 520 + 40 * g], ankle: [80, 640], heel: [80, 655], foot_index: [95, 680] };
    sesja.klatki.push(klatkaZWyniku(i, Math.round(i * 1000 / 30), LANDMARKI.map((l) => {
      const [x0, y] = os[l.id.replace(/^(left|right)_/, "")] ?? [0, 110 + dy];
      const x = /knee/.test(l.id) ? 80 * kolana(n, g, wGore, l.strona === "L") : x0;
      const v = widac(l.id);
      return { x: (640 + (l.strona === "L" ? x : -x) + szum * los()) / W, y: (y + szum * los()) / H, z: 0, visibility: v, presence: v };
    }), null));
  }
  return sesja;
}

/** Jak ekran: powtórzenia z tabeli, środek ciężkości z panelu. */
function policz(sesja: any, { strona = "L", model = "deleva-m" as string | null, obciazenie = null as any, ujecie = undefined as string | undefined, pasmo = [40, 60], progi = {} } = {}) {
  const katy = katySesji(sesja);
  const powtorzenia = PROFIL.przysiad.podsumowanie(sesja, katy, strona, powtorzeniaProfilu(PROFIL.przysiad, katy, strona));
  const srodek = model ? srodekSesji(sesja, { model, konczyny: strona, obciazenie }) : null;
  const w = wskazowkiPrzysiadu({ sesja, strona, powtorzenia, srodek, ujecie, pasmo, progi });
  return { ...w, reps: powtorzenia, ids: w.wskazowki.map((x: any) => x.id), stany: Object.fromEntries(w.sprawdzenia.map((x: any) => [x.id, x.stan])),
    teksty: Object.fromEntries(w.sprawdzenia.map((x: any) => [x.id, x.tekst])) };
}

const wPrzedziale = (v: number, od: number, doK: number, co: string) => assert.ok(v >= od && v <= doK, `${co}: ${v} poza ${od}–${doK}`);

describe("dobry przysiad — bez wskazówek", () => {
  test("z boku: cztery rzeczy z boku sprawdzone, kolana z przodu — „nie widać”", () => {
    const w = policz(przysiady());
    assert.equal(w.reps.length, 3);
    assert.deepEqual(w.ids, []);
    assert.equal(w.stan, "stabilnie");
    assert.deepEqual(w.stany, { "kolana-w-tyl": "ok", piety: "ok", "kolana-do-srodka": "nie", tulow: "ok", srodek: "ok" });
    assert.match(w.teksty["kolana-do-srodka"], /nagraj film z przodu/);
  });

  test("duże, ale stałe pochylenie tułowia (np. przy długich udach) to nie błąd", () => {
    // Płytsze zgięcie stawu skokowego — tułów w dole dużo niżej, a wstawanie równe.
    const sesja = przysiady({ srodek: () => 58 });
    const w = policz(sesja);
    assert.deepEqual(w.ids, []);
  });

  test("drżenie punktów (σ = 3 px, ok. 2% stopy) niczego nie wywołuje — 20 różnych nagrań", () => {
    for (let ziarno = 1; ziarno <= 20; ziarno++) {
      const w = policz(przysiady({ szum: 3, ziarno }));
      assert.deepEqual(w.ids, [], `ziarno ${ziarno}: ${JSON.stringify(w.wskazowki.map((x: any) => x.wiersze))}`);
    }
  });

  test("osoba zwrócona w lewo, 60 i 15 kl./s, jedno powtórzenie", () => {
    for (const r of [{ lewo: true }, { fps: 60 }, { fps: 15 }, { powtorzen: 1 }]) assert.deepEqual(policz(przysiady(r)).ids, [], JSON.stringify(r));
  });
});

describe("1. cofanie kolan na początku wstawania", () => {
  test("cofnięte kolana wymuszają pochylenie tułowia — jedna wspólna wskazówka, właściwe powtórzenia i klatka", () => {
    const w = policz(przysiady({ powtorzen: 4, cofaKolana: (n) => n === 2 || n === 4 }));
    assert.deepEqual(w.ids, ["kolana-w-tyl"]);
    const c = w.wskazowki[0]!;
    assert.deepEqual(c.powtorzenia, [2, 4]);
    assert.equal(c.widac, "w 2 z 4 powtórzeń (2, 4)");
    assert.match(c.tekst, /nie cofaj kolan/);
    assert.match(c.wiersze[0]!.tekst, /kolano cofnęło się o \d+% długości stopy \(.*tułów pochylił się jeszcze o \d+°/);
    const r = w.reps[1]!;
    wPrzedziale(c.wiersze[0]!.klatka, r.dol + 1, r.dol + 20, "klatka na początku wstawania");
    assert.ok(c.wiersze.some((x: any) => x.klatka === c.klatka));
    assert.equal(w.stany.tulow, "wskazowka");
    assert.match(w.teksty.tulow, /razem z cofaniem kolan/);
    // Środek ciężkości stoi tu z założenia w miejscu — wskazówka mówi to, co zmierzono, a nie „psuje środek ciężkości”.
    assert.match(c.srodek!, /prawie w miejscu/);
  });

  test("tak samo w lewo, przy 15 i 60 kl./s, z drżeniem i w jednym powtórzeniu", () => {
    for (const r of [{ lewo: true }, { fps: 15 }, { fps: 60 }, { szum: 3 }, { powtorzen: 1 }] as Ruch[]) {
      const w = policz(przysiady({ ...r, cofaKolana: () => true }));
      assert.deepEqual(w.ids, ["kolana-w-tyl"], JSON.stringify(r));
      // Przy drżeniu jedno powtórzenie blisko progu może wypaść.
      assert.ok(w.wskazowki[0]!.powtorzenia.length >= (r.szum ? 2 : r.powtorzen ?? 3), JSON.stringify(r));
    }
  });

  test("środek ciężkości ucieka na palce razem z cofnięciem kolan — przy tej samej wskazówce, nie osobno", () => {
    const w = policz(przysiady({ cofaKolana: () => true, srodek: (_n, g, wGore) => (wGore ? 48 + 11 * Math.sin(Math.PI * Math.min(1, (1 - g) * 1.2)) : 48) }), { pasmo: [35, 45] });
    assert.deepEqual(w.ids, ["kolana-w-tyl"]);
    assert.match(w.wskazowki[0]!.srodek!, /przesunął się na początku wstawania o \d+% długości stopy w stronę palców/);
    assert.equal(w.stany.srodek, "wskazowka");
    assert.match(w.teksty.srodek, /razem z błędem opisanym wyżej/);
  });

  test("tylko pod koniec serii — wskazówka to mówi", () => {
    const w = policz(przysiady({ powtorzen: 5, cofaKolana: (n) => n >= 4 }));
    assert.match(w.wskazowki[0]!.widac, /dopiero pod koniec serii/);
  });

  test("kolana wracają szybko, ale tak samo jak szły w zejściu, a tułów się prostuje — to nie błąd (zwykłe przy dużym ciężarze)", () => {
    const w = policz(przysiady(), { progi: { kolanoWTyl: 5 } });
    assert.deepEqual(w.ids, []);
  });
  test("bez stóp nie do sprawdzenia, i mówi dlaczego", () => {
    const w = policz(przysiady({ cofaKolana: () => true, widac: (id) => (/heel|foot/.test(id) ? 0.2 : 0.95) }));
    assert.equal(w.stany["kolana-w-tyl"], "nie");
    assert.match(w.teksty["kolana-w-tyl"], /stopy słabo widoczne/);
    // Tułów widać dalej — zostaje jego wskazówka, bez słowa o kolanach.
    assert.deepEqual(w.ids, ["tulow"]);
    assert.doesNotMatch(w.wskazowki[0]!.wiersze[0]!.tekst, /kolano/);
  });
});

describe("2. odrywanie pięt", () => {
  test("pięta w górze w dole przysiadu", () => {
    const w = policz(przysiady({ pieta: (n, g) => (n !== 2 ? 45 * Math.max(0, (g - 0.5) * 2) : 0) }));
    assert.deepEqual(w.ids, ["piety"]);
    assert.deepEqual(w.wskazowki[0]!.powtorzenia, [1, 3]);
    assert.match(w.wskazowki[0]!.wiersze[0]!.tekst, /pięta wyżej o 3\d% długości stopy/);
    wPrzedziale(w.wskazowki[0]!.klatka, w.reps[0]!.poczatek, w.reps[2]!.koniec, "klatka");
  });
  test("stopa płasko: punkt pięty i tak „podjeżdża” (do 21% stopy na prawdziwych filmach) — bez wskazówki; podniesienie na 2 klatki też", () => {
    assert.deepEqual(policz(przysiady({ pieta: (_n, g) => 24 * g })).ids, []);
    const s = przysiady();
    for (const i of [60, 61]) for (const id of ["left_heel", "right_heel"]) s.klatki[i].p[LANDMARKI.findIndex((l) => l.id === id)][1] -= 40 / H;
    assert.deepEqual(policz(s).ids, []);
  });
  test("pięta 27% stopy: razem z kostką — wskazówka; sama pięta, gdy kostka stoi — nie", () => {
    const pieta = (_n: number, g: number) => 32 * Math.min(1, g * 1.5);
    assert.deepEqual(policz(przysiady({ pieta })).ids, ["piety"]);
    const s = przysiady({ pieta });
    s.klatki.forEach((k: any) => LANDMARKI.forEach((l, i) => { if (/ankle/.test(l.id)) k.p[i][1] = 620 / H; }));
    assert.ok(!policz(s).ids.includes("piety"));
  });
  test("pięta zasłonięta w większości klatek — nie do sprawdzenia", () => {
    const w = policz(przysiady({ pieta: (_n, g) => 40 * g, widac: (id, i) => (/heel/.test(id) && i % 3 ? 0.1 : 0.95) }));
    assert.equal(w.stany.piety, "nie");
    assert.ok(!w.ids.includes("piety"));
  });
});

describe("3. koślawienie kolan — tylko z przodu", () => {
  test("kolana schodzą do środka przy wstawaniu", () => {
    const w = policz(zPrzodu((n, g, wGore) => (wGore && n !== 1 ? 1 - 0.4 * Math.sin(Math.PI * g) : 1)));
    assert.equal(w.ujecie, "przod");
    assert.deepEqual(w.ids, ["kolana-do-srodka"]);
    assert.deepEqual(w.wskazowki[0]!.powtorzenia, [2, 3]);
    assert.match(w.wskazowki[0]!.wiersze[0]!.tekst, /przy wstawaniu rozstaw kolan 0,6\d? rozstawu stóp/);
    for (const id of ["kolana-w-tyl", "piety", "tulow", "srodek"]) assert.match(w.teksty[id], /nagraj film dokładnie z boku/);
  });
  test("kolana nad stopami, szeroko, z drżeniem, i wąsko tylko w staniu — bez wskazówki", () => {
    for (const s of [zPrzodu(() => 1), zPrzodu(() => 1.2), zPrzodu(() => 1, { szum: 4 }), zPrzodu((_n, g) => 0.75 + 0.3 * g)]) {
      const w = policz(s);
      assert.deepEqual([w.ids, w.stan], [[], "stabilnie"]);
    }
  });
  test("jedno kolano do środka przy wstawaniu — wykryte i wiadomo które; przesunięcie obu w tę samą stronę to nie koślawienie", () => {
    const fala = (g: number, wGore: boolean) => (wGore ? Math.sin(Math.PI * g) : 0);
    const w = policz(zPrzodu((_n, g, wGore, lewa) => 1 - (lewa ? 0.45 * fala(g, wGore) : 0)));
    assert.deepEqual(w.ids, ["kolana-do-srodka"]);
    assert.match(w.wskazowki[0]!.wiersze[0]!.tekst, /do środka schodzi kolano lewe/);
    assert.deepEqual(policz(zPrzodu((_n, g, wGore, lewa) => 1 + (lewa ? -0.45 : 0.45) * fala(g, wGore))).ids, []);
  });
  test("wąsko tak samo w zejściu i przy wstawaniu — bez wskazówki, ale panel to mówi; bardzo wąsko — wskazówka", () => {
    const w = policz(zPrzodu((_n, g) => 1 - 0.27 * g));
    assert.deepEqual(w.ids, []);
    assert.match(w.teksty["kolana-do-srodka"], /podobnie w zejściu i przy wstawaniu — obejrzyj na filmie/);
    assert.deepEqual(policz(zPrzodu((_n, g) => 1 - 0.5 * g)).ids, ["kolana-do-srodka"]);
  });
  test("bez widocznych stóp — nie do sprawdzenia", () => {
    const w = policz(zPrzodu(() => 0.6, { widac: (id) => (/ankle/.test(id) ? 0.2 : 0.95) }));
    assert.deepEqual([w.ids, w.stan, w.stany["kolana-do-srodka"]], [[], "brak-danych", "nie"]);
  });
});

describe("4. pochylenie tułowia rośnie przy wstawaniu", () => {
  const dodatek = (_n: number, g: number, wGore: boolean) => (wGore ? 22 * Math.sin(Math.PI * Math.min(1, (1 - g) * 1.3)) : 0);
  test("tułów się pochyla, a kolana wracają równo — osobna wskazówka", () => {
    const w = policz(przysiady({ tulow: dodatek }), { model: null });
    assert.deepEqual(w.ids, ["tulow"]);
    assert.match(w.wskazowki[0]!.tekst, /klatkę i biodra w tym samym tempie/);
    assert.match(w.wskazowki[0]!.wiersze[0]!.tekst, /tułów pochylił się jeszcze o \d+° \(w dole \d+°\)/);
    assert.equal(w.stany["kolana-w-tyl"], "ok");
  });
  test("o 3° więcej — poniżej progu", () => {
    assert.deepEqual(policz(przysiady({ tulow: (_n, g, wGore) => (wGore ? 3 * Math.sin(Math.PI * Math.min(1, (1 - g) * 2)) : 0) })).ids, []);
  });
  test("co najmniej 10° więcej niż w dole — wskazówka także wtedy, gdy zejście wygląda tak samo", () => {
    const nawyk = (_n: number, g: number) => 22 * Math.sin(Math.PI * Math.min(1, (1 - g) * 1.3));
    const w = policz(przysiady({ tulow: nawyk }), { model: null });
    assert.deepEqual(w.ids, ["tulow"]);
    assert.match(w.wskazowki[0]!.dlaczego, /W zejściu ruch wygląda tak samo, więc to raczej nawyk/);
    assert.match(w.wskazowki[0]!.wiersze[0]!.tekst, /w zejściu tak samo/);
    // Prawie pionowo w dole i tak samo w obie strony — wciąż blisko pionu (prawdziwy film: 7° → 21°).
    const pionowo = policz(przysiady({ tulow: (n, g) => nawyk(n, g) - 30 * Math.min(1, g * 4) }), { model: null });
    assert.deepEqual(pionowo.ids, [], JSON.stringify(pionowo.wskazowki));
    assert.match(pionowo.teksty.tulow, /najwyżej [1-4]\d° więcej niż w dole, ale prawie tak samo jak w zejściu/);
    // 6–10° tak samo w obie strony: panel tylko to podaje.
    const mniej = policz(przysiady({ tulow: (n, g) => nawyk(n, g) / 5 }), { model: null });
    assert.deepEqual(mniej.ids, []);
    assert.match(mniej.teksty.tulow, /najwyżej [6-9]° więcej niż w dole, ale prawie tak samo jak w zejściu/);
  });
  test("bark zasłonięty — nie do sprawdzenia", () => {
    const w = policz(przysiady({ tulow: dodatek, widac: (id) => (/shoulder/.test(id) ? 0.2 : 0.95) }));
    assert.equal(w.stany.tulow, "nie");
    assert.match(w.teksty.tulow, /bark/);
  });
});

describe("środek ciężkości nad stopą", () => {
  test("ucieka na palce i na pięty bez innego błędu — osobna wskazówka", () => {
    const palce = policz(przysiady({ srodek: (_n, g) => 48 + 24 * g }));
    assert.deepEqual(palce.ids, ["srodek"]);
    assert.match(palce.wskazowki[0]!.tekst, /palce/);
    const piety = policz(przysiady({ srodek: (_n, g) => 48 - 24 * g }));
    assert.match(piety.wskazowki[0]!.tekst, /przodem stopy/);
  });
  test("stale poza pasmem (błąd punktów, nie ruch) — bez wskazówki", () => {
    assert.deepEqual(policz(przysiady(), { pasmo: [15, 35] }).ids, []);
  });
  test("środek poza stopą na dłużej (ktoś siada na krześle) — nie oceniane, zamiast wskazówki o piętach", () => {
    const w = policz(przysiady({ srodek: (_n, g) => 48 - 100 * g }));
    assert.ok(!w.ids.includes("srodek"));
    assert.equal(w.stany.srodek, "nie");
    assert.match(w.teksty.srodek, /krzesło/);
  });
  test("bez wybranej płci reszta działa, a panel mówi, co odblokuje wybór", () => {
    const w = policz(przysiady({ cofaKolana: () => true }), { model: null });
    assert.deepEqual(w.ids, ["kolana-w-tyl"]);
    assert.equal(w.wskazowki[0]!.srodek, null);
    assert.match(w.teksty.srodek, /wybierz płeć/);
  });
  test("sztanga na filmie bez kilogramów — nie wnioskuje z samego ciała", () => {
    const s = przysiady({ srodek: (_n, g) => 44 + 12 * g });
    s.sztanga = { tryb: "naklejka", prog: 0.5, parametry: {} };
    for (const k of s.klatki) k.sztanga = { x: k.p[11][0], y: k.p[11][1], pewnosc: 0.95, zrodlo: "sledzenie" };
    assert.match(policz(s).teksty.srodek, /wpisz jej ciężar i masę ciała/);
    const zKg = policz(s, { obciazenie: { kg: 60, masaCiala: 80, miejsce: "sztanga" } });
    assert.match(zKg.wskazowki[0]!.pomiar, /ciała z obciążeniem/);
  });
});

describe("dane nie wystarczają — mówi, czego brakuje", () => {
  test("skos", () => {
    const w = policz(przysiady({ cofaKolana: () => true }), { ujecie: "skos" });
    assert.deepEqual([w.stan, w.ids], ["brak-danych", []]);
    assert.match(w.powod!, /pod skosem/);
  });
  test("8 kl./s", () => {
    const w = policz(przysiady({ fps: 8, cofaKolana: () => true }));
    assert.match(w.powod!, /Za mało klatek: 8 na sekundę/);
  });
  test("film urwany w dole i w połowie wstawania", () => {
    for (const utnij of [2.0, 2.45]) assert.match(policz(przysiady({ powtorzen: 1, utnij, cofaKolana: () => true })).powod!, /Nie widać pełnego powtórzenia/);
  });
  test("strona dalej od kamery zasłonięta", () => {
    const w = policz(przysiady({ widac: (id) => (id.startsWith("right_") ? 0.2 : 0.95) }), { strona: "P" });
    assert.equal(w.stan, "brak-danych");
    assert.match(w.teksty.tulow, /wybierz stronę bliżej kamery/);
  });
  test("bez sesji", () => assert.equal(wskazowkiPrzysiadu({ sesja: null, strona: "L", powtorzenia: [] } as any).stan, "brak-danych"));
});

describe("wskazówki na obrazie", () => {
  test("hasło chwilę przed błędem i chwilę po nim, tylko w powtórzeniach z błędem; zaznaczone kolano i tułów", () => {
    const s = przysiady({ powtorzen: 4, cofaKolana: (n) => n === 2 || n === 4 });
    const w = policz(s);
    const chwile = chwileNaFilmie(w.wskazowki, s.klatki);
    assert.equal(chwile.length, 2);
    for (const r of w.wskazowki[0]!.wiersze) {
      const t = s.klatki[r.klatka].t;
      for (const [d, widac] of [[-PRZED_MS - 1, false], [-PRZED_MS, true], [0, true], [PO_MS, true], [PO_MS + 1, false]] as const) {
        assert.deepEqual(wChwili(chwile, t + d).teksty, widac ? ["Nie cofaj kolan, klatka w górę"] : [], `${d} ms`);
      }
    }
    assert.deepEqual(wChwili(chwile, s.klatki[w.wskazowki[0]!.wiersze[0]!.klatka].t).zaznacz, ["left_knee", ["left_hip", "left_shoulder"]]);
    const spokojne = s.klatki.slice(w.reps[0]!.poczatek, w.reps[0]!.koniec).filter((k: any) => wChwili(chwile, k.t).teksty.length);
    assert.equal(spokojne.length, 0, "powtórzenie 1 bez błędu — nic na obrazie");
  });
  test("dwa błędy naraz: oba hasła, ważniejsze wyżej; to samo hasło tylko raz", () => {
    const a = { od: 0, do: 100, tekst: "A", zaznacz: ["left_heel"] }, b = { od: 50, do: 150, tekst: "B", zaznacz: ["left_knee"] };
    assert.deepEqual(wChwili([a, b, { ...a, od: 60, zaznacz: [] }], 70), { teksty: ["A", "B"], zaznacz: ["left_heel", "left_knee"] });
  });
  test("każda wskazówka ma krótkie hasło", () => {
    const filmy = [przysiady({ cofaKolana: () => true }), przysiady({ pieta: (_n, g) => 45 * Math.max(0, (g - 0.5) * 2) }),
      zPrzodu((_n, g, wGore) => (wGore ? 1 - 0.4 * Math.sin(Math.PI * g) : 1)), przysiady({ srodek: (_n, g) => 48 + 35 * g })];
    const wszystkie = filmy.flatMap((s) => policz(s).wskazowki);
    assert.deepEqual([...new Set(wszystkie.map((x: any) => x.id))].sort(), ["kolana-do-srodka", "kolana-w-tyl", "piety", "srodek"]);
    for (const r of wszystkie.flatMap((x: any) => x.wiersze)) assert.ok(r.naFilmie.tekst.length <= 45 && Array.isArray(r.naFilmie.zaznacz), JSON.stringify(r));
  });
});

describe("ogólne zasady", () => {
  test("najwyżej trzy, od najważniejszej; niczego nie dopisuje do sesji (JSON badania bez zmian)", () => {
    const s = przysiady({ cofaKolana: (n) => n === 1, pieta: (_n, g) => 45 * Math.max(0, (g - 0.5) * 2) });
    const przed = doJSON(s);
    const w = policz(s);
    assert.ok(w.ids.length <= PROGI.najwyzejWskazowek.wartosc);
    assert.equal(w.ids[0], "piety", "pięty w każdym powtórzeniu przed kolanami w jednym");
    assert.ok(w.ids.includes("kolana-w-tyl"));
    assert.equal(doJSON(s), przed);
  });
  test("jedna zła klatka nie robi wskazówki", () => {
    const s = przysiady();
    const i = policz(s).reps[0]!.dol + 6;
    for (const id of ["left_knee", "left_shoulder"]) s.klatki[i].p[LANDMARKI.findIndex((l) => l.id === id)][0] += (id === "left_knee" ? -80 : 80) / W;
    assert.deepEqual(policz(s).ids, []);
  });
  test("progi mają źródło i jednostkę; próg da się nadpisać", () => {
    for (const [id, p] of Object.entries(PROGI)) assert.ok(Number.isFinite(p.wartosc) && ["badania", "praktyka", "nasz"].includes(p.zrodlo), id);
    assert.equal(SPRAWDZENIA.length, 5);
  });
  test("utrzymane: liczy najmniejszą z kolejnych klatek", () => {
    assert.deepEqual(utrzymane((i: number) => [0, 9, 0, 4, 5, 4, null][i], 0, 6, 3), { wartosc: 4, klatka: 4 });
    assert.equal(utrzymane(() => null, 0, 6, 3), null);
  });
  test("opis powtórzeń po polsku", () => {
    assert.equal(opisPowtorzen([1], 1), "w jedynym powtórzeniu");
    assert.equal(opisPowtorzen([1, 2, 3], 3), "w każdym z 3 powtórzeń");
    assert.equal(opisPowtorzen([2], 5), "tylko w powtórzeniu 2 (z 5)");
  });
});
