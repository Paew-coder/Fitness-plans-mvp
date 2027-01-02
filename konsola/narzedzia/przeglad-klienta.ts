#!/usr/bin/env node
/**
 * Przegląd aplikacji klienta — klikanie po telefonie, po kolei.
 *
 *   npm run przeglad-klienta
 *
 * To jedyny ekran w całym projekcie, którego **nie ogląda trener**. Klient
 * otwiera link na siłowni, między seriami, często bez zasięgu — i albo działa,
 * albo nie ma komu tego zgłosić. Przegląd konsoli wykrył cztery błędy
 * niewidoczne w testach; ta powierzchnia zasługuje na to samo traktowanie.
 *
 * Idzie pętlą, dla której cała aplikacja powstała: klient dostaje policzony
 * ciężar → ocenia serię → **ocena zmienia ciężar w kolejnym tygodniu**.
 * Ostatni krok jest tu najważniejszy: to jest ta jedna rzecz, której arkusz
 * nie umiał, i jedyna, przez którą warto było to przepisywać.
 *
 * Wymaga Playwrighta z Chromium. Nie chodzi w `npm test`, bo tam przeglądarki
 * nie ma — to kontrola do puszczenia po zmianach w `public/klient/`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { czekajNa, doliczBledy, pilnujBledow, podsumuj, sprawdz, zKonsola, type Srodowisko }
  from "./przegladarka.ts";

const PORT = 4192;
const KLIENT = "Klient telefon";
const PLAN = "klient-telefon-1";
/** iPhone 13 — realny ekran, na którym to naprawdę bywa otwierane. */
const TELEFON = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/**
 * Plan gotowy do wysłania: bój główny, akcesorium, serie maksymalne dla obu
 * i progresja z szablonu. Sianie idzie przez API konsoli, a nie przez klikanie —
 * układanie planu sprawdza `przeglad-ekranow.ts`, tu chodzi o telefon.
 */
/**
 * Lista tygodni ma rozwinięty tylko tydzień następnego treningu (26.09.2026).
 * Kafelki z innych tygodni trzeba najpierw odsłonić — tak jak klient,
 * dotknięciem nagłówka.
 */
async function rozwinTydzien(tydzien: any): Promise<void> {
  if (!(await tydzien.evaluate((d: HTMLDetailsElement) => d.open))) {
    await tydzien.locator("summary").click();
  }
}
async function rozwinWszystkieTygodnie(s: any): Promise<void> {
  const tygodnie = s.locator("#tygodnie .tydzien");
  for (let i = 0; i < await tygodnie.count(); i++) await rozwinTydzien(tygodnie.nth(i));
}

async function zasiej({ api }: Srodowisko): Promise<string> {
  await api("/api/plany", "POST", { klient: KLIENT, wersja: 1 });

  const { zapisany } = await api(`/api/plany/${PLAN}`);
  const plan = zapisany.plan;
  plan.sloty[0].cwiczenieId = "EX-0010";   // A1. bój główny
  plan.sloty[1].cwiczenieId = "EX-0016";   // B1. akcesorium
  // Ćwiczenie na masie ciała — nie ma przy nim czego mierzyć. W planie musi
  // być, żeby ekran pomiarów miał co pokazać w sekcji 9b.
  plan.sloty[2].cwiczenieId = "EX-0050";   // B2. Dead bug straight legs
  plan.serieMaksymalne = [
    { cwiczenieId: "EX-0010", ciezar: 120, powtorzenia: 3 },
    { cwiczenieId: "EX-0016", ciezar: 70, powtorzenia: 5 },
  ];
  await api(`/api/plany/${PLAN}`, "PUT", { plan, dataStartu: null, status: "szkic" });
  await api(`/api/plany/${PLAN}/tygodnie`, "POST", { tryb: "progresja", zrodlo: 1 });

  const zProgresja = (await api(`/api/plany/${PLAN}`)).zapisany.plan;
  await api(`/api/plany/${PLAN}`, "PUT",
    { plan: zProgresja, dataStartu: null, status: "wysłany" });

  return (await api(`/api/plany/${PLAN}/link`, "POST")).sciezka;
}

await zKonsola(PORT, async (przegladarka, srodowisko) => {
  const sciezka = await zasiej(srodowisko);
  const { adres, api } = srodowisko;
  const kontekst = await przegladarka.newContext(TELEFON);
  /*
   * Plan po angielsku (27.10.2026): audyt słownika. Przegląd przechodzi polską
   * aplikację, a tłumacz w trybie audytu (`angielski.js`, nic nie zmienia na
   * ekranie) zgłasza każdy polski tekst, którego nie umie przetłumaczyć.
   * Nowy napis w aplikacji bez wpisu w słowniku wychodzi tu, zanim klient
   * z planem po angielsku zobaczy go po polsku.
   */
  const brakiTlumaczenia = new Set<string>();
  const bezZmian = new Set<string>();
  // Wyłączany przed sekcją po angielsku — tam na ekranie są już angielskie napisy.
  let audytPolskiej = true;
  await kontekst.exposeBinding("__brakTlumaczenia", (_zrodlo: unknown, tekst: string, powod: string) => {
    if (audytPolskiej) (powod === "brak" ? brakiTlumaczenia : bezZmian).add(tekst);
  });
  await kontekst.addInitScript(() => {
    if (!location.pathname.startsWith("/k/")) return;
    import("/klient/angielski.js").then((m) => m.audytuj((t: string, p: string) => (window as any).__brakTlumaczenia(t, p)));
  });
  const s = await kontekst.newPage();
  /** Rampa jest zwinięta (20.11.2026) — przed czytaniem jej treści rozwijamy wszystkie. */
  const otworzRampy = () => s.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.rampa")
    .forEach((d) => { d.open = true; }));
  const bledy = pilnujBledow(s);

  /** Widok prosto z serwera — sprawdzamy skutek dotknięcia, nie sam ekran. */
  const token = sciezka.replace("/k/", "");
  const widok = async () => await api(`/api/klient/${token}`);
  const cwiczenie = (w: any, tydzien: number, i = 0) =>
    w.tygodnie[tydzien - 1].dni[0].cwiczenia[i];

  await s.goto(`${adres}${sciezka}`, { waitUntil: "networkidle" });

  // Trener, 17.10.2026: „usuńmy na razie zakładkę »twój postęp« — dodamy ją
  // kiedyś, jak będzie lepiej dopracowana”. U klienta przycisku nie ma; ekran
  // zostaje i dalsze sekcje sprawdzają go po włączeniu przełącznika.
  sprawdz("„Twój postęp” schowany — przycisku na liście tygodni nie ma",
    await s.locator("#pokaz-postep").count() === 1 && !(await s.locator("#pokaz-postep").isVisible()));
  // Instrukcja (18.10.2026): w „Więcej”, w tym samym oknie, z adresem
  // powrotu — z ikony na ekranie głównym nie ma strzałki wstecz przeglądarki.
  const instrukcja = s.locator("#pokaz-instrukcje");
  const hrefInstrukcji = await instrukcja.getAttribute("href") ?? "";
  sprawdz("„Jak korzystać z aplikacji” prowadzi do instrukcji z adresem powrotu, w tym samym oknie",
    await instrukcja.isVisible() && await instrukcja.getAttribute("target") === null
      && hrefInstrukcji === `/instrukcja?wroc=${encodeURIComponent(sciezka)}`,
    hrefInstrukcji);
  await instrukcja.click();
  await s.waitForURL(/\/instrukcja\?/);
  sprawdz("w instrukcji „← Wróć do planu” przyklejony u góry",
    await s.locator("#pasek-powrotu").isVisible()
      && await s.locator("#pasek-powrotu").evaluate((e: Element) => getComputedStyle(e).position) === "sticky");
  await s.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await s.waitForTimeout(200);
  sprawdz("na dole instrukcji powrót dalej na wierzchu",
    (await s.locator("#wroc").boundingBox())!.y < 120);
  await s.click("#wroc");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  sprawdz("„Wróć do planu” wraca na stronę główną planu", new URL(s.url()).pathname === sciezka, s.url());
  // Jak z ikony na ekranie głównym: nowe okno, bez historii.
  const oknoIkony = await kontekst.newPage();
  await oknoIkony.goto(`${adres}${hrefInstrukcji}`, { waitUntil: "networkidle" });
  await oknoIkony.click("#wroc");
  await oknoIkony.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  sprawdz("bez historii (okno z ikony) powrót też trafia do planu",
    new URL(oknoIkony.url()).pathname === sciezka, oknoIkony.url());
  for (const obcy of ["/instrukcja", "/instrukcja?wroc=https%3A%2F%2Fexample.com", "/instrukcja?wroc=%2F%2Fexample.com"]) {
    await oknoIkony.goto(`${adres}${obcy}`, { waitUntil: "networkidle" });
    sprawdz(`instrukcja bez adresu planu nie ma paska powrotu — ${obcy}`,
      !(await oknoIkony.locator("#pasek-powrotu").isVisible()));
  }
  await oknoIkony.close();
  await s.evaluate(() => localStorage.setItem("postep-widoczny", "1"));
  await s.reload({ waitUntil: "networkidle" });

  // ── 1. wejście z linku ────────────────────────────────────────────
  sprawdz("link otwiera plan klienta",
    (await s.locator("#tytul").innerText()).includes(KLIENT),
    await s.locator("#tytul").innerText());
  // Samo imię, cykl w podtytule — „Klient telefon 1.0" mówiło o wersji
  // pliku, nie o kliencie.
  sprawdz("tytuł to imię klienta, numer cyklu w podtytule, bez „1.0”",
    (await s.locator("#tytul").innerText()) === KLIENT
    && (await s.locator("#podtytul .znaczek-cyklu").textContent()) === "Cykl 1"
    && (await s.locator("#postep-cyklu").isVisible()),
    `${await s.locator("#tytul").innerText()} · ${await s.locator("#podtytul").innerText()}`);

  // Trener, 17.10.2026: podpowiedź o dodaniu do ekranu głównego ma być od
  // pierwszego wejścia w link (wcześniej czekała na pierwszy trening).
  sprawdz("od pierwszego wejścia w link podpowiedź o ekranie głównym — rozwinięta",
    await s.locator("#baner-instalacji[open]").isVisible()
      && /ekranu (głównego|początkowego)/.test(await s.locator("#instalacja-tresc").innerText()),
    await s.locator("#instalacja-tresc").innerText().catch(() => "brak"));
  // Trener, 19.10.2026: „na dole żeby wszystkie te informacje były
  // w zakładkach na stałe” — od pierwszego wejścia, obok kart na górze.
  sprawdz("w „Więcej” na stałe: jak korzystać, skąd wziąć ciężary, dodaj do ekranu głównego",
    await s.locator("#pokaz-instrukcje").isVisible() && await s.locator("#info-ciezary").isVisible()
      && await s.locator("#info-instalacja").isVisible()
      && !(await s.locator("#info-ciezary[open]").count()) && !(await s.locator("#info-instalacja[open]").count()));

  // Instrukcja na górze (18.10.2026): klient trafił na nią dopiero po
  // przeklikaniu całego planu — link był tylko w „Więcej”, na samym dole.
  const banerInstrukcji = s.locator("#baner-instrukcji");
  await s.evaluate(() => window.scrollTo(0, 0));
  await s.waitForTimeout(200);
  const yInstrukcji = (await banerInstrukcji.boundingBox())?.y ?? Infinity;
  sprawdz("od pierwszego wejścia instrukcja na górze — rozwinięta, pod następnym treningiem, nad resztą",
    await s.locator("#baner-instrukcji[open]").isVisible()
      && yInstrukcji > (await s.locator("#nastepny-trening").boundingBox())!.y
      && yInstrukcji < (await s.locator("#baner-instalacji").boundingBox())!.y
      && yInstrukcji > 0 && yInstrukcji < 500
      && await s.locator("#instrukcja-otworz").getAttribute("href") === hrefInstrukcji,
    `y ${Math.round(yInstrukcji)}`);
  await s.click("#instrukcja-schowaj");
  sprawdz("„Schowaj” zwija instrukcję do jednej linijki",
    await s.locator("#baner-instrukcji:not([open])").isVisible()
      && (await banerInstrukcji.boundingBox())!.height < 70);
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(400);
  sprawdz("zwinięta zostaje zwinięta po ponownym otwarciu",
    await s.locator("#baner-instrukcji:not([open])").isVisible());
  await s.locator("#baner-instrukcji > summary").click();
  sprawdz("dotknięcie linijki rozwija instrukcję z powrotem",
    await s.locator("#instrukcja-otworz").isVisible());
  await s.click("#instrukcja-otworz");
  await s.waitForURL(/\/instrukcja\?/);
  await s.click("#wroc");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(400);
  sprawdz("po obejrzeniu instrukcji zostaje sama linijka",
    await s.locator("#baner-instrukcji:not([open])").isVisible());
  await s.locator("#instrukcja-usun").click();
  sprawdz("„✕” usuwa instrukcję z góry, a w „Więcej” dalej jest",
    !(await banerInstrukcji.isVisible()) && await s.locator("#pokaz-instrukcje").isVisible());
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(400);
  sprawdz("usunięta nie wraca po ponownym otwarciu",
    !(await banerInstrukcji.isVisible()));

  const przedStart = await widok();
  sprawdz("tygodnie są do wyboru",
    await s.locator("#tygodnie .tydzien").count() === 6,
    `${await s.locator("#tygodnie .tydzien").count()} tygodni`);

  // Osiemnaście jednakowych kafelków trzeba było przewijać. Teraz rozwinięty
  // jest tydzień następnego treningu, reszta to jedna linijka z licznikiem.
  const otwarte = await s.locator("#tygodnie details.tydzien[open]").count();
  const pierwszyKafel = s.locator("#tygodnie .dzien-kafel").first();
  sprawdz("rozwinięty tylko bieżący tydzień, reszta zwinięta z licznikiem",
    otwarte === 1
    && await s.locator("#tygodnie details.tydzien").first().evaluate((d: HTMLDetailsElement) => d.open)
    && (await s.locator("#tygodnie .tydzien").nth(1).locator(".tydzien-stan").innerText()) === "0 z 1 treningu"
    && !(await s.locator("#tygodnie .tydzien").nth(1).locator(".dzien-kafel").isVisible()),
    `otwartych: ${otwarte}`);
  sprawdz("kafelek pokazuje skład dnia i wyróżnia następny trening",
    (await pierwszyKafel.locator(".sklad").innerText()).split(" · ").length === 3
    && await pierwszyKafel.evaluate((k: Element) => k.classList.contains("nastepny")),
    await pierwszyKafel.locator(".sklad").innerText());
  // Dotknięcie nagłówka rozwija tydzień i to zostaje po przerysowaniu listy.
  await s.locator("#tygodnie .tydzien").nth(2).locator("summary").click();
  sprawdz("dotknięcie nagłówka rozwija tydzień",
    await s.locator("#tygodnie .tydzien").nth(2).locator(".dzien-kafel").isVisible());
  await s.locator("#tygodnie .tydzien").nth(2).locator("summary").click();

  // ── 2. otwarcie treningu ──────────────────────────────────────────
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const karty = s.locator("#cwiczenia .cwiczenie");
  sprawdz("trening pokazuje ćwiczenia z planu", await karty.count() === 3,
    `${await karty.count()} ćwiczenia`);
  // Trener, 17.10.2026: B1 i B2 blisko siebie, przed kolejną literą przerwa.
  const odstepy = await karty.evaluateAll((k: HTMLElement[]) => k.map((e) =>
    Math.round(e.nextElementSibling ? e.nextElementSibling.getBoundingClientRect().top
      - e.getBoundingClientRect().bottom : -1)));
  sprawdz("A1 osobno, B1 i B2 razem — odstęp w grupie mniejszy niż między grupami",
    odstepy[1]! < 10 && odstepy[0]! > 3 * odstepy[1]!, odstepy.join(" · "));
  // Krawędź każdej grupy, kolory na przemian, superseria połączona jedną
  // krawędzią (trener, 18.10.2026).
  const krawedzie = await karty.evaluateAll((k: HTMLElement[]) => k.map((e) => ({
    kolor: getComputedStyle(e).borderLeftColor, szer: getComputedStyle(e).borderLeftWidth,
    laczy: getComputedStyle(e, "::after").content !== "none",
  })));
  sprawdz("krawędź przy każdym ćwiczeniu; A1 innym kolorem niż B1 + B2; B1 i B2 połączone",
    krawedzie.every((k) => k.szer === "4px")
      && krawedzie[0]!.kolor !== krawedzie[1]!.kolor && krawedzie[1]!.kolor === krawedzie[2]!.kolor
      && krawedzie[1]!.laczy && !krawedzie[0]!.laczy && !krawedzie[2]!.laczy,
    JSON.stringify(krawedzie));
  // Na liście „OK” zostaje (27.09.2026) — znika tylko z panelu.
  sprawdz("na liście ocena z „OK” pośrodku",
    (await karty.first().locator(".oceny .ocena-przycisk").allInnerTexts()).join(" | ")
      === "Za trudne | OK | Za łatwe",
    (await karty.first().locator(".oceny").innerText()).replace(/\n/g, " | "));

  // Trener, 16.10.2026: klient ma wiedzieć, że panele nie są obowiązkowe,
  // i co zmienia ciężar na kolejne tygodnie.
  const jak = s.locator("#jak-trenowac");
  const jakTekst = (await jak.textContent()) ?? "";
  // Od 17.10.2026 wpisany inny ciężar liczy resztę planu; ocena — zamiast wpisu.
  sprawdz("„Jak trenować” nad prowadzeniem: lista albo prowadzenie; wpisany ciężar albo ocena liczy resztę",
    await jak.isVisible() && await jak.getAttribute("open") !== null
      && /Z listy.*odhaczaj zrobione przyciskiem „OK”/.test(jakTekst)
      && /Z prowadzeniem.*Nie musisz z niego korzystać/.test(jakTekst)
      && /Ciężar na kolejne tygodnie.*inny ciężar niż w planie\? Wpisz go — od tej serii policzę resztę planu/
        .test(jakTekst)
      && jakTekst.includes("Nie chcesz wpisywać? Wystarczy ocena")
      && !jakTekst.includes("Wyjątek"),
    jakTekst.replace(/\s+/g, " ").slice(0, 160));
  sprawdz("„Jak trenować” stoi przed przyciskiem prowadzenia",
    await s.evaluate(() => !!(document.querySelector("#jak-trenowac")!
      .compareDocumentPosition(document.querySelector("#prowadz")!) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await jak.locator("summary").click();
  await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  sprawdz("zwinięte „Jak trenować” zostaje zwinięte po powrocie do dnia",
    await s.locator("#jak-trenowac:not([open])").count() === 1);

  // ── 3. ciężar na ekranie to ciężar policzony ──────────────────────
  // Umowa całej aplikacji: klient widzi dokładnie tę liczbę, którą policzył
  // silnik. Rozjazd tutaj znaczy, że ktoś trenuje wg innych liczb niż trener.
  // Aplikacja pisze liczby po polsku, z przecinkiem — porównujemy wartości,
  // nie zapis.
  const naEkranie = await karty.first().locator(".kolumna-ciezar .wartosc").innerText();
  sprawdz("ciężar na telefonie zgadza się z policzonym",
    Number(naEkranie.replace(",", ".").replace(/[^\d.]/g, "")) === cwiczenie(przedStart, 1).ciezar,
    `${naEkranie} ↔ ${cwiczenie(przedStart, 1).ciezar} kg`);

  // Powtórzenia tą samą wielkością co ciężar — zgłoszone z testów: duży
  // ciężar obok drobnych powtórzeń czytał się jak ciężar z dopiskiem.
  const rozmiar = async (klasa: string) => await karty.first()
    .locator(`${klasa} .wartosc`).evaluate((e) => getComputedStyle(e).fontSize);
  sprawdz("powtórzenia i serie są tak samo czytelne jak ciężar",
    await rozmiar(".kolumna-ciezar") === await rozmiar(".kolumna-powt")
    && await rozmiar(".kolumna-ciezar") === await rozmiar(".kolumna-serie"),
    `ciężar ${await rozmiar(".kolumna-ciezar")} · powt. ${await rozmiar(".kolumna-powt")}`);

  // ── 4. ocena serii ────────────────────────────────────────────────
  // W T1–T2 „za łatwe” najpierw pokazuje okienko (02.10.2026) — tu klient
  // je potwierdza; samo okienko sprawdza sekcja 28.
  await karty.first().getByRole("button", { name: "Za łatwe" }).click();
  await s.locator(".okienko").getByRole("button", { name: "Oznacz „za łatwe”" }).click();
  await s.waitForTimeout(600);
  sprawdz("ocena zapisuje się", cwiczenie(await widok(), 1).feedback === "za łatwe",
    String(cwiczenie(await widok(), 1).feedback));

  // ── 5. pętla adaptacji ────────────────────────────────────────────
  // Rzecz, dla której to powstało: „za łatwe" ma podnieść ciężar w T2.
  const poOcenie = await widok();
  sprawdz("ocena zmienia ciężar w kolejnym tygodniu",
    cwiczenie(poOcenie, 2).ciezar > cwiczenie(przedStart, 2).ciezar,
    `T2: ${cwiczenie(przedStart, 2).ciezar} → ${cwiczenie(poOcenie, 2).ciezar} kg`);

  // ── 6. co faktycznie poszło ───────────────────────────────────────
  await karty.first().getByRole("button", { name: /Wpisz serie ręcznie/ }).click();
  const pola = karty.first().locator(".wykonanie-pola input");
  await pola.nth(0).fill("95");
  await pola.nth(1).fill("5");
  await pola.nth(1).blur();
  await s.waitForTimeout(600);
  const wykonane = cwiczenie(await widok(), 1);
  sprawdz("wykonanie zapisuje się w komplecie",
    wykonane.ciezarWykonany === 95 && wykonane.powtorzeniaWykonane === 5,
    `${wykonane.ciezarWykonany} kg × ${wykonane.powtorzeniaWykonane}`);

  // ── 7. domknięcie treningu ────────────────────────────────────────
  // Jedna seria wpisana, dalsze blade (propozycje) — tak kończyli trening
  // klienci, którym „nie zapisywały się treningi” (24.12.2026). Pytanie
  // i „Zapisz i zakończ” zapisują wszystkie serie.
  const planowaneSerie = cwiczenie(await widok(), 1).serie;
  await s.click("#zakoncz");
  await s.waitForSelector(".okienko");
  await s.locator(".okienko button", { hasText: "Zapisz i zakończ" }).click();
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await s.waitForTimeout(600);
  const poZakonczeniu = await widok();
  const zapisaneSerie = cwiczenie(poZakonczeniu, 1).serieWykonane ?? [];
  sprawdz("„Zakończ trening” z bladymi liczbami: „Zapisz i zakończ” zapisuje wszystkie serie, nie tylko pierwszą",
    zapisaneSerie.length === planowaneSerie && zapisaneSerie.every((x: any) => x.ciezar && x.powtorzenia),
    `${zapisaneSerie.length} z ${planowaneSerie}: ${JSON.stringify(zapisaneSerie)}`);
  sprawdz("zakończony trening jest zakończony",
    poZakonczeniu.tygodnie[0].dni[0].ukonczony === true);
  sprawdz("nieocenione ćwiczenia dostają OK, nie pustkę",
    cwiczenie(poZakonczeniu, 1, 1).feedback === "OK",
    String(cwiczenie(poZakonczeniu, 1, 1).feedback));

  // Przycisk do następnego treningu (25.09.2026): pierwszy niedomknięty dzień,
  // jednym dotknięciem — bez szukania go na liście.
  const celNastepny = poZakonczeniu.tygodnie.flatMap((t: any) =>
    t.dni.filter((d: any) => !d.ukonczony).map((d: any) => ({ t, d })))[0];
  // Karta (18.10.2026): etykieta, dzień i tydzień, skład dnia.
  const oczekiwany = `Dzień ${["I", "II", "III", "IV", "V"][celNastepny.d.dzien - 1]} · tydzień ${celNastepny.t.numer}`;
  const naKarcie = [await s.locator("#nastepny-trening .cta-etykieta").textContent(),
    await s.locator("#nastepny-trening .cta-cel").textContent()].join(" | ");
  sprawdz("na górze listy stoi przycisk do następnego treningu",
    naKarcie === `Następny trening | ${oczekiwany}`
      && ((await s.locator("#nastepny-trening .cta-sklad").textContent()) ?? "").length > 0,
    `${naKarcie} · oczekiwane: ${oczekiwany}`);
  await s.click("#nastepny-trening");
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  // Tydzień małą linijką nad dniem, nie jednym ciągiem (17.10.2026: „napisy
  // trochę zlewają się ze sobą”). textContent, bo linijka stoi wersalikami.
  const tydzienNad = (await s.locator("#trening-tydzien").textContent()) ?? "";
  sprawdz("i otwiera dokładnie ten dzień — tydzień nad dniem, osobno",
    (await s.locator("#trening-tytul").innerText())
      === `Dzień ${["I", "II", "III", "IV", "V"][celNastepny.d.dzien - 1]}`
    && tydzienNad.startsWith(`Tydzień ${celNastepny.t.numer} z `),
    `${tydzienNad} / ${await s.locator("#trening-tytul").innerText()}`);
  await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");

  // ── 8. podpowiedź o dodaniu do ekranu głównego ────────────────────
  // Aplikacja ma ikonę i działa bez zasięgu, ale nikt sam nie odkrywa, że da
  // się ją dodać. Od 17.10.2026 podpowiedź jest zawsze (poza aplikacją już
  // dodaną), a klient może ją schować do jednej linijki — i tak zostaje.
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(500);
  sprawdz("po domkniętym treningu podpowiedź dalej jest",
    await s.locator("#baner-instalacji[open]").isVisible(),
    (await s.locator("#instalacja-tresc").innerText()).slice(0, 60));

  await s.click("#instalacja-nie");
  sprawdz("„Schowaj” zwija ją do jednej linijki",
    await s.locator("#baner-instalacji:not([open])").isVisible()
      && !(await s.locator("#instalacja-tresc").isVisible()));
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(500);
  sprawdz("schowana zostaje schowana po ponownym otwarciu",
    await s.locator("#baner-instalacji:not([open])").isVisible());
  await s.locator("#baner-instalacji > summary").click();
  sprawdz("dotknięcie linijki rozwija ją z powrotem",
    await s.locator("#instalacja-tresc").isVisible());
  // Trener, 17.10.2026: „poza opcją chowania dodajmy też x, którym się ją usuwa”.
  await s.locator("#instalacja-usun").click();
  sprawdz("„✕” usuwa podpowiedź od razu",
    !(await s.locator("#baner-instalacji").isVisible()));
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(500);
  sprawdz("i nie wraca po ponownym otwarciu",
    !(await s.locator("#baner-instalacji").isVisible()));
  // 19.10.2026: ta sama informacja zostaje na stałe w „Więcej”.
  await s.locator("#info-instalacja > summary").click();
  sprawdz("po „✕” informacja dalej jest w „Więcej” — rozwija się w miejscu",
    await s.locator("#info-instalacja[open]").isVisible()
      && /ekranu (głównego|początkowego)/.test(await s.locator("#info-instalacja-tresc").innerText()),
    await s.locator("#info-instalacja-tresc").innerText().catch(() => "brak"));
  await s.locator("#info-instalacja > summary").click();

  // ── 9. seria maksymalna z telefonu ────────────────────────────────
  // Trener, 02.01.2027: „bardziej wyszczególnić / dać wyżej, nad »Więcej«”.
  const kartaMaksow = await s.evaluate(() => {
    const y = (e: Element | null | undefined) => e!.getBoundingClientRect().top;
    const wiecej = [...document.querySelectorAll("#ekran-tygodnie .sekcja-tytul")].find((e) => e.textContent === "Więcej");
    return { nadWiecej: y(document.querySelector("#pokaz-pomiary")) < y(wiecej),
      podTygodniami: y(document.querySelector("#pokaz-pomiary")) > y(document.querySelector("#tygodnie")),
      licznik: document.querySelector("#maksy-licznik:not(.ukryty)")?.textContent ?? "" };
  });
  const bezMaksu = (await widok()).doZmierzenia.filter((p: any) => !p.oneRM && !p.bezSerii).length;
  sprawdz("„Serie maksymalne” pod tygodniami, nad „Więcej”, z liczbą brakujących ciężarów",
    kartaMaksow.nadWiecej && kartaMaksow.podTygodniami
      && kartaMaksow.licznik === (bezMaksu > 0 ? `${bezMaksu} do ustalenia` : ""),
    JSON.stringify({ ...kartaMaksow, bezMaksu }));
  await s.click("#pokaz-pomiary");
  await s.waitForSelector("#ekran-pomiary:not(.ukryty)");
  const pomiar = s.locator("#pomiary .pomiar").first().locator("input");
  const przedPomiarem = (await widok()).doZmierzenia[0];
  await pomiar.nth(0).fill("125");
  await pomiar.nth(1).fill("2");
  await pomiar.nth(1).blur();
  await s.waitForTimeout(700);
  // Od 02.10.2026 seria idzie do planu dopiero po „Zapisz” — wyjście z pola
  // tylko liczy podgląd (trener: wpis „na próbę” zmieniał 1RM bezpowrotnie).
  const bezZapisu = (await widok()).doZmierzenia[0];
  sprawdz("wpisana seria bez „Zapisz” niczego w planie nie zmienia, a obok stoi podgląd",
    bezZapisu.ciezar === przedPomiarem.ciezar && bezZapisu.oneRM === przedPomiarem.oneRM
      && (await s.locator("#pomiary .pomiar").first().locator(".rm.niezapisane").count()) === 1
      && await s.locator("#pomiary .pomiar").first().locator(".zapisz-pomiar").isVisible(),
    `${bezZapisu.ciezar}×${bezZapisu.powtorzenia} → 1RM ${bezZapisu.oneRM} · podgląd `
      + await s.locator("#pomiary .pomiar").first().locator(".rm").innerText());
  await s.locator("#pomiary .pomiar").first().locator(".zapisz-pomiar").click();
  await s.waitForTimeout(700);
  const poPomiarze = await widok();
  const zmierzone = poPomiarze.doZmierzenia[0];
  sprawdz("seria maksymalna z telefonu daje nowe 1RM",
    zmierzone.ciezar === 125 && zmierzone.powtorzenia === 2 && zmierzone.oneRM > 127,
    `${zmierzone.ciezar}×${zmierzone.powtorzenia} → 1RM ${zmierzone.oneRM}`);

  // ── 9b. ćwiczenia, przy których nie ma czego mierzyć ──────────────
  //
  // Zgłoszone z używania: trener wpisał przy „Dead bug izo + OH" maksa
  // 10 kg × 15, a w planie zobaczył „masa ciała" i uznał, że aplikacja
  // zgubiła jego liczby. Nic nie zgubiła — tylko nigdzie nie było napisane,
  // że przy tym ćwiczeniu nie ma czego liczyć. Teraz jest, i to w miejscu,
  // w którym człowiek chciałby te liczby wpisać.
  //
  // Od 24.09.2026 sam „Dead bug izo + OH" ma ręczne ustawienie ciężaru
  // (decyzja trenera), więc masę ciała sprawdza tu jego krewniak.
  const kartyPomiarow = s.locator("#pomiary .pomiar");
  const bezSerii = kartyPomiarow.filter({ hasText: "Dead bug straight legs" }).first();
  sprawdz("ćwiczenie na masie ciała zostaje na liście pomiarów",
    await bezSerii.isVisible());
  sprawdz("ale zamiast pól ma napisane dlaczego",
    (await bezSerii.locator("input").count()) === 0
    && (await bezSerii.innerText()).includes("masie ciała"),
    (await bezSerii.innerText()).replace(/\n/g, " "));
  sprawdz("a nad listą stoi, skąd biorą się te piętnaście powtórzeń",
    (await s.locator(".wskazowka-pomiarow").innerText()).includes("15"),
    (await s.locator(".wskazowka-pomiarow").innerText()).slice(0, 80));

  // Za dużo powtórzeń: serwer odmawia, a klient ma zobaczyć DLACZEGO.
  // Wcześniej każda odmowa mówiła „trener zmienił plan" — przy serii na 16
  // powtórzeń była to nieprawda, z której nie dało się niczego wywnioskować.
  //
  // Odmowa to tu wynik, nie usterka, więc 400 w konsoli przeglądarki jest
  // oczekiwane i nie liczy się do błędów.
  const bledyPrzedOdmowa = bledy.length;
  // Od 02.10.2026 telefon nie daje nawet zapisać — mówi to przy polu.
  const kartaRow = kartyPomiarow.filter({ hasText: "Barbell row" }).first();
  const zMaksem = kartaRow.locator("input");
  await zMaksem.nth(0).fill("40");
  await zMaksem.nth(1).fill("16");
  await zMaksem.nth(1).blur();
  await s.waitForTimeout(400);
  const notka16 = await kartaRow.locator(".notka-pomiaru").innerText();
  sprawdz("przy 16 powtórzeniach klient czyta, co zrobić, i nie ma czego zapisać",
    notka16.includes("15") && /dołóż|Dołóż/.test(notka16)
      && !(await kartaRow.locator(".zapisz-pomiar").isVisible()), notka16);
  bledy.splice(bledyPrzedOdmowa);

  // Pole i tak nie powinno na to pozwolić — granica stoi przy nim, nie tylko
  // na serwerze. To druga linia tej samej obrony, nie jej zamiennik.
  sprawdz("pole powtórzeń samo pilnuje granicy",
    await zMaksem.nth(1).getAttribute("max") === "15");
  await zMaksem.nth(1).fill("5");
  await zMaksem.nth(1).blur();
  await kartaRow.locator(".zapisz-pomiar").click();
  await s.waitForTimeout(700);

  // ── 10. ekran postępu ──────────────────────────────────────────────
  await s.click("#wroc-z-pomiarow");
  await s.click("#pokaz-postep");
  await s.waitForSelector("#ekran-postep:not(.ukryty)");
  await s.waitForTimeout(600);
  // `innerText` oddaje tekst po stylach, a nagłówki kart są wersalikami —
  // porównanie wprost szukałoby napisu, którego na ekranie nie ma.
  const tekstPostepu = await s.locator("#postep").innerText();
  sprawdz("ekran postępu pokazuje wykonaną pracę",
    tekstPostepu.toLocaleLowerCase("pl").includes("barbell back squat"),
    tekstPostepu.replace(/\n/g, " · ").slice(0, 160));
  // Jeden tydzień z wpisami — nie ma z czym porównać. Dawniej stało tu
  // „bez zmiany", czyli wniosek, którego z jednego pomiaru nie da się wyciągnąć.
  // Potem „Pierwszy pomiar" — mylące, gdy ćwiczenie było robione wcześniej,
  // tylko bez wpisanych serii. Teraz mówi, co się liczy.
  sprawdz("przy jednym tygodniu nie ma udawanego „bez zmiany”",
    tekstPostepu.includes("wpisy z jednego tygodnia") && !tekstPostepu.includes("bez zmiany"),
    tekstPostepu.split("\n").find((l) => l.includes("tygodnia") || l.includes("zmian")) ?? "—");
  sprawdz("i jedno zdanie, że liczą się tygodnie z wpisanym ciężarem",
    tekstPostepu.includes("sama ocena ich nie ma"));

  // ── 11. waga ──────────────────────────────────────────────────────
  //
  // „Waga" na tym ekranie znaczyła dwie rzeczy naraz: wagę ciała w polu
  // i ciężar na sztandze w zdaniu tuż pod nim. Zdanie o ciężarach stało luzem
  // pod kartą wagi i czytało się jak jej podpis — pierwsze pytanie trenera po
  // otwarciu tego ekranu brzmiało dokładnie „o co tu chodzi z tą wagą".
  const kartaWagi = s.locator("#postep .cwiczenie").filter({ has: s.locator("input") });
  const tekstWagi = (await kartaWagi.innerText()).toLocaleLowerCase("pl");
  // Tytuł „Waga ciała" mówi, że chodzi o ciało. Zdanie pod polem mówi, co
  // wpisać — dawne „Ile ważysz Ty, nie sztanga" trener uznał za dziwne.
  sprawdz("karta wagi mówi, co wpisać",
    tekstWagi.includes("waga ciała") && tekstWagi.includes("dzisiejszą wagę")
    && !tekstWagi.includes("sztanga"),
    tekstWagi.replace(/\n/g, " · ").slice(0, 110));
  sprawdz("zdanie o podnoszonych ciężarach nie stoi w karcie wagi",
    !tekstWagi.includes("podniosłeś"), tekstWagi.replace(/\n/g, " · ").slice(0, 90));

  // Zgłoszone z testów: wpisanej wagi nie dało się zatwierdzić — nie było
  // przycisku, a po zapisie (stuknięciem obok) nic się na ekranie nie zmieniało.
  const poleWagi = kartaWagi.locator("input");
  await poleWagi.fill("81.5");
  await kartaWagi.getByRole("button", { name: "Zapisz" }).click();
  await s.waitForTimeout(600);
  const poZapisie = await kartaWagi.innerText();
  sprawdz("wagę zatwierdza przycisk, a zapisana widać od razu",
    poZapisie.includes("81,5 kg") && poZapisie.includes("✓ Zapisano"),
    poZapisie.replace(/\n/g, " · ").slice(0, 90));
  const waga = (await widok()).postep.waga.punkty;
  sprawdz("waga zapisuje się i widać ją u trenera",
    waga.at(-1)?.kg === 81.5, `${waga.length} pomiar(ów), ostatni ${waga.at(-1)?.kg} kg`);
  await poleWagi.fill("8150");
  await kartaWagi.getByRole("button", { name: "Zapisz" }).click();
  sprawdz("waga spoza świata dostaje zdanie przy polu, a nie cichą odmowę",
    (await kartaWagi.innerText()).includes("Wpisz wagę w kilogramach"),
    (await kartaWagi.innerText()).replace(/\n/g, " · ").slice(0, 90));

  // ── 12. kolejka offline nie blokuje się na odrzuconym zadaniu ─────
  // Scenariusz z życia: klient ocenia trening bez zasięgu, a w tym czasie
  // trener wyjmuje jedno z ćwiczeń z planu. Ocena tego ćwiczenia nie da się
  // już zapisać nigdy — i wcześniej zostawała na czele kolejki, blokując
  // wszystko, co klient ocenił po niej.
  await s.click("#wroc-z-postepu");
  const bledyPrzedOffline = bledy.length;
  await kontekst.setOffline(true);
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  await karty.nth(0).getByRole("button", { name: "Za trudne" }).click();
  await karty.nth(1).getByRole("button", { name: "Za trudne" }).click();
  await s.waitForTimeout(400);
  const wKolejce = await s.evaluate(() =>
    JSON.parse(localStorage.getItem(`kolejka-${location.pathname.split("/").pop()}`) || "[]").length);
  sprawdz("bez zasięgu oceny czekają w kolejce", wKolejce === 2, `${wKolejce} zadania`);

  const { zapisany } = await api(`/api/plany/${PLAN}`);
  zapisany.plan.sloty[0].cwiczenieId = null;
  await api(`/api/plany/${PLAN}`, "PUT",
    { plan: zapisany.plan, dataStartu: zapisany.dataStartu, status: zapisany.status });
  // Plan jest u klienta — zmiana trenera dociera do telefonu po zatwierdzeniu
  // (wersja robocza, 10.10.2026). Tu trener zatwierdza od razu.
  await api(`/api/plany/${PLAN}/zatwierdz`, "POST");

  await kontekst.setOffline(false);
  await s.waitForTimeout(2500);
  const poSynchronizacji = await s.evaluate(() =>
    JSON.parse(localStorage.getItem(`kolejka-${location.pathname.split("/").pop()}`) || "[]").length);
  sprawdz("odrzucone zadanie nie blokuje kolejki", poSynchronizacji === 0,
    `${poSynchronizacji} zadań zostało w kolejce`);
  sprawdz("ocena, którą dało się zapisać, doszła do trenera",
    cwiczenie(await widok(), 1, 0).feedback === "za trudne",
    String(cwiczenie(await widok(), 1, 0).feedback));
  // Ten krok celowo rozłącza sieć i celowo wysyła zapis, który serwer musi
  // odrzucić — zgłoszenia przeglądarki z tego okna są spodziewane. Reszta
  // przebiegu dalej ma być czysta.
  bledy.splice(bledyPrzedOffline);

  // ── 13. druga strona pętli: konsola trenera ───────────────────────
  // Ocena z telefonu ma dojść do trenera jako realizacja, nie tylko jako liczba
  // w bazie — inaczej nie ma po czym poznać, że klient w ogóle ćwiczy.
  const uTrenera = await api(`/api/plany/${PLAN}`);
  const realizacja = uTrenera.realizacja ?? uTrenera.zapisany.plan;
  sprawdz("trener widzi ocenę klienta w swoim planie",
    uTrenera.zapisany.plan.sloty[0].tygodnie["1"].feedback === "za łatwe",
    String(uTrenera.zapisany.plan.sloty[0].tygodnie["1"].feedback));
  sprawdz("trener widzi domknięty trening",
    JSON.stringify(realizacja).includes("true"));

  // ── 14. postęp przez dwa cykle ────────────────────────────────────
  // Blok „Przez wszystkie cykle" pokazuje się dopiero od drugiego cyklu, więc
  // jednocyklowe przejście nigdy go nie dotykało. A to jest jedyne miejsce,
  // w którym klient widzi, że przez pół roku coś się w ogóle zmieniło.
  const drugi = await api(`/api/plany/${PLAN}/kopia`, "POST", { wersja: 2 });
  await api(`/api/plany/${drugi.zapisany.id}`, "PUT", {
    plan: drugi.zapisany.plan, dataStartu: null, status: "wysłany",
    zmieniony: drugi.zapisany.zmieniony,
  });
  // Klient podnosi w drugim cyklu więcej niż w pierwszym — trajektoria ma rosnąć.
  await api(`/api/klient/${token}/serie`, "POST",
    { cwiczenieId: "EX-0010", ciezar: 135, powtorzenia: 3 });
  await api(`/api/klient/${token}/odczucie`, "POST",
    { positionId: "D1-S01", tydzien: 1, ciezarWykonany: 115, powtorzeniaWykonane: 5, feedback: "OK" });

  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(600);
  sprawdz("telefon sam przeszedł na nowy cykl",
    (await s.locator("#podtytul .znaczek-cyklu").textContent()) === "Cykl 2",
    await s.locator("#podtytul").innerText());

  await s.click("#pokaz-postep");
  await s.waitForSelector("#ekran-postep:not(.ukryty)");
  await s.waitForTimeout(800);
  const postep = (await s.locator("#postep").innerText()).toLocaleLowerCase("pl");
  sprawdz("ekran postępu pokazuje blok „przez wszystkie cykle”",
    postep.includes("przez wszystkie cykle"),
    postep.split("\n").find((l) => l.includes("cykl")) ?? "brak");
  sprawdz("widać trajektorię 1RM przez cykle",
    /\d+.*→.*\d+/.test(await s.locator("#postep").innerText()),
    (await s.locator("#postep").innerText()).split("\n")
      .find((l) => l.includes("→"))?.slice(0, 60) ?? "brak strzałki");
  await s.click("#wroc-z-postepu");

  // ── 15. czy poprawka w ogóle dociera do klienta ───────────────────
  // Worker odpowiada z cache, żeby aplikacja otwierała się bez zasięgu — ale
  // gdyby na tym poprzestał, plik raz zapisany zostawałby u klienta na zawsze
  // i żadna poprawka nigdy by do niego nie dotarła. Sprawdzamy to jedynym
  // sposobem, który cokolwiek dowodzi: podmieniając plik na dysku.
  const plikAplikacji = join(import.meta.dirname, "..", "public", "klient", "app.js");
  const oryginal = readFileSync(plikAplikacji, "utf-8");
  try {
    writeFileSync(plikAplikacji, `${oryginal}\nwindow.__nowaWersja = true;\n`);

    await s.reload({ waitUntil: "networkidle" });
    await s.waitForTimeout(1200);   // odświeżenie w tle ma zdążyć zapisać
    await s.reload({ waitUntil: "networkidle" });
    await s.waitForTimeout(400);

    const doszlo = await s.evaluate(() => (window as any).__nowaWersja === true);
    sprawdz("nowa wersja aplikacji dociera do klienta z cache",
      doszlo, doszlo ? "przy drugim otwarciu" : "nie doszła wcale");
  } finally {
    writeFileSync(plikAplikacji, oryginal);
  }

  // ── 16. przycisk „wstecz" telefonu ────────────────────────────────
  // Aplikacja przełącza ekrany w miejscu, pod jednym adresem. Dopóki nie
  // zostawiała po sobie śladu w historii, systemowe „wstecz" z otwartego
  // treningu nie wracało do listy dni, tylko wychodziło ze strony — a po
  // dodaniu aplikacji do ekranu głównego po prostu ją zamykało. To ruch,
  // który klient na siłowni wykonuje odruchowo.
  //
  // Druga strona tego samego: aplikacja nie ma prawa zatrzymywać klienta
  // u siebie. „Wstecz" z listy tygodni musi wyjść — pułapka byłaby gorsza
  // od błędu, który to naprawia. Dlatego wchodzimy tu z innej strony,
  // żeby w ogóle było dokąd wyjść.
  const t2 = await kontekst.newPage();
  await t2.goto(`${adres}/klient/manifest.json`, { waitUntil: "load" });
  await t2.goto(`${adres}${sciezka}`, { waitUntil: "networkidle" });
  await t2.waitForSelector("#ekran-tygodnie:not(.ukryty)");

  await t2.goBack({ waitUntil: "load" });
  sprawdz("„wstecz” z listy tygodni wychodzi z aplikacji",
    !t2.url().includes("/k/"), t2.url().replace(adres, ""));

  await t2.goForward({ waitUntil: "networkidle" });
  await t2.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await rozwinTydzien(t2.locator("#tygodnie .tydzien").first());
  await t2.locator("#tygodnie .dzien-kafel").first().click();
  await t2.waitForSelector("#ekran-trening:not(.ukryty)");

  // Tak samo, jak zadziałałby przycisk telefonu — bez pośrednictwa Playwrighta.
  await t2.evaluate(() => history.back());
  const wrocilo = await czekajNa(t2, "#ekran-tygodnie:not(.ukryty)");
  sprawdz("„wstecz” z treningu wraca do listy dni, a nie zamyka aplikacji",
    wrocilo && t2.url().includes("/k/"),
    t2.url().includes("/k/") ? t2.url().replace(adres, "") : "wyszło z aplikacji");

  // Gdy poprzednia kontrola padła, aplikacji nie ma już na ekranie i dalsze
  // „wstecz" nie miałoby czego dotykać. Zamiast zgłaszać przy tym trzy kolejne
  // fałszywe ✓, mówimy wprost, że dalej nie ma po czym chodzić.
  if (!wrocilo) {
    console.log("      dalsze kontrole „wstecz” pomijam — aplikacja wyszła z ekranu");
    doliczBledy(3);
  } else {
    // „W przód" po powrocie: wybranego dnia już nie ma, więc ekran treningu
    // byłby pusty. Zamiast pustki ma zostać lista.
    await t2.evaluate(() => history.forward());
    await t2.waitForTimeout(300);
    sprawdz("„w przód” nie pokazuje treningu bez wybranego dnia",
      await t2.locator("#ekran-tygodnie:not(.ukryty)").count() === 1,
      await t2.locator("#ekran-trening:not(.ukryty)").count() === 1
        ? "pusty ekran treningu" : "lista tygodni");

    // Ekrany poboczne tak samo — postęp klient otwiera częściej niż trening.
    await t2.click("#pokaz-postep");
    await t2.waitForSelector("#ekran-postep:not(.ukryty)");
    await t2.evaluate(() => history.back());
    sprawdz("„wstecz” z postępu też wraca do listy",
      await czekajNa(t2, "#ekran-tygodnie:not(.ukryty)")
        && t2.url().includes("/k/"));

    // Chodzenie po aplikacji nie może puchnąć w historii: gdyby każdy ekran
    // dokładał wpis, klient po kwadransie klikania musiałby dotknąć „wstecz"
    // trzydzieści razy, żeby wyjść.
    const przed = await t2.evaluate(() => history.length);
    for (const gdzie of ["#pokaz-pomiary", "#pokaz-postep", "#pokaz-pomiary"]) {
      await t2.click(gdzie);
      await t2.waitForTimeout(150);
      await t2.evaluate(() => history.back());
      await t2.waitForTimeout(150);
    }
    const po = await t2.evaluate(() => history.length);
    sprawdz("chodzenie po ekranach nie zapycha historii", po === przed,
      `${przed} → ${po} wpisów`);
  }
  await t2.close();

  // ── 17. oddech i bieg ─────────────────────────────────────────────
  // Praca obok siłowni: drabina oddechowa i sześciotygodniowy plan biegowy.
  // Matematyka obu ma testy w silniku, ale **cała droga od trenera do telefonu
  // nie była dotąd przejechana ani razu** — ani trasa `/moduly`, ani ekran.
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  sprawdz("bez modułów przycisk „Oddech i bieg” milczy",
    await s.locator("#pokaz-moduly.ukryty").count() === 1);

  const biezacyPlan = (await widok()).planId;
  await api(`/api/plany/${biezacyPlan}/moduly`, "PUT", {
    oddech: { twot: 28, przeciwwskazania: false },
    bieg: { wiek: 34, dystansTestowy: 3, czasTestowy: 18, jednostekWTygodniu: 3 },
  });
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForSelector("#pokaz-moduly:not(.ukryty)", { timeout: 3000 });
  await s.click("#pokaz-moduly");
  await s.waitForSelector("#ekran-moduly:not(.ukryty)");

  // Tytuły modułów idą przez `text-transform: uppercase`, więc porównanie
  // z tekstem źródłowym odpowiadałoby na pytanie o kod, a nie o ekran.
  const modulyNaEkranie = async () =>
    (await s.locator("#moduly").innerText()).toLocaleLowerCase("pl");

  const moduly = await modulyNaEkranie();
  sprawdz("klient widzi dawkę oddechową",
    moduly.includes("oddech") && /rozgrzewka|praca|wyciszenie/.test(moduly),
    moduly.split("\n").find((l) => l.includes("·"))?.slice(0, 60) ?? "brak");
  sprawdz("klient widzi sześć tygodni biegu",
    (moduly.match(/bieg · tydzień/g) ?? []).length === 6,
    `${(moduly.match(/bieg · tydzień/g) ?? []).length} tygodni`);
  sprawdz("tydzień czwarty jest oznaczony jako lżejszy",
    moduly.includes("(lżejszy)"));
  sprawdz("przy podanym wieku widać tętno — orientacyjnie",
    /tętno orientacyjnie \d+–\d+/.test(moduly),
    moduly.split("\n").find((l) => l.includes("tętno"))?.slice(0, 60) ?? "brak");
  // Od 27.09.2026: stały zestaw (spokojny, progowy, długie…), rozpiska na
  // tempie i czasie; oddech z techniką przy każdym kroku (trener: „nie
  // wiadomo, o co chodzi").
  sprawdz("bieg rozpisany na tempie i czasie, z nazwami jednostek",
    moduly.includes("bieg progowy") && moduly.includes("długie wybieganie")
    && /\d:\d\d \/km/.test(moduly) && moduly.includes("w tempie progowym"),
    moduly.split("\n").filter((l) => l.includes("/km")).slice(0, 2).join(" | "));
  sprawdz("oddech: przy każdym kroku, jak go zrobić, i kiedy przerwać",
    moduly.includes("breathe light:") && moduly.includes("bezdech w marszu:")
    && moduly.includes("kadencja 4–6:") && moduly.includes("przerwij, gdy")
    && moduly.includes("jak zmierzyć twot") && moduly.includes("twój wynik twot: 28 s"),
    moduly.split("\n").find((l) => l.includes("breathe light"))?.slice(0, 70) ?? "brak");

  // Wiek i zmierzone HR max to pola, których trener bardzo często nie ma.
  // Bez żadnego z nich tętna nie da się policzyć — i na telefonie wyświetlało
  // się wtedy „null–null ud/min", bo warunek stał na obiekcie strefy zamiast
  // na liczbie. Reszta planu biegowego jest wtedy nadal poprawna.
  await api(`/api/plany/${biezacyPlan}/moduly`, "PUT", {
    bieg: { wiek: null, hrMaxZmierzone: null, dystansTestowy: 3, czasTestowy: 18,
      jednostekWTygodniu: 3 },
  });
  await s.reload({ waitUntil: "networkidle" });
  await s.click("#pokaz-moduly");
  await s.waitForSelector("#ekran-moduly:not(.ukryty)");
  const bezWieku = await modulyNaEkranie();
  sprawdz("bez wieku i tętna nie pokazujemy „null”",
    !/null|undefined|nan\b/.test(bezWieku),
    bezWieku.split("\n").find((l) => /null|undefined|nan\b/.test(l))?.slice(0, 60) ?? "czysto");
  sprawdz("plan biegowy bez tętna dalej ma treść",
    (bezWieku.match(/bieg · tydzień/g) ?? []).length === 6 && /\d+ min/.test(bezWieku),
    `${(bezWieku.match(/bieg · tydzień/g) ?? []).length} tygodni`);

  // Trasa `/moduly` zapisywała dotąd cokolwiek, co przyszło.
  const smieci = await fetch(`${adres}/api/plany/${biezacyPlan}/moduly`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ oddech: "trzydzieści sekund" }),
  });
  sprawdz("tekst zamiast wyniku testu jest odrzucany", smieci.status === 400,
    `kod ${smieci.status}`);

  // ── 18. trener poprawia plan, klient stoi na siłowni ──────────────
  //
  // Cofnięcie planu do szkicu to zwykła czynność: trener otwiera cykl, żeby go
  // poprawić. Do tej pory kosztowało to klienta dwie rzeczy naraz. Serwer
  // odmawiał zapisów kodem 409, a kolejka w telefonie traktuje 4xx jako „tego
  // nigdy się nie uda zapisać" i **wyrzucała oceny z odbytego treningu**.
  // Oceny z treningu sprzed cofnięcia muszą dojść do trenera, choć sam plan
  // (od 01.11.2026) znika z telefonu.
  const planTeraz = (await widok()).planId;
  const przedZmiana = await api(`/api/plany/${planTeraz}`);

  // Poprzednia sekcja zostawiła aplikację na ekranie „Oddech i bieg".
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");

  const bledyPrzedSzkicem = bledy.length;
  await kontekst.setOffline(true);
  await rozwinWszystkieTygodnie(s);
  await s.locator("#tygodnie .dzien-kafel").nth(1).click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  await s.locator("#cwiczenia .cwiczenie").first()
    .getByRole("button", { name: "Za łatwe" }).click();
  await s.locator(".okienko").getByRole("button", { name: "Oznacz „za łatwe”" }).click();
  await s.waitForTimeout(400);

  await api(`/api/plany/${planTeraz}`, "PUT", {
    plan: przedZmiana.zapisany.plan, dataStartu: przedZmiana.zapisany.dataStartu,
    status: "szkic",
  });

  await kontekst.setOffline(false);
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(1500);

  // Od 01.11.2026 plan w szkicu znika z telefonu całkiem (trener: „po zmianie
  // statusu z »wysłany« na »szkic« klient ma tracić widok tego planu całkiem”).
  const tekstSzkicu = await s.locator("body").innerText();
  sprawdz("plan w szkicu: telefon nie pokazuje planu, tylko „Trener przygotowuje Twój plan”",
    /Trener przygotowuje Twój plan/.test(tekstSzkicu) && await s.locator("#tygodnie .tydzien").count() === 0
      && await s.evaluate(() => localStorage.getItem(`widok-${location.pathname.split("/").pop()}`)) === null,
    tekstSzkicu.replace(/\n/g, " ").slice(0, 120));

  const wKolejcePoSzkicu = await s.evaluate(() =>
    JSON.parse(localStorage.getItem(`kolejka-${location.pathname.split("/").pop()}`) || "[]").length);
  sprawdz("zaległa ocena nie zostaje w kolejce", wKolejcePoSzkicu === 0,
    `${wKolejcePoSzkicu} zadań`);

  const poSzkicu = await api(`/api/plany/${planTeraz}`);
  sprawdz("ocena z odbytego treningu doszła do trenera",
    poSzkicu.zapisany.wykonania.some((w: any) => w.feedback === "za łatwe"),
    `${poSzkicu.zapisany.wykonania.length} wykonań w bazie`);
  await api(`/api/plany/${planTeraz}`, "PUT", {
    plan: przedZmiana.zapisany.plan, dataStartu: przedZmiana.zapisany.dataStartu,
    status: "wysłany",
  });
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(500);
  sprawdz("po ponownym wysłaniu plan wraca na telefon",
    await s.locator("#tygodnie .tydzien").count() === 6);

  // Ten krok celowo rozłącza sieć, więc zgłoszenie przeglądarki o braku
  // połączenia jest spodziewane. Czyścimy je dopiero tutaj — przy sprzątaniu
  // od razu po kontrolach błąd dolatywał już po nim i psuł podsumowanie.
  bledy.splice(bledyPrzedSzkicem);

  // ── 19. podmiana ćwiczenia w przerobionym tygodniu ────────────────
  //
  // Slot trzyma jedno ćwiczenie na cały cykl, więc podmiana w środku opisuje
  // nową nazwą także tygodnie już zrobione. Kilogramy z nich nie mogą stać
  // pod cudzą nazwą — ale i nie mogą po prostu zniknąć, bo to jest własna
  // historia klienta. Wracają jako wpis do odczytu, pod prawdziwą nazwą.
  const planDoPodmiany = (await widok()).planId;
  const stanPrzed = await api(`/api/plany/${planDoPodmiany}`);
  const slotPierwszy = stanPrzed.zapisany.plan.sloty
    .find((s: any) => s.cwiczenieId)!;

  await api(`/api/klient/${sciezka.replace("/k/", "")}/odczucie`, "POST", {
    planId: planDoPodmiany, positionId: slotPierwszy.positionId, tydzien: 1,
    feedback: "OK", ciezarWykonany: 88, powtorzeniaWykonane: 6,
  });

  const zPodmiana = (await api(`/api/plany/${planDoPodmiany}`)).zapisany;
  const staraNazwa = (await api("/api/cwiczenia"))
    .find((c: any) => c.id === slotPierwszy.cwiczenieId)!.nazwa;
  const slot = zPodmiana.plan.sloty.find((s: any) => s.positionId === slotPierwszy.positionId)!;
  slot.cwiczenieId = "EX-0013";
  for (const tydzien of [2, 3, 4, 5, 6]) delete slot.tygodnie[tydzien];
  await api(`/api/plany/${planDoPodmiany}`, "PUT", {
    plan: zPodmiana.plan, dataStartu: zPodmiana.dataStartu, status: "wysłany",
    zmieniony: zPodmiana.zmieniony,
  });
  await api(`/api/plany/${planDoPodmiany}/zatwierdz`, "POST");

  await s.reload({ waitUntil: "networkidle" });
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  await s.waitForTimeout(400);

  const slad = await s.locator("#cwiczenia .wczesniej").first().innerText()
    .catch(() => "");
  sprawdz("klient widzi, co robił w tym miejscu przed podmianą",
    slad.includes(staraNazwa) && /88/.test(slad), slad.replace(/\s+/g, " ").slice(0, 70));

  const polaPierwszego = s.locator("#cwiczenia .cwiczenie").first()
    .locator(".wykonanie-pola input");
  sprawdz("pola nowego ćwiczenia zostają puste",
    await polaPierwszego.count() === 0 || await polaPierwszego.nth(0).inputValue() === "",
    await polaPierwszego.count() ? await polaPierwszego.nth(0).inputValue() : "pola zwinięte");

  // ── 20. domknięcie cyklu ──────────────────────────────────────────
  //
  // Ostatni trening kończył się dotąd tak samo jak każdy inny: lista samych
  // ptaszków i cisza. Klient zostawał bez odpowiedzi na pytanie „i co teraz",
  // a trener — bez sygnału, że ma pisać kolejny cykl. Sprawdzone: klient
  // z kompletem domkniętych treningów nie pojawiał się w panelu „wymaga
  // uwagi" ani razu, bo powody końca cyklu liczą się z daty startu, a ta
  // bywa pusta.
  const planDomykany = (await widok()).planId;
  sprawdz("przed końcem cyklu domknięcie milczy",
    await s.locator("#baner-koniec.ukryty").count() === 1);

  const doOdhaczenia = (await api(`/api/plany/${planDomykany}`)).zapisany.plan.sloty
    .filter((s: any) => s.cwiczenieId);
  const dniPlanu = [...new Set(doOdhaczenia.map((s: any) => s.dzien))] as number[];
  for (let tydzien = 1; tydzien <= 6; tydzien++) {
    for (const dzien of dniPlanu) {
      await api(`/api/klient/${sciezka.replace("/k/", "")}/dzien`, "POST",
        { planId: planDomykany, dzien, tydzien });
    }
  }

  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(800);
  const domkniecie = await s.locator("#baner-koniec:not(.ukryty)").innerText().catch(() => "");
  sprawdz("po ostatnim treningu klient wie, że skończył",
    domkniecie.toLocaleLowerCase("pl").includes("cykl zrobiony"),
    domkniecie.replace(/\s+/g, " ").slice(0, 60));
  sprawdz("i wie, co dalej — bez szukania nowego linku",
    /ten sam link/i.test(domkniecie));

  const wUwadze = await api("/api/uwaga");
  sprawdz("trener widzi, że jest komu napisać nowy cykl",
    wUwadze.some((w: any) => w.powody.some((p: any) => p.rodzaj === "zrobiony")),
    JSON.stringify(wUwadze.flatMap((w: any) => w.powody.map((p: any) => p.rodzaj))));

  // ── 20b. zakończony cykl: komunikat zamiast planu (02.01.2027) ────
  // Trener: „jak zakończy cykl, to nie widzi dalej podglądu planu, tylko coś
  // w tym stylu” (jak „Trener przygotowuje Twój plan” przy szkicu).
  {
    const widac = async () => (await s.locator("body").innerText()).replace(/\s+/g, " ").trim();
    const samKomunikat = async () => /^Cześć \S+! Ten cykl jest już zakończony, a trener przygotowuje Twój kolejny plan\./.test(
      (await s.locator("#cykl-zakonczony").innerText()).replace(/\s+/g, " ").trim())
      && !(await s.locator("#tygodnie").isVisible()) && await s.locator("#tygodnie .tydzien").count() === 0
      && !(await s.locator("#zakoncz-cykl").isVisible()) && !(await s.locator("#pokaz-postep").isVisible());
    const zPlanem = async () => await s.locator("#tygodnie .tydzien").count() === 6 && !(await s.locator("#cykl-zakonczony").isVisible());
    sprawdz("po ostatnim treningu plan dalej widać, a pod tygodniami „Masz już wszystko wpisane? — Zakończ cykl”",
      await zPlanem() && /Masz już wszystko wpisane\?/.test(await s.locator("#koniec-cyklu-klienta").innerText()));
    await s.locator("#zakoncz-cykl").click();
    const pytanie = await s.locator(".okienko").innerText();
    await s.locator(".okienko").getByRole("button", { name: "Nie, wracam do planu" }).click();
    const zostal = await zPlanem();
    await s.locator("#zakoncz-cykl").click();
    await s.locator(".okienko").getByRole("button", { name: "Tak, zakończ cykl" }).click();
    await s.waitForTimeout(700);
    sprawdz("klient kończy cykl (z pytaniem) — od razu znika plan, zostaje „Ten cykl jest już zakończony…”",
      /nie będzie tu widać treningów/.test(pytanie) && zostal && await samKomunikat()
        && (await api(`/api/plany/${planDomykany}`)).zapisany.status === "zakończony", (await widac()).slice(0, 200));
    await s.reload({ waitUntil: "networkidle" });
    const poOdswiezeniu = await samKomunikat();
    // Bez internetu i z zaległymi wpisami — `przeglad-zapisu.ts`.
    sprawdz("komunikat zostaje po ponownym otwarciu", poOdswiezeniu);
    const status = async (jaki: string) => {
      const { zapisany: z } = await api(`/api/plany/${planDomykany}`);
      await api(`/api/plany/${planDomykany}`, "PUT", { plan: z.plan, dataStartu: z.dataStartu, status: jaki });
      await s.reload({ waitUntil: "networkidle" });
      await s.waitForTimeout(500);
    };
    await status("wysłany");
    const wrocil = await zPlanem();
    await status("zakończony");
    const przezTrenera = await samKomunikat();
    await status("wysłany");
    sprawdz("status „wysłany” przywraca plan; cykl zakończony przez trenera pokazuje to samo", wrocil && przezTrenera && await zPlanem(),
      `${wrocil} · ${przezTrenera}`);
  }

  // ── 21. plan, którego trener nie wypełnił ─────────────────────────
  //
  // Wszystkie sekcje powyżej sieją plan **z progresją**, więc żadna nie
  // dotykała drogi, którą trener idzie naprawdę: wybiera ćwiczenia, wpisuje
  // serie maksymalne i wysyła. Tą drogą bój główny trafiał na telefon jako
  // `1 × 6` — jedna seria. Zgłoszone z prawdziwego użycia, nie z testu.
  const GOLY = "goly-plan";
  await api("/api/plany", "POST", { klient: GOLY, wersja: 1 });
  const idGolego = (await api("/api/plany")).find((p: any) => p.klient === GOLY).id;
  const golyPlan = (await api(`/api/plany/${idGolego}`)).zapisany.plan;
  golyPlan.sloty[0].cwiczenieId = "EX-0010";   // A1. bój główny
  golyPlan.sloty[1].cwiczenieId = "EX-0016";   // B1. akcesorium
  // B2 — druga połowa superserii i ćwiczenie na masie ciała naraz. Obie te
  // rzeczy sprawdza sekcja 22; tu wystarczy je postawić w planie.
  golyPlan.sloty[2].cwiczenieId = "EX-0050";   // B2. Dead bug straight legs
  golyPlan.serieMaksymalne = [
    { cwiczenieId: "EX-0010", ciezar: 120, powtorzenia: 3 },
    { cwiczenieId: "EX-0016", ciezar: 70, powtorzenia: 5 },
  ];
  /*
   * TOP SET przy akcesorium w B1 — nie przy pierwszym wierszu dnia.
   *
   * Trener stawia TOP SET kliknięciem, przy tym ćwiczeniu, przy którym chce.
   * Na telefonie ma się wtedy pojawić właśnie to ćwiczenie; wcześniej TOP SET
   * brał ćwiczenie z pierwszego wiersza i tylko wtedy, gdy stało tam coś
   * złożonego, więc takiego układu nie dało się nawet zapisać.
   */
  //
  // RPE wpisane wprost w T1: szablon w pierwszym tygodniu TOP SETU nie
  // przewiduje (tak jest w arkuszach), a wpisana liczba ma to przebijać.
  // Klient otwiera właśnie T1, więc ta kontrola sprawdza obie rzeczy naraz.
  //
  // Od 27.09.2026 TOP SETÓW w dniu może być kilka — tu dwa: przy boju w A1
  // i przy wiosłowaniu w B1, każdy z RPE wpisanym na T1.
  golyPlan.topSety = [
    ...golyPlan.topSety.filter((t: any) => t.dzien !== 1),
    { dzien: 1, wlaczony: true, rpeTygodni: { 1: 7 }, slotPositionId: golyPlan.sloty[0].positionId },
    { dzien: 1, wlaczony: true, rpeTygodni: { 1: 8 }, slotPositionId: golyPlan.sloty[1].positionId },
  ];
  // Żadnej progresji, żadnego wpisanego pola — dokładnie tak, jak wyszedł
  // plan Tomka.
  await api(`/api/plany/${idGolego}`, "PUT",
    { plan: golyPlan, dataStartu: null, status: "wysłany" });
  const golySciezka = (await api(`/api/plany/${idGolego}/link`, "POST")).sciezka;

  await s.goto(`${adres}${golySciezka}`, { waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const schematy = await s.locator("#cwiczenia .kolumna-serie .wartosc").allInnerTexts();

  sprawdz("niewypełniony plan nie każe robić jednej serii",
    schematy.length > 0 && schematy.every((t) => t.trim() !== "1"),
    `serie: ${schematy.join(" | ") || "brak ćwiczeń"}`);

  const pasekTopSetu = await s.locator('#cwiczenia .topset[data-topset="D1-S02"]').innerText()
    .catch(() => "");
  sprawdz("TOP SET postawiony przy akcesorium dochodzi na telefon",
    pasekTopSetu.includes("Barbell row") && /RPE\s*8/.test(pasekTopSetu),
    pasekTopSetu.replace(/\n/g, " ") || "pusto");
  // Każdy TOP SET stoi tuż przed swoim ćwiczeniem, nie nad całym dniem.
  const kolejnoscKart = await s.locator("#cwiczenia .topset, #cwiczenia .cwiczenie").evaluateAll(
    (k: HTMLElement[]) => k.map((e) => (e.dataset.topset ? `TS ${e.dataset.topset}` : e.dataset.position)));
  sprawdz("dwa TOP SETY, każdy przed swoim ćwiczeniem",
    kolejnoscKart.slice(0, 4).join(" · ") === "TS D1-S01 · D1-S01 · TS D1-S02 · D1-S02",
    kolejnoscKart.join(" · "));

  const golyWidok = await api(`/api/klient/${golySciezka.replace("/k/", "")}`);
  const golyBoj = golyWidok.tygodnie[0].dni[0].cwiczenia[0];

  // Rampa (trener, 02.10.2026): przed TOP SETEM przysiadu, z ciężarami
  // z silnika, kończąca się poniżej TOP SETU. Na karcie samego przysiadu już
  // nie — jego pierwsza ciężka seria to TOP SET. Dead bug na masie ciała bez rampy.
  const tsPrzysiadu = golyWidok.tygodnie[0].dni[0].topSety[0];
  const kartaTsPrzysiadu = s.locator('#cwiczenia .topset[data-topset="D1-S01"]');
  // Rampa zwinięta (20.11.2026) — najpierw sprawdzamy, że jest zamknięta, potem ją otwieramy.
  const rampaZwinieta = await kartaTsPrzysiadu.locator("details.rampa:not([open])").count() === 1
    && !(await kartaTsPrzysiadu.locator(".rampa-kroki").isVisible());
  await kartaTsPrzysiadu.locator(".rampa-tytul").click();
  sprawdz("rampa zwinięta jak „Co to jest RPE?”; dotknięcie ją rozwija",
    rampaZwinieta && await kartaTsPrzysiadu.locator(".rampa-kroki").isVisible());
  const rampaListy = await kartaTsPrzysiadu.locator(".rampa").innerText().catch(() => "");
  const krokiListy = await kartaTsPrzysiadu.locator(".rampa-krok").allInnerTexts();
  const ostatniKrok = parseFloat((krokiListy.at(-1) ?? "").replace(",", "."));
  sprawdz("przed TOP SETEM przysiadu rampa z ciężarami, poniżej TOP SETU",
    // 05.10.2026: przy liczbach dopisane „powt.” — wiadomo, że to powtórzenia.
    krokiListy[0] === "lekko × 8–10 powt." && krokiListy.length >= 3
      && krokiListy.every((k) => k.endsWith(" powt."))
      && ostatniKrok > 0 && ostatniKrok < tsPrzysiadu.ciezar && rampaListy.includes("Dalej TOP SET")
      // 02.10.2026: wprost, że chodzi o serie rozgrzewkowe („Tych serii…” było niejasne).
      && rampaListy.includes("Serii rozgrzewkowych nie wpisujesz — zapis zaczyna się od TOP SETU"),
    `${krokiListy.join(" · ")} → TOP SET ${tsPrzysiadu.ciezar}`);
  sprawdz("a nie na karcie samego przysiadu ani przy ćwiczeniu na masie ciała",
    await s.locator('#cwiczenia .cwiczenie[data-position="D1-S01"] .rampa').count() === 0
      && await s.locator('#cwiczenia .cwiczenie[data-position="D1-S03"] .rampa').count() === 0);
  sprawdz("przy TOP SECIE ocena bez „OK” i pole na inny ciężar",
    (await kartaTsPrzysiadu.locator(".ocena-przycisk").allInnerTexts()).join(" | ") === "Za trudne | Za łatwe"
      && await kartaTsPrzysiadu.locator(".inny-ciezar input").count() === 1,
    (await kartaTsPrzysiadu.locator(".oceny").innerText()).replace(/\n/g, " | "));
  sprawdz("bój główny dostaje liczby z szablonu 5.18",
    golyBoj.serie === 6 && golyBoj.powtorzenia === 6 && golyBoj.rpe === 6.5,
    `${golyBoj.serie} × ${golyBoj.powtorzenia} · RPE ${golyBoj.rpe}`);


  /** Licznik pokazuje „2:30" — przeglądarka liczy w sekundach, my też. */
  const sekundy = (t: string) => {
    const [m, sek] = t.split(":").map(Number);
    return (m ?? 0) * 60 + (sek ?? 0);
  };
  // Zakres, nie równość: między kliknięciem a odczytem licznik zdąży tyknąć.
  const wZakresie = (t: string, od: number, doo: number) =>
    sekundy(t) >= od && sekundy(t) <= doo;

  // ── 22. prowadzenie seria po serii ────────────────────────────────
  //
  // Drugi tryb tego samego treningu: jeden panel naraz i licznik przerwy.
  // Plan z sekcji 21 nadaje się do tego najlepiej — ma TOP SET, bój główny
  // i superserię B1/B2, czyli wszystkie trzy rodzaje kroków.
  await s.click("#prowadz");
  await s.waitForSelector("#ekran-seria:not(.ukryty)");

  const panel = s.locator("#panel");
  // Licznik przerw domyślnie wyłączony (24.12.2026) — przycisk pod serią go włącza.
  sprawdz("licznik przerw domyślnie wyłączony — pod serią przycisk „⏱ Włącz licznik przerw” i „ukryj ten przycisk”",
    await panel.locator(".przycisk-przerw", { hasText: "Włącz licznik przerw" }).count() === 1
      && await panel.locator(".przelacznik-przerw .link", { hasText: "ukryj ten przycisk" }).count() === 1);
  await panel.locator(".przycisk-przerw").click();
  sprawdz("…po dotknięciu: „⏱ Licznik przerw: włączony”",
    (await panel.locator(".przycisk-przerw").innerText()).includes("włączony"));
  /** Numer serii z kolumny SERIA: „1 z 6". */
  const seriaNaPanelu = async () => (await panel.locator(".kolumna-seria .wartosc").innerText()
    .catch(() => "")).replace(/\s+/g, " ").trim();
  sprawdz("prowadzenie zaczyna od TOP SETU boju w A1",
    (await panel.innerText()).includes("TOP SET")
    && (await panel.innerText()).includes("Barbell back squat"),
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 70));

  // Panel TOP SETU (02.10.2026): rampa przed nim, pole z ciężarem z planu,
  // ocena bez „OK”. Ocena i inny ciężar idą do trenera i nic więcej.
  sprawdz("panel TOP SETU: rampa, pole z ciężarem z planu, ocena bez „OK”",
    await panel.locator(".rampa").count() === 1
      && Number(await panel.locator(".pola-topsetu input").inputValue()) === tsPrzysiadu.ciezar
      && (await panel.locator(".ocena-przycisk").allInnerTexts()).join(" | ") === "Za trudne | Za łatwe",
    `pole ${await panel.locator(".pola-topsetu input").inputValue()} · `
      + (await panel.locator(".ocena-w-panelu").innerText()).replace(/\n/g, " | "));
  await panel.locator(".ocena-przycisk", { hasText: "Za trudne" }).click();
  await panel.locator(".pola-topsetu input").fill(String(tsPrzysiadu.ciezar - 5));
  const planGolyPrzed = (await api(`/api/plany/${idGolego}`)).wynik.tygodnie[0].sloty
    .map((x: any) => x.ciezar);
  // TOP SET przy boju (coeff 1,0) — przerwa jak po boju: trzy minuty.
  await panel.getByRole("button", { name: "Zrobione" }).click();
  await s.waitForTimeout(600);
  const poTopSecie = await api(`/api/plany/${idGolego}`);
  sprawdz("ocena i inny ciężar TOP SETU idą do trenera, serie robocze bez zmian",
    JSON.stringify(poTopSecie.zapisany.plan.sloty[0].tygodnie?.["1"]?.topSetKlienta)
      === JSON.stringify({ feedback: "za trudne", kg: tsPrzysiadu.ciezar - 5 })
      && JSON.stringify(poTopSecie.wynik.tygodnie[0].sloty.map((x: any) => x.ciezar))
        === JSON.stringify(planGolyPrzed),
    JSON.stringify(poTopSecie.zapisany.plan.sloty[0].tygodnie?.["1"]?.topSetKlienta));
  // 12.11.2026: inny ciężar TOP SETU liczy kolejne TOP SETY, a telefon w T2
  // pokazuje „Ostatnio (T1)” z tym ciężarem.
  const tsT2 = poTopSecie.wynik.tygodnie[1].topSety.find((x: any) => x.positionId === tsPrzysiadu.positionId);
  const tsT2Klienta = (await api(`/api/klient/${golySciezka.replace("/k/", "")}`)).tygodnie[1].dni[0].topSety
    .find((x: any) => x.positionId === tsPrzysiadu.positionId);
  sprawdz("inny ciężar TOP SETU liczy TOP SET w T2; telefon w T2 ma „Ostatnio (T1)” z ciężarem klienta",
    !tsT2 || (JSON.stringify(tsT2.zTopSetuKlienta) === JSON.stringify({ tydzien: 1, kg: tsPrzysiadu.ciezar - 5 })
      && JSON.stringify(tsT2Klienta?.ostatnio) === JSON.stringify({ tydzien: 1, kg: tsPrzysiadu.ciezar - 5, zPlanu: false })),
    `T2: ${tsT2?.ciezar ?? "bez TOP SETU"} · ${JSON.stringify(tsT2Klienta?.ostatnio ?? null)}`);
  await s.waitForSelector("#licznik");
  sprawdz("po serii wchodzi przerwa z odliczaniem",
    wZakresie(await s.locator("#licznik").innerText(), 170, 180),
    await s.locator("#licznik").innerText());

  // „+30 s” ma przedłużać, a nie zaczynać od nowa.
  const przedDolozeniem = await s.locator("#licznik").innerText();
  await panel.getByRole("button", { name: "+30 s" }).click();
  sprawdz("„+30 s” dokłada do trwającej przerwy",
    sekundy(await s.locator("#licznik").innerText()) - sekundy(przedDolozeniem) >= 29,
    `${przedDolozeniem} → ${await s.locator("#licznik").innerText()}`);

  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForSelector("#panel .panel-pola");
  sprawdz("po przerwie wchodzi pierwsza seria boju głównego",
    await seriaNaPanelu() === "1 z 6",
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 60));
  // Trener, 16.10.2026: co robi wpisany ciężar — przy pierwszej serii.
  sprawdz("przy pierwszej serii zdanie, co robi wpisany inny ciężar",
    /Podniosłeś inny ciężar\? Wpisz go — od tej serii policzę resztę planu/
      .test(await panel.locator(".wpisany-ciezar").innerText().catch(() => "")),
    await panel.locator(".wpisany-ciezar").innerText().catch(() => "brak zdania"));

  // Seria wpisana na panelu ma trafić do trenera tą samą drogą, co z listy.
  const polaPanelu = panel.locator(".panel-pola input");
  await polaPanelu.nth(0).fill("100");
  await polaPanelu.nth(1).fill("6");
  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForTimeout(700);
  const poPierwszej = (await api(`/api/klient/${golySciezka.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[0];
  sprawdz("seria z panelu dochodzi do trenera",
    poPierwszej.ciezarWykonany === 100 && poPierwszej.powtorzeniaWykonane === 6,
    `${poPierwszej.ciezarWykonany} kg × ${poPierwszej.powtorzeniaWykonane}`);

  // Bój główny (coeff 1,0) odpoczywa trzy minuty.
  await s.waitForSelector("#licznik");
  sprawdz("przerwa po boju głównym jest dłuższa niż po akcesorium",
    wZakresie(await s.locator("#licznik").innerText(), 170, 180),
    await s.locator("#licznik").innerText());
  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForSelector("#panel .panel-pola");

  // Druga seria lżejsza od pierwszej. Do trenera ma iść najcięższa, bo to ona
  // opisuje, co klient udźwignął — ostatnia jest zwykle najsłabsza.
  await polaPanelu.nth(0).fill("90");
  await polaPanelu.nth(1).fill("6");
  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForTimeout(700);
  const poDrugiej = (await api(`/api/klient/${golySciezka.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[0];
  sprawdz("do 1RM idzie najcięższa seria, nie ostatnia",
    poDrugiej.ciezarWykonany === 100,
    `${poDrugiej.ciezarWykonany} kg`);
  sprawdz("a do trenera trafiają obie serie, nie jedna",
    JSON.stringify(poDrugiej.serieWykonane)
      === JSON.stringify([{ ciezar: 100, powtorzenia: 6 }, { ciezar: 90, powtorzenia: 6 }]),
    JSON.stringify(poDrugiej.serieWykonane));
  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForSelector("#panel .panel-pola");
  // Ocena przy każdej serii (26.09.2026): przed ostatnią tylko „za trudne /
  // za łatwe", bez „OK", i zdanie, że nic nie trzeba klikać.
  sprawdz("przed ostatnią serią ocena bez „OK” i bez obowiązku klikania",
    (await panel.locator(".ocena-w-panelu .ocena-przycisk").allInnerTexts()).join(" | ")
      === "Za trudne | Za łatwe"
    && (await panel.locator(".podpowiedz-oceny").innerText()).startsWith("Jeśli jest OK — nic nie klikaj")
    && (await panel.locator(".podpowiedz-oceny").innerText()).includes("ciężar w kolejnych tygodniach")
    // Zdanie o wpisanym ciężarze tylko przy pierwszej serii — dalej to już wiadomo.
    && await panel.locator(".wpisany-ciezar").count() === 0,
    (await panel.locator(".ocena-w-panelu").innerText().catch(() => "brak")).replace(/\n/g, " | "));
  sprawdz("kafelki serii mają podpis",
    (await panel.locator(".serie-wpisane").innerText()).startsWith("Poprzednie serie:"),
    (await panel.locator(".serie-wpisane").innerText()).replace(/\n/g, " "));
  const wysokosc = async (sel: string) => await panel.locator(sel)
    .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  sprawdz("numer serii jest duży, a RPE drobne",
    await wysokosc(".kolumna-seria .wartosc") === await wysokosc(".kolumna-ciezar .wartosc")
    && await wysokosc(".rpe-linia") < await wysokosc(".kolumna-seria .wartosc") / 2
    // Samo „RPE 6,5" — bez dopisku „3–4 w zapasie" (trener, 24.09).
    && /^RPE [\d,]+$/.test((await panel.locator(".rpe-linia").innerText()).trim()),
    `seria ${await wysokosc(".kolumna-seria .wartosc")}px · RPE ${await wysokosc(".rpe-linia")}px · `
    + `„${await panel.locator(".rpe-linia").innerText()}"`);
  sprawdz("wpisane serie widać na panelu",
    (await panel.locator(".serie-wpisane .chip").allInnerTexts()).join(" ").includes("90"),
    (await panel.locator(".serie-wpisane .chip").allInnerTexts()).join(" | "));

  // Miejsce w treningu przeżywa zamknięcie aplikacji. Na siłowni telefon
  // gaśnie, wypada z kieszeni i bywa zamykany — bez tego klient wracał na
  // początek dnia i nie miał jak trafić tam, gdzie skończył.
  await s.reload({ waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  sprawdz("przerwany trening zaprasza z powrotem, a nie od nowa",
    (await s.locator("#prowadz").innerText()).includes("Wróć"),
    await s.locator("#prowadz").innerText());
  await s.click("#prowadz");
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  sprawdz("prowadzenie wraca w to samo miejsce",
    await seriaNaPanelu() === "3 z 6",
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 60));
  sprawdz("wpisane wcześniej serie przeżyły zamknięcie aplikacji",
    (await panel.locator(".serie-wpisane .chip").allInnerTexts()).length === 2,
    (await panel.locator(".serie-wpisane .chip").allInnerTexts()).join(" | "));

  // Poprawka dowolnej serii, nie tylko pierwszej. Zgłoszone z testów (25.09):
  // po wejściu w zrobione ćwiczenie dało się poprawić tylko serię 1, bo
  // „Zapisz poprawkę" wraca tam, gdzie klient był. Kafelek serii to przycisk.
  await panel.locator(".serie-wpisane button.chip", { hasText: "2:" }).click();
  await s.waitForTimeout(200);
  sprawdz("dotknięcie kafelka „2:” otwiera serię 2 do poprawki",
    await seriaNaPanelu() === "2 z 6"
    && (await panel.innerText()).includes("Ta seria jest już zrobiona")
    && await panel.locator(".serie-wpisane button.chip.biezaca").isDisabled(),
    `${await seriaNaPanelu()} · ${(await panel.locator(".serie-wpisane").innerText()).replace(/\n/g, " ")}`);
  await panel.locator(".przeglad-zrobionej button.link:not(.cofnij-serie)").click();
  await s.waitForTimeout(200);
  sprawdz("„Wróć do” prowadzi z powrotem do serii 3",
    await seriaNaPanelu() === "3 z 6", await seriaNaPanelu());

  // Cofnięcie zrobionej serii (trener, 23.10.2026: „zaznaczyłem je przypadkiem
  // — dodaj możliwość cofania”). Seria wraca do niezrobionych, a jej liczby
  // znikają także u trenera.
  const serieBoju = async () => (await api(`/api/klient/${golySciezka.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[0].serieWykonane;
  await panel.locator(".serie-wpisane button.chip", { hasText: "2:" }).click();
  await s.waitForTimeout(200);
  const cofnijSerieBtn = panel.locator(".przeglad-zrobionej button.cofnij-serie");
  sprawdz("przy zrobionej serii jest „Cofnij — ta seria nie była zrobiona”",
    await cofnijSerieBtn.count() === 1
    && (await cofnijSerieBtn.innerText()).includes("Cofnij — ta seria nie była zrobiona"),
    (await panel.locator(".przeglad-zrobionej").innerText()).replace(/\n/g, " "));
  await cofnijSerieBtn.click();
  const pytanieCofniecia = s.locator(".okienko");
  await pytanieCofniecia.waitFor();
  sprawdz("najpierw pytanie, co zniknie (ćwiczenie, seria, wpisane liczby)",
    (await pytanieCofniecia.innerText()).includes("Cofnąć tę serię?")
    && (await pytanieCofniecia.innerText()).includes("seria 2 z 6")
    && /wpisane .*kg × \d+ powt\./.test(await pytanieCofniecia.innerText()),
    (await pytanieCofniecia.innerText()).replace(/\n/g, " "));
  await pytanieCofniecia.getByRole("button", { name: "Zostaw" }).click();
  await s.waitForTimeout(200);
  sprawdz("„Zostaw” — nic się nie zmienia", (await panel.innerText()).includes("Ta seria jest już zrobiona")
    && (await serieBoju()).length === 2);
  const zrobioneIle = async () => Number(/zrobione (\d+)/.exec(await s.locator("#seria-postep").innerText())?.[1]);
  const zrobionePrzed = await zrobioneIle();
  await cofnijSerieBtn.click();
  await s.locator(".okienko").getByRole("button", { name: "Cofnij serię" }).click();
  await s.waitForTimeout(700);
  const poCofnieciu = await serieBoju();
  sprawdz("cofnięta seria wraca do niezrobionych i stoi na ekranie",
    await seriaNaPanelu() === "2 z 6" && !(await panel.innerText()).includes("już zrobiona")
    && await panel.getByRole("button", { name: "Zakończ serię" }).count() === 1
    && await zrobioneIle() === zrobionePrzed - 1,
    `${await seriaNaPanelu()} · ${await s.locator("#seria-postep").innerText()}`);
  sprawdz("…a jej liczby znikają też u trenera (zostaje seria 1)",
    poCofnieciu.length === 1 && (await panel.locator(".serie-wpisane .chip").count()) === 1,
    JSON.stringify(poCofnieciu));
  // Zrobiona jeszcze raz (te same 90 kg × 6) — dalej jak zwykle, do serii 3.
  await polaPanelu.nth(0).fill("90");
  await polaPanelu.nth(1).fill("6");
  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForTimeout(200);
  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForSelector("#panel .panel-pola");
  sprawdz("po ponownym zrobieniu — seria 2 zapisana, dalej seria 3",
    await seriaNaPanelu() === "3 z 6" && JSON.stringify((await serieBoju())[1]) === '{"ciezar":90,"powtorzenia":6}',
    `${await seriaNaPanelu()} · ${JSON.stringify(await serieBoju())}`);

  // Reszta boju głównego — po niej TOP SET wiosłowania, potem superseria B1/B2.
  for (let i = 3; i <= 6; i++) {
    await panel.getByRole("button", { name: "Zakończ serię" }).click();
    await s.waitForTimeout(150);
    if (await s.locator("#licznik").count() > 0) {
      if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
    }
    if (i < 6) await s.waitForSelector("#panel .panel-pola");
  }
  // Drugi TOP SET dnia stoi przed pracą B1 (27.09.2026), a przy akcesorium
  // (coeff 0,75) odpoczywa się dwie minuty, nie trzy.
  await s.waitForSelector("#panel .topset-panel");
  sprawdz("przed B1 wchodzi jego TOP SET",
    (await panel.innerText()).includes("TOP SET") && (await panel.innerText()).includes("Barbell row"),
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 70));
  await panel.getByRole("button", { name: "Zrobione" }).click();
  await s.waitForSelector("#licznik");
  sprawdz("TOP SET przy akcesorium odpoczywa jak akcesorium — 2 minuty",
    wZakresie(await s.locator("#licznik").innerText(), 110, 120),
    await s.locator("#licznik").innerText());
  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForSelector("#panel .panel-pola");
  sprawdz("po boju głównym wchodzi superseria",
    (await panel.innerText()).includes("superseria B"),
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 60));

  // Gdzie jestem — mapa dnia nad panelem: A1 zrobione, B1 tu.
  const kafel = (etykieta: string) => panel.locator(`.kafel-mapy[data-lp="${etykieta}"]`);
  sprawdz("mapa dnia pokazuje, co zrobione i przy czym stoisz",
    await kafel("A1").getAttribute("class").then((k) => k?.includes("zrobione"))
    && await kafel("B1").getAttribute("class").then((k) => k?.includes("tu")),
    (await panel.locator(".kafel-mapy").allInnerTexts()).join(" "));

  // Kafelki jednej superserii razem, między literami odstęp; TOP SET („TS")
  // stoi w grupie swojego ćwiczenia: TS A1 | TS B1 B2.
  const grupyMapy = await panel.locator(".grupa-mapy").evaluateAll((grupy) =>
    grupy.map((g) => [...g.querySelectorAll<HTMLElement>(".kafel-mapy")]
      .map((k) => k.dataset.lp).join(" ")));
  sprawdz("mapa grupuje kafelki po literze superserii",
    JSON.stringify(grupyMapy) === JSON.stringify(["TS-A1 A1", "TS-B1 B1 B2"]),
    grupyMapy.join(" | "));

  // Wyjście na listę w środku treningu — ma być widać, gdzie się jest.
  await panel.getByRole("button", { name: "Cały dzień na liście" }).click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const kartaA1 = s.locator('#cwiczenia [data-position="D1-S01"]');
  const kartaB1 = s.locator('#cwiczenia [data-position="D1-S02"]');
  sprawdz("na liście dnia widać, gdzie jesteś w treningu",
    (await kartaB1.locator(".stan-prowadzenia").innerText()).includes("Tu jesteś · seria 1 z 3")
    && await kartaB1.evaluate((e) => e.classList.contains("biezace"))
    && (await kartaA1.locator(".stan-prowadzenia").innerText()).includes("zrobione"),
    `A1: ${await kartaA1.locator(".stan-prowadzenia").innerText().catch(() => "—")} · `
    + `B1: ${await kartaB1.locator(".stan-prowadzenia").innerText().catch(() => "—")}`);
  sprawdz("przycisk prowadzenia mówi, dokąd wraca",
    (await s.locator("#prowadz").innerText()).includes("B1."),
    await s.locator("#prowadz").innerText());

  await kartaB1.locator(".stan-prowadzenia").click();
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  sprawdz("„Tu jesteś” wraca do panelu w to samo miejsce",
    await seriaNaPanelu() === "1 z 3" && (await panel.innerText()).includes("superseria B"),
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 70));

  // Powrót do zrobionego ćwiczenia z mapy — do poprawki, bez przerwy,
  // i jednym dotknięciem z powrotem tam, gdzie się skończyło.
  await kafel("A1").click();
  const przeglad = await panel.innerText();
  sprawdz("mapa przenosi do zrobionego ćwiczenia i mówi, że jest zrobione",
    await seriaNaPanelu() === "1 z 6" && przeglad.includes("już zrobiona")
    && przeglad.includes("Zapisz poprawkę"),
    przeglad.replace(/\n/g, " ").slice(0, 110));
  await polaPanelu.nth(0).fill("102.5");
  await panel.getByRole("button", { name: "Zapisz poprawkę" }).click();
  await s.waitForTimeout(600);
  sprawdz("poprawka wraca tam, gdzie się skończyło — bez przerwy",
    await s.locator("#licznik").count() === 0
    && await seriaNaPanelu() === "1 z 3" && (await panel.innerText()).includes("superseria B"),
    (await panel.innerText()).replace(/\n/g, " ").slice(0, 70));
  const bojPoPoprawce = (await api(`/api/klient/${golySciezka.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[0].serieWykonane;
  sprawdz("poprawka trafia do trenera",
    bojPoPoprawce[0]?.ciezar === 102.5 && bojPoPoprawce.length === 6,
    JSON.stringify(bojPoPoprawce.slice(0, 2)));

  // Superseria idzie naprzemiennie i **bez przerwy w środku rundy**: po B1
  // od razu B2, dopiero potem odliczanie. Tak się je robi na sali.
  const pierwszeWRundzie = await panel.locator(".panel-gora .nazwa").innerText();
  // Zgłoszone z testów: przy „9 kg · 10 powt." klient zmienił tylko
  // powtórzenia na 11 i zapisało się „11" bez ciężaru — bo 9 w polu było
  // tylko szarą podpowiedzią. Pola mają stać z prawdziwymi liczbami.
  sprawdz("pierwsza seria ma w polach liczby z planu, nie szare podpowiedzi",
    await polaPanelu.nth(0).inputValue() !== "" && await polaPanelu.nth(1).inputValue() !== "",
    `${await polaPanelu.nth(0).inputValue()} kg × ${await polaPanelu.nth(1).inputValue()}`);
  await polaPanelu.nth(1).fill("9");
  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForTimeout(150);
  sprawdz("między B1 a B2 nie ma przerwy",
    await s.locator("#licznik").count() === 0,
    await s.locator("#licznik").count() === 0 ? "brak licznika" : "licznik jest");
  const drugieWRundzie = await panel.locator(".panel-gora .nazwa").innerText();
  sprawdz("po B1 wchodzi B2, nie druga seria B1",
    pierwszeWRundzie !== drugieWRundzie,
    `${pierwszeWRundzie} → ${drugieWRundzie}`);

  // Zaczęte ćwiczenie nie może wyglądać jak skończone: licznik zamiast zieleni.
  const ramka = async (etykieta: string) =>
    await kafel(etykieta).evaluate((e) => getComputedStyle(e).borderColor);
  sprawdz("zaczęte ćwiczenie ma licznik i nie jest zielone jak zrobione",
    (await kafel("B1").innerText()).includes("1/3")
    && await ramka("B1") !== await ramka("A1"),
    `B1: „${await kafel("B1").innerText()}" ${await ramka("B1")} · A1: ${await ramka("A1")}`);

  // B2 to ćwiczenie na masie ciała — pola na kilogramy nie ma czym wypełnić.
  await s.waitForTimeout(500);
  const wiosloPoZmianie = (await api(`/api/klient/${golySciezka.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[1];
  sprawdz("zmiana samych powtórzeń zostawia ciężar",
    wiosloPoZmianie.serieWykonane[0]?.ciezar === wiosloPoZmianie.ciezar
    && wiosloPoZmianie.serieWykonane[0]?.powtorzenia === 9,
    JSON.stringify(wiosloPoZmianie.serieWykonane[0]));

  sprawdz("przy masie ciała nie ma pola na kilogramy",
    await panel.locator(".panel-pola input").count() === 1,
    `${await panel.locator(".panel-pola input").count()} pola`);

  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForSelector("#licznik");
  sprawdz("przerwa wchodzi dopiero po całej rundzie superserii",
    wZakresie(await s.locator("#licznik").innerText(), 110, 120),
    await s.locator("#licznik").innerText());

  // Przerwa liczona ze znacznika końca, a nie z odejmowania sekundy co
  // tyknięcie. Telefon na siłowni leży zablokowany, a przeglądarka w tle
  // zwalnia licznik albo zatrzymuje go zupełnie — po powrocie ma być prawda.
  await s.reload({ waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.click("#prowadz");
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  sprawdz("przerwa liczy się dalej mimo zamknięcia aplikacji",
    await s.locator("#licznik").count() === 1
    && wZakresie(await s.locator("#licznik").innerText(), 100, 119),
    await s.locator("#licznik").innerText().catch(() => "brak licznika"));

  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();

  // Przeskok w superserii (06.11.2026). Trener: „na karcie B1 i B3 jest 1/3,
  // a w panelu raz seria 1 z 3, raz 2 z 3 — przy przeskakiwaniu po
  // ćwiczeniach”. Stoimy na B1 seria 2; skok do B2 i jej seria 2, potem
  // „dalej” ma wrócić do B1 seria 2, a nie iść do B1 seria 3.
  await kafel("B2").click();
  await s.waitForTimeout(200);
  const poSkoku = await seriaNaPanelu();
  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForTimeout(300);
  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForTimeout(200);
  sprawdz("po skoku do B2 „dalej” wraca do B1 seria 2 — serie ćwiczenia po kolei, licznik na kafelku zgodny",
    poSkoku === "2 z 3" && await seriaNaPanelu() === "2 z 3"
      && (await panel.locator(".panel-gora .nazwa").innerText()) === pierwszeWRundzie
      && (await kafel("B1").innerText()).includes("1/3") && (await kafel("B2").innerText()).includes("2/3"),
    `B2 ${poSkoku} → ${await panel.locator(".panel-gora .nazwa").innerText()} ${await seriaNaPanelu()} · `
      + `${await kafel("B1").innerText()} / ${await kafel("B2").innerText()}`);

  // „⏹ Zakończ trening” pod panelem serii i pod przerwą (18.12.2026) — z pytaniem.
  sprawdz("„⏹ Zakończ trening” w panelu prowadzenia (pod serią albo przerwą)",
    await panel.locator(".zakoncz-z-panelu button").count() === 1);
  await panel.locator(".zakoncz-z-panelu button").click();
  await s.waitForSelector(".okienko");
  const pytanieKonca = await s.locator(".okienko").innerText();
  await s.locator(".okienko button", { hasText: "Wracam do serii" }).click();
  sprawdz("…pyta, ile serii zostało; „Wracam do serii” zostaje w prowadzeniu",
    /Zostało serii: \d+/.test(pytanieKonca) && await s.locator("#ekran-seria:not(.ukryty)").count() === 1,
    pytanieKonca.replace(/\n+/g, " | ").slice(0, 90));

  // Do końca dnia — ostatni panel domyka trening tak samo, jak przycisk
  // na liście.
  for (let i = 0; i < 20; i++) {
    if (await panel.getByRole("button", { name: "Zakończ trening", exact: true }).count() > 0) break;
    if (await s.locator("#licznik").count() > 0) {
      if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
    } else {
      await panel.getByRole("button", { name: "Zakończ serię" }).click();
    }
    await s.waitForTimeout(120);
  }
  sprawdz("ostatni panel domyka trening",
    await panel.getByRole("button", { name: "Zakończ trening", exact: true }).count() === 1
      && await panel.locator(".zakoncz-z-panelu").count() === 0);
  sprawdz("po ostatniej serii nie ma już przerwy",
    await s.locator("#licznik").count() === 0);

  await panel.getByRole("button", { name: "Zakończ trening", exact: true }).click();
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await s.waitForTimeout(500);
  const poProwadzeniu = await api(`/api/klient/${golySciezka.replace("/k/", "")}`);
  sprawdz("trening z prowadzenia jest zakończony",
    poProwadzeniu.tygodnie[0].dni[0].ukonczony === true);

  // Serie z prowadzenia widać też na liście dnia — w jednej linijce, żeby nie
  // zasypywać klienta liczbami. Rozwinięte: wiersz na serię, ale tylko wpisane
  // i jeden pusty na następną, nie cały formularz naraz.
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const kartaBoju = s.locator('#cwiczenia [data-position="D1-S01"]');
  const linijkaBoju = await kartaBoju.locator(".wykonanie-opis").innerText();
  sprawdz("lista pokazuje wszystkie serie w jednej linijce",
    linijkaBoju.includes("Zrobione: 102,5 · 90 · 90 · 90 · 90 · 90 kg × 6"), linijkaBoju);
  sprawdz("po treningu lista pokazuje zapis, a nie formularz na wierzchu",
    await kartaBoju.locator(".wykonanie-pola.ukryty").count() === 1
    && (await kartaBoju.locator(".wykonanie-przelacz").innerText()).includes("edytuj"),
    await kartaBoju.locator(".wykonanie-przelacz").innerText());
  await kartaBoju.locator(".wykonanie-przelacz").click();
  sprawdz("rozwinięte: wiersz na każdą wpisaną serię",
    await kartaBoju.locator(".wiersz-serii").count() === 6,
    `${await kartaBoju.locator(".wiersz-serii").count()} wierszy`);

  // Edycja z listy służy do poprawki — literówka w kilogramach szłaby prosto
  // do propozycji 1RM. Poprawka ma trafić do trenera tą samą drogą.
  const kartaWioslowania = s.locator('#cwiczenia [data-position="D1-S02"]');
  await kartaWioslowania.locator(".wykonanie-przelacz").click();
  const drugiWiersz = kartaWioslowania.locator(".wiersz-serii").nth(1).locator("input");
  await drugiWiersz.nth(1).fill("8");
  await drugiWiersz.nth(1).blur();
  await s.waitForTimeout(600);
  const wioslowanieZListy = (await api(`/api/klient/${golySciezka.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[1];
  sprawdz("poprawka z listy trafia do trenera tą samą drogą",
    wioslowanieZListy.serieWykonane[1]?.powtorzenia === 8
    && wioslowanieZListy.serieWykonane[0]?.powtorzenia === 9,
    JSON.stringify(wioslowanieZListy.serieWykonane));
  await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");

  // Drugi tydzień boju głównego: mniej kilogramów, więcej powtórzeń. Nagłówek
  // karty w postępie ma mówić o sile (1RM), nie o kilogramach na sztandze.
  await api(`/api/klient/${golySciezka.replace("/k/", "")}/odczucie`, "POST",
    { positionId: "D1-S01", tydzien: 2, serie: [{ ciezar: 95, powtorzenia: 8 }] });
  await s.reload({ waitUntil: "networkidle" });
  await s.click("#pokaz-postep");
  await s.waitForSelector("#ekran-postep:not(.ukryty)");
  await s.waitForTimeout(500);
  const kartaPostepuBoju = s.locator("#postep .cwiczenie").filter({ hasText: /barbell back squat/i });
  const naglowekPostepu = await kartaPostepuBoju.first().locator(".modul-poziom").innerText();
  sprawdz("postęp ćwiczenia porównuje 1RM, a nie kilogramy na sztandze",
    /^1RM ≈ [\d,]+ → [\d,]+ kg/.test(naglowekPostepu), naglowekPostepu);
  await s.click("#wroc-z-postepu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");


  // ── 23. start bez serii maksymalnych ──────────────────────────────
  //
  // Druga droga na start cyklu: klient nie robi serii do odmowy, tylko od
  // razu trenuje i dobiera ciężar według RPE. Pierwsza wpisana seria ma się
  // zamienić w 1RM, a z niego w ciężary na cały plan.
  //
  // Wiosłowanie celowo w A1: trener rozstrzygnął 22.09, że bojem głównym nie
  // jest, więc ma tu dostać progresję akcesorium, nie szablon boju.
  const BEZ_MAKSOW = "bez-maksow";
  await api("/api/plany", "POST", { klient: BEZ_MAKSOW, wersja: 1 });
  const idBezMaksow = (await api("/api/plany")).find((p: any) => p.klient === BEZ_MAKSOW).id;
  const planBezMaksow = (await api(`/api/plany/${idBezMaksow}`)).zapisany.plan;
  planBezMaksow.sloty[0].cwiczenieId = "EX-0016";   // A1. Barbell row — bez 1RM
  planBezMaksow.sloty[1].cwiczenieId = "EX-0050";   // B1. Dead bug — masa ciała
  planBezMaksow.sloty[2].cwiczenieId = "EX-0010";   // B2. Barbell back squat — bez 1RM
  await api(`/api/plany/${idBezMaksow}`, "PUT",
    { plan: planBezMaksow, dataStartu: null, status: "wysłany" });
  const sciezkaBezMaksow = (await api(`/api/plany/${idBezMaksow}/link`, "POST")).sciezka;
  const widokBezMaksow = async () =>
    await api(`/api/klient/${sciezkaBezMaksow.replace("/k/", "")}`);

  const wioslowanie = (await widokBezMaksow()).tygodnie[0].dni[0].cwiczenia[0];
  sprawdz("wiosłowanie w A1 dostaje progresję akcesorium, nie boju",
    wioslowanie.serie === 3,
    `${wioslowanie.serie} × ${wioslowanie.powtorzenia} · RPE ${wioslowanie.rpe}`);

  await s.goto(`${adres}${sciezkaBezMaksow}`, { waitUntil: "networkidle" });
  const baner = await s.locator("#pomiary-baner:not(.ukryty)").innerText().catch(() => "");
  sprawdz("bez 1RM klient dostaje dwie drogi na start",
    baner.includes("Zacznij trening od razu") && baner.includes("Najpierw serie maksymalne"),
    baner.replace(/\s+/g, " ").slice(0, 80));
  // Ćwiczenie na masie ciała nie liczy się do brakujących. Liczone razem
  // z nimi nie schodziły nigdy do zera i baner wisiał przez cały cykl.
  sprawdz("ćwiczenie na masie ciała nie liczy się do brakujących ciężarów",
    baner.includes("W 2 ćwiczeniach"),
    (await s.locator("#pomiary-tresc").innerText()).slice(0, 60));

  await s.locator("#rpe-baner summary").click();
  sprawdz("objaśnienie RPE rozwija się przy banerze",
    (await s.locator("#rpe-baner details").innerText()).includes("RPE 8")
    && (await s.locator("#rpe-baner details").innerText()).includes("2 w zapasie"));

  // Baner da się zwinąć do jednej linijki (10.10.2026) — klient, który wybrał
  // już drogę, nie musi mieć całej karty nad listą przy każdym wejściu.
  await s.locator("#pomiary-baner > summary").click();
  const zwiniety = await s.locator("#pomiary-baner").innerText();
  sprawdz("baner „Skąd wziąć ciężary” zwija się do jednej linijki",
    !(await s.locator("#od-razu").isVisible()) && zwiniety.includes("2 do ustalenia"),
    zwiniety.replace(/\s+/g, " ").slice(0, 80));
  await s.reload({ waitUntil: "networkidle" });
  sprawdz("zwinięty baner zostaje zwinięty po ponownym otwarciu",
    await s.locator("#pomiary-baner:not(.ukryty):not([open])").count() === 1);
  await s.locator("#pomiary-baner > summary").click();
  sprawdz("i rozwija się z powrotem tym samym dotknięciem",
    await s.locator("#od-razu").isVisible());

  // Trener, 19.10.2026: „wszystkie te zakładki na górze niech mają X, żeby je
  // usunąć, ale za to na dole wszystkie te informacje w zakładkach na stałe”.
  await s.locator("#info-ciezary > summary").click();
  const naDole = await s.locator("#info-ciezary").innerText();
  sprawdz("„Skąd wziąć ciężary” na stałe w „Więcej”: obie drogi, RPE, powtórzenia przy dobieraniu",
    naDole.includes("Zacznij trening od razu") && naDole.includes("Najpierw serie maksymalne")
      && naDole.includes("Co to jest RPE?") && naDole.includes("wpisz, ile było"),
    naDole.replace(/\s+/g, " ").slice(0, 120));
  await s.locator("#pomiary-usun").click();
  sprawdz("„✕” usuwa kartę „Skąd wziąć ciężary” z góry",
    !(await s.locator("#pomiary-baner").isVisible()) && await s.locator("#info-ciezary").isVisible());
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(400);
  sprawdz("usunięta nie wraca po ponownym otwarciu (w tym cyklu)",
    !(await s.locator("#pomiary-baner").isVisible()));

  // Dalej drogą z „Więcej” — ten sam przycisk co na górze.
  await s.locator("#info-ciezary > summary").click();
  await s.click("#info-od-razu");
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  const panelDoboru = await panel.innerText();
  sprawdz("„zacznij od razu” prowadzi prosto do pierwszej serii",
    panelDoboru.includes("Barbell row") && await seriaNaPanelu() === "1 z 3",
    panelDoboru.replace(/\n/g, " ").slice(0, 60));
  sprawdz("zamiast „— brak 1RM” jest zaproszenie do dobrania ciężaru",
    /dobierz/i.test(panelDoboru) && /mieć jeszcze [\d–]+ w zapasie/.test(panelDoboru)
    && !panelDoboru.includes("brak 1RM"),
    panelDoboru.replace(/\n/g, " ").slice(0, 120));
  // Trener, 10.10.2026: przy „dobierz ciężar” bez „za lekko / za ciężko” —
  // nie ma ciężaru z planu, do którego ocena by się odnosiła.
  // Trener, 13.10.2026: bez zdania o ocenie w jej miejscu — „nie ma sensu na
  // tym panelu, bo i tak nie mamy tutaj tych przycisków”.
  sprawdz("przy dobieraniu ciężaru nie ma oceny „za lekko / za ciężko” ani zdania o niej",
    await panel.locator(".ocena-w-panelu").count() === 0
      && await panel.locator(".wpisany-ciezar").count() === 0
      && !/za lekko|za ciężko/i.test(panelDoboru.replace(/Wyszło za lekko\?[^.]*\./, "")),
    panelDoboru.replace(/\n/g, " ").slice(0, 200));

  await polaPanelu.nth(0).fill("60");
  await polaPanelu.nth(1).fill(String(wioslowanie.powtorzenia));
  await panel.getByRole("button", { name: "Zakończ serię" }).click();
  await s.waitForTimeout(700);

  const poKalibracji = (await api(`/api/plany/${idBezMaksow}`));
  const wpisKalibracji = poKalibracji.zapisany.plan.serieMaksymalne
    .find((x: any) => x.cwiczenieId === "EX-0016");
  sprawdz("pierwsza seria ustala 1RM, z opisem skąd",
    wpisKalibracji?.kalibracja?.ciezar === 60,
    JSON.stringify(wpisKalibracji ?? null).slice(0, 90));
  const ciezaryCyklu = poKalibracji.wynik.tygodnie.map((t: any) => t.sloty[0].ciezar);
  sprawdz("z jednej serii liczy się cały cykl",
    ciezaryCyklu.every((c: unknown) => typeof c === "number"),
    ciezaryCyklu.join(" · "));

  if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
  await s.waitForSelector("#panel .panel-pola");
  const drugaSeria = await panel.innerText();
  sprawdz("druga seria ma już ciężar — ten, który klient podniósł",
    drugaSeria.includes("60 kg") && await seriaNaPanelu() === "2 z 3",
    drugaSeria.replace(/\n/g, " ").slice(0, 70));
  sprawdz("gdy ciężar już jest, ocena „za trudne / za łatwe” wraca",
    await panel.locator(".ocena-w-panelu .ocena-przycisk").count() === 2);
  sprawdz("i mówi, skąd go wzięła",
    drugaSeria.includes("Policzone z Twojej serii"),
    await panel.locator(".kalibracja").innerText().catch(() => "brak notki"));
  sprawdz("instrukcja doboru znika, gdy ciężar już jest",
    !drugaSeria.includes("Weź taki ciężar"),
    drugaSeria.includes("Weź taki ciężar") ? "instrukcja dalej wisi" : "czysto");

  // To samo z listy dnia — tak to wyszło na żywym planie: seria wpisana
  // w „co poszło", a instrukcja doboru i napis „dobierz ciężar" wiszą dalej,
  // bo zapis z listy celowo nie przerysowuje ekranu.
  await s.click("#wroc-z-serii");
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const kartaPrzysiadu = () => s.locator('#cwiczenia [data-position="D1-S03"]');
  sprawdz("„Jak trenować” w dniu z „dobierz” mówi, że z pierwszej serii liczy się reszta planu",
    /Wyjątek: „dobierz”.*Z pierwszej wpisanej serii policzę go na resztę planu/
      .test((await s.locator("#jak-trenowac").textContent()) ?? ""));
  sprawdz("na liście ćwiczenie bez ciężaru ma instrukcję i pola na wierzchu",
    (await kartaPrzysiadu().innerText()).includes("Weź taki ciężar")
    && await kartaPrzysiadu().locator(".wykonanie-pola:not(.ukryty) input").count() > 0,
    (await kartaPrzysiadu().innerText()).replace(/\n/g, " ").slice(0, 80));
  const przysiad = (await widokBezMaksow()).tygodnie[0].dni[0].cwiczenia
    .find((c: any) => c.positionId === "D1-S03");
  // Wiersz na każdą serię z planu i żadnych szarych liczb w polach. Zgłoszone
  // z testów: niepełna seria i pusty wiersz z podpowiedziami wyglądały jak dwie
  // zapisane serie przy trzech w planie.
  sprawdz("wierszy tyle, ile serii w planie",
    await kartaPrzysiadu().locator(".wiersz-serii").count() === przysiad.serie,
    `${await kartaPrzysiadu().locator(".wiersz-serii").count()} wierszy przy ${przysiad.serie} seriach`);
  const podpowiedzi = await kartaPrzysiadu().locator(".wiersz-serii input")
    .evaluateAll((pola) => pola.map((p) => (p as HTMLInputElement).placeholder));
  sprawdz("puste pole nie udaje liczby",
    podpowiedzi.every((p) => !/\d/.test(p)), podpowiedzi.join(" "));

  // Sam ciężar, bez powtórzeń — tak, jak wyszło na planie Marka X przy B2.
  // Seria ma być widać jako niepełną i ma być powiedziane, czego brakuje.
  const polaPrzysiadu = kartaPrzysiadu().locator(".wykonanie-pola input");
  await polaPrzysiadu.nth(0).fill("80");
  await polaPrzysiadu.nth(0).blur();
  await s.waitForTimeout(700);
  const polowka = await kartaPrzysiadu().innerText();
  sprawdz("seria bez powtórzeń jest widać jako niepełna",
    polowka.includes("Zrobione: 80 kg") && polowka.includes("Dopisz powtórzenia"),
    polowka.replace(/\n/g, " ").slice(0, 120));

  await polaPrzysiadu.nth(1).fill(String(przysiad.powtorzenia));
  await polaPrzysiadu.nth(1).blur();
  await s.waitForTimeout(800);
  const poWpisie = await kartaPrzysiadu().innerText();
  sprawdz("po wpisaniu serii na liście instrukcja znika bez wychodzenia z ekranu",
    !poWpisie.includes("Weź taki ciężar") && !/dobierz/i.test(poWpisie),
    poWpisie.replace(/\n/g, " ").slice(0, 90));
  sprawdz("a w jej miejscu jest policzony ciężar",
    poWpisie.includes("80 kg") && poWpisie.includes("Policzone z Twojej serii"),
    poWpisie.replace(/\n/g, " ").slice(0, 90));

  await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  sprawdz("po kalibracji baner o brakujących ciężarach znika",
    await s.locator("#pomiary-baner.ukryty").count() === 1);

  await s.click("#pokaz-pomiary");
  await s.waitForSelector("#ekran-pomiary:not(.ukryty)");
  const pomiarWioslowania = await s.locator("#pomiary .pomiar").first().innerText();
  sprawdz("na ekranie serii maksymalnych widać, skąd jest 1RM",
    pomiarWioslowania.includes("Policzone z Twojej serii na treningu"),
    pomiarWioslowania.replace(/\n/g, " ").slice(0, 90));
  sprawdz("a pola nie udają serii, której nie było",
    await s.locator("#pomiary .pomiar").first().locator("input").first().inputValue() === "",
    await s.locator("#pomiary .pomiar").first().locator("input").first().inputValue());

  // Trener 02.10.2026: 1RM z treningu stało w kolumnie obok pustych pól, jakby
  // z nich wyszło, a seria wpisana „na próbę” i wyczyszczona kasowała je na dobre.
  const kartaKalibracji = s.locator("#pomiary .pomiar").first();
  const idKalibracji = await kartaKalibracji.getAttribute("data-cwiczenie");
  const pomiarZ = async () => (await widokBezMaksow()).doZmierzenia
    .find((p: any) => p.cwiczenieId === idKalibracji);
  const kalibrowany = await pomiarZ();
  sprawdz("1RM z treningu stoi nad polami, a kolumna obok pustych pól jest pusta",
    (await kartaKalibracji.locator(".obecne-1rm").innerText()).includes(`${String(kalibrowany.oneRM).replace(".", ",")} kg`)
      && await kartaKalibracji.locator(".rm").innerText() === "—",
    (await kartaKalibracji.locator(".obecne-1rm").innerText()).replace(/\n/g, " ")
      + " · kolumna: " + await kartaKalibracji.locator(".rm").innerText());
  const polaKalibracji = kartaKalibracji.locator("input");
  await polaKalibracji.nth(0).fill("100");
  await polaKalibracji.nth(1).fill("5");
  await polaKalibracji.nth(1).blur();
  await s.waitForTimeout(600);
  sprawdz("seria „na próbę” bez „Zapisz” nie rusza 1RM z treningu",
    (await pomiarZ()).kalibracja?.ciezar === kalibrowany.kalibracja.ciezar
      && (await kartaKalibracji.locator(".notka-pomiaru").innerText()).includes("zastąpi 1RM z treningu"),
    await kartaKalibracji.locator(".notka-pomiaru").innerText());
  await kartaKalibracji.locator(".zapisz-pomiar").click();
  await s.waitForTimeout(800);
  const zSeria = await pomiarZ();
  const kartaPoZapisie = s.locator(`#pomiary .pomiar[data-cwiczenie="${idKalibracji}"]`);
  sprawdz("po „Zapisz” plan liczy z serii, a pod spodem widać, co wróci po usunięciu",
    zSeria.ciezar === 100 && zSeria.oneRM !== kalibrowany.oneRM
      && (await kartaPoZapisie.locator(".usun-pomiar").innerText()).includes("wróci 1RM z treningu"),
    `${zSeria.ciezar}×${zSeria.powtorzenia} → ${zSeria.oneRM} · `
      + await kartaPoZapisie.locator(".usun-pomiar").innerText().catch(() => "brak „Usuń”"));
  await kartaPoZapisie.locator(".usun-pomiar").click();
  await s.waitForTimeout(800);
  const poUsunieciu = await pomiarZ();
  sprawdz("„Usuń serię” przywraca 1RM z treningu",
    poUsunieciu.oneRM === kalibrowany.oneRM && poUsunieciu.kalibracja?.ciezar === kalibrowany.kalibracja.ciezar
      && (await kartaPoZapisie.innerText()).includes("Policzone z Twojej serii na treningu"),
    `1RM ${poUsunieciu.oneRM} (było ${kalibrowany.oneRM})`);


  // ── 24. słaby zasięg nie gubi serii ───────────────────────────────
  //
  // Kolejka wysyła zapisy po kolei. Odpowiedź na pierwszy niesie stan sprzed
  // drugiego — a była przyjmowana jako cały widok, także wtedy, gdy drugi
  // jeszcze czekał. Gdy drugi nie przeszedł (zasięg zgasł), telefon zostawał
  // z widokiem bez serii, którą klient właśnie wpisał, a kolejna seria tego
  // ćwiczenia zapisywała się na tej nieaktualnej liście — i poprzednia
  // przepadała. Na sali ze słabym zasięgiem: zwykła sytuacja.
  await s.click("#wroc-z-pomiarow");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");

  // Zerwane połączenie jest tu celowe — przeglądarka zgłasza je jako błąd
  // ładowania, a to nie jest awaria aplikacji. Tak samo jak w sekcji 12.
  const bledyPrzedZasiegiem = bledy.length;
  let zapisowOdczucia = 0;
  await s.route("**/odczucie", async (trasa) => {
    zapisowOdczucia += 1;
    if (zapisowOdczucia === 1) {                 // pierwszy przechodzi, ale powoli
      await new Promise((r) => setTimeout(r, 900));
      return trasa.continue();
    }
    return trasa.abort();                        // drugi — zasięg zgasł
  });

  const kartaWiosla = s.locator('#cwiczenia [data-position="D1-S01"]');
  const kartaPrzysiaduB2 = s.locator('#cwiczenia [data-position="D1-S03"]');
  const rozwin = async (karta: typeof kartaWiosla) => {
    if (await karta.locator(".wykonanie-pola.ukryty").count() > 0) {
      await karta.locator(".wykonanie-przelacz").click();
    }
  };
  await rozwin(kartaWiosla);
  const wiosloDruga = kartaWiosla.locator(".wiersz-serii").nth(1).locator("input");
  await wiosloDruga.nth(0).fill("62.5");
  await wiosloDruga.nth(1).fill("8");
  await wiosloDruga.nth(1).blur();
  await rozwin(kartaPrzysiaduB2);
  const przysiadDruga = kartaPrzysiaduB2.locator(".wiersz-serii").nth(1).locator("input");
  await przysiadDruga.nth(0).fill("85");
  await przysiadDruga.nth(1).fill("6");
  await przysiadDruga.nth(1).blur();
  await s.waitForTimeout(1800);

  // Ekran od nowa — z tego, co telefon ma w pamięci.
  await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const przysiadWPamieci = await kartaPrzysiaduB2.locator(".wykonanie-opis").innerText();
  sprawdz("seria wpisana bez zasięgu zostaje w telefonie",
    przysiadWPamieci.includes("85"), przysiadWPamieci);

  await s.unroute("**/odczucie");
  bledy.splice(bledyPrzedZasiegiem);
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForTimeout(800);
  const poZasiegu = (await widokBezMaksow()).tygodnie[0].dni[0].cwiczenia;
  const wiosloPoZasiegu = poZasiegu.find((c: any) => c.positionId === "D1-S01").serieWykonane;
  const przysiadPoZasiegu = poZasiegu.find((c: any) => c.positionId === "D1-S03").serieWykonane;
  sprawdz("po powrocie zasięgu obie serie są u trenera",
    wiosloPoZasiegu.length === 2 && wiosloPoZasiegu[1].ciezar === 62.5
    && przysiadPoZasiegu.length === 2 && przysiadPoZasiegu[1].ciezar === 85,
    `wiosło ${JSON.stringify(wiosloPoZasiegu)} · przysiad ${JSON.stringify(przysiadPoZasiegu)}`);

  // ── 25. ciężar ustawiany ręcznie, którego trener nie wpisał ────────
  //
  // Zgłoszone przy „Dead bug izo + OH" (od 24.09 „ręczne ustawienie"):
  // w panelu pole kg stało na wierzchu, a na liście w kolumnie ciężaru
  // wisiał napis z BAZY, pola chowały się pod „+ zapisz, co poszło"
  // i wyglądało, że z listy ciężaru wpisać się nie da.
  const RECZNY = "reczny";
  await api("/api/plany", "POST", { klient: RECZNY, wersja: 1 });
  const idRecznego = (await api("/api/plany")).find((p: any) => p.klient === RECZNY).id;
  const planReczny = (await api(`/api/plany/${idRecznego}`)).zapisany.plan;
  planReczny.sloty[0].cwiczenieId = "EX-0010";   // A1. bój główny
  planReczny.sloty[1].cwiczenieId = "EX-0016";   // B1. akcesorium
  planReczny.sloty[2].cwiczenieId = "EX-0049";   // B2. Dead bug izo + OH — ręcznie
  planReczny.serieMaksymalne = [
    { cwiczenieId: "EX-0010", ciezar: 120, powtorzenia: 3 },
    { cwiczenieId: "EX-0016", ciezar: 70, powtorzenia: 5 },
  ];
  await api(`/api/plany/${idRecznego}`, "PUT",
    { plan: planReczny, dataStartu: null, status: "wysłany" });
  const sciezkaRecznego = (await api(`/api/plany/${idRecznego}/link`, "POST")).sciezka;

  await s.goto(`${adres}${sciezkaRecznego}`, { waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const deadBug = s.locator('#cwiczenia [data-position="D1-S03"]');
  await deadBug.scrollIntoViewIfNeeded();
  sprawdz("ręczny ciężar bez wpisu trenera: w kolumnie „dobierz”, nie napis z BAZY",
    (await deadBug.locator(".kolumna-ciezar").innerText()).includes("dobierz")
    && !(await deadBug.innerText()).includes("ręczne ustawienie"),
    (await deadBug.locator(".kolumna-ciezar").innerText()).replace(/\n/g, " "));
  sprawdz("pod spodem jedno zdanie, że ciężar dobiera klient",
    await deadBug.locator(".dobor-wlasny").isVisible());
  const polaDeadBuga = deadBug.locator(".wykonanie-pola");
  sprawdz("pola na kg są na liście od razu, bez szukania „Wpisz serie ręcznie”",
    await polaDeadBuga.isVisible()
    && await polaDeadBuga.locator('input[placeholder="kg"]').count() === 3,
    `${await polaDeadBuga.locator('input[placeholder="kg"]').count()} pól kg`);

  const pierwszy = polaDeadBuga.locator(".wiersz-serii").first().locator("input");
  await pierwszy.nth(0).fill("2");
  await pierwszy.nth(0).blur();
  await pierwszy.nth(1).fill("10");
  await pierwszy.nth(1).blur();
  await s.waitForTimeout(900);
  sprawdz("po pierwszej pełnej serii zdanie znika, a zapis zostaje",
    await deadBug.locator(".dobor-wlasny").count() === 0
    && (await deadBug.locator(".wykonanie-opis").innerText()).includes("2"),
    await deadBug.locator(".wykonanie-opis").innerText());
  const wpisRecznego = (await api(`/api/plany/${idRecznego}`)).zapisany.wykonania
    .find((w: any) => w.positionId === "D1-S03");
  sprawdz("trener dostaje ciężar wpisany na liście",
    wpisRecznego?.serie?.[0]?.ciezar === 2 && wpisRecznego?.serie?.[0]?.powtorzenia === 10,
    JSON.stringify(wpisRecznego?.serie));

  // Z listy prosto do panelu dowolnego ćwiczenia — tu B2, choć A1 i B1
  // nikt jeszcze nie ruszył. W prowadzeniu to samo słowo w kolumnie, a pole
  // kg podpowiada ciężar wpisany przed chwilą na liście — to te same dane.
  const zacznijB2 = deadBug.getByRole("button", { name: "▶ Zacznij to ćwiczenie" });
  sprawdz("każde nietknięte ćwiczenie ma na liście wejście do panelu",
    await zacznijB2.isVisible()
    && await s.locator("#cwiczenia .stan-prowadzenia.start").count() === 3,
    `${await s.locator("#cwiczenia .stan-prowadzenia.start").count()} z 3`);
  await zacznijB2.click();
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  await s.waitForTimeout(300);
  sprawdz("przycisk otwiera panel od razu na tym ćwiczeniu, nie od początku dnia",
    (await s.locator("#panel").innerText()).includes("Dead bug izo + OH")
    && (await s.locator("#panel .kolumna-seria").innerText()).includes("1"),
    (await s.locator("#panel .kolumna-seria").innerText()).replace(/\n/g, " "));
  // Po wpisie na liście ciężar klienta staje się ciężarem tego ćwiczenia —
  // w panelu już nie „dobierz", tylko 2 kg (trener, 26.09.2026).
  sprawdz("w panelu stoi ciężar wybrany na liście, a pole kg go podpowiada",
    (await s.locator("#panel .kolumna-ciezar").innerText()).includes("2")
    && !(await s.locator("#panel .kolumna-ciezar").innerText()).includes("dobierz")
    && await s.locator('#panel .panel-pola input[placeholder="kg"]').inputValue() === "2",
    `${(await s.locator("#panel .kolumna-ciezar").innerText()).replace(/\n/g, " ")} · `
    + `kg: ${await s.locator('#panel .panel-pola input[placeholder="kg"]').inputValue()}`);

  // ── 25b. historia ćwiczenia: „Ostatnio (T1)" ─────────────────────
  //
  // Punkt 5 z listy Base44 (25.09.2026): w T2 przy Dead bugu klient widzi,
  // co wpisał w T1 — na liście i w panelu, tam, gdzie stoi ze sztangą.
  // Przy okazji rozgrzewka dnia I (25.09.2026) — wpisana przez trenera.
  {
    const { zapisany } = await api(`/api/plany/${idRecznego}`);
    zapisany.plan.rozgrzewki = [{ dzien: 1, tekst: "5 min rower\n2 × 10 dead bug",
      film: "https://youtube.com/shorts/fL2C8V9-GVE" }];
    await api(`/api/plany/${idRecznego}`, "PUT", { plan: zapisany.plan, dataStartu: null,
      status: "wysłany", zmieniony: zapisany.zmieniony });
    await api(`/api/plany/${idRecznego}/zatwierdz`, "POST");   // plan u klienta — zmiana po zatwierdzeniu
  }
  await s.goto(`${adres}${sciezkaRecznego}`, { waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").nth(1));
  await s.locator("#tygodnie .tydzien").nth(1).locator(".dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const rozgrzewkaListy = s.locator("#cwiczenia .rozgrzewka");
  sprawdz("rozgrzewka stoi na początku dnia, rozwinięta, wiersz po wierszu",
    await rozgrzewkaListy.getAttribute("open") !== null
    && (await rozgrzewkaListy.locator("li").allInnerTexts()).join(" | ") === "5 min rower | 2 × 10 dead bug",
    (await rozgrzewkaListy.innerText().catch(() => "brak")).replace(/\n/g, " | "));
  // Trener, 16.10.2026: „przycisk film przenosi do YouTube zamiast otwierać
  // film w aplikacji”. Samo otwarcie karty sprawdza przegląd filmu.
  sprawdz("film rozgrzewki z YouTube otwiera się w aplikacji, nie na YouTube",
    await rozgrzewkaListy.locator("button.film-karta").count() === 1
      && await rozgrzewkaListy.locator('a[target="_blank"]').count() === 0);
  const deadBugT2 = s.locator('#cwiczenia [data-position="D1-S03"]');
  // „Jak klient dobierze ciężar w T1, to zostaje do końca planu" (26.09.2026).
  sprawdz("w T2 ciężar z T1 zostaje — „2 kg, jak w T1”, bez „dobierz”",
    (await deadBugT2.locator(".kolumna-ciezar").innerText()).replace(/\s+/g, " ").trim()
      .toLocaleLowerCase("pl") === "ciężar 2 kg jak w t1",
    (await deadBugT2.locator(".kolumna-ciezar").innerText()).replace(/\n/g, " "));
  sprawdz("w T2 na liście stoi, co było w T1",
    (await deadBugT2.locator(".ostatnio").innerText().catch(() => "")) === "Ostatnio (T1): 2 kg × 10",
    await deadBugT2.locator(".ostatnio").innerText().catch(() => "brak linijki"));
  await deadBugT2.getByRole("button", { name: "▶ Zacznij to ćwiczenie" }).click();
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  sprawdz("w pierwszym panelu dnia też jest rozgrzewka",
    await s.locator("#panel .rozgrzewka").isVisible());
  sprawdz("i to samo w panelu, przy sztandze",
    (await s.locator("#panel .ostatnio").innerText().catch(() => "")) === "Ostatnio (T1): 2 kg × 10",
    await s.locator("#panel .ostatnio").innerText().catch(() => "brak linijki"));

  // ── 26. deload i tydzień maksów ───────────────────────────────────
  //
  // Decyzje trenera z 25.09.2026: po sześciu tygodniach deload (jak T6, RPE
  // o 1 niżej, bez TOP SETU), potem maksy — 1 × 1 @ RPE 10 w przysiadzie,
  // wyciskaniu i martwym, wszystkie jednego dnia. Wynik idzie do nowego cyklu.
  const PO_CYKLU = "po-cyklu-tel";
  await api("/api/plany", "POST", { klient: PO_CYKLU, wersja: 1 });
  const idPoCyklu = (await api("/api/plany")).find((p: any) => p.klient === PO_CYKLU).id;
  const planPoCyklu = (await api(`/api/plany/${idPoCyklu}`)).zapisany.plan;
  const slotPo = (id: string) => planPoCyklu.sloty.find((x: any) => x.positionId === id);
  slotPo("D1-S01").cwiczenieId = "EX-0010";   // przysiad
  slotPo("D1-S02").cwiczenieId = "EX-0016";   // wiosło — nie maksuje się
  slotPo("D2-S01").cwiczenieId = "EX-0011";   // wyciskanie
  slotPo("D3-S01").cwiczenieId = "EX-0053";   // martwy
  planPoCyklu.serieMaksymalne = [
    { cwiczenieId: "EX-0010", ciezar: 120, powtorzenia: 1 },
    { cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 },
    { cwiczenieId: "EX-0053", ciezar: 150, powtorzenia: 1 },
    { cwiczenieId: "EX-0016", ciezar: 80, powtorzenia: 5 },
  ];
  planPoCyklu.deload = true;
  planPoCyklu.tydzienMaksow = true;
  await api(`/api/plany/${idPoCyklu}`, "PUT",
    { plan: planPoCyklu, dataStartu: null, status: "wysłany" });
  const sciezkaPoCyklu = (await api(`/api/plany/${idPoCyklu}/link`, "POST")).sciezka;

  await s.goto(`${adres}${sciezkaPoCyklu}`, { waitUntil: "networkidle" });
  // Znaczek „deload” / „maksy” stoi przy numerze jako osobna pastylka.
  const tytulyTygodni = await s.locator("#tygodnie .tydzien-nazwa").evaluateAll((wiersze) =>
    wiersze.map((w) => [w.querySelector("strong")?.textContent, " ", w.querySelector(".z-ilu")?.textContent,
      w.querySelector(".znaczek-tygodnia") ? ` · ${w.querySelector(".znaczek-tygodnia")!.textContent}` : ""]
      .join("").trim()));
  sprawdz("klient widzi osiem tygodni, dwa ostatnie podpisane",
    tytulyTygodni.length === 8
    && tytulyTygodni[6] === "Tydzień 7 z 8 · deload" && tytulyTygodni[7] === "Tydzień 8 z 8 · maksy",
    tytulyTygodni.slice(5).join(" | "));
  const blokMaksow = s.locator("#tygodnie .tydzien.maksy");
  await rozwinTydzien(blokMaksow);
  await rozwinTydzien(s.locator("#tygodnie .tydzien.deload"));
  sprawdz("maksy to jeden dzień z trzema bojami i zdaniem, o co chodzi",
    await blokMaksow.locator(".dzien-kafel").count() === 1
    && (await blokMaksow.innerText()).includes("Dzień maksów")
    && (await blokMaksow.innerText()).includes("3 boje")
    && (await blokMaksow.innerText()).includes("jednego dnia"),
    (await blokMaksow.innerText()).replace(/\n/g, " · "));

  // Deload: bez TOP SETU, RPE niższe niż w T6.
  await s.locator("#tygodnie .tydzien.deload .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const widokPoCyklu = async () => await api(`/api/klient/${sciezkaPoCyklu.replace("/k/", "")}`);
  const przysiadT6 = (await widokPoCyklu()).tygodnie[5].dni[0].cwiczenia[0];
  // O 2 niżej, ale nie poniżej 6 — tam zaczyna się tabela RPE.
  sprawdz("deload: bez TOP SETU, RPE o 1 niżej niż w T6",
    await s.locator("#cwiczenia .topset").count() === 0
    && (await s.locator("#cwiczenia .cwiczenie").first().locator(".rpe-linia").innerText())
      === `RPE ${Math.max(6, przysiadT6.rpe - 1)}`.replace(".", ","),
    `${await s.locator("#cwiczenia .cwiczenie").first().locator(".rpe-linia").innerText()} · T6 RPE ${przysiadT6.rpe}`);
  await s.click("#wroc-z-treningu");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");

  // Dzień maksów.
  await blokMaksow.locator(".dzien-kafel").click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  sprawdz("tytuł mówi, co to za dzień",
    (await s.locator("#trening-tytul").innerText()) === "Dzień maksów"
    && (await s.locator("#trening-tydzien").textContent()) === "Tydzień 8 z 8 · maksy",
    `${await s.locator("#trening-tydzien").textContent()} / ${await s.locator("#trening-tytul").innerText()}`);
  sprawdz("w dniu maksów bez „Jak trenować” — nie ma ocen ani serii roboczych",
    !(await s.locator("#jak-trenowac").isVisible()));
  const kartyMaksow = s.locator("#cwiczenia .cwiczenie");
  const przysiadMaks = kartyMaksow.first();
  sprawdz("przy boju obecne 1RM, instrukcja próby i bez ocen „za łatwe”",
    await kartyMaksow.count() === 3
    && (await przysiadMaks.locator(".kolumna-ciezar").textContent())!.includes("1RM teraz")
    && (await przysiadMaks.locator(".kolumna-ciezar").textContent())!.includes("120")
    && (await przysiadMaks.locator(".dobor-maks").innerText()).includes("jedno powtórzenie na maksa")
    && await s.locator("#cwiczenia .ocena-przycisk").count() === 0,
    (await przysiadMaks.innerText()).replace(/\n/g, " · ").slice(0, 160));
  const poleMaksu = przysiadMaks.locator(".wykonanie-pola");
  sprawdz("pole na wynik otwarte od razu, jeden wiersz",
    await poleMaksu.isVisible() && await poleMaksu.locator(".wiersz-serii").count() === 1);
  const wynikMaksu = poleMaksu.locator(".wiersz-serii").first().locator("input");
  await wynikMaksu.nth(0).fill("130");
  await wynikMaksu.nth(0).blur();
  await wynikMaksu.nth(1).fill("1");
  await wynikMaksu.nth(1).blur();
  await s.waitForTimeout(900);
  sprawdz("po wpisaniu wyniku zdanie mówi, że trener go dostanie",
    (await przysiadMaks.locator(".dobor").innerText()).includes("Wynik zapisany"),
    await przysiadMaks.locator(".dobor").innerText());
  sprawdz("licznik dnia liczy wpisane wyniki, nie oceny",
    (await s.locator("#trening-postep").innerText()) === "1 z 3 wyników wpisanych",
    await s.locator("#trening-postep").innerText());
  sprawdz("w dniu maksów nie ma zdania o ocenach „OK” — ocen tu nie ma",
    await s.locator("#notka-ok").isHidden());
  await s.click("#zakoncz");
  await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  sprawdz("kafelki liczą ćwiczenia po polsku",
    (await s.locator("#tygodnie .tydzien").first().innerText()).includes("2 ćwiczenia"),
    (await s.locator("#tygodnie .tydzien").first().innerText()).replace(/\n/g, " · "));
  const poMaksach = await api(`/api/plany/${idPoCyklu}`);
  const wpisMaksu = poMaksach.zapisany.wykonania.find((w: any) => w.tydzien === 8);
  sprawdz("wynik zapisany przy przysiadzie, dzień maksów domknięty",
    wpisMaksu?.cwiczenieId === "EX-0010" && wpisMaksu?.ciezarWykonany === 130
    && poMaksach.realizacja.tygodnie.find((t: any) => t.tydzien === 8)?.ukonczonych === 1,
    JSON.stringify(wpisMaksu));
  const nowyCykl = await api(`/api/plany/${idPoCyklu}/kopia`, "POST", {});
  sprawdz("nowy cykl zaczyna od 130 kg w przysiadzie — z próby, nie z szacunku",
    nowyCykl.zapisany.plan.serieMaksymalne.some((x: any) =>
      x.cwiczenieId === "EX-0010" && x.ciezar === 130 && x.powtorzenia === 1),
    JSON.stringify(nowyCykl.zapisany.plan.serieMaksymalne));

  // ── 27. ocena przy serii i lżejsza następna seria ─────────────────
  //
  // Trener, 26.09.2026: „ktoś pierwszą serię zrobił normalnie, ale w drugiej
  // stwierdził, że jest za ciężko — aplikacja powinna mu już na trzeciej
  // pokazać ułatwioną wersję". Przy okazji: kliknięcie oceny nie może
  // kasować liczb, które klient już wpisał w tej serii.
  const OCENA = "ocena-przy-serii";
  await api("/api/plany", "POST", { klient: OCENA, wersja: 1 });
  const idOceny = (await api("/api/plany")).find((p: any) => p.klient === OCENA).id;
  const planOceny = (await api(`/api/plany/${idOceny}`)).zapisany.plan;
  planOceny.sloty[0].cwiczenieId = "EX-0011";   // A1. wyciskanie — bój, 6 serii
  planOceny.serieMaksymalne = [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 }];
  await api(`/api/plany/${idOceny}`, "PUT", { plan: planOceny, dataStartu: null, status: "wysłany" });
  const sciezkaOceny = (await api(`/api/plany/${idOceny}/link`, "POST")).sciezka;
  await s.goto(`${adres}${sciezkaOceny}`, { waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  await s.click("#prowadz");
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  const dalejPoSerii = async () => {
    await panel.getByRole("button", { name: /Zakończ serię|Zapisz poprawkę/ }).click();
    await s.waitForTimeout(150);
    if (await s.locator("#licznik").count() > 0) {
      if (await s.locator("#licznik").count() > 0) await panel.getByRole("button", { name: "Pomiń przerwę" }).click();
    }
    await s.waitForSelector("#panel .panel-pola");
  };
  await dalejPoSerii();                                     // seria 1 — normalnie
  const poleKg = panel.locator('.panel-pola input[placeholder="kg"]');
  await poleKg.fill("70");                                  // seria 2 — 70 kg…
  await panel.locator(".ocena-w-panelu").getByRole("button", { name: "Za trudne" }).click();
  await s.waitForTimeout(300);
  sprawdz("„za trudne” przy serii 2 zapowiada lżejszą trzecią i nie kasuje wpisanych liczb",
    await poleKg.inputValue() === "70"
    && (await panel.locator(".ocena-w-panelu .korekta-serii").innerText())
      === "Następna seria: 67,5 kg (lżej o 5%).",
    `pole: ${await poleKg.inputValue()} · ${await panel.locator(".ocena-w-panelu .korekta-serii").innerText()}`);
  await dalejPoSerii();                                     // …i koniec serii 2
  sprawdz("seria 3 dostaje 67,5 kg i zdanie, skąd ta liczba",
    await poleKg.inputValue() === "67.5"
    && (await panel.locator(".korekta-serii").first().innerText())
      === "Lżej o 5% po Twojej ocenie „za trudne”: 67,5 kg.",
    `pole: ${await poleKg.inputValue()} · ${await panel.locator(".korekta-serii").first().innerText()}`);
  const duza = (await panel.locator(".kolumna-ciezar .wartosc").innerText()).replace(/\s+/g, " ");
  const dopisek = await panel.locator(".kolumna-ciezar .dopisek").innerText();
  sprawdz("duża liczba „Ciężar” mówi to samo co pole, plan zostaje w dopisku",
    duza === "67,5 kg" && dopisek.startsWith("w planie "), `${duza} · ${dopisek}`);
  // Trener, 02.10.2026: ocena należy do jednej serii — przy następnej
  // przyciski są neutralne, a ponowne „za trudne” obniża jeszcze raz.
  const zaTrudne = panel.locator(".ocena-w-panelu").getByRole("button", { name: "Za trudne" });
  sprawdz("przy serii 3 ocena z serii 2 nie stoi zaznaczona",
    await panel.locator(".ocena-w-panelu .ocena-przycisk.wybrana").count() === 0);
  await zaTrudne.click();
  await s.waitForTimeout(300);
  sprawdz("ponowne „za trudne” obniża następną serię jeszcze raz",
    (await panel.locator(".ocena-w-panelu .korekta-serii").innerText()) === "Następna seria: 65 kg (lżej o 5%).",
    await panel.locator(".ocena-w-panelu .korekta-serii").innerText());
  await zaTrudne.click();                                   // drugie dotknięcie zdejmuje ocenę serii 3
  await s.waitForTimeout(300);
  sprawdz("drugie dotknięcie zdejmuje ocenę tej serii, a ocena tygodnia z serii 2 zostaje",
    await panel.locator(".ocena-w-panelu .ocena-przycisk.wybrana").count() === 0
      && (await panel.locator(".ocena-w-panelu .korekta-serii").innerText()) === ""
      && (await api(`/api/plany/${idOceny}`)).zapisany.plan.sloty[0].tygodnie?.["1"]?.feedback === "za trudne",
    String((await api(`/api/plany/${idOceny}`)).zapisany.plan.sloty[0].tygodnie?.["1"]?.feedback));
  // Najwęższy popularny telefon (360 px), ciężar z przecinkiem: nie może
  // wjechać na powtórzenia. Przy trzech równych kolumnach było „77,5 kg6" (26.09.2026).
  await s.setViewportSize({ width: 360, height: 740 });
  const kolumny = await panel.locator(".zadanie-kolumny .kolumna").evaluateAll((els: Element[]) =>
    els.map((k) => {
      // Zasięg tekstu, nie pudełka: tekst bez zawijania wystaje poza kolumnę,
      // a jej pudełko tego nie pokazuje.
      const zasieg = (e: Element) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return r.getBoundingClientRect();
      };
      const w = zasieg(k.querySelector(".wartosc")!);
      const p = zasieg(k.querySelector(".podpis")!);
      return { lewa: Math.min(w.left, p.left), prawa: Math.max(w.right, p.right) };
    }));
  const karta = await panel.locator(".panel-karta").boundingBox();
  const zachodza = kolumny.some((k: any, i: number) => i > 0 && k.lewa < kolumny[i - 1].prawa + 4);
  sprawdz("na wąskim telefonie kolumny panelu nie wchodzą na siebie ani za kartę",
    kolumny.length === 3 && !zachodza && kolumny[2].prawa <= karta!.x + karta!.width,
    kolumny.map((k: any) => `${Math.round(k.lewa)}–${Math.round(k.prawa)}`).join(" | "));
  await s.setViewportSize({ width: 390, height: 844 });
  await s.waitForTimeout(500);
  const wpisOceny = (await api(`/api/plany/${idOceny}`)).zapisany.plan.sloty[0].tygodnie?.["1"]?.feedback;
  sprawdz("ta sama ocena ćwiczenia idzie do trenera i do kolejnych tygodni",
    wpisOceny === "za trudne", String(wpisOceny));
  await dalejPoSerii();                                     // seria 3 na 67,5
  // Bez oceny: czwarta idzie za tym, co klient zrobił w trzeciej — i duża
  // liczba też, nie tylko pole (trener: „duża liczba też się zmienia").
  const duza4 = (await panel.locator(".kolumna-ciezar .wartosc").innerText()).replace(/\s+/g, " ");
  const dopisek4 = await panel.locator(".kolumna-ciezar .dopisek").innerText();
  sprawdz("bez oceny następna seria idzie za zrobionym ciężarem — pole i duża liczba",
    await poleKg.inputValue() === "67.5" && duza4 === "67,5 kg" && dopisek4 === "w planie 70"
      && await panel.locator(".korekta-serii:not(:empty)").count() === 0,
    `pole: ${await poleKg.inputValue()} · ${duza4} · ${dopisek4}`);
  for (let i = 4; i <= 5; i++) await dalejPoSerii();       // seria 4, 5
  // Od 27.09.2026 w panelu bez „OK” także przy ostatniej serii — brak oceny
  // znaczy OK. Od 02.10.2026 przyciski neutralne, a zdanie mówi, która ocena
  // idzie do kolejnych tygodni.
  sprawdz("przy ostatniej serii bez „OK”, przyciski neutralne, ocena z serii 2 opisana",
    (await panel.locator(".ocena-w-panelu .ocena-przycisk").allInnerTexts()).join(" | ")
      === "Za trudne | Za łatwe"
    && (await panel.locator(".ocena-w-panelu").innerText())
      .includes("Ocena z serii 2 („za trudne”) zostaje dla kolejnych tygodni")
    && await panel.locator(".ocena-w-panelu .ocena-przycisk.wybrana").count() === 0,
    (await panel.locator(".ocena-w-panelu").innerText()).replace(/\n/g, " | "));

  // ── 28. lista dnia: kolejne serie proponują się same ──────────────
  //
  // Trener, 27.09.2026: „jeżeli ktoś chciałby ćwiczyć w takim widoku, to po
  // wpisaniu pierwszej serii reszta powinna mu się sama uzupełnić". Uzupełnia
  // się propozycja — przerywana, blada — a zapisuje dopiero po ✓, po
  // poprawce albo po „Pozostałe serie tak samo".
  const LISTA = "propozycje-na-liscie";
  await api("/api/plany", "POST", { klient: LISTA, wersja: 1 });
  const idListy = (await api("/api/plany")).find((p: any) => p.klient === LISTA).id;
  const planListy = (await api(`/api/plany/${idListy}`)).zapisany.plan;
  planListy.sloty[0].cwiczenieId = "EX-0011";   // A1. wyciskanie — bój, 6 serii
  planListy.serieMaksymalne = [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 }];
  await api(`/api/plany/${idListy}`, "PUT", { plan: planListy, dataStartu: null, status: "wysłany" });
  const sciezkaListy = (await api(`/api/plany/${idListy}/link`, "POST")).sciezka;
  const serieNaSerwerze = async () => (await api(`/api/klient/${sciezkaListy.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[0].serieWykonane ?? [];
  await s.goto(`${adres}${sciezkaListy}`, { waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const kartaListy = s.locator('#cwiczenia [data-position="D1-S01"]');
  // Bój bez TOP SETU: rampa idzie do pierwszej serii roboczej (02.10.2026).
  await otworzRampy();
  const rampaBoju = await kartaListy.locator(".rampa").innerText().catch(() => "");
  sprawdz("bój bez TOP SETU: rampa do pierwszej serii roboczej",
    rampaBoju.includes("lekko × 8–10 powt.") && rampaBoju.includes("Dalej pierwsza seria robocza")
      && rampaBoju.includes("Serii rozgrzewkowych nie wpisujesz — wpisujesz dopiero serie robocze"),
    rampaBoju.replace(/\n/g, " · ") || "brak rampy");
  await kartaListy.getByRole("button", { name: /Wpisz serie ręcznie/ }).click();
  const wierszeListy = kartaListy.locator(".wiersz-serii");
  sprawdz("przed pierwszą serią pola puste, bez propozycji",
    await kartaListy.locator(".wiersz-serii.proponowana").count() === 0
    && await wierszeListy.nth(1).locator("input").first().inputValue() === "");

  await wierszeListy.nth(0).locator("input").nth(0).fill("70");
  await wierszeListy.nth(0).locator("input").nth(1).fill("6");
  await wierszeListy.nth(0).locator("input").nth(1).blur();
  await s.waitForTimeout(900);
  const proponowane = await kartaListy.locator(".wiersz-serii.proponowana").count();
  sprawdz("po pierwszej serii reszta proponuje się sama, ale się nie zapisuje",
    proponowane === 5
    && await wierszeListy.nth(1).locator("input").nth(0).inputValue() === "70"
    && await wierszeListy.nth(1).locator("input").nth(1).inputValue() === "6"
    && (await serieNaSerwerze()).length === 1,
    `propozycji: ${proponowane} · na serwerze: ${(await serieNaSerwerze()).length}`);

  await wierszeListy.nth(1).locator(".potwierdz-serie").click();
  await s.waitForTimeout(900);
  sprawdz("✓ zapisuje serię tak, jak stoi",
    JSON.stringify(await serieNaSerwerze()) === JSON.stringify([
      { ciezar: 70, powtorzenia: 6 }, { ciezar: 70, powtorzenia: 6 }])
    && !(await wierszeListy.nth(1).getAttribute("class"))!.includes("proponowana"),
    JSON.stringify(await serieNaSerwerze()));

  // Poprawka w propozycji zapisuje cały wiersz, a dalsze idą za nią.
  await wierszeListy.nth(2).locator("input").nth(0).fill("67.5");
  await wierszeListy.nth(2).locator("input").nth(0).blur();
  await s.waitForTimeout(900);
  sprawdz("poprawka w propozycji zapisuje wiersz, dalsze proponują nowy ciężar",
    JSON.stringify((await serieNaSerwerze())[2]) === JSON.stringify({ ciezar: 67.5, powtorzenia: 6 })
    && await wierszeListy.nth(3).locator("input").nth(0).inputValue() === "67.5",
    `${JSON.stringify((await serieNaSerwerze())[2])} · dalej: ${await wierszeListy.nth(3).locator("input").nth(0).inputValue()}`);

  // Trener, 02.10.2026: ocena „za łatwe” po trzech seriach z sześciu poprawia
  // też dalsze serie tego dnia, nie tylko kolejne tygodnie. W T1–T2 najpierw
  // okienko, że plan dopiero się rozkręca — z wyborem, nie zakazem.
  const ocenaListy = async () => (await api(`/api/klient/${sciezkaListy.replace("/k/", "")}`))
    .tygodnie[0].dni[0].cwiczenia[0].feedback;
  await kartaListy.locator(".oceny .ocena-przycisk", { hasText: "Za łatwe" }).click();
  const okno = s.locator(".okienko");
  await okno.waitFor({ timeout: 3000 }).catch(() => {});
  const tekstOkna = await okno.innerText().catch(() => "");
  sprawdz("„za łatwe” w T1 najpierw pokazuje okienko, że plan dopiero się rozkręca",
    tekstOkna.includes("Plan dopiero się rozkręca") && tekstOkna.includes("RPE")
      && tekstOkna.includes("Oznacz „za łatwe”") && tekstOkna.includes("Zostaw bez zmiany"),
    tekstOkna.replace(/\n+/g, " | ").slice(0, 160) || "brak okienka");
  await okno.getByRole("button", { name: "Zostaw bez zmiany" }).click();
  await s.waitForTimeout(600);
  sprawdz("„Zostaw bez zmiany” niczego nie zapisuje",
    await okno.count() === 0 && !(await ocenaListy())
      && await wierszeListy.nth(3).locator("input").nth(0).inputValue() === "67.5",
    `ocena: ${await ocenaListy()} · propozycja: ${await wierszeListy.nth(3).locator("input").nth(0).inputValue()}`);
  await kartaListy.locator(".oceny .ocena-przycisk", { hasText: "Za łatwe" }).click();
  await okno.getByRole("button", { name: "Oznacz „za łatwe”" }).click();
  await s.waitForTimeout(900);
  const opisKorekty = await kartaListy.locator(".opis-propozycji").innerText();
  sprawdz("po „za łatwe” dalsze serie dnia proponują się 5% ciężej",
    await ocenaListy() === "za łatwe"
      && await wierszeListy.nth(3).locator("input").nth(0).inputValue() === "70"
      && await wierszeListy.nth(5).locator("input").nth(0).inputValue() === "70"
      && opisKorekty.includes("ciężej o 5%"),
    `ocena: ${await ocenaListy()} · seria 4: ${await wierszeListy.nth(3).locator("input").nth(0).inputValue()} · ${opisKorekty}`);

  // Niezatwierdzone propozycje przy „Zakończ trening” (24.12.2026): klienci
  // kończyli trening z bladymi liczbami i zapisywała się tylko pierwsza seria.
  const przedPytaniem = (await serieNaSerwerze()).length;
  await s.locator("#zakoncz").click();
  await s.waitForSelector(".okienko");
  const pytanieBladych = await s.locator(".okienko").innerText();
  await s.locator(".okienko button", { hasText: "Wróć i popraw" }).click();
  sprawdz("„Zakończ trening” z bladymi liczbami pyta, czy je zapisać; „Wróć i popraw” niczego nie zamyka",
    pytanieBladych.includes("Zapisać pozostałe serie?") && /propozycje kolejnych serii \(\d+\)/.test(pytanieBladych)
      && (await serieNaSerwerze()).length === przedPytaniem && await s.locator(".okienko").count() === 0,
    pytanieBladych.replace(/\n+/g, " | ").slice(0, 120));

  await kartaListy.getByRole("button", { name: /Pozostałe serie tak samo/ }).click();
  await s.waitForTimeout(900);
  const poWszystkich = await serieNaSerwerze();
  sprawdz("„Pozostałe serie tak samo” zapisuje resztę jednym dotknięciem",
    poWszystkich.length === 6 && poWszystkich[5].ciezar === 70 && poWszystkich[5].powtorzenia === 6
    && await kartaListy.locator(".wiersz-serii.proponowana").count() === 0,
    JSON.stringify(poWszystkich));

  // ── 29. mały ciężar i masa ciała: ocena zawsze coś zmienia ────────
  //
  // Trener, 02.10.2026: „przy 5 kg nasze »za trudne« coś zmieni, czy za mały
  // jest %? Niech przeskakuje na 4 kg” i „miałem 10 powtórzeń, zaznaczyłem
  // »za trudne«, a w kolejnej serii znowu 10 — niech spadają o 1”.
  const MALE = "male-ciezary";
  await api("/api/plany", "POST", { klient: MALE, wersja: 1 });
  const idMale = (await api("/api/plany")).find((p: any) => p.klient === MALE).id;
  const planMale = (await api(`/api/plany/${idMale}`)).zapisany.plan;
  planMale.sloty[0].cwiczenieId = "EX-0016";   // Barbell row — kg, skok 2,5
  planMale.sloty[1].cwiczenieId = "EX-0122";   // Knee raises — masa ciała
  planMale.sloty[3].cwiczenieId = "EX-0011";   // C1. wyciskanie bez 1RM — rampa bez ciężaru docelowego
  planMale.sloty[5].cwiczenieId = "EX-0184";   // D1. Split squat — plan na 8 powtórzeń z 1RM
  planMale.serieMaksymalne = [{ cwiczenieId: "EX-0016", ciezar: 80, powtorzenia: 1 },
    { cwiczenieId: "EX-0184", ciezar: 20, powtorzenia: 1 }];
  await api(`/api/plany/${idMale}`, "PUT", { plan: planMale, dataStartu: null, status: "wysłany" });
  const sciezkaMale = (await api(`/api/plany/${idMale}/link`, "POST")).sciezka;
  await s.goto(`${adres}${sciezkaMale}`, { waitUntil: "networkidle" });
  await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
  await s.locator("#tygodnie .dzien-kafel").first().click();
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  for (const [poz, kg, powt] of [["D1-S01", "5", "10"], ["D1-S02", null, "10"]] as const) {
    const karta = s.locator(`#cwiczenia [data-position="${poz}"]`);
    await karta.getByRole("button", { name: /Wpisz serie ręcznie/ }).click();
    const pierwszy = karta.locator(".wiersz-serii").first().locator("input");
    if (kg) await pierwszy.nth(0).fill(kg);
    await pierwszy.nth(kg ? 1 : 0).fill(powt);
    await pierwszy.nth(kg ? 1 : 0).blur();
    await s.waitForTimeout(900);
    await s.locator(`#cwiczenia [data-position="${poz}"] .oceny .ocena-przycisk`, { hasText: "Za trudne" }).click();
    await s.waitForTimeout(900);
  }
  const wiersz2 = (poz: string) => s.locator(`#cwiczenia [data-position="${poz}"] .wiersz-serii`).nth(1).locator("input");
  const opisMaly = await s.locator('#cwiczenia [data-position="D1-S01"] .opis-propozycji').innerText();
  sprawdz("5 kg i „za trudne”: następna seria 4 kg, nie 5 i nie 2,5",
    await wiersz2("D1-S01").nth(0).inputValue() === "4" && opisMaly.includes("lżej o 1 kg"),
    `${await wiersz2("D1-S01").nth(0).inputValue()} kg · ${opisMaly}`);
  const opisPowt = await s.locator('#cwiczenia [data-position="D1-S02"] .opis-propozycji').innerText();
  sprawdz("masa ciała, 10 powtórzeń i „za trudne”: następna seria 9",
    await wiersz2("D1-S02").nth(0).inputValue() === "9" && opisPowt.includes("o 1 mniej"),
    `${await wiersz2("D1-S02").nth(0).inputValue()} powt. · ${opisPowt}`);
  // To samo w panelu prowadzenia: seria 2 Knee raises z 9 powtórzeniami.
  await s.locator('#cwiczenia [data-position="D1-S02"]').getByRole("button", { name: /Zacznij to ćwiczenie|zaczęte/ }).click();
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  await s.waitForSelector("#panel .panel-pola");
  // Seria 1 wpisana na liście z oceną — od 24.12.2026 odhaczona też w prowadzeniu
  // („za trudne” w połowie ćwiczenia: odhaczone tylko serie już wpisane).
  sprawdz("ocena na liście w połowie ćwiczenia odhacza w panelu tylko wpisaną serię — panel stoi na serii 2",
    (await panel.locator(".kolumna-seria .wartosc").innerText()).replace(/\s+/g, " ").trim().startsWith("2"),
    (await panel.locator(".kolumna-seria .wartosc").innerText()).replace(/\s+/g, " "));
  const panelPowt = await panel.locator(".kolumna-powt").innerText();
  sprawdz("w panelu seria 2 ma 9 powtórzeń, z dopiskiem planu i zdaniem skąd",
    (await panel.locator('.panel-pola input[placeholder="powt."]').inputValue()) === "9"
      && panelPowt.includes("9") && panelPowt.includes("w planie")
      && (await panel.innerText()).includes("O 1 powtórzenie mniej po Twojej ocenie „za trudne”: 9 powt."),
    `${panelPowt.replace(/\n/g, " ")} · pole ${await panel.locator('.panel-pola input[placeholder="powt."]').inputValue()}`);

  // Trener, 04.10.2026: rampa przed wpisanym ciężarem była „dziwna i niejasna”
  // (sama „lekko × 8–10”). Teraz schemat w procentach, a w panelu wpisany
  // ciężar przelicza ją na kilogramy.
  await s.click("#wroc-z-serii");
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const kartaBezCelu = s.locator('#cwiczenia [data-position="D1-S04"]');
  await otworzRampy();
  const rampaBezCelu = await kartaBezCelu.locator(".rampa").innerText().catch(() => "");
  sprawdz("bez ciężaru docelowego rampa pokazuje cały schemat w procentach i od czego je liczyć",
    (await kartaBezCelu.locator(".rampa-krok").allInnerTexts()).join(" · ") === "lekko × 8–10 powt. · 50% × 5 powt. · 70% × 3 powt. · 85% × 1 powt."
      && rampaBezCelu.includes("Procenty liczysz od ciężaru pierwszej serii roboczej"),
    rampaBezCelu.replace(/\n/g, " · ") || "brak rampy");
  await kartaBezCelu.getByRole("button", { name: /Zacznij to ćwiczenie/ }).click();
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  await s.waitForSelector("#panel .panel-pola");
  await panel.locator('.panel-pola input[placeholder="kg"]').fill("60");
  await s.waitForTimeout(200);
  await otworzRampy();
  const rampaPanelu = await panel.locator(".rampa").innerText();
  sprawdz("w panelu wpisany ciężar przelicza rampę na kilogramy",
    (await panel.locator(".rampa-krok").allInnerTexts()).join(" · ") === "lekko × 8–10 powt. · 30 kg × 5 powt. · 42,5 kg × 3 powt. · 50 kg × 1 powt."
      && rampaPanelu.includes("Dalej pierwsza seria robocza — 60 kg"),
    rampaPanelu.replace(/\n/g, " · "));

  // Trener, 04.10.2026: „3 serie po 8 na stronę, a ktoś zrobi 10 w pierwszej —
  // aplikacja powinna dopasować ciężar do 8 powtórzeń”. Następna seria wraca
  // do powtórzeń z planu, z ciężarem o tym samym wysiłku (tabela RPE).
  await s.click("#wroc-z-serii");
  await s.waitForSelector("#ekran-trening:not(.ukryty)");
  const widokMale = await api(`/api/klient/${sciezkaMale.replace("/k/", "")}`);
  const split = widokMale.tygodnie[0].dni[0].cwiczenia.find((x: any) => x.positionId === "D1-S06");
  const naPlan = (kg: number, powt: number) => {
    const t = widokMale.tabelaRPE;
    const skok = Math.max(split.skokKg, 0.5);
    return Math.round(kg * t[split.powtorzenia][split.rpe] / t[powt][split.rpe] / skok) * skok;
  };
  // 4 powtórzenia więcej — dość, żeby po zaokrągleniu do skoku ciężar urósł.
  const wiecej = split.powtorzenia + 4;
  const kartaSplit = s.locator('#cwiczenia [data-position="D1-S06"]');
  await kartaSplit.getByRole("button", { name: /Wpisz serie ręcznie/ }).click();
  const pierwszySplit = kartaSplit.locator(".wiersz-serii").first().locator("input");
  await pierwszySplit.nth(0).fill(String(split.ciezar));
  await pierwszySplit.nth(1).fill(String(wiecej));
  await pierwszySplit.nth(1).blur();
  await s.waitForTimeout(900);
  const drugiSplit = kartaSplit.locator(".wiersz-serii").nth(1).locator("input");
  const opisSplit = await kartaSplit.locator(".opis-propozycji").innerText();
  sprawdz(`więcej powtórzeń niż w planie (${wiecej} zamiast ${split.powtorzenia}): następna seria wraca do planu z dopasowanym ciężarem`,
    Number(await drugiSplit.nth(0).inputValue()) === naPlan(split.ciezar, wiecej)
      && naPlan(split.ciezar, wiecej) > split.ciezar
      && Number(await drugiSplit.nth(1).inputValue()) === split.powtorzenia
      && opisSplit.includes("tyle powtórzeń, ile w planie"),
    `${await drugiSplit.nth(0).inputValue()} kg × ${await drugiSplit.nth(1).inputValue()} · ${opisSplit}`);
  await kartaSplit.getByRole("button", { name: /Zacznij to ćwiczenie|zaczęte/ }).click();
  await s.waitForSelector("#ekran-seria:not(.ukryty)");
  await s.waitForSelector("#panel .panel-pola");
  await dalejPoSerii();                                     // seria 1 wpisana na liście
  const notkaSplit = await panel.locator(".dopasowanie-serii").innerText().catch(() => "");
  sprawdz("w panelu seria 2 też na powtórzenia z planu, z dopasowanym ciężarem i zdaniem skąd",
    Number(await panel.locator('.panel-pola input[placeholder="kg"]').inputValue()) === naPlan(split.ciezar, wiecej)
      && Number(await panel.locator('.panel-pola input[placeholder="powt."]').inputValue()) === split.powtorzenia
      && notkaSplit.includes(`Na ${split.powtorzenia} powtórzeń z planu`),
    notkaSplit || "brak zdania");

  // ── 30. „↺ Resetuj plan” w trakcie treningu (10.10.2026) ────────────
  //
  // Zgłoszone przez trenera: po resecie zniknęły zapisane ciężary, ale telefon
  // został w serii 2 z 6 — postęp prowadzonego treningu żyje w telefonie,
  // a reset czyścił tylko bazę. Teraz plan niesie znacznik resetu, a telefon
  // porzuca postęp sprzed niego; zaległy zapis sprzed resetu serwer odrzuca.
  {
    await api("/api/plany", "POST", { klient: "Reset Telefon", wersja: 1 });
    const idR = (await api("/api/plany")).find((p: any) => p.klient === "Reset Telefon").id;
    const pR = (await api(`/api/plany/${idR}`)).zapisany;
    pR.plan.sloty[0].cwiczenieId = "EX-0011";
    pR.plan.sloty[1].cwiczenieId = "EX-0016";
    pR.plan.serieMaksymalne = [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 },
      { cwiczenieId: "EX-0016", ciezar: 80, powtorzenia: 5 }];
    await api(`/api/plany/${idR}`, "PUT", { plan: pR.plan, dataStartu: null, status: "wysłany", zmieniony: pR.zmieniony });
    const sciezkaR = (await api(`/api/plany/${idR}/link`, "POST")).sciezka;
    const tokenR = sciezkaR.replace("/k/", "");
    const doProwadzenia = async () => {
      await s.goto(`${adres}${sciezkaR}`, { waitUntil: "networkidle" });
      await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
      await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
      await s.locator("#tygodnie .dzien-kafel").first().click();
      await s.waitForSelector("#ekran-trening:not(.ukryty)");
      await s.click("#prowadz");
      await s.waitForSelector("#ekran-seria:not(.ukryty)");
      await s.waitForSelector("#panel .panel-pola");
    };
    await doProwadzenia();
    for (const kg of ["60", "60"]) {
      await polaPanelu.nth(0).fill(kg);
      await polaPanelu.nth(1).fill("6");
      await panel.getByRole("button", { name: "Zakończ serię" }).click();
      await s.waitForTimeout(600);
      await panel.getByRole("button", { name: "Pomiń przerwę" }).click().catch(() => null);
      await s.waitForSelector("#panel .panel-pola");
    }
    const przedResetem = await s.locator("#seria-postep").innerText();
    const resetOdPrzed = (await api(`/api/klient/${tokenR}`)).resetOd ?? null;

    await api(`/api/plany/${idR}/reset`, "POST", {});
    await doProwadzenia();
    const poResecie = await s.locator("#seria-postep").innerText();
    const wPanelu = (await panel.locator(".kolumna-seria .wartosc").innerText()).replace(/\s+/g, " ").trim();
    sprawdz("po „Resetuj plan” telefon zaczyna trening od pierwszej serii, nie tam, gdzie stał",
      /zrobione 2/.test(przedResetem) && /^Seria 1 z \d+ · zrobione 0$/.test(poResecie) && wPanelu === "1 z 6",
      `przed: ${przedResetem} → po: ${poResecie} · panel ${wPanelu}`);
    const lista = await api(`/api/klient/${tokenR}`);
    sprawdz("u klienta nie ma już wpisanych serii ani ukończonych treningów",
      lista.tygodnie[0].dni[0].cwiczenia.every((c: any) => !c.ciezarWykonany && !(c.serieWykonane ?? []).some(Boolean))
        && !!lista.resetOd && lista.resetOd !== resetOdPrzed);

    // Zadanie z kolejki offline sprzed resetu (stary znacznik) — odrzucone;
    // to samo z bieżącym znacznikiem przechodzi.
    const stare = await fetch(`${adres}/api/klient/${tokenR}/odczucie`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ planId: idR, resetOd: resetOdPrzed, positionId: "D1-S01", tydzien: 1, feedback: "za trudne" }),
    });
    const biezace = await fetch(`${adres}/api/klient/${tokenR}/odczucie`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ planId: idR, resetOd: lista.resetOd, positionId: "D1-S01", tydzien: 1, feedback: "OK" }),
    });
    sprawdz("zaległy zapis sprzed resetu jest odrzucony, bieżący przechodzi",
      stare.status === 409 && biezace.ok, `${stare.status} / ${biezace.status}`);
  }

  // ── 30b. karty na górze wracają po resecie planu (20.10.2026) ──────
  // Trener: „jeżeli ktoś pozamyka te karty z instrukcjami na górze X-em, to
  // po resecie planu z konsoli trenera one wracają”.
  {
    await api("/api/plany", "POST", { klient: "Reset Karty", wersja: 1 });
    const idK = (await api("/api/plany")).find((p: any) => p.klient === "Reset Karty").id;
    const pK = (await api(`/api/plany/${idK}`)).zapisany;
    pK.plan.sloty[0].cwiczenieId = "EX-0011";
    pK.plan.sloty[1].cwiczenieId = "EX-0016";   // bez 1RM — „Skąd wziąć ciężary” na górze
    pK.plan.serieMaksymalne = [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 }];
    await api(`/api/plany/${idK}`, "PUT", { plan: pK.plan, dataStartu: null, status: "wysłany", zmieniony: pK.zmieniony });
    const sciezkaK = (await api(`/api/plany/${idK}/link`, "POST")).sciezka;
    const KARTY = ["#baner-instrukcji", "#pomiary-baner", "#baner-instalacji"];
    const widoczne = async (tylkoRozwiniete = false) => {
      const stan: boolean[] = [];
      for (const k of KARTY) stan.push(await s.locator(`${k}${tylkoRozwiniete ? "[open]" : ""}`).isVisible());
      return stan;
    };
    await s.goto(`${adres}${sciezkaK}`, { waitUntil: "networkidle" });
    await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
    const naStart = await widoczne(true);
    for (const x of ["#instrukcja-usun", "#pomiary-usun", "#instalacja-usun"]) await s.click(x);
    await s.reload({ waitUntil: "networkidle" });
    await s.waitForTimeout(400);
    const poUsunieciu = await widoczne();
    await api(`/api/plany/${idK}/reset`, "POST", {});
    await s.reload({ waitUntil: "networkidle" });
    await s.waitForTimeout(600);
    const poResecie = await widoczne(true);
    sprawdz("karty zamknięte „✕” po „Resetuj plan” wracają — rozwinięte",
      naStart.every(Boolean) && poUsunieciu.every((x) => !x) && poResecie.every(Boolean),
      `start ${naStart} · po ✕ ${poUsunieciu} · po resecie ${poResecie}`);
    // Bez kolejnego resetu zamknięta karta znów zostaje zamknięta.
    await s.click("#instrukcja-usun");
    await s.reload({ waitUntil: "networkidle" });
    await s.waitForTimeout(400);
    sprawdz("po resecie „✕” działa jak wcześniej — karta nie wraca sama",
      !(await s.locator("#baner-instrukcji").isVisible()) && await s.locator("#pomiary-baner").isVisible());
  }

  // ── 31. dwubój: procenty i test 1RM (16.10.2026) ──────────────────
  // Trener: „to, co zaproponowałeś, mi się podoba … skok 1 kg, wdrażaj
  // całość”. Clean bez 1RM: zamiast „dobierz” — test najcięższego czystego
  // powtórzenia w pierwszym treningu; po zapisie plan w % 1RM.
  {
    await api("/api/plany", "POST", { klient: "Dwubój Telefon", wersja: 1 });
    const idD = (await api("/api/plany")).find((p: any) => p.klient === "Dwubój Telefon").id;
    const pD = (await api(`/api/plany/${idD}`)).zapisany;
    pD.plan.sloty[0].cwiczenieId = "EX-0046";   // Clean
    pD.plan.serieMaksymalne = [];
    await api(`/api/plany/${idD}`, "PUT", { plan: pD.plan, dataStartu: null, status: "wysłany", zmieniony: pD.zmieniony });
    const sciezkaD = (await api(`/api/plany/${idD}/link`, "POST")).sciezka;
    await s.goto(`${adres}${sciezkaD}`, { waitUntil: "networkidle" });
    await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
    await rozwinTydzien(s.locator("#tygodnie .tydzien").first());
    await s.locator("#tygodnie .dzien-kafel").first().click();
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    const cleanNaLiscie = s.locator('#cwiczenia [data-position="D1-S01"]');
    const tekstListy = (await cleanNaLiscie.innerText()).replace(/\s+/g, " ");
    // Trener, 16.10.2026: „najpierw test 1RM” było mało naturalne — „sprawdź swój maks”.
    sprawdz("lista: Clean bez 1RM — „sprawdź maks” zamiast ciężaru, 70 % 1RM zamiast RPE, bez rampy",
      (await cleanNaLiscie.locator(".kolumna-ciezar").innerText()).includes("sprawdź maks")
        && (await cleanNaLiscie.locator(".proba-tytul").innerText()) === "Najpierw sprawdź swój maks"
        // Brzmienie trenera, 17.10.2026.
        && tekstListy.includes("Stopniowo zwiększaj ciężar, aż dojdziesz do najcięższego powtórzenia, "
          + "które jesteś w stanie zrobić dynamicznie i z zachowaniem dobrej techniki. Wpisz ten ciężar "
          + "— na jego podstawie będą policzone ciężary w reszcie planu.")
        && !/test 1RM/i.test(tekstListy)
        && (await cleanNaLiscie.locator(".rpe-linia").innerText()) === "70 % 1RM"
        && await cleanNaLiscie.locator(".proba-maksu").count() === 1
        && await cleanNaLiscie.locator(".rampa").count() === 0
        && !/RPE \d/.test(tekstListy),
      tekstListy.slice(0, 200));
    sprawdz("„Jak trenować” mówi, że przy rwaniu i zarzucie najpierw maks",
      /Rwanie i zarzut bez maksa.*najcięższego powtórzenia.*dynamicznie/.test((await s.locator("#jak-trenowac").textContent()) ?? ""));

    await cleanNaLiscie.getByRole("button", { name: "▶ Zacznij to ćwiczenie" }).click();
    await s.waitForSelector("#ekran-seria:not(.ukryty)");
    sprawdz("panel: najpierw maks, bez oceny i bez doboru według RPE",
      await panel.locator(".proba-maksu").count() === 1
        && await panel.locator(".ocena-w-panelu").count() === 0
        && !(await panel.innerText()).includes("Weź taki ciężar"),
      (await panel.innerText()).replace(/\n/g, " ").slice(0, 200));
    await panel.locator(".proba-maksu input").fill("100");
    await panel.getByRole("button", { name: "Zapisz maks" }).click();
    await s.waitForFunction(() => !document.querySelector("#panel .proba-maksu"), null, { timeout: 8000 })
      .catch(() => null);
    const poTescie = (await panel.innerText()).replace(/\s+/g, " ");
    sprawdz("po teście (100 kg) panel ma ciężar z planu: 70 kg na 70 % 1RM, pole stoi na 70",
      await panel.locator(".proba-maksu").count() === 0
        && (await panel.locator(".kolumna-ciezar .wartosc").innerText()).startsWith("70")
        && (await panel.locator(".rpe-linia").innerText()) === "70 % 1RM"
        && await polaPanelu.nth(0).inputValue() === "70",
      poTescie.slice(0, 200));
    sprawdz("po teście bez rozgrzewki rampą — klient właśnie doszedł do maksimum",
      await panel.locator(".rampa").count() === 0);
    sprawdz("ocena wraca, z podpowiedzią o technice i szybkości sztangi",
      await panel.locator(".ocena-w-panelu").count() === 1
        && (await panel.locator(".podpowiedz-dwuboju").innerText()).includes("technikę i szybkość sztangi"));
    sprawdz("w konsoli 1RM z testu: seria maksymalna 100 × 1",
      JSON.stringify((await api(`/api/plany/${idD}`)).zapisany.plan.serieMaksymalne)
        === JSON.stringify([{ cwiczenieId: "EX-0046", ciezar: 100, powtorzenia: 1 }]));
    sprawdz("panel dwuboju mieści się na telefonie bez przewijania w bok",
      await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await s.click("#wroc-z-serii");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    await s.click("#wroc-z-treningu");
    await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
    await s.click("#pokaz-pomiary");
    await s.waitForSelector("#ekran-pomiary:not(.ukryty)");
    const pomiarClean = s.locator('#pomiary .pomiar[data-cwiczenie="EX-0046"]');
    sprawdz("serie maksymalne: przy dwuboju najcięższe czyste powtórzenie, nie seria do odmowy",
      (await pomiarClean.locator(".proba-pomiaru").innerText()).includes("dynamicznie i z zachowaniem dobrej techniki")
        && !(await s.locator("#pomiary").innerText()).includes("Jedna seria do odmowy"),
      (await pomiarClean.innerText()).replace(/\n/g, " ").slice(0, 160));
  }

  // ── 39. ćwiczenie na czas — sekundy (27.10.2026) ──────────────────
  //
  // Trener (przy „Wall drill calf izo hold s/l”): „powinienem mieć możliwość
  // wpisania konkretnego czasu, a klient — ilości sekund, jakie udało mu się
  // utrzymać. Za trudne / za łatwe powinny dostosowywać czas: 5 s → 4 s,
  // ale 45 s → 40 s”. Plank 3 × 45 s w T1 i T2.
  {
    await api("/api/plany", "POST", { klient: "Czas telefon", wersja: 1 });
    const idCzasu = (await api("/api/plany")).find((p: any) => p.klient === "Czas telefon").id;
    const planCzasu = (await api(`/api/plany/${idCzasu}`)).zapisany.plan;
    planCzasu.sloty[0].cwiczenieId = "EX-0150";   // Plank contralateral — progresja „czas”
    planCzasu.sloty[0].tygodnie = { 1: { serie: 3, powtorzenia: 45, rpe: 8 }, 2: { serie: 3, powtorzenia: 45, rpe: 8 } };
    await api(`/api/plany/${idCzasu}`, "PUT", { plan: planCzasu, dataStartu: null, status: "wysłany" });
    const sciezkaCzasu = (await api(`/api/plany/${idCzasu}/link`, "POST")).sciezka;
    await s.goto(`${adres}${sciezkaCzasu}`, { waitUntil: "networkidle" });
    await s.click("#nastepny-trening");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    const plank = s.locator('#cwiczenia [data-position="D1-S01"]');
    sprawdz("na liście: kolumna „Czas” z „45 s”, bez kolumny ciężaru",
      (await plank.locator(".kolumna-czas").innerText()).replace(/\s+/g, " ").trim().toLowerCase() === "czas 45 s"
        && await plank.locator(".kolumna-ciezar").count() === 0,
      (await plank.locator(".zadanie-kolumny").innerText()).replace(/\n/g, " | "));
    await plank.getByRole("button", { name: "▶ Zacznij to ćwiczenie" }).click();
    await s.waitForSelector("#ekran-seria:not(.ukryty)");
    const panelCzasu = s.locator("#panel");
    const poleSekund = panelCzasu.locator(".panel-pola input");
    sprawdz("panel: „Czas 45 s”, jedno pole w sekundach („s”), bez pola kilogramów",
      await poleSekund.count() === 1 && await poleSekund.getAttribute("placeholder") === "s"
        && await poleSekund.inputValue() === "45"
        && (await panelCzasu.locator(".panel-pola .razy").innerText()) === "s"
        && (await panelCzasu.locator(".podpowiedz-oceny").innerText()).includes("czas w kolejnych tygodniach"),
      (await panelCzasu.locator(".podpowiedz-oceny").innerText()));
    await panelCzasu.getByRole("button", { name: "Za trudne" }).click();
    await s.waitForTimeout(300);
    sprawdz("„Za trudne” przy 45 s: następna seria 40 s (o 5 s krócej)",
      (await panelCzasu.locator(".korekta-serii").innerText()) === "Następna seria: 40 s (o 5 s krócej).",
      await panelCzasu.locator(".korekta-serii").innerText());
    await panelCzasu.getByRole("button", { name: "Zakończ serię" }).click();
    await s.waitForTimeout(500);
    if (await s.locator("#licznik").count() > 0) await panelCzasu.getByRole("button", { name: "Pomiń przerwę" }).click();
    await s.waitForTimeout(300);
    sprawdz("seria 2: w polu 40 s i zdanie, skąd się wzięło",
      await panelCzasu.locator(".panel-pola input").inputValue() === "40"
        && (await panelCzasu.locator(".korekta-serii").first().innerText()) === "O 5 s krócej po Twojej ocenie „za trudne”: 40 s.",
      (await panelCzasu.locator(".korekta-serii").allInnerTexts()).join(" | "));
    // Ocena idzie na serwer w tle — chwila na zapis.
    for (let i = 0; i < 20; i++) {
      if ((await api(`/api/klient/${sciezkaCzasu.replace("/k/", "")}`)).tygodnie[1].dni[0].cwiczenia[0].powtorzenia === 40) break;
      await s.waitForTimeout(250);
    }
    const czasT2 = (await api(`/api/klient/${sciezkaCzasu.replace("/k/", "")}`)).tygodnie[1].dni[0].cwiczenia[0];
    const wpisCzasu = (await api(`/api/plany/${idCzasu}`)).zapisany.wykonania?.find((w: any) => w.positionId === "D1-S01");
    sprawdz("w T2 czas z planu (45 s) po ocenie „za trudne” — 40 s; zapisane sekundy klienta",
      czasT2.powtorzenia === 40 && wpisCzasu?.serie?.[0]?.powtorzenia === 45,
      `T2: ${czasT2.powtorzenia} s · wpis: ${JSON.stringify(wpisCzasu?.serie ?? null)}`);
    await s.click("#wroc-z-serii");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    sprawdz("na liście: „Zrobione: 45 s” i pola w sekundach",
      /Zrobione: 45 s/.test(await plank.locator(".wykonanie-opis").innerText())
        && await plank.locator('.wykonanie-pola input[placeholder="s"]').count() >= 1,
      await plank.locator(".wykonanie-opis").innerText());
  }

  // ── 41. uwaga trenera do ćwiczenia (30.10.2026) ───────────────────
  //
  // Trener: „jeżeli uwaga została dopisana przy C2, to i na liście, i w panelu
  // ma być widoczna — może nie od razu, ale w formie rozwijanej, żeby nie
  // zajmowała dużo miejsca”. Plank z uwagą w dwóch wierszach, obok ćwiczenie bez.
  {
    await api("/api/plany", "POST", { klient: "Uwaga telefon", wersja: 1 });
    const idUwagi = (await api("/api/plany")).find((p: any) => p.klient === "Uwaga telefon").id;
    const planUwagi = (await api(`/api/plany/${idUwagi}`)).zapisany.plan;
    planUwagi.sloty[0].cwiczenieId = "EX-0150";   // Plank contralateral
    planUwagi.sloty[0].tygodnie = { 1: { serie: 2, powtorzenia: 30, rpe: 8 } };
    planUwagi.sloty[0].uwaga = "Brzuch napięty, biodra w linii z barkami.\nOddychaj spokojnie, nie wstrzymuj powietrza.";
    planUwagi.sloty[1].cwiczenieId = "EX-0150";
    planUwagi.sloty[1].tygodnie = { 1: { serie: 2, powtorzenia: 30, rpe: 8 } };
    await api(`/api/plany/${idUwagi}`, "PUT", { plan: planUwagi, dataStartu: null, status: "wysłany" });
    const sciezkaUwagi = (await api(`/api/plany/${idUwagi}/link`, "POST")).sciezka;
    await s.goto(`${adres}${sciezkaUwagi}`, { waitUntil: "networkidle" });
    await s.click("#nastepny-trening");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    const zUwaga = s.locator('#cwiczenia [data-position="D1-S01"]');
    const uwagaNaLiscie = zUwaga.locator("details.uwaga-trenera");
    const LINIE = ["Brzuch napięty, biodra w linii z barkami.", "Oddychaj spokojnie, nie wstrzymuj powietrza."];
    sprawdz("na liście: „Uwaga trenera” zwinięta pod nazwą ćwiczenia, tekst schowany; bez uwagi — nic",
      await uwagaNaLiscie.count() === 1 && !(await uwagaNaLiscie.evaluate((d: any) => d.open))
        && (await uwagaNaLiscie.locator("summary").textContent()) === "Uwaga trenera"
        && !(await uwagaNaLiscie.locator(".uwaga-tresc").isVisible())
        && await s.locator('#cwiczenia [data-position="D1-S02"] details.uwaga-trenera').count() === 0,
      `${await uwagaNaLiscie.count()} uwag przy D1-S01`);
    await uwagaNaLiscie.locator("summary").click();
    sprawdz("dotknięcie rozwija uwagę: oba wiersze, mieści się na telefonie",
      JSON.stringify(await uwagaNaLiscie.locator(".uwaga-tresc p").allInnerTexts()) === JSON.stringify(LINIE)
        && await uwagaNaLiscie.locator(".uwaga-tresc").isVisible()
        && !(await s.evaluate(() => document.documentElement.scrollWidth > innerWidth)),
      (await uwagaNaLiscie.locator(".uwaga-tresc p").allInnerTexts()).join(" | "));
    // Ocena przerysowuje listę — rozwinięta uwaga ma zostać rozwinięta.
    await zUwaga.getByRole("button", { name: "OK", exact: true }).click();
    await s.waitForTimeout(400);
    sprawdz("po ocenie (lista przerysowana) uwaga dalej rozwinięta",
      await zUwaga.locator("details.uwaga-trenera").evaluate((d: any) => d.open));
    // Od 24.12.2026 „OK” na liście odhacza ćwiczenie także w prowadzeniu.
    sprawdz("„OK” na liście — ćwiczenie odhaczone też w prowadzeniu („✓ zrobione”)",
      await zUwaga.getByRole("button", { name: "✓ zrobione" }).count() === 1);
    await zUwaga.getByRole("button", { name: "✓ zrobione" }).click();
    await s.waitForSelector("#ekran-seria:not(.ukryty)");
    const uwagaWPanelu = s.locator("#panel details.uwaga-trenera");
    sprawdz("w panelu serii ta sama uwaga, pod nazwą ćwiczenia, tak jak klient ją zostawił",
      await uwagaWPanelu.count() === 1 && await uwagaWPanelu.evaluate((d: any) => d.open)
        && JSON.stringify(await uwagaWPanelu.locator(".uwaga-tresc p").allInnerTexts()) === JSON.stringify(LINIE),
      (await s.locator("#panel").innerText()).replace(/\n/g, " · ").slice(0, 160));
    await uwagaWPanelu.locator("summary").click();
    await s.click("#wroc-z-serii");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    sprawdz("zwinięta w panelu — zwinięta też na liście",
      !(await zUwaga.locator("details.uwaga-trenera").evaluate((d: any) => d.open)));
  }

  // ── 42. ćwiczenie naprzemienne (20.11.2026) ──────────────────────
  // Trener: „w T1 robię 12 na przemian, a w T2 muszę zrobić 14, żeby strony
  // były symetryczne”. Powtórzenia łącznie, obok ile na stronę.
  {
    await api("/api/plany", "POST", { klient: "Naprzemienne telefon", wersja: 1 });
    const idN = (await api("/api/plany")).find((p: any) => p.klient === "Naprzemienne telefon").id;
    const planN = (await api(`/api/plany/${idN}`)).zapisany.plan;
    planN.sloty[0].cwiczenieId = "EX-0975";   // Alt. Drop Lunge — masa ciała
    planN.sloty[0].tygodnie = { 1: { serie: 2, powtorzenia: 12, rpe: 8 } };
    await api(`/api/plany/${idN}`, "PUT", { plan: planN, dataStartu: null, status: "wysłany" });
    const sciezkaN = (await api(`/api/plany/${idN}/link`, "POST")).sciezka;
    await s.goto(`${adres}${sciezkaN}`, { waitUntil: "networkidle" });
    await s.click("#nastepny-trening");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    const kartaN = s.locator('#cwiczenia [data-position="D1-S01"]');
    sprawdz("naprzemienne na liście: „12” i „naprzemiennie, 6 na stronę”",
      (await kartaN.locator(".kolumna-powt .wartosc").innerText()).trim() === "12"
        && (await kartaN.locator(".kolumna-powt .dopisek").innerText()).includes("naprzemiennie, 6 na stronę"),
      (await kartaN.locator(".kolumna-powt").innerText()).replace(/\n/g, " | "));
    await kartaN.getByRole("button", { name: "▶ Zacznij to ćwiczenie" }).click();
    await s.waitForSelector("#ekran-seria:not(.ukryty)");
    const poleN = s.locator("#panel .panel-pola input");
    const ukryteNaPoczatku = await s.locator("#panel .nieparzyste.ukryty").count() === 1;
    await poleN.fill("13");
    sprawdz("panel: przy nieparzystej liczbie przypomnienie „wpisz łącznie z obu stron”",
      ukryteNaPoczatku && await s.locator("#panel .nieparzyste:not(.ukryty)").count() === 1);
    await poleN.fill("12");
    await s.locator("#panel").getByRole("button", { name: "Za trudne" }).click();
    await s.waitForTimeout(300);
    sprawdz("„Za trudne” przy naprzemiennym — następna seria o 2 mniej (po jednym na stronę)",
      await s.locator("#panel .korekta-serii").first().innerText().then((t) => t === "Następna seria: 10 powt. (o 2 mniej).").catch(() => false),
      await s.locator("#panel .korekta-serii").first().innerText().catch(() => "brak"));
    await s.click("#wroc-z-serii");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
  }

  // ── 43. widełki: ten sam ciężar, więcej powtórzeń (26.12.2026) ─────
  // Osobny klient i osobna karta — trening w panelu i z listy, a ciężar
  // kolejnego tygodnia sprawdzany po stronie serwera.
  {
    const idW = (await api("/api/plany", "POST", { klient: "Widełki Telefon", wersja: 1 })).zapisany.id;
    const planW = (await api(`/api/plany/${idW}`)).zapisany.plan;
    planW.sloty[0].cwiczenieId = "EX-0016";   // Barbell row — skok 2,5 kg
    planW.serieMaksymalne = [{ cwiczenieId: "EX-0016", ciezar: 32.5, powtorzenia: 1 }];
    await api(`/api/plany/${idW}`, "PUT", { plan: planW, dataStartu: null, status: "szkic" });
    const zWidelkami = await api(`/api/plany/${idW}/tygodnie`, "POST",
      { tryb: "widelki", positionId: "D1-S01", widelki: { od: 8, do: 12, startKg: 20 } });
    await api(`/api/plany/${idW}`, "PUT", { plan: zWidelkami.zapisany.plan, dataStartu: null, status: "wysłany" });
    const { token: tokenW, sciezka: sciezkaW } = await api(`/api/plany/${idW}/link`, "POST");
    const wT = async (tydzien: number) => {
      const o = await api(`/api/plany/${idW}`);
      return { kg: o.wynik.tygodnie[tydzien - 1].sloty[0].ciezar,
        serie: (o.zapisany.plan.sloty[0].tygodnie[tydzien]?.wynikWidelek?.serie ?? []).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" ") };
    };
    const w = await kontekst.newPage();
    const bledyW = pilnujBledow(w);
    const otworzDzienW = async (tydzien: number) => {
      await w.goto(`${adres}${sciezkaW}`, { waitUntil: "networkidle" });
      const t = w.locator("#tygodnie .tydzien").nth(tydzien - 1);
      await rozwinTydzien(t);
      await t.locator(".dzien-kafel").first().click();
      await w.waitForSelector("#ekran-trening:not(.ukryty)");
    };
    const kartaW = w.locator('#cwiczenia [data-position="D1-S01"]');
    const polaW = w.locator("#panel .panel-pola input");
    const wPolach = async () => `${await polaW.nth(0).inputValue()}×${await polaW.nth(1).inputValue()}`;
    const zakonczSerie = async () => { await w.locator("#panel button.glowny").last().click(); await w.waitForTimeout(500); };

    await otworzDzienW(1);
    await kartaW.locator("details.jak-widelki summary").click();
    sprawdz("widełki, T1: 8–12 zamiast jednej liczby, od ilu zacząć i „Jak działają widełki?”",
      (await kartaW.locator(".kolumna-powt .wartosc").innerText()) === "8–12"
        && /w zapasie\. Zacznij od ok\. 10\.$/.test(await kartaW.locator(".cel-widelek").innerText())
        && /Gdy zrobisz 12 we wszystkich seriach/.test(await kartaW.locator("details.jak-widelki").innerText()),
      await kartaW.locator(".cel-widelek").innerText());
    await api(`/api/klient/${tokenW}/odczucie`, "POST",
      { positionId: "D1-S01", tydzien: 1, serie: [12, 12, 12].map((powtorzenia) => ({ ciezar: 20, powtorzenia })) });

    await otworzDzienW(2);
    sprawdz("po 3 × 12: „Nowy ciężar: 22,5 kg (było 20)”",
      /^Nowy ciężar: 22,5 kg \(było 20\)\. .*co najmniej 8\.$/.test(await kartaW.locator(".cel-widelek").innerText()),
      await kartaW.locator(".cel-widelek").innerText());
    await kartaW.locator("button.start").click();
    await w.waitForSelector("#ekran-seria:not(.ukryty)");
    const podpowiedzi = [await wPolach()];
    await polaW.nth(1).fill("9");
    await w.locator("#panel .ocena-przycisk", { hasText: "Za trudne" }).click();
    const zapowiedz = await w.locator("#panel .ocena-w-panelu .korekta-serii").innerText();
    await zakonczSerie();
    podpowiedzi.push(await wPolach());
    await w.locator("#panel .ocena-przycisk", { hasText: "Za trudne" }).click();
    const lzejW = await w.locator("#panel .ocena-w-panelu .korekta-serii").innerText();
    await w.locator("#panel .ocena-przycisk", { hasText: "Za trudne" }).click();   // zdjęta — seria 3 zostaje na 22,5
    await zakonczSerie();
    podpowiedzi.push(await wPolach());
    sprawdz("panel: „Za trudne” to powtórzenie mniej, a poniżej dołu zakresu — lżej",
      podpowiedzi.join(" | ") === "22.5×8 | 22.5×8 | 22.5×8" && zapowiedz === "Następna seria: 8 powt. (o 1 mniej)."
        && lzejW === "Następna seria: 20 kg × 8 (lżej o 2,5 kg).", `${podpowiedzi.join(" | ")} · ${zapowiedz} · ${lzejW}`);
    await zakonczSerie();
    const poT2 = await wT(2);
    sprawdz("…serie zapisane jak wpisane, a T3 zostaje na 22,5 kg",
      poT2.serie === "22.5×9 22.5×8 22.5×8" && (await wT(3)).kg === 22.5, `${poT2.serie} → ${(await wT(3)).kg} kg`);

    await otworzDzienW(3);
    await kartaW.locator("button.start").click();
    await w.waitForSelector("#ekran-seria:not(.ukryty)");
    await polaW.nth(1).fill("6");
    await zakonczSerie();
    const poPierwszej = `${await wPolach()} · ${await w.locator("#panel .korekta-serii").first().innerText()}`;
    await zakonczSerie();
    await zakonczSerie();
    sprawdz("pierwsza seria poniżej 8: następna lżej, z wyjaśnieniem, i lżej w kolejnym tygodniu",
      poPierwszej === "20×8 · Pierwsza seria wyszła poniżej 8 powt. — teraz lżej: 20 kg." && (await wT(4)).kg === 20,
      `${poPierwszej} → T4 ${(await wT(4)).kg} kg`);

    // Z listy: kto tylko zatwierdza propozycje, nie dostaje podwyżki — nawet
    // gdy ostatnio zrobił 3 × 12 („za trudne” wstrzymało wtedy ciężar).
    await api(`/api/klient/${tokenW}/odczucie`, "POST", { positionId: "D1-S01", tydzien: 3, feedback: "za trudne",
      serie: [12, 12, 12].map((powtorzenia) => ({ ciezar: 20, powtorzenia })) });
    await otworzDzienW(4);
    await kartaW.locator("button.wykonanie-przelacz").click();
    const wierszeW = kartaW.locator(".wiersz-serii");
    await wierszeW.nth(0).locator("input").nth(0).fill("20");
    await wierszeW.nth(0).locator("input").nth(1).fill("12");
    await wierszeW.nth(0).locator("input").nth(1).blur();
    await w.waitForTimeout(500);
    await kartaW.locator("button.wszystkie-tak-samo").click();
    await w.waitForTimeout(700);
    const poT4 = await wT(4);
    sprawdz("lista, „✓ Pozostałe serie tak samo”: ostatnia bez góry zakresu — bez niezapracowanej podwyżki",
      poT4.serie === "20×12 20×12 20×11" && (await wT(4)).kg === 20 && (await wT(5)).kg === 20, `${poT4.serie} → T5 ${(await wT(5)).kg} kg`);
    await otworzDzienW(5);
    sprawdz("zwykły tydzień: „Ostatnio … Dziś spróbuj …” i wszystko mieści się na telefonie",
      (await kartaW.locator(".cel-widelek").innerText()).replaceAll("\u00a0", " ") === "Ostatnio 12 · 12 · 11. Dziś spróbuj 12 · 12 · 12."
        && await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      await kartaW.locator(".cel-widelek").innerText());
    sprawdz("widełki na telefonie bez błędów w przeglądarce", bledyW.length === 0, bledyW.slice(0, 2).join(" | "));
    await w.close();
  }

  /*
   * Audyt, druga połowa: napisy, które tłumacz zostawiłby bez zmian, to mają
   * być wyłącznie nazwy ćwiczeń, linie rozgrzewki od trenera, liczby i skróty.
   * Polskie słowo bez polskich liter („Dalej”, „Zapisz”) bez wpisu w słowniku
   * wyszłoby właśnie tutaj.
   */
  audytPolskiej = false;
  {
    const nazwy = new Set([...await api("/api/cwiczenia"), ...await api("/api/cwiczenia-wlasne")].map((c: any) => c.nazwa));
    const linie = new Set<string>();
    for (const p of await api("/api/plany")) {
      for (const r of (await api(`/api/plany/${p.id}`)).zapisany.plan.rozgrzewki ?? []) {
        for (const l of String(r.tekst).split("\n")) linie.add(l.trim());
      }
    }
    const NEUTRALNE = /\b(kg|min|km|s|RPE|1RM|TOP SET|TOP|TS|OK|deload|Breathe Light|[A-E]\d+\.?)\b/g;
    const dozwolony = (t: string) => t.split(" · ").every((cz) => {
      const c = cz.replace(/^[✓—\s]+/, "").replace(/:$/, "");
      return nazwy.has(c) || linie.has(c) || !/\p{L}/u.test(c.replace(NEUTRALNE, ""));
    });
    const nieznane = [...bezZmian].filter((t) => !dozwolony(t)).sort();
    sprawdz("plan po angielsku: bez tłumaczenia zostają tylko nazwy ćwiczeń, linie rozgrzewki trenera, liczby i skróty",
      nieznane.length === 0 && bezZmian.size > 0,
      nieznane.length ? `${nieznane.length}: „${nieznane.slice(0, 4).join("”, „")}”` : `${bezZmian.size} takich napisów`);
  }

  // ── 40. plan po angielsku (27.10.2026) ────────────────────────────
  //
  // Trener: „dodaj opcję przed wysłaniem linku, żeby oznaczyć plan na
  // anglojęzyczny — wtedy cały plan z linku ma być po angielsku”. Plan
  // z rozgrzewką trenera, historią „Ostatnio” i filmem: trener zaznacza
  // angielski i tłumaczy rozgrzewkę, klient otwiera ten sam link.
  {
    const { teksty } = await api(`/api/plany/${idRecznego}/jezyk`);
    const NASZE: Record<string, string> = { "5 min rower": "5 min bike", "2 × 10 dead bug": "2 × 10 dead bugs" };
    await api(`/api/plany/${idRecznego}/jezyk`, "PUT", { jezyk: "en",
      tlumaczenia: Object.fromEntries(teksty.map((t: any) => [t.pl, NASZE[t.pl] ?? `EN ${t.pl}`])) });
    /** Teksty na stronie, które wyglądają na polskie — także na ukrytych ekranach. */
    const poPolsku = () => s.evaluate(async () => {
      const { wygladaPoPolsku } = await import("/klient/angielski.js");
      const wyniki: string[] = [];
      const idz = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let w = idz.nextNode(); w; w = idz.nextNode()) {
        const t = (w.textContent ?? "").replace(/\s+/g, " ").trim();
        if (t && !w.parentElement?.closest('[translate="no"], script, style') && wygladaPoPolsku(t)) wyniki.push(t);
      }
      for (const e of document.querySelectorAll("[placeholder], [aria-label], [title]")) {
        for (const a of ["placeholder", "aria-label", "title"]) {
          const t = e.getAttribute(a);
          if (t && wygladaPoPolsku(t)) wyniki.push(`${a}: ${t}`);
        }
      }
      return wyniki;
    });
    const wystaje = () => s.evaluate(() => document.documentElement.scrollWidth > innerWidth);

    await s.goto(`${adres}${sciezkaRecznego}`, { waitUntil: "networkidle" });
    await s.waitForFunction(() => document.documentElement.lang === "en", null, { timeout: 8000 }).catch(() => null);
    const glowny = await poPolsku();
    sprawdz("po angielsku: strona główna bez polskich napisów, także na ukrytych ekranach",
      await s.evaluate(() => document.documentElement.lang) === "en" && glowny.length === 0
        && (await s.locator("#nastepny-trening .cta-etykieta").textContent() ?? "").match(/^(Next workout|Back to the workout)$/) !== null
        && (await s.locator(".sekcja-tytul").first().textContent()) === "Weeks of the cycle"
        && await s.title() === "Training",
      glowny.slice(0, 4).join(" | ") || await s.locator("#nastepny-trening").innerText());
    const instrukcjaEn = await s.locator("#pokaz-instrukcje").getAttribute("href") ?? "";
    sprawdz("po angielsku: „How to use the app” prowadzi do angielskiej instrukcji, z powrotem do planu",
      instrukcjaEn.startsWith("/instrukcja/en?wroc=")
        && await s.locator("#instrukcja-otworz").getAttribute("href") === instrukcjaEn
        && /How to use the training app/.test(await (await fetch(`${adres}${instrukcjaEn}`)).text()),
      instrukcjaEn);
    await rozwinTydzien(s.locator("#tygodnie .tydzien").nth(1));
    sprawdz("po angielsku: tydzień i dzień — „Week 2”, „of 6”, „Day I”, „1 of 1 workout”",
      /^Week 2\s*of \d/.test(await s.locator("#tygodnie .tydzien").nth(1).locator(".tydzien-nazwa").innerText())
        && (await s.locator("#tygodnie .tydzien").nth(1).locator(".dzien-kafel .nazwa").first().innerText()) === "Day I",
      (await s.locator("#tygodnie .tydzien").nth(1).innerText()).replace(/\n/g, " · ").slice(0, 120));
    await s.locator("#tygodnie .tydzien").nth(1).locator(".dzien-kafel").first().click();
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    const dzien = await poPolsku();
    const deadBugEn = s.locator('#cwiczenia [data-position="D1-S03"]');
    sprawdz("po angielsku: dzień treningu — rozgrzewka trenera przetłumaczona, „Last time (W1)”, „as in W1”",
      dzien.length === 0
        && (await s.locator("#cwiczenia .rozgrzewka li").allInnerTexts()).join(" | ") === "5 min bike | 2 × 10 dead bugs"
        && (await deadBugEn.locator(".ostatnio").innerText()) === "Last time (W1): 2 kg × 10"
        && /as in W1/.test(await deadBugEn.locator(".kolumna-ciezar").innerText())
        && (await s.locator("#zakoncz").innerText()) === "Finish workout",
      dzien.slice(0, 4).join(" | ") || (await deadBugEn.innerText()).replace(/\n/g, " · ").slice(0, 160));
    sprawdz("po angielsku: dzień treningu mieści się na telefonie", !(await wystaje()));
    await deadBugEn.getByRole("button", { name: "▶ Start this exercise" }).click();
    await s.waitForSelector("#ekran-seria:not(.ukryty)");
    const panelEn = await poPolsku();
    sprawdz("po angielsku: panel serii — „Set 1 of …”, „Finish set”, bez polskich napisów",
      panelEn.length === 0 && /^Set\s*1\s*of/.test(await s.locator("#panel .kolumna-seria").textContent() ?? "")
        && (await s.locator("#panel button.glowny").last().textContent()) === "Finish set",
      panelEn.slice(0, 4).join(" | ") || (await s.locator("#panel").innerText()).replace(/\n/g, " · ").slice(0, 160));
    sprawdz("po angielsku: panel mieści się na telefonie", !(await wystaje()));
    // Karta filmu rozgrzewki — w aplikacji, po angielsku.
    await s.locator("#panel .rozgrzewka button.film-karta").click();
    await s.waitForSelector(".karta-cw", { timeout: 5000 });
    const kartaEn = await poPolsku();
    sprawdz("po angielsku: karta filmu — „Warm-up”, „Back to the workout”",
      kartaEn.length === 0 && (await s.locator(".karta-cw h2").innerText()) === "Warm-up"
        && (await s.locator(".karta-cw-wroc").innerText()) === "Back to the workout",
      kartaEn.slice(0, 4).join(" | ") || (await s.locator(".karta-cw").innerText()).replace(/\n/g, " · ").slice(0, 160));
    await s.locator(".karta-cw-wroc").click();
    await s.click("#wroc-z-serii");
    await s.waitForSelector("#ekran-trening:not(.ukryty)");
    await s.click("#wroc-z-treningu");
    await s.waitForSelector("#ekran-tygodnie:not(.ukryty)");
    await s.click("#pokaz-pomiary");
    await s.waitForSelector("#ekran-pomiary:not(.ukryty)");
    const pomiaryEn = await poPolsku();
    sprawdz("po angielsku: serie maksymalne — „Max sets”, „Your current 1RM”, „Save set”",
      pomiaryEn.length === 0 && (await s.locator("#ekran-pomiary h1").innerText()) === "Max sets"
        && (await s.locator("#pomiary").innerText()).includes("Your current 1RM:"),
      pomiaryEn.slice(0, 4).join(" | ") || (await s.locator("#pomiary").innerText()).replace(/\n/g, " · ").slice(0, 160));
    await s.click("#wroc-z-pomiarow");
    // Z powrotem po polsku — telefon przeładowuje się sam przy najbliższym zapisie albo wejściu.
    await api(`/api/plany/${idRecznego}/jezyk`, "PUT", { jezyk: "pl" });
    await s.goto(`${adres}${sciezkaRecznego}`, { waitUntil: "networkidle" });
    // Telefon pokazuje najpierw zapamiętany widok (po angielsku), a gdy serwer
    // powie „po polsku” — przeładowuje się. Czekamy, aż przeładowanie minie.
    let poPolskuZnow = false;
    for (let i = 0; i < 40 && !poPolskuZnow; i++) {
      poPolskuZnow = await s.evaluate(() => document.documentElement.lang === "pl"
        && document.querySelector(".sekcja-tytul")?.textContent === "Tygodnie cyklu").catch(() => false);
      if (!poPolskuZnow) await s.waitForTimeout(250);
    }
    sprawdz("z powrotem po polsku: ten sam link pokazuje polską aplikację", poPolskuZnow);
  }

  const braki = [...brakiTlumaczenia].sort();
  if (process.env.BRAKI_TLUMACZENIA) {
    writeFileSync(process.env.BRAKI_TLUMACZENIA, braki.join("\n") + "\n");
    writeFileSync(`${process.env.BRAKI_TLUMACZENIA}.bez-zmian`, [...bezZmian].sort().join("\n") + "\n");
  }
  sprawdz("plan po angielsku: słownik zna każdy polski tekst, który pojawił się w aplikacji",
    braki.length === 0, braki.length ? `${braki.length} bez tłumaczenia, np. „${braki.slice(0, 3).join("”, „")}”` : "wszystkie");

  console.log(bledy.length
    ? `\n  błędy w przeglądarce: ${JSON.stringify(bledy.slice(0, 3))}`
    : "\n  błędów w przeglądarce: brak");
  doliczBledy(bledy.length);
});

podsumuj("cała pętla klienta działa");
