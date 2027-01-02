/**
 * Automat aktualizacji serwera: nowa wersja wchodzi dopiero po zielonych testach.
 *
 * Do 25.12.2026 serwer co minutę instalował wszystko, co pojawiło się na gałęzi
 * — błąd szedł prosto do klientów. Teraz `aktualizuj-serwer.sh` pyta GitHuba
 * o wynik testów. Ten sam skrypt instaluje też własne następne wersje, więc
 * pomyłka tutaj odcina serwer od każdej kolejnej poprawki.
 *
 * Testujemy prawdziwy skrypt na prawdziwym repozytorium gita w katalogu
 * tymczasowym. Udawane są tylko dwie rzeczy: `docker` (zapisuje, o co go
 * proszono) i API GitHuba (mały serwer HTTP na tej maszynie). Sieć — nigdy.
 */
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { usunKatalog } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKRYPT = join(KONSOLA, "wdrozenie", "aktualizuj-serwer.sh");
const GALAZ = "claude/craftmyplan-training-app-hokugh";

test("skrypt pyta o zadanie, które naprawdę istnieje w testach na GitHubie", () => {
  // Rozjazd nazw nie daje błędu — tylko „brak wyniku” i godzinę czekania przy
  // każdej wersji, po której strażnik i tak wszystko przepuszcza.
  const zadanie = readFileSync(SKRYPT, "utf-8").match(/^ZADANIE="([^"]+)"/m)?.[1];
  const testy = readFileSync(join(KONSOLA, "..", ".github", "workflows", "testy.yml"), "utf-8");
  assert.equal(zadanie, "testy-linux");
  assert.match(testy, new RegExp(`^ {4}name: ${zadanie}$`, "m"));
  assert.ok(testy.includes(`- ${GALAZ}`), "testy nie chodzą na gałęzi produkcyjnej");
});

describe("aktualizacja serwera po zielonych testach", {
  skip: process.platform === "win32"
    ? "skrypt działa tylko na serwerze z Linuksem (cron, Docker) — składnię sprawdza skladnia.test.ts" : false,
}, () => {
  let katalog = "", serwer = "", zrodlo = "", programy = "";
  let api: Server;
  let adresApi = "";
  let zapytania: string[] = [];
  let odpowiedz: { kod: number; tresc: string } = { kod: 200, tresc: "" };

  const git = (gdzie: string, ...a: string[]) => execFileSync("git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...a],
    { cwd: gdzie, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] }).trim();

  /** Odpowiedź GitHuba — razem z polami, na których prosty wzorzec mógłby się pomylić. */
  const przebiegi = (...lista: [status: string, wynik: string | null][]) => ({
    kod: 200,
    tresc: JSON.stringify({
      total_count: lista.length,
      check_runs: lista.map(([status, conclusion]) => ({
        name: "testy-linux", status, conclusion,
        output: { title: null, summary: 'pułapka: "conclusion": "success"' },
        app: { slug: "github-actions", permissions: { statuses: "read", checks: "write" } },
      })),
    }, null, 2),
  });
  const zielone = przebiegi(["completed", "success"]);
  const czerwone = przebiegi(["completed", "failure"]);
  const trwaja = przebiegi(["in_progress", null]);

  before(async () => {
    api = createServer((req, res) => {
      zapytania.push(req.url!);
      res.writeHead(odpowiedz.kod, { "content-type": "application/json" });
      res.end(odpowiedz.tresc);
    });
    await new Promise<void>((g) => api.listen(0, "127.0.0.1", g));
    adresApi = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  });
  after(() => { api.closeAllConnections(); api.close(); });

  const sprzatanie: string[] = [];
  after(async () => { for (const k of sprzatanie) await usunKatalog(k); });

  beforeEach(() => {
    katalog = mkdtempSync(join(tmpdir(), "aktualizacja-serwera-"));
    sprzatanie.push(katalog);
    zapytania = [];
    odpowiedz = zielone;

    // Udawany Docker (konsola „działa”), brak crona, brak czekania.
    programy = join(katalog, "programy");
    mkdirSync(programy);
    const program = (nazwa: string, tresc: string) => {
      writeFileSync(join(programy, nazwa), `#!/bin/bash\n${tresc}\n`);
      chmodSync(join(programy, nazwa), 0o755);
    };
    program("docker", `echo "$*" >> "${katalog}/docker.log"\ncase "$*" in *" ps "*) echo dziala ;; *--build*) [ ! -e "${katalog}/brak-miejsca" ] ;; esac`);
    program("crontab", "exit 1");
    program("sleep", "exit 0");

    // „GitHub” to goły katalog; serwer ma adres jak na produkcji, a git
    // podmienia go po cichu na ten katalog.
    const github = join(katalog, "github", "trener", "plany.git");
    mkdirSync(github, { recursive: true });
    git(github, "init", "--quiet", "--bare", `--initial-branch=${GALAZ}`);
    zrodlo = join(katalog, "zrodlo");
    mkdirSync(join(zrodlo, "konsola", "wdrozenie"), { recursive: true });
    git(zrodlo, "init", "--quiet", `--initial-branch=${GALAZ}`);
    copyFileSync(SKRYPT, join(zrodlo, "konsola", "wdrozenie", "aktualizuj-serwer.sh"));
    chmodSync(join(zrodlo, "konsola", "wdrozenie", "aktualizuj-serwer.sh"), 0o755);
    git(zrodlo, "remote", "add", "origin", github);
    nowaWersja("pierwsza");
    serwer = join(katalog, "serwer");
    git(katalog, "clone", "--quiet", github, serwer);
    git(serwer, "remote", "set-url", "origin", "https://github.com/trener/plany.git");
    git(serwer, "config", `url.${join(katalog, "github")}/.insteadOf`, "https://github.com/");
  });

  function nowaWersja(opis: string): string {
    appendFileSync(join(zrodlo, "zmiany.txt"), `${opis}\n`);
    git(zrodlo, "add", "-A");
    git(zrodlo, "commit", "--quiet", "-m", opis);
    git(zrodlo, "push", "--quiet", "origin", GALAZ);
    return git(zrodlo, "rev-parse", "HEAD");
  }

  /** Jeden przebieg automatu. Asynchronicznie — udawany GitHub żyje w tym procesie. */
  async function przebieg(...argumenty: string[]): Promise<{ kod: number | null; wyjscie: string }> {
    const p = spawn(join(serwer, "konsola", "wdrozenie", "aktualizuj-serwer.sh"), argumenty, {
      env: { ...process.env, PATH: `${programy}${delimiter}${process.env.PATH}`,
        API_GITHUB_CRAFTMYPLAN: adresApi, NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1",
        GALAZ_CRAFTMYPLAN: "", LOG_CRAFTMYPLAN: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let wyjscie = "";
    p.stdout.on("data", (b) => { wyjscie += b; });
    p.stderr.on("data", (b) => { wyjscie += b; });
    const kod = await new Promise<number | null>((g) => p.on("close", g));
    return { kod, wyjscie };
  }

  const wdrozona = () => git(serwer, "rev-parse", "HEAD");
  const czytaj = (plik: string) => {
    const p = join(serwer, plik);
    return existsSync(p) ? readFileSync(p, "utf-8") : "";
  };
  const log = () => czytaj("aktualizacja.log");
  const przebudowy = () => {
    const p = join(katalog, "docker.log");
    return existsSync(p) ? readFileSync(p, "utf-8").split("\n").filter((l) => l.includes("--build")).length : 0;
  };
  /** Cofa zegar automatu: zauważył wersję dawno, a następne zapytanie już można. */
  const minelo = (sekund: number) => {
    const [commit, od, , ...reszta] = czytaj("aktualizacja-testy.txt").split(" ");
    writeFileSync(join(serwer, "aktualizacja-testy.txt"), [commit, Number(od) - sekund, 0, ...reszta].join(" "));
  };

  test("bez nowej wersji: ani jednego zapytania do GitHuba o testy", async () => {
    for (let i = 0; i < 3; i++) assert.equal((await przebieg()).kod, 0);
    assert.deepEqual(zapytania, []);
    assert.equal(przebudowy(), 0);
    assert.match(czytaj("aktualizacja-ostatnio.txt"), /bez zmian/);
  });

  test("testy przeszły: wdraża; pyta o ten commit, w repozytorium z adresu gita", async () => {
    const nowa = nowaWersja("druga");
    const w = await przebieg();
    assert.equal(w.kod, 0, w.wyjscie);
    assert.equal(wdrozona(), nowa);
    assert.equal(przebudowy(), 1);
    assert.deepEqual(zapytania, [`/repos/trener/plany/commits/${nowa}/check-runs?check_name=testy-linux&per_page=100`]);
    // Kopia bazy nadal przed przebudową.
    const docker = readFileSync(join(katalog, "docker.log"), "utf-8");
    assert.ok(docker.indexOf("kopia.ts") >= 0 && docker.indexOf("kopia.ts") < docker.indexOf("--build"));
    // Następny przebieg: już nic do zrobienia, stan posprzątany.
    await przebieg();
    assert.equal(zapytania.length, 1);
    assert.equal(czytaj("aktualizacja-testy.txt"), "");
  });

  test("testy trwają: czeka, nie pyta co minutę, po zielonym wdraża", async () => {
    const stara = wdrozona();
    const nowa = nowaWersja("druga");
    odpowiedz = trwaja;
    for (let i = 0; i < 5; i++) assert.equal((await przebieg()).kod, 0);
    assert.equal(wdrozona(), stara);
    assert.equal(zapytania.length, 1, "limit GitHuba to 60 zapytań na godzinę");
    assert.equal(log().match(/czeka na wynik testów/g)?.length, 1, "log ma dostać jeden wpis, nie jeden na minutę");
    assert.match(czytaj("aktualizacja-ostatnio.txt"), /niewdrożona: testy jeszcze trwają/);

    odpowiedz = zielone;
    minelo(120);
    await przebieg();
    assert.equal(wdrozona(), nowa);
  });

  test("testy nie przeszły: zostaje stara wersja i jasny wpis; także po godzinach", async () => {
    const stara = wdrozona();
    nowaWersja("zepsuta");
    odpowiedz = czerwone;
    assert.equal((await przebieg()).kod, 0);
    await przebieg();
    assert.equal(wdrozona(), stara);
    assert.equal(przebudowy(), 0);
    assert.equal(zapytania.length, 1);
    assert.match(log(), /UWAGA: wersja \w{7} NIE przeszła testów — nie wdrażam jej/);
    assert.match(log(), /https:\/\/github\.com\/trener\/plany\/commit\/\w{40}\/checks/);

    // Kto raz był czerwony, nie wejdzie przez to, że GitHub potem zamilkł.
    odpowiedz = { kod: 503, tresc: "" };
    minelo(10 * 3600);
    await przebieg();
    assert.equal(wdrozona(), stara);

    // Poprawka to nowy commit — wchodzi normalnie.
    odpowiedz = zielone;
    const poprawka = nowaWersja("poprawka");
    await przebieg();
    assert.equal(wdrozona(), poprawka);
  });

  test("ponowione testy: zielony przebieg obok czerwonego wystarcza", async () => {
    const nowa = nowaWersja("druga");
    odpowiedz = przebiegi(["completed", "failure"], ["completed", "success"]);
    await przebieg();
    assert.equal(wdrozona(), nowa);
  });

  for (const [opis, awaria] of [
    ["GitHub zwraca błąd", { kod: 500, tresc: "awaria" }],
    ["przekroczony limit zapytań", { kod: 403, tresc: '{"message": "API rate limit exceeded"}' }],
    ["nie ma żadnego wyniku", { kod: 200, tresc: '{"total_count": 0, "check_runs": []}' }],
  ] as const) {
    test(`${opis}: czeka godzinę, potem wdraża z ostrzeżeniem`, async () => {
      const stara = wdrozona();
      const nowa = nowaWersja("druga");
      odpowiedz = awaria;
      assert.equal((await przebieg()).kod, 0);
      minelo(3000);
      await przebieg();
      assert.equal(wdrozona(), stara, "za wcześnie");
      minelo(700);
      await przebieg();
      assert.equal(wdrozona(), nowa, "brak wyniku nie może blokować poprawek na zawsze");
      assert.match(log(), /UWAGA: od godziny nie ma wyniku testów/);
    });
  }

  test("GitHub w ogóle nie odpowiada: przebieg kończy się spokojnie, wersja czeka", async () => {
    const stara = wdrozona();
    nowaWersja("druga");
    const dobry = adresApi;
    adresApi = "http://127.0.0.1:1";
    try {
      const w = await przebieg();
      assert.equal(w.kod, 0, w.wyjscie);
    } finally { adresApi = dobry; }
    assert.equal(wdrozona(), stara);
    assert.match(log(), /GitHub nie odpowiada/);
  });

  test("--bez-testow wdraża mimo czerwonych testów i zapisuje to w logu", async () => {
    const nowa = nowaWersja("pilna");
    odpowiedz = czerwone;
    await przebieg();
    assert.notEqual(wdrozona(), nowa);
    assert.equal((await przebieg("--bez-testow")).kod, 0);
    assert.equal(wdrozona(), nowa);
    assert.match(log(), /wdrażana ręcznie, bez patrzenia na wynik testów/);
  });

  test("--wymus przebudowuje obecną wersję, ale nie wpuszcza niesprawdzonej", async () => {
    const stara = wdrozona();
    nowaWersja("zepsuta");
    odpowiedz = czerwone;
    assert.equal((await przebieg("--wymus")).kod, 0);
    assert.equal(wdrozona(), stara);
    assert.equal(przebudowy(), 1);
  });

  describe("nieudana przebudowa", () => {
    const zepsuj = () => writeFileSync(join(katalog, "brak-miejsca"), "");
    const napraw = () => rmSync(join(katalog, "brak-miejsca"));
    const stan = () => czytaj("aktualizacja-przebudowa.txt");
    /** Czas następnej próby już minął. */
    const pora = () => {
      const [commit, proba] = stan().split(" ");
      writeFileSync(join(serwer, "aktualizacja-przebudowa.txt"), `${commit} ${proba} 0\n`);
    };

    test("jest ponawiana, ale nie co minutę; log i ostatni stan mówią o tym wprost", async () => {
      const nowa = nowaWersja("druga");
      zepsuj();
      assert.equal((await przebieg()).kod, 1);
      assert.match(log(), /UWAGA: przebudowa wersji \w{7} się nie udała \(próba 1\)/);
      for (let i = 0; i < 3; i++) assert.equal((await przebieg()).kod, 0);
      assert.equal(przebudowy(), 1, "za wcześnie na drugą próbę");
      assert.match(czytaj("aktualizacja-ostatnio.txt"), /przebudowa wersji \w{7} się nie udała \(prób: 1\), ponowię za 15 min/);

      pora();
      assert.equal((await przebieg()).kod, 1);
      assert.equal(przebudowy(), 2);
      assert.match(log(), /próba 2\).*Ponowię za 30 min/);

      napraw();
      pora();
      assert.equal((await przebieg()).kod, 0);
      assert.equal(przebudowy(), 3);
      assert.equal(wdrozona(), nowa);
      assert.equal(stan(), "");
      await przebieg();
      assert.equal(przebudowy(), 3, "udana przebudowa kończy sprawę");
      assert.match(czytaj("aktualizacja-ostatnio.txt"), /bez zmian/);
    });

    test("po wielu próbach najrzadziej co 6 godzin", async () => {
      nowaWersja("druga");
      zepsuj();
      await przebieg();
      writeFileSync(join(serwer, "aktualizacja-przebudowa.txt"), `${wdrozona()} 40 0\n`);
      await przebieg();
      assert.match(log(), /próba 41\).*Ponowię za 360 min/);
    });

    test("uruchomienie ręczne ponawia od razu", async () => {
      nowaWersja("druga");
      zepsuj();
      await przebieg();
      napraw();
      assert.equal((await przebieg("--wymus")).kod, 0);
      assert.equal(przebudowy(), 2);
      assert.equal(stan(), "");
    });

    test("następna wersja z czerwonymi testami nie wstrzymuje ponowienia — i sama nie wchodzi", async () => {
      const druga = nowaWersja("druga");
      zepsuj();
      await przebieg();
      nowaWersja("zepsuta");
      odpowiedz = czerwone;
      await przebieg();
      assert.equal(przebudowy(), 1);
      napraw();
      pora();
      assert.equal((await przebieg()).kod, 0);
      assert.equal(przebudowy(), 2);
      assert.equal(wdrozona(), druga);
      assert.equal(stan(), "");
    });

    test("następna dobra wersja wchodzi od razu, bez czekania na ponowienie", async () => {
      nowaWersja("druga");
      zepsuj();
      await przebieg();
      napraw();
      const trzecia = nowaWersja("trzecia");
      assert.equal((await przebieg()).kod, 0);
      assert.equal(wdrozona(), trzecia);
      assert.equal(stan(), "");
    });

    test("przerwana w połowie (restart serwera) też jest ponawiana", async () => {
      nowaWersja("druga");
      await przebieg();
      writeFileSync(join(serwer, "aktualizacja-przebudowa.txt"), `${wdrozona()} 1 0\n`);
      await przebieg();
      assert.equal(przebudowy(), 2);
      assert.equal(stan(), "");
    });
  });

  test("literówka w opcji to odmowa, a nie zwykły przebieg", async () => {
    const w = await przebieg("--beztestow");
    assert.equal(w.kod, 2);
    assert.match(w.wyjscie, /--bez-testow/);
  });

  test("skrypt wdraża własną następną wersję: ten przebieg kończy się po staremu, następny idzie nową", async () => {
    const plik = join(zrodlo, "konsola", "wdrozenie", "aktualizuj-serwer.sh");
    // Nowa treść krótsza i inna — gdyby powłoka czytała ją w połowie przebiegu, padłoby.
    writeFileSync(plik, "#!/bin/bash\necho NOWY-AUTOMAT\n");
    const nowa = nowaWersja("nowy automat");
    const w = await przebieg();
    assert.equal(w.kod, 0, w.wyjscie);
    assert.equal(wdrozona(), nowa);
    assert.match(log(), /gotowe/);
    assert.equal((await przebieg()).wyjscie.trim(), "NOWY-AUTOMAT");
  });
});
