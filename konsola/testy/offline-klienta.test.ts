/**
 * Tryb offline aplikacji klienta — umowa między trzema plikami.
 *
 * Test czyta źródła, a nie zachowanie, i to jest świadomy wybór: prawdziwe
 * sprawdzenie wymaga przeglądarki z service workerem, a błąd, po którym ten
 * plik powstał, polegał właśnie na **rozjeździe między plikami**, nie na złej
 * logice w żadnym z nich.
 *
 * Co się stało: worker leży w `/klient/`, więc rejestrował się z domyślnym
 * zakresem `/klient/`. Klient otwiera `/k/<token>` — adres spoza tego zakresu.
 * Worker instalował się poprawnie i **nigdy nie przejmował strony**, którą
 * klient faktycznie otwiera. Tryb offline, reklamowany jako „działa bez
 * zasięgu", nie działał wcale: bez sieci przeglądarka pokazywała własny błąd,
 * a zapisanego lokalnie planu nie miał kto odczytać.
 *
 * Naprawa wymaga zgody trzech miejsc naraz — i to pilnują poniższe testy.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const zrodlo = (sciezka: string) => readFileSync(join(KONSOLA, sciezka), "utf-8");

describe("offline klienta — zakres service workera", () => {
  test("aplikacja rejestruje workera z zakresu korzenia", () => {
    const app = zrodlo("public/klient/app.js");
    const rejestracja = app.match(/serviceWorker\.register\([^)]*\)/s)?.[0] ?? "";
    assert.match(rejestracja, /["']\/klient\/sw\.js["']/, "worker leży w /klient/");
    assert.match(rejestracja, /scope:\s*["']\/["']/,
      "bez jawnego zakresu worker nie obejmuje /k/<token>, czyli adresu klienta");
  });

  test("serwer pozwala workerowi na szerszy zakres", () => {
    const serwer = zrodlo("serwer/pliki.ts");
    assert.match(serwer, /service-worker-allowed/i,
      "przeglądarka odrzuci zakres '/' bez zgody serwera");
    assert.match(serwer, /\/klient\/sw\.js/,
      "nagłówek ma dotyczyć wyłącznie pliku workera");
  });

  test("worker nie dotyka adresów konsoli trenera", () => {
    const sw = zrodlo("public/klient/sw.js");
    // Zakres "/" obejmuje też konsolę — gdyby worker serwował ją ze swojego
    // cache, trener dostałby aplikację klienta zamiast swojego ekranu.
    assert.match(sw, /startsWith\("\/k\/"\)/);
    assert.match(sw, /startsWith\("\/klient\/"\)/);
    assert.match(sw, /if \(!nasze\(url\.pathname\)\) return;/,
      "wszystko poza aplikacją klienta ma iść do sieci normalną drogą");
  });

  test("szkielet zawiera samą stronę, nie tylko style i skrypt", () => {
    const sw = zrodlo("public/klient/sw.js");
    const szkielet = sw.match(/const SZKIELET = \[[^\]]*\]/s)?.[0] ?? "";
    for (const plik of ["/klient/index.html", "/klient/style.css", "/klient/app.js"]) {
      assert.ok(szkielet.includes(plik), `${plik} musi być w szkielecie`);
    }
  });

  test("każdy moduł aplikacji jest w szkielecie (inaczej offline nie wstanie nic)", () => {
    // Karta ćwiczenia z filmem (09.10.2026) to pierwszy osobny moduł klienta.
    // Bez niego w cache przeglądarka bez zasięgu nie wykona nawet app.js.
    // Od podziału app.js (25.12.2026) moduły importują też siebie nawzajem —
    // idziemy po wszystkich importach, także zapisanych w kilku linijkach.
    const sw = zrodlo("public/klient/sw.js");
    const szkielet = sw.match(/const SZKIELET = \[[^\]]*\]/s)?.[0] ?? "";
    const importy = new Set(["app.js"]);
    for (const plik of importy) {
      const kod = zrodlo(`public/klient/${plik}`);
      for (const m of kod.matchAll(/^import [^"]*from "([^"]+)";/gm)) {
        assert.match(m[1]!, /^\.\/[a-z-]+\.js$/, `${plik}: import „${m[1]}” spoza katalogu klienta`);
        importy.add(m[1]!.slice(2));
      }
    }
    assert.ok(importy.has("karta-cwiczenia.js"), "app.js importuje kartę ćwiczenia");
    assert.ok(importy.has("pomocnicze.js"), "importy w kilku linijkach też się liczą");
    for (const plik of importy) assert.ok(szkielet.includes(`"/klient/${plik}"`), `/klient/${plik} musi być w szkielecie`);
  });

  test("wersja cache jest podbita przy zmianie szkieletu", () => {
    // Nie sprawdzamy konkretnego numeru — tylko tego, że stała istnieje
    // i że aktywacja kasuje wszystko, co do niej nie należy.
    const sw = zrodlo("public/klient/sw.js");
    assert.match(sw, /const CACHE = "trening-v\d+"/);
    assert.match(sw, /caches\.delete/, "stare cache mają znikać przy aktywacji");
    assert.match(sw, /clients\.claim/, "worker ma przejmować stronę od razu");
  });
});

describe("aktualizacja aplikacji u klienta", () => {
  /**
   * Worker odpowiadał wcześniej „z cache, a jak nie ma, to z sieci" — czyli
   * plik raz zapisany zostawał u klienta **na zawsze**. Nowa wersja docierała
   * wyłącznie wtedy, gdy ktoś pamiętał podbić `CACHE`. Zabezpieczenie oparte
   * na pamięci: jedno przeoczenie i wszyscy klienci zostają ze starym kodem,
   * bez żadnego objawu po stronie trenera. Teraz odświeżenie leci w tle.
   */
  test("odpowiedź z cache idzie w parze z odświeżeniem z sieci", () => {
    const sw = zrodlo("public/klient/sw.js");
    assert.match(sw, /caches\.open\(CACHE\)/, "worker nie sięga po swój magazyn");
    assert.match(sw, /magazyn\.put\(plik, odp\)/,
      "worker nie zapisuje świeżej odpowiedzi do cache");
    assert.match(sw, /e\.waitUntil\(odswiezKomplet\(\)\)/,
      "odświeżenie musi dokończyć się także po oddaniu odpowiedzi z cache");
  });

  /**
   * Uruchamia prawdziwy `sw.js` z podstawioną siecią i pamięcią. Aplikacja to
   * moduły importujące się nawzajem — mieszanka starych i nowych nie wstanie,
   * więc worker zapisuje albo cały komplet, albo nic.
   */
  function uruchomWorkera(siec: (plik: string) => Response | Promise<Response>) {
    const zapisane = new Map<string, Response>();
    const sluchacze: Record<string, (e: any) => void> = {};
    const nazwa = (co: any) => (typeof co === "string" ? co : new URL(co.url).pathname);
    const magazyn = {
      match: async (co: any) => zapisane.get(nazwa(co))?.clone(),
      put: async (co: any, odp: Response) => { zapisane.set(nazwa(co), odp); },
    };
    const self = { addEventListener: (n: string, f: any) => { sluchacze[n] = f; }, skipWaiting: async () => {} };
    const caches = { open: async () => magazyn };
    const fetch = async (co: any) => siec(nazwa(co));
    new Function("self", "caches", "fetch", "location", zrodlo("public/klient/sw.js"))(self, caches, fetch, { origin: "https://x" });
    const zdarzenie = async (rodzaj: string, sciezka = "") => {
      const praca: Promise<unknown>[] = [];
      let odpowiedz: Promise<Response> | undefined;
      sluchacze[rodzaj]!({ request: { method: "GET", url: `https://x${sciezka}` },
        waitUntil: (p: Promise<unknown>) => praca.push(p), respondWith: (p: Promise<Response>) => { odpowiedz = p; } });
      const wynik = await odpowiedz;
      return { wynik, praca: await Promise.allSettled(praca) };
    };
    const tresc = async (plik: string) => zapisane.get(plik)?.clone().text();
    return { zapisane, zdarzenie, tresc };
  }

  test("przerwane pobieranie nowej wersji nie zostawia jej połowy", async () => {
    const w = uruchomWorkera((plik) => {
      if (plik === "/klient/stan.js") throw new TypeError("brak sieci");
      return new Response("nowe");
    });
    const { praca } = await w.zdarzenie("install");
    assert.equal(praca[0]!.status, "rejected", "instalacja ma się nie udać i wrócić przy następnym wejściu");
    assert.equal(w.zapisane.size, 0);
  });

  test("odświeżenie w tle: wszystkie pliki albo żaden", async () => {
    let wersja = "stare", brak = "";
    const w = uruchomWorkera((plik) => (plik === brak ? new Response("", { status: 503 })
      : new Response(plik === "/klient/sw.js" ? zrodlo("public/klient/sw.js") : wersja)));
    await w.zdarzenie("install");
    wersja = "nowe"; brak = "/klient/pomiary.js";
    const { wynik } = await w.zdarzenie("fetch", "/klient/app.js");
    assert.equal(await wynik!.text(), "stare", "odpowiedź od razu z pamięci");
    assert.deepEqual([await w.tresc("/klient/app.js"), await w.tresc("/klient/stan.js")], ["stare", "stare"]);
    brak = "";
    await w.zdarzenie("fetch", "/klient/app.js");
    assert.deepEqual([await w.tresc("/klient/app.js"), await w.tresc("/klient/pomiary.js")], ["nowe", "nowe"]);
  });

  test("nowsza wersja na serwerze nie miesza się ze starą w pamięci telefonu", async () => {
    // Nowy app.js może importować moduł, którego stary worker nie zna.
    let wersja = "stare", worker = zrodlo("public/klient/sw.js");
    const w = uruchomWorkera((plik) => new Response(plik === "/klient/sw.js" ? worker : wersja));
    await w.zdarzenie("install");
    wersja = "nowe";
    worker = worker.replace(/const CACHE = "[^"]+"/, 'const CACHE = "trening-v999"');
    await w.zdarzenie("fetch", "/klient/app.js");
    assert.equal(await w.tresc("/klient/app.js"), "stare");
  });

  test("szkielet do zapisania obejmuje wszystkie pliki aplikacji klienta", () => {
    // Dołożony plik, którego nie ma na tej liście, nie trafi do cache — czyli
    // aplikacja przestanie działać bez zasięgu dokładnie w tym miejscu.
    const sw = zrodlo("public/klient/sw.js");
    const wSzkielecie = new Set(
      [...sw.matchAll(/"\/klient\/([^"]+)"/g)].map((m) => m[1]!));
    const naDysku = readdirSync(join(KONSOLA, "public", "klient"))
      .filter((f) => f !== "sw.js");   // worker sam siebie nie cache'uje
    const brakujace = naDysku.filter((f) => !wSzkielecie.has(f));
    assert.deepEqual(brakujace, [],
      `pliki poza szkieletem: ${brakujace.join(", ")}`);
  });
});

describe("ikona na ekranie głównym", () => {
  /**
   * iOS **nie czyta ikon z manifestu**. Bierze wyłącznie `apple-touch-icon`
   * i wyłącznie PNG — bez tego klient, który doda aplikację do ekranu
   * głównego iPhone'a, dostaje zrzut strony zamiast ikony. To jest ta jedna
   * rzecz, która najbardziej odróżnia aplikację od zakładki w przeglądarce.
   */
  test("strona podaje ikonę dla iOS, w formacie który iOS czyta", () => {
    const html = zrodlo("public/klient/index.html");
    const link = html.match(/<link[^>]*apple-touch-icon[^>]*>/)?.[0] ?? "";
    assert.ok(link, "brak apple-touch-icon — iPhone pokaże zrzut strony");
    assert.match(link, /\.png/, "iOS nie przyjmuje SVG jako ikony ekranu głównego");
  });

  test("manifest podaje ikony PNG, w tym maskowalną", () => {
    const manifest = JSON.parse(zrodlo("public/klient/manifest.json"));
    const png = manifest.icons.filter((i: any) => i.type === "image/png");
    assert.ok(png.length >= 2, "Android potrzebuje ikon rastrowych");
    assert.ok(png.some((i: any) => i.purpose?.includes("maskable")),
      "bez maskowalnej system przytnie ikonę po swojemu");
  });

  test("serwer podaje ikony jako obrazy, nie jako plik do pobrania", () => {
    // „application/octet-stream" to dla przeglądarki dość powód, żeby ikonę
    // pominąć — a wygląda to wtedy jak brak ikony, nie jak błąd.
    const serwer = zrodlo("serwer/pliki.ts");
    assert.match(serwer, /"\.png":\s*"image\/png"/);
  });

  test("ikony są w pamięci telefonu razem z resztą aplikacji", () => {
    const sw = zrodlo("public/klient/sw.js");
    for (const plik of ["ikona-180.png", "ikona-192.png", "ikona-512.png"]) {
      assert.ok(sw.includes(plik), `${plik} poza szkieletem — zniknie bez zasięgu`);
    }
  });
});
