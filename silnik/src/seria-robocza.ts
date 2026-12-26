/**
 * Która z wpisanych serii mówi, na czym klient naprawdę pracował.
 *
 * Do 26.12.2026 stało to w `konsola/serie-wykonane.ts`. Widełki (`widelki.ts`)
 * liczą z tego ciężar kolejnego tygodnia, więc reguła przeszła do silnika —
 * konsola korzysta z tej samej, jednej.
 */
export type SeriaZapisana = {
  ciezar: number | null;
  powtorzenia: number | null;
};

/**
 * Seria, która idzie do 1RM: najcięższa, a przy równym ciężarze — z większą
 * liczbą powtórzeń. Ostatnia byłaby zwykle najsłabsza, bo zmęczona.
 *
 * Gdy żadna seria nie ma kompletu, bierzemy to, co jest: ćwiczenie na masie
 * ciała ma same powtórzenia i ta liczba też jest coś warta dla trenera.
 */
export function najciezsza(serie: readonly SeriaZapisana[]): SeriaZapisana | null {
  const wazne = serie.filter((s) => s.ciezar !== null || s.powtorzenia !== null);
  if (wazne.length === 0) return null;
  const pelne = wazne.filter((s) => s.ciezar !== null && s.powtorzenia !== null);
  const pula = pelne.length > 0 ? pelne : wazne;
  return pula.reduce((a, b) => {
    const ka = a.ciezar ?? 0, kb = b.ciezar ?? 0;
    if (kb !== ka) return kb > ka ? b : a;
    return (b.powtorzenia ?? 0) > (a.powtorzenia ?? 0) ? b : a;
  });
}

/**
 * Seria, z której liczy się 1RM do końca planu (`kalibracja.ts`): ciężar
 * zrobiony w **największej liczbie serii**, przy remisie — ten późniejszy
 * (rozgrzanie się albo zejście z ciężaru kończy się tym, przy czym klient
 * został). Powtórzenia — najwięcej przy tym ciężarze.
 *
 * Trener, 12.11.2026: „miało być 107,5 kg × 3, robiłem na 103, bo było za
 * ciężko — wpisałem wszystkie serie, a kolejny tydzień pokazuje 110”. Seria
 * 105 + cztery po 103 szła do 1RM jako 105 (najcięższa) — plan zszedł tylko
 * o tyle, ile ta jedna próba. Najcięższa zostaje tam, gdzie chodzi o siłę
 * (propozycja 1RM na kolejny cykl, `ciezarWykonany`).
 */
export function seriaRobocza(serie: readonly SeriaZapisana[]): SeriaZapisana | null {
  const pelne = serie.filter((s) => s.ciezar !== null && s.powtorzenia !== null);
  if (pelne.length === 0) return najciezsza(serie);
  const ile = new Map<number, number>();
  for (const s of pelne) ile.set(s.ciezar!, (ile.get(s.ciezar!) ?? 0) + 1);
  const najczesciej = Math.max(...ile.values());
  // Remis — ciężar, który pojawił się najpóźniej.
  const ciezar = [...pelne].reverse().find((s) => ile.get(s.ciezar!) === najczesciej)!.ciezar!;
  const powtorzenia = Math.max(...pelne.filter((s) => s.ciezar === ciezar).map((s) => s.powtorzenia!));
  return { ciezar, powtorzenia };
}
