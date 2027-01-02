/**
 * Sprzątanie po testach, które stawiają prawdziwą konsolę obok siebie.
 *
 * `kill()` tylko **wysyła** sygnał — proces kończy się chwilę później. Na
 * Linuksie i Macu to bez znaczenia, bo otwarty plik da się skasować. Windows
 * odmawia (EBUSY/EPERM), dopóki konsola trzyma bazę, i test pada na sprzątaniu,
 * choć wszystko, co sprawdzał, było w porządku. Dlatego: najpierw czekamy na
 * koniec procesu, dopiero potem kasujemy katalog.
 */
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";

/** Ubija procesy i czeka, aż naprawdę się skończą. */
export async function zatrzymaj(...procesy: (ChildProcess | null | undefined)[]): Promise<void> {
  for (const p of procesy) {
    // Bez numeru — nigdy nie wystartował; z kodem albo sygnałem — już skończony.
    if (!p || p.pid === undefined || p.exitCode !== null || p.signalCode !== null) continue;
    const koniec = once(p, "exit");
    p.kill("SIGKILL");
    await koniec;
  }
}

/**
 * Kasuje katalog testowy. Ponawia, bo na Windowsie plik bywa zajęty jeszcze
 * przez moment po zamknięciu (antywirus, indeksowanie, zwalnianie uchwytów).
 */
export async function usunKatalog(katalog: string): Promise<void> {
  if (!katalog) return;
  await rm(katalog, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

/**
 * Port, na którym teraz nikt nie słucha. Stałe numery w testach dawały fałszywe
 * błędy, gdy na tej samej maszynie szły naraz dwa zestawy testów (25.12.2026).
 */
export async function wolnyPort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((g) => s.listen(0, "127.0.0.1", g));
  const { port } = s.address() as AddressInfo;
  await new Promise<void>((g) => s.close(() => g()));
  return port;
}
