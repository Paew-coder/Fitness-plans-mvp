/** Skrzynka „Od klientów” (24.12.2026) — co do niej trafia, a co z niej znika. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { skrzynkaOdKlientow, type DaneKlienta } from "../skrzynka-od-klientow.ts";

const TERAZ = new Date("2026-12-24T12:00:00Z");
const miejsce = { positionId: "p1", tydzien: 2, numer: 2, nazwa: "Przysiad", lp: "A1" };
const klient = (z: Partial<DaneKlienta> = {}): DaneKlienta => ({
  klientId: "k1", klient: "Jan Przykładowy", nazwaPlanu: "Jan Przykładowy 1.0", planId: "k1-1", przejrzane: null,
  notatki: [], nagrania: [], zaTrudne: [], ...z,
});

test("notatka bez odpowiedzi trafia do skrzynki; z odpowiedzią — nie", () => {
  const g = skrzynkaOdKlientow([klient({ notatki: [
    { ...miejsce, tekst: "boli kolano", data: "2026-12-23T10:00:00Z", odpowiedz: null },
    { ...miejsce, tydzien: 1, tekst: "ok", data: "2026-12-22T10:00:00Z", odpowiedz: "super" },
  ] })], TERAZ);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0]!.wpisy.map((w) => [w.rodzaj, w.tekst]), [["notatka", "boli kolano"]]);
});

test("„Przeczytane” zdejmuje notatki i oceny sprzed przejrzenia, nagrania zostają do komentarza", () => {
  const g = skrzynkaOdKlientow([klient({
    przejrzane: "2026-12-23T12:00:00Z",
    notatki: [{ ...miejsce, tekst: "stara", data: "2026-12-23T10:00:00Z", odpowiedz: null },
      { ...miejsce, tekst: "nowa", data: "2026-12-24T09:00:00Z", odpowiedz: null }],
    zaTrudne: [{ ...miejsce, data: "2026-12-23T11:00:00Z" }],
    nagrania: [{ ...miejsce, id: "n1", data: "2026-12-20T10:00:00Z", komentarz: null, ocena: null, odpowiedzi: [] }],
  })], TERAZ);
  assert.deepEqual(g[0]!.wpisy.map((w) => w.tekst ?? w.rodzaj), ["nowa", "nagranie"]);
});

test("nagranie z komentarzem, oceną albo odpowiedzią nie czeka", () => {
  const n = { ...miejsce, data: "2026-12-20T10:00:00Z", komentarz: null, ocena: null, odpowiedzi: [] as unknown[] };
  const g = skrzynkaOdKlientow([klient({ nagrania: [
    { ...n, id: "a", komentarz: "dobrze" }, { ...n, id: "b", ocena: "dobrze" }, { ...n, id: "c", odpowiedzi: [{}] },
  ] })], TERAZ);
  assert.deepEqual(g, []);
});

test("„za trudne” starsze niż 14 dni nie trafia do skrzynki", () => {
  const g = skrzynkaOdKlientow([klient({ zaTrudne: [
    { ...miejsce, data: "2026-12-01T10:00:00Z" }, { ...miejsce, tydzien: 3, data: "2026-12-20T10:00:00Z" },
  ] })], TERAZ);
  assert.deepEqual(g[0]!.wpisy.map((w) => w.tydzien), [3]);
});

test("klienci od najświeższego wpisu, wpisy w kliencie od najnowszego", () => {
  const g = skrzynkaOdKlientow([
    klient({ klientId: "a", notatki: [{ ...miejsce, tekst: "x", data: "2026-12-20T10:00:00Z", odpowiedz: null }] }),
    klient({ klientId: "b", notatki: [{ ...miejsce, tekst: "y", data: "2026-12-22T10:00:00Z", odpowiedz: null }],
      zaTrudne: [{ ...miejsce, data: "2026-12-23T10:00:00Z" }] }),
  ], TERAZ);
  assert.deepEqual(g.map((x) => x.klientId), ["b", "a"]);
  assert.deepEqual(g[0]!.wpisy.map((w) => w.rodzaj), ["za trudne", "notatka"]);
});
