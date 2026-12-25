/**
 * Ćwiczenia: lista dla konsoli, własne ćwiczenia trenera, poprawki do bazy,
 * karta z filmem i lista szablonów planów.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";

import { katalog } from "../../silnik/src/katalog.ts";
import { zwyczajowyTopSet } from "../../silnik/src/top-set.ts";
import { zGuma, type Cwiczenie } from "../../silnik/src/typy.ts";
import { filmyCwiczenia, idZLinkuYoutube, kartaPodgladu } from "../../silnik/src/wideo.ts";
import { BOJE, DWUBOJ, PAUZOWANE } from "../../silnik/src/szablon-boju.ts";
import { dodajWlasne, wczytajWlasne, zmienWlasne } from "../cwiczenia-wlasne.ts";
import { poprawCwiczenie, przywrocCwiczenie, uzycieCwiczenia } from "../poprawki-cwiczen.ts";
import { SZABLONY_BASE44 } from "../../silnik/src/dane/szablony.ts";
import * as magazyn from "../magazyn.ts";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";

/**
 * Lista ćwiczeń dla konsoli — liczona raz, wysyłana spakowana.
 *
 * Po imporcie bibliotek filmów (09.10.2026) to kilka tysięcy pozycji, ok.
 * 1 MB JSON-a; gzip schodzi do ok. 1/8 — ma znaczenie na iPadzie przez sieć
 * komórkową. BAZA i biblioteki nie zmieniają się w trakcie pracy serwera,
 * więc wynik trzymamy w pamięci (własne ćwiczenia trenera idą osobno).
 */
let listaCwiczen: { tresc: Buffer; gzip: Buffer } | null = null;

/*
 * Do każdego ćwiczenia dokładamy jedną informację, której nie ma w BAZIE:
 * czy TOP SET jest przy nim zwyczajowy. Reguła jest wiedzą trenera
 * i siedzi w silniku (`top-set.ts`) — przeglądarka nie ma jej powtarzać
 * u siebie, bo wtedy byłyby dwie listy i jedna z nich by się rozjechała.
 */
function cwiczenieDoListy(c: Cwiczenie) {
  const filmow = filmyCwiczenia(c.id).length;
  return {
    ...c,
    zwyczajowyTopSet: zwyczajowyTopSet(c.nazwa),
    // Pauzowane z własną progresją (02.10.2026) — konsola pokazuje „P”
    // i przestawia przy nich „G” między progresją pauzowaną a bojem.
    pauza: PAUZOWANE[c.id] ?? null,
    // Dwubój (16.10.2026) — konsola pokazuje „D” i procent zamiast RPE.
    dwuboj: DWUBOJ.has(c.id),
    // Bój główny z reguły (przysiady, martwe ciągi, bench) — „G” podświetlone.
    boj: BOJE.has(c.id),
    // Guma bez kilogramów (17.10.2026) — w kolumnie ciężaru „guma”.
    guma: zGuma(c),
    // Ile filmów do odtworzenia w aplikacji (osobno od BAZY). Same filmy
    // konsola bierze z `/api/karta-cwiczenia` dopiero przy podglądzie.
    filmow,
    // Ćwiczenie BAZY bez wpisu w filmach, ale z linkiem YouTube w arkuszu —
    // konsola i tak pokaże go w podglądzie (`kartaPodgladu`).
    ...(filmow === 0 && idZLinkuYoutube(c.film) ? { filmZArkusza: true } : {}),
    // Poprawione przez trenera (27.10.2026) — okienko pokazuje, co było w BAZIE.
    ...(c.poprawione ? { oryginal: oryginalDoListy(c.id) } : {}),
  };
}

function oryginalDoListy(id: string) {
  const o = katalog.oryginal(id);
  return o ? {
    nazwa: o.nazwa, kategoria: o.kategoria, kategorieDodatkowe: o.kategorieDodatkowe ?? [], part: o.part, coeff: o.coeff, progresja: o.progresja,
    skokKg: o.skokKg, jednostronne: o.jednostronne === true, naprzemienne: o.naprzemienne === true, film: o.film ?? "", uwagi: o.uwagi ?? null,
    guma: zGuma(o),
  } : null;
}

function wyslijListeCwiczen(req: IncomingMessage, res: ServerResponse): void {
  if (!listaCwiczen) {
    // Bez własnych ćwiczeń trenera — te idą osobno (`/api/cwiczenia-wlasne`),
    // bo zmieniają się w trakcie pracy, a ta lista jest liczona raz.
    const tresc = Buffer.from(JSON.stringify(katalog.wszystkie.filter((c) => !c.wlasne).map(cwiczenieDoListy)));
    listaCwiczen = { tresc, gzip: gzipSync(tresc) };
  }
  const gzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
  res.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    vary: "accept-encoding",
    ...(gzip ? { "content-encoding": "gzip" } : {}),
  });
  res.end(gzip ? listaCwiczen.gzip : listaCwiczen.tresc);
}

/** `/api/cwiczenia…`, `/api/cwiczenia-wlasne…`, `/api/karta-cwiczenia`, `/api/szablony`. */
export async function trasyCwiczen({ req, res, url, sciezka, trenerId, json, blad, cialo }: Zadanie): Promise<Wynik> {
  // ── katalog ćwiczeń ──────────────────────────────────────────────
  if (sciezka === "/api/cwiczenia") return wyslijListeCwiczen(req, res);

  // Własne ćwiczenia trenera (17.10.2026): lista, dodanie, poprawka.
  if (sciezka === "/api/cwiczenia-wlasne" && req.method === "GET") {
    return json(res, wczytajWlasne(trenerId).map(cwiczenieDoListy));
  }
  // Ćwiczenie tylko do planu (27.10.2026) — plan musi być tego trenera.
  const obcyPlan = (dane: unknown) => {
    const d = dane as { jednorazowe?: unknown; planId?: unknown } | null;
    return d?.jednorazowe === true && typeof d.planId === "string" && !magazyn.wczytaj(trenerId, d.planId);
  };
  if (sciezka === "/api/cwiczenia-wlasne" && req.method === "POST") {
    const dane = await cialo(req);
    if (obcyPlan(dane)) return blad(res, "Nie ma takiego planu.", 404);
    const wynik = dodajWlasne(trenerId, dane);
    if ("blad" in wynik) return blad(res, wynik.blad);
    return json(res, cwiczenieDoListy(wynik), 201);
  }
  const wlasneId = sciezka.match(/^\/api\/cwiczenia-wlasne\/(WL-\d+)$/)?.[1];
  if (wlasneId && req.method === "PUT") {
    const dane = await cialo(req);
    if (obcyPlan(dane)) return blad(res, "Nie ma takiego planu.", 404);
    const wynik = zmienWlasne(trenerId, wlasneId, dane);
    if (wynik === null) return blad(res, "Nie ma takiego własnego ćwiczenia.", 404);
    if ("blad" in wynik) return blad(res, wynik.blad);
    return json(res, cwiczenieDoListy(wynik));
  }

  // Baza ćwiczeń (27.10.2026): poprawka ćwiczenia z BAZY albo biblioteki,
  // przywrócenie oryginału i to, w ilu planach ćwiczenie stoi.
  const bazaId = sciezka.match(/^\/api\/cwiczenia\/((?:EX|WL)-\d+)(\/poprawka|\/uzycie)?$/);
  if (bazaId?.[2] === "/uzycie" && req.method === "GET") {
    if (!katalog.poId(bazaId[1]!)) return blad(res, "Nie ma takiego ćwiczenia.", 404);
    return json(res, uzycieCwiczenia(magazyn.lista(trenerId), bazaId[1]!));
  }
  if (bazaId && !bazaId[2] && req.method === "PUT") {
    const wynik = poprawCwiczenie(trenerId, bazaId[1]!, await cialo(req));
    if (wynik === null) return blad(res, "To ćwiczenie poprawia się jak własne.", 404);
    if ("blad" in wynik) return blad(res, wynik.blad);
    listaCwiczen = null;
    return json(res, cwiczenieDoListy(wynik));
  }
  if (bazaId?.[2] === "/poprawka" && req.method === "DELETE") {
    const wynik = przywrocCwiczenie(bazaId[1]!);
    if (wynik === null) return blad(res, "Nie ma takiego ćwiczenia w bazie.", 404);
    listaCwiczen = null;
    return json(res, cwiczenieDoListy(wynik));
  }

  // Karta ćwiczenia (opis i filmy) — podgląd w konsoli przy wyborze
  // ćwiczenia z biblioteki: ta sama karta, którą widzi klient.
  if (sciezka === "/api/karta-cwiczenia" && req.method === "GET") {
    const c = katalog.poId(url.searchParams.get("id") ?? "");
    if (!c) return blad(res, "Nie ma takiego ćwiczenia", 404);
    return json(res, kartaPodgladu(c));
  }

  // ── szablony planów z Base44 ─────────────────────────────────────
  // Lista do wyboru w konsoli: nazwa z ekranu Base44, rodzina (grupa na
  // liście), liczba dni i część planu na starcie.
  if (sciezka === "/api/szablony" && req.method === "GET") {
    return json(res, SZABLONY_BASE44.map((s) => ({
      id: s.id,
      nazwa: s.nazwa,
      rodzina: s.rodzina,
      opis: s.opis,
      czesc: s.czesc,
      dni: s.dni.length,
    })));
  }

  return DALEJ;
}
