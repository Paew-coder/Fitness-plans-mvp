/**
 * Analizy ruchu przy kliencie: bieg (05.12.2026), przysiad i inne ćwiczenia
 * (25.12.2026, trener: „dodaj możliwość zapisywania też analizy ruchu /
 * przysiadu”). Wspólna tabela `analiza_biegu` — nazwa została z czasu, gdy
 * zapisywał się tylko bieg; rodzaj mówi kolumna `cwiczenie`.
 *
 * Trener: „idę z pacjentem na bieżnię, wchodzę z konsoli w tę zakładkę,
 * nagrywam jego bieg i po nagraniu mogę dodać to nagranie do profilu klienta,
 * którego już mam, albo stworzyć nowego klienta”. Film leży obok nagrań
 * (`nagrania/<trener>/b-<id>.<ext>`), w tych samych limitach miejsca,
 * przerabiany na H.264 jak nagrania klientów; w bazie — klient, data,
 * podsumowanie wyników (bez klatek) i notatka trenera.
 *
 * Usuwanie: razem z klientem; poza tym po `ANALIZY_PO_DNIACH` (365) dniach
 * bez aktywności przy kliencie, gdy nie ma wysłanego planu — pacjent bywa
 * raz, a badanie kontrolne robi się po miesiącach.
 */
import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { join } from "node:path";
import type { IncomingMessage } from "node:http";
import { baza } from "./baza/polaczenie.ts";
import { BladNagrania, bladMiejscaRazem, katalogNagran, ostatniaAktywnosc, TYPY_NAGRAN, zapiszStrumien } from "./od-klienta.ts";

const liczbaZEnv = (nazwa: string, domyslnie: number) => {
  const n = Number(process.env[nazwa]);
  return Number.isFinite(n) && n > 0 ? n : domyslnie;
};
/** Film do analizy (bieżnia: do 60 s przy 120 kl./s bywa spory). */
export const ANALIZA_BIEGU_MB = liczbaZEnv("ANALIZA_BIEGU_MB", 400);
export const ANALIZY_PO_DNIACH = liczbaZEnv("ANALIZY_PO_DNIACH", 365);
export const NOTATKA_ANALIZY_MAKS = 2000;
/** Te same identyfikatory co w `public/ruch/profile.js`. */
export const CWICZENIA_ANALIZY = ["bieg", "przysiad", "ogolny", "martwy-ciag", "rdl", "wykroki", "wyciskanie-nad-glowe"] as const;
export type CwiczenieAnalizy = (typeof CWICZENIA_ANALIZY)[number];
export const toCwiczenieAnalizy = (c: unknown): c is CwiczenieAnalizy =>
  (CWICZENIA_ANALIZY as readonly unknown[]).includes(c);

export type AnalizaBiegu = {
  id: string; klientId: string; typ: string; rozmiar: number; data: string;
  wyniki: unknown | null; notatka: string | null; cwiczenie: CwiczenieAnalizy;
};
type Wiersz = { id: string; klient_id: string; plik: string; typ: string; rozmiar: number; data: string;
  wyniki_json: string | null; notatka: string | null; cwiczenie: string };
const zWiersza = (w: Wiersz): AnalizaBiegu => {
  let wyniki: unknown = null;
  try { wyniki = w.wyniki_json ? JSON.parse(w.wyniki_json) : null; } catch { wyniki = null; }
  return { id: w.id, klientId: w.klient_id, typ: w.typ, rozmiar: w.rozmiar, data: w.data, wyniki, notatka: w.notatka,
    cwiczenie: toCwiczenieAnalizy(w.cwiczenie) ? w.cwiczenie : "ogolny" };
};

export function analizyKlienta(trenerId: number, klientId: string): AnalizaBiegu[] {
  return (baza().prepare("SELECT * FROM analiza_biegu WHERE trener_id = ? AND klient_id = ? ORDER BY data DESC")
    .all(trenerId, klientId) as Wiersz[]).map(zWiersza);
}

export function analiza(trenerId: number, id: string): (AnalizaBiegu & { sciezka: string }) | null {
  const w = baza().prepare("SELECT * FROM analiza_biegu WHERE trener_id = ? AND id = ?").get(trenerId, id) as Wiersz | undefined;
  return w ? { ...zWiersza(w), sciezka: join(katalogNagran(), String(trenerId), w.plik) } : null;
}

/** Film strumieniem na dysk; klient musi istnieć. */
export async function zapiszAnalize(
  req: IncomingMessage, trenerId: number, klientId: string, typ: string, cwiczenie: CwiczenieAnalizy = "bieg",
): Promise<AnalizaBiegu> {
  const rozszerzenie = TYPY_NAGRAN[typ];
  if (!rozszerzenie) throw new BladNagrania("To nie jest film (MP4, MOV, WebM).");
  const deklarowany = Number(req.headers["content-length"]);
  if (Number.isFinite(deklarowany) && deklarowany > ANALIZA_BIEGU_MB * 1024 * 1024) {
    throw new BladNagrania(`Film jest za duży (najwięcej ${ANALIZA_BIEGU_MB} MB). Przytnij go do kilkunastu sekund.`);
  }
  const odmowa = bladMiejscaRazem(Number.isFinite(deklarowany) ? deklarowany : null);
  if (odmowa) throw new BladNagrania(odmowa.replace(" Daj znać trenerowi.", ""));
  const id = randomBytes(12).toString("base64url");
  const plik = `b-${id}.${rozszerzenie}`;
  const rozmiar = await zapiszStrumien(req, trenerId, plik, ANALIZA_BIEGU_MB, "Film jest za duży");
  const data = new Date().toISOString();
  baza().prepare("INSERT INTO analiza_biegu (trener_id, id, klient_id, plik, typ, rozmiar, data, cwiczenie) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(trenerId, id, klientId, plik, typ, rozmiar, data, cwiczenie);
  return { id, klientId, typ, rozmiar, data, wyniki: null, notatka: null, cwiczenie };
}

/** Wyniki (podsumowanie z przeglądarki, bez klatek), notatka trenera i rodzaj ćwiczenia. */
export function aktualizujAnalize(
  trenerId: number, id: string, zmiany: { wyniki?: unknown; notatka?: string | null; cwiczenie?: CwiczenieAnalizy },
): void {
  const d = baza();
  if (zmiany.cwiczenie !== undefined) {
    d.prepare("UPDATE analiza_biegu SET cwiczenie = ? WHERE trener_id = ? AND id = ?").run(zmiany.cwiczenie, trenerId, id);
  }
  if (zmiany.wyniki !== undefined) {
    d.prepare("UPDATE analiza_biegu SET wyniki_json = ? WHERE trener_id = ? AND id = ?")
      .run(zmiany.wyniki === null ? null : JSON.stringify(zmiany.wyniki), trenerId, id);
  }
  if (zmiany.notatka !== undefined) {
    const t = zmiany.notatka?.replace(/\r\n?/g, "\n").trim().slice(0, NOTATKA_ANALIZY_MAKS) || null;
    d.prepare("UPDATE analiza_biegu SET notatka = ? WHERE trener_id = ? AND id = ?").run(t, trenerId, id);
  }
}

export function usunAnalize(trenerId: number, id: string): void {
  const a = analiza(trenerId, id);
  if (!a) return;
  baza().prepare("DELETE FROM analiza_biegu WHERE trener_id = ? AND id = ?").run(trenerId, id);
  rmSync(a.sciezka, { force: true });
}

export function usunAnalizyKlienta(trenerId: number, klientId: string): void {
  for (const a of analizyKlienta(trenerId, klientId)) usunAnalize(trenerId, a.id);
}

/** Po roku bez aktywności przy kliencie i bez wysłanego planu — film i wyniki znikają. */
export function usunWygasleAnalizy(teraz: Date = new Date(), dni = ANALIZY_PO_DNIACH): number {
  const d = baza();
  const granica = new Date(teraz.getTime() - dni * 86_400_000).toISOString();
  let usuniete = 0;
  const klienci = d.prepare("SELECT DISTINCT trener_id AS t, klient_id AS k FROM analiza_biegu").all() as { t: number; k: string }[];
  for (const { t, k } of klienci) {
    if (d.prepare("SELECT 1 FROM plan WHERE trener_id = ? AND klient_id = ? AND status = 'wysłany' LIMIT 1").get(t, k)) continue;
    const ostatnio = ostatniaAktywnosc(t, k);
    if (ostatnio && ostatnio > granica) continue;
    for (const a of analizyKlienta(t, k)) { usunAnalize(t, a.id); usuniete++; }
  }
  return usuniete;
}
