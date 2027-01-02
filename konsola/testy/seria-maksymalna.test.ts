/**
 * Ćwiczenia, przy których seria maksymalna nic nie policzy.
 *
 * Zgłoszone z używania: trener wpisał serię maksymalną przy „SLDL balance"
 * i przy „Dead bug izo + OH", a w kolumnie ciężaru zobaczył „ręczne ustawienie"
 * i „masa ciała". Wszystko działało zgodnie z BAZĄ — tylko nikt nigdzie nie
 * napisał, dlaczego. Z drugiej strony ekranu wygląda to jak awaria.
 *
 * Powody muszą być w dwóch miejscach naraz: w silniku (stąd bierze je serwer
 * dla aplikacji klienta) i w `public/serie-maksymalne.js` (konsola nie importuje modułów
 * silnika, bo chodzi w przeglądarce bez zaplecza budującego). Dwa miejsca
 * znaczą jedno ryzyko — że się rozjadą — i ten plik jest po to, żeby się nie
 * rozjechały po cichu.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { dlaczegoBezSeriiMaksymalnej, seriaMaksymalnaMaSens }
  from "../../silnik/src/seria-maksymalna.ts";
import { PROGRESJE_BEZ_CIEZARU } from "../../silnik/src/typy.ts";
import { POWT_MAX } from "../../silnik/src/rpe.ts";
import { katalog } from "../../silnik/src/katalog.ts";

const KATALOG = dirname(fileURLToPath(import.meta.url));
const zrodlo = (sciezka: string) => readFileSync(join(KATALOG, "..", sciezka), "utf-8");

describe("kiedy seria maksymalna ma sens", () => {
  test("progresje liczące ciężar biorą serię maksymalną", () => {
    for (const p of ["kg", "asysta", "dodatkowy ciężar"] as const) {
      assert.equal(seriaMaksymalnaMaSens(p), true, p);
      assert.equal(dlaczegoBezSeriiMaksymalnej(p), null, p);
    }
  });

  test("każda progresja bez ciężaru ma napisane, dlaczego", () => {
    // Lista progresji bez ciężaru jest w `typy.ts` i to ona rządzi. Gdyby
    // doszła nowa, ten test przypomni, że trzeba ją opisać — inaczej klient
    // zobaczyłby puste pola bez słowa wyjaśnienia.
    for (const p of PROGRESJE_BEZ_CIEZARU) {
      const powod = dlaczegoBezSeriiMaksymalnej(p);
      assert.ok(powod, `progresja „${p}" nie ma wyjaśnienia`);
      assert.ok(powod!.length > 25, `wyjaśnienie dla „${p}" jest za krótkie: ${powod}`);
    }
  });

  test("dotyczy 39 ćwiczeń ze 169 — nie jest to margines", () => {
    // BAZA trenera; ćwiczenia z bibliotek filmów (09.10.2026) liczą się osobno.
    const bez = katalog.bazaTrenera.filter((c) => !seriaMaksymalnaMaSens(c.progresja));
    // 27.09.2026: +2 — Reverse Nordic i Glute crusher przeszły na masę ciała.
    // 04.10.2026: ±0 — Swiss ball leg curl na masę ciała, Bird dog row na kg.
    // 16.10.2026: +2 — oba dragonflagi ekscentryczne (B/l i S/l) na masę ciała.
    // 16.10.2026: +9 — brzuch, prost grzbietu i skoki bez obciążenia (Toes to bar,
    // GHD flexion, Incline sit-ups, Supine pigeon abs, Back extension, Box jump,
    // Horizontal jump, Seated broad jump, Extensive plyo jumps s/l).
    // 17.10.2026: +1 — nowy „B/l dragonflag bent knees” na masie ciała.
    assert.equal(bez.length, 39);
    assert.ok(bez.some((c) => c.nazwa === "Toes to bar"));
    assert.ok(bez.some((c) => c.nazwa === "Box jump"));
    assert.ok(bez.some((c) => c.nazwa === "S/l dragonflag eccentric"));
    assert.ok(bez.some((c) => c.nazwa === "B/l dragonflag eccentric"));
    assert.ok(bez.some((c) => c.nazwa === "Reverse Nordic"));
    assert.ok(bez.some((c) => c.nazwa === "Swiss ball leg curl"));
    assert.ok(!bez.some((c) => c.nazwa === "Bird dog row"));
    assert.ok(bez.some((c) => c.nazwa === "Glute crusher"));
    // Dokładnie te dwa, na których trener się potknął.
    assert.ok(bez.some((c) => c.nazwa === "SLDL balance"));
    assert.ok(bez.some((c) => c.nazwa === "Dead bug izo + OH"));
  });

  test("Dead bug izo + OH ma ciężar ustawiany ręcznie, nie masę ciała", () => {
    // Decyzja trenera z 24.09.2026 (wcześniej, 21.09, zostało „masa ciała").
    // Trener wpisuje ciężar sam, klient widzi go w planie i może zapisać kg.
    const deadBug = katalog.wszystkie.find((c) => c.id === "EX-0049")!;
    assert.equal(deadBug.nazwa, "Dead bug izo + OH");
    assert.equal(deadBug.progresja, "ręczne ustawienie");
  });
});

describe("to samo zdanie w silniku i w przeglądarce", () => {
  test("konsola powtarza powody co do znaku", () => {
    const app = zrodlo("public/serie-maksymalne.js");
    for (const p of PROGRESJE_BEZ_CIEZARU) {
      const powod = dlaczegoBezSeriiMaksymalnej(p)!;
      assert.ok(app.includes(`"${p}": "${powod}"`),
        `w public/serie-maksymalne.js nie ma powodu dla „${p}" albo brzmi inaczej niż w silniku:\n  ${powod}`);
    }
  });

  test("granica powtórzeń jest wszędzie ta sama", () => {
    assert.equal(POWT_MAX, 15);
    for (const plik of ["public/serie-maksymalne.js", "public/klient/pomiary.js"]) {
      const tresc = zrodlo(plik);
      const m = tresc.match(/const MAKS_POWTORZEN(?:_SERII)? = (\d+);/);
      assert.ok(m, `${plik} nie ma stałej z granicą powtórzeń`);
      assert.equal(Number(m![1]), POWT_MAX, plik);
    }
  });
});
