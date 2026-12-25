/**
 * Ten sam zapis wysłany drugi raz (25.12.2026). Telefon ponawia, gdy odpowiedź
 * nie doszła — a serwer mógł zapis już przyjąć. Każdy rodzaj zapisu klienta
 * musi wtedy dać ten sam stan, bez dubli.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const KATALOG = mkdtempSync(join(tmpdir(), "ponowiony-zapis-test-"));
let konsola: ChildProcess;
let adres = "";
const api = async (s: string, m = "GET", b?: unknown) => {
  const odp = await fetch(adres + s, { method: m, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
  return { status: odp.status, dane: await odp.json() as any };
};
let id = "", token = "", zWoli: any;

before(async () => {
  const wolny = createServer();
  await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
  const port = (wolny.address() as AddressInfo).port;
  await new Promise<void>((g) => { wolny.close(() => g()); });
  adres = `http://127.0.0.1:${port}`;
  const { ANTHROPIC_API_KEY: _bez, ...env } = process.env;
  konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], { cwd: KONSOLA, stdio: "ignore",
    env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "db.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie") } });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
    await new Promise((g) => setTimeout(g, 150));
  }
  id = (await api("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).dane.zapisany.id;
  const plan = (await api(`/api/plany/${id}`)).dane.zapisany.plan;
  plan.sloty[0].cwiczenieId = "EX-0016";
  plan.serieMaksymalne = [{ cwiczenieId: "EX-0016", ciezar: 80, powtorzenia: 1 }];
  await api(`/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "wysłany" });
  token = (await api(`/api/plany/${id}/link`, "POST")).dane.token;
  zWoli = { planId: id, resetOd: null, positionId: plan.sloty[0].positionId, tydzien: 1 };
});
after(async () => {
  if (konsola?.exitCode === null) { konsola.kill("SIGKILL"); await once(konsola, "exit"); }
  rmSync(KATALOG, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

/** Stan bez znaczników czasu — te przy ponowieniu mają prawo być późniejsze. */
const stan = async () => {
  const { zapisany } = (await api(`/api/plany/${id}`)).dane;
  const widok = (await api(`/api/klient/${token}`)).dane;
  return JSON.parse(JSON.stringify({ zapisany, widok }, (k, v) =>
    (k === "data" || k === "zmieniony" || k === "zakonczonyPrzezKlienta" ? undefined : v)));
};

for (const [nazwa, sciezka, dane] of [
  ["serie", "/odczucie", () => ({ ...zWoli, serie: [{ ciezar: 62.5, powtorzenia: 8 }, { ciezar: 62.5, powtorzenia: 8 }] })],
  ["ocena", "/odczucie", () => ({ ...zWoli, feedback: "za łatwe" })],
  ["notatka", "/notatka", () => ({ ...zWoli, tekst: "kolano w porządku" })],
  ["seria maksymalna", "/serie", () => ({ planId: id, resetOd: null, cwiczenieId: "EX-0016", ciezar: 90, powtorzenia: 2 })],
  ["waga", "/waga", () => ({ planId: id, kg: 81.5 })],
  ["koniec treningu", "/dzien", () => ({ planId: id, resetOd: null, dzien: 1, tydzien: 1 })],
  ["koniec cyklu", "/koniec", () => ({ planId: id, resetOd: null })],
] as const) {
  test(`${nazwa}: wysłane dwa razy daje to samo, co raz`, async () => {
    assert.equal((await api(`/api/klient/${token}${sciezka}`, "POST", dane())).status, 200);
    const poPierwszym = await stan();
    assert.equal((await api(`/api/klient/${token}${sciezka}`, "POST", dane())).status, 200);
    assert.deepEqual(await stan(), poPierwszym);
  });
}

test("telefon i tablet naraz: seria wpisana na drugim nie znika; stara aplikacja działa jak dotąd", async () => {
  const [a, b, c] = [[60, 8], [60, 7], [55, 8]].map(([ciezar, powtorzenia]) => ({ ciezar, powtorzenia }));
  const cwiczenie = { ...zWoli, tydzien: 2 };
  const serie = async () => (await api(`/api/plany/${id}`)).dane.zapisany.wykonania.find((w: any) => w.tydzien === 2).serie;
  const wyslij = (cialo: object) => api(`/api/klient/${token}/odczucie`, "POST", { ...cwiczenie, ...cialo });
  await wyslij({ serie: [a], bylo: [] });
  await wyslij({ serie: [a, b], bylo: [a] });                                            // telefon
  await wyslij({ serie: [a, { ciezar: null, powtorzenia: null }, c], bylo: [a] });       // tablet, nie widział drugiej serii
  assert.deepEqual(await serie(), [a, b, c]);
  await wyslij({ serie: [a] });                                                          // aplikacja sprzed zmiany
  assert.deepEqual(await serie(), [a]);
});

test("zakończenie cyklu sprzed resetu planu nie zamyka planu zaczętego od nowa", async () => {
  await api(`/api/plany/${id}/reset`, "POST", {});
  const { zapisany } = (await api(`/api/plany/${id}`)).dane;
  await api(`/api/plany/${id}`, "PUT", { plan: zapisany.plan, dataStartu: null, status: "wysłany", zmieniony: zapisany.zmieniony });
  assert.equal((await api(`/api/klient/${token}/koniec`, "POST", { planId: id, resetOd: null })).status, 409);
  assert.equal((await api(`/api/plany/${id}`)).dane.zapisany.status, "wysłany");
});

test("nieistniejący link mówi kolejce w telefonie, że to link, a nie dany zapis", async () => {
  const odp = await api(`/api/klient/${"x".repeat(32)}/waga`, "POST", { kg: 80 });
  assert.deepEqual([odp.status, odp.dane.linkNieaktualny], [404, true]);
});
