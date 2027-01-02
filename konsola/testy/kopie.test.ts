/**
 * Kopie zapasowe — same, bez pamiętania o nich.
 *
 * Konsola chodzi na laptopie trenera i trzyma po sześć tygodni pracy każdego
 * klienta. Do tej pory jedyną kopią była ta zrobiona ręcznie poleceniem
 * `npm run kopia` — czyli, jak to z ręcznymi kopiami bywa, żadna. Jedno
 * kliknięcie „Usuń klienta" kasowało wszystko bezpowrotnie.
 *
 * Kopia robi się teraz raz na dobę przy starcie i **przed każdą migracją**.
 * Ten drugi moment jest ważniejszy: to jedyna chwila, w której aplikacja
 * przepisuje cudze dane.
 */
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usunKatalog } from "./pomoc.ts";

const KATALOG = mkdtempSync(join(tmpdir(), "kopie-test-"));
const KOPIE = join(KATALOG, "kopie");
process.env.BAZA_CRAFTMYPLAN = join(KATALOG, "test.db");
process.env.KOPIE_CRAFTMYPLAN = KOPIE;

const kopie = await import("../baza/kopie.ts");
const { baza, zamknij } = await import("../baza/polaczenie.ts");

const pliki = () => readdirSync(KOPIE).filter((f) => f.endsWith(".db")).sort();

before(() => {
  // Baza musi istnieć, żeby było co kopiować.
  baza().exec("SELECT 1");
});
after(async () => {
  zamknij();
  await usunKatalog(KATALOG);
});
beforeEach(() => {
  rmSync(KOPIE, { recursive: true, force: true });
  mkdirSync(KOPIE, { recursive: true });
});

describe("kopia na żądanie", () => {
  test("powstaje plik, który da się otworzyć jako baza", async () => {
    const cel = await kopie.zrobKopie();
    assert.ok(cel, "kopia nie powstała");
    const d = new DatabaseSync(cel!, { readOnly: true });
    const tabele = d.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    d.close();
    assert.ok(tabele.some((t) => t.name === "plan"), "kopia nie zawiera tabel");
  });

  test("etykieta trafia do nazwy pliku", async () => {
    await kopie.zrobKopie("przed-czyms");
    assert.ok(pliki()[0]?.includes("przed-czyms"), pliki().join(", "));
  });
});

describe("kopia dobowa", () => {
  test("pierwsze wywołanie robi kopię", async () => {
    assert.ok(await kopie.kopiaJesliTrzeba(), "nie zrobiła pierwszej kopii");
    assert.equal(pliki().length, 1);
  });

  test("drugie wywołanie tego samego dnia już nie", async () => {
    await kopie.kopiaJesliTrzeba();
    const drugie = await kopie.kopiaJesliTrzeba();
    assert.equal(drugie, null, "zrobiła drugą kopię tego samego dnia");
    assert.equal(pliki().length, 1);
  });

  test("po upływie odstępu robi kolejną", async () => {
    await kopie.kopiaJesliTrzeba();
    // Odstęp zerowy znaczy „rób zawsze" — tak samo jak doba, która minęła.
    assert.ok(await kopie.kopiaJesliTrzeba(0));
    assert.equal(pliki().length, 2);
  });
});

describe("sprzątanie", () => {
  test("codziennych zostaje tyle, ile trzymamy", async () => {
    for (let i = 0; i < kopie.ILE_TRZYMAMY + 5; i++) {
      writeFileSync(join(KOPIE, `craftmyplan-2026-01-${String(i + 1).padStart(2, "0")}T00-00-00.db`), "x");
    }
    kopie.posprzataj();
    assert.equal(pliki().length, kopie.ILE_TRZYMAMY);
  });

  test("kopie sprzed migracji liczą się osobno i nie giną pod codziennymi", async () => {
    // Po nieudanej aktualizacji sięga się właśnie po tę jedną — a wtedy zwykle
    // minęło już trochę czasu i codzienne dawno by ją wypchnęły.
    writeFileSync(join(KOPIE, "craftmyplan-przed-migracja-v2-2026-01-01T00-00-00.db"), "x");
    for (let i = 0; i < kopie.ILE_TRZYMAMY + 5; i++) {
      writeFileSync(join(KOPIE, `craftmyplan-2026-02-${String(i + 1).padStart(2, "0")}T00-00-00.db`), "x");
    }
    kopie.posprzataj();
    assert.ok(pliki().some((f) => f.includes("przed-migracja")),
      "kopia sprzed migracji zniknęła pod codziennymi");
  });

  test("kopie sprzed aktualizacji serwera nie wypychają codziennych (17.10.2026)", async () => {
    // Serwer sprawdza nową wersję co minutę; aktualizacji bywa kilka dziennie.
    for (const f of pliki()) rmSync(join(KOPIE, f));
    for (let i = 0; i < 5; i++) {
      writeFileSync(join(KOPIE, `craftmyplan-2026-03-${String(i + 1).padStart(2, "0")}T00-00-00.db`), "x");
    }
    for (let i = 0; i < kopie.ILE_TRZYMAMY + 10; i++) {
      writeFileSync(join(KOPIE, `craftmyplan-przed-aktualizacja-2026-04-${String(i + 1).padStart(2, "0")}T00-00-00.db`), "x");
    }
    kopie.posprzataj();
    assert.equal(pliki().filter((f) => !f.includes("przed-aktualizacja")).length, 5, "codzienne zostają");
    assert.equal(pliki().filter((f) => f.includes("przed-aktualizacja")).length, kopie.ILE_TRZYMAMY);
  });

  /** Kopia o podanym wieku — data w nazwie i data pliku. */
  const zWiekiem = (etykieta: string, dni: number) => {
    const kiedy = new Date(Date.now() - dni * 86_400_000);
    const plik = join(KOPIE, `craftmyplan-${etykieta}${kiedy.toISOString().replace(/[:.]/g, "-").slice(0, 23)}.db`);
    writeFileSync(plik, "x");
    utimesSync(plik, kiedy, kiedy);
  };

  test("starsze niż 90 dni znikają, ale pięć najnowszych z każdego rodzaju zostaje (25.12.2026)", () => {
    // Kopie sprzed migracji: `v10` jest nowsza niż `v9`, choć po nazwie stoi wcześniej.
    for (let i = 0; i < 12; i++) zWiekiem(`przed-migracja-v${12 - i}-`, 100 + i * 30);
    for (let i = 0; i < 8; i++) zWiekiem("przed-aktualizacja-", 85 + i);
    for (let i = 0; i < 30; i++) zWiekiem("", i);
    for (let i = 0; i < 3; i++) zWiekiem("przed-odtworzeniem-", 200 + i);
    kopie.posprzataj();
    const zostalo = pliki();
    const migracje = zostalo.filter((f) => f.includes("przed-migracja")).map((f) => /v(\d+)/.exec(f)![1]);
    assert.deepEqual(migracje.sort(), ["10", "11", "12", "8", "9"]);
    assert.equal(zostalo.filter((f) => f.includes("przed-aktualizacja")).length, 5);
    assert.equal(zostalo.filter((f) => f.includes("przed-odtworzeniem")).length, 3);
    assert.equal(zostalo.filter((f) => /craftmyplan-\d/.test(f)).length, 30, "codziennych tyle, co dotąd");
  });

  test("konsola wyłączona pół roku: ostatnie kopie są stare, ale zostają", () => {
    for (let i = 0; i < 10; i++) zWiekiem("", 180 + i);
    kopie.posprzataj();
    assert.equal(pliki().length, 5);
  });
});
