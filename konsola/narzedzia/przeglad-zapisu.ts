#!/usr/bin/env node
/**
 * Przegląd zapisu treningu — wszystko, co na siłowni idzie nie tak (25.12.2026).
 *
 *   npm run przeglad-zapisu
 *
 * Prawdziwa przeglądarka i prawdziwy serwer: pełna pamięć telefonu, brak
 * internetu, zamknięta aplikacja, szybkie wpisywanie na wolnej sieci, trener
 * zmieniający plan, awaria serwera. W każdym scenariuszu liczą się dwie rzeczy:
 * co jest u trenera i co klient widzi na ekranie.
 *
 * Reguły samej kolejki — `testy/zapis-klienta.test.ts` (bez przeglądarki).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { podsumuj, sprawdz, zKonsola, type Srodowisko } from "./przegladarka.ts";

const TELEFON = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const ZRZUTY = process.env.ZRZUTY;
let numer = 0;

await zKonsola(4197, async (przegladarka, { adres, api }: Srodowisko) => {
  const braki = new Set<string>();
  const bledyStron: string[] = [];

  /** Świeży klient z planem i telefonem, na liście pierwszego dnia. */
  async function nowy(opcje: { otworz?: boolean } = {}) {
    const klient = `Zapis Testowy ${++numer}`;
    const id = (await api("/api/plany", "POST", { klient, wersja: 1 })).zapisany.id;
    const plan = (await api(`/api/plany/${id}`)).zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0016";
    plan.sloty[1].cwiczenieId = "EX-0010";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0016", ciezar: 80, powtorzenia: 1 }, { cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
    await api(`/api/plany/${id}`, "PUT", { plan, dataStartu: null, status: "wysłany" });
    const sciezka = (await api(`/api/plany/${id}/link`, "POST")).sciezka;
    const kontekst = await przegladarka.newContext(TELEFON);
    await kontekst.exposeBinding("__brak", (_z: unknown, t: string, p: string) => { if (p === "brak") braki.add(t); });
    await kontekst.addInitScript(() => {
      if (location.pathname.startsWith("/k/")) import("/klient/angielski.js" as string).then((m) => m.audytuj((t: string, p: string) => (window as any).__brak(t, p))).catch(() => {});
    });
    const s = await kontekst.newPage();
    const bledy: string[] = [];
    kontekst.on("weberror", (e: any) => { bledy.push(e.error().message); bledyStron.push(e.error().message); });
    const wejdz = async (strona = s) => {
      const t = strona.locator("#tygodnie .tydzien").first();
      if (!(await t.evaluate((d: HTMLDetailsElement) => d.open))) await t.locator("summary").click();
      await strona.locator("#tygodnie .dzien-kafel").first().click();
      await strona.waitForSelector("#ekran-trening:not(.ukryty)");
    };
    await s.goto(adres + sciezka, { waitUntil: "networkidle" });
    // Aplikacja ma się otwierać bez sieci — czekamy na jej pliki w pamięci.
    await s.evaluate(() => navigator.serviceWorker.ready);
    await s.waitForTimeout(400);
    if (opcje.otworz !== false) await wejdz();
    const token = sciezka.replace("/k/", "");
    return {
      id, sciezka, token, kontekst, s, bledy, wejdz,
      baza: async () => (await api(`/api/plany/${id}`)).zapisany,
      kolejka: (strona = s) => strona.evaluate((t: string) => JSON.parse(localStorage.getItem(`kolejka-${t}`) || "[]").length, token),
      pasek: (strona = s) => strona.locator("#stan-polaczenia").evaluate((e: HTMLElement) =>
        (e.classList.contains("ukryty") ? "" : e.innerText.replace(/\s+/g, " ").trim())),
      naglowek: (strona = s) => strona.locator(".ekran:not(.ukryty) .stan-zapisu").first().innerText(),
      zrzut: async (nazwa: string) => {
        if (!ZRZUTY) return;
        mkdirSync(ZRZUTY, { recursive: true });
        await s.screenshot({ path: join(ZRZUTY, `${nazwa}.png`) });
      },
    };
  }
  type Telefon = Awaited<ReturnType<typeof nowy>>;
  const karta = (t: Telefon, i = 0, strona = t.s) => strona.locator("#cwiczenia .cwiczenie").nth(i);
  /** Wpisuje serię w pierwszym wolnym wierszu karty — jak klient, palcem. */
  async function wpisz(t: Telefon, kg: number, powt: number, i = 0, strona = t.s) {
    const k = karta(t, i, strona);
    const rozwin = k.getByRole("button", { name: /Wpisz serie ręcznie|edytuj/ });
    if (await k.locator(".wykonanie-pola.ukryty").count()) await rozwin.first().click();
    const wiersz = k.locator(".wykonanie-pola .wiersz-serii").filter({ has: strona.locator("input") });
    const ile = await wiersz.count();
    for (let n = 0; n < ile; n++) {
      const w = wiersz.nth(n);
      const proponowana = await w.evaluate((e: HTMLElement) => e.classList.contains("proponowana"));
      const pola = w.locator("input");
      if (!proponowana && await pola.nth(0).inputValue()) continue;
      await pola.nth(0).fill(String(kg));
      await pola.nth(1).fill(String(powt));
      await pola.nth(1).blur();
      return;
    }
    throw new Error("brak wolnego wiersza serii");
  }
  const zakoncz = async (strona: any) => {
    await strona.locator("#zakoncz").click();
    const pytanie = strona.locator(".okienko").getByRole("button", { name: "Zapisz i zakończ" });
    if (await pytanie.count()) await pytanie.click();
    await strona.waitForSelector("#ekran-tygodnie:not(.ukryty)");
  };
  const serie = (p: any, i = 0) => p.wykonania.find((w: any) => w.positionId === p.plan.sloty[i].positionId && w.tydzien === 1)?.serie ?? [];
  const czekaj = async (warunek: () => Promise<boolean>, ms = 8000) => {
    for (const koniec = Date.now() + ms; Date.now() < koniec;) { if (await warunek()) return true; await new Promise((g) => setTimeout(g, 100)); }
    return false;
  };

  // Każdy scenariusz ma własnego klienta i własny telefon, więc idą po cztery naraz.
  const scenariusze: (() => Promise<void>)[] = [];

  // ── 1. zwykły trening ─────────────────────────────────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    await wpisz(t, 57.5, 8);
    await zakoncz(t.s);
    const pokazal = await czekaj(async () => (await t.pasek()) === "✓ Trening zapisany u trenera");
    await t.zrzut("1-zapisany");
    sprawdz("zwykły trening: po zakończeniu klient widzi „✓ Trening zapisany u trenera”",
      pokazal && (await t.baza()).ukonczoneDni.length === 1 && await t.naglowek() === "✓ Zapisane u trenera", await t.naglowek());
    sprawdz("…a pasek sam znika", await czekaj(async () => (await t.pasek()) === ""));
    await t.kontekst.close();
  });

  // ── 2. pełna pamięć telefonu ──────────────────────────────────────
  // Odtworzone 25.12.2026: klient widział zakończony trening, serwer nie dostał nic.
  scenariusze.push(async () => {
    const t = await nowy();
    await t.s.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("pełna", "QuotaExceededError"); }; });
    await wpisz(t, 57.5, 8);
    await zakoncz(t.s);
    const doszlo = await czekaj(async () => (await t.baza()).ukonczoneDni.length === 1);
    const b = await t.baza();
    sprawdz("pełna pamięć telefonu: serie i zakończenie treningu są u trenera", doszlo && serie(b).length > 0,
      `serii ${serie(b).length} · zakończonych dni ${b.ukonczoneDni.length}`);
    sprawdz("…bez błędów w aplikacji", t.bledy.length === 0, t.bledy.join(" | "));
    await t.kontekst.close();
  });
  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await t.s.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("pełna", "QuotaExceededError"); }; });
    await wpisz(t, 57.5, 8);
    const ostrzega = await czekaj(async () => /Pamięć telefonu jest pełna — nie zamykaj aplikacji/.test(await t.pasek()));
    await t.zrzut("2-pelna-pamiec-offline");
    sprawdz("pełna pamięć i brak internetu: aplikacja mówi, żeby jej nie zamykać", ostrzega, await t.pasek());
    await t.kontekst.setOffline(false);
    sprawdz("…a po powrocie internetu wysyła", await czekaj(async () => serie(await t.baza()).length === 1));
    await t.kontekst.close();
  });

  // ── 3. internet znika w trakcie treningu ──────────────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    await wpisz(t, 57.5, 8);
    await czekaj(async () => serie(await t.baza()).length === 1);
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 7);
    await wpisz(t, 55, 8);
    const czeka = await czekaj(async () => /^⏳ \d+ wpis\S* czeka\S* na internet\. Są zapisane w telefonie/.test(await t.pasek()));
    await t.zrzut("3-offline-w-trakcie");
    sprawdz("bez internetu: pasek mówi, ile wpisów czeka", czeka && await t.naglowek() === "⏳ Czeka na wysłanie", await t.pasek());
    const strzalka = await t.s.evaluate(() => {
      const r = document.querySelector("#wroc-z-treningu")!.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id;
    });
    sprawdz("…pasek nie zasłania „←”", strzalka === "wroc-z-treningu", String(strzalka));
    await zakoncz(t.s);
    const pasek = await t.pasek();
    await t.zrzut("3-offline-koniec");
    sprawdz("…po zakończeniu: trening w telefonie, wyśle się, gdy wróci internet — nie „zapisany u trenera”",
      /Trening zapisany w telefonie — wyśle się, gdy wróci internet/.test(pasek) && (await t.baza()).ukonczoneDni.length === 0, pasek);
    await t.kontekst.setOffline(false);
    const doszlo = await czekaj(async () => (await t.baza()).ukonczoneDni.length === 1);
    const lista = serie(await t.baza()).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" ");
    sprawdz("…po powrocie internetu wszystko u trenera, w kolejności", doszlo && lista.startsWith("57.5×8 57.5×7 55×8"), lista);
    sprawdz("…i klient widzi potwierdzenie", await czekaj(async () => (await t.pasek()).startsWith("✓ ")), await t.pasek());
    await t.kontekst.close();
  });

  // ── 4. aplikacja zamknięta przed wysłaniem ────────────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await wpisz(t, 57.5, 7);
    await t.s.close();
    const s2 = await t.kontekst.newPage();
    await s2.goto(adres + t.sciezka);
    await s2.waitForSelector("#tygodnie .tydzien");
    sprawdz("zamknięta i otwarta bez internetu: dalej mówi, że wpisy czekają",
      await czekaj(async () => /^⏳ \d+ wpis\S* czeka\S* na internet/.test(await t.pasek(s2))), await t.pasek(s2));
    await t.wejdz(s2);
    await wpisz(t, 55, 6, 0, s2);
    await s2.close();
    await t.kontekst.setOffline(false);
    const s3 = await t.kontekst.newPage();
    await s3.goto(adres + t.sciezka);
    const doszlo = await czekaj(async () => serie(await t.baza()).length === 3);
    sprawdz("…seria dopisana po ponownym otwarciu nie kasuje poprzednich; po powrocie internetu są wszystkie", doszlo,
      serie(await t.baza()).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" "));
    await t.kontekst.close();
  });

  // ── 5. plan się pobiera, ale zapis nie przechodzi ─────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await t.s.close();
    await t.kontekst.setOffline(false);
    const s2 = await t.kontekst.newPage();
    let blokada = true;
    await s2.route("**/api/klient/*/odczucie", (r: any) => (blokada ? r.fulfill({ status: 503, body: "Service Unavailable" }) : r.continue()));
    await s2.goto(adres + t.sciezka, { waitUntil: "networkidle" });
    await t.wejdz(s2);
    await wpisz(t, 57.5, 7, 0, s2);
    sprawdz("serwer chwilowo nie przyjmuje: pasek mówi, że próbuje ponownie",
      await czekaj(async () => /na wysłanie\. Próbuję ponownie/.test(await t.pasek(s2))), await t.pasek(s2));
    blokada = false;
    // Bez dotykania telefonu — próba wraca sama.
    const doszlo = await czekaj(async () => serie(await t.baza()).length === 2, 45_000);
    sprawdz("…gdy serwer wstaje, zapis wychodzi sam, bez dotykania telefonu — z serią sprzed zamknięcia", doszlo,
      `serii u trenera: ${serie(await t.baza()).length}`);
    await t.kontekst.close();
  });

  // ── 6. szybkie wpisywanie na wolnej sieci ─────────────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    let opoznienie = 900;
    await t.s.route("**/api/klient/*/odczucie", async (r: any) => {
      const ile = (opoznienie = Math.max(100, opoznienie - 250));
      await new Promise((g) => setTimeout(g, ile));
      await r.continue().catch(() => {});
    });
    for (const [kg, p] of [[57.5, 8], [57.5, 7], [55, 8]]) await wpisz(t, kg!, p!);
    await wpisz(t, 70, 5, 1);
    await karta(t, 0).getByRole("button", { name: "Za trudne" }).click();
    await czekaj(async () => (await t.kolejka()) === 0, 15_000);
    const b = await t.baza();
    const pierwsze = serie(b).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" ");
    sprawdz("szybkie zapisy na wolnej sieci: wszystkie serie, ocena i drugie ćwiczenie, bez dubli",
      pierwsze === "57.5×8 57.5×7 55×8" && serie(b, 1)[0]?.ciezar === 70
        && b.wykonania.find((w: any) => w.positionId === b.plan.sloty[0].positionId)?.feedback === "za trudne"
        && b.wykonania.length === 2, `${pierwsze} · wykonań ${b.wykonania.length}`);
    await t.kontekst.close();
  });

  // ── 7. trener zmienia plan, gdy telefon ma niewysłane zapisy ───────
  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await wpisz(t, 70, 5, 1);
    const b = await t.baza();
    b.plan.sloty[0].cwiczenieId = null;
    await api(`/api/plany/${t.id}`, "PUT", { plan: b.plan, dataStartu: null, status: "wysłany", zmieniony: b.zmieniony });
    await api(`/api/plany/${t.id}/zatwierdz`, "POST");
    await t.kontekst.setOffline(false);
    const widzi = await czekaj(async () => /⚠ Nie zapisano:/.test(await t.pasek()));
    await t.zrzut("7-nie-zapisano");
    const pasek = await t.pasek();
    sprawdz("trener wyjął ćwiczenie: klient widzi, czego nie zapisano i dlaczego",
      widzi && /Nie ma takiego ćwiczenia/.test(pasek) && !/Wpis przy ćwiczeniu|i jeszcze/.test(pasek) && await t.naglowek() === "⚠ Nie wszystko zapisane", pasek);
    sprawdz("…a zapis drugiego ćwiczenia doszedł", await czekaj(async () => serie(await t.baza(), 1).length === 1));
    await t.s.reload({ waitUntil: "networkidle" });
    sprawdz("…komunikat zostaje po ponownym otwarciu, aż klient go potwierdzi", /⚠ Nie zapisano:/.test(await t.pasek()));
    await t.s.locator("#stan-polaczenia").getByRole("button", { name: "Rozumiem" }).click();
    sprawdz("…„Rozumiem” go zamyka", await t.pasek() === "" && await t.naglowek() === "✓ Zapisane u trenera", await t.naglowek());
    await t.kontekst.close();
  });
  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    const nastepny = (await api(`/api/plany/${t.id}/kopia`, "POST", { wersja: 2 })).zapisany;
    await api(`/api/plany/${nastepny.id}`, "PUT", { plan: nastepny.plan, dataStartu: null, status: "wysłany", zmieniony: nastepny.zmieniony });
    await t.kontekst.setOffline(false);
    const doszlo = await czekaj(async () => serie(await t.baza()).length === 1);
    const nowyPlan = (await api(`/api/plany/${nastepny.id}`)).zapisany;
    sprawdz("trener wysłał następny cykl: zaległa seria trafia do starego planu, nie do nowego",
      doszlo && nowyPlan.wykonania.length === 0, `stary ${serie(await t.baza()).length} · nowy ${nowyPlan.wykonania.length}`);
    await t.kontekst.close();
  });

  // ── 8. link wyłączony przez trenera ───────────────────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await api(`/api/plany/${t.id}/link`, "DELETE");
    await t.kontekst.setOffline(false);
    const mowi = await czekaj(async () => /Link nieaktualny/.test(await t.pasek()));
    sprawdz("wyłączony link: klient to widzi, a niewysłany zapis zostaje w telefonie", mowi && await t.kolejka() > 0, `${await t.pasek()} · w telefonie ${await t.kolejka()}`);
    await t.kontekst.close();
  });

  // ── 9. telefon zablokowany w trakcie wpisywania ───────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    await wpisz(t, 57.5, 8);
    const w = karta(t).locator(".wykonanie-pola .wiersz-serii").filter({ has: t.s.locator("input") }).nth(0).locator("input").nth(1);
    await w.fill("6");
    await t.s.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    });
    sprawdz("ekran zgaszony w trakcie wpisywania: liczba z pola i tak się zapisuje",
      await czekaj(async () => serie(await t.baza())[0]?.powtorzenia === 6), JSON.stringify(serie(await t.baza())));
    await t.kontekst.close();
  });

  // ── dwa urządzenia naraz ──────────────────────────────────────────
  scenariusze.push(async () => {
    const t = await nowy();
    const tablet = await przegladarka.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
    const s2 = await tablet.newPage();
    await s2.goto(adres + t.sciezka, { waitUntil: "networkidle" });
    await t.wejdz(s2);
    // Telefon wpisuje dwie serie, tablet — otwarty wcześniej — dopisuje trzecią.
    await wpisz(t, 57.5, 8);
    await wpisz(t, 57.5, 7);
    await czekaj(async () => serie(await t.baza()).length === 2 && (await t.kolejka()) === 0);
    const k = karta(t, 0, s2);
    await k.getByRole("button", { name: /Wpisz serie ręcznie/ }).click();
    const trzecia = k.locator(".wykonanie-pola .wiersz-serii").nth(2).locator("input");
    await trzecia.nth(0).fill("55"); await trzecia.nth(1).fill("6"); await trzecia.nth(1).blur();
    await czekaj(async () => serie(await t.baza())[2]?.powtorzenia === 6);
    const lista = serie(await t.baza()).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" ");
    sprawdz("telefon i tablet naraz: serie z obu urządzeń zostają", lista === "57.5×8 57.5×7 55×6", lista);
    await tablet.close(); await t.kontekst.close();
  });

  // ── 10. uszkodzona pamięć telefonu ────────────────────────────────
  scenariusze.push(async () => {
    const t = await nowy({ otworz: false });
    await t.s.evaluate((tok: string) => { localStorage.setItem(`widok-${tok}`, "{uszkodzone"); localStorage.setItem(`kolejka-${tok}`, "[{"); }, t.token);
    await t.s.reload({ waitUntil: "networkidle" });
    await t.wejdz();
    await wpisz(t, 57.5, 8);
    sprawdz("uszkodzona pamięć: aplikacja się otwiera i zapisuje", await czekaj(async () => serie(await t.baza()).length === 1));
    await t.kontekst.close();
  });

  // ── 11. poprawki po przeglądzie (25.12.2026) ──────────────────────
  /** Zamyka aplikację bez sieci. Próby wysłania muszą się już nie udać — inaczej zapis dojdzie w chwili zamykania. */
  async function zamknij(t: Telefon) {
    await czekaj(async () => /czeka\S* na internet/.test(await t.pasek()));
    await t.s.waitForTimeout(500);
    await t.s.close();
  }
  /** Zamyka aplikację z jedną serią, która nie wyszła, i oddaje nową kartę — jeszcze pustą. */
  async function zZaleglaSeria(t: Telefon) {
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await zamknij(t);
    await t.kontekst.setOffline(false);
    return await t.kontekst.newPage();
  }
  const tekst = (strona: any) => strona.evaluate(() => document.body.innerText.replace(/\s+/g, " ").trim());
  const wiersz = (t: Telefon, nr: number, i = 0, strona = t.s) =>
    karta(t, i, strona).locator(".wykonanie-pola .wiersz-serii").nth(nr);
  const zgas = (strona: any, zgaszony: boolean) => strona.evaluate((h: boolean) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, zgaszony);
  const awaria = async (t: Telefon, strona = t.s) => {
    const stan = { trwa: true, prob: 0 };
    await strona.route("**/api/klient/*/*", (r: any) => {
      if (r.request().method() !== "POST") return r.continue();
      stan.prob++;
      return stan.trwa ? r.fulfill({ status: 503, body: "Service Unavailable" }) : r.continue();
    });
    return stan;
  };

  scenariusze.push(async () => {
    const t = await nowy();
    const s2 = await zZaleglaSeria(t);
    // Odpowiedź z planem ułożona przed zapisem, a dostarczona po nim.
    let ktore = 0;
    await s2.route(`**/api/klient/${t.token}`, async (r: any) => {
      const odp = await r.fetch();
      if (++ktore === 1) await new Promise((g) => setTimeout(g, 1500));
      await r.fulfill({ response: odp });
    });
    await s2.goto(adres + t.sciezka);
    await s2.waitForSelector("#tygodnie .tydzien");
    await czekaj(async () => ktore > 0);
    await s2.waitForTimeout(300);
    await s2.evaluate(() => dispatchEvent(new Event("online")));
    await czekaj(async () => serie(await t.baza()).length === 1);
    await s2.waitForTimeout(2200);
    await t.wejdz(s2);
    await wpisz(t, 55, 6, 0, s2);
    await czekaj(async () => serie(await t.baza()).at(-1)?.powtorzenia === 6);
    const lista = serie(await t.baza()).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" ");
    sprawdz("plan z serwera spóźniony za zapisem: seria nie znika z ekranu i następna jej nie nadpisuje", lista === "57.5×8 55×6", lista);
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    const serwer = await awaria(t);
    await wpisz(t, 57.5, 8);
    await czekaj(async () => serwer.prob > 0);
    const notatka = karta(t, 1).locator(".notatka-klienta");
    await notatka.locator("summary").click();
    await notatka.locator("textarea").focus();
    await t.s.keyboard.type("boli ko");
    serwer.trwa = false;
    await czekaj(async () => (await t.kolejka()) === 0, 25_000);
    await t.s.waitForTimeout(700);
    await t.s.keyboard.type("lano");
    sprawdz("próba wysłania wraca w trakcie pisania notatki: tekst zostaje pod palcami",
      await notatka.locator("textarea").inputValue() === "boli kolano", await notatka.locator("textarea").inputValue());
    // Przerysowanie po wyjściu z pola — szkic notatki ma je przeżyć.
    await t.s.evaluate(() => (document.activeElement as HTMLElement).blur());
    await t.s.waitForTimeout(800);
    sprawdz("…także po wyjściu z pola bez „Zapisz notatkę”", await notatka.locator("textarea").inputValue() === "boli kolano");
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    const serwer = await awaria(t);
    for (const [kg, p] of [[57.5, 8], [57.5, 7], [55, 8]]) await wpisz(t, kg!, p!);
    await t.s.waitForTimeout(1500);
    const dotad = serwer.prob, od = Date.now();
    await karta(t, 1).getByRole("button", { name: /Wpisz serie ręcznie/ }).click();
    const kg = wiersz(t, 0, 1).locator("input").nth(0);
    await kg.focus();
    await t.s.keyboard.type("7");
    serwer.trwa = false;
    const wrocila = await czekaj(async () => serwer.prob > dotad, 20_000);
    sprawdz("trzy serie wpisane podczas awarii nie odsuwają następnej próby o minuty", wrocila, `po ${Math.round((Date.now() - od) / 1000)} s`);
    await czekaj(async () => (await t.kolejka()) === 0);
    await t.s.waitForTimeout(500);
    await t.s.keyboard.type("0");
    sprawdz("próba wysłania wraca w trakcie wpisywania ciężaru: liczba nie jest ucinana",
      await kg.inputValue() === "70" && serie(await t.baza(), 1).length === 0, `${await kg.inputValue()} · ${JSON.stringify(serie(await t.baza(), 1))}`);
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    const serwer = await awaria(t);
    await wpisz(t, 57.5, 8);
    await czekaj(async () => serwer.prob > 0);
    await t.s.locator("#prowadz").click();
    const kg = t.s.locator("#panel input").first();
    await kg.fill("61");
    // Klient odkłada telefon: pole już nie jest wybrane, a seria jeszcze niezakończona.
    await t.s.evaluate(() => (document.activeElement as HTMLElement).blur());
    serwer.trwa = false;
    await czekaj(async () => (await t.kolejka()) === 0, 25_000);
    await t.s.waitForTimeout(700);
    sprawdz("prowadzenie: ciężar wpisany przed końcem serii nie znika, gdy próba wysłania wraca", await kg.inputValue() === "61", await kg.inputValue());
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await api(`/api/plany/${t.id}/link`, "DELETE");
    await zamknij(t);
    await t.kontekst.setOffline(false);
    const nowyLink = (await api(`/api/plany/${t.id}/link`, "POST")).sciezka;
    const s2 = await t.kontekst.newPage();
    await s2.goto(adres + nowyLink, { waitUntil: "networkidle" });
    const doszlo = await czekaj(async () => serie(await t.baza()).length === 1);
    const stare = await s2.evaluate((k: string) => localStorage.getItem(k), `kolejka-${t.token}`);
    sprawdz("nowy link od trenera: seria, która została pod starym, dochodzi", nowyLink !== t.sciezka && doszlo && stare === null);
    await t.wejdz(s2);
    sprawdz("…i widać ją na ekranie", /57,5 kg × 8/.test(await karta(t, 0, s2).locator(".wykonanie-opis").innerText()), await karta(t, 0, s2).locator(".wykonanie-opis").innerText());
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await wpisz(t, 60, 800, 1);
    await zamknij(t);
    await t.kontekst.setOffline(false);
    const b = await t.baza();
    await api(`/api/plany/${t.id}`, "PUT", { plan: b.plan, dataStartu: null, status: "szkic", zmieniony: b.zmieniony });
    const s2 = await t.kontekst.newPage();
    await s2.goto(adres + t.sciezka, { waitUntil: "networkidle" });
    await czekaj(async () => /Trener przygotowuje Twój plan/.test(await tekst(s2)));
    const widac = await tekst(s2);
    sprawdz("trener przygotowuje plan, a wpis się nie zapisał: klient widzi to obok komunikatu",
      /Trener przygotowuje Twój plan/.test(widac) && /⚠ Nie zapisano:/.test(widac), widac.slice(0, 160));
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await t.s.evaluate((k: string) => localStorage.removeItem(k), `widok-${t.token}`);
    await zamknij(t);
    const s2 = await t.kontekst.newPage();
    await s2.goto(adres + t.sciezka);
    await czekaj(async () => /wpisy? czeka/.test(await tekst(s2)));
    const widac = await tekst(s2);
    sprawdz("bez internetu i bez planu w telefonie: komunikat nie mówi „nic zapisanego”, gdy wpisy czekają",
      /Twoje wpisy są w telefonie/.test(widac) && /czekają? na internet/.test(widac) && !/nic zapisanego/.test(widac), widac);
    await s2.close();
    await t.kontekst.setOffline(false);
    const s3 = await t.kontekst.newPage();
    let blokada = true;
    await s3.route(`**/api/klient/${t.token}`, (r: any) => (blokada ? r.fulfill({ status: 503, body: "x" }) : r.continue()));
    await s3.goto(adres + t.sciezka);
    await czekaj(async () => blokada && serie(await t.baza()).length === 1);
    blokada = false;
    sprawdz("serwer nie oddał planu: zaległe wpisy i tak wychodzą, a potem pokazuje się plan",
      serie(await t.baza()).length === 1 && await czekaj(async () => (await s3.locator("#tygodnie .tydzien").count()) > 0));
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    const s2 = await zZaleglaSeria(t);
    await s2.route(`**/api/klient/${t.token}`, () => { /* serwer milczy */ });
    await s2.goto(adres + t.sciezka);
    await s2.waitForSelector("#tygodnie .tydzien");
    await s2.waitForTimeout(500);
    const napis = await t.naglowek(s2);
    sprawdz("plan się nie pobiera: nagłówek nie mówi „Wysyłam”, gdy nic nie wychodzi", napis === "⏳ Czeka na wysłanie", napis);
    sprawdz("…a zaległa seria wychodzi mimo to", await czekaj(async () => serie(await t.baza()).length === 1, 22_000));
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    await wpisz(t, 57.5, 8);
    const kg = wiersz(t, 1).locator("input").nth(0);
    await kg.focus();
    await kg.evaluate((e: HTMLInputElement) => e.select());
    await t.s.keyboard.type("6");
    await zgas(t.s, true);
    await t.s.waitForTimeout(700);
    sprawdz("ekran zgaszony w połowie liczby w bladym wierszu: niedokończona seria nie idzie do trenera",
      serie(await t.baza()).length === 1, JSON.stringify(serie(await t.baza())));
    await zgas(t.s, false);
    await t.s.keyboard.type("0");
    await kg.blur();
    sprawdz("…po powrocie klient kończy pisać i zapisuje się całość",
      await czekaj(async () => serie(await t.baza())[1]?.ciezar === 60), JSON.stringify(serie(await t.baza())));
    // Telefon zamknął aplikację w tle.
    const trzecia = wiersz(t, 2).locator("input").nth(0);
    await trzecia.focus();
    await trzecia.evaluate((e: HTMLInputElement) => e.select());
    await t.s.keyboard.type("5");
    await zgas(t.s, true);
    await t.s.reload({ waitUntil: "networkidle" });
    await t.wejdz();
    const po = await wiersz(t, 2).locator("input").nth(0).inputValue();
    sprawdz("…zaczęta liczba przeżywa zamknięcie aplikacji w tle, dalej niezapisana",
      po === "5" && serie(await t.baza()).length === 2, `${po} · serii ${serie(await t.baza()).length}`);
    await wiersz(t, 2).locator(".potwierdz-serie").click();
    sprawdz("…a ✓ zapisuje to, co stoi w polach", await czekaj(async () => serie(await t.baza())[2]?.ciezar === 5), JSON.stringify(serie(await t.baza())));
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    await t.kontekst.setOffline(true);
    const notatka = karta(t).locator(".notatka-klienta");
    await notatka.locator("summary").click();
    await notatka.locator("textarea").fill("lewe kolano");
    await notatka.getByRole("button", { name: "Zapisz notatkę" }).click();
    await t.s.waitForTimeout(500);
    const bezSieci = await notatka.locator(".stan-notatki").innerText();
    await t.kontekst.setOffline(false);
    await czekaj(async () => (await t.kolejka()) === 0);
    await t.s.waitForTimeout(300);
    sprawdz("notatka bez internetu: „czeka”, a „Zapisane ✓” dopiero, gdy jest u trenera",
      bezSieci === "⏳ Czeka na wysłanie" && await notatka.locator(".stan-notatki").innerText().catch(() => "") !== "⏳ Czeka na wysłanie", bezSieci);
    await t.s.goBack();
    // „Twój postęp” jest schowany (17.10.2026), ale działa — tak samo wchodzi tam przegląd klienta.
    await t.s.evaluate(() => { document.querySelector("#pokaz-postep")!.classList.remove("ukryty"); });
    await t.s.evaluate(() => (document.querySelector("#pokaz-postep") as HTMLElement).click());
    await t.kontekst.setOffline(true);
    await t.s.locator(".pole-wagi input").fill("81,5".replace(",", "."));
    await t.s.locator(".pole-wagi button").click();
    await t.s.waitForTimeout(500);
    const waga = await t.s.locator(".potwierdzenie-wagi").innerText();
    sprawdz("waga bez internetu: „czeka”, nie „zapisano”", waga === "⏳ Czeka na wysłanie", waga);
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    await wpisz(t, 57.5, 800);
    await czekaj(async () => /⚠ Nie zapisano:/.test(await t.pasek()));
    const naKarcie = await czekaj(async () => !/800/.test(await karta(t).locator(".wykonanie-opis").innerText()));
    sprawdz("odrzucona seria nie stoi na karcie jak zapisana", naKarcie, await karta(t).locator(".wykonanie-opis").innerText());
    const serwer = await awaria(t);
    await wpisz(t, 70, 5, 1);
    const oba = await czekaj(async () => /⚠ Nie zapisano:.*na wysłanie\. Próbuję ponownie/.test(await t.pasek()));
    sprawdz("odmowa nie zasłania tego, że coś innego jeszcze czeka", oba, await t.pasek());
    serwer.trwa = false;
    await wiersz(t, 0).locator("input").nth(0).fill("57.5");
    await wiersz(t, 0).locator("input").nth(1).fill("8");
    await wiersz(t, 0).locator("input").nth(1).blur();
    const czysto = await czekaj(async () => await t.naglowek() === "✓ Zapisane u trenera" && !/Nie zapisano/.test(await t.pasek()));
    sprawdz("poprawiony wpis: „Nie zapisano” znika samo", czysto && serie(await t.baza())[0]?.powtorzenia === 8, `${await t.naglowek()} · ${await t.pasek()}`);
    await t.kontekst.close();
  });

  scenariusze.push(async () => {
    const t = await nowy();
    // Zapis doszedł, a odpowiedź nie: telefon ponowi go po poprawce z tabletu.
    let gubi = true;
    await t.s.route("**/api/klient/*/odczucie", async (r: any) => {
      if (!gubi) return r.continue();
      await r.fetch();
      await r.abort();
    });
    await wpisz(t, 57.5, 8);
    await czekaj(async () => serie(await t.baza())[0]?.ciezar === 57.5);
    await t.s.waitForTimeout(800);
    const p = (await t.baza()).plan.sloty[0].positionId;
    // Pierwszy zapis telefonu niósł same kilogramy — tablet widzi więc 57,5 bez powtórzeń.
    await api(`/api/klient/${t.token}/odczucie`, "POST", { planId: t.id, resetOd: null, positionId: p, tydzien: 1,
      bylo: [{ ciezar: 57.5, powtorzenia: null }], serie: [{ ciezar: 57.5, powtorzenia: null }, { ciezar: 50, powtorzenia: 12 }] });
    await api(`/api/klient/${t.token}/odczucie`, "POST", { planId: t.id, resetOd: null, positionId: p, tydzien: 1,
      bylo: [{ ciezar: 57.5, powtorzenia: null }], serie: [{ ciezar: 65, powtorzenia: 5 }] });
    const kolejka = await t.s.evaluate((k: string) => JSON.parse(localStorage.getItem(k) || "[]"), `kolejka-${t.token}`);
    // Zostaje tylko ten zapis, który serwer już ma — bez późniejszych poprawek telefonu.
    await t.s.evaluate(([k, z]: any) => localStorage.setItem(k, JSON.stringify([z])), [`kolejka-${t.token}`, kolejka[0]]);
    gubi = false;
    await t.s.evaluate(() => dispatchEvent(new Event("online")));
    await czekaj(async () => (await t.kolejka()) === 0);
    const lista = serie(await t.baza()).map((x: any) => `${x.ciezar}×${x.powtorzenia}`).join(" ");
    sprawdz("ponowiony zapis nie cofa poprawki z drugiego urządzenia", lista.startsWith("65×5"), lista);
    await t.kontekst.close();
  });

  // ── zakończony cykl zamiast planu (02.01.2027) — nic z zaległych nie ginie ──
  scenariusze.push(async () => {
    const t = await nowy();
    const komunikat = async (strona: any) => /Ten cykl jest już zakończony, a trener przygotowuje Twój kolejny plan/.test(await tekst(strona))
      && await strona.locator("#tygodnie .tydzien").count() === 0;
    await t.kontekst.setOffline(true);
    await wpisz(t, 57.5, 8);
    await t.s.goBack();
    await t.s.locator("#zakoncz-cykl").click();
    await t.s.locator(".okienko").getByRole("button", { name: "Tak, zakończ cykl" }).click();
    const odRazu = await czekaj(async () => await komunikat(t.s));
    await t.zrzut("zakonczony-cykl");
    await t.s.close();
    const s2 = await t.kontekst.newPage();
    await s2.goto(adres + t.sciezka);
    const poOtwarciu = await czekaj(async () => await komunikat(s2));
    sprawdz("cykl zakończony bez internetu: komunikat zamiast planu, także po zamknięciu i otwarciu; pasek mówi, że wpisy czekają",
      odRazu && poOtwarciu && /czeka\S* na internet/.test(await t.pasek(s2)), `${odRazu} · ${poOtwarciu} · ${await t.pasek(s2)}`);
    await t.kontekst.setOffline(false);
    const doszlo = await czekaj(async () => (await t.baza()).status === "zakończony");
    const b = await t.baza();
    sprawdz("…po powrocie internetu seria i zakończenie cyklu są u trenera", doszlo && serie(b)[0]?.ciezar === 57.5,
      `${b.status} · serii ${serie(b).length}`);
    await t.kontekst.close();
  });

  let nastepny = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (nastepny < scenariusze.length) {
      const nr = nastepny++;
      try { await scenariusze[nr]!(); } catch (e) { sprawdz(`scenariusz ${nr + 1} doszedł do końca`, false, String(e).slice(0, 400)); }
    }
  }));

  sprawdz("żaden scenariusz nie wywołał błędu w aplikacji", bledyStron.length === 0, [...new Set(bledyStron)].slice(0, 5).join(" | "));
  const nowe = [...braki].filter((x) => !/^\d/.test(x));
  sprawdz("każdy napis o zapisie ma wersję angielską", nowe.length === 0, nowe.slice(0, 5).join(" | "));
});

podsumuj("Trening nie ginie, a klient wie, czy jest zapisany.");
