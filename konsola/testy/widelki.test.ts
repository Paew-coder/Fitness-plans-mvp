/**
 * Widełki na serwerze (26.12.2026): droga od serii wpisanej w telefonie do
 * ciężaru w kolejnym tygodniu, włączanie i wyłączanie z konsoli, ▲▼, reset,
 * nowy cykl. Samą regułę sprawdza `silnik/testy/widelki.test.ts`.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, wolnyPort, zatrzymaj } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Wiosłowanie: „kg”, skok 2,5. */
const CW = "EX-0016";

describe("widełki — trasy serwera", () => {
  const KATALOG = mkdtempSync(join(tmpdir(), "widelki-test-"));
  let konsola: ChildProcess;
  let adres = "";
  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown) => {
    const r = await fetch(`${adres}${sciezka}`, { method: metoda, headers: { "content-type": "application/json" },
      body: cialo ? JSON.stringify(cialo) : undefined });
    return { kod: r.status, tresc: await r.json() as any };
  };
  const ok = async (...a: Parameters<typeof zapytaj>) => {
    const r = await zapytaj(...a);
    assert.ok(r.kod < 300, `${a[1]} ${a[0]}: ${JSON.stringify(r.tresc).slice(0, 300)}`);
    return r.tresc;
  };

  let licznik = 0;
  async function nowyPlan({ oneRM = 100 as number | null, widelki = { od: 8, do: 12, startKg: 60 } as object | null, zmien = (_p: any) => {} } = {}) {
    const planId = (await ok("/api/plany", "POST", { klient: `Jan Przykładowy ${++licznik}`, wersja: 1 })).zapisany.id;
    const { plan } = (await ok(`/api/plany/${planId}`)).zapisany;
    plan.sloty[0].cwiczenieId = CW;
    plan.serieMaksymalne = oneRM ? [{ cwiczenieId: CW, ciezar: oneRM, powtorzenia: 1 }] : [];
    zmien(plan);
    await ok(`/api/plany/${planId}`, "PUT", { plan, dataStartu: null, status: "szkic" });
    if (widelki) await wlacz(planId, widelki);
    const teraz = (await ok(`/api/plany/${planId}`)).zapisany.plan;
    await ok(`/api/plany/${planId}`, "PUT", { plan: teraz, dataStartu: null, status: "wysłany" });
    const token = (await ok(`/api/plany/${planId}/link`, "POST")).token;
    return { planId, token };
  }
  const wlacz = (planId: string, widelki: object | null, positionId = "D1-S01") =>
    ok(`/api/plany/${planId}/tygodnie`, "POST", { tryb: "widelki", positionId, widelki });
  const obraz = (planId: string) => ok(`/api/plany/${planId}`);
  const ciezary = async (planId: string, positionId = "D1-S01") =>
    (await obraz(planId)).wynik.tygodnie.map((t: any) => t.sloty.find((s: any) => s.positionId === positionId).ciezar);
  const seria = (token: string, tydzien: number, kg: number, powt: number[], feedback?: string) =>
    ok(`/api/klient/${token}/odczucie`, "POST", { positionId: "D1-S01", tydzien,
      serie: powt.map((powtorzenia) => ({ ciezar: kg, powtorzenia })), ...(feedback ? { feedback } : {}) });
  const naTelefonie = async (token: string, tydzien: number) =>
    (await ok(`/api/klient/${token}`)).tygodnie.find((t: any) => t.tydzien === tydzien).dni[0].cwiczenia[0];
  const bezCzasu = (plan: any) => JSON.parse(JSON.stringify(plan));

  before(async () => {
    const port = await wolnyPort();
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _a, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], { cwd: KONSOLA, stdio: "ignore",
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "test.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie") } });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) return; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 100));
    }
  });
  after(async () => { await zatrzymaj(konsola); await usunKatalog(KATALOG); });

  test("serie z telefonu podnoszą i obniżają ciężar, a 1RM stoi w miejscu", async () => {
    const { planId, token } = await nowyPlan();
    assert.deepEqual(await ciezary(planId), [60, 60, 60, 60, 60, 60]);
    await seria(token, 1, 60, [12, 12, 12]);
    assert.deepEqual(await ciezary(planId), [60, 62.5, 62.5, 62.5, 62.5, 62.5]);
    const t2 = await naTelefonie(token, 2);
    assert.deepEqual([t2.ciezar, t2.widelki.rodzaj, t2.widelki.cel, t2.widelki.ostatnio.ciezar], [62.5, "gora", [8, 8, 8], 60]);
    await seria(token, 2, 62.5, [6, 6, 6], "za trudne");
    assert.equal((await ciezary(planId))[2], 60);
    const { plan } = (await obraz(planId)).zapisany;
    assert.deepEqual(plan.serieMaksymalne, [{ cwiczenieId: CW, ciezar: 100, powtorzenia: 1 }]);
    for (const t of [1, 2]) assert.ok(!("sygnalCiezaru" in plan.sloty[0].tygodnie[t]) && !("wliczoneW1RM" in plan.sloty[0].tygodnie[t]));
    // Klient kasuje serie z T2 — ciężar wraca do tego, co wynika z T1.
    await ok(`/api/klient/${token}/odczucie`, "POST", { positionId: "D1-S01", tydzien: 2, serie: [], feedback: null });
    assert.equal((await ciezary(planId))[2], 62.5);
  });

  test("zapisy z kolejki w innej kolejności — ten sam ciężar", async () => {
    const treningi: [number, number, number[]][] = [[1, 60, [12, 12, 12]], [2, 62.5, [12, 12, 12]], [3, 65, [7, 7, 7]]];
    const wyniki = [];
    for (const kolejnosc of [[0, 1, 2], [2, 0, 1], [2, 1, 0]]) {
      const { planId, token } = await nowyPlan();
      for (const i of kolejnosc) await seria(token, ...treningi[i]!);
      wyniki.push(await ciezary(planId));
    }
    assert.deepEqual(wyniki[1], wyniki[0]);
    assert.deepEqual(wyniki[2], wyniki[0]);
    assert.deepEqual(wyniki[0], [60, 62.5, 65, 65, 65, 65]);
  });

  test("„Zakończ trening” bez wpisanych serii niczego nie zmienia", async () => {
    const { planId, token } = await nowyPlan();
    await ok(`/api/klient/${token}/dzien`, "POST", { dzien: 1, tydzien: 1 });
    await seria(token, 2, 60, [12, 12, 12]);
    assert.deepEqual((await ciezary(planId)).slice(0, 3), [60, 60, 62.5]);
  });

  test("bez 1RM: pierwsza seria je ustala, druga z tego samego treningu poprawia, kolejne tygodnie nie", async () => {
    for (const widelki of [{ od: 8, do: 12 }, { od: 8, do: 12, startKg: 50 }]) {
      const { planId, token } = await nowyPlan({ oneRM: null, widelki });
      await seria(token, 1, 50, [10]);
      const po1 = (await obraz(planId)).zapisany.plan.serieMaksymalne[0].ciezar;
      assert.ok(po1 > 60, `1RM ${po1}`);
      await seria(token, 1, 55, [10, 10, 9]);
      const po2 = (await obraz(planId)).zapisany.plan.serieMaksymalne[0].ciezar;
      assert.ok(po2 > po1);
      await seria(token, 2, 60, [10, 10, 9]);
      assert.equal((await obraz(planId)).zapisany.plan.serieMaksymalne[0].ciezar, po2);
      assert.deepEqual((await ciezary(planId)).slice(1, 3), [55, 60]);
    }
  });

  test("włączenie i wyłączenie przywraca plan bez różnic", async () => {
    const { planId } = await nowyPlan({ widelki: null, zmien: (p) => {
      Object.assign(p.sloty[0], { trybCiezaru: "licz z RPE", przesunieciePowtorzen: 1, tygodnie: { 1: { serie: 4, rpe: 7 }, 2: { powtorzenia: 9 }, 3: {} } });
    } });
    const przed = bezCzasu(await obraz(planId));
    await wlacz(planId, { od: 6, do: 10, startKg: 70 });
    const w = await obraz(planId);
    assert.deepEqual(w.wynik.tygodnie.map((t: any) => [t.sloty[0].serie, t.sloty[0].rpe, t.sloty[0].ciezar]), Array(6).fill([3, 8, 70]));
    assert.ok(w.zmianyDlaKlienta, "wysłany plan — zmiana czeka na „Zatwierdź”");
    assert.match(JSON.stringify(w), /widełki 6–10/);
    await wlacz(planId, null);
    const po = bezCzasu(await obraz(planId));
    assert.deepEqual(po.zapisany.plan, przed.zapisany.plan);
    assert.deepEqual(po.wynik, przed.wynik);
    assert.equal(po.zmianyDlaKlienta ?? null, null, "nie ma na co czekać");
  });

  test("włączone po T1: T1 jak był, od T2 ciężar klienta; wyłączone po T2: dalej plan sprzed „W”", async () => {
    const { planId, token } = await nowyPlan({ widelki: null });
    const plan0 = (await obraz(planId)).wynik.tygodnie[0].sloty[0];
    await seria(token, 1, plan0.ciezar, [plan0.powtorzenia, plan0.powtorzenia, plan0.powtorzenia], "OK");
    const przed = await ciezary(planId);
    await wlacz(planId, { od: 8, do: 12 });
    const s = (await obraz(planId)).zapisany.plan.sloty[0];
    assert.deepEqual(s.widelki, { od: 8, do: 12, startKg: plan0.ciezar, odTygodnia: 2 });
    assert.deepEqual(await ciezary(planId), Array(6).fill(plan0.ciezar));
    // Zmiana czeka na zatwierdzenie — klient trenuje w starej wersji, wynik i tak trafia do widełek.
    await seria(token, 2, plan0.ciezar, [12, 12, 12]);
    assert.equal((await ciezary(planId))[2], plan0.ciezar + 2.5);
    await ok(`/api/plany/${planId}/zatwierdz`, "POST", {});
    assert.equal((await naTelefonie(token, 3)).ciezar, plan0.ciezar + 2.5);
    await wlacz(planId, null);
    const po = await obraz(planId);
    assert.equal(po.zapisany.plan.sloty[0].widelki.doTygodnia, 2);
    assert.deepEqual((await ciezary(planId)).slice(3), przed.slice(3));
  });

  test("▲▼ zabiera widełki i wyniki razem z ćwiczeniem — także w wersji klienta", async () => {
    const { planId, token } = await nowyPlan({ zmien: (p) => { p.sloty[1].cwiczenieId = "EX-0010"; } });
    await seria(token, 1, 60, [12, 12, 12]);
    await ok(`/api/plany/${planId}/przenies`, "POST", { positionId: "D1-S01", kierunek: "dol" });
    assert.equal((await ciezary(planId, "D1-S02"))[1], 62.5);
    assert.equal((await naTelefonie(token, 2)).ciezar, 62.5, "klient widzi jeszcze stary układ");
    await seria(token, 2, 62.5, [12, 12, 12]);
    assert.equal((await ciezary(planId, "D1-S02"))[2], 65);
    assert.equal((await naTelefonie(token, 3)).ciezar, 65);
  });

  test("„Resetuj plan” zaczyna widełki od T1", async () => {
    const { planId, token } = await nowyPlan({ widelki: null });
    await seria(token, 1, 60, [10, 10, 10]);
    await wlacz(planId, { od: 8, do: 12 });
    await ok(`/api/plany/${planId}/zatwierdz`, "POST", {});
    await seria(token, 2, 60, [12, 12, 12]);
    await ok(`/api/plany/${planId}/reset`, "POST", {});
    const slot = (await obraz(planId)).zapisany.plan.sloty[0];
    assert.deepEqual(slot.widelki, { od: 8, do: 12, startKg: 60 });
    assert.ok(Object.values(slot.tygodnie).every((t: any) => t.wynikWidelek === undefined));
    assert.deepEqual(await ciezary(planId), Array(6).fill(60));
  });

  test("nowy cykl startuje z ciężaru po ostatnim tygodniu", async () => {
    const { planId, token } = await nowyPlan();
    for (let t = 1; t <= 5; t++) await seria(token, t, 60, [10, 10, 10]);
    await seria(token, 6, 60, [12, 12, 12]);
    const kopia = (await ok(`/api/plany/${planId}/kopia`, "POST", { wersja: 2 })).zapisany;
    assert.deepEqual(kopia.plan.sloty[0].widelki, { od: 8, do: 12, startKg: 62.5 });
    assert.ok(Object.values(kopia.plan.sloty[0].tygodnie).every((t: any) => t.wynikWidelek === undefined));
    assert.deepEqual(await ciezary(kopia.id), Array(6).fill(62.5));
  });

  test("„+2,5 kg” z historii ćwiczenia wpisuje ciężar w najbliższy tydzień, 1RM zostaje", async () => {
    const { planId, token } = await nowyPlan();
    await seria(token, 1, 60, [10, 10, 10]);
    const p = await ok(`/api/plany/${planId}/1rm-podglad`, "POST", { cwiczenieId: CW, kg: 2.5 });
    assert.deepEqual(p.wiersze.slice(0, 3).map((w: any) => [w.zrobiony, w.przed, w.po]), [[true, 60, 60], [false, 60, 62.5], [false, 60, 62.5]]);
    await ok(`/api/plany/${planId}/1rm-od-teraz`, "POST", { cwiczenieId: CW, oneRM: p.oneRM, kg: 2.5, zatwierdz: true });
    const { plan } = (await obraz(planId)).zapisany;
    assert.equal(plan.sloty[0].tygodnie[2].ciezarOverride, 62.5);
    assert.deepEqual(plan.serieMaksymalne, [{ cwiczenieId: CW, ciezar: 100, powtorzenia: 1 }]);
    assert.equal((await naTelefonie(token, 2)).ciezar, 62.5);
  });

  test("wyłączone, trening zwykłym planem, włączone znowu: zrobione tygodnie bez zmian, dalej od ciężaru klienta", async () => {
    const { planId, token } = await nowyPlan();
    await seria(token, 1, 60, [10, 10, 10]);
    await wlacz(planId, null);
    await ok(`/api/plany/${planId}/zatwierdz`, "POST", {});
    await seria(token, 2, 80, [5, 5, 5]);
    await seria(token, 3, 80, [5, 5, 5]);
    const wiersz = async (t: number) => {
      const x = (await obraz(planId)).wynik.tygodnie[t - 1].sloty[0];
      return [x.serie, x.powtorzenia, x.rpe, x.ciezar];
    };
    const przed = [await wiersz(1), await wiersz(2), await wiersz(3)];
    await wlacz(planId, { od: 6, do: 10 });
    assert.deepEqual([await wiersz(1), await wiersz(2), await wiersz(3)], przed);
    assert.deepEqual((await ciezary(planId)).slice(3), [80, 80, 80]);
    await ok(`/api/plany/${planId}/zatwierdz`, "POST", {});
    await seria(token, 4, 80, [10, 10, 10]);
    assert.equal((await ciezary(planId))[4], 82.5);
    // Wyłączone bez kolejnego treningu wraca do poprzedniego, zamkniętego odcinka.
    await wlacz(planId, null);
    const w = (await obraz(planId)).zapisany.plan.sloty[0].widelki;
    assert.deepEqual([w.odTygodnia, w.doTygodnia, w.wczesniejsze.length], [4, 4, 1]);
    assert.deepEqual([await wiersz(1), await wiersz(2), await wiersz(3)], przed);
    // Nowy cykl: po wyłączonych nic nie zostaje.
    const kopia = (await ok(`/api/plany/${planId}/kopia`, "POST", { wersja: 2 })).zapisany.plan.sloty[0];
    assert.ok(!("widelki" in kopia) && !("przedWidelkami" in kopia));
  });

  test("włączone po podmianie: ciężar nowego ćwiczenia; ciężar startowy da się poprawić, póki klient nie zaczął", async () => {
    const { planId, token } = await nowyPlan({ widelki: null });
    await seria(token, 1, 65, [8, 8, 8]);
    const { plan } = (await obraz(planId)).zapisany;
    for (const t of [2, 3, 4, 5, 6]) (plan.sloty[0].tygodnie[t] ??= {}).cwiczenieIdOverride = "EX-0010";
    await ok(`/api/plany/${planId}`, "PUT", { plan, dataStartu: null, status: "wysłany" });
    await ok(`/api/plany/${planId}/zatwierdz`, "POST", {});
    await seria(token, 2, 80, [8, 8, 8]);
    await wlacz(planId, { od: 8, do: 12 });
    assert.deepEqual((await ciezary(planId)).slice(2), [80, 80, 80, 80]);
    await wlacz(planId, { od: 8, do: 12, startKg: 90 });
    assert.deepEqual((await ciezary(planId)).slice(2), [90, 90, 90, 90]);
    await ok(`/api/plany/${planId}/zatwierdz`, "POST", {});
    await seria(token, 3, 90, [9, 9, 9]);
    const p = await ok(`/api/plany/${planId}/widelki-podglad`, "POST", { positionId: "D1-S01", widelki: { od: 8, do: 12 } });
    assert.equal(p.zWynikiem, true);
    await wlacz(planId, { od: 8, do: 12, startKg: 40 });
    assert.equal((await ciezary(planId))[3], 90, "klient już zaczął — start niczego nie zmienia");
  });

  test("inny zakres po wyłączeniu nie rusza zrobionych tygodni; włącz i wyłącz bez treningu niczego nie zmienia", async () => {
    const { planId, token } = await nowyPlan();
    await seria(token, 1, 60, [10, 9, 8]);
    await seria(token, 2, 60, [11, 10, 10]);
    await wlacz(planId, null);
    await ok(`/api/plany/${planId}/zatwierdz`, "POST");
    const przed = await obraz(planId);
    await wlacz(planId, { od: 4, do: 6 });
    const w = await obraz(planId);
    const tydz = (o: any, i: number) => { const x = o.wynik.tygodnie[i].sloty[0]; return [x.serie, x.powtorzenia, x.ciezar, x.widelki?.od, x.widelki?.do]; };
    for (const i of [0, 1]) assert.deepEqual(tydz(w, i), tydz(przed, i), `T${i + 1}`);
    assert.deepEqual(tydz(w, 2), [3, 5, 60, 4, 6]);
    await wlacz(planId, null);
    const po = await obraz(planId);
    assert.deepEqual(po.zapisany.plan, przed.zapisany.plan);
    assert.equal(po.zmianyDlaKlienta, null);
  });

  test("trening dokładnie według planu, potem „W” i „Wyłącz” — pasek „Zatwierdź” znika", async () => {
    const { planId, token } = await nowyPlan({ widelki: null });
    const t1 = (await naTelefonie(token, 1));
    await seria(token, 1, t1.ciezar, Array(t1.serie).fill(t1.powtorzenia));
    assert.equal((await obraz(planId)).zmianyDlaKlienta, null);
    await wlacz(planId, { od: 8, do: 12 });
    assert.equal((await obraz(planId)).zmianyDlaKlienta.liczba, 1);
    await wlacz(planId, null);
    assert.equal((await obraz(planId)).zmianyDlaKlienta, null);
  });

  test("wyłączone widełki, potem „Resetuj plan” — nie zostaje pasek bez zmian", async () => {
    const { planId, token } = await nowyPlan({ widelki: null });
    await wlacz(planId, { od: 8, do: 12, startKg: 60 });
    await seria(token, 1, 60, [10, 9, 8]);
    await wlacz(planId, null);
    await ok(`/api/plany/${planId}/reset`, "POST", {});
    assert.equal((await obraz(planId)).zmianyDlaKlienta, null);
  });

  test("włączone i wyłączone przy innej czekającej zmianie nie zostawia zmiany bez treści", async () => {
    const { planId, token } = await nowyPlan({ widelki: null, zmien: (p) => { p.sloty[1].cwiczenieId = "EX-0010"; } });
    await seria(token, 1, 60, [8, 8, 8]);
    await wlacz(planId, { od: 8, do: 12 });
    await wlacz(planId, null);
    assert.equal((await obraz(planId)).zmianyDlaKlienta ?? null, null);
  });

  test("odmowy po polsku", async () => {
    const { planId } = await nowyPlan({ widelki: null, zmien: (p) => { p.sloty[1].cwiczenieId = "EX-0001"; } });
    const proba = async (widelki: unknown, positionId = "D1-S01") => {
      const r = await zapytaj(`/api/plany/${planId}/tygodnie`, "POST", { tryb: "widelki", positionId, widelki });
      assert.equal(r.kod, 400, JSON.stringify(widelki));
      return r.tresc.blad as string;
    };
    assert.match(await proba({ od: 8, do: 9 }), /co najmniej o 2/);
    assert.match(await proba({ od: 8, do: 40 }), /od 1 do 20/);
    assert.match(await proba({ od: 8, do: 12, startKg: "abc" }), /Ciężar startowy/);
    assert.match(await proba({ od: 8, do: 12 }, "D5-S12"), /Nie ma takiego ćwiczenia/);
    const plan = (await obraz(planId)).zapisany.plan;
    for (const zle of [{ widelki: { od: 12, do: 8 } }, { widelki: { od: 8, do: 12, wczesniejsze: [{ od: 1 }] } },
      { przedWidelkami: { 2: { serie: "dużo", rpe: 99 } } }]) {
      const popsuty = structuredClone(plan);
      Object.assign(popsuty.sloty[0], zle);
      assert.equal((await zapytaj(`/api/plany/${planId}`, "PUT", { plan: popsuty, status: "szkic" })).kod, 400, JSON.stringify(zle));
    }
    // Literówka w liczbie serii nie może zamknąć dostępu do planu.
    plan.sloty[0].widelki = { od: 8, do: 12 };
    plan.sloty[0].tygodnie = { 1: { serie: 1e10 } };
    await zapytaj(`/api/plany/${planId}`, "PUT", { plan, status: "szkic" });
    assert.equal((await zapytaj(`/api/plany/${planId}`)).kod, 200);
  });
});
