/**
 * Skrzynka „Od klientów” (24.12.2026). Trener: „uprość konsolę” — zamiast
 * wchodzić w każdego klienta, żeby zobaczyć, co napisał, wszystko w jednym
 * miejscu na ekranie głównym:
 *
 * - notatki bez Twojej odpowiedzi, nowsze niż ostatnie przejrzenie klienta,
 * - nagrania bez komentarza, oceny i odpowiedzi,
 * - oceny „za trudne” z ostatnich 14 dni, nowsze niż ostatnie przejrzenie.
 *
 * „Przejrzane” jest jedno na klienta (to samo, co ustawia wejście w Analizę),
 * więc skrzynka grupuje wpisy po kliencie. Nagranie znika dopiero, gdy na nie
 * odpowiesz — przejrzenie go nie zdejmuje, jak w „Wymaga uwagi”.
 *
 * Czysta funkcja — dane podaje serwer (`serwer/uwaga.ts`, `GET /api/od-klientow`).
 */

export type WpisSkrzynki = {
  rodzaj: "notatka" | "nagranie" | "za trudne";
  planId: string;
  positionId: string;
  tydzien: number;
  /** Numer tygodnia, jak go widzi klient (deload, maksy). */
  numer: number | string;
  nazwa: string;
  lp: string;
  data: string;
  tekst?: string;
  nagranieId?: string;
};

export type GrupaSkrzynki = {
  klientId: string;
  klient: string;
  nazwaPlanu: string | null;
  wpisy: WpisSkrzynki[];
};

export type DaneKlienta = {
  klientId: string;
  klient: string;
  nazwaPlanu: string | null;
  planId: string;
  przejrzane: string | null;
  notatki: { positionId: string; tydzien: number; numer: number | string; nazwa: string; lp: string; tekst: string; data: string;
    odpowiedz: string | null }[];
  nagrania: { id: string; positionId: string; tydzien: number; numer: number | string; nazwa: string; lp: string; data: string;
    komentarz?: string | null; ocena?: string | null; odpowiedzi: unknown[] }[];
  zaTrudne: { positionId: string; tydzien: number; numer: number | string; nazwa: string; lp: string; data: string }[];
};

export const DNI_OCEN = 14;

export function skrzynkaOdKlientow(klienci: DaneKlienta[], teraz = new Date()): GrupaSkrzynki[] {
  const granicaOcen = new Date(teraz.getTime() - DNI_OCEN * 86_400_000).toISOString();
  const grupy: GrupaSkrzynki[] = [];
  for (const k of klienci) {
    const po = (data: string) => !k.przejrzane || data > k.przejrzane;
    const wspolne = (x: { positionId: string; tydzien: number; numer: number | string; nazwa: string; lp: string; data: string }) =>
      ({ planId: k.planId, positionId: x.positionId, tydzien: x.tydzien, numer: x.numer, nazwa: x.nazwa, lp: x.lp, data: x.data });
    const wpisy: WpisSkrzynki[] = [
      ...k.notatki.filter((n) => !n.odpowiedz && po(n.data))
        .map((n) => ({ rodzaj: "notatka" as const, ...wspolne(n), tekst: n.tekst })),
      ...k.nagrania.filter((n) => !n.komentarz && !n.ocena && !n.odpowiedzi.length)
        .map((n) => ({ rodzaj: "nagranie" as const, ...wspolne(n), nagranieId: n.id })),
      ...k.zaTrudne.filter((o) => o.data >= granicaOcen && po(o.data))
        .map((o) => ({ rodzaj: "za trudne" as const, ...wspolne(o) })),
    ].sort((a, b) => b.data.localeCompare(a.data));
    if (wpisy.length) grupy.push({ klientId: k.klientId, klient: k.klient, nazwaPlanu: k.nazwaPlanu, wpisy });
  }
  // Najświeższe na górze — kto napisał przed chwilą, ten pierwszy.
  return grupy.sort((a, b) => b.wpisy[0]!.data.localeCompare(a.wpisy[0]!.data));
}
