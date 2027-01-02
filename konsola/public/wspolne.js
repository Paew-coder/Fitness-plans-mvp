/**
 * Wspólne drobiazgi konsoli trenera — skróty do strony, liczby, odmiana
 * i rozmowa z serwerem. Nic tu nie zna planu ani klienta, więc może z tego
 * korzystać każdy inny plik. Wydzielone z `app.js` (25.12.2026).
 */

export const RZYMSKIE = ["I", "II", "III", "IV", "V"];

export const $ = (s) => document.querySelector(s);
export const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};
export const liczba = (n, m = 1) => Number(n).toFixed(m).replace(".", ",");

/**
 * Odmiana rzeczownika po liczbie: `[pojedyncza, mnoga, dopełniacz]`.
 * `1 cykl · 3 cykle · 5 cykli` — bez tego wszędzie wychodzi „3 pomiarów".
 */
export function odmiana(n, [jeden, kilka, wiele]) {
  const ostatnia = n % 10;
  const dwie = n % 100;
  if (n === 1) return jeden;
  if (ostatnia >= 2 && ostatnia <= 4 && !(dwie >= 12 && dwie <= 14)) return kilka;
  return wiele;
}

export async function api(sciezka, opcje = {}) {
  const odp = await fetch(sciezka, {
    headers: { "content-type": "application/json" },
    ...opcje,
    body: opcje.body ? JSON.stringify(opcje.body) : undefined,
  });
  const dane = await odp.json();
  if (!odp.ok) {
    const blad = new Error(dane.blad ?? "Błąd serwera");
    // Konflikt zapisu niesie ze sobą świeży plan — wołający ma czym pogodzić
    // swoją wersję z tą, którą zdążył zapisać ktoś inny.
    if (dane.aktualny) blad.aktualny = dane.aktualny;
    throw blad;
  }
  return dane;
}
export const procentZnak = (u) => `${u > 0 ? "+" : u < 0 ? "−" : "±"}${liczba(Math.abs(u) * 100, 0)}%`;

export const dataKrotko = (iso) => {
  const d = new Date(iso);
  return `${DNI_TYGODNIA[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
};
export const DNI_TYGODNIA = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];

/** „1 pominięty”, „2 pominięte”, „5 pominiętych” — bez liczby. */
export const odmianaPominietych = (n) => (n === 1 ? "pominięty"
  : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "pominięte" : "pominiętych");
