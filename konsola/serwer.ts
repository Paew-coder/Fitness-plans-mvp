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
import { pipeline } from "node:stream";
import { readFileSync, existsSync, statSync, createReadStream } from "node:fs";
import { basename } from "node:path";

// Ta sama reguła na serwerze i w telefonie — jeden plik.
// @ts-ignore — moduł przeglądarki, zwykły JavaScript
import { scalSerie } from "./public/klient/zapis.js";
import {
  przeliczPlan, tydzienWyliczony, tygodniePlanu, TYDZIEN_MAKSOW, type SlotPlanu,
} from "../silnik/src/plan.ts";
import {
  liczbaTygodni, numerRoboczy, tygodnieRobocze, TYGODNI_MAX, TYGODNI_MIN,
} from "../silnik/src/tygodnie.ts";
import { sprawdzPlan } from "../silnik/src/walidacja.ts";
import { kopiaJesliTrzeba } from "./baza/kopie.ts";
import { SCIEZKA_BAZY } from "./baza/sciezka.ts";
import { powodNieuruchomienia, usunSlad, zapiszSlad } from "./baza/slad-pracy.ts";
import { powodNieotwarciaBazy } from "./baza/blad-bazy.ts";
import { BladArkusza, wczytajPlanZArkusza, type WynikWczytania } from "./wczytaj-arkusz.ts";
import { bladKsztaltuPlanu, bladKsztaltuPropozycji, bladDatyStartu }
  from "./ksztalt-planu.ts";
import { sprawdzModuly } from "./ksztalt-modulow.ts";
import { dzisiaj } from "./czas.ts";
import { adresyLokalnejSieci } from "./adresy.ts";
import { wersjaNarzedzia } from "./wersja-narzedzia.ts";
import { katalog } from "../silnik/src/katalog.ts";
import { ciezarPlanuTreningu, kierunekZmiany1RM, skalibruj, sygnalZSerii } from "./kalibracja.ts";
import { noweSerieMaksymalne, oneRMNaZmiane, podglad1RM } from "./zmiana-1rm.ts";
import { zarejestrujWlasne } from "./cwiczenia-wlasne.ts";
import { zarejestrujPoprawki } from "./poprawki-cwiczen.ts";
import { zastosujSzablon } from "../silnik/src/szablony-planow.ts";
import { dobierzCwiczenia } from "../silnik/src/dobor-cwiczen.ts";
import { SZABLONY_BASE44 } from "../silnik/src/dane/szablony.ts";
import { najciezsza, seriaRobocza, serieWpisu, sprawdzSerie } from "./serie-wykonane.ts";
import { oblicz1RM, POWT_MAX } from "../silnik/src/rpe.ts";
import { historiaCwiczenia } from "./profil-klienta.ts";
import * as odKlienta from "./od-klienta.ts";
import * as powiadomienia from "./powiadomienia.ts";
import * as konwersja from "./konwersja-nagran.ts";
import * as analizyBiegu from "./analizy-biegu.ts";
import { historiaKlienta } from "../silnik/src/historia-klienta.ts";
import { powtorzeniaOdT1, skopiujTydzien, zastosujProgresje } from "../silnik/src/progresja.ts";
import * as magazyn from "./magazyn.ts";
import { trenerDomyslny } from "./baza/polaczenie.ts";
import * as auth from "./uwierzytelnianie.ts";
import { BladEksportu, eksportujDoArkusza, naglowekZalacznika } from "./eksport-xlsx.ts";
import { BladAI, stan as stanAI } from "./ai/klient.ts";
import {
  iluNadpisze, przeliczPropozycje, zaproponujSzkielet, zastosujPropozycje,
  type Propozycja, type WejscieSzkieletu,
} from "./ai/szkielet.ts";
import { odczytajAnalize } from "./ai/analiza.ts";
import { KOMUNIKAT_ZDROWOTNY } from "./ai/sygnaly.ts";
import { sprawdzTlumaczenia, tekstyTrenera, zaproponujTlumaczenia } from "./plan-po-angielsku.ts";
import { tekst, nazwaKlienta, GRANICE, ODCZUCIA, wZakresie, liczbaZadania } from "./serwer/wartosci.ts";
import { plikStatyczny } from "./serwer/pliki.ts";
import { DALEJ, type Zadanie } from "./serwer/zadanie.ts";
import { trasyStron } from "./serwer/trasy-stron.ts";
import { trasyKopii } from "./serwer/trasy-kopii.ts";
import { trasyCwiczen } from "./serwer/trasy-cwiczen.ts";
import { trasyNagran } from "./serwer/trasy-nagran.ts";
import { trasyBiegu } from "./serwer/trasy-biegu.ts";
import { realizacja, cyklWCzasie, nazwaPlanu } from "./serwer/realizacja.ts";
import { bezArkuszaPowod, porownanieZPoprzednim, obrazPlanu, jezykPlanu } from "./serwer/obraz-planu.ts";
import { widokKlienta, jezykKlienta } from "./serwer/widok-klienta.ts";
import { kartotekaKlienta, pozycjaListyKlientow } from "./serwer/kartoteka.ts";
import { skrzynka, wymagajaUwagi } from "./serwer/uwaga.ts";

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
    if (auth.zLokalnejMaszyny(req.socket.remoteAddress)) return { trenerId: tryb.trenerId };
    return {
      kod: 403,
      odmowa: "Ta konsola nie ma ustawionego hasła, więc działa tylko lokalnie. "
        + "Ustaw hasło komendą `npm run haslo`, zanim wystawisz ją na zewnątrz.",
    };
  }
  return { kod: 401, odmowa: "Zaloguj się." };
}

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
  res.writeHead(kod, { "content-type": "application/json; charset=utf-8" });
  res.end(tresc);
}

function blad(res: ServerResponse, wiadomosc: string, kod = 400): void {
  json(res, { blad: wiadomosc }, kod);
}

async function bajty(req: IncomingMessage): Promise<Buffer> {
  const kawalki: Buffer[] = [];
  for await (const k of req) kawalki.push(k as Buffer);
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
  readonly kod = 400;
}

/**
 * Odczytane ciała żądań. Strumienia nie da się przeczytać dwa razy, a od
 * kiedy trasa klienta zagląda do `planId` **przed** wybraniem obsługi,
 * to samo ciało czyta się w dwóch miejscach. Bez tej pamięci drugi odczyt
 * dostawał pustkę — czyli zapis szedł do bazy bez połowy danych.
 */
const odczytaneCiala = new WeakMap<IncomingMessage, any>();

async function cialo(req: IncomingMessage): Promise<any> {
  if (odczytaneCiala.has(req)) return odczytaneCiala.get(req);
  const dane = await bajty(req);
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

/** Nazwa planu z konsoli: tekst do 60 znaków, pusta = bez nazwy. */
const NAZWA_PLANU_MAKS = 60;

const ZAPIS_SPRZED_RESETU = "Trener zresetował plan — ten zapis jest sprzed resetu, więc go pominąłem.";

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
function nieudaneLogowanie(adres: string, teraz = Date.now()): void {
  const p = PROBY_LOGOWANIA.get(adres);
  if (!p || teraz - p.od > OKNO_PROB_MS) PROBY_LOGOWANIA.set(adres, { ile: 1, od: teraz });
  else p.ile++;
  // Pamięć nie rośnie bez końca przy próbach z wielu adresów.
  if (PROBY_LOGOWANIA.size > 10_000) PROBY_LOGOWANIA.clear();
}
function udaneLogowanie(adres: string): void { PROBY_LOGOWANIA.delete(adres); }

const serwer = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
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
      const blokada = blokadaLogowania(adres);
      if (blokada) return blad(res, `Za dużo nieudanych prób logowania. Spróbuj ponownie za ${blokada} min.`, 429);
      const { email, haslo } = await cialo(req);
      const trener = auth.trenerPoEmailu(String(email ?? ""));

      // Ten sam komunikat przy złym mailu i przy złym haśle — inaczej dałoby
      // się sprawdzać, które konta istnieją.
      if (!trener?.hashHasla || !auth.pasuje(String(haslo ?? ""), trener.hashHasla)) {
        nieudaneLogowanie(adres);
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
    const z: Zadanie = { req, res, url, sciezka, trenerId, json, blad, cialo, wyslijNagranie };

    if (await trasyKopii(z) !== DALEJ) return;
    if (await trasyCwiczen(z) !== DALEJ) return;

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

    if (await trasyBiegu(z) !== DALEJ) return;
    if (await trasyNagran(z) !== DALEJ) return;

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

      const zawartosc = await bajty(req);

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
      const naEkran = (zapisanyWynik: magazyn.ZapisanyPlan) =>
        aktywny
          ? widokKlienta(zapisanyWynik.id === aktywny.id ? zapisanyWynik : aktywny)
          : { klient: osoba.nazwa, czekaNaPlan: true, ...jezykKlienta(osoba) };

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
          const bylo = Array.isArray(cialoZadania.bylo) ? sprawdzSerie(cialoZadania.bylo, GRANICE) : null;
          if (bylo && !("blad" in bylo)) sprawdzone.serie = scalSerie(bylo.serie, sprawdzone.serie, serieWpisu(wpis) ?? []);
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

    if (await trasyStron(z) !== DALEJ) return;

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
    if (e instanceof BladZadania) return blad(res, e.message, e.kod);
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
