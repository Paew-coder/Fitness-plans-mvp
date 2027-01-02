/**
 * Sygnał z ciężaru (18.12.2026).
 *
 * Trener: „jak ktoś robi w planie dany ciężar na dany zakres powtórzeń i nagle
 * w którejś serii zwiększy ciężar i zrobi założony zakres powtórzeń — to ma
 * być informacją, żeby delikatnie zwiększyć obciążenia. Analogicznie, jeżeli
 * ktoś np. na ostatnią serię zmniejszył ciężar — było trochę za ciężko.
 * Dodatkowo, żeby ktoś nie powielił dwóch informacji — większy ciężar na
 * ostatnią serię i dodatkowo »za lekkie« — żeby wzrost się nie skumulował”.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sygnalZSerii } from "../kalibracja.ts";
import { usunKatalog, zatrzymaj } from "./pomoc.ts";

test("sygnał z serii: cięższa z pełnymi powtórzeniami — za łatwe; lżejsza — za trudne; późniejsza decyduje", () => {
  const s = (ciezar: number, powtorzenia: number) => ({ ciezar, powtorzenia });
  assert.equal(sygnalZSerii([s(60, 5), s(60, 5), s(62.5, 5)], 60, 5), "za łatwe");
  assert.equal(sygnalZSerii([s(60, 5), s(62.5, 3)], 60, 5, 8), undefined, "cięższa, mniej powtórzeń, przeliczona słabsza niż plan — nic");
  assert.equal(sygnalZSerii([s(100, 5), s(120, 4)], 100, 5, 8), "za łatwe", "120 × 4 zamiast 100 × 5 — więcej niż plan po przeliczeniu");
  assert.equal(sygnalZSerii([s(100, 5), s(120, 4)], 100, 5), undefined, "bez RPE planu nie ma czym przeliczyć");
  assert.equal(sygnalZSerii([s(60, 5), s(60, 5), s(55, 5)], 60, 5), "za trudne", "zejście na ostatnią serię");
  assert.equal(sygnalZSerii([s(62.5, 5), s(57.5, 5)], 60, 5), "za trudne", "i cięższa, i lżejsza — późniejsza");
  assert.equal(sygnalZSerii([s(60, 5), s(60, 4)], 60, 5), undefined, "ciężar jak w planie — nic (od tego jest ocena)");
});

describe("sygnał z ciężaru — trasy serwera", () => {
  const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
  const KATALOG = mkdtempSync(join(tmpdir(), "sygnal-ciezaru-test-"));
  let konsola: ChildProcess;
  let adres = "";

  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown) => {
    const r = await fetch(`${adres}${sciezka}`, {
      method: metoda, headers: { "content-type": "application/json" },
      body: cialo ? JSON.stringify(cialo) : undefined,
    });
    return { kod: r.status, tresc: await r.json() as any };
  };

  /** Nowy klient z przysiadem (1RM 100) w D1-S01 — każdy test na czystym planie. */
  let licznik = 0;
  async function nowyPlan(cwiczenieId = "EX-0010", oneRM = 100) {
    const planId = (await zapytaj("/api/plany", "POST", { klient: `Jan Przykładowy ${++licznik}`, wersja: 1 })).tresc.zapisany.id;
    const plan = (await zapytaj(`/api/plany/${planId}`)).tresc.zapisany.plan;
    plan.sloty[0].cwiczenieId = cwiczenieId;
    plan.serieMaksymalne = [{ cwiczenieId, ciezar: oneRM, powtorzenia: 1 }];
    assert.equal((await zapytaj(`/api/plany/${planId}`, "PUT", { plan, dataStartu: null, status: "wysłany" })).kod, 200);
    const token = (await zapytaj(`/api/plany/${planId}/link`, "POST")).tresc.token;
    return { planId, token };
  }
  const slot = async (planId: string, tydzien: number) =>
    (await zapytaj(`/api/plany/${planId}`)).tresc.wynik.tygodnie[tydzien - 1].sloty[0];
  const zapisz = (token: string, serie: [number, number][], feedback?: string) =>
    zapytaj(`/api/klient/${token}/odczucie`, "POST", {
      positionId: "D1-S01", tydzien: 1, serie: serie.map(([ciezar, powtorzenia]) => ({ ciezar, powtorzenia })),
      ...(feedback ? { feedback } : {}),
    });

  before(async () => {
    const wolny = createServer();
    await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
    const port = (wolny.address() as AddressInfo).port;
    await new Promise<void>((g) => { wolny.close(() => g()); });
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _bezKlucza, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA,
      env: { ...env, PORT: String(port),
        BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie") },
      stdio: "ignore",
    });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 150));
    }
  });

  after(async () => {
    await zatrzymaj(konsola);
    await usunKatalog(KATALOG);
  });

  test("cięższa ostatnia seria bez oceny — od T2 delikatnie w górę (jak „za łatwe”)", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    assert.equal((await zapisz(token, [[P, R], [P, R], [P + 2.5, R]])).kod, 200);
    assert.equal((await slot(planId, 2)).mnoznik, 1.05);
    assert.equal((await slot(planId, 1)).ciezar, P, "1RM bez zmian — w większości serii ciężar z planu");
  });

  test("„»” i „wpisz progresję” po treningu nie zmieniają ciężarów klienta (29.12.2026)", async () => {
    const ciezary = async (id: string) => (await zapytaj(`/api/plany/${id}`)).tresc.wynik.tygodnie.map((t: any) => t.sloty[0].ciezar);
    for (const roznica of [5, -5]) {
      const { planId, token } = await nowyPlan("EX-0016");
      const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
      await zapisz(token, [[P, R], [P, R], [P + roznica, R]]);
      const wzor = await ciezary(planId);
      for (const cialo of [{ tryb: "kopiuj", zrodlo: 1, positionId: "D1-S01" }, { tryb: "kopiuj", zrodlo: 2, positionId: "D1-S01" }, { tryb: "progresja" }]) {
        assert.equal((await zapytaj(`/api/plany/${planId}/tygodnie`, "POST", cialo)).kod, 200);
        assert.deepEqual(await ciezary(planId), wzor, `${roznica} kg, ${JSON.stringify(cialo)}`);
      }
    }
  });

  test("sygnał w tygodniu bez treningu nie wraca z konsoli ze starą kopią planu (02.01.2027)", async () => {
    const { planId, token } = await nowyPlan("EX-0016");
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P + 5, R]]);
    const ciezary = async () => (await zapytaj(`/api/plany/${planId}`)).tresc.wynik.tygodnie.map((t: any) => t.sloty[0].ciezar);
    const wzor = await ciezary();
    // Konsola sprzed poprawki: sygnał z T1 stoi skopiowany w T2–T6.
    const { zapisany } = (await zapytaj(`/api/plany/${planId}`)).tresc;
    for (const t of [2, 3, 4, 5, 6]) zapisany.plan.sloty[0].tygodnie[t] = { ...zapisany.plan.sloty[0].tygodnie[t], sygnalCiezaru: "za łatwe" };
    assert.equal((await zapytaj(`/api/plany/${planId}`, "PUT", { ...zapisany })).kod, 200);
    assert.deepEqual(await ciezary(), wzor);
    const po = (await zapytaj(`/api/plany/${planId}`)).tresc;
    assert.equal(po.zapisany.plan.sloty[0].tygodnie[1].sygnalCiezaru, "za łatwe", "prawdziwy zostaje");
    assert.equal(po.zapisany.wersjaKlienta, undefined, "bez paska „zmiany czekają”");
  });

  test("▼ przenosi sygnał razem z treningiem, z którego jest", async () => {
    const { planId, token } = await nowyPlan("EX-0016");
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P + 5, R]]);
    const po = (await zapytaj(`/api/plany/${planId}/przenies`, "POST", { positionId: "D1-S01", kierunek: "dol" })).tresc;
    assert.equal(po.zapisany.plan.sloty[1].tygodnie[1].sygnalCiezaru, "za łatwe");
    assert.equal(po.wynik.tygodnie[1].sloty[1].mnoznik, 1.05);
  });

  test("16 powtórzeń w planie: pierwszy trening ustala 1RM, a cięższa seria podnosi ciężar (02.01.2027)", async () => {
    const { planId, token } = await nowyPlan("EX-2268");   // Seated Alt. Arnold Press
    const plan = (await zapytaj(`/api/plany/${planId}`)).tresc.zapisany.plan;
    plan.serieMaksymalne = [];
    await zapytaj(`/api/plany/${planId}`, "PUT", { plan, dataStartu: null, status: "szkic" });
    assert.equal((await zapytaj(`/api/plany/${planId}/tygodnie`, "POST", { tryb: "powtorzenia-od-t1", positionId: "D1-S01", t1: 16 })).kod, 200);
    const gotowy = (await zapytaj(`/api/plany/${planId}`)).tresc.zapisany.plan;
    await zapytaj(`/api/plany/${planId}`, "PUT", { plan: gotowy, dataStartu: null, status: "wysłany" });
    assert.equal((await slot(planId, 1)).ciezar, "— brak 1RM");
    await zapisz(token, [[10, 16], [10, 16], [10, 16]]);
    assert.equal((await slot(planId, 1)).ciezar, 10, "ciężar z planu = ten, który klient zrobił");
    for (const t of [2, 3, 4, 5, 6]) assert.equal(typeof (await slot(planId, t)).ciezar, "number", `T${t}`);
    await zapisz(token, [[10, 16], [10, 16], [12, 14]]);
    assert.equal((await slot(planId, 2)).mnoznik, 1.05, "12 × 14 to więcej niż 10 × 16");
  });

  test("cięższa seria i „za łatwe” — jeden wzrost, nie dwa", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P + 2.5, R]], "za łatwe");
    assert.equal((await slot(planId, 2)).mnoznik, 1.05);
  });

  test("lżejsza ostatnia seria — od T2 delikatnie w dół (jak „za trudne”)", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P - 5, R]]);
    assert.equal((await slot(planId, 2)).mnoznik, 0.95);
  });

  test("cięższa z mniejszą liczbą powtórzeń, ale mocniejsza po przeliczeniu — w górę", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P * 1.2, R - 1]]);
    assert.equal((await slot(planId, 2)).mnoznik, 1.05);
  });

  test("cięższa, ale bez założonych powtórzeń i słabsza po przeliczeniu — nic", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P + 2.5, R - 2]]);
    assert.equal((await slot(planId, 2)).mnoznik, 1);
  });

  test("cały trening cięższy i „za łatwe” — 1RM w górę, mnożnik już nie dokłada", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P + 5, R], [P + 5, R], [P + 5, R]], "za łatwe");
    const t1 = await slot(planId, 1);
    assert.equal(t1.ciezar, P + 5, "1RM przeliczone — plan T1 to ciężar klienta");
    const t2 = await slot(planId, 2);
    assert.equal(t2.mnoznik, 1, "ten sam kierunek już w 1RM — bez drugiego wzrostu");
    const plan = (await zapytaj(`/api/plany/${planId}`)).tresc.zapisany.plan;
    assert.equal(plan.sloty[0].tygodnie[1].wliczoneW1RM, "za łatwe");
  });

  test("ocena klienta wygrywa z sygnałem: cięższa seria, ale „za trudne” — w dół", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P + 2.5, R]], "za trudne");
    assert.equal((await slot(planId, 2)).mnoznik, 0.95);
  });

  test("remis serii (P i P − 5) — 1RM w dół, mnożnik nie dokłada drugiego spadku", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P - 5, R]]);
    assert.equal((await slot(planId, 1)).ciezar, P - 5, "1RM liczone od ciężaru, przy którym został");
    assert.equal((await slot(planId, 2)).mnoznik, 1);
  });

  test("poprawka serii zdejmuje sygnał", async () => {
    const { planId, token } = await nowyPlan();
    const { ciezar: P, powtorzenia: R } = await slot(planId, 1);
    await zapisz(token, [[P, R], [P, R], [P - 5, R]]);
    assert.equal((await slot(planId, 2)).mnoznik, 0.95);
    await zapisz(token, [[P, R], [P, R], [P, R]]);
    assert.equal((await slot(planId, 2)).mnoznik, 1);
  });

  test("dwubój (Clean): 6 × 2 po 43 kg przy planie 39 kg — T2 cięższy niż zrobione w T1", async () => {
    // Trener, 18.12.2026: „zrobił więcej w 1 tygodniu, a aplikacja pokazuje mu
    // mniejszy ciężar w T2” — dwubój liczy ciężar z % 1RM i nie przeliczał 1RM.
    const { planId, token } = await nowyPlan("EX-0046", 49.2);
    const t1 = await slot(planId, 1);
    assert.equal(t1.dwuboj, true);
    const R = t1.powtorzenia;
    assert.equal((await zapisz(token, Array.from({ length: 6 }, () => [43, R] as [number, number]))).kod, 200);
    assert.equal((await slot(planId, 1)).ciezar, 43, "plan T1 to ciężar klienta");
    const t2 = await slot(planId, 2);
    assert.ok(t2.ciezar > 43, `T2 ${t2.ciezar} kg — ma być więcej niż 43`);
    assert.equal(t2.mnoznik, 1, "wzrost już w 1RM — mnożnik nie dokłada");
  });
});
