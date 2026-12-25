#!/usr/bin/env node
/**
 * Konsola trenera.
 *
 *   npm start          → http://localhost:4173
 *
 * Bez frameworka. Dane w jednym pliku SQLite obok, cała matematyka w `silnik/` —
 * serwer tylko podaje dane i zwraca wynik przeliczenia.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { execFileSync } from "node:child_process";
// Ta sama reguła na serwerze i w telefonie — jeden plik.
// @ts-ignore — moduł przeglądarki, zwykły JavaScript
import { scalSerie } from "./public/klient/zapis.js";
import { pipeline } from "node:stream";
import { readFileSync, existsSync, statSync, writeFileSync, mkdtempSync, rmSync, createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";
import { basename, dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import {
  przeliczPlan, porownajLiczenieJednostronnych, tydzienWyliczony, tygodniePlanu,
  numerTygodniaNaEkranie, TYDZIEN_DELOADU, TYDZIEN_MAKSOW, type Plan, type SlotPlanu,
} from "../silnik/src/plan.ts";
import {
  kolejnosc, liczbaTygodni, numerRoboczy, tygodnieRobocze, wczesniejszeRobocze, TYGODNI_MAX, TYGODNI_MIN,
} from "../silnik/src/tygodnie.ts";
import { sprawdzPlan, planGotowyDoWyslania } from "../silnik/src/walidacja.ts";
import { skokiStresu, stresCwiczen } from "../silnik/src/analiza-stresu.ts";
import { kopiaJesliTrzeba } from "./baza/kopie.ts";
import { SCIEZKA_BAZY } from "./baza/sciezka.ts";
import { powodNieuruchomienia, usunSlad, zapiszSlad } from "./baza/slad-pracy.ts";
import { powodNieotwarciaBazy } from "./baza/blad-bazy.ts";
import { bladSrodowiskaPythona } from "./blad-pythona.ts";
import { BladArkusza, wczytajPlanZArkusza, type WynikWczytania } from "./wczytaj-arkusz.ts";
import { bladKsztaltuPlanu, bladKsztaltuPropozycji, bladDatyStartu }
  from "./ksztalt-planu.ts";
import { podsumujZmiany } from "./wersja-robocza.ts";
import { sprawdzModuly } from "./ksztalt-modulow.ts";
import { dniOd, dzisiaj } from "./czas.ts";
import { adresyLokalnejSieci } from "./adresy.ts";
import { wersjaNarzedzia } from "./wersja-narzedzia.ts";
import { katalog } from "../silnik/src/katalog.ts";
import { PROGRESJE_BEZ_CIEZARU } from "../silnik/src/typy.ts";
import { zwyczajowyTopSet } from "../silnik/src/top-set.ts";
import { dlaczegoBezSeriiMaksymalnej, POWOD_GUMY } from "../silnik/src/seria-maksymalna.ts";
import { zGuma, type Cwiczenie } from "../silnik/src/typy.ts";
import { przerwaSekund } from "../silnik/src/przerwa.ts";
import { krokiRampy, potrzebaRampy, SCHEMAT_RAMPY } from "../silnik/src/rampa.ts";
import { TABELA_RPE } from "../silnik/src/dane/tabele.ts";
import { filmyCwiczenia, idZLinkuYoutube, kartaDlaKlienta, kartaPodgladu, kartaRozgrzewki } from "../silnik/src/wideo.ts";
import { BOJE, bojGlownySlotu, DWUBOJ, PAUZOWANE } from "../silnik/src/szablon-boju.ts";
import { ciezarPlanuTreningu, kierunekZmiany1RM, skalibruj, sygnalZSerii } from "./kalibracja.ts";
import { noweSerieMaksymalne, oneRMNaZmiane, podglad1RM } from "./zmiana-1rm.ts";
import { stanKopii, wyslijBaze, wyslijNagraniaTar } from "./kopia-pobrana.ts";
import { dodajWlasne, wczytajWlasne, zarejestrujWlasne, zmienWlasne } from "./cwiczenia-wlasne.ts";
import { poprawCwiczenie, przywrocCwiczenie, uzycieCwiczenia, zarejestrujPoprawki } from "./poprawki-cwiczen.ts";
import { zastosujSzablon } from "../silnik/src/szablony-planow.ts";
import { dobierzCwiczenia } from "../silnik/src/dobor-cwiczen.ts";
import { SZABLONY_BASE44 } from "../silnik/src/dane/szablony.ts";
import { najciezsza, oczyscSerie, seriaRobocza, serieWpisu, sprawdzSerie } from "./serie-wykonane.ts";
import { oblicz1RM, procent1RM, rozwiaz1RM, POWT_MAX, type SeriaMaksymalna } from "../silnik/src/rpe.ts";
import { propozycja1RM, ocenPropozycje, oneRMzSerii, type SeriaRobocza } from "../silnik/src/odczyt-1rm.ts";
import { zaokraglij } from "../silnik/src/pomocnicze.ts";
import { PRZECIWWSKAZANIA, dawkaOddechowa, OBJASNIENIA_ODDECHU } from "../silnik/src/oddech.ts";
import { planBiegowy, strefyTetna, tempaTreningowe, hrMax, tempoTestowe, tempoTekst } from "../silnik/src/bieg.ts";
import { NORMY } from "../silnik/src/stres.ts";
import { cwiczeniaKlienta, cwiczeniaPlanow, dziennikTreningow, historiaCwiczenia, terazKlienta, oneRMPrzezCykle } from "./profil-klienta.ts";
import * as odKlienta from "./od-klienta.ts";
import { skrzynkaOdKlientow, type DaneKlienta } from "./skrzynka-od-klientow.ts";
import * as powiadomienia from "./powiadomienia.ts";
import * as konwersja from "./konwersja-nagran.ts";
import * as analizyBiegu from "./analizy-biegu.ts";
import { planZArkusza, nierozpoznaneCwiczenia, type ZrzutArkusza } from "../silnik/src/import-arkusza.ts";
import { porownajCykle, podsumujPorownanie } from "../silnik/src/porownanie-cykli.ts";
import { historiaKlienta, podsumujHistorie } from "../silnik/src/historia-klienta.ts";
import { powtorzeniaOdT1, skopiujTydzien, zastosujProgresje } from "../silnik/src/progresja.ts";
import * as magazyn from "./magazyn.ts";
import { baza, trenerDomyslny } from "./baza/polaczenie.ts";
import * as auth from "./uwierzytelnianie.ts";
import { BladEksportu, eksportujDoArkusza, naglowekZalacznika } from "./eksport-xlsx.ts";
import { BladAI, stan as stanAI } from "./ai/klient.ts";
import {
  iluNadpisze, przeliczPropozycje, zaproponujSzkielet, zastosujPropozycje,
  type Propozycja, type WejscieSzkieletu,
} from "./ai/szkielet.ts";
import { odczytajAnalize } from "./ai/analiza.ts";
import { KOMUNIKAT_ZDROWOTNY } from "./ai/sygnaly.ts";
import { podmienTeksty, sprawdzTlumaczenia, tekstyTrenera, zaproponujTlumaczenia } from "./plan-po-angielsku.ts";

const KATALOG = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(KATALOG, "public");
const PORT = Number(process.env.PORT ?? 4173);
/** Wersja do zapisu w analizie ruchu — ustalana raz, przy starcie (commit się w trakcie nie zmienia). */
const WERSJA_NARZEDZIA = wersjaNarzedzia();

/**
 * Właściciel danych w tej instalacji.
 *
 * Trener jest dziś jeden, więc to stała. Gdy dojdą kolejni, `rozpoznajTrenera`
 * poniżej już zwraca id z sesji — zmieni się tylko to, że przestanie mieć
 * awaryjny tryb lokalny.
 */
/**
 * Pierwsze dotknięcie bazy. Idzie przez `try`, bo to tutaj wychodzi uszkodzony
 * plik, brak praw do katalogu albo pełny dysk — a każde z nich kończyło się
 * śladem stosu po angielsku w oknie, które zaraz potem gasło.
 */
function pierwszeOtwarcieBazy(): number {
  try {
    return trenerDomyslny();
  } catch (blad) {
    console.error(`\n  ${powodNieotwarciaBazy(blad, SCIEZKA_BAZY)}\n`);
    process.exit(1);
  }
}

const TRENER = pierwszeOtwarcieBazy();
// Własne ćwiczenia trenera (17.10.2026) wchodzą do katalogu silnika, zanim
// przyjdzie pierwsze zapytanie — plan z nimi liczy się od pierwszej chwili.
zarejestrujWlasne();
// Poprawki trenera do ćwiczeń z BAZY i bibliotek (27.10.2026, ekran „Baza ćwiczeń”) — tak samo.
zarejestrujPoprawki();

/** Czy odpowiedzi mogą oznaczać ciasteczko jako `Secure`. */
const ZA_HTTPS = process.env.ZA_HTTPS === "1";

/**
 * Kto pyta.
 *
 * Zwraca id trenera albo powód odmowy. W trybie lokalnym (konto bez hasła)
 * przepuszcza tylko połączenia z tej samej maszyny — dzięki temu wystawienie
 * konsoli na świat bez ustawienia hasła nie kończy się otwartym dostępem,
 * tylko czytelnym komunikatem.
 */
function rozpoznajTrenera(req: IncomingMessage): { trenerId: number } | { odmowa: string; kod: number } {
  const token = auth.ciastkoZNaglowka(req.headers.cookie);
  const zSesji = auth.trenerZSesji(token);
  if (zSesji !== null) return { trenerId: zSesji };

  const tryb = auth.trybDostepu(TRENER);
  if (tryb.tryb === "lokalny") {
    if (auth.zLokalnejMaszyny(req.socket.remoteAddress) && auth.zLokalnejStrony(req.headers)) return { trenerId: tryb.trenerId };
    return {
      kod: 403,
      odmowa: "Ta konsola nie ma ustawionego hasła, więc działa tylko lokalnie. "
        + "Ustaw hasło komendą `npm run haslo`, zanim wystawisz ją na zewnątrz.",
    };
  }
  return { kod: 401, odmowa: "Zaloguj się." };
}

const TYPY: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  // Ikony aplikacji klienta. Bez właściwego typu przeglądarka dostaje
  // „application/octet-stream" i ma pełne prawo ikonę odrzucić — a wtedy
  // dodanie do ekranu głównego daje zrzut strony zamiast sztangi.
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  // Instrukcja dla klienta (18.10.2026): zrzuty, film i prezentacja.
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
};

/**
 * Odpowiedź wysyła się dokładnie raz.
 *
 * Gdy coś wywali się już po wysłaniu nagłówków, obsługa błędu próbowała
 * odpowiedzieć drugi raz — a `writeHead` rzuca wtedy wyjątek **spoza** bloku
 * `try`, czyli kładzie cały proces. Jeden nieudany odczyt pliku wystarczał,
 * żeby konsola zniknęła razem z dostępem wszystkich klientów.
 */
function json(res: ServerResponse, dane: unknown, kod = 200): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  const tresc = JSON.stringify(dane);
  // Dane klientów nie zostają w pamięci przeglądarki ani pośredników.
  res.writeHead(kod, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(tresc);
}

/**
 * Lista ćwiczeń dla konsoli — liczona raz, wysyłana spakowana.
 *
 * Po imporcie bibliotek filmów (09.10.2026) to kilka tysięcy pozycji, ok.
 * 1 MB JSON-a; gzip schodzi do ok. 1/8 — ma znaczenie na iPadzie przez sieć
 * komórkową. BAZA i biblioteki nie zmieniają się w trakcie pracy serwera,
 * więc wynik trzymamy w pamięci (własne ćwiczenia trenera idą osobno).
 */
let listaCwiczen: { tresc: Buffer; gzip: Buffer } | null = null;
/*
 * Do każdego ćwiczenia dokładamy jedną informację, której nie ma w BAZIE:
 * czy TOP SET jest przy nim zwyczajowy. Reguła jest wiedzą trenera
 * i siedzi w silniku (`top-set.ts`) — przeglądarka nie ma jej powtarzać
 * u siebie, bo wtedy byłyby dwie listy i jedna z nich by się rozjechała.
 */
function cwiczenieDoListy(c: Cwiczenie) {
  const filmow = filmyCwiczenia(c.id).length;
  return {
    ...c,
    zwyczajowyTopSet: zwyczajowyTopSet(c.nazwa),
    // Pauzowane z własną progresją (02.10.2026) — konsola pokazuje „P”
    // i przestawia przy nich „G” między progresją pauzowaną a bojem.
    pauza: PAUZOWANE[c.id] ?? null,
    // Dwubój (16.10.2026) — konsola pokazuje „D” i procent zamiast RPE.
    dwuboj: DWUBOJ.has(c.id),
    // Bój główny z reguły (przysiady, martwe ciągi, bench) — „G” podświetlone.
    boj: BOJE.has(c.id),
    // Guma bez kilogramów (17.10.2026) — w kolumnie ciężaru „guma”.
    guma: zGuma(c),
    // Ile filmów do odtworzenia w aplikacji (osobno od BAZY). Same filmy
    // konsola bierze z `/api/karta-cwiczenia` dopiero przy podglądzie.
    filmow,
    // Ćwiczenie BAZY bez wpisu w filmach, ale z linkiem YouTube w arkuszu —
    // konsola i tak pokaże go w podglądzie (`kartaPodgladu`).
    ...(filmow === 0 && idZLinkuYoutube(c.film) ? { filmZArkusza: true } : {}),
    // Poprawione przez trenera (27.10.2026) — okienko pokazuje, co było w BAZIE.
    ...(c.poprawione ? { oryginal: oryginalDoListy(c.id) } : {}),
  };
}

function oryginalDoListy(id: string) {
  const o = katalog.oryginal(id);
  return o ? {
    nazwa: o.nazwa, kategoria: o.kategoria, kategorieDodatkowe: o.kategorieDodatkowe ?? [], part: o.part, coeff: o.coeff, progresja: o.progresja,
    skokKg: o.skokKg, jednostronne: o.jednostronne === true, naprzemienne: o.naprzemienne === true, film: o.film ?? "", uwagi: o.uwagi ?? null,
    guma: zGuma(o),
  } : null;
}
function wyslijListeCwiczen(req: IncomingMessage, res: ServerResponse): void {
  if (!listaCwiczen) {
    // Bez własnych ćwiczeń trenera — te idą osobno (`/api/cwiczenia-wlasne`),
    // bo zmieniają się w trakcie pracy, a ta lista jest liczona raz.
    const tresc = Buffer.from(JSON.stringify(katalog.wszystkie.filter((c) => !c.wlasne).map(cwiczenieDoListy)));
    listaCwiczen = { tresc, gzip: gzipSync(tresc) };
  }
  const gzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
  res.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    vary: "accept-encoding",
    ...(gzip ? { "content-encoding": "gzip" } : {}),
  });
  res.end(gzip ? listaCwiczen.gzip : listaCwiczen.tresc);
}

function blad(res: ServerResponse, wiadomosc: string, kod = 400): void {
  json(res, { blad: wiadomosc }, kod);
}

/**
 * Granice wielkości (25.12.2026). Bez nich jedno żądanie — także bez logowania
 * — potrafiło zająć całą pamięć serwera. Największy plan to ok. 200 KB;
 * nagrania mają własne limity i nie przechodzą przez pamięć.
 */
const MAKS_JSON = 2 * 1024 * 1024;
const MAKS_ARKUSZ = 20 * 1024 * 1024;

async function bajty(req: IncomingMessage, maks: number): Promise<Buffer> {
  const zaDuzo = () => new BladZadania(`Za dużo danych — najwyżej ${maks / 1024 / 1024} MB.`, 413);
  if (Number(req.headers["content-length"] ?? 0) > maks) throw zaDuzo();
  const kawalki: Buffer[] = [];
  let razem = 0;
  for await (const k of req) {
    razem += (k as Buffer).length;
    if (razem > maks) throw zaDuzo();
    kawalki.push(k as Buffer);
  }
  return Buffer.concat(kawalki);
}

/**
 * Błąd, za który odpowiada nadawca żądania, nie serwer.
 *
 * Rozróżnienie ma konkretny skutek po drugiej stronie: kolejka offline
 * w telefonie klienta traktuje 5xx jako „serwer ma zły dzień, spróbuj później",
 * a 4xx jako „tego nie da się zapisać nigdy, wyrzuć zadanie". Zniekształcone
 * żądanie odsyłane z kodem 500 wracałoby w nieskończoność i zatykało kolejkę
 * — czyli dokładnie ten błąd, który już raz naprawialiśmy, tylko wpuszczony
 * z powrotem tylnymi drzwiami.
 */
class BladZadania extends Error {
  readonly kod: number;
  constructor(tresc: string, kod = 400) { super(tresc); this.kod = kod; }
}

/**
 * Trasy, na których ciało to plik — czytają je same, prosto na dysk.
 * Wszystkie inne dostają treść wczytaną z góry (niżej, w obsłudze żądania).
 */
const TRASY_Z_PLIKIEM = [
  /^\/api\/klient\/[^/]+\/nagranie$/,
  /^\/api\/nagrania\/[^/]+\/odpowiedz$/,
  /^\/api\/analizy-biegu$/,
  /^\/api\/import$/,
];

/**
 * Odczytane ciała żądań. Strumienia nie da się przeczytać dwa razy, a od
 * kiedy trasa klienta zagląda do `planId` **przed** wybraniem obsługi,
 * to samo ciało czyta się w dwóch miejscach. Bez tej pamięci drugi odczyt
 * dostawał pustkę — czyli zapis szedł do bazy bez połowy danych.
 */
const odczytaneCiala = new WeakMap<IncomingMessage, any>();

async function cialo(req: IncomingMessage): Promise<any> {
  if (odczytaneCiala.has(req)) return odczytaneCiala.get(req);
  const dane = await bajty(req, MAKS_JSON);
  if (dane.length === 0) {
    odczytaneCiala.set(req, {});
    return {};
  }
  let odczytane: unknown;
  try {
    odczytane = JSON.parse(dane.toString("utf-8"));
  } catch {
    throw new BladZadania("Treść żądania nie jest poprawnym JSON-em.");
  }
  // Reszta kodu czyta z ciała pola po nazwie, więc wszystko, co nie jest
  // obiektem — tablica, liczba, `null` — musi odpaść tutaj, a nie przy
  // pierwszym `.trim()` na liczbie.
  if (odczytane === null || typeof odczytane !== "object" || Array.isArray(odczytane)) {
    throw new BladZadania("Treść żądania musi być obiektem JSON.");
  }
  odczytaneCiala.set(req, odczytane);
  return odczytane;
}

/** Tekst z ciała żądania — cokolwiek przyszło, wychodzi napis albo pustka. */
function tekst(wartosc: unknown): string {
  return typeof wartosc === "string" ? wartosc.trim() : "";
}

/**
 * Nazwisko klienta — jedyne pole, które trafia do identyfikatora planu,
 * do nazwy pliku eksportu i na ekran klienta. Trzy rzeczy muszą tu odpaść:
 * pustka, długość spoza rozsądku (identyfikator planu powstaje z tego tekstu)
 * i znaki sterujące, które w nazwie pliku nie mają czego szukać.
 */
const DLUGOSC_NAZWY = 120;
function nazwaKlienta(wartosc: unknown): { nazwa: string } | { blad: string } {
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
const GRANICE = {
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

const ODCZUCIA = ["za łatwe", "OK", "za trudne"];

/** Liczba całkowita z zakresu albo `null`. */
function wZakresie(wartosc: unknown, [dol, gora]: readonly [number, number],
                   calkowita = true): number | null {
  const n = liczbaZadania(wartosc);
  if (n === null || n < dol || n > gora) return null;
  return calkowita ? Math.trunc(n) : n;
}

/** Liczba z ciała żądania. Nieskończoności i teksty odpadają jako `null`. */
function liczbaZadania(wartosc: unknown): number | null {
  const n = typeof wartosc === "number" ? wartosc : Number(wartosc);
  return Number.isFinite(n) ? n : null;
}

/**
 * Realizacja planu — co klient faktycznie zrobił.
 *
 * Tego arkusz nie potrafi w ogóle: przechowuje plan, nie wykonanie. Dopiero
 * odkąd klient odhacza treningi w telefonie, da się odpowiedzieć na pytanie
 * „czy on w ogóle ćwiczy".
 */
function realizacja(zapisany: magazyn.ZapisanyPlan, klient?: magazyn.Klient | null) {
  const ukonczone = zapisany.ukonczoneDni ?? [];
  const wykonania = zapisany.wykonania ?? [];
  const dniWPlanie = new Set(zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien));

  const daty = [...ukonczone.map((u) => u.data), ...wykonania.map((w) => w.data)].sort();
  const ostatniaAktywnosc = daty.at(-1) ?? null;

  // W dniach kalendarzowych, nie w dobach: trening z wczorajszego wieczoru ma
  // być „wczoraj", a nie „dziś" tylko dlatego, że nie minęły jeszcze 24 godziny.
  const dniOdOstatniej = dniOd(ostatniaAktywnosc);

  // Dzień „rozpoczęty" to taki, w którym klient cokolwiek ocenił — nawet jeśli
  // zapomniał kliknąć „Zakończ trening". Na siłowni to się zdarza notorycznie,
  // a licząc tylko domknięte dni widzielibyśmy zero przy klientach, którzy ćwiczą.
  // Wykonanie zna tylko slot, więc dzień trzeba odczytać z planu.
  const dzienSlotu = new Map(zapisany.plan.sloty.map((s) => [s.positionId, s.dzien]));
  const kluczDnia = (tydzien: number, dzien: number | undefined) => `${tydzien}/${dzien}`;
  const domkniete = new Set(ukonczone.map((u) => kluczDnia(u.tydzien, u.dzien)));
  // Tydzień maksów to jeden dzień, choć boje stoją w planie w różnych dniach.
  const dzienWpisu = (w: magazyn.Wykonanie) =>
    w.tydzien === TYDZIEN_MAKSOW ? 1 : dzienSlotu.get(w.positionId);
  const rozpoczete = new Set(
    wykonania
      .map((w) => kluczDnia(w.tydzien, dzienWpisu(w)))
      .filter((k) => !k.endsWith("/undefined") && !domkniete.has(k)),
  );
  const tygodnie = tygodnieRealizacji(zapisany.plan, dniWPlanie.size);
  const wTygodniu = (zbior: Set<string>, tydzien: number) =>
    [...zbior].filter((k) => k.startsWith(`${tydzien}/`)).length;

  return {
    // Link jest jeden na klienta i przeżywa cykle, więc pytamy o klienta.
    maDostep: Boolean((klient ?? magazyn.wczytajKlienta(zapisany.trenerId, zapisany.klientId))?.token),
    trenowaneDni: dniWPlanie.size,
    zaplanowanych: tygodnie.reduce((a, t) => a + t.zDnia, 0),
    ukonczonych: domkniete.size,
    rozpoczetych: rozpoczete.size,
    // Cykl zakończony przed czasem (23.11.2026) — reszta to pominięte. Kto:
    // trener (przycisk w konsoli) albo klient (w aplikacji, z datą).
    zakonczony: zapisany.status === "zakończony",
    zakonczonyPrzezKlienta: zapisany.status === "zakończony" ? zapisany.zakonczonyPrzezKlienta ?? null : null,
    ostatniaAktywnosc,
    dniOdOstatniej,
    odczucia: {
      latwe: wykonania.filter((w) => w.feedback === "za łatwe").length,
      ok: wykonania.filter((w) => w.feedback === "OK").length,
      trudne: wykonania.filter((w) => w.feedback === "za trudne").length,
    },
    tygodnie: tygodnie.map((t) => ({
      ...t,
      ukonczonych: wTygodniu(domkniete, t.tydzien),
      rozpoczetych: wTygodniu(rozpoczete, t.tydzien),
    })),
  };
}

/**
 * Tygodnie, które klient ma do zrobienia: sześć roboczych i te po cyklu.
 * Deload ma tyle dni co plan, tydzień maksów — jeden (wszystkie boje naraz).
 */
function tygodnieRealizacji(plan: Plan, dniWPlanie: number) {
  const maksy = plan.tydzienMaksow
    ? (tydzienWyliczony(przeliczPlan(plan), TYDZIEN_MAKSOW)?.sloty.length ?? 0) > 0
    : false;
  return tygodniePlanu(plan)
    .filter((tydzien) => tydzien !== TYDZIEN_MAKSOW || maksy)
    .map((tydzien) => ({
      tydzien,
      numer: numerTygodniaNaEkranie(plan, tydzien),
      rodzaj: tydzien === TYDZIEN_DELOADU ? "deload" : tydzien === TYDZIEN_MAKSOW ? "maksy" : null,
      zDnia: tydzien === TYDZIEN_MAKSOW ? 1 : dniWPlanie,
    }));
}

/**
 * Propozycje nowego 1RM odczytane z serii roboczych.
 *
 * Arkusz umie tylko jedno: seria maksymalna na starcie cyklu. Tu zamiast tego
 * czytamy, co klient faktycznie podnosił przez sześć tygodni. Trener dostaje
 * propozycję i decyduje — nic nie zmienia się samo.
 */
/**
 * Propozycje nowego 1RM policzone z serii roboczych.
 *
 * `zrodlo` to cykl, z którego bierzemy wykonania; `serieObecne` to serie
 * maksymalne planu, który ma być poprawiony. Zwykle jedno i drugie pochodzi
 * z tego samego planu — ale przy pierwszym tygodniu nowego cyklu wykonań
 * jeszcze nie ma, a te z cyklu poprzedniego są najlepszym, co mamy.
 */
function propozycje1RM(
  zrodlo: magazyn.ZapisanyPlan,
  wynikZrodla: ReturnType<typeof przeliczPlan>,
  serieObecne: readonly SeriaMaksymalna[] = zrodlo.plan.serieMaksymalne,
) {
  const zapisany = zrodlo;
  const wynik = wynikZrodla;
  const wykonania = (zapisany.wykonania ?? [])
    .filter((w) => w.ciezarWykonany && w.powtorzeniaWykonane)
    .sort((a, b) => a.data.localeCompare(b.data));
  if (wykonania.length === 0) return [];

  // 1RM ustalone serią z treningu (kalibracja, zmiana w środku cyklu) już
  // zawiera serie do tego tygodnia — nie wracają jako propozycja tego samego.
  const ustaloneDoTygodnia = new Map(serieObecne
    .flatMap((s) => s.kalibracja ? [[s.cwiczenieId, s.kalibracja.tydzien] as const] : []));
  // Sloty grupujemy po ćwiczeniu — to samo ćwiczenie może stać w kilku dniach.
  const wgCwiczenia = new Map<string, SeriaRobocza[]>();
  for (const w of wykonania) {
    // Tylko sześć tygodni pracy: deload idzie celowo lżej, a wynik z tygodnia
    // maksów wchodzi do nowego cyklu wprost (`serieZTygodniaMaksow`).
    const slot = wynik.tygodnie.find((t) => t.tydzien === w.tydzien)?.sloty.find((s) => s.positionId === w.positionId);
    if (!slot?.cwiczenie || typeof slot.rpe !== "number") continue;
    // Dwubój (16.10.2026) nie: seria techniczna na 70 % nic nie mówi o maksimum,
    // a jego RPE to tylko odpowiednik procentu. 1RM daje próba pojedynczego.
    if (slot.dwuboj) continue;
    // Ćwiczenie z wpisu, nie ze slotu. Po podmianie w środku cyklu slot mówi,
    // co klient robi **teraz** — a te kilogramy podniósł na czymś innym
    // i policzone jako nowe ćwiczenie wróciłyby na sztangę w kolejnym cyklu.
    // Stare wpisy nie mają tej informacji; dla nich slot to nadal najlepsze,
    // co mamy.
    const cwiczenieWykonane = w.cwiczenieId ?? slot.cwiczenie.id;
    if (kolejnosc(w.tydzien) <= kolejnosc(ustaloneDoTygodnia.get(cwiczenieWykonane) ?? 0)) continue;
    const lista = wgCwiczenia.get(cwiczenieWykonane) ?? [];
    lista.push({
      ciezar: w.ciezarWykonany!,
      powtorzenia: w.powtorzeniaWykonane!,
      rpePlanowane: slot.rpe,
      feedback: w.feedback ?? null,
    });
    wgCwiczenia.set(cwiczenieWykonane, lista);
  }

  return [...wgCwiczenia].flatMap(([cwiczenieId, serie]) => {
    const obecne = rozwiaz1RM(cwiczenieId, serieObecne);
    const p = propozycja1RM(serie, obecne);
    if (!p || p.oneRM === obecne) return [];   // przyjęte albo bez zmiany — nie ma o czym mówić
    return [{
      cwiczenieId,
      nazwa: katalog.poId(cwiczenieId)?.nazwa ?? cwiczenieId,
      obecne1RM: obecne || null,
      ...p,
      ocena: ocenPropozycje(p),
    }];
  }).sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));
}

/**
 * Nowy cykl zaczyna z 1RM sprzed sześciu tygodni — bo serie maksymalne
 * przechodzą z poprzedniego planu razem z doborem ćwiczeń. Klient przez ten
 * czas urósł, więc każdy ciężar wychodzi za lekki, a na ekranie nie widać
 * nawet, że liczby są stare.
 *
 * Konsola umie policzyć nowy 1RM z tego, co klient faktycznie podnosił — tyle
 * że te dane zostały w poprzednim cyklu. Wyciągamy je stamtąd i pokazujemy
 * przy nowym planie. Nic się nie zmienia samo: to dalej propozycja z przyciskiem.
 */
function scalPropozycje<T extends { cwiczenieId: string }>(wlasne: T[], starsze: T[]): T[] {
  // Świeższe dane wygrywają: wykonanie z tego cyklu mówi więcej niż sprzed sześciu tygodni.
  const juzJest = new Set(wlasne.map((p) => p.cwiczenieId));
  return [...wlasne, ...starsze.filter((p) => !juzJest.has(p.cwiczenieId))];
}

function propozycjeZPoprzedniegoCyklu(zapisany: magazyn.ZapisanyPlan) {
  if (!zapisany.poprzedniId) return [];
  const poprzedni = magazyn.wczytaj(zapisany.trenerId, zapisany.poprzedniId);
  if (!poprzedni?.wykonania?.length) return [];

  // Boje zmaksowane w tygodniu maksów mają już 1RM z próby — szacunek
  // z serii roboczych tego samego cyklu mógłby go tylko po cichu zaniżyć.
  const zMaksow = new Set(zapisany.plan.serieMaksymalne
    .filter((s) => s.zTygodniaMaksow != null).map((s) => s.cwiczenieId));
  return propozycje1RM(poprzedni, przeliczPlan(poprzedni.plan), zapisany.plan.serieMaksymalne)
    .filter((p) => zapisany.plan.sloty.some((s) => s.cwiczenieId === p.cwiczenieId))
    .filter((p) => !zMaksow.has(p.cwiczenieId))
    .map((p) => ({ ...p, zPoprzedniegoCyklu: poprzedni.wersja }));
}

/**
 * Nagranie klienta do odtworzenia (29.11.2026) — z obsługą `Range`, bez której
 * Safari na iPhonie i iPadzie w ogóle nie odtwarza wideo.
 */
function wyslijNagranie(req: IncomingMessage, res: ServerResponse, sciezka: string, typ: string) {
  if (!existsSync(sciezka)) return blad(res, "Tego nagrania już nie ma.", 404);
  const rozmiar = statSync(sciezka).size;
  // `pipeline`, nie `pipe` (25.12.2026): przewinięte albo zamknięte nagranie
  // zostawiało na serwerze otwarty plik — przy wielu odtworzeniach do skutku.
  const pusc = (plik: ReturnType<typeof createReadStream>) => { pipeline(plik, res, () => {}); };
  const zakres = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  if (zakres && (zakres[1] || zakres[2])) {
    let od = zakres[1] ? Number(zakres[1]) : rozmiar - Number(zakres[2]);
    let doBajtu = zakres[1] && zakres[2] ? Number(zakres[2]) : rozmiar - 1;
    od = Math.max(0, od); doBajtu = Math.min(doBajtu, rozmiar - 1);
    if (od > doBajtu) {
      res.writeHead(416, { "content-range": `bytes */${rozmiar}` });
      return void res.end();
    }
    res.writeHead(206, { "content-type": typ, "content-length": doBajtu - od + 1, "accept-ranges": "bytes",
      "content-range": `bytes ${od}-${doBajtu}/${rozmiar}`, "cache-control": "private, no-store" });
    return pusc(createReadStream(sciezka, { start: od, end: doBajtu }));
  }
  res.writeHead(200, { "content-type": typ, "content-length": rozmiar, "accept-ranges": "bytes",
    "cache-control": "private, no-store" });
  pusc(createReadStream(sciezka));
}

/**
 * Powiadomienie na telefon klienta o odpowiedzi trenera na nagranie
 * (29.11.2026): komentarz, ocena, zdjęcie albo film. Bez imienia i bez treści
 * komentarza — tylko ćwiczenie i tydzień; dotknięcie otwiera to ćwiczenie.
 */
function powiadomONagraniu(trenerId: number, nagranieId: string): void {
  const n = odKlienta.nagranieTrenera(trenerId, nagranieId);
  const zapisany = n ? magazyn.wczytaj(trenerId, n.planId) : null;
  const klient = zapisany ? magazyn.wczytajKlienta(trenerId, zapisany.klientId) : null;
  if (!n || !zapisany || !klient?.token) return;
  const nazwa = katalog.poId(n.cwiczenieId ?? "")?.nazwa ?? "";
  const numer = numerTygodniaNaEkranie(zapisany.plan, n.tydzien);
  const en = zapisany.jezyk === "en";
  powiadomienia.zaplanuj(trenerId, klient.id, {
    tytul: en ? "Your coach replied to your video" : "Trener odpowiedział na Twoje nagranie",
    tresc: `${nazwa}${nazwa ? " · " : ""}${en ? "week" : "tydzień"} ${numer}`,
    url: `/k/${klient.token}?nagranie=${encodeURIComponent(n.id)}`,
    tag: `nagranie-${n.id}`,
  });
}

/** Powiadomienie: trener odpisał na notatkę (11.12.2026) — jak przy nagraniu, bez treści. */
function powiadomONotatce(trenerId: number, n: odKlienta.NotatkaKlienta): void {
  const zapisany = magazyn.wczytaj(trenerId, n.planId);
  const klient = zapisany ? magazyn.wczytajKlienta(trenerId, zapisany.klientId) : null;
  if (!zapisany || !klient?.token) return;
  const nazwa = katalog.poId(n.cwiczenieId ?? "")?.nazwa ?? "";
  const en = zapisany.jezyk === "en";
  powiadomienia.zaplanuj(trenerId, klient.id, {
    tytul: en ? "Your coach replied to your note" : "Trener odpisał na Twoją notatkę",
    tresc: `${nazwa}${nazwa ? " · " : ""}${en ? "week" : "tydzień"} ${numerTygodniaNaEkranie(zapisany.plan, n.tydzien)}`,
    url: `/k/${klient.token}?nagranie=${encodeURIComponent(`notatka-${n.positionId}-${n.tydzien}`)}`,
    tag: `notatka-${n.positionId}-${n.tydzien}`,
  });
}

/** Notatki i nagrania klienta z nazwami ćwiczeń i numerami tygodni — do konsoli. */
function odKlientaPlanu(zapisany: magazyn.ZapisanyPlan) {
  const nazwa = (id: string | null, positionId: string) =>
    katalog.poId(id ?? zapisany.plan.sloty.find((x) => x.positionId === positionId)?.cwiczenieId ?? "")?.nazwa ?? "—";
  const lp = (positionId: string) => (zapisany.plan.sloty.find((x) => x.positionId === positionId)?.lp ?? "").replace(/\.$/, "");
  const opis = <T extends { id?: string; positionId: string; tydzien: number; cwiczenieId: string | null }>(x: T) => ({
    ...x, planId: zapisany.id,
    // Serwer przerabia je właśnie na H.264 (`konwersja-nagran.ts`).
    ...(x.id && konwersja.przygotowywane(x.id) ? { przygotowywane: true } : {}),
    wersja: zapisany.wersja, nazwaPlanu: nazwaPlanu(zapisany),
    numer: numerTygodniaNaEkranie(zapisany.plan, x.tydzien), nazwa: nazwa(x.cwiczenieId, x.positionId), lp: lp(x.positionId),
    dzien: zapisany.plan.sloty.find((y) => y.positionId === x.positionId)?.dzien ?? null,
  });
  return {
    notatki: odKlienta.notatkiPlanu(zapisany.trenerId, zapisany.id).map(opis),
    nagrania: odKlienta.nagraniaPlanu(zapisany.trenerId, zapisany.id).map(opis),
  };
}

/**
 * Dlaczego plan innej długości niż 6 tygodni nie ma arkusza (22.11.2026).
 * Konsola pokazuje to samo zdanie zamiast przycisku pobierania.
 */
function bezArkuszaPowod(plan: Plan): string {
  return `Arkusz jest tylko dla planów sześciotygodniowych: szablon trenera ma zakładki T1–T6, `
    + `a ten plan ma ${liczbaTygodni(plan)} tygodni — część z nich by się nie zmieściła albo zostałaby pusta. `
    + `Plan działa normalnie w konsoli i w telefonie klienta.`;
}

/**
 * Gdzie w cyklu jest klient, licząc od daty startu.
 * Cykl to sześć tygodni; po ostatnim czas na nową wersję planu.
 */
function cyklWCzasie(zapisany: magazyn.ZapisanyPlan) {
  // Z deloadem i maksami cykl ma siedem albo osiem tygodni, nie sześć.
  const tygodni = tygodniePlanu(zapisany.plan).length;
  const dlugosc = tygodni * 7;
  const dni = dniOd(zapisany.dataStartu);
  if (dni === null) return { tydzien: null, tygodni, doStartu: null, doKonca: null, poCyklu: false };
  // Data startu w przyszłości — plan czeka, cykl jeszcze się nie zaczął.
  if (dni < 0) {
    return { tydzien: null, tygodni, doStartu: -dni, doKonca: dlugosc - dni, poCyklu: false };
  }
  return {
    // Numer na ekranie (1…7 albo 8), nie klucz tygodnia.
    tydzien: Math.min(Math.floor(dni / 7) + 1, tygodni),
    tygodni,
    doStartu: null,
    doKonca: dlugosc - dni,
    poCyklu: dni >= dlugosc,
  };
}

/** Ile dni bez treningu znaczy „stanął". Tyle samo, co próg sygnału na liście. */
export const PROG_STANAL = 10;

export type Powod =
  | { rodzaj: "stanal"; dni: number }
  | { rodzaj: "zrobiony"; ukonczonych: number }
  | { rodzaj: "koniec cyklu"; doKonca: number }
  | { rodzaj: "po cyklu"; dni: number }
  | { rodzaj: "bez linku" }
  | { rodzaj: "nie zaczal"; dni: number }
  | { rodzaj: "zakonczyl klient"; ukonczonych: number; zaplanowanych: number; dni: number }
  | { rodzaj: "nagrania"; ile: number }
  | { rodzaj: "notatki"; ile: number };

/**
 * Kto dziś wymaga uwagi trenera.
 *
 * To jest odpowiedź na pytanie, którego arkusz nie umiał zadać: przy kilkunastu
 * klientach trzeba było otwierać kilkanaście plików, żeby zauważyć, że ktoś
 * zniknął.
 *
 * Jeden wiersz na **klienta**, nie na plan. Wcześniej lista liczyła każdy
 * wysłany plan osobno, więc klient z trzema zamkniętymi cyklami wołał o uwagę
 * trzy razy — a wołać ma o niego jego bieżący plan, ten sam, który widzi
 * pod swoim linkiem.
 */
/**
 * Nazwa planu nadana przez trenera (06.11.2026) albo `null`. Osobne pole
 * `tytul`: `nazwa` każdy plan ma od założenia (imię klienta z tamtego dnia),
 * więc po zmianie imienia klienta wyglądałaby jak nazwa planu.
 */
function nazwaPlanu(zapisany: magazyn.ZapisanyPlan): string | null {
  return zapisany.plan.tytul?.trim() || null;
}

/** Nazwa planu z konsoli: tekst do 60 znaków, pusta = bez nazwy. */
const NAZWA_PLANU_MAKS = 60;

/** Skrzynka „Od klientów” (24.12.2026) — dane z aktywnych planów; reguły w `skrzynka-od-klientow.ts`. */
function skrzynka(trenerId: number) {
  const dane: DaneKlienta[] = [];
  for (const klient of magazyn.listaKlientow(trenerId)) {
    const zapisany = magazyn.aktywnyPlan(trenerId, klient.id);
    if (!zapisany || zapisany.status === "szkic") continue;
    const { notatki, nagrania } = odKlientaPlanu(zapisany);
    const slot = (positionId: string) => zapisany.plan.sloty.find((x) => x.positionId === positionId);
    const zaTrudne = (zapisany.wykonania ?? []).filter((w) => w.feedback === "za trudne").map((w) => ({
      positionId: w.positionId, tydzien: w.tydzien, data: w.data,
      numer: numerTygodniaNaEkranie(zapisany.plan, w.tydzien),
      nazwa: katalog.poId(w.cwiczenieId ?? slot(w.positionId)?.cwiczenieId ?? "")?.nazwa ?? "—",
      lp: (slot(w.positionId)?.lp ?? "").replace(/\.$/, ""),
    }));
    dane.push({
      klientId: klient.id, klient: klient.nazwa, nazwaPlanu: nazwaPlanu(zapisany), planId: zapisany.id,
      przejrzane: odKlienta.przejrzaneOdKlienta(trenerId, klient.id),
      notatki, nagrania, zaTrudne,
    });
  }
  return skrzynkaOdKlientow(dane);
}

function wymagajaUwagi(trenerId: number) {
  const wynik: { id: string; klientId: string; klient: string; wersja: number; nazwaPlanu: string | null;
    powody: Powod[] }[] = [];

  for (const klient of magazyn.listaKlientow(trenerId)) {
    const zapisany = magazyn.aktywnyPlan(trenerId, klient.id);
    // Klient sam zakończył cykl w aplikacji (23.11.2026) — czas na kolejny plan.
    // Woła, dopóki trener nie wyśle następnego (wtedy aktywny jest nowy).
    if (zapisany?.status === "zakończony" && zapisany.zakonczonyPrzezKlienta) {
      const r = realizacja(zapisany, klient);
      wynik.push({
        id: zapisany.id, klientId: klient.id, klient: klient.nazwa, wersja: zapisany.wersja,
        nazwaPlanu: nazwaPlanu(zapisany),
        powody: [{ rodzaj: "zakonczyl klient", ukonczonych: r.ukonczonych, zaplanowanych: r.zaplanowanych,
          dni: Math.max(0, dniOd(zapisany.zakonczonyPrzezKlienta) ?? 0) }],
      });
      continue;
    }
    if (!zapisany || zapisany.status !== "wysłany") continue;

    const r = realizacja(zapisany, klient);
    const c = cyklWCzasie(zapisany);
    const powody: Powod[] = [];

    if (!r.maDostep) {
      powody.push({ rodzaj: "bez linku" });
    } else if (r.dniOdOstatniej === null) {
      const odWyslania = dniOd(zapisany.zmieniony);
      if (odWyslania !== null && odWyslania >= 3) {
        powody.push({ rodzaj: "nie zaczal", dni: odWyslania });
      }
    } else if (r.dniOdOstatniej > PROG_STANAL) {
      powody.push({ rodzaj: "stanal", dni: r.dniOdOstatniej });
    }

    /**
     * Cykl przerobiony do końca — najpilniejszy powód, jaki może się tu pojawić,
     * bo klient **nie ma już czego trenować**.
     *
     * Pozostałe powody „końca cyklu" liczą się z daty startu, a ta bywa pusta:
     * plan bez wpisanej daty nie wołał więc o uwagę nigdy. Sprawdzone —
     * klient z 12 z 12 domkniętych treningów nie pojawiał się na liście
     * ani razu, choć to jest dokładnie ta chwila, w której trener ma zadziałać.
     */
    if (r.zaplanowanych > 0 && r.ukonczonych >= r.zaplanowanych) {
      powody.push({ rodzaj: "zrobiony", ukonczonych: r.ukonczonych });
    } else if (c.poCyklu) {
      powody.push({ rodzaj: "po cyklu", dni: -c.doKonca! });
    } else if (c.doKonca !== null && c.doKonca <= 7) {
      powody.push({ rodzaj: "koniec cyklu", doKonca: c.doKonca });
    }

    // Nagrania klienta bez Twojego komentarza ani oceny (29.11.2026).
    const bezKomentarza = odKlienta.nagraniaPlanu(trenerId, zapisany.id).filter((n) => !n.komentarz && !n.ocena && !n.odpowiedzi.length).length;
    if (bezKomentarza > 0) powody.push({ rodzaj: "nagrania", ile: bezKomentarza });
    // Nowe notatki klienta od ostatniego przejrzenia (08.12.2026).
    const notatek = odKlienta.noweNotatki(trenerId, zapisany.id, odKlienta.przejrzaneOdKlienta(trenerId, klient.id));
    if (notatek > 0) powody.push({ rodzaj: "notatki", ile: notatek });

    if (powody.length > 0) {
      wynik.push({
        id: zapisany.id, klientId: klient.id,
        klient: klient.nazwa, wersja: zapisany.wersja, nazwaPlanu: nazwaPlanu(zapisany), powody,
      });
    }
  }

  // Najpierw ci, którzy skończyli — bo nie mają już czego robić. Potem ci,
  // którzy zniknęli. Reszta poczeka.
  const waga = (p: Powod) =>
    p.rodzaj === "zrobiony" || p.rodzaj === "zakonczyl klient" ? 0 : p.rodzaj === "nagrania" || p.rodzaj === "notatki" ? 0.5 : p.rodzaj === "stanal" ? 1
      : p.rodzaj === "nie zaczal" ? 2 : p.rodzaj === "bez linku" ? 3
        : p.rodzaj === "po cyklu" ? 4 : 5;
  return wynik.sort((a, b) => Math.min(...a.powody.map(waga)) - Math.min(...b.powody.map(waga)));
}

/**
 * Postęp klienta w cyklu — do pokazania jemu, nie trenerowi.
 *
 * Trzy rzeczy, których arkusz nie umiał: co ćwiczenie robi w czasie, ile
 * treningów odhaczonych i jak idzie waga. Wszystkie trzy liczą się z historii
 * wykonań, która powstaje sama przy odhaczaniu.
 */
function postepKlienta(zapisany: magazyn.ZapisanyPlan, wynik: ReturnType<typeof przeliczPlan>) {
  const wykonania = zapisany.wykonania ?? [];
  const ukonczone = zapisany.ukonczoneDni ?? [];
  const dniWPlanie = new Set(zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien));

  // Co ćwiczenie zrobiło w czasie — tylko tam, gdzie klient wpisał ciężar.
  const wgCwiczenia = new Map<string, {
    nazwa: string;
    bez1RM: boolean;
    punkty: {
      tydzien: number; numer: number; rodzaj: string | null;
      ciezar: number; powtorzenia: number; oneRM: number | null;
    }[];
  }>();
  for (const w of wykonania) {
    if (!w.ciezarWykonany || !w.powtorzeniaWykonane) continue;
    // Także deload i maksy: jedno powtórzenie na RPE 10 to najczystszy
    // odczyt siły, jaki ten ekran może dostać.
    const slot = tydzienWyliczony(wynik, w.tydzien)?.sloty.find((s) => s.positionId === w.positionId);
    if (!slot?.cwiczenie || typeof slot.rpe !== "number") continue;
    // Ćwiczenie, które klient wtedy faktycznie robił — trener mógł później
    // wstawić w to miejsce inne, a cudze kilogramy nie są niczyim postępem.
    const cwiczenie = (w.cwiczenieId ? katalog.poId(w.cwiczenieId) : null) ?? slot.cwiczenie;
    // Ciężar ustawiany ręcznie (np. Dead bug z 2 kg) nie ma 1RM — tabela RPE
    // nic o takim ruchu nie wie, a „1RM ≈ 6 kg" przy dead bugu to bzdura.
    // Zostają same kilogramy.
    const bez1RM = PROGRESJE_BEZ_CIEZARU.includes(cwiczenie.progresja);
    const e = bez1RM ? null : oneRMzSerii({
      ciezar: w.ciezarWykonany,
      powtorzenia: w.powtorzeniaWykonane,
      rpePlanowane: slot.rpe,
      feedback: w.feedback ?? null,
    });
    if (!bez1RM && !e) continue;
    const wpis = wgCwiczenia.get(cwiczenie.id)
      ?? { nazwa: cwiczenie.nazwa, bez1RM, punkty: [] };
    wpis.punkty.push({
      tydzien: w.tydzien,
      numer: numerTygodniaNaEkranie(zapisany.plan, w.tydzien),
      rodzaj: tydzienWyliczony(wynik, w.tydzien)?.rodzaj ?? null,
      ciezar: w.ciezarWykonany,
      powtorzenia: w.powtorzeniaWykonane,
      oneRM: e?.oneRM ?? null,
    });
    wgCwiczenia.set(cwiczenie.id, wpis);
  }

  const cwiczenia = [...wgCwiczenia]
    .map(([cwiczenieId, w]) => {
      const punkty = w.punkty.sort((a, b) => kolejnosc(a.tydzien) - kolejnosc(b.tydzien));
      const pierwszy = punkty[0]!;
      const ostatni = punkty.at(-1)!;
      /*
       * Zmiana liczona z szacowanego 1RM, a nie z kilogramów na sztandze.
       *
       * Kilogramy wynikają z programowania, nie z formy: plan zmienia ciężar
       * i powtórzenia tydzień po tygodniu, a w T4 restartuje blok niżej.
       * Zgłoszone z testów: przy 55 kg × 9 w T1 i 50 kg × 11 w T2 nagłówek
       * mówił „−5 kg (−9,1%)", czyli regres — a siła zmieniła się o 2%.
       * Kilogramy zostają w punktach tydzień po tygodniu, tam, gdzie mają sens.
       */
      return {
        cwiczenieId,
        nazwa: w.nazwa,
        bez1RM: w.bez1RM,
        punkty,
        // Ile różnych tygodni — przy jednym nie ma z czym porównać.
        tygodni: new Set(punkty.map((x) => x.tydzien)).size,
        oneRMPierwszy: pierwszy.oneRM,
        oneRMOstatni: ostatni.oneRM,
        zmiana1RMProc: pierwszy.oneRM && ostatni.oneRM
          ? zaokraglij(((ostatni.oneRM - pierwszy.oneRM) / pierwszy.oneRM) * 100, 1)
          : null,
        // Przy ciężarze bez 1RM porównuje się same kilogramy.
        ciezarPierwszy: pierwszy.ciezar,
        ciezarOstatni: ostatni.ciezar,
      };
    })
    .sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));

  const waga = [...(zapisany.waga ?? [])].sort((a, b) => a.data.localeCompare(b.data));

  return {
    frekwencja: (() => {
      const tygodnie = tygodnieRealizacji(zapisany.plan, dniWPlanie.size);
      return {
        ukonczonych: ukonczone.length,
        zaplanowanych: tygodnie.reduce((a, t) => a + t.zDnia, 0),
        tygodnie: tygodnie.map((t) => ({
          ...t,
          ukonczonych: ukonczone.filter((u) => u.tydzien === t.tydzien).length,
        })),
      };
    })(),
    cwiczenia,
    waga: {
      punkty: waga,
      zmianaKg: waga.length >= 2
        ? zaokraglij(waga.at(-1)!.kg - waga[0]!.kg, 1)
        : null,
    },
  };
}

/**
 * Moduły towarzyszące planowi siłowemu: oddech i bieg.
 * Oba są niezależne od reszty — liczą się z własnych pól i niczego nie zmieniają
 * w planie. Jeśli trener ich nie wypełni, po prostu ich nie ma.
 */
function moduly(zapisany: magazyn.ZapisanyPlan) {
  const o = zapisany.oddech;
  const b = zapisany.bieg;
  const tempoBazowe = b ? tempoTestowe(b) : null;
  return {
    oddech: {
      wejscie: o ?? { twot: null, przeciwwskazania: false },
      dawka: o?.twot != null ? dawkaOddechowa(o.twot, o.przeciwwskazania) : null,
      // Lista idzie z silnika, a nie z szablonu strony. Przepisana do HTML-a
      // rozjechałaby się z tą, według której moduł faktycznie się zatrzymuje —
      // a to jest pole, przy którym rozjazd znaczy zdrowie klienta.
      przeciwwskazaniaLista: PRZECIWWSKAZANIA,
      // Technika bloków, pomiar TWOT, retest, kiedy przerwać — teksty trenera
      // z arkusza, żeby klient wiedział, co ma robić (27.09.2026).
      objasnienia: OBJASNIENIA_ODDECHU,
    },
    bieg: {
      wejscie: b ?? {},
      hrMax: b ? hrMax(b) : null,
      tempoTestowe: tempoBazowe === null ? null : tempoTekst(tempoBazowe),
      strefy: b ? strefyTetna(b) : [],
      tempa: b ? tempaTreningowe(b) : [],
      tygodnie: b ? planBiegowy(b) : [],
    },
  };
}

/**
 * Porównanie z poprzednim cyklem klienta.
 *
 * Arkusz widzi jeden plan naraz — żeby odpowiedzieć na pytanie „czy w tym
 * cyklu robi więcej", trzeba było otworzyć dwa pliki obok siebie. Przy
 * czwartej wersji planu to przestaje działać.
 *
 * `null`, gdy plan nie wskazuje poprzedniego cyklu albo poprzedni zniknął.
 */
function porownanieZPoprzednim(
  zapisany: magazyn.ZapisanyPlan,
  wynik: ReturnType<typeof przeliczPlan>,
) {
  if (!zapisany.poprzedniId) return null;
  const poprzedni = magazyn.wczytaj(zapisany.trenerId, zapisany.poprzedniId);
  if (!poprzedni) return null;

  const porownanie = porownajCykle(przeliczPlan(poprzedni.plan), wynik);
  return {
    ...porownanie,
    nazwaPoprzednia: `${poprzedni.klient} ${poprzedni.wersja}.0`,
    nazwaObecna: `${zapisany.klient} ${zapisany.wersja}.0`,
    podsumowanie: podsumujPorownanie(porownanie),
  };
}

/**
 * Kartoteka klienta — wszystkie jego cykle naraz.
 *
 * Konsola przez pierwsze fazy myślała planami: lista planów, ekran planu,
 * porównanie z poprzednim. Trener myśli ludźmi. Przy czwartej wersji planu
 * płaska lista przestaje odpowiadać na pytanie „jak idzie Zofii" —
 * odpowiada na nie dopiero cała seria cykli obok siebie.
 */
function kartotekaKlienta(trenerId: number, klientId: string) {
  const klient = magazyn.wczytajKlienta(trenerId, klientId);
  if (!klient) return null;

  const plany = magazyn.planyKlienta(trenerId, klientId);
  const historia = historiaKlienta(plany.map((zapisany) => {
    const r = realizacja(zapisany, klient);
    return {
      wersja: zapisany.wersja,
      status: zapisany.status,
      dataStartu: zapisany.dataStartu,
      wynik: przeliczPlan(zapisany.plan),
      ukonczonych: r.ukonczonych,
      zaplanowanych: r.zaplanowanych,
    };
  }));

  const aktywny = magazyn.aktywnyPlan(trenerId, klientId);
  // Profil klienta (20.11.2026): „Teraz” — aktywny plan, a gdy go nie ma
  // (szkic po cyklu), najnowszy z wpisami klienta; „Dziennik” — wszystkie cykle.
  const biezacy = aktywny ?? [...plany].reverse().find((p) => (p.wykonania ?? []).length > 0) ?? null;
  return {
    // Analizy biegu przy kliencie, od najnowszych (05.12.2026).
    analizyBiegu: analizyBiegu.analizyKlienta(trenerId, klientId)
      .map((a) => ({ ...a, ...(konwersja.przygotowywane(a.id) ? { przygotowywane: true } : {}) })),
    // Czy klient ma włączone powiadomienia na telefonie (29.11.2026); kiedy
    // trener ostatnio przejrzał jego notatki i nagrania (08.12.2026).
    klient: { ...klient, powiadomienia: powiadomienia.maPowiadomienia(trenerId, klientId),
      przejrzaneOdKlienta: odKlienta.przejrzaneOdKlienta(trenerId, klientId) },
    historia,
    podsumowanie: podsumujHistorie(historia),
    teraz: biezacy ? {
      ...terazKlienta(biezacy),
      aktywny: biezacy.id === aktywny?.id,
      cykl: cyklWCzasie(biezacy),
      realizacja: realizacja(biezacy, klient),
    } : null,
    dziennik: dziennikTreningow(plany),
    // Notatki i nagrania klienta ze wszystkich cykli, od najnowszych (29.11.2026).
    odKlienta: (() => {
      const wszystko = plany.map(odKlientaPlanu);
      return {
        notatki: wszystko.flatMap((x) => x.notatki).sort((a, b) => b.data.localeCompare(a.data)),
        nagrania: wszystko.flatMap((x) => x.nagrania).sort((a, b) => b.data.localeCompare(a.data)),
      };
    })(),
    // Ćwiczenia, które klient robił — z ostatnim ciężarem i 1RM (24.11.2026).
    cwiczeniaKlienta: cwiczeniaKlienta(plany),
    // Do wyboru w „Historii ćwiczenia” (18.12.2026).
    cwiczeniaPlanow: cwiczeniaPlanow(plany),
    // 1RM przez cykle z treningów, bez RPE — jak „Progress 1RM” (23.11.2026).
    sciezki1RM: oneRMPrzezCykle(plany),
    normy: NORMY,
    waga: magazyn.wagaKlienta(trenerId, klientId),
    aktywnyPlanId: aktywny?.id ?? null,
    plany: plany.map((zapisany) => ({
      id: zapisany.id,
      wersja: zapisany.wersja,
      nazwaPlanu: nazwaPlanu(zapisany),
      status: zapisany.status,
      dataStartu: zapisany.dataStartu,
      zmieniony: zapisany.zmieniony,
      // Zmiany trenera czekają na zatwierdzenie — klient ich jeszcze nie widzi.
      zmianyCzekaja: Boolean(zapisany.wersjaKlienta),
      cwiczen: zapisany.plan.sloty.filter((slot) => slot.cwiczenieId).length,
      cykl: cyklWCzasie(zapisany),
      realizacja: realizacja(zapisany, klient),
    })),
  };
}

/** Wiersz listy klientów: kto to, ile cykli, co się z nim dzieje teraz. */
function pozycjaListyKlientow(trenerId: number, klient: magazyn.Klient) {
  const plany = magazyn.planyKlienta(trenerId, klient.id);
  const aktywny = magazyn.aktywnyPlan(trenerId, klient.id);
  const najnowszy = plany.at(-1) ?? null;
  return {
    id: klient.id,
    nazwa: klient.nazwa,
    maLink: Boolean(klient.token),
    cykli: plany.length,
    najnowszaWersja: najnowszy?.wersja ?? null,
    statusNajnowszego: najnowszy?.status ?? null,
    aktywnyPlanId: aktywny?.id ?? null,
    // Sygnał i tydzień cyklu bierzemy z planu, po którym klient dziś trenuje.
    realizacja: aktywny ? realizacja(aktywny, klient) : null,
    cykl: aktywny ? cyklWCzasie(aktywny) : null,
  };
}

const ZAPIS_SPRZED_RESETU = "Trener zresetował plan — ten zapis jest sprzed resetu, więc go pominąłem.";

/**
 * Zmiany trenera, które czekają na zatwierdzenie (`wersja-robocza.ts`) —
 * do paska nad planem: od kiedy, ile i jakie. `null`, gdy nic nie czeka.
 */
function zmianyDlaKlienta(zapisany: magazyn.ZapisanyPlan) {
  const w = zapisany.wersjaKlienta;
  if (!w) return null;
  const zmiany = podsumujZmiany(w.plan, zapisany.plan, w.pozycje, (id) => katalog.poId(id)?.nazwa ?? id);
  return { od: w.od, liczba: zmiany.length, zmiany: zmiany.slice(0, 40), wiecej: Math.max(0, zmiany.length - 40) };
}

/** Pełny obraz planu dla interfejsu: wynik, uwagi, gotowość. */
function obrazPlanu(zapisany: magazyn.ZapisanyPlan) {
  const klient = magazyn.wczytajKlienta(zapisany.trenerId, zapisany.klientId);
  const wynik = przeliczPlan(zapisany.plan);
  const uwagi = sprawdzPlan(zapisany.plan, wynik, {
    cwiczeniaZPoprzedniegoCyklu: magazyn.cwiczeniaZPoprzedniegoCyklu(zapisany),
  });
  // Wersja klienta zostaje na serwerze — konsola dostaje z niej tylko listę zmian.
  const { wersjaKlienta, ...bezWersjiKlienta } = zapisany;
  return {
    zapisany: bezWersjiKlienta,
    zmianyDlaKlienta: zmianyDlaKlienta(zapisany),
    klient,
    wynik,
    uwagi,
    gotowy: planGotowyDoWyslania(uwagi),
    jednostronne: porownajLiczenieJednostronnych(zapisany.plan),
    realizacja: realizacja(zapisany, klient),
    propozycje1RM: scalPropozycje(
      propozycje1RM(zapisany, wynik), propozycjeZPoprzedniegoCyklu(zapisany)),
    porownanie: porownanieZPoprzednim(zapisany, wynik),
    moduly: moduly(zapisany),
    normy: NORMY,
    // Notatki i nagrania klienta w tym planie (29.11.2026).
    odKlienta: odKlientaPlanu(zapisany),
    // Ćwiczenia, które klient robił w innych cyklach (24.11.2026) — konsola
    // pokazuje przy ćwiczeniu „↺ robił…”, ostatni ciężar i 1RM.
    historiaCwiczen: Object.fromEntries(
      cwiczeniaKlienta(magazyn.planyKlienta(zapisany.trenerId, zapisany.klientId), zapisany.id)
        .map((c) => [c.cwiczenieId, c])),
    // Ranking ćwiczeń po stresie i skoki stresu planu (23.11.2026).
    stresCwiczen: stresCwiczen(wynik),
    skokiPlanu: skokiStresu(wynik.tygodnie.map((t) => Math.round(t.bilans.razem * 100) / 100)),
    // Plan innej długości niż 6 tygodni nie ma arkusza — konsola mówi dlaczego.
    bezArkusza: liczbaTygodni(zapisany.plan) !== 6 ? bezArkuszaPowod(zapisany.plan) : null,
  };
}

/**
 * Plan widziany oczami klienta — tylko to, co potrzebne na siłowni.
 * Bez analizy stresu, bez norm, bez nazwisk innych klientów.
 */
/** Okienko „Link dla klienta”: język planu, teksty trenera z tłumaczeniami i czy AI może zaproponować resztę. */
function jezykPlanu(zapisany: magazyn.ZapisanyPlan) {
  return { planId: zapisany.id, jezyk: zapisany.jezyk ?? "pl", teksty: tekstyTrenera(zapisany), ai: stanAI().dostepna };
}

/**
 * Widok dla telefonu. Plan po angielsku (27.10.2026): `jezyk: "en"` mówi
 * telefonowi, żeby przełączył aplikację, a teksty trenera przychodzą już
 * przetłumaczone (`podmienTeksty`).
 */
function widokKlienta(zapisany: magazyn.ZapisanyPlan) {
  const widok = widokKlientaPoPolsku(zapisany);
  return zapisany.jezyk === "en"
    ? { ...podmienTeksty(widok, zapisany.tlumaczenia ?? {}), jezyk: "en" as const }
    : widok;
}

function widokKlientaPoPolsku(zapisany: magazyn.ZapisanyPlan) {
  const wynik = przeliczPlan(zapisany.plan);
  // Notatki od klienta — po kolei w czasie, żeby „ostatnia wcześniejsza” była ostatnia.
  const notatkiKlienta = odKlienta.notatkiPlanu(zapisany.trenerId, zapisany.id)
    .sort((a, b) => kolejnosc(a.tydzien) - kolejnosc(b.tydzien));
  const nagraniaKlienta = odKlienta.nagraniaPlanu(zapisany.trenerId, zapisany.id);
  const ukonczone = zapisany.ukonczoneDni ?? [];
  const wykonanie = (positionId: string, tydzien: number) =>
    (zapisany.wykonania ?? []).find((w) => w.positionId === positionId && w.tydzien === tydzien);

  /** Czy wpis dotyczy ćwiczenia, które w tym slocie stoi teraz. */
  const zTegoCwiczenia = (
    w: magazyn.Wykonanie, s: { cwiczenie?: { id: string } | null },
  ) =>
    // Wpisy sprzed wprowadzenia kolumny nie wiedzą, czego dotyczyły — wtedy
    // zostaje przy nich to, co dotąd: przyjmujemy, że to ten slot.
    !w.cwiczenieId || w.cwiczenieId === s.cwiczenie?.id;

  const wykonanieTegoCwiczenia = (
    s: { positionId: string; cwiczenie?: { id: string } | null }, tydzien: number,
  ) => {
    const w = wykonanie(s.positionId, tydzien);
    return w && zTegoCwiczenia(w, s) ? w : undefined;
  };

  /**
   * Co klient robił w tym miejscu, **zanim** trener podmienił ćwiczenie.
   *
   * Slot trzyma jedno ćwiczenie na cały cykl, więc po podmianie przerobione
   * tygodnie noszą nową nazwę. Ukrycie tamtych liczb było pierwszym krokiem —
   * lepsze od przypisania ich nowemu ćwiczeniu, ale klient tracił przez to
   * własną historię. Pokazujemy ją więc pod prawdziwą nazwą i **tylko do
   * odczytu**: gdyby wróciła do pól, dałoby się ją zapisać na nowo, już pod
   * ćwiczeniem, którego nie było.
   */
  const wczesniejWTymMiejscu = (
    s: { positionId: string; cwiczenie?: { id: string } | null }, tydzien: number,
  ) => {
    const w = wykonanie(s.positionId, tydzien);
    if (!w || zTegoCwiczenia(w, s)) return null;
    return {
      nazwa: katalog.poId(w.cwiczenieId!)?.nazwa ?? w.cwiczenieId!,
      ciezarWykonany: w.ciezarWykonany ?? null,
      powtorzeniaWykonane: w.powtorzeniaWykonane ?? null,
      feedback: w.feedback ?? null,
    };
  };

  /**
   * Co klient zrobił przy tym ćwiczeniu ostatnim razem — przed tym tygodniem.
   *
   * Punkt 5 z listy Base44 (25.09.2026): historia tam, gdzie klient stoi ze
   * sztangą, a nie na osobnym ekranie. Ćwiczenie liczy się po tym, co klient
   * faktycznie robił (`cwiczenieId` wpisu), więc to samo ćwiczenie z innego
   * dnia też się liczy — a cudze kilogramy po podmianie nie. Wpisy z samą
   * oceną pomijamy: „Zakończ trening" dopisuje „OK" każdemu ćwiczeniu dnia,
   * także niezrobionemu. W pierwszym tygodniu nowego cyklu sięgamy do
   * poprzedniego — tam jest to, od czego klient zaczyna.
   */
  const poprzedniCykl = zapisany.poprzedniId
    ? magazyn.wczytaj(zapisany.trenerId, zapisany.poprzedniId) : null;
  const cwiczenieWpisu = (w: magazyn.Wykonanie, plan: Plan) =>
    w.cwiczenieId ?? plan.sloty.find((x) => x.positionId === w.positionId)?.cwiczenieId;
  const zSeriami = (w: magazyn.Wykonanie) =>
    serieWpisu(w).some((x) => x.ciezar || x.powtorzenia);
  const najnowszy = (wpisy: magazyn.Wykonanie[], positionId: string) =>
    [...wpisy].sort((a, b) => kolejnosc(b.tydzien) - kolejnosc(a.tydzien)
      || Number(b.positionId === positionId) - Number(a.positionId === positionId)
      || b.data.localeCompare(a.data))[0];
  const ostatnio = (cwiczenieId: string, positionId: string, tydzien: number) => {
    const tutaj = najnowszy((zapisany.wykonania ?? []).filter((w) => kolejnosc(w.tydzien) < kolejnosc(tydzien)
      && cwiczenieWpisu(w, zapisany.plan) === cwiczenieId && zSeriami(w)), positionId);
    if (tutaj) {
      return { tydzien: numerTygodniaNaEkranie(zapisany.plan, tutaj.tydzien),
        serie: serieWpisu(tutaj), feedback: tutaj.feedback ?? null, cykl: null };
    }
    if (!poprzedniCykl) return null;
    const wczesniej = najnowszy((poprzedniCykl.wykonania ?? []).filter((w) =>
      cwiczenieWpisu(w, poprzedniCykl.plan) === cwiczenieId && zSeriami(w)), positionId);
    return wczesniej
      ? { tydzien: numerTygodniaNaEkranie(poprzedniCykl.plan, wczesniej.tydzien),
          serie: serieWpisu(wczesniej), feedback: wczesniej.feedback ?? null,
          cykl: poprzedniCykl.wersja }
      : null;
  };

  /**
   * TOP SET tydzień wcześniej (12.11.2026, trener: „dodajmy informację, ile kg
   * było w poprzednich tygodniach w top setach”). Ostatni tydzień cyklu,
   * w którym klient ten TOP SET zrobił — dzień domknięty albo wpis przy
   * TOP SECIE — z ciężarem klienta, a bez niego z planu.
   */
  const ostatniTopSet = (ts: { positionId: string; dzien: number; cwiczenie: { id: string } | null }, tydzien: number) => {
    for (const w of wczesniejszeRobocze(tydzien, zapisany.plan)) {
      const wtedy = wynik.tygodnie.find((t) => t.tydzien === w)?.topSety.find((x) => x.positionId === ts.positionId);
      if (!wtedy?.cwiczenie || wtedy.cwiczenie.id !== ts.cwiczenie?.id) continue;
      const klient = zapisany.plan.sloty.find((x) => x.positionId === ts.positionId)?.tygodnie?.[w]?.topSetKlienta;
      const zrobiony = klient || ukonczone.some((u) => u.dzien === ts.dzien && u.tydzien === w);
      if (!zrobiony) continue;
      const kg = klient?.kg || (typeof wtedy.ciezar === "number" ? wtedy.ciezar : null);
      return kg ? { tydzien: numerTygodniaNaEkranie(zapisany.plan, w), kg, zPlanu: !klient?.kg } : null;
    }
    return null;
  };

  /** Rozgrzewka dnia — wiersz po wierszu. Pusta albo brak = `null`. */
  const rozgrzewka = (dzien: number) => {
    const r = zapisany.plan.rozgrzewki?.find((x) => x.dzien === dzien);
    const linie = (r?.tekst ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    // Film rozgrzewki z YouTube też gra w aplikacji (16.10.2026).
    return r && (linie.length > 0 || r.film)
      ? { linie, film: r.film ?? null, karta: kartaRozgrzewki(r.film) }
      : null;
  };

  /**
   * Uwaga trenera do ćwiczenia (30.10.2026) — wiersz po wierszu, jak
   * rozgrzewka (tak też idzie do tłumaczenia). Pusta albo brak = `null`.
   */
  const uwagaSlotu = (positionId: string) => {
    const linie = (zapisany.plan.sloty.find((x) => x.positionId === positionId)?.uwaga ?? "")
      .split("\n").map((l) => l.trim()).filter(Boolean);
    return linie.length > 0 ? linie : null;
  };

  const kalibracjaW = (cwiczenieId: string, positionId: string, tydzien: number) => {
    const k = zapisany.plan.serieMaksymalne
      .find((x) => x.cwiczenieId === cwiczenieId)?.kalibracja;
    return k && k.positionId === positionId && k.tydzien === tydzien
      ? { ciezar: k.ciezar, powtorzenia: k.powtorzenia, rpe: k.rpe,
          ...(k.oneRMPrzed !== undefined ? { zmiana: true } : {}) }
      : null;
  };

  /*
   * Rozgrzewka rampą przed pierwszą ciężką serią ćwiczenia (trener,
   * 02.10.2026) — do TOP SETU, a bez niego do pierwszej serii roboczej.
   * Kiedy i jak liczyć, mówi silnik (`rampa.ts`); tu tylko kontekst dnia:
   * pierwsze wystąpienie ćwiczenia, TOP SET przy nim, flagi trenera G i S.
   * Tydzień maksów ma własną instrukcję rozgrzewki przy każdym boju.
   */
  const rampaDla = (
    s: (typeof wynik.tygodnie)[number]["sloty"][number],
    t: (typeof wynik.tygodnie)[number],
  ) => {
    const cw = s.cwiczenie;
    if (t.rodzaj === "maksy" || !cw) return null;
    const pierwsze = t.sloty.find((x) => x.dzien === s.dzien && x.cwiczenie?.id === cw.id);
    if (pierwsze?.positionId !== s.positionId) return null;
    const ts = t.topSety.find((x) => x.positionId === s.positionId && x.cwiczenie);
    const slotPlanu = zapisany.plan.sloty.find((x) => x.positionId === s.positionId);
    if (!potrzebaRampy({
      progresja: cw.progresja,
      coeff: cw.coeff,
      // Dwubój rozgrzewa się do ciężaru pierwszej serii jak bój (16.10.2026).
      bojGlowny: bojGlownySlotu(slotPlanu ?? s, cw) || !!s.dwuboj,
      bojSilowy: slotPlanu?.bojSilowy,
      maTopSet: !!ts,
    })) return null;
    const cel = ts ? ts.ciezar : s.ciezar;
    const ciezarCelu = typeof cel === "number" && cel > 0 ? cel : null;
    // Schemat i skok jadą razem z krokami: bez ciężaru docelowego (klient
    // dopiero dobiera) telefon pokazuje procenty, a gdy klient wpisze
    // planowany ciężar — przelicza je na kilogramy tą samą regułą.
    return { przed: ts ? "topset" : "seria", cel: ciezarCelu, kroki: krokiRampy(ciezarCelu, cw.skokKg),
      schemat: SCHEMAT_RAMPY, skok: cw.skokKg };
  };

  // Sześć tygodni pracy i te po cyklu, które trener włączył. Tydzień maksów
  // bez żadnego boju nie idzie do klienta — pusty kafelek niczego nie mówi.
  const dniPlanu = [...new Set(zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien))]
    .sort((a, b) => a - b);
  const tygodnie = [...wynik.tygodnie, ...wynik.tygodnieDodatkowe]
    .filter((t) => t.rodzaj !== "maksy" || t.sloty.length > 0)
    .map((t) => ({
    tydzien: t.tydzien,
    // Numer na ekranie: bez deloadu maksy są tygodniem siódmym.
    numer: numerTygodniaNaEkranie(zapisany.plan, t.tydzien),
    rodzaj: t.rodzaj ?? null,
    // Maksy to jeden dzień — wszystkie boje naraz, decyzja trenera z 25.09.
    dni: (t.rodzaj === "maksy" ? [1] : dniPlanu)
      .map((dzien) => ({
        dzien,
        ukonczony: ukonczone.some((u) => u.dzien === dzien && u.tydzien === t.tydzien),
        // Dzień maksów ma własną instrukcję rozgrzewki przy każdym boju.
        rozgrzewka: t.rodzaj === "maksy" ? null : rozgrzewka(dzien),
        // TOP SETY dnia — od 27.09.2026 może ich być kilka, każdy przy swoim
        // ćwiczeniu (`positionId`); telefon stawia każdy przed seriami tego
        // ćwiczenia. `topSet` (pierwszy) zostaje dla telefonów ze starą wersją
        // aplikacji w pamięci, dopóki nie pobiorą nowej.
        // `klient` — co klient zapisał przy TOP SECIE (ocena, ciężar).
        topSety: t.topSety.filter((x) => x.dzien === dzien)
          .map((ts) => ({ ...ts, przerwaSekundy: przerwaSekund(ts.cwiczenie?.coeff),
            klient: zapisany.plan.sloty.find((x) => x.positionId === ts.positionId)
              ?.tygodnie?.[t.tydzien]?.topSetKlienta ?? null,
            ostatnio: ostatniTopSet(ts, t.tydzien) })),
        topSet: (() => {
          const ts = t.topSety.find((x) => x.dzien === dzien);
          return ts ? { ...ts, przerwaSekundy: przerwaSekund(ts.cwiczenie?.coeff) } : null;
        })(),
        cwiczenia: t.sloty
          .filter((s) => s.dzien === dzien && s.cwiczenie)
          .map((s) => ({
            positionId: s.positionId,
            // Test 1RM dwuboju zapisuje się jako seria maksymalna ćwiczenia (16.10.2026).
            cwiczenieId: s.cwiczenie!.id,
            lp: s.lp,
            grupa: (s.lp || "").charAt(0),
            nazwa: s.cwiczenie!.nazwa,
            // Uwaga trenera — telefon pokazuje ją zwiniętą na liście i w panelu.
            uwaga: uwagaSlotu(s.positionId),
            // Notatka klienta z tego tygodnia i ostatnia wcześniejsza jako
            // przypomnienie; nagrania z Twoim komentarzem (29.11.2026).
            notatka: notatkiKlienta.find((n) => n.positionId === s.positionId && n.tydzien === t.tydzien)?.tekst ?? null,
            // Odpowiedź trenera na tę notatkę (11.12.2026).
            notatkaOdpowiedz: (() => {
              const n = notatkiKlienta.find((x) => x.positionId === s.positionId && x.tydzien === t.tydzien);
              return n?.odpowiedz ? { tekst: n.odpowiedz, data: n.odpowiedzData } : null;
            })(),
            notatkaWczesniej: (() => {
              const n = notatkiKlienta.filter((x) => x.positionId === s.positionId
                && x.cwiczenieId === s.cwiczenie!.id && kolejnosc(x.tydzien) < kolejnosc(t.tydzien)).at(-1);
              return n ? { tydzien: numerTygodniaNaEkranie(zapisany.plan, n.tydzien), tekst: n.tekst } : null;
            })(),
            nagrania: nagraniaKlienta.filter((x) => x.positionId === s.positionId && x.tydzien === t.tydzien)
              .map((x) => ({ id: x.id, data: x.data, komentarz: x.komentarz, ocena: x.ocena,
                odpowiedzi: x.odpowiedzi.map((o) => ({ id: o.id, typ: o.typ, data: o.data })),
                // Kiedy trener ostatnio odpowiedział — telefon pokazuje „nowe od trenera”.
                odpowiedzData: [x.komentarzData, ...x.odpowiedzi.map((o) => o.data)].filter(Boolean).sort().at(-1) ?? null })),
            film: s.cwiczenie!.film ?? null,
            // Karta ćwiczenia z filmem w aplikacji (09.10.2026, test OPEX):
            // opis i odtwarzacz zamiast linku do YouTube. Od 16.10.2026 także
            // dla linku YouTube z arkusza. `null` tylko bez filmu z YouTube —
            // tam zostaje `film`.
            karta: kartaDlaKlienta(s.cwiczenie!),
            jednostronne: s.cwiczenie!.jednostronne ?? false,
            // Naprzemienne (20.11.2026) — powtórzenia łącznie; telefon dopisuje „na stronę”.
            naprzemienne: s.cwiczenie!.naprzemienne ?? false,
            // Skok ciężaru z BAZY — telefon zaokrągla do niego korektę ±5 %
            // w trakcie treningu (ocena przy serii, 26.09.2026).
            skokKg: s.cwiczenie!.skokKg,
            // Ile odpocząć po serii. Liczy silnik z `coeff`, bo to jedyne
            // miejsce, w którym ta wiedza już jest — patrz `przerwa.ts`.
            przerwaSekundy: przerwaSekund(s.cwiczenie!.coeff),
            serie: s.serie,
            powtorzenia: s.powtorzenia,
            rpe: s.rpe,
            // Dwubój (16.10.2026): ciężar z % 1RM — telefon pokazuje procent
            // zamiast RPE (RPE to wtedy tylko odpowiednik dla stresu).
            dwuboj: !!s.dwuboj,
            procent: s.dwuboj ? s.procent1RM : null,
            ciezar: s.ciezar,
            // Odczucie też należy do ćwiczenia, nie do miejsca: kopia
            // w parametrach tygodnia zostaje po podmianie przy slocie,
            // a opisuje to, co klient robił wcześniej.
            feedback: wykonanieTegoCwiczenia(s, t.tydzien) === undefined
              && wykonanie(s.positionId, t.tydzien)
              ? null
              : zapisany.plan.sloty.find((x) => x.positionId === s.positionId)
                ?.tygodnie?.[t.tydzien]?.feedback ?? null,
            // Tylko wtedy, gdy klient podniósł to na TYM ćwiczeniu. Po podmianie
            // w środku cyklu przerobione tygodnie pokazywały nową nazwę nad
            // kilogramami ze starego ćwiczenia — czyli własną historię klienta
            // opowiedzianą nieprawdziwie. Pustka jest tu uczciwsza.
            ciezarWykonany: wykonanieTegoCwiczenia(s, t.tydzien)?.ciezarWykonany ?? null,
            powtorzeniaWykonane:
              wykonanieTegoCwiczenia(s, t.tydzien)?.powtorzeniaWykonane ?? null,
            serieWykonane: serieWpisu(wykonanieTegoCwiczenia(s, t.tydzien)),
            wczesniej: wczesniejWTymMiejscu(s, t.tydzien),
            // Ciężaru nie ma, bo nie ma 1RM — klient dobiera go sam według
            // RPE, a pierwsza wpisana seria policzy resztę. Flaga zamiast
            // porównywania napisu w telefonie: komunikat silnika może się
            // kiedyś zmienić, a znaczenie zostaje.
            dobierzCiezar: t.rodzaj !== "maksy" && s.ciezar === "— brak 1RM" && !s.dwuboj,
            // Dwubój bez 1RM (16.10.2026): zamiast doboru według RPE — próba
            // najcięższego czystego powtórzenia w pierwszym treningu. Wpisana
            // idzie jako seria maksymalna (1 powtórzenie) i liczy cały plan.
            probaMaksu: t.rodzaj !== "maksy" && !!s.dwuboj && s.ciezar === "— brak 1RM",
            // Ciężar ustawiany ręcznie, a trener go jeszcze nie wpisał. Klient
            // dobiera go sam i zapisuje przy seriach; nic się z tego nie liczy
            // (to nie 1RM), ale trener widzi wpis w konsoli i może ustawić
            // ciężar na kolejne tygodnie. Bez tej flagi telefon pokazywał
            // w kolumnie ciężaru napis z BAZY — „ręczne ustawienie".
            ciezarWybieraKlient: t.rodzaj !== "maksy"
              && s.cwiczenie!.progresja === "ręczne ustawienie"
              && typeof s.ciezar !== "number" && s.ciezar !== "guma",
            // Przy gumie (17.10.2026) telefon dopisuje pod „guma”, czy to na czas,
            // z asystą… — progresja mówi, czym jest liczba w kolumnie powtórzeń.
            progresja: s.cwiczenie!.progresja,
            // Ręczny ciężar przeniesiony z wcześniejszego tygodnia — telefon
            // dopisuje „jak w T1", żeby było wiadomo, skąd ta liczba.
            ciezarZTygodnia: s.ciezarZrodlo && kolejnosc(s.ciezarZrodlo.tydzien) < kolejnosc(t.tydzien)
              ? numerTygodniaNaEkranie(zapisany.plan, s.ciezarZrodlo.tydzien) : null,
            // Próba maksymalna: jedno powtórzenie na RPE 10. Ciężar w planie to
            // obecne 1RM — punkt odniesienia, nie polecenie; wynik wpisuje klient.
            maks: t.rodzaj === "maksy",
            // Seria, z której policzono 1RM — tylko w tym treningu, w którym
            // to się stało. Klient widzi wtedy, skąd wziął się jego ciężar.
            kalibracja: kalibracjaW(s.cwiczenie!.id, s.positionId, t.tydzien),
            ostatnio: ostatnio(s.cwiczenie!.id, s.positionId, t.tydzien),
            rampa: rampaDla(s, t),
          })),
      })),
  }));

  /*
   * Ćwiczenia do zmierzenia — klient podaje ciężar i powtórzenia, z nich
   * wychodzi 1RM.
   *
   * Na liście zostają **wszystkie** ćwiczenia planu, także te, przy których
   * seria maksymalna nic nie policzy (masa ciała, czas, dystans, ciężar
   * ustawiany wprost). Wyrzucenie ich byłoby wygodniejsze w kodzie i gorsze
   * na ekranie: klient widzi w planie ćwiczenie, nie widzi go na liście
   * pomiarów i nie wie, czy o nim zapomniano. Zamiast pól dostaje jedno
   * zdanie, dlaczego nie ma czego mierzyć.
   */
  const doZmierzenia = [...new Set(zapisany.plan.sloty
    .filter((s) => s.cwiczenieId).map((s) => s.cwiczenieId!))]
    .map((id) => {
      const slot = wynik.tygodnie[0]!.sloty.find((s) => s.cwiczenie?.id === id);
      const seria = zapisany.plan.serieMaksymalne.find((s) => s.cwiczenieId === id);
      const progresja = slot?.cwiczenie?.progresja ?? null;
      return {
        cwiczenieId: id,
        nazwa: slot?.cwiczenie?.nazwa ?? id,
        film: slot?.cwiczenie?.film ?? null,
        karta: slot?.cwiczenie ? kartaDlaKlienta(slot.cwiczenie) : null,
        // Wpis z kalibracji to `1RM × 1` — prawda dla silnika, ale w polach
        // serii maksymalnej wyglądałby jak seria, której klient nie zrobił.
        // Pola zostają puste, a skąd jest 1RM, mówi `kalibracja`.
        ciezar: seria?.kalibracja ? null : seria?.ciezar ?? null,
        powtorzenia: seria?.kalibracja ? null : seria?.powtorzenia ?? null,
        kalibracja: seria?.kalibracja
          ? { ciezar: seria.kalibracja.ciezar, powtorzenia: seria.kalibracja.powtorzenia,
              rpe: seria.kalibracja.rpe }
          : null,
        // 1RM z treningu, które wpisana seria zastąpiła — klient widzi, że
        // usunięcie serii je przywróci, i ile wynosiło.
        zastapionaKalibracja: seria?.zastapionaKalibracja
          ? { oneRM: oblicz1RM(seria.zastapionaKalibracja.ciezar, seria.zastapionaKalibracja.powtorzenia),
              ciezar: seria.zastapionaKalibracja.kalibracja.ciezar,
              powtorzenia: seria.zastapionaKalibracja.kalibracja.powtorzenia,
              rpe: seria.zastapionaKalibracja.kalibracja.rpe }
          : null,
        // Obecne 1RM, nie z T1 — po zmianie serią w środku cyklu (17.10.2026)
        // T1 zostaje przy starym.
        oneRM: rozwiaz1RM(id, zapisany.plan.serieMaksymalne) || slot?.oneRM || null,
        // Dwubój: seria maksymalna to najcięższe czyste powtórzenie, nie seria
        // do odmowy (16.10.2026) — telefon mówi to przy polach.
        dwuboj: DWUBOJ.has(id),
        bezSerii: slot?.cwiczenie && zGuma(slot.cwiczenie) ? POWOD_GUMY
          : progresja ? dlaczegoBezSeriiMaksymalnej(progresja) : null,
      };
    });

  return {
    // Klient musi wiedzieć, którego cyklu dotyczy to, co widzi — inaczej ocena
    // wysłana po zmianie planu nie ma jak trafić tam, gdzie należy.
    planId: zapisany.id,
    // Znacznik „↺ Resetuj plan”: telefon porzuca postęp treningu sprzed niego.
    resetOd: zapisany.resetOd ?? null,
    // Nagrania od klienta — włącznik w profilu klienta (29.11.2026) i limity.
    nagrania: magazyn.wczytajKlienta(zapisany.trenerId, zapisany.klientId)?.nagrania
      ? { maksS: odKlienta.NAGRANIE_MAKS_S, maksMB: odKlienta.LIMITY_NAGRAN.plikMB } : null,
    // „Zakończ cykl” w konsoli (23.11.2026): telefon pokazuje cykl jako
    // zakończony, a niezrobione treningi jako pominięte — bez „Następnego treningu”.
    zakonczony: zapisany.status === "zakończony",
    zakonczonyPrzez: zapisany.status !== "zakończony" ? null : zapisany.zakonczonyPrzezKlienta ? "klient" : "trener",
    klient: zapisany.klient,
    wersja: zapisany.wersja,
    dataStartu: zapisany.dataStartu,
    tygodnie,
    doZmierzenia,
    // %1RM przy RPE 10 dla 1–15 powtórzeń, z tabeli silnika. Telefon liczy
    // z tego podgląd 1RM, zanim klient zapisze serię maksymalną — także bez
    // zasięgu. Zapisane 1RM i tak liczy serwer.
    procent1RM: Object.fromEntries(Array.from({ length: POWT_MAX }, (_, i) =>
      [i + 1, procent1RM(i + 1, 10)])),
    // Cała tabela RPE (powtórzenia × RPE → %1RM). Gdy klient zrobi inną
    // liczbę powtórzeń niż w planie, telefon proponuje następną serię na
    // powtórzenia z planu z ciężarem o tym samym wysiłku (04.10.2026).
    tabelaRPE: TABELA_RPE,
    moduly: moduly(zapisany),
    postep: postepKlienta(zapisany, wynik),
  };
}

/**
 * Język klienta, gdy aktywnego planu nie ma (trener szykuje kolejny cykl):
 * jak w jego najnowszym planie — komunikat „trener przygotowuje plan”
 * po angielsku dla klienta, który ma plan po angielsku.
 */
function jezykKlienta(osoba: { trenerId: number; id: string }): { jezyk?: "en" } {
  return magazyn.planyKlienta(osoba.trenerId, osoba.id).at(-1)?.jezyk === "en" ? { jezyk: "en" } : {};
}

function plikCzytelny(sciezka: string): boolean {
  try {
    return statSync(sciezka).isFile();
  } catch {
    return false;
  }
}

/**
 * Znacznik wersji pliku — rozmiar i czas zmiany.
 *
 * Wystarcza, żeby przeglądarka spytała „czy się zmieniło" i dostała krótką
 * odpowiedź, zamiast pobierać całość albo trzymać starą kopię w nieskończoność.
 */
function znacznik(sciezka: string): string {
  const st = statSync(sciezka);
  return `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
}

function plikStatyczny(sciezkaUrl: string, res: ServerResponse, req?: IncomingMessage): boolean {
  const wzgledna = normalize(sciezkaUrl === "/" ? "/index.html" : sciezkaUrl).replace(/^(\.\.[/\\])+/, "");
  const pelna = join(PUBLIC, wzgledna);
  // `existsSync` jest prawdziwe także dla katalogu — a próba odczytania go
  // jako pliku leci wyjątkiem **po** wysłaniu nagłówków. Żądanie `/klient/`
  // zabijało w ten sposób cały serwer: obsługa błędu próbowała odpowiedzieć
  // drugi raz i wywalała proces. Bez hasła, jednym GET-em.
  if (!pelna.startsWith(PUBLIC) || !plikCzytelny(pelna)) return false;

  const naglowki: Record<string, string> = {
    "content-type": TYPY[extname(pelna)] ?? "application/octet-stream",
  };

  // Service worker klienta leży w `/klient/`, a musi obsługiwać `/k/<token>`.
  // Przeglądarka pozwala na szerszy zakres tylko wtedy, gdy serwer sam na to
  // przyzwoli tym nagłówkiem. Bez niego rejestracja z `scope: "/"` jest
  // odrzucana i aplikacja klienta traci tryb offline.
  if (wzgledna === "/klient/sw.js") naglowki["service-worker-allowed"] = "/";

  /**
   * Aplikacja aktualizuje się w miejscu, więc przeglądarka musi za każdym
   * razem **spytać**, czy plik się zmienił. Bez żadnych nagłówków robiła to,
   * co uznała za stosowne: raz pobierała na nowo, raz trzymała starą kopię.
   * Trener po aktualizacji widziałby wtedy starą konsolę, bez żadnego objawu
   * poza tym, że poprawka „nie działa".
   *
   * `no-cache` nie znaczy „nie zapisuj" — znaczy „zapisz, ale zawsze pytaj".
   * Ze znacznikiem wersji odpowiedź na to pytanie to zwykle 304 bez treści,
   * czyli taniej niż pobranie pliku.
   */
  naglowki["cache-control"] = "no-cache";
  naglowki.etag = znacznik(pelna);
  naglowki["accept-ranges"] = "bytes";

  if (req?.headers["if-none-match"] === naglowki.etag) {
    res.writeHead(304, { etag: naglowki.etag, "cache-control": "no-cache" });
    res.end();
    return true;
  }

  /**
   * Kawałek pliku (18.10.2026). Safari na iPhonie i iPadzie gra wideo
   * wyłącznie przez zapytania o zakres bajtów — bez odpowiedzi 206 film
   * w instrukcji dla klienta w ogóle się nie włącza.
   */
  const zakres = /^bytes=(\d*)-(\d*)$/.exec(String(req?.headers.range ?? ""));
  if (zakres) {
    const tresc = readFileSync(pelna);
    const rozmiar = tresc.length;
    const [, a, b] = zakres;
    const od = a === "" ? Math.max(0, rozmiar - Number(b)) : Number(a);
    const doBajtu = a === "" || b === "" ? rozmiar - 1 : Math.min(Number(b), rozmiar - 1);
    if ((a === "" && b === "") || od > doBajtu) {
      res.writeHead(416, { "content-range": `bytes */${rozmiar}` });
      res.end();
      return true;
    }
    res.writeHead(206, {
      ...naglowki,
      "content-range": `bytes ${od}-${doBajtu}/${rozmiar}`,
      "content-length": String(doBajtu - od + 1),
    });
    res.end(tresc.subarray(od, doBajtu + 1));
    return true;
  }

  res.writeHead(200, naglowki);
  res.end(readFileSync(pelna));
  return true;
}

/*
 * Adresy tej maszyny w sieci lokalnej mieszkają w `adresy.ts` — potrzebuje ich
 * też narzędzie do ustawiania hasła. Podajemy je tylko w trybie z hasłem: bez
 * niego konsola i tak odmawia połączeń spoza tej maszyny, więc taki adres
 * byłby obietnicą bez pokrycia.
 */

/**
 * Adresy, do których klient dostaje się bez konta trenera: samym tokenem
 * (plan) albo wprost (instrukcja — przykładowy klient, żadnych danych).
 */
function dlaKlienta(sciezka: string): boolean {
  return sciezka.startsWith("/api/klient/")
    || sciezka.startsWith("/k/")
    || sciezka.startsWith("/klient/")
    || sciezka === "/instrukcja"
    || sciezka.startsWith("/instrukcja/")
    || sciezka === "/prywatnosc";
}

/**
 * To, czego potrzebuje sam ekran logowania. Bez tego bramka odcina mu arkusz
 * stylów i niezalogowany widzi gołe HTML.
 */
const PUBLICZNE = new Set(["/logowanie.html", "/style.css"]);

/*
 * Limit prób logowania (24.12.2026). W pamięci — po restarcie liczy się od
 * nowa, co wystarcza: zgadywanie hasła wymaga tysięcy prób, a nie ośmiu.
 * Za Caddym adres klienta jest w `x-forwarded-for` (Caddy go ustawia).
 */
const PROBY_LOGOWANIA = new Map<string, { ile: number; od: number }>();
const MAKS_PROB = 8;
const OKNO_PROB_MS = 15 * 60_000;
function adresZadania(req: IncomingMessage): string {
  const zaProxy = ZA_HTTPS ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0]!.trim() : "";
  return zaProxy || req.socket.remoteAddress || "?";
}
/** Minuty do końca blokady albo 0. */
function blokadaLogowania(adres: string, teraz = Date.now()): number {
  const p = PROBY_LOGOWANIA.get(adres);
  if (!p) return 0;
  if (teraz - p.od > OKNO_PROB_MS) { PROBY_LOGOWANIA.delete(adres); return 0; }
  return p.ile >= MAKS_PROB ? Math.max(1, Math.ceil((p.od + OKNO_PROB_MS - teraz) / 60_000)) : 0;
}
function liczProbeLogowania(adres: string, teraz = Date.now()): void {
  const p = PROBY_LOGOWANIA.get(adres);
  if (!p || teraz - p.od > OKNO_PROB_MS) PROBY_LOGOWANIA.set(adres, { ile: 1, od: teraz });
  else p.ile++;
  // Pamięć nie rośnie bez końca przy próbach z wielu adresów.
  if (PROBY_LOGOWANIA.size > 10_000) PROBY_LOGOWANIA.clear();
}
function udaneLogowanie(adres: string): void { PROBY_LOGOWANIA.delete(adres); }

const serwer = createServer(async (req, res) => {
  // Adres bez `Host` z żądania: zniekształcony nagłówek albo `GET //` rzucał
  // tu wyjątek poza `try` i kładł cały proces — bez logowania (25.12.2026).
  let url: URL;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    return blad(res, "Nieprawidłowy adres.", 400);
  }
  const sciezka = url.pathname;

  try {
    // Sprawdzenie życia — dla Dockera i monitoringu. Nie mówi nic o danych.
    if (sciezka === "/zdrowie") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      return res.end("ok");
    }

    // ── logowanie ────────────────────────────────────────────────────
    if (sciezka === "/api/logowanie" && req.method === "POST") {
      // Limit prób (24.12.2026, trener: „czy ktoś z linkiem do planu mógłby
      // z pomocą AI dostać się do konsoli?”). Bez limitu hasło dało się
      // zgadywać bez końca; teraz 8 nieudanych prób z jednego adresu = 15 min przerwy.
      const adres = adresZadania(req);
      // Najpierw treść, potem sprawdzenie i **od razu** policzenie próby:
      // próby wysłane równolegle przechodziły dotąd wszystkie naraz.
      const { email, haslo } = await cialo(req);
      const blokada = blokadaLogowania(adres);
      if (blokada) return blad(res, `Za dużo nieudanych prób logowania. Spróbuj ponownie za ${blokada} min.`, 429);
      liczProbeLogowania(adres);
      const trener = auth.trenerPoEmailu(String(email ?? ""));

      // Ten sam komunikat przy złym mailu i przy złym haśle — inaczej dałoby
      // się sprawdzać, które konta istnieją.
      if (!trener?.hashHasla || !(await auth.pasujeWTle(String(haslo ?? ""), trener.hashHasla))) {
        return blad(res, "Nieprawidłowy e-mail albo hasło.", 401);
      }
      udaneLogowanie(adres);

      const token = auth.zaloguj(trener.id);
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": auth.ciastkoSesji(token, ZA_HTTPS),
      });
      return res.end(JSON.stringify({ nazwa: trener.nazwa }));
    }

    if (sciezka === "/api/wylogowanie" && req.method === "POST") {
      const token = auth.ciastkoZNaglowka(req.headers.cookie);
      if (token) auth.wyloguj(token);
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": auth.ciastkoSesji(null, ZA_HTTPS),
      });
      return res.end(JSON.stringify({ wylogowany: true }));
    }

    // Kto tu jest — pyta się raz, przed wszystkim, co należy do trenera.
    // Aplikacja klienta idzie obok: jej kluczem jest token w adresie.
    let trenerId = TRENER;
    if (!dlaKlienta(sciezka) && !PUBLICZNE.has(sciezka)) {
      const kto = rozpoznajTrenera(req);
      if ("odmowa" in kto) {
        if (sciezka.startsWith("/api/")) return blad(res, kto.odmowa, kto.kod);
        // Wejście na stronę → ekran logowania. Pozostałe zasoby (skrypty,
        // dane) → zwykła odmowa, żeby nie odsyłać HTML-a tam, gdzie
        // przeglądarka spodziewa się czegoś innego.
        if (kto.kod === 401 && ["/", "/index.html", "/ruch", "/ruch/"].includes(sciezka)) {
          if (plikStatyczny("/logowanie.html", res, req)) return;
        }
        res.writeHead(kto.kod, { "content-type": "text/plain; charset=utf-8" });
        return res.end(kto.odmowa);
      }
      trenerId = kto.trenerId;
    }

    /*
     * Treść żądania PRZED wczytaniem planu (25.12.2026). Obsługa brała plan
     * z bazy, czekała na resztę treści (słaby zasięg: sekundy) i zapisywała
     * tamten, już nieaktualny plan — kasując serie z drugiego urządzenia albo
     * zmiany trenera, które doszły w międzyczasie. Od tego miejsca odczyt
     * i zapis planu idą bez żadnego czekania po drodze.
     */
    if (req.method !== "GET" && req.method !== "HEAD" && !TRASY_Z_PLIKIEM.some((t) => t.test(sciezka))) await cialo(req);

    /*
     * Kopia poza serwerem (24.12.2026) — „Pobierz kopię” w konsoli. Baza
     * obejmuje wszystkich trenerów instalacji, więc tylko tam, gdzie trener
     * jest jeden (tak jest u nas); przy kilku — odmowa zamiast cudzych danych.
     */
    if (sciezka.startsWith("/api/kopia/") && req.method === "GET") {
      const trenerow = (baza().prepare("SELECT COUNT(*) AS ile FROM trener").get() as { ile: number }).ile;
      if (trenerow > 1) return blad(res, "Kopia całej bazy działa tylko w instalacji z jednym trenerem.", 403);
      const dzis = dzisiaj();
      if (sciezka === "/api/kopia/stan") return json(res, stanKopii());
      if (sciezka === "/api/kopia/baza") return void await wyslijBaze(res, `craftmyplan-baza-${dzis}.db`);
      if (sciezka === "/api/kopia/nagrania") return void await wyslijNagraniaTar(res, `craftmyplan-nagrania-${dzis}.tar`);
      return blad(res, "Nie ma takiej kopii", 404);
    }

    // ── katalog ćwiczeń ──────────────────────────────────────────────
    if (sciezka === "/api/cwiczenia") return wyslijListeCwiczen(req, res);

    // Własne ćwiczenia trenera (17.10.2026): lista, dodanie, poprawka.
    if (sciezka === "/api/cwiczenia-wlasne" && req.method === "GET") {
      return json(res, wczytajWlasne(trenerId).map(cwiczenieDoListy));
    }
    // Ćwiczenie tylko do planu (27.10.2026) — plan musi być tego trenera.
    const obcyPlan = (dane: unknown) => {
      const d = dane as { jednorazowe?: unknown; planId?: unknown } | null;
      return d?.jednorazowe === true && typeof d.planId === "string" && !magazyn.wczytaj(trenerId, d.planId);
    };
    if (sciezka === "/api/cwiczenia-wlasne" && req.method === "POST") {
      const dane = await cialo(req);
      if (obcyPlan(dane)) return blad(res, "Nie ma takiego planu.", 404);
      const wynik = dodajWlasne(trenerId, dane);
      if ("blad" in wynik) return blad(res, wynik.blad);
      return json(res, cwiczenieDoListy(wynik), 201);
    }
    const wlasneId = sciezka.match(/^\/api\/cwiczenia-wlasne\/(WL-\d+)$/)?.[1];
    if (wlasneId && req.method === "PUT") {
      const dane = await cialo(req);
      if (obcyPlan(dane)) return blad(res, "Nie ma takiego planu.", 404);
      const wynik = zmienWlasne(trenerId, wlasneId, dane);
      if (wynik === null) return blad(res, "Nie ma takiego własnego ćwiczenia.", 404);
      if ("blad" in wynik) return blad(res, wynik.blad);
      return json(res, cwiczenieDoListy(wynik));
    }

    // Baza ćwiczeń (27.10.2026): poprawka ćwiczenia z BAZY albo biblioteki,
    // przywrócenie oryginału i to, w ilu planach ćwiczenie stoi.
    const bazaId = sciezka.match(/^\/api\/cwiczenia\/((?:EX|WL)-\d+)(\/poprawka|\/uzycie)?$/);
    if (bazaId?.[2] === "/uzycie" && req.method === "GET") {
      if (!katalog.poId(bazaId[1]!)) return blad(res, "Nie ma takiego ćwiczenia.", 404);
      return json(res, uzycieCwiczenia(magazyn.lista(trenerId), bazaId[1]!));
    }
    if (bazaId && !bazaId[2] && req.method === "PUT") {
      const wynik = poprawCwiczenie(trenerId, bazaId[1]!, await cialo(req));
      if (wynik === null) return blad(res, "To ćwiczenie poprawia się jak własne.", 404);
      if ("blad" in wynik) return blad(res, wynik.blad);
      listaCwiczen = null;
      return json(res, cwiczenieDoListy(wynik));
    }
    if (bazaId?.[2] === "/poprawka" && req.method === "DELETE") {
      const wynik = przywrocCwiczenie(bazaId[1]!);
      if (wynik === null) return blad(res, "Nie ma takiego ćwiczenia w bazie.", 404);
      listaCwiczen = null;
      return json(res, cwiczenieDoListy(wynik));
    }

    // Karta ćwiczenia (opis i filmy) — podgląd w konsoli przy wyborze
    // ćwiczenia z biblioteki: ta sama karta, którą widzi klient.
    if (sciezka === "/api/karta-cwiczenia" && req.method === "GET") {
      const c = katalog.poId(url.searchParams.get("id") ?? "");
      if (!c) return blad(res, "Nie ma takiego ćwiczenia", 404);
      return json(res, kartaPodgladu(c));
    }

    // ── szablony planów z Base44 ─────────────────────────────────────
    // Lista do wyboru w konsoli: nazwa z ekranu Base44, rodzina (grupa na
    // liście), liczba dni i część planu na starcie.
    if (sciezka === "/api/szablony" && req.method === "GET") {
      return json(res, SZABLONY_BASE44.map((s) => ({
        id: s.id,
        nazwa: s.nazwa,
        rodzina: s.rodzina,
        opis: s.opis,
        czesc: s.czesc,
        dni: s.dni.length,
      })));
    }

    // Wersja narzędzia do zapisu w analizie ruchu (24.10.2026) — trener cytuje ją w artykule.
    if (sciezka === "/api/wersja" && req.method === "GET") return json(res, { wersja: WERSJA_NARZEDZIA });

    if (sciezka === "/api/ja" && req.method === "GET") {
      const trener = auth.trenerPoId(trenerId);
      const tryb = auth.trybDostepu(TRENER).tryb;
      return json(res, {
        nazwa: trener?.nazwa ?? "Trener",
        email: trener?.email ?? null,
        tryb,
        /*
         * Adresy, pod którymi ta maszyna jest widoczna z innych urządzeń.
         * Potrzebne przy linku dla klienta: „localhost" na jego telefonie
         * znaczy jego telefon, więc taki link nie ma prawa zadziałać.
         *
         * Podajemy je ZAWSZE, także bez hasła. Wcześniej wychodziły tylko
         * w trybie z hasłem — przez pomylenie konsoli z aplikacją klienta.
         * To są dwie różne bramki: `rozpoznajTrenera` pilnuje ekranów trenera
         * i bez hasła odcina wszystko spoza tej maszyny, ale ścieżki klienta
         * (`dlaKlienta`) idą obok niej, bo ich kluczem jest token w adresie.
         * Link klienta działa więc z telefonu w tej samej sieci od razu, bez
         * żadnego hasła — a konsola mówiła trenerowi, że nie zadziała.
         */
        adresyWSieci: adresyLokalnejSieci(PORT),
      });
    }

    // ── lista planów ─────────────────────────────────────────────────
    if (sciezka === "/api/plany" && req.method === "GET") {
      const plany = magazyn.lista(trenerId).map((zapisany) => {
        const { plan, wykonania, ukonczoneDni, waga, wersjaKlienta, ...reszta } = zapisany;
        return {
          ...reszta,
          zmianyCzekaja: Boolean(wersjaKlienta),
          nazwaPlanu: nazwaPlanu(zapisany),
          cwiczen: plan.sloty.filter((s) => s.cwiczenieId).length,
          realizacja: realizacja(zapisany),
          cykl: cyklWCzasie(zapisany),
        };
      });
      return json(res, plany);
    }

    // ── klienci ──────────────────────────────────────────────────────
    if (sciezka === "/api/klienci" && req.method === "GET") {
      return json(res, magazyn.listaKlientow(trenerId)
        .map((k) => pozycjaListyKlientow(trenerId, k)));
    }

    // Nagrania klientów (29.11.2026): odtwarzanie, komentarz z oceną, usunięcie.
    /*
     * Analiza biegu (05.12.2026): film z bieżni przy kliencie — istniejącym
     * (`?klientId=`) albo nowym (`?nowyKlient=Imię Nazwisko`). Ciało to film.
     * Potem `PUT` z wynikami (podsumowanie z `public/ruch/bieg.js`) i notatką.
     */
    if (sciezka === "/api/analizy-biegu" && req.method === "POST") {
      let klientId = url.searchParams.get("klientId") ?? "";
      const nowy = url.searchParams.get("nowyKlient");
      if (nowy !== null) {
        const sprawdzona = nazwaKlienta(nowy);
        if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
        klientId = magazyn.zapewnijKlienta(trenerId, sprawdzona.nazwa).id;
      }
      const klient = klientId ? magazyn.wczytajKlienta(trenerId, klientId) : null;
      if (!klient) return blad(res, "Wybierz klienta albo wpisz nowego.", 404);
      let a: analizyBiegu.AnalizaBiegu;
      try {
        a = await analizyBiegu.zapiszAnalize(req, trenerId, klient.id,
          String(req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase());
      } catch (e) {
        if (e instanceof odKlienta.BladNagrania) return blad(res, e.message, 413);
        throw e;
      }
      konwersja.sprawdz("analiza_biegu", trenerId, a.id);
      return json(res, { ...a, klient: klient.nazwa });
    }
    const analizaBiegu = sciezka.match(/^\/api\/analizy-biegu\/([A-Za-z0-9_-]{8,})(\/film)?$/);
    if (analizaBiegu) {
      const a = analizyBiegu.analiza(trenerId, analizaBiegu[1]!);
      if (!a) return blad(res, "Nie ma takiej analizy", 404);
      if (analizaBiegu[2] && req.method === "GET") return wyslijNagranie(req, res, a.sciezka, a.typ);
      const opis = () => {
        const b = analizyBiegu.analiza(trenerId, a.id)!;
        const { sciezka: _s, ...reszta } = b;
        return { ...reszta, klient: magazyn.wczytajKlienta(trenerId, b.klientId)?.nazwa ?? null,
          ...(konwersja.przygotowywane(b.id) ? { przygotowywane: true } : {}) };
      };
      if (!analizaBiegu[2] && req.method === "GET") return json(res, opis());
      if (!analizaBiegu[2] && req.method === "PUT") {
        const { wyniki, notatka } = await cialo(req);
        if (wyniki !== undefined && (typeof wyniki !== "object" || JSON.stringify(wyniki).length > 20_000)) {
          return blad(res, "Wyniki analizy mają zły kształt.");
        }
        if (notatka !== undefined && notatka !== null && (typeof notatka !== "string" || notatka.length > analizyBiegu.NOTATKA_ANALIZY_MAKS)) {
          return blad(res, `Notatka może mieć najwyżej ${analizyBiegu.NOTATKA_ANALIZY_MAKS} znaków.`);
        }
        analizyBiegu.aktualizujAnalize(trenerId, a.id, { wyniki, notatka });
        return json(res, opis());
      }
      if (!analizaBiegu[2] && req.method === "DELETE") {
        analizyBiegu.usunAnalize(trenerId, a.id);
        return json(res, { usuniete: a.id });
      }
    }

    // Odpowiedź trenera na notatkę klienta (11.12.2026). Pusta usuwa odpowiedź.
    if (sciezka === "/api/notatki" && req.method === "PUT") {
      const { planId, positionId, tydzien, odpowiedz } = await cialo(req);
      if (odpowiedz != null && (typeof odpowiedz !== "string" || odpowiedz.length > odKlienta.ODPOWIEDZ_NA_NOTATKE_MAKS)) {
        return blad(res, `Odpowiedź musi być tekstem do ${odKlienta.ODPOWIEDZ_NA_NOTATKE_MAKS} znaków.`);
      }
      if (typeof planId !== "string" || !magazyn.wczytaj(trenerId, planId)) return blad(res, "Nie ma takiego planu", 404);
      const przed = odKlienta.notatkiPlanu(trenerId, planId).find((n) => n.positionId === positionId && n.tydzien === Number(tydzien));
      const po = przed ? odKlienta.odpowiedzNaNotatke(trenerId, planId, String(positionId), Number(tydzien), odpowiedz ?? null) : null;
      if (!po) return blad(res, "Klient usunął tę notatkę.", 404);
      if (po.odpowiedz && po.odpowiedz !== przed!.odpowiedz) powiadomONotatce(trenerId, po);
      return json(res, po);
    }

    // Odpowiedź trenera (29.11.2026): zdjęcie z zaznaczeniami albo film —
    // ciało to sam plik, typ w content-type.
    const odpowiedzNa = sciezka.match(/^\/api\/nagrania\/([A-Za-z0-9_-]{8,})\/odpowiedz$/);
    if (odpowiedzNa && req.method === "POST") {
      const n = odKlienta.nagranieTrenera(trenerId, odpowiedzNa[1]!);
      if (!n) return blad(res, "Nie ma takiego nagrania", 404);
      try {
        const o = await odKlienta.zapiszOdpowiedz(req, trenerId, n.id,
          String(req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase());
        if (o.typ.startsWith("video/")) konwersja.sprawdz("odpowiedz_nagrania", trenerId, o.id);
      } catch (e) {
        if (e instanceof odKlienta.BladNagrania) return blad(res, e.message, 413);
        throw e;
      }
      powiadomONagraniu(trenerId, n.id);
      return json(res, odKlienta.nagranieTrenera(trenerId, n.id));
    }
    const odpowiedzTrenera = sciezka.match(/^\/api\/odpowiedzi\/([A-Za-z0-9_-]{8,})$/);
    if (odpowiedzTrenera) {
      const o = odKlienta.odpowiedzTrenera(trenerId, odpowiedzTrenera[1]!);
      if (!o) return blad(res, "Nie ma takiej odpowiedzi", 404);
      if (req.method === "GET") return wyslijNagranie(req, res, o.sciezka, o.typ);
      if (req.method === "DELETE") {
        odKlienta.usunOdpowiedz(trenerId, o.id);
        return json(res, odKlienta.nagranieTrenera(trenerId, o.nagranieId));
      }
    }

    const nagranieTrenera = sciezka.match(/^\/api\/nagrania\/([A-Za-z0-9_-]{8,})$/);
    if (nagranieTrenera) {
      const n = odKlienta.nagranieTrenera(trenerId, nagranieTrenera[1]!);
      if (!n) return blad(res, "Nie ma takiego nagrania", 404);
      if (req.method === "GET") return wyslijNagranie(req, res, n.sciezka, n.typ);
      if (req.method === "PUT") {
        const { komentarz, ocena } = await cialo(req);
        if (komentarz != null && (typeof komentarz !== "string" || komentarz.length > 1000)) {
          return blad(res, "Komentarz musi być tekstem do 1000 znaków.");
        }
        if (ocena != null && !odKlienta.OCENY_NAGRAN.includes(ocena)) {
          return blad(res, `Ocena musi być jedną z: ${odKlienta.OCENY_NAGRAN.join(", ")}.`);
        }
        odKlienta.skomentujNagranie(trenerId, n.id, komentarz ?? null, ocena ?? null);
        // Nowy albo zmieniony komentarz / ocena — powiadomienie; wyczyszczenie — nie.
        const nowy = odKlienta.nagranieTrenera(trenerId, n.id)!;
        if ((nowy.komentarz || nowy.ocena) && (nowy.komentarz !== n.komentarz || nowy.ocena !== n.ocena)) {
          powiadomONagraniu(trenerId, n.id);
        }
        return json(res, nowy);
      }
      if (req.method === "DELETE") {
        odKlienta.usunNagranie(trenerId, n.id);
        return json(res, { usuniete: n.id });
      }
    }

    // Historia jednego ćwiczenia przez wszystkie cykle klienta (18.12.2026).
    const historiaCw = sciezka.match(/^\/api\/klienci\/([a-z0-9-]+)\/cwiczenie\/([A-Za-z0-9_.-]+)$/i);
    if (historiaCw && req.method === "GET") {
      const [, klientId, cwiczenieId] = historiaCw;
      if (!magazyn.wczytajKlienta(trenerId, klientId!)) return blad(res, "Nie ma takiego klienta", 404);
      return json(res, historiaCwiczenia(magazyn.planyKlienta(trenerId, klientId!), decodeURIComponent(cwiczenieId!)));
    }

    const klientTrenera = sciezka.match(/^\/api\/klienci\/([a-z0-9-]+)(\/[a-z-]+)?$/i);
    if (klientTrenera) {
      const [, klientId, akcja] = klientTrenera;
      const klient = magazyn.wczytajKlienta(trenerId, klientId!);
      if (!klient) return blad(res, "Nie ma takiego klienta", 404);

      if (!akcja && req.method === "GET") {
        return json(res, kartotekaKlienta(trenerId, klientId!));
      }

      // Włącznik nagrań od klienta (29.11.2026). Wyłączenie chowa przycisk
      // w telefonie; nagrania, które już są, zostają w konsoli.
      // Trener przejrzał notatki i nagrania klienta (08.12.2026) — znika z „Wymaga uwagi”.
      if (akcja === "/przejrzane" && req.method === "POST") {
        if (!magazyn.wczytajKlienta(trenerId, klientId!)) return blad(res, "Nie ma takiego klienta", 404);
        odKlienta.oznaczPrzejrzane(trenerId, klientId!);
        return json(res, { przejrzane: true });
      }
      if (akcja === "/nagrania" && req.method === "PUT") {
        const { wlaczone } = await cialo(req);
        if (typeof wlaczone !== "boolean") return blad(res, "Podaj „wlaczone”: prawda albo fałsz.");
        magazyn.ustawNagrania(trenerId, klientId!, wlaczone);
        return json(res, kartotekaKlienta(trenerId, klientId!));
      }

      // Zmiana nazwy nie rusza identyfikatora — inaczej poprawienie literówki
      // rozdzieliłoby historię klienta na dwie osoby.
      if (!akcja && req.method === "PUT") {
        const sprawdzona = nazwaKlienta((await cialo(req)).nazwa);
        if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
        const nazwa = sprawdzona.nazwa;

        // Dwie kartoteki o tej samej nazwie to stan, w którym trener nie wie,
        // którą otwiera. Od łączenia jest osobna operacja, która zachowuje
        // historię — a nie zmiana nazwy, która by ją zdublowała.
        const kolizja = magazyn.wczytajKlienta(trenerId, magazyn.idKlienta(nazwa));
        if (kolizja && kolizja.id !== klient.id) {
          return blad(res, `Klient „${kolizja.nazwa}" już istnieje. `
            + "Jeśli to ta sama osoba, użyj „Połącz z innym klientem” — historia zostanie zachowana.");
        }

        magazyn.zapiszKlienta({ ...klient, nazwa });
        return json(res, kartotekaKlienta(trenerId, klientId!));
      }

      // Scalenie dwóch kartotek tej samej osoby. Powstają z literówki
      // w nazwisku, a zauważa się je zwykle po cyklu pracy — wtedy „usuń
      // i wpisz od nowa" znaczyłoby stratę wykonań, wagi i historii.
      if (akcja === "/polacz" && req.method === "POST") {
        const { celId } = await cialo(req);
        try {
          const wynik = magazyn.scalKlientow(trenerId, klientId!, String(celId ?? ""));
          return json(res, { ...wynik, celId, kartoteka: kartotekaKlienta(trenerId, String(celId)) });
        } catch (e) {
          return blad(res, e instanceof Error ? e.message : "Nie udało się scalić klientów");
        }
      }

      if (!akcja && req.method === "DELETE") {
        odKlienta.usunNagraniaKlienta(trenerId, klientId!);   // pliki od razu (29.11.2026)
        analizyBiegu.usunAnalizyKlienta(trenerId, klientId!);  // i analizy biegu (05.12.2026)
        magazyn.usunKlienta(trenerId, klientId!);
        return json(res, { usuniety: klientId });
      }

      if (akcja === "/link" && req.method === "POST") {
        const token = klient.token ?? magazyn.nowyToken();
        magazyn.zapiszKlienta({ ...klient, token });
        return json(res, {
          token,
          sciezka: `/k/${token}`,
          widocznyPlan: magazyn.aktywnyPlan(trenerId, klientId!)?.id ?? null,
        });
      }

      if (akcja === "/link" && req.method === "DELETE") {
        magazyn.zapiszKlienta({ ...klient, token: undefined });
        return json(res, { uniewazniony: true });
      }
    }

    /** Krótka lista tego, na co trener powinien dziś spojrzeć. */
    if (sciezka === "/api/uwaga" && req.method === "GET") {
      return json(res, wymagajaUwagi(trenerId));
    }
    if (sciezka === "/api/od-klientow" && req.method === "GET") {
      return json(res, skrzynka(trenerId));
    }

    // ── nowy plan ────────────────────────────────────────────────────
    if (sciezka === "/api/plany" && req.method === "POST") {
      const c = await cialo(req);
      const sprawdzona = nazwaKlienta(c.klient);
      if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
      const klient = sprawdzona.nazwa;
      // Numer cyklu przychodzi z sieci, więc musi być liczbą całkowitą z tego
      // świata — inaczej trafiłby do identyfikatora planu i do bazy.
      const wersja = Math.trunc(liczbaZadania(c.wersja) ?? 1);
      if (!(wersja >= 1 && wersja <= 999)) return blad(res, "Numer cyklu musi być z zakresu 1–999");
      const poprzedniId = tekst(c.poprzedniId) || undefined;
      // Liczba tygodni nowego planu (22.11.2026) — pusto = 6.
      const tygodni = c.tygodni == null || c.tygodni === "" ? null : liczbaZadania(c.tygodni);
      if (tygodni !== null && !(Number.isInteger(tygodni) && tygodni >= TYGODNI_MIN && tygodni <= TYGODNI_MAX)) {
        return blad(res, `Liczba tygodni musi być od ${TYGODNI_MIN} do ${TYGODNI_MAX}`);
      }
      const id = magazyn.nowyId(klient, wersja);
      if (magazyn.wczytaj(trenerId, id)) return blad(res, `Plan „${id}" już istnieje`);

      // Ten sam klient przy drugim cyklu nie powstaje drugi raz — dopasowanie
      // idzie po slugu, więc „Zofia K" i „zofia k." to jedna osoba.
      const osoba = magazyn.zapewnijKlienta(trenerId, klient);
      const zapisany = magazyn.zapisz({
        id, trenerId, klientId: osoba.id, klient: osoba.nazwa, wersja, status: "szkic",
        dataStartu: null, utworzony: "", zmieniony: "",
        poprzedniId,
        plan: { ...magazyn.pustyPlan(osoba.nazwa), ...(tygodni !== null && tygodni !== 6 ? { tygodni } : {}) },
      });
      return json(res, obrazPlanu(zapisany), 201);
    }

    // ── import z arkusza ─────────────────────────────────────────────
    if (sciezka === "/api/import" && req.method === "POST") {
      const sprawdzona = nazwaKlienta(url.searchParams.get("klient"));
      if ("blad" in sprawdzona) return blad(res, sprawdzona.blad);
      const klient = sprawdzona.nazwa;
      const wersja = Math.trunc(liczbaZadania(url.searchParams.get("wersja")) ?? 1);
      if (!(wersja >= 1 && wersja <= 999)) return blad(res, "Numer cyklu musi być z zakresu 1–999");

      const zawartosc = await bajty(req, MAKS_ARKUSZ);

      // Ta sama droga, którą idzie wczytywanie całego katalogu z linii poleceń.
      let wynik: WynikWczytania;
      try {
        wynik = wczytajPlanZArkusza({
          zawartosc, trenerId, klient, wersja,
          poprzedniId: url.searchParams.get("poprzedniId") || undefined,
        });
      } catch (e) {
        if (e instanceof BladArkusza) return blad(res, e.message);
        throw e;
      }

      return json(res, {
        ...obrazPlanu(wynik.zapisany),
        nierozpoznane: wynik.nierozpoznane,
      }, 201);
    }

    // ── asystent AI ──────────────────────────────────────────────────
    // Bez klucza do API funkcja jest po prostu wyłączona: konsola startuje,
    // plany się liczą, znika jeden przycisk.
    if (sciezka === "/api/ai/stan" && req.method === "GET") {
      return json(res, stanAI());
    }

    // ── pojedynczy plan ──────────────────────────────────────────────
    const dopasowanie = sciezka.match(/^\/api\/plany\/([a-z0-9-]+)(\/[a-z0-9-]+)?$/i);
    if (dopasowanie) {
      const [, id, akcja] = dopasowanie;
      const zapisany = magazyn.wczytaj(trenerId, id!);
      if (!zapisany) return blad(res, "Nie ma takiego planu", 404);

      if (!akcja && req.method === "GET") return json(res, obrazPlanu(zapisany));

      /**
       * Plan po angielsku (27.10.2026) — okienko „Link dla klienta”: język
       * i tłumaczenia tekstów trenera, które klient zobaczy (rozgrzewka,
       * polskie nazwy ćwiczeń). Osobno od zapisu planu: nie czeka na
       * zatwierdzenie i nie zmienia „zmieniony”.
       */
      if (akcja === "/jezyk" && req.method === "GET") return json(res, jezykPlanu(zapisany));
      // Nazwa planu (06.11.2026) — bez wersji roboczej, patrz `ustawNazwePlanu`.
      if (akcja === "/nazwa" && req.method === "PUT") {
        const { nazwa } = await cialo(req);
        if (nazwa != null && typeof nazwa !== "string") return blad(res, "Nazwa planu musi być tekstem.");
        const tekst = String(nazwa ?? "").replace(/\s+/g, " ").trim();
        if (tekst.length > NAZWA_PLANU_MAKS) return blad(res, `Nazwa planu — najwyżej ${NAZWA_PLANU_MAKS} znaków.`);
        magazyn.ustawNazwePlanu(trenerId, zapisany.id, tekst);
        return json(res, obrazPlanu(magazyn.wczytaj(trenerId, zapisany.id)!));
      }
      if (akcja === "/jezyk" && req.method === "PUT") {
        const c = await cialo(req);
        if (c.jezyk !== "pl" && c.jezyk !== "en") return blad(res, "Język: pl albo en.");
        const tlumaczenia = sprawdzTlumaczenia(c.tlumaczenia ?? zapisany.tlumaczenia);
        if ("blad" in tlumaczenia) return blad(res, tlumaczenia.blad);
        magazyn.ustawJezyk(trenerId, zapisany.id, c.jezyk, tlumaczenia);
        return json(res, jezykPlanu(magazyn.wczytaj(trenerId, zapisany.id)!));
      }
      // Propozycje AI dla tekstów bez tłumaczenia (albo wskazanych). Nic się nie zapisuje.
      if (akcja === "/tlumacz" && req.method === "POST") {
        const c = await cialo(req);
        const wszystkie = tekstyTrenera(zapisany);
        const wskazane = Array.isArray(c.teksty) ? new Set(c.teksty.filter((t: unknown) => typeof t === "string")) : null;
        const teksty = wszystkie.filter((t) => wskazane ? wskazane.has(t.pl) : !t.en).map((t) => t.pl);
        return json(res, await zaproponujTlumaczenia(teksty));
      }

      if (!akcja && req.method === "PUT") {
        const zmiany = await cialo(req);

        // Rozsypanie całego ciała na zapisany plan znaczyło, że żądanie mogło
        // podmienić **cokolwiek** — właściciela planu, datę utworzenia, a nawet
        // historię wykonań klienta. Tu zmienia się dokładnie to, co trener
        // zmienia z ekranu; reszta pochodzi z bazy.
        const status = zmiany.status ?? zapisany.status;
        if (!magazyn.STATUSY_PLANU.includes(status)) {
          return blad(res, `Status musi być jednym z: ${magazyn.STATUSY_PLANU.join(", ")}`);
        }
        const bladDaty = bladDatyStartu(zmiany.dataStartu);
        if (bladDaty) return blad(res, bladDaty);

        // `plan` nieobecny znaczy „nie ruszaj planu"; `plan: null` znaczy, że
        // ktoś przysłał coś, co planem nie jest — i musi o tym usłyszeć,
        // zamiast dostać ciche 200 i przekonanie, że zapisał.
        /**
         * Wyścig o ten sam plan.
         *
         * Trener otwiera plan, a klient w tym czasie ocenia trening na siłowni.
         * Ocena idzie do bazy i podnosi ciężar w kolejnym tygodniu. Potem
         * trener zapisuje swoją kopię — sprzed oceny — i **ocena znika**,
         * a ciężar wraca do poprzedniego. Cicho: w „Realizacji" ocena dalej
         * widnieje, bo tam czyta się z historii wykonań, a nie z planu.
         *
         * Znacznik `zmieniony` mówi, na czym trener oparł swoją wersję. Gdy
         * baza ma coś nowszego, zapis nie przechodzi — a konsola dostaje
         * świeży plan w odpowiedzi, żeby móc pogodzić jedno z drugim bez
         * pytania trenera o cokolwiek.
         */
        if (zmiany.zmieniony && zmiany.zmieniony !== zapisany.zmieniony) {
          return json(res, {
            blad: "Plan zmienił się w międzyczasie — pewnie klient właśnie ocenił trening.",
            aktualny: obrazPlanu(zapisany),
          }, 409);
        }

        const plan = "plan" in zmiany ? zmiany.plan : zapisany.plan;
        // Silnik zakłada, że dostaje plan — i ma prawo zakładać, bo jest czystą
        // matematyką. Sprawdzenie, czy to naprawdę plan, należy do granicy.
        const bladKsztaltu = bladKsztaltuPlanu(plan);
        if (bladKsztaltu) return blad(res, bladKsztaltu);

        const zaktualizowany = magazyn.zapisz({
          ...zapisany,
          plan,
          status,
          dataStartu: zmiany.dataStartu ?? null,
        });
        return json(res, obrazPlanu(zaktualizowany));
      }

      if (!akcja && req.method === "DELETE") {
        magazyn.usun(trenerId, id!);
        return json(res, { usuniety: id });
      }

      if (akcja === "/kopia" && req.method === "POST") {
        const { wersja } = await cialo(req);
        const nowaWersja = Number(wersja) || zapisany.wersja + 1;
        const kopia = magazyn.kopiaJakoNowaWersja(zapisany, nowaWersja);
        if (magazyn.wczytaj(trenerId, kopia.id)) {
          return blad(res, `Plan „${kopia.id}" już istnieje`);
        }
        return json(res, obrazPlanu(magazyn.zapisz(kopia)), 201);
      }

      /*
       * Szablon z Base44 rozpisuje plan od nowa: dni, numerację, kategorie
       * i TOP SET; ćwiczenia wybiera trener. Plan, w którym
       * klient już coś wpisał, jest historią: szablon przepisałby jego wpisy
       * pod inne pozycje. Wtedy odmowa i rada: nowa wersja planu.
       */
      if (akcja === "/szablon" && req.method === "POST") {
        const { szablonId } = await cialo(req);
        const szablon = SZABLONY_BASE44.find((s) => s.id === szablonId);
        if (!szablon) return blad(res, "Nie ma takiego szablonu");
        if ((zapisany.wykonania ?? []).length > 0) {
          return blad(res, "Klient ma już wpisy w tym planie — szablon rozpisałby go od nowa. "
            + "Zrób nową wersję planu i tam wstaw szablon.", 409);
        }
        return json(res, obrazPlanu(magazyn.zapisz({
          ...zapisany, plan: zastosujSzablon(zapisany.plan, szablon),
        })));
      }

      /*
       * Dobór ćwiczeń jednym kliknięciem (trener, 02.10.2026) — do kategorii
       * ze szkieletu, regułą z Base44 (`dobor-cwiczen.ts`). Domyślnie tylko
       * puste pozycje; „od nowa” losuje wszystkie, ale nie te, przy których
       * klient już coś zapisał — to historia, nie plan.
       */
      if (akcja === "/dobierz" && req.method === "POST") {
        const { odNowa } = await cialo(req);
        const zHistoria = new Set((zapisany.wykonania ?? []).map((w) => w.positionId));
        for (const slot of zapisany.plan.sloty) {
          if (Object.values(slot.tygodnie ?? {}).some((p) => p?.feedback !== undefined
              || p?.topSetKlienta !== undefined || p?.ciezarKlienta !== undefined)) {
            zHistoria.add(slot.positionId);
          }
        }
        const wynik = dobierzCwiczenia(zapisany.plan, { odNowa: odNowa === true, zablokowane: zHistoria });
        const zablokowane = odNowa === true
          ? zapisany.plan.sloty.filter((s) => s.kategoriaSzkieletu && s.cwiczenieId && zHistoria.has(s.positionId)).length
          : 0;
        return json(res, {
          ...obrazPlanu(magazyn.zapisz({ ...zapisany, plan: wynik.plan })),
          dobor: { dobrane: wynik.dobrane.length, bezKandydata: wynik.bezKandydata, zablokowane },
        });
      }

      if (akcja === "/przenies" && req.method === "POST") {
        const { positionId, kierunek } = await cialo(req);
        const plan = zapisany.plan;
        const indeks = plan.sloty.findIndex((s) => s.positionId === positionId);
        if (indeks === -1) return blad(res, "Nie ma takiego slotu");

        const slot = plan.sloty[indeks]!;
        const wDniu = plan.sloty.filter((s) => s.dzien === slot.dzien);
        const pozycjaWDniu = wDniu.indexOf(slot);
        const cel = wDniu[pozycjaWDniu + (kierunek === "gora" ? -1 : 1)];
        if (!cel) return blad(res, "Nie ma dokąd przenieść");

        // Zamieniamy TREŚĆ slotów, nie całe wiersze — position_id i Lp. należą
        // do miejsca w planie, nie do ćwiczenia. Dokładnie tak, jak w arkuszu
        // przenosi się tylko widoczny zakres komórek.
        // Uwaga trenera (30.10.2026) dotyczy ćwiczenia — idzie razem z nim.
        // Tak samo „G”, „S”, „R”, „±” i stan sprzed „↗” (30.10.2026). To
        // ustawienia „tego jednego ćwiczenia”, a trasa powstała przed nimi
        // i ich nie znała: zostawały na starym wierszu i liczyły ćwiczenie,
        // które weszło na jego miejsce. „G” też — od 16.10.2026 reguła boju
        // nie patrzy na pozycję (`bojGlownySlotu`), a 🗑 zdejmuje je wszystkie
        // razem z ćwiczeniem.
        const tresc = ({ cwiczenieId, kategoriaSzkieletu, tygodnie, uwaga, bojGlowny, bojSilowy, trybCiezaru,
          przesunieciePowtorzen, przedRpeRosnacym }: SlotPlanu) => ({ cwiczenieId, kategoriaSzkieletu, tygodnie,
          uwaga, bojGlowny, bojSilowy, trybCiezaru, przesunieciePowtorzen, przedRpeRosnacym });
        const trescA = tresc(slot);
        const trescB = tresc(cel);
        Object.assign(slot, trescB);
        Object.assign(cel, trescA);

        // Pozycja treści po zamianie — dla wszystkiego, co wskazuje ćwiczenie
        // pozycją w tabeli, a nie leży w samym slocie.
        const poZamianie = (p: string) => p === slot.positionId ? cel.positionId
          : p === cel.positionId ? slot.positionId : p;

        // TOP SET (30.10.2026) też należy do ćwiczenia: stoi przed nim, z niego
        // bierze 1RM, a „T” włącza go przy tym ćwiczeniu, przy którym trener go
        // chce. Zostawiony na miejscu stawał przed ćwiczeniem, które weszło,
        // i liczył się z jego 1RM. Idą wszystkie wpisy, także wyłączone:
        // ponowne „T” przywraca RPE tygodni zapisane przy ćwiczeniu. Dzień
        // się nie zmienia.
        for (const top of plan.topSety ?? []) top.slotPositionId = poZamianie(top.slotPositionId);

        /**
         * Razem z ćwiczeniem przenosi się to, co klient przy nim zapisał.
         *
         * Wpisy klienta są kluczowane pozycją w tabeli, a nie ćwiczeniem —
         * i zostawione na miejscu rozrywały ocenę na pół. Sprawdzone: po
         * przestawieniu przysiadu w dół klient widział „wykonane 100 kg × 4"
         * przy wiosłowaniu zadanym na 52,5 kg, a przy samym przysiadzie —
         * odczucie bez ciężaru. Parametry tygodni przenosimy wyżej z dokładnie
         * tego samego powodu; wykonania po prostu o tym zapomniano.
         */
        const wykonania = (zapisany.wykonania ?? []).map((w) => ({ ...w, positionId: poZamianie(w.positionId) }));

        return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan, wykonania },
          { przestawienie: [slot.positionId, cel.positionId] })));
      }

      // Wersja robocza (10.10.2026): zatwierdzenie pokazuje klientowi zmiany
      // trenera, odrzucenie przywraca plan do wersji klienta (z jego wpisami).
      if (akcja === "/zatwierdz" && req.method === "POST") {
        return json(res, obrazPlanu(magazyn.zatwierdzZmiany(zapisany)));
      }
      if (akcja === "/odrzuc" && req.method === "POST") {
        return json(res, obrazPlanu(magazyn.odrzucZmiany(zapisany)));
      }

      // „Resetuj plan” (10.10.2026): klient zaczyna cykl od pierwszego treningu.
      // Konsola pyta o potwierdzenie i mówi, co zniknie; tu tylko granica.
      if (akcja === "/reset" && req.method === "POST") {
        const { dataStartu } = await cialo(req);
        if (dataStartu !== undefined) {
          const bladDaty = bladDatyStartu(dataStartu);
          if (bladDaty) return blad(res, bladDaty);
        }
        return json(res, obrazPlanu(magazyn.resetujPostep(trenerId, id!, dataStartu)!));
      }

      // Link należy do klienta, nie do planu — raz wysłany działa przez
      // kolejne cykle i sam pokazuje aktualny. Ten adres zostaje przy planie,
      // bo trener klika go z ekranu planu; działa na jego kliencie.
      if (akcja === "/link" && req.method === "POST") {
        const osoba = magazyn.wczytajKlienta(trenerId, zapisany.klientId);
        if (!osoba) return blad(res, "Nie ma takiego klienta", 404);
        const token = osoba.token ?? magazyn.nowyToken();
        magazyn.zapiszKlienta({ ...osoba, token });
        return json(res, {
          token,
          sciezka: `/k/${token}`,
          // Szkic nie pokazuje się klientowi — o tym trzeba powiedzieć od razu,
          // bo inaczej trener wysyła link do pustej strony.
          widocznyPlan: magazyn.aktywnyPlan(trenerId, zapisany.klientId)?.id ?? null,
        });
      }

      if (akcja === "/link" && req.method === "DELETE") {
        const osoba = magazyn.wczytajKlienta(trenerId, zapisany.klientId);
        if (osoba) magazyn.zapiszKlienta({ ...osoba, token: undefined });
        return json(res, { uniewazniony: true });
      }

      /**
       * Arkusz do pobrania (18.10.2026). Trener: „gdzie się eksportuje ten plan
       * jako plik xlsx, bo go nie widzę?”. Konsola zapisywała plik na dysku
       * i pokazywała ścieżkę — to działało, póki konsola stała na laptopie.
       * Na serwerze ten dysk jest poza zasięgiem laptopa i iPada, więc plik
       * idzie teraz do przeglądarki jako pobranie. Kopia na dysku serwera
       * zostaje jak dotąd (sprawdza ją `sprawdz-wdrozenie`).
       */
      if (akcja === "/eksport" && req.method === "GET") {
        // Szablon trenera (MasterTemplate) ma zakładki T1–T6 — innej długości
        // nie da się w nim zapisać bez gubienia tygodni (decyzja z 22.11.2026).
        if (liczbaTygodni(zapisany.plan) !== 6) {
          return blad(res, bezArkuszaPowod(zapisany.plan), 409);
        }
        let plik: string;
        try {
          plik = await eksportujDoArkusza(zapisany);
        } catch (e) {
          // 503, nie 500: brakującego Pythona nie naprawi ponowienie za chwilę,
          // a tak właśnie kod 500 rozumie każdy, kto go dostaje.
          if (e instanceof BladEksportu) return blad(res, e.message, 503);
          throw e;
        }
        const tresc = readFileSync(plik);
        res.writeHead(200, {
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": naglowekZalacznika(basename(plik)),
          "content-length": tresc.length,
          "cache-control": "no-store",
        });
        return void res.end(tresc);
      }

      /**
       * Wypełnienie sześciu tygodni progresją z szablonu 5.18 albo
       * rozprowadzenie jednego tygodnia na pozostałe.
       *
       * Wartości lądują w planie **wprost** i są widoczne w polach — nie ma tu
       * ukrytej domyślności. To ta sama zasada, po której eksport wpisuje do
       * arkusza liczby policzone, a nie puste komórki.
       */
      if (akcja === "/tygodnie" && req.method === "POST") {
        const { tryb, zrodlo, positionId, t1 } = await cialo(req);
        if (tryb === "progresja") {
          return json(res, obrazPlanu(magazyn.zapisz({
            ...zapisany, plan: zastosujProgresje(zapisany.plan),
          })));
        }
        // Po zmianie „Części planu" — tylko boje główne (27.09.2026).
        if (tryb === "progresja-bojow") {
          return json(res, obrazPlanu(magazyn.zapisz({
            ...zapisany, plan: zastosujProgresje(zapisany.plan, undefined, { tylkoBoje: true }),
          })));
        }
        if (tryb === "kopiuj") {
          const tydzien = Number(zrodlo);
          if (numerRoboczy(tydzien) === null || !tygodnieRobocze(zapisany.plan).includes(tydzien as 1)) {
            return blad(res, `Podaj tydzień od 1 do ${liczbaTygodni(zapisany.plan)}`);
          }
          // Bez wskazanego ćwiczenia kopiowanie objęłoby cały plan — czyli
          // zrobiłoby sześć identycznych tygodni. To nie jest coś, co komuś
          // wychodzi przez przypadek, więc wymagamy wskazania wprost.
          const slot = tekst(positionId);
          if (!slot) return blad(res, "Podaj ćwiczenie do skopiowania (positionId).");
          if (!zapisany.plan.sloty.some((s) => s.positionId === slot && s.cwiczenieId)) {
            return blad(res, "Nie ma takiego ćwiczenia w planie.");
          }
          return json(res, obrazPlanu(magazyn.zapisz({
            ...zapisany, plan: skopiujTydzien(zapisany.plan, tydzien as 1, slot),
          })));
        }
        // „±” (19.10.2026) — powtórzenia ćwiczenia od T1, wg jego progresji.
        if (tryb === "powtorzenia-od-t1") {
          if (t1 !== null && !Number.isInteger(t1)) return blad(res, "Wpisz liczbę całkowitą.");
          const wynik = powtorzeniaOdT1(zapisany.plan, tekst(positionId), t1);
          if ("blad" in wynik) return blad(res, wynik.blad);
          return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan: wynik })));
        }
        return blad(res, "Nieznany tryb — „progresja”, „progresja-bojow”, „kopiuj” albo „powtorzenia-od-t1”.");
      }

      if (akcja === "/moduly" && req.method === "PUT") {
        // Jedyna trasa, która brała ciało żądania i zapisywała je w całości.
        // Tekst zamiast sekund zapisywał się z kodem 200 — a potem ekran
        // „Oddech i bieg" po prostu nie pokazywał się klientowi, bo silnik
        // z tekstu nie umie policzyć dawki. Trener widział, że zapisał.
        const sprawdzone = sprawdzModuly(await cialo(req));
        if ("blad" in sprawdzone) return blad(res, sprawdzone.blad);
        return json(res, obrazPlanu(magazyn.zapisz({
          ...zapisany,
          oddech: sprawdzone.oddech ?? zapisany.oddech,
          bieg: sprawdzone.bieg ?? zapisany.bieg,
        })));
      }

      // Trener przyjmuje propozycję 1RM. Zapisujemy ją jako serię 1 × ciężar:
      // przy jednym powtórzeniu do odmowy %1RM wynosi 100, więc taki wpis
      // znaczy dokładnie „tyle wynosi 1RM" i przechodzi tą samą drogą,
      // co seria maksymalna z arkusza.
      /*
       * Zmiana ciężarów od następnego treningu (18.12.2026) — z „Historii
       * ćwiczenia”. Podgląd: o ile kg (najmniejsze 1RM, przy którym każdy
       * niezrobiony tydzień zmienia się co najmniej o tyle) albo wprost 1RM.
       * Zapis: zrobione tygodnie zostają przy starym 1RM. „zatwierdz” — klient
       * widzi od razu, chyba że czekają inne zmiany trenera (wtedy nie ruszamy).
       */
      if (akcja === "/1rm-podglad" && req.method === "POST") {
        const { cwiczenieId, oneRM, kg } = await cialo(req);
        if (!cwiczenieId) return blad(res, "Brakuje ćwiczenia");
        const wykonania = zapisany.wykonania ?? [];
        const docelowe = Number(kg) ? oneRMNaZmiane(zapisany.plan, wykonania, cwiczenieId, Number(kg)) : Number(oneRM);
        if (!(docelowe! > 0)) return blad(res, Number(kg)
          ? "Tak się nie da — ćwiczenie nie liczy ciężaru z 1RM albo wszystkie tygodnie są już zrobione."
          : "Podaj 1RM w kilogramach.");
        return json(res, { ...podglad1RM(zapisany.plan, wykonania, cwiczenieId, docelowe!),
          czekajaInneZmiany: Boolean(zapisany.wersjaKlienta) });
      }
      if (akcja === "/1rm-od-teraz" && req.method === "POST") {
        const { cwiczenieId, oneRM, zatwierdz } = await cialo(req);
        if (!cwiczenieId || !(Number(oneRM) > 0) || Number(oneRM) > 1000) return blad(res, "Brakuje ćwiczenia albo 1RM");
        const czekalyInne = Boolean(zapisany.wersjaKlienta);
        const plan = structuredClone(zapisany.plan);
        plan.serieMaksymalne = noweSerieMaksymalne(plan, zapisany.wykonania ?? [], cwiczenieId, Number(oneRM));
        let wynik = magazyn.zapisz({ ...zapisany, plan });
        const zatwierdzone = Boolean(zatwierdz) && !czekalyInne && Boolean(wynik.wersjaKlienta);
        if (zatwierdzone) wynik = magazyn.zatwierdzZmiany(wynik);
        return json(res, { zatwierdzone, czeka: Boolean(wynik.wersjaKlienta), czekalyInne });
      }

      if (akcja === "/1rm" && req.method === "POST") {
        const { cwiczenieId, oneRM } = await cialo(req);
        if (!cwiczenieId || !(oneRM > 0)) return blad(res, "Brakuje ćwiczenia albo wartości");
        const plan = structuredClone(zapisany.plan);
        plan.serieMaksymalne = [
          ...plan.serieMaksymalne.filter((s) => s.cwiczenieId !== cwiczenieId),
          { cwiczenieId, ciezar: oneRM, powtorzenia: 1 },
        ];
        return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan })));
      }

      // ── asystent: propozycja szkieletu ─────────────────────────────
      // Nic tu nie zapisujemy. Odpowiedź modelu wraca na ekran jako propozycja;
      // do planu trafia dopiero przez `/ai-wstaw`, po kliknięciu trenera.
      // Notatka z formularza nie ląduje w bazie — leci do API i znika.
      if (akcja === "/ai-szkielet" && req.method === "POST") {
        const c = await cialo(req);
        const wejscie: WejscieSzkieletu = {
          cel: String(c.cel ?? ""),
          staz: String(c.staz ?? ""),
          sprzet: String(c.sprzet ?? ""),
          notatka: String(c.notatka ?? ""),
          dniWTygodniu: Number(c.dniWTygodniu ?? 3),
        };
        const kontekst = { poprzednieCwiczenia: magazyn.cwiczeniaZPoprzedniegoCyklu(zapisany) };
        const { propozycja, uzycie } = await zaproponujSzkielet(wejscie, kontekst);
        return json(res, {
          propozycja,
          uzycie,
          nadpisze: iluNadpisze(zapisany.plan, propozycja),
          // Komunikat idzie z serwera, a nie z modelu i nie z przeglądarki —
          // ma się pokazać zawsze, gdy padło słowo o zdrowiu.
          komunikatZdrowotny: propozycja.sygnal.wykryty ? KOMUNIKAT_ZDROWOTNY : null,
        });
      }

      if (akcja === "/ai-wstaw" && req.method === "POST") {
        const { propozycja } = await cialo(req) as { propozycja: Propozycja };
        // To, że propozycja była odpowiedzią modelu, nie czyni jej zaufaną —
        // do serwera wraca przez tę samą sieć, co każde inne żądanie.
        const bladKsztaltu = bladKsztaltuPropozycji(propozycja);
        if (bladKsztaltu) return blad(res, bladKsztaltu);
        const sprawdzona = przeliczPropozycje(propozycja, {
          poprzednieCwiczenia: magazyn.cwiczeniaZPoprzedniegoCyklu(zapisany),
        });
        if (sprawdzona.dni.length === 0) return blad(res, "Po weryfikacji nie zostało nic do wstawienia");
        const plan = zastosujPropozycje(zapisany.plan, sprawdzona);
        return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan })));
      }

      // ── asystent: odczytanie analizy ───────────────────────────────
      if (akcja === "/ai-analiza" && req.method === "POST") {
        const wynik = przeliczPlan(zapisany.plan);
        const uwagi = sprawdzPlan(zapisany.plan, wynik, {
          cwiczeniaZPoprzedniegoCyklu: magazyn.cwiczeniaZPoprzedniegoCyklu(zapisany),
        });
        const r = realizacja(zapisany);
        const porownanie = porownanieZPoprzednim(zapisany, wynik);
        const { odczyt, uzycie } = await odczytajAnalize({
          wynik,
          realizacja: r.maDostep ? r : null,
          porownanie: porownanie?.podsumowanie ?? null,
          uwagi: uwagi.map((u) => ({ poziom: u.poziom, opis: u.opis })),
        });
        return json(res, { odczyt, uzycie });
      }
    }

    // ── aplikacja klienta ────────────────────────────────────────────
    const klientowy = sciezka.match(/^\/api\/klient\/([A-Za-z0-9_-]{16,})(\/[a-z]+)?$/);
    if (klientowy) {
      const [, token, akcja] = klientowy;

      // Token prowadzi do klienta, a klient do swojego aktualnego planu.
      // Dzięki temu ten sam link działa przez kolejne cykle — trener oznacza
      // nowy plan jako wysłany i klient widzi go bez wymiany adresu.
      const osoba = magazyn.klientPoTokenie(token!);
      // Znacznik dla kolejki w telefonie: to link nie działa, a nie dany zapis —
      // niewysłany trening ma zostać w telefonie, nie wylecieć jako odrzucony.
      if (!osoba) return json(res, { blad: "Link nieaktualny. Poproś trenera o nowy.", linkNieaktualny: true }, 404);

      /**
       * Nagrania klienta (29.11.2026) — przed resztą, bo ciało to plik, nie
       * JSON. Opis w adresie: `?planId=&positionId=&tydzien=` (wysłanie),
       * `?id=` (odtworzenie, usunięcie). Tylko jego plany; wysłanie — tylko
       * przy włączonym włączniku i w limitach miejsca (`od-klienta.ts`).
       */
      /*
       * Powiadomienia na ten telefon (29.11.2026): klucz serwera, zapis
       * subskrypcji z przeglądarki, wyłączenie. Adres tylko ze znanych usług
       * powiadomień (`powiadomienia.ts`).
       */
      if (akcja === "/powiadomienia") {
        if (req.method === "GET") return json(res, { klucz: powiadomienia.kluczeVapid().publiczny });
        const { subskrypcja, endpoint } = await cialo(req);
        if (req.method === "POST") {
          if (!powiadomienia.poprawnaSubskrypcja(subskrypcja)) return blad(res, "Ta przeglądarka podała nieznany adres powiadomień.");
          powiadomienia.zapiszSubskrypcje(osoba.trenerId, osoba.id, subskrypcja);
          return json(res, { wlaczone: true });
        }
        if (req.method === "DELETE" && typeof endpoint === "string") {
          powiadomienia.usunSubskrypcje(osoba.trenerId, osoba.id, endpoint);
          return json(res, { wlaczone: false });
        }
      }
      // Odpowiedź trenera na nagranie — zdjęcie albo film (29.11.2026).
      if (akcja === "/odpowiedz" && req.method === "GET") {
        const o = odKlienta.odpowiedzTrenera(osoba.trenerId, url.searchParams.get("id") ?? "");
        const n = o ? odKlienta.nagranieTrenera(osoba.trenerId, o.nagranieId) : null;
        const plan = n ? magazyn.wczytaj(osoba.trenerId, n.planId) : null;
        if (!o || !plan || plan.klientId !== osoba.id) return blad(res, "Nie ma takiej odpowiedzi", 404);
        return wyslijNagranie(req, res, o.sciezka, o.typ);
      }
      if (akcja === "/nagranie") {
        const id = url.searchParams.get("id");
        if (req.method === "GET" || req.method === "DELETE") {
          const n = id ? odKlienta.nagranieTrenera(osoba.trenerId, id) : null;
          const plan = n ? magazyn.wczytaj(osoba.trenerId, n.planId) : null;
          if (!n || !plan || plan.klientId !== osoba.id) return blad(res, "Nie ma takiego nagrania", 404);
          if (req.method === "GET") return wyslijNagranie(req, res, n.sciezka, n.typ);
          odKlienta.usunNagranie(osoba.trenerId, n.id);
          const aktywnyPo = magazyn.aktywnyPlan(osoba.trenerId, osoba.id, "klient");
          return json(res, aktywnyPo ? widokKlienta(aktywnyPo) : { usuniete: n.id });
        }
        if (req.method === "POST") {
          if (!osoba.nagrania) return blad(res, "Trener nie włączył nagrań przy Twoim planie.", 403);
          const planId = url.searchParams.get("planId") ?? "";
          const positionId = url.searchParams.get("positionId") ?? "";
          const tydzien = wZakresie(url.searchParams.get("tydzien"), GRANICE.tydzien);
          const plan = magazyn.wczytaj(osoba.trenerId, planId, "klient");
          if (!plan || plan.klientId !== osoba.id) return blad(res, "Ten plan już nie istnieje.", 404);
          const slot = plan.plan.sloty.find((x) => x.positionId === positionId);
          if (!slot?.cwiczenieId || tydzien === null || !tygodniePlanu(plan.plan).includes(tydzien as 1)) {
            return blad(res, "Nie ma takiego ćwiczenia w tym tygodniu.");
          }
          const cwiczenieId = tydzienWyliczony(przeliczPlan(plan.plan), tydzien)
            ?.sloty.find((x) => x.positionId === positionId)?.cwiczenie?.id ?? slot.cwiczenieId;
          try {
            const zapisane = await odKlienta.zapiszNagranie(req, {
              trenerId: osoba.trenerId, planId: plan.id, positionId, tydzien, cwiczenieId,
              typ: String(req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase(),
            });
            // HEVC z Androida i podobne — na H.264, żeby obraz był w każdej przeglądarce.
            konwersja.sprawdz("nagranie", osoba.trenerId, zapisane.id);
          } catch (e) {
            if (e instanceof odKlienta.BladNagrania) return blad(res, e.message, 413);
            throw e;
          }
          const aktywnyPo = magazyn.aktywnyPlan(osoba.trenerId, osoba.id, "klient");
          return json(res, widokKlienta(aktywnyPo && aktywnyPo.id === plan.id ? aktywnyPo : plan));
        }
      }

      // Widok klienta: przy czekających zmianach trenera — wersja, którą klient
      // ma zatwierdzoną (`wersja-robocza.ts`), a zapis idzie do obu wersji.
      const aktywny = magazyn.aktywnyPlan(osoba.trenerId, osoba.id, "klient");
      let zapisany = aktywny;

      /*
       * Ten sam zapis drugi raz (25.12.2026): odpowiedź nie doszła, więc
       * telefon ponawia — a w międzyczasie klient mógł poprawić serię na
       * tablecie. Zastosowany ponownie, cofnąłby tę poprawkę. Dlatego raz
       * przyjęte `idZapisu` tylko potwierdzamy.
       */
      const { idZapisu: idZTelefonu } = req.method === "POST" ? await cialo(req) : {} as any;
      const idZapisu = typeof idZTelefonu === "string" && idZTelefonu.length <= 64 ? idZTelefonu : "";
      if (idZapisu && magazyn.zapisJuzPrzyjety(osoba.trenerId, osoba.id, idZapisu)) {
        return json(res, aktywny ? widokKlienta(aktywny) : { klient: osoba.nazwa, czekaNaPlan: true, ...jezykKlienta(osoba) });
      }

      if (!zapisany) {
        // Link działa, planu jeszcze nie ma — szkiców klientowi nie pokazujemy.
        if (req.method === "GET") {
          return json(res, { klient: osoba.nazwa, czekaNaPlan: true, ...jezykKlienta(osoba) });
        }

        /**
         * Zapis, choć aktywnego planu nie ma.
         *
         * Klient wraca z siłowni z zaległymi ocenami, a trener w międzyczasie
         * cofnął plan do szkicu — na przykład żeby go poprawić. Odmowa znaczyła
         * tu **utratę pracy, która się odbyła**: kolejka w telefonie traktuje
         * 4xx jako „tego nigdy się nie uda zapisać" i wyrzuca zadanie. Trening
         * był, klient go ocenił, a oceny znikały bez śladu.
         *
         * Zadanie niesie `planId` tego, co klient miał na ekranie. Jeśli ten
         * plan należy do niego — zapisujemy. Status planu mówi, co klient
         * *widzi*, a nie czy wolno zapisać to, co już zrobił.
         */
        const zCiala = await cialo(req);
        if (!zCiala.planId) {
          // Bez wskazania cyklu nie wiadomo, czego zapis dotyczy — a zgadywanie
          // znaczyłoby dopisanie treningu do nieswojego planu.
          return blad(res, "Nie masz jeszcze aktywnego planu.", 409);
        }
        const wskazany = magazyn.wczytaj(osoba.trenerId, String(zCiala.planId), "klient");
        if (!wskazany || wskazany.klientId !== osoba.id) {
          // Ta sama odpowiedź na „cyklu nie ma" i na „cykl nie jest twój",
          // ta sama co przy aktywnym planie: cudzy identyfikator nie ma się
          // czym różnić od nieistniejącego.
          return blad(res, "Ten plan już nie istnieje.", 404);
        }
        zapisany = wskazany;
      }

      if (!akcja && req.method === "GET") {
        return json(res, widokKlienta(zapisany));
      }

      /**
       * Do którego cyklu trafia ten zapis.
       *
       * Klient bywa offline przez kilka dni — ocenia trening na siłowni bez
       * zasięgu, a kolejka wychodzi dopiero w domu. Jeśli w międzyczasie
       * trener wysłał kolejny cykl, zapis szedł dotąd do **aktywnego** planu:
       * oceny z poprzedniego cyklu przepadały, a nowy dostawał odczucia
       * z treningu, którego jeszcze nie było — i liczył z nich ciężary.
       *
       * Dlatego każde zadanie niesie `planId` tego, co klient miał na ekranie.
       * Zapis idzie tam, gdzie należy, a na ekran wraca zawsze cykl aktywny,
       * żeby telefon sam przeszedł na nowy plan.
       */
      /**
       * Zapis sprzed resetu planu (10.10.2026). Telefon dokłada do zadania
       * znacznik resetu, który widział; kolejka offline mogła trzymać zadanie
       * sprzed „↺ Resetuj plan” — wpuszczone, przywróciłoby to, co trener
       * właśnie wyczyścił. Zadania bez znacznika (starsza aplikacja) przechodzą.
       */
      const sprzedResetu = (cialoZadania: Record<string, unknown>, cel: magazyn.ZapisanyPlan) =>
        "resetOd" in cialoZadania && (cialoZadania.resetOd ?? null) !== (cel.resetOd ?? null);
      const doZapisu = (cialoZadania: Record<string, unknown>) => {
        const planId = cialoZadania.planId;
        if (!planId || planId === zapisany.id) return zapisany;
        const stary = magazyn.wczytaj(osoba.trenerId, String(planId), "klient");
        if (!stary || stary.klientId !== osoba.id) return null;
        return stary;
      };
      /**
       * Co wraca na ekran po zapisie. Zawsze cykl **aktywny**, żeby telefon
       * sam przeszedł na nowy plan. A gdy aktywnego nie ma — bo trener właśnie
       * poprawia plan — wraca to samo, co przy zwykłym wejściu: informacja,
       * że plan jest w przygotowaniu. Zapis się odbył, tylko nie ma czego pokazać.
       */
      const naEkran = (zapisanyWynik: magazyn.ZapisanyPlan) => {
        if (idZapisu) magazyn.zapamietajZapis(osoba.trenerId, osoba.id, idZapisu);
        return aktywny
          ? widokKlienta(zapisanyWynik.id === aktywny.id ? zapisanyWynik : aktywny)
          : { klient: osoba.nazwa, czekaNaPlan: true, ...jezykKlienta(osoba) };
      };

      /**
       * Historia klienta przez wszystkie jego cykle — dla niego samego.
       *
       * Osobny adres, a nie część `widokKlienta`, bo widok wraca przy **każdym**
       * dotknięciu oceny na siłowni, a historia wymaga przeliczenia wszystkich
       * cykli. Ekran postępu pobiera ją raz, gdy klient go otwiera.
       *
       * Klient widzi to, co jego: własne cykle, własne 1RM, własną frekwencję.
       */
      if (akcja === "/historia" && req.method === "GET") {
        const cykle = magazyn.planyKlienta(osoba.trenerId, osoba.id, "klient")
          // Szkiców klient nie widzi nigdzie — także w historii.
          .filter((p) => p.status !== "szkic");
        const historia = historiaKlienta(cykle.map((p) => {
          const r = realizacja(p, osoba);
          return {
            wersja: p.wersja,
            status: p.status,
            dataStartu: p.dataStartu,
            wynik: przeliczPlan(p.plan),
            ukonczonych: r.ukonczonych,
            zaplanowanych: r.zaplanowanych,
          };
        }));
        return json(res, {
          cykle: historia.cykle.map((c) => ({
            wersja: c.wersja, dataStartu: c.dataStartu,
            ukonczonych: c.ukonczonych, zaplanowanych: c.zaplanowanych,
          })),
          // Tylko ćwiczenia, które klient robił w co najmniej dwóch cyklach —
          // jeden punkt to nie jest postęp, tylko liczba.
          cwiczenia: historia.cwiczenia.filter((c) => c.wCyklach >= 2),
          razem: historia.razem,
        });
      }

      // Odczucie po ćwiczeniu — to samo pole, które w arkuszu jest kolumną H.
      // Aktualizacja jest cząstkowa: klient wysyła osobne wiadomości za ocenę
      // i za wpisany ciężar, a kolejka offline może je odtworzyć w dowolnej
      // kolejności. Nadpisanie całego wpisu gubiłoby to, czego nie przysłano.
      if (akcja === "/odczucie" && req.method === "POST") {
        const cialoZadania = await cialo(req);
        const { positionId } = cialoZadania;
        const tydzien = wZakresie(cialoZadania.tydzien, GRANICE.tydzien);
        if (tydzien === null) return blad(res, "Tego tygodnia nie ma w planie");
        const cel = doZapisu(cialoZadania);
        if (!cel) return blad(res, "Ten plan już nie istnieje.", 404);
        if (sprzedResetu(cialoZadania, cel)) return blad(res, ZAPIS_SPRZED_RESETU, 409);
        // Slot bez ćwiczenia to nie to samo co brak slotu: szkielet ma zawsze
        // 5 dni po 12 pozycji. Zapis w pusty slot brałby się tylko ze spóźnionej
        // kolejki po tym, jak trener wyjął stamtąd ćwiczenie — i przykleiłby
        // się do tego, co trener wstawi tam później.
        const slot = cel.plan.sloty.find((s) => s.positionId === positionId);
        if (!slot?.cwiczenieId) return blad(res, "Nie ma takiego ćwiczenia");
        // Deload i maksy istnieją tylko wtedy, gdy trener je włączył. Zapis do
        // wyłączonego tygodnia wisiałby w bazie niewidoczny dla nikogo.
        if (!tygodniePlanu(cel.plan).includes(tydzien as 1)) {
          return blad(res, "Tego tygodnia nie ma w planie");
        }
        const wTygodniu = tydzienWyliczony(przeliczPlan(cel.plan), tydzien)
          ?.sloty.find((s) => s.positionId === positionId);
        if (tydzien === TYDZIEN_MAKSOW && !wTygodniu?.cwiczenie) {
          return blad(res, "Tego ćwiczenia nie ma w tygodniu maksów");
        }

        // Historia wykonań — czego arkusz nie ma w ogóle.
        const wykonania = [...(cel.wykonania ?? [])];
        const i = wykonania.findIndex((w) => w.positionId === positionId && w.tydzien === tydzien);
        const wpis = { ...(i >= 0 ? wykonania[i]! : { positionId, tydzien }) };
        wpis.data = new Date().toISOString();
        // Które ćwiczenie klient wtedy robił. Slot trzyma jedno ćwiczenie na
        // cały cykl, więc bez tego podmiana w środku przepisywała przeszłość:
        // przerobione tygodnie dostawały nową nazwę, a podniesione kilogramy
        // szły do propozycji 1RM dla ćwiczenia, którego klient nie robił.
        //
        // Ćwiczenie z tego tygodnia, nie z samego slotu: po podmianie od T4
        // (`cwiczenieIdOverride`) slot dalej trzyma stare, a klient robi nowe —
        // i jego wpisy lądowały pod starą nazwą, więc telefon pokazywał je
        // jako „wcześniej tutaj". Deload bierze ćwiczenie z T6, maksy — boje.
        wpis.cwiczenieId = wTygodniu?.cwiczenie?.id ?? slot.cwiczenieId;

        if ("feedback" in cialoZadania) {
          // Nieznane odczucie kończyło się dotąd błędem 500 na ograniczeniu
          // w bazie — a 500 znaczy dla kolejki w telefonie „spróbuj później",
          // więc takie zadanie wracałoby w nieskończoność.
          const f = cialoZadania.feedback;
          if (f && !ODCZUCIA.includes(String(f))) {
            return blad(res, "Nieznane odczucie — dozwolone: za łatwe, OK, za trudne");
          }
          wpis.feedback = f || undefined;
          slot.tygodnie ??= {};
          slot.tygodnie[tydzien as 1] ??= {};
          slot.tygodnie[tydzien as 1]!.feedback = f || undefined;
        }
        // Wszystkie serie z treningu. Najcięższą — tę, która idzie do 1RM —
        // wylicza serwer, a nie telefon: jedna reguła w jednym miejscu.
        if ("serie" in cialoZadania) {
          const sprawdzone = sprawdzSerie(cialoZadania.serie, GRANICE);
          if ("blad" in sprawdzone) return blad(res, sprawdzone.blad);
          // Dwa urządzenia naraz: zmieniamy tylko serie ruszone na tym ekranie.
          // Starsza aplikacja nie przysyła `bylo` — wtedy lista jak dotąd w całości.
          // Niemożliwa wartość w `bylo` (odrzucona wcześniej literówka) znaczy pustą serię.
          if (Array.isArray(cialoZadania.bylo)) {
            sprawdzone.serie = scalSerie(oczyscSerie(cialoZadania.bylo, GRANICE), sprawdzone.serie, serieWpisu(wpis) ?? []);
          }
          const top = najciezsza(sprawdzone.serie);
          wpis.serie = sprawdzone.serie.length > 0 ? sprawdzone.serie : undefined;
          wpis.ciezarWykonany = top?.ciezar ?? undefined;
          wpis.powtorzeniaWykonane = top?.powtorzenia ?? undefined;
        } else if ("ciezarWykonany" in cialoZadania || "powtorzeniaWykonane" in cialoZadania) {
          // Sama para — tak pisały wersje aplikacji sprzed 23.09, a telefon
          // z aplikacją w pamięci podręcznej może jeszcze taką wysłać. Para
          // to jedna seria i tak ją zapisujemy, żeby lista serii nie rozeszła
          // się z tym, z czego liczy się 1RM.
          //
          // Ciężar i powtórzenia idą do propozycji nowego 1RM, czyli wprost do
          // ciężarów kolejnego cyklu. Wartość spoza świata psuje je po cichu.
          if (cialoZadania.ciezarWykonany != null) {
            const kg = wZakresie(cialoZadania.ciezarWykonany, GRANICE.ciezar, false);
            if (kg === null) return blad(res, "Ciężar musi być z zakresu 0–1000 kg");
            wpis.ciezarWykonany = kg || undefined;
          }
          if (cialoZadania.powtorzeniaWykonane != null) {
            const powt = wZakresie(cialoZadania.powtorzeniaWykonane, GRANICE.powtorzenia);
            if (powt === null) return blad(res, "Powtórzenia (albo sekundy) muszą być z zakresu 0–600");
            wpis.powtorzeniaWykonane = powt || undefined;
          }
          wpis.serie = wpis.ciezarWykonany || wpis.powtorzeniaWykonane
            ? [{ ciezar: wpis.ciezarWykonany ?? null, powtorzenia: wpis.powtorzeniaWykonane ?? null }]
            : undefined;
        }

        // Ciężar wybrany przez klienta przy „ręcznym ustawieniu" idzie do planu:
        // silnik niesie go na kolejne tygodnie (trener, 26.09.2026: „zostaje
        // do końca planu"). Najcięższa seria, razem z ćwiczeniem — po podmianie
        // w slocie cudze kilogramy nie przechodzą.
        const cwTygodnia = wTygodniu?.cwiczenie;
        if (("serie" in cialoZadania || "ciezarWykonany" in cialoZadania)
            && cwTygodnia?.progresja === "ręczne ustawienie" && tydzien !== TYDZIEN_MAKSOW) {
          slot.tygodnie ??= {};
          slot.tygodnie[tydzien as 1] ??= {};
          if (wpis.ciezarWykonany) {
            slot.tygodnie[tydzien as 1]!.ciezarKlienta = { kg: wpis.ciezarWykonany, cwiczenieId: cwTygodnia.id };
          } else {
            delete slot.tygodnie[tydzien as 1]!.ciezarKlienta;
          }
        }

        if (i >= 0) wykonania[i] = wpis; else wykonania.push(wpis);

        // Kalibracja pierwszym treningiem: seria przy ćwiczeniu bez 1RM staje
        // się jego 1RM, a z niego liczy się cały cykl. Inny ciężar niż w planie
        // w środku cyklu zmienia 1RM do końca planu — patrz `kalibracja.ts`.
        // Tylko gdy przyszły serie: sama ocena później nie liczy niczego od nowa
        // względem planu, który po zmianie stoi już na innym ciężarze.
        // Z serii — ciężar, przy którym klient został (`seriaRobocza`), nie
        // najcięższa próba (12.11.2026).
        if ("serie" in cialoZadania || "ciezarWykonany" in cialoZadania) {
          // Ciężar z planu sprzed ewentualnej zmiany 1RM w tym samym treningu.
          const cwId = wTygodniu?.cwiczenie?.id ?? slot.cwiczenieId;
          const ciezarPlanu = cwId && numerRoboczy(tydzien) !== null
            ? ciezarPlanuTreningu(cel.plan, cwId, positionId, tydzien, wTygodniu?.ciezar) : null;
          const robocza = wpis.serie ? seriaRobocza(wpis.serie) : null;
          const skalibrowane = skalibruj(cel.plan, robocza
            ? { ...wpis, ciezarWykonany: robocza.ciezar ?? undefined, powtorzeniaWykonane: robocza.powtorzenia ?? undefined }
            : wpis, wpis.data);
          if (skalibrowane) cel.plan.serieMaksymalne = skalibrowane;

          /*
           * Sygnał z ciężaru (18.12.2026): cięższa seria z pełnymi powtórzeniami
           * = „trochę za łatwo”, lżejsza = „trochę za ciężko”. Działa jak ocena,
           * gdy klient sam nie ocenił; gdy ten sam kierunek już zmienił 1RM
           * (`wliczoneW1RM`), mnożnik go nie dokłada — jeden wzrost, nie dwa.
           */
          if (cwId && ciezarPlanu !== null && wTygodniu) {
            slot.tygodnie ??= {};
            const p = (slot.tygodnie[tydzien as 1] ??= {});
            const sygnal = sygnalZSerii(serieWpisu(wpis), ciezarPlanu, wTygodniu.powtorzenia, wTygodniu.rpe);
            if (sygnal) p.sygnalCiezaru = sygnal; else delete p.sygnalCiezaru;
            const w1RM = kierunekZmiany1RM(cel.plan, cwId, positionId, tydzien);
            if (w1RM) p.wliczoneW1RM = w1RM; else delete p.wliczoneW1RM;
          }
        }

        return json(res, naEkran(magazyn.zapisz({ ...cel, wykonania })));
      }

      /*
       * TOP SET z telefonu: ocena („za trudne” / „za łatwe”, bez „OK”) i ciężar,
       * jeśli klient zrobił inny niż w planie. Trener, 02.10.2026: tylko
       * informacja dla niego — serie robocze się nie zmieniają, bo „top set
       * mógłby być za ciężki, a robocze okej”. Klient koryguje je i tak oceną
       * po pierwszej serii roboczej. Oba pola puste kasują wpis.
       */
      if (akcja === "/topset" && req.method === "POST") {
        const cialoZadania = await cialo(req);
        const { positionId } = cialoZadania;
        const tydzien = wZakresie(cialoZadania.tydzien, GRANICE.tydzien);
        if (tydzien === null) return blad(res, "Numer tygodnia musi być z zakresu 1–6");
        const f = cialoZadania.feedback || null;
        if (f !== null && f !== "za trudne" && f !== "za łatwe") {
          return blad(res, "Ocena TOP SETU: „za trudne” albo „za łatwe”");
        }
        const kg = cialoZadania.kg == null || cialoZadania.kg === ""
          ? 0 : wZakresie(cialoZadania.kg, GRANICE.ciezar, false);
        if (kg === null) return blad(res, "Ciężar TOP SETU musi być z zakresu 0–1000 kg.");
        const cel = doZapisu(cialoZadania);
        if (!cel) return blad(res, "Ten plan już nie istnieje.", 404);
        if (sprzedResetu(cialoZadania, cel)) return blad(res, ZAPIS_SPRZED_RESETU, 409);
        const slot = cel.plan.sloty.find((s) => s.positionId === positionId);
        if (!slot?.cwiczenieId) return blad(res, "Nie ma takiego ćwiczenia");
        const topSet = tydzienWyliczony(przeliczPlan(cel.plan), tydzien)
          ?.topSety.find((t) => t.positionId === positionId && t.cwiczenie);
        // Spóźniona kolejka po tym, jak trener zdjął TOP SET — nie ma do czego
        // tego przypiąć, a powtarzanie nic nie zmieni.
        if (!topSet) return blad(res, "Przy tym ćwiczeniu nie ma już TOP SETU");
        slot.tygodnie ??= {};
        slot.tygodnie[tydzien as 1] ??= {};
        const tu = slot.tygodnie[tydzien as 1]!;
        if (f || kg > 0) {
          tu.topSetKlienta = { ...(f ? { feedback: f } : {}), ...(kg > 0 ? { kg } : {}) };
        } else {
          delete tu.topSetKlienta;
        }
        return json(res, naEkran(magazyn.zapisz(cel)));
      }

      /**
       * Notatka klienta przy ćwiczeniu (29.11.2026) — jedna na ćwiczenie
       * w tygodniu, pusta usuwa. Idzie kolejką jak oceny, więc działa też
       * bez zasięgu.
       */
      if (akcja === "/notatka" && req.method === "POST") {
        const c = await cialo(req);
        const cel = doZapisu(c);
        if (!cel) return blad(res, "Ten plan już nie istnieje.", 404);
        if (sprzedResetu(c, cel)) return blad(res, ZAPIS_SPRZED_RESETU, 409);
        const tydzien = wZakresie(c.tydzien, GRANICE.tydzien);
        const slot = cel.plan.sloty.find((x) => x.positionId === c.positionId);
        if (!slot?.cwiczenieId || tydzien === null || !tygodniePlanu(cel.plan).includes(tydzien as 1)) {
          return blad(res, "Nie ma takiego ćwiczenia w tym tygodniu.");
        }
        if (typeof c.tekst !== "string" || c.tekst.length > odKlienta.NOTATKA_MAKS) {
          return blad(res, `Notatka może mieć najwyżej ${odKlienta.NOTATKA_MAKS} znaków.`);
        }
        const cwiczenieId = tydzienWyliczony(przeliczPlan(cel.plan), tydzien)
          ?.sloty.find((x) => x.positionId === c.positionId)?.cwiczenie?.id ?? slot.cwiczenieId;
        odKlienta.zapiszNotatke(cel.trenerId, cel.id, slot.positionId, tydzien, cwiczenieId, c.tekst);
        return json(res, naEkran(cel));
      }

      /**
       * Klient sam kończy cykl (23.11.2026). Trener: „dodajmy, żeby klient mógł
       * sam zakończyć cykl bez wypełnionych wszystkich treningów — przy
       * kończeniu musi wyskakiwać pytanie o potwierdzenie”. Pytanie zadaje
       * telefon; tu: tylko plan, który klient ma teraz (wysłany), a drugi raz
       * — bez zmian. Konsola widzi „zakończył klient” i woła o kolejny plan.
       */
      if (akcja === "/koniec" && req.method === "POST") {
        const cialoZadania = await cialo(req);
        const cel = doZapisu(cialoZadania);
        if (!cel) return blad(res, "Ten plan już nie istnieje.", 404);
        if (sprzedResetu(cialoZadania, cel)) return blad(res, ZAPIS_SPRZED_RESETU, 409);
        if (cel.status === "zakończony") return json(res, naEkran(cel));
        if (cel.status !== "wysłany") return blad(res, "Tego planu nie da się teraz zakończyć.", 409);
        return json(res, naEkran(magazyn.zapisz({
          ...cel, status: "zakończony", zakonczonyPrzezKlienta: new Date().toISOString(),
        })));
      }

      if (akcja === "/dzien" && req.method === "POST") {
        const cialoZadania = await cialo(req);
        const dzien = wZakresie(cialoZadania.dzien, GRANICE.dzien);
        const tydzien = wZakresie(cialoZadania.tydzien, GRANICE.tydzien);
        if (dzien === null || tydzien === null) {
          return blad(res, "Dzień musi być z zakresu 1–5, a tydzień 1–6");
        }
        const cel = doZapisu(cialoZadania);
        if (!cel) return blad(res, "Ten plan już nie istnieje.", 404);
        if (sprzedResetu(cialoZadania, cel)) return blad(res, ZAPIS_SPRZED_RESETU, 409);
        if (!tygodniePlanu(cel.plan).includes(tydzien as 1)) {
          return blad(res, "Tego tygodnia nie ma w planie");
        }
        // Tydzień maksów to jeden dzień z bojami zebranymi z całego planu.
        const maksy = tydzien === TYDZIEN_MAKSOW;
        // Domknięcie dnia, którego w planie nie ma, liczyłoby się do frekwencji
        // jako trening, którego nie było.
        if (maksy ? dzien !== 1 : !cel.plan.sloty.some((s) => s.dzien === dzien && s.cwiczenieId)) {
          return blad(res, "Ten dzień nie ma w planie ćwiczeń");
        }
        const ukonczoneDni = (cel.ukonczoneDni ?? [])
          .filter((d) => !(d.dzien === dzien && d.tydzien === tydzien));
        ukonczoneDni.push({ dzien, tydzien, data: new Date().toISOString() });

        // Arkusz robi to samo: brak odczucia w ukończonym dniu znaczy "OK".
        // Domknięcie dnia dopisuje też brakujące wpisy do historii — inaczej
        // podsumowanie odczuć w konsoli liczyłoby tylko te wciśnięte ręcznie.
        const wykonania = [...(cel.wykonania ?? [])];
        const teraz = new Date().toISOString();
        // Przy maksach nie: próba na RPE 10 nie ma „OK" ani „za łatwe",
        // a dzień 1 planu to nie są boje z tygodnia maksów.
        for (const slot of maksy ? [] : cel.plan.sloty) {
          if (slot.dzien !== dzien || !slot.cwiczenieId) continue;
          slot.tygodnie ??= {};
          slot.tygodnie[tydzien as 1] ??= {};
          slot.tygodnie[tydzien as 1]!.feedback ??= "OK";
          const juzJest = wykonania.some(
            (w) => w.positionId === slot.positionId && w.tydzien === tydzien,
          );
          if (!juzJest) {
            wykonania.push({
              positionId: slot.positionId, tydzien, data: teraz, feedback: "OK",
            });
          }
        }

        return json(res,
          naEkran(magazyn.zapisz({ ...cel, ukonczoneDni, wykonania })));
      }

      // Waga ciała. Jeden wpis na dzień — kolejny tego samego dnia nadpisuje
      // poprzedni, bo waży się rano, a nie co godzinę. Wpis idzie do klienta,
      // nie do planu: historia ma być ciągła przez kolejne cykle.
      if (akcja === "/waga" && req.method === "POST") {
        const kg = wZakresie((await cialo(req)).kg, GRANICE.waga, false);
        if (kg === null) return blad(res, "Waga musi być z zakresu 20–400 kg");
        magazyn.zapiszWage(osoba.trenerId, osoba.id, dzisiaj(), kg);
        // Przez `naEkran`, jak wszystkie zapisy: waga należy do klienta, więc
        // zapisuje się także wtedy, gdy aktywnego planu akurat nie ma.
        return json(res, naEkran(magazyn.wczytaj(zapisany.trenerId, zapisany.id, "klient")!));
      }

      if (akcja === "/serie" && req.method === "POST") {
        const cialoZadania = await cialo(req);
        const { cwiczenieId } = cialoZadania;
        // Z tej jednej pary liczb wychodzi 1RM, a z niego ciężary na sześć
        // tygodni. Powtórzeń liczy się do 15 — poza tabelą nie ma z czego.
        const ciezar = wZakresie(cialoZadania.ciezar, GRANICE.ciezar, false);
        const powtorzenia = wZakresie(cialoZadania.powtorzenia, [0, POWT_MAX]);
        /*
         * Komunikat mówi, CO zrobić, nie tylko czego nie wolno. Poprzedni
         * („Seria maksymalna: ciężar 0–1000 kg, powtórzenia 0–15") wyglądał
         * jak wypis z dokumentacji: klient czytał go w telefonie i nie wiedział,
         * że wystarczy dołożyć kilogramów, żeby zmieścić się w piętnastu.
         */
        if (powtorzenia === null) {
          return blad(res, `Serię maksymalną liczymy do ${POWT_MAX} powtórzeń — `
            + "przy większej liczbie nie ma z czego wyliczyć ciężaru. "
            + `Dołóż kilogramów tak, żeby zmieścić się w ${POWT_MAX}.`);
        }
        if (ciezar === null) {
          return blad(res, "Ciężar serii maksymalnej musi być z zakresu 0–1000 kg.");
        }
        if (cwiczenieId && !katalog.poId(String(cwiczenieId))) {
          return blad(res, "Nie ma takiego ćwiczenia w bazie");
        }
        const cel = doZapisu(cialoZadania);
        if (!cel) return blad(res, "Ten plan już nie istnieje.", 404);
        if (sprzedResetu(cialoZadania, cel)) return blad(res, ZAPIS_SPRZED_RESETU, 409);
        /*
         * 1RM z treningu (kalibracja) nie przepada pod serią maksymalną.
         *
         * Trener 02.10.2026: wpisał serię „na próbę”, wyczyścił pola — i 1RM
         * policzone z jego serii na treningu zniknęło na dobre, a z nim ciężary
         * w planie. Teraz seria maksymalna zapamiętuje kalibrację, którą
         * zastępuje (także przy kolejnej poprawce serii), a usunięcie serii
         * (oba pola puste) ją przywraca.
         */
        const dotychczasowe = cel.plan.serieMaksymalne.filter((s) => s.cwiczenieId === cwiczenieId);
        const kalibracja = dotychczasowe.find((s) => s.kalibracja);
        const doPrzywrocenia = kalibracja
          ? { ciezar: kalibracja.ciezar, powtorzenia: kalibracja.powtorzenia,
              kalibracja: kalibracja.kalibracja!,
              ...(kalibracja.wczesniej ? { wczesniej: kalibracja.wczesniej } : {}) }
          : dotychczasowe.find((s) => s.zastapionaKalibracja)?.zastapionaKalibracja;
        const serieMaksymalne = cel.plan.serieMaksymalne
          .filter((s) => s.cwiczenieId !== cwiczenieId);
        if (ciezar > 0 && powtorzenia > 0) {
          serieMaksymalne.push({ cwiczenieId, ciezar, powtorzenia,
            ...(doPrzywrocenia ? { zastapionaKalibracja: doPrzywrocenia } : {}) });
        } else if (doPrzywrocenia) {
          serieMaksymalne.push({ cwiczenieId, ...doPrzywrocenia });
        }
        cel.plan.serieMaksymalne = serieMaksymalne;
        return json(res, naEkran(magazyn.zapisz(cel)));
      }
    }

    if (sciezka.startsWith("/k/")) {
      if (plikStatyczny("/klient/index.html", res, req)) return;
    }

    // Instrukcja dla klienta (18.10.2026) — link do wysłania przed pierwszym
    // planem. Poza `/klient/`, żeby nie łapał jej service worker aplikacji:
    // film szedłby wtedy przez jego pamięć, która zakresów bajtów nie zna.
    // Polityka prywatności dla klienta (29.11.2026). Dane administratora
    // z .env na serwerze — w repozytorium (publicznym) ich nie ma.
    if (sciezka === "/prywatnosc" || sciezka === "/prywatnosc/") {
      const szablon = readFileSync(join(PUBLIC, "prywatnosc", "index.html"), "utf-8");
      const ucieczka = (t: string) => t.replace(/[&<>"]/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[z]!));
      const administrator = process.env.DANE_ADMINISTRATORA?.trim();
      const kontakt = process.env.KONTAKT_ADMINISTRATORA?.trim();
      const html = szablon
        .replace("{{ADMINISTRATOR}}", administrator ? ucieczka(administrator) : "Twój trener — osoba, od której masz link do planu")
        .replace("{{KONTAKT}}", kontakt ? ucieczka(kontakt) : "napisz do trenera tak, jak kontaktujesz się z nim na co dzień");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
      return void res.end(html);
    }

    if (sciezka === "/instrukcja" || sciezka === "/instrukcja/") {
      if (plikStatyczny("/instrukcja/index.html", res, req)) return;
    }
    // Po angielsku (27.10.2026) — dla klientów z planem po angielsku.
    if (sciezka === "/instrukcja/en" || sciezka === "/instrukcja/en/") {
      if (plikStatyczny("/instrukcja/en/index.html", res, req)) return;
    }

    // ── 1RM z serii maksymalnej (podgląd na żywo) ────────────────────
    if (sciezka === "/api/1rm") {
      const ciezar = Number(url.searchParams.get("ciezar"));
      const powt = Number(url.searchParams.get("powt"));
      return json(res, { oneRM: oblicz1RM(ciezar, powt) });
    }

    // Analiza ruchu (07.10.2026) — osobna strona konsoli, za tym samym logowaniem.
    if (sciezka === "/ruch" || sciezka === "/ruch/") {
      if (plikStatyczny("/ruch/index.html", res, req)) return;
    }

    if (plikStatyczny(sciezka, res, req)) return;
    blad(res, "Nie znaleziono", 404);
  } catch (e) {
    // Błędy asystenta są już po polsku i niosą własny kod — brak klucza to 503,
    // nie 500. Reszta idzie do logu, bo to znaczy, że coś jest zepsute tutaj.
    if (e instanceof BladZadania) {
      // Reszty za dużej treści nie czytamy — połączenie kończy się na odpowiedzi.
      if (e.kod === 413 && !res.headersSent) res.setHeader("connection", "close");
      return blad(res, e.message, e.kod);
    }
    if (e instanceof BladAI) return blad(res, e.message, Math.min(Math.max(e.kod, 400), 599));
    console.error(e);
    try {
      blad(res, e instanceof Error ? e.message : String(e), 500);
    } catch {
      // Nawet zerwana odpowiedź nie może położyć serwera — połączenie
      // zamykamy, a konsola pracuje dalej dla wszystkich pozostałych.
      res.destroy();
    }
  }
});

/**
 * Kopia raz na dobę, przy starcie i potem w tle.
 *
 * Konsola chodzi na laptopie i trzyma w sobie po sześć tygodni pracy każdego
 * klienta. Do tej pory jedyną kopią była ta zrobiona ręcznie — czyli żadna.
 * Zegar jest `unref`, więc nie trzyma procesu przy życiu przy zamykaniu okna.
 */
async function kopiaWTle(): Promise<void> {
  try {
    const plik = await kopiaJesliTrzeba();
    if (plik) console.log(`  Kopia zapasowa: ${plik}\n`);
  } catch (e) {
    // Brak kopii nie może zatrzymać konsoli — ale ma zostać powiedziany wprost.
    console.error(`  Nie udało się zrobić kopii zapasowej: ${e instanceof Error ? e.message : e}\n`);
  }
}

/**
 * Node domyślnie zamyka bezczynne połączenie po 5 sekundach. Klient, który
 * trzyma je otwarte i wraca po dłuższej przerwie — przeglądarka po treningu,
 * narzędzie po przeliczeniu arkusza — pisze wtedy do gniazda, którego już nie
 * ma, i dostaje „other side closed" zamiast odpowiedzi. Żądania POST nie są
 * powtarzane automatycznie, więc taka utrata to utrata zapisu.
 *
 * Konsola obsługuje jednego trenera i jego klientów; trzymanie połączeń
 * minutę dłużej nic tu nie kosztuje. `headersTimeout` musi być większy od
 * `keepAliveTimeout`, inaczej Node zgłasza konflikt ustawień.
 */
serwer.keepAliveTimeout = 65_000;
serwer.headersTimeout = 70_000;

/**
 * Zajęty port to najczęstsza przyczyna nieudanego startu — i dotąd kończył się
 * śladem stosu po angielsku, w oknie, które zaraz potem gasło. Bez tego
 * uchwytu Node zgłasza nieobsłużone zdarzenie `error` i wywala proces.
 */
serwer.on("error", (blad) => {
  console.error(`\n  ${powodNieuruchomienia(blad, PORT)}\n`);
  process.exit(1);
});

serwer.listen(PORT, async () => {
  const tryb = auth.trybDostepu(TRENER);
  // Pliki nagrań po usuniętych planach albo klientach (29.11.2026).
  try { odKlienta.sprzatnijNagrania(); } catch (e) { console.error("  Sprzątanie nagrań:", (e as Error).message); }
  // Nagrania po zakończeniu współpracy — przy starcie i co 12 godzin.
  const wygasle = () => {
    try {
      const ile = odKlienta.usunWygasleNagrania();
      if (ile > 0) console.log(`  Usunięto ${ile} nagrań klientów bez współpracy od ${odKlienta.NAGRANIA_PO_DNIACH} dni.`);
      const analiz = analizyBiegu.usunWygasleAnalizy();
      if (analiz > 0) console.log(`  Usunięto ${analiz} analiz biegu (${analizyBiegu.ANALIZY_PO_DNIACH} dni bez aktywności).`);
    } catch (e) { console.error("  Wygasłe nagrania:", (e as Error).message); }
  };
  wygasle();
  setInterval(wygasle, 12 * 3_600_000).unref();
  // Nagrania jeszcze niesprawdzone (także sprzed tej zmiany) — na H.264 w tle.
  if (konwersja.maFfmpeg()) {
    const ile = konwersja.sprawdzZalegle();
    if (ile) console.log(`  Sprawdzam format ${ile} nagrań (przeróbka na H.264 w tle).`);
  } else {
    console.log("  Bez ffmpeg — nagrania zostają w formacie z telefonu (HEVC z Androida może mieć w Chrome czarny obraz).");
  }
  console.log(`\n  Konsola trenera CraftMyPlan`);
  console.log(`  → http://localhost:${PORT}\n`);
  console.log(`  ${katalog.wszystkie.length} ćwiczeń w bazie · ${magazyn.lista(TRENER).length} planów`);
  // Gdzie leżą dane — bo aktualizacja z paczki znaczy nowy katalog obok
  // starego, a wtedy pierwsze pytanie brzmi „gdzie są moi klienci".
  console.log(`  Dane: ${SCIEZKA_BAZY}`);
  console.log(tryb.tryb === "hasło"
    ? "  Dostęp: hasło wymagane.\n"
    : "  Dostęp: tryb lokalny, bez hasła — ekrany trenera tylko z tego komputera.\n"
      + "  Zanim wystawisz konsolę na zewnątrz: npm run haslo\n");

  /*
   * Adres dla telefonu — wypisany od razu, bo inaczej trzeba go szukać
   * w ustawieniach systemu.
   *
   * Odtworzone na prawdziwym uruchomieniu: trener miał plan, miał link, miał
   * telefon w tej samej sieci — i utknął na tym, że nie wiedział, jaki numer
   * ma jego komputer. Przeszedł przez cztery ekrany Ustawień, żeby znaleźć
   * jedną liczbę, którą konsola zna od pierwszej sekundy.
   */
  /*
   * Pusta lista planów przy starcie to dwie zupełnie różne sytuacje: pierwsze
   * uruchomienie albo aktualizacja, w której dane zostały w poprzednim
   * katalogu. Druga zdarzyła się naprawdę — trener rozpakował nową paczkę
   * obok starej, kliknął launcher i zobaczył pustą listę klientów; baza leżała
   * całe cztery katalogi wcześniej. Konsola wie o tym wcześniej niż on
   * i nic go to nie kosztuje, żeby powiedziała to wprost.
   */
  if (magazyn.lista(TRENER).length === 0) {
    console.log("  Baza jest pusta — to pierwsze uruchomienie w tym katalogu.");
    console.log("  Jeśli masz już klientów gdzie indziej: zamknij konsolę, przenieś");
    console.log("  z tamtego katalogu cały folder konsola/dane i uruchom ponownie.\n");
  }

  const wSieci = adresyLokalnejSieci(PORT);
  if (wSieci.length > 0) {
    console.log("  Z telefonu w tej samej sieci — link klienta zaczyna się od:");
    for (const adres of wSieci) console.log(`    ${adres}`);
    console.log("  („localhost” na cudzym telefonie znaczy jego telefon.)\n");
  }

  // Ślad dla narzędzia odtwarzającego bazę: numer procesu i port. Bez niego
  // `npm run przywroc` nie ma jak stwierdzić, że konsola chodzi — i odtworzy
  // bazę pod działającym serwerem, który przy pierwszym zapisie cofnie
  // odtworzenie. Sam plik nic nie blokuje; jest tylko odpowiedzią na pytanie.
  zapiszSlad(PORT);

  await kopiaWTle();
  setInterval(kopiaWTle, 6 * 3_600_000).unref();
});

// Ślad znika razem z konsolą. Zostawiony po ubiciu i tak nie zmyli narzędzia —
// sprawdza ono, czy proces o tym numerze żyje — ale porządek na dysku jest
// tańszy niż tłumaczenie, skąd wziął się plik, którego nikt nie zakładał.
for (const sygnal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sygnal, () => {
    usunSlad();
    process.exit(0);
  });
}
process.on("exit", usunSlad);
