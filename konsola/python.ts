/**
 * Uruchamianie Pythona pod nazwą, pod którą naprawdę stoi na tym komputerze.
 *
 * Linux i Mac mają `python3`. Na Windowsie instalator z python.org daje
 * `python` i `py`, a `python3` bywa zaślepką, która tylko odsyła do sklepu
 * Microsoftu — eksport i wczytywanie arkuszy padały więc także u kogoś, kto
 * Pythona zainstalował tak, jak radzi aplikacja (25.12.2026).
 */
import { execFile, execFileSync } from "node:child_process";

export type Python = { polecenie: string; argumenty: string[] };
/** Czy to polecenie kończy się powodzeniem dla podanego kodu Pythona. */
export type Proba = (p: Python, kod: string) => boolean;

const PYTHON3: Python = { polecenie: "python3", argumenty: [] };
const WINDOWS: Python[] = [
  PYTHON3,
  { polecenie: "python", argumenty: [] },
  { polecenie: "py", argumenty: ["-3"] },
];

const probaPrawdziwa: Proba = (p, kod) => {
  try {
    execFileSync(p.polecenie, [...p.argumenty, "-c", kod], { stdio: "ignore", timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
};

/**
 * Najpierw Python, który ma `openpyxl`; gdy żaden nie ma — dowolny działający,
 * żeby trener dostał zdanie o brakującej bibliotece, a nie o braku Pythona.
 */
export function znajdzPythona(system: string = process.platform, proba: Proba = probaPrawdziwa): Python | null {
  if (system !== "win32") return PYTHON3;
  return WINDOWS.find((p) => proba(p, "import openpyxl"))
    ?? WINDOWS.find((p) => proba(p, "import sys; sys.exit(sys.version_info[0] != 3)"))
    ?? null;
}

let znaleziony: Python | null = null;

/** Dłużej arkusz się nie robi: zwykle to 2–3 sekundy. */
const LIMIT_MS = 60_000;

/** Kod błędu, gdy skrypt nie skończył w czasie — zdanie dla trenera jest w `blad-pythona.ts`. */
export const ZA_DLUGO = "PYTHON_ZA_DLUGO";

/**
 * Uruchamia skrypt Pythona obok, nie w miejscu serwera (25.12.2026). Dotąd na
 * te dwie sekundy eksportu stawało wszystko: telefony klientów też czekały.
 * Rzuca błąd z `code` i `stderr`, tak jak `execFileSync`.
 */
export async function uruchomPythona(argumenty: string[], limitMs = LIMIT_MS): Promise<void> {
  // Porażki nie zapamiętujemy: po doinstalowaniu Pythona ma zadziałać od razu.
  znaleziony ??= znajdzPythona();
  const p = znaleziony;
  if (!p) throw Object.assign(new Error("nie ma Pythona"), { code: "ENOENT" });
  try {
    await new Promise<void>((gotowe, porazka) => {
      const opcje = { timeout: limitMs, killSignal: "SIGKILL" as const, maxBuffer: 16 * 1024 * 1024, windowsHide: true };
      execFile(p.polecenie, [...p.argumenty, ...argumenty], opcje, (blad, _wyjscie, stderr) => {
        if (!blad) return gotowe();
        porazka(Object.assign(blad, { stderr }, blad.killed && blad.signal === "SIGKILL" ? { code: ZA_DLUGO } : {}));
      }).stdin?.end();
    });
  } catch (blad) {
    znaleziony = null;
    throw blad;
  }
}
