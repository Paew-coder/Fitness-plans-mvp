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
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync, utimesSync } from "node:fs";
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

/**
 * Odpowiedź trenera na nagranie (29.11.2026): zdjęcie z zaznaczeniami
 * (czerwone — źle, zielone — dobrze) albo film, np. z analizy ruchu z głosem.
 * Zdjęcie do `ODPOWIEDZ_ZDJECIE_MB` (20 MB), film do `ODPOWIEDZ_FILM_MB`
 * (200 MB — z komentarzem głosowym bywa dłuższy niż 60 s klienta).
 */
export const TYPY_ZDJEC: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const LIMITY_ODPOWIEDZI = {
  zdjecieMB: liczbaZEnv("ODPOWIEDZ_ZDJECIE_MB", 20),
  filmMB: liczbaZEnv("ODPOWIEDZ_FILM_MB", 200),
};
/** Ile odpowiedzi przy jednym nagraniu. */
export const ODPOWIEDZI_MAKS = 10;

export function katalogNagran(): string {
  return process.env.NAGRANIA_CRAFTMYPLAN ?? join(dirname(SCIEZKA_BAZY), "nagrania");
}

// ── notatki ──────────────────────────────────────────────────────────

export type NotatkaKlienta = {
  planId: string; positionId: string; tydzien: number; cwiczenieId: string | null; tekst: string; data: string;
  /** Odpowiedź trenera (11.12.2026). */
  odpowiedz: string | null; odpowiedzData: string | null;
};

type WierszNotatki = { plan_id: string; position_id: string; tydzien: number; cwiczenie_id: string | null; tekst: string; data: string;
  odpowiedz: string | null; odpowiedz_data: string | null };
const notatka = (w: WierszNotatki): NotatkaKlienta => ({
  planId: w.plan_id, positionId: w.position_id, tydzien: w.tydzien, cwiczenieId: w.cwiczenie_id, tekst: w.tekst, data: w.data,
  odpowiedz: w.odpowiedz ?? null, odpowiedzData: w.odpowiedz_data ?? null,
});

export const ODPOWIEDZ_NA_NOTATKE_MAKS = 1000;

/**
 * Odpowiedź trenera na notatkę klienta (11.12.2026). Pusta usuwa odpowiedź.
 * Zwraca notatkę po zmianie albo `null`, gdy takiej notatki nie ma.
 */
export function odpowiedzNaNotatke(
  trenerId: number, planId: string, positionId: string, tydzien: number, tekst: string | null,
): NotatkaKlienta | null {
  const czysty = tekst?.replace(/\r\n?/g, "\n").trim().slice(0, ODPOWIEDZ_NA_NOTATKE_MAKS) || null;
  const zmiana = baza().prepare(`
    UPDATE notatka_klienta SET odpowiedz = ?, odpowiedz_data = ?
     WHERE trener_id = ? AND plan_id = ? AND position_id = ? AND tydzien = ?
  `).run(czysty, czysty ? new Date().toISOString() : null, trenerId, planId, positionId, tydzien);
  if (!zmiana.changes) return null;
  const w = baza().prepare("SELECT * FROM notatka_klienta WHERE trener_id = ? AND plan_id = ? AND position_id = ? AND tydzien = ?")
    .get(trenerId, planId, positionId, tydzien) as WierszNotatki;
  return notatka(w);
}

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
  const odp = baza().prepare("SELECT odpowiedz, odpowiedz_data FROM notatka_klienta WHERE trener_id = ? AND plan_id = ? AND position_id = ? AND tydzien = ?")
    .get(trenerId, planId, positionId, tydzien) as { odpowiedz: string | null; odpowiedz_data: string | null } | undefined;
  return { planId, positionId, tydzien, cwiczenieId, tekst: czysty.slice(0, NOTATKA_MAKS), data,
    odpowiedz: odp?.odpowiedz ?? null, odpowiedzData: odp?.odpowiedz_data ?? null };
}

// ── nagrania ─────────────────────────────────────────────────────────

export type OdpowiedzNagrania = { id: string; nagranieId: string; typ: string; rozmiar: number; data: string };
type WierszOdpowiedzi = { id: string; nagranie_id: string; plik: string; typ: string; rozmiar: number; data: string };
const odpowiedz = (w: WierszOdpowiedzi): OdpowiedzNagrania => ({
  id: w.id, nagranieId: w.nagranie_id, typ: w.typ, rozmiar: w.rozmiar, data: w.data,
});

export type Nagranie = {
  id: string; planId: string; positionId: string; tydzien: number; cwiczenieId: string | null;
  typ: string; rozmiar: number; data: string;
  komentarz: string | null; ocena: string | null; komentarzData: string | null;
  /** Zdjęcia i filmy od trenera w odpowiedzi, od najstarszych. */
  odpowiedzi: OdpowiedzNagrania[];
};
type WierszNagrania = {
  id: string; plan_id: string; position_id: string; tydzien: number; cwiczenie_id: string | null; plik: string;
  typ: string; rozmiar: number; data: string; komentarz: string | null; ocena: string | null; komentarz_data: string | null;
};
const nagranie = (w: WierszNagrania, odpowiedzi: OdpowiedzNagrania[] = []): Nagranie => ({
  id: w.id, planId: w.plan_id, positionId: w.position_id, tydzien: w.tydzien, cwiczenieId: w.cwiczenie_id,
  typ: w.typ, rozmiar: w.rozmiar, data: w.data, komentarz: w.komentarz, ocena: w.ocena, komentarzData: w.komentarz_data,
  odpowiedzi,
});

export function nagraniaPlanu(trenerId: number, planId: string): Nagranie[] {
  const odp = baza().prepare(`
    SELECT o.* FROM odpowiedz_nagrania o JOIN nagranie n ON n.trener_id = o.trener_id AND n.id = o.nagranie_id
     WHERE o.trener_id = ? AND n.plan_id = ? ORDER BY o.data
  `).all(trenerId, planId) as WierszOdpowiedzi[];
  return (baza().prepare("SELECT * FROM nagranie WHERE trener_id = ? AND plan_id = ? ORDER BY data")
    .all(trenerId, planId) as WierszNagrania[])
    .map((w) => nagranie(w, odp.filter((o) => o.nagranie_id === w.id).map(odpowiedz)));
}

export function odpowiedziNagrania(trenerId: number, nagranieId: string): OdpowiedzNagrania[] {
  return (baza().prepare("SELECT * FROM odpowiedz_nagrania WHERE trener_id = ? AND nagranie_id = ? ORDER BY data")
    .all(trenerId, nagranieId) as WierszOdpowiedzi[]).map(odpowiedz);
}

export function nagranieTrenera(trenerId: number, id: string): (Nagranie & { sciezka: string }) | null {
  const w = baza().prepare("SELECT * FROM nagranie WHERE trener_id = ? AND id = ?").get(trenerId, id) as WierszNagrania | undefined;
  return w ? { ...nagranie(w, odpowiedziNagrania(trenerId, id)), sciezka: join(katalogNagran(), String(trenerId), w.plik) } : null;
}

export function odpowiedzTrenera(trenerId: number, id: string): (OdpowiedzNagrania & { sciezka: string }) | null {
  const w = baza().prepare("SELECT * FROM odpowiedz_nagrania WHERE trener_id = ? AND id = ?").get(trenerId, id) as WierszOdpowiedzi | undefined;
  return w ? { ...odpowiedz(w), sciezka: join(katalogNagran(), String(trenerId), w.plik) } : null;
}

/** Ile miejsca zajmują nagrania (MB) i ile jest wolnego na dysku (MB). */
export function miejsceNagran(): { zajeteMB: number; wolneMB: number | null } {
  const { suma } = baza().prepare(`SELECT (SELECT COALESCE(SUM(rozmiar), 0) FROM nagranie)
    + (SELECT COALESCE(SUM(rozmiar), 0) FROM odpowiedz_nagrania)
    + (SELECT COALESCE(SUM(rozmiar), 0) FROM analiza_biegu) AS suma`).get() as { suma: number };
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
  if (rozmiar !== null && rozmiar > LIMITY_NAGRAN.plikMB * MB) {
    return `Nagranie jest za duże (najwięcej ${LIMITY_NAGRAN.plikMB} MB). Nagraj krótszy fragment — do ${NAGRANIE_MAKS_S} s.`;
  }
  return bladMiejscaRazem(rozmiar);
}

/** Limit wszystkich plików razem i wolne miejsce na dysku — bez limitu jednego pliku. */
export function bladMiejscaRazem(rozmiar: number | null): string | null {
  const { zajeteMB, wolneMB } = miejsceNagran();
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
/** Plik z żądania strumieniem na dysk (`nagrania/<trener>/<plik>`); za duży — przerwany, bez śladu. */
export async function zapiszStrumien(req: IncomingMessage, trenerId: number, plik: string, maksMB: number, zaDuzy: string): Promise<number> {
  const kat = join(katalogNagran(), String(trenerId));
  mkdirSync(kat, { recursive: true });
  const tymczasowy = join(kat, `.${plik}.czesc`);
  const maks = maksMB * MB;
  let rozmiar = 0;
  await new Promise<void>((gotowe, porazka) => {
    const zapis = createWriteStream(tymczasowy);
    const przerwij = (b: Error) => { req.unpipe(zapis); zapis.destroy(); rmSync(tymczasowy, { force: true }); porazka(b); };
    req.on("data", (k: Buffer) => {
      rozmiar += k.length;
      if (rozmiar > maks) {
        req.pause();
        przerwij(new BladNagrania(`${zaDuzy} (najwięcej ${maksMB} MB).`));
      }
    });
    req.on("error", (b) => przerwij(b));
    zapis.on("error", (b) => przerwij(b));
    zapis.on("finish", () => gotowe());
    req.pipe(zapis);
  });
  if (rozmiar === 0) { rmSync(tymczasowy, { force: true }); throw new BladNagrania("Plik jest pusty."); }
  renameSync(tymczasowy, join(kat, plik));
  return rozmiar;
}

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
  const rozmiar = await zapiszStrumien(req, opis.trenerId, plik, LIMITY_NAGRAN.plikMB, "Nagranie jest za duże");
  const data = new Date().toISOString();
  baza().prepare(`
    INSERT INTO nagranie (trener_id, id, plan_id, position_id, tydzien, cwiczenie_id, plik, typ, rozmiar, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(opis.trenerId, id, opis.planId, opis.positionId, opis.tydzien, opis.cwiczenieId, plik, opis.typ, rozmiar, data);
  return { id, planId: opis.planId, positionId: opis.positionId, tydzien: opis.tydzien, cwiczenieId: opis.cwiczenieId,
    typ: opis.typ, rozmiar, data, komentarz: null, ocena: null, komentarzData: null, odpowiedzi: [] };
}

/** Zdjęcie albo film trenera w odpowiedzi na nagranie — strumieniem, w limitach miejsca. */
export async function zapiszOdpowiedz(req: IncomingMessage, trenerId: number, nagranieId: string, typ: string): Promise<OdpowiedzNagrania> {
  const zdjecie = TYPY_ZDJEC[typ];
  const rozszerzenie = zdjecie ?? TYPY_NAGRAN[typ];
  if (!rozszerzenie) throw new BladNagrania("Wyślij zdjęcie (PNG, JPG, WebP) albo film (MP4, MOV, WebM).");
  if (odpowiedziNagrania(trenerId, nagranieId).length >= ODPOWIEDZI_MAKS) {
    throw new BladNagrania(`Przy jednym nagraniu może być najwyżej ${ODPOWIEDZI_MAKS} odpowiedzi — usuń którąś.`);
  }
  const maksMB = zdjecie ? LIMITY_ODPOWIEDZI.zdjecieMB : LIMITY_ODPOWIEDZI.filmMB;
  const deklarowany = Number(req.headers["content-length"]);
  if (Number.isFinite(deklarowany) && deklarowany > maksMB * MB) {
    throw new BladNagrania(`${zdjecie ? "Zdjęcie" : "Film"} jest za duży (najwięcej ${maksMB} MB).`);
  }
  const odmowa = bladMiejscaRazem(Number.isFinite(deklarowany) ? deklarowany : null);
  if (odmowa) throw new BladNagrania(odmowa.replace(" Daj znać trenerowi.", "").replace(" — nagrania są chwilowo wstrzymane.", "."));
  const id = randomBytes(12).toString("base64url");
  const plik = `o-${id}.${rozszerzenie}`;
  const rozmiar = await zapiszStrumien(req, trenerId, plik, maksMB, `${zdjecie ? "Zdjęcie" : "Film"} jest za duży`);
  const data = new Date().toISOString();
  baza().prepare("INSERT INTO odpowiedz_nagrania (trener_id, id, nagranie_id, plik, typ, rozmiar, data) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(trenerId, id, nagranieId, plik, typ, rozmiar, data);
  return { id, nagranieId, typ, rozmiar, data };
}

export function usunOdpowiedz(trenerId: number, id: string): void {
  const o = odpowiedzTrenera(trenerId, id);
  if (!o) return;
  baza().prepare("DELETE FROM odpowiedz_nagrania WHERE trener_id = ? AND id = ?").run(trenerId, id);
  rmSync(o.sciezka, { force: true });
}

export function skomentujNagranie(trenerId: number, id: string, komentarz: string | null, ocena: string | null): void {
  const k = komentarz?.replace(/\r\n?/g, "\n").trim().slice(0, 1000) || null;
  baza().prepare("UPDATE nagranie SET komentarz = ?, ocena = ?, komentarz_data = ? WHERE trener_id = ? AND id = ?")
    .run(k, ocena, k || ocena ? new Date().toISOString() : null, trenerId, id);
}

export function usunNagranie(trenerId: number, id: string): void {
  const n = nagranieTrenera(trenerId, id);
  if (!n) return;
  // Odpowiedzi trenera znikają razem z nagraniem — plik i wpis.
  for (const o of n.odpowiedzi) usunOdpowiedz(trenerId, o.id);
  baza().prepare("DELETE FROM nagranie WHERE trener_id = ? AND id = ?").run(trenerId, id);
  rmSync(n.sciezka, { force: true });
}

/** Ile dni plik nieznany bazie czeka w `nagrania-odlozone`, zanim zniknie na dobre. */
export const ODLOZONE_DNI = 30;

/** Obok nagrań, nie w środku — żeby nie trafiało do kopii pobieranej w konsoli. */
export const katalogOdlozonych = () => `${katalogNagran()}-odlozone`;

/**
 * Pliki bez wpisu w bazie — porządek przy starcie.
 *
 * Do 25.12.2026 znikały od razu. Wystarczyło jednak wystartować ze starszą albo
 * pustą bazą (nieudane odtworzenie, pomylony katalog), żeby jeden start skasował
 * wszystkie filmy klientów — a w kopiach bazy filmów nie ma. Teraz taki plik
 * tylko odchodzi na bok i znika po `ODLOZONE_DNI`; gdy właściwa baza wróci,
 * wracają i jego filmy. A gdy baza nie zna żadnego nagrania, choć pliki są,
 * nie ruszamy niczego: to prawie na pewno nie ta baza.
 *
 * Usunięcie planu albo klienta kasuje jego pliki od razu, osobno — tu trafia
 * tylko to, o czym baza naprawdę nic nie wie. Zwraca, ile plików odłożono.
 */
export function sprzatnijNagrania(teraz: Date = new Date()): number {
  const kat = katalogNagran();
  const naBok = katalogOdlozonych();
  const pliki = (korzen: string) => (existsSync(korzen) ? readdirSync(korzen) : [])
    .filter((trener) => statSync(join(korzen, trener)).isDirectory())
    .flatMap((trener) => readdirSync(join(korzen, trener)).map((plik) => `${trener}/${plik}`));

  // Niedokończone wgranie albo przeróbka — przy starcie nikt już tego nie pisze.
  for (const p of pliki(kat)) if (p.endsWith(".czesc")) rmSync(join(kat, p), { force: true });

  const znane = new Set((baza().prepare(`SELECT trener_id, plik FROM nagranie UNION ALL SELECT trener_id, plik FROM odpowiedz_nagrania
    UNION ALL SELECT trener_id, plik FROM analiza_biegu`)
    .all() as { trener_id: number; plik: string }[])
    .map((w) => `${w.trener_id}/${w.plik}`));
  const naDysku = pliki(kat);
  if (!znane.size && naDysku.length) {
    console.error(`  UWAGA: baza nie zna żadnego nagrania, a na dysku jest ich ${naDysku.length}. Nic nie ruszam — czy to właściwa baza?`);
    return 0;
  }

  const przenies = (skad: string, dokad: string) => { mkdirSync(dirname(dokad), { recursive: true }); renameSync(skad, dokad); };
  let odlozone = 0;
  for (const p of naDysku) {
    if (znane.has(p)) continue;
    przenies(join(kat, p), join(naBok, p));
    utimesSync(join(naBok, p), teraz, teraz);   // 30 dni liczy się od odłożenia, nie od nagrania
    odlozone++;
  }
  for (const p of pliki(naBok)) {
    if (znane.has(p) && !existsSync(join(kat, p))) przenies(join(naBok, p), join(kat, p));
  }
  usunOdlozone(teraz);
  if (odlozone) console.log(`  Odłożono ${odlozone} plików nagrań, których nie zna baza (znikną za ${ODLOZONE_DNI} dni).`);
  return odlozone;
}

/** Odłożone pliki starsze niż `ODLOZONE_DNI` — na dobre. Zwraca, ile. */
export function usunOdlozone(teraz: Date = new Date()): number {
  const naBok = katalogOdlozonych();
  if (!existsSync(naBok)) return 0;
  const granica = teraz.getTime() - ODLOZONE_DNI * 86_400_000;
  let usuniete = 0;
  for (const trener of readdirSync(naBok)) {
    if (!statSync(join(naBok, trener)).isDirectory()) continue;
    for (const plik of readdirSync(join(naBok, trener))) {
      const p = join(naBok, trener, plik);
      if (statSync(p).mtimeMs < granica) { rmSync(p, { force: true }); usuniete++; }
    }
  }
  return usuniete;
}

/**
 * Automatyczne usuwanie nagrań po zakończeniu współpracy (29.11.2026).
 * Trener: „dodaj automatyczne usuwanie nagrań po zakończeniu współpracy”.
 *
 * Koniec współpracy = klient nie ma wysłanego planu i od `NAGRANIA_PO_DNIACH`
 * (domyślnie 90) dni nic nie robi w aplikacji: ostatni trening, ocena,
 * notatka, nagranie albo zmiana jego planu są starsze. Wtedy wszystkie jego
 * nagrania znikają z dysku i z bazy. Zwraca, ile usunięto.
 */
/**
 * Ostatnia aktywność przy kliencie: trening, ukończony dzień, nagranie,
 * notatka, zmiana planu albo analiza biegu — ISO albo `null`.
 */
export function ostatniaAktywnosc(t: number, k: string): string | null {
  const d = baza();
  const { ostatnio } = d.prepare(`
      SELECT MAX(x) AS ostatnio FROM (
        SELECT w.data AS x FROM wykonanie w JOIN plan p ON p.trener_id = w.trener_id AND p.id = w.plan_id WHERE p.trener_id = ? AND p.klient_id = ?
        UNION ALL SELECT u.data FROM ukonczony_dzien u JOIN plan p ON p.trener_id = u.trener_id AND p.id = u.plan_id WHERE p.trener_id = ? AND p.klient_id = ?
        UNION ALL SELECT n.data FROM nagranie n JOIN plan p ON p.trener_id = n.trener_id AND p.id = n.plan_id WHERE p.trener_id = ? AND p.klient_id = ?
        UNION ALL SELECT o.data FROM notatka_klienta o JOIN plan p ON p.trener_id = o.trener_id AND p.id = o.plan_id WHERE p.trener_id = ? AND p.klient_id = ?
        UNION ALL SELECT p.zmieniony FROM plan p WHERE p.trener_id = ? AND p.klient_id = ?
        UNION ALL SELECT a.data FROM analiza_biegu a WHERE a.trener_id = ? AND a.klient_id = ?
      )
    `).get(t, k, t, k, t, k, t, k, t, k, t, k) as { ostatnio: string | null };
  return ostatnio;
}

export const NAGRANIA_PO_DNIACH = liczbaZEnv("NAGRANIA_PO_DNIACH", 90);

export function usunWygasleNagrania(teraz: Date = new Date(), dni = NAGRANIA_PO_DNIACH): number {
  const d = baza();
  const granica = new Date(teraz.getTime() - dni * 86_400_000).toISOString();
  const klienci = d.prepare(`
    SELECT DISTINCT n.trener_id AS t, p.klient_id AS k FROM nagranie n
      JOIN plan p ON p.trener_id = n.trener_id AND p.id = n.plan_id
  `).all() as { t: number; k: string }[];
  let usuniete = 0;
  for (const { t, k } of klienci) {
    const aktywny = d.prepare("SELECT 1 FROM plan WHERE trener_id = ? AND klient_id = ? AND status = 'wysłany' LIMIT 1").get(t, k);
    if (aktywny) continue;
    const ostatnio = ostatniaAktywnosc(t, k);
    if (ostatnio && ostatnio > granica) continue;
    const ids = d.prepare(`
      SELECT n.id FROM nagranie n JOIN plan p ON p.trener_id = n.trener_id AND p.id = n.plan_id
       WHERE n.trener_id = ? AND p.klient_id = ?
    `).all(t, k) as { id: string }[];
    for (const { id } of ids) { usunNagranie(t, id); usuniete++; }
  }
  usunOdlozone(teraz);   // ta funkcja chodzi co 12 godzin, także bez restartu serwera
  return usuniete;
}

/** Wszystkie nagrania klienta — przy usuwaniu klienta (pliki od razu, nie przy następnym starcie). */
export function usunNagraniaKlienta(trenerId: number, klientId: string): void {
  const ids = baza().prepare(`
    SELECT n.id FROM nagranie n JOIN plan p ON p.trener_id = n.trener_id AND p.id = n.plan_id
     WHERE n.trener_id = ? AND p.klient_id = ?
  `).all(trenerId, klientId) as { id: string }[];
  for (const { id } of ids) usunNagranie(trenerId, id);
}

/**
 * Nowe od klienta w „Wymaga uwagi” (08.12.2026). Trener: „informuj mnie też
 * o tym, czy klient dodał sobie jakąś notatkę / nagranie”. Notatka jest „nowa”,
 * gdy klient ją wpisał albo zmienił po ostatnim przejrzeniu (trener otworzył
 * panel „Notatki i nagrania klienta”). Nagrania wołają osobno, dopóki nie mają
 * komentarza.
 */
export function przejrzaneOdKlienta(trenerId: number, klientId: string): string | null {
  const w = baza().prepare("SELECT przejrzane_od_klienta AS p FROM klient WHERE trener_id = ? AND id = ?").get(trenerId, klientId) as
    { p: string | null } | undefined;
  return w?.p ?? null;
}

export function oznaczPrzejrzane(trenerId: number, klientId: string, kiedy = new Date()): void {
  baza().prepare("UPDATE klient SET przejrzane_od_klienta = ? WHERE trener_id = ? AND id = ?").run(kiedy.toISOString(), trenerId, klientId);
}

export function noweNotatki(trenerId: number, planId: string, od: string | null): number {
  const { ile } = baza().prepare("SELECT COUNT(*) AS ile FROM notatka_klienta WHERE trener_id = ? AND plan_id = ? AND data > ?")
    .get(trenerId, planId, od ?? "") as { ile: number };
  return ile;
}
