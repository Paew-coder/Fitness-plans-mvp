/**
 * Imię klienta nie wychodzi do AI, także gdy trener wpisał je w tekst (25.12.2026).
 */
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { imieKlienta } from "../ai/bez-imienia.ts";

describe("zamiana imienia na znacznik", () => {
  const ukryj = (klient: string, tekst: string) => imieKlienta(klient).ukryj(tekst);

  for (const [klient, tekst, wynik] of [
    ["Jan Przykładowy", "Jan, uważaj na kolano", "[KLIENT], uważaj na kolano"],
    ["Jan Przykładowy", "jan ma mało czasu", "[KLIENT] ma mało czasu"],
    ["Jan Przykładowy", "plan dla Jana Przykładowego (JAN)", "plan dla [KLIENT] ([KLIENT])"],
    ["Jan Przykładowy", "rozmowa z janem przykładowym", "rozmowa z [KLIENT]"],
    ["Zofia Kowalska", "Zofii i Kowalskiej nie zmieniaj, Zofię pytaj", "[KLIENT] i [KLIENT] nie zmieniaj, [KLIENT] pytaj"],
    ["Marek Zmyślony", "Markowi szkodzi bieg; z Markiem ustalone", "[KLIENT] szkodzi bieg; z [KLIENT] ustalone"],
    ["Paweł Kowalski", "Pawłowi, Pawle, Kowalskiego", "[KLIENT], [KLIENT], [KLIENT]"],
    ["Marta Nowak", "Marcie i Nowakowi", "[KLIENT] i [KLIENT]"],
    ["Łukasz Żółty", "Lukasz i Zolty", "[KLIENT] i [KLIENT]"],
    ["Anna Nowak-Testowa", "Anna Nowak-Testowa", "[KLIENT]"],
  ] as const) {
    test(`${klient}: „${tekst}”`, () => assert.equal(ukryj(klient, tekst), wynik));
  }

  test("zwykłe słowa zostają", () => {
    assert.equal(ukryj("Jan Przykładowy", "Janusz, plan na Janowie, jantar"), "Janusz, plan na Janowie, jantar");
    assert.equal(ukryj("Marek Noga", "lewa noga niżej, nogi razem"), "lewa noga niżej, nogi razem");
    assert.equal(ukryj("Ida Testowa", "gdy idę po schodach"), "gdy idę po schodach");
    // Skrót nazwiska: „K” to także kolumna, litera pozycji i „KB”.
    assert.equal(ukryj("Zofia K", "K1: wiosło KB 2 × 10"), "K1: wiosło KB 2 × 10");
    assert.equal(ukryj("", "Jan"), "Jan");
  });

  test("imię wraca w całej odpowiedzi, także gdy ma w sobie znak specjalny", () => {
    const imie = imieKlienta("Jan Przykładowy");
    assert.deepEqual(imie.przywroc({ a: ["[KLIENT] trenuje", 3, null], b: { c: "for [CLIENT]" } }),
      { a: ["Jan trenuje", 3, null], b: { c: "for Jan" } });
    assert.equal(ukryj("Jan (Kraków) Przykładowy*", "Jan Przykładowy"), "[KLIENT]");
  });
});

describe("co naprawdę wychodzi z aplikacji", () => {
  let api: Server;
  let odebrane: any[] = [];
  let odpowiedz: unknown;

  before(async () => {
    api = createServer(async (req, res) => {
      const kawalki: Buffer[] = [];
      for await (const k of req) kawalki.push(k as Buffer);
      odebrane.push(JSON.parse(Buffer.concat(kawalki).toString("utf-8")));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(odpowiedz) }], stop_reason: "end_turn",
        usage: { input_tokens: 1, output_tokens: 1 } }));
    });
    await new Promise<void>((g) => api.listen(0, "127.0.0.1", g));
    process.env.ANTHROPIC_API_KEY = "test-klucz";
    process.env.CRAFTMYPLAN_API_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}/v1/messages`;
  });
  after(() => { api.close(); delete process.env.CRAFTMYPLAN_API_URL; delete process.env.ANTHROPIC_API_KEY; });
  beforeEach(() => { odebrane = []; });
  const wyslane = () => JSON.stringify(odebrane);

  test("tłumaczenie: wychodzi znacznik, trener dostaje imię i swoje oryginalne teksty", async () => {
    const { zaproponujTlumaczenia } = await import("../plan-po-angielsku.ts");
    odpowiedz = { tlumaczenia: [
      { pl: "[KLIENT], uważaj na kolano", en: "[KLIENT], mind your knee" },
      { pl: "[KLIENT] pomaga trener", en: "The coach helps [KLIENT]" },
      { pl: "[KLIENT] pomaga trener", en: "The coach helps [KLIENT] too" },
      { pl: "Wykroki", en: "Lunges" },
    ] };
    const { propozycje } = await zaproponujTlumaczenia(
      ["Jan, uważaj na kolano", "Janowi pomaga trener", "Przykładowemu pomaga trener", "Wykroki"], "Jan Przykładowy");
    assert.deepEqual(propozycje, {
      "Jan, uważaj na kolano": "Jan, mind your knee",
      "Janowi pomaga trener": "The coach helps Jan",
      "Przykładowemu pomaga trener": "The coach helps Jan too",
      Wykroki: "Lunges",
    });
    assert.ok(!/Jan|Przykład/.test(wyslane()), wyslane());
    assert.match(wyslane(), /uważaj na kolano/);
  });

  test("szkielet: imię z formularza nie wychodzi, w uzasadnieniu wraca", async () => {
    const { zaproponujSzkielet } = await import("../ai/szkielet.ts");
    odpowiedz = { dni: [{ dzien: 1, nazwa: "Dzień dla [KLIENT]", cwiczenia: [
      { cwiczenieId: "EX-0010", nazwa: "Barbell back squat", kategoria: "Lower push", powod: "[KLIENT] to lubi" }] }],
      uzasadnienie: "[KLIENT] ma dwa dni." };
    const { propozycja } = await zaproponujSzkielet({ cel: "Siła Jana", staz: "Jan ćwiczy rok", sprzet: "siłownia",
      notatka: "Jan Przykładowy lubi przysiady, boli go kolano", dniWTygodniu: 1 }, { poprzednieCwiczenia: [] }, undefined, "Jan Przykładowy");
    const brief = JSON.stringify(odebrane[0].messages);
    assert.ok(!/Jan|Przykład/.test(brief), brief);
    assert.match(brief, /lubi przysiady/);
    assert.equal(propozycja.uzasadnienie, "Jan ma dwa dni.");
    assert.equal(propozycja.dni[0]!.cwiczenia[0]!.powod, "Jan to lubi");
    assert.equal(propozycja.sygnal.wykryty, true, "ostrzeżenie o bólu działa jak dotąd");
  });
});
