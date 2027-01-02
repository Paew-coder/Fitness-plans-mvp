/**
 * Ciężary po stronie telefonu: jak dobrać ciężar według RPE i jaką liczbę
 * zaproponować w kolejnej serii tego samego treningu.
 *
 * Ciężary planu liczy silnik na serwerze. Tu są tylko objaśnienia i propozycje
 * na dziś — z tabel, które przysyła serwer (`widok.tabelaRPE`).
 */

import { naCzas, naMasieCiala, pustaSeria, seriaWpisana } from "./opis-serii.js";
import { el, liczba, MALY_CIEZAR_KG, okienko, wZapasie } from "./pomocnicze.js";
import { prowadzenie } from "./prowadzenie.js";
import { tydzienWidoku, widok } from "./stan.js";
import { podpowiedzWidelek } from "./widelki.js";

// ── dobieranie ciężaru według RPE ──────────────────────────────────
//
// Druga droga na start cyklu: bez serii maksymalnych. Klient bierze się od
// razu za trening, dobiera ciężar tak, żeby zgadzał się z RPE z planu, i wpisuje
// serię — serwer liczy z niej 1RM, a z niego resztę planu (`kalibracja.ts`).
//
// Cała ta droga stoi na jednym warunku: klient musi wiedzieć, co znaczy
// „RPE 8". Stąd objaśnienie przy każdym miejscu, w którym ma dobrać ciężar —
// zwinięte, bo po pierwszym treningu nikt go już nie potrzebuje.

/** Jedno zdanie: jaki ciężar wziąć, żeby zgadzał się z planem. */
export function jakDobrac(powtorzenia, rpe) {
  if (rpe >= 10) return `Weź taki ciężar, żeby ${powtorzenia}. powtórzenie było ostatnim, `
    + "jakie zrobisz czysto.";
  return `Weź taki ciężar, żeby po ${powtorzenia}. powtórzeniu mieć jeszcze `
    + `${wZapasie(rpe)} w zapasie.`;
}

/** „Co to jest RPE?" — zwinięte objaśnienie skali. */
export function objasnienieRPE() {
  const d = el("details", "rpe");
  d.append(el("summary", "", "Co to jest RPE?"));
  d.append(el("p", "", "RPE mówi, jak ciężka ma być seria. Najprościej liczyć, "
    + "ile powtórzeń zostaje Ci w zapasie — ile jeszcze zrobiłbyś czysto, "
    + "gdybyś nie przerwał."));
  const tabela = el("div", "rpe-tabela");
  for (const [rpe, opis] of [
    ["10", "nic w zapasie — więcej się nie da"],
    ["9", "1 w zapasie"],
    ["8", "2 w zapasie"],
    ["7", "3 w zapasie"],
    ["6", "4 i więcej"],
  ]) {
    tabela.append(el("span", "rpe-liczba", `RPE ${rpe}`), el("span", "", opis));
  }
  d.append(tabela);
  d.append(el("p", "", "Połówki leżą pomiędzy: RPE 7,5 to 2–3 w zapasie."));
  d.append(el("p", "", "Przykład: „8 powt. · RPE 8” — ciężar, przy którym po ósmym "
    + "powtórzeniu czujesz, że dwa kolejne jeszcze byś zrobił. Wyszło za lekko? "
    + "Dołóż w następnej serii i wpisz ją — policzę od nowa."));
  return d;
}

/** Dla ćwiczenia bez ciężaru: jak go dobrać i co się stanie z wpisaną serią. */
function wskazowkaDoboru(c) {
  const blok = el("div", "dobor");
  blok.append(el("p", "", `${jakDobrac(c.powtorzenia, c.rpe)} `
    + (c.widelki ? "Wpisz, co podniosłeś — od tego ciężaru zaczynasz."
      : "Wpisz, co podniosłeś — z tej serii policzę Twoje ciężary na cały plan.")));
  blok.append(objasnienieRPE());
  return blok;
}

/** Na panelu stoi „dobierz” — ciężaru z planu jeszcze nie ma, klient go wybiera. */
export const dobieraCiezar = (c) => Boolean(c.dobierzCiezar || c.ciezarWybieraKlient);

/**
 * Instrukcja doboru ciężaru — tylko do chwili, w której klient wpisze serię.
 *
 * Zgłoszone z testów na żywym planie: po wpisaniu serii instrukcja wisiała
 * dalej i wyglądało to tak, jakby wpis nie zadziałał. Po wpisie zostaje jedno
 * zdanie. Zwykle widać je ułamek sekundy, zanim wróci policzony ciężar —
 * na dłużej zostaje tylko bez zasięgu, kiedy seria czeka w kolejce.
 */
export function doborCiezaru(c) {
  if (seriaWpisana(c)) {
    return el("p", "dobor dobor-zapisane", "✓ Seria zapisana — z niej policzę Twój ciężar.");
  }
  // Seria bez pary — sam ciężar albo same powtórzenia. Z niej nic się nie
  // policzy, a bez tego zdania klient widzi tylko, że instrukcja dalej wisi.
  const polowka = (c.serieWykonane ?? []).find((x) => !pustaSeria(x));
  if (polowka) {
    const blok = wskazowkaDoboru(c);
    blok.prepend(el("p", "dobor-brakuje", polowka.ciezar
      ? "Dopisz powtórzenia do serii — bez nich nie policzę ciężaru."
      : "Dopisz ciężar do serii — bez niego nie policzę reszty planu."));
    return blok;
  }
  return wskazowkaDoboru(c);
}

/**
 * Ciężar „ręcznie", a trener go nie wpisał — klient dobiera go sam.
 *
 * Zgłoszone przy „Dead bug izo + OH": w panelu pole kg stało na wierzchu,
 * a na liście w kolumnie ciężaru wisiał napis z BAZY „ręczne ustawienie",
 * a pola chowały się pod „+ zapisz, co poszło". Teraz w kolumnie stoi
 * „dobierz", pola są otwarte, a zdanie znika po pierwszej pełnej serii.
 * Bez RPE-owej instrukcji z `wskazowkaDoboru` — nic się tu nie liczy z 1RM.
 */
export const wlasnyCiezarDoWpisania = (c) => c.ciezarWybieraKlient && !seriaWpisana(c);
export const wskazowkaWlasnegoCiezaru = () => el("p", "dobor dobor-wlasny",
  "Ciężar dobierasz sam — wpisz, z jakim robisz serie. Zostanie na kolejne tygodnie.");

/** Skąd się wziął ciężar — w tym treningu, w którym go policzyliśmy. */
export const notkaKalibracji = (k) => el("p", "kalibracja", k.zmiana
  // Inny ciężar niż w planie w środku cyklu (17.10.2026).
  ? `✓ Reszta planu liczona od Twojej serii: ${liczba(k.ciezar)} kg × ${k.powtorzenia}`
  : `✓ Policzone z Twojej serii: ${liczba(k.ciezar)} kg × ${k.powtorzenia} `
    + `przy RPE ${liczba(k.rpe)}`);

/**
 * Próba maksymalna — co zrobić i co wpisać. Ciężar w planie to obecne 1RM:
 * punkt odniesienia, nie polecenie. Wynik wchodzi do kolejnego cyklu.
 */
export function wskazowkaMaksu(c) {
  if (seriaWpisana(c)) {
    return el("p", "dobor dobor-zapisane", "✓ Wynik zapisany — trener dostanie go do kolejnego cyklu.");
  }
  return el("p", "dobor dobor-maks",
    "Rozgrzej się stopniowo, potem jedno powtórzenie na maksa (RPE 10). "
    + (typeof c.ciezar === "number"
      ? `Twoje obecne 1RM to ${liczba(c.ciezar)} kg — jeśli idzie lekko, dołóż. `
      : "")
    + "Wpisz ciężar, który udało się podnieść.");
}

/**
 * Liczby, które pokazujemy w polach serii `i`: to, co już wpisane, a gdy
 * czegoś brak — poprzednia seria, a przy pierwszej plan.
 *
 * Zgłoszone z testów: pole ciężaru pokazywało szare „9" z planu, klient
 * wpisał tylko powtórzenia i zapisało się „11" bez ciężaru — bo szara liczba
 * była tylko podpowiedzią. Od tego czasu obowiązuje jedna zasada: **liczba,
 * którą widać w polu, to liczba, która się zapisze.**
 */
export function podpowiedzSerii(c, i, serie) {
  const wlasna = serie[i];
  const poprzednia = serie[i - 1];
  // Ocena „za trudne / za łatwe" przy poprzedniej serii: ta dostaje ciężar
  // ±5 % od tego, co klient właśnie podniósł (trener, 26.09.2026).
  const korekta = prowadzenie?.korekty?.[c.positionId];
  // Widełki (26.12.2026): własna reguła następnej serii (`widelki.js`).
  if (c.widelki) {
    const p = podpowiedzWidelek(c, i, serie, korekta);
    const zmiana = !wlasna?.ciezar && !wlasna?.powtorzenia && poprzednia?.ciezar ? p : null;
    return {
      ciezar: wlasna?.ciezar ?? p.ciezar, powtorzenia: wlasna?.powtorzenia ?? p.powtorzenia,
      korekta: 0, zCiezaru: null, dopasowanie: null, korektaPowtorzen: false, zmianaLiczby: 0,
      zmianaWidelek: zmiana?.zmiana ? zmiana : null,
      zrodlo: wlasna?.ciezar ? "wlasna" : zmiana?.zmiana === "ciezar" ? "korekta" : poprzednia?.ciezar ? "poprzednia" : "plan",
    };
  }
  // Poprzednia seria z inną liczbą powtórzeń niż w planie: ta wraca do
  // powtórzeń z planu, z ciężarem o tym samym wysiłku (04.10.2026).
  const dopasowany = !wlasna?.ciezar && !wlasna?.powtorzenia && poprzednia?.ciezar
    ? naPowtorzeniaPlanu(poprzednia.ciezar, poprzednia.powtorzenia, c) : null;
  const baza = dopasowany ?? poprzednia?.ciezar;
  const skorygowana = !wlasna?.ciezar && poprzednia?.ciezar && korekta?.od === i + 1;
  // Na masie ciała ocena zmienia powtórzenia następnej serii o ±1 (trener,
  // 02.10.2026: „miałem 10 powtórzeń, zaznaczyłem »za trudne«, a w kolejnej
  // serii znowu 10”). Dalsze serie idą za tym, co klient zrobił.
  // Na czas (27.10.2026) tak samo, krokiem rosnącym z czasem (45 s → 40 s).
  const naPowtorzenia = !skorygowana && ocenaZmieniaLiczbe(c) && !wlasna?.powtorzenia
    && poprzednia?.powtorzenia && korekta?.od === i + 1;
  const zmianaLiczby = naPowtorzenia ? krokLiczby(c, poprzednia.powtorzenia) : 0;
  return {
    ciezar: skorygowana
      ? poKorekcie(baza, korekta.kierunek, c.skokKg)
      : wlasna?.ciezar ?? baza ?? (typeof c.ciezar === "number" ? c.ciezar : null),
    powtorzenia: naPowtorzenia
      ? Math.max(1, poprzednia.powtorzenia + korekta.kierunek * zmianaLiczby)
      : dopasowany !== null ? Number(c.powtorzenia)
      : wlasna?.powtorzenia ?? poprzednia?.powtorzenia ?? (c.powtorzenia || null),
    korekta: skorygowana || naPowtorzenia ? korekta.kierunek : 0,
    /** Ciężar, od którego liczona jest korekta — do opisu „o 5%” albo „o 1 kg”. */
    zCiezaru: skorygowana ? baza : null,
    /** Dopasowanie do powtórzeń z planu: z jakiej serii i na ile kg. */
    dopasowanie: dopasowany !== null
      ? { zKg: poprzednia.ciezar, zPowt: poprzednia.powtorzenia, kg: dopasowany } : null,
    /** Korekta poszła w powtórzenia, nie w ciężar (masa ciała) — albo w czas. */
    korektaPowtorzen: Boolean(naPowtorzenia),
    /** O ile — przy czasie krok rośnie z czasem. */
    zmianaLiczby,
    /** Skąd ciężar w polu — do dopisku pod dużą liczbą. */
    zrodlo: skorygowana ? "korekta" : wlasna?.ciezar ? "wlasna" : dopasowany !== null ? "dopasowana"
      : poprzednia?.ciezar ? "poprzednia" : "plan",
  };
}

/** Korekta serii po ocenie: 5 %, jak korekta tygodnia z ocen. */
const KOREKTA_SERII = 0.05;

/**
 * Ciężar po korekcie ±5 %, zaokrąglony do skoku z BAZY (co najmniej 0,5 kg).
 * Gdy 5 % nie sięga skoku, ciężar i tak idzie o krok — klient powiedział
 * „za trudne" i ta sama liczba byłaby odpowiedzią „nie słyszę". Krok jak
 * w silniku (`krokWidoczny`, trener 02.10.2026: „nie wyłapało 5 kg — niech
 * przeskakuje na 4 kg”): do 10 kg o 1 kg do pełnych kilogramów, wyżej o skok.
 * Dotąd zawsze o skok, więc 5 kg przy skoku 2,5 spadało do 2,5.
 */
/** „o 5%”, gdy tyle wyszło; przy małym ciężarze albo całym skoku — „o 1 kg”, „o 2,5 kg”. */
export const oIle = (przed, po) => (przed && Math.abs(po - przed) / przed > 0.07
  ? `o ${liczba(Math.abs(po - przed))} kg` : "o 5%");
/**
 * Ciężar na powtórzenia z planu o tym samym wysiłku co zrobiona seria —
 * z tabeli RPE silnika (`widok.tabelaRPE`), przy RPE z planu. `null`, gdy
 * nie ma czego dopasowywać (te same powtórzenia, brak liczb, poza tabelą).
 *
 * Trener, 04.10.2026: „3 serie po 8 powtórzeń, a ktoś zrobi 10 w pierwszej —
 * aplikacja powinna dopasować ciężar do 8 powtórzeń, żeby spełniało to
 * założenia planu”. 12 kg × 10 przy RPE 8 to tyle co ~12,9 kg × 8 → 12,5 kg.
 */
export function naPowtorzeniaPlanu(kg, powt, c) {
  const plan = Number(c.powtorzenia);
  // Powyżej 15 powtórzeń w planie — tabela z przedłużeniem do 20 (02.01.2027).
  const t = (plan > 15 && widok?.tabelaRPEPlanu) || widok?.tabelaRPE;
  const rpe = Number(c.rpe);
  // Dwubój (16.10.2026): RPE to tylko odpowiednik procentu — nie przeliczamy.
  // Widełki (26.12.2026): inna liczba powtórzeń w zakresie jest zgodna z planem.
  if (!t || !(kg > 0) || !(powt > 0) || !(plan > 0) || powt === plan || c.maks || c.procent || c.widelki) return null;
  const zrobione = t[powt]?.[rpe];
  const docelowe = t[plan]?.[rpe];
  if (!zrobione || !docelowe) return null;
  const s = Math.max(Number(c.skokKg) || 0, 0.5);
  return Number((Math.round((kg * docelowe) / zrobione / s) * s).toFixed(2));
}

export function poKorekcie(kg, kierunek, skok) {
  const s = Math.max(Number(skok) || 0, 0.5);
  let nowy = Math.round((kg * (1 + kierunek * KOREKTA_SERII)) / s) * s;
  if (nowy === kg) {
    nowy = kg > MALY_CIEZAR_KG ? kg + kierunek * s
      : kierunek < 0 ? Math.max(0.5, Math.ceil(kg - 1)) : Math.floor(kg + 1);
  }
  return Math.max(0, Number(nowy.toFixed(2)));
}

/**
 * „Za łatwe” w pierwszych tygodniach — najpierw słowo wyjaśnienia.
 *
 * Trener, 02.10.2026: „pierwsze tygodnie nie powinny być skrajnie ciężkie,
 * więc użytkownik musi się liczyć z tym, że ćwiczenie i tak progresuje
 * trudnością do ostatniego tygodnia, a jak oznaczy od razu, że jest za lekkie,
 * to na koniec może się okazać już za ciężkie. Mimo wszystko musi mieć
 * możliwość zmiany — to tylko informacja”. Raz na ćwiczenie w tygodniu:
 * kto potwierdził, nie słyszy tego drugi raz przy kolejnej serii.
 */
const TYGODNIE_ROZRUCHU = [1, 2];
const uprzedzoneLatwe = new Set();

export async function czyNaPewnoLatwe(c, tydzien) {
  // W widełkach nie ma rosnącego RPE, a „za łatwe” nie podnosi ciężaru.
  if (c.maks || c.widelki || !TYGODNIE_ROZRUCHU.includes(tydzien) || tydzienWidoku(tydzien)?.rodzaj) return true;
  const klucz = `${widok?.planId}:${tydzien}:${c.positionId}`;
  if (uprzedzoneLatwe.has(klucz)) return true;
  const zapas = wZapasie(c.rpe);
  const ostatnia = Number(zapas.split("–").pop());
  const slowo = zapas === "1" ? "powtórzenie" : ostatnia <= 4 ? "powtórzenia" : "powtórzeń";
  const rpe = !c.procent && Number(c.rpe) > 0 && Number(c.rpe) < 10
    ? `W tym tygodniu celujemy w RPE ${liczba(c.rpe)}, czyli ${zapas} ${slowo} `
      + "w zapasie. Jeśli tyle mniej więcej Ci zostało, ćwiczenie jest "
      + "dokładnie takie, jakie ma być."
    : null;
  const tak = await okienko({
    tytul: "Plan dopiero się rozkręca",
    akapity: [
      "Pierwsze tygodnie są celowo lżejsze. Z każdym tygodniem ciężar i wysiłek "
        + "rosną — aż do ostatniego, najbardziej wymagającego tygodnia.",
      ...(rpe ? [rpe] : []),
      "„Za łatwe” podniesie ciężar we wszystkich kolejnych tygodniach. Wtedy "
        + "najtrudniejszy tydzień może okazać się za ciężki.",
      "Jeśli zapasu było wyraźnie więcej — śmiało, oznacz. To Twój plan.",
    ],
    tak: "Oznacz „za łatwe”",
    nie: "Zostaw bez zmiany",
  });
  if (tak) uprzedzoneLatwe.add(klucz);
  return tak;
}
/** Krok oceny przy czasie: okrągły, co najmniej 10 % — ta sama reguła co `krokCzasu` w silniku (`czas.ts`). */
export const krokCzasu = (s) => [1, 2, 5, 10, 15, 30, 60].find((k) => k >= Math.max(s, 1) * 0.1) ?? 60;
/** Ocena zmienia liczbę w kolumnie powtórzeń (masa ciała: o 1, czas: o krok) zamiast ciężaru. */
export const ocenaZmieniaLiczbe = (c) => naMasieCiala(c) || naCzas(c);
/** O ile ocena zmienia tę liczbę. */
export const krokLiczby = (c, n) => (naCzas(c) ? krokCzasu(n) : c?.naprzemienne ? 2 : 1);
