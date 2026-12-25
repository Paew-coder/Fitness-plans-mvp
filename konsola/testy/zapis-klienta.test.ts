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
import { bezOdrzuconych, nalozCzekajace, scalSerie, utworzKolejke } from "../public/klient/zapis.js";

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

// ── poprawki po przeglądzie (25.12.2026) ─────────────────────────────

const p60 = { ciezar: 60, powtorzenia: 8 }, p800 = { ciezar: 60, powtorzenia: 800 }, pusta = { ciezar: null, powtorzenia: null };
const lista = (serie: unknown[], bylo: unknown[]) =>
  ({ sciezka: "/odczucie", dane: { planId: "p1", positionId: "D1-S01", tydzien: 1, serie, bylo } });
/** Serwer, który nie przyjmuje serii z 800 powtórzeniami. */
const wybredny = () => serwer((_, d) => ((d.serie ?? []).some((x: any) => x.powtorzenia > 600)
  ? json({ blad: "Seria 1: za dużo powtórzeń" }, 400) : json({ planId: "p1" })));

test("ponowienie niesie to samo `idZapisu`, więc serwer pozna, że to jeden zapis; starsze zadania go nie mają", async () => {
  const wyslane: any[] = [];
  let odpowiada = false;
  const m = pamiec(Infinity, { [KLUCZ]: JSON.stringify([seria(1, "D1-S09")]) });
  const k = utworzKolejke({ token: TOKEN, magazyn: m,
    pobierz: async (_: string, o: any) => { wyslane.push(JSON.parse(o.body)); if (!odpowiada && wyslane.length > 1) brakSieci(); return json({ planId: "p1" }); } });
  k.dodaj(seria(1)); k.dodaj(seria(2));
  await k.wyslij();
  odpowiada = true;
  await k.wyslij();
  const [stare, pierwszy, ponowiony, drugi] = wyslane.map((x) => x.idZapisu);
  assert.equal(stare, undefined);
  assert.equal(typeof pierwszy, "string");
  assert.equal(ponowiony, pierwszy);
  assert.notEqual(drugi, pierwszy);
});

test("pamięć tylko do odczytu: wysłany zapis nie idzie w kółko", async () => {
  const m = pamiec();
  const s = serwer((_, __, ktory) => (ktory > 50 ? brakSieci() : json({ planId: "p1" })));
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz });
  k.dodaj(seria(1)); k.dodaj(seria(2));
  m.setItem = () => { throw new DOMException("tylko odczyt"); };
  m.removeItem = () => { throw new DOMException("tylko odczyt"); };
  await k.wyslij();
  assert.deepEqual(s.przyjete.map((x) => x.dane.serie.length), [1, 2]);
  assert.equal(k.stan().czeka, 0);
});

test("odmowy przy pełnej pamięci: każda na liście raz", async () => {
  const m = pamiec();
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: serwer(() => json({ blad: "nie" }, 400)).pobierz });
  k.dodaj(seria(1)); await k.wyslij();
  m.limit = 0;
  k.dodaj(seria(1, "D1-S02")); await k.wyslij();
  assert.deepEqual(k.stan().niezapisane.map((n: any) => n.dane.positionId), ["D1-S01", "D1-S02"]);
  k.potwierdzNiezapisane();
  assert.deepEqual(k.stan().niezapisane, []);
});

test("„Nie zapisano” znika, gdy klient poprawił wpis i poprawka doszła", async () => {
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: wybredny().pobierz });
  k.dodaj(lista([p800], [])); await k.wyslij();
  assert.equal(k.stan().niezapisane.length, 1);
  k.dodaj(lista([p60], [p800])); await k.wyslij();
  assert.equal(k.stan().niezapisane.length, 0);
});

test("…ale nie znika po samej ocenie, po następnej serii ani po poprawieniu tylko jednej z dwóch", async () => {
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: wybredny().pobierz });
  k.dodaj(lista([p800], [])); k.dodaj(lista([p800, p800], [p800])); await k.wyslij();
  assert.deepEqual(k.stan().niezapisane.map((n: any) => n.numery), [[0, 1]]);
  k.dodaj({ sciezka: "/odczucie", dane: { planId: "p1", positionId: "D1-S01", tydzien: 1, feedback: "OK" } });
  k.dodaj(lista([p60, pusta, p60], [p60, pusta])); await k.wyslij();
  assert.equal(k.stan().niezapisane.length, 1);
  k.dodaj(lista([p60], [])); await k.wyslij();
  assert.deepEqual(k.stan().niezapisane.map((n: any) => n.numery), [[1]]);
  k.dodaj(lista([p60, p60], [p60])); await k.wyslij();
  assert.equal(k.stan().niezapisane.length, 0);
});

test("po odmowie karta nie udaje, że serwer ma odrzuconą serię", () => {
  assert.deepEqual(bezOdrzuconych([p60, p800], [p60]), [p60, pusta]);
  // Następny zapis z tej karty niesie wtedy także serię, która nie doszła.
  assert.deepEqual(scalSerie(bezOdrzuconych([p60], []), [p60, p60], []), [p60, p60]);
});

test("uszkodzona kolejka: klient dowiaduje się, że wcześniejsze wpisy przepadły", () => {
  const m = pamiec(Infinity, { [KLUCZ]: '[{"sciezka":"/odcz' });
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: brakSieci });
  k.stan();
  assert.deepEqual(k.stan().niezapisane.map((n: any) => n.opis), ["Wpisy zapamiętane w telefonie"]);
  assert.equal(utworzKolejke({ token: TOKEN, magazyn: m, pobierz: brakSieci }).stan().niezapisane.length, 1, "także po ponownym otwarciu");
});

const zKluczami = (m: ReturnType<typeof pamiec>) => Object.assign(m, { klucze: () => [...m.m.keys()] });
const STARY = "kolejka-poprzedni-link-1234", CUDZY = "kolejka-link-innej-osoby-9";

test("nowy link od trenera: wpisy spod starego wychodzą, po kolei i przed nowymi; cudze zostają", async () => {
  const cudze = JSON.stringify([{ id: "c", ...seria(9), dane: { ...seria(9).dane, planId: "p-inny" } }]);
  const m = zKluczami(pamiec(Infinity, { [STARY]: JSON.stringify([{ id: "a", ...seria(1) }, { id: "b", ...seria(2) }]),
    [CUDZY]: cudze, "kolejka-x-uszkodzona": "[{" }));
  const s = serwer();
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: s.pobierz });
  k.dodaj(seria(3));
  k.przejmijPoStarymLinku("p1");
  k.przejmijPoStarymLinku("p1");
  assert.equal(k.stan().czeka, 3);
  await k.wyslij();
  assert.deepEqual(s.przyjete.map((x) => x.dane.serie.length), [1, 2, 3]);
  assert.deepEqual([m.m.has(STARY), m.m.get(CUDZY)], [false, cudze]);
});

test("nowy link, a pamięć pełna: wpisy zostają pod starym, nic nie ginie", () => {
  const stare = JSON.stringify([{ id: "a", ...seria(1) }]);
  const m = zKluczami(pamiec(STARY.length + stare.length + 5, { [STARY]: stare }));
  const k = utworzKolejke({ token: TOKEN, magazyn: m, pobierz: brakSieci });
  k.przejmijPoStarymLinku("p1");
  assert.equal(m.m.get(STARY), stare);
  m.limit = Infinity;
  k.przejmijPoStarymLinku("p1");
  assert.deepEqual([k.stan().czeka, m.m.has(STARY)], [1, false]);
});

test("los pojedynczego zapisu i to, czy coś już wyszło", async () => {
  const k = utworzKolejke({ token: TOKEN, magazyn: pamiec(), pobierz: wybredny().pobierz });
  k.dodaj({ id: "dobry", ...lista([p60], []) }); k.dodaj({ id: "zly", ...lista([p800], [p60]) });
  const przed = k.zadania();
  assert.deepEqual([k.los("dobry"), k.wyszloZ(przed)], ["czeka", false]);
  await k.wyslij();
  assert.deepEqual([k.los("dobry"), k.los("zly"), k.wyszloZ(przed)], ["zapisane", "odrzucone", true]);
});
