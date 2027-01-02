/**
 * Wpisy klienta w planie, który trener ma otwarty: jego oceny, ciężary, TOP
 * SETY i to, co serwer z nich policzył. Bez ekranu — sprawdza to test.
 */

/**
 * Pola tygodnia, które należą do klienta. Ta sama lista co `POLA_KLIENTA`
 * w `wersja-robocza.ts` na serwerze — pilnuje tego `testy/pola-klienta.test.ts`.
 */
export const POLA_KLIENTA = ["feedback", "ciezarKlienta", "topSetKlienta", "sygnalCiezaru", "wliczoneW1RM", "wynikWidelek"];

/**
 * Wpisy klienta ze `skad` na `dokad` — tydzień po tygodniu. Zwraca `dokad`.
 *
 * Przy tym samym ćwiczeniu pola mają być dokładnie takie jak w `skad`: czego
 * tam nie ma, tego nie ma i tu. Inaczej ocena, którą klient właśnie zdjął,
 * wracała z ekranu trenera, a „wliczone w 1RM” ginęło i ten sam sygnał
 * podnosił ciężar drugi raz (25.12.2026).
 *
 * Gdy ćwiczenie jest inne, wpis dotyczył tamtego. Przy konflikcie zapisu
 * zostaje wtedy to, co ustawił trener; przy cofaniu (`cofanie: true`) niczego
 * nie zabieramy, a to, co klient wpisał po podmianie, przechodzi jak dotąd.
 */
export function przepiszWpisyKlienta(dokad, skad, { cofanie = false } = {}) {
  const zrodla = new Map(skad.sloty.map((s) => [s.positionId, s]));
  const cwiczenie = (slot, t) => slot.tygodnie?.[t]?.cwiczenieIdOverride ?? slot.cwiczenieId ?? null;
  for (const slot of dokad.sloty) {
    const zrodlo = zrodla.get(slot.positionId);
    if (!zrodlo) continue;
    // Klucze z planu, nie stała lista — plan bywa dłuższy niż sześć tygodni.
    for (const t of new Set([...Object.keys(slot.tygodnie ?? {}), ...Object.keys(zrodlo.tygodnie ?? {})])) {
      const toSamo = cwiczenie(slot, t) === cwiczenie(zrodlo, t);
      if (!toSamo && !cofanie) continue;
      for (const pole of POLA_KLIENTA) {
        const wartosc = zrodlo.tygodnie?.[t]?.[pole];
        if (wartosc !== undefined) {
          slot.tygodnie ??= {};
          slot.tygodnie[t] ??= {};
          slot.tygodnie[t][pole] = wartosc;
        } else if (toSamo && slot.tygodnie?.[t]) {
          delete slot.tygodnie[t][pole];
        }
      }
    }
  }
  return dokad;
}
