/**
 * Konsola trenera — logika interfejsu.
 *
 * Cała matematyka siedzi na serwerze w `silnik/`. Tutaj tylko wyświetlanie
 * i zbieranie zmian: po każdej edycji plan leci do zapisu, wraca przeliczony
 * i odrysowujemy analizę. Dokładnie tak, jak arkusz przelicza się sam.
 */
import { $, api, DNI_TYGODNIA, el, liczba, odmiana, odmianaPominietych, RZYMSKIE } from "./wspolne.js";
import { obraz, tydzien, ustawObraz, ustawPoZapisie, ustawTydzien, ustawZakladkeProfilu } from "./stan.js";
import { podlaczEkrany } from "./nawigacja.js";
import { rysujAnalize } from "./analiza-planu.js";
import { asystent, ostatniOdczytAI, ustawOstatniOdczytAI, wczytajStanAsystenta } from "./asystent.js";
import { historia, migawka, opiszZmianeSerwera, sledzZmianySerwera } from "./cofanie.js";
import { otworzKlienta, pokazZakladke, rozwinAnalizyRuchu } from "./kartoteka.js";
import { cwiczenia, cwiczenie, ustawCwiczenia, ustawCwiczeniaPoId } from "./katalog-cwiczen.js";
import { pokazLinkKlienta } from "./link-klienta.js";
import { pokazListe } from "./lista-klientow.js";
import { pokazModal, zamknijModal } from "./modal.js";
import { rysujModuly } from "./moduly-planu.js";
import { rysujPorownanie, rysujPropozycje1RM } from "./porownanie-planu.js";
import { bojGlowny, liczonyDwuboj, liczonyPauza } from "./przyciski-wiersza.js";
import { oznaczTydzien, rysujRealizacje, znacznikDnia } from "./realizacja.js";
import { edytorRozgrzewki } from "./rozgrzewka.js";
import { rysujSerieMax, rysujTydzienMaksow } from "./serie-maksymalne.js";
import {
  etykietaTygodnia, jestRoboczy, liczbaTygodni, ostatniRoboczy, tNr, TYDZIEN_DELOADU, TYDZIEN_MAKSOW,
  TYGODNI_MAX, TYGODNI_MIN, tygodniePlanu, tygodnieRobocze, wszystkichTygodni, wyliczonyTydzienNr,
} from "./tygodnie-planu.js";
import { CZESC_NA_EKRANIE, wypelnijListeSzablonow } from "./uzupelnianie-planu.js";
import { rysujSlot, slotWyliczony } from "./wiersz-planu.js";
import { poZapisieTrenera, zapiszPozniej } from "./zapis-planu.js";
import "./baza-cwiczen.js";
import "./eksport.js";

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
    ustawOstatniOdczytAI(null);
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
    oznaczTydzien(b, t);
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
    ["W", "widełki — klient dokłada powtórzenia (np. 8–12), a po dojściu do górnej liczby we wszystkich seriach rośnie ciężar"],
    ["TS", "przy numerze: ćwiczenie ma TOP SET"],
    ["RPE", "przy numerze: ciężar liczony z RPE"],
    ["RPE↗", "przy numerze: RPE 7,5 → 10 i stałe powtórzenia"],
    ["powt. +2", "przy numerze: powtórzenia przesunięte względem progresji z planu"],
    ["8–12", "przy numerze: widełki włączone"],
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
    const stanDnia = znacznikDnia(tydzien, dzien);
    if (stanDnia) naglowek.append(stanDnia);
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
      + "\n\nKlient nie zobaczy już tego planu, tylko informację, że cykl jest zakończony, a Ty przygotowujesz "
      + "kolejny. Jego wpisy zostają. Cofniesz to, zmieniając status na „wysłany”.")) {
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
  if (z.status === "zakończony" && !confirm("Ten cykl jest zakończony — klient nie widzi już planu, tylko informację, "
    + "że przygotowujesz kolejny. Otworzyć mimo to?")) return;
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

// ── przejścia między ekranami ──────────────────────────────────────
podlaczEkrany({
  pokazListe, otworzKlienta, pokazZakladke, otworzPlan, rysujPlan, rysujDni, rysujAnalize, rysujSerieMax, zapiszPozniej,
});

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
    try {
      await otworzKlienta(klientZAdresu);
      if (wejscie.get("panel") === "analizy-ruchu") rozwinAnalizyRuchu();
    } catch { /* klienta już nie ma — zostaje lista */ }
  }
})();
