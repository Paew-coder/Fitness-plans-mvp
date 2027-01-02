/**
 * Audyt stabilizacji (25.12.2026): żądania, które gubiły zapisy albo kładły
 * serwer. Treść dosyłana z opóźnieniem to zwykły słaby zasięg na siłowni.
 */
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { connect } from "node:net";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, wolnyPort, zatrzymaj } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const KATALOG = mkdtempSync(join(tmpdir(), "odpornosc-zadan-test-"));
const PORT = await wolnyPort();
const ADRES = `http://127.0.0.1:${PORT}`;
let konsola: ChildProcess;
const api = async (s: string, m = "GET", b?: unknown, naglowki: Record<string, string> = {}) => {
  const odp = await fetch(ADRES + s, { method: m, headers: { "content-type": "application/json", ...naglowki }, body: b ? JSON.stringify(b) : undefined });
  return { status: odp.status, dane: await odp.json() as any };
};
let id = "", token = "", pozycje: string[] = [];

before(async () => {
  const { ANTHROPIC_API_KEY: _bez, ...env } = process.env;
  konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], { cwd: KONSOLA, stdio: "ignore",
    env: { ...env, PORT: String(PORT), BAZA_CRAFTMYPLAN: join(KATALOG, "db.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie") } });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${ADRES}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
    await new Promise((g) => setTimeout(g, 150));
  }
  id = (await api("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).dane.zapisany.id;
  const plan = (await api(`/api/plany/${id}`)).dane.zapisany.plan;
  plan.sloty[0].cwiczenieId = "EX-0016";
  plan.sloty[1].cwiczenieId = "EX-0017";
  await api(`/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "wysłany" });
  token = (await api(`/api/plany/${id}/link`, "POST")).dane.token;
  pozycje = [plan.sloty[0].positionId, plan.sloty[1].positionId];
});
after(async () => { await zatrzymaj(konsola); await usunKatalog(KATALOG); });

const klient = (sciezka: string) => `/api/klient/${token}${sciezka}`;
const seria = (ciezar: number, powtorzenia = 8) => [{ ciezar, powtorzenia }];
const wpis = (pozycja: number, tydzien: number, reszta: object) =>
  ({ planId: id, resetOd: null, positionId: pozycje[pozycja], tydzien, ...reszta });
const serie = async (pozycja: number, tydzien: number) => (await api(`/api/plany/${id}`)).dane.zapisany.wykonania
  ?.find((w: any) => w.positionId === pozycje[pozycja] && w.tydzien === tydzien)?.serie ?? null;

/** Wysyła pół treści, robi `wTrakcie`, dosyła resztę. */
function powoli(sciezka: string, metoda: string, dane: unknown, wTrakcie: () => Promise<unknown>): Promise<number> {
  const tresc = Buffer.from(JSON.stringify(dane));
  return new Promise((gotowe, blad) => {
    const req = request(ADRES + sciezka, { method: metoda,
      headers: { "content-type": "application/json", "content-length": tresc.length } }, (odp) => {
      odp.resume();
      odp.on("end", () => gotowe(odp.statusCode!));
    });
    req.on("error", blad);
    req.write(tresc.subarray(0, 10));
    // Serwer ma dostać nagłówki i zacząć obsługę, zanim ruszy drugi zapis.
    setTimeout(() => wTrakcie().then(() => req.end(tresc.subarray(10)), blad), 200);
  });
}

describe("zapis, którego treść dochodzi powoli", () => {
  test("nie kasuje serii zapisanej w tym czasie z drugiego urządzenia", async () => {
    const kod = await powoli(klient("/odczucie"), "POST", wpis(0, 1, { serie: seria(60) }), () =>
      api(klient("/odczucie"), "POST", wpis(1, 1, { serie: seria(40) })));
    assert.equal(kod, 200);
    assert.deepEqual([await serie(0, 1), await serie(1, 1)], [seria(60), seria(40)]);
  });

  test("nie cofa zmiany trenera zrobionej w tym czasie", async () => {
    const zmien = async () => {
      const { zapisany } = (await api(`/api/plany/${id}`)).dane;
      zapisany.plan.sloty[2].cwiczenieId = "EX-0018";
      assert.equal((await api(`/api/plany/${id}`, "PUT", { plan: zapisany.plan, dataStartu: null, status: "wysłany", zmieniony: zapisany.zmieniony })).status, 200);
      await api(`/api/plany/${id}/zatwierdz`, "POST");
    };
    assert.equal(await powoli(klient("/dzien"), "POST", { planId: id, resetOd: null, dzien: 1, tydzien: 1 }, zmien), 200);
    assert.equal((await api(`/api/plany/${id}`)).dane.zapisany.plan.sloty[2].cwiczenieId, "EX-0018");
  });

  test("zapis trenera nie kasuje serii klienta — dostaje konflikt albo ją zachowuje", async () => {
    const { zapisany } = (await api(`/api/plany/${id}`)).dane;
    await powoli(`/api/plany/${id}`, "PUT", { plan: zapisany.plan, dataStartu: null, status: "wysłany", zmieniony: zapisany.zmieniony }, () =>
      api(klient("/odczucie"), "POST", wpis(0, 3, { serie: seria(62.5) })));
    assert.deepEqual(await serie(0, 3), seria(62.5));
  });
});

test("ponowiony zapis o tym samym numerze nie cofa poprawki z tabletu", async () => {
  const zTelefonu = wpis(0, 4, { serie: seria(60), bylo: [], idZapisu: "abc-1" });
  assert.equal((await api(klient("/odczucie"), "POST", zTelefonu)).status, 200);
  await api(klient("/odczucie"), "POST", wpis(0, 4, { serie: seria(65), bylo: seria(60), idZapisu: "tablet-1" }));
  const ponowiony = await api(klient("/odczucie"), "POST", zTelefonu);
  assert.equal(ponowiony.status, 200);
  assert.equal(ponowiony.dane.planId, id, "telefon dostaje aktualny plan");
  assert.deepEqual(await serie(0, 4), seria(65));
  // Odrzucony zapis numeru nie zajmuje: poprawiony może mieć ten sam.
  assert.equal((await api(klient("/odczucie"), "POST", wpis(0, 4, { serie: seria(5000), idZapisu: "abc-2" }))).status, 400);
  assert.equal((await api(klient("/odczucie"), "POST", wpis(0, 4, { serie: seria(66), idZapisu: "abc-2" }))).status, 200);
  assert.deepEqual(await serie(0, 4), seria(66));
});

test("literówka w `bylo` nie wyłącza łączenia serii z dwóch urządzeń", async () => {
  const tablet = { ciezar: 55, powtorzenia: 6 };
  await api(klient("/odczucie"), "POST", wpis(0, 5, { serie: [{ ciezar: null, powtorzenia: null }, tablet], bylo: [] }));
  await api(klient("/odczucie"), "POST", wpis(0, 5, { serie: seria(57.5), bylo: seria(57.5, 800) }));
  assert.deepEqual(await serie(0, 5), [...seria(57.5), tablet]);
});

test("notatka sprzed resetu planu nie wchodzi do planu zaczętego od nowa", async () => {
  const dawna = { ...wpis(0, 1, { tekst: "stara" }), resetOd: "2020-01-01T00:00:00.000Z" };
  assert.equal((await api(klient("/notatka"), "POST", dawna)).status, 409);
});

describe("żądania z zewnątrz", () => {
  /** Surowe żądanie — `fetch` takich nie przepuści. */
  const surowe = (tekst: string) => new Promise<string>((gotowe) => {
    let odp = "";
    const s = connect(PORT, "127.0.0.1", () => s.write(tekst));
    s.on("data", (k) => { odp += k; });
    s.on("close", () => gotowe(odp));
    s.on("error", () => gotowe(odp));
  });

  for (const [nazwa, tekst, kod] of [
    ["adres `//`", "GET // HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n", 400],
    ["`Host` ze spacją", "GET /zdrowie HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n", 200],
    ["`Host` z niemożliwym portem", "GET /zdrowie HTTP/1.1\r\nHost: a:99999\r\nConnection: close\r\n\r\n", 200],
  ] as const) {
    test(`${nazwa} nie kładzie serwera`, async () => {
      assert.match(await surowe(tekst), new RegExp(`^HTTP/1.1 ${kod} `));
      assert.equal((await fetch(`${ADRES}/zdrowie`)).status, 200);
    });
  }

  test("ogromne żądanie bez logowania dostaje odmowę, zanim zajmie pamięć", async () => {
    const odp = await surowe("POST /api/logowanie HTTP/1.1\r\nHost: localhost\r\nContent-Length: 700000000\r\n\r\n");
    assert.match(odp, /^HTTP\/1.1 413 /);
    // Bez podanej wielkości (kawałkami) — przerwane po przekroczeniu granicy.
    const kawalek = "x".repeat(1024 * 1024);
    await surowe("POST /api/logowanie HTTP/1.1\r\nHost: localhost\r\nTransfer-Encoding: chunked\r\n\r\n"
      + `${kawalek.length.toString(16)}\r\n${kawalek}\r\n`.repeat(4));
    assert.equal((await fetch(`${ADRES}/zdrowie`)).status, 200);
  });

  test("odpowiedzi z danymi nie zostają w pamięci przeglądarki", async () => {
    assert.equal((await fetch(ADRES + klient(""))).headers.get("cache-control"), "no-store");
  });

  test("konsola bez hasła nie wpuszcza przez tunel ani z obcej strony", async () => {
    assert.equal((await api("/api/plany")).status, 200);
    for (const n of [{ "x-forwarded-for": "203.0.113.7" }, { origin: "https://obca.example" }] as Record<string, string>[]) {
      assert.equal((await api("/api/plany", "GET", undefined, n)).status, 403, JSON.stringify(n));
    }
    assert.match(await surowe("GET /api/plany HTTP/1.1\r\nHost: tunel.example\r\nConnection: close\r\n\r\n"), /^HTTP\/1.1 403 /);
  });
});
