/**
 * Przegląd analizy ruchu na prawdziwym filmie (07.10.2026).
 *
 *   npm run przeglad-ruchu
 *
 * Prawdziwe MediaPipe w prawdziwym Chromium: wgranie filmu → analiza klatka
 * po klatce → kąty, powtórzenia, zatrzymana klatka, wybór punktu, sugerowana
 * pozycja, wykres, zapis JSON/CSV, wczytanie zapisu bez filmu, nagranie
 * kamerą. Liczby z MediaPipe nie są dokładne co do stopnia, więc kontrole
 * pilnują sensu (stanie ≈ wyprost, dół przysiadu ≈ duże zgięcie, tyle
 * powtórzeń, ile na filmie), a nie konkretnych wartości.
 *
 * Biblioteka i model idą z pamięci podręcznej na dysku (pobrane raz przez
 * curl), a przeglądarka dostaje je zamiast CDN — przegląd nie zależy od tego,
 * czy Chromium ma dostęp do internetu.
 *
 * Filmy (nie ma ich w repozytorium — licencje i rozmiar):
 *   WIDEO_PRZYSIAD_PRZOD — przysiady z przodu; oczekiwana liczba powtórzeń
 *                          w POWTORZEN_PRZOD (domyślnie 3)
 *   WIDEO_PRZYSIAD_BOK   — przysiad z boku
 *   KAMERA_Y4M           — opcjonalnie: film .y4m podawany jako kamera
 *   ZRZUTY               — katalog na zrzuty ekranu (opcjonalnie)
 * Format: WebM (VP8/VP9) — Chromium z Playwrighta nie odtwarza H.264.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { doliczBledy, pilnujBledow, podsumuj, sprawdz, wczytajPlaywrighta, zSerwerem } from "./przegladarka.ts";
import { doJSON, klatkaZWyniku, nowaSesja, zJSON } from "../public/ruch/sesja.js";
import { INDEKS, LANDMARKI } from "../public/ruch/szkielet.js";
import { sztucznyBieg } from "./sztuczny-bieg.ts";
import { sztuczneNagranie, typowyFilm } from "./sztuczne-cwiczenia.ts";

const WERSJA = "0.10.35";
const PAMIEC = join(homedir(), ".cache", "craftmyplan", `mediapipe-${WERSJA}`);
const ZRZUTY = process.env.ZRZUTY ?? null;
const PRZOD = process.env.WIDEO_PRZYSIAD_PRZOD ?? null;
const BOK = process.env.WIDEO_PRZYSIAD_BOK ?? null;
const POWTORZEN_PRZOD = Number(process.env.POWTORZEN_PRZOD ?? 3);
const KAMERA = process.env.KAMERA_Y4M ?? null;

/** Biblioteka z npm i dwa modele — raz, potem z dysku. */
function przygotujMediaPipe(): void {
  mkdirSync(PAMIEC, { recursive: true });
  if (!existsSync(join(PAMIEC, "package", "vision_bundle.mjs"))) {
    const paczka = join(PAMIEC, "paczka.tgz");
    execFileSync("curl", ["-sSfL", "-o", paczka, `https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-${WERSJA}.tgz`]);
    execFileSync("tar", ["-xzf", paczka, "-C", PAMIEC]);
  }
  for (const m of ["lite", "full"]) {
    const plik = join(PAMIEC, `pose_landmarker_${m}.task`);
    if (!existsSync(plik)) {
      execFileSync("curl", ["-sSfL", "-o", plik,
        `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`]);
    }
  }
}

const TYPY: Record<string, string> = {
  ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".task": "application/octet-stream",
};

/**
 * CDN i magazyn modeli → pliki z dysku; każde inne połączenie poza konsolę
 * jest blokowane i zapisywane. Film ma nie wychodzić z urządzenia, a od
 * MediaPipe 1.0 biblioteka sama wysyła statystyki do Google — ta lista
 * złapie to przy podbiciu wersji.
 */
const obcePolaczenia: string[] = [];

async function podmienZrodla(kontekst: any, adres: string): Promise<void> {
  await kontekst.route("**/*", async (trasa: any) => {
    const url = trasa.request().url();
    if (url.startsWith(adres) || url.startsWith("blob:") || url.startsWith("data:")) return trasa.continue();
    if (url.startsWith(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${WERSJA}/`)
      || url.startsWith("https://storage.googleapis.com/mediapipe-models/")) return trasa.fallback();
    obcePolaczenia.push(url);
    return trasa.abort();
  });
  await kontekst.route(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${WERSJA}/**`, async (trasa: any) => {
    const sciezka = new URL(trasa.request().url()).pathname.split(`@${WERSJA}/`)[1]!;
    const plik = join(PAMIEC, "package", sciezka);
    if (!existsSync(plik)) return trasa.fulfill({ status: 404, body: "brak" });
    await trasa.fulfill({ status: 200, body: readFileSync(plik), headers: {
      "content-type": TYPY[sciezka.slice(sciezka.lastIndexOf("."))] ?? "application/octet-stream",
      "access-control-allow-origin": "*",
    } });
  });
  await kontekst.route("https://storage.googleapis.com/mediapipe-models/**", async (trasa: any) => {
    const nazwa = new URL(trasa.request().url()).pathname.split("/").pop()!;
    const plik = join(PAMIEC, nazwa);
    if (!existsSync(plik)) return trasa.fulfill({ status: 404, body: "brak" });
    await trasa.fulfill({ status: 200, body: readFileSync(plik), headers: {
      "content-type": "application/octet-stream", "access-control-allow-origin": "*",
    } });
  });
}

const stanEkranu = (s: any) => s.evaluate(() => (window as any).__analizaRuchu.stan());
const sesjaEkranu = (s: any) => s.evaluate(() => (window as any).__analizaRuchu.sesja());

async function czekajNaAnalize(s: any, ms = 300_000): Promise<boolean> {
  try {
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: ms });
    await s.waitForSelector("#panel-postepu.ukryty", { state: "attached", timeout: ms });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sztuczna analiza z przodu (bez MediaPipe i bez filmu): lewa strona osoby po
 * prawej stronie obrazu, prawa po lewej, lekki ruch w dół i w górę. Do kontroli
 * ekranu, które nie potrzebują prawdziwego nagrania.
 */
function sztucznaAnaliza(): string {
  const W = 1280, H = 720;
  const sesja = nowaSesja({ cwiczenie: "przysiad", wideo: { nazwa: "sztuczna.webm", szerokosc: W, wysokosc: H },
    analiza: { biblioteka: "sztuczna", model: "brak" } });
  const os: Record<string, [number, number]> = {
    nose: [0, 110], left_ear: [25, 105], right_ear: [-25, 105], left_eye: [12, 100], right_eye: [-12, 100],
    left_eye_inner: [6, 100], right_eye_inner: [-6, 100], left_eye_outer: [18, 100], right_eye_outer: [-18, 100],
    mouth_left: [10, 125], mouth_right: [-10, 125],
    shoulder: [90, 180], elbow: [110, 280], wrist: [115, 370], pinky: [118, 395], index: [112, 400], thumb: [100, 390],
    hip: [70, 400], knee: [75, 520], ankle: [75, 640], heel: [75, 660], foot_index: [85, 680],
  };
  for (let i = 0; i < 12; i++) {
    const dy = 40 * Math.sin((i / 11) * Math.PI);
    const landmarki = LANDMARKI.map((l) => {
      const czesc = l.id.replace(/^(left|right)_/, "");
      const [dx, y] = os[l.id] ?? os[czesc]!;
      const x = os[l.id] ? dx : l.strona === "L" ? dx : -dx;
      const nogi = ["knee", "ankle", "heel", "foot_index"].includes(czesc);
      return { x: (640 + x + (nogi ? 0 : -dy * 0.7)) / W, y: (y + (nogi ? 0 : dy)) / H, z: 0, visibility: 0.95, presence: 0.95 };
    });
    sesja.klatki.push(klatkaZWyniku(i, i * 40, landmarki, null));
  }
  return doJSON(sesja);
}

/**
 * Sztuczny przysiad z boku (23.10.2026, środek ciężkości): osoba zwrócona
 * w prawo, lewa strona bliżej kamery (prawa słabo widoczna i przesunięta —
 * jak zgadywana przez MediaPipe). Goleń, udo i tułów pochylają się
 * i wracają — jedno powtórzenie.
 */
function sztucznyPrzysiadZBoku(klatek = 40, ustaw: ((i: number) => number[]) | null = null): string {
  const W = 1280, H = 720;
  const sesja = nowaSesja({ cwiczenie: "przysiad", wideo: { nazwa: "przysiad-bok.webm", szerokosc: W, wysokosc: H },
    analiza: { biblioteka: "sztuczna", model: "brak" } });
  const rad = (st: number) => (st * Math.PI) / 180;
  for (let i = 0; i < klatek; i++) {
    const g = Math.sin((i / 39) * Math.PI);   // 0 → 1 → 0
    const [a, b, c] = (ustaw?.(i) ?? [5 + 30 * g, 5 + 85 * g, 5 + 40 * g]) as [number, number, number];
    const kostka = { x: 600, y: 640 };
    const kolano = { x: kostka.x + 190 * Math.sin(rad(a)), y: kostka.y - 190 * Math.cos(rad(a)) };
    const biodro = { x: kolano.x - 190 * Math.sin(rad(b)), y: kolano.y - 190 * Math.cos(rad(b)) };
    const bark = { x: biodro.x + 250 * Math.sin(rad(c)), y: biodro.y - 250 * Math.cos(rad(c)) };
    const ucho = { x: bark.x + 60 * Math.sin(rad(c)) + 10, y: bark.y - 60 * Math.cos(rad(c)) };
    const px: Record<string, { x: number; y: number }> = {
      ear: ucho, eye: { x: ucho.x + 20, y: ucho.y - 5 }, eye_inner: { x: ucho.x + 22, y: ucho.y - 5 },
      eye_outer: { x: ucho.x + 18, y: ucho.y - 5 }, mouth: { x: ucho.x + 22, y: ucho.y + 20 },
      shoulder: bark, elbow: { x: bark.x + 110, y: bark.y + 10 }, wrist: { x: bark.x + 220, y: bark.y + 15 },
      pinky: { x: bark.x + 245, y: bark.y + 20 }, index: { x: bark.x + 250, y: bark.y + 15 }, thumb: { x: bark.x + 240, y: bark.y + 10 },
      hip: biodro, knee: kolano, ankle: kostka, heel: { x: kostka.x - 30, y: kostka.y + 15 }, foot_index: { x: kostka.x + 130, y: kostka.y + 15 },
    };
    const landmarki = LANDMARKI.map((l) => {
      const czesc = l.id === "nose" ? "eye" : l.id.startsWith("mouth_") ? "mouth" : l.id.replace(/^(left|right)_/, "");
      const q = px[czesc]!;
      const prawa = l.strona === "P";
      return { x: (q.x + (prawa ? 12 : 0)) / W, y: q.y / H, z: 0, visibility: prawa ? 0.3 : 0.95, presence: prawa ? 0.3 : 0.95 };
    });
    sesja.klatki.push(klatkaZWyniku(i, i * 33.3, landmarki, null));
  }
  return doJSON(sesja);
}

/**
 * Sztuczny przysiad z boku ze sztangą (24.10.2026): ten sam ruch, a w każdej
 * klatce punkt końca gryfu — przy high bar tuż nad barkiem, przy low bar
 * niżej na plecach (za barkiem). Punkty jak ze śledzenia, pewne.
 */
function sztucznyPrzysiadZeSztanga(gryf: "high" | "low"): string {
  const sesja = zJSON(sztucznyPrzysiadZBoku());
  const W = sesja.wideo.szerokosc, H = sesja.wideo.wysokosc;
  // Sztuczna sylwetka stoi barkiem tuż pod górą kadru — gryf nie może wyjść ponad obraz.
  const [dx, dy] = gryf === "high" ? [-6, 4] : [-34, 40];
  sesja.wideo.nazwa = `przysiad-${gryf}-bar.webm`;
  sesja.sztanga = { tryb: "naklejka", prog: 0.5, parametry: {} };
  sesja.klatki.forEach((k: any, i: number) => {
    const bark = k.p[INDEKS.left_shoulder!];
    k.sztanga = { x: Math.round((bark[0] + dx / W) * 1e5) / 1e5, y: Math.round((bark[1] + dy / H) * 1e5) / 1e5,
      pewnosc: 0.97, zrodlo: i === 0 ? "korekta" : "sledzenie" };
  });
  return doJSON(sesja);
}

/**
 * Film ze „sztangą” (ffmpeg): nieruchome, ziarniste tło i znacznik jak koniec
 * gryfu z naklejką — różowy środek, czarny pierścień, jasny brzeg — który
 * jedzie w dół i w górę. Środek znacznika w chwili t (piksele filmu):
 * x = 300 + 20·sin(2t), y = 70 + 150·sin(πt/4), zaokrąglone jak w ffmpeg.
 */
const SZTANGA_FILM = { szerokosc: 640, wysokosc: 360, sekund: 4 };
const torSztangi = (t: number) => ({
  x: Math.floor(300 + 20 * Math.sin(2 * t) - 14) + 14.5,
  y: Math.floor(70 + 150 * Math.sin((Math.PI * t) / 4) - 14) + 14.5,
});
function filmZeSztanga(plik: string): boolean {
  const kolo = (srodek: number) => `if(lt(hypot(X-14,Y-14),6),${srodek},if(lt(hypot(X-14,Y-14),10),20,210))`;
  try {
    execFileSync("ffmpeg", ["-v", "error", "-y",
      "-f", "lavfi", "-i", `color=c=0x5a6068:s=${SZTANGA_FILM.szerokosc}x${SZTANGA_FILM.wysokosc}:r=30:d=${SZTANGA_FILM.sekund}`,
      "-f", "lavfi", "-i", `color=c=black:s=29x29:r=30:d=${SZTANGA_FILM.sekund}`,
      "-filter_complex",
      `[0]noise=alls=30:allf=u,format=yuv420p[tlo];`
        + `[1]format=rgba,geq=r='${kolo(235)}':g='${kolo(40)}':b='${kolo(200)}'`
        + `:a='if(lt(hypot(X-14,Y-14),14.5),255,0)'[znak];`
        + `[tlo][znak]overlay=x='300+20*sin(2*t)-14':y='70+150*sin(PI*t/4)-14':eval=frame,format=yuv420p`,
      "-c:v", "libvpx", "-b:v", "2M", "-g", "30", plik]);
    return true;
  } catch {
    return false;
  }
}

/** Piksele nakładki w kolorze sztangi (#ff4d5e) i środka ciężkości układu (#b4f03a). */
const pikseleSztangi = (s: any) => s.evaluate(() => {
  const c = document.querySelector("#nakladka") as HTMLCanvasElement;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let sztanga = 0, uklad = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 200) continue;
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    if (r > 225 && g > 55 && g < 105 && b > 70 && b < 120) sztanga++;
    if (r > 150 && r < 210 && g > 215 && b < 100) uklad++;
  }
  return { sztanga, uklad };
});

/** Piksele nakładki w kolorze środka ciężkości (#33d6ff): droga, pion, obwódka symbolu. */
const pikseleSrodka = (s: any) => s.evaluate(() => {
  const c = document.querySelector("#nakladka") as HTMLCanvasElement;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 200 && d[i]! < 110 && d[i + 1]! > 180 && d[i + 2]! > 220) n++;
  return n;
});

/** Ile pikseli nakładki ma pełny kolor trajektorii barku (fiolet) i biodra (zieleń). */
const koloryTrajektorii = (s: any) => s.evaluate(() => {
  const c = document.querySelector("#nakladka") as HTMLCanvasElement;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let fiolet = 0, ziel = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 200) continue;
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    if (r > 120 && r < 170 && g > 110 && g < 155 && b > 205) fiolet++;
    if (r < 70 && g > 150 && g < 200 && b > 95 && b < 150) ziel++;
  }
  return { fiolet, ziel };
});

/** Ile pikseli nakładki ma kolor lewej (pomarańczowy) i prawej (niebieski) strony. */
const koloryNakladki = (s: any) => s.evaluate(() => {
  const c = document.querySelector("#nakladka") as HTMLCanvasElement;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let lewa = 0, prawa = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 200) continue;
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    if (r > 200 && g > 80 && g < 130 && b < 90) lewa++;
    if (r < 90 && g > 110 && g < 160 && b > 200) prawa++;
  }
  return { lewa, prawa };
});

/**
 * Pozycja punktu z bieżącej klatki na ekranie (do kliknięcia). Najpierw
 * obraz na ekran — kliknięcie w przycisk z boku przewija stronę, a współrzędne
 * sprzed przewinięcia trafiałyby obok.
 */
async function punktNaEkranie(s: any, indeks: number): Promise<{ x: number; y: number }> {
  await s.locator("#scena").scrollIntoViewIfNeeded();
  return s.evaluate((i: number) => {
    const a = (window as any).__analizaRuchu;
    const k = a.sesja().klatki[a.stan().biezaca];
    const r = document.querySelector("#nakladka")!.getBoundingClientRect();
    return { x: r.left + k.p[i][0] * r.width, y: r.top + k.p[i][1] * r.height };
  }, indeks);
}

async function zrzut(s: any, nazwa: string, selektor?: string): Promise<void> {
  if (!ZRZUTY) return;
  mkdirSync(ZRZUTY, { recursive: true });
  const sciezka = join(ZRZUTY, `${nazwa}.png`);
  if (selektor) await s.locator(selektor).screenshot({ path: sciezka });
  else await s.screenshot({ path: sciezka, fullPage: false });
}

/**
 * Dwa filmy, dwie osoby (25.12.2026). Niezależny przegląd zapisu znalazł
 * drogi, którymi film następnej osoby trafiał do profilu poprzedniej — tu
 * każda z nich. MediaPipe zastępuje atrapa (gotowe punkty, z opóźnieniem na
 * życzenie), bo chodzi o to, co ekran robi w trakcie liczenia.
 */
async function zapisDwochOsob(przegladarka: any, adres: string,
  d: { filmy: string[]; przysiad: string; zepsuty: string; klientO: (nazwa: string) => Promise<any> }): Promise<void> {
  console.log("\n  Zapis: dwa filmy, dwie osoby");
  const kontekst = await przegladarka.newContext({ viewport: { width: 1366, height: 900 } });
  const punkty = zJSON(readFileSync(d.przysiad, "utf-8")).klatki.map((k: any) => k.p);
  await podmienZrodla(kontekst, adres);
  await kontekst.route("**/vision_bundle.mjs", (t: any) => t.fulfill({ status: 200, contentType: "text/javascript",
    headers: { "access-control-allow-origin": "*" }, body: `const K = ${JSON.stringify(punkty)}; let n = 0;
      export const FilesetResolver = { forVisionTasks: async () => ({}) };
      export class PoseLandmarker {
        static async createFromOptions() { n = 0; await new Promise((g) => setTimeout(g, globalThis.__opoznij ?? 0)); return new PoseLandmarker(); }
        setOptions() {} close() {}
        detectForVideo() { return { landmarks: [K[Math.min(n++, K.length - 1)].map((q) => ({ x: q[0], y: q[1], z: q[2], visibility: q[3], presence: q[4] }))], worldLandmarks: [] }; }
      }` }));
  const s = await kontekst.newPage();
  const rozmiar = (i: number) => statSync(d.filmy[i]!).size;
  const wpisy = async (nazwa: string) => ((await d.klientO(nazwa))?.analizyBiegu ?? []) as any[];
  const nazwaSesji = () => s.evaluate(() => (window as any).__analizaRuchu.sesja()?.wideo.nazwa);
  const liczy = (i: number) => s.waitForFunction((n: string) => (window as any).__analizaRuchu.sesja()?.wideo.nazwa === n
    && document.querySelector("#panel-postepu")!.classList.contains("ukryty"), basename(d.filmy[i]!), { timeout: 30_000 });
  const zapisz = async () => {
    await s.click("#zapisz-u-klienta");
    await s.waitForFunction(() => !(document.querySelector("#zapisz-u-klienta") as HTMLButtonElement).disabled, null, { timeout: 15_000 });
    return (await s.textContent("#stan-zapisu"))!;
  };
  const nowy = async (nazwa: string) => { await s.selectOption("#klient-zapisu", "__nowy"); await s.fill("#nowy-klient", nazwa); };
  try {
    await s.goto(`${adres}/ruch/`);
    await s.uncheck("#ze-sztanga");
    await s.setInputFiles("#plik-wideo", d.filmy[0]!);
    await liczy(0);
    await s.selectOption("#model-srodka", "deleva-m");
    await s.evaluate(() => { (document.querySelector("#obciazenie-srodka") as HTMLDetailsElement).open = true; });
    await s.fill("#obciazenie-kg", "100");
    await s.fill("#masa-ciala", "95");
    await s.locator("#masa-ciala").blur();
    sprawdz("przed zapisem widać, jakie dane osoby pójdą do profilu", /100 kg.*masa ciała 95 kg/.test((await s.textContent("#ustawienia-zapisu"))!));
    await nowy("Adam Zmyślony");
    await s.fill("#notatka-zapisu", "notatka Adama");
    await zapisz();

    await s.evaluate(() => { (globalThis as any).__opoznij = 2500; });
    await s.setInputFiles("#plik-wideo", d.filmy[1]!);
    await s.waitForSelector("#panel-postepu:not(.ukryty)");
    // Kliknięcie z pominięciem ekranu — panel jest schowany, ale i tak nie może nic pomylić.
    await s.evaluate(() => (document.querySelector("#zapisz-u-klienta") as HTMLButtonElement).click());
    await s.keyboard.press("ArrowRight");
    let adam = await wpisy("Adam Zmyślony");
    sprawdz("w trakcie liczenia następnego filmu poprzednie wyniki schowane, u poprzedniej osoby dalej jeden wpis",
      adam.length === 1 && adam[0].notatka === "notatka Adama" && !(await s.locator("#panel-zapisu").isVisible()), `${adam.length} wpisów`);
    await s.click("#nagraj");
    await s.waitForSelector("#panel-nagrywania:not(.ukryty)");
    await s.click("#start-nagrywania");
    sprawdz("…nagrania z kamery też nie da się wtedy zacząć (przepadłoby)",
      /Trwa analiza/.test((await s.textContent("#komunikat"))!) && await s.locator("#start-nagrywania").isVisible());
    await s.click("#anuluj-nagrywanie");
    await s.setInputFiles("#plik-wideo", d.filmy[0]!);
    sprawdz("…trzeci plik w trakcie liczenia — „poczekaj”, liczenie idzie dalej",
      /Trwa analiza/.test((await s.textContent("#komunikat"))!));
    await liczy(1);
    sprawdz("…po policzeniu: klient i notatka puste, lista odblokowana",
      await s.inputValue("#klient-zapisu") === "" && await s.locator("#klient-zapisu").isEnabled() && await s.inputValue("#notatka-zapisu") === "");
    sprawdz("…ciężar i masa ciała poprzedniej osoby wyróżnione jako do sprawdzenia",
      await s.locator("#ustawienia-zapisu.do-sprawdzenia").count() === 1 && /100 kg/.test((await s.textContent("#ustawienia-zapisu"))!));
    sprawdz("…drugi film policzony w całości mimo strzałek i kliknięć",
      await s.evaluate(() => (window as any).__analizaRuchu.sesja().klatki.length) >= 38);
    await s.fill("#obciazenie-kg", "60");
    await s.locator("#obciazenie-kg").blur();
    const poZmianie = (await s.textContent("#ustawienia-zapisu"))!;
    sprawdz("…po zmianie ciężaru ostrzeżenie zostaje przy masie ciała i płci",
      /zostało:.*masa ciała 95 kg.*Zapisze się też: 60 kg/.test(poZmianie), poZmianie);
    await s.selectOption("#model-srodka", "deleva-k");
    await s.fill("#masa-ciala", "62");
    await s.locator("#masa-ciala").blur();
    sprawdz("…po poprawieniu wszystkich znika", await s.locator("#ustawienia-zapisu.do-sprawdzenia").count() === 0);

    // Wolna wysyłka: zapis Beaty kończy się, gdy na ekranie jest już inny film.
    await nowy("Beata Zmyślona");
    await s.evaluate(() => { (globalThis as any).__opoznij = 0; });
    await s.route("**/api/analizy-biegu?*", async (t: any) => { await new Promise((g) => setTimeout(g, 6000)); await t.continue(); });
    await s.click("#zapisz-u-klienta");
    await s.setInputFiles("#plik-wideo", d.filmy[0]!);
    await liczy(0);
    await s.waitForFunction(() => !(document.querySelector("#zapisz-u-klienta") as HTMLButtonElement).disabled, null, { timeout: 15_000 });
    await s.unroute("**/api/analizy-biegu?*");
    const beata = await wpisy("Beata Zmyślona");
    sprawdz("wysyłka skończona przy następnym filmie: dane u właściwej osoby, komunikat mówi, że to poprzednie nagranie",
      beata.length === 1 && beata[0].wyniki.ustawienia.srodek.obciazenieKg === 60
        && /^Poprzednie nagranie zapisane u: Beata Zmyślona/.test((await s.textContent("#stan-zapisu"))!), (await s.textContent("#stan-zapisu"))!);

    // Film, którego przeglądarka nie otworzy — na ekranie zostają wyniki i film poprzedniego.
    await s.selectOption("#klient-zapisu", { label: "Adam Zmyślony" });
    await s.setInputFiles("#plik-wideo", d.zepsuty);
    await s.waitForSelector("#komunikat:not(.ukryty)");
    await zapisz();
    adam = await wpisy("Adam Zmyślony");
    const film = await fetch(`${adres}/api/analizy-biegu/${adam[0].id}/film`);
    sprawdz("po nieudanym filmie zapisuje się film z ekranu, a nie ten nieudany",
      adam.length === 2 && film.ok && (await film.arrayBuffer()).byteLength > 1000 && adam[0].rozmiar !== statSync(d.zepsuty).size
        && await nazwaSesji() === basename(d.filmy[0]!), `${adam[0]?.rozmiar} B, film na ekranie ${rozmiar(0)} B`);

    // Dwie analizy z pliku o tej samej nazwie filmu („nagranie-klienta”).
    await s.goto(`${adres}/ruch/`);
    await s.setInputFiles("#plik-analizy", d.przysiad);
    await s.waitForSelector("#panel-zapisu:not(.ukryty)");
    await s.setInputFiles("#plik-dolacz", d.filmy[0]!);
    await s.waitForFunction(() => (window as any).__analizaRuchu.stan().maWideo);
    await s.selectOption("#klient-zapisu", { label: "Adam Zmyślony" });
    await s.fill("#notatka-zapisu", "tylko o Adamie");
    await s.setInputFiles("#plik-analizy", d.przysiad);
    await s.waitForFunction(() => !(window as any).__analizaRuchu.stan().maWideo);
    sprawdz("druga analiza z pliku o tej samej nazwie filmu — klient i notatka puste",
      await s.inputValue("#klient-zapisu") === "" && await s.inputValue("#notatka-zapisu") === "");

    // Powrót do zapisanej analizy: ustawienia z ostatniego zapisu, nie z wejścia na stronę.
    await s.goto(`${adres}/ruch/?analiza=${beata[0].id}`);
    await s.waitForSelector("#analizuj-zapisane:not([disabled])");
    await s.click("#analizuj-zapisane");
    await s.waitForSelector("#panel-zapisu:not(.ukryty)", { timeout: 30_000 });
    await s.evaluate(() => { (document.querySelector("#obciazenie-srodka") as HTMLDetailsElement).open = true; });
    await s.fill("#obciazenie-kg", "70");
    await s.locator("#obciazenie-kg").blur();
    await zapisz();
    await s.setInputFiles("#plik-wideo", d.filmy[0]!);
    await liczy(0);
    await s.fill("#obciazenie-kg", "20");
    await s.click("#analizuj-zapisane");
    await s.waitForFunction(() => (document.querySelector("#klient-zapisu") as HTMLSelectElement).disabled, null, { timeout: 30_000 });
    await zapisz();
    const poPowrocie = await wpisy("Beata Zmyślona");
    sprawdz("powrót do zapisanej analizy: ciężar z ostatniego zapisu, dalej jeden wpis",
      poPowrocie.length === 1 && poPowrocie[0].wyniki.ustawienia.srodek.obciazenieKg === 70,
      `${poPowrocie.length} wpis, ${poPowrocie[0]?.wyniki?.ustawienia?.srodek?.obciazenieKg} kg`);

    // Gryf zaznaczony dopiero na klatce 7 — po otwarciu z profilu ginął, a 100 kg przechodziło na barki.
    await s.goto(`${adres}/ruch/`);
    await s.uncheck("#ze-sztanga");
    await s.selectOption("#gestosc", "15");
    await s.setInputFiles("#plik-wideo", d.filmy[0]!);
    await liczy(0);
    await s.selectOption("#model-srodka", "deleva-m");
    await s.evaluate(() => { (document.querySelector("#obciazenie-srodka") as HTMLDetailsElement).open = true; });
    await s.fill("#obciazenie-kg", "100");
    await s.locator("#obciazenie-kg").blur();
    await s.click("#zaznacz-sztange");
    for (let i = 0; i < 6; i++) await s.keyboard.press("ArrowRight");
    const scena = (await s.locator("#nakladka").boundingBox())!;
    await s.mouse.click(scena.x + scena.width * 0.45, scena.y + scena.height * 0.4);
    const poSledzeniu = () => s.waitForFunction(() => {
      const w = (window as any).__analizaRuchu;
      return !w.stan().sztanga.sledzenie && w.sesja().klatki.filter((k: any) => k.sztanga).length > 5;
    }, null, { timeout: 30_000 });
    await poSledzeniu();
    await s.waitForTimeout(300);
    await nowy("Celina Zmyślona");
    await zapisz();
    const celina = (await wpisy("Celina Zmyślona"))[0];
    const gryf = celina?.wyniki.ustawienia.sztanga?.punkty;
    sprawdz("gryf zaznaczony na dalszej klatce jest w zapisie", gryf?.length === 1 && gryf[0].t > 300, JSON.stringify(gryf));
    await s.goto(`${adres}/ruch/?analiza=${celina.id}`);
    await s.waitForSelector("#analizuj-zapisane:not([disabled])");
    sprawdz("…otwarcie: „Klatki” takie jak przy zapisie", await s.inputValue("#gestosc") === "15");
    await s.click("#analizuj-zapisane");
    await s.waitForSelector("#panel-zapisu:not(.ukryty)", { timeout: 30_000 });
    await poSledzeniu();
    await s.waitForTimeout(300);
    const wrocila = await sesjaEkranu(s);
    const klatka = wrocila.klatki.findIndex((k: any) => k.sztanga?.zrodlo === "korekta");
    sprawdz("…po ponownej analizie gryf na tej samej klatce, sztanga śledzona dalej, 100 kg na sztandze",
      klatka > 0 && Math.abs(wrocila.klatki[klatka].t - gryf[0].t) < 40 && Math.abs(wrocila.klatki[klatka].sztanga.x - gryf[0].x) < 0.02
        && await s.inputValue("#miejsce-obciazenia") === "sztanga" && await s.inputValue("#obciazenie-kg") === "100",
      `klatka ${klatka + 1}, ${await s.inputValue("#miejsce-obciazenia")}`);
    await zapisz();
    const celinaPo = await wpisy("Celina Zmyślona");
    sprawdz("…„Zaktualizuj” niczego nie gubi", celinaPo.length === 1 && celinaPo[0].wyniki.ustawienia.sztanga?.punkty.length === 1
      && celinaPo[0].wyniki.ustawienia.srodek.miejsce === "sztanga");

    // Bieg: płeć i model też wracają.
    const bieg = await (await fetch(`${adres}/api/analizy-biegu?klientId=${encodeURIComponent((await d.klientO("Celina Zmyślona")).klient.id)}&cwiczenie=bieg`,
      { method: "POST", headers: { "content-type": "video/webm" }, body: readFileSync(d.filmy[0]!) })).json() as any;
    await fetch(`${adres}/api/analizy-biegu/${bieg.id}`, { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ wyniki: { wzrostCm: 170, ustawienia: { plec: "deleva-k", model: "lite", maksFps: 30 } }, notatka: "" }) });
    await s.goto(`${adres}/ruch/?tryb=bieg&bieg=${bieg.id}`);
    await s.waitForSelector("#analizuj-zapisane:not([disabled])");
    sprawdz("zapisany bieg: płeć, model i „Klatki” wracają", await s.inputValue("#plec-biegacza") === "deleva-k"
      && await s.inputValue("#model") === "lite" && await s.inputValue("#gestosc") === "30");
  } finally {
    await kontekst.close();
  }
}

/**
 * Martwy ciąg, RDL, wykroki, wyciskanie nad głowę (26.12.2026): wczytana
 * sztuczna analiza → powtórzenia i tabela z profilu, bez pól badania przysiadu,
 * trzy szerokości ekranu, CSV, zapis u klienta i jego karta w profilu.
 */
async function inneCwiczenia(przegladarka: any, adres: string): Promise<void> {
  console.log("\n  Martwy ciąg, RDL, wykroki, wyciskanie");
  const kontekst = await przegladarka.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await podmienZrodla(kontekst, adres);
  const s = await kontekst.newPage();
  const bledy = pilnujBledow(s);
  const plik = (id: string) => {
    const sciezka = join(robocze, `${id}.json`);
    writeFileSync(sciezka, doJSON(sztuczneNagranie(id, typowyFilm(id, 4), { widocznoscP: id === "wykroki" ? 0.7 : 0.4, szum: 2 })));
    return sciezka;
  };
  const tabela = async () => (await s.innerText("#tabela-powtorzen")).replace(/\s+/g, " ");
  const wystaje = () => s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const OCZEKIWANE: [string, RegExp[]][] = [
    ["martwy-ciag", [/na starcie \(sztanga na ziemi\)/, /sztanga na wysokości kolan/, /na górze \(wyprost\)/, /w górę 1,\d\d s · na górze/, /tor dłoni przód–tył/]],
    ["rdl", [/w staniu/, /w najniższym punkcie/, /zakres ruchu w biodrze: 10\d°/]],
    ["wykroki", [/Powtórzenie 1 · z przodu lewa noga/, /Powtórzenie 2 · z przodu prawa noga/, /za palcami/]],
    ["wyciskanie-nad-glowe", [/przy barkach/, /zgięcie łokcia/, /największe odchylenie tułowia w tył: \d°/]],
  ];
  try {
    await s.goto(`${adres}/ruch/`);
    await s.waitForFunction(() => (document.querySelector("#cwiczenie") as HTMLSelectElement).options.length > 0);
    sprawdz("na liście ćwiczeń: przysiad domyślnie, cztery nowe, bieg i „Inne ćwiczenie”",
      await s.inputValue("#cwiczenie") === "przysiad" && await s.locator("#cwiczenie option").count() === 7);
    for (const [id, wzory] of OCZEKIWANE) {
      await s.setViewportSize({ width: 1366, height: 900 });
      await s.setInputFiles("#plik-analizy", plik(id));
      await s.waitForFunction((c: string) => (window as any).__analizaRuchu.sesja()?.cwiczenie === c, id);
      const t = await tabela();
      const opis = (await s.textContent("#opis-powtorzen"))!;
      sprawdz(`${id}: 4 powtórzenia i tabela z tego ćwiczenia`, (await stanEkranu(s)).powtorzenia === 4
        && await s.locator("#tabela-powtorzen .wiersz-powtorzenia").count() === 4 && wzory.every((w) => w.test(t)), t.slice(0, 420));
      sprawdz("…bez przysiadowych „w dół/w najgłębszym punkcie”, tabeli zejście–wstawanie i pól badania; granice pomiaru opisane",
        !/najgłębszym/.test(t + opis) && !(await s.isVisible("#panel-miar-srodka")) && !(await s.isVisible("#kod-osoby"))
          && !/kod osoby/.test((await s.textContent("#nazwa-pliku"))!) && (/kręgosłup|zasłonięta|lędźwiach/.test(opis)), opis.slice(0, 160));
      await s.locator("#tabela-powtorzen .wiersz-dol").nth(1).click();
      const { biezaca } = await stanEkranu(s);
      sprawdz("…wiersz przenosi do swojej klatki", biezaca > 20, `klatka ${biezaca + 1}`);
      for (const [nazwa, szer, wys] of [["telefon", 390, 844], ["iPad", 820, 1180], ["laptop", 1366, 900]] as const) {
        await s.setViewportSize({ width: szer, height: wys });
        await s.waitForTimeout(100);
        // Także sama tabela: wszystkie kolumny widać bez przesuwania palcem.
        const tabelaWystaje = await s.evaluate(() => { const p = document.querySelector("#tabela-powtorzen")!.parentElement!; return p.scrollWidth - p.clientWidth; });
        sprawdz(`…${nazwa}: bez przewijania w bok — strona i tabela`, await wystaje() <= 0 && tabelaWystaje <= 0, `${await wystaje()} i ${tabelaWystaje} px`);
        await s.locator("#panel-powtorzen").scrollIntoViewIfNeeded();
        await zrzut(s, `ruch-${id}-${nazwa}`, "#panel-powtorzen");
      }
    }

    // Środek ciężkości w tabeli, miejsce obciążenia, zmiana ćwiczenia po analizie.
    await s.selectOption("#model-srodka", "deleva-m");
    sprawdz("wyciskanie: ciężar domyślnie w dłoniach, środek ciężkości w tabeli powtórzeń",
      await s.inputValue("#miejsce-obciazenia") === "dlonie" && /środek ciężkości nad stopą/.test(await tabela()) && !(await s.isVisible("#panel-miar-srodka")));
    await zrzut(s, "ruch-wyciskanie-srodek", "#panel-powtorzen");
    await s.setViewportSize({ width: 390, height: 844 });
    sprawdz("…telefon: tabela z kolumną środka ciężkości też się mieści",
      await s.evaluate(() => { const p = document.querySelector("#tabela-powtorzen")!.parentElement!; return p.scrollWidth - p.clientWidth; }) <= 0);
    await zrzut(s, "ruch-wyciskanie-srodek-telefon", "#panel-powtorzen");
    await s.setViewportSize({ width: 1366, height: 900 });
    await s.setInputFiles("#plik-analizy", plik("martwy-ciag"));
    await s.waitForFunction(() => (window as any).__analizaRuchu.sesja()?.cwiczenie === "martwy-ciag");
    const przed = (await stanEkranu(s)).trajektorie.join();
    await s.selectOption("#cwiczenie", "przysiad");
    const naPrzysiad = await stanEkranu(s);
    sprawdz("zmiana na przysiad po analizie: przelicza, wraca tabela przysiadu, pola badania, trajektorie i ciężar na barkach",
      /w najgłębszym punkcie/.test(await tabela()) && await s.isVisible("#kod-osoby") && await s.inputValue("#miejsce-obciazenia") === "barki"
        && przed === "left_wrist,left_hip,left_shoulder" && naPrzysiad.trajektorie.join() === "left_hip,left_knee,left_shoulder"
        && await s.locator(".slownik-miar").count() === 0, naPrzysiad.trajektorie.join());
    await s.selectOption("#cwiczenie", "martwy-ciag");
    sprawdz("…i z powrotem: 4 powtórzenia martwego ciągu, ciężar w dłoniach",
      (await stanEkranu(s)).powtorzenia === 4 && /sztanga na ziemi/.test(await tabela()) && await s.inputValue("#miejsce-obciazenia") === "dlonie");

    // Droga przez bieg i „Inne ćwiczenie”: trajektorie nie utykają, wybór trenera zostaje, a kod badania nie wychodzi z przysiadu.
    for (const c of ["ogolny", "bieg", "martwy-ciag"]) await s.selectOption("#cwiczenie", c);
    sprawdz("przysiad → inne → bieg → martwy ciąg: trajektoria dłoni jest, lista plików z CSV powtórzeń",
      (await stanEkranu(s)).trajektorie.join() === "left_wrist,left_hip,left_shoulder" && /powtorzenia\.csv/.test((await s.textContent("#nazwa-pliku"))!));
    await s.evaluate(() => { (document.querySelector("#obciazenie-srodka") as HTMLDetailsElement).open = true; });
    await s.selectOption("#miejsce-obciazenia", "barki");
    await s.locator(".slownik-miar summary").click();
    await s.selectOption("#strona", "P");
    sprawdz("zmiana strony nie zwija „Co oznaczają te liczby”", await s.locator(".slownik-miar[open]").count() === 1);
    await s.selectOption("#strona", "auto");
    await s.selectOption("#cwiczenie", "rdl");
    sprawdz("miejsce ciężaru wybrane przez trenera zostaje przy zmianie ćwiczenia", await s.inputValue("#miejsce-obciazenia") === "barki");
    await s.selectOption("#cwiczenie", "przysiad");
    await s.fill("#kod-osoby", "P01");
    const nazwaPrzysiadu = (await s.textContent("#nazwa-pliku"))!;
    await s.selectOption("#cwiczenie", "martwy-ciag");

    const [pobrany] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-csv-powtorzen")]);
    const csv = readFileSync(await pobrany.path(), "utf-8").replace(/^\ufeff/, "").trim().split("\r\n");
    sprawdz("kod osoby z badania przysiadu: nie w plikach martwego ciągu, a po powrocie do przysiadu jest",
      /P01/.test(nazwaPrzysiadu) && !/P01/.test(pobrany.suggestedFilename() + csv.join() + await s.textContent("#nazwa-pliku"))
        && await s.selectOption("#cwiczenie", "przysiad").then(() => s.inputValue("#kod-osoby")) === "P01");
    await s.selectOption("#cwiczenie", "martwy-ciag");
    sprawdz("CSV powtórzeń: 4 wiersze z kolumnami martwego ciągu",
      csv.length === 5 && /biodro_start_st;tulow_start_st/.test(csv[0]!) && /;martwy-ciag;1;/.test(csv[1]!), pobrany.suggestedFilename());

    const film = join(robocze, "cwiczenia.webm");
    if (!filmZeSztanga(film)) return console.log("  (bez ffmpeg — pomijam zapis u klienta)");
    // Zapis u klienta i karta w jego profilu — wykroki na zmianę i martwy ciąg.
    for (const id of ["wykroki", "martwy-ciag"]) {
      await s.setInputFiles("#plik-analizy", plik(id));
      await s.waitForFunction((c: string) => (window as any).__analizaRuchu.sesja()?.cwiczenie === c, id);
      await s.setInputFiles("#plik-dolacz", film);
      await s.waitForFunction(() => (window as any).__analizaRuchu.stan().maWideo);
      const klient = s.locator("#klient-zapisu option", { hasText: "Dorota Zmyślona" });
      if (await klient.count()) await s.selectOption("#klient-zapisu", { label: "Dorota Zmyślona" });
      else {
        await s.selectOption("#klient-zapisu", "__nowy");
        await s.fill("#nowy-klient", "Dorota Zmyślona");
      }
      await s.click("#zapisz-u-klienta");
      await s.waitForSelector("#stan-zapisu a", { timeout: 15_000 });
    }
    await s.click("#stan-zapisu a");
    await s.waitForSelector("#analizy-biegu .analiza-biegu");
    const karta = (n: string) => s.locator("#analizy-biegu .analiza-biegu").filter({ hasText: n });
    const [ciag, wykroki] = [await karta("Martwy ciąg").innerText(), await karta("Wykroki").innerText()];
    sprawdz("profil klienta: martwy ciąg z miarami z profilu ćwiczenia",
      /4 powtórzenia/.test(ciag) && /Zgięcie biodra na starcie/.test(ciag) && /Czas: w górę \/ na górze \/ w dół/.test(ciag), ciag.replace(/\s+/g, " ").slice(0, 300));
    sprawdz("profil klienta: wykroki — lewa i prawa noga osobno",
      /lewa 2 \/ prawa 2/.test(wykroki) && /lewa: .*prawa: /.test(wykroki), wykroki.replace(/\s+/g, " ").slice(0, 300));
    await s.locator("#analizy-biegu details").first().evaluate((d: any) => { d.open = true; });
    for (const [nazwa, szer] of [["telefon", 390], ["iPad", 820], ["laptop", 1366]] as const) {
      await s.setViewportSize({ width: szer, height: 900 });
      sprawdz(`…${nazwa}: bez przewijania w bok`, await wystaje() <= 0, `${await wystaje()} px`);
      await zrzut(s, `ruch-profil-cwiczenia-${nazwa}`, "#panel-analizy-ruchu");
    }
    await karta("Martwy ciąg").locator("a", { hasText: "Otwórz w analizie ruchu" }).click();
    await s.waitForSelector("#analizuj-zapisane:not([disabled])", { timeout: 15_000 });
    sprawdz("zapisany martwy ciąg otwiera się jako martwy ciąg",
      /^Martwy ciąg: Dorota Zmyślona/.test((await s.textContent("#opis-zapisanego"))!) && await s.inputValue("#cwiczenie") === "martwy-ciag");
  } finally {
    console.log(`  błędów w przeglądarce: ${bledy.length ? bledy.join(" | ") : "brak"}`);
    doliczBledy(bledy.length);
    await kontekst.close();
  }
}

/**
 * Wskazówki do przysiadu, wersja testowa (26.12.2026): trzy przysiady z boku,
 * w drugim i trzecim kolana cofają się zaraz po ruszeniu z dołu, a tułów
 * pochyla się jeszcze bardziej. Liczenie sprawdza `testy/wskazowki-przysiadu.test.ts`;
 * tu — panel: treść, przeskok do klatki, przełącznik, ukrywanie, szerokości.
 */
async function wskazowkiNaEkranie(przegladarka: any, adres: string, katalog: string): Promise<void> {
  console.log("\n  Wskazówki do przysiadu (wersja testowa)");
  const plik = (nazwa: string, tresc: string) => { const p = join(katalog, nazwa); writeFileSync(p, tresc); return p; };
  const zBledem = plik("wskazowki-blad.json", sztucznyPrzysiadZBoku(216, (i) => {
    const n = Math.floor(i / 72), g = (1 - Math.cos((2 * Math.PI * (i % 72)) / 71)) / 2;
    const zle = n > 0 && i % 72 > 36;
    const kolana = zle ? Math.max(0.5 * g, (g - 0.5) / 0.5) : g;
    return [5 + 30 * kolana, 5 + 80 * g, 5 + 40 * g + (zle ? 45 * g * (1 - g) * (g > 0.4 ? 1 : 0.6) * 2 : 0)];
  }));
  const dobry = plik("wskazowki-dobry.json", sztucznyPrzysiadZBoku());
  const kontekst = await przegladarka.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await podmienZrodla(kontekst, adres);
  const s = await kontekst.newPage();
  const bledy = pilnujBledow(s);
  const panel = s.locator("#panel-wskazowek");
  const wczytaj = async (p: string) => {
    await s.setInputFiles("#plik-analizy", p);
    await s.waitForFunction((n: number) => (window as any).__analizaRuchu.sesja()?.klatki.length === n, zJSON(readFileSync(p, "utf-8")).klatki.length);
    await s.waitForTimeout(200);
  };
  try {
    await s.goto(`${adres}/ruch/`);
    await s.evaluate(() => localStorage.clear());
    await s.reload();
    await wczytaj(zBledem);
    const karty = await panel.locator(".karta-wskazowki").allTextContents();
    sprawdz("jedna główna wskazówka: nie cofaj kolan, w powtórzeniach 2 i 3 — cofanie kolan i tułów razem, nie dwie karty",
      karty.length === 1 && /Najważniejsza wskazówka.*nie cofaj kolan.*w 2 z 3 powtórzeń \(2, 3\)/.test(karty[0]!), karty.join(" | ").slice(0, 200));
    sprawdz("panel stoi zaraz za „Środek ciężkości i sztanga w powtórzeniach” i mówi, że to wersja testowa tylko dla trenera",
      await s.evaluate(() => document.querySelector("#panel-miar-srodka")!.nextElementSibling!.id) === "panel-wskazowek"
        && /wersja testowa/.test((await panel.textContent())!) && /tylko Ty/.test((await panel.textContent())!));
    const lista = await panel.locator(".sprawdzenia-przysiadu li").allTextContents();
    sprawdz("lista: cztery najczęstsze błędy i środek ciężkości; koślawienie — „nagraj film z przodu”, środek — „wybierz płeć”",
      lista.length === 5 && lista.some((t: string) => /Koślawienie kolan.*nagraj film z przodu/.test(t))
        && lista.some((t: string) => /Środek ciężkości.*wybierz płeć/.test(t)), lista.join(" | "));
    await zrzut(s, "wskazowki-1280", "#panel-wskazowek");

    await panel.locator(".pokaz-w-filmie").first().click();
    const pierwsze = (await stanEkranu(s)).biezaca;
    sprawdz("„pokaż w filmie” przenosi do klatki z początku wstawania", pierwsze > 72 && pierwsze % 72 > 36 && pierwsze % 72 < 60, `klatka ${pierwsze + 1}`);
    await panel.locator("summary").first().click();
    const przycisk = panel.locator("li .pokaz-w-filmie").last();
    await przycisk.click();
    sprawdz("klatka przy powtórzeniu 3 — przenosi dokładnie do niej",
      await przycisk.textContent() === `klatka ${(await stanEkranu(s)).biezaca + 1}` && (await stanEkranu(s)).biezaca > 144);
    await zrzut(s, "wskazowki-szczegoly", "#panel-wskazowek");

    // Wskazówki na obrazie (27.12.2026): wyłączone, po włączeniu tylko w chwili błędu, także na powiększeniu.
    const guzikNaFilmie = s.locator("#wskazowki-na-filmie");
    const bursztyn = () => s.evaluate(() => {
      const c = document.querySelector("#nakladka") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let ile = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > 245 && Math.abs(d[i + 1]! - 176) < 8 && Math.abs(d[i + 2]! - 32) < 12 && d[i + 3]! > 240) ile++;
      return ile;
    });
    await panel.locator(".pokaz-w-filmie").first().click();
    sprawdz("„💡 Wskazówki” pod filmem na początku wyłączone — na obrazie nic",
      await guzikNaFilmie.isVisible() && await guzikNaFilmie.getAttribute("aria-pressed") === "false" && await bursztyn() === 0
        && !(await s.locator("#wskazowki-w-nagraniu").isVisible()));
    await guzikNaFilmie.click();
    sprawdz("po włączeniu — hasło i zaznaczone miejsce w chwili błędu, a przy nagrywaniu filmu uwaga, że też tam będą",
      await bursztyn() > 300 && await s.locator("#wskazowki-w-nagraniu").isVisible(), `${await bursztyn()} px`);
    await zrzut(s, "wskazowki-na-filmie", "#odtwarzacz");
    await s.locator("#suwak").fill("20");
    sprawdz("w powtórzeniu bez błędu nic nie ma", await bursztyn() === 0);
    await s.selectOption("#tempo", "1");
    await s.locator("#suwak").fill("100");
    await s.click("#odtworz");
    await s.waitForFunction(() => (window as any).__analizaRuchu.stan().biezaca > 122);
    sprawdz("pojawia się sama podczas odtwarzania", await bursztyn() > 300);
    await s.click("#odtworz");
    for (const [nazwa, width, height] of [["telefon", 390, 844], ["iPad", 820, 1180], ["laptop", 1280, 800]] as const) {
      await s.setViewportSize({ width, height });
      await s.locator("#suwak").fill("122");
      await s.click("#powieksz");
      await s.waitForTimeout(250);
      const uklad = await s.evaluate(() => {
        const [scena, ster] = ["#scena", ".sterowanie"].map((q) => document.querySelector(q)!.getBoundingClientRect());
        return { zachodzi: scena!.bottom - ster!.top, pozaDol: ster!.bottom - window.innerHeight, pozaGora: -scena!.top, bok: document.documentElement.scrollWidth - window.innerWidth };
      });
      sprawdz(`powiększenie, ${nazwa}: wskazówka na obrazie, film i wszystkie przyciski w oknie`,
        await bursztyn() > 300 && Object.values(uklad).every((v) => v <= 1), JSON.stringify(uklad));
      await zrzut(s, `wskazowki-powiekszone-${nazwa}`);
      await s.click("#powieksz");
      await s.waitForTimeout(100);
    }
    await s.setViewportSize({ width: 1280, height: 900 });
    await guzikNaFilmie.click();
    sprawdz("drugi klik wyłącza", await bursztyn() === 0);
    await guzikNaFilmie.click();

    await s.selectOption("#model-srodka", "deleva-m");
    sprawdz("po wyborze płci panel od razu podaje środek ciężkości",
      !/wybierz płeć/.test((await panel.textContent())!) && /środek ciężkości ciała/.test((await panel.textContent())!));
    await s.selectOption("#strona", "P");
    sprawdz("strona zasłonięta — mówi, żeby wybrać bliższą, bez wskazówek",
      await panel.locator(".karta-wskazowki").count() === 0 && /wybierz stronę bliżej kamery/.test((await panel.textContent())!));
    await s.selectOption("#strona", "auto");
    await s.selectOption("#uklad", "3d");
    await s.selectOption("#uklad", "2d");
    sprawdz("…i wraca po powrocie na stronę bliżej kamery", await panel.locator(".karta-wskazowki").count() >= 1);

    // W zapisach badania ani śladu wskazówek.
    for (const [guzik, co] of [["#pobierz-json", "JSON"], ["#pobierz-csv", "CSV"], ["#pobierz-csv-powtorzen", "CSV powtórzeń"]]) {
      const [pobrany] = await Promise.all([s.waitForEvent("download"), s.click(guzik)]);
      const tresc = readFileSync(await pobrany.path(), "utf-8");
      sprawdz(`${co} bez wskazówek`, tresc.length > 100 && !/wskazow|wskazów|cofaj/i.test(tresc));
    }

    // Warunek „bez wskazówki” w badaniu: schowane i zapamiętane.
    await s.click("#pokaz-wskazowki");
    const schowane = async () => await panel.locator(".karta-wskazowki, .sprawdzenia-przysiadu").count() === 0 && !(await s.locator("#opis-wskazowek").isVisible());
    sprawdz("przełącznik chowa całą treść, zostaje sam nagłówek; znika też przycisk pod filmem i wskazówka z obrazu",
      await schowane() && await panel.isVisible() && !(await guzikNaFilmie.isVisible()) && await bursztyn() === 0);
    await s.reload();
    await wczytaj(zBledem);
    sprawdz("…pamięta to po ponownym otwarciu strony", await schowane() && !(await s.isChecked("#pokaz-wskazowki")));
    await s.click("#pokaz-wskazowki");
    sprawdz("…i z powrotem pokazuje; na obrazie po otwarciu strony wyłączone",
      await panel.locator(".karta-wskazowki").count() === 1 && await guzikNaFilmie.getAttribute("aria-pressed") === "false");

    for (const id of ["ogolny", "bieg"]) {
      await s.selectOption("#cwiczenie", id);
      sprawdz(`ćwiczenie „${id}” — bez panelu wskazówek i przycisku pod filmem`, !(await panel.isVisible()) && !(await guzikNaFilmie.isVisible()));
    }
    await s.selectOption("#cwiczenie", "przysiad");
    sprawdz("po powrocie na przysiad panel wraca", await panel.isVisible());

    await panel.locator("summary").first().click();
    for (const szer of [390, 820, 1280]) {
      await s.setViewportSize({ width: szer, height: 900 });
      await s.waitForTimeout(200);
      sprawdz(`${szer} px — bez przewijania w bok`, await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1
        && document.querySelector("#panel-wskazowek")!.scrollWidth <= document.querySelector("#panel-wskazowek")!.clientWidth + 1));
      await zrzut(s, `wskazowki-otwarte-${szer}`, "#panel-wskazowek");
    }
    await s.emulateMedia({ colorScheme: "dark" });
    await zrzut(s, "wskazowki-ciemny", "#panel-wskazowek");
    await s.emulateMedia({ colorScheme: "light" });

    // Pionowy film z telefonu na powiększeniu: przyciski (także rysowania) nie wypadają z okna.
    await wczytaj(plik("wskazowki-pion.json", readFileSync(zBledem, "utf-8").replace(/"szerokosc":\s*1280/, '"szerokosc":720').replace(/"wysokosc":\s*720/, '"wysokosc":1280')));
    for (const [nazwa, width, height] of [["telefon", 390, 844], ["mały telefon", 360, 640], ["iPad", 820, 1180], ["laptop", 1280, 800]] as const) {
      await s.setViewportSize({ width, height });
      await s.click("#powieksz");
      for (const rysuje of [false, true]) {
        if (rysuje) await s.click("#rysuj-na-klatce");
        await s.waitForTimeout(250);
        const u = await s.evaluate(() => {
          const [scena, ster, pasek] = ["#scena", ".sterowanie", "#pasek-rysowania"].map((q) => document.querySelector(q)!.getBoundingClientRect());
          return { gora: Math.round(scena!.top), zachodzi: Math.round(scena!.bottom - ster!.top), dol: Math.round(Math.max(ster!.bottom, pasek!.bottom) - window.innerHeight),
            film: Math.round(scena!.height), proporcja: +(scena!.width / scena!.height).toFixed(2) };
        });
        sprawdz(`pionowy film, powiększenie, ${nazwa}${rysuje ? " z rysowaniem" : ""}: film i przyciski w oknie`,
          u.gora >= -1 && u.zachodzi <= 0 && u.dol <= 1 && u.film > 180 && Math.abs(u.proporcja - 0.56) < 0.03, JSON.stringify(u));
        await zrzut(s, `wskazowki-pion-${nazwa.replace(" ", "-")}${rysuje ? "-rysuje" : ""}`);
      }
      await s.click("#rysuj-na-klatce");
      await s.click("#powieksz");
    }
    await s.setViewportSize({ width: 1280, height: 900 });

    await wczytaj(dobry);
    sprawdz("równy przysiad — bez wskazówek o kolanach, piętach i tułowiu",
      await panel.locator(".karta-wskazowki").count() === 0, (await panel.locator(".karta-wskazowki, .bez-wskazowek").allTextContents()).join(" | ").slice(0, 200));
    sprawdz("…a przycisk pod filmem mówi, że wskazówek nie ma", await guzikNaFilmie.isDisabled() && /Brak wskazówek/.test((await guzikNaFilmie.textContent())!));
    await zrzut(s, "wskazowki-stabilnie", "#panel-wskazowek");
    doliczBledy(bledy.length);
    if (bledy.length) console.log(`  błędy: ${bledy.join(" | ")}`);
  } finally {
    await kontekst.close();
  }
}

przygotujMediaPipe();
const { chromium } = await wczytajPlaywrighta();
const robocze = mkdtempSync(join(tmpdir(), "craftmyplan-ruch-"));

await zSerwerem(4231, async ({ adres }) => {
  const argumenty = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];
  if (KAMERA) argumenty.push(`--use-file-for-fake-video-capture=${KAMERA}`);
  const przegladarka = await chromium.launch({ args: argumenty });
  try {
    const kontekst = await przegladarka.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
    await podmienZrodla(kontekst, adres);
    const s = await kontekst.newPage();
    const bledy = pilnujBledow(s);

    await wskazowkiNaEkranie(przegladarka, adres, robocze);

    // ── wejście z konsoli ─────────────────────────────────────────
    console.log("\n  Wejście");
    await s.goto(adres);
    const link = s.locator('a[href="/ruch/"]');
    sprawdz("na ekranie głównym konsoli jest link „Analiza ruchu”", await link.count() === 1);
    await link.click();
    await s.waitForSelector("#plik-wideo", { state: "attached" });
    // Moduł strony uruchamia się po wczytaniu dokumentu — dopiero wtedy listy są wypełnione.
    await s.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).options.length > 0);
    sprawdz("strona analizy ruchu otwiera się pod /ruch/", s.url().endsWith("/ruch/"));
    sprawdz("domyślnie: przysiad, model standardowy, każda klatka filmu",
      await s.inputValue("#cwiczenie") === "przysiad" && await s.inputValue("#model") === "full"
        && await s.inputValue("#gestosc") === "0");

    // Połączenia szkieletu = te z biblioteki (żeby się nie rozjechały przy zmianie wersji).
    const polaczenia = await s.evaluate(async () => {
      const d = await import("/ruch/detektor.js");
      const sz = await import("/ruch/szkielet.js");
      const klucz = (p: number[]) => `${Math.min(p[0], p[1])}-${Math.max(p[0], p[1])}`;
      const zBiblioteki = new Set((await d.polaczeniaBiblioteki()).map(klucz));
      const nasze = new Set(sz.POLACZENIA.map(klucz));
      return { zgodne: zBiblioteki.size === nasze.size && [...nasze].every((k) => zBiblioteki.has(k)), ile: zBiblioteki.size };
    });
    sprawdz("połączenia szkieletu = POSE_CONNECTIONS z MediaPipe", polaczenia.zgodne, `${polaczenia.ile} par`);

    // Plik, którego przeglądarka nie odtworzy — komunikat, nie cisza.
    const smiec = join(robocze, "zepsuty.mp4");
    writeFileSync(smiec, Buffer.alloc(4096, 7));
    await s.setInputFiles("#plik-wideo", smiec);
    await s.waitForSelector("#komunikat:not(.ukryty)", { timeout: 10_000 }).catch(() => null);
    sprawdz("film, którego przeglądarka nie otworzy — czytelny komunikat",
      (await s.textContent("#komunikat"))?.includes("nie odtworzy") ?? false, (await s.textContent("#komunikat")) ?? "");

    // ── punkty na obrazie (23.10.2026) — bez filmu ───────────────
    // Trener: „chciałbym móc obserwować tylko punkty po prawej stronie bez lewej”.
    console.log("\n  Punkty na obrazie");
    const plikSztuczny = join(robocze, "sztuczna-analiza.json");
    writeFileSync(plikSztuczny, sztucznaAnaliza());
    await s.evaluate(() => localStorage.clear());
    await s.reload();
    await s.setInputFiles("#plik-analizy", plikSztuczny);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.waitForTimeout(300);
    sprawdz("„Punkty na obrazie” pod przełącznikami, od razu rozwinięte, domyślnie wszystkie",
      await s.locator("#punkty-obrazu[open]").count() === 1 && await s.textContent("#opis-punktow") === "wszystkie");
    // Trener, 23.10.2026: „ułóż te punkty w sposób bardziej przejrzysty”.
    const uklad = await s.evaluate(() => [...document.querySelectorAll("#wybor-punktow tr")].map((w) =>
      [...w.children].map((k) => k.textContent!.trim() || (k.querySelector("input") ? "☐" : "")).join("|")));
    sprawdz("układ jak ciało: wiersze od głowy do stóp, kolumny Lewa i Prawa",
      uklad.join(" / ") === "|Lewa|Prawa / głowa|☐ / bark|☐|☐ / łokieć|☐|☐ / nadgarstek|☐|☐ / biodro|☐|☐ / kolano|☐|☐ / staw skokowy|☐|☐",
      uklad.join(" / "));
    const przed = await koloryNakladki(s);
    sprawdz("kontrola: na obrazie są punkty obu stron (pomarańczowe i niebieskie)", przed.lewa > 50 && przed.prawa > 50,
      `lewa ${przed.lewa} px, prawa ${przed.prawa} px`);
    // Trajektorie tylko przy widocznych punktach (trener, 23.10.2026: „jeżeli
    // któryś z tych punktów nie jest oznaczony, np. bark, to nie wyświetla się
    // jego trajektoria”). Klatka w środku ruchu — przebyta droga pełnym kolorem.
    for (let i = 0; i < 6; i++) await s.click("#klatka-dalej");
    const drogi = (await stanEkranu(s)).trajektorie as string[];
    const bark = drogi.find((id) => id.endsWith("_shoulder"))!;
    const zBarkiem = await koloryTrajektorii(s);
    sprawdz("kontrola: trajektorie barku (fiolet) i biodra (zieleń) na obrazie",
      zBarkiem.fiolet > 20 && zBarkiem.ziel > 20, `${drogi.join(", ")} · fiolet ${zBarkiem.fiolet} px, zieleń ${zBarkiem.ziel} px`);
    await s.locator(`#wybor-punktow input[data-punkt="${bark}"]`).uncheck();
    const bezBarku = await koloryTrajektorii(s);
    sprawdz("schowany bark — jego trajektorii nie ma, biodro zostaje",
      bezBarku.fiolet === 0 && bezBarku.ziel > 20, `fiolet ${bezBarku.fiolet} px, zieleń ${bezBarku.ziel} px`);
    sprawdz("…na liście trajektorii bark oznaczony „schowany”",
      (await s.locator("#wybor-trajektorii label.schowana").allTextContents()).join().includes("schowany"));
    await zrzut(s, "ruch-trajektorie-schowany", "#wybor-trajektorii");
    await s.locator(`#wybor-punktow input[data-punkt="${bark}"]`).check();
    sprawdz("bark z powrotem — trajektoria wraca", (await koloryTrajektorii(s)).fiolet > 20
      && await s.locator("#wybor-trajektorii label.schowana").count() === 0);
    await s.click('.szybki-wybor-punktow button[data-strona="P"]');
    await s.waitForTimeout(200);
    const drogiPrawe = (await stanEkranu(s)).trajektorie as string[];
    const kolorPrawej = await koloryTrajektorii(s);
    sprawdz("„Tylko prawa strona” przenosi trajektorie na prawą — drogi barku i biodra dalej widać",
      drogiPrawe.length === drogi.length && drogiPrawe.every((id) => id === "glowa" || id.startsWith("right_"))
        && kolorPrawej.fiolet > 20 && kolorPrawej.ziel > 20,
      `${drogiPrawe.join(", ")} · fiolet ${kolorPrawej.fiolet} px, zieleń ${kolorPrawej.ziel} px`);
    const poPrawej = await koloryNakladki(s);
    const stPrawa = await stanEkranu(s);
    sprawdz("„Tylko prawa strona”: lewej strony nie ma na obrazie, prawa jest",
      poPrawej.lewa === 0 && poPrawej.prawa > 50, `lewa ${poPrawej.lewa} px, prawa ${poPrawej.prawa} px`);
    sprawdz("…opis „tylko prawa strona”, kąty przestawione na prawą, sześć lewych punktów schowanych",
      await s.textContent("#opis-punktow") === "tylko prawa strona" && stPrawa.strona === "P"
        && stPrawa.ukryte.length === 6 && stPrawa.ukryte.every((id: string) => id.startsWith("left_")));
    sprawdz("…tabela punktów dalej ma obie strony (dane się nie zmieniają)",
      await s.locator('#tabela-punktow tr[data-punkt="left_knee"]').count() === 1);
    const kolanoL = await punktNaEkranie(s, INDEKS.left_knee!);
    await s.mouse.click(kolanoL.x, kolanoL.y);
    sprawdz("…dotknięcie schowanego kolana L go nie wybiera", (await stanEkranu(s)).wybrany !== "left_knee",
      (await stanEkranu(s)).wybrany ?? "nic");
    await s.locator('#wybor-punktow input[data-punkt="glowa"]').uncheck();
    sprawdz("odznaczenie jednego punktu — opis „6 z 13”", await s.textContent("#opis-punktow") === "6 z 13");
    await s.locator('#wybor-punktow input[data-punkt="right_knee"]').uncheck();
    const kolumnaP = s.locator('#wybor-punktow input[data-strona="P"]');
    sprawdz("część prawej strony schowana — pole „Prawa” w nagłówku pół-zaznaczone",
      await kolumnaP.evaluate((p: HTMLInputElement) => p.indeterminate && !p.checked));
    await kolumnaP.click();
    sprawdz("pole „Prawa” w nagłówku pokazuje całą prawą stronę", await s.textContent("#opis-punktow") === "6 z 13"
      && await s.locator('#wybor-punktow input[data-punkt="right_knee"]').isChecked());
    await kolumnaP.click();
    sprawdz("…a drugie kliknięcie chowa całą prawą stronę", await s.textContent("#opis-punktow") === "0 z 13"
      || await s.textContent("#opis-punktow") === "żaden — sam film");
    await kolumnaP.click();
    await s.reload();
    await s.setInputFiles("#plik-analizy", plikSztuczny);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.waitForTimeout(300);

    // ── film i zrzut z analizą (29.11.2026) ─────────────────────────
    // Trener: „odsyłanie zdjęć … czerwonymi liniami, co źle, zielonymi, co
    // dobrze”, „podłożenie głosu pod analizę”, „pobranie całego filmu
    // z zaznaczonymi kątami”. Tu analiza bez filmu — sam szkielet.
    console.log("\n  Film i zrzut z analizą");
    sprawdz("bez nagrania klienta w adresie — bez banera „Nagranie klienta”",
      await s.locator("#baner-klienta.ukryty").count() === 1 && (await stanEkranu(s)).nagranieKlienta === null);
    await s.click("#zrzut-klatki");
    await s.waitForSelector(".rysownik-plotno");
    const pikseleRysownika = () => s.evaluate(() => {
      const c = document.querySelector(".rysownik-plotno") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let jasne = 0, czerwone = 0, zielone = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i]! + d[i + 1]! + d[i + 2]! > 150) jasne++;
        if (d[i]! > 200 && d[i + 1]! < 90 && d[i + 2]! < 90) czerwone++;
        if (d[i]! < 90 && d[i + 1]! > 150 && d[i + 2]! < 110) zielone++;
      }
      return { jasne, czerwone, zielone };
    });
    const zrzutPrzed = await pikseleRysownika();
    sprawdz("„📷 Zrzut klatki” — rysownik z klatką i szkieletem z analizy", zrzutPrzed.jasne > 200, `${zrzutPrzed.jasne} px`);
    const pole = (await s.locator(".rysownik-plotno").boundingBox())!;
    const kreska = async (x1: number, y1: number, x2: number, y2: number) => {
      await s.mouse.move(pole.x + pole.width * x1, pole.y + pole.height * y1);
      await s.mouse.down();
      await s.mouse.move(pole.x + pole.width * x2, pole.y + pole.height * y2, { steps: 6 });
      await s.mouse.up();
    };
    await kreska(0.1, 0.1, 0.4, 0.3);
    await s.locator(".rysownik .rysownik-kolor.kolor-dobrze").click();
    await kreska(0.6, 0.8, 0.9, 0.6);
    const zrzutPo = await pikseleRysownika();
    sprawdz("czerwona linia (źle) i zielona (dobrze) na klatce",
      zrzutPo.czerwone > zrzutPrzed.czerwone + 100 && zrzutPo.zielone > zrzutPrzed.zielone + 100,
      `czerwone +${zrzutPo.czerwone - zrzutPrzed.czerwone}, zielone +${zrzutPo.zielone - zrzutPrzed.zielone} px`);
    await zrzut(s, "ruch-rysownik", ".rysownik");
    await s.click(".rysownik .rysownik-grupa button:has-text('cofnij')");
    sprawdz("„cofnij” zdejmuje ostatnią kreskę", (await pikseleRysownika()).zielone < zrzutPo.zielone - 100);
    sprawdz("bez nagrania klienta — „Pobierz”, bez „Wyślij klientowi”",
      await s.locator(".rysownik button:has-text('Wyślij klientowi')").count() === 0);
    const pobranieZrzutu = s.waitForEvent("download");
    await s.click(".rysownik button:has-text('Pobierz')");
    const plikZrzutu = (await pobranieZrzutu).suggestedFilename();
    sprawdz("…zrzut pobiera się jako JPG", plikZrzutu.endsWith("-klatka.jpg"), plikZrzutu);
    await s.keyboard.press("Escape");
    sprawdz("Esc zamyka rysownik", await s.locator(".rysownik").count() === 0);
    // Rysowanie na żywym filmie (12.12.2026) — kreski zostają, klatki przeskakują dalej.
    const czerwoneNaFilmie = () => s.evaluate(() => {
      const c = document.querySelector("#nakladka") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 90 && d[i + 3] > 200) n++;
      return n;
    });
    const kreskiPrzed = await czerwoneNaFilmie();
    await s.click("#rysuj-na-klatce");
    await s.locator("#scena").scrollIntoViewIfNeeded();
    const scenaRys = (await s.locator("#scena").boundingBox())!;
    await s.mouse.move(scenaRys.x + scenaRys.width * 0.2, scenaRys.y + scenaRys.height * 0.3);
    await s.mouse.down();
    await s.mouse.move(scenaRys.x + scenaRys.width * 0.7, scenaRys.y + scenaRys.height * 0.5, { steps: 6 });
    await s.mouse.up();
    const kreskiPo = await czerwoneNaFilmie();
    const klatkaRys = await s.evaluate(() => (window as any).__analizaRuchu.stan().biezaca);
    await s.click("#klatka-dalej");
    await s.waitForTimeout(200);
    sprawdz("„✏️ Rysuj” — kreska na filmie, „klatka ▶︎” działa dalej, kreska zostaje",
      kreskiPo > kreskiPrzed + 300
        && await s.evaluate(() => (window as any).__analizaRuchu.stan().biezaca) === klatkaRys + 1
        && await czerwoneNaFilmie() > kreskiPrzed + 300, `${kreskiPrzed} → ${kreskiPo}`);
    // Przesuwanie narysowanej kreski (13.12.2026) — chwyt za środek, kreska jedzie w dół.
    const srodekCzerwonych = () => s.evaluate(() => {
      const c = document.querySelector("#nakladka") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0, sy = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 90 && d[i + 3] > 200) { n++; sy += Math.floor(i / 4 / c.width); }
      return n ? sy / n / c.height : null;
    });
    const yPrzed = await srodekCzerwonych();
    await s.mouse.move(scenaRys.x + scenaRys.width * 0.45, scenaRys.y + scenaRys.height * 0.4);
    await s.mouse.down();
    await s.mouse.move(scenaRys.x + scenaRys.width * 0.45, scenaRys.y + scenaRys.height * 0.6, { steps: 6 });
    await s.mouse.up();
    const yPo = await srodekCzerwonych();
    await s.click("#pasek-rysowania button:has-text('cofnij')");
    const yCofniete = await srodekCzerwonych();
    sprawdz("…kreskę da się przesunąć, „cofnij” wraca ją na miejsce",
      yPrzed !== null && yPo !== null && yCofniete !== null && yPo - yPrzed > 0.15 && Math.abs(yCofniete - yPrzed) < 0.01,
      `środek ${yPrzed?.toFixed(2)} → ${yPo?.toFixed(2)} → ${yCofniete?.toFixed(2)}`);
    // Usuwanie pojedynczej kreski (13.12.2026): dotknięcie zaznacza, „🗑” usuwa, „cofnij” przywraca.
    const czerwoneTeraz = await czerwoneNaFilmie();
    await s.mouse.move(scenaRys.x + scenaRys.width * 0.45, scenaRys.y + scenaRys.height * 0.4);
    await s.mouse.down();
    await s.mouse.up();
    const usunRys = s.locator("#pasek-rysowania button:has-text('usuń zaznaczoną')");
    // Kreska mogła być zaznaczona po przesunięciu — wtedy dotknięcie odznacza; drugie zaznacza.
    if (!await usunRys.isEnabled()) {
      await s.mouse.down();
      await s.mouse.up();
    }
    const zaznaczona = await usunRys.isEnabled();
    if (zaznaczona) await usunRys.click();
    const poUsunieciu = await czerwoneNaFilmie();
    await s.click("#pasek-rysowania button:has-text('cofnij')");
    sprawdz("…dotknięcie zaznacza kreskę, „🗑 usuń zaznaczoną” ją zdejmuje, „cofnij” przywraca",
      zaznaczona && poUsunieciu < kreskiPrzed + 50 && await czerwoneNaFilmie() > czerwoneTeraz - 50,
      `${czerwoneTeraz} → ${poUsunieciu} px`);
    const wyczyscRys = s.locator("#pasek-rysowania button:has-text('wyczyść')");
    if (await wyczyscRys.isEnabled()) await wyczyscRys.click();
    await s.click("#rysuj-na-klatce");
    sprawdz("…„wyczyść” zdejmuje kreski, drugi klik wyłącza rysowanie",
      await czerwoneNaFilmie() < kreskiPrzed + 50 && !(await s.locator("#pasek-rysowania").isVisible()));
    // Okno powiększenia (13.12.2026) — prostokąt na filmie → żółte okno, na żywo przy klatkach.
    await s.click("#lupa-okno");
    const scenaLupy = (await s.locator("#scena").boundingBox())!;
    await s.mouse.move(scenaLupy.x + scenaLupy.width * 0.4, scenaLupy.y + scenaLupy.height * 0.6);
    await s.mouse.down();
    await s.mouse.move(scenaLupy.x + scenaLupy.width * 0.6, scenaLupy.y + scenaLupy.height * 0.85, { steps: 6 });
    await s.mouse.up();
    const oknoLupy = await s.locator(".lupa-okno:not(.ukryty)").boundingBox();
    const zrodloLupy = await s.locator(".lupa-zrodlo:not(.ukryty)").boundingBox();
    const klatkaLupy = await s.evaluate(() => (window as any).__analizaRuchu.stan().biezaca);
    await s.click("#klatka-dalej");
    sprawdz("„🔍 Lupa” — okno większe niż zaznaczony obszar, „klatka ▶︎” działa dalej",
      !!oknoLupy && !!zrodloLupy && oknoLupy.width > zrodloLupy.width * 1.5
        && await s.evaluate(() => (window as any).__analizaRuchu.stan().biezaca) === klatkaLupy + 1,
      oknoLupy && zrodloLupy ? `${Math.round(zrodloLupy.width)} → ${Math.round(oknoLupy.width)} px` : "brak okna");
    await s.click(".lupa-zamknij");
    sprawdz("…✕ zamyka okno powiększenia", await s.locator(".lupa-ramka:not(.ukryty)").count() === 0);
    await s.click("#nagraj-caly-film");
    sprawdz("„Nagraj cały film” bez filmu — wyjaśnienie zamiast nagrywania",
      (await s.textContent("#komunikat-filmu"))!.includes("potrzebuje filmu") && await s.locator("#stan-filmu.ukryty").count() === 1);
    await s.click("#nagraj-sterujac");
    sprawdz("„sam steruję” — licznik i „Zakończ nagrywanie”, przyciski zablokowane",
      await s.locator("#stan-filmu:not(.ukryty)").count() === 1 && await s.locator("#zrzut-klatki").isDisabled());
    await s.click("#odtworz");
    await s.waitForTimeout(1200);
    await s.click("#zakoncz-film");
    await s.waitForSelector("#wynik-filmu:not(.ukryty)", { timeout: 15_000 });
    const opisFilmu = (await s.textContent("#opis-filmu"))!;
    sprawdz("…po „Zakończ” podgląd filmu z rozmiarem; bez nagrania klienta — bez „Wyślij”",
      /(KB|MB) · (MP4|WEBM)/.test(opisFilmu) && await s.locator("#wyslij-film.ukryty").count() === 1, opisFilmu);
    const pobranieFilmu = s.waitForEvent("download");
    await s.click("#pobierz-film");
    const plikFilmu0 = (await pobranieFilmu).suggestedFilename();
    sprawdz("…film pobiera się z nazwą analizy", /-film\.(mp4|webm)$/.test(plikFilmu0), plikFilmu0);
    await s.click("#odrzuc-film");
    sprawdz("wybór zostaje po ponownym otwarciu strony", await s.textContent("#opis-punktow") === "6 z 13"
      && (await koloryNakladki(s)).lewa === 0);
    for (const [nazwa, w, h] of [["telefon", 390, 844], ["ipad-pion", 820, 1180]] as const) {
      await s.setViewportSize({ width: w, height: h });
      await s.waitForTimeout(300);
      sprawdz(`${nazwa}: rozwinięty wybór punktów bez przewijania w bok`,
        await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await zrzut(s, `ruch-punkty-${nazwa}`, "#punkty-obrazu");
    }
    await s.setViewportSize({ width: 1366, height: 900 });
    await zrzut(s, "ruch-punkty-laptop", "#punkty-obrazu");
    await s.click("#punkty-obrazu summary");
    sprawdz("da się zwinąć — w nagłówku „rozwiń”", await s.locator("#punkty-obrazu:not([open])").count() === 1
      && await s.evaluate(() => getComputedStyle(document.querySelector("#punkty-obrazu summary")!, "::after").content) === '"rozwiń"');
    // Zdarzenie „toggle” przychodzi chwilę po kliknięciu — przeładowanie przed nim gubiło zapis (niestabilny przegląd).
    await s.waitForFunction(() => localStorage.getItem("craftmyplan-ruch-punkty-zwiniete") === "1", null, { timeout: 5000 });
    await s.reload();
    await s.setInputFiles("#plik-analizy", plikSztuczny);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    sprawdz("zwinięcie zostaje po ponownym otwarciu strony", await s.locator("#punkty-obrazu:not([open])").count() === 1);
    await s.click("#punkty-obrazu summary");
    await s.click('.szybki-wybor-punktow button[data-strona=""]');
    await s.waitForTimeout(200);
    const poWszystkich = await koloryNakladki(s);
    sprawdz("„Wszystkie” przywraca obie strony", await s.textContent("#opis-punktow") === "wszystkie"
      && poWszystkich.lewa > 50 && poWszystkich.prawa > 50);
    await s.evaluate(() => localStorage.clear());
    await s.reload();

    // ── środek ciężkości (23.10.2026) — bez filmu ────────────────
    // Trener: „dodajmy możliwość analizy środka ciężkości metodą segmentową —
    // De Leva razem z rozróżnieniem na płeć, plus wygładzenie trajektorii”.
    console.log("\n  Środek ciężkości");
    const plikBok = join(robocze, "przysiad-bok.json");
    writeFileSync(plikBok, sztucznyPrzysiadZBoku());
    await s.goto(`${adres}/ruch/`);
    await s.setInputFiles("#plik-analizy", plikBok);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.waitForTimeout(300);
    sprawdz("panel „Środek ciężkości”: bez wybranego modelu — prośba o wybór, bez symbolu na obrazie i bez wykresu",
      (await s.textContent("#odczyt-srodka"))!.includes("Wybierz model segmentów")
        && await pikseleSrodka(s) === 0 && await s.locator("#wykres-srodka.ukryty").count() === 1);
    // Trener, 23.10.2026: „nie widzę środka ciężkości na nagraniu” — przełącznik był
    // zaznaczony, a płeć wybiera się w panelu niżej. Teraz prośba stoi przy przełączniku.
    const wybor = s.locator("#wybierz-model-srodka");
    await zrzut(s, "ruch-srodek-bez-modelu", ".przelaczniki");
    sprawdz("przy przełączniku „środek ciężkości” wyraźna prośba o wybór płci, gdy model nie jest wybrany",
      await wybor.isVisible() && (await wybor.textContent())!.includes("wybierz płeć") && await wybor.evaluate((b: Element) => b.classList.contains("brak")));
    await wybor.click();
    await s.waitForTimeout(700);
    sprawdz("…kliknięcie prowadzi do wyboru modelu w panelu (panel na ekranie, lista wyboru aktywna)",
      await s.evaluate(() => {
        const r = document.querySelector("#panel-srodka")!.getBoundingClientRect();
        return r.top < window.innerHeight && r.bottom > 0 && document.activeElement?.id === "model-srodka";
      }));
    const modele = await s.locator("#model-srodka option").allTextContents();
    sprawdz("modele: de Leva kobieta i mężczyzna, Braune i Fischer z pracy magisterskiej",
      ["de Leva (1996) — kobieta", "de Leva (1996) — mężczyzna", "Braune i Fischer — jak w pracy magisterskiej"]
        .every((m) => modele.includes(m)), modele.join(" | "));
    await s.selectOption("#model-srodka", "deleva-k");
    await s.waitForTimeout(200);
    for (let i = 0; i < 19; i++) await s.click("#klatka-dalej");
    const k1 = (await stanEkranu(s)).srodek;
    sprawdz("z boku: lewa strona (bliżej kamery) liczona podwójnie, wynik „nad stopą” w %",
      k1?.konczyny === "L" && (await s.textContent("#odczyt-srodka"))!.includes("nad stopą")
        && typeof k1.wzgledem === "number" && k1.pewny === true,
      `${(await s.textContent("#odczyt-srodka"))!.trim()}`);
    sprawdz("na obrazie symbol, pion do stóp i droga środka ciężkości", await pikseleSrodka(s) > 100, `${await pikseleSrodka(s)} px`);
    sprawdz("…a przy przełączniku nazwa wybranego modelu zamiast prośby",
      (await wybor.textContent())!.startsWith("de Leva (1996) — kobieta") && !await wybor.evaluate((b: Element) => b.classList.contains("brak")));
    sprawdz("wykres środka ciężkości w % — linia wygładzona i blada bez wygładzania",
      await s.locator("#wykres-srodka:not(.ukryty) path.wykres-linia").count() === 2
        && (await s.locator("#wykres-srodka .wykres-opis").allTextContents()).includes("100%"));
    // Trener, 23.10.2026: „sczytywałem zakresy w stawach w najgłębszym momencie
    // przysiadu — czy możemy też dodać coś takiego, bez usuwania tego, co już mamy?”
    const naglowkiTabeli = await s.locator("#tabela-powtorzen tr:first-child th").allTextContents();
    const rodzaje = await s.locator("#tabela-powtorzen td.rodzaj-wiersza").allTextContents();
    const opisPowtorzenia = (await s.locator("#tabela-powtorzen tr.wiersz-powtorzenia").first().textContent())!;
    sprawdz("tabela powtórzeń: wiersz z czasami, pod nim „największe w ruchu” i „w najgłębszym punkcie”",
      JSON.stringify(rodzaje) === JSON.stringify(["największe w ruchu", "w najgłębszym punkcie"])
        && /^Powtórzenie 1 · ruch [\d,]+ s · w dół [\d,]+ s · w górę [\d,]+ s$/.test(opisPowtorzenia.trim()),
      `${opisPowtorzenia.trim()} | ${rodzaje.join(" | ")}`);
    sprawdz("…pełne nazwy kolumn: zgięcie grzbietowe stawu skokowego, biodro względem kolana, rozstaw kolan do stóp, środek ciężkości",
      ["zgięcie kolana", "zgięcie biodra", "zgięcie grzbietowe stawu skokowego", "pochylenie tułowia",
        "biodro względem kolana", "rozstaw kolan do stóp", "środek ciężkości nad stopą"].every((n) => naglowkiTabeli.includes(n))
        && !naglowkiTabeli.includes("stopa"),
      naglowkiTabeli.join(" | "));
    // 13.11.2026: nachylenie uda w stopniach i pozycja w dole jednym zdaniem.
    const zdaniaDolu = await s.locator("#tabela-powtorzen tr.wiersz-opis-dolu").allInnerTexts();
    sprawdz("…kolumna „udo względem poziomu” w stopniach i zdanie „W dole: …” przy każdym powtórzeniu",
      naglowkiTabeli.includes("udo względem poziomu") && zdaniaDolu.length > 0
        && zdaniaDolu.every((z) => /^W dole: (poniżej równoległej|powyżej równoległej|udo równolegle)/.test(z.trim()) && /kolano zgięte \d+°/.test(z)),
      zdaniaDolu[0]?.trim() ?? "brak zdania");
    sprawdz("…tabela mieści się w panelu na laptopie (bez przewijania w bok)",
      await s.locator("#tabela-powtorzen").evaluate((e: Element) => e.scrollWidth <= e.parentElement!.clientWidth + 1));
    await s.locator("#tabela-powtorzen tr.wiersz-dol").first().click();
    await s.waitForTimeout(300);
    const najglebiej = await s.evaluate(() => {
      const a = (window as any).__analizaRuchu;
      const ses = a.sesja();
      const y = (i: number) => ses.klatki[i].p[23][1];   // left_hip — strona bliżej kamery
      const naj = ses.klatki.reduce((m: number, _k: any, i: number) => (y(i) > y(m) ? i : m), 0);
      return { tu: a.stan().biezaca, naj, ytu: y(a.stan().biezaca), ynaj: y(naj) };
    });
    sprawdz("wiersz przenosi do klatki, w której biodro jest najniżej",
      najglebiej.ytu === najglebiej.ynaj, `klatka ${najglebiej.tu + 1} (najniżej: ${najglebiej.naj + 1})`);
    const kolumnaKolana = naglowkiTabeli.indexOf("zgięcie kolana");
    const kolanoWDole = (await s.locator("#tabela-powtorzen tr.wiersz-dol").first().locator("td").nth(kolumnaKolana).textContent())!.trim();
    const kolanoZTabeliKatow = (await s.locator("#tabela-katow tr", { hasText: "Zgięcie kolana" }).locator("td").nth(1).textContent())!.trim();
    sprawdz("…a „w najgłębszym punkcie” to kąty z tej jednej klatki (zgodne z tabelą kątów obok)",
      !!kolanoWDole && kolanoWDole === kolanoZTabeliKatow, `${kolanoWDole} vs ${kolanoZTabeliKatow}`);
    sprawdz("tabela kątów obok: „Zgięcie grzbietowe stawu skokowego”",
      await s.locator("#tabela-katow", { hasText: "Zgięcie grzbietowe stawu skokowego" }).count() === 1);
    await s.selectOption("#model-srodka", "deleva-m");
    await s.waitForTimeout(150);
    const k2 = (await stanEkranu(s)).srodek;
    sprawdz("mężczyzna — inne proporcje, inny wynik niż u kobiety", Math.abs(k2.wzgledem - k1.wzgledem) > 0.05,
      `K ${k1.wzgledem.toFixed(1)}% · M ${k2.wzgledem.toFixed(1)}%`);
    sprawdz("obciążenie zwinięte, w nagłówku „bez obciążenia”",
      await s.locator("#obciazenie-srodka:not([open])").count() === 1
        && await s.textContent("#opis-obciazenia") === "bez obciążenia");
    await s.click("#obciazenie-srodka summary");
    await s.fill("#obciazenie-kg", "60");
    await s.waitForTimeout(150);
    sprawdz("obciążenie bez masy ciała — prośba o masę, wynik bez obciążenia",
      (await s.textContent("#odczyt-srodka"))!.includes("podaj masę ciała")
        && Math.abs((await stanEkranu(s)).srodek.y - k2.y) < 1e-6);
    await s.fill("#masa-ciala", "60");
    await s.waitForTimeout(150);
    const k3 = (await stanEkranu(s)).srodek;
    sprawdz("…w nagłówku obciążenia: „60 kg na barkach · masa ciała 60 kg”",
      await s.textContent("#opis-obciazenia") === "60 kg na barkach · masa ciała 60 kg",
      (await s.textContent("#opis-obciazenia")) ?? "");
    sprawdz("60 kg na barkach przy 60 kg masy ciała — środek wyżej, w stronę barków", k3.y < k2.y - 20,
      `y ${k2.y.toFixed(0)} → ${k3.y.toFixed(0)} px`);
    await s.uncheck("#wygladzanie-srodka");
    await s.waitForTimeout(150);
    // Z obciążeniem dwa wyniki (24.10.2026): ciało i układ — po jednej linii każdy.
    sprawdz("bez wygładzania — jedna linia na wynik (ciało i układ ciało + obciążenie)",
      await s.locator("#wykres-srodka path.wykres-linia").count() === 2);
    await s.check("#wygladzanie-srodka");
    await s.uncheck("#pokaz-srodek");
    sprawdz("przełącznik „środek ciężkości” chowa symbol z obrazu", await pikseleSrodka(s) === 0);
    await s.check("#pokaz-srodek");
    await s.selectOption("#model-srodka", "deleva-k");
    await s.fill("#obciazenie-kg", "0");
    const [pobranieAnalizy] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-json")]);
    const plikZSrodkiem = join(robocze, "z-srodkiem.json");
    await pobranieAnalizy.saveAs(plikZSrodkiem);
    const [pobranieTabeli] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-csv")]);
    const csvZSrodkiem = join(robocze, "z-srodkiem.csv");
    await pobranieTabeli.saveAs(csvZSrodkiem);
    // Od 24.10.2026 dalej, na końcu: trzy wyniki osobno i parametry z wersją narzędzia.
    const naglowekCsv = readFileSync(csvZSrodkiem, "utf-8").split("\r\n")[0]!;
    sprawdz("CSV: kolumny środka ciężkości za kątami, dalej wyniki osobno i wersja narzędzia",
      naglowekCsv.includes("srodek_wzgledem_stop_proc;srodek_wzgledem_stop_proc_wygladzony;cialo_x_px")
        && /;wersja_narzedzia;kod_osoby;warunek;model_segmentow;/.test(naglowekCsv));
    await s.reload();
    await s.setInputFiles("#plik-analizy", plikZSrodkiem);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.waitForTimeout(300);
    sprawdz("zapisana analiza wraca z modelem i wynikiem (de Leva — kobieta, masa ciała)",
      await s.inputValue("#model-srodka") === "deleva-k" && await s.inputValue("#masa-ciala") === "60"
        && (await s.textContent("#odczyt-srodka"))!.includes("nad stopą"));
    // Trener, 23.10.2026: „żeby było możliwe obserwowanie jednocześnie nagrania
    // i wykresu środka ciężkości”. Szeroki ekran — obok filmu; wąski — pod nim.
    const ramka = (sel: string) => s.locator(sel).first().evaluate((e: Element) => {
      const r = e.getBoundingClientRect();
      return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right };
    });
    {
      const scena = await ramka("#scena");
      const panelSrodka = await ramka("#panel-srodka");
      const wykres = await ramka("#wykres-srodka");
      sprawdz("szeroki ekran: środek ciężkości w prawej kolumnie, obok filmu — wykres na wysokości filmu",
        panelSrodka.left >= scena.right && wykres.top < scena.bottom,
        `film ${Math.round(scena.top)}–${Math.round(scena.bottom)} px, wykres od ${Math.round(wykres.top)} px`);
    }
    for (const [nazwa, w, h] of [["telefon", 390, 844], ["ipad-pion", 820, 1180]] as const) {
      await s.setViewportSize({ width: w, height: h });
      await s.waitForTimeout(300);
      sprawdz(`${nazwa}: panel środka ciężkości bez przewijania w bok`,
        await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      const przelaczniki = await ramka(".przelaczniki");
      const panelSrodka = await ramka("#panel-srodka");
      const punktyObrazu = await ramka("#punkty-obrazu");
      // 12.12.2026: „Punkty na obrazie” zaraz pod filmem, środek ciężkości pod nimi.
      sprawdz(`${nazwa}: „Punkty na obrazie” zaraz pod filmem, środek ciężkości pod nimi`,
        punktyObrazu.top >= przelaczniki.bottom && punktyObrazu.top - przelaczniki.bottom < 60
          && panelSrodka.top >= punktyObrazu.bottom,
        `przełączniki do ${Math.round(przelaczniki.bottom)}, panel ${Math.round(panelSrodka.top)}–${Math.round(panelSrodka.bottom)}, punkty od ${Math.round(punktyObrazu.top)}`);
      await zrzut(s, `ruch-srodek-${nazwa}`, "#panel-srodka");
    }
    await s.setViewportSize({ width: 1366, height: 900 });
    await zrzut(s, "ruch-powtorzenia", "#panel-powtorzen");
    await s.evaluate(() => scrollTo(0, 0));
    await zrzut(s, "ruch-szeroki");
    for (let i = 0; i < 19; i++) await s.click("#klatka-dalej");
    await zrzut(s, "ruch-srodek-obraz", "#scena");
    await zrzut(s, "ruch-srodek-przelaczniki", ".przelaczniki");
    await zrzut(s, "ruch-srodek-panel", "#panel-srodka");
    // Z przodu — obie strony osobno, położenie między stopami.
    await s.setInputFiles("#plik-analizy", plikSztuczny);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.selectOption("#model-srodka", "deleva-m");
    await s.waitForTimeout(200);
    const przod = (await stanEkranu(s)).srodek;
    sprawdz("z przodu: obie strony osobno, położenie między stopami",
      przod?.konczyny === "obie" && (await s.textContent("#odczyt-srodka"))!.includes("między stopami"),
      (await s.textContent("#odczyt-srodka"))!.trim());

    // ── sztanga (24.10.2026) — badanie trenera: high bar / low bar ─
    // Trener: „rozbuduj moduł o punkt sztangi, który zastąpi obecne liczenie
    // obciążenia w punkcie barku… narzędzie musi odróżnić high bar od low bar”.
    console.log("\n  Sztanga — trzy wyniki, miary w powtórzeniach");
    const plikHigh = join(robocze, "przysiad-high.json");
    const plikLow = join(robocze, "przysiad-low.json");
    writeFileSync(plikHigh, sztucznyPrzysiadZeSztanga("high"));
    writeFileSync(plikLow, sztucznyPrzysiadZeSztanga("low"));
    await s.goto(`${adres}/ruch/`);
    // Moduł strony gotowy (listy wypełnione) — dopiero wtedy wybór pliku ma kto odebrać.
    await s.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).options.length > 0);
    await s.setInputFiles("#plik-analizy", plikHigh);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.waitForTimeout(300);
    sprawdz("zapis ze sztangą: obciążenie domyślnie „sztanga — punkt na obrazie”, pasek „Sztanga: pewna w 40 z 40 klatek”",
      await s.inputValue("#miejsce-obciazenia") === "sztanga"
        && (await s.textContent("#opis-sztangi")) === "Sztanga: pewna w 40 z 40 klatek",
      `${await s.inputValue("#miejsce-obciazenia")} · ${await s.textContent("#opis-sztangi")}`);
    await s.selectOption("#model-srodka", "deleva-m");
    await s.click("#obciazenie-srodka summary");
    await s.fill("#obciazenie-kg", "100");
    await s.fill("#masa-ciala", "80");
    await s.waitForTimeout(200);
    sprawdz("…w nagłówku obciążenia: „100 kg na sztandze (koniec gryfu) · masa ciała 80 kg”",
      await s.textContent("#opis-obciazenia") === "100 kg na sztandze (koniec gryfu) · masa ciała 80 kg",
      (await s.textContent("#opis-obciazenia")) ?? "");
    for (let i = 0; i < 19; i++) await s.click("#klatka-dalej");
    const stHigh = await stanEkranu(s);
    const wynikiHigh = stHigh.srodek?.wyniki ?? {};
    sprawdz("trzy wyniki osobno: ciało, sztanga, układ — każdy w % stopy",
      ["cialo", "sztanga", "uklad"].every((id) => typeof wynikiHigh[id]?.wzgledem === "number"),
      Object.entries(wynikiHigh).map(([id, w]: [string, any]) => `${id} ${w.wzgledem?.toFixed(1)}%`).join(" · "));
    const legenda = await s.locator("#wyniki-srodka .wynik-srodka").allTextContents();
    sprawdz("legenda przy wykresie: ciało, sztanga, układ z wartością w tej klatce i pas śródstopia",
      legenda.length === 3 && /^ciało/.test(legenda[0]!.trim()) && /^sztanga/.test(legenda[1]!.trim()) && /^układ/.test(legenda[2]!.trim())
        && (await s.textContent("#wyniki-srodka"))!.includes("śródstopie 40–60%"),
      legenda.map((t) => t.trim()).join(" | "));
    const kolory = await pikseleSztangi(s);
    sprawdz("na obrazie: pierścień i droga sztangi (czerwone) i środek układu z pionem (zielony)",
      kolory.sztanga > 40 && kolory.uklad > 40, `sztanga ${kolory.sztanga} px, układ ${kolory.uklad} px`);
    sprawdz("wykres: trzy wyniki, każdy wygładzony i blady bez wygładzania; pas śródstopia w tle",
      await s.locator("#wykres-srodka path.wykres-linia").count() === 6
        && await s.locator("#wykres-srodka rect.wykres-pasmo").count() === 1
        && (await s.locator("#wykres-srodka text.wykres-opis-pasma").textContent()) === "śródstopie");
    const naglowkiMiar = (await s.locator("#tabela-miar-srodka tr:first-child th").allTextContents()).map((t) => t.replace(/i$/, "").trim());
    sprawdz("tabela „Środek ciężkości i sztanga w powtórzeniach”: start, najdalej w stronę palców, dół, zakresy, czas w śródstopiu",
      JSON.stringify(naglowkiMiar) === JSON.stringify(["", "na początku", "najdalej w stronę palców (w dół)", "w najgłębszym punkcie",
        "zakres przód–tył", "zakres w dół", "zakres w górę", "czas w śródstopiu"]), naglowkiMiar.join(" | "));
    const wierszeMiar = await s.locator("#tabela-miar-srodka tr.wiersz-wyniku").evaluateAll((w) => w.map((r) => [...r.children].map((c) => c.textContent!.trim())));
    sprawdz("…w powtórzeniu trzy wiersze: ciało, sztanga, układ, z liczbami w % i czasem w śródstopiu",
      wierszeMiar.length === 3 && wierszeMiar.map((w) => w[0]!.replace(/i$/, "")).join(",") === "ciało,sztanga,układ"
        && wierszeMiar.every((w) => /%$/.test(w[1]!) && /^[+]?[\d,]+% · kl\. \d+$/.test(w[2]!) && /%$/.test(w[7]!)),
      wierszeMiar.map((w) => w.join(" ")).join(" / "));
    // Dymek: dotknięcie „i” w nagłówku pokazuje objaśnienie i nie przenosi do klatki.
    const klatkaPrzed = (await stanEkranu(s)).biezaca;
    await s.locator("#tabela-miar-srodka tr.wiersz-wyniku").first().locator("button.info").click();
    const dymekTekst = await s.locator(".dymek:not(.ukryty)").textContent().catch(() => null);
    sprawdz("„i” przy wierszu: dymek z objaśnieniem, bez przeskoku do innej klatki",
      !!dymekTekst?.includes("Środek ciężkości samego ciała") && (await stanEkranu(s)).biezaca === klatkaPrzed, dymekTekst ?? "brak dymka");
    await s.locator("#tabela-miar-srodka tr:first-child th").nth(7).locator("button.info").click();
    sprawdz("…dymek przy „czas w śródstopiu” mówi, jak to czytać",
      (await s.locator(".dymek:not(.ukryty)").textContent())!.includes("pasie śródstopia"));
    await s.mouse.click(5, 5);
    sprawdz("…kliknięcie obok zamyka dymek", await s.locator(".dymek.ukryty").count() === 1);
    const infoNaWykresie = await s.locator("#wyniki-srodka button.info").count();
    sprawdz("przy każdym wyniku i pasie na wykresie jest „i” z objaśnieniem", infoNaWykresie === 4, `${infoNaWykresie}`);
    // Poprawka perspektywy (27.10.2026): koniec gryfu jest o pół gryfu bliżej kamery niż ciało.
    sprawdz("bez poprawki perspektywy — przypomnienie przed zapisem",
      (await s.textContent("#nazwa-pliku"))!.includes("włącz poprawkę perspektywy"));
    const sztangaPrzed = (await stanEkranu(s)).srodek.wyniki.sztanga;
    await s.click("#ustawienia-perspektywy summary");
    await s.check("#perspektywa-wlaczona");
    sprawdz("…włączona bez odległości — prośba o odległość, wyniki bez zmian",
      (await s.textContent("#opis-perspektywy"))!.startsWith("wpisz odległość kamery")
        && (await stanEkranu(s)).srodek.wyniki.sztanga.x === sztangaPrzed.x);
    // Czerwone piksele w promieniu 6 px wokół miejsca, gdzie po poprawce ma być środek gryfu.
    const wMiejscuKropki = () => s.evaluate((k: number) => {
      const a = (window as any).__analizaRuchu;
      const q = a.sesja().klatki[a.stan().biezaca].sztanga;
      const c = document.querySelector("#nakladka") as HTMLCanvasElement;
      const [x, y] = [(0.5 + (q.x - 0.5) * k) * c.width, (0.5 + (q.y - 0.5) * k) * c.height];
      const r = 6 * (window.devicePixelRatio || 1);
      const d = c.getContext("2d")!.getImageData(Math.round(x - r), Math.round(y - r), Math.round(2 * r), Math.round(2 * r)).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 200 && d[i]! > 225 && d[i + 1]! > 55 && d[i + 1]! < 105) n++;
      return n;
    }, (3.5 - 1.1) / 3.5);
    const czerwoneBez = await wMiejscuKropki();
    await s.fill("#odleglosc-kamery", "3.5");
    await s.waitForTimeout(200);
    const sztangaPo = (await stanEkranu(s)).srodek.wyniki.sztanga;
    // Środek gryfu bliżej środka kadru (640, 360) o (3,5 − 1,1) / 3,5.
    const k = (3.5 - 1.1) / 3.5;
    sprawdz("poprawka perspektywy: kamera 3,5 m, gryf 2,2 m — punkt sztangi w wynikach bliżej środka kadru o (D − L/2) / D",
      (await s.textContent("#opis-perspektywy")) === "kamera 3,5 m · gryf 2,2 m"
        && Math.abs((sztangaPo.x - 640) - (sztangaPrzed.x - 640) * k) < 3 && Math.abs((sztangaPo.y - 360) - (sztangaPrzed.y - 360) * k) < 3,
      `x ${sztangaPrzed.x.toFixed(1)} → ${sztangaPo.x.toFixed(1)} px, y ${sztangaPrzed.y.toFixed(1)} → ${sztangaPo.y.toFixed(1)} px`);
    const czerwonePo = await wMiejscuKropki();
    sprawdz("…na filmie kropka środka gryfu (tam, gdzie wynika ze wzoru), przypomnienie znika",
      // Przed poprawką obok przechodzi tylko droga sztangi — po niej dochodzi kropka.
      czerwonePo > czerwoneBez + 15 && !(await s.textContent("#nazwa-pliku"))!.includes("perspektywy"),
      `czerwone w miejscu kropki: ${czerwoneBez} → ${czerwonePo} px`);
    await zrzut(s, "ruch-sztanga-panel", "#panel-srodka");
    await zrzut(s, "ruch-sztanga-miary", "#panel-miar-srodka");
    await zrzut(s, "ruch-sztanga-obraz", "#scena");
    // High bar vs low bar: ten sam ruch, gryf w innym miejscu → inny środek układu.
    const ukladHigh = wynikiHigh.uklad.wzgledem as number;
    const cialoHigh = wynikiHigh.cialo.wzgledem as number;
    await s.fill("#kod-osoby", "P01");
    await s.selectOption("#warunek", "HB-bez-wskazowki");
    sprawdz("kod osoby i warunek → nazwa pliku „P01_HB-bez-wskazowki_<data>_analiza.json”",
      /P01_HB-bez-wskazowki_\d{4}-\d{2}-\d{2}_analiza\.json/.test((await s.textContent("#nazwa-pliku"))!),
      (await s.textContent("#nazwa-pliku"))!.trim());
    await s.fill("#kod-osoby", "Testowy");
    sprawdz("…kod wyglądający jak imię — ostrzeżenie „wpisz kod, nie imię”",
      (await s.textContent("#nazwa-pliku"))!.includes("wygląda jak imię"));
    await s.fill("#kod-osoby", "P01");
    sprawdz("wersja narzędzia na ekranie: „0.2.0+…”", /Wersja narzędzia: 0\.2\.0\+\w+/.test((await s.textContent("#wersja-narzedzia"))!),
      (await s.textContent("#wersja-narzedzia"))!.trim());
    const [pobranieMiar] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-csv-powtorzen")]);
    const csvMiar = join(robocze, pobranieMiar.suggestedFilename());
    await pobranieMiar.saveAs(csvMiar);
    const [naglowekMiar, ...wierszeCsv] = readFileSync(csvMiar, "utf-8").replace(/^﻿/, "").trim().split("\r\n");
    sprawdz("CSV powtórzeń: plik „…_powtorzenia.csv”, wiersz = powtórzenie × wynik × seria (surowa, wygładzona)",
      /^P01_HB-bez-wskazowki_.*_powtorzenia\.csv$/.test(pobranieMiar.suggestedFilename()) && wierszeCsv.length === 6
        && naglowekMiar!.startsWith("plik_filmu;powtorzenie;wynik;seria;") && naglowekMiar!.includes(";czas_w_srodstopiu_proc;")
        && wierszeCsv.every((w) => w.includes(";P01;HB-bez-wskazowki;deleva-m;")),
      `${pobranieMiar.suggestedFilename()}, ${wierszeCsv.length} wierszy`);
    const kolMiar = naglowekMiar!.split(";");
    const w0 = wierszeCsv[0]!.split(";");
    sprawdz("CSV powtórzeń niesie pozycję w dole: udo do poziomu, głębokość słowem, kąty w dole, opis",
      /^-?\d+(,\d)?$/.test(w0[kolMiar.indexOf("udo_do_poziomu_st")] ?? "")
        && /równoleg/.test(w0[kolMiar.indexOf("glebokosc")] ?? "")
        && /^\d+(,\d)?$/.test(w0[kolMiar.indexOf("kolano_dol_st")] ?? "")
        && /udo/.test(w0[kolMiar.indexOf("opis_dolu")] ?? ""),
      `udo ${w0[kolMiar.indexOf("udo_do_poziomu_st")]}° · ${w0[kolMiar.indexOf("glebokosc")]} · kolano ${w0[kolMiar.indexOf("kolano_dol_st")]}°`);
    const [pobranieJsonSztangi] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-json")]);
    const plikJsonSztangi = join(robocze, "sztanga-zapis.json");
    await pobranieJsonSztangi.saveAs(plikJsonSztangi);
    const zapisSztangi = JSON.parse(readFileSync(plikJsonSztangi, "utf-8"));
    sprawdz("JSON: wersja 2, punkt sztangi w każdej klatce, badanie, wersja narzędzia i parametry (z perspektywą)",
      zapisSztangi.wersja === 2 && zapisSztangi.klatki.every((k: any) => typeof k.sztanga?.x === "number")
        && zapisSztangi.srodekCiezkosci?.perspektywa?.odlegloscKameryM === 3.5
        && zapisSztangi.narzedzie?.parametry?.perspektywa?.dlugoscGryfuM === 2.2
        && zapisSztangi.badanie?.kodOsoby === "P01" && /^0\.2\.0\+/.test(zapisSztangi.narzedzie?.wersja)
        && zapisSztangi.narzedzie.parametry.odciecieHz === 6 && JSON.stringify(zapisSztangi.narzedzie.parametry.pasmoSrodstopia) === "[40,60]",
      `${zapisSztangi.narzedzie?.wersja} · ${JSON.stringify(zapisSztangi.narzedzie?.parametry?.pasmoSrodstopia)}`);
    await s.setInputFiles("#plik-analizy", plikLow);
    await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
    await s.waitForTimeout(300);
    sprawdz("…nowy plik — kod osoby i warunek wyczyszczone (nie przechodzą na następną osobę)",
      await s.inputValue("#kod-osoby") === "" && await s.inputValue("#warunek") === "");
    // Plik bez zapisanych ustawień środka ciężkości — te same wpisane jeszcze raz.
    await s.selectOption("#model-srodka", "deleva-m");
    await s.fill("#obciazenie-kg", "100");
    await s.fill("#masa-ciala", "80");
    await s.waitForTimeout(200);
    for (let i = 0; i < 19; i++) await s.click("#klatka-dalej");
    const wynikiLow = (await stanEkranu(s)).srodek?.wyniki ?? {};
    sprawdz("high bar i low bar — ten sam ruch, inny środek ciężkości układu (ciało bez zmian)",
      Math.abs(wynikiLow.uklad.wzgledem - ukladHigh) > 3 && Math.abs(wynikiLow.cialo.wzgledem - cialoHigh) < 1e-6,
      `układ: high ${ukladHigh.toFixed(1)}%, low ${wynikiLow.uklad.wzgledem.toFixed(1)}% · ciało ${cialoHigh.toFixed(1)}%`);
    for (const [nazwa, w, h] of [["telefon", 390, 844], ["ipad-pion", 820, 1180]] as const) {
      await s.setViewportSize({ width: w, height: h });
      await s.waitForTimeout(300);
      sprawdz(`${nazwa}: sztanga, trzy wyniki i tabela miar bez przewijania w bok`,
        await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await zrzut(s, `ruch-sztanga-${nazwa}`, "#panel-srodka");
      await zrzut(s, `ruch-sztanga-miary-${nazwa}`, "#panel-miar-srodka");
    }
    await s.setViewportSize({ width: 1366, height: 900 });

    // ── sztanga na filmie: zaznaczenie przed analizą, śledzenie, poprawka ──
    console.log("\n  Sztanga — zaznaczenie i śledzenie na filmie");
    const filmSztangi = join(robocze, "sztanga.webm");
    if (!filmZeSztanga(filmSztangi)) console.log("  — pominięte (brak ffmpeg)");
    else {
      const bladToru = (ses: any) => {
        let naj = 0;
        for (const k of ses.klatki) {
          if (!k.sztanga) return Infinity;
          const o = torSztangi(k.t / 1000);
          naj = Math.max(naj, Math.hypot(k.sztanga.x * SZTANGA_FILM.szerokosc - o.x, k.sztanga.y * SZTANGA_FILM.wysokosc - o.y));
        }
        return naj;
      };
      await s.goto(`${adres}/ruch/`);
      await s.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).options.length > 0);
      await s.selectOption("#model", "lite");
      await s.check("#ze-sztanga");
      await s.setInputFiles("#plik-wideo", filmSztangi);
      await s.waitForSelector("#panel-zaznaczania:not(.ukryty)", { timeout: 15_000 });
      await s.waitForTimeout(300);
      sprawdz("„Przysiad ze sztangą”: po wgraniu filmu najpierw klatka 1 do zaznaczenia gryfu, „Analizuj” nieaktywne",
        await s.locator("#panel-postepu.ukryty").count() === 1 && await s.locator("#analizuj-ze-sztanga:disabled").count() === 1);
      for (const [nazwa, w, h] of [["telefon", 390, 844], ["ipad-pion", 820, 1180]] as const) {
        await s.setViewportSize({ width: w, height: h });
        await s.waitForTimeout(300);
        sprawdz(`${nazwa}: zaznaczanie gryfu bez przewijania w bok`,
          await s.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        await zrzut(s, `ruch-sztanga-zaznaczanie-${nazwa}`);
      }
      await s.setViewportSize({ width: 1366, height: 900 });
      await s.waitForTimeout(300);
      // Dotknięcie 3 px obok środka znacznika — w trybie wzoru obrazu punkt zostaje tam, gdzie palec.
      const start = torSztangi(0);
      const ramkaStartu = await s.locator("#klatka-startowa").boundingBox();
      const naEkranie = (q: { x: number; y: number }) => ({
        x: ramkaStartu.x + (q.x / SZTANGA_FILM.szerokosc) * ramkaStartu.width,
        y: ramkaStartu.y + (q.y / SZTANGA_FILM.wysokosc) * ramkaStartu.height,
      });
      const cel = naEkranie(start);
      await s.mouse.move(cel.x + 30, cel.y + 30);
      await s.mouse.down();
      await s.mouse.move(cel.x, cel.y, { steps: 5 });
      const lupa = await s.evaluate(() => {
        const c = document.querySelector("#klatka-startowa") as HTMLCanvasElement;
        // Lupa w rogu: biała obwódka koła o promieniu ~70 px (× gęstość pikseli).
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let biale = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i]! > 250 && d[i + 1]! > 250 && d[i + 2]! > 250) biale++;
        return biale;
      });
      await s.mouse.up();
      await s.waitForTimeout(200);
      const zazn = (await stanEkranu(s)).sztanga.zaznaczanie;
      sprawdz("dotknięcie i przeciągnięcie stawia punkt, przy przeciąganiu widać lupę",
        Math.hypot(zazn.x * SZTANGA_FILM.szerokosc - start.x, zazn.y * SZTANGA_FILM.wysokosc - start.y) < 2.5 && lupa > 300
          && await s.locator("#analizuj-ze-sztanga:enabled").count() === 1,
        `punkt ${(zazn.x * SZTANGA_FILM.szerokosc).toFixed(1)}, ${(zazn.y * SZTANGA_FILM.wysokosc).toFixed(1)} (znacznik ${start.x}, ${start.y}) · lupa ${lupa} px`);
      await zrzut(s, "ruch-sztanga-zaznaczanie", "#panel-zaznaczania");
      await s.click("#analizuj-ze-sztanga");
      const zablokowane = await s.waitForSelector("#cwiczenie:disabled", { timeout: 5_000 }).then(() => true, () => false);
      const poAnalizie = await czekajNaAnalize(s, 180_000);
      sprawdz("w trakcie liczenia nie da się zmienić ćwiczenia, po nim — już tak", zablokowane && await s.isEnabled("#cwiczenie"));
      let ses = await sesjaEkranu(s);
      const blad1 = bladToru(ses);
      sprawdz("analiza ze sztangą: punkt w każdej klatce, śledzony z błędem ≤ 2 px (wzór obrazu)",
        poAnalizie && ses.klatki.length > 100 && blad1 <= 2 && ses.klatki[0].sztanga.zrodlo === "korekta"
          && ses.klatki.slice(1).every((k: any) => k.sztanga.zrodlo === "sledzenie" && k.sztanga.pewnosc >= 0.6),
        `${ses.klatki.length} klatek, największy błąd ${blad1.toFixed(2)} px, tryb ${ses.sztanga?.tryb}`);
      sprawdz("…pasek „Sztanga: pewna w N z N klatek”, bez „?”",
        (await s.textContent("#opis-sztangi")) === `Sztanga: pewna w ${ses.klatki.length} z ${ses.klatki.length} klatek`,
        (await s.textContent("#opis-sztangi")) ?? "");
      // Poprawka na klatce 61: śledzenie „uciekło” o 20 px w bok od tej klatki (jak przy zasłoniętym
      // gryfie) — przeciągnięcie pierścienia z powrotem na znacznik robi z niej punkt kontrolny,
      // a śledzenie liczy się od niej do końca i wraca na tor.
      for (let i = 0; i < 60; i++) await s.keyboard.press("ArrowRight");
      await s.evaluate((dx: number) => {
        const ses = (window as any).__analizaRuchu.sesja();
        ses.klatki.forEach((k: any, i: number) => { if (i >= 60) k.sztanga.x += dx; });
      }, 20 / SZTANGA_FILM.szerokosc);
      await s.keyboard.press("ArrowLeft");
      await s.keyboard.press("ArrowRight");
      await s.waitForTimeout(300);
      const przedPoprawka = (await sesjaEkranu(s)).klatki.map((k: any) => k.sztanga);
      sprawdz("kontrola: od klatki 61 punkt 20 px obok znacznika", bladToru(await sesjaEkranu(s)) > 19);
      await s.click("#zaznacz-sztange");
      sprawdz("„Popraw sztangę” włącza poprawianie (przycisk „Gotowe”, instrukcja)",
        (await s.textContent("#zaznacz-sztange")) === "Gotowe" && await s.locator("#instrukcja-sztangi:not(.ukryty)").count() === 1);
      const k60 = (await sesjaEkranu(s)).klatki[60].sztanga;
      const scena = await s.locator("#nakladka").boundingBox();
      const doEkranu = (x: number, y: number) => ({ x: scena.x + x * scena.width, y: scena.y + y * scena.height });
      const z = doEkranu(k60.x, k60.y);
      const prawda = torSztangi((await sesjaEkranu(s)).klatki[60].t / 1000);
      const naZnaczniku = doEkranu(prawda.x / SZTANGA_FILM.szerokosc, prawda.y / SZTANGA_FILM.wysokosc);
      await s.mouse.move(z.x, z.y);
      await s.mouse.down();
      await s.mouse.move(naZnaczniku.x, naZnaczniku.y, { steps: 4 });
      await s.mouse.up();
      await s.waitForFunction(() => !(window as any).__analizaRuchu.stan().sztanga.sledzenie, null, { timeout: 60_000 });
      await s.waitForTimeout(300);
      ses = await sesjaEkranu(s);
      const bledyPo = ses.klatki.map((k: any) => {
        const o = torSztangi(k.t / 1000);
        return Math.hypot(k.sztanga.x * SZTANGA_FILM.szerokosc - o.x, k.sztanga.y * SZTANGA_FILM.wysokosc - o.y);
      });
      sprawdz("poprawka: klatka 61 punktem kontrolnym, śledzenie od niej do końca wraca na znacznik (≤ 2 px)",
        ses.klatki[60].sztanga.zrodlo === "korekta" && ses.klatki.slice(61).every((k: any) => k.sztanga?.zrodlo === "sledzenie")
          && Math.max(...bledyPo.slice(60)) <= 2,
        `największy błąd od klatki 61: ${Math.max(...bledyPo.slice(60)).toFixed(2)} px, stan: klatka ${(await stanEkranu(s)).biezaca + 1}`);
      sprawdz("…klatki przed poprawką bez zmian",
        ses.klatki.slice(0, 60).every((k: any, i: number) => k.sztanga.x === przedPoprawka[i].x && k.sztanga.y === przedPoprawka[i].y));
      sprawdz("…„cofnij poprawkę w tej klatce” widoczne", await s.locator("#cofnij-korekte:not(.ukryty)").count() === 1);
      await s.click("#cofnij-korekte");
      await s.waitForFunction(() => !(window as any).__analizaRuchu.stan().sztanga.sledzenie, null, { timeout: 60_000 });
      await s.waitForTimeout(300);
      ses = await sesjaEkranu(s);
      const blad2 = bladToru(ses);
      sprawdz("cofnięcie poprawki — klatka znów ze śledzenia, tor wraca na znacznik (≤ 2 px)",
        ses.klatki[60].sztanga.zrodlo === "sledzenie" && blad2 <= 2, `największy błąd ${blad2.toFixed(2)} px`);
      await s.click("#zaznacz-sztange");
      // Naklejka: zmiana sposobu śledzenia liczy całe nagranie od nowa — punkt na środku naklejki.
      await s.click("#ustawienia-sledzenia summary");
      await s.selectOption("#tryb-sledzenia-analizy", "naklejka");
      await s.waitForTimeout(500);
      await s.waitForFunction(() => !(window as any).__analizaRuchu.stan().sztanga.sledzenie, null, { timeout: 60_000 });
      await s.waitForTimeout(300);
      ses = await sesjaEkranu(s);
      const blad3 = bladToru(ses);
      // Kolor w filmie jest zapisany w połowie rozdzielczości (4:2:0) — brzeg naklejki rozmyty o piksel.
      sprawdz("naklejka (kolor): całe nagranie od nowa, błąd ≤ 2 px",
        ses.sztanga.tryb === "naklejka" && blad3 <= 2 && ses.klatki.every((k: any) => k.sztanga),
        `największy błąd ${blad3.toFixed(2)} px`);
      const czerwone = (await pikseleSztangi(s)).sztanga;
      sprawdz("na filmie czerwony pierścień sztangi i jej droga", czerwone > 40, `${czerwone} px`);
      await zrzut(s, "ruch-sztanga-film", "#scena");
      const [pobranie] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-json")]);
      const plikFilmu = join(robocze, "sztanga-film.json");
      await pobranie.saveAs(plikFilmu);
      // Bez filmu: sztanga i wyliczenia z samego pliku.
      await s.goto(`${adres}/ruch/`);
      await s.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).options.length > 0);
      await s.setInputFiles("#plik-analizy", plikFilmu);
      await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 });
      await s.waitForTimeout(300);
      for (let i = 0; i < 30; i++) await s.click("#klatka-dalej");
      const bezFilmu = await stanEkranu(s);
      sprawdz("analiza z pliku, bez filmu: punkt sztangi i jej droga na obrazie, pasek śledzenia",
        !bezFilmu.maWideo && bezFilmu.sztanga.punkt?.zrodlo === "sledzenie" && (await pikseleSztangi(s)).sztanga > 40
          && (await s.textContent("#opis-sztangi"))!.startsWith("Sztanga: pewna w"),
        `${(await pikseleSztangi(s)).sztanga} px · ${await s.textContent("#opis-sztangi")}`);
    }
    await s.uncheck("#ze-sztanga").catch(() => null);
    await s.evaluate(() => localStorage.removeItem("craftmyplan-ruch-ze-sztanga"));

    // ── początek filmu (23.10.2026) ───────────────────────────────
    // Trener: „aplikacja ucina mi początek filmu, gdzie osoba stoi prosto przed
    // przysiadem — potrzebuję filmów od samego początku, tak jak je prześlę”.
    // Film z licznikiem klatek (ffmpeg): pierwsza klatka analizy ma być
    // pierwszą klatką filmu, bez względu na to, jak szybko ruszy odtwarzanie.
    console.log("\n  Początek filmu");
    const licznik = join(robocze, "licznik.webm");
    let maFfmpeg = true;
    try {
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=duration=4:size=640x360:rate=30",
        "-c:v", "libvpx", "-b:v", "800k", "-g", "60", licznik]);
    } catch { maFfmpeg = false; }
    if (!maFfmpeg) console.log("  — pominięty (brak ffmpeg)");
    for (const [opis, gestosc, obciazenie] of maFfmpeg ? [
      ["każda klatka", "0", "nie"], ["każda klatka, obciążony procesor", "0", "stale"],
      ["każda klatka, wolny start odtwarzania (jak Safari)", "0", "start"], ["najwyżej 15 kl./s", "15", "nie"],
      ["najwyżej 15 kl./s, wolny start odtwarzania", "15", "start"],
    ] as const : []) {
      await s.goto(`${adres}/ruch/`);
      await s.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).options.length > 0);
      await s.selectOption("#gestosc", gestosc);
      if (obciazenie === "stale") {
        await s.evaluate(() => {
          (window as any).__obciazenie = setInterval(() => {
            const t = performance.now();
            while (performance.now() - t < 30) { /* zajęty */ }
          }, 40);
        });
      }
      if (obciazenie === "start") {
        // Film rusza, a przeglądarka przez 1,2 s nie zgłasza klatek (start
        // analizy: drugie play() — pierwsze mierzy odstęp klatek).
        await s.evaluate(() => {
          const play = HTMLMediaElement.prototype.play;
          let ile = 0;
          HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
            const wynik = play.call(this);
            if (++ile === 2) { const t = performance.now(); while (performance.now() - t < 1200) { /* zajęty */ } }
            return wynik;
          };
        });
      }
      await s.setInputFiles("#plik-wideo", licznik);
      const ok = await czekajNaAnalize(s, 120_000);
      if (obciazenie === "stale") await s.evaluate(() => clearInterval((window as any).__obciazenie));
      const ses = ok ? await sesjaEkranu(s) : null;
      const pierwsza = ses?.klatki[0]?.t ?? NaN;
      const oczekiwane = gestosc === "0" ? 120 : 60;
      const czasy = (ses?.klatki ?? []).map((k: any) => k.t);
      const najwiekszaPrzerwa = Math.max(...czasy.slice(1).map((t: number, i: number) => t - czasy[i]!));
      sprawdz(`${opis}: analiza od pierwszej klatki filmu, bez dziury na początku`,
        // Przerwa do 1,5 kroku jest dopuszczalna z założenia (dłuższą analiza uzupełnia).
        ok && pierwsza < 1 && Math.abs(czasy.length - oczekiwane) <= 2 && najwiekszaPrzerwa <= (gestosc === "0" ? 50.5 : 100.5),
        `pierwsza klatka ${pierwsza} ms, ${czasy.length} klatek (film: ${oczekiwane}), największa przerwa ${najwiekszaPrzerwa.toFixed(1)} ms`);
      const film = ok ? await s.evaluate(() => (document.querySelector("#wideo") as HTMLVideoElement).currentTime) : NaN;
      sprawdz(`${opis}: po analizie film stoi na początku`, film < 0.05, `${film} s`);
    }

    // ── przysiad z przodu ─────────────────────────────────────────
    if (!PRZOD) console.log("\n  Przysiad z przodu — pominięty (brak WIDEO_PRZYSIAD_PRZOD)");
    else {
      console.log("\n  Przysiad z przodu");
      const start = Date.now();
      await s.setInputFiles("#plik-wideo", PRZOD);
      const gotowe = await czekajNaAnalize(s);
      const sesja = await sesjaEkranu(s);
      sprawdz("analiza kończy się i pokazuje wyniki", gotowe && !!sesja,
        `${((Date.now() - start) / 1000).toFixed(1)} s, ${sesja?.analiza?.delegat ?? "?"}`);
      if (sesja) {
        const z = sesja.klatki.filter((k: any) => k.p);
        // Każda klatka filmu dokładnie raz: równe odstępy (film ma stałe tempo), żadnej luki.
        const odstepy = sesja.klatki.slice(1).map((k: any, i: number) => k.t - sesja.klatki[i].t).sort((a: number, b: number) => a - b);
        const mediana = odstepy[Math.floor(odstepy.length / 2)];
        const oczekiwane = Math.round(sesja.wideo.czasTrwania / mediana);
        sprawdz("każda klatka filmu dokładnie raz (odtwarzanie z pauzą, bez przewijania)",
          sesja.analiza.tryb === "odtwarzanie" && Math.abs(sesja.klatki.length - oczekiwane) <= 2
            && odstepy[0] > mediana * 0.9 && odstepy[odstepy.length - 1] < mediana * 1.1,
          `${sesja.klatki.length} klatek co ${mediana.toFixed(1)} ms, film ${sesja.wideo.czasTrwania} ms, ${sesja.analiza.tryb}`
            + `, uzupełnione ${sesja.analiza.uzupelnioneKlatki ?? 0}`);
        sprawdz("sylwetka wykryta w ≥ 90% klatek", z.length / sesja.klatki.length >= 0.9, `${z.length}/${sesja.klatki.length}`);
        sprawdz("każda klatka z sylwetką ma 33 punkty obrazu i 33 punkty 3D, z widocznością",
          z.every((k: any) => k.p.length === 33 && k.w?.length === 33 && k.p.every((q: number[]) => q.length === 5)));
        // W modelu 3D oś Y w dół (jak w obrazie) — na tym opiera się pochylenie tułowia w 3D.
        const yBarkow = z.reduce((a: number, k: any) => a + k.w[11][1] + k.w[12][1], 0);
        const yBioder = z.reduce((a: number, k: any) => a + k.w[23][1] + k.w[24][1], 0);
        sprawdz("model 3D: barki nad biodrami przy osi Y w dół", yBarkow < yBioder);
      }
      const st = await stanEkranu(s);
      sprawdz(`powtórzenia: ${POWTORZEN_PRZOD}, jak na filmie`, st.powtorzenia === POWTORZEN_PRZOD, `${st.powtorzenia}`);
      const wiersze = await s.locator("#tabela-powtorzen tr.wiersz-dol").count();
      sprawdz("tabela powtórzeń ma wiersze na każde", wiersze === st.powtorzenia);
      // Z przodu: zgięcia grzbietowego stopy nie widać (było −19°), a rozstaw kolan do stóp — tak.
      sprawdz("rozpoznane ujęcie z przodu", (await s.textContent("#info-analizy"))!.includes("ujęcie z przodu"));
      const naglowki = await s.$$eval("#tabela-powtorzen tr:first-child th", (th) => th.map((c) => c.textContent));
      const wDole = await s.$$eval("#tabela-powtorzen tr.wiersz-dol", (tr) => tr.map((w) => [...w.children].map((c) => c.textContent)));
      const iStopa = naglowki.indexOf("zgięcie grzbietowe stawu skokowego");
      const iKolana = naglowki.indexOf("rozstaw kolan do stóp");
      sprawdz("z przodu: zgięcie grzbietowe „—”, rozstaw kolan do stóp z liczbą",
        wDole.every((w) => w[iStopa] === "—" && /\d/.test(w[iKolana] ?? "")),
        wDole.map((w) => `${w[iStopa]} / ${w[iKolana]}`).join(", "));

      // Dół pierwszego powtórzenia — kliknięcie w wiersz.
      await s.locator("#tabela-powtorzen tr.klikalny").first().click();
      await s.waitForTimeout(300);
      const dol = await stanEkranu(s);
      const katy = await s.evaluate(() => {
        const a = (window as any).__analizaRuchu;
        return import("/ruch/geometria.js").then((g) => {
          const ses = a.sesja();
          const wym = { szerokosc: ses.wideo.szerokosc, wysokosc: ses.wideo.wysokosc };
          return {
            dol: g.katyKlatki(ses.klatki[a.stan().biezaca], wym),
            dol3d: g.katyKlatki(ses.klatki[a.stan().biezaca], wym, { uklad: "3d" }),
            start: g.katyKlatki(ses.klatki.find((k: any) => k.p), wym),
          };
        });
      });
      sprawdz("na starcie stoi: zgięcie kolan < 25°", katy.start.kolano_l.wartosc < 25 && katy.start.kolano_p.wartosc < 25,
        `L ${katy.start.kolano_l.wartosc.toFixed(0)}°, P ${katy.start.kolano_p.wartosc.toFixed(0)}°`);
      sprawdz("w dole przysiadu kolana mocno zgięte (3D > 70°)",
        katy.dol3d.kolano_l.wartosc > 70 && katy.dol3d.kolano_p.wartosc > 70,
        `3D: L ${katy.dol3d.kolano_l.wartosc.toFixed(0)}°, P ${katy.dol3d.kolano_p.wartosc.toFixed(0)}° · `
        + `2D: L ${katy.dol.kolano_l.wartosc.toFixed(0)}°, P ${katy.dol.kolano_p.wartosc.toFixed(0)}°`);
      const czasFilmu = await s.evaluate(() => (document.querySelector("#wideo") as HTMLVideoElement).currentTime);
      const klatki = (await sesjaEkranu(s)).klatki;
      const tKlatki = klatki[dol.biezaca].t / 1000;
      const tNastepnej = (klatki[dol.biezaca + 1]?.t ?? Infinity) / 1000;
      sprawdz("film stoi na tej samej klatce co nakładka", czasFilmu >= tKlatki && czasFilmu < tNastepnej,
        `film ${czasFilmu.toFixed(3)} s, klatka ${tKlatki.toFixed(3)}–${tNastepnej.toFixed(3)} s`);
      await zrzut(s, "ruch-przod-dol");
      await zrzut(s, "ruch-przod-scena", "#scena");

      // ── zatrzymana klatka: punkty ─────────────────────────────────
      console.log("\n  Zatrzymana klatka");
      sprawdz("tabela punktów: 13 głównych", await s.locator("#tabela-punktow tr.klikalny").count() === 13);
      await s.check("#wszystkie-punkty");
      sprawdz("„wszystkie 33 punkty” — 34 wiersze (z głową)", await s.locator("#tabela-punktow tr.klikalny").count() === 34);
      await s.uncheck("#wszystkie-punkty");
      sprawdz("tabela kątów: kolano, biodro, staw skokowy, łokieć, ramię, tułów, głowa, barki, biodra",
        await s.locator("#tabela-katow tr").count() === 11);

      const przed = (await stanEkranu(s)).biezaca;
      await s.click("#klatka-dalej");
      await s.waitForTimeout(150);
      await s.keyboard.press("ArrowRight");
      await s.waitForTimeout(150);
      sprawdz("klatka dalej: przycisk i strzałka", (await stanEkranu(s)).biezaca === przed + 2);
      await s.keyboard.press("ArrowLeft");
      await s.keyboard.press("ArrowLeft");
      await s.waitForTimeout(300);
      sprawdz("strzałka w lewo wraca", (await stanEkranu(s)).biezaca === przed);

      // Wybór punktu dotknięciem: lewe biodro.
      const biodro = await punktNaEkranie(s, 23);
      await s.mouse.click(biodro.x, biodro.y);
      sprawdz("kliknięcie w biodro wybiera biodro L", (await stanEkranu(s)).wybrany === "left_hip", (await stanEkranu(s)).wybrany ?? "nic");
      sprawdz("wiersz punktu podświetlony", await s.locator('#tabela-punktow tr.wybrany[data-punkt="left_hip"]').count() === 1);

      // Sugerowana pozycja: 40 px w bok i w dół.
      await s.click("#zaznacz-sugestie");
      const biodroPo = await punktNaEkranie(s, 23);
      await s.mouse.click(biodroPo.x - 40, biodroPo.y + 30);
      const sugestie = (await sesjaEkranu(s)).sugestie;
      sprawdz("sugerowana pozycja zapisana przy biodrze L na tej klatce",
        sugestie.length === 1 && sugestie[0].punkt === "left_hip" && sugestie[0].klatka === przed, JSON.stringify(sugestie[0] ?? null));
      const skutek = await s.textContent("#sugestie-klatki");
      sprawdz("panel pokazuje, jak sugestia zmienia kąty", (skutek ?? "").includes("→") && (skutek ?? "").includes("Zgięcie"),
        (skutek ?? "").replace(/\s+/g, " ").slice(0, 160));
      // Przeciągnięcie poprawia tę samą sugestię, nie dokłada drugiej.
      await s.mouse.move(biodroPo.x - 40, biodroPo.y + 30);
      await s.mouse.down();
      await s.mouse.move(biodroPo.x - 60, biodroPo.y + 40, { steps: 4 });
      await s.mouse.up();
      const poPrzeciagnieciu = (await sesjaEkranu(s)).sugestie;
      sprawdz("przeciągnięcie przesuwa sugestię, nie dokłada drugiej", poPrzeciagnieciu.length === 1
        && poPrzeciagnieciu[0].x < sugestie[0].x);
      await s.fill("#sugestie-klatki input", "biodra dalej w tył");
      await s.click("#zaznacz-sugestie");
      await zrzut(s, "ruch-przod-sugestia");

      // ── wykres i 3D ──────────────────────────────────────────────
      console.log("\n  Wykres, 3D, strona");
      sprawdz("wykres: cztery linie (kolano, biodro, staw skokowy, tułów)", await s.locator("#wykres path.wykres-linia").count() === 4);
      await s.locator("#wykres svg").scrollIntoViewIfNeeded();
      const ramka = await s.locator("#wykres svg").boundingBox();
      await s.mouse.click(ramka.x + ramka.width * 0.5, ramka.y + ramka.height * 0.5);
      const poWykresie = (await stanEkranu(s)).biezaca;
      const n = (await sesjaEkranu(s)).klatki.length;
      sprawdz("kliknięcie w wykres przewija do tej chwili", poWykresie > n * 0.3 && poWykresie < n * 0.7, `${poWykresie}/${n}`);
      await s.selectOption("#uklad", "3d");
      sprawdz("3D: miary względem obrazu znikają (głowa przed barkami „—”)",
        (await s.textContent("#tabela-katow"))!.includes("—"));
      await s.selectOption("#uklad", "2d");
      await s.selectOption("#strona", "P");
      sprawdz("strona prawa: wykres i powtórzenia po prawej", (await stanEkranu(s)).strona === "P");
      await s.selectOption("#strona", "auto");

      // ── odtwarzanie ───────────────────────────────────────────────
      await s.click("#klatka-wstecz");
      const przedOdtworzeniem = (await stanEkranu(s)).biezaca;
      await s.selectOption("#tempo", "1");
      await s.click("#odtworz");
      await s.waitForTimeout(1200);
      await s.click("#odtworz");
      const poOdtworzeniu = (await stanEkranu(s)).biezaca;
      sprawdz("odtwarzanie: nakładka idzie za filmem", poOdtworzeniu > przedOdtworzeniem + 10, `${przedOdtworzeniem} → ${poOdtworzeniu}`);

      // ── zapis ─────────────────────────────────────────────────────
      console.log("\n  Zapis i wczytanie");
      const [pobranieJson] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-json")]);
      const plikJson = join(robocze, pobranieJson.suggestedFilename());
      await pobranieJson.saveAs(plikJson);
      const zapisana = zJSON(readFileSync(plikJson, "utf-8"));
      sprawdz("JSON: nasz format, wszystkie klatki, 33 punkty, sugestia z notatką",
        zapisana.klatki.length === n && zapisana.landmarki.length === 33
          && zapisana.sugestie[0]?.notatka === "biodra dalej w tył",
        pobranieJson.suggestedFilename());
      const [pobranieCsv] = await Promise.all([s.waitForEvent("download"), s.click("#pobierz-csv")]);
      const plikCsv = join(robocze, "a.csv");
      await pobranieCsv.saveAs(plikCsv);
      const csv = readFileSync(plikCsv, "utf-8");
      sprawdz("CSV: BOM dla Excela, nagłówek i wiersz na klatkę",
        csv.startsWith("﻿klatka;t_ms;glowa_x_px") && csv.trim().split("\r\n").length === n + 1);

      // Wczytanie zapisu bez filmu, potem dołączenie filmu.
      await s.reload();
      sprawdz("przycisk zapisanej analizy opisany słowami, z wyjaśnieniem pliku .json",
        (await s.textContent('label[for="plik-analizy"]')) === "Otwórz zapisaną analizę"
          && (await s.textContent("#panel-zrodla"))!.includes("plik .json, który pobierasz po analizie"));
      await s.setInputFiles("#plik-analizy", plikJson);
      await s.waitForSelector("#widok-analizy:not(.ukryty)", { timeout: 10_000 }).catch(() => null);
      const bezFilmu = await stanEkranu(s);
      sprawdz("wczytana analiza bez filmu: sam szkielet, te same powtórzenia",
        !bezFilmu.maWideo && bezFilmu.powtorzenia === st.powtorzenia
          && await s.locator("#bez-filmu:not(.ukryty)").count() === 1);
      await s.click("#klatka-dalej");
      sprawdz("bez filmu klatki też się przewijają", (await stanEkranu(s)).biezaca === 1);
      sprawdz("sugestia z pliku jest na liście", (await s.textContent("#wszystkie-sugestie"))!.includes("biodro L"));
      await s.setInputFiles("#plik-dolacz", PRZOD);
      await s.waitForTimeout(1500);
      sprawdz("dołączony film wraca pod szkielet bez ponownej analizy", (await stanEkranu(s)).maWideo
        && (await sesjaEkranu(s)).klatki.length === n);

      // ── ekrany: telefon i iPad ───────────────────────────────────
      console.log("\n  Ekrany");
      for (const [nazwa, w, h] of [["telefon", 390, 844], ["ipad-pion", 820, 1180], ["ipad-poziom", 1180, 820]] as const) {
        await s.setViewportSize({ width: w, height: h });
        await s.waitForTimeout(400);
        const przewijanieWbok = await s.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        const scena = await s.locator("#scena").boundingBox();
        sprawdz(`${nazwa}: bez przewijania w bok, film mieści się na ekranie`, !przewijanieWbok && scena.width <= w,
          `scena ${Math.round(scena.width)}×${Math.round(scena.height)}`);
        await zrzut(s, `ruch-${nazwa}`);
      }
      await s.setViewportSize({ width: 1366, height: 900 });
    }

    // ── przysiad z boku ───────────────────────────────────────────
    if (!BOK) console.log("\n  Przysiad z boku — pominięty (brak WIDEO_PRZYSIAD_BOK)");
    else {
      console.log("\n  Przysiad z boku");
      await s.goto(`${adres}/ruch/`);
      // Obciążony procesor: co 40 ms 30 ms zajętego wątku. Wtedy przeglądarka
      // gubi klatki przy odtwarzaniu — a analiza ma je odzyskać (07.10.2026).
      await s.evaluate(() => {
        (window as any).__obciazenie = setInterval(() => {
          const t = performance.now();
          while (performance.now() - t < 30) { /* zajęty */ }
        }, 40);
      });
      // Trener, 09.10.2026: film wybrany przyciskiem zapisanej analizy był
      // wyszarzony. Teraz każdy z dwóch przycisków przyjmuje film i JSON.
      await s.setInputFiles("#plik-analizy", BOK);
      sprawdz("analiza filmu z boku (wybranego przyciskiem zapisanej analizy, przy obciążonym procesorze)",
        await czekajNaAnalize(s));
      await s.evaluate(() => clearInterval((window as any).__obciazenie));
      const sesja = await sesjaEkranu(s);
      const odstepy = sesja.klatki.slice(1).map((k: any, i: number) => k.t - sesja.klatki[i].t).sort((a: number, b: number) => a - b);
      const mediana = odstepy[Math.floor(odstepy.length / 2)];
      sprawdz("zgubione przy odtwarzaniu klatki odzyskane — każda klatka filmu jest",
        Math.abs(sesja.klatki.length - Math.round(sesja.wideo.czasTrwania / mediana)) <= 2
          && odstepy[odstepy.length - 1] < mediana * 1.5,
        `${sesja.klatki.length} klatek, uzupełnione ${sesja.analiza.uzupelnioneKlatki ?? 0}, `
          + `największa przerwa ${odstepy[odstepy.length - 1].toFixed(1)} ms`);
      const z = sesja.klatki.filter((k: any) => k.p).length;
      sprawdz("sylwetka w ≥ 90% klatek", z / sesja.klatki.length >= 0.9, `${z}/${sesja.klatki.length}`);
      const st = await stanEkranu(s);
      const wyniki = await s.evaluate(() => {
        const a = (window as any).__analizaRuchu;
        return Promise.all([import("/ruch/przebieg.js"), import("/ruch/profile.js")]).then(([p, pr]) => {
          const ses = a.sesja();
          const katy = p.katySesji(ses);
          const s = a.stan().strona.toLowerCase();
          const kol = p.seria(katy, `kolano_${s}`).filter((v: any) => v !== null);
          const bio = p.seria(katy, `biodro_${s}`).filter((v: any) => v !== null);
          const tul = p.seria(katy, "tulow").filter((v: any) => v !== null);
          return { kolMin: Math.min(...kol), kolMax: Math.max(...kol), bioMax: Math.max(...bio), tulMax: Math.max(...tul) };
        });
      });
      // Ten film zaczyna się już w lekkim ugięciu i urywa przy wstawaniu —
      // pilnujemy zakresu ruchu, nie samego stania.
      sprawdz("z boku: zakres zgięcia kolana ≥ 70°, w dole > 110°", wyniki.kolMax - wyniki.kolMin >= 70 && wyniki.kolMax > 110,
        `kolano ${wyniki.kolMin.toFixed(0)}–${wyniki.kolMax.toFixed(0)}°, biodro do ${wyniki.bioMax.toFixed(0)}°, tułów do ${wyniki.tulMax.toFixed(0)}°, strona ${st.strona}`);
      sprawdz("z boku: jedno powtórzenie", st.powtorzenia === 1, `${st.powtorzenia}`);
      await s.locator("#tabela-powtorzen tr.klikalny").first().click().catch(() => null);
      await s.waitForTimeout(300);
      await zrzut(s, "ruch-bok-dol");
      await zrzut(s, "ruch-bok-scena", "#scena");
    }

    // ── analiza biegu (05.12.2026) ────────────────────────────────
    // Trener: narzędzie do analizy biegu na bieżni — overstriding,
    // podskakiwanie bioder / głowy / środka ciężkości, lewa i prawa noga.
    console.log("\n  Analiza biegu");
    const plikBiegu = join(robocze, "sztuczny-bieg.json");
    writeFileSync(plikBiegu, doJSON(sztucznyBieg({ wiecejPrawaPx: 6 })));
    await s.goto(adres);
    sprawdz("w konsoli jest przycisk „Analiza biegu”", await s.locator('a[href="/ruch/?tryb=bieg"]').count() === 1);
    await s.goto(`${adres}/ruch/?tryb=bieg`);
    await s.waitForSelector("#plik-analizy", { state: "attached" });
    sprawdz("tryb biegu: tytuł, ćwiczenie „Bieg”, pola wzrost i prędkość, bez sztangi",
      await s.textContent("h1") === "Analiza biegu" && await s.inputValue("#cwiczenie") === "bieg"
        && await s.locator("#ustawienia-biegu").isVisible() && !(await s.locator(".przelacznik-sztangi").isVisible()));
    sprawdz("…jest zwolnione tempo 0,1×", await s.locator('#tempo option[value="0.1"]').count() === 1);
    await s.fill("#wzrost-biegacza", "180");
    await s.fill("#predkosc-biezni", "10");
    await s.setInputFiles("#plik-analizy", plikBiegu);
    await s.waitForSelector("#panel-biegu:not(.ukryty)", { timeout: 10_000 });
    const bieg = (await stanEkranu(s)).bieg;
    sprawdz("kadencja ≈ 170 kroków/min, kroki L i P na zmianę", Math.abs(bieg.kadencja - 170) <= 3
      && bieg.kroki.every((k: any, i: number) => i === 0 || k.strona !== bieg.kroki[i - 1].strona), `${bieg.kadencja}, ${bieg.kroki.length} kroków`);
    sprawdz("pięta przed linią bioder w cm i podskakiwanie bioder z normą", bieg.jednostka === "cm"
      && bieg.strony.L.pietaPrzedBiodrami > 10 && (await s.locator("#wyniki-biegu .ocena-normy").count()) >= 2,
      `L ${bieg.strony.L.pietaPrzedBiodrami} cm, biodra ${bieg.oscylacjaBioder} cm`);
    sprawdz("prawa noga opada bardziej — różnica lewa–prawa podświetlona",
      bieg.strony.P.opadanieBioder > bieg.strony.L.opadanieBioder
        && (await s.locator("#strony-biegu td.wartosc-poza, #strony-biegu td.wartosc-uwaga").count()) > 0);
    await s.click("#opis-krokow-biegu");
    await s.locator(".wiersz-kroku").nth(3).click();
    await s.waitForTimeout(300);
    sprawdz("klik w krok przenosi do pierwszego kontaktu", (await stanEkranu(s)).biezaca === bieg.kroki[3].klatka);
    const linia = await s.evaluate(() => {
      const c = document.querySelector("#nakladka") as HTMLCanvasElement;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let niebieskie = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! < 140 && d[i + 1]! > 160 && d[i + 2]! > 220) niebieskie++;
      return niebieskie;
    });
    sprawdz("na obrazie linia pionu z bioder", linia > 50, `${linia} px`);
    await zrzut(s, "ruch-bieg-panel", "#panel-biegu");
    await zrzut(s, "ruch-bieg-scena", "#scena");
    sprawdz("zapis u klienta: wybór klienta z „➕ nowy klient…”",
      await s.locator('#klient-zapisu option[value="__nowy"]').count() === 1 && await s.locator("#panel-zapisu").isVisible());
    await s.click("#zapisz-u-klienta");
    sprawdz("…bez filmu i bez klienta — wyjaśnienie zamiast zapisu",
      (await s.textContent("#stan-zapisu"))!.length > 10);

    // ── zapis przysiadu i innych ćwiczeń u klienta (25.12.2026) ───
    // Trener: „dodaj możliwość zapisywania też analizy ruchu / przysiadu
    // w zakładce danego klienta”. Punkty ze sztucznej analizy, film z ffmpeg.
    console.log("\n  Zapis przysiadu u klienta");
    const filmy = ["jeden", "dwa"].map((n) => join(robocze, `przysiad-${n}.webm`));
    let saFilmy = true;
    try {
      for (const [i, plik] of filmy.entries()) {
        execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=duration=1.4:size=1280x720:rate=${30 - i}`,
          "-c:v", "libvpx", "-b:v", "1M", plik]);
      }
    } catch { saFilmy = false; }
    if (!saFilmy) console.log("  — pominięty (brak ffmpeg)");
    else {
      const klientO = async (nazwa: string) => {
        const lista = await (await fetch(`${adres}/api/klienci`)).json() as any[];
        const k = lista.find((x) => x.nazwa === nazwa);
        return k ? await (await fetch(`${adres}/api/klienci/${k.id}`)).json() as any : null;
      };
      const zapisz = async () => {
        await s.click("#zapisz-u-klienta");
        await s.waitForFunction(() => /^✓/.test(document.querySelector("#stan-zapisu")!.textContent!), null, { timeout: 15_000 }).catch(() => null);
        return (await s.textContent("#stan-zapisu"))!;
      };
      await s.goto(`${adres}/ruch/`);
      await s.setInputFiles("#plik-analizy", plikHigh);
      await s.waitForSelector("#widok-analizy:not(.ukryty)");
      sprawdz("przysiad: panel „Zapisz u klienta” jest, bez pola nazwy ćwiczenia",
        await s.locator("#panel-zapisu").isVisible() && !(await s.locator("#nazwa-ruchu-pole").isVisible()));
      await s.selectOption("#klient-zapisu", "__nowy");
      await s.fill("#nowy-klient", "Jan Przykładowy");
      await s.click("#zapisz-u-klienta");
      sprawdz("…analiza z pliku bez filmu — wyjaśnienie, klient się nie zakłada",
        /Brak filmu/.test((await s.textContent("#stan-zapisu"))!) && await klientO("Jan Przykładowy") === null);
      await s.setInputFiles("#plik-dolacz", filmy[0]!);
      await s.waitForFunction(() => (window as any).__analizaRuchu.stan().maWideo);
      await s.selectOption("#model-srodka", "deleva-m");
      await s.evaluate(() => { (document.querySelector("#obciazenie-srodka") as HTMLDetailsElement).open = true; });
      await s.fill("#obciazenie-kg", "100");
      await s.fill("#masa-ciala", "80");
      await s.locator("#masa-ciala").blur();
      await s.fill("#notatka-zapisu", "Pięty odrywają się w dole.");
      const stanPierwszy = await zapisz();
      const k1 = await klientO("Jan Przykładowy");
      const a1 = k1?.analizyBiegu?.[0];
      sprawdz("z filmem: zapis u nowego klienta — rodzaj, powtórzenie z kątami, notatka, ustawienia",
        /Jan Przykładowy/.test(stanPierwszy) && a1?.cwiczenie === "przysiad" && a1.wyniki.liczbaPowtorzen === 1
          && a1.wyniki.powtorzenia[0].kolano > 90 && a1.wyniki.powtorzenia[0].srodek !== null
          && a1.notatka === "Pięty odrywają się w dole." && a1.wyniki.ustawienia.srodek.obciazenieKg === 100
          && a1.wyniki.ustawienia.sztanga.punkty[0].x > 0, `${stanPierwszy} ${JSON.stringify(a1?.wyniki?.powtorzenia?.[0])}`);
      sprawdz("…kąt kolana w zapisie taki sam jak w tabeli powtórzeń",
        (await s.locator("#tabela-powtorzen .wiersz-dol td").nth(1).innerText()) === `${Math.round(a1?.wyniki?.powtorzenia?.[0]?.kolano)}°`);
      await s.fill("#notatka-zapisu", "Pięty już na ziemi.");
      await zapisz();
      const k2 = await klientO("Jan Przykładowy");
      sprawdz("drugi zapis tego samego filmu poprawia wpis, a nie dodaje nowego",
        k2.analizyBiegu.length === 1 && k2.analizyBiegu[0].notatka === "Pięty już na ziemi.");
      await zrzut(s, "ruch-zapis-przysiadu", "#panel-zapisu");

      // Następna osoba: inny film — nic nie przechodzi z poprzedniej, a jej wpis zostaje.
      await s.setInputFiles("#plik-analizy", plikSztuczny);
      await s.waitForFunction(() => (window as any).__analizaRuchu.sesja().wideo.nazwa === "sztuczna.webm");
      sprawdz("inne nagranie: klient, notatka i komunikat wyczyszczone",
        await s.inputValue("#klient-zapisu") === "" && await s.locator("#klient-zapisu").isEnabled()
          && await s.inputValue("#notatka-zapisu") === "" && await s.textContent("#stan-zapisu") === "");
      await s.setInputFiles("#plik-dolacz", filmy[1]!);
      await s.waitForFunction(() => (window as any).__analizaRuchu.stan().maWideo);
      await s.selectOption("#cwiczenie", "ogolny");
      await s.fill("#nazwa-ruchu", "Martwy ciąg");
      await s.selectOption("#klient-zapisu", k1.klient.id);
      await zapisz();
      const k3 = await klientO("Jan Przykładowy");
      const inne = k3.analizyBiegu.find((a: any) => a.cwiczenie === "ogolny");
      sprawdz("inne ćwiczenie z nazwą — osobny wpis z zakresami kątów, wpis przysiadu bez zmian",
        k3.analizyBiegu.length === 2 && inne?.wyniki.nazwa === "Martwy ciąg" && inne.wyniki.zakresy.length >= 3
          && k3.analizyBiegu.find((a: any) => a.id === a1.id).notatka === "Pięty już na ziemi.");

      // Profil klienta — prosto z linku po zapisie.
      await s.click("#stan-zapisu a");
      await s.waitForSelector("#analizy-biegu .analiza-biegu");
      const karty = s.locator("#analizy-biegu .analiza-biegu");
      const karta = karty.filter({ hasText: "Przysiad" });
      const tekstKarty = await karta.innerText();
      sprawdz("link po zapisie otwiera profil na rozwiniętych „Analizach ruchu i biegu”: dwie karty",
        await karty.count() === 2 && await karta.isVisible() && await karty.filter({ hasText: "Martwy ciąg" }).isVisible());
      sprawdz("…karta przysiadu: ciężar, głębokość słowem, kąty, notatka, film",
        /100 kg/.test(tekstKarty) && /równoleg/.test(tekstKarty) && /Zgięcie kolana w dole/.test(tekstKarty)
          && /Pięty już na ziemi/.test(tekstKarty) && await karta.locator("video").count() === 1, tekstKarty.replace(/\s+/g, " ").slice(0, 300));
      await zrzut(s, "ruch-profil-analizy", "#panel-analizy-ruchu");
      for (const [nazwa, szer] of [["telefon", 390], ["iPad", 820]] as const) {
        await s.setViewportSize({ width: szer, height: 900 });
        const wystaje = await s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        sprawdz(`…${nazwa}: bez przewijania w bok`, wystaje <= 0, `${wystaje} px`);
        if (szer === 390) await zrzut(s, "ruch-profil-analizy-telefon", "#panel-analizy-ruchu");
      }
      await s.setViewportSize({ width: 1366, height: 900 });

      // Otwarcie zapisanej: ustawienia i punkt gryfu wracają, zanim film policzy się od nowa.
      await karta.locator("a", { hasText: "Otwórz w analizie ruchu" }).click();
      await s.waitForSelector("#analizuj-zapisane:not([disabled])", { timeout: 15_000 });
      sprawdz("zapisany przysiad otwiera się z ustawieniami: ćwiczenie, 100 kg, model, sztanga, notatka",
        /Przysiad: Jan Przykładowy/.test((await s.textContent("#opis-zapisanego"))!) && await s.inputValue("#cwiczenie") === "przysiad"
          && await s.inputValue("#obciazenie-kg") === "100" && await s.inputValue("#model-srodka") === "deleva-m"
          && await s.isChecked("#ze-sztanga") && await s.inputValue("#notatka-zapisu") === "Pięty już na ziemi.");
      await s.click("#analizuj-zapisane");
      await s.waitForSelector("#panel-zaznaczania:not(.ukryty)", { timeout: 15_000 });
      const punkt = (await stanEkranu(s)).sztanga.zaznaczanie;
      sprawdz("…„Analizuj” pokazuje klatkę 1 z zapisanym końcem gryfu",
        punkt?.x !== null && Math.abs(punkt.x - a1.wyniki.ustawienia.sztanga.punkty[0].x) < 0.05, JSON.stringify(punkt));

      // „Nowa analiza ruchu” z profilu — klient od razu wybrany.
      await s.goto(`${adres}/ruch/?klient=${encodeURIComponent(k1.klient.id)}`);
      await s.setInputFiles("#plik-analizy", plikHigh);
      await s.waitForSelector("#panel-zapisu:not(.ukryty)");
      sprawdz("wejście z profilu: klient od razu wybrany", await s.inputValue("#klient-zapisu") === k1.klient.id);
      await zapisDwochOsob(przegladarka, adres, { filmy, przysiad: plikHigh, zepsuty: smiec, klientO });
    }

    await inneCwiczenia(przegladarka, adres);

    // ── nagranie kamerą ───────────────────────────────────────────
    console.log("\n  Nagranie kamerą");
    await s.goto(`${adres}/ruch/`);
    await s.selectOption("#model", "lite");
    await s.click("#nagraj");
    const podglad = await s.waitForFunction(() => {
      const v = document.querySelector("#podglad-kamery") as HTMLVideoElement;
      return v.videoWidth > 0;
    }, null, { timeout: 10_000 }).then(() => true).catch(() => false);
    sprawdz("kamera: podgląd na żywo", podglad);

    // „Przełącz kamerę” (22.11.2026, trener: „mam cały czas tylko przednią
    // kamerkę i nie da się włączyć tylnej”). Udajemy telefon z dwiema
    // kamerami, który pomija `facingMode` i bez wskazania urządzenia zawsze
    // daje przednią — przełączenie ma iść po konkretnej kamerze z listy.
    const przelaczenia = await s.evaluate(async () => {
      const md = navigator.mediaDevices;
      const prawdziweGUM = md.getUserMedia.bind(md);
      const prawdziweEnum = md.enumerateDevices.bind(md);
      const kamery = [{ deviceId: "przod", label: "Front Camera" }, { deviceId: "tyl", label: "Back Camera" }];
      md.enumerateDevices = async () => kamery.map((k) => ({ ...k, kind: "videoinput", groupId: "" }) as any);
      md.getUserMedia = async (c: any) => {
        const id = c.video?.deviceId?.exact ?? "przod";
        const strumien = await prawdziweGUM({ video: true });
        const sciezka = strumien.getVideoTracks()[0]!;
        Object.defineProperty(sciezka, "label", { value: kamery.find((k) => k.deviceId === id)!.label });
        (sciezka as any).getSettings = () => ({ deviceId: id });
        return strumien;
      };
      const przycisk = document.querySelector("#zmien-kamere") as HTMLButtonElement;
      const etykieta = () => (document.querySelector("#podglad-kamery") as HTMLVideoElement)
        .srcObject && ((document.querySelector("#podglad-kamery") as any).srcObject as MediaStream).getVideoTracks()[0]!.label;
      const wynik: string[] = [];
      for (let i = 0; i < 3; i++) {
        przycisk.click();
        await new Promise((g) => setTimeout(g, 1200));
        wynik.push(etykieta());
      }
      md.getUserMedia = prawdziweGUM;
      md.enumerateDevices = prawdziweEnum;
      return wynik;
    });
    sprawdz("„Przełącz kamerę” przechodzi przednia ↔ tylna, także gdy przeglądarka pomija facingMode",
      przelaczenia.join(" → ") === "Front Camera → Back Camera → Front Camera", przelaczenia.join(" → "));
    await s.click("#nagraj");
    await s.waitForTimeout(800);
    await s.click("#start-nagrywania");
    await s.waitForTimeout(KAMERA ? 4000 : 2000);
    await s.click("#stop-nagrywania");
    const poNagraniu = await czekajNaAnalize(s, 120_000);
    const nagranie = await sesjaEkranu(s);
    sprawdz("nagranie idzie prosto do analizy (czas trwania znany mimo MediaRecorder)",
      poNagraniu && nagranie?.klatki.length > 20 && nagranie.wideo.czasTrwania > 1000,
      `${nagranie?.klatki.length ?? 0} klatek, ${nagranie?.wideo.czasTrwania ?? 0} ms, ${nagranie?.wideo.nazwa ?? ""}`);
    if (KAMERA) {
      const z = nagranie.klatki.filter((k: any) => k.p).length;
      sprawdz("z kamery (film przysiadu jako kamera): sylwetka wykryta", z / nagranie.klatki.length > 0.8, `${z}/${nagranie.klatki.length}`);
    }

    sprawdz("żadnego połączenia poza konsolę, bibliotekę i model (film i statystyki zostają na urządzeniu)",
      obcePolaczenia.length === 0, obcePolaczenia.slice(0, 3).join(" "));
    // MediaPipe pisze swój dziennik (INFO, ostrzeżenia glog „W1007 …”) przez
    // console.error — to nie są błędy strony. Prawdziwe błędy („E…”) zostają.
    const bledyBezOczekiwanych = bledy.filter((b) => !b.includes("zepsuty.mp4")
      && !/MEDIA_ERR|DEMUXER|Format error/i.test(b) && !/^(INFO|WARNING):|^[IW]\d{4} /.test(b));
    console.log(`\n  błędów w przeglądarce: ${bledyBezOczekiwanych.length ? bledyBezOczekiwanych.join(" | ") : "brak"}`);
    doliczBledy(bledyBezOczekiwanych.length);
  } finally {
    await przegladarka.close();
  }
});

podsumuj("analiza ruchu działa na prawdziwym filmie");
