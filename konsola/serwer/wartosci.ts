/**
 * Sprawdzanie pojedynczych wartości z żądań: teksty, liczby, nazwisko klienta
 * i granice tego, co przychodzi z telefonu.
 */
/** Tekst z ciała żądania — cokolwiek przyszło, wychodzi napis albo pustka. */
export function tekst(wartosc: unknown): string {
  return typeof wartosc === "string" ? wartosc.trim() : "";
}

/**
 * Nazwisko klienta — jedyne pole, które trafia do identyfikatora planu,
 * do nazwy pliku eksportu i na ekran klienta. Trzy rzeczy muszą tu odpaść:
 * pustka, długość spoza rozsądku (identyfikator planu powstaje z tego tekstu)
 * i znaki sterujące, które w nazwie pliku nie mają czego szukać.
 */
const DLUGOSC_NAZWY = 120;

export function nazwaKlienta(wartosc: unknown): { nazwa: string } | { blad: string } {
  const surowa = tekst(wartosc);
  if (!surowa) return { blad: "Podaj nazwisko klienta" };
  if (surowa.length > DLUGOSC_NAZWY) {
    return { blad: `Nazwisko może mieć najwyżej ${DLUGOSC_NAZWY} znaków` };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(surowa)) {
    return { blad: "Nazwisko zawiera znaki, których nie da się zapisać" };
  }
  return { nazwa: surowa };
}

/**
 * Granice wartości, które przychodzą z telefonu klienta.
 *
 * Klient nie jest przeciwnikiem — ale jest **bez nadzoru**. Zamiast 100 kg
 * wpisze 1000, kolejka sprzed dwóch cykli przyniesie numer tygodnia, którego
 * już nie ma, a nieznane odczucie wywali zapis na ograniczeniu w bazie.
 * Wszystko to trafiało dotąd wprost do danych trenera i psuło jego liczby:
 * frekwencję, propozycje 1RM, wykres wagi, a przy serii maksymalnej — ciężary
 * na całe sześć tygodni.
 *
 * Granice są celowo szerokie. Mają odciąć wartości, które nie mogą być
 * prawdziwe, a nie zgadywać, co klient miał na myśli.
 */
export const GRANICE = {
  // 7 — deload, 8 — maksy, 9–14 — T7–T12 (plany do 12 tygodni, 22.11.2026).
  // Czy plan dany tydzień ma, sprawdza `tygodniePlanu`.
  tydzien: [1, 14],
  dzien: [1, 5],
  /** Rekord świata w martwym ciągu to około 500 kg. */
  ciezar: [0, 1000],
  /** Powtórzenia albo — przy ćwiczeniu na czas — sekundy utrzymania (do 10 minut, 27.10.2026). */
  powtorzenia: [0, 600],
  /** Masa ciała dorosłego człowieka, z zapasem w obie strony. */
  waga: [20, 400],
} as const;

export const ODCZUCIA = ["za łatwe", "OK", "za trudne"];

/** Liczba całkowita z zakresu albo `null`. */
export function wZakresie(wartosc: unknown, [dol, gora]: readonly [number, number],
                   calkowita = true): number | null {
  const n = liczbaZadania(wartosc);
  if (n === null || n < dol || n > gora) return null;
  return calkowita ? Math.trunc(n) : n;
}

/** Liczba z ciała żądania. Nieskończoności i teksty odpadają jako `null`. */
export function liczbaZadania(wartosc: unknown): number | null {
  const n = typeof wartosc === "number" ? wartosc : Number(wartosc);
  return Number.isFinite(n) ? n : null;
}
