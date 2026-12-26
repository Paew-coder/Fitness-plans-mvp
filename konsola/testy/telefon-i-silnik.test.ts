/**
 * Dwie reguły są zapisane dwa razy: w silniku i w telefonie (25.12.2026).
 *
 * Telefon musi liczyć sam — korekta serii i rampa po zmianie ciężaru działają
 * też bez zasięgu. Poprawka w jednym miejscu, zapomniana w drugim, dałaby
 * klientowi inny ciężar niż ten, który widzi trener. Tu obie wersje liczą to
 * samo na tysiącach ciężarów.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { KROK_ADAPTACJI } from "../../silnik/src/adaptacja.ts";
import { MALY_CIEZAR_KG, SKOK_MINIMALNY, widocznaZmiana } from "../../silnik/src/ciezar.ts";
import { mround } from "../../silnik/src/pomocnicze.ts";
import { wDolWidelek, wGoreWidelek } from "../../silnik/src/widelki.ts";
import { krokiRampy, SCHEMAT_RAMPY } from "../../silnik/src/rampa.ts";

/** Cała aplikacja klienta naraz — obojętne, w którym pliku stoi funkcja. */
const KATALOG = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "klient");
const TELEFON = readdirSync(KATALOG).filter((p) => p.endsWith(".js"))
  .map((p) => `\n${readFileSync(join(KATALOG, p), "utf-8")}`).join("\n")
  .replace(/\r\n/g, "\n").replace(/^export (?=const |function )/gm, "");
/** Kawałek pliku telefonu: stała albo funkcja z najwyższego poziomu. */
function wytnij(poczatek: string, koniec: string): string {
  const i = TELEFON.indexOf(`\n${poczatek}`);
  assert.ok(i >= 0, `w telefonie nie ma już „${poczatek}” — popraw ten test`);
  return TELEFON.slice(i + 1, TELEFON.indexOf(koniec, i + 1) + koniec.length);
}

/** Skoki z bazy ćwiczeń i takie, których tam nie powinno być. */
const SKOKI = [0, 0.25, 0.5, 1, 1.25, 2, 2.5, 4, 5, 10];
function* ciezary() { for (let kg = 0.5; kg <= 300; kg += 0.25) yield kg; }

describe("telefon liczy tak samo jak silnik", () => {
  test("±5 % po ocenie serii", () => {
    const poKorekcie = new Function(`${wytnij("const KOREKTA_SERII", ";\n")}${wytnij("const MALY_CIEZAR_KG", ";\n")}
      ${wytnij("function poKorekcie(", "\n}\n")} return poKorekcie;`)() as (kg: number, kierunek: number, skok: number) => number;
    const silnik = (kg: number, kierunek: number, skokKg: number) => {
      const skok = Math.max(skokKg, SKOK_MINIMALNY);
      const wzgledny = 1 + kierunek * KROK_ADAPTACJI;
      return widocznaZmiana(kg, mround(kg * wzgledny, skok), wzgledny, skok);
    };
    const rozne: string[] = [];
    for (const kg of ciezary()) for (const skok of SKOKI) for (const kierunek of [-1, 1]) {
      const t = poKorekcie(kg, kierunek, skok);
      const s = silnik(kg, kierunek, skok);
      if (Math.abs(t - s) > 0.005) rozne.push(`${kg} kg, skok ${skok}, ${kierunek > 0 ? "+" : "−"}5 %: telefon ${t}, silnik ${s}`);
    }
    assert.deepEqual(rozne.slice(0, 10), [], `różnych: ${rozne.length}`);
    assert.equal(poKorekcie(5, -1, 2.5), 4, "przykład trenera: 5 kg „za trudne” → 4 kg");
    assert.equal(MALY_CIEZAR_KG, 10);
  });

  test("widełki: krok w górę i w dół", () => {
    const krok = new Function(`${wytnij("const MALY_CIEZAR_KG", ";\n")}${wytnij("const doSkoku", ";\n")}
      ${wytnij("function krokWidelek(", "\n}\n")} return krokWidelek;`)() as (kg: number, kierunek: number, skok: number) => number;
    const rozne: string[] = [];
    for (const kg of ciezary()) for (const skok of SKOKI) {
      if (krok(kg, 1, skok) !== wGoreWidelek(kg, skok)) rozne.push(`${kg}, skok ${skok} ↑: ${krok(kg, 1, skok)} / ${wGoreWidelek(kg, skok)}`);
      if (krok(kg, -1, skok) !== wDolWidelek(kg, skok)) rozne.push(`${kg}, skok ${skok} ↓: ${krok(kg, -1, skok)} / ${wDolWidelek(kg, skok)}`);
    }
    assert.deepEqual(rozne.slice(0, 10), [], `różnych: ${rozne.length}`);
  });

  test("rozgrzewka rampą", () => {
    const krokiZCelu = new Function(`${wytnij("function krokiZCelu(", "\n}\n")} return krokiZCelu;`)();
    const rozne: string[] = [];
    for (const cel of ciezary()) for (const skok of SKOKI) {
      const t = JSON.stringify(krokiZCelu(cel, SCHEMAT_RAMPY, skok));
      const s = JSON.stringify(krokiRampy(cel, skok));
      if (t !== s) rozne.push(`cel ${cel}, skok ${skok}: telefon ${t}, silnik ${s}`);
    }
    assert.deepEqual(rozne.slice(0, 5), [], `różnych: ${rozne.length}`);
  });
});
