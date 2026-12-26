/**
 * Sztuczne nagrania ćwiczeń z boku (26.12.2026) — sylwetka o znanej geometrii,
 * bez MediaPipe i bez filmu. Dla testów (`testy/cwiczenia-ruchu.test.ts`)
 * i dla przeglądu ruchu.
 *
 * Ruch opisuje lista pozycji `[czas trwania w s, pozycja]` — między sąsiednimi
 * pozycjami sylwetka przechodzi płynnie. Pozycja: `a` — goleń w przód, `b` —
 * udo w tył, `c` — tułów w przód (stopnie od pionu); wtedy zgięcie kolana =
 * a + b, biodra = b + c. Ręka: domyślnie zwisa pionowo z barku.
 */
import { klatkaZWyniku, nowaSesja } from "../public/ruch/sesja.js";
import { LANDMARKI } from "../public/ruch/szkielet.js";

type P = { x: number; y: number };
export type Pozycja = {
  a?: number; b?: number; c?: number;
  /** Dłoń względem barku, w pikselach: w przód i w dół (domyślnie zwisa). */
  dlonX?: number; dlonY?: number;
  /** Wykrok: przednia stopa przed tylną i obniżenie bioder, w pikselach. */
  krok?: number; wDol?: number;
};
export type Etap = [number, Pozycja, Opis?];
/** `noga` — która noga jest z przodu w tym etapie (wykroki). */
type Opis = { noga?: "L" | "P" };

export const WYMIARY = { szerokosc: 1280, wysokosc: 720 };
export const DL = { podudzie: 180, udo: 180, tulow: 240, ramie: 120, przedramie: 110, stopa: 140 };
const rad = (st: number) => (st * Math.PI) / 180;

/** Staw pośredni między `gora` i `dol`; `strona` 1 — zgięcie wypchnięte w przód. */
export function staw(gora: P, dol: P, d1: number, d2: number, strona: number): P {
  const odl = Math.min(Math.hypot(dol.x - gora.x, dol.y - gora.y), d1 + d2 - 0.01);
  const ux = (dol.x - gora.x) / odl, uy = (dol.y - gora.y) / odl;
  const wzdluz = (d1 * d1 - d2 * d2 + odl * odl) / (2 * odl);
  const wBok = Math.sqrt(Math.max(0, d1 * d1 - wzdluz * wzdluz));
  return { x: gora.x + ux * wzdluz + uy * wBok * strona, y: gora.y + uy * wzdluz - ux * wBok * strona };
}

/** Punkty jednej klatki, osoba zwrócona w prawo, x od linii stawu skokowego (stopa podporowa). */
function sylwetka(p: Pozycja, noga: "L" | "P"): Record<string, P> {
  const { a = 0, b = 0, c = 0, krok = 0, wDol = 0 } = p;
  const kostka = { x: 0, y: 620 };
  const nogi: Record<"L" | "P", { kolano: P; kostka: P }> = {} as any;
  let biodro: P;
  if (krok || wDol) {
    biodro = { x: krok / 2, y: kostka.y - DL.podudzie - DL.udo + wDol };
    const przod = { x: krok, y: kostka.y }, tyl = { x: 0, y: kostka.y - (krok ? 25 : 0) };
    nogi[noga] = { kostka: przod, kolano: staw(biodro, przod, DL.udo, DL.podudzie, 1) };
    nogi[noga === "L" ? "P" : "L"] = { kostka: tyl, kolano: staw(biodro, tyl, DL.udo, DL.podudzie, 1) };
  } else {
    const kolano = { x: DL.podudzie * Math.sin(rad(a)), y: kostka.y - DL.podudzie * Math.cos(rad(a)) };
    biodro = { x: kolano.x - DL.udo * Math.sin(rad(b)), y: kolano.y - DL.udo * Math.cos(rad(b)) };
    nogi.L = nogi.P = { kolano, kostka };
  }
  const bark = { x: biodro.x + DL.tulow * Math.sin(rad(c)), y: biodro.y - DL.tulow * Math.cos(rad(c)) };
  const dlon = { x: bark.x + (p.dlonX ?? 0), y: bark.y + (p.dlonY ?? DL.ramie + DL.przedramie - 1) };
  const lokiec = staw(bark, dlon, DL.ramie, DL.przedramie, 1);
  const ucho = { x: bark.x + 60 * Math.sin(rad(c)), y: bark.y - 60 * Math.cos(rad(c)) };
  const px: Record<string, P> = { nose: { x: ucho.x + 25, y: ucho.y + 5 }, glowa: ucho };
  for (const [strona, s] of [["L", "left"], ["P", "right"]] as const) {
    const n = nogi[strona];
    Object.assign(px, {
      [`${s}_ear`]: ucho, [`${s}_shoulder`]: bark, [`${s}_elbow`]: lokiec, [`${s}_wrist`]: dlon,
      [`${s}_pinky`]: { x: dlon.x, y: dlon.y + 12 }, [`${s}_index`]: { x: dlon.x + 4, y: dlon.y + 12 }, [`${s}_thumb`]: dlon,
      [`${s}_hip`]: biodro, [`${s}_knee`]: n.kolano, [`${s}_ankle`]: n.kostka,
      [`${s}_heel`]: { x: n.kostka.x - 30, y: n.kostka.y + 15 }, [`${s}_foot_index`]: { x: n.kostka.x - 30 + DL.stopa, y: n.kostka.y + 15 },
    });
  }
  return px;
}

/** Powtarzalny szum — ten sam test daje zawsze ten sam wynik. */
function losowe(ziarno: number): () => number {
  let s = ziarno;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
}

export type Opcje = {
  fps?: number; /** 1 — twarzą w prawo, −1 — w lewo. */ przod?: 1 | -1; /** Szum punktów (± piksele). */ szum?: number;
  /** Widoczność strony dalszej (prawej). */ widocznoscP?: number;
  /** Zmiana klatki przed zapisem: zwraca widoczność punktu albo `null` — klatka bez sylwetki. */
  widocznosc?: (i: number, id: string) => number | null | undefined;
};

export function sztuczneNagranie(cwiczenie: string, etapy: Etap[], o: Opcje = {}): any {
  const { fps = 30, przod = 1, szum = 0, widocznoscP = 0.4 } = o;
  const { szerokosc: W, wysokosc: H } = WYMIARY;
  const sesja = nowaSesja({ cwiczenie, wideo: { nazwa: `${cwiczenie}.webm`, szerokosc: W, wysokosc: H }, analiza: { biblioteka: "sztuczna", model: "brak" } });
  const los = losowe(4711);
  let i = 0;
  const klatka = (p: Pozycja, noga: "L" | "P") => {
    const px = sylwetka(p, noga);
    let bezSylwetki = false;
    const punkty = LANDMARKI.map((l) => {
      const q = px[l.id] ?? px.nose!;
      const v = o.widocznosc?.(i, l.id);
      if (v === null) bezSylwetki = true;
      const pewnosc = v ?? (l.strona === "P" ? widocznoscP : 0.95);
      const x = W / 2 + przod * (q.x - 60) + los() * 2 * szum;
      return { x: x / W, y: (q.y + los() * 2 * szum) / H, z: 0, visibility: pewnosc, presence: pewnosc };
    });
    sesja.klatki.push(klatkaZWyniku(i, (i * 1000) / fps, bezSylwetki ? null : punkty, null));
    i++;
  };
  const klucze = ["a", "b", "c", "dlonX", "dlonY", "krok", "wDol"] as const;
  const domyslne = { a: 0, b: 0, c: 0, dlonX: 0, dlonY: DL.ramie + DL.przedramie - 1, krok: 0, wDol: 0 };
  let poprzednia: Pozycja = etapy[0]![1];
  let noga: "L" | "P" = "L";
  for (const [czas, do_, opis] of etapy) {
    noga = opis?.noga ?? noga;
    const n = Math.round(czas * fps);
    for (let k = 1; k <= n; k++) {
      const u = (1 - Math.cos((Math.PI * k) / n)) / 2;   // łagodny start i koniec
      klatka(Object.fromEntries(klucze.map((w) => {
        const od = poprzednia[w] ?? domyslne[w], cel = do_[w] ?? domyslne[w];
        return [w, od + (cel - od) * u];
      })), noga);
    }
    poprzednia = do_;
  }
  return sesja;
}

/* ── gotowe pozycje ───────────────────────────────────────────────── */

export const STANIE: Pozycja = { a: 1, b: 1, c: 0 };
/** Martwy ciąg: dłonie poniżej kolan, biodro 145°, kolano 85°. */
export const ZIEMIA: Pozycja = { a: 15, b: 70, c: 75 };
/** RDL: biodro 105°, kolano 25°. */
export const SKLON: Pozycja = { a: 0, b: 25, c: 80 };
export const BARKI: Pozycja = { dlonX: 25, dlonY: 5 };
export const NAD_GLOWA: Pozycja = { dlonX: 10, dlonY: -228, c: -4 };

const razy = (n: number, f: (i: number) => Etap[]): Etap[] => Array.from({ length: n }, (_, i) => f(i)).flat();

/** Typowy film każdego ćwiczenia: ustawienie, `n` powtórzeń, koniec. */
export function typowyFilm(id: string, n = 3): Etap[] {
  switch (id) {
    case "martwy-ciag": return [[1, STANIE], [1, ZIEMIA], [0.6, ZIEMIA],
      ...razy(n, () => [[1.2, STANIE], [0.4, STANIE], [1, ZIEMIA], [0.4, ZIEMIA]])];
    case "rdl": return [[0.8, STANIE], ...razy(n, () => [[1.5, SKLON], [0.2, SKLON], [1.2, STANIE], [0.4, STANIE]])];
    case "wykroki": return [[0.6, {}], ...razy(n, (i) => {
      const noga = i % 2 ? "P" as const : "L" as const;
      return [[1, { krok: 260, wDol: 170 }, { noga }], [0.2, { krok: 260, wDol: 170 }, { noga }], [1, {}, { noga }], [0.4, {}, { noga }]];
    })];
    case "wyciskanie-nad-glowe": return [[0.6, {}], [0.8, BARKI], [0.6, BARKI],
      ...razy(n, () => [[1, NAD_GLOWA], [0.4, NAD_GLOWA], [1, BARKI], [0.4, BARKI]])];
    default: throw new Error(`Nie ma sztucznego filmu ćwiczenia ${id}`);
  }
}
