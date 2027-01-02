#!/usr/bin/env node
/**
 * Instrukcja dla klienta — zrzuty, wideo i prezentacja z prawdziwej aplikacji.
 *
 *   npm run instrukcja
 *
 * Trener, 18.10.2026: „czy jesteś w stanie przygotować mi jakieś wideo /
 * prezentację / instrukcję używania tej aplikacji, którą będę mógł wysyłać
 * klientom przed ich pierwszym planem?”
 *
 * Wszystko powstaje z aplikacji klienta uruchomionej na świeżej bazie,
 * z planem przykładowego klienta („Jan Przykładowy” — żadnych prawdziwych
 * danych). Po zmianie w `public/klient/` wystarczy puścić to jeszcze raz
 * i instrukcja pokazuje aktualne ekrany. Wynik ląduje w `public/instrukcja/`:
 *
 *   ekrany/*.webp     zrzuty do strony `/instrukcja`
 *   film.mp4          pionowe wideo 1080×1920 (WhatsApp, Instagram)
 *   film-plakat.webp  pierwsza klatka filmu na stronie
 *   instrukcja.pdf    te same plansze jako prezentacja
 *
 * Wersja angielska (27.10.2026, do planów po angielsku):
 *
 *   npm run instrukcja -- en
 *
 * Ten sam przebieg na planie oznaczonym jako angielski („John Example”),
 * plansze po angielsku, wynik w `public/instrukcja/en/` — strona
 * `/instrukcja/en` (`en/index.html`, pisana ręcznie). Polskie pliki zostają.
 *
 * Instrukcja dla trenera (26.12.2026) — na razie jeden rozdział, „Widełki”:
 *
 *   npm run instrukcja -- trener
 *
 * Zrzuty z konsoli i telefonu, wynik w `docs/instrukcja-trenera.pdf`. Poza
 * `public/`, bo strona `/instrukcja` jest dla klientów i otwiera się bez hasła.
 *
 * Wymaga Playwrighta z Chromium i ffmpeg z libx264 i libwebp (trenerska
 * instrukcja — samego Playwrighta).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { zKonsola, type Srodowisko } from "./przegladarka.ts";

const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Wersja angielska — dla klientów z planem po angielsku. */
const EN = process.argv.slice(2).includes("en");
/** Instrukcja dla trenera zamiast tej dla klientów. */
const TRENER = process.argv.slice(2).includes("trener");
const PDF_TRENERA = join(KONSOLA, "..", "docs", "instrukcja-trenera.pdf");
const WYJSCIE = join(KONSOLA, "public", "instrukcja", ...(EN ? ["en"] : []));
const EKRANY = join(WYJSCIE, "ekrany");
const ROBOCZY = mkdtempSync(join(tmpdir(), "instrukcja-"));
/** Każda wersja na swoim porcie — polską i angielską można robić jednocześnie. */
const PORT = EN ? 4194 : TRENER ? 4195 : 4193;

/** iPhone: podpowiedź o ekranie głównym mówi wtedy o ikonie udostępniania. */
const TELEFON = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  colorScheme: "dark",
  locale: EN ? "en-GB" : "pl-PL",
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    + "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
};

/** Plan przykładowy: trzy dni, ćwiczenia z filmami, superserie B, C i D. */
const CWICZENIA: Record<string, string> = {
  "D1-S01": "EX-0010", "D1-S02": "EX-0059", "D1-S03": "EX-0077", "D1-S04": "EX-0168",
  "D1-S05": "EX-0128", "D1-S06": "EX-0086", "D1-S07": "EX-0050",
  "D2-S01": "EX-0011", "D2-S02": "EX-0184", "D2-S03": "EX-0042", "D2-S04": "EX-0102",
  "D2-S05": "EX-0132", "D2-S06": "EX-0170", "D2-S07": "EX-0181",
  "D3-S01": "EX-0053", "D3-S02": "EX-0111", "D3-S03": "EX-0158", "D3-S04": "EX-0121",
  "D3-S05": "EX-0029", "D3-S06": "EX-0107", "D3-S07": "EX-0150",
};

async function zasiej({ api }: Srodowisko): Promise<string> {
  const id = (await api("/api/plany", "POST", { klient: EN ? "John Example" : "Jan Przykładowy", wersja: 1 })).zapisany.id;
  await api(`/api/plany/${id}/szablon`, "POST", { szablonId: "fbw_3dni_6w" });
  const plan = (await api(`/api/plany/${id}`)).zapisany.plan;
  for (const s of plan.sloty) if (CWICZENIA[s.positionId]) s.cwiczenieId = CWICZENIA[s.positionId];
  // Boje i część akcesoriów z maksami, reszta bez — tak wygląda pierwszy plan:
  // klient widzi kartę „Skąd wziąć ciężary” i ćwiczenia z „dobierz”.
  plan.serieMaksymalne = [
    { cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 5 },
    { cwiczenieId: "EX-0011", ciezar: 80, powtorzenia: 5 },
    { cwiczenieId: "EX-0053", ciezar: 130, powtorzenia: 5 },
    { cwiczenieId: "EX-0059", ciezar: 30, powtorzenia: 8 },
    { cwiczenieId: "EX-0168", ciezar: 90, powtorzenia: 8 },
  ];
  await api(`/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "szkic" });
  await api(`/api/plany/${id}/tygodnie`, "POST", { tryb: "progresja", zrodlo: 1 });
  const zProgresja = (await api(`/api/plany/${id}`)).zapisany.plan;
  await api(`/api/plany/${id}`, "PUT", { plan: zProgresja, dataStartu: null, status: "wysłany" });
  if (EN) await api(`/api/plany/${id}/jezyk`, "PUT", { jezyk: "en" });
  // Nagrania włącza trener osobno przy każdym kliencie — na zrzucie notatki mają być widoczne.
  const { klientId } = (await api(`/api/plany/${id}`)).zapisany;
  await api(`/api/klienci/${klientId}/nagrania`, "PUT", { wlaczone: true });
  return (await api(`/api/plany/${id}/link`, "POST")).sciezka;
}

/** Napisy przycisków, w które przegląd klika — w języku planu. */
const PRZYCISKI = EN
  ? { pominPrzerwe: "Skip rest", wlaczPrzerwy: "Turn on rest timer", calyDzien: "Whole day as a list" }
  : { pominPrzerwe: "Pomiń przerwę", wlaczPrzerwy: "Włącz licznik przerw", calyDzien: "Cały dzień na liście" };

// ── znaczniki na zrzutach ─────────────────────────────────────────────
const KOLOR = "#FFC857";

/** Żółta ramka wokół fragmentu albo kółko „tu dotknij” na przycisku. */
async function zaznacz(s: any, cel: any, rodzaj: "ramka" | "dotyk"): Promise<void> {
  const r = await cel.boundingBox();
  if (!r) throw new Error("Nie widać elementu do zaznaczenia");
  await s.evaluate(([r, rodzaj, kolor]: [any, string, string]) => {
    const d = document.createElement("div");
    d.className = "znacznik-instrukcji";
    const styl = d.style;
    styl.position = "fixed";
    styl.pointerEvents = "none";
    styl.zIndex = "9999";
    if (rodzaj === "ramka") {
      Object.assign(styl, {
        left: `${r.x - 6}px`, top: `${r.y - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px`,
        border: `3px solid ${kolor}`, borderRadius: "16px", boxShadow: "0 0 0 6px rgba(255,200,87,.22)",
      });
    } else {
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      Object.assign(styl, {
        left: `${x - 27}px`, top: `${y - 27}px`, width: "54px", height: "54px", borderRadius: "50%",
        background: "rgba(255,200,87,.35)", border: `3px solid ${kolor}`,
        boxShadow: "0 0 0 10px rgba(255,200,87,.16)",
      });
    }
    document.body.append(d);
  }, [r, rodzaj, KOLOR]);
}
async function bezZnacznikow(s: any): Promise<void> {
  await s.evaluate(() => document.querySelectorAll(".znacznik-instrukcji").forEach((e) => e.remove()));
}

/** Przewija tak, żeby element stał `odGory` pikseli pod górą ekranu. */
async function ustaw(cel: any, odGory: number): Promise<void> {
  await cel.evaluate((e: Element, odGory: number) => {
    window.scrollTo(0, window.scrollY + e.getBoundingClientRect().top - odGory);
  }, odGory);
  await cel.page().waitForTimeout(250);
}

const zrzuty = new Map<string, string>();
async function zrzut(s: any, nazwa: string): Promise<void> {
  const png = join(ROBOCZY, `${nazwa}.png`);
  await s.screenshot({ path: png });
  zrzuty.set(nazwa, png);
  await bezZnacznikow(s);
}

// ── przejście po aplikacji ────────────────────────────────────────────
async function zrobZrzuty(przegladarka: any, srodowisko: Srodowisko): Promise<void> {
  const sciezka = await zasiej(srodowisko);
  const kontekst = await przegladarka.newContext(TELEFON);
  // Karta „Jak korzystać z aplikacji” na górze strony głównej — w samej
  // instrukcji zbędna (link do siebie samej); zrzuty pokazują plan.
  await kontekst.addInitScript((klucz: string) => localStorage.setItem(klucz, "usunieta"),
    `instrukcja-${sciezka.split("/")[2]}`);
  // Przeglądarka bez ekranu ma powiadomienia zablokowane — u klienta przed pytaniem jest „default”.
  await kontekst.addInitScript(() => {
    if ("Notification" in window) Object.defineProperty(Notification, "permission", { get: () => "default" });
  });
  const s = await kontekst.newPage();
  await s.goto(`${srodowisko.adres}${sciezka}`, { waitUntil: "networkidle" });
  if (EN) await s.waitForFunction(() => document.documentElement.lang === "en", null, { timeout: 10000 });
  await s.waitForTimeout(400);

  await zrzut(s, "glowna");
  await zaznacz(s, s.locator("#nastepny-trening"), "dotyk");
  await zrzut(s, "glowna-dotyk");

  await ustaw(s.locator("#pomiary-baner"), 70);
  await zaznacz(s, s.locator("#pomiary-baner"), "ramka");
  await zrzut(s, "ciezary");

  await s.locator("#rpe-baner details.rpe summary").click();
  await ustaw(s.locator("#rpe-baner"), 60);
  await zaznacz(s, s.locator("#rpe-baner details.rpe"), "ramka");
  await zrzut(s, "rpe");
  await s.locator("#rpe-baner details.rpe summary").click();

  await ustaw(s.locator("#baner-instalacji"), 120);
  await zaznacz(s, s.locator("#baner-instalacji"), "ramka");
  await zrzut(s, "instalacja");

  // Serie maksymalne nad „Więcej” (02.01.2027).
  await ustaw(s.locator("#pokaz-pomiary"), 330);
  await zaznacz(s, s.locator("#pokaz-pomiary"), "ramka");
  await zrzut(s, "maksy-glowna");

  // Lista dnia. „Jak trenować” zwijamy — na zrzucie mają być ćwiczenia.
  await s.evaluate(() => window.scrollTo(0, 0));
  await s.click("#nastepny-trening");
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  await s.waitForTimeout(300);
  await s.locator("#jak-trenowac > summary").click();
  await s.waitForTimeout(200);
  const b1 = s.locator('#cwiczenia [data-position="D1-S02"]');
  const b2 = s.locator('#cwiczenia [data-position="D1-S03"]');
  await ustaw(b1, 110);
  const b1r = await b1.boundingBox();
  const b2r = await b2.boundingBox();
  await s.evaluate(([a, b, kolor]: [any, any, string]) => {
    const d = document.createElement("div");
    d.className = "znacznik-instrukcji";
    Object.assign(d.style, {
      position: "fixed", pointerEvents: "none", zIndex: "9999",
      left: `${a.x - 8}px`, top: `${a.y - 6}px`, width: `${a.width + 14}px`,
      height: `${b.y + b.height - a.y + 12}px`, border: `3px solid ${kolor}`, borderRadius: "16px",
      boxShadow: "0 0 0 6px rgba(255,200,87,.22)",
    });
    document.body.append(d);
  }, [b1r, b2r, KOLOR]);
  await zrzut(s, "superseria");

  // Karta z „dobierz” — wpisana pierwsza seria. W planie 8 powtórzeń przy
  // RPE 8, a wpisane 10: trener, 19.10.2026 — dobierając ciężar nie trzeba
  // trzymać się liczby powtórzeń; zrobione 10 z tym samym zapasem się wpisuje,
  // a ciężar się dostosuje.
  const wiersz = b2.locator(".wykonanie-pola input");
  await ustaw(b2, 100);
  await wiersz.nth(0).fill("30");
  await wiersz.nth(1).fill("10");
  await wiersz.nth(1).press("Tab");
  await s.waitForTimeout(700);
  await s.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const karta = s.locator('#cwiczenia [data-position="D1-S03"]');
  await ustaw(karta, 100);
  await zaznacz(s, karta.locator(".wykonanie").first(), "ramka");
  await zrzut(s, "karta");
  await zaznacz(s, karta.locator(".zadanie-blok").first(), "ramka");
  await zaznacz(s, karta.locator(".wykonanie-pola input").first(), "ramka");
  await zaznacz(s, karta.locator(".wykonanie-pola input").nth(1), "ramka");
  await zrzut(s, "dobor");

  // Prowadzenie seria po serii.
  await s.evaluate(() => window.scrollTo(0, 0));
  await s.click("#prowadz");
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  await s.waitForTimeout(400);
  await zrzut(s, "prowadzenie");
  const pola = s.locator("#panel input:visible");  // pole pliku nagrania jest ukryte
  await ustaw(pola.first(), 300);
  await zaznacz(s, pola.first(), "ramka");
  await zaznacz(s, s.locator("#panel button.glowny").first(), "dotyk");
  await zrzut(s, "prowadzenie-dotyk");
  // Licznik przerw jest domyślnie wyłączony (24.12.2026) — włącza się go pod serią.
  const wlaczPrzerwy = s.locator("#panel button", { hasText: PRZYCISKI.wlaczPrzerwy });
  await ustaw(wlaczPrzerwy, 430);
  await zaznacz(s, wlaczPrzerwy, "dotyk");
  await zrzut(s, "licznik");
  await wlaczPrzerwy.click();
  await s.waitForTimeout(300);
  await s.locator("#panel button.glowny").first().click();
  await s.waitForTimeout(1300);
  await zaznacz(s, s.locator("#panel button", { hasText: PRZYCISKI.pominPrzerwe }), "dotyk");
  await zrzut(s, "przerwa");

  // Koniec treningu z listy.
  await s.locator("#panel button", { hasText: PRZYCISKI.pominPrzerwe }).click();
  await s.waitForTimeout(300);
  await s.locator("#panel", { hasText: PRZYCISKI.calyDzien }).getByText(PRZYCISKI.calyDzien).click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  // Ocena na liście: A1 „OK”. Po prowadzeniu, bo ocenione ćwiczenie jest
  // w nim odhaczone i prowadzenie zaczęłoby się od superserii, bez przerwy.
  const a1 = s.locator('#cwiczenia [data-position="D1-S01"]');
  await a1.locator(".oceny button", { hasText: "OK" }).click();
  await s.waitForTimeout(400);
  await ustaw(a1.locator(".oceny"), 330);
  await zaznacz(s, a1.locator(".oceny"), "ramka");
  await zrzut(s, "ocena");

  // Notatka i nagranie dla trenera — zapisana notatka, przycisk nagrania pod nią.
  const notatka = a1.locator("details.notatka-klienta");
  await notatka.locator("summary").click();
  await notatka.locator(".pole-notatki").fill(EN ? "Right knee felt a bit stiff on the last set." : "Przy ostatniej serii lekko ciągnęło prawe kolano.");
  await notatka.locator(".rzad-notatki button").click();
  await s.waitForTimeout(600);
  await s.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await ustaw(notatka, 200);
  await zaznacz(s, notatka, "ramka");
  await zrzut(s, "notatka");
  await notatka.locator("summary").click();

  // Przycisk stoi na samym dole strony — bez zapasu pod spodem nie da się
  // go przewinąć na wysokość, którą widać w ramce telefonu na planszy.
  await s.addStyleTag({ content: "body { padding-bottom: 60vh !important; }" });
  await ustaw(s.locator("#zakoncz"), 470);
  await zaznacz(s, s.locator("#zakoncz"), "dotyk");
  await zrzut(s, "zakoncz");
  await s.click("#zakoncz");
  // „Zapisać pozostałe serie?” (24.12.2026) — blade propozycje z „dobierz”.
  await s.locator(".okienko button.glowny").click();
  await s.waitForTimeout(800);
  await s.addStyleTag({ content: "body { padding-bottom: calc(2rem + env(safe-area-inset-bottom)) !important; }" });
  if (await s.locator("#ekran-trening").isVisible()) await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await s.evaluate(() => window.scrollTo(0, 0));
  await s.waitForTimeout(300);
  await zaznacz(s, s.locator(".naglowek-planu"), "ramka");
  await zrzut(s, "koniec");

  // Serie maksymalne.
  await s.locator("#pokaz-pomiary").click();
  await s.waitForSelector("#ekran-pomiary:not(.ukryty)");
  await s.waitForTimeout(300);
  await zrzut(s, "maksy");
  await kontekst.close();
}

// ── plansze filmu i prezentacji ───────────────────────────────────────
type Plansza = { tytul: string; tresc: string; ekran: string };

const PLANSZE_PL: Plansza[] = [
  { tytul: "Twój plan treningowy w telefonie",
    tresc: "Krótko o tym, jak otworzyć plan, zrobić trening i dać trenerowi znać, jak poszło.",
    ekran: "glowna" },
  { tytul: "Otwórz link od trenera",
    tresc: "To Twój plan na cały cykl. Na górze zawsze czeka następny trening — dotknij, żeby zacząć.",
    ekran: "glowna-dotyk" },
  { tytul: "Dodaj do ekranu głównego",
    tresc: "iPhone: ikona udostępniania → „Do ekranu początkowego”. Android: menu ⋮ → „Dodaj do ekranu głównego”.",
    ekran: "instalacja" },
  { tytul: "Skąd wziąć ciężary?",
    tresc: "Zacznij od razu i dobierz ciężar według RPE — albo zrób najpierw serie maksymalne.",
    ekran: "ciezary" },
  { tytul: "Serie maksymalne pod ręką",
    tresc: "Karta pod tygodniami cyklu. Wpisz albo popraw swoje maksy w dowolnej chwili — z nich liczą się ciężary.",
    ekran: "maksy-glowna" },
  { tytul: "Co to jest RPE?",
    tresc: "Ile powtórzeń zostaje w zapasie. RPE 8 to seria, po której dwa czyste powtórzenia byłyby jeszcze możliwe.",
    ekran: "rpe" },
  { tytul: "Trening z listy",
    tresc: "Wszystkie ćwiczenia dnia, przy każdym ▶ film z techniką. B1 i B2 to superseria — robisz je na zmianę.",
    ekran: "superseria" },
  { tytul: "Wpisz swoją serię",
    tresc: "Ciężar inny niż w planie? Wpisz go — od tej serii aplikacja przeliczy resztę planu.",
    ekran: "karta" },
  { tytul: "Dobierasz ciężar? Powtórzenia nie są sztywne",
    tresc: "Plan: 8 powtórzeń przy RPE 8. Wyszło 10 i nadal 2 w zapasie? Wpisz 10 — ciężary na resztę planu pójdą w górę.",
    ekran: "dobor" },
  { tytul: "Oceń ćwiczenie",
    tresc: "Za trudne — będzie lżej. Za łatwe — ciężej. Ćwiczenia bez oceny zapiszą się jako OK.",
    ekran: "ocena" },
  { tytul: "Notatka i nagranie dla trenera",
    tresc: "Napisz kilka słów przy ćwiczeniu. Jeśli trener włączył nagrania, dodasz też krótki film.",
    ekran: "notatka" },
  { tytul: "Albo: seria po serii",
    tresc: "„▶ Prowadź mnie” pokazuje jedną serię naraz: ciężar, powtórzenia i rozgrzewkę.",
    ekran: "prowadzenie-dotyk" },
  { tytul: "Licznik przerw — jeśli chcesz",
    tresc: "Na początku jest wyłączony. Dotknij „⏱ Włącz licznik przerw” pod serią.",
    ekran: "licznik" },
  { tytul: "Przerwa odlicza się po serii",
    tresc: "Możesz ją pominąć albo wydłużyć o 30 sekund. Licznik w każdej chwili wyłączysz.",
    ekran: "przerwa" },
  { tytul: "Na koniec: Zakończ trening",
    tresc: "Wszystko zapisuje się od razu — także bez zasięgu. Wyśle się, gdy wróci sieć.",
    ekran: "zakoncz" },
  { tytul: "Gotowe. Dobrego treningu!",
    tresc: "Pytania o plan albo ćwiczenia? Napisz do swojego trenera.",
    ekran: "koniec" },
];

/** Te same plansze po angielsku — do filmu i PDF-u w `instrukcja/en/`. */
const PLANSZE_EN: Plansza[] = [
  { tytul: "Your training plan on your phone",
    tresc: "A quick look at how to open your plan, do a workout and let your coach know how it went.",
    ekran: "glowna" },
  { tytul: "Open the link from your coach",
    tresc: "This is your plan for the whole cycle. Your next workout is always waiting at the top — tap it to start.",
    ekran: "glowna-dotyk" },
  { tytul: "Add it to your home screen",
    tresc: "iPhone: share icon → “Add to Home Screen”. Android: menu ⋮ → “Add to Home screen”.",
    ekran: "instalacja" },
  { tytul: "Where your weights come from",
    tresc: "Start right away and choose the weight by RPE — or do max sets first.",
    ekran: "ciezary" },
  { tytul: "Max sets close at hand",
    tresc: "The card below the weeks of your cycle. Enter or correct your maxes anytime — your weights come from them.",
    ekran: "maksy-glowna" },
  { tytul: "What is RPE?",
    tresc: "How many reps you have left in reserve. RPE 8 is a set after which two more clean reps would still be possible.",
    ekran: "rpe" },
  { tytul: "Training from the list",
    tresc: "All of the day's exercises, each with a ▶ technique video. B1 and B2 are a superset — you alternate them.",
    ekran: "superseria" },
  { tytul: "Log your set",
    tresc: "Different weight than planned? Enter it — the app will recalculate the rest of the plan from that set.",
    ekran: "karta" },
  { tytul: "Choosing the weight? Reps aren't fixed",
    tresc: "Plan: 8 reps at RPE 8. Got 10 and still had 2 in reserve? Enter 10 — the weights for the rest of the plan go up.",
    ekran: "dobor" },
  { tytul: "Rate the exercise",
    tresc: "Too hard — it gets lighter. Too easy — heavier. Exercises without a rating are saved as OK.",
    ekran: "ocena" },
  { tytul: "A note or video for your coach",
    tresc: "Write a few words at any exercise. If your coach turned videos on, you can add a short one too.",
    ekran: "notatka" },
  { tytul: "Or: set by set",
    tresc: "“▶ Guide me” shows one set at a time: weight, reps and warm-up.",
    ekran: "prowadzenie-dotyk" },
  { tytul: "Rest timer — if you want it",
    tresc: "It's off at first. Tap “⏱ Turn on rest timer” under the set.",
    ekran: "licznik" },
  { tytul: "Rest counts down after a set",
    tresc: "You can skip it or add 30 seconds. Turn the timer off whenever you like.",
    ekran: "przerwa" },
  { tytul: "At the end: Finish workout",
    tresc: "Everything saves right away — even without signal. It syncs when you're back online.",
    ekran: "zakoncz" },
  { tytul: "Done. Have a great workout!",
    tresc: "Questions about your plan or the exercises? Message your coach.",
    ekran: "koniec" },
];
const PLANSZE = EN ? PLANSZE_EN : PLANSZE_PL;

const dataUrl = (plik: string, typ = "image/png") =>
  `data:${typ};base64,${readFileSync(plik).toString("base64")}`;

function htmlPlanszy(p: Plansza, numer: number, ile: number): string {
  const licznik = numer === 1 ? "" : `${numer - 1} / ${ile - 1}`;
  return `<!doctype html><html lang="${EN ? "en" : "pl"}"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; color: #E9EBF2;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: radial-gradient(130% 60% at 50% 0%, #232A4D 0%, #0F1117 62%); }
    .gora { position: absolute; left: 90px; right: 90px; top: 96px; display: flex;
      justify-content: space-between; font-size: 30px; font-weight: 700; letter-spacing: .16em;
      text-transform: uppercase; color: #7B93FF; }
    .licznik { color: #6E7688; letter-spacing: .06em; }
    .tekst { position: absolute; left: 90px; right: 90px; top: 178px; }
    h1 { margin: 0; font-size: ${p.tytul.length > 26 ? 70 : 78}px; line-height: 1.06; font-weight: 800;
      letter-spacing: -.02em; }
    p { margin: 30px 0 0; font-size: 40px; line-height: 1.32; color: #B9BFD0; }
    .telefon { position: absolute; left: 50%; top: 600px; width: 700px; transform: translateX(-50%);
      border: 12px solid #262B38; border-bottom: none; border-radius: 76px 76px 0 0; overflow: hidden;
      box-shadow: 0 40px 140px rgba(0,0,0,.65), 0 0 0 2px #343A4A; background: #0F1117; }
    .telefon img { display: block; width: 100%; }
  </style></head><body>
    <div class="gora"><span>CraftMyPlan</span><span class="licznik">${licznik}</span></div>
    <div class="tekst"><h1>${p.tytul}</h1><p>${p.tresc}</p></div>
    <div class="telefon"><img src="${dataUrl(zrzuty.get(p.ekran)!)}"></div>
    <script>
      // Telefon zaraz pod tekstem — tytuł i opis mają od dwóch do pięciu linijek.
      const dol = document.querySelector(".tekst").getBoundingClientRect().bottom;
      document.querySelector(".telefon").style.top = Math.max(480, Math.round(dol + 80)) + "px";
    </script>
  </body></html>`;
}

async function zrobPlansze(przegladarka: any): Promise<string[]> {
  const s = await (await przegladarka.newContext({ viewport: { width: 1080, height: 1920 } })).newPage();
  const pliki: string[] = [];
  for (const [i, p] of PLANSZE.entries()) {
    await s.setContent(htmlPlanszy(p, i + 1, PLANSZE.length), { waitUntil: "load" });
    const plik = join(ROBOCZY, `plansza-${String(i + 1).padStart(2, "0")}.png`);
    await s.screenshot({ path: plik });
    pliki.push(plik);
  }

  // Prezentacja: te same plansze, strona po stronie. JPEG zamiast PNG —
  // PDF z dwunastoma pełnymi PNG ważyłby kilkanaście megabajtów.
  const strony = pliki.map((plik) => {
    const jpg = plik.replace(/\.png$/, ".jpg");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", plik, "-q:v", "3", jpg]);
    return `<img src="${dataUrl(jpg, "image/jpeg")}">`;
  });
  await s.setContent(`<!doctype html><html><head><style>
      @page { size: 1080px 1920px; margin: 0; }
      body { margin: 0; } img { display: block; width: 1080px; height: 1920px; break-after: page; }
    </style></head><body>${strony.join("")}</body></html>`, { waitUntil: "load" });
  await s.pdf({ path: join(WYJSCIE, "instrukcja.pdf"), width: "1080px", height: "1920px",
    printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  return pliki;
}

/** Czas planszy: tyle, żeby spokojnie przeczytać tytuł i zdanie pod nim. */
const czasPlanszy = (p: Plansza) =>
  Math.min(8.5, Math.max(4.5, 2 + (p.tytul.length + p.tresc.length) / 22));

function zrobFilm(plansze: string[]): void {
  const PRZEJSCIE = 0.5;
  const czasy = PLANSZE.map(czasPlanszy);
  const wejscia = plansze.flatMap((plik, i) =>
    ["-framerate", "30", "-loop", "1", "-t", czasy[i].toFixed(2), "-i", plik]);
  const filtry: string[] = [];
  let poprzedni = "[0:v]";
  let suma = 0;
  for (let i = 1; i < plansze.length; i++) {
    suma += czasy[i - 1];
    const wyjscie = i === plansze.length - 1 ? "[film]" : `[v${i}]`;
    filtry.push(`${poprzedni}[${i}:v]xfade=transition=fade:duration=${PRZEJSCIE}:`
      + `offset=${(suma - i * PRZEJSCIE).toFixed(2)}${wyjscie}`);
    poprzedni = wyjscie;
  }
  execFileSync("ffmpeg", ["-v", "error", "-y", ...wejscia,
    "-filter_complex", filtry.join(";"), "-map", "[film]",
    "-r", "30", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart", join(WYJSCIE, "film.mp4")]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", plansze[0],
    "-vf", "scale=540:-1", "-c:v", "libwebp", "-quality", "82", join(WYJSCIE, "film-plakat.webp")]);
}

/** Zrzuty, które pokazuje strona `/instrukcja` (reszta jest tylko na planszach). */
const NA_STRONE = ["glowna", "instalacja", "ciezary", "maksy-glowna", "maksy", "rpe", "superseria", "ocena", "notatka",
  "dobor", "prowadzenie", "przerwa", "zakoncz", "koniec"];

/** Zrzuty na stronę: szerokość 780 px (ostre na telefonie), WebP. */
function zapiszEkrany(): void {
  rmSync(EKRANY, { recursive: true, force: true });
  mkdirSync(EKRANY, { recursive: true });
  for (const nazwa of NA_STRONE) {
    const png = zrzuty.get(nazwa);
    if (!png) throw new Error(`Brak zrzutu „${nazwa}” — strona instrukcji go pokazuje`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", png,
      "-vf", "scale=780:-1", "-c:v", "libwebp", "-quality", "80", join(EKRANY, `${nazwa}.webp`)]);
  }
}

// ── instrukcja dla trenera ────────────────────────────────────────────

/** Tabela z opisu metody: 3 × 8–12, start 20 kg, skok 2 kg. Te same serie idą do planu na zrzutach. */
const PRZYKLAD_WIDELEK: { kg: number; powt: number[]; dalej: string }[] = [
  { kg: 20, powt: [10, 9, 8], dalej: "ten sam ciężar" },
  { kg: 20, powt: [11, 10, 10], dalej: "ten sam ciężar" },
  { kg: 20, powt: [12, 12, 11], dalej: "ten sam ciężar — brakuje jednego powtórzenia" },
  { kg: 20, powt: [12, 12, 12], dalej: "<b>+2 kg</b> — wszystkie serie po 12" },
  { kg: 22, powt: [9, 8, 8], dalej: "ten sam ciężar" },
  { kg: 22, powt: [10, 9, 9], dalej: "ten sam ciężar" },
];

/** Przechodzi drogę z rozdziału: „W”, okienko, wiersz po podwyżce, telefon. */
async function zrzutyWidelek(przegladarka: any, { adres, api }: Srodowisko): Promise<void> {
  // Własne ćwiczenie, bo żadne w BAZIE nie ma skoku 2 kg z przykładu.
  const cwiczenie = await api("/api/cwiczenia-wlasne", "POST", { nazwa: "Wiosłowanie hantlami w leżeniu",
    kategoria: "Upper pull horizontal", part: "r", coeff: 0.5, progresja: "kg", skokKg: 2, jednostronne: false });
  const id = (await api("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).zapisany.id;
  const { plan } = (await api(`/api/plany/${id}`)).zapisany;
  plan.sloty[0].cwiczenieId = cwiczenie.id;
  await api(`/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "szkic" });

  const s = await (await przegladarka.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2,
    locale: "pl-PL" })).newPage();
  const otworzPlan = async () => {
    await s.goto(adres, { waitUntil: "networkidle" });
    await s.locator("#lista-klientow button", { hasText: "Otwórz" }).click();
    await s.locator("#lista-cykli button", { hasText: "Otwórz" }).click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)");
    await s.waitForTimeout(400);
  };
  const wiersz = s.locator(`#dni tr[data-position="${plan.sloty[0].positionId}"]`);
  const przyciskW = wiersz.locator("button.mikro", { hasText: /^W$/ });
  /** Kawałek wiersza od lewej albo od prawej — cały wiersz w PDF-ie byłby nieczytelny. */
  const zrzutWiersza = async (nazwa: string, strona: "lewa" | "prawa", szerokosc: number) => {
    await ustaw(wiersz, 300);
    const png = join(ROBOCZY, `${nazwa}.png`);
    const r = await wiersz.boundingBox();
    await s.screenshot({ path: png, clip: {
      x: strona === "lewa" ? r.x : r.x + r.width - szerokosc, y: r.y - 26, width: szerokosc, height: r.height + 34 } });
    zrzuty.set(nazwa, png);
    await bezZnacznikow(s);
  };

  await otworzPlan();
  await ustaw(wiersz, 300);
  await zaznacz(s, przyciskW, "ramka");
  await zrzutWiersza("w-przycisk", "lewa", 330);
  await przyciskW.click();
  await s.fill('[name="widelki-od"]', "8");
  await s.fill('[name="widelki-do"]', "12");
  await s.fill('[name="widelki-start"]', "20");
  await s.waitForTimeout(700);
  const okienko = join(ROBOCZY, "w-okienko.png");
  await s.locator("#modal > *").first().screenshot({ path: okienko });
  zrzuty.set("w-okienko", okienko);
  await s.locator("#modal button", { hasText: /^Włącz$/ }).click();
  await s.waitForTimeout(700);

  await api(`/api/plany/${id}`, "PUT", { status: "wysłany" });
  const { token, sciezka } = await api(`/api/plany/${id}/link`, "POST");
  const wpisz = (tydzien: number) => {
    const { kg, powt } = PRZYKLAD_WIDELEK[tydzien - 1]!;
    return api(`/api/klient/${token}/odczucie`, "POST", { positionId: plan.sloty[0].positionId, tydzien,
      serie: powt.map((powtorzenia) => ({ ciezar: kg, powtorzenia })) });
  };
  const telefon = await (await przegladarka.newContext({ ...TELEFON, colorScheme: "light" })).newPage();
  const zrzutKarty = async (nazwa: string) => {
    await telefon.goto(`${adres}${sciezka}`, { waitUntil: "networkidle" });
    await telefon.click("#nastepny-trening");
    await telefon.click("#prowadz");
    await telefon.waitForSelector("#panel .cel-widelek");
    await telefon.waitForTimeout(300);
    const r = await telefon.locator("#panel .cel-widelek").boundingBox();
    const png = join(ROBOCZY, `${nazwa}.png`);
    await telefon.screenshot({ path: png, clip: { x: 0, y: r.y - 200, width: 390, height: 480 } });
    zrzuty.set(nazwa, png);
  };
  for (let t = 1; t <= 4; t++) {
    await wpisz(t);
    await api(`/api/klient/${token}/dzien`, "POST", { dzien: 1, tydzien: t });
    if (t === 1) await zrzutKarty("w-telefon-zwykly");
  }
  await zrzutKarty("w-telefon-podwyzka");

  await otworzPlan();
  await s.locator("#ekran-plan button:visible", { hasText: /^T5/ }).first().click();
  await s.waitForTimeout(300);
  const { ciezar } = (await api(`/api/plany/${id}`)).wynik.tygodnie[4].sloty[0];
  if (ciezar !== PRZYKLAD_WIDELEK[4]!.kg) throw new Error(`Przykład mówi co innego niż aplikacja: T5 ${ciezar} kg`);
  await zrzutWiersza("w-podwyzka", "prawa", 330);
}

const htmlTrenera = () => {
  const obraz = (nazwa: string, podpis: string, klasa = "") =>
    `<figure class="${klasa}"><img src="${dataUrl(zrzuty.get(nazwa)!)}"><figcaption>${podpis}</figcaption></figure>`;
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Instrukcja trenera — CraftMyPlan</title><style>
    @page { size: A4; margin: 14mm 17mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #1B1E27; font: 10.5pt/1.4 -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
    .nad { color: #1F3FD8; font-weight: 700; font-size: 9pt; letter-spacing: .12em; text-transform: uppercase; }
    h1 { margin: 1mm 0 2mm; font-size: 23pt; line-height: 1.15; }
    h2 { margin: 5mm 0 1.5mm; font-size: 14pt; break-after: avoid; }
    p { margin: 0 0 2mm; } ul, ol { margin: 0 0 2mm; padding-left: 6mm; } li { margin-bottom: 1mm; }
    table { width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; break-inside: avoid; }
    th, td { text-align: left; padding: 1.6mm 2.5mm; border-bottom: 1px solid #D9DCE6; vertical-align: top; }
    td:first-child { min-width: 27mm; }
    th { font-size: 9pt; color: #5B6275; background: #F3F5FB; }
    tr.wazny td { background: #EEF2FF; }
    figure { margin: 3mm 0; break-inside: avoid; } img { display: block; width: 100%; border: 1px solid #D9DCE6; border-radius: 3mm; }
    figcaption { margin-top: 1mm; font-size: 9pt; color: #5B6275; }
    .para { display: flex; gap: 6mm; align-items: flex-start; break-inside: avoid; }
    .para figure { flex: 1 1 0; } .para .waski { flex-grow: 2; } .para .szeroki { flex-grow: 3; }
    .ramka { padding: 3mm 4mm; background: #FFF6DE; border-left: 1.2mm solid #E0A100; border-radius: 1.5mm; break-inside: avoid; }
    .ramka p:last-child { margin: 0; }
  </style></head><body>
  <div class="nad">CraftMyPlan · instrukcja trenera</div>
  <h1>Widełki (przycisk „W”)</h1>
  <p><b>Najpierw powtórzenia, potem ciężar.</b> Zamiast jednej liczby powtórzeń ćwiczenie ma zakres, np. 8–12. Klient trzyma
    ten sam ciężar i dokłada powtórzenia. Gdy we wszystkich seriach zrobi 12, aplikacja sama dołoży ciężar.</p>

  <div class="ramka"><p><b>Warunek: klient wpisuje powtórzenia w każdej serii.</b> Aplikacja zna tylko to, co wpisał.
    Gdy nic nie wpisze, ciężar stoi w miejscu. W ostatniej serii pole nigdy nie podpowiada góry
    zakresu, więc samo zatwierdzanie nie da podwyżki.</p></div>

  <h2>Kiedy używać</h2>
  <ul>
    <li>Gdy o dołożeniu ciężaru ma decydować wynik klienta, a nie numer tygodnia.</li>
    <li>Gdy najmniejszy skok ciężaru jest duży, np. przy hantlach. Klient dochodzi do niego powtórzeniami.</li>
    <li>Gdy nie znasz 1RM. Wystarczy wpisać ciężar startowy.</li>
  </ul>
  <p>Przycisk „W” jest tylko przy ćwiczeniach na kilogramy, także z dodatkowym ciężarem. Nie ma go przy dwuboju, masie ciała,
    czasie, asyście, gumie i ciężarze ustawianym ręcznie.</p>

  <h2>Jak włączyć</h2>
  <ol>
    <li>W wierszu ćwiczenia kliknij <b>„W”</b>.</li>
    <li>Wpisz zakres: <b>Od</b> i <b>Do</b>. Aplikacja podpowiada 4–6 przy boju głównym, 6–10 przy pozostałych złożonych i 8–12 przy izolacjach.</li>
    <li><b>Ciężar startowy</b> możesz zostawić pusty. Policzy się wtedy z 1RM. Bez 1RM klient dobierze go w pierwszej serii.</li>
    <li>Kliknij <b>„Włącz”</b>. Jeśli plan jest już wysłany, kliknij jeszcze na górze <b>„✓ Zatwierdź — pokaż klientowi”</b>.</li>
  </ol>
  <div class="para">
    ${obraz("w-przycisk", "Przycisk „W” w wierszu ćwiczenia.", "waski")}
    ${obraz("w-okienko", "Okienko po kliknięciu „W”.", "szeroki")}
  </div>
  <p><b>W środku cyklu</b> widełki działają od pierwszego niezrobionego tygodnia i od ciężaru, na którym klient ostatnio pracował.</p>
  <p>Każdy tydzień dostaje 3 serie i RPE 8. Możesz je zmienić w tabeli jak zwykle. Gdy zakres jest za wąski na skok ciężaru,
    okienko podpowie szerszy. To tylko rada, możesz ją pominąć.</p>

  <h2>Przykład: 3 serie po 8–12, start 20 kg, skok 2 kg</h2>
  <table><tr><th>Tydzień</th><th>Ciężar</th><th>Klient zrobił</th><th>Co dalej</th></tr>
    ${PRZYKLAD_WIDELEK.map((t, i) => `<tr${i === 3 ? ' class="wazny"' : ""}><td>T${i + 1}</td><td>${t.kg} kg</td>`
      + `<td>${t.powt.join(", ")}</td><td>${t.dalej}</td></tr>`).join("")}
  </table>
  <div class="para">
    ${obraz("w-podwyzka", "T5 w konsoli. Pod ciężarem jest powód: w T4 były 3 serie po 12. Dopisek „od wyniku” znaczy, że ciężar może się jeszcze zmienić, bo wcześniejszy tydzień nie jest zrobiony.")}
    ${obraz("w-telefon-zwykly", "Telefon klienta w T2: cel na dziś.")}
    ${obraz("w-telefon-podwyzka", "Telefon klienta w T5: po podwyżce.")}
  </div>

  <h2>Co zrobi aplikacja</h2>
  <table><tr><th>Wynik klienta</th><th>Następny tydzień</th></tr>
    <tr><td>Wszystkie serie na górze zakresu</td><td>Więcej kilogramów o jeden skok, powtórzenia od dołu zakresu.</td></tr>
    <tr><td>Pierwsza seria poniżej dołu zakresu</td><td>Mniej kilogramów. Wyjątek: zaraz po podwyżce może zabraknąć 1–2 powtórzeń i ciężar zostaje.</td></tr>
    <tr><td>Wszystko pomiędzy</td><td>Ten sam ciężar, cel o 1 powtórzenie wyżej w każdej serii.</td></tr>
    <tr><td>Klient sam wziął inny ciężar</td><td>Dalej liczy się od tego ciężaru.</td></tr>
  </table>

  <h2>Co robią oceny klienta</h2>
  <table><tr><th>Ocena</th><th>Następny tydzień</th></tr>
    <tr><td><b>OK</b> albo nic</td><td>Decyduje sam wynik, jak w tabeli wyżej.</td></tr>
    <tr><td><b>Za trudne</b></td><td>Wstrzymuje podwyżkę. Drugi raz z rzędu na tym samym ciężarze: mniej kilogramów.</td></tr>
    <tr><td><b>Za łatwe</b></td><td>Cel o 2 powtórzenia wyżej zamiast o 1. Sama ocena nie podnosi ciężaru w następnym tygodniu.</td></tr>
  </table>
  <p>Ocena w trakcie treningu zmienia też następną serię: powtórzenia, a na krańcu zakresu ciężar.</p>

  <h2>Jak zmienić albo wyłączyć</h2>
  <ul>
    <li><b>Zakres:</b> kliknij „W” albo zakres w kolumnie „Powt.”, popraw i kliknij „Zapisz”.</li>
    <li><b>Ciężar:</b> wpisz go w tabeli, w najbliższym niezrobionym tygodniu. Dalej liczy się to, co klient zrobi.</li>
    <li><b>Wyłączenie:</b> „W” → „Wyłącz”. Zrobione tygodnie zostają, a dalej wraca plan sprzed włączenia, z ciężarem liczonym z 1RM. Sprawdź te ciężary przed zatwierdzeniem.</li>
    <li><b>Nowy cykl:</b> widełki przechodzą same i zaczynają od ciężaru, który wyszedł po ostatnim treningu.</li>
  </ul>
  </body></html>`;
};

async function zrobInstrukcjeTrenera(przegladarka: any, srodowisko: Srodowisko): Promise<void> {
  await zrzutyWidelek(przegladarka, srodowisko);
  const s = await przegladarka.newPage();
  // Zakres „8–12” nie może się łamać na końcu wiersza.
  await s.setContent(htmlTrenera().replace(/(\d)–(\d)/g, "$1\u2060–\u2060$2"), { waitUntil: "load" });
  await s.pdf({ path: PDF_TRENERA, preferCSSPageSize: true, printBackground: true });
}

try {
  if (!TRENER) mkdirSync(WYJSCIE, { recursive: true });
  await zKonsola(PORT, async (przegladarka, srodowisko) => {
    if (TRENER) return zrobInstrukcjeTrenera(przegladarka, srodowisko);
    await zrobZrzuty(przegladarka, srodowisko);
    zapiszEkrany();
    const plansze = await zrobPlansze(przegladarka);
    zrobFilm(plansze);
  });
  console.log(`Gotowe: ${TRENER ? PDF_TRENERA : WYJSCIE}`);
} finally {
  if (!process.env.INSTRUKCJA_ZOSTAW) rmSync(ROBOCZY, { recursive: true, force: true });
  else console.log(`Pliki robocze: ${ROBOCZY}`);
}
