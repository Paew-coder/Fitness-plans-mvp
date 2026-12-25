/**
 * Kolejka zapisów w telefonie klienta (25.12.2026, etap stabilizacji).
 *
 * Trener: „klient powinien zawsze wiedzieć, czy trening został zapisany,
 * oczekuje na synchronizację, czy wystąpił błąd”. Przegląd odtworzył utratę
 * treningu przy pełnej pamięci telefonu; tu ten i pozostałe scenariusze.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore — moduł przeglądarki, zwykły JavaScript
import { nalozCzekajace, scalSerie, utworzKolejke } from "../public/klient/zapis.js";

const TOKEN = "token-testowy";
const KLUCZ = `kolejka-${TOKEN}`;

/** `localStorage` z limitem znaków — jak w telefonie, przekroczenie rzuca. */
function pamiec(limit = Infinity, start: Record<string, string> = {}) {
  const m = new Map(Object.entries(start));
  return {
    m, limit,
    getItem: (k: string) => m.get(k) ?? null,
    setItem(k: string, v: string) {
      const reszta = [...m].filter(([x]) => x !== k).reduce((a, [x, y]) => a + x.length + y.length, 0);
      if (reszta + k.length + v.length > this.limit) throw new DOMException("pełna", "QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k: string) => { m.delete(k); },
  };
}
const json = (dane: unknown, status = 200) => new Response(JSON.stringify(dane), { status });
/** Serwer z listą przyjętych zapisów; `odpowiedz` decyduje o każdym. */
function serwer(odpowiedz: (sciezka: string, dane: any, ktory: number) => Response | Promise<Response> = () => json({ planId: "p1" })) {
  const przyjete: { sciezka: string; dane: any }[] = [];
  let proby = 0;
  return {
    przyjete, get proby() { return proby; },
    pobierz: async (url: string, o: any) => {
      const sciezka = url.replace(`/api/klient/${TOKEN}`, "");
      const dane = JSON.parse(o.body);
      const odp = await odpowiedz(sciezka, dane, ++proby);
      if (odp.ok) przyjete.push({ sciezka, dane });
      return odp;
    },
  };
}
const brakSieci = () => { throw new TypeError("Failed to fetch"); };
const seria = (n: number, positionId = "D1-S01") =>
  ({ sciezka: "/odczucie", dane: { planId: "p1", positionId, tydzien: 1, serie: Array.from({ length: n }, () => ({ ciezar: 60, powtorzenia: 8 })) } });

test("pełna pamięć: zwalnia miejsce i zapis czeka w telefonie", async () => {
  const m = pamiec(1200, { "historia-inny": "x".repeat(1100) });
  const s = serwer();
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz,
    zwolnij: () => m.m.delete("historia-inny") });
  assert.equal(k.dodaj(seria(1)), true);
  assert.equal(JSON.parse(m.m.get(KLUCZ)!).length, 1);
  assert.deepEqual(await k.wyslij(), { wyslane: true, odrzucone: 0 });
  assert.equal(s.przyjete.length, 1);
});

test("pamięć pełna bez ratunku: zapis i tak dochodzi do serwera, a stan mówi, że jest tylko w aplikacji", async () => {
  const s = serwer();
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(0), pobierz: s.pobierz });
  assert.equal(k.dodaj(seria(1)), false);
  k.dodaj({ sciezka: "/dzien", dane: { planId: "p1", dzien: 1, tydzien: 1 } });
  assert.deepEqual([k.stan().czeka, k.stan().ulotnych], [2, 2]);
  await k.wyslij();
  assert.deepEqual(s.przyjete.map((x) => x.sciezka), ["/odczucie", "/dzien"]);
  assert.equal(k.stan().czeka, 0);
});

test("miejsce wróciło: zapisy z otwartej aplikacji przechodzą do pamięci telefonu, po kolei", async () => {
  const m = pamiec(0);
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: brakSieci });
  k.dodaj(seria(1));
  m.limit = Infinity;
  k.dodaj(seria(2));
  assert.equal(k.stan().ulotnych, 0);
  assert.deepEqual(JSON.parse(m.m.get(KLUCZ)!).map((z: any) => z.dane.serie.length), [1, 2]);
});

test("brak sieci: nic nie ginie, po powrocie wszystko idzie w kolejności", async () => {
  let siec = false;
  const s = serwer(() => (siec ? json({ planId: "p1" }) : brakSieci()));
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: s.pobierz });
  for (const n of [1, 2, 3]) k.dodaj(seria(n));
  assert.equal((await k.wyslij()).wyslane, false);
  assert.deepEqual([k.stan().czeka, k.stan().przyczyna], [3, "siec"]);
  siec = true;
  assert.equal((await k.wyslij()).wyslane, true);
  assert.deepEqual(s.przyjete.map((x) => x.dane.serie.length), [1, 2, 3]);
});

test("zamknięcie aplikacji przed wysłaniem: następne otwarcie wysyła", async () => {
  const m = pamiec();
  utworzKolejke({ token: TOKEN, magazyn: m, pobierz: brakSieci }).dodaj(seria(2));
  const s = serwer();
  await utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz }).wyslij();
  assert.equal(s.przyjete.length, 1);
  assert.equal(m.m.has(KLUCZ), false);
});

test("zadania z poprzedniej wersji aplikacji (bez id) wychodzą po aktualizacji", async () => {
  const s = serwer();
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(Infinity, { [KLUCZ]: JSON.stringify([seria(1), seria(1), seria(2)]) }), pobierz: s.pobierz });
  await k.wyslij();
  assert.equal(s.przyjete.length, 3);
  assert.equal(k.stan().czeka, 0);
});

test("szybkie zapisy w trakcie wysyłania: każdy raz, po kolei; plan z serwera dopiero po ostatnim", async () => {
  const widoki: any[] = [];
  const s = serwer(async (_, __, ktory) => { await new Promise((g) => setTimeout(g, 5)); return json({ planId: "p1", ktory }); });
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: s.pobierz, nowyWidok: (w: any) => widoki.push(w) });
  const proby = [];
  for (const n of [1, 2, 3, 4, 5]) { k.dodaj(seria(n)); proby.push(k.wyslij()); await new Promise((g) => setTimeout(g, 2)); }
  await Promise.all(proby);
  assert.deepEqual(s.przyjete.map((x) => x.dane.serie.length), [1, 2, 3, 4, 5]);
  assert.deepEqual(widoki.map((w) => w.ktory), [5]);
});

test("dwie karty z jedną kolejką: druga nie wyrzuca zapisu, którego nikt nie wysłał", async () => {
  const m = pamiec();
  let odblokuj = () => {};
  const wolna = serwer(() => new Promise<Response>((g) => { odblokuj = () => g(json({ planId: "p1" })); }));
  const a = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: wolna.pobierz });
  a.dodaj(seria(1));
  const trwa = a.wyslij();
  await new Promise((g) => setTimeout(g, 5));
  // Druga karta wysyła to samo, a potem klient dopisuje kolejny zapis.
  const s = serwer();
  const b = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz });
  await b.wyslij();
  b.dodaj(seria(1, "D1-S02"));
  odblokuj();
  await new Promise((g) => setTimeout(g, 5));
  odblokuj();
  await trwa;
  assert.ok([...s.przyjete, ...wolna.przyjete].some((x) => x.dane.positionId === "D1-S02"));
});

test("odmowa serwera: zapis schodzi z kolejki, powód zostaje do potwierdzenia — także po ponownym otwarciu", async () => {
  const m = pamiec();
  const s = serwer((_, d) => (d.positionId === "D1-S01" ? json({ blad: "Nie ma takiego ćwiczenia" }, 400) : json({ planId: "p1" })));
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz });
  k.dodaj(seria(1)); k.dodaj(seria(1, "D1-S02"));
  assert.deepEqual(await k.wyslij(), { wyslane: true, odrzucone: 1 });
  const potem = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz });
  assert.deepEqual(potem.stan().niezapisane.map((n: any) => [n.powod, n.dane.positionId]), [["Nie ma takiego ćwiczenia", "D1-S01"]]);
  potem.potwierdzNiezapisane();
  assert.deepEqual(potem.stan().niezapisane, []);
});

for (const [nazwa, odp] of [
  ["strona logowania wi-fi z kodem 200", () => new Response("<html>Zaloguj się</html>", { status: 200 })],
  ["503 od serwera pośredniego", () => new Response("Service Unavailable", { status: 503 })],
  ["429 — za dużo żądań", () => json({ blad: "Zwolnij" }, 429)],
  ["404 bez naszej treści", () => new Response("not found", { status: 404 })],
] as const) {
  test(`${nazwa}: trening nie jest uznany za zapisany ani za odrzucony`, async () => {
    const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: serwer(odp).pobierz });
    k.dodaj(seria(1));
    assert.deepEqual(await k.wyslij(), { wyslane: false, odrzucone: 0 });
    assert.equal(k.stan().czeka, 1);
  });
}

test("nieaktualny link: niewysłany trening zostaje w telefonie", async () => {
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(),
    pobierz: serwer(() => json({ blad: "Link nieaktualny.", linkNieaktualny: true }, 404)).pobierz });
  k.dodaj(seria(1));
  await k.wyslij();
  assert.deepEqual([k.stan().czeka, k.stan().przyczyna], [1, "link"]);
});

test("zapis, na którym serwer się wywraca, nie zatrzymuje reszty i nie zmienia kolejności", async () => {
  const s = serwer((_, d) => (d.positionId === "D1-S01" ? json({ blad: "błąd" }, 500) : json({ planId: "p1" })));
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: s.pobierz });
  k.dodaj(seria(1)); k.dodaj(seria(2)); k.dodaj(seria(1, "D1-S02"));
  k.dodaj({ sciezka: "/dzien", dane: { planId: "p1", dzien: 1, tydzien: 1 } });
  assert.equal((await k.wyslij()).wyslane, false);
  assert.deepEqual(s.przyjete.map((x) => x.dane.positionId), ["D1-S02"]);
  assert.equal(s.proby, 2, "druga lista serii tego ćwiczenia czeka za pierwszą");
  assert.deepEqual(k.zadania().map((z: any) => z.dane.serie?.length ?? z.sciezka), [1, 2, "/dzien"]);
});

test("serwer milczy: po limicie czasu zapis czeka dalej, kolejka się nie zawiesza", async () => {
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), czas: 20,
    pobierz: (_: string, o: any) => new Promise((_g, b) => { o.signal.addEventListener("abort", () => b(o.signal.reason)); }) });
  k.dodaj(seria(1));
  assert.equal((await k.wyslij()).wyslane, false);
  assert.equal(k.stan().czeka, 1);
});

test("uszkodzona kolejka nie blokuje następnych zapisów i nie jest kasowana bez śladu", async () => {
  const m = pamiec(Infinity, { [KLUCZ]: '[{"sciezka":"/odcz' });
  const s = serwer();
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz });
  k.dodaj(seria(1));
  await k.wyslij();
  assert.equal(s.przyjete.length, 1);
  assert.ok(m.m.has(`${KLUCZ}-uszkodzona`));
});

test("widok z serwera z tym, co jeszcze czeka: serie, ocena, notatka i koniec dnia zostają na ekranie", () => {
  const widok = () => ({ planId: "p1", resetOd: null, tygodnie: [{ tydzien: 1, dni: [{ dzien: 1, ukonczony: false, topSety: [],
    cwiczenia: [{ positionId: "D1-S01", feedback: null, serieWykonane: null }, { positionId: "D1-S02", feedback: null, serieWykonane: null }] }] }] });
  const w: any = nalozCzekajace(widok(), [
    seria(2),
    { sciezka: "/odczucie", dane: { planId: "p1", resetOd: null, positionId: "D1-S01", tydzien: 1, feedback: "za trudne" } },
    { sciezka: "/notatka", dane: { planId: "p1", positionId: "D1-S02", tydzien: 1, tekst: "ok" } },
    { sciezka: "/dzien", dane: { planId: "p1", dzien: 1, tydzien: 1 } },
  ]);
  const [a, b] = w.tygodnie[0].dni[0].cwiczenia;
  assert.deepEqual([a.serieWykonane.length, a.feedback, b.notatka, b.feedback, w.tygodnie[0].dni[0].ukonczony],
    [2, "za trudne", "ok", "OK", true]);
  // Zapis z innego cyklu albo sprzed resetu nie wchodzi na ten plan.
  const obcy: any = nalozCzekajace(widok(), [{ ...seria(2), dane: { ...seria(2).dane, planId: "p0" } },
    { ...seria(2), dane: { ...seria(2).dane, resetOd: "2026-01-01" } }]);
  assert.equal(obcy.tygodnie[0].dni[0].cwiczenia[0].serieWykonane, null);
});

test("dwa urządzenia: zmienia się tylko to, co klient ruszył na tym ekranie", () => {
  const [a, b, c, d] = [[60, 8], [60, 7], [55, 8], [50, 10]].map(([ciezar, powtorzenia]) => ({ ciezar, powtorzenia }));
  const pusta = { ciezar: null, powtorzenia: null };
  assert.deepEqual(scalSerie([], [a], []), [a]);
  assert.deepEqual(scalSerie([a], [a, pusta, c], [a, b]), [a, b, c], "seria z drugiego urządzenia zostaje");
  assert.deepEqual(scalSerie([a], [d], [a, b]), [d, b], "poprawka pierwszej nie rusza drugiej");
  assert.deepEqual(scalSerie([a, b], [a], [a, b]), [a], "cofnięcie serii dalej ją kasuje");
  assert.deepEqual(scalSerie([a], [a, c], [a, b]), [a, c], "ta sama seria w obu miejscach — później wysłana");
  assert.deepEqual(scalSerie([], [a], [a]), [a], "ponowiony zapis niczego nie dubluje");
});
