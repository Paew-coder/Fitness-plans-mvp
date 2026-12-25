/**
 * Konsola trenera jest podzielona na pliki, które biorą funkcje od siebie
 * nawzajem (25.12.2026). Jedna literówka w `import` i przeglądarka nie
 * uruchamia **niczego** — zostaje pusty ekran. Plik, którego nikt nie
 * importuje, milczy z kolei bez błędu: jego przyciski po prostu nie działają.
 * Jedno i drugie widać w tekście, bez przeglądarki.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const zrodlo = (plik: string) => readFileSync(join(PUBLIC, plik), "utf-8");
const pliki = readdirSync(PUBLIC).filter((p) => p.endsWith(".js"));

/** `import { a, b } from "./x.js"` i `import "./x.js"`. */
const importy = (plik: string) =>
  [...zrodlo(plik).matchAll(/^import (?:\{([^}]*)\} from )?"\.\/([^"]+)";/gm)]
    // Adres względem pliku — konsola bierze też moduły z podkatalogu `ruch/`.
    .map((m) => ({ skad: posix.join(posix.dirname(plik), m[2]!), nazwy: (m[1] ?? "").split(",").map((n) => n.trim()).filter(Boolean) }));
const eksporty = (plik: string) =>
  new Set([...zrodlo(plik).matchAll(/^export (?:async )?(?:function|const|let) ([\p{L}\w$]+)/gmu)].map((m) => m[1]));

describe("pliki konsoli trenera", () => {
  test("każda importowana nazwa istnieje w pliku, z którego jest brana", () => {
    for (const plik of pliki) {
      for (const { skad, nazwy } of importy(plik)) {
        assert.ok(existsSync(join(PUBLIC, skad)), `${plik} importuje ${skad}, którego nie ma`);
        const sa = eksporty(skad);
        for (const nazwa of nazwy) assert.ok(sa.has(nazwa), `${plik}: w ${skad} nie ma „${nazwa}”`);
      }
    }
  });

  test("każdy plik wczytuje się razem z app.js", () => {
    const wczytane = new Set<string>();
    const wczytaj = (plik: string) => {
      if (wczytane.has(plik)) return;
      wczytane.add(plik);
      for (const { skad } of importy(plik)) wczytaj(skad);
    };
    wczytaj("app.js");
    assert.deepEqual(pliki.filter((p) => !wczytane.has(p)), []);
  });

  test("żaden plik nie zależy od siebie w kółko", () => {
    const idz = (plik: string, droga: string[]) => {
      assert.ok(!droga.includes(plik), [...droga, plik].join(" → "));
      for (const { skad } of importy(plik)) idz(skad, [...droga, plik]);
    };
    idz("app.js", []);
  });
});
