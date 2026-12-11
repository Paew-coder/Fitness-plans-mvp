/**
 * Sztuczny biegacz na bieżni (05.12.2026) — do testów analizy biegu i do
 * przeglądu ekranu, bez MediaPipe i bez filmu. Kamera z boku, biegacz zwrócony
 * w prawo, znane wartości: kadencja, wysunięcie pięty przed linię bioder
 * w pierwszym kontakcie, podskakiwanie bioder.
 */
import { nowaSesja } from "../public/ruch/sesja.js";
import { INDEKS, LANDMARKI } from "../public/ruch/szkielet.js";

export type OpcjeBiegu = {
  fps?: number; sekundy?: number; kadencja?: number; podporaUlamek?: number;
  /** Kostka przed biodrami w pierwszym kontakcie (px); pięta 15 px za kostką. */
  kostkaPrzedPx?: number;
  /** Podskakiwanie bioder — amplituda (px), od szczytu do dołu 2 ×. */
  amplitudaBioderPx?: number;
  /** Klatki, w których model „zamienił” nogi (do testu poprawki). */
  zamienione?: number[];
  /** Dodatkowe opadanie bioder przy kontakcie prawej nogi (px) — asymetria. */
  wiecejPrawaPx?: number;
  /** Biegacz zwrócony w lewo (obraz odbity). */
  wLewo?: boolean;
  /** Model pomylił twarz: nos za uszami (kierunek z twarzy wyszedłby odwrotny). */
  twarzOdwrotnie?: boolean;
};

export const W = 1280, H = 720, PODLOZE = 600, BIODRA_X = 640, BIODRA_Y = 302, UDO = 150, PODUDZIE = 150;

export function sztucznyBieg(o: OpcjeBiegu = {}) {
  const { fps = 120, sekundy = 4, kadencja = 170, podporaUlamek = 0.36, kostkaPrzedPx = 70,
    amplitudaBioderPx = 12, zamienione = [], wiecejPrawaPx = 0, wLewo = false, twarzOdwrotnie = false } = o;
  const T = 120 / kadencja; // jeden pełny cykl (dwa kroki), s
  const sesja = nowaSesja({ cwiczenie: "bieg", wideo: { nazwa: "sztuczny-bieg.mp4", szerokosc: W, wysokosc: H, czasTrwania: sekundy * 1000 },
    analiza: { biblioteka: "sztuczna", model: "brak" } });
  const kostkaZaPx = 80;
  const stopa = (t: number, przesuniecie: number) => {
    const faza = ((t / T + przesuniecie) % 1 + 1) % 1;
    if (faza < podporaUlamek) {
      const u = faza / podporaUlamek;
      return { x: BIODRA_X + kostkaPrzedPx - u * (kostkaPrzedPx + kostkaZaPx), uniesienie: 0, palceWGore: u < 0.08 ? 15 : 0 };
    }
    const v = (faza - podporaUlamek) / (1 - podporaUlamek);
    // Przed lądowaniem stopa zadarta (palce w górę), jak przy lądowaniu na pięcie.
    return { x: BIODRA_X - kostkaZaPx + v * (kostkaPrzedPx + kostkaZaPx), uniesienie: 90 * Math.sin(Math.PI * v),
      palceWGore: v > 0.85 ? 15 : 0 };
  };
  const n = Math.round(sekundy * fps);
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    // Biodra najniżej w połowie podpory każdej nogi.
    const fazaKroku = ((t - (podporaUlamek * T) / 2) / (T / 2)) * 2 * Math.PI;
    const prawaPodpora = (((t / T + 0.5) % 1) + 1) % 1 < podporaUlamek;
    const yBioder = BIODRA_Y + amplitudaBioderPx * Math.cos(fazaKroku) + (prawaPodpora ? wiecejPrawaPx * Math.max(0, Math.cos(fazaKroku)) : 0);
    const punkty: Record<string, [number, number]> = {};
    for (const [s, przes] of [["left", 0], ["right", 0.5]] as const) {
      const f = stopa(t, przes);
      const kostka = { x: f.x, y: PODLOZE - 12 - f.uniesienie };
      const dx = kostka.x - BIODRA_X, dy = kostka.y - yBioder;
      const d = Math.min(Math.hypot(dx, dy), UDO + PODUDZIE - 0.5);
      const h = Math.sqrt(UDO * UDO - (d / 2) ** 2);
      const [px, py] = [-dy / Math.hypot(dx, dy), dx / Math.hypot(dx, dy)];
      const [kx, ky] = px > 0 ? [px, py] : [-px, -py]; // kolano do przodu
      punkty[`${s}_hip`] = [BIODRA_X, yBioder];
      punkty[`${s}_knee`] = [BIODRA_X + dx / 2 + kx * h, yBioder + dy / 2 + ky * h];
      punkty[`${s}_ankle`] = [kostka.x, kostka.y];
      punkty[`${s}_heel`] = [kostka.x - 15, PODLOZE - f.uniesienie];
      punkty[`${s}_foot_index`] = [kostka.x + 45, PODLOZE - f.uniesienie - f.palceWGore];
      const bark: [number, number] = [BIODRA_X + 23, yBioder - 260];
      punkty[`${s}_shoulder`] = bark;
      punkty[`${s}_elbow`] = [bark[0] + (s === "left" ? -30 : 30), bark[1] + 90];
      punkty[`${s}_wrist`] = [bark[0] + (s === "left" ? -5 : 60), bark[1] + 140];
      for (const r of ["pinky", "index", "thumb"]) punkty[`${s}_${r}`] = [punkty[`${s}_wrist`][0] + 8, punkty[`${s}_wrist`][1] + 10];
    }
    const glowa: [number, number] = [BIODRA_X + 40, yBioder - 340];
    punkty.nose = [glowa[0] + (twarzOdwrotnie ? -40 : 22), glowa[1]];
    for (const id of ["left_ear", "right_ear"]) punkty[id] = [glowa[0] - 10, glowa[1] - 4];
    for (const id of ["left_eye_inner", "left_eye", "left_eye_outer", "right_eye_inner", "right_eye", "right_eye_outer"]) {
      punkty[id] = [glowa[0] + 14, glowa[1] - 8];
    }
    punkty.mouth_left = [glowa[0] + 16, glowa[1] + 14];
    punkty.mouth_right = [glowa[0] + 16, glowa[1] + 14];
    if (zamienione.includes(i)) {
      for (const r of ["knee", "ankle", "heel", "foot_index"]) {
        [punkty[`left_${r}`], punkty[`right_${r}`]] = [punkty[`right_${r}`]!, punkty[`left_${r}`]!];
      }
    }
    sesja.klatki.push({
      i, t: Math.round(t * 10000) / 10,
      p: LANDMARKI.map((l: { id: string }) => {
        const [x, y] = punkty[l.id]!;
        return [(wLewo ? W - x : x) / W, y / H, 0, 0.95, 0.95];
      }),
      w: null,
    });
  }
  void INDEKS;
  return sesja;
}
