/**
 * Cała droga powrotu z kopii pobranej na komputer (25.12.2026), na zmyślonych
 * danych: konsola z klientami, planami, seriami i nagraniem → „Pobierz bazę”
 * i „Pobierz nagrania” → pusty katalog → odtworzenie według README („Kopia na
 * Twoim komputerze”) → druga konsola pokazuje to samo, bajt w bajt.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { zahaszuj } from "../uwierzytelnianie.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
const KATALOG = mkdtempSync(join(tmpdir(), "odtworzenie-z-kopii-test-"));
const STARE = join(KATALOG, "stary-serwer", "dane");
const NOWE = join(KATALOG, "nowy-serwer", "dane");
const HASLO = "zmyslone-haslo-do-testu";
const FILM = randomBytes(300_000);
const ODPOWIEDZ = randomBytes(5_000);
const FILM_ANALIZY = randomBytes(40_000);

type Konsola = { proces: ChildProcess; adres: string; ciastko: string };
const uruchomione: ChildProcess[] = [];

function srodowisko(dane: string, port: number): NodeJS.ProcessEnv {
  // Nagrania obok bazy, jak na serwerze. Bez przeróbki filmów — te są zmyślone.
  const { ANTHROPIC_API_KEY: _a, NAGRANIA_CRAFTMYPLAN: _n, ...env } = process.env;
  return { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(dane, "craftmyplan.db"),
    KOPIE_CRAFTMYPLAN: join(dane, "kopie"), NAGRANIA_BEZ_KONWERSJI: "1",
    POWIADOMIENIA_OPOZNIENIE_S: "3600" };   // telefon w teście jest zmyślony — nic ma nie wychodzić
}
async function wolnyPort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((g) => s.listen(0, "127.0.0.1", g));
  const { port } = s.address() as AddressInfo;
  await new Promise<void>((g) => { s.close(() => g()); });
  return port;
}
async function uruchom(dane: string): Promise<Konsola> {
  const port = await wolnyPort();
  const proces = spawn(process.execPath, ["--no-warnings", "serwer.ts"], { cwd: KONSOLA, stdio: "ignore", env: srodowisko(dane, port) });
  uruchomione.push(proces);
  const adres = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${adres}/zdrowie`)).ok) return { proces, adres, ciastko: "" }; } catch { /* jeszcze nie */ }
    await new Promise((g) => setTimeout(g, 150));
  }
  throw new Error("konsola nie wstała");
}
async function zatrzymaj(p: ChildProcess): Promise<void> {
  if (p.exitCode !== null || p.signalCode !== null) return;
  p.kill("SIGKILL");
  await once(p, "exit");
}
const zapytaj = (k: Konsola, sciezka: string, metoda = "GET", cialo?: unknown, typ = "application/json") =>
  fetch(k.adres + sciezka, { method: metoda, headers: { "content-type": typ, cookie: k.ciastko },
    body: cialo instanceof Uint8Array ? cialo : cialo ? JSON.stringify(cialo) : undefined });
async function api(k: Konsola, sciezka: string, metoda = "GET", cialo?: unknown, typ?: string): Promise<any> {
  const r = await zapytaj(k, sciezka, metoda, cialo, typ);
  const tresc = await r.json();
  assert.ok(r.ok, `${metoda} ${sciezka}: ${r.status} ${JSON.stringify(tresc)}`);
  return tresc;
}
const bajty = async (k: Konsola, sciezka: string) => {
  const r = await zapytaj(k, sciezka);
  assert.equal(r.status, 200, sciezka);
  return Buffer.from(await r.arrayBuffer());
};
async function zaloguj(k: Konsola): Promise<void> {
  const r = await zapytaj(k, "/api/logowanie", "POST", { email: email(), haslo: HASLO });
  assert.equal(r.status, 200);
  k.ciastko = r.headers.get("set-cookie")!.split(";")[0]!;
}
const zBazy = <T>(dane: string, co: (d: DatabaseSync) => T): T => {
  const d = new DatabaseSync(join(dane, "craftmyplan.db"));
  try { return co(d); } finally { d.close(); }
};
const email = () => zBazy(STARE, (d) => (d.prepare("SELECT email FROM trener").get() as { email: string }).email);
/** Każda tabela, każdy wiersz — poza sesjami logowania, których w kopii ma nie być. */
const calaBaza = (dane: string) => zBazy(dane, (d) => {
  const tabele = (d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[])
    .map((t) => t.name).filter((n) => n !== "sesja");
  return Object.fromEntries(tabele.map((t) => [t, d.prepare(`SELECT * FROM "${t}"`).all().map((w) => JSON.stringify(w)).sort()]));
});

const plany: { id: string; token: string; nagranie: string; odpowiedz: string }[] = [];
let stara: Konsola;
let analiza = "";

/** Wszystko, co widać: konsola trenera, link klienta i pliki nagrań. */
async function obraz(k: Konsola) {
  const w: Record<string, unknown> = { klienci: await api(k, "/api/klienci"), lista: await api(k, "/api/plany"),
    cwiczenia: await api(k, "/api/cwiczenia"), wlasne: await api(k, "/api/cwiczenia-wlasne"), analiza: await api(k, `/api/analizy-biegu/${analiza}`),
    uwaga: await api(k, "/api/uwaga"), odKlientow: await api(k, "/api/od-klientow") };
  for (const p of plany) {
    w[p.id] = await api(k, `/api/plany/${p.id}`);
    w[`link ${p.id}`] = await api({ ...k, ciastko: "" }, `/api/klient/${p.token}`);
  }
  return w;
}

/** Reszta tego, co może być w bazie: każda tabela ma mieć choć jeden wiersz (02.01.2027). */
async function wypelnijReszte(): Promise<void> {
  const { id, token, nagranie } = plany[0]!;
  const link = `/api/klient/${token}`;
  const wlasne = await api(stara, "/api/cwiczenia-wlasne", "POST",
    { nazwa: "Zmyślone własne", kategoria: "Core", part: "c", coeff: 0.5, progresja: "czas" });
  const { nazwa, kategoria, part, coeff, progresja } = (await api(stara, "/api/cwiczenia")).find((c: any) => c.id === "EX-0011");
  await api(stara, "/api/cwiczenia/EX-0011", "PUT", { nazwa: `${nazwa} — poprawione`, kategoria, part, coeff, progresja });
  // Zmiana w wysłanym planie czeka na zatwierdzenie: baza trzyma wersję trenera i klienta.
  const { plan } = (await api(stara, `/api/plany/${id}`)).zapisany;
  plan.sloty[1].cwiczenieId = wlasne.id;
  plan.sloty[1].uwagi = "komentarz trenera";
  await api(stara, `/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "wysłany" });
  await api(stara, `/api/plany/${id}/jezyk`, "PUT", { jezyk: "en", tlumaczenia: { "komentarz trenera": "coach note" } });
  await api(stara, `/api/nagrania/${nagranie}`, "PUT", { komentarz: "kolana na zewnątrz", ocena: "do poprawy" });
  await api(stara, "/api/notatki", "PUT", { planId: id, positionId: plan.sloty[0].positionId, tydzien: 1, odpowiedz: "odpowiedź trenera" });
  const a = await api(stara, `/api/analizy-biegu?nowyKlient=${encodeURIComponent("Ewa Bez Planu")}&cwiczenie=przysiad`, "POST", FILM_ANALIZY, "video/mp4");
  analiza = a.id;
  await api(stara, `/api/analizy-biegu/${analiza}`, "PUT", { wyniki: { zmyslone: 1 }, notatka: "notatka do analizy" });
  await api(stara, `${link}/waga`, "POST", { planId: id, kg: 81, idZapisu: "zapis-z-telefonu-1" });
  await api(stara, `${link}/powiadomienia`);
  await api(stara, `${link}/powiadomienia`, "POST", { subskrypcja: { endpoint: "https://fcm.googleapis.com/fcm/send/zmyslony",
    keys: { p256dh: Buffer.concat([Buffer.from([4]), randomBytes(64)]).toString("base64url"), auth: randomBytes(16).toString("base64url") } } });
}

before(async () => {
  stara = await uruchom(STARE);
  for (const [klient, ciezar] of [["Jan Przykładowy", 62.5], ["Żaneta Zmyślona", 40]] as const) {
    const { zapisany } = await api(stara, "/api/plany", "POST", { klient, wersja: 1 });
    const id = zapisany.id as string;
    const plan = zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0016";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0016", ciezar: 80, powtorzenia: 1 }];
    await api(stara, `/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "wysłany" });
    const { token } = await api(stara, `/api/plany/${id}/link`, "POST");
    await api(stara, `/api/klienci/${zapisany.klientId}/nagrania`, "PUT", { wlaczone: true });

    const gdzie = { planId: id, resetOd: null, positionId: plan.sloty[0].positionId, tydzien: 1 };
    const link = `/api/klient/${token}`;
    await api(stara, `${link}/odczucie`, "POST", { ...gdzie, serie: [{ ciezar, powtorzenia: 8 }, { ciezar, powtorzenia: 7 }] });
    await api(stara, `${link}/odczucie`, "POST", { ...gdzie, feedback: "za łatwe" });
    await api(stara, `${link}/notatka`, "POST", { ...gdzie, tekst: "zażółć gęślą jaźń" });
    await api(stara, `${link}/waga`, "POST", { planId: id, kg: 81.5 });
    await api(stara, `${link}/dzien`, "POST", { planId: id, resetOd: null, dzien: 1, tydzien: 1 });
    await api(stara, `${link}/nagranie?planId=${id}&positionId=${gdzie.positionId}&tydzien=1`, "POST", FILM, "video/mp4");
    const nagranie = (await api(stara, `/api/plany/${id}`)).odKlienta.nagrania[0].id as string;
    await api(stara, `/api/nagrania/${nagranie}/odpowiedz`, "POST", ODPOWIEDZ, "image/png");
    const odpowiedz = (await api(stara, `/api/plany/${id}`)).odKlienta.nagrania[0].odpowiedzi[0].id as string;
    plany.push({ id, token, nagranie, odpowiedz });
  }
  await wypelnijReszte();
  // Na serwerze konsola ma hasło — więc i tu, żeby pobieranie szło przez logowanie.
  zBazy(STARE, (d) => d.prepare("UPDATE trener SET hash_hasla = ?").run(zahaszuj(HASLO)));
  await zaloguj(stara);
});
after(async () => {
  for (const p of uruchomione) await zatrzymaj(p);
  rmSync(KATALOG, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test("z pobranej bazy i nagrań wstaje cała aplikacja: plany, linki, serie, filmy", async (t) => {
  // 1. Pobranie — tak jak z przeglądarki.
  assert.equal((await zapytaj({ ...stara, ciastko: "" }, "/api/kopia/baza")).status, 401);
  const pobrane = join(KATALOG, "pobrane");
  mkdirSync(pobrane);
  const pobierz = async (sciezka: string) => {
    const r = await zapytaj(stara, sciezka);
    assert.equal(r.status, 200);
    const plik = join(pobrane, /filename="([^"]+)"/.exec(r.headers.get("content-disposition")!)![1]!);
    writeFileSync(plik, Buffer.from(await r.arrayBuffer()));
    return plik;
  };
  const plikBazy = await pobierz("/api/kopia/baza");
  const paczka = await pobierz("/api/kopia/nagrania");
  const przed = await obraz(stara);
  const bazaPrzed = calaBaza(STARE);
  await zatrzymaj(stara.proces);   // stary serwer znika
  // Nowa tabela bez danych w tym teście to coś, czego powrotu nikt nie sprawdził.
  assert.deepEqual(Object.keys(bazaPrzed).filter((t) => !bazaPrzed[t]!.length), [], "tabele bez ani jednego wiersza");
  const czeka = bazaPrzed.plan!.map((w) => JSON.parse(w)).find((w) => w.id === plany[0]!.id);
  assert.ok(czeka.plan_klienta_json && czeka.zmiany_od, "zmiany czekają na zatwierdzenie");

  // 2. Odtworzenie w pustym katalogu, kolejność z README: baza, nagrania, start.
  assert.ok(!existsSync(NOWE));
  const port = await wolnyPort();
  // Narzędzie odmawia, gdy na 4173 chodzi jakakolwiek konsola — na komputerze
  // trenera to możliwe, więc wtedy ta sama funkcja wprost, bez pytania o port.
  const zajety = await fetch("http://127.0.0.1:4173/", { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (zajety) t.diagnostic("port 4173 zajęty — odtworzenie z pominięciem narzędzia");
  const odtworz = zajety
    ? ["--input-type=module", "-e", `await (await import("./baza/odtworzenie.ts")).odtworz(${JSON.stringify(plikBazy)})`]
    : ["narzedzia/przywroc.ts", plikBazy, "--wykonaj"];
  const wynik = spawnSync(process.execPath, ["--no-warnings", ...odtworz], { cwd: KONSOLA, env: srodowisko(NOWE, port), encoding: "utf-8" });
  assert.equal(wynik.status, 0, wynik.stdout + wynik.stderr);
  // Nazwa bez ścieżki i `cwd` zamiast `-C`: tar z Git Basha czyta „C:\…” jako adres.
  const rozpakowanie = spawnSync("tar", ["-xf", basename(paczka)], { cwd: pobrane, encoding: "utf-8" });
  assert.equal(rozpakowanie.status, 0, String(rozpakowanie.error ?? rozpakowanie.stderr));
  cpSync(join(pobrane, "nagrania"), join(NOWE, "nagrania"), { recursive: true });

  // 3. Nowa konsola: dane co do wiersza te same, stare ciastko nie działa, hasło — tak.
  assert.deepEqual(calaBaza(NOWE), bazaPrzed);
  const nowa = await uruchom(NOWE);
  assert.equal((await zapytaj({ ...nowa, ciastko: stara.ciastko }, "/api/plany")).status, 401);
  await zaloguj(nowa);
  assert.deepEqual(await obraz(nowa), przed);
  assert.equal(plany.length, 2);
  for (const p of plany) {
    const doSerii = bazaPrzed.wykonanie!.filter((w) => w.includes(p.id));
    assert.ok(doSerii.length > 0, "w danych testowych są serie");
    const link = { ...nowa, ciastko: "" };
    assert.ok((await bajty(link, `/api/klient/${p.token}/nagranie?id=${p.nagranie}`)).equals(FILM));
    assert.ok((await bajty(link, `/api/klient/${p.token}/odpowiedz?id=${p.odpowiedz}`)).equals(ODPOWIEDZ));
  }
  assert.ok((await bajty(nowa, `/api/analizy-biegu/${analiza}/film`)).equals(FILM_ANALIZY));
  const pliki = (dane: string) => readdirSync(join(dane, "nagrania", "1")).sort();
  assert.deepEqual(pliki(NOWE), pliki(STARE));
  assert.equal(pliki(NOWE).length, 5);

  // 4. Odtworzona konsola nie tylko pokazuje, ale i przyjmuje dalsze zapisy.
  const waga = await zapytaj({ ...nowa, ciastko: "" }, `/api/klient/${plany[0]!.token}/waga`, "POST", { planId: plany[0]!.id, kg: 80 });
  assert.equal(waga.status, 200);
});
