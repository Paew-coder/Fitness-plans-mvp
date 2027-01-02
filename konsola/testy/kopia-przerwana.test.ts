/**
 * Kopia pobrana na komputer (25.12.2026): osobne przypomnienia o bazie
 * i nagraniach, przerwane pobieranie, brak sesji logowania w pliku.
 *
 * Serwer jest tu w tym samym procesie co test, żeby było widać, czy wysyłanie
 * po zerwanym połączeniu naprawdę się kończy — wcześniej wisiało bez końca.
 */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer, get, type Server, type ServerResponse } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const KATALOG = mkdtempSync(join(tmpdir(), "kopia-przerwana-test-"));
const NAGRANIA = join(KATALOG, "nagrania");
const TYMCZASOWE = join(KATALOG, "tmp");
const STAN = join(KATALOG, "kopia-pobrana.json");
mkdirSync(join(NAGRANIA, "1"), { recursive: true });
mkdirSync(TYMCZASOWE);
process.env.BAZA_CRAFTMYPLAN = join(KATALOG, "craftmyplan.db");
process.env.KOPIE_CRAFTMYPLAN = join(KATALOG, "kopie");
process.env.NAGRANIA_CRAFTMYPLAN = NAGRANIA;
// Katalog tymczasowy tylko dla tego testu — widać, czy po kopii coś zostaje.
for (const k of ["TMPDIR", "TEMP", "TMP"]) process.env[k] = TYMCZASOWE;

const k = await import("../kopia-pobrana.ts");
const { baza, trenerDomyslny, zamknij } = await import("../baza/polaczenie.ts");
const auth = await import("../uwierzytelnianie.ts");

const DUZO = 40 * 1024 * 1024;   // więcej, niż mieści się w buforach połączenia
const FILM = join(NAGRANIA, "1", "przysiad.mp4");
let serwer: Server;
let adres = "";
let wysylka: Promise<boolean>;

before(async () => {
  baza();
  serwer = createServer((req, res: ServerResponse) => {
    wysylka = req.url === "/baza" ? k.wyslijBaze(res, "b.db") : k.wyslijNagraniaTar(res, "n.tar");
    wysylka.catch(() => res.destroy());
  });
  // Zapisy do bazy zatrzymują ten proces na kilka sekund (wolny dysk na
  // Windowsie). Przy domyślnych 5 s serwer zdążyłby zamknąć połączenie, którego
  // `fetch` właśnie chce użyć drugi raz.
  serwer.keepAliveTimeout = 120_000;
  await new Promise<void>((g) => serwer.listen(0, "127.0.0.1", g));
  adres = `http://127.0.0.1:${(serwer.address() as AddressInfo).port}`;
});
after(async () => {
  serwer.closeAllConnections();
  await new Promise((g) => serwer.close(g));
  zamknij();
  rmSync(KATALOG, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
beforeEach(() => rmSync(STAN, { force: true }));

/** Zaczyna pobieranie i zrywa połączenie po pierwszym kawałku; oddaje wynik wysyłki. */
async function przerwij(sciezka: string): Promise<boolean | "wisi"> {
  await new Promise<void>((g, blad) => {
    const zadanie = get(adres + sciezka, (odp) => {
      odp.once("data", () => { odp.destroy(); g(); });
      odp.on("error", () => { /* sami zerwaliśmy */ });
    });
    zadanie.on("error", blad);
  });
  let zegar: NodeJS.Timeout;
  const limit = new Promise<"wisi">((g) => { zegar = setTimeout(() => g("wisi"), 10_000); });
  return Promise.race([wysylka, limit]).finally(() => clearTimeout(zegar));
}

test("przypomnienia o bazie i nagraniach są niezależne", () => {
  const teraz = new Date("2026-12-25T12:00:00Z");
  const dniTemu = (n: number) => new Date(teraz.getTime() - n * 86_400_000).toISOString();
  const stan = (zapisane: unknown) => {
    writeFileSync(STAN, typeof zapisane === "string" ? zapisane : JSON.stringify(zapisane));
    const s = k.stanKopii(teraz);
    return [s.przypomnijBaza, s.przypomnijNagrania, s.przypomnij];
  };
  // Bez nagrań na dysku nie ma o czym przypominać.
  assert.deepEqual(stan({ baza: dniTemu(1) }), [false, false, false]);

  writeFileSync(FILM, "film");
  assert.deepEqual(stan({ baza: dniTemu(1), nagrania: dniTemu(8) }), [false, true, true]);
  assert.deepEqual(stan({ baza: dniTemu(8), nagrania: dniTemu(1) }), [true, false, true]);
  assert.deepEqual(stan({ baza: dniTemu(6), nagrania: dniTemu(6) }), [false, false, false]);
  // Zapisane przed tą zmianą (sama baza) i plik nie do odczytania.
  assert.deepEqual(stan({ baza: dniTemu(1) }), [false, true, true]);
  assert.deepEqual(stan({ baza: "kiedyś", nagrania: 5 }), [true, true, true]);
  for (const zepsuty of ["null", "{ucięte", ""]) assert.deepEqual(stan(zepsuty), [true, true, true]);

  const s = (writeFileSync(STAN, JSON.stringify({ baza: dniTemu(1), nagrania: dniTemu(9) })), k.stanKopii(teraz));
  assert.deepEqual([s.baza, s.dniOdBazy, s.nagrania, s.dniOdNagran], [dniTemu(1), 1, dniTemu(9), 9]);
});

test("przerwane nagrania: wysyłanie się kończy, plik jest zamknięty, kopia się nie liczy", async () => {
  writeFileSync(FILM, Buffer.alloc(DUZO, 7));
  assert.equal(await przerwij("/nagrania"), false);
  assert.equal(existsSync(STAN), false);
  if (process.platform === "linux") {
    await new Promise((g) => setTimeout(g, 100));
    const otwarte = readdirSync("/proc/self/fd").map((f) => { try { return readlinkSync(`/proc/self/fd/${f}`); } catch { return ""; } });
    assert.ok(!otwarte.includes(FILM), "nagranie zostało otwarte");
  }

  // Nagranie w trakcie wgrywania nie jest jeszcze nagraniem — do paczki nie idzie.
  writeFileSync(join(NAGRANIA, "1", ".nowe.mp4.czesc"), "pół filmu");
  const cala = Buffer.from(await (await fetch(`${adres}/nagrania`)).arrayBuffer());
  assert.equal(await wysylka, true);
  assert.equal(cala.length, k.rozmiarTar([DUZO]));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(STAN, "utf-8"))), ["nagrania"]);
});

test("przerwana baza: plik tymczasowy znika, kopia się nie liczy", async () => {
  baza().exec(`CREATE TABLE balast (b BLOB); INSERT INTO balast VALUES (zeroblob(${DUZO}))`);
  try {
    assert.equal(await przerwij("/baza"), false);
  } finally {
    baza().exec("DROP TABLE balast; VACUUM");
  }
  assert.equal(existsSync(STAN), false);
  assert.deepEqual(readdirSync(TYMCZASOWE), []);
});

test("pobrana baza nie ma sesji logowania — także w wolnych stronach; działająca baza ma je dalej", async () => {
  const wazna = auth.zaloguj(trenerDomyslny());
  // Kasowane sesje zostają w wolnych stronach działającej bazy.
  const stare = Array.from({ length: 200 }, () => auth.zaloguj(trenerDomyslny()));
  for (const t of stare) auth.wyloguj(t);

  const dane = Buffer.from(await (await fetch(`${adres}/baza`)).arrayBuffer());
  assert.equal(await wysylka, true);
  for (const t of [wazna, ...stare]) assert.ok(!dane.includes(t), "token sesji czytelny w pobranym pliku");

  const plik = join(KATALOG, "pobrana.db");
  writeFileSync(plik, dane);
  const d = new DatabaseSync(plik);
  assert.equal((d.prepare("SELECT COUNT(*) AS n FROM sesja").get() as { n: number }).n, 0);
  assert.equal(Object.values(d.prepare("PRAGMA integrity_check").get() as object)[0], "ok");
  assert.equal((d.prepare("SELECT COUNT(*) AS n FROM trener").get() as { n: number }).n, 1);
  d.close();

  assert.equal(auth.trenerZSesji(wazna), trenerDomyslny());
  assert.deepEqual(readdirSync(TYMCZASOWE), []);
});
