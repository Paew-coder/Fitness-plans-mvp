/**
 * Notatki i nagrania klienta przy ćwiczeniu (29.11.2026).
 *
 * Trener: „opcja przy każdym ćwiczeniu, żeby klient mógł dopisać uwagi —
 * a w konsoli muszę widzieć, jakie notatki, przy jakim ćwiczeniu i w którym
 * tygodniu”, potem: „klienci mogliby dodawać nagrania siebie przy ćwiczeniu,
 * a ja w konsoli mógłbym dodać komentarz / ocenić” — z włącznikiem przy
 * kliencie i limitami miejsca („jeżeli to nie będzie działało, odznaczę
 * przy danym kliencie i wszystko będzie jak po staremu”).
 *
 * Notatka należy do tygodnia, w którym klient ją wpisał; w kolejnych
 * tygodniach telefon pokazuje ostatnią jako przypomnienie (to robi widok).
 *
 * Nagranie: plik w `dane/nagrania/<trener>/`, opis w bazie. Limity chronią
 * resztę aplikacji — pełny dysk zatrzymałby też bazę:
 *   - jeden plik: `NAGRANIE_MAKS_MB` (domyślnie 100 MB),
 *   - wszystkie nagrania razem: `NAGRANIA_LIMIT_MB` (domyślnie 5000 MB),
 *   - na dysku musi zostać `NAGRANIA_WOLNE_MB` (domyślnie 2000 MB).
 */
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { baza } from "./baza/polaczenie.ts";
import { SCIEZKA_BAZY } from "./baza/sciezka.ts";

const MB = 1024 * 1024;
const liczbaZEnv = (nazwa: string, domyslnie: number) => {
  const n = Number(process.env[nazwa]);
  return Number.isFinite(n) && n > 0 ? n : domyslnie;
};
export const LIMITY_NAGRAN = {
  plikMB: liczbaZEnv("NAGRANIE_MAKS_MB", 100),
  razemMB: liczbaZEnv("NAGRANIA_LIMIT_MB", 5000),
  wolneMB: liczbaZEnv("NAGRANIA_WOLNE_MB", 2000),
};
/** Najdłuższe nagranie (sprawdza telefon przed wysłaniem). */
export const NAGRANIE_MAKS_S = 60;
export const NOTATKA_MAKS = 500;

/** Typy plików z telefonu — i rozszerzenie, pod którym leżą na dysku. */
export const TYPY_NAGRAN: Record<string, string> = {
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp",
};
export const OCENY_NAGRAN = ["technika OK", "do poprawy"] as const;

export function katalogNagran(): string {
  return process.env.NAGRANIA_CRAFTMYPLAN ?? join(dirname(SCIEZKA_BAZY), "nagrania");
}

// ── notatki ──────────────────────────────────────────────────────────

export type NotatkaKlienta = {
  planId: string; positionId: string; tydzien: number; cwiczenieId: string | null; tekst: string; data: string;
};

type WierszNotatki = { plan_id: string; position_id: string; tydzien: number; cwiczenie_id: string | null; tekst: string; data: string };
const notatka = (w: WierszNotatki): NotatkaKlienta => ({
  planId: w.plan_id, positionId: w.position_id, tydzien: w.tydzien, cwiczenieId: w.cwiczenie_id, tekst: w.tekst, data: w.data,
});

export function notatkiPlanu(trenerId: number, planId: string): NotatkaKlienta[] {
  return (baza().prepare("SELECT * FROM notatka_klienta WHERE trener_id = ? AND plan_id = ? ORDER BY data")
    .all(trenerId, planId) as WierszNotatki[]).map(notatka);
}

/** Pusty tekst usuwa notatkę. Zwraca zapisaną albo `null`. */
export function zapiszNotatke(
  trenerId: number, planId: string, positionId: string, tydzien: number, cwiczenieId: string | null, tekst: string,
): NotatkaKlienta | null {
  const czysty = tekst.replace(/\r\n?/g, "\n").trim();
  if (!czysty) {
    baza().prepare("DELETE FROM notatka_klienta WHERE trener_id = ? AND plan_id = ? AND position_id = ? AND tydzien = ?")
      .run(trenerId, planId, positionId, tydzien);
    return null;
  }
  const data = new Date().toISOString();
  baza().prepare(`
    INSERT INTO notatka_klienta (trener_id, plan_id, position_id, tydzien, cwiczenie_id, tekst, data)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (trener_id, plan_id, position_id, tydzien) DO UPDATE SET
      tekst = excluded.tekst, data = excluded.data, cwiczenie_id = excluded.cwiczenie_id
  `).run(trenerId, planId, positionId, tydzien, cwiczenieId, czysty.slice(0, NOTATKA_MAKS), data);
  return { planId, positionId, tydzien, cwiczenieId, tekst: czysty.slice(0, NOTATKA_MAKS), data };
}

// ── nagrania ─────────────────────────────────────────────────────────

export type Nagranie = {
  id: string; planId: string; positionId: string; tydzien: number; cwiczenieId: string | null;
  typ: string; rozmiar: number; data: string;
  komentarz: string | null; ocena: string | null; komentarzData: string | null;
};
type WierszNagrania = {
  id: string; plan_id: string; position_id: string; tydzien: number; cwiczenie_id: string | null; plik: string;
  typ: string; rozmiar: number; data: string; komentarz: string | null; ocena: string | null; komentarz_data: string | null;
};
const nagranie = (w: WierszNagrania): Nagranie => ({
  id: w.id, planId: w.plan_id, positionId: w.position_id, tydzien: w.tydzien, cwiczenieId: w.cwiczenie_id,
  typ: w.typ, rozmiar: w.rozmiar, data: w.data, komentarz: w.komentarz, ocena: w.ocena, komentarzData: w.komentarz_data,
});

export function nagraniaPlanu(trenerId: number, planId: string): Nagranie[] {
  return (baza().prepare("SELECT * FROM nagranie WHERE trener_id = ? AND plan_id = ? ORDER BY data")
    .all(trenerId, planId) as WierszNagrania[]).map(nagranie);
}

export function nagranieTrenera(trenerId: number, id: string): (Nagranie & { sciezka: string }) | null {
  const w = baza().prepare("SELECT * FROM nagranie WHERE trener_id = ? AND id = ?").get(trenerId, id) as WierszNagrania | undefined;
  return w ? { ...nagranie(w), sciezka: join(katalogNagran(), String(trenerId), w.plik) } : null;
}

/** Ile miejsca zajmują nagrania (MB) i ile jest wolnego na dysku (MB). */
export function miejsceNagran(): { zajeteMB: number; wolneMB: number | null } {
  const { suma } = baza().prepare("SELECT COALESCE(SUM(rozmiar), 0) AS suma FROM nagranie").get() as { suma: number };
  let wolneMB: number | null = null;
  try {
    const kat = katalogNagran();
    mkdirSync(kat, { recursive: true });
    const s = statfsSync(kat);
    wolneMB = (s.bavail * s.bsize) / MB;
  } catch { /* system bez statfs — sprawdzamy tylko limit łączny */ }
  return { zajeteMB: suma / MB, wolneMB };
}

/** Powód odmowy po polsku albo `null`, gdy nagranie tej wielkości się zmieści. */
export function bladMiejsca(rozmiar: number | null): string | null {
  const { zajeteMB, wolneMB } = miejsceNagran();
  if (rozmiar !== null && rozmiar > LIMITY_NAGRAN.plikMB * MB) {
    return `Nagranie jest za duże (najwięcej ${LIMITY_NAGRAN.plikMB} MB). Nagraj krótszy fragment — do ${NAGRANIE_MAKS_S} s.`;
  }
  if (zajeteMB + (rozmiar ?? 0) / MB > LIMITY_NAGRAN.razemMB) {
    return "Miejsce na nagrania się skończyło. Daj znać trenerowi.";
  }
  if (wolneMB !== null && wolneMB - (rozmiar ?? 0) / MB < LIMITY_NAGRAN.wolneMB) {
    return "Na serwerze kończy się miejsce — nagrania są chwilowo wstrzymane. Daj znać trenerowi.";
  }
  return null;
}

export class BladNagrania extends Error {}

/**
 * Zapis nagrania strumieniem prosto na dysk — plik nie ląduje w pamięci.
 * Przekroczenie limitu w trakcie przerywa zapis i kasuje niepełny plik.
 */
export async function zapiszNagranie(req: IncomingMessage, opis: {
  trenerId: number; planId: string; positionId: string; tydzien: number; cwiczenieId: string | null; typ: string;
}): Promise<Nagranie> {
  const rozszerzenie = TYPY_NAGRAN[opis.typ];
  if (!rozszerzenie) throw new BladNagrania("To nie jest plik wideo z telefonu (mp4, mov, webm).");
  const deklarowany = Number(req.headers["content-length"]);
  const odmowa = bladMiejsca(Number.isFinite(deklarowany) ? deklarowany : null);
  if (odmowa) throw new BladNagrania(odmowa);

  const id = randomBytes(12).toString("base64url");
  const plik = `${id}.${rozszerzenie}`;
  const kat = join(katalogNagran(), String(opis.trenerId));
  mkdirSync(kat, { recursive: true });
  const tymczasowy = join(kat, `.${plik}.czesc`);
  const maks = LIMITY_NAGRAN.plikMB * MB;
  let rozmiar = 0;
  await new Promise<void>((gotowe, porazka) => {
    const zapis = createWriteStream(tymczasowy);
    const przerwij = (b: Error) => { req.unpipe(zapis); zapis.destroy(); rmSync(tymczasowy, { force: true }); porazka(b); };
    req.on("data", (k: Buffer) => {
      rozmiar += k.length;
      if (rozmiar > maks) {
        req.pause();
        przerwij(new BladNagrania(`Nagranie jest za duże (najwięcej ${LIMITY_NAGRAN.plikMB} MB).`));
      }
    });
    req.on("error", (b) => przerwij(b));
    zapis.on("error", (b) => przerwij(b));
    zapis.on("finish", () => gotowe());
    req.pipe(zapis);
  });
  if (rozmiar === 0) { rmSync(tymczasowy, { force: true }); throw new BladNagrania("Plik jest pusty."); }
  renameSync(tymczasowy, join(kat, plik));
  const data = new Date().toISOString();
  baza().prepare(`
    INSERT INTO nagranie (trener_id, id, plan_id, position_id, tydzien, cwiczenie_id, plik, typ, rozmiar, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(opis.trenerId, id, opis.planId, opis.positionId, opis.tydzien, opis.cwiczenieId, plik, opis.typ, rozmiar, data);
  return { id, planId: opis.planId, positionId: opis.positionId, tydzien: opis.tydzien, cwiczenieId: opis.cwiczenieId,
    typ: opis.typ, rozmiar, data, komentarz: null, ocena: null, komentarzData: null };
}

export function skomentujNagranie(trenerId: number, id: string, komentarz: string | null, ocena: string | null): void {
  const k = komentarz?.replace(/\r\n?/g, "\n").trim().slice(0, 1000) || null;
  baza().prepare("UPDATE nagranie SET komentarz = ?, ocena = ?, komentarz_data = ? WHERE trener_id = ? AND id = ?")
    .run(k, ocena, k || ocena ? new Date().toISOString() : null, trenerId, id);
}

export function usunNagranie(trenerId: number, id: string): void {
  const n = nagranieTrenera(trenerId, id);
  if (!n) return;
  baza().prepare("DELETE FROM nagranie WHERE trener_id = ? AND id = ?").run(trenerId, id);
  rmSync(n.sciezka, { force: true });
}

/** Pliki bez wpisu w bazie (plan albo klient usunięty) — sprzątanie przy starcie. */
export function sprzatnijNagrania(): number {
  const kat = katalogNagran();
  if (!existsSync(kat)) return 0;
  let usuniete = 0;
  const znane = new Set((baza().prepare("SELECT trener_id, plik FROM nagranie").all() as { trener_id: number; plik: string }[])
    .map((w) => `${w.trener_id}/${w.plik}`));
  for (const trener of readdirSync(kat)) {
    if (!statSync(join(kat, trener)).isDirectory()) continue;
    for (const plik of readdirSync(join(kat, trener))) {
      if (!znane.has(`${trener}/${plik}`)) { rmSync(join(kat, trener, plik), { force: true }); usuniete++; }
    }
  }
  return usuniete;
}
