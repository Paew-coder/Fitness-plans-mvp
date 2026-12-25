/**
 * Kopia poza serwerem — „Pobierz kopię” w konsoli (24.12.2026).
 *
 * Trener, po awarii z wygasłym abonamentem serwera: „przygotuj kopię bazy poza
 * serwerem”. Automatyczne kopie (`baza/kopie.ts`) leżą na tym samym serwerze co
 * baza — gdy serwer zniknie, znikają razem z nim. Ta kopia ląduje na komputerze
 * trenera: jednym kliknięciem, bez kont w chmurze, kluczy i haseł do wpisania.
 *
 * Dwa pliki, bo różnią się wagą o rzędy wielkości:
 *  - baza (`.db`) — plany, klienci, treningi, oceny, notatki: setki kilobajtów,
 *    robiona `backup()` z `node:sqlite`, więc spójna także w trakcie pracy;
 *  - nagrania (`.tar`) — filmy klientów, odpowiedzi trenera, analizy biegu:
 *    mogą ważyć gigabajty, więc strumieniem, plik po pliku.
 *
 * Kiedy trener ostatnio pobrał kopię, zapisuje się obok bazy
 * (`kopia-pobrana.json`) — osobno dla bazy i dla nagrań, i o każdej z nich
 * konsola przypomina osobno po tygodniu (25.12.2026). Data zapisuje się dopiero,
 * gdy cały plik wyszedł z serwera; przerwane pobieranie to nie kopia.
 */
import { backup, DatabaseSync } from "node:sqlite";
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { pipeline } from "node:stream/promises";

import { SCIEZKA_BAZY } from "./baza/sciezka.ts";
import { katalogNagran } from "./od-klienta.ts";

/** Po ilu dniach bez pobranej kopii konsola przypomina. */
export const PRZYPOMNIJ_PO_DNIACH = 7;

const plikStanu = () => join(dirname(SCIEZKA_BAZY), "kopia-pobrana.json");

type Stan = { baza?: string; nagrania?: string };

function wczytajStan(): Stan {
  // Data nie do odczytania znaczy „nie pobrano”: lepiej przypomnieć za wcześnie niż wcale.
  const data = (x: unknown) => (typeof x === "string" && !Number.isNaN(Date.parse(x)) ? x : undefined);
  try {
    const s = JSON.parse(readFileSync(plikStanu(), "utf-8")) as Stan;
    return { baza: data(s.baza), nagrania: data(s.nagrania) };
  } catch { return {}; }
}

export function zapiszPobranie(rodzaj: "baza" | "nagrania", kiedy = new Date()): void {
  const stan = { ...wczytajStan(), [rodzaj]: kiedy.toISOString() };
  try { writeFileSync(plikStanu(), JSON.stringify(stan, null, 2)); } catch { /* brak zapisu nie psuje pobrania */ }
}

/** Wszystkie pliki nagrań (ścieżki bezwzględne), po kolei. */
export function plikiNagran(katalog = katalogNagran()): string[] {
  if (!existsSync(katalog)) return [];
  const wynik: string[] = [];
  const zejdz = (k: string) => {
    for (const w of readdirSync(k, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(k, w.name);
      if (w.isDirectory()) zejdz(p);
      // `.czesc` — nagranie, które dopiero się wgrywa albo przerabia (`od-klienta.ts`).
      else if (w.isFile() && !w.name.endsWith(".czesc")) wynik.push(p);
    }
  };
  zejdz(katalog);
  return wynik;
}

/**
 * Do paska w konsoli: kiedy ostatnio, ile waży, czy czas przypomnieć. Baza
 * i nagrania osobno: świeża baza nie ucisza przypomnienia o nagraniach.
 * O nagraniach przypominamy tylko wtedy, gdy jakieś są.
 */
export function stanKopii(teraz = new Date()) {
  const stan = wczytajStan();
  const pliki = plikiNagran();
  const dni = (iso?: string) => (iso ? Math.floor((teraz.getTime() - new Date(iso).getTime()) / 86_400_000) : null);
  const dniBazy = dni(stan.baza);
  const dniNagran = dni(stan.nagrania);
  const minelo = (ile: number | null) => ile === null || ile >= PRZYPOMNIJ_PO_DNIACH;
  const przypomnijBaza = minelo(dniBazy);
  const przypomnijNagrania = pliki.length > 0 && minelo(dniNagran);
  return {
    baza: stan.baza ?? null,
    nagrania: stan.nagrania ?? null,
    dniOdBazy: dniBazy,
    dniOdNagran: dniNagran,
    przypomnijBaza,
    przypomnijNagrania,
    przypomnij: przypomnijBaza || przypomnijNagrania,
    rozmiarBazy: existsSync(SCIEZKA_BAZY) ? statSync(SCIEZKA_BAZY).size : 0,
    rozmiarNagran: pliki.reduce((a, p) => a + statSync(p).size, 0),
    plikowNagran: pliki.length,
    przypomnijPoDniach: PRZYPOMNIJ_PO_DNIACH,
  };
}

/**
 * Świeża, spójna kopia bazy w katalogu tymczasowym. Wywołujący wysyła plik
 * i woła `sprzatnij()`.
 *
 * Z kopii (nigdy z działającej bazy) znikają sesje logowania: są ważne 30 dni,
 * więc kto dostałby plik, wszedłby do konsoli bez hasła. Samo `DELETE` zostawia
 * wiersze w wolnych stronach pliku — `VACUUM` pisze plik od nowa, bez nich
 * (także bez sesji skasowanych wcześniej). Tryb DELETE zamiast WAL, żeby
 * wszystko było w tym jednym pliku.
 */
export async function kopiaBazyDoPobrania(): Promise<{ plik: string; sprzatnij: () => void }> {
  const katalog = mkdtempSync(join(tmpdir(), "craftmyplan-kopia-"));
  const plik = join(katalog, "craftmyplan.db");
  const sprzatnij = () => rmSync(katalog, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  try {
    const zrodlo = new DatabaseSync(SCIEZKA_BAZY, { readOnly: true });
    try { await backup(zrodlo, plik); } finally { zrodlo.close(); }
    const kopia = new DatabaseSync(plik);
    try { kopia.exec("PRAGMA journal_mode = DELETE; DELETE FROM sesja; VACUUM;"); } finally { kopia.close(); }
  } catch (e) {
    sprzatnij();
    throw e;
  }
  return { plik, sprzatnij };
}

/**
 * Wysłanie pliku do końca albo wcale. `pipeline` kończy się także wtedy, gdy
 * przeglądarka zerwie pobieranie, i zamyka wtedy czytany plik — samo czekanie
 * na `drain` wisiało w nieskończoność z otwartym nagraniem. Datę pobrania
 * zapisujemy tylko po wysłaniu ostatniego bajtu. Zwraca, czy poszło całe.
 */
async function wyslij(res: ServerResponse, zrodlo: AsyncIterable<Buffer>, rodzaj: "baza" | "nagrania"): Promise<boolean> {
  try {
    await pipeline(zrodlo, res);
  } catch (e) {
    // Zerwane połączenie to zwykła rzecz; reszta (np. błąd dysku) — do dziennika.
    const kod = (e as { code?: string }).code ?? "";
    if (!["ERR_STREAM_PREMATURE_CLOSE", "ECONNRESET", "EPIPE"].includes(kod)) {
      console.error(`  Pobieranie kopii (${rodzaj}) przerwane: ${e instanceof Error ? e.message : e}`);
    }
    res.destroy();
    return false;
  }
  zapiszPobranie(rodzaj);
  return true;
}

const naglowkiPliku = (typ: string, rozmiar: number, nazwaPliku: string) => ({
  "content-type": typ,
  "content-length": String(rozmiar),
  "content-disposition": `attachment; filename="${nazwaPliku}"`,
  "cache-control": "no-store",
});

/** Kopia bazy do odpowiedzi; plik tymczasowy znika także po przerwanym pobieraniu. */
export async function wyslijBaze(res: ServerResponse, nazwaPliku: string): Promise<boolean> {
  const { plik, sprzatnij } = await kopiaBazyDoPobrania();
  try {
    res.writeHead(200, naglowkiPliku("application/vnd.sqlite3", statSync(plik).size, nazwaPliku));
    return await wyslij(res, createReadStream(plik), "baza");
  } finally {
    sprzatnij();
  }
}

// ── tar ──────────────────────────────────────────────────────────────
// Ten sam format, który czyta `paczka-tar.ts` (ustar). Na tyle prosty, że
// mieści się poniżej — bez zewnętrznych bibliotek, jak cały projekt.

const BLOK = 512;

function pole(b: Buffer, od: number, dlugosc: number, tekst: string) {
  b.write(tekst.slice(0, dlugosc), od, dlugosc, "utf-8");
}
const osemkowo = (n: number, cyfr: number) => n.toString(8).padStart(cyfr, "0");

/** Nagłówek ustar zwykłego pliku. Długie ścieżki dzielone na prefix (155) i nazwę (100). */
export function naglowekTar(nazwa: string, rozmiar: number, mtime: Date): Buffer {
  const b = Buffer.alloc(BLOK, 0);
  let prefix = "";
  let krotka = nazwa;
  if (Buffer.byteLength(nazwa) > 100) {
    const i = nazwa.lastIndexOf("/", 155);
    if (i <= 0 || Buffer.byteLength(nazwa.slice(i + 1)) > 100) throw new Error(`Za długa nazwa w paczce: ${nazwa}`);
    prefix = nazwa.slice(0, i);
    krotka = nazwa.slice(i + 1);
  }
  pole(b, 0, 100, krotka);
  pole(b, 100, 8, "0000644\0");
  pole(b, 108, 8, "0000000\0");
  pole(b, 116, 8, "0000000\0");
  pole(b, 124, 12, `${osemkowo(rozmiar, 11)}\0`);
  pole(b, 136, 12, `${osemkowo(Math.floor(mtime.getTime() / 1000), 11)}\0`);
  pole(b, 148, 8, "        ");
  pole(b, 156, 1, "0");
  pole(b, 257, 6, "ustar\0");
  pole(b, 263, 2, "00");
  pole(b, 345, 155, prefix);
  let suma = 0;
  for (const x of b) suma += x;
  pole(b, 148, 8, `${osemkowo(suma, 6)}\0 `);
  return b;
}

/** Rozmiar paczki z góry — do `content-length` (pasek postępu w przeglądarce). */
export function rozmiarTar(rozmiary: readonly number[]): number {
  return rozmiary.reduce((a, r) => a + BLOK + Math.ceil(r / BLOK) * BLOK, 0) + 2 * BLOK;
}

type PlikPaczki = { p: string; rozmiar: number; mtime: Date; nazwa: string };

/** Kolejne kawałki paczki. Rozmiary są z chwili startu — patrz niżej. */
async function* kawalkiTar(pliki: PlikPaczki[]): AsyncGenerator<Buffer> {
  for (const f of pliki) {
    yield naglowekTar(f.nazwa, f.rozmiar, f.mtime);
    let wyslane = 0;
    if (f.rozmiar > 0) {
      try {
        for await (const k of createReadStream(f.p, { start: 0, end: f.rozmiar - 1 })) {
          yield k as Buffer;
          wyslane += (k as Buffer).length;
        }
      } catch (e) {
        if ((e as { code?: string }).code !== "ENOENT") throw e;   // usunięty w trakcie — dopełnimy
      }
    }
    let zera = (f.rozmiar - wyslane) + ((BLOK - (f.rozmiar % BLOK)) % BLOK);
    for (; zera > 0; zera -= 65_536) yield Buffer.alloc(Math.min(zera, 65_536), 0);
  }
  yield Buffer.alloc(2 * BLOK, 0);
}

/**
 * Paczka `.tar` z nagraniami, strumieniem do odpowiedzi. Rozmiary — z chwili
 * startu; plik, który w trakcie zniknął albo się skrócił, dopełniamy zerami,
 * żeby paczka dała się rozpakować (i zgadzała się z `content-length`).
 */
export async function wyslijNagraniaTar(res: ServerResponse, nazwaPliku: string): Promise<boolean> {
  const katalog = katalogNagran();
  const pliki = plikiNagran(katalog).map((p) => {
    const s = statSync(p);
    return { p, rozmiar: s.size, mtime: s.mtime, nazwa: `nagrania/${relative(katalog, p).split(sep).join("/")}` };
  });
  res.writeHead(200, naglowkiPliku("application/x-tar", rozmiarTar(pliki.map((x) => x.rozmiar)), nazwaPliku));
  return wyslij(res, kawalkiTar(pliki), "nagrania");
}
