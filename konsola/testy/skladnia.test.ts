/**
 * Czy wszystkie źródła w ogóle się parsują.
 *
 * Powód jest konkretny i powtarzalny: w polskich komunikatach używamy cudzysłowu
 * „…”, a prosty znak `"` w środku łańcucha ograniczonego `"` **zamyka go**.
 * Zdanie w rodzaju `"użyj „Połącz z innym klientem" — historia zostanie"`
 * wygląda niewinnie i wywala parser. Trafiło się to w tym projekcie trzy razy,
 * za każdym razem kończąc się serwerem, który się nie uruchamia.
 *
 * Zwykłe testy tego nie łapią, bo nie importują wszystkiego — `serwer.ts`
 * przy imporcie postawiłby nasłuch. Dlatego parsujemy pliki bez wykonywania.
 *
 * Ta sama pułapka czeka w skryptach powłoki i trafiła się tam za czwartym
 * razem: `echo "katalog „konsola" obok"` urywa łańcuch w połowie i psuje
 * plik uruchamiający całą aplikację. Dlatego sprawdzamy je tym samym trybem
 * „sparsuj, nie wykonuj" — `bash -n`.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { stripTypeScriptTypes } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const SILNIK = join(KONSOLA, "..", "silnik", "src");
// Testy silnika też są kodem — i to właśnie w nich trafił się piąty raz
// cudzysłów „…" urywający łańcuch w połowie.
const TESTY_SILNIKA = join(KONSOLA, "..", "silnik", "testy");
const POMIJANE = new Set(["node_modules", "dane", ".git"]);

const zrodlo = (sciezka: string) => readFileSync(join(KONSOLA, sciezka), "utf-8");

function zrodla(katalog: string): string[] {
  return readdirSync(katalog).flatMap((wpis) => {
    if (POMIJANE.has(wpis)) return [];
    const pelna = join(katalog, wpis);
    if (statSync(pelna).isDirectory()) return zrodla(pelna);
    return [".ts", ".js"].includes(extname(pelna)) ? [pelna] : [];
  });
}

describe("składnia — każdy plik da się sparsować", () => {
  const pliki = [...zrodla(KONSOLA), ...zrodla(SILNIK), ...zrodla(TESTY_SILNIKA)];

  test("znaleziono pliki do sprawdzenia", () => {
    assert.ok(pliki.length > 25, `tylko ${pliki.length} plików — coś nie tak ze skanowaniem`);
  });

  for (const plik of pliki) {
    const nazwa = relative(join(KONSOLA, ".."), plik);
    test(nazwa, () => {
      const kod = readFileSync(plik, "utf-8");
      // `stripTypeScriptTypes` parsuje plik i wywala się na błędzie składni,
      // ale niczego nie wykonuje — czyli sprawdza też `serwer.ts`, którego
      // zwykły import postawiłby nasłuch na porcie.
      // Moduły ES (analiza ruchu, `public/ruch/`, 07.10.2026) mają `import`
      // i `export`, których `new Function` nie przyjmie — parsuje je ten sam
      // parser co TypeScript (JS jest jego podzbiorem), też bez wykonywania.
      const modul = /^\s*(import|export)\s/m.test(kod);
      assert.doesNotThrow(() => {
        if (extname(plik) === ".ts" || modul) stripTypeScriptTypes(kod);
        else new Function(kod);   // skrypty klienta: sam parser, bez uruchamiania
      });
    });
  }
});

describe("składnia — skrypty uruchamiające", () => {
  const KORZEN = join(KONSOLA, "..");
  // Także skrypty serwera (25.12.2026): błąd składni w automacie aktualizacji
  // odcina serwer od każdej następnej poprawki — łącznie z poprawką tego błędu.
  const skrypty = [KORZEN, join(KONSOLA, "wdrozenie")].flatMap((katalog) => readdirSync(katalog)
    .filter((w) => w.endsWith(".command") || w.endsWith(".sh"))
    .map((w) => join(katalog, w)));

  test("skrypty są na swoim miejscu", () => {
    const nazwy = skrypty.map((s) => relative(KORZEN, s).replaceAll("\\", "/"));
    assert.ok(nazwy.some((n) => n.endsWith(".command")), "nie znalazłem żadnego skryptu uruchamiającego w korzeniu");
    assert.ok(nazwy.includes("konsola/wdrozenie/aktualizuj-serwer.sh"), nazwy.join(", "));
  });

  /**
   * Na Windowsie samo `bash` bywa zaślepką WSL-a bez zainstalowanego Linuksa,
   * więc bierzemy ten, który przychodzi razem z Gitem.
   */
  function znajdzBash(): string | null {
    if (process.platform !== "win32") return "bash";
    try {
      const git = execFileSync("git", ["--exec-path"], { encoding: "utf-8" }).trim();
      const zGita = join(git, "..", "..", "..", "bin", "bash.exe");
      return existsSync(zGita) ? zGita : null;
    } catch { return null; }
  }
  const bash = znajdzBash();

  for (const plik of skrypty) {
    test(relative(KORZEN, plik), {
      skip: bash ? false : "na tym Windowsie nie ma basha (przychodzi z Gitem) — skrypty działają na Macu i Linuksie",
    }, () => {
      // `bash -n` czyta i parsuje, ale nie wykonuje ani jednej komendy. Treść
      // idzie wejściem, nie ścieżką — ścieżki Windowsa i basha się różnią.
      assert.doesNotThrow(() => execFileSync(bash!, ["-n"], { input: readFileSync(plik), stdio: "pipe" }));
    });
  }
});

describe("HTML — przycisk nie może stać w <label>", () => {
  /**
   * Kliknięcie w `<label>` uruchamia jego kontrolkę, a kontrolką jest pierwszy
   * element formularza w środku. Grupa przycisków w labelu znaczy więc, że
   * **każde kliknięcie trafia w pierwszy przycisk**.
   *
   * Tak było z zakładkami tygodni: siedziały w `<label>Tydzień …</label>`,
   * więc klik w „T4" wracał natychmiast na „T1". Przełączanie tygodni nie
   * działało wcale, a ekran planu istnieje właśnie po to, żeby ustawiać sześć
   * tygodni parametrów. Nie widać tego z kodu JavaScriptu — handler jest
   * poprawny i nawet się uruchamia.
   */
  for (const plik of ["public/index.html", "public/klient/index.html", "public/logowanie.html"]) {
    test(plik, () => {
      // Komentarze wycinamy: opis tej właśnie pułapki zawiera słowo <label>
      // i bez tego test wykrywałby sam siebie.
      const html = zrodlo(plik).replace(/<!--[\s\S]*?-->/g, "");
      const etykiety = [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)];
      const zPrzyciskiem = etykiety
        .map((m) => m[1] ?? "")
        .filter((wnetrze) => /<button\b/.test(wnetrze));

      assert.deepEqual(zPrzyciskiem, [],
        "przenieś grupę przycisków do <div class=\"pole\"> z <span class=\"etykieta-pola\">");
    });
  }
});

describe("składnia — pułapka polskiego cudzysłowu", () => {
  test("wykrywa prosty cudzysłów zamykający łańcuch przedwcześnie", () => {
    // Ten sam kształt, który trzy razy zepsuł serwer. Gdyby `stripTypeScriptTypes`
    // przestało się na tym wywalać, powyższy test przestałby cokolwiek chronić.
    const pulapka = 'const x = "użyj „Połącz" — historia zostanie zachowana";';
    assert.throws(() => stripTypeScriptTypes(pulapka));

    const poprawnie = 'const x = "użyj „Połącz” — historia zostanie zachowana";';
    assert.doesNotThrow(() => stripTypeScriptTypes(poprawnie));
  });
});
