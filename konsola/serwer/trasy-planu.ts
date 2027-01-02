/**
 * Jeden plan trenera — `/api/plany/ID` i jego akcje. Usunięcie planu, eksport
 * arkusza, tłumaczenie i propozycje AI są w `serwer.ts`.
 */
import type { SlotPlanu } from "../../silnik/src/plan.ts";
import { liczbaTygodni, numerRoboczy, tygodnieRobocze } from "../../silnik/src/tygodnie.ts";
import { bladKsztaltuPlanu, bladDatyStartu } from "../ksztalt-planu.ts";
import { sprawdzModuly } from "../ksztalt-modulow.ts";
import { rozwiaz1RM } from "../../silnik/src/rpe.ts";
import { przesunCiezaryWidelek } from "../widelki-wyniki.ts";
import { noweSerieMaksymalne, oneRMNaZmiane, podglad1RM } from "../zmiana-1rm.ts";
import { zastosujSzablon } from "../../silnik/src/szablony-planow.ts";
import { dobierzCwiczenia } from "../../silnik/src/dobor-cwiczen.ts";
import { SZABLONY_BASE44 } from "../../silnik/src/dane/szablony.ts";
import { powtorzeniaOdT1, skopiujTydzien, zastosujProgresje } from "../../silnik/src/progresja.ts";
import * as magazyn from "../magazyn.ts";
import { sprawdzTlumaczenia } from "../plan-po-angielsku.ts";
import { tekst } from "./wartosci.ts";
import { podgladWidelek, ustawWidelki } from "../widelki-wyniki.ts";
import { katalog } from "../../silnik/src/katalog.ts";
import { wyczyscUstawieniaCwiczenia } from "../public/reset-cwiczenia.js";
import { DALEJ, type Wynik, type Zadanie } from "./zadanie.ts";
import { obrazPlanu, jezykPlanu } from "./obraz-planu.ts";

/** Nazwa planu z konsoli: tekst do 60 znaków, pusta = bez nazwy. */
const NAZWA_PLANU_MAKS = 60;

/** Trasa jednego planu: sprawdzone, że plan istnieje i należy do trenera. */
type ZadaniePlanu = Zadanie & { id: string | undefined; zapisany: magazyn.ZapisanyPlan; akcja: string | undefined };

/** Odczyt, zapis i akcje planu; plan i akcję ustala `serwer.ts`. */
export async function trasyPlanu(
  { req, res, trenerId, json, blad, cialo, id, zapisany, akcja }: ZadaniePlanu,
): Promise<Wynik> {
  if (!akcja && req.method === "GET") return json(res, obrazPlanu(zapisany));

  /**
   * Plan po angielsku (27.10.2026) — okienko „Link dla klienta”: język
   * i tłumaczenia tekstów trenera, które klient zobaczy (rozgrzewka,
   * polskie nazwy ćwiczeń). Osobno od zapisu planu: nie czeka na
   * zatwierdzenie i nie zmienia „zmieniony”.
   */
  if (akcja === "/jezyk" && req.method === "GET") return json(res, jezykPlanu(zapisany));
  // Nazwa planu (06.11.2026) — bez wersji roboczej, patrz `ustawNazwePlanu`.
  if (akcja === "/nazwa" && req.method === "PUT") {
    const { nazwa } = await cialo(req);
    if (nazwa != null && typeof nazwa !== "string") return blad(res, "Nazwa planu musi być tekstem.");
    const tekst = String(nazwa ?? "").replace(/\s+/g, " ").trim();
    if (tekst.length > NAZWA_PLANU_MAKS) return blad(res, `Nazwa planu — najwyżej ${NAZWA_PLANU_MAKS} znaków.`);
    magazyn.ustawNazwePlanu(trenerId, zapisany.id, tekst);
    return json(res, obrazPlanu(magazyn.wczytaj(trenerId, zapisany.id)!));
  }
  if (akcja === "/jezyk" && req.method === "PUT") {
    const c = await cialo(req);
    if (c.jezyk !== "pl" && c.jezyk !== "en") return blad(res, "Język: pl albo en.");
    const tlumaczenia = sprawdzTlumaczenia(c.tlumaczenia ?? zapisany.tlumaczenia);
    if ("blad" in tlumaczenia) return blad(res, tlumaczenia.blad);
    magazyn.ustawJezyk(trenerId, zapisany.id, c.jezyk, tlumaczenia);
    return json(res, jezykPlanu(magazyn.wczytaj(trenerId, zapisany.id)!));
  }

  if (!akcja && req.method === "PUT") {
    const zmiany = await cialo(req);

    // Rozsypanie całego ciała na zapisany plan znaczyło, że żądanie mogło
    // podmienić **cokolwiek** — właściciela planu, datę utworzenia, a nawet
    // historię wykonań klienta. Tu zmienia się dokładnie to, co trener
    // zmienia z ekranu; reszta pochodzi z bazy.
    const status = zmiany.status ?? zapisany.status;
    if (!magazyn.STATUSY_PLANU.includes(status)) {
      return blad(res, `Status musi być jednym z: ${magazyn.STATUSY_PLANU.join(", ")}`);
    }
    const bladDaty = bladDatyStartu(zmiany.dataStartu);
    if (bladDaty) return blad(res, bladDaty);

    // `plan` nieobecny znaczy „nie ruszaj planu"; `plan: null` znaczy, że
    // ktoś przysłał coś, co planem nie jest — i musi o tym usłyszeć,
    // zamiast dostać ciche 200 i przekonanie, że zapisał.
    /**
     * Wyścig o ten sam plan.
     *
     * Trener otwiera plan, a klient w tym czasie ocenia trening na siłowni.
     * Ocena idzie do bazy i podnosi ciężar w kolejnym tygodniu. Potem
     * trener zapisuje swoją kopię — sprzed oceny — i **ocena znika**,
     * a ciężar wraca do poprzedniego. Cicho: w „Realizacji" ocena dalej
     * widnieje, bo tam czyta się z historii wykonań, a nie z planu.
     *
     * Znacznik `zmieniony` mówi, na czym trener oparł swoją wersję. Gdy
     * baza ma coś nowszego, zapis nie przechodzi — a konsola dostaje
     * świeży plan w odpowiedzi, żeby móc pogodzić jedno z drugim bez
     * pytania trenera o cokolwiek.
     */
    if (zmiany.zmieniony && zmiany.zmieniony !== zapisany.zmieniony) {
      return json(res, {
        blad: "Plan zmienił się w międzyczasie — pewnie klient właśnie ocenił trening.",
        aktualny: obrazPlanu(zapisany),
      }, 409);
    }

    const plan = "plan" in zmiany ? zmiany.plan : zapisany.plan;
    // Silnik zakłada, że dostaje plan — i ma prawo zakładać, bo jest czystą
    // matematyką. Sprawdzenie, czy to naprawdę plan, należy do granicy.
    const bladKsztaltu = bladKsztaltuPlanu(plan);
    if (bladKsztaltu) return blad(res, bladKsztaltu);

    const zaktualizowany = magazyn.zapisz({
      ...zapisany,
      plan,
      status,
      dataStartu: zmiany.dataStartu ?? null,
    });
    return json(res, obrazPlanu(zaktualizowany));
  }

  if (akcja === "/kopia" && req.method === "POST") {
    const { wersja } = await cialo(req);
    const nowaWersja = Number(wersja) || zapisany.wersja + 1;
    const kopia = magazyn.kopiaJakoNowaWersja(zapisany, nowaWersja);
    if (magazyn.wczytaj(trenerId, kopia.id)) {
      return blad(res, `Plan „${kopia.id}" już istnieje`);
    }
    return json(res, obrazPlanu(magazyn.zapisz(kopia)), 201);
  }

  /*
   * Szablon z Base44 rozpisuje plan od nowa: dni, numerację, kategorie
   * i TOP SET; ćwiczenia wybiera trener. Plan, w którym
   * klient już coś wpisał, jest historią: szablon przepisałby jego wpisy
   * pod inne pozycje. Wtedy odmowa i rada: nowa wersja planu.
   */
  if (akcja === "/szablon" && req.method === "POST") {
    const { szablonId } = await cialo(req);
    const szablon = SZABLONY_BASE44.find((s) => s.id === szablonId);
    if (!szablon) return blad(res, "Nie ma takiego szablonu");
    if ((zapisany.wykonania ?? []).length > 0) {
      return blad(res, "Klient ma już wpisy w tym planie — szablon rozpisałby go od nowa. "
        + "Zrób nową wersję planu i tam wstaw szablon.", 409);
    }
    return json(res, obrazPlanu(magazyn.zapisz({
      ...zapisany, plan: zastosujSzablon(zapisany.plan, szablon),
    })));
  }

  /*
   * Dobór ćwiczeń jednym kliknięciem (trener, 02.10.2026) — do kategorii
   * ze szkieletu, regułą z Base44 (`dobor-cwiczen.ts`). Domyślnie tylko
   * puste pozycje; „od nowa” losuje wszystkie, ale nie te, przy których
   * klient już coś zapisał — to historia, nie plan.
   */
  if (akcja === "/dobierz" && req.method === "POST") {
    const { odNowa } = await cialo(req);
    const zHistoria = new Set((zapisany.wykonania ?? []).map((w) => w.positionId));
    for (const slot of zapisany.plan.sloty) {
      if (Object.values(slot.tygodnie ?? {}).some((p) => p?.feedback !== undefined
          || p?.topSetKlienta !== undefined || p?.ciezarKlienta !== undefined)) {
        zHistoria.add(slot.positionId);
      }
    }
    const wynik = dobierzCwiczenia(zapisany.plan, { odNowa: odNowa === true, zablokowane: zHistoria });
    // Inne ćwiczenie zaczyna bez uwagi i opcji starego; TOP SET należy do pozycji z szablonu.
    const stareId = new Map(zapisany.plan.sloty.map((s) => [s.positionId, s.cwiczenieId]));
    for (const s of wynik.plan.sloty) {
      const stare = stareId.get(s.positionId);
      if (stare && s.cwiczenieId !== stare) wyczyscUstawieniaCwiczenia(wynik.plan, s, { topSet: false });
    }
    const zablokowane = odNowa === true
      ? zapisany.plan.sloty.filter((s) => s.kategoriaSzkieletu && s.cwiczenieId && zHistoria.has(s.positionId)).length
      : 0;
    return json(res, {
      ...obrazPlanu(magazyn.zapisz({ ...zapisany, plan: wynik.plan })),
      dobor: { dobrane: wynik.dobrane.length, bezKandydata: wynik.bezKandydata, zablokowane },
    });
  }

  if (akcja === "/przenies" && req.method === "POST") {
    const { positionId, kierunek } = await cialo(req);
    const plan = zapisany.plan;
    const indeks = plan.sloty.findIndex((s) => s.positionId === positionId);
    if (indeks === -1) return blad(res, "Nie ma takiego slotu");

    const slot = plan.sloty[indeks]!;
    const wDniu = plan.sloty.filter((s) => s.dzien === slot.dzien);
    const pozycjaWDniu = wDniu.indexOf(slot);
    const cel = wDniu[pozycjaWDniu + (kierunek === "gora" ? -1 : 1)];
    if (!cel) return blad(res, "Nie ma dokąd przenieść");

    // Zamieniamy TREŚĆ slotów, nie całe wiersze — position_id i Lp. należą
    // do miejsca w planie, nie do ćwiczenia. Dokładnie tak, jak w arkuszu
    // przenosi się tylko widoczny zakres komórek.
    // Uwaga trenera (30.10.2026) dotyczy ćwiczenia — idzie razem z nim.
    // Tak samo „G”, „S”, „R”, „±” i stan sprzed „↗” (30.10.2026). To
    // ustawienia „tego jednego ćwiczenia”, a trasa powstała przed nimi
    // i ich nie znała: zostawały na starym wierszu i liczyły ćwiczenie,
    // które weszło na jego miejsce. „G” też — od 16.10.2026 reguła boju
    // nie patrzy na pozycję (`bojGlownySlotu`), a 🗑 zdejmuje je wszystkie
    // razem z ćwiczeniem.
    const tresc = ({ cwiczenieId, kategoriaSzkieletu, tygodnie, uwaga, bojGlowny, bojSilowy, trybCiezaru,
      przesunieciePowtorzen, przedRpeRosnacym, widelki, przedWidelkami }: SlotPlanu) => ({ cwiczenieId, kategoriaSzkieletu, tygodnie,
      uwaga, bojGlowny, bojSilowy, trybCiezaru, przesunieciePowtorzen, przedRpeRosnacym,
      widelki, przedWidelkami });
    const trescA = tresc(slot);
    const trescB = tresc(cel);
    Object.assign(slot, trescB);
    Object.assign(cel, trescA);

    // Pozycja treści po zamianie — dla wszystkiego, co wskazuje ćwiczenie
    // pozycją w tabeli, a nie leży w samym slocie.
    const poZamianie = (p: string) => p === slot.positionId ? cel.positionId
      : p === cel.positionId ? slot.positionId : p;

    // TOP SET (30.10.2026) też należy do ćwiczenia: stoi przed nim, z niego
    // bierze 1RM, a „T” włącza go przy tym ćwiczeniu, przy którym trener go
    // chce. Zostawiony na miejscu stawał przed ćwiczeniem, które weszło,
    // i liczył się z jego 1RM. Idą wszystkie wpisy, także wyłączone:
    // ponowne „T” przywraca RPE tygodni zapisane przy ćwiczeniu. Dzień
    // się nie zmienia.
    for (const top of plan.topSety ?? []) top.slotPositionId = poZamianie(top.slotPositionId);

    /**
     * Razem z ćwiczeniem przenosi się to, co klient przy nim zapisał.
     *
     * Wpisy klienta są kluczowane pozycją w tabeli, a nie ćwiczeniem —
     * i zostawione na miejscu rozrywały ocenę na pół. Sprawdzone: po
     * przestawieniu przysiadu w dół klient widział „wykonane 100 kg × 4"
     * przy wiosłowaniu zadanym na 52,5 kg, a przy samym przysiadzie —
     * odczucie bez ciężaru. Parametry tygodni przenosimy wyżej z dokładnie
     * tego samego powodu; wykonania po prostu o tym zapomniano.
     */
    const wykonania = (zapisany.wykonania ?? []).map((w) => ({ ...w, positionId: poZamianie(w.positionId) }));

    return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan, wykonania },
      { przestawienie: [slot.positionId, cel.positionId] })));
  }

  // Wersja robocza (10.10.2026): zatwierdzenie pokazuje klientowi zmiany
  // trenera, odrzucenie przywraca plan do wersji klienta (z jego wpisami).
  if (akcja === "/zatwierdz" && req.method === "POST") {
    return json(res, obrazPlanu(magazyn.zatwierdzZmiany(zapisany)));
  }
  if (akcja === "/odrzuc" && req.method === "POST") {
    return json(res, obrazPlanu(magazyn.odrzucZmiany(zapisany)));
  }

  // „Resetuj plan” (10.10.2026): klient zaczyna cykl od pierwszego treningu.
  // Konsola pyta o potwierdzenie i mówi, co zniknie; tu tylko granica.
  if (akcja === "/reset" && req.method === "POST") {
    const { dataStartu } = await cialo(req);
    if (dataStartu !== undefined) {
      const bladDaty = bladDatyStartu(dataStartu);
      if (bladDaty) return blad(res, bladDaty);
    }
    return json(res, obrazPlanu(magazyn.resetujPostep(trenerId, id!, dataStartu)!));
  }

  // Link należy do klienta, nie do planu — raz wysłany działa przez
  // kolejne cykle i sam pokazuje aktualny. Ten adres zostaje przy planie,
  // bo trener klika go z ekranu planu; działa na jego kliencie.
  if (akcja === "/link" && req.method === "POST") {
    const osoba = magazyn.wczytajKlienta(trenerId, zapisany.klientId);
    if (!osoba) return blad(res, "Nie ma takiego klienta", 404);
    const token = osoba.token ?? magazyn.nowyToken();
    magazyn.zapiszKlienta({ ...osoba, token });
    return json(res, {
      token,
      sciezka: `/k/${token}`,
      // Szkic nie pokazuje się klientowi — o tym trzeba powiedzieć od razu,
      // bo inaczej trener wysyła link do pustej strony.
      widocznyPlan: magazyn.aktywnyPlan(trenerId, zapisany.klientId)?.id ?? null,
    });
  }

  if (akcja === "/link" && req.method === "DELETE") {
    const osoba = magazyn.wczytajKlienta(trenerId, zapisany.klientId);
    if (osoba) magazyn.zapiszKlienta({ ...osoba, token: undefined });
    return json(res, { uniewazniony: true });
  }

  /**
   * Wypełnienie sześciu tygodni progresją z szablonu 5.18 albo
   * rozprowadzenie jednego tygodnia na pozostałe.
   *
   * Wartości lądują w planie **wprost** i są widoczne w polach — nie ma tu
   * ukrytej domyślności. To ta sama zasada, po której eksport wpisuje do
   * arkusza liczby policzone, a nie puste komórki.
   */
  if (akcja === "/tygodnie" && req.method === "POST") {
    const { tryb, zrodlo, positionId, t1, widelki = null } = await cialo(req);
    if (tryb === "progresja") {
      return json(res, obrazPlanu(magazyn.zapisz({
        ...zapisany, plan: zastosujProgresje(zapisany.plan),
      })));
    }
    // Po zmianie „Części planu" — tylko boje główne (27.09.2026).
    if (tryb === "progresja-bojow") {
      return json(res, obrazPlanu(magazyn.zapisz({
        ...zapisany, plan: zastosujProgresje(zapisany.plan, undefined, { tylkoBoje: true }),
      })));
    }
    if (tryb === "kopiuj") {
      const tydzien = Number(zrodlo);
      if (numerRoboczy(tydzien) === null || !tygodnieRobocze(zapisany.plan).includes(tydzien as 1)) {
        return blad(res, `Podaj tydzień od 1 do ${liczbaTygodni(zapisany.plan)}`);
      }
      // Bez wskazanego ćwiczenia kopiowanie objęłoby cały plan — czyli
      // zrobiłoby sześć identycznych tygodni. To nie jest coś, co komuś
      // wychodzi przez przypadek, więc wymagamy wskazania wprost.
      const slot = tekst(positionId);
      if (!slot) return blad(res, "Podaj ćwiczenie do skopiowania (positionId).");
      if (!zapisany.plan.sloty.some((s) => s.positionId === slot && s.cwiczenieId)) {
        return blad(res, "Nie ma takiego ćwiczenia w planie.");
      }
      return json(res, obrazPlanu(magazyn.zapisz({
        ...zapisany, plan: skopiujTydzien(zapisany.plan, tydzien as 1, slot),
      })));
    }
    // „±” (19.10.2026) — powtórzenia ćwiczenia od T1, wg jego progresji.
    if (tryb === "powtorzenia-od-t1") {
      if (t1 !== null && !Number.isInteger(t1)) return blad(res, "Wpisz liczbę całkowitą.");
      const wynik = powtorzeniaOdT1(zapisany.plan, tekst(positionId), t1);
      if ("blad" in wynik) return blad(res, wynik.blad);
      return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan: wynik })));
    }
    // „W” (26.12.2026) — widełki: `widelki: { od, do, startKg }` włącza albo zmienia, `null` wyłącza.
    if (tryb === "widelki") {
      if (widelki !== null && (typeof widelki !== "object" || Array.isArray(widelki))) return blad(res, "Podaj zakres powtórzeń „od–do”.");
      const wynik = ustawWidelki(zapisany.plan, zapisany.wykonania ?? [], tekst(positionId), widelki);
      if ("blad" in wynik) return blad(res, wynik.blad);
      return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan: wynik })));
    }
    return blad(res, "Nieznany tryb — „progresja”, „progresja-bojow”, „kopiuj”, „powtorzenia-od-t1” albo „widelki”.");
  }

  if (akcja === "/widelki-podglad" && req.method === "POST") {
    const { positionId, widelki } = await cialo(req);
    const p = podgladWidelek(zapisany.plan, zapisany.wykonania ?? [], tekst(positionId), widelki ?? {});
    return "blad" in p ? blad(res, p.blad) : json(res, p);
  }

  if (akcja === "/moduly" && req.method === "PUT") {
    // Jedyna trasa, która brała ciało żądania i zapisywała je w całości.
    // Tekst zamiast sekund zapisywał się z kodem 200 — a potem ekran
    // „Oddech i bieg" po prostu nie pokazywał się klientowi, bo silnik
    // z tekstu nie umie policzyć dawki. Trener widział, że zapisał.
    const sprawdzone = sprawdzModuly(await cialo(req));
    if ("blad" in sprawdzone) return blad(res, sprawdzone.blad);
    return json(res, obrazPlanu(magazyn.zapisz({
      ...zapisany,
      oddech: sprawdzone.oddech ?? zapisany.oddech,
      bieg: sprawdzone.bieg ?? zapisany.bieg,
    })));
  }

  /*
   * Zmiana ciężarów od następnego treningu (18.12.2026) — z „Historii
   * ćwiczenia”. Podgląd: o ile kg (najmniejsze 1RM, przy którym każdy
   * niezrobiony tydzień zmienia się co najmniej o tyle) albo wprost 1RM.
   * Zapis: zrobione tygodnie zostają przy starym 1RM. „zatwierdz” — klient
   * widzi od razu, chyba że czekają inne zmiany trenera (wtedy nie ruszamy).
   */
  if (akcja === "/1rm-podglad" && req.method === "POST") {
    const { cwiczenieId, oneRM, kg } = await cialo(req);
    if (!cwiczenieId) return blad(res, "Brakuje ćwiczenia");
    const wykonania = zapisany.wykonania ?? [];
    // Ćwiczenie w widełkach nie liczy ciężaru z 1RM — „+2,5 kg” idzie wprost w najbliższy tydzień.
    const przesuniety = Number(kg) ? przesunCiezaryWidelek(zapisany.plan, wykonania, cwiczenieId, Number(kg)) : zapisany.plan;
    const wWidelkach = przesuniety !== zapisany.plan
      && przesuniety.sloty.some((s, i) => s !== zapisany.plan.sloty[i]);
    const docelowe = Number(kg) ? oneRMNaZmiane(zapisany.plan, wykonania, cwiczenieId, Number(kg))
      ?? (wWidelkach ? rozwiaz1RM(cwiczenieId, zapisany.plan.serieMaksymalne) : null) : Number(oneRM);
    if (wWidelkach) {
      return json(res, { ...podglad1RM(zapisany.plan, wykonania, cwiczenieId, docelowe ?? 0, przesuniety),
        czekajaInneZmiany: Boolean(zapisany.wersjaKlienta) });
    }
    if (!(docelowe! > 0)) return blad(res, Number(kg)
      ? "Tak się nie da — ćwiczenie nie liczy ciężaru z 1RM albo wszystkie tygodnie są już zrobione."
      : "Podaj 1RM w kilogramach.");
    return json(res, { ...podglad1RM(zapisany.plan, wykonania, cwiczenieId, docelowe!),
      czekajaInneZmiany: Boolean(zapisany.wersjaKlienta) });
  }
  if (akcja === "/1rm-od-teraz" && req.method === "POST") {
    const { cwiczenieId, oneRM, zatwierdz, kg } = await cialo(req);
    const teraz1RM = Math.round(rozwiaz1RM(cwiczenieId, zapisany.plan.serieMaksymalne) * 10) / 10;
    const przesuniety = Number(kg) ? przesunCiezaryWidelek(zapisany.plan, zapisany.wykonania ?? [], cwiczenieId, Number(kg)) : null;
    const wWidelkach = przesuniety?.sloty.some((s, i) => s !== zapisany.plan.sloty[i]) ?? false;
    if (!cwiczenieId || (!(Number(oneRM) > 0) && !wWidelkach) || Number(oneRM) > 1000) return blad(res, "Brakuje ćwiczenia albo 1RM");
    const czekalyInne = Boolean(zapisany.wersjaKlienta);
    const plan = structuredClone(wWidelkach ? przesuniety! : zapisany.plan);
    // Zmieniają się same ciężary w widełkach — 1RM i jego opis zostają nietknięte.
    if (!wWidelkach || Number(oneRM) !== teraz1RM) {
      plan.serieMaksymalne = noweSerieMaksymalne(plan, zapisany.wykonania ?? [], cwiczenieId, Number(oneRM));
    }
    let wynik = magazyn.zapisz({ ...zapisany, plan });
    const zatwierdzone = Boolean(zatwierdz) && !czekalyInne && Boolean(wynik.wersjaKlienta);
    if (zatwierdzone) wynik = magazyn.zatwierdzZmiany(wynik);
    return json(res, { zatwierdzone, czeka: Boolean(wynik.wersjaKlienta), czekalyInne });
  }

  // Trener przyjmuje propozycję 1RM. Zapisujemy ją jako serię 1 × ciężar:
  // przy jednym powtórzeniu do odmowy %1RM wynosi 100, więc taki wpis
  // znaczy dokładnie „tyle wynosi 1RM" i przechodzi tą samą drogą,
  // co seria maksymalna z arkusza.
  if (akcja === "/1rm" && req.method === "POST") {
    const { cwiczenieId, oneRM } = await cialo(req);
    if (!cwiczenieId || !(oneRM > 0)) return blad(res, "Brakuje ćwiczenia albo wartości");
    const plan = structuredClone(zapisany.plan);
    plan.serieMaksymalne = [
      ...plan.serieMaksymalne.filter((s) => s.cwiczenieId !== cwiczenieId),
      { cwiczenieId, ciezar: oneRM, powtorzenia: 1 },
    ];
    return json(res, obrazPlanu(magazyn.zapisz({ ...zapisany, plan })));
  }

  return DALEJ;
}
