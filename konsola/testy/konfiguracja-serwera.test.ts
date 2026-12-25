/**
 * Ustawienia z `.env` na serwerze (25.12.2026).
 *
 *  - ponowna instalacja kasowała z `.env` wszystko poza kluczem do AI — ze strony
 *    prywatności znikał administrator danych,
 *  - README opisuje limity nagrań jako ustawienia, ale `docker-compose.yml` nie
 *    przekazywał ich do konsoli: wpis w `.env` nie robił nic, bez słowa.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog } from "./pomoc.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const czytaj = (plik: string) => readFileSync(join(KONSOLA, plik), "utf-8");

describe("docker-compose.yml przekazuje ustawienia do konsoli", () => {
  const konsola = czytaj("docker-compose.yml").split(/^ {2}caddy:/m)[0]!;
  const przekazane = new Map([...konsola.matchAll(/^ {6}([A-Z_]+): \$\{([A-Z_]+):-([^}]*)\}$/gm)]
    .map((m) => { assert.equal(m[1], m[2], "nazwa w .env inna niż w konsoli"); return [m[1]!, m[3]!]; }));

  test("każdy limit z kodu, z tą samą wartością domyślną", () => {
    const limity = ["od-klienta.ts", "analizy-biegu.ts"]
      .flatMap((plik) => [...czytaj(plik).matchAll(/liczbaZEnv\("([A-Z_]+)", (\d+)\)/g)]);
    assert.ok(limity.length >= 8, `znaleziono tylko ${limity.length} — wzorzec do poprawy`);
    for (const [, nazwa, domyslna] of limity) assert.equal(przekazane.get(nazwa!), domyslna, nazwa);
    assert.equal(przekazane.get("POWIADOMIENIA_OPOZNIENIE_S"),
      /POWIADOMIENIA_OPOZNIENIE_S \?\? (\d+)/.exec(czytaj("powiadomienia.ts"))![1]);
  });

  test("każde ustawienie wymienione w README", () => {
    const opisane = new Set(czytaj("README.md").match(/\b(?:NAGRANI[AE]|ODPOWIEDZ|ANALIZA|ANALIZY|POWIADOMIENIA)_[A-Z_]*[A-Z]\b/g));
    opisane.delete("NAGRANIA_CRAFTMYPLAN");   // ścieżka, w obrazie stała
    assert.ok(opisane.size >= 10);
    assert.deepEqual([...opisane].filter((n) => !przekazane.has(n)), []);
  });
});

test("ponowna instalacja zmienia tylko domenę i e-mail, resztę .env zostawia", {
  skip: process.platform === "win32" ? "instalator działa tylko na serwerze z Linuksem" : false,
}, async () => {
  const katalog = mkdtempSync(join(tmpdir(), "instaluj-"));
  const programy = join(katalog, "programy");
  const kod = join(katalog, "kod");
  mkdirSync(programy);
  mkdirSync(join(kod, ".git"), { recursive: true });
  mkdirSync(join(kod, "konsola"));
  // Nic prawdziwego: ani gita, ani Dockera, ani crona.
  for (const p of ["git", "docker", "crontab", "systemctl", "apt-get", "curl"]) {
    writeFileSync(join(programy, p), "#!/bin/sh\nexit 0\n");
    chmodSync(join(programy, p), 0o755);
  }
  const env = join(kod, "konsola", ".env");
  const instaluj = (domena: string) => {
    const w = spawnSync("bash", [join(KONSOLA, "wdrozenie", "instaluj.sh"), domena, "trener@example.com"], {
      encoding: "utf-8", env: { ...process.env, PATH: `${programy}${delimiter}${process.env.PATH}`, KATALOG_CRAFTMYPLAN: kod },
    });
    assert.equal(w.status, 0, w.stdout + w.stderr);
    return readFileSync(env, "utf-8");
  };
  try {
    assert.equal(instaluj("pierwsza.example.com"), "DOMENA=pierwsza.example.com\nEMAIL=trener@example.com\n");
    const reszta = 'ANTHROPIC_API_KEY=zmyslony\n# limity\nNAGRANIA_LIMIT_MB=8000\nDANE_ADMINISTRATORA="Jan Przykładowy, ul. Zmyślona 1"\n'
      + "KONTAKT_ADMINISTRATORA=jan@example.com\n";
    writeFileSync(env, `EMAIL=stary@example.com\n${reszta}DOMENA=stara.example.com\n`);
    assert.equal(instaluj("nowa.example.com"), `DOMENA=nowa.example.com\nEMAIL=trener@example.com\n${reszta}`);
    assert.equal(statSync(env).mode & 0o077, 0, "w pliku jest klucz — czyta go tylko właściciel");
  } finally { await usunKatalog(katalog); }
});
