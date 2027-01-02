/**
 * Notatki i nagrania klienta po stronie trenera: odtwarzanie, komentarz, ocena,
 * odpowiedź i powiadomienie o niej. Zapis plików i limity w `od-klienta.ts`.
 */
import { numerTygodniaNaEkranie } from "../../silnik/src/plan.ts";
import { katalog } from "../../silnik/src/katalog.ts";
import * as odKlienta from "../od-klienta.ts";
import * as powiadomienia from "../powiadomienia.ts";
import * as konwersja from "../konwersja-nagran.ts";
import * as magazyn from "../magazyn.ts";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";

/**
 * Powiadomienie na telefon klienta o odpowiedzi trenera na nagranie
 * (29.11.2026): komentarz, ocena, zdjęcie albo film. Bez imienia i bez treści
 * komentarza — tylko ćwiczenie i tydzień; dotknięcie otwiera to ćwiczenie.
 */
function powiadomONagraniu(trenerId: number, nagranieId: string): void {
  const n = odKlienta.nagranieTrenera(trenerId, nagranieId);
  const zapisany = n ? magazyn.wczytaj(trenerId, n.planId) : null;
  const klient = zapisany ? magazyn.wczytajKlienta(trenerId, zapisany.klientId) : null;
  if (!n || !zapisany || !klient?.token) return;
  const nazwa = katalog.poId(n.cwiczenieId ?? "")?.nazwa ?? "";
  const numer = numerTygodniaNaEkranie(zapisany.plan, n.tydzien);
  const en = zapisany.jezyk === "en";
  powiadomienia.zaplanuj(trenerId, klient.id, {
    tytul: en ? "Your coach replied to your video" : "Trener odpowiedział na Twoje nagranie",
    tresc: `${nazwa}${nazwa ? " · " : ""}${en ? "week" : "tydzień"} ${numer}`,
    url: `/k/${klient.token}?nagranie=${encodeURIComponent(n.id)}`,
    tag: `nagranie-${n.id}`,
  });
}

/** Powiadomienie: trener odpisał na notatkę (11.12.2026) — jak przy nagraniu, bez treści. */
function powiadomONotatce(trenerId: number, n: odKlienta.NotatkaKlienta): void {
  const zapisany = magazyn.wczytaj(trenerId, n.planId);
  const klient = zapisany ? magazyn.wczytajKlienta(trenerId, zapisany.klientId) : null;
  if (!zapisany || !klient?.token) return;
  const nazwa = katalog.poId(n.cwiczenieId ?? "")?.nazwa ?? "";
  const en = zapisany.jezyk === "en";
  powiadomienia.zaplanuj(trenerId, klient.id, {
    tytul: en ? "Your coach replied to your note" : "Trener odpisał na Twoją notatkę",
    tresc: `${nazwa}${nazwa ? " · " : ""}${en ? "week" : "tydzień"} ${numerTygodniaNaEkranie(zapisany.plan, n.tydzien)}`,
    url: `/k/${klient.token}?nagranie=${encodeURIComponent(`notatka-${n.positionId}-${n.tydzien}`)}`,
    tag: `notatka-${n.positionId}-${n.tydzien}`,
  });
}

/** `/api/notatki`, `/api/nagrania/…`, `/api/odpowiedzi/…`. */
export async function trasyNagran(
  { req, res, sciezka, trenerId, json, blad, cialo, wyslijNagranie }: Zadanie,
): Promise<Wynik> {
  // Odpowiedź trenera na notatkę klienta (11.12.2026). Pusta usuwa odpowiedź.
  if (sciezka === "/api/notatki" && req.method === "PUT") {
    const { planId, positionId, tydzien, odpowiedz } = await cialo(req);
    if (odpowiedz != null && (typeof odpowiedz !== "string" || odpowiedz.length > odKlienta.ODPOWIEDZ_NA_NOTATKE_MAKS)) {
      return blad(res, `Odpowiedź musi być tekstem do ${odKlienta.ODPOWIEDZ_NA_NOTATKE_MAKS} znaków.`);
    }
    if (typeof planId !== "string" || !magazyn.wczytaj(trenerId, planId)) return blad(res, "Nie ma takiego planu", 404);
    const przed = odKlienta.notatkiPlanu(trenerId, planId).find((n) => n.positionId === positionId && n.tydzien === Number(tydzien));
    const po = przed ? odKlienta.odpowiedzNaNotatke(trenerId, planId, String(positionId), Number(tydzien), odpowiedz ?? null) : null;
    if (!po) return blad(res, "Klient usunął tę notatkę.", 404);
    if (po.odpowiedz && po.odpowiedz !== przed!.odpowiedz) powiadomONotatce(trenerId, po);
    return json(res, po);
  }

  // Odpowiedź trenera (29.11.2026): zdjęcie z zaznaczeniami albo film —
  // ciało to sam plik, typ w content-type.
  const odpowiedzNa = sciezka.match(/^\/api\/nagrania\/([A-Za-z0-9_-]{8,})\/odpowiedz$/);
  if (odpowiedzNa && req.method === "POST") {
    const n = odKlienta.nagranieTrenera(trenerId, odpowiedzNa[1]!);
    if (!n) return blad(res, "Nie ma takiego nagrania", 404);
    try {
      const o = await odKlienta.zapiszOdpowiedz(req, trenerId, n.id,
        String(req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase());
      if (o.typ.startsWith("video/")) konwersja.sprawdz("odpowiedz_nagrania", trenerId, o.id);
    } catch (e) {
      if (e instanceof odKlienta.BladNagrania) return blad(res, e.message, 413);
      throw e;
    }
    powiadomONagraniu(trenerId, n.id);
    return json(res, odKlienta.nagranieTrenera(trenerId, n.id));
  }
  const odpowiedzTrenera = sciezka.match(/^\/api\/odpowiedzi\/([A-Za-z0-9_-]{8,})$/);
  if (odpowiedzTrenera) {
    const o = odKlienta.odpowiedzTrenera(trenerId, odpowiedzTrenera[1]!);
    if (!o) return blad(res, "Nie ma takiej odpowiedzi", 404);
    if (req.method === "GET") return wyslijNagranie(req, res, o.sciezka, o.typ);
    if (req.method === "DELETE") {
      odKlienta.usunOdpowiedz(trenerId, o.id);
      return json(res, odKlienta.nagranieTrenera(trenerId, o.nagranieId));
    }
  }

  // Nagrania klientów (29.11.2026): odtwarzanie, komentarz z oceną, usunięcie.
  const nagranieTrenera = sciezka.match(/^\/api\/nagrania\/([A-Za-z0-9_-]{8,})$/);
  if (nagranieTrenera) {
    const n = odKlienta.nagranieTrenera(trenerId, nagranieTrenera[1]!);
    if (!n) return blad(res, "Nie ma takiego nagrania", 404);
    if (req.method === "GET") return wyslijNagranie(req, res, n.sciezka, n.typ);
    if (req.method === "PUT") {
      const { komentarz, ocena } = await cialo(req);
      if (komentarz != null && (typeof komentarz !== "string" || komentarz.length > 1000)) {
        return blad(res, "Komentarz musi być tekstem do 1000 znaków.");
      }
      if (ocena != null && !odKlienta.OCENY_NAGRAN.includes(ocena)) {
        return blad(res, `Ocena musi być jedną z: ${odKlienta.OCENY_NAGRAN.join(", ")}.`);
      }
      odKlienta.skomentujNagranie(trenerId, n.id, komentarz ?? null, ocena ?? null);
      // Nowy albo zmieniony komentarz / ocena — powiadomienie; wyczyszczenie — nie.
      const nowy = odKlienta.nagranieTrenera(trenerId, n.id)!;
      if ((nowy.komentarz || nowy.ocena) && (nowy.komentarz !== n.komentarz || nowy.ocena !== n.ocena)) {
        powiadomONagraniu(trenerId, n.id);
      }
      return json(res, nowy);
    }
    if (req.method === "DELETE") {
      odKlienta.usunNagranie(trenerId, n.id);
      return json(res, { usuniete: n.id });
    }
  }

  return DALEJ;
}
