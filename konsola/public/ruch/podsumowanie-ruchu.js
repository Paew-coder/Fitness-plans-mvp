/**
 * Podsumowanie analizy przysiadu i innych ćwiczeń do zapisu przy kliencie
 * (25.12.2026). Trener: „da się zapisać analizę biegu, ale nie mamy tego
 * jeszcze w przypadku np. przysiadu”. Bieg ma swoje — `podsumowanieBiegu`.
 *
 * Na serwer idą te same liczby, które trener widzi w tabeli powtórzeń, i to,
 * czego trzeba, żeby policzyć film jeszcze raz tak samo (`ustawienia`). Bez
 * klatek i bez kodu osoby z badania — kod przy nazwisku zdjąłby anonimowość.
 *
 * Ćwiczenia z miarami w profilu (26.12.2026) zapisują je jako listę kluczy
 * i liczby w tej samej kolejności — nazwy i jednostki zna profil, a serwer
 * przyjmuje wyniki do 20 000 znaków.
 *
 * Czysty moduł: bez DOM, testy w `testy/podsumowanie-ruchu.test.ts`.
 */
import { miaryProfilu } from "./cwiczenia/miary.js";

/** Więcej powtórzeń z jednego filmu nie zapisujemy — wyniki mają limit wielkości. */
export const POWTORZEN_W_ZAPISIE = 30;

const zaokr = (n, miejsc = 1) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const m = 10 ** miejsc;
  return Math.round(n * m) / m;
};
// Dwa miejsca, nie jedno: 110,46 zapisane jako 110,5 w profilu robiło się 111°, a w tabeli było 110°.
const kat = (m) => zaokr(m?.wartosc, 2);

/** Najmniejsza i największa wartość każdego kąta; kąt bez wartości wypada. */
export function zakresyKatow(serie) {
  return serie.flatMap(({ nazwa, wartosci }) => {
    let min = Infinity, maks = -Infinity;
    for (const v of wartosci) {
      if (v === null || v === undefined || !Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > maks) maks = v;
    }
    return min === Infinity ? [] : [{ nazwa, min: zaokr(min), maks: zaokr(maks) }];
  });
}

/** Powtórzenia ćwiczenia z zadeklarowanymi miarami: `{ miary: [klucz], powtorzenia: [{ numer, noga?, czasy, wartosci }] }`. */
function powtorzeniaMiar(profil, powtorzenia) {
  // Miara bez ani jednej wartości (np. środek ciężkości bez wybranej płci) nie zajmuje miejsca.
  const miary = miaryProfilu(profil).filter((m) => powtorzenia.some((r) => Number.isFinite(r.wartosci[m.klucz])));
  return {
    miary: miary.map((m) => m.klucz),
    powtorzenia: powtorzenia.slice(0, POWTORZEN_W_ZAPISIE).map((r) => ({
      numer: r.numer, ...(r.noga ? { noga: r.noga } : {}), ...(r.pelne === false ? { bezPowrotu: true } : {}),
      czasy: profil.tabela.czasy.map((c) => zaokr(r.czasy[c.id], 2)),
      wartosci: miary.map((m) => zaokr(r.wartosci[m.klucz], 2)),
    })),
  };
}

/**
 * @param {object} d
 * @param {object} [d.profil] — profil ćwiczenia; z `tabela` zapisują się jego miary
 * @param {object[]} d.powtorzenia — z `podsumowaniePrzysiadu`; puste przy „Inne ćwiczenie”
 * @param {{nazwa: string, wartosci: (number|null)[]}[]} d.serie — kąty z wykresu
 * @param {(klatka: number) => number|null} [d.srodekWKlatce] — środek ciężkości, % stopy
 */
export function podsumowanieRuchu({
  profil = null, powtorzenia = [], serie = [], srodekWKlatce = () => null, nazwa = "", ujecie = null, strona = null, uklad = "2d", ustawienia = {},
}) {
  return {
    nazwa: nazwa.trim().slice(0, 80) || null,
    ujecie, strona, uklad,
    liczbaPowtorzen: powtorzenia.length,
    ...(profil?.tabela ? powtorzeniaMiar(profil, powtorzenia) : { powtorzenia: powtorzenia.slice(0, POWTORZEN_W_ZAPISIE).map((r) => ({
      numer: r.numer,
      zejscie: zaokr(r.zejscie, 2), wstawanie: zaokr(r.wstawanie, 2),
      udoDoPoziomu: zaokr(r.udoDoPoziomu, 2),
      kolano: kat(r.kolanoDol), biodro: kat(r.biodroDol), skokowy: kat(r.skokowyDol), tulow: kat(r.tulowDol),
      kolanoDoPalcow: zaokr(r.kolanoDoPalcow), kolanaDoStop: zaokr(r.kolanaDoStop, 2),
      srodek: zaokr(srodekWKlatce(r.dol)),
    })) }),
    zakresy: zakresyKatow(serie),
    ustawienia,
  };
}
