/**
 * Uruchamianie Pythona pod nazwą, pod którą naprawdę stoi na tym komputerze.
 *
 * Linux i Mac mają `python3`. Na Windowsie instalator z python.org daje
 * `python` i `py`, a `python3` bywa zaślepką, która tylko odsyła do sklepu
 * Microsoftu — eksport i wczytywanie arkuszy padały więc także u kogoś, kto
 * Pythona zainstalował tak, jak radzi aplikacja (25.12.2026).
 */
import { execFileSync } from "node:child_process";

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

/** Uruchamia skrypt Pythona i rzuca tak samo jak `execFileSync`. */
export function uruchomPythona(argumenty: string[]): void {
  // Porażki nie zapamiętujemy: po doinstalowaniu Pythona ma zadziałać od razu.
  znaleziony ??= znajdzPythona();
  const p = znaleziony;
  if (!p) throw Object.assign(new Error("nie ma Pythona"), { code: "ENOENT" });
  try {
    execFileSync(p.polecenie, [...p.argumenty, ...argumenty], { stdio: ["ignore", "pipe", "pipe"] });
  } catch (blad) {
    znaleziony = null;
    throw blad;
  }
}
