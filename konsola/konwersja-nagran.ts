/**
 * Nagrania w formacie, który odtworzy każda przeglądarka (29.11.2026).
 *
 * Trener: klient wstawił nagranie z galerii (Android, nie iPhone), „ja widzę
 * czarny obraz”. Telefony (Samsung i inne) nagrywają często w HEVC (H.265),
 * czasem w 10-bitowym HDR — telefon to odtwarza, a Chrome na komputerze nie:
 * słychać dźwięk, obraz czarny. Tak samo w drugą stronę: film z analizy ruchu
 * z Chrome bywa w VP9, którego część iPhone'ów nie pokaże.
 *
 * Serwer sprawdza każde nagranie (`ffprobe`) i gdy obraz nie jest H.264
 * 8-bit albo jest większy niż 1280 px, przerabia je (`ffmpeg`) na H.264 + AAC,
 * dłuższy bok do 1280 px, `faststart` (odtwarzanie od razu). Oryginał znika —
 * zostaje jedna, mniejsza kopia. Po kolei, jedno naraz, z niższym priorytetem,
 * żeby nie przyhamować konsoli.
 *
 * Bez `ffmpeg` (np. instalacja na komputerze trenera bez niego) nic się nie
 * dzieje — nagrania zostają, jak przyszły. W obrazie Dockera `ffmpeg` jest.
 *
 * `sprawdzone`: 0 — jeszcze nie, 1 — gotowe, 2 — nie udało się (zostaje oryginał).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, renameSync, rmSync, statSync } from "node:fs";
import { setPriority } from "node:os";
import { join } from "node:path";
import { baza } from "./baza/polaczenie.ts";
import { katalogNagran } from "./od-klienta.ts";

export type Tabela = "nagranie" | "odpowiedz_nagrania" | "analiza_biegu";
type Zadanie = { tabela: Tabela; trenerId: number; id: string };

let ffmpeg: boolean | null = null;
/** Czy na tym komputerze są `ffmpeg` i `ffprobe` (sprawdzane raz). */
export function maFfmpeg(): boolean {
  if (ffmpeg === null) {
    const jest = (p: string) => spawnSync(p, ["-version"], { stdio: "ignore", timeout: 10_000 }).status === 0;
    ffmpeg = process.env.NAGRANIA_BEZ_KONWERSJI !== "1" && jest("ffmpeg") && jest("ffprobe");
  }
  return ffmpeg;
}

const uruchom = (program: string, argumenty: string[], limitMs: number): Promise<{ kod: number | null; wyjscie: string }> =>
  new Promise((gotowe) => {
    const p = spawn(program, argumenty, { stdio: ["ignore", "pipe", "pipe"] });
    try { if (p.pid) setPriority(p.pid, 10); } catch { /* bez zmiany priorytetu */ }
    let wyjscie = "";
    p.stdout.on("data", (k) => { wyjscie += k; });
    p.stderr.on("data", (k) => { wyjscie += k; });
    const zegar = setTimeout(() => p.kill("SIGKILL"), limitMs);
    p.on("close", (kod) => { clearTimeout(zegar); gotowe({ kod, wyjscie }); });
    p.on("error", () => { clearTimeout(zegar); gotowe({ kod: -1, wyjscie }); });
  });

/**
 * Co ffmpeg może otworzyć: tylko prawdziwe filmy i tylko z dysku (25.12.2026).
 *
 * Format rozpoznaje on po treści, nie po nazwie. Plik tekstowy z nazwą `.mp4`
 * bywa listą odtwarzania, która każe wczytać inny plik z serwera albo adres
 * z internetu — ktoś z linkiem klienta mógłby tak dostać cudze nagranie.
 * `mov` to też mp4 i 3gp, `matroska` — też webm.
 */
const TYLKO_FILMY = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska"];

export type Obraz = { kodek: string; pixFmt: string; szerokosc: number; wysokosc: number } | null;

/** Pierwsza ścieżka obrazu — kodek, format pikseli, wymiary. `null` — bez obrazu albo nie da się odczytać. */
export async function obrazPliku(sciezka: string): Promise<Obraz> {
  const { kod, wyjscie } = await uruchom("ffprobe", ["-v", "error", ...TYLKO_FILMY, "-select_streams", "v:0",
    "-show_entries", "stream=codec_name,pix_fmt,width,height", "-of", "json", sciezka], 60_000);
  if (kod !== 0) return null;
  try {
    const s = JSON.parse(wyjscie).streams?.[0];
    return s ? { kodek: String(s.codec_name), pixFmt: String(s.pix_fmt), szerokosc: Number(s.width), wysokosc: Number(s.height) } : null;
  } catch { return null; }
}

export const MAKS_BOK = 1280;
/** H.264 8-bit (yuv420p) do 1280 px — tak zostaje; reszta idzie do przeróbki. */
export function wymagaKonwersji(o: NonNullable<Obraz>): boolean {
  return o.kodek !== "h264" || !["yuv420p", "yuvj420p"].includes(o.pixFmt) || Math.max(o.szerokosc, o.wysokosc) > MAKS_BOK;
}

/** H.264 + AAC, dłuższy bok ≤ 1280 px (bez powiększania), obrót z telefonu wliczony. */
export async function przerob(wejscie: string, wyjscie: string): Promise<boolean> {
  const { kod, wyjscie: log } = await uruchom("ffmpeg", ["-y", "-v", "error", ...TYLKO_FILMY, "-i", wejscie,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", `scale='min(${MAKS_BOK},iw)':'min(${MAKS_BOK},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-threads", "2",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-f", "mp4", wyjscie], 15 * 60_000);
  if (kod !== 0) console.error(`  Przeróbka nagrania: ${log.trim().split("\n").slice(-2).join(" ")}`);
  return kod === 0 && existsSync(wyjscie) && statSync(wyjscie).size > 0;
}

// ── kolejka ────────────────────────────────────────────────────────

const kolejka: Zadanie[] = [];
const czeka = new Set<string>();
let pracuje = false;

/** Czy to nagranie (albo odpowiedź) czeka albo jest właśnie przerabiane. */
export function przygotowywane(id: string): boolean {
  return czeka.has(id);
}

export function sprawdz(tabela: Tabela, trenerId: number, id: string): void {
  if (!maFfmpeg() || czeka.has(id)) return;
  czeka.add(id);
  kolejka.push({ tabela, trenerId, id });
  void dalej();
}

/** Wszystko, czego jeszcze nie sprawdzono — przy starcie (także nagrania sprzed tej zmiany). */
export function sprawdzZalegle(): number {
  if (!maFfmpeg()) return 0;
  let ile = 0;
  for (const tabela of ["nagranie", "odpowiedz_nagrania", "analiza_biegu"] as const) {
    const wiersze = baza().prepare(`SELECT trener_id, id FROM ${tabela} WHERE sprawdzone = 0 AND typ LIKE 'video/%' ORDER BY data`)
      .all() as { trener_id: number; id: string }[];
    for (const w of wiersze) { sprawdz(tabela, w.trener_id, w.id); ile++; }
  }
  return ile;
}

/** Czeka, aż kolejka się opróżni (testy). */
export async function poKolejce(): Promise<void> {
  while (pracuje || kolejka.length) await new Promise((g) => setTimeout(g, 50));
}

async function dalej(): Promise<void> {
  if (pracuje) return;
  pracuje = true;
  try {
    for (let z = kolejka.shift(); z; z = kolejka.shift()) {
      try { await jedno(z); } catch (e) { console.error("  Przeróbka nagrania:", (e as Error).message); }
      czeka.delete(z.id);
    }
  } finally {
    pracuje = false;
  }
}

async function jedno({ tabela, trenerId, id }: Zadanie): Promise<void> {
  const d = baza();
  const wiersz = () => d.prepare(`SELECT plik, typ FROM ${tabela} WHERE trener_id = ? AND id = ?`).get(trenerId, id) as
    { plik: string; typ: string } | undefined;
  const w = wiersz();
  if (!w || !w.typ.startsWith("video/")) return;
  const kat = join(katalogNagran(), String(trenerId));
  const sciezka = join(kat, w.plik);
  const oznacz = (stan: number) => d.prepare(`UPDATE ${tabela} SET sprawdzone = ? WHERE trener_id = ? AND id = ?`).run(stan, trenerId, id);
  const obraz = existsSync(sciezka) ? await obrazPliku(sciezka) : null;
  if (!obraz) return void oznacz(2);
  if (!wymagaKonwersji(obraz)) return void oznacz(1);

  const nowyPlik = `${w.plik.replace(/\.[^.]+$/, "")}${w.plik.endsWith(".mp4") ? "-h264" : ""}.mp4`;
  const tymczasowy = join(kat, `.${nowyPlik}.czesc`);
  if (!(await przerob(sciezka, tymczasowy))) {
    rmSync(tymczasowy, { force: true });
    return void oznacz(2);
  }
  // Nagranie mogło zniknąć w trakcie (klient albo trener je usunął).
  if (!wiersz()) return void rmSync(tymczasowy, { force: true });
  renameSync(tymczasowy, join(kat, nowyPlik));
  d.prepare(`UPDATE ${tabela} SET plik = ?, typ = 'video/mp4', rozmiar = ?, sprawdzone = 1 WHERE trener_id = ? AND id = ?`)
    .run(nowyPlik, statSync(join(kat, nowyPlik)).size, trenerId, id);
  if (nowyPlik !== w.plik) rmSync(sciezka, { force: true });
  console.log(`  Nagranie przerobione na H.264: ${obraz.kodek} ${obraz.szerokosc}×${obraz.wysokosc} → mp4.`);
}
