#!/usr/bin/env node
/**
 * Przegląd ekranów konsoli — klikanie po wszystkich kontrolkach, po kolei.
 *
 *   npm run przeglad-ekranow
 *
 * Po co osobne narzędzie: testy jednostkowe pilnują silnika i serwera, ale
 * nie dotykają tego, co dzieje się w przeglądarce. A tam psuje się najciszej.
 * Trzy błędy wyszły dopiero z kliknięcia, żaden nie był widoczny w kodzie
 * ani w `npm test`:
 *
 *   1. zakładki tygodni siedziały w `<label>`, więc każde kliknięcie trafiało
 *      w T1 — konsola pokazywała wyłącznie pierwszy tydzień;
 *   2. panel serii maksymalnych nie odrysowywał się po dobraniu ćwiczenia,
 *      więc pola na serię pojawiały się dopiero po ponownym otwarciu planu;
 *   3. pola serii maksymalnej kasowały się nawzajem — wpisanie ciężaru
 *      czyściło powtórzenia i odwrotnie, więc **nie dało się jej wpisać wcale**,
 *      a bez niej nie liczy się żaden ciężar.
 *
 * Każda kontrola sprawdza skutek **po stronie serwera**, nie to, co widać:
 * pytamy bazę, czy klik faktycznie coś zapisał. Ekran, który ładnie wygląda
 * i nic nie zapisuje, ma tu wypaść na czerwono.
 *
 * Idzie tą samą drogą co trener: lista klientów → nowy plan → ułożenie cyklu →
 * eksport i wysyłka → wczytanie arkusza z powrotem → kartoteka klienta.
 *
 * Wymaga Playwrighta z Chromium. Nie chodzi w `npm test`, bo tam przeglądarki
 * nie ma — to jest kontrola do puszczenia po zmianach w `public/`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { doliczBledy, pilnujBledow, podsumuj, sprawdz, zKonsola, type Srodowisko }
  from "./przegladarka.ts";

const PORT = 4189;
/** Z `zKonsola` — port bywa inny, gdy ten jest zajęty. */
let ADRES = `http://127.0.0.1:${PORT}`;
const KLIENT = "Przegląd ekranu";
const PLAN = "przeglad-ekranu-1";
const KLIENT_PO_ZMIANIE = "Przegląd ekranów";
const KLIENT_Z_ARKUSZA = "Import przegladu";
const KLIENT_DO_USUNIECIA = "Do usuniecia";

/** iPhone 13 — ten sam ekran, na którym oglądamy aplikację klienta. */
const TELEFON = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
/**
 * iPad — szerokość laptopa, sterowanie palcem. Trener pracuje na zmianę na
 * laptopie i na iPadzie, a konsolę sprawdzaliśmy tylko na laptopie i na
 * telefonie: rozmiary pod palec włączały się poniżej 760 px, więc iPad
 * dostawał wersję dla myszy z przyciskami 14×11 px i objaśnieniami w dymkach.
 */
const IPAD_PION = { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true };
const IPAD_POZIOM = { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true };

/**
 * Najmniejszy bok celu, poniżej którego trafianie palcem przestaje być
 * celowaniem. Zalecane 44 px to rozmiar, którego ciasna tabela planu nie
 * udźwignie — ten próg jest kompromisem i jest tu wpisany wprost, żeby było
 * widać, że to wybór, a nie przeoczenie.
 */
const MINIMALNY_CEL = 24;

await zKonsola(PORT, async (przegladarka, srodowisko) => {
  ADRES = srodowisko.adres;
  await przejdz(przegladarka, srodowisko);
});
podsumuj("wszystkie kontrolki konsoli działają");

async function przejdz(przegladarka: any, { api }: Srodowisko): Promise<void> {
  const s = await przegladarka.newPage({ viewport: { width: 1500, height: 1000 } });
  const bledyPrzegladarki = pilnujBledow(s);

  // Konsola pyta przed każdą operacją, która nadpisuje cudzą robotę. Bez tego
  // Playwright odrzuca pytanie po cichu i wychodzi, że przycisk nie działa.
  const pytania: string[] = [];
  const odpowiedzi: string[] = [];   // dla `prompt()` — po kolei, jak padają
  // Domyślnie zgadzamy się na wszystko. `odrzucaj` przestawia to na czas
  // jednej kontroli — bo przy ostrzeżeniu przed wysyłką połowa sprawy polega
  // na tym, że „nie" naprawdę zatrzymuje operację.
  let odrzucaj = false;
  s.on("dialog", (d: any) => {
    pytania.push(d.message());
    if (odrzucaj && d.type() !== "prompt") return void d.dismiss();
    d.accept(d.type() === "prompt" ? (odpowiedzi.shift() ?? "") : undefined);
  });

  /** Stan prosto z serwera — sprawdzamy skutek kliknięcia, nie sam ekran. */
  const zBazy = async () => await (await fetch(`${ADRES}/api/plany/${PLAN}`)).json();
  const zapisano = () => s.waitForFunction(
    () => document.querySelector("#zapis")?.textContent === "zapisano", null, { timeout: 8000 });

  // Podgląd filmów (karta ćwiczenia) sięga do YouTube. Środowisko przeglądu
  // nie ma zaufanego certyfikatu dla zewnętrznych adresów, więc każde wejście
  // kończyłoby się błędem sieci w konsoli przeglądarki — to nie błąd konsoli
  // trenera. Odpowiadamy pustą stroną; samo odtwarzanie sprawdza przeglad-filmu.
  await s.route(/youtube(-nocookie)?\.com|ytimg\.com|googlevideo\.com/, (r: any) => r.fulfill({
    status: 200, body: "",
    contentType: r.request().resourceType() === "script" ? "application/javascript" : "text/html",
  }));

  await s.goto(ADRES, { waitUntil: "networkidle" });

  // ═══ EKRAN LISTY ═══════════════════════════════════════════════════
  await s.fill('#form-nowy [name="klient"]', KLIENT);
  await s.fill('#form-nowy [name="wersja"]', "1");
  await s.click("#form-nowy button[type=submit]");
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  const zalozony = await (await fetch(`${ADRES}/api/plany`)).json();
  sprawdz("nowy plan zakłada się z listy",
    zalozony.some((x: any) => x.id === PLAN), zalozony.map((x: any) => x.id).join(", "));

  // ═══ EKRAN PLANU ═══════════════════════════════════════════════════

  const wiersz = (n: number) =>
    s.locator("#dni tr").filter({ has: s.locator("td.cwiczenie select") }).nth(n);

  // ── 1. dobór ćwiczenia ────────────────────────────────────────────
  //
  // Liczba wierszy PRZED zapisem, nie po nim. Wybranie ćwiczenia zmienia układ
  // tabeli: wiersz przestaje być pusty i pod nim ma stanąć następny wolny.
  // Dotąd działo się to dopiero po powrocie z serwera — 350 ms dławika plus
  // droga w obie strony. Na laptopie tego nie widać, na iPadzie przez internet
  // trener zdążył uznać, że nic się nie stało, i szukał wiersza przełączając
  // tygodnie tam i z powrotem. Dlatego sprawdzamy to w okienku krótszym niż
  // sam dławik: gdyby wiersz znów czekał na serwer, ta kontrola zapali się
  // na czerwono.
  const wierszeZDoborem = () =>
    s.locator("#dni tr").filter({ has: s.locator("td.cwiczenie select") }).count();
  const przedDoborem = await wierszeZDoborem();

  await wiersz(0).locator("td.cwiczenie select").selectOption({ label: "Barbell back squat" });
  await s.waitForTimeout(120);
  const zaraz = await wierszeZDoborem();
  sprawdz("następny wiersz pojawia się od razu, bez czekania na zapis",
    zaraz === przedDoborem + 1, `${przedDoborem} → ${zaraz} wierszy po 120 ms`);

  await zapisano();
  sprawdz("wybór ćwiczenia zapisuje się",
    (await zBazy()).zapisany.plan.sloty[0].cwiczenieId === "EX-0010");

  // ── 2. panel serii maksymalnych po doborze, bez przeładowania ─────
  const serie = s.locator(".serie-max-wiersz");
  sprawdz("panel serii maksymalnych odrysowuje się od razu",
    await serie.first().isVisible().catch(() => false));

  // ── 3. seria maksymalna — oba pola razem ──────────────────────────
  await serie.first().locator("input").nth(0).fill("120");
  await serie.first().locator("input").nth(1).fill("3");
  await serie.first().locator("input").nth(1).blur();
  await zapisano();
  const poSerii = await zBazy();
  sprawdz("seria maksymalna zapisuje się w komplecie",
    poSerii.zapisany.plan.serieMaksymalne.length === 1,
    JSON.stringify(poSerii.zapisany.plan.serieMaksymalne));
  sprawdz("z serii wychodzi 1RM i policzony ciężar",
    poSerii.wynik.tygodnie[0].sloty[0].oneRM > 0
    && typeof poSerii.wynik.tygodnie[0].sloty[0].ciezar === "number",
    `1RM ${poSerii.wynik.tygodnie[0].sloty[0].oneRM} → ${poSerii.wynik.tygodnie[0].sloty[0].ciezar} kg`);

  // ── 4. serie / powtórzenia / RPE w bieżącym tygodniu ──────────────
  const liczby = () => wiersz(0).locator("td.liczba input");
  await liczby().nth(0).fill("5");
  await liczby().nth(1).fill("5");
  await liczby().nth(2).fill("7.5");
  await liczby().nth(2).blur();
  await zapisano();
  const t1 = (await zBazy()).zapisany.plan.sloty[0].tygodnie["1"];
  sprawdz("serie/powtórzenia/RPE zapisują się w T1",
    t1.serie === 5 && t1.powtorzenia === 5 && t1.rpe === 7.5, JSON.stringify(t1));

  // ── 5. zakładki tygodni ───────────────────────────────────────────
  await s.locator("#taby-tygodni button", { hasText: /^T3$/ }).click();
  sprawdz("zakładka tygodnia przełącza widok",
    (await s.locator("#taby-tygodni button.aktywny").textContent()) === "T3");
  await liczby().nth(2).fill("9");
  await liczby().nth(2).blur();
  await zapisano();
  const tygodnie = (await zBazy()).zapisany.plan.sloty[0].tygodnie;
  sprawdz("RPE z T3 nie nadpisuje T1",
    tygodnie["1"].rpe === 7.5 && tygodnie["3"].rpe === 9,
    `T1 ${tygodnie["1"].rpe} · T3 ${tygodnie["3"].rpe}`);
  await s.locator("#taby-tygodni button", { hasText: /^T1$/ }).click();

  // ── 5a. liczba tygodni (22.11.2026) ───────────────────────────────
  // Trener: „możliwość zmiany ilości tygodni w planie — nowe plany
  // i edytowanie aktualnych”. 9 tygodni: zakładki T1–T9, T7 to klucz 9.
  await Promise.all([
    s.waitForResponse((r: any) => r.request().method() === "PUT" && /\/api\/plany\/[^/]+$/.test(r.url())),
    s.locator("#liczba-tygodni").selectOption("9"),
  ]);
  await zapisano();
  const taby9 = await s.locator("#taby-tygodni button").allInnerTexts();
  sprawdz("„Liczba tygodni” 9 — zakładki T1–T9 i zapis w planie",
    taby9.join(" ") === "T1 T2 T3 T4 T5 T6 T7 T8 T9" && (await zBazy()).zapisany.plan.tygodni === 9,
    taby9.join(" "));
  await s.locator("#taby-tygodni button", { hasText: /^T7$/ }).click();
  await s.waitForTimeout(300);
  const rpeT7 = (await zBazy()).wynik.tygodnie.find((t: any) => t.tydzien === 9)?.sloty[0];
  const rpeT4 = (await zBazy()).wynik.tygodnie.find((t: any) => t.tydzien === 4)?.sloty[0];
  sprawdz("T7 liczy się jak T4 z RPE o 0,5 wyżej",
    rpeT7 && rpeT4 && rpeT7.rpe === rpeT4.rpe + 0.5 && rpeT7.serie === rpeT4.serie,
    `T4 ${rpeT4?.serie}×${rpeT4?.powtorzenia}@${rpeT4?.rpe} · T7 ${rpeT7?.serie}×${rpeT7?.powtorzenia}@${rpeT7?.rpe}`);
  await s.click("#eksportuj");
  await s.waitForSelector("#modal:not(.ukryty)");
  sprawdz("eksport przy 9 tygodniach — wyjaśnienie zamiast pliku",
    /tylko dla planów sześciotygodniowych/.test(await s.locator("#modal-body").innerText()));
  await s.click("#modal-zamknij");
  await Promise.all([
    s.waitForResponse((r: any) => r.request().method() === "PUT" && /\/api\/plany\/[^/]+$/.test(r.url())),
    s.locator("#liczba-tygodni").selectOption("6"),
  ]);
  await zapisano();
  sprawdz("powrót do 6 tygodni — zakładki T1–T6, pole w planie znika",
    (await s.locator("#taby-tygodni button").count()) === 6 && (await zBazy()).zapisany.plan.tygodni === undefined);
  await s.locator("#taby-tygodni button", { hasText: /^T1$/ }).click();

  // ── 6. drugie ćwiczenie i przenoszenie slotów ─────────────────────
  await wiersz(1).locator("td.cwiczenie select").selectOption({ label: "Barbell row" });
  await zapisano();
  await wiersz(1).hover();
  await wiersz(1).locator("button.mikro").first().click();
  await s.waitForTimeout(600);
  const kolejnosc = (await zBazy()).zapisany.plan.sloty.slice(0, 2).map((x: any) => x.cwiczenieId);
  sprawdz("strzałka przenosi ćwiczenie", kolejnosc[0] === "EX-0016", kolejnosc.join(" → "));

  // Trener, 16.10.2026: „ćwiczenia, które mają swoją własną progresję, zawsze
  // mają ją mieć niezależnie od miejsca w rozpisce” — przysiad na B1 to bój.
  // T1 i T3 mają liczby wpisane wyżej ręcznie — T2 idzie z szablonu boju.
  const b1PoPrzeniesieniu = (await zBazy()).wynik.tygodnie[1].sloty[1];
  sprawdz("przysiad przeniesiony na B1 dalej liczy się jak bój — „G” podświetlone, T2 5 × 6 @ 7",
    await wiersz(1).locator("td.lp button.wlaczony", { hasText: /^G$/ }).count() === 1
      && b1PoPrzeniesieniu.serie === 5 && b1PoPrzeniesieniu.powtorzenia === 6 && b1PoPrzeniesieniu.rpe === 7,
    `${b1PoPrzeniesieniu.cwiczenie?.nazwa} · ${b1PoPrzeniesieniu.serie}×${b1PoPrzeniesieniu.powtorzenia} @${b1PoPrzeniesieniu.rpe}`);
  // Dalsze sekcje sprawdzają w tym wierszu akcesorium — trener wyłącza „G”.
  await wiersz(1).hover();
  await wiersz(1).locator("td.lp button", { hasText: /^G$/ }).click();
  await zapisano();
  sprawdz("„G” wyłączone: przysiad na B1 jako akcesorium z decyzji trenera",
    (await zBazy()).zapisany.plan.sloty[1].bojGlowny === false
      && (await zBazy()).wynik.tygodnie[0].sloty[1].serie === 3);

  // ── 7. progresja z szablonu i kopiowanie tygodnia ─────────────────
  //
  // A1 musi trzymać ćwiczenie ZŁOŻONE, bo od tego zależy, czy dostanie
  // progresję bloku. Po przestawianiu wierszy w poprzedniej sekcji stoi tam
  // akcesorium — a akcesorium na pierwszym miejscu dnia bojem głównym nie jest
  // i nie ma być.
  await wiersz(0).locator("td.cwiczenie select").selectOption({ label: "Barbell bench press" });
  await zapisano();

  // Zaawansowane (24.12.2026, „uprość konsolę”): rzadkie ustawienia zwinięte;
  // nagłówek mówi, co z nich jest włączone. Rozwinięte zostaje rozwinięte.
  sprawdz("rzadkie ustawienia planu schowane pod „⚙ Zaawansowane”",
    !(await s.locator("#zaawansowane-ustawienia").evaluate((d: HTMLDetailsElement) => d.open))
      && !(await s.locator("#progresja-szablonu").isVisible()),
    await s.locator("#zaawansowane-ustawienia > summary").innerText());
  await s.click("#zaawansowane-ustawienia > summary");

  pytania.length = 0;
  await s.click("#progresja-szablonu");
  await s.waitForTimeout(800);
  const poProgresji = (await zBazy()).zapisany.plan.sloty
    .find((x: any) => x.cwiczenieId === "EX-0010")?.tygodnie;
  sprawdz("progresja z szablonu pyta przed nadpisaniem",
    pytania.some((p) => p.includes("Na pewno")), pytania[0]?.split("\n")[0] ?? "nie zapytała");
  sprawdz("progresja z szablonu wypełnia sześć tygodni akcesorium",
    [1, 2, 3, 4, 5, 6].every((t) => poProgresji?.[t]?.serie === 3),
    // Powtórzeń akcesoriów szablon nie podaje — liczy je automat, i tak ma zostać.
    [1, 2, 3, 4, 5, 6].map((t) =>
      `${poProgresji?.[t]?.serie}×${poProgresji?.[t]?.powtorzenia ?? "auto"}@${poProgresji?.[t]?.rpe}`).join(" "));

  const bojA1 = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.lp?.startsWith("A"))?.tygodnie;
  sprawdz("bój główny dostaje progresję boju, nie akcesorium",
    bojA1?.["1"]?.serie === 6 && bojA1["1"].powtorzenia === 6 && bojA1["1"].rpe === 6.5
    && bojA1["6"].serie === 6 && bojA1["6"].powtorzenia === 3,
    `T1 ${bojA1?.["1"]?.serie}×${bojA1?.["1"]?.powtorzenia}@${bojA1?.["1"]?.rpe} · T6 ${bojA1?.["6"]?.serie}×${bojA1?.["6"]?.powtorzenia}@${bojA1?.["6"]?.rpe}`);

  // Zmiana „Części planu" po „wpisz progresję" (27.09.2026): liczby boju
  // stoją w polach na stałe, więc konsola pyta, czy przepisać je nową częścią.
  const bojT = async () => {
    const t = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.lp?.startsWith("A"))?.tygodnie;
    return [1, 6].map((w) => `${t?.[w]?.serie}×${t?.[w]?.powtorzenia}@${t?.[w]?.rpe}`).join(" · ");
  };
  const pytanPrzedCzescia = pytania.length;
  await s.selectOption("#czesc-planu", "intensywność");
  await s.waitForTimeout(1500);
  sprawdz("zmiana części planu pyta o wpisane liczby boju, a „tak” przepisuje je nową częścią",
    pytania.slice(pytanPrzedCzescia).some((p) => p.includes("nowa część planu ich nie zmieni"))
    && await bojT() === "6×4@7 · 6×2@8", await bojT());
  odrzucaj = true;
  await s.selectOption("#czesc-planu", "objętość");
  await s.waitForTimeout(1500);
  odrzucaj = false;
  sprawdz("„nie” zostawia wpisane liczby, choć część planu się zmienia",
    (await zBazy()).zapisany.plan.czescPlanu === "objętość" && await bojT() === "6×4@7 · 6×2@8", await bojT());
  await s.click("#progresja-szablonu");
  await s.waitForTimeout(1000);
  sprawdz("„wpisz progresję” wraca do liczb objętości", await bojT() === "6×6@6.5 · 6×3@7.5", await bojT());

  // I z powrotem to, co tu stało — dalsze sekcje liczą na ten sam plan.
  await wiersz(0).locator("td.cwiczenie select").selectOption({ label: "Barbell row" });
  await zapisano();

  // ── 8. podmiana ćwiczenia w slocie z przerobionymi treningami ─────
  // Zmiana ćwiczenia przepisywała cały cykl — razem z tygodniami, które klient
  // już zrobił. Ekran postępu twierdził wtedy, że podniósł te ciężary
  // w ćwiczeniu, którego nie robił. Konsola musi zapytać, od kiedy.
  const zOcena = await (async () => {
    const { zapisany } = await zBazy();
    const slot = zapisany.plan.sloty.find((x: any) => x.cwiczenieId === "EX-0010");
    slot.tygodnie["1"] = { ...(slot.tygodnie["1"] ?? {}), feedback: "za łatwe" };
    slot.tygodnie["2"] = { ...(slot.tygodnie["2"] ?? {}), feedback: "za łatwe" };
    zapisany.plan.serieMaksymalne = [
      ...zapisany.plan.serieMaksymalne.filter((x: any) => x.cwiczenieId !== "EX-0013"),
      { cwiczenieId: "EX-0013", ciezar: 100, powtorzenia: 3 },
    ];
    await fetch(`${ADRES}/api/plany/${PLAN}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan: zapisany.plan, dataStartu: zapisany.dataStartu,
        status: zapisany.status }),
    });
    return slot.positionId;
  })();

  // Oceny dopisaliśmy z boku, więc ekran trzeba wczytać na nowo — tą samą
  // drogą, którą trener wraca do planu: lista → kartoteka → cykl.
  await s.reload({ waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja", { hasText: KLIENT })
    .getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)");

  const wierszZOcena = s.locator("#dni tr").filter({ has: s.locator("td.cwiczenie select") })
    .filter({ has: s.locator(`td:text-is("${zOcena}")`) });
  const doPodmiany = (await wierszZOcena.count()) > 0
    ? wierszZOcena.first()
    : s.locator("#dni tr").filter({ has: s.locator("td.cwiczenie select") }).nth(1);
  // Wybór po identyfikatorze, nie po nazwie — lista bywa zawężona szkieletem.
  await doPodmiany.locator("td.cwiczenie select").selectOption("EX-0013");
  await s.waitForSelector("#modal:not(.ukryty)", { timeout: 5000 });
  sprawdz("podmiana w przerobionym slocie pyta, od którego tygodnia",
    (await s.locator("#modal-tytul").innerText()).toLocaleLowerCase("pl").includes("przerobione"),
    await s.locator("#modal-tytul").innerText());

  // Trener czyta pytanie dłużej, niż trwa zapis (12.12.2026: „zaznaczyłem od T5,
  // a zmieniło się we wszystkich”) — zapis wyboru ćwiczenia wraca z serwera,
  // zanim padnie odpowiedź. Odpowiedź ma trafić do planu, który jest teraz.
  await s.waitForTimeout(1500);
  await s.locator("#modal-body").getByRole("button", { name: /^Od T3$/ }).click();
  await zapisano();
  const poPodmianie = (await zBazy());
  const slotPo = poPodmianie.zapisany.plan.sloty.find((x: any) => x.positionId === zOcena);
  sprawdz("przerobione tygodnie zostają przy dawnym ćwiczeniu",
    slotPo?.cwiczenieId === "EX-0010"
    && poPodmianie.wynik.tygodnie[0].sloty
      .find((x: any) => x.positionId === zOcena)?.cwiczenie?.id === "EX-0010",
    `T1: ${poPodmianie.wynik.tygodnie[0].sloty
      .find((x: any) => x.positionId === zOcena)?.cwiczenie?.nazwa}`);
  sprawdz("od wskazanego tygodnia wchodzi nowe ćwiczenie",
    [3, 4, 5, 6].every((t) => poPodmianie.wynik.tygodnie[t - 1].sloty
      .find((x: any) => x.positionId === zOcena)?.cwiczenie?.id === "EX-0013"),
    `T3: ${poPodmianie.wynik.tygodnie[2].sloty
      .find((x: any) => x.positionId === zOcena)?.cwiczenie?.nazwa}`);
  sprawdz("podmienione tygodnie mają policzony ciężar, nie „ustaw ręcznie”",
    typeof poPodmianie.wynik.tygodnie[3].sloty
      .find((x: any) => x.positionId === zOcena)?.ciezar === "number",
    String(poPodmianie.wynik.tygodnie[3].sloty
      .find((x: any) => x.positionId === zOcena)?.ciezar));

  // ── 9. ciężar wpisany ręcznie ─────────────────────────────────────
  // Silnik od początku przyjmował `ciezarOverride`; brakowało miejsca, w którym
  // trener może go wpisać. Puste pole znaczy „licz automatem", tak samo jak
  // przy powtórzeniach.
  // Po podmianie ćwiczeń żadne nie ma już serii maksymalnej, a nadpisanie chcemy
  // sprawdzić tam, gdzie ciężar naprawdę się liczy — inaczej pokazalibyśmy
  // tylko, że da się wpisać liczbę w puste miejsce.
  await (async () => {
    const { zapisany } = await zBazy();
    const pierwsze = zapisany.plan.sloty.find((x: any) => x.cwiczenieId)!.cwiczenieId;
    zapisany.plan.serieMaksymalne = [
      ...zapisany.plan.serieMaksymalne.filter((x: any) => x.cwiczenieId !== pierwsze),
      { cwiczenieId: pierwsze, ciezar: 100, powtorzenia: 5 },
    ];
    await fetch(`${ADRES}/api/plany/${PLAN}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan: zapisany.plan, dataStartu: zapisany.dataStartu,
        status: zapisany.status }),
    });
  })();
  await s.reload({ waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja", { hasText: KLIENT })
    .getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)");

  // Bierzemy wiersz, w którym ciężar naprawdę się policzył — inaczej sprawdzenie
  // pokazałoby tylko, że da się wpisać liczbę tam, gdzie i tak nic nie było.
  const wszystkiePola = s.locator("#dni tr input.pole-ciezaru");
  let poleCiezaru = wszystkiePola.first();
  let liczony = await poleCiezaru.getAttribute("placeholder");
  for (let i = 0; i < await wszystkiePola.count(); i++) {
    const p = await wszystkiePola.nth(i).getAttribute("placeholder");
    if (p && Number.isFinite(Number(p.replace(",", ".")))) {
      poleCiezaru = wszystkiePola.nth(i);
      liczony = p;
      break;
    }
  }
  await poleCiezaru.fill("62.5");
  await poleCiezaru.blur();
  await zapisano();
  const zReczym = await zBazy();
  const nadpisany = zReczym.wynik.tygodnie[0].sloty.find((x: any) => x.ciezarNadpisany);
  sprawdz("ciężar wpisany ręcznie wygrywa z liczonym",
    nadpisany?.ciezar === 62.5, `liczony ${liczony} → ręczny ${nadpisany?.ciezar}`);
  sprawdz("kontrola planu wymienia ciężary ręczne",
    zReczym.uwagi.some((u: any) => u.kod === "CIEZAR_RECZNY" && u.pozycje[0] !== "0"),
    zReczym.uwagi.find((u: any) => u.kod === "CIEZAR_RECZNY")?.pozycje.join(", ") ?? "brak");

  await poleCiezaru.fill("");
  await poleCiezaru.blur();
  await zapisano();
  const bezRecznego = await zBazy();
  const wrocony = bezRecznego.wynik.tygodnie[0].sloty
    .find((x: any) => x.positionId === nadpisany?.positionId);
  sprawdz("wyczyszczenie pola wraca do ciężaru liczonego",
    wrocony?.ciezarNadpisany === false
    && String(wrocony?.ciezar).replace(".", ",") === liczony,
    `${wrocony?.ciezar} kg (liczony ${liczony})`);

  // ── 10. klient ocenia trening w trakcie pracy trenera ─────────────
  // Konsola trzyma plan w pamięci przeglądarki. Gdy klient w tym czasie oceni
  // serię, zapis trenera niósłby wersję sprzed oceny i kasował ją — razem
  // z podniesionym ciężarem w kolejnym tygodniu. Konsola ma to pogodzić sama.
  // Klient widzi tylko plan wysłany — bez tego nie ma czego oceniać.
  // Przestawiamy status z ekranu, żeby konsola miała go u siebie tak samo.
  await s.selectOption("#status-wybor", "wysłany");
  await s.waitForTimeout(800);
  // Po wysłaniu konsola sama pokazuje link dla klienta — zamykamy, żeby nie
  // zasłaniał reszty ekranu.
  await s.locator("#modal-zamknij").click({ timeout: 3000 }).catch(() => {});

  const bledyPrzedWyscigiem = bledyPrzegladarki.length;
  const przedOcena = await zBazy();
  const linkKlienta = await api(`/api/plany/${PLAN}/link`, "POST");
  const ciezarT2 = (o: any) => o.wynik.tygodnie[1].sloty[0].ciezar;

  await api(`/api/klient/${linkKlienta.token}/odczucie`, "POST",
    { positionId: przedOcena.zapisany.plan.sloty[0].positionId, tydzien: 1, feedback: "za łatwe" });
  const poOcenie = await zBazy();
  sprawdz("ocena klienta podnosi ciężar w kolejnym tygodniu",
    ciezarT2(poOcenie) > ciezarT2(przedOcena),
    `T2: ${ciezarT2(przedOcena)} → ${ciezarT2(poOcenie)} kg`);

  // Trener zmienia coś na swoim ekranie — konsola dalej ma kopię sprzed oceny.
  await s.selectOption("#czesc-planu", "intensywność");
  await zapisano();

  const poZapisie = await zBazy();
  sprawdz("zapis trenera nie skasował oceny klienta",
    poZapisie.zapisany.plan.sloty[0].tygodnie["1"]?.feedback === "za łatwe",
    String(poZapisie.zapisany.plan.sloty[0].tygodnie["1"]?.feedback));
  sprawdz("ciężar policzony z oceny został utrzymany",
    ciezarT2(poZapisie) === ciezarT2(poOcenie),
    `T2 ${ciezarT2(poZapisie)} kg (po ocenie było ${ciezarT2(poOcenie)})`);
  sprawdz("zmiana trenera też weszła",
    poZapisie.zapisany.plan.czescPlanu === "intensywność",
    poZapisie.zapisany.plan.czescPlanu);

  // Ocena musi być widoczna także wtedy, gdy nie przebiła zaokrąglenia.
  // Zgłoszone z użycia: „za trudne" przy sztandze poniżej 25 kg nie rusza
  // liczby, bo 5% nie sięga połowy skoku 2,5 kg — i wyglądało to dokładnie
  // tak samo jak ocena, której aplikacja nie przyjęła.
  await s.locator('#taby-tygodni button:has-text("T2")').first().click();
  await s.waitForTimeout(500);
  const znacznik = await s.locator("td.ciezar .znacznik-ocena").first()
    .innerText().catch(() => "");
  sprawdz("konsola pokazuje, o ile oceny przesuwają ciężar",
    /^\+5\s*%$/.test(znacznik.trim()), znacznik.trim() || "brak znacznika");
  await s.locator('#taby-tygodni button:has-text("T1")').first().click();
  await s.waitForTimeout(400);
  // Odrzucony zapis (409) jest tu **celem sprawdzenia**, nie awarią —
  // przeglądarka wypisuje go do konsoli i to jest w porządku.
  bledyPrzegladarki.splice(bledyPrzedWyscigiem);


  // ── 11. przełączniki planu ────────────────────────────────────────
  await s.selectOption("#tryb-akcesoriow", "licz z RPE");
  await zapisano();
  await s.selectOption("#czesc-planu", "intensywność");
  await zapisano();
  await s.fill("#data-startu", "2026-09-01");
  await zapisano();
  const ustawienia = await zBazy();
  sprawdz("tryb akcesoriów zapisany", ustawienia.zapisany.plan.trybAkcesoriow === "licz z RPE");
  sprawdz("część planu zapisana", ustawienia.zapisany.plan.czescPlanu === "intensywność");
  sprawdz("data startu zapisana", ustawienia.zapisany.dataStartu === "2026-09-01");

  // Z powrotem na domyślny tryb — i to też ma się zapisać. Dalsze kontrole
  // sprawdzają przestawianie POJEDYNCZEGO ćwiczenia, więc plan musi stać
  // na czymś innym, bo inaczej nie byłoby widać żadnej różnicy.
  await s.selectOption("#tryb-akcesoriow", "trzymaj z bloku");
  await zapisano();
  sprawdz("i da się wrócić do trybu domyślnego",
    (await zBazy()).zapisany.plan.trybAkcesoriow === "trzymaj z bloku");

  // ── 11b. „licz z RPE" przy jednym ćwiczeniu ───────────────────────
  //
  // Zgłoszone z używania: „licz z RPE wydaje mi się że nie jest przydatny bo
  // zmienia wszystkie akcesoria naraz — zróbmy tak żeby dało się poszczególne
  // ćwiczenia przełączyć". Przełącznik przy planie zostaje jako wartość
  // domyślna; decyduje wiersz.
  const ciezaryTygodni = async (positionId: string) => {
    const { wynik } = await zBazy();
    return wynik.tygodnie.map((t: any) =>
      t.sloty.find((x: any) => x.positionId === positionId)?.ciezar);
  };
  const przedPrzestawieniem = await ciezaryTygodni("D1-S02");
  const sasiadPrzedTrybem = await ciezaryTygodni("D1-S01");

  await wiersz(1).hover();
  await wiersz(1).locator("td.lp button", { hasText: /^R$/ }).click();
  await zapisano();

  const zTrybem = await zBazy();
  const slotZTrybem = zTrybem.zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02");
  sprawdz("tryb ciężaru zapisuje się przy tym jednym ćwiczeniu",
    slotZTrybem?.trybCiezaru === "licz z RPE", String(slotZTrybem?.trybCiezaru));

  const poPrzestawieniu = await ciezaryTygodni("D1-S02");
  sprawdz("i naprawdę zmienia ciężary tego ćwiczenia",
    JSON.stringify(poPrzestawieniu) !== JSON.stringify(przedPrzestawieniem),
    `${JSON.stringify(przedPrzestawieniem)} → ${JSON.stringify(poPrzestawieniu)}`);
  sprawdz("a pozostałe ćwiczenia zostają nietknięte",
    JSON.stringify(await ciezaryTygodni("D1-S01")) === JSON.stringify(sasiadPrzedTrybem));
  sprawdz("przy Lp. widać znacznik RPE",
    await wiersz(1).locator(".znacznik-tryb").isVisible().catch(() => false));

  await wiersz(1).hover();
  await wiersz(1).locator("td.lp button", { hasText: /^R$/ }).click();
  await zapisano();
  const poCofnieciu = await zBazy();
  sprawdz("ponowne kliknięcie wraca do trybu z planu",
    poCofnieciu.zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02")?.trybCiezaru == null
    && JSON.stringify(await ciezaryTygodni("D1-S02")) === JSON.stringify(przedPrzestawieniem));

  // ── 11b'. ↗ — RPE 7,5 → 10 przy stałych powtórzeniach (17.10.2026) ──
  //
  // Trener: „przycisk, który będzie wpisywał w danym ćwiczeniu samo RPE od
  // 1 tygodnia — 7,5, przeskok o 0,5, tak żeby w 6 tygodniu było RPE 10 —
  // i to, że wtedy ciężar liczy się na podstawie RPE”.
  const przedRosnacym = await ciezaryTygodni("D1-S02");
  const tygodniePrzedRosnacym = JSON.stringify((await zBazy()).zapisany.plan.sloty
    .find((x: any) => x.positionId === "D1-S02")?.tygodnie ?? {});
  await wiersz(1).hover();
  await wiersz(1).locator("td.lp button", { hasText: /^↗$/ }).click();
  await zapisano();
  const zRosnacym = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02");
  const rpeTygodni = [1, 2, 3, 4, 5, 6].map((t) => zRosnacym?.tygodnie?.[t]?.rpe);
  const powtTygodni = [1, 2, 3, 4, 5, 6].map((t) => zRosnacym?.tygodnie?.[t]?.powtorzenia);
  sprawdz("↗ wpisuje RPE 7,5 → 10 co 0,5, stałe powtórzenia i ciężar z RPE",
    JSON.stringify(rpeTygodni) === "[7.5,8,8.5,9,9.5,10]" && new Set(powtTygodni).size === 1
      && typeof powtTygodni[0] === "number" && zRosnacym?.trybCiezaru === "licz z RPE",
    `${rpeTygodni.join(" ")} · powt. ${powtTygodni.join(" ")} · ${zRosnacym?.trybCiezaru}`);
  // Ten plan ma już oceny klienta z wcześniejszych sekcji — tydzień po
  // tygodniu ciężar skacze z mnożnikiem. Równy wzrost sprawdza test eksportu
  // na czystym planie; tu: liczone RPE to drabinka, a T6 cięższy niż T1.
  const { wynik: wynikRosnacy } = await zBazy();
  const ciezaryRosnace = (await ciezaryTygodni("D1-S02")).slice(0, 6) as number[];
  const rpeLiczone = wynikRosnacy.tygodnie.slice(0, 6)
    .map((t: any) => t.sloty.find((x: any) => x.positionId === "D1-S02")?.rpe);
  sprawdz("ciężar liczony z RPE drabinki: T6 cięższy niż T1",
    JSON.stringify(rpeLiczone) === "[7.5,8,8.5,9,9.5,10]" && ciezaryRosnace[5]! > ciezaryRosnace[0]!,
    `${ciezaryRosnace.join(" · ")} · RPE ${rpeLiczone.join(" ")}`);
  sprawdz("przy Lp. znacznik RPE↗, a ↗ podświetlone",
    (await wiersz(1).locator(".znacznik-tryb").innerText().catch(() => "")) === "RPE↗"
      && await wiersz(1).locator("td.lp button.wlaczony", { hasText: /^↗$/ }).count() === 1);
  await wiersz(1).hover();
  await wiersz(1).locator("td.lp button", { hasText: /^↗$/ }).click();
  await zapisano();
  const bezRosnacego = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02");
  // Trener, 19.10.2026: „przy kliknięciu i odkliknięciu powtórzenia zostają
  // zmienione na sztywno i nie wracają do stanu wyjściowego”.
  const bezPustych = (tygodnie: any) => JSON.stringify(Object.fromEntries(
    Object.entries(tygodnie ?? {}).filter(([, p]) => Object.keys(p as object).length > 0)));
  sprawdz("ponowne ↗ przywraca stan sprzed ↗ — RPE, powtórzenia i tryb ciężaru",
    bezPustych(bezRosnacego?.tygodnie) === bezPustych(JSON.parse(tygodniePrzedRosnacym))
      && bezRosnacego?.trybCiezaru == null && bezRosnacego?.przedRpeRosnacym === undefined
      && JSON.stringify(await ciezaryTygodni("D1-S02")) === JSON.stringify(przedRosnacym),
    `${bezPustych(JSON.parse(tygodniePrzedRosnacym))} → ${bezPustych(bezRosnacego?.tygodnie)}`);
  // Dwa razy „Cofnij” — plan wraca do stanu sprzed ↗ (dalsze sekcje liczą na niego).
  await s.locator("#cofnij").click();
  await zapisano();
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  const poCofnieciuRosnacego = await ciezaryTygodni("D1-S02");
  const slotPoCofnieciu = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02");
  sprawdz("„Cofnij” dwa razy — plan jak przed ↗",
    JSON.stringify(poCofnieciuRosnacego) === JSON.stringify(przedRosnacym)
      && JSON.stringify(slotPoCofnieciu?.tygodnie ?? {}) === tygodniePrzedRosnacym,
    `${JSON.stringify(przedRosnacym)} → ${JSON.stringify(poCofnieciuRosnacego)} · T1 ${JSON.stringify(slotPoCofnieciu?.tygodnie?.[1])}`);

  // ── 11b''. ± — przesunięcie powtórzeń od T1 (19.10.2026) ────────────
  //
  // Trener: „ćwiczenie idzie T1–T3 8–10 i T4–T6 8–10 — wpiszę w T1 10, idzie
  // 10–12 i 10–12. Wyjątkiem są ćwiczenia główne z własną periodyzacją”.
  const powtTygodniaLiczone = async (positionId: string) => {
    const { wynik } = await zBazy();
    return wynik.tygodnie.slice(0, 6).map((t: any) =>
      t.sloty.find((x: any) => x.positionId === positionId)?.powtorzenia as number);
  };
  const tygodniePrzedPrzesunieciem = JSON.stringify((await zBazy()).zapisany.plan.sloty
    .find((x: any) => x.positionId === "D1-S02")?.tygodnie ?? {});
  const powtPrzed = await powtTygodniaLiczone("D1-S02");
  const plusMinus = () => wiersz(1).locator("td.lp button", { hasText: /^±$/ });
  const przyAkcesorium = await plusMinus().count();
  // „G” robi z niego bój — ± znika (własna periodyzacja); „Cofnij” wraca.
  await wiersz(1).hover();
  await wiersz(1).locator("td.lp button", { hasText: /^G$/ }).click();
  await zapisano();
  const przyBoju = await plusMinus().count();
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("± przy akcesorium, nie przy boju głównym",
    przyAkcesorium === 1 && przyBoju === 0 && await plusMinus().count() === 1
      && JSON.stringify((await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02")?.tygodnie ?? {})
        === tygodniePrzedPrzesunieciem,
    `akcesorium ${przyAkcesorium} · bój ${przyBoju}`);
  // ± liczy serwer — czekamy na jego odpowiedź, nie na „zapisano” (to może
  // już stać na ekranie z poprzedniego zapisu).
  const plusMinusZ = async (odpowiedz: string) => {
    odpowiedzi.push(odpowiedz);
    await wiersz(1).hover();
    const odp = s.waitForResponse((r: any) => r.url().endsWith("/tygodnie") && r.request().method() === "POST");
    await plusMinus().click();
    await odp;
    await s.waitForTimeout(250);
  };
  await plusMinusZ(String(powtPrzed[0] + 2));
  const powtPo = await powtTygodniaLiczone("D1-S02");
  const slotPrzesuniety = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02");
  sprawdz("± z T1 o 2 więcej — cała progresja idzie o 2, ten sam kształt",
    powtPo.every((x, i) => x === powtPrzed[i]! + 2) && slotPrzesuniety?.przesunieciePowtorzen === 2,
    `${powtPrzed.join(" · ")} → ${powtPo.join(" · ")}`);
  sprawdz("przy Lp. znacznik „powt. +2”, a ± podświetlone",
    (await wiersz(1).locator(".znacznik-tryb", { hasText: "powt." }).innerText().catch(() => "")) === "powt. +2"
      && await wiersz(1).locator("td.lp button.wlaczony", { hasText: /^±$/ }).count() === 1);
  // Przy ciężarze najwyżej 20 powtórzeń (02.01.2027) — wyżej odmowa, bez zmian.
  // Odmowę daje serwer (400) — przeglądarka zapisuje ją jako błąd zasobu.
  // Zamierzona, więc nie liczy się do błędów przeglądu.
  const pytanPrzed = pytania.length;
  const bledyPrzedOdmowa = bledyPrzegladarki.length;
  await plusMinusZ("19");
  const bledyOdmowy = bledyPrzegladarki.slice(bledyPrzedOdmowa);
  bledyPrzegladarki.splice(bledyPrzedOdmowa);
  sprawdz("± powyżej 20 przy ciężarze — okienko z wyjaśnieniem, plan bez zmian",
    pytania.slice(pytanPrzed).some((m) => /najwięcej to 20 powtórzeń/.test(m))
      && bledyOdmowy.every((b) => /400/.test(b))
      && JSON.stringify(await powtTygodniaLiczone("D1-S02")) === JSON.stringify(powtPo),
    pytania.slice(pytanPrzed).join(" | "));
  // Puste pole — powrót do progresji z planu.
  await plusMinusZ("");
  const slotBezPrzesuniecia = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02");
  sprawdz("± z pustym polem — progresja z planu, bez przesunięcia",
    slotBezPrzesuniecia?.przesunieciePowtorzen === undefined
      && [1, 2, 3, 4, 5, 6].every((t) => slotBezPrzesuniecia?.tygodnie?.[t]?.powtorzenia === undefined));
  // Trener, 19.10.2026: „wpisuję tam 6 zamiast 8 i kolejne tygodnie się nie
  // dostosowują — w T2 nadal jest 9, a nie 7”. Najpierw liczba w polu T1,
  // potem ± i OK z tym, co okienko podsuwa.
  const automat = await powtTygodniaLiczone("D1-S02");
  const tabPrzed = (await s.locator("#taby-tygodni button.aktywny").innerText()).trim();
  await s.locator("#taby-tygodni button", { hasText: /^T1$/ }).click();
  const poleT1 = wiersz(1).locator("td").nth(4).locator("input");
  await poleT1.fill(String(automat[0]! - 1));
  await poleT1.press("Tab");
  await zapisano();
  const pytanPrzedOkienkiem = pytania.length;
  await plusMinusZ(String(automat[0]! - 1));
  const powtOdT1 = await powtTygodniaLiczone("D1-S02");
  sprawdz("najpierw liczba w polu T1, potem ± i OK — reszta tygodni idzie od T1",
    powtOdT1.every((x, i) => x === automat[i]! - 1)
      && pytania[pytanPrzedOkienkiem]?.includes(`teraz ${automat[0]! - 1} · ${automat[1]}`) === true,
    `${automat.join(" · ")} → ${powtOdT1.join(" · ")}`);
  // „Cofnij” — plan jak przed ± (dalsze sekcje liczą na niego): ± od T1,
  // pole T1, puste pole, ± o 2 — cztery kroki.
  for (let i = 0; i < 4; i++) {
    await s.locator("#cofnij").click();
    await zapisano();
    await s.waitForTimeout(250);
  }
  await s.locator("#taby-tygodni button", { hasText: new RegExp(`^${tabPrzed}$`) }).click();
  sprawdz("„Cofnij” cztery razy — plan jak przed ±",
    JSON.stringify((await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02")?.tygodnie ?? {})
      === tygodniePrzedPrzesunieciem
      && (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02")?.przesunieciePowtorzen === undefined,
    JSON.stringify((await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02")?.tygodnie ?? {}));

  // ── 11c. progresja boju w cz.1 i w cz.2 ───────────────────────────
  //
  // Odczytane z arkuszy trenera „Szablon 3 dni, 3 złożone cz.1 / cz.2",
  // Day I. Do tej pory aplikacja znała tylko cz.1, więc drugi cykl klienta
  // wychodził z liczbami pierwszego — te same 6×6 na RPE 6,5, mimo że klient
  // ma za sobą sześć tygodni i wyższy 1RM.
  //
  // Na osobnym planie, żeby nie ruszać tego, na którym stoi reszta przeglądu.
  await api("/api/plany", "POST", { klient: "Kontynuacja cyklu", wersja: 1 });
  const PLAN_KONT = "kontynuacja-cyklu-1";
  const wKont = await (await fetch(`${ADRES}/api/plany/${PLAN_KONT}`)).json();
  wKont.zapisany.plan.sloty[0].cwiczenieId = "EX-0011";   // Barbell bench press
  wKont.zapisany.plan.serieMaksymalne = [
    { cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 },
  ];
  const zapiszKont = async (plan: any) => {
    const teraz = await (await fetch(`${ADRES}/api/plany/${PLAN_KONT}`)).json();
    await fetch(`${ADRES}/api/plany/${PLAN_KONT}`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        plan, dataStartu: null, status: "szkic", zmieniony: teraz.zapisany.zmieniony,
      }),
    });
    return await (await fetch(`${ADRES}/api/plany/${PLAN_KONT}`)).json();
  };
  const schematBoju = (o: any) => o.wynik.tygodnie.map((t: any) => {
    const b = t.sloty.find((x: any) => x.lp === "A1." && x.cwiczenie);
    return `${b.serie}×${b.powtorzenia}@${b.rpe}`;
  }).join(" ");

  const naObjetosc = await zapiszKont(wKont.zapisany.plan);
  sprawdz("cz.1: bój idzie od 6×6 do 6×3",
    schematBoju(naObjetosc) === "6×6@6.5 5×6@7 5×5@7 4×5@7.5 5×4@7.5 6×3@7.5",
    schematBoju(naObjetosc));

  const naIntensywnosc = await zapiszKont(
    { ...naObjetosc.zapisany.plan, czescPlanu: "intensywność" });
  sprawdz("cz.2: bój idzie od 6×4 do 6×2",
    schematBoju(naIntensywnosc) === "6×4@7 6×4@7 5×4@7.5 5×3@7.5 5×3@8 6×2@8",
    schematBoju(naIntensywnosc));

  const ciezarT6 = (o: any) => o.wynik.tygodnie[5].sloty
    .find((x: any) => x.lp === "A1." && x.cwiczenie).ciezar;
  sprawdz("i kontynuacja kończy się na cięższej sztandze",
    ciezarT6(naIntensywnosc) > ciezarT6(naObjetosc),
    `cz.1 ${ciezarT6(naObjetosc)} kg → cz.2 ${ciezarT6(naIntensywnosc)} kg`);

  // Sprzątamy po sobie: dalsze sekcje liczą kartoteki na liście.
  await fetch(`${ADRES}/api/plany/${PLAN_KONT}`, { method: "DELETE" });
  const kontDoUsuniecia = (await (await fetch(`${ADRES}/api/klienci`)).json())
    .find((k: any) => k.nazwa === "Kontynuacja cyklu");
  if (kontDoUsuniecia) {
    await fetch(`${ADRES}/api/klienci/${kontDoUsuniecia.id}`, { method: "DELETE" });
  }

  // ── 12. TOP SET przy dowolnym ćwiczeniu ───────────────────────────
  //
  // Prośba wprost z używania: „możliwość kliknięcia obojętnie którego
  // ćwiczenia i dodania top setu". Dotąd TOP SET siedział na sztywno przy
  // pierwszym wierszu dnia i pokazywał się tylko wtedy, gdy stało tam
  // ćwiczenie złożone — więc trener nie mógł ani go przesunąć, ani zdjąć
  // stamtąd, gdzie go nie chciał.
  //
  // Układ tego planu jest do tego wymarzony: w pierwszym wierszu stoi
  // akcesorium (Barbell row), a przysiad — w drugim. Czyli dokładnie ten
  // przypadek, w którym dawniej TOP SET nie miał prawa się pojawić.
  const topSetDnia1 = async () =>
    (await zBazy()).zapisany.plan.topSety.filter((t: any) => t.dzien === 1);
  const przyciskTopSetu = (n: number) =>
    wiersz(n).locator("td.lp button", { hasText: /^T$/ });

  sprawdz("nowy plan nie dodaje TOP SETU sam z siebie",
    (await s.locator(".topset").count()) === 0 && !(await topSetDnia1())[0]?.wlaczony);

  await wiersz(1).hover();
  await przyciskTopSetu(1).click();
  await zapisano();
  const poDodaniu = await zBazy();
  const top1 = poDodaniu.zapisany.plan.topSety.find((t: any) => t.dzien === 1 && t.wlaczony);
  sprawdz("TOP SET siada przy wskazanym ćwiczeniu, nie przy pierwszym wierszu",
    top1?.wlaczony === true && top1?.slotPositionId === "D1-S02",
    `${top1?.slotPositionId} · włączony: ${top1?.wlaczony}`);

  const topWTygodniu = (o: any, t: number) =>
    o.wynik.tygodnie[t - 1].topSety.find((x: any) => x.dzien === 1);

  /*
   * RPE TOP SETU rośnie przez cykl, a w T1 TOP SETU nie ma — tak jest w obu
   * arkuszach trenera. Plan stoi teraz na „intensywność", czyli cz.2:
   * 7 → 7,5 → 8 → 8,5 → 9.
   */
  sprawdz("w T1 TOP SETU nie ma i konsola mówi o tym wprost",
    topWTygodniu(poDodaniu, 1)?.rpe === null
    && (await s.locator(".topset").first().innerText()).includes("bez TOP SETU"),
    (await s.locator(".topset").first().innerText()).replace(/\n/g, " "));

  const rampa = (o: any) => [1, 2, 3, 4, 5, 6]
    .map((t) => topWTygodniu(o, t)?.rpe ?? "—").join(" ");
  sprawdz("RPE TOP SETU rośnie tydzień po tygodniu",
    rampa(poDodaniu) === "— 7 7.5 8 8.5 9", rampa(poDodaniu));

  await s.locator("#taby-tygodni button", { hasText: /^T2$/ }).click();
  await s.waitForTimeout(400);

  const wyliczonyTop = topWTygodniu(poDodaniu, 2);
  sprawdz("i silnik liczy dla niego ciężar",
    wyliczonyTop?.cwiczenie?.id === "EX-0010" && typeof wyliczonyTop?.ciezar === "number",
    `${wyliczonyTop?.cwiczenie?.nazwa ?? "brak"} · ${wyliczonyTop?.ciezar}`);
  sprawdz("pasek nad dniem pokazuje to ćwiczenie",
    (await s.locator(".topset").first().innerText()).includes("Barbell back squat"),
    (await s.locator(".topset").first().innerText()).replace(/\n/g, " "));

  // Kliknięcie w innym wierszu DOKŁADA drugi TOP SET (27.09.2026: trener
  // chce w Rozbudowanym TOP SET przed A1 i przed B1). Dawniej przenosiło.
  await wiersz(0).hover();
  await przyciskTopSetu(0).click();
  await zapisano();
  const poDrugim = await zBazy();
  const wlaczoneD1 = poDrugim.zapisany.plan.topSety
    .filter((t: any) => t.dzien === 1 && t.wlaczony).map((t: any) => t.slotPositionId).sort();
  sprawdz("kliknięcie w innym wierszu dokłada drugi TOP SET, pierwszy zostaje",
    JSON.stringify(wlaczoneD1) === JSON.stringify(["D1-S01", "D1-S02"])
    && poDrugim.wynik.tygodnie[1].topSety.filter((x: any) => x.dzien === 1)
      .map((x: any) => x.positionId).join(",") === "D1-S01,D1-S02"
    && await s.locator(".topset").count() === 2,
    `${wlaczoneD1.join(", ")} · pasków: ${await s.locator(".topset").count()}`);
  // Drugie kliknięcie przy przysiadzie zdejmuje tylko jego TOP SET.
  await wiersz(1).hover();
  await przyciskTopSetu(1).click();
  await zapisano();
  const poZdjeciu = (await topSetDnia1()).filter((t: any) => t.wlaczony);
  sprawdz("drugie „T” zdejmuje TOP SET tylko przy tym ćwiczeniu",
    poZdjeciu.length === 1 && poZdjeciu[0].slotPositionId === "D1-S01"
    && await s.locator(".topset").count() === 1,
    poZdjeciu.map((t: any) => t.slotPositionId).join(", "));

  // Akcesorium też może mieć TOP SET — o tym decyduje trener, nie coeff.
  const topAkcesorium = topWTygodniu(await zBazy(), 2);
  sprawdz("TOP SET działa też przy akcesorium",
    topAkcesorium?.cwiczenie?.id === "EX-0016",
    topAkcesorium?.cwiczenie?.nazwa ?? "brak");

  // Pole RPE dotyczy tygodnia, który stoi na ekranie — jak serie i powtórzenia
  // niżej. Puste = liczba z szablonu, i tak ma zostać po wyczyszczeniu.
  const rpeTopSetu = () => s.locator(".topset input[type=number]").first();
  sprawdz("puste pole RPE podpowiada liczbę z szablonu",
    await rpeTopSetu().getAttribute("placeholder") === "7",
    String(await rpeTopSetu().getAttribute("placeholder")));

  await rpeTopSetu().fill("9.5");
  await rpeTopSetu().blur();
  await zapisano();
  const zRecznym = await zBazy();
  const topWiersza1 = (o: any) => o.zapisany.plan.topSety
    .find((t: any) => t.slotPositionId === "D1-S01" && t.wlaczony);
  sprawdz("RPE TOP SETU zapisuje się przy tym jednym tygodniu",
    topWiersza1(zRecznym)?.rpeTygodni?.["2"] === 9.5,
    JSON.stringify(topWiersza1(zRecznym)?.rpeTygodni));
  sprawdz("i nie rusza pozostałych tygodni",
    rampa(zRecznym) === "— 9.5 7.5 8 8.5 9", rampa(zRecznym));

  await rpeTopSetu().fill("");
  await rpeTopSetu().blur();
  await zapisano();
  sprawdz("wyczyszczenie pola wraca do szablonu",
    topWTygodniu(await zBazy(), 2)?.rpe === 7,
    String(topWTygodniu(await zBazy(), 2)?.rpe));

  // Klient ocenia TOP SET z telefonu (02.10.2026), a trener w tym czasie
  // zmienia RPE — jego zapis nie może skasować wpisu klienta, a pasek ma go
  // pokazać jako informację.
  // Zapis trenera trafia wtedy na 409 i przejmuje wpis klienta — ten 409
  // w konsoli przeglądarki jest oczekiwany, jak przy ocenie wyżej.
  // Plan jest u klienta, więc TOP SET dodany przez trenera czeka na
  // zatwierdzenie (wersja robocza, 10.10.2026) — klient go jeszcze nie ma.
  const pasekZmian = s.locator("#zmiany-klienta");
  const tokenTS = linkKlienta.token;
  const tsUKlienta = async () => JSON.stringify(await api(`/api/klient/${tokenTS}`)).includes('"positionId":"D1-S01"')
    && (await api(`/api/klient/${tokenTS}`)).tygodnie?.[1]?.dni?.[0]?.topSety?.length > 0;
  sprawdz("plan u klienta: zmiany trenera czekają — pasek „Zmiany czekają na zatwierdzenie” z listą",
    await pasekZmian.isVisible() && /\d+ zmian/.test(await s.locator("#zmiany-klienta-liczba").innerText())
      && !(await tsUKlienta()),
    `${await s.locator("#zmiany-klienta-liczba").innerText().catch(() => "brak paska")} · TOP SET u klienta: ${await tsUKlienta()}`);
  await s.locator("#zmiany-klienta-szczegoly summary").click();
  const listaZmian = await s.locator("#zmiany-klienta-lista li").allInnerTexts();
  sprawdz("lista zmian mówi, co się zmieniło", listaZmian.some((t) => /TOP SET|Plan:/.test(t)), listaZmian.slice(0, 4).join(" | "));
  await s.locator("#zatwierdz-zmiany").click();
  await s.waitForFunction(() => (document.querySelector("#zmiany-klienta") as HTMLElement)?.hidden === true,
    null, { timeout: 8000 }).catch(() => null);
  sprawdz("„Zatwierdź” pokazuje zmiany klientowi i chowa pasek",
    !(await pasekZmian.isVisible()) && await tsUKlienta() && (await zBazy()).zmianyDlaKlienta === null);

  const bledyPrzedTopSetem = bledyPrzegladarki.length;
  await api(`/api/klient/${linkKlienta.token}/topset`, "POST",
    { positionId: "D1-S01", tydzien: 2, feedback: "za trudne", kg: 100 });
  await rpeTopSetu().fill("8");
  await rpeTopSetu().blur();
  await zapisano();
  await s.waitForTimeout(600);
  const zKlientem = await zBazy();
  const pasekZKlientem = await s.locator('.topset[data-topset="D1-S01"]').innerText();
  sprawdz("ocena TOP SETU od klienta zostaje po zapisie trenera i stoi na pasku",
    JSON.stringify(zKlientem.zapisany.plan.sloty[0].tygodnie?.["2"]?.topSetKlienta)
      === JSON.stringify({ feedback: "za trudne", kg: 100 })
      && pasekZKlientem.includes("klient: za trudne · zrobił 100,0 kg"),
    pasekZKlientem.replace(/\n/g, " "));
  bledyPrzegladarki.splice(bledyPrzedTopSetem);
  await rpeTopSetu().fill("");
  await rpeTopSetu().blur();
  await zapisano();

  await s.locator(".topset button", { hasText: "✕" }).first().click();
  await zapisano();
  sprawdz("TOP SET da się zdjąć", (await topSetDnia1()).every((t: any) => !t.wlaczony));
  sprawdz("i pasek znika z ekranu", (await s.locator(".topset").count()) === 0);
  await s.locator("#taby-tygodni button", { hasText: /^T1$/ }).click();
  await s.waitForTimeout(400);

  // ── 13. moduł oddechu ─────────────────────────────────────────────
  await s.fill("#oddech-twot", "22");
  await s.locator("#oddech-twot").blur();
  await s.waitForTimeout(700);
  const oddech = (await zBazy()).moduly.oddech.dawka;
  sprawdz("moduł oddechu liczy dawkę", oddech !== null, oddech?.poziom ?? "brak");

  // ── 13b. kopiowanie parametrów jednego ćwiczenia ──────────────────
  //
  // Kopiowanie obejmowało kiedyś cały plan i robiło sześć identycznych
  // tygodni — czyli kasowało progresję jednym kliknięciem. Teraz dotyczy
  // wskazanego ćwiczenia; ta kontrola pilnuje obu stron naraz: że wskazane
  // się zmieniło i że sąsiad został nietknięty.
  await s.locator('#taby-tygodni button:has-text("T1")').first().click();
  await s.waitForTimeout(400);
  const przedKopia = await zBazy();
  const sasiadPrzed = JSON.stringify(
    przedKopia.zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S02")?.tygodnie);

  await wiersz(0).hover();
  await wiersz(0).locator("td.lp button", { hasText: "»" }).click();
  await s.waitForTimeout(900);

  const poKopii = await zBazy();
  const boj = poKopii.zapisany.plan.sloty.find((x: any) => x.positionId === "D1-S01");
  const szkielet = (p: any) => JSON.stringify(
    { serie: p?.serie, powtorzenia: p?.powtorzenia, rpe: p?.rpe });
  const takiSamWeWszystkich = [2, 3, 4, 5, 6].every((t) =>
    szkielet(boj.tygodnie[String(t)]) === szkielet(boj.tygodnie["1"]));
  sprawdz("kopiowanie roznosi parametry wskazanego ćwiczenia",
    takiSamWeWszystkich, `T1 ${szkielet(boj.tygodnie["1"])} · T6 ${szkielet(boj.tygodnie["6"])}`);

  sprawdz("i nie dotyka pozostałych ćwiczeń",
    JSON.stringify(poKopii.zapisany.plan.sloty
      .find((x: any) => x.positionId === "D1-S02")?.tygodnie) === sasiadPrzed);

  // ── 13c. akcesorium na pierwszym miejscu dnia ─────────────────────
  //
  // Zgłoszone z używania: „SLDL balance" wstawiony jako pierwszy w dniu
  // dostawał progresję boju (6×6 na RPE 6,5) i TOP SET na jedno powtórzenie.
  // W BAZIE ma coeff 0,25 — to polecenie, którego nie da się wykonać sensownie.
  // Bojem głównym jest ćwiczenie złożone, nie miejsce w tabeli.
  //
  // Na osobnym planie, żeby nie ruszać tego, na którym stoi reszta przeglądu.
  await api("/api/plany", "POST", { klient: "Akcesorium w A1", wersja: 1 });
  const PLAN_AKC = "akcesorium-w-a1-1";
  const wAkc = await (await fetch(`${ADRES}/api/plany/${PLAN_AKC}`)).json();
  wAkc.zapisany.plan.sloty[0].cwiczenieId = "EX-0183";   // SLDL balance, coeff 0,25
  await fetch(`${ADRES}/api/plany/${PLAN_AKC}`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      plan: wAkc.zapisany.plan, dataStartu: null, status: "szkic",
      zmieniony: wAkc.zapisany.zmieniony,
    }),
  });
  const zAkcesorium = await (await fetch(`${ADRES}/api/plany/${PLAN_AKC}`)).json();
  const a1Akc = zAkcesorium.wynik.tygodnie[0].sloty.find((x: any) => x.lp === "A1." && x.cwiczenie);

  sprawdz("akcesorium w A1 liczy się jak akcesorium, nie jak bój główny",
    a1Akc?.serie === 3 && a1Akc?.rpe === 8,
    `${a1Akc?.serie} × ${a1Akc?.powtorzenia} @ RPE ${a1Akc?.rpe}`);

  // TOP SET nie pojawia się tu sam — i o to chodzi. Dodać go wolno przy
  // czymkolwiek (sekcja 12), ale to ma być decyzja trenera, a nie skutek
  // wpisania ćwiczenia w pierwszy wiersz dnia.
  const topAkc = zAkcesorium.wynik.tygodnie[0].topSety.find((t: any) => t.dzien === 1);
  sprawdz("i nie dostaje TOP SETU sam z siebie", !topAkc?.cwiczenie,
    topAkc?.cwiczenie?.nazwa ?? "brak");

  sprawdz("a kontrola planu mówi o tym wprost",
    zAkcesorium.uwagi.some((u: any) => u.kod === "POZYCJA_A_BEZ_BOJU"
      && u.pozycje.some((x: string) => x.includes("SLDL balance"))),
    zAkcesorium.uwagi.find((u: any) => u.kod === "POZYCJA_A_BEZ_BOJU")?.pozycje.join(", ") ?? "brak uwagi");

  /*
   * „SLDL balance" ma w BAZIE progresję „ręczne ustawienie" — i to jest
   * miejsce, w którym aplikacja najbardziej wyglądała na zepsutą.
   *
   * Zgłoszone z używania: trener wpisał serię maksymalną, w kolumnie ciężaru
   * zobaczył napis „ręczne ustawienie" i nie miał ani pola, żeby ten ciężar
   * ustawić, ani zdania, które by tłumaczyło dlaczego. Aplikacja pisała
   * „ustaw ręcznie" i nie dawała gdzie.
   */
  // Wchodzimy tam drogą trenera: lista klientów → kartoteka → plan.
  await s.goto(ADRES, { waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja")
    .filter({ hasText: "Akcesorium w A1" }).getByRole("button", { name: "Otwórz" }).click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)", { timeout: 10000 });
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  await s.waitForTimeout(600);

  const wierszAkc = s.locator("#dni tr").filter({ hasText: "SLDL balance" }).first();
  const poleRecznegoCiezaru = wierszAkc.locator("td.ciezar input");
  sprawdz("przy „ręcznym ustawieniu” jest gdzie ten ciężar wpisać",
    (await poleRecznegoCiezaru.count()) === 1,
    `pól ciężaru w wierszu: ${await poleRecznegoCiezaru.count()}`);
  sprawdz("i pole mówi, że z 1RM nic tu nie wyjdzie",
    ((await poleRecznegoCiezaru.getAttribute("title")) ?? "").includes("nie liczy ciężaru z 1RM"),
    (await poleRecznegoCiezaru.getAttribute("title")) ?? "brak podpowiedzi");

  await poleRecznegoCiezaru.fill("12.5");
  await poleRecznegoCiezaru.blur();
  await s.waitForTimeout(900);
  const planPoRecznym = await (await fetch(`${ADRES}/api/plany/${PLAN_AKC}`)).json();
  const slotPoRecznym = planPoRecznym.wynik.tygodnie[0].sloty
    .find((x: any) => x.cwiczenie?.nazwa === "SLDL balance");
  sprawdz("wpisany ciężar naprawdę wchodzi do planu",
    slotPoRecznym?.ciezar === 12.5 && slotPoRecznym?.ciezarNadpisany === true,
    `${slotPoRecznym?.ciezar} · nadpisany: ${slotPoRecznym?.ciezarNadpisany}`);

  // I zostaje na kolejne tygodnie (26.09.2026): w T2 to samo 12,5 kg, a pod
  // polem napisane, skąd się wzięło — pole zostaje puste, żeby T2 dało się
  // ustawić osobno.
  await s.locator("#taby-tygodni button", { hasText: "T2" }).click();
  await s.waitForTimeout(400);
  const poleT2 = s.locator("#dni tr").filter({ hasText: "SLDL balance" }).first().locator("td.ciezar");
  sprawdz("ręczny ciężar z T1 przechodzi na T2 z podpisem, skąd jest",
    (await poleT2.locator("input").getAttribute("placeholder")) === "12,5"
    && (await poleT2.locator("input").inputValue()) === ""
    && (await poleT2.locator(".zrodlo-ciezaru").innerText()) === "z T1 · Twój wpis",
    `${await poleT2.locator("input").getAttribute("placeholder")} · `
    + `${await poleT2.locator(".zrodlo-ciezaru").innerText().catch(() => "brak podpisu")}`);
  await s.locator("#taby-tygodni button", { hasText: "T1" }).click();
  await s.waitForTimeout(300);

  const wierszSerii = s.locator(".serie-max-wiersz").filter({ hasText: "SLDL balance" }).first();
  sprawdz("panel serii maksymalnych nie prosi o liczby, których nie użyje",
    (await wierszSerii.locator("input").count()) === 0
    && (await wierszSerii.innerText()).includes("nie z 1RM"),
    (await wierszSerii.innerText()).replace(/\n/g, " "));

  // „G" — bój główny z decyzji trenera (26.09.2026, front squat na B1 u Marka
  // X). Tu SLDL balance z A1, ale ta sama mechanika: klik zmienia rolę
  // i progresję, drugi klik wraca do reguły, a „G" świeci przy boju.
  const przyciskG = () => s.locator("#dni tr").filter({ hasText: "SLDL balance" }).first()
    .locator(".strzalki button", { hasText: /^G$/ });
  await przyciskG().click();
  await s.waitForTimeout(1000);
  const poG = await (await fetch(`${ADRES}/api/plany/${PLAN_AKC}`)).json();
  const slotPoG = poG.wynik.tygodnie[0].sloty.find((x: any) => x.cwiczenie?.nazwa === "SLDL balance");
  sprawdz("„G” przestawia ćwiczenie na bój główny: progresja bloku i podświetlony przycisk",
    poG.zapisany.plan.sloty[0].bojGlowny === true && slotPoG.serie === 6
    && ((await przyciskG().getAttribute("class")) ?? "").includes("wlaczony")
    && !poG.uwagi.some((u: any) => u.kod === "POZYCJA_A_BEZ_BOJU"),
    `bojGlowny: ${poG.zapisany.plan.sloty[0].bojGlowny} · ${slotPoG.serie}×${slotPoG.powtorzenia} @${slotPoG.rpe}`);
  await przyciskG().click();
  await s.waitForTimeout(1000);
  const poDrugimG = await (await fetch(`${ADRES}/api/plany/${PLAN_AKC}`)).json();
  sprawdz("drugi klik wraca do reguły",
    poDrugimG.zapisany.plan.sloty[0].bojGlowny === undefined
    && poDrugimG.wynik.tygodnie[0].sloty[0].serie === 3,
    `bojGlowny: ${poDrugimG.zapisany.plan.sloty[0].bojGlowny}`);

  // ── 13d. 1RM policzone z serii roboczej klienta ───────────────────
  //
  // Klient zaczął cykl bez serii maksymalnych i dobrał ciężar według RPE;
  // pierwsza seria ustaliła 1RM. W polach konsoli stoi wtedy „1RM × 1" —
  // prawda dla silnika i arkusza, ale bez podpisu wyglądałaby jak seria do
  // odmowy, której nie było. Trener ma widzieć, skąd się wzięła ta liczba.
  const doKalibracji = await (await fetch(`${ADRES}/api/plany/${PLAN_AKC}`)).json();
  doKalibracji.zapisany.plan.sloty[1].cwiczenieId = "EX-0016";   // B1. Barbell row, bez 1RM
  await fetch(`${ADRES}/api/plany/${PLAN_AKC}`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      plan: doKalibracji.zapisany.plan, dataStartu: null, status: "wysłany",
      zmieniony: doKalibracji.zapisany.zmieniony,
    }),
  });
  const { token: tokenAkc } = await api(`/api/plany/${PLAN_AKC}/link`, "POST");
  await api(`/api/klient/${tokenAkc}/odczucie`, "POST",
    { positionId: "D1-S02", tydzien: 1, ciezarWykonany: 60, powtorzeniaWykonane: 8 });

  await s.goto(ADRES, { waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja")
    .filter({ hasText: "Akcesorium w A1" }).getByRole("button", { name: "Otwórz" }).click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)", { timeout: 10000 });
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  await s.waitForTimeout(600);
  const wierszKalibracji = s.locator(".serie-max-wiersz").filter({ hasText: "Barbell row" }).first();
  const podpisKalibracji = await wierszKalibracji.locator(".kalibracja-zrodlo").innerText()
    .catch(() => "brak podpisu");
  sprawdz("trener widzi, że 1RM przyszło z serii roboczej klienta",
    podpisKalibracji.includes("z serii roboczej klienta") && podpisKalibracji.includes("60 kg × 8"),
    podpisKalibracji);

  // Wszystkie serie klienta pod ciężarem z planu. Do 23.09 trener nie widział
  // w tabeli, co klient podniósł, a baza trzymała tylko najcięższą serię.
  // Przykład trenera: plan na 80 kg, klient zrobił 90, potem 85 — samo „90"
  // mówi co innego niż „90 · 85".
  await api(`/api/klient/${tokenAkc}/odczucie`, "POST", {
    positionId: "D1-S02", tydzien: 1,
    serie: [{ ciezar: 60, powtorzenia: 8 }, { ciezar: 65, powtorzenia: 8 },
      { ciezar: 62.5, powtorzenia: 7 }],
  });
  await s.goto(ADRES, { waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja")
    .filter({ hasText: "Akcesorium w A1" }).getByRole("button", { name: "Otwórz" }).click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)", { timeout: 10000 });
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  await s.waitForTimeout(600);
  // Po wybranym ćwiczeniu, nie po tekście: każdy wiersz ma listę rozwijaną
  // ze wszystkimi nazwami z BAZY, więc „wiersz z Barbell row" pasuje do każdego.
  const zrobione = await s.locator("#dni tr")
    .filter({ has: s.locator('select option[value="EX-0016"]:checked') }).first()
    .locator(".zrobione").innerText().catch(() => "brak linijki");
  sprawdz("trener widzi w tabeli wszystkie serie klienta, nie tylko najcięższą",
    zrobione.includes("60×8 · 65×8 · 62,5×7"), zrobione);

  // Wracamy na plan, na którym stoi reszta przeglądu — tą samą drogą, którą
  // trener wraca naprawdę. Bez tego kolejne sekcje klikałyby po ekranie planu,
  // który za chwilę kasujemy.
  await s.goto(ADRES, { waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja")
    .filter({ hasText: KLIENT }).getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)", { timeout: 10000 });
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  await s.waitForTimeout(600);

  // Sprzątamy po sobie: dalsze sekcje liczą kartoteki na liście.
  await fetch(`${ADRES}/api/plany/${PLAN_AKC}`, { method: "DELETE" });
  const doUsuniecia = (await (await fetch(`${ADRES}/api/klienci`)).json())
    .find((k: any) => k.nazwa === "Akcesorium w A1");
  if (doUsuniecia) {
    await fetch(`${ADRES}/api/klienci/${doUsuniecia.id}`, { method: "DELETE" });
  }

  // ── 13b. ćwiczenie z biblioteki filmów przez wyszukiwarkę ─────────
  //
  // Biblioteki Theory of Motion i Catalyst (09.10.2026) to kilka tysięcy
  // pozycji — lista w wierszu ma tylko BAZĘ trenera, reszta przez 🔎.
  // Sprawdzamy całą drogę: szukanie, filtr źródła, podgląd filmów (pokaz
  // i poradnik), wybór — a dalej eksport do arkusza i powrót (sekcje 15, 17).
  const katalogCwiczen = await (await fetch(`${ADRES}/api/cwiczenia`)).json();
  const goblet = katalogCwiczen.find((c: any) => c.nazwa === "Goblet Squat");
  const opcjeWiersza = await wiersz(0).locator("td.cwiczenie select option").allTextContents();
  sprawdz("lista w wierszu: BAZA trenera i wejście do wyszukiwarki, bez tysięcy pozycji z bibliotek",
    opcjeWiersza.length < 200 && opcjeWiersza.some((o) => o.startsWith("🔎")),
    `${opcjeWiersza.length} pozycji, w bazie ${katalogCwiczen.length}`);
  const pustyWiersz = await s.locator("#dni tr td.cwiczenie select").evaluateAll(
    (lista: HTMLSelectElement[]) => lista.findIndex((x) => x.value === ""));
  await wiersz(pustyWiersz).locator("button.szukaj-cwiczenia").click();
  await s.waitForSelector(".wyszukiwarka", { timeout: 5000 });
  await s.fill(".wyszukiwarka-pole", "goblet squat");
  await s.waitForTimeout(400);
  const wyniki = () => s.locator(".wyszukiwarka-wynik");
  const nazwyWynikow = await s.locator(".wyszukiwarka-nazwa").allTextContents();
  sprawdz("wyszukiwarka znajduje ćwiczenia z bibliotek po słowach",
    nazwyWynikow.some((n) => n.trim() === "Goblet Squat") && nazwyWynikow.length > 3,
    `${nazwyWynikow.length}: ${nazwyWynikow.slice(0, 4).join(" | ")}`);
  await s.fill(".wyszukiwarka-pole", "przysiad goblet hantle");
  await s.waitForTimeout(400);
  const poPolsku = await s.locator(".wyszukiwarka-nazwa").allTextContents();
  sprawdz("polskie słowa też szukają („przysiad goblet hantle”)",
    poPolsku.some((n) => /goblet squat/i.test(n) && /\bDB\b|dumbbell/i.test(n)), poPolsku.slice(0, 3).join(" | "));
  await s.fill(".wyszukiwarka-pole", "goblet squat");
  await s.selectOption(".wyszukiwarka-filtry select >> nth=1", "tom");
  await s.waitForTimeout(300);
  const metaToM = await s.locator(".wyszukiwarka-meta").allTextContents();
  sprawdz("filtr źródła zostawia tylko Theory of Motion",
    metaToM.length > 0 && metaToM.every((m) => m.endsWith("Theory of Motion")), `${metaToM.length} wyników`);

  // Podgląd: ta sama karta, co u klienta — pokaz i poradnik do przełączenia.
  const wierszGoblet = wyniki().filter({ has: s.locator(".wyszukiwarka-nazwa", { hasText: /^Goblet Squat$/ }) });
  await wierszGoblet.locator(".wyszukiwarka-film").click();
  await s.waitForSelector(".karta-cw", { timeout: 8000 });
  const przyciskiNagran = await s.locator(".karta-cw-nagrania button").allTextContents();
  sprawdz("podgląd ma przyciski nagrań: pokaz i poradnik",
    przyciskiNagran.some((t) => t.startsWith("Pokaz")) && przyciskiNagran.some((t) => t.startsWith("Poradnik")),
    przyciskiNagran.join(" | "));
  const filmPrzed = await s.getAttribute(".karta-cw-film", "data-film");
  await s.locator(".karta-cw-nagrania button", { hasText: /^Poradnik/ }).first().click();
  await s.waitForTimeout(300);
  const filmPo = await s.getAttribute(".karta-cw-film", "data-film");
  sprawdz("przełączenie na poradnik podmienia film w tej samej karcie",
    filmPo !== filmPrzed && (await s.getAttribute(".karta-cw-film", "data-rola")) === "poradnik"
      && (await s.locator(".karta-cw-film iframe").count()) <= 1,
    `${filmPrzed} → ${filmPo}`);
  await s.locator(".karta-cw-wroc").click();
  await s.waitForTimeout(200);
  sprawdz("zamknięcie podglądu wraca do wyszukiwarki",
    (await s.locator(".karta-cw").count()) === 0 && await s.locator(".wyszukiwarka").isVisible());

  await wierszGoblet.click();
  await zapisano();
  const zBiblioteki = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.cwiczenieId === goblet?.id);
  sprawdz("wybór z wyszukiwarki wstawia ćwiczenie z biblioteki do planu",
    !!goblet && !!zBiblioteki && (await s.locator(".wyszukiwarka").count()) === 0, goblet?.id ?? "brak Goblet Squat");
  const opisWyboru = await s.locator("#dni td.cwiczenie select").evaluateAll(
    (lista: HTMLSelectElement[], id: string) => lista.find((x) => x.value === id)?.selectedOptions[0]?.textContent ?? "",
    goblet?.id);
  // Trener, 17.10.2026: „usuń z niektórych nazw ćwiczeń »(biblioteka)«”.
  sprawdz("w wierszu sama nazwa — bez dopisku „(biblioteka)”",
    opisWyboru.startsWith("Goblet Squat") && !/biblioteka/.test(opisWyboru), opisWyboru);

  // ── własne ćwiczenie (17.10.2026) ───────────────────────────────────
  // Trener: „możliwość wpisywania własnej nazwy ćwiczenia podczas tworzenia
  // planu — razem z coeff, part, kategorią itp.”. Z listy w wierszu,
  // odmowa przy zajętej nazwie, zapis do planu, poprawka przez ✎.
  const pustyDlaWlasnego = await s.locator("#dni tr td.cwiczenie select").evaluateAll(
    (lista: HTMLSelectElement[]) => lista.findIndex((x) => x.value === ""));
  await wiersz(pustyDlaWlasnego).locator("td.cwiczenie select").selectOption("__wlasne__");
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  const formularz = s.locator(".formularz-cwiczenia");
  await formularz.locator('input[name="nazwa"]').fill("Barbell back squat");
  await formularz.locator('select[name="kategoria"]').selectOption("Core");
  await formularz.locator('select[name="part"]').selectOption("c");
  await formularz.locator('select[name="coeff"]').selectOption("0.5");
  await formularz.locator('button[type="submit"]').click();
  await s.waitForFunction(() => /już jest/.test(document.querySelector(".formularz-blad")?.textContent ?? ""),
    null, { timeout: 5000 });
  sprawdz("zajęta nazwa — odmowa w okienku, pola zostają",
    await formularz.isVisible() && await formularz.locator('select[name="coeff"]').inputValue() === "0.5",
    await formularz.locator(".formularz-blad").textContent() ?? "");
  await formularz.locator('input[name="nazwa"]').fill("Pallof press przegląd");
  await formularz.locator('input[name="jednostronne"]').check();
  await formularz.locator('button[type="submit"]').click();
  // Zapis ćwiczenia idzie na serwer, dopiero potem plan — czekamy, aż okienko
  // zniknie, inaczej „zapisano” byłoby jeszcze z poprzedniego zapisu.
  await formularz.waitFor({ state: "detached", timeout: 5000 });
  await zapisano();
  const zWlasnym = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.cwiczenieId?.startsWith("WL-"));
  const wlasneZSerwera = await (await fetch(`${ADRES}/api/cwiczenia-wlasne`)).json();
  sprawdz("własne ćwiczenie zapisane z polami z okienka i wstawione do planu",
    !!zWlasnym && (await s.locator(".formularz-cwiczenia").count()) === 0
      && wlasneZSerwera[0]?.nazwa === "Pallof press przegląd" && wlasneZSerwera[0]?.kategoria === "Core"
      && wlasneZSerwera[0]?.coeff === 0.5 && wlasneZSerwera[0]?.jednostronne === true,
    JSON.stringify(wlasneZSerwera[0] ?? null));
  const wierszWlasnego = s.locator("#dni tr").filter({ has: s.locator("button.edytuj-wlasne.wlasne") });
  const opisWlasnego = await wierszWlasnego.locator("td.cwiczenie select").evaluate(
    (x: HTMLSelectElement) => x.selectedOptions[0]?.textContent ?? "");
  sprawdz("w wierszu „· własne” i ✎ do poprawki",
    /Pallof press przegląd.*własne/.test(opisWlasnego) && (await wierszWlasnego.count()) === 1, opisWlasnego);
  await wierszWlasnego.locator("button.edytuj-wlasne").click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  sprawdz("✎ otwiera okienko z wpisanymi polami",
    await formularz.locator('input[name="nazwa"]').inputValue() === "Pallof press przegląd"
      && await formularz.locator('input[name="jednostronne"]').isChecked());
  await formularz.locator('select[name="coeff"]').selectOption("0.25");
  await formularz.locator('button[type="submit"]').click();
  await formularz.waitFor({ state: "detached", timeout: 5000 });
  await zapisano();
  const poPoprawce = await (await fetch(`${ADRES}/api/cwiczenia-wlasne`)).json();
  const slotPoPoprawce = (await zBazy()).wynik.tygodnie[0].sloty.find((x: any) => x.cwiczenie?.id === poPoprawce[0]?.id);
  sprawdz("poprawka coeff liczy się w planie od razu", poPoprawce[0]?.coeff === 0.25
    && slotPoPoprawce?.cwiczenie?.coeff === 0.25, `${poPoprawce[0]?.coeff} / ${slotPoPoprawce?.cwiczenie?.coeff}`);
  // „👁 Otwórz plan” (24.11.2026): plan oczami klienta w nowej karcie, bez okienka linku.
  {
    const [karta] = await Promise.all([s.waitForEvent("popup"), s.click("#otworz-plan-klienta")]);
    await karta.waitForURL(/\/k\/[A-Za-z0-9_-]{16,}$/, { timeout: 10_000 }).catch(() => {});
    await karta.waitForLoadState("domcontentloaded");
    sprawdz("„👁 Otwórz plan” otwiera widok klienta w nowej karcie",
      /\/k\/[A-Za-z0-9_-]{16,}$/.test(karta.url()) && !(await s.locator("#modal:not(.ukryty)").count()), karta.url());
    await karta.close();
  }
  // Plan po angielsku (27.10.2026). Trener: „dodaj opcję przed wysłaniem linku,
  // żeby oznaczyć plan na anglojęzyczny”. Pole w okienku linku; teksty trenera
  // (tu: polska nazwa własnego ćwiczenia, które właśnie stoi w planie) pod nim.
  await s.click("#link-klienta");
  await s.waitForSelector("#modal:not(.ukryty) #plan-po-angielsku");
  const jezykPlanu = async () => await (await fetch(`${ADRES}/api/plany/${PLAN}/jezyk`)).json();
  const poleEn = s.locator("#plan-po-angielsku");
  sprawdz("okno linku: pole „Plan po angielsku”, niezaznaczone, bez pól tłumaczeń",
    await poleEn.count() === 1 && !(await poleEn.isChecked()) && await s.locator(".jezyk-tekst").count() === 0);
  await poleEn.check();
  await s.waitForFunction(() => /oznaczony jako angielski/.test(document.querySelector(".jezyk-komunikat")?.textContent ?? ""),
    null, { timeout: 5000 });
  sprawdz("zaznaczone: w okienku link do instrukcji po angielsku",
    await s.locator('#modal-body a[href$="/instrukcja/en"]').count() === 1
      && await s.locator('#modal-body a[href$="/instrukcja"]').count() === 0);
  const tekstyTrenera = (await jezykPlanu()).teksty;
  const polaTlumaczen = s.locator(".jezyk-tekst input");
  sprawdz("zaznaczone: plan po angielsku na serwerze, pod polem teksty trenera do przetłumaczenia",
    (await jezykPlanu()).jezyk === "en" && tekstyTrenera.length > 0
      && await polaTlumaczen.count() === tekstyTrenera.length
      && (await s.locator(".jezyk-pl").allTextContents()).includes("Pallof press przegląd"),
    (await s.locator(".jezyk-pl").allTextContents()).join(" | ") || "brak tekstów");
  const doPallofa = s.locator('.jezyk-tekst input[data-pl="Pallof press przegląd"]');
  await doPallofa.fill("Pallof press walkthrough");
  await s.click(".jezyk-planu button.glowny");
  await s.waitForFunction(() => /Tłumaczenia zapisane/.test(document.querySelector(".jezyk-komunikat")?.textContent ?? ""),
    null, { timeout: 5000 });
  sprawdz("„Zapisz tłumaczenia” — tłumaczenie przy planie",
    (await jezykPlanu()).teksty.find((t: any) => t.pl === "Pallof press przegląd")?.en === "Pallof press walkthrough");
  await poleEn.uncheck();
  await s.waitForFunction(() => /znów po polsku/.test(document.querySelector(".jezyk-komunikat")?.textContent ?? ""),
    null, { timeout: 5000 });
  const poOdznaczeniu = await jezykPlanu();
  sprawdz("odznaczone: plan znów po polsku, tłumaczenia zostają na później, instrukcja polska",
    poOdznaczeniu.jezyk === "pl" && await s.locator(".jezyk-tekst").count() === 0
      && await s.locator('#modal-body a[href$="/instrukcja"]').count() === 1
      && poOdznaczeniu.teksty.find((t: any) => t.pl === "Pallof press przegląd")?.en === "Pallof press walkthrough");
  await s.click("#modal-zamknij");
  // Wyszukiwarka: „nie ma na liście?” otwiera okienko z wpisaną nazwą.
  await wiersz(0).locator("button.szukaj-cwiczenia").click();
  await s.waitForSelector(".wyszukiwarka", { timeout: 5000 });
  await s.fill(".wyszukiwarka-pole", "Moje nowe ćwiczenie");
  await s.locator(".wyszukiwarka-wlasne").click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  sprawdz("„Nie ma na liście?” w wyszukiwarce — okienko z wpisaną nazwą",
    await formularz.locator('input[name="nazwa"]').inputValue() === "Moje nowe ćwiczenie");
  await s.keyboard.press("Escape");
  await s.waitForTimeout(200);

  // ── ćwiczenie tylko do tego planu (27.10.2026) ──────────────────────
  // Trener: „wpisuję ćwiczenie do planu, który tworzę, ale nie dodaje się ono
  // do bazy ćwiczeń”. Osobna pozycja na liście, to samo okienko z zaznaczonym
  // „Tylko w tym planie”; na liście innych planów go nie ma (sprawdzane przy
  // nowym cyklu). Na koniec wiersz wraca do pustego — dalej liczą się wiersze z ✎.
  const pustyDlaJednorazowego = await s.locator("#dni tr td.cwiczenie select").evaluateAll(
    (lista: HTMLSelectElement[]) => lista.findIndex((x) => x.value === ""));
  const opcjeListy = await wiersz(pustyDlaJednorazowego).locator("td.cwiczenie select option").allTextContents();
  sprawdz("na liście w wierszu: „＋ Ćwiczenie tylko do tego planu…” i „＋ Własne ćwiczenie do bazy…”",
    opcjeListy.includes("＋ Ćwiczenie tylko do tego planu…") && opcjeListy.includes("＋ Własne ćwiczenie do bazy…"));
  await wiersz(pustyDlaJednorazowego).locator("td.cwiczenie select").selectOption("__jednorazowe__");
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  sprawdz("okienko „Ćwiczenie tylko do tego planu” z zaznaczonym „Tylko w tym planie”",
    (await formularz.locator("h3").textContent()) === "Ćwiczenie tylko do tego planu"
      && await formularz.locator('input[name="jednorazowe"]').isChecked());
  await formularz.locator('input[name="jednorazowe"]').uncheck();
  sprawdz("…odznaczone — tytuł „Własne ćwiczenie do bazy”",
    (await formularz.locator("h3").textContent()) === "Własne ćwiczenie do bazy");
  await formularz.locator('input[name="jednorazowe"]').check();
  await formularz.locator('input[name="nazwa"]').fill("Spacer farmera przegląd");
  await formularz.locator('select[name="kategoria"]').selectOption("Core");
  await formularz.locator('select[name="part"]').selectOption("c");
  await formularz.locator('select[name="coeff"]').selectOption("0.5");
  await formularz.locator('button[type="submit"]').click();
  await formularz.waitFor({ state: "detached", timeout: 5000 });
  await zapisano();
  const jednorazoweZSerwera = (await (await fetch(`${ADRES}/api/cwiczenia-wlasne`)).json())
    .find((c: any) => c.nazwa === "Spacer farmera przegląd");
  const wPlanieJednorazowe = (await zBazy()).zapisany.plan.sloty.some((x: any) => x.cwiczenieId === jednorazoweZSerwera?.id);
  const wBazieCwiczen = (await (await fetch(`${ADRES}/api/cwiczenia`)).json()).some((c: any) => c.nazwa === "Spacer farmera przegląd");
  sprawdz("ćwiczenie tylko do planu: w planie, oznaczone tym planem, nie w bazie ćwiczeń",
    wPlanieJednorazowe && jednorazoweZSerwera?.jednorazowe === true && jednorazoweZSerwera?.planId === PLAN && !wBazieCwiczen,
    JSON.stringify(jednorazoweZSerwera ?? null));
  // Wiersz po wybranym ćwiczeniu (nazwa jest w liście każdego wiersza tego planu).
  const nrJednorazowego = await s.locator("#dni tr td.cwiczenie select").evaluateAll(
    (lista: HTMLSelectElement[], id: string) => lista.findIndex((x) => x.value === id), jednorazoweZSerwera?.id ?? "");
  const wierszJednorazowego = wiersz(nrJednorazowego);
  const opisJednorazowego = await wierszJednorazowego.locator("td.cwiczenie select").evaluate(
    (x: HTMLSelectElement) => x.selectedOptions[0]?.textContent ?? "");
  sprawdz("w wierszu „· tylko w tym planie” i ✎", /Spacer farmera przegląd.*tylko w tym planie/.test(opisJednorazowego)
    && await wierszJednorazowego.locator("button.edytuj-wlasne").count() === 1, opisJednorazowego);
  await wierszJednorazowego.locator("td.cwiczenie select").selectOption("");
  await zapisano();
  await s.waitForTimeout(200);

  // ✎ przy każdym ćwiczeniu (30.10.2026): trener „dodaj mi możliwość
  // edytowania wszystkich ćwiczeń tak, jak mogę edytować te swoje”.
  {
    const wierszBazy = wiersz(0);
    const nazwaBazy = await wierszBazy.locator("td.cwiczenie select").evaluate(
      (x: HTMLSelectElement) => x.selectedOptions[0]?.textContent ?? "");
    const pioro = wierszBazy.locator("button.edytuj-wlasne");
    const tytulPiora = await pioro.getAttribute("title").catch(() => null);
    await pioro.click();
    await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
    sprawdz("✎ także przy ćwiczeniu z bazy: okienko z jego polami, „Zapisz zmiany”",
      /każdy plan/.test(tytulPiora ?? "")
        && nazwaBazy.startsWith(await formularz.locator('input[name="nazwa"]').inputValue())
        && await formularz.getByRole("button", { name: "Zapisz zmiany" }).count() === 1,
      `${nazwaBazy} · ${tytulPiora}`);
    await formularz.getByRole("button", { name: "Anuluj" }).click();
    await formularz.waitFor({ state: "detached", timeout: 5000 });
  }

  // ── 🗑 usunięcie ćwiczenia z pozycji (17.10.2026) ──────────────────
  // Trener: „możliwość usuwania wybranych ćwiczeń … przycisk x albo kosz,
  // może być z pytaniem o potwierdzenie”. Przy okazji wiersz z własnym
  // ćwiczeniem wraca do pustego — dalsze sekcje liczą wiersze.
  const maWlasne = async () => (await zBazy()).zapisany.plan.sloty.some((x: any) => x.cwiczenieId?.startsWith("WL-"));
  const kosz = () => s.locator("#dni tr").filter({ has: s.locator("button.edytuj-wlasne.wlasne") })
    .locator("button.usun-cwiczenie");
  const pytanPrzedKoszem = pytania.length;
  odrzucaj = true;
  await kosz().click();
  await s.waitForTimeout(300);
  odrzucaj = false;
  sprawdz("🗑 pyta o potwierdzenie z nazwą ćwiczenia; „Anuluj” nic nie zmienia",
    pytania.length === pytanPrzedKoszem + 1 && /^Usunąć „Pallof press przegląd” z /.test(pytania.at(-1) ?? "")
      && await maWlasne() && (await kosz().count()) === 1,
    pytania.at(-1) ?? "bez pytania");
  await kosz().click();
  await s.waitForTimeout(150);
  await zapisano();
  sprawdz("„OK” usuwa ćwiczenie z pozycji — wiersz pusty, zapisane",
    !(await maWlasne()) && (await kosz().count()) === 0);
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("„Cofnij” przywraca usunięte ćwiczenie", await maWlasne() && (await kosz().count()) === 1);
  const koszePustych = await s.locator("#dni td.cwiczenie").evaluateAll((k: HTMLElement[]) => k
    .filter((x) => !(x.querySelector("select") as HTMLSelectElement | null)?.value)
    .map((x) => getComputedStyle(x.querySelector("button.usun-cwiczenie")!).visibility));
  sprawdz("w pustym wierszu kosza nie widać", koszePustych.length > 0 && koszePustych.every((v) => v === "hidden"),
    koszePustych.join(", "));
  await kosz().click();
  await s.waitForTimeout(150);
  await zapisano();

  // ▶ przy ćwiczeniu w wierszu (10.10.2026): filmy wybranego ćwiczenia jednym
  // dotknięciem. Liczba = nagrania w karcie, bez filmu — wyszarzony, pusty
  // wiersz — niewidoczny (kolumna się nie przesuwa).
  const poId = new Map(katalogCwiczen.map((c: any) => [c.id, c]));
  const stanyFilmow = await s.locator("#dni td.cwiczenie").evaluateAll((komorki: HTMLElement[]) => komorki.map((k) => {
    const b = k.querySelector("button.filmy-cwiczenia") as HTMLButtonElement | null;
    const lista = k.querySelector("select") as HTMLSelectElement | null;
    return { id: lista?.value ?? "", jest: !!b, tekst: b?.textContent ?? "", wylaczony: !!b?.disabled,
      widoczny: !!b && getComputedStyle(b).visibility === "visible" };
  }));
  const zleFilmy = stanyFilmow.filter((st: any) => {
    if (!st.jest) return true;
    if (!st.id) return st.widoczny;
    const c: any = poId.get(st.id);
    const oczekiwany = c?.filmow > 1 ? `▶ ${c.filmow}` : "▶";
    const ma = c?.filmow > 0 || c?.filmZArkusza;
    return !st.widoczny || st.wylaczony === !!ma || (ma && st.tekst !== oczekiwany);
  });
  sprawdz("▶ w każdym wierszu: liczba nagrań, bez filmu wyszarzony, pusty wiersz bez przycisku",
    stanyFilmow.length > 3 && zleFilmy.length === 0,
    zleFilmy.length ? JSON.stringify(zleFilmy.slice(0, 3)) : `${stanyFilmow.length} wierszy, np. ${stanyFilmow.map((x: any) => x.tekst).filter(Boolean).slice(0, 4).join(" ")}`);
  const zFilmem = stanyFilmow.findIndex((st: any) => st.id && !st.wylaczony);
  const przyciskFilmu = s.locator("#dni td.cwiczenie").nth(zFilmem).locator("button.filmy-cwiczenia");
  const wyborPrzed = await s.locator("#dni td.cwiczenie select").nth(zFilmem).inputValue();
  await przyciskFilmu.click();
  await s.waitForSelector(".karta-cw", { timeout: 8000 });
  const kartaZWiersza = {
    tytul: (await s.locator(".karta-cw h2, #karta-cw-tytul").first().textContent())?.trim() ?? "",
    film: await s.getAttribute(".karta-cw-film", "data-film"),
    nagran: await s.locator(".karta-cw-nagrania button").count(),
  };
  const cZWiersza: any = poId.get(wyborPrzed);
  sprawdz("▶ w wierszu otwiera kartę tego ćwiczenia z filmem, bez wyszukiwarki",
    !!kartaZWiersza.film && kartaZWiersza.tytul.includes(cZWiersza?.nazwaPl ?? cZWiersza?.nazwa ?? "?")
      && (await s.locator(".wyszukiwarka").count()) === 0
      && (cZWiersza?.filmow > 1 ? kartaZWiersza.nagran === cZWiersza.filmow : kartaZWiersza.nagran === 0),
    `${cZWiersza?.nazwa}: ${JSON.stringify(kartaZWiersza)}`);
  await s.locator(".karta-cw-wroc").click();
  await s.waitForTimeout(200);
  sprawdz("zamknięcie podglądu z wiersza zostawia plan bez zmian",
    (await s.locator(".karta-cw").count()) === 0
      && await s.locator("#dni td.cwiczenie select").nth(zFilmem).inputValue() === wyborPrzed);

  // ── 13c. cofanie zmian w planie (10.10.2026) ───────────────────────
  // Trener: „chciałbym móc cofać dodane ćwiczenie — np. klawiszem cofania
  // od razu”. Dodanie → ⌘Z → pusto; ⇧⌘Z → wraca; przycisk „Cofnij” to samo;
  // ▼ cofa się przestawieniem z powrotem; pole liczby wraca do poprzedniej.
  // Na końcu plan ma być dokładnie taki jak przed tą sekcją.
  {
  const bezDat = (o: any) => JSON.stringify(o.zapisany.plan);
  const planPrzedCofaniem = bezDat(await zBazy());
  const listy = () => s.locator("#dni td.cwiczenie select");
  const pustyDoCofania = await listy().evaluateAll((l: HTMLSelectElement[]) => l.findIndex((x) => x.value === ""));
  const opcjaDoDodania = await listy().nth(pustyDoCofania).evaluate((x: HTMLSelectElement) =>
    [...x.options].find((o) => o.value && !o.value.startsWith("__"))?.value ?? "");
  const nazwaDodanego = katalogCwiczen.find((c: any) => c.id === opcjaDoDodania)?.nazwa ?? "";
  await listy().nth(pustyDoCofania).selectOption(opcjaDoDodania);
  await zapisano();
  const pasek = s.locator("#cofanie");
  const opisCofania = (await s.locator("#cofnij-opis").textContent()) ?? "";
  sprawdz("po dodaniu ćwiczenia widać „↶ Cofnij” z nazwą tego ćwiczenia",
    await pasek.isVisible() && opisCofania.includes(nazwaDodanego), opisCofania);
  const maDodane = async () => (await zBazy()).zapisany.plan.sloty.some((x: any) => x.cwiczenieId === opcjaDoDodania);
  const dodaneWBazie = await maDodane();
  await listy().nth(pustyDoCofania).focus();
  await s.keyboard.press("ControlOrMeta+z");
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("⌘Z / Ctrl+Z od razu cofa dodane ćwiczenie — wiersz pusty, zapisane",
    dodaneWBazie && await listy().nth(pustyDoCofania).inputValue() === "" && !(await maDodane()),
    `${nazwaDodanego}: ${dodaneWBazie ? "było" : "nie zapisało się"} → ${await listy().nth(pustyDoCofania).inputValue() || "pusto"}`);
  await s.keyboard.press("ControlOrMeta+Shift+z");
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("⇧⌘Z / Ctrl+Shift+Z przywraca cofnięte",
    await listy().nth(pustyDoCofania).inputValue() === opcjaDoDodania && await maDodane());
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("przycisk „Cofnij” działa tak samo (iPad bez klawiatury)",
    await listy().nth(pustyDoCofania).inputValue() === "" && !(await maDodane()));

  // ▼ — przestawienie wraca przestawieniem w drugą stronę.
  const kolejnosc = async () => await listy().evaluateAll((l: HTMLSelectElement[]) => l.map((x) => x.value).filter(Boolean));
  const przed = await kolejnosc();
  await wiersz(0).locator("button.mikro", { hasText: "▼" }).click();
  await s.waitForFunction((p: string) => {
    const w = [...document.querySelectorAll("#dni td.cwiczenie select")].map((x: any) => x.value).filter(Boolean);
    return w[0] !== p;
  }, przed[0], { timeout: 8000 });
  const poPrzestawieniu = await kolejnosc();
  await s.locator("#cofnij").click();
  await s.waitForFunction((p: string) => {
    const w = [...document.querySelectorAll("#dni td.cwiczenie select")].map((x: any) => x.value).filter(Boolean);
    return w[0] === p;
  }, przed[0], { timeout: 8000 }).catch(() => null);
  sprawdz("▼ i „Cofnij” — ćwiczenie wraca na swoje miejsce",
    poPrzestawieniu[0] === przed[1] && JSON.stringify(await kolejnosc()) === JSON.stringify(przed),
    `${przed.slice(0, 2).join(", ")} → ${poPrzestawieniu.slice(0, 2).join(", ")} → ${(await kolejnosc()).slice(0, 2).join(", ")}`);

  // Liczba w polu: zmiana zatwierdzona, potem „Cofnij” poza polem.
  const poleSerii = wiersz(0).locator("td.liczba input").first();
  const serieWczesniej = await poleSerii.inputValue();
  await poleSerii.fill(String(Number(serieWczesniej || 3) + 2));
  await poleSerii.press("Tab");
  await zapisano();
  await s.waitForTimeout(150);
  const fokusPoTab = await s.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    const tr = a?.closest("tr");
    const pola = tr ? [...tr.querySelectorAll("td.liczba input")] : [];
    return { wTabeli: !!a?.closest("#dni"), ktore: pola.indexOf(a as Element) };
  });
  sprawdz("Tab między polami: po zapisie i przerysowaniu tabeli fokus zostaje w następnym polu",
    fokusPoTab.wTabeli && fokusPoTab.ktore === 1, JSON.stringify(fokusPoTab));
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("zmieniona liczba serii wraca po „Cofnij”",
    await wiersz(0).locator("td.liczba input").first().inputValue() === serieWczesniej, serieWczesniej);
  // Backspace na liście: usuwa ćwiczenie, potem kategorię; ⌘Z przywraca.
  // Na świeżo dodanym ćwiczeniu — bez historii klienta (przy historii
  // konsola najpierw pyta, od którego tygodnia usunąć, i to jest osobna rzecz).
  const pozycja0 = await listy().nth(pustyDoCofania).evaluate((x) => x.closest("tr")?.getAttribute("data-position") ?? null);
  const cwiczenie0 = opcjaDoDodania;
  const wierszPoz = s.locator(`#dni tr[data-position="${pozycja0}"]`);
  const slot0 = async () => (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === pozycja0);
  await wierszPoz.locator("td.cwiczenie select").selectOption(cwiczenie0);
  await zapisano();
  await wierszPoz.locator("td.cwiczenie select").focus();
  await s.keyboard.press("Backspace");
  await zapisano();
  const fokusNaLiscie = await s.evaluate((p: string | null) =>
    document.activeElement?.matches(`#dni tr[data-position="${p}"] td.cwiczenie select`) ?? false, pozycja0);
  sprawdz("Backspace na liście ćwiczenia usuwa ćwiczenie z wiersza (zapisane), fokus zostaje na liście",
    !!pozycja0 && await wierszPoz.locator("td.cwiczenie select").inputValue() === "" && !(await slot0())?.cwiczenieId
      && fokusNaLiscie,
    `${nazwaDodanego} → ${(await slot0())?.cwiczenieId ?? "pusto"} · fokus ${fokusNaLiscie ? "na liście" : "zgubiony"}`);
  await s.keyboard.press("ControlOrMeta+z");
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("⌘Z po Backspace przywraca usunięte ćwiczenie",
    await wierszPoz.locator("td.cwiczenie select").inputValue() === cwiczenie0 && (await slot0())?.cwiczenieId === cwiczenie0);
  const kategoriaPrzed = (await slot0())?.kategoriaSzkieletu ?? "";
  const kategoriaNowa = katalogCwiczen.find((c: any) => c.id === cwiczenie0)?.kategoria;
  if (!kategoriaPrzed) {
    await wierszPoz.locator("td.szkielet select").selectOption(kategoriaNowa);
    await zapisano();
  }
  await wierszPoz.locator("td.szkielet select").focus();
  await s.keyboard.press("Backspace");
  await zapisano();
  sprawdz("Backspace na liście kategorii usuwa kategorię (pełna baza), ćwiczenie zostaje",
    await wierszPoz.locator("td.szkielet select").inputValue() === "" && !(await slot0())?.kategoriaSzkieletu
      && (await slot0())?.cwiczenieId === cwiczenie0,
    `${kategoriaPrzed || kategoriaNowa} → ${(await slot0())?.kategoriaSzkieletu ?? "pełna baza"}`);
  // Cofamy po kolei: Backspace kategorii, ustawienie kategorii, dodanie ćwiczenia.
  for (let i = 0; i < (kategoriaPrzed ? 2 : 3); i++) {
    await s.locator("#cofnij").click();
    await zapisano();
  }
  await s.waitForTimeout(200);
  sprawdz("kolejne „Cofnij” przywracają kategorię i zdejmują dodane ćwiczenie",
    ((await slot0())?.kategoriaSzkieletu ?? "") === kategoriaPrzed && !(await slot0())?.cwiczenieId);

  // Numer pozycji w wierszu (10.10.2026): „żeby w dniu 1 było A1 i A2, a dopiero
  // później B1”. B1 → A2: zapisane, u klienta w grupie A (superseria z A1),
  // opis kroku „B1 → A2”, „Cofnij” wraca do B1.
  const wierszeZNumerem = await s.locator("#dni tr[data-position]").evaluateAll((w: Element[]) => w.map((tr) => ({
    position: tr.getAttribute("data-position") ?? "",
    lp: (tr.querySelector("select.lp-wybor") as HTMLSelectElement | null)?.value ?? null,
    cw: (tr.querySelector("td.cwiczenie select") as HTMLSelectElement | null)?.value ?? "",
  })));
  sprawdz("numer pozycji w każdym wierszu da się zmienić (lista przy numerze)",
    wierszeZNumerem.length > 3 && wierszeZNumerem.every((w: any) => w.lp !== null),
    `${wierszeZNumerem.length} wierszy, np. ${wierszeZNumerem.slice(0, 4).map((w: any) => w.lp || "—").join(" ")}`);
  const doNumeru = wierszeZNumerem.find((w: any) => w.lp === "B1." && w.cw);
  const listaNumeru = s.locator(`#dni tr[data-position="${doNumeru?.position}"] select.lp-wybor`);
  if (doNumeru) {
    await listaNumeru.selectOption("A2.");
    await zapisano();
  }
  const zKlienta = await api(`/api/klient/${(await api(`/api/plany/${PLAN}/link`, "POST")).token}`);
  const znajdz = (o: any): any => {
    if (!o || typeof o !== "object") return null;
    if (o.positionId === doNumeru?.position && "grupa" in o) return o;
    for (const v of Object.values(o)) { const x = znajdz(v); if (x) return x; }
    return null;
  };
  const uKlienta = znajdz(zKlienta);
  const lpWBazie = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === doNumeru?.position)?.lp;
  await s.locator("#zmiany-klienta-szczegoly summary").click().catch(() => null);
  const zmianaNumeru = (await s.locator("#zmiany-klienta-lista li").allInnerTexts()).find((t) => /numer B1 → A2/.test(t));
  sprawdz("B1 → A2: zapisane, przycisk „Cofnij” opisuje zmianę; u klienta czeka na zatwierdzenie",
    !!doNumeru && lpWBazie === "A2." && await listaNumeru.inputValue() === "A2." && uKlienta?.grupa === "B"
      && /B1 → A2/.test((await s.locator("#cofnij-opis").textContent()) ?? "") && !!zmianaNumeru,
    `${doNumeru?.position}: ${lpWBazie} · u klienta ${uKlienta?.lp} grupa ${uKlienta?.grupa} · ${zmianaNumeru ?? "brak na liście zmian"}`);
  await s.locator("#zatwierdz-zmiany").click();
  await s.waitForFunction(() => (document.querySelector("#zmiany-klienta") as HTMLElement)?.hidden === true,
    null, { timeout: 8000 }).catch(() => null);
  const poZatwierdzeniu = znajdz(await api(`/api/klient/${(await api(`/api/plany/${PLAN}/link`, "POST")).token}`));
  sprawdz("po „Zatwierdź” u klienta A2 w grupie A (superseria z A1)",
    poZatwierdzeniu?.lp === "A2." && poZatwierdzeniu?.grupa === "A", `${poZatwierdzeniu?.lp} grupa ${poZatwierdzeniu?.grupa}`);
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("„Cofnij” przywraca numer B1",
    (await zBazy()).zapisany.plan.sloty.find((x: any) => x.positionId === doNumeru?.position)?.lp === "B1."
      && await listaNumeru.inputValue() === "B1.");

  // „Odrzuć zmiany”: plan wraca do wersji klienta; ⌘Z przywraca odrzucone;
  // cofnięcie ostatniej zmiany do wersji klienta chowa pasek samo.
  await s.locator("#zatwierdz-zmiany").click();
  await s.waitForFunction(() => (document.querySelector("#zmiany-klienta") as HTMLElement)?.hidden === true,
    null, { timeout: 8000 }).catch(() => null);
  const seriePrzed = await wiersz(0).locator("td.liczba input").first().inputValue();
  await wiersz(0).locator("td.liczba input").first().fill(String(Number(seriePrzed || 3) + 1));
  await wiersz(0).locator("td.liczba input").first().press("Tab");
  await zapisano();
  const pasekPoZmianie = await s.locator("#zmiany-klienta").isVisible();
  await s.locator("#odrzuc-zmiany").click();
  await s.waitForFunction(() => (document.querySelector("#zmiany-klienta") as HTMLElement)?.hidden === true,
    null, { timeout: 8000 }).catch(() => null);
  await s.waitForTimeout(200);
  sprawdz("„Odrzuć zmiany” przywraca plan do wersji klienta i chowa pasek",
    pasekPoZmianie && !(await s.locator("#zmiany-klienta").isVisible())
      && await wiersz(0).locator("td.liczba input").first().inputValue() === seriePrzed
      && (await zBazy()).zmianyDlaKlienta === null,
    `${seriePrzed} → ${await wiersz(0).locator("td.liczba input").first().inputValue()}`);
  await s.locator("body").click({ position: { x: 5, y: 5 } });
  await s.keyboard.press("ControlOrMeta+z");
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("⌘Z po „Odrzuć” przywraca odrzucone zmiany (znów czekają)",
    await wiersz(0).locator("td.liczba input").first().inputValue() !== seriePrzed
      && await s.locator("#zmiany-klienta").isVisible());
  await s.locator("#cofnij").click();
  await zapisano();
  await s.waitForTimeout(200);
  sprawdz("cofnięcie do wersji klienta — nic nie czeka, pasek znika sam",
    !(await s.locator("#zmiany-klienta").isVisible()) && (await zBazy()).zmianyDlaKlienta === null);

  sprawdz("po cofnięciu wszystkiego plan w bazie jest dokładnie taki jak przed",
    bezDat(await zBazy()) === planPrzedCofaniem);

  // Cofnięcie nie zabiera tego, co w międzyczasie wpisał klient.
  await listy().nth(pustyDoCofania).selectOption(opcjaDoDodania);
  await zapisano();
  // Tydzień, który klient już ocenił: zmienia ocenę, trener cofa swoje
  // ćwiczenie, a na koniec klient wraca do poprzedniej oceny — dalsze sekcje
  // liczą na stan cyklu sprzed tej próby.
  const bledyPrzedCofnieciem = bledyPrzegladarki.length;
  const tokenKlienta = (await api(`/api/plany/${PLAN}/link`, "POST")).token;
  const ocenione = (await zBazy()).zapisany.plan.sloty.flatMap((x: any) => Object.entries(x.tygodnie ?? {})
    .filter(([, t]: any) => t?.feedback).map(([tydz, t]: any) => ({ positionId: x.positionId, tydzien: Number(tydz), feedback: t.feedback })))[0];
  const inna = ocenione?.feedback === "OK" ? "za trudne" : "OK";
  if (ocenione) {
    await api(`/api/klient/${tokenKlienta}/odczucie`, "POST", { ...ocenione, feedback: inna });
  }
  await s.locator("#cofnij").click();
  await zapisano();
  const ocenaPo = (await zBazy()).zapisany.plan.sloty
    .find((x: any) => x.positionId === ocenione?.positionId)?.tygodnie?.[String(ocenione?.tydzien)]?.feedback;
  sprawdz("cofnięcie dodanego ćwiczenia zostawia ocenę, którą klient wpisał w międzyczasie",
    !!ocenione && !(await maDodane()) && ocenaPo === inna,
    `${ocenione?.feedback} → klient: ${inna} → po „Cofnij”: ${ocenaPo}`);
  if (ocenione) await api(`/api/klient/${tokenKlienta}/odczucie`, "POST", ocenione);
  // 409 to zamierzone: serwer odrzuca zapis z nieaktualnej kopii, konsola
  // przejmuje wpisy klienta i zapisuje jeszcze raz (jak w sekcji 10).
  const nowe409 = bledyPrzegladarki.slice(bledyPrzedCofnieciem);
  sprawdz("jedyny „błąd” po drodze to zamierzone 409 przy zapisie z nieaktualnej kopii",
    nowe409.every((b: string) => /409/.test(b)), nowe409.join(" | ") || "brak");
  bledyPrzegladarki.splice(bledyPrzedCofnieciem);
  }

  // ── 14. link dla klienta ──────────────────────────────────────────
  await s.click("#link-klienta");
  await s.waitForSelector("#modal:not(.ukryty)");
  const trescLinku = await s.locator("#modal-body").innerText();
  const link = trescLinku.match(/\/k\/\S+/)?.[0] ?? "";
  sprawdz("link dla klienta pokazuje adres", /^\/k\/[\w-]{16,}$/.test(link), link || "brak");

  // Sam `localhost` na telefonie klienta znaczy jego telefon — z takiego linku
  // nie da się skorzystać i nic tego nie tłumaczyło. Okno ma podać adres,
  // który da się wysłać: z numerami zamiast „localhost".
  const doWyslania = trescLinku
    .match(/http:\/\/\d+\.\d+\.\d+\.\d+:\d+\/k\/\S+/g)
    ?.find((a) => !a.startsWith("http://127.")) ?? "";
  sprawdz("okno podaje adres, który da się wysłać na telefon",
    doWyslania !== "", doWyslania || "tylko localhost");
  // Instrukcja dla klienta (18.10.2026) — sam link; przycisk „Kopiuj link +
  // instrukcję” zdjęty 19.10.2026.
  const instrukcja = await s.locator('#modal-body a[href$="/instrukcja"]').getAttribute("href");
  sprawdz("okno linku podaje instrukcję dla klienta, która się otwiera — bez „Kopiuj link + instrukcję”",
    Boolean(instrukcja) && (await fetch(instrukcja!)).ok
      && await s.locator("#modal-body button", { hasText: "Kopiuj link + instrukcję" }).count() === 0,
    instrukcja ?? "brak");
  // Plan po angielsku — pole nad linkiem (tłumaczenia sprawdzane przy własnym ćwiczeniu).
  sprawdz("okno linku: pole „Plan po angielsku” nad linkiem, niezaznaczone",
    await s.locator("#plan-po-angielsku").count() === 1 && !(await s.locator("#plan-po-angielsku").isChecked()));
  await s.click("#modal-zamknij");

  // ── 15. eksport arkusza ───────────────────────────────────────────
  // Od 18.10.2026 arkusz pobiera się do przeglądarki — dysk serwera był dla
  // trenera nieosiągalny („gdzie się eksportuje ten plan, bo go nie widzę?”).
  // Kontrola: pobranie rusza samo, ma nazwę klienta, a w środku jest arkusz.
  const [pobrany] = await Promise.all([
    s.waitForEvent("download", { timeout: 30000 }),
    s.click("#eksportuj"),
  ]);
  await s.waitForSelector("#modal:not(.ukryty)", { timeout: 30000 });
  const sciezka = join(tmpdir(), `przeglad-arkusz-${process.pid}.xlsx`);
  await pobrany.saveAs(sciezka);
  const nazwaPobrana = pobrany.suggestedFilename();
  sprawdz("eksport pobiera arkusz na urządzenie, z nazwą klienta",
    nazwaPobrana === `${KLIENT} 1.0.xlsx` && existsSync(sciezka),
    nazwaPobrana);
  sprawdz("okno po eksporcie mówi, gdzie szukać pliku, i daje pobrać drugi raz",
    /Pobrane/.test(await s.locator("#modal-body").innerText())
      && await s.locator("#modal-body a.przycisk-pobierz").isVisible());
  // Ćwiczenie z biblioteki dopisane do zakładki BAZA — formuły arkusza
  // szukają po nazwie kategorii, coeff i progresji.
  const wBazieArkusza = existsSync(sciezka) ? execFileSync("python3", ["-c",
    "import sys, openpyxl; ws = openpyxl.load_workbook(sys.argv[1])['BAZA']; "
    + "print(next((f'{r[0]}|{r[1]}|{r[7]}' for r in ws.iter_rows(min_row=3, values_only=True) if r[0] == 'Goblet Squat'), ''))",
    sciezka], { encoding: "utf-8" }).trim() : "";
  sprawdz("eksport dopisuje ćwiczenie z biblioteki do zakładki BAZA",
    wBazieArkusza.startsWith("Goblet Squat|Lower push|EX-"), wBazieArkusza || "brak wiersza");
  await s.click("#modal-zamknij");

  // ── 16. wysyłka planu ─────────────────────────────────────────────
  await s.selectOption("#status-wybor", "wysłany");
  await s.waitForTimeout(800);
  // Po wysłaniu konsola sama pokazuje link dla klienta — zamykamy, żeby nie
  // zasłaniał reszty ekranu.
  await s.locator("#modal-zamknij").click({ timeout: 3000 }).catch(() => {});
  sprawdz("plan da się wysłać", (await zBazy()).zapisany.status === "wysłany");

  // ═══ KARTOTEKA KLIENTA ═════════════════════════════════════════════
  const klienci = async () => await (await fetch(`${ADRES}/api/klienci`)).json();

  await s.click("#wroc");
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  sprawdz("z planu wraca się do kartoteki jego klienta",
    (await s.locator("#nazwa-klienta").innerText()).includes(KLIENT),
    await s.locator("#nazwa-klienta").innerText());

  // ── 14. nowy cykl ─────────────────────────────────────────────────
  // Drugi cykl powstaje jako kopia poprzedniego — po to, żeby nie układać
  // tego samego szkieletu od zera co sześć tygodni.
  await s.click("#nowy-cykl");
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  const drugi = await (await fetch(`${ADRES}/api/plany/przeglad-ekranu-2`)).json();
  sprawdz("nowy cykl kopiuje poprzedni",
    drugi.zapisany?.wersja === 2 && drugi.zapisany.status === "szkic"
    && drugi.zapisany.plan.sloty[0].cwiczenieId === "EX-0016",
    `wersja ${drugi.zapisany?.wersja} · ${drugi.zapisany?.status}`);
  // Ćwiczenie tylko do pierwszego planu (27.10.2026) — w nowym cyklu nie stoi
  // w żadnym wierszu, więc nie ma go ani na liście, ani w wyszukiwarce.
  const listyNowegoCyklu = await s.locator("#dni td.cwiczenie select").evaluateAll((lista: HTMLSelectElement[]) =>
    lista.flatMap((x) => [...x.options].map((o) => o.textContent ?? "")));
  await s.locator("#dni button.szukaj-cwiczenia").first().click();
  await s.waitForSelector(".wyszukiwarka", { timeout: 5000 });
  await s.locator(".wyszukiwarka-filtry select").first().selectOption("");
  await s.fill(".wyszukiwarka-pole", "Spacer farmera przegląd");
  await s.waitForTimeout(300);
  const wWyszukiwarce = await s.locator(".wyszukiwarka-nazwa", { hasText: "Spacer farmera przegląd" }).count();
  await s.keyboard.press("Escape");
  sprawdz("ćwiczenie tylko do poprzedniego planu: nie ma go na listach ani w wyszukiwarce nowego cyklu",
    listyNowegoCyklu.length > 0 && !listyNowegoCyklu.some((t) => t.includes("Spacer farmera przegląd")) && wWyszukiwarce === 0,
    `${listyNowegoCyklu.length} pozycji list, w wyszukiwarce ${wWyszukiwarce}`);
  await s.click("#wroc");
  await s.waitForSelector("#ekran-klient:not(.ukryty)");

  // ── 15. poprawienie nazwy ─────────────────────────────────────────
  // Literówka w nazwisku nie może rozdzielić historii, więc identyfikator
  // klienta zostaje ten sam — zmienia się tylko to, co widać.
  odpowiedzi.push(KLIENT_PO_ZMIANIE);
  await s.click("#zmien-nazwe");
  await s.waitForTimeout(600);
  const poZmianie = (await klienci()).find((k: any) => k.id === "przeglad-ekranu");
  sprawdz("zmiana nazwy nie rusza identyfikatora",
    poZmianie?.nazwa === KLIENT_PO_ZMIANIE && poZmianie.cykli === 2,
    `${poZmianie?.nazwa} · ${poZmianie?.cykli} cykle`);

  // ── 16. link dla klienta z kartoteki ──────────────────────────────
  await s.click("#link-klienta-karta");
  await s.waitForSelector("#modal:not(.ukryty)");
  const linkKarty = (await s.locator("#modal-body").innerText()).match(/\/k\/\S+/)?.[0] ?? "";
  sprawdz("link z kartoteki jest ten sam co z planu", linkKarty === link, linkKarty || "brak");
  await s.click("#modal-zamknij");

  // ═══ POWRÓT NA LISTĘ: ARKUSZ Z POWROTEM ═══════════════════════════
  await s.click("#wroc-do-klientow");
  await s.waitForSelector("#ekran-lista:not(.ukryty)");
  // Trener, 19.10.2026: „z konsoli trenera usuńmy opcję wczytaj z arkusza,
  // a w opcji nowy plan usuńmy to »np. Zofia K«”.
  sprawdz("na liście nie ma „Wczytaj plan z arkusza”, a nowy plan nie podsuwa przykładowego nazwiska",
    await s.locator("#form-import").count() === 0
      && !(await s.locator("#ekran-lista").innerText()).includes("Wczytaj plan z arkusza")
      && await s.locator('#form-nowy [name="klient"]').getAttribute("placeholder") === null);

  // ── 17. wyeksportowany arkusz wraca do aplikacji ──────────────────
  // Ten sam plik, który przed chwilą wyszedł z eksportu, ma wrócić z tymi
  // samymi ćwiczeniami — to sprawdza, że eksport mówi prawdę. Formularza
  // w konsoli już nie ma, więc plik idzie wprost do serwera.
  const wczytanie = await fetch(`${ADRES}/api/import?${new URLSearchParams({ klient: KLIENT_Z_ARKUSZA, wersja: "1" })}`, {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: readFileSync(sciezka),
  });
  sprawdz("serwer przyjmuje wyeksportowany arkusz", wczytanie.ok, String(wczytanie.status));
  const wczytany = await (await fetch(`${ADRES}/api/plany/import-przegladu-1`)).json();
  // Podmiana z kroku 8 dotyczy tygodni od T3 — samo ćwiczenie slotu zostaje
  // tym, które klient przerobił, i takie wychodzi do arkusza.
  sprawdz("arkusz wraca z tymi samymi ćwiczeniami",
    wczytany.zapisany?.plan.sloty.slice(0, 2).map((x: any) => x.cwiczenieId).join(",")
      === "EX-0016,EX-0010",
    wczytany.zapisany?.plan.sloty.slice(0, 2).map((x: any) => x.cwiczenieId).join(" → ") ?? "brak");
  sprawdz("ćwiczenie z biblioteki wraca z arkusza pod tym samym id",
    !!wczytany.zapisany?.plan.sloty.some((x: any) => x.cwiczenieId === goblet?.id), goblet?.id ?? "");
  // Arkusz był potrzebny tylko na tę jedną kontrolę.
  rmSync(sciezka, { force: true });

  // ── 18. scalenie dwóch kartotek ───────────────────────────────────
  // Dwie kartoteki tej samej osoby biorą się z literówki. Scalenie przenosi
  // cykle zamiast kazać wpisywać je od nowa.
  await s.reload({ waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja", { hasText: KLIENT_Z_ARKUSZA })
    .getByRole("button", { name: "Otwórz" }).click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  await s.click("#polacz-klienta");
  await s.waitForSelector("#modal:not(.ukryty)");
  await s.locator("#modal-body select").selectOption("przeglad-ekranu");
  await s.locator("#modal-body").getByRole("button", { name: "Połącz" }).click();
  await s.waitForTimeout(900);
  const poScaleniu = await klienci();
  sprawdz("scalenie przenosi cykle i zamyka drugą kartotekę",
    poScaleniu.length === 1 && poScaleniu[0].cykli === 3,
    poScaleniu.map((k: any) => `${k.nazwa}: ${k.cykli}`).join(" · "));

  // ── 19. usunięcie kartoteki ───────────────────────────────────────
  await s.click("#wroc-do-klientow");
  await s.waitForSelector("#ekran-lista:not(.ukryty)");
  await s.fill('#form-nowy [name="klient"]', KLIENT_DO_USUNIECIA);
  await s.fill('#form-nowy [name="wersja"]', "1");
  await s.click("#form-nowy button[type=submit]");
  await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
  await s.click("#wroc");
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  await s.click("#usun-klienta");
  await s.waitForSelector("#ekran-lista:not(.ukryty)", { timeout: 10000 });
  const poUsunieciu = await klienci();
  sprawdz("usunięcie kartoteki zabiera ją z listy",
    poUsunieciu.length === 1 && poUsunieciu[0].id === "przeglad-ekranu",
    poUsunieciu.map((k: any) => k.nazwa).join(" · "));

  // ── 19b. przeciwwskazania oddechowe ───────────────────────────────
  //
  // „Któreś z przeciwwskazań" to twarde zatrzymanie modułu: po zaznaczeniu
  // drabina oddechowa przestaje być zadaniem, a staje się poleceniem ustalenia
  // ćwiczenia indywidualnie. Przez pierwsze wersje pole stało samo, bez listy —
  // trener musiał z pamięci wiedzieć, co się liczy. Lista ma iść z silnika,
  // bo przepisana do szablonu strony rozjechałaby się z tą, według której
  // moduł faktycznie się zatrzymuje.
  //
  // Sekcja pracuje na **własnym kliencie**. Pierwsza wersja otwierała klienta
  // z wcześniejszych kroków i sprawdzała plan po stałym identyfikatorze —
  // a po scaleniu kartotek ten klient ma trzy cykle i na ekranie stał inny
  // plan niż ten, o który pytałem przez API. Kontrola odpowiadała wtedy
  // na pytanie o cudzy rekord.
  const KLIENT_ODDECHU = "Oddech Test";
  const PLAN_ODDECHU = "oddech-test-1";
  await api("/api/plany", "POST", { klient: KLIENT_ODDECHU, wersja: 1 });

  await s.click("#wroc-do-klientow").catch(() => {});
  await s.waitForSelector("#ekran-lista:not(.ukryty)");
  await s.reload({ waitUntil: "networkidle" });
  await s.locator("#lista-klientow .pozycja", { hasText: KLIENT_ODDECHU })
    .getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)");
  await s.waitForTimeout(400);

  const ileWSilniku = (await api(`/api/plany/${PLAN_ODDECHU}`))
    .moduly.oddech.przeciwwskazaniaLista.length;
  const pozycje = await s.locator("#oddech-lista li").count();
  sprawdz("lista przeciwwskazań jest w konsoli, nie tylko w kodzie",
    pozycje === ileWSilniku && pozycje > 0, `${pozycje} z ${ileWSilniku}`);

  // `innerText` czyta to, co widać — a zwinięte `<details>` nie pokazuje nic.
  // Rozwinięcie jest częścią sprawdzenia: lista ma być do wywołania jednym
  // kliknięciem, a nie schowana na zawsze.
  await s.locator(".przeciwwskazania summary").click();
  const tresc = (await s.locator("#oddech-lista").innerText()).toLocaleLowerCase("pl");
  sprawdz("wymienia to, czego trener nie zgadnie z głowy",
    tresc.includes("padaczka") && tresc.includes("ciąża"),
    tresc.split("\n").slice(0, 2).join(" · "));

  // Zaznaczenie ma zatrzymać moduł, a nie tylko podkolorować pole.
  await s.fill("#oddech-twot", "28");
  await s.locator("#oddech-twot").blur();
  await s.waitForTimeout(700);
  sprawdz("wpisany wynik testu zapisuje się",
    (await api(`/api/plany/${PLAN_ODDECHU}`)).moduly.oddech.wejscie.twot === 28,
    String((await api(`/api/plany/${PLAN_ODDECHU}`)).moduly.oddech.wejscie.twot));

  await s.check("#oddech-przeciwwskazania");
  await s.waitForTimeout(900);
  const wynik = (await s.locator("#oddech-wynik").innerText()).toLocaleLowerCase("pl");
  sprawdz("zaznaczone przeciwwskazanie zatrzymuje drabinę oddechową",
    wynik.includes("indywidualnie") || wynik.includes("nie realizuj"),
    wynik.replace(/\s+/g, " ").slice(0, 60));

  // ── 19c. wysłanie planu, który nie jest gotowy ────────────────────
  //
  // Kontrola planu **nie blokuje** wysyłki — to jest decyzja trenera i tak ma
  // zostać. Ale musi paść wprost, bo klient zobaczy plan dokładnie takim,
  // jaki jest: bez serii maksymalnej nie ma z czego policzyć ciężaru i na
  // telefonie stanie „— brak 1RM" zamiast liczby.
  //
  // Ostrzeżenie żyło dotąd wyłącznie w przeglądarce i nie sprawdzało go nic.
  // Gdyby cicho przestało działać, trener wysyłałby niedokończone plany,
  // nie wiedząc o tym.
  const KLIENT_NIEGOTOWY = "Niegotowy Plan";
  const PLAN_NIEGOTOWY = "niegotowy-plan-1";
  {
    const { zapisany } = await api("/api/plany", "POST",
      { klient: KLIENT_NIEGOTOWY, wersja: 1 });
    const plan = zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0010";
    plan.serieMaksymalne = [];   // trener zapomniał serii maksymalnej
    await api(`/api/plany/${PLAN_NIEGOTOWY}`, "PUT",
      { plan, dataStartu: null, status: "szkic" });
  }

  // Poprzednia sekcja zostawiła nas na ekranie planu — wracamy przeładowaniem.
  await s.reload({ waitUntil: "networkidle" });
  await s.waitForSelector("#ekran-lista:not(.ukryty)");
  await s.locator("#lista-klientow .pozycja", { hasText: KLIENT_NIEGOTOWY })
    .getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-klient:not(.ukryty)");
  await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
  await s.waitForSelector("#ekran-plan:not(.ukryty)");
  await s.waitForTimeout(400);

  const pytanDo = pytania.length;
  odrzucaj = true;
  await s.selectOption("#status-wybor", "wysłany");
  await s.waitForTimeout(700);
  odrzucaj = false;

  const ostrzezenie = pytania.slice(pytanDo).join(" ");
  sprawdz("przed wysłaniem niedokończonego planu pada pytanie",
    ostrzezenie.toLocaleLowerCase("pl").includes("serii maksymalnej"),
    ostrzezenie.replace(/\s+/g, " ").slice(0, 70) || "nie zapytało wcale");

  // Połowa wartości ostrzeżenia to możliwość powiedzenia „nie".
  sprawdz("odmowa naprawdę zatrzymuje wysyłkę",
    (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.status === "szkic",
    (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.status);

  await s.selectOption("#status-wybor", "wysłany");
  await s.waitForTimeout(800);
  sprawdz("zgoda wysyła — kontrola ostrzega, nie zabrania",
    (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.status === "wysłany",
    (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.status);

  // ── 19b. laptop wygląda tak samo jak iPad ─────────────────────────
  //
  // Przyciski przy ćwiczeniu pokazywały się na laptopie dopiero po najechaniu,
  // a na iPadzie były zawsze — to samo miejsce na dwóch urządzeniach wyglądało
  // inaczej. Myszka odsunięta od tabeli: przyciski mają być i tak widoczne.
  await s.mouse.move(5, 5);
  const kryciePrzyciskow = await s.evaluate(() => {
    const e = document.querySelector("table.sloty .strzalki");
    return e ? Number(getComputedStyle(e).opacity) : null;
  });
  sprawdz("na laptopie przyciski przy ćwiczeniu widać bez najeżdżania",
    kryciePrzyciskow === 1, `opacity ${kryciePrzyciskow}`);
  sprawdz("na laptopie legenda znaków w tabeli jest widoczna",
    (await s.locator("#dni .legenda").innerText().catch(() => "")).includes("TOP SET"));

  // ── 19c. deload i tydzień maksów po cyklu ─────────────────────────
  //
  // Decyzje trenera z 25.09.2026: deload „jak T6, RPE o 1 niżej, bez TOP
  // SETU", maksy 1 × 1 @ RPE 10 wszystkie jednego dnia, najpierw deload.
  // Plan na ekranie ma w T1 przysiad — bój z listy do maksowania.
  const planZBazy = async () => (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan;
  const taby = async () => (await s.locator("#taby-tygodni button").allInnerTexts()).join(" ");
  // Wysłanie planu otwiera okno z linkiem dla klienta — zamykamy je.
  await s.locator("#modal-zamknij").click({ timeout: 3000 }).catch(() => {});
  await s.click("#przelacz-deload");
  await s.waitForTimeout(1200);
  sprawdz("„+ deload” dokłada zakładkę T7 i od razu ją pokazuje",
    (await taby()).includes("T7 deload")
    && (await s.locator("#taby-tygodni button.aktywny").innerText()) === "T7 deload"
    && (await planZBazy()).deload === true,
    await taby());
  sprawdz("w deloadzie stoi, skąd biorą się liczby",
    (await s.locator("#dni .opis-po-cyklu").innerText().catch(() => "")).includes("RPE o 1 niżej"));
  const przyciskiDeloadu = await s.locator("table.sloty .strzalki button").allInnerTexts();
  sprawdz("w deloadzie nie ma », T, R, ↗ ani ± — kopiowałyby deload na tygodnie pracy",
    przyciskiDeloadu.length > 0 && przyciskiDeloadu.every((t) => !["»", "T", "R", "↗", "±"].includes(t)),
    przyciskiDeloadu.join(" "));

  await s.click("#przelacz-maksy");
  await s.waitForTimeout(1200);
  const wierszeMaksow = s.locator("table.sloty.maksy tbody tr");
  sprawdz("„+ maksy” dokłada T8 z przysiadem zaznaczonym domyślnie",
    (await taby()).includes("T8 maksy")
    && (await wierszeMaksow.filter({ hasText: "Barbell back squat" })
      .locator("input[type=checkbox]").isChecked()),
    `${await taby()} · ${(await wierszeMaksow.allInnerTexts()).join(" | ")}`);
  await wierszeMaksow.filter({ hasText: "Barbell back squat" }).locator("input[type=checkbox]").uncheck();
  await s.waitForTimeout(1200);
  sprawdz("odznaczenie zapisuje wybór, a pusty tydzień maksów dostaje ostrzeżenie",
    JSON.stringify((await planZBazy()).cwiczeniaMaksow) === "[]"
    && (await s.locator("#uwagi").innerText()).includes("Tydzień maksów nie ma ćwiczeń"),
    JSON.stringify((await planZBazy()).cwiczeniaMaksow));
  await wierszeMaksow.filter({ hasText: "Barbell back squat" }).locator("input[type=checkbox]").check();
  await s.waitForTimeout(1200);
  sprawdz("ponowne zaznaczenie wraca do przysiadu",
    JSON.stringify((await planZBazy()).cwiczeniaMaksow) === JSON.stringify(["EX-0010"]));
  const obciazenie = await s.locator("#obciazenie").innerText();
  sprawdz("obciążenie pokazuje tygodnie po cyklu bez oceny normą",
    obciazenie.includes("T7 deload") && obciazenie.includes("T8 maksy"),
    obciazenie.replace(/\n/g, " ").slice(-80));
  // Wykres stresu w cyklu (30.10.2026): słupek na tydzień, zmiana w %, pas
  // normy przy całości; przełącznik pokazuje jeden wzorzec ruchu.
  const wykres = s.locator("#obciazenie .wykres-stresu");
  const slupki = await wykres.locator("svg g.tydzien").count();
  const zmiany = await wykres.locator("svg text.zmiana").allTextContents();
  const podpisCalosci = await wykres.locator("svg").getAttribute("aria-label") ?? "";
  const zNorma = await wykres.locator("svg rect.norma").count();
  sprawdz("wykres stresu: 8 słupków (T1–T6, deload, maksy), zmiana w %, pas normy, zdanie T1 → T6",
    slupki === 8 && zmiany.slice(1).every((z) => /^[+-]?\d+%$/.test(z)) && zNorma === 1
      && /T1 → T6: [+-]?\d+%/.test(await wykres.locator(".wykres-podsumowanie").innerText()),
    `${slupki} słupków · ${zmiany.join(" ")}`);
  await wykres.locator(".wykres-wzorce button", { hasText: "przysiad" }).click();
  const poWzorcu = s.locator("#obciazenie .wykres-stresu");
  sprawdz("przełącznik „przysiad”: inny wykres, bez pasa normy, przycisk wciśnięty",
    (await poWzorcu.locator("svg").getAttribute("aria-label") ?? "") !== podpisCalosci
      && await poWzorcu.locator("svg rect.norma").count() === 0
      && await poWzorcu.locator('.wykres-wzorce button[aria-pressed="true"]').textContent() === "przysiad");
  await poWzorcu.locator(".wykres-wzorce button", { hasText: "całość" }).click();

  await s.click("#przelacz-deload");
  await s.waitForTimeout(1200);
  sprawdz("bez deloadu maksy są tygodniem siódmym",
    (await taby()).includes("T7 maksy") && !(await taby()).includes("deload"),
    await taby());

  // Pod datą startu stoi koniec cyklu — liczony z liczby tygodni, bo z maksami
  // cykl ma siedem tygodni. Poniedziałek 28.09 + 7 tygodni = niedziela 15.11.
  await s.locator("#data-startu").fill("2026-09-28");
  await s.locator("#data-startu").dispatchEvent("change");
  await s.waitForTimeout(900);
  // Trzecia część planu: hipertrofia (25.09.2026). Bój główny 4 × 12 bez
  // TOP SETU — przełącznik na ekranie ma to naprawdę zmienić w planie.
  await s.selectOption("#czesc-planu", "hipertrofia");
  await s.waitForTimeout(1200);
  const poHipertrofii = await api(`/api/plany/${PLAN_NIEGOTOWY}`);
  const bojT1 = poHipertrofii.wynik.tygodnie[0].sloty[0];
  sprawdz("„hipertrofia” w części planu daje bój 4 × 12 na RPE 8",
    poHipertrofii.zapisany.plan.czescPlanu === "hipertrofia"
    && bojT1.serie === 4 && bojT1.powtorzenia === 12 && bojT1.rpe === 8,
    `${poHipertrofii.zapisany.plan.czescPlanu} · ${bojT1.serie}×${bojT1.powtorzenia} @${bojT1.rpe}`);
  // Bój siłowy w hipertrofii (27.09.2026): „S" przy boju — progresja i TOP SET
  // jak w części siłowej, akcesoria dalej hipertroficzne.
  // Przyciski przy ćwiczeniu są w tygodniach pracy — wcześniejsza kontrola
  // zostawiła na ekranie deload.
  await s.locator("#taby-tygodni button", { hasText: /^T1$/ }).click();
  const przyciskS = s.locator("table.sloty").first().locator("tbody tr").first()
    .locator("td.lp button", { hasText: /^S$/ });
  await przyciskS.click();
  await s.waitForTimeout(1200);
  const poS = await api(`/api/plany/${PLAN_NIEGOTOWY}`);
  const topD1 = poS.zapisany.plan.topSety.find((t: any) => t.dzien === 1);
  const bojS = poS.wynik.tygodnie[0].sloty[0];
  const topT2 = poS.wynik.tygodnie[1].topSety.find((t: any) => t.dzien === 1);
  sprawdz("„S” w hipertrofii: bój jak w objętości (6 × 6 @6,5) i TOP SET od T2 na RPE 6",
    poS.zapisany.plan.sloty[0].bojSilowy === true
    && bojS.serie === 6 && bojS.powtorzenia === 6 && bojS.rpe === 6.5
    && topD1?.wlaczony && topD1.slotPositionId === poS.zapisany.plan.sloty[0].positionId
    && topT2?.rpe === 6,
    `${bojS.serie}×${bojS.powtorzenia} @${bojS.rpe} · TOP SET T2 RPE ${topT2?.rpe}`);
  await przyciskS.click();
  await s.waitForTimeout(1200);
  const bezS = await api(`/api/plany/${PLAN_NIEGOTOWY}`);
  sprawdz("drugie „S” wraca do hipertrofii i zdejmuje TOP SET",
    !bezS.zapisany.plan.sloty[0].bojSilowy
    && bezS.wynik.tygodnie[0].sloty[0].powtorzenia === 12
    && !bezS.zapisany.plan.topSety.find((t: any) => t.dzien === 1)?.wlaczony);

  // Hipertrofia cz. 2 (27.09.2026): kontynuacja tego samego szablonu,
  // bój 4 × 10 na RPE 8.
  await s.selectOption("#czesc-planu", "hipertrofia 2");
  await s.waitForTimeout(1200);
  const poHipertrofii2 = await api(`/api/plany/${PLAN_NIEGOTOWY}`);
  const boj2 = poHipertrofii2.wynik.tygodnie[0].sloty[0];
  sprawdz("„hipertrofia (cz.2)” daje bój 4 × 10 na RPE 8",
    poHipertrofii2.zapisany.plan.czescPlanu === "hipertrofia 2"
    && boj2.serie === 4 && boj2.powtorzenia === 10 && boj2.rpe === 8,
    `${poHipertrofii2.zapisany.plan.czescPlanu} · ${boj2.serie}×${boj2.powtorzenia} @${boj2.rpe}`);
  await s.selectOption("#czesc-planu", "objętość");
  await s.waitForTimeout(900);

  sprawdz("pod datą startu stoi koniec cyklu z tygodniami po cyklu",
    (await s.locator("#koniec-cyklu").innerText()) === "koniec: nd 15.11 · 7 tyg. · T4 od pn 19.10",
    await s.locator("#koniec-cyklu").innerText());

  // Szablon z Base44: nazwy i rodziny jak na ekranie Base44, sam układ bez
  // ćwiczeń (26.09.2026 — „nazwy się nie zgadzają", „nie wiem, skąd akurat
  // takie ćwiczenia"). Plan ma już przysiad, więc konsola pyta — i to
  // pytanie przyjmujemy.
  const grupySzablonow = await s.locator("#szablon-planu optgroup").evaluateAll((gs: any[]) =>
    gs.map((g) => g.label));
  const opcjeSzablonow = await s.locator("#szablon-planu option").allTextContents();
  // Kontynuacji „(cz. 2)” na liście nie ma (27.09.2026) — ustawia je
  // przełącznik „Część planu”.
  sprawdz("lista szablonów w rodzinach z Base44, bez „z ćwiczeniami” i bez kontynuacji",
    JSON.stringify(grupySzablonow) === JSON.stringify(["Klasyczny", "Rozbudowany", "Hipertroficzny"])
    && opcjeSzablonow.includes("Klasyczny – 3 dni") && opcjeSzablonow.includes("Rozbudowany – 3 dni")
    && !opcjeSzablonow.some((o) => o.includes("ćwiczeniami") || o.startsWith("FBW") || o.includes("cz. 2")),
    `${grupySzablonow.join(" | ")} · ${opcjeSzablonow.slice(1, 4).join(" | ")}`);
  const pytanPrzedSzablonem = pytania.length;
  await s.selectOption("#szablon-planu", "fbw_3dni_6w");
  await s.waitForTimeout(1200);
  const poSzablonie = await api(`/api/plany/${PLAN_NIEGOTOWY}`);
  const dzien1 = poSzablonie.zapisany.plan.sloty.filter((x: any) => x.dzien === 1);
  sprawdz("szablon „Klasyczny – 3 dni” rozpisuje układ bez ćwiczeń i pyta, zanim nadpisze dobór",
    pytania.length === pytanPrzedSzablonem + 1
    && poSzablonie.zapisany.plan.sloty.every((x: any) => !x.cwiczenieId)
    && dzien1.slice(0, 7).every((x: any) => x.kategoriaSzkieletu)
    && dzien1[4].kategoriaSzkieletu === "Tricep" && dzien1[5].kategoriaSzkieletu === "Core"
    && (await s.locator("#szablon-info").innerText()) ===
      "wstawiono „Klasyczny – 3 dni\" · część: objętość (cz.1) · 21 pozycji czeka na ćwiczenie",
    `${await s.locator("#szablon-info").innerText()}`);
  // Cały szkielet dnia na ekranie: siedem pozycji z kategorią i jeden zapas.
  // Dotąd przy pustym dniu tabela pokazywała samo A1.
  const tabelaD1 = s.locator("table.sloty").first();
  const kategorieD1 = await tabelaD1.locator("td.szkielet select").evaluateAll((ss: any[]) =>
    ss.map((x) => x.value));
  sprawdz("tabela pokazuje cały układ dnia I z kategoriami, choć ćwiczeń jeszcze nie ma",
    await tabelaD1.locator("tbody tr").count() === 8
    && JSON.stringify(kategorieD1.slice(0, 7)) === JSON.stringify(["Upper push horizontal", "Lower push",
      "Lower pull", "Upper pull horizontal", "Tricep", "Core", "Upper push vertical"]),
    `${await tabelaD1.locator("tbody tr").count()} wierszy · ${kategorieD1.join(", ")}`);
  // Trener wybiera ćwiczenie w pozycji z szablonu — lista jest przefiltrowana
  // kategorią pozycji.
  await tabelaD1.locator("td.cwiczenie select").first().selectOption("EX-0011");
  await s.waitForTimeout(1000);
  sprawdz("ćwiczenie wybrane w pozycji z szablonu trafia do planu",
    (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.sloty[0].cwiczenieId === "EX-0011");

  // Dobór ćwiczeń jednym kliknięciem (02.10.2026): reszta pozycji z kategorią
  // dostaje ćwiczenia z tej kategorii, wybór trenera w A1 zostaje.
  await s.locator("#dobierz-puste").click();
  await s.waitForTimeout(1500);
  const poDoborze = (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.sloty
    .filter((x: any) => x.kategoriaSzkieletu);
  const cwiczeniaBazy = await api("/api/cwiczenia");
  const zKategoriiBazy = (id: string, kat: string) => cwiczeniaBazy.find((c: any) => c.id === id)?.kategoria === kat;
  sprawdz("„do pustych” wypełnia 20 pozycji z ich kategorii, A1 trenera zostaje",
    poDoborze[0].cwiczenieId === "EX-0011"
      && poDoborze.every((x: any) => x.cwiczenieId && zKategoriiBazy(x.cwiczenieId, x.kategoriaSzkieletu))
      && (await s.locator("#dobor-info").innerText()).startsWith("wstawiono 20 ćwiczeń")
      && await tabelaD1.locator("td.cwiczenie select").nth(1).inputValue() !== "",
    await s.locator("#dobor-info").innerText());
  const pytanPrzedOdNowa = pytania.length;
  await s.locator("#dobierz-od-nowa").click();
  await s.waitForTimeout(1500);
  sprawdz("„wszystko od nowa” najpierw pyta",
    pytania.length === pytanPrzedOdNowa + 1, `pytań: ${pytania.length - pytanPrzedOdNowa}`);

  // Pauzowane wyciskanie (02.10.2026): własna progresja z periodyzacji trenera
  // na każdej pozycji — także na A1 — a „G” robi z niego zwykły bój i z powrotem.
  await tabelaD1.locator("td.cwiczenie select").first().selectOption("EX-0022");
  await s.waitForTimeout(1500);
  const wierszA1 = tabelaD1.locator("tbody tr").first();
  const a1T1 = async () => (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).wynik.tygodnie[0].sloty[0];
  const pauzaT1 = await a1T1();
  sprawdz("pauzowane wyciskanie na A1: znacznik „P” i 5 × 3 @ 7,5 z Bloku I",
    await wierszA1.locator(".znacznik-pauza").count() === 1
      && pauzaT1.serie === 5 && pauzaT1.powtorzenia === 3 && pauzaT1.rpe === 7.5,
    `${pauzaT1.cwiczenie?.nazwa} · ${pauzaT1.serie}×${pauzaT1.powtorzenia} @${pauzaT1.rpe}`);
  await wierszA1.getByRole("button", { name: "G", exact: true }).click();
  await s.waitForTimeout(1500);
  const jakBoj = await a1T1();
  sprawdz("„G” przy pauzowanym robi zwykły bój (6 × 6), znacznik „P” znika",
    jakBoj.serie === 6 && jakBoj.powtorzenia === 6
      && await wierszA1.locator(".znacznik-pauza").count() === 0
      && (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.sloty[0].bojGlowny === true,
    `${jakBoj.serie}×${jakBoj.powtorzenia} @${jakBoj.rpe}`);
  await wierszA1.getByRole("button", { name: "G", exact: true }).click();
  await s.waitForTimeout(1500);
  sprawdz("drugie „G” wraca do progresji pauzowanej",
    (await a1T1()).serie === 5
      && (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.sloty[0].bojGlowny === undefined);

  // Dwubój (16.10.2026): Clean na A1 — znacznik „D”, w kolumnie RPE procent
  // 1RM (z tabeli: T1 70 %), wpisany procent idzie do planu, „G” robi bój.
  // Pozycja ma kategorię z szablonu (wyciskanie) — na chwilę pełna baza.
  const kategoriaA1 = await wierszA1.locator("td.szkielet select").inputValue();
  await wierszA1.locator("td.szkielet select").selectOption("");
  await s.waitForTimeout(800);
  await tabelaD1.locator("td.cwiczenie select").first().selectOption("EX-0046");
  await s.waitForTimeout(1500);
  const dwubojT1 = await a1T1();
  const poleProcentu = wierszA1.locator("td.rpe.procent input");
  sprawdz("Clean na A1: znacznik „D”, 6 × 3 i w kolumnie RPE procent 1RM (70 %)",
    await wierszA1.locator(".znacznik-dwuboj").count() === 1
      && dwubojT1.serie === 6 && dwubojT1.powtorzenia === 3 && dwubojT1.procent1RM === 70
      && await poleProcentu.getAttribute("placeholder") === "70"
      && (await wierszA1.locator("td.rpe.procent").innerText()).includes("%"),
    `${dwubojT1.cwiczenie?.nazwa} · ${dwubojT1.serie}×${dwubojT1.powtorzenia} · ${dwubojT1.procent1RM} %`);
  await poleProcentu.fill("65");
  await poleProcentu.dispatchEvent("change");
  await s.waitForTimeout(1500);
  const poWpisie = (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.sloty[0].tygodnie?.[1];
  sprawdz("wpisany procent idzie do planu, a nie do RPE",
    poWpisie?.procent === 65 && poWpisie?.rpe === undefined && (await a1T1()).procent1RM === 65,
    JSON.stringify(poWpisie));
  await wierszA1.getByRole("button", { name: "G", exact: true }).click();
  await s.waitForTimeout(1500);
  const dwubojJakBoj = await a1T1();
  sprawdz("„G” przy dwuboju: zwykły bój (6 × 6 na RPE), bez „D” i bez wpisanego procentu",
    dwubojJakBoj.serie === 6 && dwubojJakBoj.powtorzenia === 6 && !dwubojJakBoj.dwuboj
      && await wierszA1.locator(".znacznik-dwuboj").count() === 0
      && (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.sloty[0].tygodnie?.[1]?.procent === undefined,
    `${dwubojJakBoj.serie}×${dwubojJakBoj.powtorzenia} @${dwubojJakBoj.rpe}`);
  await wierszA1.getByRole("button", { name: "G", exact: true }).click();
  await s.waitForTimeout(1500);
  sprawdz("drugie „G” wraca do progresji dwuboju",
    (await a1T1()).dwuboj === true && await wierszA1.locator(".znacznik-dwuboj").count() === 1);
  await tabelaD1.locator("td.cwiczenie select").first().selectOption("EX-0022");
  await s.waitForTimeout(1500);
  await wierszA1.locator("td.szkielet select").selectOption(kategoriaA1);
  await s.waitForTimeout(800);

  // Rozgrzewka dnia (25.09.2026): pusta to sam przycisk, wpisana idzie do planu.
  await s.locator("#dni .dzien").first().getByRole("button", { name: "+ rozgrzewka" }).click();
  const edytor = s.locator("#dni .dzien").first().locator(".rozgrzewka-trenera");
  await edytor.locator("textarea").fill("5 min rower\n2 × 10 dead bug");
  await edytor.locator("textarea").dispatchEvent("change");
  await edytor.locator('input[type="url"]').fill("https://youtu.be/abc");
  await edytor.locator('input[type="url"]').dispatchEvent("change");
  await s.waitForTimeout(1000);
  const rozgrzewki = (await api(`/api/plany/${PLAN_NIEGOTOWY}`)).zapisany.plan.rozgrzewki;
  sprawdz("rozgrzewka dnia I zapisuje się z tekstem i filmem",
    JSON.stringify(rozgrzewki) === JSON.stringify([{ dzien: 1, tekst: "5 min rower\n2 × 10 dead bug",
      film: "https://youtu.be/abc" }]),
    JSON.stringify(rozgrzewki));

  // ── 19c. „Resetuj plan” (10.10.2026) ──────────────────────────────
  // „Przycisk, który resetuje plan, żeby ktoś mógł zacząć go od początku —
  // z pytaniem o potwierdzenie, żeby nie zrobić tego przypadkiem.” Osobny
  // plan z treningiem klienta: okno mówi, co zniknie; „Anuluj” nic nie rusza;
  // „Resetuj” czyści wpisy klienta i zostawia plan trenera.
  {
    await api("/api/plany", "POST", { klient: "Reset Ekran", wersja: 1 });
    const idResetu = (await api("/api/plany")).find((p: any) => p.klient === "Reset Ekran").id;
    const o = await api(`/api/plany/${idResetu}`);
    o.zapisany.plan.sloty[0].cwiczenieId = "EX-0011";
    o.zapisany.plan.sloty[1].cwiczenieId = "EX-0016";
    o.zapisany.plan.serieMaksymalne = [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 }];
    await api(`/api/plany/${idResetu}`, "PUT",
      { plan: o.zapisany.plan, dataStartu: "2026-09-01", status: "wysłany", zmieniony: o.zapisany.zmieniony });
    const tokenResetu = (await api(`/api/plany/${idResetu}/link`, "POST")).token;
    await api(`/api/klient/${tokenResetu}/odczucie`, "POST",
      { positionId: "D1-S01", tydzien: 1, feedback: "OK", ciezarWykonany: 70, powtorzeniaWykonane: 5 });
    await api(`/api/klient/${tokenResetu}/dzien`, "POST", { tydzien: 1, dzien: 1 });
    const stanResetu = async () => await api(`/api/plany/${idResetu}`);

    await s.goto(`${ADRES}/?plan=${PLAN}`, { waitUntil: "networkidle" });
    await s.waitForSelector("#lista-klientow .pozycja", { timeout: 10000 });
    await s.locator("#lista-klientow .pozycja", { hasText: "Reset Ekran" }).getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-klient:not(.ukryty)");
    await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)");
    await s.waitForTimeout(400);

    const przedResetem = (await stanResetu()).zapisany;
    const nWykonan = przedResetem.wykonania.length;
    await s.locator("#resetuj-plan").click();
    await s.waitForSelector("#modal:not(.ukryty)");
    const oknoResetu = await s.locator("#modal-body").innerText();
    const fokusNaAnuluj = await s.evaluate(() => document.activeElement?.textContent === "Anuluj");
    sprawdz("„↺ Resetuj plan” pyta o potwierdzenie i mówi, co zniknie, a co zostaje (Enter = Anuluj)",
      /1 ukończony trening/.test(oknoResetu) && new RegExp(`${nWykonan} zapisan`).test(oknoResetu)
        && /\d+ ocen[ay]? klienta/.test(oknoResetu)
        && /Zostaje cały plan/.test(oknoResetu) && /nie da się cofnąć/.test(oknoResetu) && fokusNaAnuluj,
      oknoResetu.replace(/\n+/g, " | ").slice(0, 160));
    await s.locator("#modal-body").getByRole("button", { name: "Anuluj" }).click();
    const poAnuluj = await stanResetu();
    sprawdz("„Anuluj” niczego nie rusza",
      nWykonan > 0 && poAnuluj.zapisany.wykonania.length === nWykonan && poAnuluj.zapisany.ukonczoneDni.length === 1,
      `${poAnuluj.zapisany.wykonania.length} z ${nWykonan} wykonań`);

    await s.locator("#resetuj-plan").click();
    await s.waitForSelector("#modal:not(.ukryty)");
    await s.locator("#modal-body").getByRole("button", { name: /Resetuj plan/ }).click();
    await s.waitForSelector("#modal.ukryty", { state: "attached", timeout: 8000 }).catch(() => null);
    await s.waitForTimeout(300);
    const poResecie = await stanResetu();
    const klientPo = await api(`/api/klient/${tokenResetu}`);
    sprawdz("po resecie: klient zaczyna od początku, plan trenera zostaje, start od dziś",
      poResecie.zapisany.wykonania.length === 0 && poResecie.zapisany.ukonczoneDni.length === 0
        && !poResecie.zapisany.plan.sloty[0].tygodnie?.["1"]?.feedback
        && poResecie.zapisany.plan.sloty[0].cwiczenieId === "EX-0011" && poResecie.zapisany.plan.serieMaksymalne.length === 1
        && poResecie.zapisany.dataStartu !== "2026-09-01"
        && klientPo.tygodnie[0].dni[0].cwiczenia[0].feedback === null
        && /zresetowany/.test(await s.locator("#zapis").innerText()),
      `${poResecie.zapisany.wykonania.length} wykonań, start ${poResecie.zapisany.dataStartu}`);
  }

  // ── 19b″. które tygodnie i dni są już zrobione (26.12.2026) ───────
  // Trener: „żeby w konsoli trenera było też widoczne, które tygodnie / dni
  // danego planu zostały już zrobione”.
  {
    await api("/api/plany", "POST", { klient: "Postęp Ekran", wersja: 1 });
    const id = (await api("/api/plany")).find((p: any) => p.klient === "Postęp Ekran").id;
    const o = await api(`/api/plany/${id}`);
    for (const dzien of [1, 2]) o.zapisany.plan.sloty.find((x: any) => x.dzien === dzien).cwiczenieId = "EX-0011";
    o.zapisany.plan.serieMaksymalne = [{ cwiczenieId: "EX-0011", ciezar: 100, powtorzenia: 1 }];
    await api(`/api/plany/${id}`, "PUT", { plan: o.zapisany.plan, dataStartu: null, status: "wysłany", zmieniony: o.zapisany.zmieniony });
    const token = (await api(`/api/plany/${id}/link`, "POST")).token;
    const otworz = async () => {
      await s.goto(ADRES, { waitUntil: "networkidle" });
      await s.locator("#lista-klientow .pozycja", { hasText: "Postęp Ekran" }).getByRole("button", { name: "Otwórz" }).first().click();
      await s.waitForSelector("#ekran-klient:not(.ukryty)");
      await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
      await s.waitForSelector("#ekran-plan:not(.ukryty)");
      await s.waitForSelector("#dni .dzien");
    };
    const tab = (t: number) => s.locator("#taby-tygodni button").nth(t - 1);
    const kropki = async (t: number) => (await tab(t).locator(".kropka-dnia").evaluateAll((l: any[]) => l.map((k) =>
      (k.classList.contains("zrobiona") ? "✓" : k.classList.contains("zaczeta") ? "~" : "-")).join("")));
    await otworz();
    sprawdz("zanim klient ruszy: przy tygodniach i dniach żadnych oznaczeń",
      await s.locator("#taby-tygodni .kropka-dnia").count() === 0 && await s.locator("#dni .stan-dnia").count() === 0);
    for (const dzien of [1, 2]) await api(`/api/klient/${token}/dzien`, "POST", { tydzien: 1, dzien });
    await api(`/api/klient/${token}/odczucie`, "POST",
      { positionId: "D2-S01", tydzien: 2, feedback: "OK", ciezarWykonany: 70, powtorzeniaWykonane: 5 });
    await otworz();
    sprawdz("przy tygodniach kropka na każdy dzień: T1 cały zrobiony (zielona ramka), T2 zaczęty dzień II, T3 pusty",
      await kropki(1) === "✓✓" && await kropki(2) === "-~" && await kropki(3) === "--"
        && await s.locator("#taby-tygodni .tydzien-zrobiony").count() === 1, `${await kropki(1)} ${await kropki(2)} ${await kropki(3)}`);
    await tab(1).click();
    const dniT1 = await s.locator("#dni .stan-dnia").allInnerTexts();
    sprawdz("…T1: przy obu dniach „✓ zrobiony” z datą", dniT1.length === 2 && dniT1.every((t: string) => /^✓ zrobiony \S+ \d\d\.\d\d$/.test(t)), dniT1.join(" | "));
    await tab(2).click();
    const dniT2 = await s.locator("#dni .stan-dnia").allInnerTexts();
    sprawdz("…T2: tylko dzień II „zaczęty”", dniT2.length === 1 && /^zaczęty/.test(dniT2[0]!)
      && /Dzień II/i.test(await s.locator("#dni .dzien", { has: s.locator(".stan-dnia") }).locator(".tytul").innerText()), dniT2.join(" | "));
    for (const [nazwa, szer] of [["laptop", 1366], ["iPad", 820], ["telefon", 390]] as const) {
      await s.setViewportSize({ width: szer, height: 900 });
      const wystaje = await s.evaluate(() => [...document.querySelectorAll("#taby-tygodni button, .dzien-naglowek > *")]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).length);
      sprawdz(`…${nazwa}: tygodnie i nagłówki dni mieszczą się na ekranie`, wystaje === 0, `${wystaje} poza ekranem`);
      if (process.env.ZRZUTY_POSTEPU) {
        await tab(1).click();
        await s.screenshot({ path: join(process.env.ZRZUTY_POSTEPU, `postep-${szer}.png`) });
      }
    }
    await s.setViewportSize({ width: 1500, height: 1000 });
    await api(`/api/plany/${id}`, "PUT", { status: "zakończony" });
    await otworz();
    await tab(3).click();
    sprawdz("po zakończeniu cyklu niezrobione dni to „pominięty”",
      (await s.locator("#dni .stan-dnia").allInnerTexts()).join() === "pominięty,pominięty");
  }

  // ── 19b‴. „W” — widełki (26.12.2026) ──────────────────────────────
  // Trener: „klient trzyma ten sam ciężar i dokłada powtórzenia” — zakres 8–12
  // zamiast jednej liczby, a o podwyżce decyduje wynik klienta. Osobny plan.
  {
    const idW = (await api("/api/plany", "POST", { klient: "Widełki Ekran", wersja: 1 })).zapisany.id;
    const planW = (await api(`/api/plany/${idW}`)).zapisany.plan;
    planW.sloty[0].cwiczenieId = "EX-0016";   // Barbell row — skok 2,5 kg
    planW.sloty[0].tygodnie = { 1: { serie: 4, rpe: 7 }, 2: { powtorzenia: 9 } };
    planW.sloty[1].cwiczenieId = "EX-0005";   // Arnold press alternating — naprzemienne
    planW.serieMaksymalne = [{ cwiczenieId: "EX-0016", ciezar: 32.5, powtorzenia: 1 },
      { cwiczenieId: "EX-0005", ciezar: 32.5, powtorzenia: 1 }];
    await api(`/api/plany/${idW}`, "PUT", { plan: planW, dataStartu: null, status: "wysłany" });
    const token = (await api(`/api/plany/${idW}/link`, "POST")).token;
    const stanW = async () => await api(`/api/plany/${idW}`);
    const slotW = async () => (await stanW()).zapisany.plan.sloty[0];
    const ciezaryW = async () => (await stanW()).wynik.tygodnie.map((t: any) => t.sloty[0].ciezar).join(" · ");
    const wierszW = s.locator('#dni tr[data-position="D1-S01"]');
    const okienko = async (gdzie = wierszW) => {
      const podglad = s.waitForResponse((r: any) => r.url().endsWith("/widelki-podglad"));
      await gdzie.locator("button.mikro", { hasText: /^W$/ }).click();
      await podglad;
      await s.waitForTimeout(100);
    };
    const kliknijWOkienku = async (nazwa: string) => {
      const zapis = s.waitForResponse((r: any) => r.url().endsWith("/tygodnie"));
      await s.locator("#modal-body").getByRole("button", { name: nazwa, exact: true }).click();
      await zapis;
      await s.waitForTimeout(300);
    };
    const otworzW = async () => {
      await s.goto(ADRES, { waitUntil: "networkidle" });
      await s.locator("#lista-klientow .pozycja", { hasText: "Widełki Ekran" }).getByRole("button", { name: "Otwórz" }).first().click();
      await s.waitForSelector("#ekran-klient:not(.ukryty)");
      await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
      await s.waitForSelector("#ekran-plan:not(.ukryty)");
      await s.waitForSelector("#dni .dzien");
    };
    const tabW = async (t: number) => { await s.locator("#taby-tygodni button").nth(t - 1).click(); await s.waitForTimeout(150); };

    await otworzW();
    const przedW = JSON.stringify(await slotW());
    await okienko();
    const proponowane = `${await s.inputValue('[name="widelki-od"]')}–${await s.inputValue('[name="widelki-do"]')}`;
    await s.fill('[name="widelki-od"]', "8");
    await s.fill('[name="widelki-start"]', "20");
    await s.waitForFunction(() => /^Skok/.test(document.querySelector(".widelki-uwaga")?.textContent ?? ""), null, { timeout: 4000 }).catch(() => null);
    const uwagaW = await s.locator(".widelki-uwaga").innerText();
    sprawdz("„W”: okienko proponuje 6–10, a przy 8–10 od 20 kg ostrzega o za wąskim zakresie — i nic jeszcze nie zapisuje",
      proponowane === "6–10" && /^Skok 2,5 kg przy 20 kg to dużo: .*np\. \d+–10\.$/.test(uwagaW)
        && JSON.stringify(await slotW()) === przedW, `${proponowane} · ${uwagaW}`);
    await s.fill('[name="widelki-do"]', "12");
    await kliknijWOkienku("Włącz");
    const wlaczone = await slotW();
    const przyciskiW = (await wierszW.locator("button.mikro").allInnerTexts()).join("");
    sprawdz("„Włącz”: 8–12 od 20 kg w całym cyklu, 3 serie na RPE 8; w wierszu zakres zamiast pola, bez G, R, ↗ i ±",
      JSON.stringify(wlaczone.widelki) === '{"od":8,"do":12,"startKg":20}' && await ciezaryW() === "20 · 20 · 20 · 20 · 20 · 20"
        && await wierszW.locator(".znacznik-widelki").innerText() === "8–12"
        && await wierszW.locator("td.zakres-widelek .zakres").innerText() === "8–12"
        && await wierszW.locator("td.zakres-widelek input").count() === 0 && przyciskiW === "▲▼»TW",
      `${JSON.stringify(wlaczone.widelki)} · ${await ciezaryW()} · ${przyciskiW}`);
    await s.keyboard.press("Control+z");
    await s.waitForTimeout(1200);
    const cofniete = JSON.stringify(await slotW());
    await s.locator("#ponow").click();
    await s.waitForTimeout(1200);
    sprawdz("⌘Z zdejmuje widełki i oddaje serie, powtórzenia i RPE trenera, „Ponów” je wraca",
      cofniete === przedW && (await slotW()).widelki?.do === 12, cofniete.slice(-90));

    await api(`/api/plany/${idW}/zatwierdz`, "POST", {});
    await okienko(s.locator('#dni tr[data-position="D1-S02"]'));
    await s.fill('[name="widelki-od"]', "10");
    await s.fill('[name="widelki-do"]', "14");
    await kliknijWOkienku("Włącz");
    for (const [tydzien, ciezar, powt] of [[1, 20, [12, 12, 12]], [2, 22.5, [6, 6, 5]]] as const) {
      await api(`/api/klient/${token}/odczucie`, "POST",
        { positionId: "D1-S01", tydzien, serie: powt.map((powtorzenia) => ({ ciezar, powtorzenia })), feedback: "za trudne" });
      // „Za trudne” przy pełnym zakresie wstrzymałoby podwyżkę — w T1 klient je zdejmuje.
      if (tydzien === 1) await api(`/api/klient/${token}/odczucie`, "POST", { positionId: "D1-S01", tydzien, feedback: null });
    }
    await otworzW();
    const powody: string[] = [];
    for (const t of [2, 3, 4]) { await tabW(t); powody.push(await wierszW.locator(".powod-widelek").innerText()); }
    sprawdz("wynik klienta: 3 × 12 podnosi T2, pierwsza seria 6 obniża T3 — z powodem pod ciężarem, dalej „od wyniku”",
      await ciezaryW() === "20 · 22.5 · 20 · 20 · 20 · 20"
        && powody.join(" | ") === "↑ T1: 3 × 12 | ↓ T2: pierwsza seria 6 | od wyniku", `${await ciezaryW()} · ${powody.join(" | ")}`);

    await tabW(3);
    for (const [nazwa, szer] of [["laptop", 1440], ["iPad", 820], ["telefon", 390]] as const) {
      await s.setViewportSize({ width: szer, height: 900 });
      await s.waitForTimeout(150);
      const uciete = await s.evaluate(() => {
        const karta = document.querySelector("#dni .dzien")!.getBoundingClientRect();
        return [...document.querySelectorAll('#dni tr:is([data-position="D1-S01"], [data-position="D1-S02"]) :is(input, button, select, .powod-widelek, .jednostka, .stres-calkowity)')]
          .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > karta.right + 1; })
          .map((e) => (e.className || e.tagName).toString());
      });
      const naPrzycisku = await s.evaluate(() => [...document.querySelectorAll("#dni .znacznik-widelki")].filter((z) => {
        const a = z.getBoundingClientRect();
        return [...z.closest("td")!.querySelectorAll("button.mikro")].some((b) => {
          const r = b.getBoundingClientRect();
          return a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
        });
      }).length);
      sprawdz(`…${nazwa}: wiersz z widełkami mieści się w karcie, znacznik nie wchodzi na przyciski`,
        uciete.length === 0 && naPrzycisku === 0, `${uciete.join(", ") || "czysto"} · ${naPrzycisku}`);
    }
    await s.setViewportSize({ width: 1500, height: 1000 });

    // Ciężar trenera w tygodniu wygrywa, a po wyczyszczeniu wraca liczony.
    const poleW = wierszW.locator("input.pole-ciezaru");
    await poleW.fill("24"); await poleW.blur(); await zapisano(); await s.waitForTimeout(500);
    const zWpisem = await ciezaryW();
    await poleW.fill(""); await poleW.blur(); await s.waitForTimeout(900);
    sprawdz("ciężar wpisany w T3 wygrywa i idzie dalej; puste pole wraca do liczonego",
      zWpisem === "20 · 22.5 · 24 · 24 · 24 · 24" && await ciezaryW() === "20 · 22.5 · 20 · 20 · 20 · 20", zWpisem);

    await okienko();
    await kliknijWOkienku("Wyłącz");
    const poWylaczeniu = await slotW();
    sprawdz("„Wyłącz” w trakcie cyklu: T1–T2 zostają z widełkami (tak klient trenował), od T3 plan sprzed „W”",
      poWylaczeniu.widelki?.doTygodnia === 2 && await wierszW.locator(".znacznik-widelki").count() === 0
        && (await wierszW.locator("button.mikro").allInnerTexts()).join("").includes("G")
        && (await stanW()).wynik.tygodnie.map((t: any) => (t.sloty[0].widelki ? "W" : "-")).join("") === "WW----",
      JSON.stringify(poWylaczeniu.widelki));
  }

  // ── 19c. ćwiczenie na czas — sekundy w wierszu (27.10.2026) ───────
  // Trener: „w ćwiczeniach tego typu powinienem mieć możliwość wpisania
  // konkretnego czasu”. W polu powtórzeń sekundy, z jednostką „s”.
  {
    await api("/api/plany", "POST", { klient: "Czas Ekran", wersja: 1 });
    const idCzasu = (await api("/api/plany")).find((p: any) => p.klient === "Czas Ekran").id;
    const planCzasu = (await api(`/api/plany/${idCzasu}`)).zapisany.plan;
    planCzasu.sloty[0].cwiczenieId = "EX-0150";   // Plank contralateral — progresja „czas”
    planCzasu.sloty[0].tygodnie = { 1: { serie: 3, powtorzenia: 45, rpe: 8 } };
    // Naprzemienne (20.11.2026) — w drugim wierszu, z nieparzystą liczbą w T1.
    planCzasu.sloty[1].cwiczenieId = "EX-0975";   // Alt. Drop Lunge — masa ciała
    planCzasu.sloty[1].tygodnie = { 1: { serie: 3, powtorzenia: 13, rpe: 8 } };
    await api(`/api/plany/${idCzasu}`, "PUT", { plan: planCzasu, dataStartu: null, status: "szkic" });
    await s.goto(ADRES, { waitUntil: "networkidle" });
    await s.waitForSelector("#lista-klientow .pozycja", { timeout: 10000 });
    await s.locator("#lista-klientow .pozycja", { hasText: "Czas Ekran" }).getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-klient:not(.ukryty)");
    await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)");
    await s.waitForTimeout(400);
    const komorkaCzasu = s.locator("#dni tr td.czas").first();
    sprawdz("wiersz ćwiczenia na czas: w polu powtórzeń sekundy — 45 i jednostka „s”, z podpowiedzią",
      await s.locator("#dni tr td.czas").count() === 1
        && await komorkaCzasu.locator("input").inputValue() === "45"
        && (await komorkaCzasu.locator(".jednostka").innerText()) === "s"
        && /Czas utrzymania w sekundach/.test(await komorkaCzasu.getAttribute("title") ?? ""),
      `${await s.locator("#dni tr td.czas").count()} komórek z czasem`);
    // Naprzemienne: 13 wpisane → 14 łącznie, „7/str.”, w liście „⇄”.
    const wierszNaprz = s.locator("#dni tr").filter({ has: s.locator('td.cwiczenie select option[value="EX-0975"]:checked') }).first();
    const opcjaNaprz = await wierszNaprz.locator("td.cwiczenie select").evaluate((x: HTMLSelectElement) => x.selectedOptions[0]?.textContent ?? "");
    const wyliczoneNaprz = (await api(`/api/plany/${idCzasu}`)).wynik.tygodnie[0].sloty[1].powtorzenia;
    sprawdz("naprzemienne: w liście „⇄”, 13 wpisane liczy się jako 14, przy polu „7/str.”",
      /⇄/.test(opcjaNaprz) && wyliczoneNaprz === 14
        && (await wierszNaprz.locator("td.naprzemienne .jednostka").innerText()) === "7/str.",
      `${opcjaNaprz.trim()} · ${wyliczoneNaprz} · ${await wierszNaprz.locator("td.naprzemienne .jednostka").innerText().catch(() => "brak")}`);
    // „±” przy czasie pyta o sekundy i przyjmuje więcej niż 30 (do 600).
    const wierszCzasu = s.locator("#dni tr").filter({ has: s.locator("td.czas") }).first();
    const pytanPrzedCzasem = pytania.length;
    odpowiedzi.push("60");
    await wierszCzasu.hover();
    const odpCzasu = s.waitForResponse((r: any) => r.url().endsWith("/tygodnie") && r.request().method() === "POST");
    await wierszCzasu.locator("td.lp button", { hasText: /^±$/ }).click();
    const statusCzasu = (await odpCzasu).status();
    await s.waitForTimeout(250);
    const t1Czasu = (await api(`/api/plany/${idCzasu}`)).wynik.tygodnie[0].sloty
      .find((x: any) => x.positionId === planCzasu.sloty[0].positionId)?.powtorzenia;
    sprawdz("„±” przy ćwiczeniu na czas pyta o sekundy; 60 s w T1 przyjęte",
      pytania.slice(pytanPrzedCzasem).some((m) => /Ile sekund w T1/.test(m) && /45 · .* s\./.test(m))
        && statusCzasu === 200 && t1Czasu === 60,
      `${pytania.slice(pytanPrzedCzasem).join(" | ")} · ${statusCzasu} · T1 ${t1Czasu}`);
  }

  // ── 19d. baza ćwiczeń (27.10.2026) ────────────────────────────────
  // Trener: „zrób tak, żebym miał dostęp do całej bazy ćwiczeń tak po prostu,
  // a nie tylko podczas wybierania ćwiczenia do planu, i żebym mógł edytować
  // każde ćwiczenie z bazy”.
  await s.goto(ADRES, { waitUntil: "networkidle" });
  await s.waitForSelector("#lista-klientow .pozycja", { timeout: 10000 });
  sprawdz("na ekranie głównym przycisk „Baza ćwiczeń”", await s.locator("#otworz-baze").isVisible()
    && (await s.locator("#otworz-baze").innerText()) === "Baza ćwiczeń");
  await s.click("#otworz-baze");
  await s.waitForSelector("#ekran-baza:not(.ukryty)", { timeout: 5000 });
  const wspolneBazy = await (await fetch(`${ADRES}/api/cwiczenia`)).json();
  const wlasneBazy = await (await fetch(`${ADRES}/api/cwiczenia-wlasne`)).json();
  const wBazie = wspolneBazy.length + wlasneBazy.filter((c: any) => !c.jednorazowe).length;
  const pozycjeBazy = () => s.locator("#baza-lista li.pozycja-bazy");
  sprawdz("ekran bazy: wszystkie ćwiczenia (arkusz, własne, biblioteki), po 100 na raz, „Pokaż więcej”",
    (await s.locator("#baza-licznik").textContent()) === `${wBazie} ćwiczeń` && await pozycjeBazy().count() === 100
      && await s.locator("#baza-wiecej:not(.ukryty)").count() === 1,
    `${await s.locator("#baza-licznik").textContent()} (oczekiwane ${wBazie}) · na liście ${await pozycjeBazy().count()}`);
  sprawdz("bez wpisanych słów najpierw Twoja baza (arkusz), po alfabecie",
    (await pozycjeBazy().first().innerText()).includes("Twoja baza") && !(await pozycjeBazy().first().innerText()).includes("Theory of Motion"),
    (await pozycjeBazy().first().innerText()).replace(/\n/g, " | "));
  await s.click("#baza-wiecej");
  sprawdz("…„Pokaż więcej” dokłada kolejne 100", await pozycjeBazy().count() === 200);
  await s.selectOption("#baza-zrodlo", "baza");
  const zArkusza = wspolneBazy.filter((c: any) => !c.biblioteka).length;
  sprawdz("filtr „Twoja baza (arkusz)” — tyle, ile ćwiczeń z arkusza",
    (await s.locator("#baza-wynikow").innerText()).startsWith(`${zArkusza} `), await s.locator("#baza-wynikow").innerText());
  await s.selectOption("#baza-zrodlo", "jednorazowe");
  sprawdz("ćwiczenia tylko do planów — osobnym filtrem, nie na ogólnej liście",
    (await pozycjeBazy().allInnerTexts()).some((t) => t.includes("Spacer farmera przegląd")));
  await s.selectOption("#baza-zrodlo", "");
  await s.fill("#baza-szukaj", "back squat barbell");
  await s.waitForTimeout(300);
  const pierwsza = pozycjeBazy().first();
  sprawdz("szukanie po słowach w dowolnej kolejności", (await pierwsza.innerText()).startsWith("Barbell back squat"),
    (await pierwsza.innerText()).split("\n")[0] ?? "");
  // Poprawka ćwiczenia z arkusza: coeff 1 → 0,75.
  await pierwsza.click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  const okienkoBazy = s.locator(".formularz-cwiczenia");
  await s.waitForFunction(() => /planie|planach|żadnym planie/.test(document.querySelector(".formularz-uzycie")?.textContent ?? ""),
    null, { timeout: 5000 });
  sprawdz("okienko „Popraw ćwiczenie z bazy” z polami ćwiczenia, skąd jest i w ilu planach stoi",
    (await okienkoBazy.locator("h3").innerText()) === "Popraw ćwiczenie z bazy"
      && await okienkoBazy.locator('input[name="nazwa"]').inputValue() === "Barbell back squat"
      && await okienkoBazy.locator('select[name="coeff"]').inputValue() === "1"
      && (await okienkoBazy.locator(".formularz-info").innerText()).includes("EX-0010")
      && !(await okienkoBazy.locator('input[name="jednorazowe"]').isVisible()),
    await okienkoBazy.locator(".formularz-uzycie").innerText());
  await okienkoBazy.locator('select[name="coeff"]').selectOption("0.75");
  await okienkoBazy.locator('button[type="submit"]').click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  const poPoprawceBazy = (await (await fetch(`${ADRES}/api/cwiczenia`)).json()).find((c: any) => c.id === "EX-0010");
  sprawdz("zapis: poprawka na serwerze, na liście znaczek „poprawione” i coeff 0,75",
    poPoprawceBazy.coeff === 0.75 && poPoprawceBazy.poprawione === true
      && /poprawione/.test(await pozycjeBazy().first().innerText()) && /coeff 0,75/.test(await pozycjeBazy().first().innerText()),
    (await pozycjeBazy().first().innerText()).replace(/\n/g, " | "));
  await pozycjeBazy().first().locator("button.baza-edytuj").click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  sprawdz("ponowne otwarcie: co było w plikach bazy i „Przywróć oryginał”",
    (await okienkoBazy.locator(".formularz-oryginal").innerText()).includes("coeff 1")
      && await okienkoBazy.locator(".formularz-przywroc").isVisible());
  await okienkoBazy.locator(".formularz-przywroc").click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  const poPrzywroceniu = (await (await fetch(`${ADRES}/api/cwiczenia`)).json()).find((c: any) => c.id === "EX-0010");
  sprawdz("„Przywróć oryginał” — coeff 1, bez znaczka", poPrzywroceniu.coeff === 1 && !poPrzywroceniu.poprawione
    && !/poprawione/.test(await pozycjeBazy().first().innerText()));
  // Ćwiczenie stojące w planie — okienko mówi, ile planów zmieni poprawka.
  const wPlanie = (await zBazy()).zapisany.plan.sloty.find((x: any) => x.cwiczenieId?.startsWith("EX-"))?.cwiczenieId;
  const nazwaWPlanie = wspolneBazy.find((c: any) => c.id === wPlanie)?.nazwa ?? "";
  await s.fill("#baza-szukaj", nazwaWPlanie);
  await s.waitForTimeout(300);
  await s.locator(`#baza-lista li[data-id="${wPlanie}"]`).click();
  await s.waitForFunction(() => /planie|planach/.test(document.querySelector(".formularz-uzycie")?.textContent ?? ""),
    null, { timeout: 5000 });
  sprawdz("ćwiczenie z planu: „Jest w … — zmiana obejmie każdy z nich”",
    /^Jest w \d+ plan/.test(await okienkoBazy.locator(".formularz-uzycie").innerText()),
    `${nazwaWPlanie}: ${await okienkoBazy.locator(".formularz-uzycie").innerText()}`);
  await s.keyboard.press("Escape");
  // Biblioteka: „Sprawdzone” zdejmuje „do weryfikacji”.
  await s.fill("#baza-szukaj", "");
  await s.selectOption("#baza-zrodlo", "weryfikacja");
  await s.waitForTimeout(200);
  const ileDoWeryfikacji = Number((await s.locator("#baza-wynikow").innerText()).split(" ")[0]);
  const doSprawdzenia = await pozycjeBazy().first().getAttribute("data-id");
  await pozycjeBazy().first().click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  await okienkoBazy.locator('input[name="zweryfikowane"]').check();
  await okienkoBazy.locator('button[type="submit"]').click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  sprawdz("„Sprawdzone” — ćwiczenie schodzi z listy „Do weryfikacji”",
    Number((await s.locator("#baza-wynikow").innerText()).split(" ")[0]) === ileDoWeryfikacji - 1
      && await s.locator(`#baza-lista li[data-id="${doSprawdzenia}"]`).count() === 0,
    `${ileDoWeryfikacji} → ${await s.locator("#baza-wynikow").innerText()}`);
  await s.selectOption("#baza-zrodlo", "poprawione");
  await s.locator(`#baza-lista li[data-id="${doSprawdzenia}"]`).click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  await okienkoBazy.locator(".formularz-przywroc").click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  sprawdz("…„Przywróć oryginał” wraca je do weryfikacji, lista poprawionych pusta",
    await pozycjeBazy().count() === 0 && (await s.locator("#baza-wynikow").innerText()).startsWith("Nic nie pasuje"));
  await s.selectOption("#baza-zrodlo", "");
  // Progresje w grupach i guma (27.10.2026). Trener: „uporządkuj metody
  // progresji — nie mam opcji do wybrania przy ćwiczeniu, które chcę zrobić z gumą”.
  await s.fill("#baza-szukaj", "Back extension");
  await s.waitForTimeout(300);
  await s.locator('#baza-lista li[data-id="EX-0007"]').click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  const grupyProgresji = await okienkoBazy.locator('select[name="progresja"] optgroup').evaluateAll(
    (g: HTMLOptGroupElement[]) => g.map((x) => `${x.label}: ${[...x.children].map((o) => (o as HTMLOptionElement).value).join(", ")}`));
  sprawdz("progresje w trzech grupach: kilogramy, guma, bez obciążenia",
    grupyProgresji.length === 3 && grupyProgresji[1].startsWith("Guma") && grupyProgresji[1].includes("guma|masa ciała")
      && await okienkoBazy.locator('select[name="progresja"]').inputValue() === "masa ciała",
    grupyProgresji.join(" / "));
  const opisProgresji = () => okienkoBazy.locator('select[name="progresja"] + .formularz-podpowiedz').innerText();
  await okienkoBazy.locator('select[name="progresja"]').selectOption("guma|masa ciała");
  sprawdz("…wybrana guma: pod listą, co się dzieje u klienta; bez pola skoku",
    /dobiera gumę/.test(await opisProgresji()) && !(await okienkoBazy.locator('input[name="skokKg"]').isVisible()),
    await opisProgresji());
  await okienkoBazy.locator('button[type="submit"]').click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  const zGumaZSerwera = (await (await fetch(`${ADRES}/api/cwiczenia`)).json()).find((c: any) => c.id === "EX-0007");
  const wierszGumy = await s.locator('#baza-lista li[data-id="EX-0007"]').innerText();
  sprawdz("zapis gumy: na serwerze guma przy masie ciała, w wierszu „guma (masa ciała)”",
    zGumaZSerwera.guma === true && zGumaZSerwera.progresja === "masa ciała" && wierszGumy.includes("guma (masa ciała)"),
    wierszGumy.replace(/\n/g, " | "));
  await s.locator('#baza-lista li[data-id="EX-0007"]').click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  sprawdz("…ponowne otwarcie: wybrana guma",
    await okienkoBazy.locator('select[name="progresja"]').inputValue() === "guma|masa ciała");
  await okienkoBazy.locator(".formularz-przywroc").click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  await s.fill("#baza-szukaj", "");
  // Mobilność stawów (27.10.2026). Trener: „każdy staw żeby miał swoją
  // kategorię … Front foot elevated split squat będzie ćwiczeniem Lower push
  // i Ankle mobility, Dumbbell flys — Upper push horizontal i Shoulder mobility”.
  const kategorieBazy = await s.locator("#baza-kategoria option").allTextContents();
  sprawdz("filtr kategorii: siedem kategorii mobilności obok dziewięciu z arkusza",
    ["Spine mobility", "Shoulder mobility", "Elbow mobility", "Wrist mobility", "Hip mobility", "Knee mobility", "Ankle mobility"]
      .every((k) => kategorieBazy.includes(k)) && kategorieBazy.includes("Lower push"), kategorieBazy.join(", "));
  await s.selectOption("#baza-kategoria", "Ankle mobility");
  await s.fill("#baza-szukaj", "front foot elevated split squat");
  await s.waitForTimeout(300);
  const ffe = s.locator('#baza-lista li[data-id="EX-0088"]');
  sprawdz("Ankle mobility: Front foot elevated split squat, w wierszu „Lower push + Ankle mobility”",
    await ffe.count() === 1 && (await ffe.innerText()).includes("Lower push + Ankle mobility"),
    (await pozycjeBazy().first().innerText().catch(() => "brak")).replace(/\n/g, " | "));
  await s.fill("#baza-szukaj", "");
  await s.waitForTimeout(300);
  const wAnkle = await pozycjeBazy().allInnerTexts();
  sprawdz("Ankle mobility bez słów: same ćwiczenia z tą kategorią (główną albo „także w”)",
    wAnkle.length > 20 && wAnkle.every((t) => /Ankle mobility/.test(t)),
    (await s.locator("#baza-wynikow").innerText()));
  // Plyometria (30.10.2026). Trener: „kategoria Plyometria, gdzie będą
  // wszystkie ćwiczenia plyometryczne typu np. skoki”.
  await s.selectOption("#baza-kategoria", "Plyometria");
  await s.waitForTimeout(300);
  const wPlyo = await pozycjeBazy().allInnerTexts();
  sprawdz("filtr „Plyometria”: ponad 200 ćwiczeń, każde z Plyometrią (obok kategorii głównej)",
    Number((await s.locator("#baza-wynikow").textContent() ?? "").split(" ")[0]) > 200
      && wPlyo.length > 0 && wPlyo.every((t) => /Plyometria/.test(t)),
    await s.locator("#baza-wynikow").textContent() ?? "");
  await s.fill("#baza-szukaj", "box jump");
  await s.waitForTimeout(300);
  const boxJump = s.locator('#baza-lista li[data-id="EX-0036"]');
  sprawdz("Box jump z Twojej bazy: w wierszu „Lower push + Plyometria”",
    await boxJump.count() === 1 && (await boxJump.innerText()).includes("Lower push + Plyometria"),
    (await pozycjeBazy().first().innerText().catch(() => "brak")).replace(/\n/g, " | "));
  await boxJump.click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  sprawdz("okienko Box jump: główna Lower push, „Także w” zaznaczona Plyometria; grupa „Plyometria” w kategoriach",
    await okienkoBazy.locator('select[name="kategoria"]').inputValue() === "Lower push"
      && JSON.stringify(await okienkoBazy.locator('input[name="kategorieDodatkowe"]:checked').evaluateAll(
        (l: HTMLInputElement[]) => l.map((x) => x.value))) === JSON.stringify(["Plyometria"])
      && await okienkoBazy.locator('select[name="kategoria"] optgroup[label="Plyometria"] option').count() === 1,
    await okienkoBazy.locator('select[name="kategoria"]').inputValue());
  await okienkoBazy.getByRole("button", { name: "Anuluj" }).click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  await s.selectOption("#baza-kategoria", "Shoulder mobility");
  await s.fill("#baza-szukaj", "dumbbell fly");
  await s.waitForTimeout(300);
  await s.locator('#baza-lista li[data-id="EX-0064"]').click();
  await s.waitForSelector(".formularz-cwiczenia", { timeout: 5000 });
  const takze = async () => await okienkoBazy.locator('input[name="kategorieDodatkowe"]:checked').evaluateAll(
    (l: HTMLInputElement[]) => l.map((x) => x.value));
  sprawdz("okienko Dumbbell fly: „Także w kategoriach” — zaznaczone Shoulder, główna Upper push horizontal",
    JSON.stringify(await takze()) === JSON.stringify(["Shoulder mobility"])
      && await okienkoBazy.locator('select[name="kategoria"]').inputValue() === "Upper push horizontal"
      && await okienkoBazy.locator('select[name="kategoria"] optgroup[label="Mobilność stawów"] option').count() === 7,
    JSON.stringify(await takze()));
  await okienkoBazy.locator('input[name="kategorieDodatkowe"][value="Elbow mobility"]').check();
  await okienkoBazy.locator('button[type="submit"]').click();
  await okienkoBazy.waitFor({ state: "detached", timeout: 5000 });
  const flyPo = (await (await fetch(`${ADRES}/api/cwiczenia`)).json()).find((c: any) => c.id === "EX-0064");
  sprawdz("zapis „także w”: Shoulder i Elbow mobility, poprawka z oryginałem",
    JSON.stringify(flyPo.kategorieDodatkowe) === JSON.stringify(["Shoulder mobility", "Elbow mobility"]) && flyPo.poprawione === true,
    JSON.stringify(flyPo.kategorieDodatkowe));
  await api("/api/cwiczenia/EX-0064/poprawka", "DELETE");
  await s.selectOption("#baza-kategoria", "");
  await s.fill("#baza-szukaj", "");
  await s.waitForTimeout(300);
  for (const [nazwa, w, h] of [["telefon", 390, 844], ["iPad w pionie", 820, 1180]] as const) {
    await s.setViewportSize({ width: w, height: h });
    await s.waitForTimeout(300);
    const wystaje = await s.evaluate(() => [...document.querySelectorAll("#ekran-baza *")]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > document.documentElement.clientWidth + 1; })
      .map((e) => `${e.tagName.toLowerCase()}.${(e.className || "").toString().split(" ")[0]}`).slice(0, 3));
    sprawdz(`baza ćwiczeń — ${nazwa}: nic nie wystaje poza ekran`, wystaje.length === 0, wystaje.join(", ") || "czysto");
  }
  await s.setViewportSize({ width: 1500, height: 1000 });
  await s.click("#wroc-z-bazy");
  await s.waitForSelector("#ekran-lista:not(.ukryty)", { timeout: 5000 });
  sprawdz("„← klienci” wraca do ekranu głównego", await s.locator("#ekran-baza.ukryty").count() === 1);

  // ── 19e. uwaga do ćwiczenia (30.10.2026) ──────────────────────────
  // Trener: „w konsoli trenera ma być możliwość dopisania uwagi do ćwiczenia”.
  // Uwaga zostaje w planie — sekcja 20 sprawdza z nią telefon i iPada.
  {
    await s.locator("#lista-klientow .pozycja", { hasText: KLIENT_PO_ZMIANIE }).getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-klient:not(.ukryty)");
    // Profil klienta (20.11.2026): Plany (cykle, jak dotąd) i Analiza
    // (bieżący cykl, dziennik treningów, historia) — dwie zakładki.
    const zakladka = (n: string) => s.locator(`#zakladki-profilu button[data-zakladka="${n}"]`);
    const naPlanach = await zakladka("plany").getAttribute("aria-selected") === "true"
      && await s.locator("#zakladka-plany #lista-cykli").isVisible()
      && !(await s.locator("#zakladka-analiza").isVisible());
    await zakladka("analiza").click();
    // Uproszczenie (24.12.2026): na wierzchu, rozwinięte i bez zwijania —
    // realizacja, notatki i nagrania, oceny, skrót do historii ćwiczenia;
    // reszta pod „Więcej analiz” (zwinięte).
    const naWierzchu = await s.locator("#zakladka-analiza .uklad-najwazniejsze .stala").count();
    const wierzchWidoczny = await s.locator("#teraz-realizacja").isVisible() && await s.locator("#teraz-oceny").isVisible()
      && await s.locator("#do-historii-cwiczenia").isVisible();
    const resztaSchowana = !(await s.locator("#panel-teraz-ciezary").isVisible())
      && !(await s.locator("#wiecej-analiz").evaluate((d: HTMLDetailsElement) => d.open));
    sprawdz("Analiza: na wierzchu 4 najważniejsze (realizacja, notatki i nagrania, oceny, historia ćwiczenia), reszta pod „Więcej analiz”",
      naWierzchu === 4 && wierzchWidoczny && resztaSchowana, `${naWierzchu} na wierzchu · ${await s.locator("#wiecej-analiz > summary").innerText()}`);
    await s.click("#wiecej-analiz > summary");
    // Zwijane panele (23.11.2026): wyjściowo wszystkie zwinięte, tytuł rozwija.
    const paneli = await s.locator("#zakladka-analiza .zwijany").count();
    const zwinietych = await s.locator("#zakladka-analiza .zwijany.zwiniety").count();
    const ciezaryUkryte = !(await s.locator("#teraz-ciezary").isVisible());
    await s.locator("#panel-teraz-ciezary > h2", { hasText: "Progress 1RM w bieżącym cyklu" }).click();
    const poKliknieciu = await s.locator("#teraz-ciezary").isVisible()
      && await s.locator("#panel-teraz-ciezary > h2").getAttribute("aria-expanded") === "true";
    await s.locator("#panel-teraz-ciezary > h2").press("Enter");
    const enterZwija = !(await s.locator("#teraz-ciezary").isVisible());
    sprawdz("Analiza: panele wyjściowo zwinięte; tytuł „Progress 1RM w bieżącym cyklu” rozwija, Enter zwija",
      paneli >= 8 && zwinietych === paneli && ciezaryUkryte && poKliknieciu && enterZwija,
      `${zwinietych}/${paneli} zwiniętych · klik ${poKliknieciu} · Enter ${enterZwija}`);
    // Rozwinięcie wszystkich — lista zwiniętych kurczy się z każdym kliknięciem.
    const zwiniete = s.locator("#zakladka-analiza .zwijany.zwiniety > :is(h2, h3)");
    for (let i = 0; i < 20 && await zwiniete.count() > 0; i++) await zwiniete.first().click();
    const analiza = !(await s.locator("#lista-cykli").isVisible())
      && /^Bieżący cykl/.test(await s.locator("#teraz-tytul").textContent() ?? "")
      && await s.locator("#teraz-stres .wykres-stresu svg").count() === 1
      && await s.locator("#zakladka-analiza #sciezki-1rm").isVisible()
      && await s.locator("#zakladka-analiza #historia-frekwencji").isVisible();
    const treningow = await s.locator("#dziennik-treningow details.trening-dziennika").count();
    await s.locator("#dziennik-treningow details.trening-dziennika summary").first().click();
    const wierszy = await s.locator("#dziennik-treningow details.trening-dziennika[open] table tr").count();
    sprawdz("profil klienta: „Plany” — cykle jak dotąd; „Analiza” — bieżący cykl, stres, dziennik treningów, historia",
      naPlanach && analiza && treningow > 0 && wierszy > 1,
      `plany ${naPlanach} · analiza ${analiza} · ${treningow} treningów · ${wierszy} wierszy`);
    await zakladka("plany").click();
    await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)");
    await s.waitForTimeout(400);
    // Nazwa planu (06.11.2026): „dodasz mi możliwość edytowania nazwy planu?”,
    // potem „od razu niech się zmienia np. na 1.0, bez zachowywania poprzedniej
    // wersji”. Nazwa zastępuje „Klient N.0”; zapis od razu, bez wersji roboczej.
    const domyslna = await s.locator("#nazwa-planu").textContent() ?? "";
    const czekalyPrzed = (await (await fetch(`${ADRES}/api/plany`)).json())
      .find((p: any) => p.klient === KLIENT_PO_ZMIANIE && p.status !== "szkic")?.zmianyCzekaja;
    const nazwijPlan = async (odpowiedz: string) => {
      odpowiedzi.push(odpowiedz);
      const zapis = s.waitForResponse((r: any) => r.url().endsWith("/nazwa") && r.request().method() === "PUT");
      await s.locator("#zmien-nazwe-planu").click();
      const zapisany = (await (await zapis).json()).zapisany;
      await s.waitForTimeout(300);
      return zapisany;
    };
    const pytanPrzedNazwa = pytania.length;
    const poNazwie = await nazwijPlan(`${KLIENT_PO_ZMIANIE} 1.0`);
    const listaPoNazwie = await (await fetch(`${ADRES}/api/plany`)).json();
    sprawdz("✎ przy nazwie planu: okienko z pytaniem o nazwę; nowa zastępuje „Klient N.0” w nagłówku, bez „zmiany czekają”",
      /^.+ \d+\.0$/.test(domyslna) && /Nazwa planu/.test(pytania[pytanPrzedNazwa] ?? "")
        && poNazwie.plan.tytul === `${KLIENT_PO_ZMIANIE} 1.0`
        && (await s.locator("#nazwa-planu").textContent()) === `${KLIENT_PO_ZMIANIE} 1.0`
        && listaPoNazwie.find((p: any) => p.id === poNazwie.id)?.nazwaPlanu === `${KLIENT_PO_ZMIANIE} 1.0`
        && listaPoNazwie.find((p: any) => p.id === poNazwie.id)?.zmianyCzekaja
          === (poNazwie.status === "szkic" ? false : czekalyPrzed),
      `${domyslna} → ${await s.locator("#nazwa-planu").textContent()}`);
    const poPustej = await nazwijPlan("");
    sprawdz("puste pole w okienku — wraca „Klient N.0”",
      poPustej.plan.tytul === undefined && (await s.locator("#nazwa-planu").textContent()) === domyslna,
      await s.locator("#nazwa-planu").textContent() ?? "");
    const wierszUwagi = s.locator("#dni tr").filter({ has: s.locator("button.uwaga-cwiczenia:not(.pusty)") }).first();
    const przyciskUwagi = wierszUwagi.locator("button.uwaga-cwiczenia");
    sprawdz("w wierszu ćwiczenia przycisk 💬 „Dodaj uwagę”; w pustym wierszu niewidoczny",
      await przyciskUwagi.count() === 1 && !(await przyciskUwagi.evaluate((b) => b.classList.contains("jest")))
        && /Dodaj uwagę/.test(await przyciskUwagi.getAttribute("title") ?? "")
        && await s.locator("#dni button.uwaga-cwiczenia.pusty").count() > 0
        && await s.locator("#dni button.uwaga-cwiczenia.pusty").first().isVisible() === false,
      await przyciskUwagi.getAttribute("title") ?? "brak przycisku");
    await przyciskUwagi.click();
    await s.waitForSelector("#modal:not(.ukryty)");
    const UWAGA = "Łokcie blisko tułowia, na dole pauza 2 s — bez odbijania od klatki, "
      + "pełny zakres ruchu w każdym powtórzeniu.\nOstatnia seria wolniej w dół.";
    sprawdz("okienko uwagi: tytuł z Lp. i nazwą, puste pole, „Zapisz” i „Anuluj”, bez „Usuń” i „Zamknij”",
      /^Uwaga do [A-Z]\d+: \S/.test(await s.locator("#modal-tytul").textContent() ?? "")
        && await s.locator("#modal-body textarea.pole-uwagi").inputValue() === ""
        && await s.locator("#modal-body").getByRole("button", { name: "Usuń uwagę" }).count() === 0
        && !(await s.locator("#modal-zamknij").isVisible()),
      await s.locator("#modal-tytul").textContent() ?? "");
    await s.locator("#modal-body textarea.pole-uwagi").fill(`  ${UWAGA}  \n\n`);
    // „zapisano” może już stać na ekranie z poprzedniego zapisu — czekamy na sam zapis.
    const zapisUwagi = s.waitForResponse((r: any) => /\/api\/plany\/[^/]+$/.test(r.url()) && r.request().method() === "PUT");
    await s.locator("#modal-body").getByRole("button", { name: "Zapisz" }).click();
    const planZUwaga = (await (await zapisUwagi).json()).zapisany;
    await s.waitForTimeout(300);
    const zapisanaUwaga = planZUwaga.plan.sloty.find((x: any) => x.uwaga);
    const zPlanu = async () => (await (await fetch(`${ADRES}/api/plany/${planZUwaga.id}`)).json()).zapisany.plan;
    sprawdz("„Zapisz”: uwaga w planie (bez spacji i pustych linii na brzegach), 💬 podświetlone, w wierszu jedna linijka",
      zapisanaUwaga?.uwaga === UWAGA
        && await s.locator("#dni button.uwaga-cwiczenia.jest").count() === 1
        && (await s.locator("#dni .uwaga-podglad .tekst").innerText()).startsWith("Łokcie blisko tułowia")
        && await s.locator("#dni .uwaga-podglad .tekst").evaluate((e) => e.scrollWidth > e.clientWidth),
      `${zapisanaUwaga?.positionId ?? "brak"} · ${JSON.stringify(zapisanaUwaga?.uwaga ?? null).slice(0, 60)}`);
    // Dotknięcie linijki otwiera tę samą uwagę; „Anuluj” niczego nie zmienia.
    await s.locator("#dni .uwaga-podglad").click();
    await s.waitForSelector("#modal:not(.ukryty)");
    const wPolu = await s.locator("#modal-body textarea.pole-uwagi").inputValue();
    const usunJest = await s.locator("#modal-body").getByRole("button", { name: "Usuń uwagę" }).count();
    await s.locator("#modal-body textarea.pole-uwagi").fill("coś innego");
    await s.locator("#modal-body").getByRole("button", { name: "Anuluj" }).click();
    await s.waitForTimeout(500);
    sprawdz("linijka w wierszu otwiera uwagę do poprawki (z „Usuń uwagę”); „Anuluj” zostawia ją bez zmian",
      wPolu === UWAGA && usunJest === 1
        && (await zPlanu()).sloty.find((x: any) => x.uwaga)?.uwaga === UWAGA);
  }

  // ── 19f. nowa wersja planu, inne ćwiczenie w wierszu (02.01.2027) ──
  // Trener: „jak robię nową wersję planu i zmieniam ćwiczenie na inne,
  // komentarze i opcje po lewej, takie jak top set, mają się resetować”.
  {
    const wyslij = async (sciezka: string, method: string, body?: unknown) => (await fetch(`${ADRES}${sciezka}`, {
      method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
    })).json();
    const zrodlo = (await wyslij("/api/plany", "GET")).find((p: any) => p.klient === KLIENT_PO_ZMIANIE);
    const nowa = (await wyslij(`/api/plany/${zrodlo.id}/kopia`, "POST", { wersja: 77 })).zapisany;
    const sloty = nowa.plan.sloty.filter((x: any) => x.cwiczenieId);
    const [zOpcjami, obok] = sloty;
    for (const x of [zOpcjami, obok]) {
      Object.assign(x, { uwaga: "Uwaga do starego ćwiczenia", bojGlowny: true, trybCiezaru: "licz z RPE" });
    }
    nowa.plan.topSety = [zOpcjami, obok].map((x: any) => ({ dzien: x.dzien, wlaczony: true, slotPositionId: x.positionId }));
    await wyslij(`/api/plany/${nowa.id}`, "PUT", { plan: nowa.plan, dataStartu: nowa.dataStartu, status: nowa.status });
    await s.goto(ADRES, { waitUntil: "networkidle" });
    await s.locator("#lista-klientow .pozycja", { hasText: KLIENT_PO_ZMIANIE }).getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-klient:not(.ukryty)");
    await s.locator("#lista-cykli > *", { hasText: "77.0" }).getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)");
    await s.waitForTimeout(400);
    const stan = async () => {
      const { plan } = (await wyslij(`/api/plany/${nowa.id}`, "GET")).zapisany;
      const opis = (x: any) => {
        const y = plan.sloty.find((z: any) => z.positionId === x.positionId);
        return { cw: y.cwiczenieId, czysty: ["uwaga", "bojGlowny", "trybCiezaru"].every((k) => y[k] === undefined),
          top: plan.topSety.some((t: any) => t.slotPositionId === x.positionId && t.wlaczony) };
      };
      return { pierwszy: opis(zOpcjami), drugi: opis(obok) };
    };
    const pole = s.locator("#dni td.cwiczenie select").first();
    const inne = await pole.evaluate((e: HTMLSelectElement) => [...e.options]
      .find((o) => o.value.startsWith("EX-") && o.value !== e.value)?.value ?? "");
    const uwagPrzed = await s.locator("#dni button.uwaga-cwiczenia.jest").count();
    await pole.selectOption(inne);
    const uwagOdRazu = await s.locator("#dni button.uwaga-cwiczenia.jest").count();
    await s.waitForTimeout(1200);
    const po = await stan();
    sprawdz("nowa wersja planu: inne ćwiczenie w wierszu — od razu bez uwagi, „T”, „G” i „R” poprzedniego; wiersz obok bez zmian",
      po.pierwszy.cw === inne && po.pierwszy.czysty && !po.pierwszy.top && uwagOdRazu === uwagPrzed - 1
        && po.drugi.cw === obok.cwiczenieId && !po.drugi.czysty && po.drugi.top,
      JSON.stringify(po));
    await s.locator("#cofnij").click();
    await s.waitForTimeout(1200);
    const poCofnieciu = await stan();
    sprawdz("„Cofnij” jednym krokiem oddaje stare ćwiczenie razem z uwagą i opcjami",
      poCofnieciu.pierwszy.cw === zOpcjami.cwiczenieId && !poCofnieciu.pierwszy.czysty && poCofnieciu.pierwszy.top,
      JSON.stringify(poCofnieciu.pierwszy));
    await fetch(`${ADRES}/api/plany/${nowa.id}`, { method: "DELETE" });
  }
  await s.goto(ADRES, { waitUntil: "networkidle" });
  await s.waitForSelector("#lista-klientow .pozycja", { timeout: 10000 });

  // ── 20. konsola z telefonu i z iPada ──────────────────────────────
  //
  // Cały przegląd wyżej chodzi w oknie 1500×1000. Konsola ma style na telefon
  // od kilku rund, ale **nikt jej dotąd na telefonie nie oglądał** — a trener
  // zagląda w plan stojąc na siłowni, nie tylko siedząc przy biurku.
  //
  // Znalezione przy pierwszym takim spojrzeniu: strzałki przestawiania
  // ćwiczeń mają `opacity: 0` do czasu najechania myszą. Na telefonie
  // najechania nie ma, więc były niewidoczne **zawsze** — a `opacity: 0`
  // nie odbiera kliknięć, więc w każdym wierszu siedziały dwa niewidzialne
  // przyciski 14×11 px, gotowe przestawić plan przy nietrafionym dotknięciu.
  for (const [gdzie, urzadzenie] of [
    ["na telefonie", TELEFON], ["na iPadzie w pionie", IPAD_PION], ["na iPadzie w poziomie", IPAD_POZIOM],
  ] as const) {
    await sekcjaDotykowa(przegladarka, ADRES, PLAN, KLIENT_PO_ZMIANIE, gdzie, urzadzenie);
  }

  console.log(bledyPrzegladarki.length
    ? `\n  błędy w przeglądarce: ${JSON.stringify(bledyPrzegladarki.slice(0, 3))}`
    : "\n  błędów w przeglądarce: brak");
  doliczBledy(bledyPrzegladarki.length);
}


async function sekcjaDotykowa(
  przegladarka: any, adres: string, plan: string, klient: string,
  gdzie: string, urzadzenie: object,
): Promise<void> {
  const kontekst = await przegladarka.newContext(urzadzenie);
  const s = await kontekst.newPage();
  const bledy = pilnujBledow(s);
  try {
    await s.goto(`${adres}/?plan=${plan}`, { waitUntil: "networkidle" });
    await s.waitForSelector("#lista-klientow .pozycja", { timeout: 10000 });
    // Po nazwisku, nie „pierwszy z listy": kolejność jest alfabetyczna, więc
    // dołożenie klienta w innej sekcji podkładało tu plan bez ćwiczeń.
    await s.locator("#lista-klientow .pozycja", { hasText: klient })
      .getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-klient:not(.ukryty)", { timeout: 10000 });
    // „2+1/12" miało objaśnienie tylko w dymku po najechaniu myszą.
    const sygnaly = await s.locator("#lista-cykli .sygnal").allInnerTexts();
    sprawdz(`${gdzie} aktywność klienta jest opisana słowami`,
      sygnaly.some((t) => /treningi: \d+ z \d+/.test(t))
      && sygnaly.every((t) => !/\d\+\d|\d\/\d/.test(t)),
      sygnaly.join(" | ") || "bez sygnałów");
    await s.locator("#lista-cykli").getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
    await s.waitForTimeout(600);

    sprawdz(`${gdzie} legenda znaków w tabeli jest widoczna`,
      (await s.locator("#dni .legenda").innerText().catch(() => "")).includes("TOP SET"),
      "legenda");

    // Nic nie może wystawać poza ekran. Sprawdzamy elementy, a nie szerokość
    // strony: `overflow-x: hidden` na `body` obcina to, co wystaje, więc sama
    // strona zawsze wygląda na dopasowaną — także wtedy, gdy nie jest.
    const wystajace = await s.evaluate(() => [...document.querySelectorAll("body *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > document.documentElement.clientWidth + 1;
      })
      .map((e) => `${e.tagName.toLowerCase()}.${(e.className || "").toString().split(" ")[0]}`)
      .slice(0, 4));
    sprawdz(`${gdzie} nic nie wystaje poza ekran`, wystajace.length === 0,
      wystajace.join(", ") || "czysto");

    // Ta jedna liczba jest powodem, dla którego trener otwiera plan z ręki.
    sprawdz(`${gdzie} kolumna z ciężarem jest widoczna`,
      await s.locator("table.sloty td.ciezar").first().isVisible());

    const strzalki = await s.evaluate(() => {
      const e = document.querySelector("table.sloty .strzalki");
      if (!e) return null;
      const st = getComputedStyle(e);
      return { krycie: Number(st.opacity), klikalne: st.pointerEvents !== "none" };
    });
    sprawdz(`${gdzie} strzałki przestawiania są widoczne`,
      strzalki !== null && strzalki.krycie > 0.9,
      strzalki ? `opacity ${strzalki.krycie}` : "nie ma ich wcale");

    // Druga strona tej samej sprawy: przycisk niewidoczny nie może być
    // klikalny. `opacity: 0` sam z siebie kliknięć nie odbiera.
    //
    // Pierwsza wersja tej kontroli pytała o `opacity` **samego przycisku** —
    // a przezroczystość siedzi na jego rodzicu, więc przy przywróconym błędzie
    // kontrola dalej świeciła na zielono. Krycie trzeba policzyć przez
    // wszystkich przodków, a zamiast zgadywać, czy da się kliknąć, zapytać
    // przeglądarkę wprost: co leży pod tym punktem.
    const ukrytaKlikalna = await s.evaluate(() => {
      const krycie = (e: Element): number => {
        let w = 1;
        for (let p: Element | null = e; p; p = p.parentElement) {
          w *= Number(getComputedStyle(p).opacity);
        }
        return w;
      };
      return [...document.querySelectorAll("button, a")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          if (r.width === 0 || krycie(e) > 0.05) return false;
          const pod = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return pod === e || e.contains(pod);
        })
        .map((e) => `${e.tagName.toLowerCase()}.${(e.className || "").toString().split(" ")[0]}`);
    });
    sprawdz(`${gdzie} nie ma przycisków niewidocznych, a klikalnych`, ukrytaKlikalna.length === 0,
      ukrytaKlikalna.join(", ") || "czysto");

    const male = await s.evaluate((prog: number) =>
      [...document.querySelectorAll("button, select, input, a")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && Math.min(r.width, r.height) < prog;
        })
        .map((e) => {
          const r = e.getBoundingClientRect();
          return `${e.tagName.toLowerCase()}.${(e.className || "").toString().split(" ")[0]}`
            + ` ${Math.round(r.width)}×${Math.round(r.height)}`;
        })
        .slice(0, 5), MINIMALNY_CEL);
    // Zalecane 44 px to rozmiar, którego ciasna tabela planu nie udźwignie —
    // trzymamy próg, poniżej którego celowanie przestaje być celowaniem.
    sprawdz(`${gdzie} żaden cel nie jest mniejszy niż ${MINIMALNY_CEL} px`, male.length === 0,
      male.join(", ") || "czysto");

    // Strzałka ma nie tylko wyglądać na klikalną, ale działać — i to z palca.
    //
    // `locator.click()` Playwrighta trafia także w przycisk przezroczysty,
    // bo sprawdza `visibility`, a nie `opacity`. Przy przywróconym błędzie
    // ta kontrola przechodziła — czyli odpowiadała na pytanie „czy serwer
    // przyjmie żądanie", a nie „czy człowiek to zrobi". Dlatego najpierw
    // pytamy przeglądarkę, co leży pod środkiem strzałki, a potem dotykamy
    // ekranu w tym punkcie, zamiast wołać przycisk po nazwie.
    const cel = await s.evaluate(() => {
      const b = document.querySelectorAll("table.sloty tr")[1]
        ?.querySelectorAll("button.mikro")[1];
      if (!b) return null;
      // Tabela stoi pod ustawieniami i legendą, czyli poniżej pierwszego
      // ekranu — człowiek najpierw przewija. Bez tego `elementFromPoint`
      // pytał o punkt poza ekranem i dostawał pustkę.
      b.scrollIntoView({ block: "center" });
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      let krycie = 1;
      for (let p: Element | null = b; p; p = p.parentElement) {
        krycie *= Number(getComputedStyle(p).opacity);
      }
      return { x, y, krycie, trafia: document.elementFromPoint(x, y) === b };
    });
    sprawdz(`${gdzie} w strzałkę da się trafić palcem, widząc ją`,
      cel !== null && cel.trafia && cel.krycie > 0.9,
      cel ? `krycie ${cel.krycie}, pod palcem ${cel.trafia ? "strzałka" : "co innego"}`
        : "nie ma strzałek");

    const przed = await s.locator("table.sloty td.cwiczenie select").first().inputValue();
    if (cel) await s.touchscreen.tap(cel.x, cel.y);
    await s.waitForTimeout(900);
    const po = await s.locator("table.sloty td.cwiczenie select").first().inputValue();
    sprawdz(`${gdzie} dotknięcie strzałki przestawia ćwiczenie`, przed !== po,
      `${przed || "—"} → ${po || "—"}`);

    // „0 z 2 + 1 zaczęty" łamało się na iPadzie na trzy linijki w wąskiej
    // kolumnie, a „+" czytał się jak dodawanie. Otwieramy cykl, w którym
    // klient ocenił ćwiczenie bez „Zakończ trening" — zaczęty tydzień jest
    // tam na pewno.
    await s.goto(`${adres}/?plan=${plan}`, { waitUntil: "networkidle" });
    await s.waitForSelector("#lista-klientow .pozycja", { timeout: 10000 });
    await s.locator("#lista-klientow .pozycja", { hasText: klient })
      .getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-klient:not(.ukryty)", { timeout: 10000 });
    await s.locator("#lista-cykli .pozycja", { hasText: "zaczęty" })
      .getByRole("button", { name: "Otwórz" }).first().click();
    await s.waitForSelector("#ekran-plan:not(.ukryty)", { timeout: 10000 });
    await s.waitForTimeout(600);
    const realizacja = await s.evaluate(() => [...document.querySelectorAll(
      "#realizacja .wiersz-miary .wartosc")].map((e) => ({
      tekst: (e as HTMLElement).innerText,
      linie: Math.round(e.getBoundingClientRect().height
        / parseFloat(getComputedStyle(e).lineHeight || "16")),
    })));
    const zaczety = realizacja.find((x) => x.tekst.includes("zaczęt"));
    sprawdz(`${gdzie} realizacja: zaczęty tydzień w jednej linii, bez „+”`,
      !!zaczety && zaczety.linie <= 1 && !zaczety.tekst.includes("+"),
      zaczety ? `„${zaczety.tekst.replace(/\n/g, "⏎")}" · ${zaczety.linie} linii`
        : "brak zaczętego tygodnia");
  } finally {
    console.log(bledy.length
      ? `  błędy ${gdzie}: ${JSON.stringify(bledy.slice(0, 2))}`
      : `  błędów ${gdzie}: brak`);
    doliczBledy(bledy.length);
    await kontekst.close();
  }
}
