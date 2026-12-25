/**
 * Notatki i nagrania klienta przy ćwiczeniu (29.11.2026) — trasy serwera.
 * Trener: notatka klienta przy ćwiczeniu w danym tygodniu, widoczna w konsoli;
 * nagrania z komentarzem i oceną trenera, z włącznikiem przy kliencie
 * („jeżeli nie będzie działało, odznaczę i wszystko jak po staremu”) i limitami.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, zatrzymaj } from "./pomoc.ts";

describe("notatki i nagrania klienta — trasy serwera", () => {
  const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
  const KATALOG = mkdtempSync(join(tmpdir(), "od-klienta-test-"));
  const NAGRANIA = join(KATALOG, "nagrania");
  let konsola: ChildProcess;
  let adres = "";
  let planId = "";
  let klientId = "";
  let token = "";
  let positionId = "";

  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown, naglowki: Record<string, string> = {}) => {
    const r = await fetch(`${adres}${sciezka}`, {
      method: metoda, headers: { "content-type": "application/json", ...naglowki },
      body: cialo instanceof Uint8Array ? cialo : cialo ? JSON.stringify(cialo) : undefined,
    });
    const typ = r.headers.get("content-type") ?? "";
    return { kod: r.status, naglowki: r.headers, tresc: typ.includes("json") ? await r.json() as any : Buffer.from(await r.arrayBuffer()) };
  };
  const cwiczenie = async (tydzien: number) =>
    (await zapytaj(`/api/klient/${token}`)).tresc.tygodnie.find((t: any) => t.tydzien === tydzien).dni[0].cwiczenia[0];
  const wyslijWideo = (bajty: Uint8Array, typ = "video/mp4", tydzien = 1) =>
    zapytaj(`/api/klient/${token}/nagranie?planId=${planId}&positionId=${positionId}&tydzien=${tydzien}`, "POST", bajty, { "content-type": typ });

  before(async () => {
    const wolny = createServer();
    await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
    const port = (wolny.address() as AddressInfo).port;
    await new Promise<void>((g) => { wolny.close(() => g()); });
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _bezKlucza, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA,
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie"),
        NAGRANIA_CRAFTMYPLAN: NAGRANIA, NAGRANIE_MAKS_MB: "1",
        DANE_ADMINISTRATORA: "Trener Przykładowy", KONTAKT_ADMINISTRATORA: "<b>kontakt@example.com</b>" },
      stdio: "ignore",
    });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 150));
    }
    const nowy = (await zapytaj("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).tresc;
    planId = nowy.zapisany.id;
    klientId = nowy.zapisany.klientId;
    const plan = nowy.zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0010";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
    positionId = plan.sloty[0].positionId;
    assert.equal((await zapytaj(`/api/plany/${planId}`, "PUT", { plan, status: "wysłany" })).kod, 200);
    token = (await zapytaj(`/api/plany/${planId}/link`, "POST")).tresc.token;
  });

  after(async () => {
    await zatrzymaj(konsola);
    await usunKatalog(KATALOG);
  });

  test("polityka prywatności: bez logowania, dane administratora z .env (z ucieczką), rozdział o nagraniach", async () => {
    const r = await fetch(`${adres}/prywatnosc`);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /Administratorem danych jest Trener Przykładowy\./);
    assert.match(html, /&lt;b&gt;kontakt@example\.com&lt;\/b&gt;/);
    assert.match(html, /<h2>Nagrania<\/h2>/);
    assert.ok(!html.includes("{{"));
  });

  test("notatka: zapis w T1, w T2 przypomnienie; konsola widzi ćwiczenie i tydzień; pusta usuwa", async () => {
    const z = await zapytaj(`/api/klient/${token}/notatka`, "POST", { planId, positionId, tydzien: 1, tekst: "  Siedzisko na 4.\n" });
    assert.equal(z.kod, 200, JSON.stringify(z.tresc));
    assert.equal((await cwiczenie(1)).notatka, "Siedzisko na 4.");
    assert.deepEqual((await cwiczenie(2)).notatkaWczesniej, { tydzien: 1, tekst: "Siedzisko na 4." });
    assert.equal((await cwiczenie(2)).notatka, null);
    const n = (await zapytaj(`/api/plany/${planId}`)).tresc.odKlienta.notatki[0];
    assert.deepEqual([n.tekst, n.numer, n.nazwa, n.positionId], ["Siedzisko na 4.", 1, "Barbell back squat", positionId]);
    assert.equal((await zapytaj(`/api/klienci/${klientId}`)).tresc.odKlienta.notatki.length, 1);
    assert.equal((await zapytaj(`/api/klient/${token}/notatka`, "POST", { planId, positionId, tydzien: 1, tekst: "x".repeat(501) })).kod, 400);
    // Notatka nie „zaczyna” treningu.
    assert.equal((await zapytaj(`/api/plany/${planId}`)).tresc.realizacja.rozpoczetych, 0);
  });

  test("„Wymaga uwagi”: nowa notatka klienta woła, po przejrzeniu znika, zmieniona woła znowu", async () => {
    const powod = async () => (await zapytaj("/api/uwaga")).tresc.find((u: any) => u.id === planId)?.powody
      .find((p: any) => p.rodzaj === "notatki");
    assert.deepEqual(await powod(), { rodzaj: "notatki", ile: 1 });
    const k = (await zapytaj(`/api/klienci/${klientId}`)).tresc.klient;
    assert.ok(k.przejrzaneOdKlienta === null || k.przejrzaneOdKlienta < new Date().toISOString());
    assert.equal((await zapytaj(`/api/klienci/${klientId}/przejrzane`, "POST")).kod, 200);
    assert.equal(await powod(), undefined, "przejrzane — nie woła");
    await new Promise((g) => setTimeout(g, 5));
    await zapytaj(`/api/klient/${token}/notatka`, "POST", { planId, positionId, tydzien: 1, tekst: "Siedzisko na 5." });
    assert.deepEqual(await powod(), { rodzaj: "notatki", ile: 1 }, "zmieniona po przejrzeniu — znowu nowa");
    assert.equal((await zapytaj("/api/klienci/nie-ma/przejrzane", "POST")).kod, 404);
  });

  test("odpowiedź trenera na notatkę: klient widzi ją pod ćwiczeniem; pusta usuwa; brak notatki — 404", async () => {
    const odpisz = (tydzien: number, odpowiedz: unknown) => zapytaj("/api/notatki", "PUT", { planId, positionId, tydzien, odpowiedz });
    const r = await odpisz(1, "  Spróbuj siedziska na 5 — kolano będzie stabilniejsze.  ");
    assert.equal(r.kod, 200, JSON.stringify(r.tresc));
    assert.equal(r.tresc.odpowiedz, "Spróbuj siedziska na 5 — kolano będzie stabilniejsze.");
    const c = await cwiczenie(1);
    assert.equal(c.notatkaOdpowiedz.tekst, "Spróbuj siedziska na 5 — kolano będzie stabilniejsze.");
    assert.ok(c.notatkaOdpowiedz.data);
    assert.equal((await cwiczenie(2)).notatkaOdpowiedz, null);
    const konsola = (await zapytaj(`/api/plany/${planId}`)).tresc.odKlienta.notatki[0];
    assert.equal(konsola.odpowiedz, r.tresc.odpowiedz);
    // Klient zmienia notatkę — odpowiedź zostaje.
    await zapytaj(`/api/klient/${token}/notatka`, "POST", { planId, positionId, tydzien: 1, tekst: "Siedzisko na 5, lepiej." });
    assert.ok((await cwiczenie(1)).notatkaOdpowiedz);
    assert.equal((await odpisz(2, "Hej")).kod, 404, "bez notatki w T2");
    assert.equal((await odpisz(1, "x".repeat(1001))).kod, 400);
    assert.equal((await zapytaj("/api/notatki", "PUT", { planId: "nie-ma", positionId, tydzien: 1, odpowiedz: "x" })).kod, 404);
    assert.equal((await odpisz(1, "")).tresc.odpowiedz, null);
    assert.equal((await cwiczenie(1)).notatkaOdpowiedz, null);
  });

  test("nagrania wyłączone (domyślnie): telefon nie dostaje opcji, wysłanie — odmowa", async () => {
    assert.equal((await zapytaj(`/api/klient/${token}`)).tresc.nagrania, null);
    assert.equal((await wyslijWideo(new Uint8Array([1, 2, 3]))).kod, 403);
  });

  test("włącznik przy kliencie; wysłanie, odtworzenie z Range, konsola i lista uwagi", async () => {
    const k = await zapytaj(`/api/klienci/${klientId}/nagrania`, "PUT", { wlaczone: true });
    assert.equal(k.kod, 200);
    assert.equal(k.tresc.klient.nagrania, true);
    assert.deepEqual((await zapytaj(`/api/klient/${token}`)).tresc.nagrania, { maksS: 60, maksMB: 1 });
    const bajty = new Uint8Array(1000).map((_, i) => i % 256);
    const w = await wyslijWideo(bajty);
    assert.equal(w.kod, 200, JSON.stringify(w.tresc));
    const n = (await cwiczenie(1)).nagrania;
    assert.equal(n.length, 1);
    const id = n[0].id;
    const r = await zapytaj(`/api/klient/${token}/nagranie?id=${id}`, "GET", undefined, { range: "bytes=0-3" });
    assert.equal(r.kod, 206);
    assert.deepEqual([...r.tresc as Buffer], [0, 1, 2, 3]);
    assert.equal(r.naglowki.get("content-range"), "bytes 0-3/1000");
    assert.equal((await zapytaj(`/api/nagrania/${id}`)).tresc.length, 1000, "konsola odtwarza całe");
    const uwaga = (await zapytaj("/api/uwaga")).tresc.find((u: any) => u.id === planId);
    assert.deepEqual(uwaga.powody.find((p: any) => p.rodzaj === "nagrania"), { rodzaj: "nagrania", ile: 1 });
    assert.equal((await zapytaj(`/api/plany/${planId}`)).tresc.odKlienta.nagrania[0].nazwa, "Barbell back squat");
  });

  test("komentarz i ocena trenera — klient widzi je pod ćwiczeniem; zła ocena — odmowa", async () => {
    const id = (await cwiczenie(1)).nagrania[0].id;
    assert.equal((await zapytaj(`/api/nagrania/${id}`, "PUT", { komentarz: "x", ocena: "super" })).kod, 400);
    assert.equal((await zapytaj(`/api/nagrania/${id}`, "PUT", { komentarz: "Kolana na zewnątrz.", ocena: "do poprawy" })).kod, 200);
    const n = (await cwiczenie(1)).nagrania[0];
    assert.deepEqual([n.komentarz, n.ocena], ["Kolana na zewnątrz.", "do poprawy"]);
    const uwaga = (await zapytaj("/api/uwaga")).tresc.find((u: any) => u.id === planId);
    assert.ok(!uwaga?.powody.some((p: any) => p.rodzaj === "nagrania"), "skomentowane nie woła");
  });

  test("odpowiedź trenera zdjęciem i filmem: klient widzi i odtwarza; zły typ — odmowa; usunięcie", async () => {
    const id = (await cwiczenie(1)).nagrania[0].id;
    const wyslij = (bajty: Uint8Array, typ: string) => zapytaj(`/api/nagrania/${id}/odpowiedz`, "POST", bajty, { "content-type": typ });
    const zdj = await wyslij(new Uint8Array([0xff, 0xd8, 0xff, 1, 2]), "image/jpeg");
    assert.equal(zdj.kod, 200, JSON.stringify(zdj.tresc));
    assert.equal(zdj.tresc.odpowiedzi.length, 1);
    const film = await wyslij(new Uint8Array(1500), "video/webm");
    assert.equal(film.tresc.odpowiedzi.length, 2);
    assert.equal((await wyslij(new Uint8Array([1]), "text/html")).kod, 413);
    const [o1, o2] = (await cwiczenie(1)).nagrania[0].odpowiedzi;
    assert.deepEqual([o1.typ, o2.typ], ["image/jpeg", "video/webm"]);
    const r = await zapytaj(`/api/klient/${token}/odpowiedz?id=${o1.id}`);
    assert.equal(r.kod, 200);
    assert.equal(r.naglowki.get("content-type"), "image/jpeg");
    assert.deepEqual([...r.tresc as Buffer], [0xff, 0xd8, 0xff, 1, 2]);
    assert.equal((await zapytaj(`/api/klient/${token}/odpowiedz?id=${o2.id}`, "GET", undefined, { range: "bytes=0-9" })).kod, 206);
    assert.equal((await zapytaj(`/api/klient/${token}/odpowiedz?id=nie-ma-takiej-odpowiedzi`)).kod, 404);
    assert.equal((await zapytaj(`/api/odpowiedzi/${o1.id}`)).kod, 200, "konsola też ją widzi");
    const po = await zapytaj(`/api/odpowiedzi/${o2.id}`, "DELETE");
    assert.equal(po.tresc.odpowiedzi.length, 1);
    assert.equal((await zapytaj(`/api/klient/${token}/odpowiedz?id=${o2.id}`)).kod, 404);
    assert.equal((await zapytaj(`/api/plany/${planId}`)).tresc.odKlienta.nagrania[0].odpowiedzi.length, 1);
  });

  test("limity: za duże (> 1 MB) i nie wideo — odmowa, bez śladu na dysku", async () => {
    const przed = readdirSync(NAGRANIA, { recursive: true }).length;
    const duze = await wyslijWideo(new Uint8Array(1_200_000));
    assert.equal(duze.kod, 413);
    assert.match(duze.tresc.blad, /za duże/);
    assert.equal((await wyslijWideo(new Uint8Array([1]), "text/plain")).kod, 413);
    assert.equal(readdirSync(NAGRANIA, { recursive: true }).length, przed);
  });

  test("wyłączenie: nowych nie wyśle, stare dalej widać; klient usuwa swoje — plik znika", async () => {
    assert.equal((await zapytaj(`/api/klienci/${klientId}/nagrania`, "PUT", { wlaczone: false })).kod, 200);
    assert.equal((await wyslijWideo(new Uint8Array([1, 2]))).kod, 403);
    const id = (await cwiczenie(1)).nagrania[0].id;
    assert.equal((await zapytaj(`/api/klient/${token}/nagranie?id=${id}`)).kod, 200);
    const pliki = () => readdirSync(join(NAGRANIA, "1")).filter((p) => !p.startsWith("."));
    assert.equal(pliki().length, 2, "nagranie i zdjęcie od trenera");
    assert.equal((await zapytaj(`/api/klient/${token}/nagranie?id=${id}`, "DELETE")).kod, 200);
    assert.equal(pliki().length, 0, "odpowiedź trenera znika razem z nagraniem");
    assert.equal((await cwiczenie(1)).nagrania.length, 0);
    assert.ok(existsSync(NAGRANIA));
  });
});
