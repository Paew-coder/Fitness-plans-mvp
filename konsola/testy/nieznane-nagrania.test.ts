/**
 * Filmy, których nie zna baza, nie giną od razu (25.12.2026).
 *
 * Start ze starszą albo pustą bazą kasował wszystkie nagrania klientów — a kopie
 * bazy filmów nie mają. Teraz odchodzą na bok na 30 dni i wracają razem z bazą.
 */
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usunKatalog } from "./pomoc.ts";

const KATALOG = mkdtempSync(join(tmpdir(), "nieznane-nagrania-"));
process.env.BAZA_CRAFTMYPLAN = join(KATALOG, "craftmyplan.db");
process.env.NAGRANIA_CRAFTMYPLAN = join(KATALOG, "nagrania");
const { baza, zamknij } = await import("../baza/polaczenie.ts");
const odKlienta = await import("../od-klienta.ts");
const { plikiNagran } = await import("../kopia-pobrana.ts");

const DZIEN = 86_400_000;
const start = new Date("2026-06-01T10:00:00.000Z");
const po = (dni: number) => new Date(start.getTime() + dni * DZIEN);
const nagranie = (plik: string) => join(KATALOG, "nagrania", "1", plik);
const odlozone = (plik: string) => join(KATALOG, "nagrania-odlozone", "1", plik);

function dopisz(id: string): void {
  baza().prepare(`INSERT INTO nagranie (trener_id, id, plan_id, position_id, tydzien, cwiczenie_id, plik, typ, rozmiar, data)
    VALUES (1, ?, 'jan-p-1', 'p1', 1, 'EX-0010', ?, 'video/mp4', 3, ?)`).run(id, `${id}.mp4`, start.toISOString());
}

beforeEach(() => {
  const d = baza();
  const kiedy = start.toISOString();
  d.exec("DELETE FROM nagranie");
  d.prepare("INSERT OR IGNORE INTO trener (id, email, nazwa, utworzony) VALUES (1, 't@example.com', 'Trener', ?)").run(kiedy);
  d.prepare("INSERT OR IGNORE INTO klient (trener_id, id, nazwa, utworzony) VALUES (1, 'jan-p', 'Jan Przykładowy', ?)").run(kiedy);
  d.prepare(`INSERT OR IGNORE INTO plan (trener_id, id, klient_id, wersja, status, utworzony, zmieniony, plan_json)
             VALUES (1, 'jan-p-1', 'jan-p', 1, 'wysłany', ?, ?, '{}')`).run(kiedy, kiedy);
  for (const k of ["nagrania", "nagrania-odlozone"]) rmSync(join(KATALOG, k), { recursive: true, force: true });
  mkdirSync(join(KATALOG, "nagrania", "1"), { recursive: true });
  writeFileSync(nagranie("znane.mp4"), "abc");
  writeFileSync(nagranie("obce.mp4"), "xyz");
});
after(async () => { zamknij(); await usunKatalog(KATALOG); });

test("baza nie zna żadnego nagrania, a pliki są — zostają na miejscu", () => {
  assert.equal(odKlienta.sprzatnijNagrania(start), 0);
  assert.ok(existsSync(nagranie("znane.mp4")));
  assert.ok(existsSync(nagranie("obce.mp4")));
});

test("nieznany plik odchodzi na bok na 30 dni, dopiero potem znika; do kopii nie trafia", () => {
  dopisz("znane");
  assert.equal(odKlienta.sprzatnijNagrania(start), 1);
  assert.ok(existsSync(nagranie("znane.mp4")));
  assert.equal(existsSync(nagranie("obce.mp4")), false);
  assert.equal(readFileSync(odlozone("obce.mp4"), "utf-8"), "xyz");
  assert.deepEqual(plikiNagran(), [nagranie("znane.mp4")]);

  odKlienta.sprzatnijNagrania(po(29));
  assert.ok(existsSync(odlozone("obce.mp4")), "kolejny start nie liczy 30 dni od nowa ani nie kasuje za wcześnie");
  // Bez restartu serwera: ta funkcja chodzi co 12 godzin.
  odKlienta.usunWygasleNagrania(po(31));
  assert.equal(existsSync(odlozone("obce.mp4")), false);
});

test("wraca baza, która zna odłożony film — wraca i film", () => {
  dopisz("znane");
  odKlienta.sprzatnijNagrania(start);
  dopisz("obce");
  assert.equal(odKlienta.sprzatnijNagrania(po(3)), 0);
  assert.equal(readFileSync(nagranie("obce.mp4"), "utf-8"), "xyz");
  assert.equal(existsSync(odlozone("obce.mp4")), false);
});

test("niedokończone wgranie znika od razu", () => {
  dopisz("znane");
  writeFileSync(nagranie(".polowa.mp4.czesc"), "x");
  odKlienta.sprzatnijNagrania(start);
  assert.equal(existsSync(nagranie(".polowa.mp4.czesc")), false);
  assert.equal(existsSync(odlozone(".polowa.mp4.czesc")), false);
});
