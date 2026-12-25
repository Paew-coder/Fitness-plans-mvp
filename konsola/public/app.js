/**
 * Konsola trenera — logika interfejsu.
 *
 * Cała matematyka siedzi na serwerze w `silnik/`. Tutaj tylko wyświetlanie
 * i zbieranie zmian: po każdej edycji plan leci do zapisu, wraca przeliczony
 * i odrysowujemy analizę. Dokładnie tak, jak arkusz przelicza się sam.
 */
import {
  $, api, dataKrotko, DNI_TYGODNIA, el, liczba, odmiana, odmianaPominietych, procentZnak, RZYMSKIE,
} from "./wspolne.js";
import {
  obraz, poZapisie, tydzien, ustawObraz, ustawPoZapisie, ustawTydzien, ustawZakladkeProfilu,
} from "./stan.js";
import { podlaczEkrany } from "./nawigacja.js";
import { rysujStresCwiczen } from "./analiza-stresu.js";
import { otworzKlienta, pokazZakladke } from "./kartoteka.js";
import {
  cwiczenia, cwiczenie, dolaczCwiczenie, dopisekWlasnego, KATEGORIE, ustawCwiczenia, ustawCwiczeniaPoId,
  wKategorii, zInnegoPlanu, znakStron,
} from "./katalog-cwiczen.js";
import { pokazLinkKlienta } from "./link-klienta.js";
import { pokazListe } from "./lista-klientow.js";
import { pokazModal, zamknijModal } from "./modal.js";
import { opisHistoriiCwiczenia, opisSerii, szczegolyHistoriiCwiczenia } from "./opis-cwiczenia.js";
import { rysujRealizacje } from "./realizacja.js";
import {
  etykietaTygodnia, jestRoboczy, liczbaTygodni, numerRoboczy, numerTygodnia, ostatniRoboczy, tNr,
  TYDZIEN_DELOADU, TYDZIEN_MAKSOW, TYGODNI_MAX, TYGODNI_MIN, tygodniePlanu, tygodnieRobocze,
  wszystkichTygodni, wyliczonyTydzienNr,
} from "./tygodnie-planu.js";
import { otworzFormularzCwiczenia } from "./wlasne-cwiczenie.js";
import { opisFilmow, otworzWyszukiwarke, podgladFilmow } from "./wybor-cwiczenia.js";
import { wykresStresu } from "./wykres-stresu.js";
import "./baza-cwiczen.js";

/** Tabela RPE kończy się na piętnastu powtórzeniach — tyle, co POWT_MAX w silniku. */
const MAKS_POWTORZEN_SERII = 15;

/**
 * Dlaczego przy tym ćwiczeniu nie ma serii maksymalnej. Te same zdania, co
 * `dlaczegoBezSeriiMaksymalnej` w silniku — przeglądarka nie importuje modułów
 * silnika, więc jedno powtórzenie jest tu ceną za brak zaplecza budującego.
 */
const POWODY_BEZ_SERII = {
  "masa ciała": "Ćwiczenie na masie ciała — nie ma czego zmierzyć ani dołożyć.",
  "czas": "Ćwiczenie na czas — liczy się utrzymanie pozycji, nie kilogramy.",
  "dystans": "Ćwiczenie na dystans — liczy się odległość, nie kilogramy.",
  "ręczne ustawienie": "Ciężar do tego ćwiczenia ustala się wprost, nie z 1RM.",
};
const POWOD_GUMY = "Ćwiczenie z gumą — opór dobiera się gumą, nie kilogramami.";

let czekaZapis = null;


// ── kto tu jest ────────────────────────────────────────────────────
// Wylogowanie ma sens tylko wtedy, gdy w ogóle było logowanie. W instalacji
// lokalnej bez hasła przycisk byłby ozdobą, która nic nie robi.
(async () => {
  const ja = await api("/api/ja");
  if (ja.tryb !== "hasło") return;
  const przycisk = $("#wyloguj");
  // Konto w dymku, nie w podpisie — „Wyloguj (adres)” rozpychało nagłówek.
  przycisk.title = `Zalogowano: ${ja.email ?? ja.nazwa}`;
  przycisk.classList.remove("ukryty");
  przycisk.onclick = async () => {
    await fetch("/api/wylogowanie", { method: "POST" });
    location.reload();
  };
})();

/**
 * Nazwa planu (06.11.2026, trener: „dodasz mi możliwość edytowania nazwy
 * planu?”). Od razu **zamiast** „Klient 2.0” — w nagłówku planu, na liście
 * cykli, w „Wymaga uwagi” (trener: „od razu niech się zmienia np. na 1.0, bez
 * zachowywania poprzedniej wersji”). Pole `tytul` w planie — `nazwa` każdy
 * plan ma od założenia (imię klienta). Zapis od razu, bez wersji roboczej.
 */
const NAZWA_PLANU_MAKS = 60;
const nazwaZPlanu = (z) => z.plan?.tytul?.trim() || null;
const domyslnaNazwa = (z) => `${z.klient} ${z.wersja}.0`;
const nazwaNaEkranie = (z) => nazwaZPlanu(z) ?? domyslnaNazwa(z);
$("#zmien-nazwe-planu").onclick = () => poZapisieTrenera(async () => {
  const z = obraz.zapisany;
  const wpisana = prompt(`Nazwa planu (do ${NAZWA_PLANU_MAKS} znaków), np. „${z.klient} 1.0” albo „Redukcja zima”.\n`
    + `Puste pole — z powrotem „${domyslnaNazwa(z)}”.`, nazwaNaEkranie(z));
  if (wpisana === null) return;
  // Wpisana nazwa domyślna to brak nazwy — zostaje pusto, ekran i tak ją pokaże.
  const nowa = wpisana.replace(/\s+/g, " ").trim() === domyslnaNazwa(z) ? "" : wpisana;
  try {
    ustawObraz(await api(`/api/plany/${z.id}/nazwa`, { method: "PUT", body: { nazwa: nowa } }));
    Object.assign(historia, { obraz, stan: migawka() });
    rysujPlan();
  } catch (err) {
    alert(err.message);
  }
});


// ── otwieranie i zapis ─────────────────────────────────────────────
async function otworzPlan(id) {
  ustawObraz(await api(`/api/plany/${id}`));
  ustawTydzien(1);
  historia.idPlanu = null;   // otwarty na nowo — cofanie zaczyna się od tego stanu
  rysujPlan();
}

/**
 * Co należy do klienta, a nie do trenera.
 *
 * Oceny treningu i serie maksymalne wpisane z telefonu trafiają do tego samego
 * planu, który trener ma otwarty na ekranie. Gdy oba zapisy się miną, wygrywa
 * ten późniejszy — i kopia trenera, sprzed oceny, kasowała to, co klient
 * właśnie wpisał. Ciężary wracały do poprzednich, bez śladu na ekranie.
 *
 * Serwer odrzuca teraz zapis oparty na nieaktualnej wersji i oddaje świeży
 * plan. Tutaj przenosimy z niego to, co należy do klienta, na to, co trener
 * ma przed sobą — i zapisujemy jeszcze raz. Bez pytania go o cokolwiek, bo
 * nie ma tu żadnej sprzeczności do rozstrzygnięcia: każda strona zmieniała
 * co innego.
 */
function przejmijOdKlienta(mojPlan, swiezyPlan) {
  przepiszWpisyKlienta(mojPlan, swiezyPlan);
  mojPlan.serieMaksymalne = swiezyPlan.serieMaksymalne;
  return mojPlan;
}

/** Oceny, ciężary i TOP SETY klienta z `swiezyPlan` na `mojPlan` — tydzień po tygodniu. */
function przepiszWpisyKlienta(mojPlan, swiezyPlan) {
  const swiezeSloty = new Map(swiezyPlan.sloty.map((s) => [s.positionId, s]));
  for (const slot of mojPlan.sloty) {
    const swiezy = swiezeSloty.get(slot.positionId);
    if (!swiezy) continue;
    // Z T7 i T8 też, i razem z ciężarem, który klient sam wybrał przy
    // „ręcznym ustawieniu", i z jego TOP SETEM — to też jego zapis, nie trenera.
    // Plany do 12 tygodni (22.11.2026): T7–T12 to klucze 9–14.
    for (const t of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14"]) {
      for (const pole of ["feedback", "ciezarKlienta", "topSetKlienta"]) {
        const wartosc = swiezy.tygodnie?.[t]?.[pole];
        if (wartosc === undefined) continue;
        slot.tygodnie ??= {};
        slot.tygodnie[t] ??= {};
        slot.tygodnie[t][pole] = wartosc;
      }
    }
  }
  return mojPlan;
}

/*
 * ── Cofanie zmian w planie (10.10.2026) ─────────────────────────────
 *
 * Trener: „chciałbym móc cofać dodane ćwiczenie — np. klawiszem cofania
 * od razu”. ↶ Cofnij (⌘Z / Ctrl+Z) i ↷ Ponów (⇧⌘Z / Ctrl+Y), do 50 kroków,
 * w obrębie otwartego planu.
 *
 * Krok to stan planu sprzed zmiany (plan, data startu, status). Zmiany
 * z tabeli idą przez `zapiszPozniej` — seria szybkich zmian (pisanie w polu)
 * to jeden krok. Zmiany robione przez serwer (wypełnienie tygodni, szablon,
 * losowanie, asystent, 1RM, status) zmieniają tylko plan, więc też wracają
 * zapisem poprzedniego stanu — `sledzZmianySerwera` łapie je w `rysujPlan`.
 * Wyjątek: ▲▼ przenosi razem ze slotem wykonania klienta, które leżą poza
 * planem — tu krokiem jest przestawienie w drugą stronę.
 *
 * Cofnięcie nigdy nie zabiera tego, co wpisał klient: oceny, jego ciężary
 * i TOP SETY zostają z bieżącego planu.
 */
const historia = {
  idPlanu: null, obraz: null, stan: null, wstecz: [], naprzod: [],
  wSerii: false, numerZapisu: 0, przywracanie: false, zajete: false, opisSerwera: null,
};
const MAKS_KROKOW = 50;
const migawka = () => JSON.stringify({
  plan: obraz.zapisany.plan, dataStartu: obraz.zapisany.dataStartu, status: obraz.zapisany.status,
});

function zacznijHistorie() {
  Object.assign(historia, {
    idPlanu: obraz.zapisany.id, obraz, stan: migawka(), wstecz: [], naprzod: [],
    wSerii: false, opisSerwera: null,
  });
  rysujCofanie();
}

function dopiszKrok(krok) {
  historia.wstecz.push(krok);
  if (historia.wstecz.length > MAKS_KROKOW) historia.wstecz.shift();
  historia.naprzod = [];
  rysujCofanie();
}

/** Następna zmiana przez serwer dostanie ten opis na przycisku „Cofnij”. */
const opiszZmianeSerwera = (opis) => { historia.opisSerwera = opis; };

/** Po `rysujPlan`: czy serwer podmienił plan (szablon, tygodnie, losowanie…)? */
function sledzZmianySerwera() {
  if (!obraz || obraz.zapisany.id !== historia.idPlanu) { zacznijHistorie(); return; }
  if (obraz === historia.obraz) return;
  const teraz = migawka();
  if (teraz !== historia.stan && !historia.wSerii) {
    dopiszKrok({ stan: historia.stan, opis: historia.opisSerwera ?? "zmiana w planie" });
  }
  Object.assign(historia, { obraz, stan: teraz, opisSerwera: null });
}

/** Slot obok w tym samym dniu — tak samo jak liczy serwer w `/przenies`. */
function sasiedniSlot(positionId, kierunek) {
  const sloty = obraz.zapisany.plan.sloty;
  const slot = sloty.find((s) => s.positionId === positionId);
  if (!slot) return null;
  const wDniu = sloty.filter((s) => s.dzien === slot.dzien);
  return wDniu[wDniu.indexOf(slot) + (kierunek === "gora" ? -1 : 1)] ?? null;
}

/** ▲▼ — przestawienie na serwerze; krok do cofnięcia to przestawienie z powrotem. */
async function przestaw(positionId, kierunek, { doHistorii = true } = {}) {
  const cel = sasiedniSlot(positionId, kierunek);
  const slot = obraz.zapisany.plan.sloty.find((s) => s.positionId === positionId);
  ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/przenies`, {
    method: "POST",
    body: { positionId, kierunek },
  }));
  const krok = cel && {
    przestaw: { positionId: cel.positionId, kierunek: kierunek === "gora" ? "dol" : "gora" },
    opis: `${slot?.lp?.replace(/\.$/, "") || "ćwiczenie"} ${kierunek === "gora" ? "wyżej" : "niżej"}`,
  };
  if (doHistorii && krok) dopiszKrok(krok);
  Object.assign(historia, { obraz, stan: migawka() });
  rysujDni();
  rysujAnalize();
  return krok;
}

/** Krok z jednego stosu na drugi: wykonuje go i odkłada krok odwrotny. */
async function przejdz(skad, dokad) {
  if (historia.zajete || !skad.length || !obraz) return;
  const krok = skad.pop();
  historia.zajete = true;
  rysujCofanie();
  try {
    if (krok.przestaw) {
      const odwrotny = await przestaw(krok.przestaw.positionId, krok.przestaw.kierunek, { doHistorii: false });
      if (odwrotny) dokad.push({ ...odwrotny, opis: krok.opis });
    } else {
      dokad.push({ stan: migawka(), opis: krok.opis });
      const zapisany = JSON.parse(krok.stan);
      przepiszWpisyKlienta(zapisany.plan, obraz.zapisany.plan);
      Object.assign(obraz.zapisany, zapisany);
      historia.przywracanie = true;
      try { zapiszPozniej(); } finally { historia.przywracanie = false; }
      Object.assign(historia, { stan: migawka(), wSerii: false });
      rysujPlan();
    }
  } catch (err) {
    skad.push(krok);
    alert(err.message);
  } finally {
    historia.zajete = false;
    rysujCofanie();
  }
}
const cofnij = () => przejdz(historia.wstecz, historia.naprzod);
const ponow = () => przejdz(historia.naprzod, historia.wstecz);

function rysujCofanie() {
  const pasek = $("#cofanie");
  if (!pasek) return;
  const ostatni = historia.wstecz.at(-1);
  pasek.hidden = !historia.wstecz.length && !historia.naprzod.length;
  $("#cofnij").disabled = !ostatni || historia.zajete;
  $("#cofnij-opis").textContent = ostatni?.opis ?? "";
  $("#cofnij").title = ostatni ? `Cofnij: ${ostatni.opis} (⌘Z / Ctrl+Z)` : "Nie ma czego cofnąć";
  $("#ponow").hidden = !historia.naprzod.length;
  $("#ponow").disabled = historia.zajete;
  $("#ponow").title = historia.naprzod.length
    ? `Ponów: ${historia.naprzod.at(-1).opis} (⇧⌘Z / Ctrl+Y)` : "";
}

$("#cofnij").onclick = cofnij;
$("#ponow").onclick = ponow;
document.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const klawisz = e.key.toLowerCase();
  const wstecz = klawisz === "z" && !e.shiftKey;
  const naprzod = (klawisz === "z" && e.shiftKey) || (klawisz === "y" && e.ctrlKey && !e.metaKey);
  if (!wstecz && !naprzod) return;
  if ($("#ekran-plan").classList.contains("ukryty") || !$("#modal").classList.contains("ukryty")) return;
  if (document.querySelector(".wyszukiwarka-tlo, .karta-cw-tlo")) return;
  // W polu tekstowym cofa przeglądarka — to, co się w nim pisało. Lista
  // wyboru i przyciski cofania nie mają, więc tam cofa plan.
  if (e.target.closest?.('textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"])')) return;
  e.preventDefault();
  if (wstecz) cofnij();
  else ponow();
});

function zapiszPozniej(opis = null) {
  if (obraz !== historia.obraz && obraz?.zapisany.id === historia.idPlanu) historia.obraz = obraz;
  if (!historia.przywracanie && !historia.wSerii && historia.stan) {
    dopiszKrok({ stan: historia.stan, opis: opis ?? "zmiana w planie" });
    historia.wSerii = true;
  }
  historia.opisSerwera = null;
  const numer = ++historia.numerZapisu;
  $("#zapis").textContent = "zapisywanie…";
  clearTimeout(czekaZapis);
  czekaZapis = setTimeout(async () => {
    const wyslij = () => api(`/api/plany/${obraz.zapisany.id}`, {
      method: "PUT",
      body: {
        plan: obraz.zapisany.plan,
        dataStartu: obraz.zapisany.dataStartu,
        status: obraz.zapisany.status,
        zmieniony: obraz.zapisany.zmieniony,
      },
    });

    /*
     * Zmiana w trakcie zapisu (12.12.2026). Odpowiedź serwera podmieniała cały
     * plan — także wtedy, gdy trener zdążył w międzyczasie coś zmienić (np.
     * „Od T5” w pytaniu o podmianę) i ta zmiana czeka już na kolejny zapis.
     * Wtedy zostaje plan z ekranu; z odpowiedzi bierzemy tylko znacznik wersji,
     * a resztę przyniesie następny zapis.
     */
    const przyjmij = (odp) => {
      if (numer !== historia.numerZapisu && odp.zapisany.id === obraz.zapisany.id) {
        obraz.zapisany.zmieniony = odp.zapisany.zmieniony;
        return false;
      }
      ustawObraz(odp);
      return true;
    };
    try {
      let przyjeta;
      try {
        przyjeta = przyjmij(await wyslij());
      } catch (err) {
        if (!err.aktualny) throw err;
        // Ktoś nas ubiegł — godzimy obie wersje i próbujemy raz jeszcze.
        obraz.zapisany.plan = przejmijOdKlienta(obraz.zapisany.plan, err.aktualny.zapisany.plan);
        obraz.zapisany.zmieniony = err.aktualny.zapisany.zmieniony;
        przyjeta = przyjmij(await wyslij());
      }
      if (!przyjeta) return;   // następny zapis już czeka — on narysuje wynik
      historia.obraz = obraz;
      // Krok skończony, gdy po nim nic więcej nie czeka na zapis.
      if (numer === historia.numerZapisu) Object.assign(historia, { stan: migawka(), wSerii: false });
      $("#zapis").textContent = "zapisano";
      rysujAnalize();
      rysujDni();
      rysujSerieMax();
      if (poZapisie) { const f = poZapisie; ustawPoZapisie(null); f(); }
    } catch (err) {
      $("#zapis").textContent = `błąd: ${err.message}`;
    }
  }, 350);
}

// Z planu wraca się do kartoteki jego klienta — to jest miejsce, z którego
// się tu przyszło i w którym widać resztę cykli.
$("#wroc").onclick = () => {
  if (obraz?.zapisany.klientId) otworzKlienta(obraz.zapisany.klientId);
  else pokazListe();
};

// ── rysowanie planu ────────────────────────────────────────────────
function rysujPlan() {
  $("#ekran-lista").classList.add("ukryty");
  $("#ekran-klient").classList.add("ukryty");
  $("#ekran-baza").classList.add("ukryty");
  $("#ekran-plan").classList.remove("ukryty");

  const z = obraz.zapisany;
  $("#nazwa-planu").textContent = nazwaNaEkranie(z);
  $("#zmien-nazwe-planu").title = nazwaZPlanu(z)
    ? `Zmień nazwę planu (bez nazwy: „${domyslnaNazwa(z)}”)` : "Zmień nazwę planu";
  $("#status-planu").textContent = z.status;
  $("#status-planu").className = `odznaka ${z.status.replace(/[łą]/g, "l")}`;
  $("#status-wybor").value = z.status;
  // „Zakończ cykl” tylko przy planie, który klient ma teraz (23.11.2026).
  $("#zakoncz-cykl").classList.toggle("ukryty", z.status !== "wysłany");
  $("#tryb-akcesoriow").value = z.plan.trybAkcesoriow;
  $("#czesc-planu").value = z.plan.czescPlanu;
  $("#data-startu").value = z.dataStartu ?? "";
  pokazKoniecCyklu();


  rysujTaby();

  // Odczyt asystenta dotyczy konkretnego planu — przy zmianie planu znika,
  // żeby nikt nie czytał spostrzeżeń o cudzym cyklu.
  if (ostatniOdczytAI !== z.id) {
    ostatniOdczytAI = null;
    if (asystent?.dostepna) $("#ai-wynik").replaceChildren();
  }

  rysujDni();
  rysujAnalize();
  rysujRealizacje();
  rysujPropozycje1RM();
  rysujPorownanie();
  rysujModuly();
  rysujSerieMax(true);
  sledzZmianySerwera();
}

/**
 * Zakładki tygodni i przełączniki tygodni po cyklu.
 *
 * Deload i maksy to decyzja trenera przy konkretnym planie (25.09.2026):
 * deload „jak T6, RPE niżej, bez TOP SETU" (o 1 w skali planu — „spójne
 * z resztą planu"), maksy 1 × 1 @ RPE 10,
 * wszystkie boje jednego dnia, najpierw deload — jak w jego periodyzacji.
 */
function rysujTaby() {
  const plan = obraz.zapisany.plan;
  if (!tygodniePlanu(plan).includes(tydzien)) ustawTydzien(ostatniRoboczy(plan));
  const taby = $("#taby-tygodni");
  taby.replaceChildren();
  for (const t of tygodniePlanu(plan)) {
    const b = el("button", `${t === tydzien ? "aktywny" : ""} ${jestRoboczy(t) ? "" : "po-cyklu"}`,
      etykietaTygodnia(plan, t));
    // Bez `type` przycisk jest przyciskiem wysyłki formularza. Poza formularzem
    // nic to nie robi, ale zostawianie tego przypadkowi nie ma sensu.
    b.type = "button";
    b.onclick = () => { ustawTydzien(t); rysujPlan(); };
    taby.append(b);
  }
  // Liczba tygodni (22.11.2026) — od 4 do 12, pusto = 6.
  const wybor = $("#liczba-tygodni");
  if (wybor.options.length === 0) {
    for (let n = TYGODNI_MIN; n <= TYGODNI_MAX; n++) {
      const o = el("option", "", `${n} ${n < 5 ? "tygodnie" : "tygodni"}`);
      o.value = String(n);
      wybor.append(o);
    }
  }
  wybor.value = String(liczbaTygodni(plan));
  for (const [id, pole, nazwa] of [
    ["#przelacz-deload", "deload", "deload"], ["#przelacz-maksy", "tydzienMaksow", "maksy"],
  ]) {
    const b = $(id);
    b.classList.toggle("aktywny", !!plan[pole]);
    b.textContent = plan[pole] ? `✓ ${nazwa}` : `+ ${nazwa}`;
  }
  opiszZaawansowane(plan);
}

/** Co z „Zaawansowanych” jest włączone — w nagłówku, żeby nic ważnego się nie schowało. */
function opiszZaawansowane(plan) {
  const wlaczone = [plan.deload ? "deload" : null, plan.tydzienMaksow ? "maksy" : null,
    plan.trybAkcesoriow && plan.trybAkcesoriow !== "trzymaj z bloku" ? `akcesoria: ${plan.trybAkcesoriow}` : null].filter(Boolean);
  $("#stan-zaawansowanych").textContent = wlaczone.length ? `· ${wlaczone.join(" · ")}` : "· deload i maksy, akcesoria, wpisz progresję";
  $("#stan-zaawansowanych").classList.toggle("wlaczone", wlaczone.length > 0);
}
// Rozwinięte zostaje rozwinięte (do kolejnego planu też) — w tej przeglądarce.
try { if (localStorage.getItem("konsola-zaawansowane") === "1") $("#zaawansowane-ustawienia").open = true; } catch { /* bez pamięci */ }
$("#zaawansowane-ustawienia").addEventListener("toggle", (e) => {
  try { localStorage.setItem("konsola-zaawansowane", e.target.open ? "1" : "0"); } catch { /* bez pamięci */ }
});

/**
 * Włącza albo wyłącza tydzień po cyklu. Wyłączenie tygodnia, w którym klient
 * już coś wpisał, ukryłoby jego wpisy — więc wtedy pytamy.
 */
function przelaczTydzienPoCyklu(pole, numer) {
  const plan = obraz.zapisany.plan;
  if (plan[pole]) {
    const wpisy = (obraz.zapisany.wykonania ?? []).filter((w) => w.tydzien === numer).length;
    if (wpisy > 0 && !confirm(`Klient ma już ${wpisy} ${wpisy === 1 ? "wpis" : "wpisów"} `
      + "w tym tygodniu. Po wyłączeniu zostaną w bazie, ale nie będzie ich widać. Wyłączyć?")) {
      return;
    }
    plan[pole] = false;
  } else {
    plan[pole] = true;
    ustawTydzien(numer);   // od razu pokaż, co doszło
  }
  rysujTaby();
  pokazKoniecCyklu();
  ustawPoZapisie(() => rysujPlan());
  zapiszPozniej();
}
$("#przelacz-deload").onclick = () => przelaczTydzienPoCyklu("deload", TYDZIEN_DELOADU);

/**
 * Zmiana liczby tygodni (22.11.2026). Trener: „możliwość zmiany ilości
 * tygodni w planie — zarówno nowe plany, jak i edytowanie aktualnych”.
 * Skrócenie niczego nie kasuje: wpisy z ucinanych tygodni zostają w bazie
 * i wracają po wydłużeniu — ale klient i trener przestają je widzieć,
 * więc wtedy pytamy.
 */
$("#liczba-tygodni").onchange = (e) => {
  const plan = obraz.zapisany.plan;
  const n = Number(e.target.value);
  const przed = liczbaTygodni(plan);
  if (!(n >= TYGODNI_MIN && n <= TYGODNI_MAX) || n === przed) return;
  if (n < przed) {
    const ucinane = new Set(tygodnieRobocze(plan).slice(n));
    const wpisy = (obraz.zapisany.wykonania ?? []).filter((w) => ucinane.has(w.tydzien)).length;
    if (wpisy > 0 && !confirm(`Klient ma już ${wpisy} ${wpisy === 1 ? "wpis" : "wpisów"} w T${n + 1}–T${przed}. `
      + "Po skróceniu zostaną w bazie (wrócą po wydłużeniu planu), ale nie będzie ich widać. Skrócić?")) {
      e.target.value = String(przed);
      return;
    }
  }
  if (n === 6) delete plan.tygodni;
  else plan.tygodni = n;
  rysujTaby();
  pokazKoniecCyklu();
  ustawPoZapisie(() => rysujPlan());
  zapiszPozniej(`liczba tygodni: ${n}`);
};
$("#przelacz-maksy").onclick = () => przelaczTydzienPoCyklu("tydzienMaksow", TYDZIEN_MAKSOW);

/**
 * ODDECH i BIEG — dwa kalkulatory towarzyszące planowi siłowemu.
 * Nie dotykają ciężarów ani stresu; liczą się z własnych pól i tyle.
 */
function rysujModuly() {
  const m = obraz.moduly;

  $("#oddech-twot").value = m.oddech.wejscie.twot ?? "";
  $("#oddech-przeciwwskazania").checked = Boolean(m.oddech.wejscie.przeciwwskazania);

  // Pole „któreś z przeciwwskazań" jest twardym zatrzymaniem modułu, a przez
  // pierwsze wersje stało samo — trener musiał z pamięci wiedzieć, co się
  // liczy. Lista przychodzi z silnika, tego samego, który potem zatrzymuje
  // dawkę, więc nie ma jak się rozjechać.
  const lista = $("#oddech-lista");
  if (lista.children.length === 0) {
    lista.replaceChildren(
      ...(m.oddech.przeciwwskazaniaLista ?? []).map((p) => el("li", "", p)));
  }

  const wyOddech = $("#oddech-wynik");
  wyOddech.replaceChildren();
  const d = m.oddech.dawka;
  if (!d) {
    wyOddech.append(el("p", "wskazowka",
      "Wpisz wynik testu TWOT — dawka policzy się sama."));
  } else if (d.zatrzymane) {
    wyOddech.append(el("p", "wskazowka ostrzezenie", `⚠ ${d.brama}`));
  } else {
    wyOddech.append(el("p", "poziom-modulu", `${d.poziom} · ${d.czestotliwosc}`));
    for (const [etykieta, tresc] of [
      ["A — rozgrzewka", d.blokA], ["B — praca", d.blokB], ["C — wyciszenie", d.blokC],
    ]) {
      const w = el("div", "wiersz-modulu");
      w.append(el("span", "etykieta", etykieta), el("span", "tresc", tresc));
      wyOddech.append(w);
    }
    wyOddech.append(el("p", "wskazowka", d.brama));
  }

  const b = m.bieg.wejscie;
  $("#bieg-wiek").value = b.wiek ?? "";
  $("#bieg-hrmax").value = b.hrMaxZmierzone ?? "";
  $("#bieg-dystans").value = b.dystansTestowy ?? "";
  $("#bieg-czas").value = b.czasTestowy ?? "";
  $("#bieg-jednostek").value = b.jednostekWTygodniu ?? "";

  const wyBieg = $("#bieg-wynik");
  wyBieg.replaceChildren();
  if (m.bieg.tygodnie.length === 0) {
    wyBieg.append(el("p", "wskazowka",
      "Podaj liczbę jednostek w tygodniu — reszta wyliczy się sama."));
    return;
  }

  if (m.bieg.hrMax) {
    wyBieg.append(el("p", "poziom-modulu",
      `HR max ${m.bieg.hrMax} ud/min${m.bieg.tempoTestowe ? ` · test ${m.bieg.tempoTestowe} min/km` : ""}`));
  }
  // Tylko tempa, których używa zestaw jednostek — „tempowe (ciągłe)" od
  // 27.09.2026 nie ma swojej jednostki i wisiałoby tu bez sensu.
  const uzyteTempa = new Set(m.bieg.tygodnie.flatMap((t) => t.jednostki.map((j) => j.tempo)));
  for (const t of m.bieg.tempa.filter((x) => uzyteTempa.has(x.klucz))) {
    const w = el("div", "wiersz-modulu");
    w.append(el("span", "etykieta", t.nazwa), el("span", "tresc mono", `${t.tekst} min/km`));
    wyBieg.append(w);
  }

  const tabela = el("table", "sloty bieg");
  const glowa = el("tr");
  for (const n of ["", "jednostka", "czas", "dystans", "tempo", "tętno ≈"]) glowa.append(el("th", "", n));
  const glowica = el("thead");
  glowica.append(glowa);
  tabela.append(glowica);
  const cialo = el("tbody");
  // W tabeli krótka nazwa; pełny opis siedzi w tooltipie, bo w wąskiej
  // kolumnie cały przebieg zawijałby się na pięć linii.
  for (const t of m.bieg.tygodnie) {
    for (const [i, j] of t.jednostki.entries()) {
      const w = el("tr", t.tydzien === 4 ? "odciazenie" : "");
      w.append(el("td", "mono", i === 0 ? `T${t.tydzien}` : ""));
      const typ = el("td", "", j.powtorzen
        ? `${j.etykieta} ${j.powtorzen}×${j.odcinekMin}′`
        : j.etykieta ?? j.typ);
      typ.title = j.opis;
      w.append(typ);
      w.append(el("td", "mono", `${j.minutRazem} min`));
      w.append(el("td", "mono", j.dystansKm === null ? "—" : `≈ ${liczba(j.dystansKm)} km`));
      w.append(el("td", "mono", j.tempoTekst ?? "—"));
      // Bez wieku i bez zmierzonego HR max tętna nie da się policzyć.
      // Pytamy o liczbę, a nie o sam obiekt strefy — ta bywa i pełna,
      // i pusta, i z pustymi wartościami w środku.
      w.append(el("td", "mono",
        j.strefa?.odUd != null ? `${j.strefa.odUd}–${j.strefa.doUd}` : "—"));
      cialo.append(w);
    }
  }
  tabela.append(cialo);
  wyBieg.append(tabela);
  wyBieg.append(el("p", "wskazowka",
    "Tydzień 4 jest celowo lżejszy — to odciążenie, nie błąd. Czas jest zadaniem, " +
    "tempo celem, dystans szacunkiem."));
}

async function zapiszModuly() {
  const liczbaLubNull = (id) => {
    const v = $(id).value.trim();
    return v === "" ? null : Number(v);
  };
  ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/moduly`, {
    method: "PUT",
    body: {
      oddech: {
        twot: liczbaLubNull("#oddech-twot"),
        przeciwwskazania: $("#oddech-przeciwwskazania").checked,
      },
      bieg: {
        wiek: liczbaLubNull("#bieg-wiek"),
        hrMaxZmierzone: liczbaLubNull("#bieg-hrmax"),
        dystansTestowy: liczbaLubNull("#bieg-dystans"),
        czasTestowy: liczbaLubNull("#bieg-czas"),
        jednostekWTygodniu: liczbaLubNull("#bieg-jednostek"),
      },
    },
  }));
  rysujModuly();
}

for (const id of [
  "#oddech-twot", "#oddech-przeciwwskazania", "#bieg-wiek", "#bieg-hrmax",
  "#bieg-dystans", "#bieg-czas", "#bieg-jednostek",
]) {
  $(id).onchange = zapiszModuly;
}

/**
 * Co się zmieniło wobec poprzedniego cyklu.
 *
 * Arkusz widzi jeden plan naraz — to porównanie wymagało otwarcia dwóch
 * plików obok siebie. Karta pokazuje różnice, ale ich nie ocenia: mniej
 * objętości przy powrocie po kontuzji to dokładnie to, co trzeba.
 */
function rysujPorownanie() {
  const karta = $("#karta-porownanie");
  const kontener = $("#porownanie");
  kontener.replaceChildren();

  const p = obraz.porownanie;
  karta.classList.toggle("ukryty", !p);
  if (!p) return;

  kontener.append(el("p", "wskazowka", `Wobec ${p.nazwaPoprzednia}`));

  const zeZnakiem = (z) => z.procent === null ? "—"
    : `${z.procent > 0 ? "+" : ""}${String(z.procent).replace(".", ",")}%`;
  const klasaZmiany = (z) => z.procent === null || Math.abs(z.procent) < 5 ? ""
    : z.procent > 0 ? "wzrost" : "spadek";

  for (const [etykieta, z] of [
    ["obciążenie", p.obciazenie], ["serie", p.serieRazem], ["powtórzenia", p.powtorzeniaRazem],
  ]) {
    const w = el("div", "wiersz-miary");
    w.append(el("span", "etykieta", etykieta));
    w.append(el("span", "tresc mono", `${liczba(z.poprzednio)} → ${liczba(z.teraz)}`));
    w.append(el("span", `wartosc ${klasaZmiany(z)}`, zeZnakiem(z)));
    kontener.append(w);
  }

  // Wzorce pokazujemy tylko te, które się ruszyły — reszta to szum.
  const ruszone = p.wzorce.filter((w) => Math.abs(w.serie.roznica) >= 0.5);
  if (ruszone.length > 0) {
    kontener.append(el("p", "wskazowka", "wzorce ruchu (serie na tydzień)"));
    for (const w of ruszone) {
      const wiersz = el("div", "wiersz-miary");
      wiersz.append(el("span", "etykieta", w.nazwa));
      wiersz.append(el("span", "tresc mono", `${liczba(w.serie.poprzednio)} → ${liczba(w.serie.teraz)}`));
      wiersz.append(el("span", `wartosc ${klasaZmiany(w.serie)}`, zeZnakiem(w.serie)));
      kontener.append(wiersz);
    }
  }

  // Tylko te 1RM, które faktycznie drgnęły — reszta to wiersze bez treści.
  const zmiany1RM = p.cwiczenia.filter((c) => c.zmianaOneRM && c.zmianaOneRM.roznica !== 0);
  if (zmiany1RM.length > 0) {
    kontener.append(el("p", "wskazowka", "1RM na wejściu w cykl"));
    for (const c of zmiany1RM) {
      const wiersz = el("div", "wiersz-miary");
      wiersz.append(el("span", "etykieta-szeroka", c.nazwa));
      wiersz.append(el("span", `wartosc szeroka ${klasaZmiany(c.zmianaOneRM)}`,
        `${liczba(c.oneRMPoprzednio)} → ${liczba(c.oneRMTeraz)} kg`));
      kontener.append(wiersz);
    }
  }

  const nowe = p.cwiczenia.filter((c) => c.stan === "nowe").map((c) => c.nazwa);
  const usuniete = p.cwiczenia.filter((c) => c.stan === "usunięte").map((c) => c.nazwa);
  kontener.append(el("p", "wskazowka",
    `${p.powtorzonych} z ${p.wszystkichTeraz} ćwiczeń wraca z poprzedniego cyklu.`));
  if (nowe.length) kontener.append(el("p", "wskazowka", `nowe: ${nowe.join(", ")}`));
  if (usuniete.length) kontener.append(el("p", "wskazowka", `wypadły: ${usuniete.join(", ")}`));
}

/**
 * 1RM odczytane z tego, co klient faktycznie podnosił.
 *
 * Arkusz umie tylko jedno: seria maksymalna na starcie cyklu — osobny trening,
 * zmęczenie, i po sześciu tygodniach liczba już nieaktualna. Tutaj ta sama
 * liczba wychodzi z serii roboczych. Ale to propozycja: klikasz albo nie.
 */
function rysujPropozycje1RM() {
  const karta = $("#karta-1rm");
  const kontener = $("#propozycje-1rm");
  kontener.replaceChildren();

  const lista = obraz.propozycje1RM ?? [];
  karta.classList.toggle("ukryty", lista.length === 0);
  if (lista.length === 0) return;

  kontener.append(el("p", "wskazowka",
    "Policzone z ciężarów wpisanych przez klienta. Nic nie zmienia się samo."));

  for (const p of lista) {
    const wiersz = el("div", "propozycja");
    const gora = el("div", "propozycja-gora");
    gora.append(el("span", "nazwa", p.nazwa));

    const zmiana = p.zmianaProc === null ? ""
      : ` (${p.zmianaProc > 0 ? "+" : ""}${String(p.zmianaProc).replace(".", ",")}%)`;
    gora.append(el("span", "wartosc",
      `${p.obecne1RM ? `${liczba(p.obecne1RM)} → ` : ""}${liczba(p.oneRM)} kg${zmiana}`));
    wiersz.append(gora);

    // Propozycja z poprzedniego cyklu musi być podpisana. Bez tego trener nie
    // wie, czy patrzy na to, co klient podniósł w tym tygodniu, czy sześć
    // tygodni temu — a to zupełnie inna informacja.
    if (p.zPoprzedniegoCyklu) {
      wiersz.append(el("p", "wskazowka",
        `Z cyklu ${p.zPoprzedniegoCyklu}.0 — ten dopiero się zaczyna.`));
    }

    const bezZera = (n) => liczba(n).replace(",0", "");
    const zrodlo = p.estymaty
      .map((e) => `${bezZera(e.seria.ciezar)}×${e.seria.powtorzenia} @RPE ${bezZera(e.rpeEfektywne)}`)
      .join(" · ");
    wiersz.append(el("p", "wskazowka", zrodlo));

    if (p.ocena.zaufanie === "niskie") {
      wiersz.append(el("p", "wskazowka ostrzezenie", `⚠ ${p.ocena.powod}`));
    }

    const przyjmij = el("button", "", "Przyjmij");
    przyjmij.onclick = async () => {
      opiszZmianeSerwera(`1RM ${cwiczenie(p.cwiczenieId)?.nazwa ?? ""}`.trim());
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/1rm`, {
        method: "POST",
        body: { cwiczenieId: p.cwiczenieId, oneRM: p.oneRM },
      }));
      rysujPlan();
    };
    wiersz.append(przyjmij);
    kontener.append(wiersz);
  }
}


$("#tryb-akcesoriow").onchange = (e) => {
  obraz.zapisany.plan.trybAkcesoriow = e.target.value;
  zapiszPozniej();
};
/**
 * Czy któryś bój główny ma w tygodniach pracy wpisane liczby — z „wpisz
 * progresję" albo ręcznie. Takie liczby wygrywają z częścią planu, więc jej
 * zmiana by ich nie ruszyła.
 */
function bojeZWpisanymiLiczbami() {
  // Pauzowane też — ich progresja zależy od części planu tak jak bój.
  // Dwubój też (16.10.2026) — jego tabela zależy od części.
  return obraz.zapisany.plan.sloty.some((s) => s.cwiczenieId
    && (bojGlowny(s) || liczonyPauza(s) || liczonyDwuboj(s))
    && tygodnieRobocze(obraz.zapisany.plan).some((t) => {
      const p = s.tygodnie?.[t];
      return p && (p.serie != null || p.powtorzenia != null || p.rpe != null || p.procent != null);
    }));
}

$("#czesc-planu").onchange = (e) => {
  obraz.zapisany.plan.czescPlanu = e.target.value;
  /*
   * Pułapka, którą trener nazwał sam (27.09.2026): po „wpisz progresję"
   * liczby boju stoją w polach na stałe, więc zmiana części planu ich nie
   * zmieniała — cz. 2 z liczbami cz. 1. Pytamy; akcesoriów to nie dotyczy,
   * ich serie i RPE są w każdej części takie same, a powtórzenia liczą się
   * same z coeff.
   */
  if (bojeZWpisanymiLiczbami() && confirm(
    "Bój główny (albo ćwiczenie pauzowane) ma wpisane liczby (z „wpisz progresję” albo ręcznie) i nowa część planu ich nie zmieni.\n\n"
    + `Przepisać serie, powtórzenia i RPE boju i pauzowanych progresją „${CZESC_NA_EKRANIE[e.target.value] ?? e.target.value}” `
    + `we wszystkich ${wszystkichTygodni()}?\n\nOK — przepisz. Anuluj — zostaw wpisane.`)) {
    ustawPoZapisie(async () => {
      try {
        opiszZmianeSerwera("progresja bojów");
        ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/tygodnie`, {
          method: "POST", body: { tryb: "progresja-bojow" },
        }));
        rysujPlan();
      } catch (err) {
        alert(err.message);
      }
    });
  }
  zapiszPozniej();
  // Przycisk „S" (bój siłowy) jest tylko w hipertrofii — tabela musi go
  // pokazać albo schować od razu, nie dopiero przy następnym przerysowaniu.
  rysujDni();
};
$("#data-startu").onchange = (e) => {
  obraz.zapisany.dataStartu = e.target.value || null;
  pokazKoniecCyklu();
  zapiszPozniej();
};

/**
 * Data końca cyklu pod polem „Start" — liczona z liczby tygodni planu, bo
 * z deloadem i maksami cykl ma siedem albo osiem tygodni, nie sześć.
 * Pusta data startu to częsta rzecz, a bez niej „wymaga uwagi" nie zgłosi
 * końca cyklu — stąd zdanie, które do jej wpisania zachęca.
 */
function pokazKoniecCyklu() {
  const pole = $("#koniec-cyklu");
  const start = obraz.zapisany.dataStartu;
  const tygodni = tygodniePlanu(obraz.zapisany.plan).length;
  if (!start) {
    pole.textContent = `wpisz datę — zobaczysz koniec cyklu (${tygodni} tyg.)`;
    return;
  }
  // Południe UTC, żeby strefa czasowa nie przesunęła dnia.
  const dzien = (przesuniecie) => {
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + przesuniecie);
    return `${DNI_TYGODNIA[d.getUTCDay()]} ${d.getUTCDate()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  pole.textContent = `koniec: ${dzien(tygodni * 7 - 1)} · ${tygodni} tyg. · T4 od ${dzien(21)}`;
}

function slotPlanu(positionId) {
  return obraz.zapisany.plan.sloty.find((s) => s.positionId === positionId);
}
/* Pasek tygodni przyklejony u góry (11.12.2026) — cień, gdy już stoi przy krawędzi ekranu. */
{
  const pasek = $("#pasek-tygodni");
  const panel = $("#pasek-ustawien");
  const przycisk = $("#pokaz-ustawienia");
  /*
   * „⚙ Cykl · Progresja · Ćwiczenia” na przyklejonym pasku (12.12.2026). Trener:
   * „na tym pasku, który zjechał ze mną, opcja wysunięcia przycisków »cykl«,
   * »progresja«, »ćwiczenia«”. Panel ustawień przesuwa się pod pasek (fixed),
   * a w jego miejscu zostaje odstęp tej samej wysokości — strona nie skacze.
   * Zamyka: ten sam przycisk, Esc, klik obok albo powrót na górę strony.
   */
  let odstep = null;
  const otwarty = () => panel.classList.contains("wysuniety");
  const ustawPolozenie = () => {
    const r = pasek.getBoundingClientRect();
    panel.style.left = `${r.left}px`;
    panel.style.width = `${r.width}px`;
    panel.style.top = `${r.bottom}px`;
    panel.style.maxHeight = `calc(100dvh - ${Math.round(r.bottom)}px - .5rem)`;
  };
  function wysun(tak) {
    if (tak === otwarty()) return;
    if (tak) {
      odstep = document.createElement("div");
      odstep.style.height = `${panel.offsetHeight}px`;
      odstep.style.marginBottom = getComputedStyle(panel).marginBottom;
      panel.before(odstep);
      panel.classList.add("wysuniety");
      ustawPolozenie();
    } else {
      panel.classList.remove("wysuniety");
      for (const k of ["left", "width", "top", "maxHeight"]) panel.style[k] = "";
      odstep?.remove();
      odstep = null;
    }
    pasek.classList.toggle("ustawienia-otwarte", tak);
    przycisk.setAttribute("aria-expanded", String(tak));
  }
  przycisk.addEventListener("click", () => wysun(!otwarty()));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && otwarty() && !document.querySelector(".modal:not(.ukryty)")) wysun(false); });
  document.addEventListener("pointerdown", (e) => {
    if (otwarty() && !panel.contains(e.target) && !pasek.contains(e.target) && !e.target.closest?.(".modal, .wyszukiwarka-tlo, .cofanie")) wysun(false);
  });
  const sprawdz = () => {
    const przyklejony = !$("#ekran-plan").classList.contains("ukryty") && pasek.getBoundingClientRect().top <= 0.5 && window.scrollY > 0;
    pasek.classList.toggle("przyklejony", przyklejony);
    // Z powrotem u góry strony — panel i tak widać na swoim miejscu.
    if (!przyklejony && otwarty()) wysun(false);
    else if (otwarty()) ustawPolozenie();
  };
  addEventListener("scroll", sprawdz, { passive: true });
  addEventListener("resize", sprawdz);
  // Wysokość paska (zawija się na węższym ekranie) — prawa kolumna przykleja się pod nim.
  new ResizeObserver(() => document.documentElement.style.setProperty("--wysokosc-paska-tygodni", `${pasek.offsetHeight}px`))
    .observe(pasek);
}

function slotWyliczony(positionId) {
  return wyliczonyTydzienNr(tydzien)?.sloty.find((s) => s.positionId === positionId);
}

/**
 * Legenda znaków w tabeli planu — widoczna, a nie w dymkach.
 *
 * Znaczenie przycisków » T R i znaczników TS, RPE, ●, ↔, +5% stało dotąd
 * wyłącznie w dymkach po najechaniu myszą. Na iPadzie najechania nie ma, więc
 * nie było go wcale — a trener pracuje na zmianę na laptopie i na iPadzie
 * i na obu ma czytać ten sam plan tak samo. Zwinięcie legendy zostaje
 * zapamiętane: kto ją zna, nie musi jej oglądać przy każdym planie.
 */
const KLUCZ_LEGENDY = "legenda-planu-zwinieta";
function legendaPlanu() {
  const d = el("details", "legenda");
  let zwinieta = false;
  try { zwinieta = localStorage.getItem(KLUCZ_LEGENDY) === "1"; } catch { /* bez pamięci */ }
  d.open = !zwinieta;
  d.append(el("summary", "", "Legenda znaków w tabeli"));
  const lista = el("div", "legenda-lista");
  for (const [znak, opis] of [
    ["▲ ▼", "przenieś ćwiczenie"],
    ["»", "skopiuj parametry tego tygodnia na pozostałe"],
    ["T", "dodaj lub zdejmij TOP SET"],
    ["G", "bój główny — podświetlone, gdy ćwiczenie liczy się jak bój; klik zmienia rolę"],
    ["S", "bój siłowy w hipertrofii — progresja i TOP SET jak w części siłowej"],
    ["R", "licz ciężar akcesorium z RPE"],
    ["↗", "RPE 7,5 → 10 (od T1 do ostatniego tygodnia) przy stałych powtórzeniach — ciężar rośnie z RPE"],
    ["±", "przesuń powtórzenia — wpisujesz T1, pozostałe tygodnie idą o tyle samo (nie przy bojach)"],
    ["TS", "przy numerze: ćwiczenie ma TOP SET"],
    ["RPE", "przy numerze: ciężar liczony z RPE"],
    ["RPE↗", "przy numerze: RPE 7,5 → 10 i stałe powtórzenia"],
    ["powt. +2", "przy numerze: powtórzenia przesunięte względem progresji z planu"],
    ["●", "ciężar wpisany na sztywno — wyczyść pole, żeby wrócić do liczonego"],
    ["↔", "ciężar na stronę"],
    ["⇄", "naprzemienne — powtórzenia łącznie na obie strony, zawsze parzyste"],
    ["+5%", "korekta z ocen klienta"],
  ]) {
    const poz = el("span", "legenda-pozycja");
    poz.append(el("b", "", znak), document.createTextNode(` ${opis}`));
    lista.append(poz);
  }
  d.append(lista);
  d.append(el("p", "legenda-dopisek",
    "Puste pole ciężaru liczy się samo — z 1RM, RPE i ocen klienta."));
  d.append(el("p", "legenda-dopisek",
    "Backspace na liście ćwiczenia albo kategorii — usuwa wybór. ↶ Cofnij (⌘Z) — cofa ostatnią zmianę."));
  d.ontoggle = () => {
    try { localStorage.setItem(KLUCZ_LEGENDY, d.open ? "0" : "1"); } catch { /* bez pamięci */ }
  };
  return d;
}

/*
 * Fokus przez przerysowanie tabeli (10.10.2026). Po każdym zapisie tabela
 * dni rysuje się od nowa i fokus ginął: po Backspace na liście nie dało się
 * od razu wybrać czegoś innego z klawiatury, a Tab między polami gubił się,
 * gdy w połowie przyszła odpowiedź serwera. Pamiętamy wiersz (positionId),
 * komórkę (klasa i kolejność) i pole w komórce — i oddajemy fokus tam samo.
 * iPad bez klawiatury tego nie odczuje: Safari nie otwiera klawiatury
 * ekranowej na fokus spoza dotknięcia.
 */
const POLA_FOKUSU = "input, select, button, textarea";
function zapamietajFokus() {
  const a = document.activeElement;
  const tr = a?.closest?.("#dni tr[data-position]");
  const td = a?.closest?.("td");
  if (!tr || !td) return null;
  const komorki = [...tr.children].filter((k) => k.className === td.className);
  let start = null, koniec = null;
  try { start = a.selectionStart; koniec = a.selectionEnd; } catch { /* pole liczby */ }
  return {
    position: tr.dataset.position, klasa: td.className, komorka: komorki.indexOf(td),
    pole: [...td.querySelectorAll(POLA_FOKUSU)].indexOf(a), tag: a.tagName, wartosc: a.value, start, koniec,
  };
}
function przywrocFokus(f) {
  if (!f || document.activeElement?.closest?.("#dni tr[data-position]")) return;
  const tr = document.querySelector(`#dni tr[data-position="${CSS.escape(f.position)}"]`);
  const td = tr && [...tr.children].filter((k) => k.className === f.klasa)[f.komorka];
  const pole = td && [...td.querySelectorAll(POLA_FOKUSU)][f.pole];
  if (!pole || pole.tagName !== f.tag || pole.disabled) return;
  pole.focus({ preventScroll: true });
  if (f.start !== null && pole.value === f.wartosc) {
    try { pole.setSelectionRange(f.start, f.koniec); } catch { /* pole liczby */ }
  }
}

function rysujDni() {
  const fokus = zapamietajFokus();
  rysujDniBezFokusu();
  przywrocFokus(fokus);
  rysujZmianyKlienta();
}

/*
 * ── Wersja robocza: pasek „Zmiany czekają na zatwierdzenie” (10.10.2026) ──
 *
 * Trener: „jak wprowadzam zmiany, to nie wpływa to na aktualne plany
 * klientów, chyba że to zatwierdzę”. Przy planie, który klient już ma,
 * serwer trzyma jego wersję osobno (`wersja-robocza.ts`), a tu pokazujemy,
 * co czeka, i dajemy dwa wyjścia. Szkic klient i tak nie widzi — tam paska nie ma.
 */
function rysujZmianyKlienta() {
  const pasek = $("#zmiany-klienta");
  const z = obraz?.zmianyDlaKlienta;
  pasek.hidden = !z;
  if (!z) return;
  const od = new Date(z.od);
  const dzis = od.toDateString() === new Date().toDateString();
  $("#zmiany-klienta-opis").textContent = `Klient trenuje na wersji sprzed zmian (czekają od ${dzis ? "" : `${od.toLocaleDateString("pl-PL")} `}`
    + `${od.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}).`;
  $("#zmiany-klienta-liczba").textContent = z.liczba === 0 ? "Pokaż zmiany"
    : `${z.liczba} ${odmiana(z.liczba, ["zmiana", "zmiany", "zmian"])} — pokaż`;
  const lista = $("#zmiany-klienta-lista");
  lista.replaceChildren(...z.zmiany.map((t) => el("li", "", t)),
    ...(z.wiecej ? [el("li", "wskazowka", `…i ${z.wiecej} więcej`)] : []),
    ...(z.liczba === 0 ? [el("li", "wskazowka", "Zmiany w ustawieniach, których lista nie rozpisuje.")] : []));
}

/** Najpierw dokończony zapis trenera — zatwierdzenie ma objąć ostatnią zmianę. */
function poZapisieTrenera(wykonaj) {
  if ($("#zapis").textContent === "zapisywanie…") ustawPoZapisie(wykonaj);
  else wykonaj();
}

/*
 * ── „Resetuj plan” (10.10.2026) ──────────────────────────────────────
 *
 * Trener: „przycisk, który resetuje plan, żeby ktoś mógł zacząć go od
 * początku — z pytaniem o potwierdzenie, żeby nie zrobić tego przypadkiem”.
 * Okno mówi, co dokładnie zniknie (wpisy klienta z tego cyklu) i co zostaje
 * (cały plan trenera). Reset jest ostateczny — historia cofania też startuje
 * od nowa, bo ⌘Z nie przywróciłby wykonań, które leżą poza planem.
 */
const dzisISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dataPL = (iso) => iso ? iso.split("-").reverse().join(".") : "";


/** „⏹ Zakończ cykl” (23.11.2026) — to samo co status „zakończony”, z pytaniem. */
$("#zakoncz-cykl").onclick = () => {
  const wybor = $("#status-wybor");
  wybor.value = "zakończony";
  wybor.onchange({ target: wybor });
};

$("#resetuj-plan").onclick = () => {
  const z = obraz.zapisany;
  const tygodnie = z.plan.sloty.flatMap((s) => Object.values(s.tygodnie ?? {}));
  const oceny = tygodnie.filter((t) => t?.feedback).length;
  const ciezaryKlienta = tygodnie.filter((t) => t?.ciezarKlienta || t?.topSetKlienta).length;
  const kalibracje = z.plan.serieMaksymalne.filter((s) => s.kalibracja).length;
  const wykonan = (z.wykonania ?? []).length;
  const dni = (z.ukonczoneDni ?? []).length;
  const coZniknie = [
    [dni, ["ukończony trening", "ukończone treningi", "ukończonych treningów"]],
    [wykonan, ["zapisane wykonanie ćwiczenia (ciężary, serie)", "zapisane wykonania ćwiczeń (ciężary, serie)", "zapisanych wykonań ćwiczeń (ciężary, serie)"]],
    [oceny, ["ocena klienta", "oceny klienta", "ocen klienta"]],
    [ciezaryKlienta, ["ciężar wybrany przez klienta", "ciężary wybrane przez klienta", "ciężarów wybranych przez klienta"]],
    [kalibracje, ["1RM wyliczone z jego treningu", "1RM wyliczone z jego treningu", "1RM wyliczonych z jego treningu"]],
  ].filter(([n]) => n > 0).map(([n, formy]) => el("li", "", `${n} ${odmiana(n, formy)}`));

  const lista = el("ul", "lista-resetu");
  lista.append(...(coZniknie.length ? coZniknie : [el("li", "", "nic — klient nie ma jeszcze wpisów w tym cyklu")]));
  const dzis = dzisISO();
  const naDzis = el("input");
  naDzis.type = "checkbox";
  naDzis.id = "reset-start-dzis";
  naDzis.checked = !z.dataStartu || z.dataStartu < dzis;
  const etykieta = el("label", "pole-resetu");
  etykieta.append(naDzis, ` Ustaw start na dziś (${dataPL(dzis)})${z.dataStartu ? ` — teraz: ${dataPL(z.dataStartu)}` : ""}`);

  const resetuj = el("button", "niebezpieczny", "↺ Resetuj plan — od początku");
  resetuj.type = "button";
  resetuj.onclick = () => poZapisieTrenera(async () => {
    resetuj.disabled = true;
    try {
      ustawObraz(await api(`/api/plany/${z.id}/reset`, {
        method: "POST", body: naDzis.checked ? { dataStartu: dzis } : {},
      }));
      zamknijModal();
      ustawTydzien(1);
      historia.idPlanu = null;   // reset jest ostateczny — cofanie zaczyna od tego stanu
      rysujPlan();
      $("#zapis").textContent = "plan zresetowany — klient zaczyna od początku";
    } catch (err) {
      alert(err.message);
      resetuj.disabled = false;
    }
  });
  const anuluj = el("button", "", "Anuluj");
  anuluj.type = "button";
  anuluj.onclick = zamknijModal;
  const akcje = el("div", "akcje-modala");
  akcje.append(resetuj, anuluj);

  pokazModal(`Zresetować plan „${nazwaNaEkranie(z)}”?`,
    el("p", "", "Klient zacznie ten plan od pierwszego treningu. Znikną jego wpisy z tego cyklu:"),
    lista,
    el("p", "wskazowka", "Zostaje cały plan: ćwiczenia, serie, powtórzenia, RPE, ciężary wpisane przez Ciebie, "
      + "serie maksymalne i waga klienta." + (obraz.zmianyDlaKlienta ? " Twoje zmiany dalej czekają na zatwierdzenie." : "")),
    // 20.10.2026 — karty zamknięte przez klienta „✕” wracają po resecie.
    el("p", "wskazowka", "Karty z podpowiedziami na górze aplikacji klienta (instrukcja, skąd wziąć "
      + "ciężary, ekran główny) wrócą rozwinięte, także te, które zamknął."),
    etykieta,
    el("p", "wskazowka ostrzezenie", "Tego nie da się cofnąć."),
    akcje);
  $("#modal-zamknij").classList.add("ukryty");   // wyjście jest jedno: „Anuluj”
  anuluj.focus();   // Enter przy otwartym oknie nie może zresetować
};

$("#zatwierdz-zmiany").onclick = () => poZapisieTrenera(async () => {
  try {
    ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/zatwierdz`, { method: "POST" }));
    rysujPlan();
    $("#zapis").textContent = "zatwierdzone — klient widzi zmiany";
  } catch (err) {
    alert(err.message);
  }
});

$("#odrzuc-zmiany").onclick = () => {
  if (!confirm("Odrzucić zmiany? Plan wróci do wersji, którą widzi klient — razem z tym, "
    + "co klient w tym czasie wpisał.\n\n↶ Cofnij (⌘Z) przywróci Twoje zmiany.")) return;
  poZapisieTrenera(async () => {
    try {
      opiszZmianeSerwera("odrzucenie zmian");
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/odrzuc`, { method: "POST" }));
      rysujPlan();
      $("#zapis").textContent = "zmiany odrzucone";
    } catch (err) {
      alert(err.message);
    }
  });
};

function rysujDniBezFokusu() {
  const kontener = $("#dni");
  kontener.replaceChildren();
  const wyliczonyTydzien = wyliczonyTydzienNr(tydzien);
  // Tydzień właśnie włączony — wynik z serwera dojdzie za chwilę.
  if (!wyliczonyTydzien) {
    kontener.append(el("p", "wskazowka", "Przeliczam…"));
    return;
  }
  if (tydzien === TYDZIEN_MAKSOW) {
    rysujTydzienMaksow(kontener, wyliczonyTydzien);
    return;
  }
  kontener.append(legendaPlanu());
  if (tydzien === TYDZIEN_DELOADU) {
    kontener.append(el("p", "wskazowka opis-po-cyklu",
      "Deload: serie i powtórzenia jak w T6, RPE o 1 niżej, bez TOP SETU; przy masie ciała powtórzenia jak w T1. "
      + "Ciężar liczy się z tabeli; każdą liczbę możesz poprawić ręcznie."));
  }

  for (let dzien = 1; dzien <= 5; dzien++) {
    const sloty = obraz.zapisany.plan.sloty.filter((s) => s.dzien === dzien);
    const maCwiczenia = sloty.some((s) => s.cwiczenieId);
    const podsumowanie = wyliczonyTydzien.dni.find((d) => d.dzien === dzien);

    const blok = el("section", "dzien");
    const naglowek = el("div", "dzien-naglowek");
    naglowek.append(el("span", "tytul", `Dzień ${RZYMSKIE[dzien - 1]}`));
    if (maCwiczenia && podsumowanie) {
      naglowek.append(el("span", "suma",
        `${podsumowanie.serie} serii · ${podsumowanie.powtorzenia} powt. · stres ${liczba(podsumowanie.stresCalkowity)}`));
    }
    blok.append(naglowek);
    if (maCwiczenia) blok.append(edytorRozgrzewki(dzien));

    /*
     * TOP SET — pasek nad tabelą, jak wiersz TOP SET w arkuszu.
     *
     * Pokazuje się tylko wtedy, gdy trener TOP SET faktycznie dodał. Dawniej
     * wisiał w każdym dniu z wyłączoną kratką, a ćwiczenie brał na sztywno
     * z pierwszego wiersza. Teraz ćwiczenie wskazuje trener przyciskiem „T"
     * przy dowolnym wierszu, a tutaj zostaje to, czym pasek ma być: nazwa,
     * RPE i ciężar.
     */
    // Pasek na każdy TOP SET dnia, w kolejności tabeli — od 27.09.2026 może
    // ich być kilka (A1 i B1 w Rozbudowanym). Dwa wpisy przy jednym ćwiczeniu
    // liczą się raz, tak samo jak w silniku.
    const kolejnosc = new Map(sloty.map((s, i) => [s.positionId, i]));
    const topyDnia = (obraz.zapisany.plan.topSety ?? [])
      .filter((t, i, wszystkie) => t.dzien === dzien && t.wlaczony
        && wszystkie.findIndex((x) => x.wlaczony && x.slotPositionId === t.slotPositionId) === i)
      .sort((a, b) => (kolejnosc.get(a.slotPositionId) ?? 999) - (kolejnosc.get(b.slotPositionId) ?? 999));
    // W deloadzie TOP SETU nie ma — pasek z polem RPE sugerowałby, że jest.
    for (const top of (maCwiczenia && jestRoboczy(tydzien) ? topyDnia : [])) {
      const wyliczony = wyliczonyTydzien.topSety.find((t) => t.positionId === top.slotPositionId);
      // Nazwa wprost z planu, nie z wyniku — po kliknięciu „T" ma być widać
      // od razu, a wynik z serwera dojdzie chwilę później razem z ciężarem.
      const zrodlo = slotPlanu(top.slotPositionId);
      const nazwa = cwiczenie(zrodlo?.cwiczenieId)?.nazwa
        ?? wyliczony?.cwiczenie?.nazwa ?? "—";
      const pasek = el("div", "topset");
      /*
       * RPE należy do TYGODNIA, nie do całego cyklu.
       *
       * W arkuszach trenera RPE TOP SETU rośnie o pół stopnia na tydzień —
       * 6 → 6,5 → 7 → 7,5 → 8 w cz.1, o stopień wyżej w cz.2 — a w T1 TOP SETU
       * nie ma wcale. Pole działa więc jak pozostałe pola planu: puste znaczy
       * „liczba z szablonu" i pokazuje ją jako podpowiedź, wpisana wygrywa,
       * wyczyszczenie wraca do szablonu. Dotyczy tygodnia, który stoi na
       * ekranie — tak samo jak serie i powtórzenia niżej.
       */
      // Dwubój (16.10.2026): TOP SET w % 1RM, nie w RPE — to samo pole,
      // inna jednostka i inny wpis w planie (`procentTygodni`).
      const wProcentach = Boolean(zrodlo && liczonyDwuboj(zrodlo));
      const polePlanu = wProcentach ? "procentTygodni" : "rpeTygodni";
      const zSzablonu = wProcentach ? wyliczony?.procent : wyliczony?.rpe;
      const rpe = el("input");
      rpe.type = "number";
      rpe.step = wProcentach ? "1" : "0.5";
      rpe.min = wProcentach ? "20" : "5";
      rpe.max = wProcentach ? "120" : "10";
      rpe.style.width = "4rem";
      rpe.placeholder = zSzablonu != null ? String(zSzablonu) : "—";
      rpe.value = top[polePlanu]?.[tydzien] ?? "";
      rpe.title = wyliczony?.rpe == null
        ? `W ${tNr(tydzien)} szablon nie przewiduje TOP SETU. Wpisz ${wProcentach ? "% 1RM" : "RPE"}, jeśli mimo to ma tu być.`
        : `${wProcentach ? "% 1RM" : "RPE"} w ${tNr(tydzien)}. Puste = z szablonu (${zSzablonu}).`;
      rpe.onchange = () => {
        top[polePlanu] = top[polePlanu] ?? {};
        if (rpe.value === "") delete top[polePlanu][tydzien];
        // RPE TOP SETU co 0,5 jak w tabeli (24.11.2026); % 1RM przy dwuboju bez zmian.
        else top[polePlanu][tydzien] = wProcentach ? Number(rpe.value) : Math.round(Number(rpe.value) * 2) / 2;
        zapiszPozniej();
        rysujDni();
      };
      const usun = el("button", "mikro", "✕");
      usun.title = "Usuń ten TOP SET";
      usun.onclick = () => { top.wlaczony = false; zapiszPozniej(); rysujDni(); };
      pasek.dataset.topset = top.slotPositionId;
      // Co klient zapisał przy TOP SECIE w tym tygodniu (02.10.2026) — sama
      // informacja dla trenera; serie robocze od tego się nie zmieniają.
      const odKlienta = zrodlo?.tygodnie?.[tydzien]?.topSetKlienta;
      const klient = el("span", `topset-klient ${odKlienta?.feedback === "za trudne" ? "trudne"
        : odKlienta?.feedback === "za łatwe" ? "latwe" : ""}`,
        odKlienta ? `klient: ${[odKlienta.feedback,
          odKlienta.kg ? `zrobił ${liczba(odKlienta.kg)} kg` : null].filter(Boolean).join(" · ")}` : "");
      if (odKlienta) klient.title = "Ocena i ciężar TOP SETU wpisane przez klienta w tym tygodniu.";
      pasek.append(el("span", "etykieta", "TOP SET"),
        el("span", "", `${(zrodlo?.lp || "").replace(/\.$/, "")} ${nazwa}`.trim()),
        el("span", "", wProcentach ? "% 1RM" : "RPE"), rpe, klient,
        el("span", "wynik", typeof wyliczony?.ciezar === "number"
          ? `${liczba(wyliczony.ciezar)} kg`
          : (wyliczony?.rpe == null ? `w ${tNr(tydzien)} bez TOP SETU` : (wyliczony?.ciezar || "—"))),
        usun);
      if (wyliczony?.rpe == null) pasek.classList.add("bez-top-setu");
      blok.append(pasek);
    }

    const tabela = el("table", "sloty");
    const glowa = el("thead");
    const wierszNaglowka = el("tr");
    // Klasy nagłówków muszą zgadzać się z komórkami niżej — po nich telefon
    // chowa całe kolumny, których się tam nie czyta.
    for (const [tekst, klasa] of [["Lp.", "lp"], ["Ćwiczenie", ""], ["Szkielet", "szkielet"],
      ["Serie", ""], ["Powt.", ""], ["RPE", "rpe"], ["Ciężar", ""], ["Stres", "stres"]]) {
      const th = el("th", klasa, tekst);
      if (klasa === "stres") th.title = "Stres ćwiczenia w tym tygodniu — całkowity, pod nim centralny (c) i obwodowy (o). Ten sam wzór co w arkuszu.";
      wierszNaglowka.append(th);
    }
    glowa.append(wierszNaglowka);
    tabela.append(glowa);

    const cialo = el("tbody");
    // Puste sloty po ostatnim wypełnionym chowamy — zapas ma nie zaśmiecać
    // widoku. Pozycja z kategorią to jednak część szkieletu, nie zapas: po
    // szablonie cały dzień jest pusty i dotąd widać było samo A1, a w środku
    // dnia puste C2 i D1 wyglądały na pominięte (26.09.2026).
    const ostatniZnaczacy = sloty.map((s) => !!(s.cwiczenieId || s.kategoriaSzkieletu)).lastIndexOf(true);
    for (const [indeks, slot] of sloty.entries()) {
      const pusty = !slot.cwiczenieId;
      if (pusty && indeks > ostatniZnaczacy + 1) continue;

      cialo.append(rysujSlot(slot, pusty));
    }
    tabela.append(cialo);
    blok.append(tabela);
    /*
     * Suma stresu dnia pod tabelą (03.12.2026, trener: „pod każdym dniem
     * treningowym daj mi zsumowane wartości stresu, jakie są w tym dniu”) —
     * całkowity, centralny i obwodowy, z tych samych liczb co kolumna „Stres”.
     */
    const stresy = sloty.filter((s) => s.cwiczenieId).map((s) => slotWyliczony(s.positionId))
      .filter((w) => w?.cwiczenie && w.stres).map((w) => w.stres);
    if (stresy.length) {
      const suma = (k) => stresy.reduce((a, x) => a + (x[k] ?? 0), 0);
      const wiersz = el("div", "suma-stresu-dnia");
      wiersz.title = "Suma stresu wszystkich ćwiczeń tego dnia w wybranym tygodniu — jak kolumna „Stres”.";
      wiersz.append(el("span", "etykieta", `Stres dnia ${RZYMSKIE[dzien - 1]}`),
        el("strong", "", liczba(suma("calkowity"), 2)),
        el("span", "skladowa", `centralny ${liczba(suma("centralny"), 2)}`),
        el("span", "skladowa", `obwodowy ${liczba(suma("obwodowy"), 2)}`));
      blok.append(wiersz);
    }
    kontener.append(blok);
  }
}

/**
 * Tydzień maksów — jeden dzień, 1 × 1 @ RPE 10 w zaznaczonych bojach.
 *
 * Domyślnie zaznaczone są przysiady, wyciskanie leżąc i martwe ciągi z planu
 * (lista od TOP SETU). Trener może odznaczyć albo dołożyć każde ćwiczenie na
 * kilogramy. Wynik klienta wchodzi do nowej wersji planu jako seria
 * maksymalna — dlatego stoi tu obok obecnego 1RM.
 */
function rysujTydzienMaksow(kontener, t8) {
  const plan = obraz.zapisany.plan;
  const blok = el("section", "dzien maksy");
  const naglowek = el("div", "dzien-naglowek");
  naglowek.append(el("span", "tytul", "Dzień maksów"),
    el("span", "suma", "1 × 1 @ RPE 10 · wszystkie boje jednego dnia"));
  blok.append(naglowek);
  blok.append(el("p", "wskazowka opis-po-cyklu",
    "Zaznacz boje do sprawdzenia. Klient robi rozgrzewkę i jedno powtórzenie na maksa. "
    + "Wynik wejdzie do nowej wersji planu jako seria maksymalna."));

  const wybrane = t8.sloty.map((s) => s.cwiczenie.id);
  // Kandydaci: ćwiczenia z T6 (po podmianach), po razie, tylko na kilogramy.
  const kandydaci = [];
  for (const s of wyliczonyTydzienNr(ostatniRoboczy(obraz.zapisany.plan)).sloty) {
    const c = s.cwiczenie;
    if (!c || c.progresja in POWODY_BEZ_SERII || s.ciezar === "guma"
      || kandydaci.some((k) => k.id === c.id)) continue;
    kandydaci.push({ id: c.id, nazwa: c.nazwa, oneRM: s.oneRM, positionId: s.positionId });
  }
  if (kandydaci.length === 0) {
    blok.append(el("p", "wskazowka", "W planie nie ma ćwiczeń na kilogramy do zmaksowania."));
  }

  const tabela = el("table", "sloty maksy");
  const glowa = el("tr");
  for (const [tekst, klasa] of [["", ""], ["Bój", ""], ["1RM teraz", ""], ["Wynik klienta", ""]]) {
    glowa.append(el("th", klasa, tekst));
  }
  tabela.append(el("thead"));
  tabela.firstChild.append(glowa);
  const cialo = el("tbody");
  for (const k of kandydaci) {
    const wiersz = el("tr", wybrane.includes(k.id) ? "wybrany" : "");
    const pole = el("input");
    pole.type = "checkbox";
    pole.checked = wybrane.includes(k.id);
    pole.setAttribute("aria-label", `Maksuj: ${k.nazwa}`);
    pole.onchange = () => {
      // Kolejność prób jak w planie — zwykle przysiad, wyciskanie, martwy.
      plan.cwiczeniaMaksow = kandydaci
        .filter((x) => (x.id === k.id ? pole.checked : wybrane.includes(x.id)))
        .map((x) => x.id);
      zapiszPozniej();
    };
    const zaznacz = el("td", "");
    zaznacz.append(pole);
    const wSlot = t8.sloty.find((s) => s.cwiczenie.id === k.id);
    const oneRM = typeof wSlot?.ciezar === "number" ? wSlot.ciezar : k.oneRM;
    const wynik = (obraz.zapisany.wykonania ?? []).find((w) => w.tydzien === TYDZIEN_MAKSOW
      && w.cwiczenieId === k.id && w.ciezarWykonany);
    wiersz.append(zaznacz, el("td", "cwiczenie", k.nazwa),
      el("td", "ciezar", oneRM ? `${liczba(oneRM)} kg` : "brak 1RM"),
      el("td", "", wynik
        ? `${liczba(wynik.ciezarWykonany)} kg × ${wynik.powtorzeniaWykonane ?? "—"}` : "—"));
    cialo.append(wiersz);
  }
  tabela.append(cialo);
  blok.append(tabela);
  kontener.append(blok);
}

/**
 * Rozgrzewka dnia — opcjonalne miejsce na początek treningu (25.09.2026).
 *
 * Tekst wiersz po wierszu i link do filmu. Ta sama w każdym tygodniu, więc
 * poprawka w T3 zmienia ją wszędzie — dlatego tak stoi w podpowiedzi. Silnik
 * jej nie liczy: nie wchodzi do stresu ani objętości. Dopóki nic nie wpisano,
 * zostaje sam przycisk, żeby pusty formularz nie wisiał przy każdym dniu.
 */
const otwarteRozgrzewki = new Set();
function edytorRozgrzewki(dzien) {
  const plan = obraz.zapisany.plan;
  const obecna = (plan.rozgrzewki ?? []).find((r) => r.dzien === dzien);
  const blok = el("div", "rozgrzewka-trenera");
  if (!obecna && !otwarteRozgrzewki.has(dzien)) {
    const dodaj = el("button", "link", "+ rozgrzewka");
    dodaj.type = "button";
    dodaj.onclick = () => { otwarteRozgrzewki.add(dzien); rysujDni(); };
    blok.append(dodaj);
    return blok;
  }
  const zapisz = () => {
    const tekst = pole.value.replace(/\s+$/, "");
    const film = link.value.trim();
    plan.rozgrzewki = (plan.rozgrzewki ?? []).filter((r) => r.dzien !== dzien);
    if (tekst || film) plan.rozgrzewki.push({ dzien, tekst, ...(film ? { film } : {}) });
    zapiszPozniej();
  };
  blok.append(el("span", "etykieta-rozgrzewki", "Rozgrzewka"));
  const pole = el("textarea");
  pole.rows = 3;
  pole.maxLength = 1000;
  pole.placeholder = "wiersz po wierszu, np.\n5 min rower\n2 × 10 dead bug";
  pole.value = obecna?.tekst ?? "";
  pole.onchange = zapisz;
  const link = el("input");
  link.type = "url";
  link.placeholder = "link do filmu (opcjonalnie)";
  link.value = obecna?.film ?? "";
  link.onchange = zapisz;
  const usun = el("button", "link", "usuń");
  usun.type = "button";
  usun.onclick = () => {
    plan.rozgrzewki = (plan.rozgrzewki ?? []).filter((r) => r.dzien !== dzien);
    otwarteRozgrzewki.delete(dzien);
    zapiszPozniej();
    rysujDni();
  };
  blok.append(pole, link, usun,
    el("small", "podpowiedz-pola", "ta sama w każdym tygodniu · klient widzi ją na początku dnia"));
  return blok;
}

/**
 * Uwaga trenera do ćwiczenia (30.10.2026). Trener: „możliwość dopisania uwagi
 * do ćwiczenia — jeżeli dopisana przy C2, to i na liście, i w panelu ma być
 * widoczna; może nie od razu, ale w formie rozwijanej, żeby nie zajmowała
 * dużo miejsca”. Ta sama w każdym tygodniu; klient widzi ją zwiniętą pod
 * „Uwaga trenera”. Granica długości — `UWAGA_MAKS` w `ksztalt-planu.ts`.
 */
const UWAGA_MAKS = 500;
function edytujUwage(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  const nazwa = cwiczenie(slot.cwiczenieId)?.nazwa ?? slot.cwiczenieId;
  const pole = el("textarea", "pole-uwagi");
  pole.name = "uwaga";
  pole.rows = 4;
  pole.maxLength = UWAGA_MAKS;
  pole.placeholder = "np. Łokcie blisko tułowia, na dole pauza 2 s.";
  pole.value = slot.uwaga ?? "";
  const ustaw = (tekst) => {
    const czysty = tekst.split("\n").map((l) => l.trimEnd()).join("\n").trim();
    zamknijModal();
    if (czysty === (slot.uwaga ?? "")) return;
    if (czysty) slot.uwaga = czysty;
    else delete slot.uwaga;
    zapiszPozniej(`${lp} · ${czysty ? "uwaga dla klienta" : "usunięta uwaga"}`);
    rysujDni();
  };
  const przycisk = (klasa, tekst, akcja) => {
    const b = el("button", klasa, tekst);
    b.type = "button";
    b.onclick = akcja;
    return b;
  };
  const akcje = el("div", "akcje-modala");
  akcje.append(przycisk("glowny", "Zapisz", () => ustaw(pole.value)));
  if (slot.uwaga) akcje.append(przycisk("", "Usuń uwagę", () => ustaw("")));
  akcje.append(przycisk("", "Anuluj", zamknijModal));
  pokazModal(`Uwaga do ${lp}: ${nazwa}`,
    el("p", "wskazowka", "Klient zobaczy ją przy tym ćwiczeniu — na liście i w panelu serii, "
      + "zwiniętą pod „Uwaga trenera” (rozwija ją dotknięciem). Ta sama w każdym tygodniu."),
    pole,
    el("small", "podpowiedz-pola", `do ${UWAGA_MAKS} znaków · Enter — nowa linia`),
    akcje);
  $("#modal-zamknij").classList.add("ukryty");   // wyjście bez zapisu jest jedno: „Anuluj”
  pole.focus();
}

/**
 * Bój główny: pozycja A i ćwiczenie złożone (coeff 1,0). Ta sama reguła,
 * co w silniku — tylko po to, żeby nie pokazywać przycisków, które przy boju
 * i tak nic nie robią.
 */
function bojGlowny(slot) {
  return slot.bojGlowny ?? bojGlownyZReguly(slot);
}
// Ta sama reguła co w silniku (`BOJE`, 16.10.2026): przysiady, martwe ciągi
// i bench — na każdej pozycji; serwer oznacza je na liście ćwiczeń.
function bojGlownyZReguly(slot) {
  return Boolean(cwiczenie(slot.cwiczenieId)?.boj);
}

/**
 * Pauzowane wyciskanie i przysiad — własna progresja z periodyzacji trenera
 * (02.10.2026), na każdej pozycji. Ta sama reguła co w silniku (`pauzaSlotu`):
 * nie, gdy trener ustawił „G”, i nie w hipertrofii bez „S”.
 */
const pauzowane = (slot) => Boolean(cwiczenie(slot.cwiczenieId)?.pauza);
function liczonyPauza(slot) {
  if (!pauzowane(slot) || slot.bojGlowny !== undefined) return false;
  return !planHipertroficzny() || Boolean(slot.bojSilowy);
}

/**
 * Dwubój — rwanie i zarzut (16.10.2026): progresja w % 1RM na każdej pozycji,
 * także w hipertrofii (tam tabela objętościowa). Ta sama reguła co w silniku
 * (`dwubojSlotu`): nie, gdy trener ustawił „G”.
 */
const dwubojowe = (slot) => Boolean(cwiczenie(slot.cwiczenieId)?.dwuboj);
const liczonyDwuboj = (slot) => dwubojowe(slot) && slot.bojGlowny === undefined;

/**
 * RPE 7,5 → 10 (17.10.2026). Trener: „przycisk, który będzie wpisywał
 * w danym ćwiczeniu samo RPE od 1 tygodnia — 7,5, przeskok o 0,5, tak żeby
 * w 6 tygodniu było RPE 10 — i to, że wtedy ciężar liczy się na podstawie RPE”.
 *
 * Wpisuje liczby, a nie ukrytą regułę: trener widzi je w tabeli i może
 * poprawić każdą. Powtórzenia stają się stałe — z T1 (wpisane albo z planu)
 * do tygodni, w których trener nic nie wpisał — bo przy rosnących
 * powtórzeniach rosnące RPE nie podniosłoby ciężaru. Akcesorium dostaje „R”
 * (ciężar z RPE co tydzień, nie trzymany z bloku); bój i pauzowane liczą
 * z RPE i tak.
 *
 * Wyłączenie (19.10.2026, trener: „przy kliknięciu i odkliknięciu powtórzenia
 * zostają zmienione na sztywno tą samą wartością i nie wracają do stanu
 * wyjściowego”) przywraca stan sprzed „↗”, zapamiętany przy włączeniu
 * (`przedRpeRosnacym`): RPE trenera, tryb ciężaru, a powtórzenia wpisane przez
 * przycisk znikają — chyba że trener je potem zmienił.
 */
/**
 * RPE „↗” na tygodnie tego planu (22.11.2026, plany 4–12 tygodni): od 7,5
 * w T1 do 10 w ostatnim, równo, zaokrąglone do 0,5. Przy sześciu — 7,5 → 10 co 0,5.
 */
const rpeRosnace = (plan) => {
  const n = liczbaTygodni(plan);
  return tygodnieRobocze(plan).map((t, i) => [t, Math.round((7.5 + 2.5 * i / (n - 1)) * 2) / 2]);
};
function rpeRosnaceMozliwe(slot) {
  const c = cwiczenie(slot.cwiczenieId);
  return !!c && ["kg", "dodatkowy ciężar"].includes(c.progresja) && !liczonyDwuboj(slot);
}
const maRpeRosnace = (slot) => rpeRosnace(obraz.zapisany.plan).every(([t, rpe]) => slot.tygodnie?.[t]?.rpe === rpe);
function przelaczRpeRosnace(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  slot.tygodnie ??= {};
  if (maRpeRosnace(slot)) {
    const przed = slot.przedRpeRosnacym;
    for (const t of tygodnieRobocze(obraz.zapisany.plan)) {
      const p = slot.tygodnie[t];
      if (!p) continue;
      const rpe = przed?.rpe?.[t];
      if (rpe == null) delete p.rpe;
      else p.rpe = rpe;
      const wpisane = przed?.powtorzenia?.[t];
      if (wpisane !== undefined && p.powtorzenia === wpisane) delete p.powtorzenia;
    }
    if (przed?.trybCiezaru) slot.trybCiezaru = przed.trybCiezaru;
    else delete slot.trybCiezaru;
    delete slot.przedRpeRosnacym;
    zapiszPozniej(`${lp} · bez RPE 7,5 → 10`);
  } else {
    const t1 = wyliczonyTydzienNr(1)?.sloty.find((s) => s.positionId === slot.positionId);
    const powtorzenia = slot.tygodnie[1]?.powtorzenia ?? t1?.powtorzenia;
    const przed = { rpe: {}, powtorzenia: {}, trybCiezaru: slot.trybCiezaru ?? null };
    for (const [t, rpe] of rpeRosnace(obraz.zapisany.plan)) {
      const p = (slot.tygodnie[t] ??= {});
      przed.rpe[t] = p.rpe ?? null;
      p.rpe = rpe;
      if (powtorzenia && p.powtorzenia === undefined) {
        p.powtorzenia = powtorzenia;
        przed.powtorzenia[t] = powtorzenia;
      }
    }
    slot.przedRpeRosnacym = przed;
    if (!bojGlowny(slot) && !liczonyPauza(slot)) slot.trybCiezaru = "licz z RPE";
    zapiszPozniej(`${lp} · RPE 7,5 → 10`);
  }
  rysujDni();
}

/**
 * „±” — powtórzenia całej progresji od T1 (19.10.2026). Trener: „opcja zmiany
 * ilości powtórzeń, w której — w zależności od tego, w jaki sposób progresuje
 * dane ćwiczenie — powtórzenia dopasowują mi się do liczby powtórzeń
 * z 1 tygodnia: ćwiczenie idzie T1–T3 8–10 i T4–T6 8–10, wpiszę w T1 10 —
 * idzie 10–12 i 10–12; idzie T1–T6 10–15, wpiszę 12 — idzie 12–17. Wyjątkiem
 * są ćwiczenia główne z własną periodyzacją”.
 *
 * Okienko podsuwa to, co stoi w T1 — także liczbę, którą trener właśnie wpisał
 * w pole (wtedy wystarczy OK). Liczy serwer (`powtorzeniaOdT1` w silniku):
 * przesunięcie względem progresji z planu, wpisane powtórzenia ustępują.
 * Pierwsza wersja liczyła różnicę od bieżącego T1 — po wpisaniu 6 w pole
 * i „±” z 6 wychodziło zero: „w T2 nadal jest 9 po zmianie, a nie 7”.
 * Puste pole wraca do progresji z planu. Najpierw czeka na zapis tego, co
 * trener właśnie wpisał w tabeli.
 */
function przesuniecieMozliwe(slot) {
  return !!cwiczenie(slot.cwiczenieId) && !bojGlowny(slot) && !liczonyPauza(slot) && !liczonyDwuboj(slot);
}
const zeZnakiemPowt = (n) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
function przesunPowtorzenia(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  const teraz = tygodnieRobocze(obraz.zapisany.plan).map((t) => slot.tygodnie?.[t]?.powtorzenia
    ?? wyliczonyTydzienNr(t)?.sloty.find((s) => s.positionId === slot.positionId)?.powtorzenia);
  if (teraz.some((x) => typeof x !== "number")) return;
  // Na czas (27.10.2026) — te same liczby to sekundy utrzymania.
  const czas = cwiczenie(slot.cwiczenieId)?.progresja === "czas";
  const odpowiedz = prompt(czas
    ? `${lp}: czas T1–T${teraz.length} teraz ${teraz.join(" · ")} s.\n`
      + "Ile sekund w T1? Pozostałe tygodnie ułożą się od tej liczby według progresji ćwiczenia.\n"
      + "Puste pole — powrót do progresji z planu."
    : `${lp}: powtórzenia T1–T${teraz.length} teraz ${teraz.join(" · ")}.\n`
      + "Ile powtórzeń w T1? Pozostałe tygodnie ułożą się od tej liczby według progresji ćwiczenia.\n"
      + "Puste pole — powrót do progresji z planu.",
  String(teraz[0]));
  if (odpowiedz === null) return;
  const t1 = odpowiedz.trim() === "" ? null : Number(odpowiedz.trim().replace(",", "."));
  if (t1 !== null && !Number.isInteger(t1)) {
    alert("Wpisz liczbę całkowitą.");
    return;
  }
  poZapisieTrenera(async () => {
    try {
      opiszZmianeSerwera(t1 === null ? `${lp} · powtórzenia z planu` : `${lp} · powtórzenia od T1 = ${t1}`);
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/tygodnie`, {
        method: "POST",
        body: { tryb: "powtorzenia-od-t1", positionId: slot.positionId, t1 },
      }));
      rysujPlan();
    } catch (err) {
      alert(err.message);
    }
  });
}

/**
 * „G” przy pauzowanym: zwykły bój ↔ progresja pauzowana. Bez trzeciego stanu
 * („akcesorium”) — trener wybrał, że pauzowane liczy się swoją progresją
 * zawsze, a „G” ma tylko robić z niego zwykły bój.
 */
function przelaczBojPauzy(slot) {
  if (slot.bojGlowny === true) delete slot.bojGlowny;
  else slot.bojGlowny = true;
  // Ten sam przełącznik przy dwuboju — procent też należy do jego progresji.
  for (const p of Object.values(slot.tygodnie ?? {})) {
    delete p.serie; delete p.powtorzenia; delete p.rpe; delete p.procent;
  }
  zapiszPozniej();
  rysujDni();
}

/**
 * „G" — bój główny z decyzji trenera, w obie strony (26.09.2026: front squat
 * na B1 u Marka X miał liczyć się jak bój). Zmiana roli czyści serie,
 * powtórzenia i RPE tego ćwiczenia, żeby weszła progresja właściwa nowej
 * roli — stare liczby akcesorium zasłoniłyby progresję boju. Oceny klienta
 * i ciężary wpisane ręcznie zostają.
 */
function przelaczBojGlowny(slot) {
  const nowy = !bojGlowny(slot);
  if (nowy === bojGlownyZReguly(slot)) delete slot.bojGlowny;
  else slot.bojGlowny = nowy;
  // Akcesorium nie bywa bojem siłowym — znacznik odchodzi razem z rolą.
  if (!nowy) delete slot.bojSilowy;
  for (const p of Object.values(slot.tygodnie ?? {})) {
    delete p.serie; delete p.powtorzenia; delete p.rpe;
  }
  zapiszPozniej();
  rysujDni();
}

/** Plan w części hipertroficznej (cz. 1 albo cz. 2). */
function planHipertroficzny() {
  return ["hipertrofia", "hipertrofia 2"].includes(obraz.zapisany.plan.czescPlanu);
}

/**
 * „S" — bój siłowy w planie hipertroficznym (trener, 27.09.2026: „żeby móc
 * zrobić standardowo ćwiczenie główne razem z TOP SETEM w hipertrofii").
 * Bój liczy się wtedy jak w części siłowej — cz. 1 jak objętość, cz. 2 jak
 * intensywność — a akcesoria zostają hipertroficzne. Włączenie stawia przy
 * nim TOP SET dnia, wyłączenie go zdejmuje; liczby boju czyszczą się jak
 * przy „G", żeby weszła właściwa progresja.
 */
function przelaczBojSilowy(slot) {
  const nowy = !slot.bojSilowy;
  if (nowy) slot.bojSilowy = true;
  else delete slot.bojSilowy;
  for (const p of Object.values(slot.tygodnie ?? {})) {
    delete p.serie; delete p.powtorzenia; delete p.rpe;
  }
  if (nowy !== jestTopSetem(slot)) przelaczTopSet(slot);
  else { zapiszPozniej(); rysujDni(); }
}

/**
 * Wpis TOP SETU przy tym ćwiczeniu — najpierw włączony. Od 27.09.2026 każde
 * ćwiczenie ma własny wpis; stare plany i import arkusza mają po jednym na
 * dzień, z `slotPositionId` wskazującym ćwiczenie.
 */
function topSetSlotu(slot) {
  const przy = (obraz.zapisany.plan.topSety ?? []).filter((t) => t.slotPositionId === slot.positionId);
  return przy.find((t) => t.wlaczony) ?? przy[0];
}

/** Czy TOP SET stoi właśnie przy tym ćwiczeniu. */
function jestTopSetem(slot) {
  return !!topSetSlotu(slot)?.wlaczony;
}

/**
 * Czy przy tym ćwiczeniu TOP SET jest zwyczajowy — wiedza trenera z BAZY,
 * przysłana razem z katalogiem. Służy podpowiedzi w dymku i niczemu więcej:
 * dodać TOP SET można wszędzie.
 */
function zwyczajowyTopSet(slot) {
  return !!cwiczenie(slot.cwiczenieId)?.zwyczajowyTopSet;
}

/**
 * Dodaje TOP SET przy tym ćwiczeniu albo go zdejmuje. Inne TOP SETY dnia
 * zostają — do 27.09.2026 w dniu był jeden i kliknięcie przenosiło go tutaj,
 * ale trener chce w Rozbudowanym TOP SET przed A1 i przed B1.
 */
function przelaczTopSet(slot) {
  const plan = obraz.zapisany.plan;
  if (!Array.isArray(plan.topSety)) plan.topSety = [];
  const top = topSetSlotu(slot);
  if (top) top.wlaczony = !top.wlaczony;
  else plan.topSety.push({ dzien: slot.dzien, wlaczony: true, slotPositionId: slot.positionId });
  zapiszPozniej();
  rysujDni();
}

/**
 * Backspace / Delete na liście wyboru czyści ją — ćwiczenie albo kategorię
 * (trener, 10.10.2026: „usuwanie ćwiczenia klawiszem backspace — nazwy
 * ćwiczenia albo nazwy kategorii”). Cofa się jak każda zmiana: ⌘Z.
 * Po przerysowaniu tabeli fokus wraca na tę samą listę w tym samym wierszu,
 * żeby od razu dało się cofnąć albo wybrać coś innego z klawiatury.
 */
function czyscKlawiszem(lista, positionId, selektor, wyczysc) {
  lista.addEventListener("keydown", (e) => {
    if ((e.key !== "Backspace" && e.key !== "Delete") || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (!lista.value) return;
    wyczysc();
    document.querySelector(`#dni tr[data-position="${positionId}"] ${selektor}`)?.focus();
  });
}

/**
 * Numer pozycji (Lp.) do zmiany w wierszu (10.10.2026).
 *
 * Trener: „co mogę zrobić, żeby w dniu 1 było ćwiczenie A1 i A2 i dopiero
 * później B1?”. Numeracja była stała jak w pustym arkuszu (A1 · B1 B2 · C1 C2
 * · D1 D2 · E1 E2), choć szablony z Base44 miały już układy z A2. W arkuszu
 * wystarczyło wpisać inny numer — tu tak samo: dotknięcie numeru i wybór.
 *
 * Co znaczy numer: wspólna litera = superseria (u klienta jedna grupa),
 * litera A = miejsce boju głównego (ćwiczenie z coeff 1,0 liczy się tam jak
 * bój, chyba że „G” mówi inaczej), C2 i D2 — o stopień wyżej w szablonie
 * akcesoriów, jak w arkuszu. Zmiana to zwykły krok do cofnięcia (⌘Z).
 */
const NUMERY_LP = [..."ABCDEFGH"].flatMap((litera) => [1, 2, 3, 4].map((n) => `${litera}${n}.`));
function wyborNumeru(slot) {
  const wybor = el("select", "lp-wybor");
  const opcje = ["", ...NUMERY_LP];
  if (slot.lp && !opcje.includes(slot.lp)) opcje.push(slot.lp);
  for (const lp of opcje) {
    const o = el("option", "", lp || "—");
    o.value = lp;
    wybor.append(o);
  }
  wybor.value = slot.lp || "";
  wybor.title = "Numer pozycji — wspólna litera to superseria, A — miejsce boju głównego";
  wybor.setAttribute("aria-label", `Numer pozycji ${slot.lp || "bez numeru"}`);
  wybor.onchange = () => {
    const bylo = (slot.lp || "—").replace(/\.$/, "");
    slot.lp = wybor.value;
    zapiszPozniej(`${bylo} → ${(slot.lp || "—").replace(/\.$/, "")}`);
    rysujDni();
  };
  return wybor;
}

function rysujSlot(slot, pusty) {
  const wyliczony = slotWyliczony(slot.positionId);
  // Co druga grupa ciemniejsza: B, D, F, H… (29.11.2026 — wcześniej tylko B i D,
  // więc od E w dół odcień się nie zmieniał).
  const numerLitery = (slot.lp || "").toUpperCase().charCodeAt(0) - 65;
  const parzysta = numerLitery >= 0 && numerLitery < 26 && numerLitery % 2 === 1;
  const wiersz = el("tr", `${parzysta ? "grupa-b" : ""} ${pusty ? "pusty" : ""}`);
  wiersz.dataset.position = slot.positionId;

  const komorkaLp = el("td", "lp");
  // Numer i znaczniki (TS, RPE) jeden pod drugim. Obok numeru wychodziły poza
  // komórkę i chowały się pod listą ćwiczeń — z „TS" zostawało samo „T"
  // (26.09.2026; wcześniej tak samo zniknął znacznik „BÓJ").
  const numer = el("span", "numer-lp");
  numer.append(wyborNumeru(slot));
  komorkaLp.append(numer);
  if (!pusty) {
    const strzalki = el("span", "strzalki");
    for (const [kierunek, znak, tytul] of [
      ["gora", "▲", "wyżej"], ["dol", "▼", "niżej"],
    ]) {
      const b = el("button", "mikro", znak);
      b.title = `Przenieś ${tytul}`;
      b.onclick = () => przestaw(slot.positionId, kierunek);
      strzalki.append(b);
    }
    /*
     * Rozniesienie parametrów TEGO ćwiczenia na pozostałe tygodnie.
     *
     * Wcześniej stał na to przycisk u góry ekranu, ale obejmował cały plan —
     * czyli robił sześć identycznych tygodni i kasował progresję. Trener nazwał
     * to wprost: „jedno ćwiczenie może i miałoby sens, ale na pewno nie cały
     * plan". Kopiowanie zostało więc tam, gdzie ma sens, i nigdzie indziej.
     */
    // Po cyklu (deload) », T i R nic nie znaczą: kopiowałyby deload na
    // tygodnie pracy, a TOP SETU i trybu ciężaru deload nie ma.
    const poCyklu = !jestRoboczy(tydzien);
    const rozniesc = el("button", "mikro", "»");
    rozniesc.title = `Skopiuj parametry tego ćwiczenia z ${tNr(tydzien)} na pozostałe tygodnie`;
    rozniesc.onclick = () => wypelnijTygodnie("kopiuj", slot.positionId);
    if (!poCyklu) strzalki.append(rozniesc);

    /*
     * TOP SET przy tym ćwiczeniu.
     *
     * Dotąd TOP SET siedział na sztywno przy pierwszym wierszu dnia i tylko
     * tam. Trener powiedział wprost, czego potrzebuje: „możliwość kliknięcia
     * obojętnie którego ćwiczenia i dodania top setu". Więc przycisk stoi
     * w każdym wypełnionym wierszu i przełącza: nie ma → jest tutaj,
     * jest tutaj → nie ma.
     *
     * Od 27.09.2026 TOP SETÓW w dniu może być kilka — kliknięcie w innym
     * wierszu dokłada drugi (A1 i B1 w Rozbudowanym), zamiast go przenosić.
     * Do arkusza idzie pierwszy, bo arkusz ma na dzień jeden wiersz.
     */
    const dodajTop = el("button", `mikro ${jestTopSetem(slot) ? "wlaczony" : ""}`, "T");
    dodajTop.title = jestTopSetem(slot)
      ? "Usuń TOP SET z tego ćwiczenia"
      : (zwyczajowyTopSet(slot)
          ? "Dodaj TOP SET — przy tym ćwiczeniu jest zwyczajowy"
          : "Dodaj TOP SET do tego ćwiczenia");
    dodajTop.onclick = () => przelaczTopSet(slot);
    if (!poCyklu) strzalki.append(dodajTop);

    /*
     * Tryb liczenia ciężaru dla TEGO ćwiczenia.
     *
     * Przełącznik przy planie zmieniał wszystkie akcesoria naraz i przez to
     * był bezużyteczny — trener powiedział wprost: „licz z RPE wydaje mi się
     * że nie jest przydatny bo zmienia wszystkie akcesoria naraz". Przy
     * wierszu ma sens: jednemu ćwiczeniu ciężar schodzi razem z rosnącymi
     * powtórzeniami, reszta trzyma sztangę z bloku.
     *
     * Bój główny i tak zawsze liczy z RPE, więc przy nim tego nie pokazujemy.
     */
    if (!poCyklu && dwubojowe(slot)) {
      const g = el("button", `mikro ${slot.bojGlowny === true ? "wlaczony" : ""}`, "G");
      g.title = slot.bojGlowny === true
        ? "Liczone jak zwykły bój główny — kliknij, żeby wrócić do progresji dwuboju"
        : "Dwubój: ciężar z % 1RM (cz.1 blok objętościowy, cz.2 intensyfikujący). Kliknij, żeby liczyć jak zwykły bój";
      g.onclick = () => przelaczBojPauzy(slot);
      strzalki.append(g);
    } else if (!poCyklu && pauzowane(slot) && !planHipertroficzny()) {
      const g = el("button", `mikro ${slot.bojGlowny === true ? "wlaczony" : ""}`, "G");
      g.title = slot.bojGlowny === true
        ? "Liczone jak zwykły bój główny — kliknij, żeby wrócić do progresji pauzowanej"
        : "Pauzowane: własna progresja (cz.1 Blok I, cz.2 Blok II). Kliknij, żeby liczyć jak zwykły bój";
      g.onclick = () => przelaczBojPauzy(slot);
      strzalki.append(g);
    } else if (!poCyklu) {
      const g = el("button", `mikro ${bojGlowny(slot) ? "wlaczony" : ""}`, "G");
      g.title = bojGlowny(slot)
        ? "Liczone jak bój główny — kliknij, żeby liczyć jak akcesorium"
        : "Licz jak bój główny: progresja bloku, ciężar z RPE co tydzień";
      g.onclick = () => przelaczBojGlowny(slot);
      strzalki.append(g);
    }
    if ((bojGlowny(slot) || liczonyDwuboj(slot)) && planHipertroficzny() && !poCyklu) {
      const silowy = el("button", `mikro ${slot.bojSilowy ? "wlaczony" : ""}`, "S");
      silowy.title = slot.bojSilowy
        ? "Bój siłowy — kliknij, żeby liczyć go hipertroficznie jak resztę planu"
        : "Bój siłowy: progresja i TOP SET jak w części siłowej (cz.1 jak objętość, cz.2 jak intensywność)";
      silowy.onclick = () => przelaczBojSilowy(slot);
      strzalki.append(silowy);
    }
    // Pauzowane i tak liczy ciężar z RPE co tydzień, jak bój.
    if (!bojGlowny(slot) && !liczonyPauza(slot) && !liczonyDwuboj(slot) && !poCyklu) {
      const przelaczTryb = el("button", `mikro ${slot.trybCiezaru === "licz z RPE" ? "wlaczony" : ""}`, "R");
      przelaczTryb.title = slot.trybCiezaru === "licz z RPE"
        ? "Wróć do trybu z planu (ciężar trzymany z bloku)"
        : "Licz ciężar z RPE co tydzień — sztanga schodzi, gdy przybywa powtórzeń";
      przelaczTryb.onclick = () => {
        if (slot.trybCiezaru === "licz z RPE") delete slot.trybCiezaru;
        else slot.trybCiezaru = "licz z RPE";
        zapiszPozniej();
        rysujDni();
      };
      strzalki.append(przelaczTryb);
    }
    // ↗ — RPE 7,5 → 10 przy stałych powtórzeniach (trener, 17.10.2026: „przyda
    // mi się do ćwiczeń, w których będę chciał zostawić daną liczbę powtórzeń
    // i progresować ciężarem”). Tylko przy ćwiczeniach na kilogramy; dwubój
    // ma procenty, nie RPE.
    if (!poCyklu && rpeRosnaceMozliwe(slot)) {
      const wlaczone = maRpeRosnace(slot);
      const rosnace = el("button", `mikro ${wlaczone ? "wlaczony" : ""}`, "↗");
      rosnace.title = wlaczone
        ? "Zdejmij RPE 7,5 → 10 — RPE, powtórzenia i tryb ciężaru wracają do stanu sprzed ↗"
        : `RPE 7,5 → 10 od T1 do T${liczbaTygodni(obraz.zapisany.plan)}, ciężar liczony z RPE, powtórzenia stałe — progresja ciężarem`;
      rosnace.setAttribute("aria-label", rosnace.title);
      rosnace.onclick = () => przelaczRpeRosnace(slot);
      strzalki.append(rosnace);
    }
    // ± — przesunięcie powtórzeń całej progresji od T1 (19.10.2026). Nie przy
    // bojach, pauzowanych i dwuboju: mają własną periodyzację.
    if (!poCyklu && przesuniecieMozliwe(slot)) {
      const przesuniecie = slot.przesunieciePowtorzen ?? 0;
      const plusMinus = el("button", `mikro ${przesuniecie ? "wlaczony" : ""}`, "±");
      plusMinus.title = przesuniecie
        ? `Powtórzenia przesunięte o ${zeZnakiemPowt(przesuniecie)} — kliknij, żeby zmienić albo wrócić do planu`
        : "Przesuń powtórzenia: wpisujesz T1, pozostałe tygodnie idą o tyle samo";
      plusMinus.setAttribute("aria-label", plusMinus.title);
      plusMinus.onclick = () => przesunPowtorzenia(slot);
      strzalki.append(plusMinus);
    }
    komorkaLp.append(strzalki);
  }
  if (jestTopSetem(slot)) {
    // Sam przycisk „T" nie mówi, że TOP SET tu stoi — dopiero ramka po
    // włączeniu, i to drobna. Znacznik przy Lp. mówi to wprost.
    const znacznik = el("span", "znacznik-topset", "TS");
    znacznik.title = "To ćwiczenie ma TOP SET";
    numer.append(znacznik);
  }
  if (liczonyPauza(slot)) {
    const znacznik = el("span", "znacznik-tryb znacznik-pauza", "P");
    znacznik.title = "Pauzowane — własna progresja z Twojej periodyzacji: "
      + "cz.1 jak Blok I, cz.2 jak Blok II, T6 jak T5. „G” zrobi z niego zwykły bój.";
    numer.append(znacznik);
  }
  if (liczonyDwuboj(slot)) {
    const znacznik = el("span", "znacznik-tryb znacznik-dwuboj", "D");
    znacznik.title = "Dwubój — ciężar z % 1RM: cz.1 blok objętościowy, cz.2 intensyfikujący "
      + "(hipertrofia: objętościowy). Zamiast RPE wpisujesz procent. „G” zrobi z niego zwykły bój.";
    numer.append(znacznik);
  }
  if (slot.przesunieciePowtorzen && przesuniecieMozliwe(slot)) {
    const znacznik = el("span", "znacznik-tryb", `powt. ${zeZnakiemPowt(slot.przesunieciePowtorzen)}`);
    znacznik.title = `Powtórzenia przesunięte o ${zeZnakiemPowt(slot.przesunieciePowtorzen)} względem progresji z planu`;
    numer.append(znacznik);
  }
  if (maRpeRosnace(slot)) {
    const znacznik = el("span", "znacznik-tryb", "RPE↗");
    znacznik.title = `RPE 7,5 → 10 od T1 do T${liczbaTygodni(obraz.zapisany.plan)}, powtórzenia stałe — ciężar rośnie z RPE`;
    numer.append(znacznik);
  } else if (slot.trybCiezaru === "licz z RPE") {
    const znacznik = el("span", "znacznik-tryb", "RPE");
    znacznik.title = "Ciężar liczony z RPE co tydzień, nie trzymany z bloku";
    numer.append(znacznik);
  }
  wiersz.append(komorkaLp);

  // ── ćwiczenie: wybór z listy, nigdy wpisywanie ──
  // Lista w wierszu: BAZA trenera (z filtrem szkieletu). Ćwiczenia z bibliotek
  // filmów (kilka tysięcy) — przez wyszukiwarkę: 🔎 obok listy albo ostatnia
  // pozycja listy. Lista z tysiącami pozycji w każdym wierszu byłaby nie do
  // przewinięcia i ciężka do narysowania na iPadzie.
  const komorkaCwiczenia = el("td", "cwiczenie");
  const wybor = el("select");
  const pustaOpcja = el("option", "", "— wybierz —");
  pustaOpcja.value = "";
  wybor.append(pustaOpcja);
  const dostepne = cwiczenia.filter((c) => !c.biblioteka && !zInnegoPlanu(c)
    && (!slot.kategoriaSzkieletu || wKategorii(c, slot.kategoriaSzkieletu)));
  for (const c of dostepne) {
    // ↺ — klient robił to ćwiczenie w innym cyklu (24.11.2026).
    const o = el("option", "", c.nazwa + znakStron(c) + dopisekWlasnego(c)
      + (obraz.historiaCwiczen?.[c.id] ? " ↺" : ""));
    o.value = c.id;
    wybor.append(o);
  }
  // Ćwiczenie spoza listy (spoza szkieletu albo z biblioteki) zostaje widoczne,
  // żeby zmiana szkieletu go nie gubiła. Dopisek tylko „(spoza szkieletu)”,
  // gdy kategoria nie pasuje do pozycji — „(biblioteka)” trener kazał zdjąć
  // (17.10.2026): skąd jest ćwiczenie, w planie nic nie zmienia.
  if (slot.cwiczenieId && !dostepne.some((c) => c.id === slot.cwiczenieId)) {
    const c = cwiczenie(slot.cwiczenieId);
    if (c) {
      const spoza = slot.kategoriaSzkieletu && !wKategorii(c, slot.kategoriaSzkieletu);
      const o = el("option", "", `${c.nazwa}${znakStron(c)}${spoza ? " (spoza szkieletu)" : ""}`);
      o.value = c.id;
      wybor.append(o);
    }
  }
  const SZUKAJ = "__szukaj__";
  const opcjaSzukaj = el("option", "", "🔎 Szukaj w całej bazie i bibliotekach filmów…");
  opcjaSzukaj.value = SZUKAJ;
  wybor.append(opcjaSzukaj);
  // Własne ćwiczenie (trener, 17.10.2026: „możliwość wpisywania własnej nazwy
  // ćwiczenia podczas tworzenia planu — razem z coeff, part, kategorią”) —
  // od 27.10.2026 także tylko do tego planu, bez dopisywania do bazy.
  const JEDNORAZOWE = "__jednorazowe__";
  const opcjaJednorazowe = el("option", "", "＋ Ćwiczenie tylko do tego planu…");
  opcjaJednorazowe.value = JEDNORAZOWE;
  const WLASNE = "__wlasne__";
  const opcjaWlasne = el("option", "", "＋ Własne ćwiczenie do bazy…");
  opcjaWlasne.value = WLASNE;
  wybor.append(opcjaJednorazowe, opcjaWlasne);
  wybor.value = slot.cwiczenieId ?? "";
  const ustaw = (id) => {
    const poprzednie = slot.cwiczenieId;
    slot.cwiczenieId = id || null;
    // Uwaga należy do ćwiczenia — pusty wiersz jej nie trzyma (nie wróci przy następnym).
    if (!id) delete slot.uwaga;
    zapytajOPodmiane(slot, poprzednie);
    zapiszPozniej(`${slot.lp?.replace(/\.$/, "") || "ćwiczenie"} · ${id ? cwiczenie(id)?.nazwa ?? id : "usunięte ćwiczenie"}`);
    /*
     * Przerysowanie od razu, nie po powrocie z serwera.
     *
     * Wybranie ćwiczenia zmienia układ tabeli: wiersz przestaje być pusty
     * i dostaje pola parametrów, a pod nim ma się pojawić następny wolny.
     * Dotąd działo się to dopiero po zapisie — 350 ms zwłoki plus droga do
     * serwera i z powrotem. Na laptopie w tej samej sieci nie było tego widać;
     * na iPadzie, przez internet, trener zdążył uznać, że nic się nie stało,
     * i szukał wiersza przełączając tygodnie tam i z powrotem.
     *
     * Liczby (ciężar, stres) dojdą chwilę później, razem z odpowiedzią —
     * ale wiersz, o który chodzi, jest natychmiast.
     */
    rysujDni();
  };
  const wlasne = (nazwa = "", jednorazowe = false) => otworzFormularzCwiczenia({
    api, cwiczenia, kategorie: KATEGORIE, kategoria: slot.kategoriaSzkieletu ?? "", nazwa,
    jednorazowe, planId: obraz.zapisany.id,
    naZapis: (c) => { dolaczCwiczenie(c); ustaw(c.id); },
  });
  const szukaj = () => otworzWyszukiwarke({
    cwiczenia: cwiczenia.filter((c) => !zInnegoPlanu(c)), kategorie: KATEGORIE, kategoria: slot.kategoriaSzkieletu ?? "",
    wybraneId: slot.cwiczenieId, api, naWybor: ustaw, naWlasne: wlasne,
  });
  czyscKlawiszem(wybor, slot.positionId, "td.cwiczenie select", () => ustaw(""));
  wybor.onchange = () => {
    if (wybor.value === SZUKAJ) {
      wybor.value = slot.cwiczenieId ?? "";
      szukaj();
      return;
    }
    if (wybor.value === WLASNE || wybor.value === JEDNORAZOWE) {
      const jednorazowe = wybor.value === JEDNORAZOWE;
      wybor.value = slot.cwiczenieId ?? "";
      wlasne("", jednorazowe);
      return;
    }
    ustaw(wybor.value);
  };
  const lupa = el("button", "szukaj-cwiczenia", "🔎");
  lupa.type = "button";
  lupa.title = "Szukaj ćwiczenia w całej bazie i w bibliotekach filmów";
  lupa.setAttribute("aria-label", "Szukaj ćwiczenia");
  lupa.onclick = szukaj;
  // ▶ — filmy wybranego ćwiczenia jednym dotknięciem (trener, 10.10.2026:
  // „szybsza możliwość zobaczenia, jakie filmy są załączone do wybranych
  // ćwiczeń”). Liczba = ile nagrań w karcie; bez filmu przycisk jest
  // wyszarzony, w pustym wierszu niewidoczny — kolumna się nie przesuwa.
  const wybrane = cwiczenie(slot.cwiczenieId);
  const filmy = opisFilmow(wybrane);
  const film = el("button", "filmy-cwiczenia", filmy?.etykieta ?? "▶");
  film.type = "button";
  if (filmy) {
    film.title = filmy.tytul;
    film.setAttribute("aria-label", `${filmy.tytul}: ${wybrane.nazwa}`);
    film.onclick = () => podgladFilmow(wybrane.id, film, api);
  } else {
    film.disabled = true;
    film.title = wybrane ? "To ćwiczenie nie ma filmu" : "";
    if (!wybrane) film.classList.add("pusty");
    film.setAttribute("aria-label", wybrane ? "Brak filmu" : "Najpierw wybierz ćwiczenie");
  }
  // 🗑 — usunięcie ćwiczenia z pozycji, z pytaniem (trener, 17.10.2026:
  // „chciałbym możliwość usuwania wybranych ćwiczeń … przycisk x albo kosz,
  // może być z pytaniem o potwierdzenie”). W pustym wierszu niewidoczny —
  // kolumna się nie przesuwa.
  const usun = el("button", "usun-cwiczenie", "🗑");
  usun.type = "button";
  if (wybrane) {
    usun.title = `Usuń „${wybrane.nazwa}” z tej pozycji`;
    usun.setAttribute("aria-label", `Usuń ćwiczenie: ${wybrane.nazwa}`);
    usun.onclick = () => usunZPozycji(slot);
  } else {
    usun.disabled = true;
    usun.tabIndex = -1;
    usun.classList.add("pusty");
  }
  // 💬 — uwaga dla klienta do tego ćwiczenia (trener, 30.10.2026). Podświetlona,
  // gdy uwaga jest; w pustym wierszu niewidoczna — kolumna się nie przesuwa.
  const uwaga = el("button", `uwaga-cwiczenia ${wybrane && slot.uwaga ? "jest" : ""}`, "💬");
  uwaga.type = "button";
  if (wybrane) {
    uwaga.title = slot.uwaga ? `Uwaga dla klienta: ${slot.uwaga}\n\nKliknij, żeby zmienić albo usunąć`
      : "Dodaj uwagę dla klienta do tego ćwiczenia";
    uwaga.setAttribute("aria-label", `${slot.uwaga ? "Zmień uwagę" : "Dodaj uwagę"} do ćwiczenia: ${wybrane.nazwa}`);
    uwaga.onclick = () => edytujUwage(slot);
  } else {
    uwaga.disabled = true;
    uwaga.tabIndex = -1;
    uwaga.classList.add("pusty");
  }
  const rzad = el("div", "wybor-cwiczenia");
  rzad.append(wybor, lupa, film, uwaga, usun);
  // ✎ przy każdym ćwiczeniu — poprawka pól (zmiana idzie do każdego planu
  // z nim). Do 30.10.2026 tylko przy własnych; trener: „dodaj mi możliwość
  // edytowania wszystkich ćwiczeń tak, jak mogę edytować te swoje”. Ćwiczenie
  // z arkusza albo biblioteki dostaje poprawkę jak z ekranu „Baza ćwiczeń”.
  if (wybrane) {
    const edytuj = el("button", `edytuj-wlasne ${wybrane.wlasne ? "wlasne" : ""}`, "✎");
    edytuj.type = "button";
    edytuj.title = wybrane.jednorazowe
      ? "Popraw ćwiczenie tylko do tego planu (nazwa, kategoria, coeff, progresja… albo przenieś do bazy)"
      : wybrane.wlasne ? "Popraw własne ćwiczenie (nazwa, kategoria, coeff, progresja…)"
      : "Popraw ćwiczenie (kategoria, coeff, progresja…) — zmiana obejmie każdy plan z nim";
    edytuj.setAttribute("aria-label", `Popraw ćwiczenie: ${wybrane.nazwa}`);
    edytuj.onclick = () => otworzFormularzCwiczenia({
      api, cwiczenia, kategorie: KATEGORIE, cwiczenie: wybrane, planId: wybrane.wlasne ? obraz.zapisany.id : null,
      naZapis: (c) => {
        dolaczCwiczenie(c);
        rysujDni();
        // Coeff, progresja czy skok zmieniają ciężary i stres — przeliczy je serwer.
        zapiszPozniej(`${c.wlasne ? "własne " : ""}ćwiczenie · ${c.nazwa}`);
      },
    });
    rzad.append(edytuj);
  }
  komorkaCwiczenia.append(rzad);
  // Uwaga widoczna w wierszu — jedna linijka, ucięta; dotknięcie otwiera całą.
  if (wybrane && slot.uwaga) {
    const podglad = el("button", "uwaga-podglad");
    podglad.type = "button";
    podglad.title = "Uwaga dla klienta — kliknij, żeby zmienić";
    podglad.append(el("span", "ikona", "💬"), el("span", "tekst", slot.uwaga.replace(/\s*\n\s*/g, " · ")));
    podglad.onclick = () => edytujUwage(slot);
    komorkaCwiczenia.append(podglad);
  }
  // Notatki i nagrania klienta przy tym ćwiczeniu (29.11.2026): z tego
  // tygodnia wprost, z innych tygodni — w dymku.
  const odKl = wybrane ? {
    notatki: (obraz.odKlienta?.notatki ?? []).filter((n) => n.positionId === slot.positionId),
    nagrania: (obraz.odKlienta?.nagrania ?? []).filter((n) => n.positionId === slot.positionId),
  } : null;
  if (odKl && (odKl.notatki.length || odKl.nagrania.length)) {
    /*
     * Notatki z tygodniem (12.12.2026). Trener: „żeby w tym miejscu dało się
     * odczytać notatkę klienta z informacją, w którym tygodniu ją dodał” —
     * dotąd z innych tygodni było tylko „1 notatka klienta”. Każda w osobnej
     * linijce: najpierw z wybranego tygodnia, potem od najnowszego; długa —
     * dwie linijki, dotknięcie rozwija całą.
     */
    const notatki = [...odKl.notatki].sort((x, y) => (x.tydzien === tydzien ? -1 : y.tydzien === tydzien ? 1 : 0)
      || y.data.localeCompare(x.data));
    for (const n of notatki) {
      const w = el("div", `od-klienta-w-planie notatka-w-planie${n.tydzien === tydzien ? " ten-tydzien" : ""}`);
      w.append(el("strong", "", `📝 ${n.numer ? `T${n.numer}` : tNr(n.tydzien)}${n.tydzien === tydzien ? " (ten tydzień)" : ""}: `),
        document.createTextNode(n.tekst.replace(/\s*\n\s*/g, " · ")));
      if (n.odpowiedz) w.append(el("span", "odpisano", " · ↩ odpisałeś"));
      w.title = `Notatka klienta z tygodnia ${n.numer ?? n.tydzien}, ${dataKrotko(n.data)} — kliknij, żeby rozwinąć`
        + (n.odpowiedz ? `\nTwoja odpowiedź: ${n.odpowiedz}` : "");
      w.onclick = () => w.classList.toggle("rozwinieta");
      komorkaCwiczenia.append(w);
    }
    if (odKl.nagrania.length) {
      const nagraniaTu = odKl.nagrania.filter((n) => n.tydzien === tydzien).length;
      const bezKom = odKl.nagrania.filter((n) => !n.komentarz && !n.ocena && !n.odpowiedzi?.length).length;
      const linia = el("div", "od-klienta-w-planie",
        `🎥 ${odKl.nagrania.length} ${odmiana(odKl.nagrania.length, ["nagranie", "nagrania", "nagrań"])}`
          + ` (${[...new Set(odKl.nagrania.map((n) => `T${n.numer}`))].join(", ")})`
          + (nagraniaTu ? ` · w ${tNr(tydzien)}: ${nagraniaTu}` : "") + (bezKom ? ` · ${bezKom} bez komentarza` : ""));
      linia.title = "Nagrania — w profilu klienta, Analiza → „Notatki i nagrania klienta”.";
      komorkaCwiczenia.append(linia);
    }
  }
  // Klient robił to ćwiczenie w innym cyklu (24.11.2026): kiedy, ostatni
  // ciężar i 1RM — pod nazwą, szczegóły w dymku.
  const historiaCw = wybrane ? obraz.historiaCwiczen?.[slot.cwiczenieId] : null;
  if (historiaCw) {
    const h = el("div", "historia-cwiczenia", opisHistoriiCwiczenia(historiaCw));
    h.title = szczegolyHistoriiCwiczenia(historiaCw);
    komorkaCwiczenia.append(h);
  }
  // Na iPadzie w pionie i telefonie kolumny stresu nie ma — liczba pod nazwą.
  if (wybrane && wyliczony?.cwiczenie && wyliczony.stres) {
    komorkaCwiczenia.append(el("span", "stres-pod-nazwa", `stres ${liczba(wyliczony.stres.calkowity, 2)}`));
  }
  wiersz.append(komorkaCwiczenia);

  // ── kategoria szkieletu ──
  const komorkaSzkieletu = el("td", "szkielet");
  const wyborSzkieletu = el("select");
  const bezKategorii = el("option", "", "— pełna baza —");
  bezKategorii.value = "";
  wyborSzkieletu.append(bezKategorii);
  for (const k of KATEGORIE) {
    const o = el("option", "", k);
    o.value = k;
    wyborSzkieletu.append(o);
  }
  wyborSzkieletu.value = slot.kategoriaSzkieletu ?? "";
  wyborSzkieletu.onchange = () => {
    slot.kategoriaSzkieletu = wyborSzkieletu.value || null;
    zapiszPozniej();
  };
  czyscKlawiszem(wyborSzkieletu, slot.positionId, "td.szkielet select", () => {
    slot.kategoriaSzkieletu = null;
    zapiszPozniej(`${slot.lp?.replace(/\.$/, "") || "pozycja"} · bez kategorii`);
    rysujDni();   // lista ćwiczeń w wierszu przestaje być zawężona kategorią
  });
  komorkaSzkieletu.append(wyborSzkieletu);
  wiersz.append(komorkaSzkieletu);

  if (pusty) {
    wiersz.append(el("td", ""), el("td", ""), el("td", ""), el("td", ""), el("td", ""));
    return wiersz;
  }

  slot.tygodnie ??= {};
  slot.tygodnie[tydzien] ??= {};
  const parametry = slot.tygodnie[tydzien];
  const poleLiczbowe = (wartosc, przypisz, krok = "1", zastepczy = "") => {
    const komorka = el("td", "liczba");
    const input = el("input");
    input.type = "number"; input.step = krok; input.min = "0";
    input.value = wartosc ?? "";
    input.placeholder = zastepczy;
    input.onchange = () => {
      przypisz(input.value === "" ? undefined : Number(input.value));
      zapiszPozniej();
    };
    komorka.append(input);
    return komorka;
  };

  // Puste pole = licz automatem; szara podpowiedź pokazuje, co z tego wychodzi.
  // Musi to być liczba **policzona**, nie wpisana tu na sztywno: wcześniej
  // przy seriach stało „3", a bój główny liczył się z sześciu — trener widział
  // w podpowiedzi jedno, klient na telefonie dostawał drugie.
  wiersz.append(poleLiczbowe(
    parametry.serie,
    (v) => { parametry.serie = v; },
    "1",
    String(wyliczony?.serie ?? ""),
  ));
  const komorkaPowt = poleLiczbowe(
    parametry.powtorzenia,
    (v) => { parametry.powtorzenia = v; },
    "1",
    String(wyliczony?.powtorzenia ?? ""),
  );
  // Ćwiczenie na czas (27.10.2026): w tym polu sekundy utrzymania; ocena
  // klienta zmienia je w kolejnych tygodniach krokiem rosnącym z czasem.
  if (wyliczony?.cwiczenie?.progresja === "czas") {
    komorkaPowt.classList.add("czas");
    komorkaPowt.title = "Czas utrzymania w sekundach. „Za trudne” u klienta skraca go w kolejnych tygodniach "
      + "(5 s → 4 s, 45 s → 40 s), „za łatwe” wydłuża.";
    komorkaPowt.append(el("span", "jednostka", "s"));
  } else if (wyliczony?.cwiczenie?.naprzemienne && wyliczony.powtorzenia > 0) {
    // Naprzemienne (20.11.2026): liczba łącznie, zawsze parzysta — obok ile na stronę.
    komorkaPowt.classList.add("naprzemienne");
    komorkaPowt.title = "Naprzemienne: powtórzenia łącznie na obie strony, zawsze parzyste — "
      + "nieparzysta liczba (wpisana albo z progresji) idzie w górę, 13 → 14.";
    komorkaPowt.append(el("span", "jednostka", `${wyliczony.powtorzenia / 2}/str.`));
  }
  wiersz.append(komorkaPowt);
  // Dwubój (16.10.2026): w kolumnie RPE procent 1RM — z niego idzie ciężar.
  const dwuboj = wyliczony?.dwuboj || liczonyDwuboj(slot);
  const komorkaRpe = dwuboj
    ? poleLiczbowe(parametry.procent, (v) => { parametry.procent = v; }, "1",
      String(wyliczony?.procent1RM ?? ""))
    // RPE co 0,5 (24.11.2026) — 7,3 zapisuje się jako 7,5, jak w tabeli.
    : poleLiczbowe(parametry.rpe, (v) => { parametry.rpe = v === undefined ? v : Math.round(v * 2) / 2; },
      "0.5", String(wyliczony?.rpe ?? ""));
  komorkaRpe.classList.add("rpe");
  if (dwuboj) {
    komorkaRpe.classList.add("procent");
    komorkaRpe.title = "% 1RM w tym tygodniu. Puste = z tabeli dwuboju.";
    komorkaRpe.append(el("span", "jednostka", "%"));
  }
  wiersz.append(komorkaRpe);

  const komorkaC = komorkaCiezaru(parametry, wyliczony);
  const zrobione = zrobioneWTygodniu(slot);
  if (zrobione) komorkaC.append(zrobione);
  wiersz.append(komorkaC);

  // Stres ćwiczenia w tym tygodniu (23.11.2026, trener: „dodaj liczbę stresu
  // przy każdym ćwiczeniu w tabeli planu” — jak cyferki w arkuszu): całkowity
  // wyraźnie, centralny i obwodowy drobno pod nim.
  const s = wyliczony?.cwiczenie ? wyliczony.stres : null;
  const komorkaStresu = el("td", "stres");
  if (s) {
    komorkaStresu.append(el("span", "stres-calkowity", liczba(s.calkowity, 2)),
      el("span", "stres-skladowe", `c ${liczba(s.centralny, 2)}`),
      el("span", "stres-skladowe", `o ${liczba(s.obwodowy, 2)}`));
    komorkaStresu.title = `Stres w ${tNr(tydzien)}: całkowity ${liczba(s.calkowity, 2)}, `
      + `centralny ${liczba(s.centralny, 2)}, obwodowy ${liczba(s.obwodowy, 2)}`;
  }
  wiersz.append(komorkaStresu);

  return wiersz;
}

// ── panel boczny ───────────────────────────────────────────────────
function rysujAnalize() {
  // uwagi
  const kontener = $("#uwagi");
  kontener.replaceChildren();
  const bledy = obraz.uwagi.filter((u) => u.poziom === "blad");
  const ostrzezenia = obraz.uwagi.filter((u) => u.poziom === "ostrzezenie");

  if (bledy.length === 0 && ostrzezenia.length === 0) {
    kontener.append(el("p", "wskazowka", "✓ Plan można wysłać klientowi."));
  }
  for (const u of [...bledy, ...ostrzezenia]) {
    const wpis = el("div", `uwaga-wpis ${u.poziom}`);
    wpis.append(el("div", "opis", `${u.poziom === "blad" ? "✗" : "⚠"} ${u.opis} (${u.pozycje.length})`));
    const lista = el("ul");
    for (const p of u.pozycje.slice(0, 5)) lista.append(el("li", "", p));
    if (u.pozycje.length > 5) lista.append(el("li", "", `… i ${u.pozycje.length - 5} więcej`));
    wpis.append(lista);
    kontener.append(wpis);
  }

  // obciążenie tydzień po tygodniu
  const obciazenie = $("#obciazenie");
  obciazenie.replaceChildren(wykresStresu());
  const maks = Math.max(...obraz.wynik.tygodnie.map((t) => t.bilans.razem), 0.001);
  const dni = obraz.wynik.dniTreningowe;
  if (dni > 0) {
    const [min, max] = obraz.normy.stresTygodniowy;
    obciazenie.append(el("p", "wskazowka", `norma ${min * dni}–${max * dni} na tydzień`));
  }
  for (const t of obraz.wynik.tygodnie) {
    obciazenie.append(wierszMiary(tNr(t.tydzien), t.bilans.razem, maks, t.ocenaStresu));
  }
  // Po cyklu bez oceny normą: lżej niż norma to cel deloadu, a maksy to
  // kilka pojedynczych powtórzeń.
  for (const t of obraz.wynik.tygodnieDodatkowe ?? []) {
    obciazenie.append(wierszMiary(etykietaTygodnia(obraz.zapisany.plan, t.tydzien),
      t.bilans.razem, maks, ""));
  }
  // Skoki stresu planu (23.11.2026) — ostrzeżenie pod wykresem.
  (obraz.skokiPlanu ?? []).forEach((s, i) => {
    if (!s.skok) return;
    const t = obraz.wynik.tygodnie[i];
    obciazenie.append(el("p", "ostrzezenie-skoku",
      `⚠ ${tNr(t.tydzien)}: ${s.zmiana > 0.2 ? `${procentZnak(s.zmiana)} względem poprzedniego tygodnia` : ""}`
      + `${s.zmiana > 0.2 && s.doSredniej > 1.3 ? " · " : ""}`
      + `${s.doSredniej > 1.3 ? `${liczba(s.doSredniej, 2)}× średniej z poprzednich` : ""}`));
  });
  rysujStresCwiczen($("#stres-cwiczen"), obraz.stresCwiczen, { ile: 8 });

  // wzorce ruchu
  const wzorce = $("#wzorce");
  wzorce.replaceChildren();
  const biezacy = wyliczonyTydzienNr(tydzien) ?? obraz.wynik.tygodnie.at(-1);
  const bilans = biezacy.bilans;
  const maksWzorca = Math.max(...bilans.wzorce.map((w) => w.calkowity), 0.001);
  const SKROT_WZORCA = { s: "przysiad", d: "m. ciąg", b: "wycisk.", r: "wiosł.", c: "core" };
  for (const w of bilans.wzorce) {
    const ocena = obraz.wynik.ocenaObjetosci[w.part];
    wzorce.append(wierszMiary(SKROT_WZORCA[w.part] ?? w.part, w.calkowity, maksWzorca,
      biezacy.rodzaj ? "" : ocena?.ocena ?? ""));
  }
  if (bilans.razem > 0) {
    const proc = (x) => Math.round((x / bilans.razem) * 100);
    wzorce.append(el("p", "wskazowka",
      `dolne/górne ${proc(bilans.dolne)}%/${proc(bilans.gorne)}% · ` +
      `centr./obw. ${Math.round(bilans.centralny / (bilans.centralny + bilans.obwodowy) * 100) || 0}%/` +
      `${Math.round(bilans.obwodowy / (bilans.centralny + bilans.obwodowy) * 100) || 0}%`));
  }
  const ile = obraz.jednostronne?.slotowJednostronnych ?? 0;
  if (ile > 0) {
    const rzeczownik = ile === 1 ? "ćwiczenie jednostronne" : "ćwiczenia jednostronne";
    const slowo = ile === 1 ? rzeczownik : (ile < 5 ? rzeczownik : "ćwiczeń jednostronnych");
    wzorce.append(el("p", "wskazowka",
      `↔ ${ile} ${slowo} — licząc obie strony stres to ` +
      `${liczba(obraz.jednostronne.stresRazemObieStrony)} zamiast ` +
      `${liczba(obraz.jednostronne.stresRazemJakWArkuszu)}`));
  }
}


function wierszMiary(etykieta, wartosc, maks, ocena) {
  const wiersz = el("div", "wiersz-miary");
  const pelne = Math.round((wartosc / maks) * 10);
  wiersz.append(
    el("span", "etykieta", etykieta),
    el("span", "pasek", "█".repeat(pelne) + "░".repeat(Math.max(0, 10 - pelne))),
    el("span", "wartosc", liczba(wartosc)),
  );
  const klasa = ocena.includes("poniżej") ? "pod" : ocena.includes("powyżej") ? "nad" : "ok";
  wiersz.append(el("span", `ocena ${klasa}`, ocena));
  return wiersz;
}

/**
 * Ciężar w tabeli planu — pole, nie napis.
 *
 * Silnik od początku umie przyjąć ciężar wpisany ręcznie (`ciezarOverride`):
 * progresja go zachowuje, kopia na nowy cykl czyści, testy tego pilnują.
 * Brakowało jedynego, co widzi trener — miejsca, w którym da się go wpisać.
 * W arkuszu było to zwykłe wpisanie liczby do komórki z formułą.
 *
 * Zasada jest ta sama co przy powtórzeniach, więc nie trzeba jej tłumaczyć:
 * **puste pole znaczy „licz automatem"**, a podpowiedź pokazuje, co z tego
 * wychodzi. Wpisana liczba wygrywa i jest podpisana kropką — bo ciężar, który
 * nie reaguje na 1RM ani na oceny klienta, musi się różnić od reszty.
 *
 * Przy ćwiczeniach bez ciężaru (masa ciała, czas, dystans) zostaje sam napis:
 * kilogramy nie mają się tam do czego odnieść.
 */

/**
 * Co klient zrobił przy tym ćwiczeniu w oglądanym tygodniu — wszystkie serie,
 * pod ciężarem z planu.
 *
 * Do 23.09 trener nie widział tego w tabeli wcale, a baza trzymała tylko
 * najcięższą serię. Przy planie na 80 kg „90 · 85 · 80" mówi coś innego niż
 * samo „90": klient przestrzelił i opadł z sił. Wpisy sprzed tej zmiany znają
 * tylko najcięższą parę i tak się pokazują — jako jedna seria.
 */
function zrobioneWTygodniu(slot) {
  const w = (obraz.zapisany.wykonania ?? []).find((x) => x.positionId === slot.positionId
    && x.tydzien === tydzien && (!x.cwiczenieId || x.cwiczenieId === slot.cwiczenieId));
  if (!w) return null;
  const serie = w.serie ?? (w.ciezarWykonany || w.powtorzeniaWykonane
    ? [{ ciezar: w.ciezarWykonany ?? null, powtorzenia: w.powtorzeniaWykonane ?? null }]
    : []);
  // Ćwiczenie na czas — sekundy (27.10.2026).
  const opis = opisSerii(serie, cwiczenie(slot.cwiczenieId)?.progresja === "czas" ? "s" : "powt.");
  if (!opis) return null;
  const e = el("div", "zrobione", `zrobione: ${opis}`);
  e.title = "Serie wpisane przez klienta w tym tygodniu. Do propozycji 1RM idzie najcięższa.";
  return e;
}

function komorkaCiezaru(parametry, wyliczony) {
  const ciezar = wyliczony?.ciezar;
  const progresja = wyliczony?.cwiczenie?.progresja;
  /*
   * „Ręczne ustawienie" to jedyna progresja bez ciężaru, przy której ciężar
   * jednak jest — tylko nie bierze się z 1RM, bo tak stoi w BAZIE.
   *
   * Dotąd wpadała do tego samego worka, co masa ciała i czas: komórka
   * pokazywała napis i nie dawała pola. Czyli aplikacja pisała „ustaw
   * ręcznie" i nie dawała gdzie. Zgłoszone z używania przy „SLDL balance":
   * trener wpisał serię maksymalną, zobaczył napis zamiast kilogramów
   * i nie miał jak tego poprawić.
   */
  // Guma (17.10.2026) — opór dobiera klient, pola na kilogramy nie ma.
  const recznie = progresja === "ręczne ustawienie" && ciezar !== "guma";
  const bezCiezaru = typeof ciezar === "string" && !ciezar.startsWith("—") && !recznie;
  const komorka = el("td", typeof ciezar === "number" ? "ciezar" : "ciezar brak");

  if (bezCiezaru) {
    const napis = el("span", "", String(ciezar));
    napis.title = ciezar === "guma"
      ? "Ćwiczenie z gumą — opór dobiera klient, kilogramów tu nie ma."
      : "To ćwiczenie nie chodzi na kilogramy — seria maksymalna nic tu nie policzy.";
    komorka.append(napis);
    return komorka;
  }

  const input = el("input");
  input.type = "number"; input.step = "0.5"; input.min = "0";
  input.className = "pole-ciezaru";
  input.value = parametry.ciezarOverride ?? "";
  // Komunikat („— brak 1RM") stał jako podpowiedź w polu na trzy cyfry
  // i ucinał się do „— bra". Teraz stoi pod polem, w całości.
  const komunikat = typeof ciezar === "string" && ciezar.startsWith("—") ? ciezar.slice(2) : null;
  input.placeholder = recznie
    ? (typeof ciezar === "number" ? liczba(ciezar) : "ręcznie")
    : (typeof ciezar === "number" ? liczba(ciezar) : komunikat ? "kg" : String(ciezar ?? "—"));
  input.title = parametry.ciezarOverride !== undefined
    ? "Ciężar wpisany ręcznie. Wyczyść pole, żeby wrócić do liczonego."
    : (recznie
      ? "To ćwiczenie nie liczy ciężaru z 1RM — wpisz kilogramy tutaj. "
        + "Seria maksymalna nic przy nim nie zmieni."
      : "Puste = liczony z 1RM, RPE i ocen klienta. Wpisz, żeby ustalić na sztywno.");
  input.onchange = () => {
    if (input.value === "") delete parametry.ciezarOverride;
    else parametry.ciezarOverride = Number(input.value);
    zapiszPozniej();
  };
  komorka.append(input);
  if (komunikat && parametry.ciezarOverride === undefined) {
    komorka.append(el("div", "komunikat-ciezaru", komunikat));
  }
  // Ręczny ciężar bez wpisu w tym tygodniu: skąd się wziął (26.09.2026).
  const zrodlo = wyliczony?.ciezarZrodlo;
  if (zrodlo && parametry.ciezarOverride === undefined) {
    const kto = zrodlo.kto === "klient" ? "wybór klienta" : "Twój wpis";
    komorka.append(el("div", "komunikat-ciezaru zrodlo-ciezaru",
      zrodlo.tydzien === tydzien ? kto : `z ${tNr(zrodlo.tydzien)} · ${kto}`));
  }

  if (parametry.ciezarOverride !== undefined) {
    komorka.classList.add("reczny");
    komorka.append(el("span", "znacznik-reczny", "●"));
  }
  // Podniesione o skok, bo zaokrąglenie zjadało wzrost (18.10.2026).
  if (wyliczony?.widocznyPostep && parametry.ciezarOverride === undefined) {
    const z = el("span", "znacznik-jedn znacznik-postep", "↑");
    z.title = "Podniesione o jeden skok: mniej powtórzeń i wyższe RPE niż tydzień wcześniej, "
      + "a po zaokrągleniu wychodził ten sam ciężar — bez tego tydzień wyglądałby jak cofnięcie.";
    komorka.append(z);
  }
  if (wyliczony?.cwiczenie?.jednostronne && typeof wyliczony?.ciezar === "number") {
    komorka.append(el("span", "znacznik-jedn", "↔"));
  }
  komorka.append(...znacznikOcen(wyliczony));
  return komorka;
}

/**
 * Ile oceny klienta przesuwają ciężar w tym tygodniu.
 *
 * Bez tego ocena potrafi wyglądać na zignorowaną. Zgłoszone z użycia: klient
 * ocenił Barbell SLDL jako „za trudne", a ciężar w T2 został ten sam. I słusznie
 * — korekta to 5%, a ciężar zaokrągla się do skoku z BAZY, który przy sztandze
 * wynosi 2,5 kg. Poniżej 25 kg pięć procent nie sięga połowy skoku, więc liczba
 * nie ma jak drgnąć. To jest zachowanie arkusza (MROUND), nie awaria — ale
 * dopóki nigdzie nie stało, że korekta w ogóle zadziałała, wyglądało na jedno
 * i drugie tak samo.
 */
function znacznikOcen(wyliczony) {
  const mnoznik = wyliczony?.mnoznik;
  if (typeof mnoznik !== "number" || mnoznik === 1) return [];

  const procent = Math.round((mnoznik - 1) * 100);
  if (procent === 0) return [];
  const skok = Math.max(wyliczony?.cwiczenie?.skokKg ?? 0, 0.5);

  const znacznik = el("span",
    `znacznik-ocena ${procent > 0 ? "wyzej" : "nizej"}`,
    `${procent > 0 ? "+" : "−"}${Math.abs(procent)}%`);
  znacznik.title =
    `Oceny klienta z wcześniejszych tygodni przesuwają ciężar o ${procent > 0 ? "+" : "−"}`
    + `${Math.abs(procent)}%. Wynik zaokrągla się do skoku ${liczba(skok)} kg z BAZY, `
    + `więc przy małych ciężarach liczba może zostać ta sama.`;
  return [znacznik];
}

/**
 * Podmiana ćwiczenia w slocie, który klient już ocenił.
 *
 * Mnożnik adaptacji liczy się z odczuć **slotu**, nie ćwiczenia — tak jak
 * w arkuszu. Po podmianie oceny zostają i działają dalej: dwa razy „za łatwe"
 * przy przysiadzie podniosą o 10% ciężar ćwiczenia, którego klient nawet nie
 * robił. W arkuszu było tak samo, tylko trener miał ten wiersz przed oczami.
 *
 * Nie decydujemy za trenera — bywa, że podmiana jest kosmetyczna (ten sam
 * ruch na innym sprzęcie) i oceny mają pełne prawo zostać. Pytamy w chwili,
 * w której to się dzieje, bo później nie widać już, że coś się wydarzyło.
 *
 * Czyścimy wyłącznie oceny **w planie**. Zapis w historii wykonań zostaje:
 * klient naprawdę zrobił ten trening i naprawdę tak go ocenił.
 */
/**
 * Usunięcie ćwiczenia z pozycji (17.10.2026) — po potwierdzeniu. Pozycja
 * zostaje (numer, kategoria szkieletu), znika ćwiczenie i to, co trener
 * ustawił pod nie: serie, powtórzenia, RPE, ciężar na sztywno, podmiany,
 * „G”, „S”, „R”. Wpisy klienta (oceny, jego ciężary) zostają w historii.
 * ⌘Z cofa jak każdy krok.
 */
const POLA_TRENERA_TYGODNIA = ["serie", "powtorzenia", "rpe", "procent", "cwiczenieIdOverride",
  "oneRMReczny", "ciezarOverride"];
function usunZPozycji(slot) {
  const nazwa = cwiczenie(slot.cwiczenieId)?.nazwa ?? slot.cwiczenieId;
  const lp = slot.lp?.replace(/\.$/, "") || "tej pozycji";
  const robil = (obraz.zapisany.wykonania ?? []).some((w) => w.positionId === slot.positionId)
    || Object.values(slot.tygodnie ?? {}).some((p) => p?.feedback !== undefined);
  if (!confirm(`Usunąć „${nazwa}” z ${lp}?`
    + (robil ? "\n\nKlient już je robił — jego wpisy zostaną w historii, ale z planu ćwiczenie "
      + "zniknie we wszystkich tygodniach." : "")
    + "\n\nCofniesz to ⌘Z / Ctrl+Z.")) return;
  slot.cwiczenieId = null;
  for (const p of Object.values(slot.tygodnie ?? {})) {
    for (const pole of POLA_TRENERA_TYGODNIA) delete p?.[pole];
  }
  delete slot.bojGlowny;
  delete slot.bojSilowy;
  delete slot.trybCiezaru;
  delete slot.przesunieciePowtorzen;
  delete slot.przedRpeRosnacym;
  delete slot.uwaga;
  zapiszPozniej(`${lp} · usunięte ćwiczenie`);
  rysujDni();
}

function zapytajOPodmiane(slot, poprzednieCwiczenie) {
  if (!poprzednieCwiczenie || poprzednieCwiczenie === slot.cwiczenieId) return;

  const nazwa = (id) => cwiczenie(id)?.nazwa ?? id;
  const nowe = slot.cwiczenieId;

  // Tygodnie, w których ten slot ma już ślad treningu: ocenę albo zapisane
  // wykonanie. To jest historia, a nie plan — i nie wolno jej przepisać.
  const zrobione = new Set(
    Object.entries(slot.tygodnie ?? {})
      .filter(([, p]) => p?.feedback !== undefined)
      .map(([t]) => Number(t)),
  );
  for (const w of obraz.zapisany.wykonania ?? []) {
    if (w.positionId === slot.positionId) zrobione.add(Number(w.tydzien));
  }
  // Numery tygodni roboczych (T7 = klucz 9) — deload i maksy idą z ostatniego.
  const zrobioneNumery = [...zrobione].map(numerRoboczy).filter((n) => n !== null);
  const ostatniZrobiony = zrobioneNumery.length ? Math.max(...zrobioneNumery) : 0;

  // Nic się jeszcze nie odbyło — podmiana dotyczy całego cyklu i nie ma o co pytać.
  if (ostatniZrobiony === 0) return;

  const odTygodnia = Math.min(ostatniZrobiony + 1, liczbaTygodni(obraz.zapisany.plan));
  const przerobione = zrobioneNumery.sort((a, b) => a - b).map((t) => `T${t}`).join(", ");

  /**
   * Podmiana od wybranego tygodnia — mechanika z arkusza (`cwiczenieIdOverride`).
   *
   * Silnik przy podmienionym ćwiczeniu **nie sięga po jego serię maksymalną**,
   * tylko po 1RM wpisany ręcznie — dokładnie tak jak arkusz w kolumnie AA.
   * Gdybyśmy to obeszli, konsola pokazywałaby liczbę tam, gdzie arkusz pokazuje
   * „ustaw ręcznie", i oba przestałyby się zgadzać. Zamiast tego przepisujemy
   * tu serię maksymalną nowego ćwiczenia na ten ręczny 1RM, jeśli w planie jest.
   */
  /*
   * Pozycja z planu, który jest TERAZ (12.12.2026). Trener: „zaznaczyłem, że od
   * T5, a ćwiczenie zmieniło się we wszystkich tygodniach”. Wybór ćwiczenia
   * zapisuje plan po chwili; gdy trener czytał to pytanie dłużej, zapis zdążył
   * wrócić z serwera i podmienić cały plan — a „Od T5” zmieniało już starą,
   * nigdzie niezapisywaną kopię pozycji. Szukamy jej więc na nowo po numerze.
   */
  const pozycja = () => obraz.zapisany.plan.sloty.find((x) => x.positionId === slot.positionId) ?? slot;

  const odTegoTygodnia = async () => {
    // Od razu „zapisywanie…” — zanim przyjdzie 1RM, nie wisi stare „zapisano”.
    $("#zapis").textContent = "zapisywanie…";
    let slot = pozycja();
    slot.cwiczenieId = poprzednieCwiczenie;
    // 1RM liczymy wprost z serii maksymalnej nowego ćwiczenia. Szukanie go
    // wśród slotów planu nic nie daje — tego ćwiczenia jeszcze tam nie ma.
    const seria = obraz.zapisany.plan.serieMaksymalne.find((x) => x.cwiczenieId === nowe);
    const oneRM = seria
      ? (await api(`/api/1rm?ciezar=${seria.ciezar}&powt=${seria.powtorzenia}`)).oneRM
      : null;

    // Po zapytaniu o 1RM plan mógł znowu przyjść z serwera — pozycja jeszcze raz.
    slot = pozycja();
    slot.cwiczenieId = poprzednieCwiczenie;
    for (const t of tygodnieRobocze(obraz.zapisany.plan).filter((k) => numerRoboczy(k) >= odTygodnia)) {
      slot.tygodnie ??= {};
      slot.tygodnie[t] ??= {};
      slot.tygodnie[t].cwiczenieIdOverride = nowe;
      if (oneRM) slot.tygodnie[t].oneRMReczny = oneRM;
    }
    zamknijModal();
    zapiszPozniej();
  };

  const odPoczatku = () => {
    const slot = pozycja();
    for (const t of Object.keys(slot.tygodnie ?? {})) delete slot.tygodnie[t].feedback;
    zamknijModal();
    zapiszPozniej();
  };

  const przycisk = (klasa, tekst, akcja) => {
    const b = el("button", klasa, tekst);
    b.onclick = akcja;
    return b;
  };
  const akcje = el("div", "akcje-modala");
  akcje.append(
    przycisk("glowny", `Od T${odTygodnia}`, odTegoTygodnia),
    przycisk("", "Od początku cyklu", odPoczatku),
  );

  const maSerie = obraz.zapisany.plan.serieMaksymalne.some((x) => x.cwiczenieId === nowe);

  pokazModal("Ten slot ma już przerobione treningi",
    el("p", "", `W ${slot.lp} był „${nazwa(poprzednieCwiczenie)}" i klient przerobił `
      + `go w ${przerobione}. Od którego tygodnia ma być „${nazwa(nowe)}"?`),
    el("p", "wskazowka",
      `Od T${odTygodnia} — przerobione tygodnie zostają takie, jakie były. `
      + "Tak robi to arkusz i tak wygląda prawda: klient zrobił tamto ćwiczenie, "
      + "nie to nowe."),
    el("p", "wskazowka ostrzezenie",
      "Od początku cyklu — przepisze też tygodnie, które się odbyły. Ekran postępu "
      + "klienta pokaże wtedy, że podniósł te ciężary w nowym ćwiczeniu, choć go "
      + "nie robił. Wybieraj to tylko przy prostowaniu pomyłki."),
    el("p", "wskazowka", maSerie
      ? "Seria maksymalna nowego ćwiczenia jest w planie — użyję jej jako 1RM "
        + "dla podmienionych tygodni."
      : "Nowe ćwiczenie nie ma jeszcze serii maksymalnej. Do czasu jej wpisania "
        + "podmienione tygodnie pokażą „— ustaw ręcznie”."),
    akcje);
  $("#modal-zamknij").classList.add("ukryty");
}

// Panel serii maksymalnych zależy od tego, jakie ćwiczenia są w planie — więc
// musi się odświeżać po każdej zmianie doboru, nie tylko przy otwarciu planu.
// Przebudowa całości zabrałaby jednak fokus temu, kto właśnie wpisuje ciężar,
// dlatego przy niezmienionym zestawie ćwiczeń odświeża się samo 1RM.
let podpisSerieMax = null;

function rysujSerieMax(pelne = false) {
  const kontener = $("#serie-max");

  const uzyte = [...new Set(obraz.zapisany.plan.sloty
    .map((s) => s.cwiczenieId).filter(Boolean))];
  const podpis = `${obraz.zapisany.id}|${uzyte.join(",")}`;
  if (!pelne && podpis === podpisSerieMax) {
    odswiezObliczone1RM(kontener);
    return;
  }
  podpisSerieMax = podpis;
  kontener.replaceChildren();

  if (uzyte.length === 0) {
    kontener.append(el("p", "wskazowka", "Najpierw dobierz ćwiczenia."));
    return;
  }

  for (const id of uzyte) {
    const c = cwiczenie(id);
    if (!c) continue;
    const istniejaca = obraz.zapisany.plan.serieMaksymalne.find((s) => s.cwiczenieId === id);

    const wiersz = el("div", "serie-max-wiersz");
    wiersz.dataset.cwiczenie = id;
    wiersz.append(el("div", "nazwa", c.nazwa));

    /*
     * Ćwiczenia, przy których seria maksymalna nic nie policzy.
     *
     * Zgłoszone z używania: wpisana seria przy „SLDL balance" i „Dead bug
     * izo + OH" nie dawała ciężaru, a nigdzie nie było napisane dlaczego.
     * Wygląda to jak awaria, a jest zgodne z BAZĄ — więc wiersz mówi to
     * wprost i dopowiada, co zrobić zamiast.
     */
    const bezSerii = c.guma ? POWOD_GUMY : POWODY_BEZ_SERII[c.progresja];
    if (bezSerii) {
      const powod = el("div", "powod-bez-serii", bezSerii
        + (c.progresja === "ręczne ustawienie" && !c.guma
          ? " Wpisz kilogramy wprost w kolumnie Ciężar."
          : ""));
      wiersz.append(powod);
      wiersz.classList.add("bez-serii");
      kontener.append(wiersz);
      continue;
    }

    // Seria maksymalna ma sens tylko w komplecie: sam ciężar bez powtórzeń
    // niczego nie liczy. Dlatego stan czyta się z obu pól wiersza naraz —
    // gdyby każde pole zapisywało się osobno, pierwsze kasowałoby drugie.
    const zmien = () => {
      const [wCiezar, wPowt] = [...wiersz.querySelectorAll("input")]
        .map((i) => (i.value === "" ? 0 : Number(i.value)));
      const pozostale = obraz.zapisany.plan.serieMaksymalne
        .filter((s) => s.cwiczenieId !== id);
      obraz.zapisany.plan.serieMaksymalne = wCiezar > 0 && wPowt > 0
        ? [...pozostale, { cwiczenieId: id, ciezar: wCiezar, powtorzenia: wPowt }]
        : pozostale;
      zapiszPozniej();
    };

    for (const [wartosc, tytul] of [
      [istniejaca?.ciezar, "kg"], [istniejaca?.powtorzenia, "powt."],
    ]) {
      const input = el("input");
      input.type = "number"; input.min = "0"; input.placeholder = tytul;
      input.title = tytul;
      // Tabela RPE kończy się na piętnastu powtórzeniach. Powyżej nie ma
      // z czego policzyć 1RM, więc lepiej zatrzymać to przy polu.
      if (tytul === "powt.") {
        input.max = String(MAKS_POWTORZEN_SERII);
        input.title = `Seria maksymalna do ${MAKS_POWTORZEN_SERII} powtórzeń — `
          + "przy większej liczbie dołóż kilogramów.";
      }
      input.value = wartosc || "";
      input.onchange = zmien;
      wiersz.append(input);
    }

    wiersz.append(el("div", "rm", tekst1RM(id)));

    /*
     * 1RM, którego nikt nie zmierzył serią do odmowy: klient zaczął cykl od
     * razu i dobrał ciężar według RPE, a z pierwszej serii policzył się plan.
     * W polach stoi „1RM × 1" — prawda dla silnika i dla arkusza, ale bez tego
     * zdania wyglądałoby jak seria, której nie było. Nadpisanie pól zamienia
     * wpis w zwykłą serię maksymalną i zdanie znika.
     */
    const k = istniejaca?.kalibracja;
    if (k) {
      const bezZera = (n) => liczba(n).replace(",0", "");
      wiersz.append(el("div", "kalibracja-zrodlo",
        `z serii roboczej klienta: ${bezZera(k.ciezar)} kg × ${k.powtorzenia} `
        + `przy RPE ${bezZera(k.rpe)} · ${tNr(k.tydzien)}, dzień ${RZYMSKIE[k.dzien - 1] ?? k.dzien}`
        // Inny ciężar niż w planie w środku cyklu (17.10.2026) — od tego
        // tygodnia; wcześniejsze zostały przy starym 1RM.
        + (k.oneRMPrzed != null && k.ciezarPlanu != null
          ? ` (w planie było ${bezZera(k.ciezarPlanu)} kg) · od ${tNr(k.tydzien)} do końca planu, `
            + `wcześniej 1RM ${bezZera(k.oneRMPrzed)} kg`
          : "")));
    }
    // Wynik z tygodnia maksów poprzedniego cyklu — wszedł sam, bez przyjmowania.
    if (istniejaca?.zTygodniaMaksow != null && !k) {
      wiersz.append(el("div", "kalibracja-zrodlo",
        `z tygodnia maksów w cyklu ${istniejaca.zTygodniaMaksow}.0`));
    }
    kontener.append(wiersz);
  }
}

function tekst1RM(cwiczenieId) {
  // Obecne 1RM — z ostatniego tygodnia z tym ćwiczeniem. Po zmianie serią
  // w środku cyklu (17.10.2026) T1 zostaje przy starym.
  const wyliczony = [...obraz.wynik.tygodnie].reverse().map((t) => t.sloty
    .find((s) => s.cwiczenie?.id === cwiczenieId && s.oneRM)).find(Boolean)
    ?? obraz.wynik.tygodnie[0].sloty.find((s) => s.cwiczenie?.id === cwiczenieId);
  return wyliczony?.oneRM ? `${liczba(wyliczony.oneRM)}` : "—";
}

function odswiezObliczone1RM(kontener) {
  for (const wiersz of kontener.querySelectorAll(".serie-max-wiersz")) {
    wiersz.querySelector(".rm").textContent = tekst1RM(wiersz.dataset.cwiczenie);
  }
}

// ── asystent AI ────────────────────────────────────────────────────
// Trzy zasady widać wprost w tym kodzie: asystent nie podaje żadnej liczby
// treningowej, nic nie zapisuje się bez kliknięcia, a bez klucza do API
// konsola działa dokładnie tak samo — tylko przyciski są nieaktywne.
let asystent = null;
let ostatniOdczytAI = null;   // id planu, którego dotyczy to, co wisi na ekranie


async function wczytajStanAsystenta() {
  try {
    asystent = await api("/api/ai/stan");
  } catch {
    asystent = { dostepna: false, powod: "Nie udało się sprawdzić stanu asystenta." };
  }
  $("#ai-szkielet").disabled = !asystent.dostepna;
  $("#ai-analiza").disabled = !asystent.dostepna;
  if (!asystent.dostepna) {
    $("#ai-wynik").replaceChildren(el("p", "wskazowka", asystent.powod));
  }
}

/** Koszt zapytania — żeby nie było niespodzianek na rachunku. */
function kosztem(uzycie) {
  const centy = Math.round(uzycie.koszt * 100);
  return el("p", "wskazowka", centy < 1
    ? "Koszt zapytania: poniżej centa."
    : `Koszt zapytania: ok. ${centy} ${centy === 1 ? "cent" : "centów"}.`);
}

function poleTekstowe(etykieta, nazwa, wartosc = "", podpowiedz = "") {
  const l = el("label", "", `${etykieta} `);
  const i = el("input");
  i.name = nazwa;
  i.value = wartosc;
  i.placeholder = podpowiedz;
  i.autocomplete = "off";
  l.append(i);
  return l;
}

$("#ai-szkielet").onclick = () => {
  const dniWPlanie = new Set(
    obraz.zapisany.plan.sloty.filter((s) => s.cwiczenieId).map((s) => s.dzien),
  ).size;

  const form = el("form", "pola-modulu");
  form.append(
    poleTekstowe("Cel", "cel", "", "np. siła w przysiadzie, powrót do formy"),
    poleTekstowe("Staż", "staz", "", "np. rok regularnie"),
    poleTekstowe("Sprzęt", "sprzet", "", "np. sztanga, hantle, wyciąg"),
  );

  const dni = el("label", "", "Dni w tygodniu ");
  const dniPole = el("input");
  Object.assign(dniPole, { name: "dniWTygodniu", type: "number", min: 1, max: 5, value: dniWPlanie || 3 });
  dni.append(dniPole);
  form.append(dni);

  const notatka = el("label", "", "Notatka ");
  const obszar = el("textarea");
  obszar.name = "notatka";
  obszar.rows = 3;
  obszar.placeholder = "Wszystko, co jeszcze warto wiedzieć.";
  notatka.append(obszar);
  form.append(notatka);

  // Przycisk musi stać wewnątrz formularza — poza nim `type="submit"` nic nie robi.
  const wyslij = el("button", "glowny", "Zaproponuj");
  wyslij.type = "submit";
  form.append(wyslij);

  form.onsubmit = async (e) => {
    e.preventDefault();
    wyslij.disabled = true;
    wyslij.textContent = "Myślę…";
    try {
      const f = new FormData(form);
      const odp = await api(`/api/plany/${obraz.zapisany.id}/ai-szkielet`, {
        method: "POST",
        body: {
          cel: f.get("cel"), staz: f.get("staz"), sprzet: f.get("sprzet"),
          notatka: f.get("notatka"), dniWTygodniu: Number(f.get("dniWTygodniu")),
        },
      });
      pokazPropozycje(odp);
    } catch (err) {
      alert(err.message);
      wyslij.disabled = false;
      wyslij.textContent = "Zaproponuj";
    }
  };

  pokazModal("Propozycja szkieletu",
    el("p", "wskazowka",
      "Asystent dobiera kategorie i ćwiczenia. Serii, powtórzeń, RPE i ciężarów " +
      "nie dotyka — te liczy silnik, a ustawiasz Ty."),
    form,
    el("p", "wskazowka",
      "Notatka nigdzie się nie zapisuje: leci do modelu przy tym jednym zapytaniu " +
      "i znika razem z odpowiedzią."),
  );
};

function pokazPropozycje({ propozycja, uzycie, nadpisze, komunikatZdrowotny }) {
  const tresc = el("div", "propozycja-szkieletu");

  if (komunikatZdrowotny) {
    tresc.append(el("p", "wskazowka ostrzezenie", `⚠ ${komunikatZdrowotny}`));
  }
  if (propozycja.uzasadnienie) tresc.append(el("p", "", propozycja.uzasadnienie));

  for (const dzien of propozycja.dni) {
    tresc.append(el("h4", "", `Dzień ${RZYMSKIE[dzien.dzien - 1]} — ${dzien.nazwa}`));
    const tabela = el("table", "sloty");
    const cialo = el("tbody");
    for (const c of dzien.cwiczenia) {
      const w = el("tr");
      w.append(el("td", "mono", c.lp));
      const nazwa = el("td");
      nazwa.append(el("div", "nazwa", c.nazwa));
      nazwa.append(el("div", "wskazowka", c.powod));
      if (c.znaczniki.length) nazwa.append(el("div", "wskazowka ostrzezenie", c.znaczniki.join(" · ")));
      w.append(nazwa);
      w.append(el("td", "wskazowka", c.kategoria));
      cialo.append(w);
    }
    tabela.append(cialo);
    tresc.append(tabela);
  }

  if (propozycja.uwagi.length) {
    tresc.append(el("p", "wskazowka", "Co poprawiliśmy w odpowiedzi modelu:"));
    const lista = el("ul", "lista-uwag");
    for (const u of propozycja.uwagi) lista.append(el("li", "wskazowka", u));
    tresc.append(lista);
  }

  const wstaw = el("button", "glowny", nadpisze > 0
    ? `Wstaw do planu (nadpisze ${nadpisze})`
    : "Wstaw do planu");
  wstaw.onclick = async () => {
    if (nadpisze > 0 && !confirm(
      `W tych dniach stoi już ${nadpisze} ćwiczeń razem z seriami i RPE. ` +
      "Wstawienie propozycji je zastąpi. Na pewno?")) return;
    wstaw.disabled = true;
    try {
      opiszZmianeSerwera("wstawienie z asystenta");
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/ai-wstaw`, {
        method: "POST",
        body: { propozycja },
      }));
      zamknijModal();
      rysujPlan();
    } catch (err) {
      alert(err.message);
      wstaw.disabled = false;
    }
  };

  const odrzuc = el("button", "", "Odrzuć");
  odrzuc.onclick = zamknijModal;

  const akcje = el("div", "akcje-modala");
  akcje.append(wstaw, odrzuc);

  pokazModal("Propozycja szkieletu", tresc, kosztem(uzycie), akcje);
  // „Odrzuć" mówi to samo co „Zamknij", a wyraźniej: propozycja nigdzie
  // nie została zapisana. Dwa przyciski o tym samym znaczeniu to jeden za dużo.
  $("#modal-zamknij").classList.add("ukryty");
}

$("#ai-analiza").onclick = async () => {
  const przycisk = $("#ai-analiza");
  const kontener = $("#ai-wynik");
  przycisk.disabled = true;
  przycisk.textContent = "Czytam…";
  kontener.replaceChildren(el("p", "wskazowka", "Czytam analizę…"));
  try {
    const { odczyt, uzycie } = await api(`/api/plany/${obraz.zapisany.id}/ai-analiza`, {
      method: "POST", body: {},
    });
    kontener.replaceChildren();
    if (odczyt.podsumowanie) kontener.append(el("p", "podsumowanie-ai", odczyt.podsumowanie));
    for (const s of odczyt.spostrzezenia) {
      const blok = el("div", `spostrzezenie waga-${s.waga.replace("ś", "s")}`);
      blok.append(el("div", "nazwa", s.tytul), el("p", "", s.tresc));
      kontener.append(blok);
    }
    if (odczyt.doSprawdzenia.length) {
      kontener.append(el("p", "wskazowka", "Do rozstrzygnięcia przez Ciebie:"));
      const lista = el("ul", "lista-uwag");
      for (const p of odczyt.doSprawdzenia) lista.append(el("li", "wskazowka", p));
      kontener.append(lista);
    }
    kontener.append(kosztem(uzycie));
    ostatniOdczytAI = obraz.zapisany.id;
  } catch (err) {
    kontener.replaceChildren(el("p", "wskazowka ostrzezenie", err.message));
  } finally {
    przycisk.disabled = false;
    przycisk.textContent = "Odczytaj analizę";
  }
};

/**
 * Wypełnianie sześciu tygodni naraz.
 *
 * To jedyne miejsce, w którym konsola była gorsza od arkusza: szablon 5.18
 * przychodzi z wypełnionymi parametrami na cały cykl, a konsola kazała wpisać
 * je od zera — przy planie na trzy dni po piętnaście pozycji to około
 * dziewięćdziesięciu pól.
 *
 * Wartości lądują w polach **widocznie**, jako zwykłe liczby do poprawienia.
 * Żadnej ukrytej domyślności: ta sama zasada, po której eksport wpisuje do
 * arkusza liczby policzone, a nie puste komórki.
 */
async function wypelnijTygodnie(tryb, positionId) {
  const opis = tryb === "progresja"
    // Nazwa przycisku bez „5.18" (trener, 27.09.2026: „tak się nazywał mój
    // ostatni arkusz, ale dziwnie to tam wygląda"). Liczby i tak bierze
    // z „Części planu", więc pytanie mówi, z której.
    ? `Progresja „${CZESC_NA_EKRANIE[obraz.zapisany.plan.czescPlanu] ?? obraz.zapisany.plan.czescPlanu}” `
      + `nadpisze serie, powtórzenia i RPE we wszystkich ${wszystkichTygodni()}.`
    : `Parametry tego ćwiczenia z tygodnia ${numerTygodnia(obraz.zapisany.plan, tydzien)} nadpiszą pozostałe `
      + `${liczbaTygodni(obraz.zapisany.plan) === 6 ? "pięć" : liczbaTygodni(obraz.zapisany.plan) - 1} `
      + `${liczbaTygodni(obraz.zapisany.plan) <= 5 ? "tygodnie" : "tygodni"}.`;
  if (!confirm(`${opis}\n\nOceny klienta i ręcznie ustawione ciężary zostają. Na pewno?`)) return;

  try {
    opiszZmianeSerwera(tryb === "kopiuj" ? "rozniesienie na tygodnie" : "wypełnienie tygodni");
    ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/tygodnie`, {
      method: "POST",
      body: { tryb, zrodlo: tydzien, positionId },
    }));
    rysujPlan();
  } catch (err) {
    alert(err.message);
  }
}

$("#progresja-szablonu").onclick = () => wypelnijTygodnie("progresja");

/**
 * Status planu — jedyne miejsce, w którym się go zmienia.
 *
 * To nie jest ozdoba: klient widzi pod swoim linkiem **tylko plan oznaczony
 * jako wysłany**. Szkic zostaje u trenera, więc dopóki nie przestawisz tego
 * pola, klient widzi komunikat, że plan jest w przygotowaniu.
 */
$("#status-wybor").onchange = async (e) => {
  const nowy = e.target.value;
  const poprzedni = obraz.zapisany.status;

  // Zakończenie cyklu przed ostatnim treningiem (23.11.2026). Trener:
  // „zdarza się, że jeden trening zostanie pominięty, a mimo to chciałbym,
  // żeby była możliwość zakończenia cyklu”. Pytamy, mówiąc, co zobaczy klient.
  if (nowy === "zakończony" && poprzedni !== "zakończony") {
    const r = obraz.realizacja;
    const brakuje = Math.max(0, (r?.zaplanowanych ?? 0) - (r?.ukonczonych ?? 0));
    if (!confirm(`Zakończyć cykl?\n\nKlient ma za sobą ${r?.ukonczonych ?? 0} z ${r?.zaplanowanych ?? 0} treningów`
      + (brakuje ? ` — ${brakuje} ${odmianaPominietych(brakuje)}.` : ".")
      + "\n\nNa telefonie zniknie „Następny trening”, pojawi się „Cykl zakończony”, a niezrobione "
      + "treningi będą oznaczone jako pominięte. Wpisy klienta zostają. Cofniesz to, zmieniając status na „wysłany”.")) {
      e.target.value = poprzedni;
      return;
    }
  }

  // Kontrola planu nie blokuje wysyłki — to decyzja trenera. Ale musi paść
  // wprost, bo klient zobaczy plan dokładnie takim, jaki jest.
  if (nowy === "wysłany" && !obraz.gotowy) {
    const uwagi = obraz.uwagi.filter((u) => u.poziom === "blad").map((u) => u.opis);
    const potwierdzone = confirm(
      `Kontrola planu zgłasza błędy:\n\n${uwagi.join("\n")}\n\n` +
      "Klient zobaczy plan takim, jaki jest. Wysłać mimo to?");
    if (!potwierdzone) {
      e.target.value = poprzedni;
      return;
    }
  }

  try {
    opiszZmianeSerwera(`status: ${nowy}`);
    ustawObraz(await api(`/api/plany/${obraz.zapisany.id}`, { method: "PUT", body: { status: nowy } }));
    rysujPlan();
  } catch (err) {
    alert(err.message);
    e.target.value = poprzedni;
    return;
  }

  // Wysłany plan bez linku to plan, którego nikt nie zobaczy — pokazujemy
  // link od razu, zamiast czekać, aż trener sam się zorientuje.
  if (nowy === "wysłany" && !obraz.klient?.token) {
    pokazLinkKlienta(obraz.zapisany.klientId);
  }
};

// ── eksport ────────────────────────────────────────────────────────
/*
 * Arkusz pobiera się na urządzenie trenera (18.10.2026). Dotąd okno podawało
 * ścieżkę na dysku — dysku serwera, którego z laptopa ani iPada nie widać:
 * „gdzie się eksportuje ten plan jako plik xlsx, bo go nie widzę?”.
 * Pobranie rusza samo; w oknie zostaje przycisk na drugi raz, gdyby
 * przeglądarka (Safari na iPadzie) zatrzymała pierwsze.
 */
let ostatniArkusz = null;   // adres pobranego pliku w pamięci przeglądarki
$("#eksportuj").onclick = async () => {
  // Arkusz tylko przy sześciu tygodniach (22.11.2026) — inaczej powód zamiast pliku.
  if (obraz.bezArkusza) {
    pokazModal("Arkusz niedostępny", el("p", "", obraz.bezArkusza));
    return;
  }
  const przycisk = $("#eksportuj");
  przycisk.disabled = true;
  przycisk.textContent = "Eksportuję…";
  try {
    const odp = await fetch(`/api/plany/${obraz.zapisany.id}/eksport`);
    if (!odp.ok) throw new Error((await odp.json().catch(() => ({}))).blad ?? "Błąd serwera");
    const zNaglowka = odp.headers.get("content-disposition")?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
    const nazwa = zNaglowka ? decodeURIComponent(zNaglowka) : "plan.xlsx";
    if (ostatniArkusz) URL.revokeObjectURL(ostatniArkusz);
    ostatniArkusz = URL.createObjectURL(await odp.blob());
    const pobierz = el("a", "przycisk-pobierz", "⬇ Pobierz jeszcze raz");
    pobierz.href = ostatniArkusz;
    pobierz.download = nazwa;

    $("#modal-tytul").textContent = "Arkusz pobrany";
    $("#modal-body").replaceChildren();
    $("#modal-body").append(
      el("p", "", "Plik na tym urządzeniu:"),
      el("code", "", nazwa),
      el("p", "wskazowka",
        "Laptop: folder Pobrane. iPad: aplikacja Pliki → Pobrane (albo strzałka ⬇ w pasku Safari)."),
      el("p", "wskazowka",
        obraz.gotowy
          ? "Plan przeszedł kontrolę — można wysyłać."
          : "Uwaga: plan ma otwarte błędy. Sprawdź panel „Kontrola planu” przed wysyłką."),
      pobierz,
    );
    $("#modal").classList.remove("ukryty");
    pobierz.click();
  } catch (err) {
    alert(err.message);
  } finally {
    przycisk.disabled = false;
    przycisk.textContent = "Eksportuj arkusz";
  }
};


/**
 * „👁 Otwórz plan” (24.11.2026). Trener: „żeby była opcja »otwórz plan«,
 * żebym mógł od razu do niego zajrzeć, bo teraz wchodzę w niego przez link
 * dla klienta”. Nowa karta z widokiem klienta (ten sam adres co link).
 * Karta otwiera się od razu przy kliknięciu — inaczej przeglądarka uzna ją
 * za wyskakujące okno — a adres dochodzi, gdy klient nie ma jeszcze linku.
 */
$("#otworz-plan-klienta").onclick = async () => {
  const z = obraz.zapisany;
  if (z.status === "szkic" && !confirm("Ten plan to szkic — klient go nie widzi, więc podgląd pokaże "
    + "„Trener przygotowuje Twój plan” albo jego poprzedni plan. Otworzyć mimo to?")) return;
  const token = obraz.klient?.token;
  if (token) {
    window.open(`/k/${token}`, "_blank", "noopener");
    return;
  }
  const karta = window.open("about:blank", "_blank");
  try {
    const { sciezka, token: nowy } = await api(`/api/klienci/${z.klientId}/link`, { method: "POST", body: {} });
    if (karta) karta.location.href = sciezka;
    else window.open(sciezka, "_blank", "noopener");
    // Link już jest — przy następnym kliknięciu od razu (planu nie ruszamy).
    if (obraz.klient) obraz.klient.token = nowy;
  } catch (err) {
    karta?.close();
    alert(err.message);
  }
};


$("#link-klienta").onclick = () => pokazLinkKlienta(obraz.zapisany.klientId, obraz.zapisany.id);

/**
 * Szablony z Base44 — układ dni, numeracja, kategorie i TOP SET, pod nazwami
 * z ekranu Base44 i w jego rodzinach (26.09.2026). Ćwiczeń nie wstawiają:
 * dobór z zapisanych planów w Base44 trener odrzucił. Serie, powtórzenia
 * i RPE dalej liczy „Część planu" — szablon ustawia ją tylko na start.
 */
const CZESC_NA_EKRANIE = {
  "objętość": "objętość (cz.1)", "intensywność": "intensywność (cz.2)",
  "hipertrofia": "hipertrofia (cz.1)", "hipertrofia 2": "hipertrofia (cz.2)",
};
function wypelnijListeSzablonow(szablony) {
  const lista = $("#szablon-planu");
  lista.replaceChildren(el("option", "", "— wybierz —"));
  lista.firstChild.value = "";
  const grupy = new Map();
  for (const sz of szablony) {
    if (!grupy.has(sz.rodzina)) {
      const g = el("optgroup");
      g.label = sz.rodzina;
      grupy.set(sz.rodzina, g);
      lista.append(g);
    }
    const o = el("option", "", sz.nazwa);
    o.value = sz.id;
    o.title = `${sz.opis} · na start: ${CZESC_NA_EKRANIE[sz.czesc] ?? sz.czesc}`;
    grupy.get(sz.rodzina).append(o);
  }
  lista.onchange = async () => {
    const sz = szablony.find((x) => x.id === lista.value);
    if (!sz) return;
    const maCwiczenia = obraz.zapisany.plan.sloty.some((x) => x.cwiczenieId);
    if (maCwiczenia && !confirm(`„${sz.nazwa}" rozpisze plan od nowa: dni i kategorie. `
      + "Obecny dobór ćwiczeń zniknie. Wstawić?")) {
      lista.value = "";
      return;
    }
    try {
      opiszZmianeSerwera(`szablon „${sz.nazwa}”`);
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/szablon`, {
        method: "POST", body: { szablonId: sz.id },
      }));
      ustawTydzien(1);
      rysujPlan();
      const puste = obraz.zapisany.plan.sloty.filter((x) => x.kategoriaSzkieletu && !x.cwiczenieId).length;
      $("#szablon-info").textContent = `wstawiono „${sz.nazwa}" · część: ${CZESC_NA_EKRANIE[sz.czesc]}`
        + (puste ? ` · ${puste} ${odmiana(puste, ["pozycja czeka", "pozycje czekają", "pozycji czeka"])} na ćwiczenie` : "");
    } catch (err) {
      alert(err.message);
    }
    lista.value = "";
  };
}

/**
 * Dobór ćwiczeń jednym kliknięciem (trener, 02.10.2026: „miałem już taką
 * funkcję w Base44”). Reguła z Base44 w silniku (`dobor-cwiczen.ts`):
 * w kategorii ze „Szkieletu” A dostaje bój (coeff 1,0, najpierw klasyczne),
 * B — złożone (0,75), C–E — akcesoria (0,5 i mniej); nigdy dwa razy w dniu,
 * akcesoria bez powtórek w planie, bez ćwiczeń „DO WERYFIKACJI”. To losowanie
 * według reguły, nie AI — każde ćwiczenie da się potem zmienić ręcznie.
 */
async function dobierzCwiczenia(odNowa) {
  const zKategoria = obraz.zapisany.plan.sloty.filter((s) => s.kategoriaSzkieletu);
  if (zKategoria.length === 0) {
    alert("Najpierw ustaw kategorie w kolumnie „Szkielet” albo wybierz szablon — "
      + "ćwiczenia losuję w obrębie kategorii.");
    return;
  }
  if (odNowa && zKategoria.some((s) => s.cwiczenieId) && !confirm(
    "Wylosować ćwiczenia od nowa we wszystkich pozycjach z kategorią? Twoje "
    + "dotychczasowe wybory zostaną zastąpione. Pozycje, przy których klient już "
    + "coś zapisał, zostają bez zmian.")) return;
  // Najpierw dokończony zapis trenera — inaczej spóźniony zapis nadpisałby losowanie.
  const wykonaj = async () => {
    try {
      opiszZmianeSerwera(odNowa ? "losowanie ćwiczeń od nowa" : "losowanie ćwiczeń");
      const { dobor, ...nowy } = await api(`/api/plany/${obraz.zapisany.id}/dobierz`, {
        method: "POST", body: { odNowa },
      });
      ustawObraz(nowy);
      rysujPlan();
      const czesci = [dobor.dobrane
        ? `wstawiono ${dobor.dobrane} ${odmiana(dobor.dobrane, ["ćwiczenie", "ćwiczenia", "ćwiczeń"])}`
        : "nie było pustych pozycji z kategorią"];
      if (dobor.bezKandydata.length) {
        czesci.push(`${dobor.bezKandydata.length} bez pasującego ćwiczenia w BAZIE`);
      }
      if (dobor.zablokowane) {
        czesci.push(`${dobor.zablokowane} z wpisami klienta bez zmian`);
      }
      $("#dobor-info").textContent = `${czesci.join(" · ")} — każde zmienisz ręcznie`;
    } catch (err) {
      alert(err.message);
    }
  };
  if ($("#zapis").textContent === "zapisywanie…") ustawPoZapisie(wykonaj);
  else await wykonaj();
}
$("#dobierz-puste").onclick = () => dobierzCwiczenia(false);
$("#dobierz-od-nowa").onclick = () => dobierzCwiczenia(true);


// ── przejścia między ekranami ──────────────────────────────────────
podlaczEkrany({ pokazListe, otworzKlienta, pokazZakladke, otworzPlan, rysujPlan });

// ── start ──────────────────────────────────────────────────────────
(async () => {
  // Wspólna lista i własne ćwiczenia trenera (17.10.2026) — te drugie osobno,
  // bo zmieniają się w trakcie pracy, a wspólna jest liczona na serwerze raz.
  const [wspolne, wlasne] = await Promise.all([api("/api/cwiczenia"), api("/api/cwiczenia-wlasne")]);
  ustawCwiczenia([...wspolne, ...wlasne]);
  cwiczenia.sort((a, b) => a.nazwa.localeCompare(b.nazwa, "pl"));
  ustawCwiczeniaPoId(new Map(cwiczenia.map((c) => [c.id, c])));
  wypelnijListeSzablonow(await api("/api/szablony"));
  await wczytajStanAsystenta();
  await pokazListe();
  // Wejście prosto do klienta (05.12.2026) — np. po zapisaniu analizy biegu:
  // `/?klient=<id>&zakladka=analiza`. Raz, potem adres bez parametrów.
  const wejscie = new URLSearchParams(location.search);
  const klientZAdresu = wejscie.get("klient");
  if (klientZAdresu) {
    history.replaceState(null, "", location.pathname);
    if (wejscie.get("zakladka") === "analiza") ustawZakladkeProfilu("analiza");
    try { await otworzKlienta(klientZAdresu); } catch { /* klienta już nie ma — zostaje lista */ }
  }
})();
