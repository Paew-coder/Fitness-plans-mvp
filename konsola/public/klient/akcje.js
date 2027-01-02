/**
 * Akcje całej aplikacji, z których korzystają pojedyncze ekrany: zapis do
 * kolejki, przerysowanie, przejście na inny ekran.
 *
 * Same funkcje są w `app.js` — on zna wszystkie ekrany. Gdyby ekran importował
 * je wprost, oba pliki zależałyby od siebie nawzajem. Zamiast tego `app.js`
 * podaje je tutaj na samym starcie (`podlaczAkcje`), a ekrany importują je
 * stąd i wołają jak zwykłe funkcje — zawsze po dotknięciu albo po odpowiedzi
 * serwera, nigdy w chwili wczytywania pliku.
 */
export let wyslij, rysuj, rysujGdyMozna, przyjmijWidok, otworz, rysujPanel;

export function podlaczAkcje(akcje) {
  ({ wyslij, rysuj, rysujGdyMozna, przyjmijWidok, otworz, rysujPanel } = akcje);
}
