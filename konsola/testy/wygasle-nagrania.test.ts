/**
 * Automatyczne usuwanie nagrań po zakończeniu współpracy (29.11.2026).
 * Koniec współpracy = brak wysłanego planu i 90 dni bez aktywności klienta.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usunKatalog } from "./pomoc.ts";

const KATALOG = mkdtempSync(join(tmpdir(), "wygasle-nagrania-"));
process.env.BAZA_CRAFTMYPLAN = join(KATALOG, "craftmyplan.db");
process.env.NAGRANIA_CRAFTMYPLAN = join(KATALOG, "nagrania");
const { baza, zamknij } = await import("../baza/polaczenie.ts");
const odKlienta = await import("../od-klienta.ts");

const DZIEN = 86_400_000;
const start = new Date("2026-06-01T10:00:00.000Z");
const plik = join(KATALOG, "nagrania", "1", "a.mp4");
const odpowiedz = join(KATALOG, "nagrania", "1", "o-b.jpg");

before(() => {
  const d = baza();
  d.prepare("INSERT OR IGNORE INTO trener (id, email, nazwa, utworzony) VALUES (1, 't@example.com', 'Trener', ?)").run(start.toISOString());
  d.prepare("INSERT INTO klient (trener_id, id, nazwa, utworzony) VALUES (1, 'jan-p', 'Jan Przykładowy', ?)").run(start.toISOString());
  d.prepare(`INSERT INTO plan (trener_id, id, klient_id, wersja, status, utworzony, zmieniony, plan_json)
             VALUES (1, 'jan-p-1', 'jan-p', 1, 'wysłany', ?, ?, '{}')`).run(start.toISOString(), start.toISOString());
  d.prepare(`INSERT INTO nagranie (trener_id, id, plan_id, position_id, tydzien, cwiczenie_id, plik, typ, rozmiar, data)
             VALUES (1, 'a', 'jan-p-1', 'p1', 1, 'EX-0010', 'a.mp4', 'video/mp4', 3, ?)`).run(start.toISOString());
  d.prepare(`INSERT INTO odpowiedz_nagrania (trener_id, id, nagranie_id, plik, typ, rozmiar, data)
             VALUES (1, 'b', 'a', 'o-b.jpg', 'image/jpeg', 3, ?)`).run(start.toISOString());
  mkdirSync(join(KATALOG, "nagrania", "1"), { recursive: true });
  writeFileSync(plik, "abc");
  writeFileSync(odpowiedz, "abc");
});
after(async () => { zamknij(); await usunKatalog(KATALOG); });

test("wysłany plan chroni nagrania nawet po roku ciszy", () => {
  assert.equal(odKlienta.usunWygasleNagrania(new Date(start.getTime() + 365 * DZIEN), 90), 0);
  assert.ok(existsSync(plik));
});

test("po zakończeniu cyklu: przed 90 dniami zostają, po 90 dniach bez aktywności — znikają z bazy i z dysku", () => {
  baza().prepare("UPDATE plan SET status = 'zakończony', zmieniony = ? WHERE id = 'jan-p-1'").run(start.toISOString());
  assert.equal(odKlienta.usunWygasleNagrania(new Date(start.getTime() + 89 * DZIEN), 90), 0);
  assert.ok(existsSync(plik));
  assert.equal(odKlienta.usunWygasleNagrania(new Date(start.getTime() + 91 * DZIEN), 90), 1);
  assert.equal(existsSync(plik), false);
  assert.equal(existsSync(odpowiedz), false, "zdjęcie od trenera też");
  assert.equal(odKlienta.nagraniaPlanu(1, "jan-p-1").length, 0);
});
