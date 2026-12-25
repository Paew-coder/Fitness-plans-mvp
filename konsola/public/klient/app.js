/**
 * Aplikacja klienta — dzisiejszy trening w telefonie.
 *
 * Zasada: na siłowni zasięg bywa żaden, więc nic nie może się zgubić.
 * Każde dotknięcie oceny zapisuje się lokalnie od razu, a wysyłka do serwera
 * czeka w kolejce, aż wróci połączenie.
 */

import { kartaOtwarta, powrotZKarty, przyciskFilmu, zamknijKarte } from "./karta-cwiczenia.js";
import { nalozCzekajace, utworzKolejke } from "./zapis.js";

const TOKEN = location.pathname.split("/")[2] ?? "";
const KLUCZ_WIDOKU = `widok-${TOKEN}`;
const KLUCZ_HISTORII = `historia-${TOKEN}`;
const KLUCZ_INSTALACJI = `instalacja-${TOKEN}`;
const KLUCZ_ZWINIECIA_POMIAROW = `pomiary-zwiniete-${TOKEN}`;
const KLUCZ_USUNIECIA_POMIAROW = `pomiary-usuniete-${TOKEN}`;
const KLUCZ_ZWINIECIA_JAK = `jak-trenowac-zwiniete-${TOKEN}`;
const RZYMSKIE = ["I", "II", "III", "IV", "V"];

let widok = null;
let historia = null;           // wszystkie cykle — dociągana przy otwarciu postępu
let biezacy = null;            // { tydzien, dzien }
const otwarteWykonania = new Set();   // positionId z rozwiniętymi polami „co poszło"

/**
 * Cykl (`planId`), w którym klient zwinął baner „Skąd wziąć ciężary” —
 * albo `null`, gdy baner jest rozwinięty (prośba trenera z 10.10.2026).
 *
 * Pamiętany per cykl, nie na zawsze: nowy plan przynosi nowe ćwiczenia bez
 * ciężarów i wtedy wybór drogi znów jest potrzebny, więc baner wraca cały.
 * Zmienna trzyma stan także wtedy, gdy telefon nie da zapisać nic do pamięci
 * (tryb prywatny) — inaczej każde przerysowanie rozwijałoby baner z powrotem.
 */
/** Cykl i jego reset — po „↺ Resetuj plan” baner wraca rozwinięty, jak przy nowym planie. */
const kluczZwiniecia = () => `${widok?.planId}${widok?.resetOd ? `@${widok.resetOd}` : ""}`;
let pomiaryZwinieteW = (() => {
  try { return localStorage.getItem(KLUCZ_ZWINIECIA_POMIAROW); } catch { return null; }
})();
/**
 * „✕” przy „Skąd wziąć ciężary” (19.10.2026, trener: „wszystkie te zakładki
 * na górze niech mają X, żeby je usunąć”). Też per cykl, jak zwinięcie: nowy
 * plan z nowymi ćwiczeniami bez ciężarów przynosi kartę z powrotem. Treść
 * zostaje na stałe w „Więcej”.
 */
let pomiaryUsunieteW = (() => {
  try { return localStorage.getItem(KLUCZ_USUNIECIA_POMIAROW); } catch { return null; }
})();
/** „Jak trenować” na ekranie dnia zwinięte raz zostaje zwinięte — patrz `rysujJakTrenowac`. */
let jakTrenowacZwiniete = (() => {
  try { return localStorage.getItem(KLUCZ_ZWINIECIA_JAK) === "1"; } catch { return false; }
})();

const $ = (s) => document.querySelector(s);
const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};
const liczba = (n) => Number(n).toFixed(1).replace(".", ",").replace(",0", "");

const TEKST_OFFLINE = "Offline — zapiszę, gdy wróci zasięg";
/** Tabela RPE kończy się na piętnastu powtórzeniach — tyle samo, co POWT_MAX w silniku. */
const MAKS_POWTORZEN = 15;

// ── zapis: kolejka w telefonie ─────────────────────────────────────
//
// Sama kolejka i wysyłanie — `zapis.js` (25.12.2026). Tu: co aplikacja oddaje,
// gdy brakuje miejsca, co robi z widokiem z serwera i co pokazuje klientowi.

/**
 * Ile razy klient coś zapisał. Plan pobrany z serwera przyjmujemy tylko wtedy,
 * gdy w trakcie pobierania nic nie doszło — inaczej odpowiedź sprzed zapisu
 * zdjęłaby z ekranu serię wpisaną przed chwilą.
 */
let zapisow = 0;
/** Ostatnia próba się nie udała i coś czeka — pasek zostaje, dopóki nie wyjdzie. */
let zalega = false;
let linkNieaktualny = false;
/** Krótkie potwierdzenie na pasku („✓ Trening zapisany u trenera”). */
let potwierdzenie = null;
let zegarPotwierdzenia = null;

/**
 * Pamięć pełna: oddajemy to, co serwer przyśle jeszcze raz. Najpierw rzeczy po
 * innych linkach otwieranych na tym telefonie, potem historia cykli, na końcu
 * zapamiętany plan (jest wciąż na ekranie). Kolejki nie rusza nigdy.
 */
function zwolnijPamiec() {
  const klucze = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(Boolean);
  const kandydat = klucze.find((k) => /^(widok|historia)-/.test(k) && !k.endsWith(TOKEN))
    ?? klucze.find((k) => k === KLUCZ_HISTORII) ?? klucze.find((k) => k === KLUCZ_WIDOKU);
  if (!kandydat) return false;
  localStorage.removeItem(kandydat);
  return true;
}

/**
 * Jedno opróżnianie naraz także wtedy, gdy plan jest otwarty w dwóch kartach:
 * wspólna kolejka szłaby inaczej dwa razy, a starszy zapis mógłby dojść po
 * nowszym. Uśpiona karta nie może trzymać blokady bez końca — stąd limit.
 */
async function wylacznie(praca) {
  if (!navigator.locks?.request) return praca();
  let ruszyla = false;
  try {
    return await navigator.locks.request(`zapis-${TOKEN}`, { signal: AbortSignal.timeout(40_000) },
      () => { ruszyla = true; return praca(); });
  } catch (e) {
    if (ruszyla) throw e;
    return praca();
  }
}

const zapis = utworzKolejke({
  token: TOKEN,
  // `localStorage` potrafi rzucić już przy samym odczycie (zablokowane dane stron).
  magazyn: {
    getItem: (k) => localStorage.getItem(k),
    setItem: (k, v) => localStorage.setItem(k, v),
    removeItem: (k) => localStorage.removeItem(k),
  },
  pobierz: (...a) => fetch(...a),
  zwolnij: zwolnijPamiec,
  wylacznie,
  nowyWidok: przyjmijWidok,
  zmiana: () => pokazStanZapisu(),
});

function przyjmijWidok(swiezy) {
  widok = nalozCzekajace(swiezy, zapis.zadania());
  zapiszWidokLokalnie();
  ustawJezyk(widok.jezyk);
}

/**
 * Plan po angielsku (27.10.2026) — serwer mówi `jezyk: "en"`, a tłumacz
 * (`angielski.js`) wczytuje się tylko wtedy. Powrót do polskiego przeładowuje
 * stronę: przetłumaczonych już napisów nie ma skąd wziąć z powrotem.
 */
async function ustawJezyk(jezyk) {
  if (jezyk === "en") {
    (await import("./angielski.js")).wlaczAngielski();
    // Instrukcja też po angielsku — osobna strona z angielskimi zrzutami i filmem.
    for (const a of [$("#pokaz-instrukcje"), $("#instrukcja-otworz")]) a.href = ADRES_INSTRUKCJI.replace("/instrukcja?", "/instrukcja/en?");
  } else if (document.documentElement.lang === "en") location.reload();
}

function zapiszWidokLokalnie() {
  const tekst = JSON.stringify(widok);
  try { localStorage.setItem(KLUCZ_WIDOKU, tekst); } catch {
    // Pełna pamięć: plan jest ważniejszy niż historia cykli, którą serwer odda.
    try { localStorage.removeItem(KLUCZ_HISTORII); localStorage.setItem(KLUCZ_WIDOKU, tekst); } catch { /* zostaje na ekranie */ }
  }
}

const wpisow = (n) => `${n} ${n === 1 ? "wpis czeka" : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
  ? "wpisy czekają" : "wpisów czeka"}`;

/** Czego dotyczył zapis, którego serwer nie przyjął — słowami klienta. */
function czegoDotyczy({ sciezka, dane = {}, opis }) {
  // Nazwa z chwili zapisu — ćwiczenia może już nie być w planie.
  if (opis) return opis;
  if (sciezka === "/dzien") return "Zakończenie treningu";
  if (sciezka === "/koniec") return "Zakończenie cyklu";
  if (sciezka === "/waga") return "Waga";
  const cwiczenia = (widok?.tygodnie ?? []).flatMap((t) => t.dni).flatMap((d) => d.cwiczenia ?? []);
  return cwiczenia.find((c) => c.positionId === dane.positionId)?.nazwa
    ?? widok?.doZmierzenia?.find((p) => p.cwiczenieId === dane.cwiczenieId)?.nazwa ?? "Wpis przy ćwiczeniu";
}

/**
 * Klient zawsze wie, co z jego treningiem (25.12.2026, trener: „klient powinien
 * zawsze wiedzieć, czy trening został zapisany, oczekuje na synchronizację, czy
 * wystąpił błąd”). Dwa miejsca:
 *  - mały napis w nagłówku — zawsze: zapisane / wysyłam / czeka / nie wszystko;
 *  - pasek na górze — tylko gdy jest o czym mówić.
 */
function pokazStanZapisu() {
  const { czeka, ulotnych, wysyla, przyczyna, niezapisane } = zapis.stan();
  if (czeka === 0) zalega = false;
  else if (!wysyla && przyczyna) zalega = true;

  const [napis, rodzaj] = niezapisane.length > 0 ? ["⚠ Nie wszystko zapisane", "blad"]
    : czeka > 0 ? (zalega ? ["⏳ Czeka na wysłanie", "czeka"] : ["⏳ Wysyłam…", "wysyla"])
      : ["✓ Zapisane u trenera", "ok"];
  for (const e of document.querySelectorAll(".stan-zapisu")) {
    if (e.textContent !== napis && e.dataset.stan !== rodzaj) e.textContent = napis;
    e.dataset.stan = rodzaj;
  }

  const pasek = $("#stan-polaczenia");
  if (!pasek) return;   // sam komunikat zamiast planu
  const wysokosc = () => document.documentElement.style.setProperty("--pasek-stanu", `${pasek.offsetHeight}px`);
  const pokaz = (klasa, ...tresc) => {
    // Bez podmiany na to samo: przycisk nie może zniknąć spod palca.
    const klucz = klasa + tresc.map((t) => t.textContent ?? t).join("|");
    if (pasek.dataset.tresc === klucz && !pasek.classList.contains("ukryty")) return;
    pasek.dataset.tresc = klucz;
    pasek.className = `offline ${klasa}`;
    pasek.replaceChildren(...tresc);
    wysokosc();
  };
  const siec = navigator.onLine !== false;
  if (niezapisane.length > 0) {
    const n = niezapisane.at(-1);
    const rozumiem = el("button", "", "Rozumiem");
    rozumiem.type = "button";
    rozumiem.onclick = () => zapis.potwierdzNiezapisane();
    const nazwa = el("span", "", czegoDotyczy(n));
    const ile = niezapisane.length > 1 ? [el("span", "", `i jeszcze ${niezapisane.length - 1}`)] : [];
    pokaz("blad", el("strong", "", "⚠ Nie zapisano:"), nazwa, ...ile, el("p", "", n.powod), rozumiem);
  } else if (ulotnych > 0 && zalega) {
    pokaz("blad", "⚠ Pamięć telefonu jest pełna — nie zamykaj aplikacji, dopóki trening się nie wyśle.");
  } else if (linkNieaktualny || (czeka > 0 && przyczyna === "link")) {
    pokaz("blad", "Link nieaktualny. Poproś trenera o nowy.");
  } else if (zalega) {
    const trening = zapis.zadania().some((z) => z.sciezka === "/dzien");
    pokaz("", trening
      ? (siec ? "⏳ Trening zapisany w telefonie, ale jeszcze nie u trenera. Próbuję ponownie."
        : "⏳ Trening zapisany w telefonie — wyśle się, gdy wróci internet.")
      : siec ? `⏳ ${wpisow(czeka)} na wysłanie. Próbuję ponownie.` : `⏳ ${wpisow(czeka)} na internet. Są zapisane w telefonie.`);
  } else if (!siec) {
    pokaz("", TEKST_OFFLINE);
  } else if (potwierdzenie) {
    pokaz("dobrze", potwierdzenie);
  } else {
    pasek.classList.add("ukryty");
    wysokosc();
  }
}

function potwierdz(tekst) {
  potwierdzenie = tekst;
  clearTimeout(zegarPotwierdzenia);
  zegarPotwierdzenia = setTimeout(() => { potwierdzenie = null; pokazStanZapisu(); }, 6000);
  pokazStanZapisu();
}

/** Coraz rzadziej, ale do skutku — dotąd próba wracała dopiero przy następnym zapisie albo po powrocie sieci. */
const PONAWIANIE_S = [10, 20, 40, 80, 160, 300];
let nieudanych = 0;
let zegarPonowienia = null;
function zaplanujPonowienie(wyslane) {
  clearTimeout(zegarPonowienia);
  if (wyslane) { nieudanych = 0; return; }
  const za = PONAWIANIE_S[Math.min(nieudanych++, PONAWIANIE_S.length - 1)];
  zegarPonowienia = setTimeout(() => synchronizuj(), za * 1000);
}

/** Zwraca `true`, gdy nic już nie czeka. */
async function synchronizuj(odswiez = true) {
  const zalegalo = zalega;
  const { wyslane, odrzucone } = await zapis.wyslij();
  zaplanujPonowienie(wyslane);
  if (wyslane && zalegalo && !odrzucone && !potwierdzenie) potwierdz("✓ Wszystko zapisane u trenera");
  // Serwer czegoś nie przyjął, a ekran pokazuje to jak zapisane — bierzemy prawdę z serwera.
  if (odrzucone > 0) await pobierzPlan().catch(() => null);
  if (wyslane && odswiez) rysuj();
  return wyslane;
}

/**
 * Plan z serwera. `null` — brak odpowiedzi z planem; w trakcie pobierania
 * klient coś zapisał — zostaje to, co jest na ekranie.
 */
async function pobierzPlan() {
  const przed = zapisow;
  const odp = await fetch(`/api/klient/${TOKEN}`);
  linkNieaktualny = odp.status === 404;
  if (!odp.ok) return { ok: false };
  const swiezy = await odp.json();
  if (swiezy.planId && (zapisow === przed || !widok)) przyjmijWidok(swiezy);
  return { ok: true, swiezy };
}

addEventListener("online", () => { pokazStanZapisu(); synchronizuj(); });
addEventListener("offline", () => pokazStanZapisu());
// Druga karta z tym samym planem zmieniła kolejkę.
addEventListener("storage", (e) => { if (e.key?.endsWith(TOKEN)) pokazStanZapisu(); });

/*
 * Klient chowa aplikację w trakcie wpisywania: liczba zapisuje się przy wyjściu
 * z pola, a zablokowanie telefonu z pola nie wychodzi. Po powrocie — od razu
 * próba wysłania tego, co czeka.
 */
let ukrytaOd = null;
addEventListener("visibilitychange", () => {
  const nieByloMs = !document.hidden && ukrytaOd ? Date.now() - ukrytaOd : 0;
  ukrytaOd = document.hidden ? Date.now() : null;
  if (document.hidden) {
    const pole = document.activeElement;
    if (pole?.matches?.("input, textarea")) pole.blur();
  } else if (zapis.stan().czeka > 0) synchronizuj();
  // Po dłuższej przerwie — świeży plan: klient mógł w tym czasie trenować z drugiego urządzenia.
  else if (nieByloMs > 60_000 && widok) pobierzPlan().then(({ ok, swiezy }) => { if (ok && swiezy.planId) rysuj(); }).catch(() => {});
});
// Zapisy, które nie zmieściły się w pamięci telefonu, znikną razem ze stroną.
addEventListener("beforeunload", (e) => {
  if (zapis.stan().ulotnych > 0) e.preventDefault();
});

// ── wysyłanie z natychmiastowym efektem lokalnym ───────────────────
//
// `odswiez: false` zostawia ekran w spokoju. Potrzebne tam, gdzie klient
// właśnie pisze: przerysowanie podmieniłoby pole pod palcem i na telefonie
// zamknęłoby klawiaturę w połowie wpisywania.
async function wyslij(sciezka, dane, zmienLokalnie, { odswiez = true } = {}) {
  // Najpierw kolejka, potem ekran (25.12.2026): przy pełnej pamięci zapis do
  // kolejki się wywracał, a klient widział już zakończony trening.
  //
  // Zadanie zapamiętuje cykl, którego dotyczy. Klient bywa offline przez kilka
  // dni; gdy w międzyczasie trener wyśle kolejny plan, ocena ma trafić do tego
  // treningu, który się faktycznie odbył, a nie do nowego cyklu.
  // I znacznik resetu planu, który telefon widział — zapis sprzed „↺ Resetuj
  // plan” serwer odrzuci, zamiast przywrócić wyczyszczony trening.
  zapisow++;
  zapis.dodaj({ sciezka, opis: czegoDotyczy({ sciezka, dane }), dane: { ...dane, planId: widok?.planId ?? null, resetOd: widok?.resetOd ?? null } });
  zmienLokalnie();
  zapiszWidokLokalnie();
  if (odswiez) rysuj();
  return synchronizuj(odswiez);
}

// ── ekrany a przycisk „wstecz" ─────────────────────────────────────
//
// Aplikacja ma jeden adres i pięć ekranów przełączanych w miejscu. Bez tego,
// co niżej, systemowe „wstecz" nie cofało między ekranami, tylko wychodziło
// ze strony — a w aplikacji dodanej do ekranu głównego po prostu ją zamykało.
// Klient w środku treningu dotyka „wstecz" odruchowo, żeby wrócić do listy
// dni; na telefonie to ruch wykonywany bez zastanowienia, więc musi znaczyć
// to, co znaczy wszędzie indziej.
//
// Głębokość jest zawsze jedna: każdy ekran otwiera się z listy tygodni i do
// niej wraca, więc jeden wpis w historii wystarczy na cały ruch po aplikacji.
// „Wstecz" z samej listy wychodzi ze strony — i tak ma być. Zatrzymywanie
// klienta w aplikacji na siłę byłoby gorsze od błędu, który to naprawia.
const EKRAN_GLOWNY = "#ekran-tygodnie";

/** Co trzeba przygotować przy wejściu — tak samo z dotknięcia, jak z historii. */
const PRZYGOTUJ = {
  // Lista i serie maksymalne rysują się od nowa przy każdym wejściu. Zapisy
  // z treningu idą bez przerysowania (klient pisze), a jeden z nich potrafi
  // zmienić to, co widać gdzie indziej: seria przy ćwiczeniu bez 1RM ustala
  // je i baner „brakuje ciężarów" ma zniknąć, zanim klient na niego spojrzy.
  [EKRAN_GLOWNY]: () => rysuj({ pomiary: false }),
  "#ekran-pomiary": () => rysujPomiary(),
  "#ekran-trening": () => rysujTrening(),
  "#ekran-seria": () => rysujSerie(),
  "#ekran-postep": async () => { await wczytajHistorie(); rysujPostep(); },
};

const naPodekranie = () =>
  Boolean(history.state?.ekran) && history.state.ekran !== EKRAN_GLOWNY;

function pokazEkran(id) {
  for (const e of document.querySelectorAll(".ekran")) e.classList.add("ukryty");
  // Znak zapytania nie jest ostrożnością na wszelki wypadek: gdy zamiast planu
  // stoi komunikat („trener przygotowuje plan"), ekranów nie ma w ogóle,
  // a „wstecz" nadal da się dotknąć.
  $(id)?.classList.remove("ukryty");
  scrollTo(0, 0);
}

/** Rysuje ekran. Historii nie dotyka — od tego są `otworz` i `wroc`. */
function ustawEkran(id) {
  // Po powrocie z treningu nie ma już wybranego dnia, więc „w przód" pokazałoby
  // pusty ekran. Zamiast tego wracamy do listy.
  const cel = ["#ekran-trening", "#ekran-seria"].includes(id) && !biezacy ? EKRAN_GLOWNY : id;
  if (cel === EKRAN_GLOWNY) biezacy = null;
  pokazEkran(cel);
  PRZYGOTUJ[cel]?.();
  return cel;
}

/** Otwarcie ekranu — zostawia ślad w historii, żeby „wstecz" miało dokąd wrócić. */
function otworz(id) {
  const glebiej = !naPodekranie();
  const wpis = { ekran: ustawEkran(id) };
  if (glebiej && wpis.ekran !== EKRAN_GLOWNY) history.pushState(wpis, "");
  else history.replaceState(wpis, "");
}

/** Powrót do listy tygodni — tą samą drogą, co systemowe „wstecz". */
function wroc() {
  if (naPodekranie()) history.back();   // resztę dorysuje `popstate`
  else ustawEkran(EKRAN_GLOWNY);
}

addEventListener("popstate", (e) => {
  // Karta ćwiczenia z filmem (09.10.2026) leży nad ekranem i ma własny wpis
  // w historii. „Wstecz” przy otwartej karcie zamyka tylko ją, a cofnięcie
  // zrobione przez samą kartę nie przerysowuje ekranu — inaczej przepadłyby
  // wpisane, jeszcze niezapisane ciężary i powtórzenia.
  if (kartaOtwarta()) { zamknijKarte({ zHistorii: true }); return; }
  if (powrotZKarty()) return;
  const cel = ustawEkran(e.state?.ekran ?? EKRAN_GLOWNY);
  // Gdy trafiliśmy gdzie indziej, niż mówił wpis (trening bez wybranego dnia),
  // prostujemy wpis — inaczej kolejne „wstecz" liczyłoby ekran, którego nie ma.
  if (cel !== e.state?.ekran) history.replaceState({ ekran: cel }, "");
});

// Wejściowy wpis dostaje własny stempel, żeby `popstate` wiedział, gdzie wylądował.
history.replaceState({ ekran: EKRAN_GLOWNY }, "");

/** `pomiary: false` zostawia pola serii maksymalnych w spokoju — patrz `wyslijPomiar` niżej. */
function rysuj({ pomiary = true } = {}) {
  if (!widok) return;
  // Samo imię klienta. „Marek X 1.0" — numer wersji był dla trenera,
  // klientowi nic nie mówił; cykl stoi w podtytule (26.09.2026).
  $("#tytul").textContent = widok.klient;

  // Bez ćwiczeń, przy których nie ma czego mierzyć (masa ciała, czas…).
  // Liczone razem z nimi nie schodziły nigdy do zera — i baner o brakujących
  // ciężarach wisiał przez cały cykl w każdym planie z choćby jednym plankiem.
  const brakuje = widok.doZmierzenia.filter((p) => !p.oneRM && !p.bezSerii);
  $("#pomiary-baner").classList.toggle("ukryty",
    brakuje.length === 0 || pomiaryUsunieteW === kluczZwiniecia());
  $("#pomiary-baner").open = pomiaryZwinieteW !== kluczZwiniecia();
  // Zwinięty baner to jedna linijka — liczba zostaje, żeby było widać, że
  // sprawa nie jest zamknięta. Krótko, jak „0 z 1” przy tygodniu: dłuższe
  // „brakuje w 6 ćwiczeniach” łamało się na telefonie w pół frazy.
  // Rozwinięty mówi to samo pełnym zdaniem niżej.
  $("#pomiary-licznik").textContent = `${brakuje.length} do ustalenia`;
  $("#pomiary-tresc").textContent = brakuje.length === 1
    ? "W jednym ćwiczeniu nie znam jeszcze Twojego ciężaru. Wybierz, jak go ustalić."
    : `W ${brakuje.length} ćwiczeniach nie znam jeszcze Twoich ciężarów. `
      + "Wybierz, jak je ustalić.";
  if (!$("#rpe-baner").firstChild) $("#rpe-baner").append(objasnienieRPE());
  if (!$("#info-rpe").firstChild) $("#info-rpe").append(objasnienieRPE());
  const zrobione = widok.tygodnie.flatMap((t) => t.dni).filter((d) => d.ukonczony).length;
  const wszystkie = widok.tygodnie.flatMap((t) => t.dni).length;
  // Cykl znaczkiem, postęp słowami i paskiem (18.10.2026).
  $("#podtytul").replaceChildren(el("span", "znaczek-cyklu", `Cykl ${widok.wersja}`),
    el("span", "", `${zrobione} z ${wszystkie} treningów za Tobą`));
  const procentCyklu = wszystkie ? Math.round((100 * zrobione) / wszystkie) : 0;
  $("#postep-cyklu").classList.toggle("ukryty", wszystkie === 0);
  $("#postep-cyklu").setAttribute("aria-valuenow", String(procentCyklu));
  $(".postep-cyklu-wypelnienie").style.width = `${procentCyklu}%`;

  // Domknięcie cyklu. Ostatni trening kończył się dotąd tak samo jak każdy
  // inny — lista samych ptaszków i cisza. To jest ta chwila, w której klient
  // ma prawo wiedzieć, że skończył i że trener już o tym wie.
  const domkniety = wszystkie > 0 && zrobione >= wszystkie;
  // Trener zakończył cykl wcześniej (23.11.2026, „jeden trening zostanie
  // pominięty, a mimo to chcę zakończyć cykl”) — ten sam baner, inne słowa.
  const zakonczonyWczesniej = !domkniety && !!widok.zakonczony;
  // „Zakończ cykl” u klienta — tylko gdy cykl trwa i coś jeszcze zostało.
  $("#koniec-cyklu-klienta").classList.toggle("ukryty", domkniety || !!widok.zakonczony || wszystkie === 0);
  $("#baner-koniec").classList.toggle("ukryty", !domkniety && !zakonczonyWczesniej);
  $("#koniec-tytul").textContent = zakonczonyWczesniej
    ? "Cykl zakończony" : "Cykl zrobiony — wszystkie treningi za Tobą";
  if (zakonczonyWczesniej) {
    const pominiete = wszystkie - zrobione;
    $("#koniec-tresc").textContent = `${widok.zakonczonyPrzez === "klient" ? "Zakończyłeś ten cykl" : "Trener zakończył ten cykl"}. `
      + `Za Tobą ${zrobione} z ${wszystkie} treningów, `
      + `${pominiete} ${odmiana(pominiete, ["pominięty", "pominięte", "pominiętych"])}. `
      + "Kolejny plan pokaże ten sam link, gdy będzie gotowy.";
  }
  if (domkniety) {
    const serie = widok.tygodnie
      .flatMap((t) => t.dni).flatMap((d) => d.cwiczenia)
      .filter((c) => c.ciezarWykonany != null).length;
    // Długość cyklu (22.11.2026): plan może mieć od 4 do 12 tygodni roboczych.
    const robocze = widok.tygodnie.filter((t) => !t.rodzaj).length;
    $("#koniec-tresc").textContent =
      `${robocze === 6 ? "Sześć tygodni" : `${robocze} ${odmiana(robocze, ["tydzień", "tygodnie", "tygodni"])}`}, ${wszystkie} treningów`
      + (serie ? `, ${serie} zapisanych serii` : "")
      + ". Trener widzi, że skończyłeś, i przygotuje kolejny cykl — "
      + "ten sam link pokaże go, gdy będzie gotowy.";
  }

  rysujTygodnie();
  rysujNoweOdTrenera();
  rysujPowiadomienia();
  rysujInstrukcje();
  rysujInstalacje();
  if (biezacy) rysujTrening();
  // Panel prowadzenia przerysowujemy tylko wtedy, gdy klient w nim akurat nie
  // pisze: podmiana pola pod palcem zamyka na telefonie klawiaturę w połowie
  // wpisywanej liczby.
  if (biezacy && !$("#ekran-seria").classList.contains("ukryty")
    && !$("#ekran-seria").contains(document.activeElement)) rysujSerie();
  if (pomiary) rysujPomiary();
  rysujModuly();
  if (pomiary) rysujPostep();
}

/**
 * Postęp klienta. Wszystko liczy się z tego, co sam wpisał przy ćwiczeniach —
 * nie ma tu osobnego formularza do wypełniania poza wagą.
 */
/**
 * Historia przez wszystkie cykle.
 *
 * Pobierana osobno i tylko przy otwarciu ekranu postępu: widok treningu wraca
 * z serwera przy każdym dotknięciu oceny, a historii nie ma po co przeliczać
 * dwadzieścia razy w trakcie jednego treningu. Zapisujemy ją lokalnie, więc
 * przy następnym wejściu widać ją od razu, także bez zasięgu.
 */
async function wczytajHistorie() {
  const zapamietana = czytaj(KLUCZ_HISTORII);
  if (zapamietana && !historia) {
    try { historia = JSON.parse(zapamietana); } catch { /* uszkodzone — pobierzemy */ }
  }
  try {
    const odp = await fetch(`/api/klient/${TOKEN}/historia`);
    if (odp.ok) {
      historia = await odp.json();
      try { localStorage.setItem(KLUCZ_HISTORII, JSON.stringify(historia)); } catch { /* pełna pamięć */ }
    }
  } catch { /* brak sieci — zostaje zapamiętana */ }
}

/** `100 → 112,5 → 125` */
function ciagLiczb(wartosci) {
  return wartosci.map((w) => liczba(w)).join(" → ");
}

function rysujHistorie(kontener) {
  if (!historia || historia.razem.cykli < 2) return;

  const blok = el("div", "cwiczenie");
  blok.append(el("div", "modul-tytul", "Przez wszystkie cykle"));

  const miesiace = historia.razem.dniWspolpracy === null
    ? null : Math.round(historia.razem.dniWspolpracy / 30);
  const czesci = [`${historia.razem.cykli} cykle`];
  if (miesiace) czesci.push(`${miesiace} ${miesiace === 1 ? "miesiąc" : "miesięcy"}`);
  if (historia.razem.zaplanowanych > 0) {
    czesci.push(`${historia.razem.ukonczonych} z ${historia.razem.zaplanowanych} treningów`);
  }
  blok.append(el("div", "modul-poziom", czesci.join(" · ")));

  if (historia.cwiczenia.length === 0) {
    blok.append(el("p", "brama",
      "Gdy to samo ćwiczenie wróci w kolejnym cyklu, zobaczysz tu, jak zmienił się ciężar."));
  }
  for (const c of historia.cwiczenia) {
    const w = el("div", "modul-blok");
    w.append(el("span", "nazwa", c.nazwa));
    const zmiana = c.zmianaProc === null ? ""
      : `  (${c.zmianaProc > 0 ? "+" : ""}${String(c.zmianaProc).replace(".", ",")}%)`;
    w.append(el("span", "tresc", `${ciagLiczb(c.punkty.map((p) => p.oneRM))} kg${zmiana}`));
    blok.append(w);
  }
  blok.append(el("p", "brama", "Szacowany ciężar maksymalny na wejściu w każdy cykl."));
  kontener.append(blok);
}

function rysujPostep() {
  const p = widok.postep;
  const kontener = $("#postep");
  kontener.replaceChildren();
  if (!p) return;

  rysujHistorie(kontener);

  // frekwencja
  const f = el("div", "cwiczenie");
  f.append(el("div", "modul-tytul", "Frekwencja"));
  f.append(el("div", "modul-poziom",
    `${p.frekwencja.ukonczonych} z ${p.frekwencja.zaplanowanych} treningów`));
  for (const t of p.frekwencja.tygodnie) {
    const w = el("div", "modul-blok");
    w.append(el("span", "nazwa", `Tydzień ${t.numer ?? t.tydzien}${dopisekTygodnia(t.rodzaj)}`));
    const kropki = el("span", "tresc kropki");
    for (let i = 0; i < t.zDnia; i++) {
      kropki.append(el("span", `kropka ${i < t.ukonczonych ? "zrobiona" : ""}`, "●"));
    }
    w.append(kropki);
    f.append(w);
  }
  kontener.append(f);

  // waga
  //
  // Zgłoszone z testów: wpisanej wagi nie dało się zatwierdzić. Zapis szedł
  // dopiero po stuknięciu obok pola — nic o tym nie mówiło — a po nim pole
  // się czyściło, u góry dalej stało „—" i wyglądało to, jakby wpis zniknął.
  // Teraz jest przycisk (i Enter), a zapisana waga pokazuje się od razu.
  const waga = el("div", "cwiczenie");
  waga.append(el("div", "modul-tytul", "Waga ciała"));
  const ostatnia = p.waga.punkty.at(-1);
  const poziom = el("div", "modul-poziom", ostatnia
    ? `${liczba(ostatnia.kg)} kg${p.waga.zmianaKg ? `  (${zeZnakiem(p.waga.zmianaKg)} kg)` : ""}`
    : "—");
  waga.append(poziom);
  const formularz = el("form", "pole-wagi");
  const wKg = el("input");
  wKg.type = "number";
  wKg.inputMode = "decimal";
  wKg.min = "0";
  wKg.step = "0.1";
  wKg.placeholder = "np. 78,5";
  wKg.setAttribute("aria-label", "Dzisiejsza waga w kg");
  const zapiszWage = el("button", "glowny", "Zapisz");
  zapiszWage.type = "submit";
  formularz.append(wKg, el("span", "razy", "kg"), zapiszWage);
  const potwierdzenie = el("p", "potwierdzenie-wagi ukryty");
  formularz.onsubmit = (e) => {
    e.preventDefault();
    const kg = Number(String(wKg.value).replace(",", ".")) || 0;
    // Te same granice co na serwerze — lepiej powiedzieć przy polu, niż
    // żeby zapis odbił się od serwera bez słowa wyjaśnienia.
    if (kg < 20 || kg > 400) {
      potwierdzenie.textContent = "Wpisz wagę w kilogramach, np. 78,5.";
      potwierdzenie.classList.remove("ukryty");
      potwierdzenie.classList.add("blad");
      wKg.focus();
      return;
    }
    wyslij("/waga", { kg }, () => {
      // Dzień lokalny telefonu, nie UTC. Ważenie o wpół do pierwszej w nocy
      // lądowało pod wczorajszą datą, bo w UTC to jeszcze wczoraj — a serwer
      // zapisywał je pod dzisiejszą. Na ekranie pojawiały się dwa wpisy.
      const dzisiaj = new Date().toLocaleDateString("sv-SE");
      p.waga.punkty = [...p.waga.punkty.filter((x) => x.data !== dzisiaj), { data: dzisiaj, kg }];
    }, { odswiez: false });
    wKg.value = "";
    wKg.blur();
    poziom.textContent = `${liczba(kg)} kg`;
    potwierdzenie.textContent = `✓ Zapisano: ${liczba(kg)} kg · dziś`;
    potwierdzenie.classList.remove("ukryty", "blad");
  };
  waga.append(formularz, potwierdzenie);
  waga.append(el("p", "brama",
    "Wpisz swoją dzisiejszą wagę — najlepiej zmierzoną rano, po przebudzeniu."));
  if (p.waga.punkty.length > 1) {
    waga.append(el("p", "brama", p.waga.punkty
      .slice(-6)
      .map((x) => `${x.data.slice(5)} ${liczba(x.kg)}`)
      .join("  ·  ")));
  }
  kontener.append(waga);

  // ćwiczenia
  //
  // To zdanie stało wcześniej luzem pod kartą wagi — i czytało się jak jej
  // podpis. „Waga" znaczy wtedy dwie różne rzeczy w odległości dwóch linijek:
  // wagę ciała w polu wyżej i ciężar na sztandze w zdaniu niżej. Pierwsze
  // pytanie trenera po otwarciu tego ekranu brzmiało dokładnie „o co tu chodzi
  // z tą wagą". Zdanie dostaje więc własną kartę z własnym tytułem.
  if (p.cwiczenia.length === 0) {
    const pusta = el("div", "cwiczenie");
    pusta.append(el("div", "modul-tytul", "Ciężary na ćwiczeniach"));
    pusta.append(el("p", "brama",
      "Wpisuj przy ćwiczeniach, ile faktycznie podniosłeś — tutaj zobaczysz, jak to rośnie."));
    kontener.append(pusta);
    return;
  }
  for (const c of p.cwiczenia) {
    const karta = el("div", "cwiczenie");
    karta.append(el("div", "modul-tytul", c.nazwa));
    // Nagłówek z siły (szacowane 1RM), nie z kilogramów na sztandze — te
    // zmienia sam plan. Przy jednym tygodniu nie ma z czym porównać, więc
    // zamiast „bez zmiany" mówimy wprost, że to pierwszy pomiar.
    //
    // Liczą się tylko tygodnie z wpisanym ciężarem i powtórzeniami. Zgłoszone
    // z testów: „Pierwszy pomiar" przy ćwiczeniu robionym już wcześniej —
    // wtedy tylko ocenionym, bez serii. Stąd zdanie, co się tu liczy.
    //
    // Ciężar ustawiany ręcznie (bez1RM) porównuje same kilogramy.
    const jedenTydzien = (c.tygodni ?? 1) < 2;
    const [od, do_] = c.bez1RM
      ? [c.ciezarPierwszy, c.ciezarOstatni] : [c.oneRMPierwszy, c.oneRMOstatni];
    const co = c.bez1RM ? "Ciężar" : "1RM ≈";
    karta.append(el("div", "modul-poziom", jedenTydzien
      ? "Na razie wpisy z jednego tygodnia — zmianę zobaczysz po kolejnym"
      : od === do_
        ? `${co} ${liczba(do_)} kg — bez zmiany`
        : `${co} ${liczba(od)} → ${liczba(do_)} kg`
          + (!c.bez1RM && c.zmiana1RMProc != null ? `  (${zeZnakiem(c.zmiana1RMProc)}%)` : "")));
    if (jedenTydzien) {
      karta.append(el("p", "drobne",
        "Liczą się tygodnie z wpisanym ciężarem i powtórzeniami — sama ocena ich nie ma."));
    }
    for (const punkt of c.punkty) {
      const w = el("div", "modul-blok");
      w.append(el("span", "nazwa",
        `Tydzień ${punkt.numer ?? punkt.tydzien}${dopisekTygodnia(punkt.rodzaj)}`));
      w.append(el("span", "tresc", `${liczba(punkt.ciezar)} kg × ${punkt.powtorzenia}`
        + (punkt.oneRM != null ? `  ·  1RM ≈ ${liczba(punkt.oneRM)} kg` : "")));
      karta.append(w);
    }
    kontener.append(karta);
  }
}

const zeZnakiem = (n) => `${n > 0 ? "+" : ""}${liczba(n)}`;

/**
 * Oddech i bieg — to, co klient robi między treningami na siłowni.
 * Trener wypełnia dane w konsoli; tutaj są tylko do czytania.
 */
/**
 * „Twój postęp” schowany (trener, 17.10.2026: „usuńmy na razie zakładkę
 * »twój postęp« z treningu — dodamy ją kiedyś, jak będzie lepiej
 * dopracowana”). Ekran i jego kod zostają — wraca jednym przełącznikiem.
 * W pamięci telefonu `postep-widoczny` = „1” pokazuje go (przegląd klienta
 * i podgląd trenera), u klientów go nie ma.
 */
const POSTEP_WIDOCZNY = (() => {
  try { return localStorage.getItem("postep-widoczny") === "1"; } catch { return false; }
})();

function rysujModuly() {
  $("#pokaz-postep").classList.toggle("ukryty", !POSTEP_WIDOCZNY);
  const m = widok.moduly;
  const dawka = m?.oddech?.dawka ?? null;
  const tygodnie = m?.bieg?.tygodnie ?? [];
  const jest = Boolean(dawka) || tygodnie.length > 0;

  $("#pokaz-moduly").classList.toggle("ukryty", !jest);
  const kontener = $("#moduly");
  kontener.replaceChildren();
  if (!jest) return;

  if (dawka) kontener.append(kartaOddechu(dawka, m.oddech));

  if (tygodnie.length > 0) {
    // Zasady z arkusza (BIEG) jednym akapitem — raz, nad tygodniami.
    kontener.append(el("p", "modul-wstep",
      "Biegnij czas, nie kilometry — dystans to szacunek. Tempo jest celem, tętno podajemy "
      + "tylko orientacyjnie. Jeśli na biegu spokojnym nie da się mówić pełnym zdaniem, zwolnij "
      + "niezależnie od zegarka. Tydzień 4 jest celowo lżejszy."));
  }
  // Rozwinięty tydzień, w którym klient jest w planie siłowym; reszta zwinięta.
  const biezacy = Math.min(pierwszyNiezrobiony()?.tydzien ?? 1, 6);
  for (const t of tygodnie) {
    const karta = el("details", "cwiczenie modul-bieg");
    karta.open = t.tydzien === biezacy;
    const naglowek = el("summary", "modul-tytul");
    naglowek.append(el("span", "", `Bieg · tydzień ${t.tydzien}${t.tydzien === 4 ? " (lżejszy)" : ""}`),
      el("span", "modul-ile", `${t.jednostki.length} ${odmiana(t.jednostki.length, ["bieg", "biegi", "biegów"])}`
        + ` · ${t.jednostki.reduce((a, j) => a + j.minutRazem, 0)} min`));
    karta.append(naglowek);
    for (const j of t.jednostki) karta.append(jednostkaBiegu(j));
    kontener.append(karta);
  }
}

/** „05:15" → „5:15". */
const tempoKrotko = (t) => (t || "").replace(/^0/, "");

/**
 * Jedna jednostka biegowa — od 27.09.2026 rozpisana na tempie i czasie
 * (trener): nazwa i czas, duże tempo części głównej, przebieg krok po kroku,
 * a drobno szacowany dystans i tętno „orientacyjnie".
 */
function jednostkaBiegu(j) {
  const w = el("div", "jednostka-biegu");
  const gora = el("div", "jb-gora");
  gora.append(el("span", "nazwa", j.typ), el("span", "czas", `${j.minutRazem} min`));
  w.append(gora);
  if (j.tempoTekst) {
    const tempo = el("div", "jb-tempo");
    tempo.append(el("span", "duze", tempoKrotko(j.tempoTekst)), el("span", "jednostka", " /km"));
    if (j.powtorzen) tempo.append(el("span", "dopisek", " na odcinkach"));
    w.append(tempo);
  }
  if (j.kroki?.length > 1) {
    const lista = el("ol", "jb-kroki");
    for (const k of j.kroki) lista.append(el("li", "", k));
    w.append(lista);
  }
  const drobne = [];
  if (j.powtorzen && j.tempoSpokojneTekst) {
    drobne.push(`rozgrzewka, trucht i schłodzenie: ${tempoKrotko(j.tempoSpokojneTekst)} /km`);
  }
  if (j.dystansKm !== null) drobne.push(`≈ ${liczba(j.dystansKm)} km`);
  // Bez wieku i bez zmierzonego HR max tętna nie da się policzyć — to zwykłe
  // niedopełnione pole, nie awaria. Pytamy o liczbę, bo to ona ma się pokazać.
  if (j.strefa?.odUd != null) drobne.push(`tętno orientacyjnie ${j.strefa.odUd}–${j.strefa.doUd}`);
  if (drobne.length) w.append(el("div", "jb-drobne", drobne.join(" · ")));
  return w;
}

/**
 * Trening oddechowy — dawka z testu TWOT i przy każdym kroku to, JAK go
 * zrobić: teksty trenera z arkusza (zakładka ODDECH). Do 27.09.2026 klient
 * widział samą dawkę w skrótach („Breathe Light, głód powietrza 3/10") i nie
 * było wiadomo, o co chodzi.
 */
function kartaOddechu(dawka, oddech) {
  const o = oddech.objasnienia ?? {};
  const karta = el("div", "cwiczenie modul-oddech");
  karta.append(el("div", "modul-tytul", "Trening oddechowy"));
  if (dawka.zatrzymane) {
    karta.append(el("p", "brama", dawka.brama));
    return karta;
  }
  if (o.wstep) karta.append(el("p", "modul-wstep", o.wstep));
  karta.append(el("div", "modul-poziom", dawka.czestotliwosc.replace("×/tydz", "× w tygodniu")));
  const twot = oddech.wejscie?.twot;
  karta.append(el("div", "drobne",
    `Poziom: ${dawka.poziom}${twot != null ? ` · Twój wynik TWOT: ${liczba(twot)} s` : ""}`));

  const kroki = el("ol", "kroki-oddechu");
  for (const [litera, nazwa, tresc] of [
    ["A", "Rozgrzewka", dawka.blokA], ["B", "Praca", dawka.blokB], ["C", "Wyciszenie", dawka.blokC],
  ]) {
    const k = el("li", "krok-oddechu");
    k.append(el("div", "krok-nazwa", nazwa), el("div", "krok-dawka", tresc));
    // Technika tylko tam, gdzie jest co robić — „bez bezdechów" jej nie ma.
    if (!/^bez /.test(tresc)) {
      for (const t of o.technika?.[litera] ?? []) {
        const p = el("p", "krok-jak");
        p.append(el("strong", "", `${t.nazwa}: `), document.createTextNode(t.tekst));
        k.append(p);
      }
    }
    kroki.append(k);
  }
  karta.append(kroki);
  karta.append(el("p", "brama", dawka.brama));

  if (o.przerwij?.length) {
    const stop = el("div", "oddech-stop");
    stop.append(el("strong", "", "Przerwij, gdy: "), document.createTextNode(o.przerwij.join(" ")));
    karta.append(stop);
  }
  for (const [tytul, punkty] of [
    ["Jak zmierzyć TWOT?", [...(o.pomiar ?? []), ...(o.coMowi ?? [])]],
    ["Kiedy powtórzyć test?", o.retest ?? []],
  ]) {
    if (!punkty.length) continue;
    const d = el("details", "rpe");
    d.append(el("summary", "", tytul));
    const lista = el("ul", "punkty");
    for (const p of punkty) lista.append(el("li", "", p));
    d.append(lista);
    karta.append(d);
  }
  return karta;
}

// ── dobieranie ciężaru według RPE ──────────────────────────────────
//
// Druga droga na start cyklu: bez serii maksymalnych. Klient bierze się od
// razu za trening, dobiera ciężar tak, żeby zgadzał się z RPE z planu, i wpisuje
// serię — serwer liczy z niej 1RM, a z niego resztę planu (`kalibracja.ts`).
//
// Cała ta droga stoi na jednym warunku: klient musi wiedzieć, co znaczy
// „RPE 8". Stąd objaśnienie przy każdym miejscu, w którym ma dobrać ciężar —
// zwinięte, bo po pierwszym treningu nikt go już nie potrzebuje.

/**
 * Ile powtórzeń w zapasie przy danym RPE: 8 → „2", 7,5 → „2–3".
 * To definicja skali, nie reguła planu — dlatego może stać w telefonie.
 */
const wZapasie = (rpe) => {
  const z = 10 - rpe;
  return Number.isInteger(z) ? String(z) : `${Math.floor(z)}–${Math.ceil(z)}`;
};

/** Jedno zdanie: jaki ciężar wziąć, żeby zgadzał się z planem. */
function jakDobrac(powtorzenia, rpe) {
  if (rpe >= 10) return `Weź taki ciężar, żeby ${powtorzenia}. powtórzenie było ostatnim, `
    + "jakie zrobisz czysto.";
  return `Weź taki ciężar, żeby po ${powtorzenia}. powtórzeniu mieć jeszcze `
    + `${wZapasie(rpe)} w zapasie.`;
}

/**
 * Uwaga trenera do ćwiczenia (30.10.2026) — zwinięta, rozwija się dotknięciem.
 * Trener: „na liście i w panelu ma być widoczna — może nie od razu, ale
 * w formie rozwijanej, żeby nie zajmowała dużo miejsca”. Rozwinięta zostaje
 * rozwinięta, gdy lista się przerysuje (po każdej ocenie i serii) — i ta sama
 * na liście i w panelu, do zamknięcia aplikacji. Tekst trenera nie idzie przez
 * słownik (`translate="no"`): w planie po angielsku przychodzi z serwera
 * już przetłumaczony.
 */
const otwarteUwagi = new Set();
function uwagaTrenera(c) {
  if (!c?.uwaga?.length) return null;
  const blok = el("details", "uwaga-trenera");
  blok.open = otwarteUwagi.has(c.positionId);
  blok.ontoggle = () => (blok.open ? otwarteUwagi.add(c.positionId) : otwarteUwagi.delete(c.positionId));
  blok.append(el("summary", "", "Uwaga trenera"));
  const tresc = el("div", "uwaga-tresc");
  tresc.setAttribute("translate", "no");
  for (const linia of c.uwaga) tresc.append(el("p", "", linia));
  blok.append(tresc);
  return blok;
}

/**
 * Notatka i nagrania klienta przy ćwiczeniu (29.11.2026). Trener: „opcja przy
 * każdym ćwiczeniu, żeby klient mógł dopisać uwagi”, potem nagrania z jego
 * komentarzem — włączane przy kliencie w konsoli (`widok.nagrania`).
 *
 * Notatka należy do tego tygodnia; w kolejnych telefon pokazuje ostatnią
 * jako przypomnienie („Twoja notatka z T1: …”), bez przełączników. Zwinięte
 * jak uwaga trenera; rozwinięte zostaje rozwinięte do zamknięcia aplikacji.
 */
const otwarteNotatki = new Set();
const ZGODA_NAGRAN = "zgoda-nagrania";
function notatkaINagrania(c) {
  if (!c || !biezacy) return null;
  const tydzien = biezacy.tydzien;
  const nagrania = c.nagrania ?? [];
  // Odpowiedź trenera na notatkę (11.12.2026) liczy się jak każda inna od trenera.
  const odTrenera = pozycjeOdTrenera(c, tydzien);
  const nowyKomentarz = nagrania.some((n) => n.komentarz || n.ocena || n.odpowiedzi?.length) || !!c.notatkaOdpowiedz;
  const blok = el("details", "notatka-klienta");
  const klucz = `${c.positionId}/${tydzien}`;
  blok.dataset.klucz = klucz;
  blok.open = otwarteNotatki.has(klucz);
  blok.ontoggle = () => {
    if (blok.open) {
      otwarteNotatki.add(klucz);
      // Otwarte — odpowiedź trenera obejrzana, „Nowe od trenera” znika.
      if (odTrenera.some(nowaOdpowiedz)) { for (const n of odTrenera) oznaczObejrzane(n); rysujNoweOdTrenera(); }
    } else otwarteNotatki.delete(klucz);
  };
  const naglowek = widok.nagrania ? "Twoja notatka i nagrania" : "Twoja notatka";
  const znaczki = [c.notatka ? "✓" : null, nagrania.length ? `🎥 ${nagrania.length}` : null,
    nowyKomentarz ? (odTrenera.some(nowaOdpowiedz) ? "💬 nowe od trenera" : "💬 trener") : null].filter(Boolean).join(" · ");
  const podsumowanie = el("summary", "");
  podsumowanie.append(el("span", "", naglowek));
  if (znaczki) podsumowanie.append(el("span", "znaczki-notatki", znaczki));
  blok.append(podsumowanie);

  if (c.notatkaWczesniej && !c.notatka) {
    const p = el("p", "notatka-wczesniej");
    p.append(el("span", "", `Twoja notatka z tygodnia ${c.notatkaWczesniej.tydzien}: `));
    const t = el("span", "", c.notatkaWczesniej.tekst);
    t.setAttribute("translate", "no");
    p.append(t);
    blok.append(p);
  }
  const pole = el("textarea", "pole-notatki");
  pole.rows = 2;
  pole.maxLength = 500;
  // Bez translate="no": treść pola to wartość (słownik jej nie rusza), a podpowiedź ma iść po angielsku.
  pole.value = c.notatka ?? "";
  const stan = el("span", "stan-notatki drobne", "");
  const zapisz = el("button", "poboczny", "Zapisz notatkę");
  zapisz.onclick = () => {
    const tekst = pole.value.trim();
    if ((c.notatka ?? "") === tekst) return;
    wyslij("/notatka", { positionId: c.positionId, tydzien, tekst }, () => { c.notatka = tekst || null; },
      { odswiez: false });
    stan.textContent = tekst ? "Zapisane ✓" : "Usunięte";
  };
  const rzad = el("div", "rzad-notatki");
  rzad.append(zapisz, stan);
  blok.append(pole, rzad);
  if (c.notatkaOdpowiedz) {
    const odp = el("div", "komentarz-trenera");
    odp.append(el("strong", "", "Trener:"));
    const t = el("p", "", c.notatkaOdpowiedz.tekst);
    t.setAttribute("translate", "no");
    odp.append(t);
    blok.append(odp);
  }

  if (widok.nagrania) {
    for (const n of nagrania) blok.append(kartaNagrania(n));
    const dodaj = el("button", "poboczny szeroki", "🎥 Dodaj nagranie");
    const plik = el("input");
    plik.type = "file";
    plik.accept = "video/*";
    plik.className = "ukryty";
    const postep = el("p", "drobne postep-nagrania ukryty", "");
    dodaj.onclick = async () => {
      if (!navigator.onLine) {
        komunikatNagrania(postep, "Nagranie wyślesz, gdy będzie zasięg.");
        return;
      }
      let zgoda = false;
      try { zgoda = localStorage.getItem(ZGODA_NAGRAN) === "1"; } catch { /* bez pamięci — zapytamy */ }
      if (!zgoda) {
        const tak = await okienko({
          tytul: "Nagranie dla trenera",
          akapity: [
            "Nagranie zobaczy tylko Twój trener — doda komentarz albo ocenę techniki.",
            `Najwyżej ${widok.nagrania.maksS} s. Najlepiej z boku, cała sylwetka w kadrze.`,
            "Możesz je w każdej chwili usunąć. Szczegóły: Więcej → Prywatność.",
          ],
          tak: "Rozumiem, dodaj nagranie",
          nie: "Nie teraz",
        });
        if (!tak) return;
        try { localStorage.setItem(ZGODA_NAGRAN, "1"); } catch { /* następnym razem zapytamy znowu */ }
      }
      plik.click();
    };
    plik.onchange = () => {
      const f = plik.files?.[0];
      plik.value = "";
      if (f) wyslijNagranieKlienta(c, tydzien, f, postep);
    };
    blok.append(dodaj, plik, postep);
    // Po pierwszym nagraniu — propozycja powiadomień (raz; potem w „Więcej”).
    if (nagrania.length && stanPowiadomien === "wylaczone" && !propozycjaPowiadomienOdrzucona()) {
      const rzadP = el("div", "propozycja-powiadomien");
      rzadP.append(el("span", "drobne", "🔔 Chcesz wiedzieć, kiedy trener odpowie?"));
      const tak = el("button", "poboczny maly", "Włącz powiadomienia");
      tak.onclick = () => przelaczPowiadomienia();
      const nie = el("button", "link maly", "Nie, dziękuję");
      nie.onclick = () => { odrzucPropozycjePowiadomien(); rzadP.remove(); };
      rzadP.append(tak, nie);
      blok.append(rzadP);
    }
  }
  return blok;
}

/*
 * Nowe od trenera (29.11.2026). Trener: „klient powinien dostawać
 * powiadomienie o tym, że trener dodał komentarz do filmu”. Na górze
 * aplikacji karta z odpowiedzią, której klient jeszcze nie oglądał
 * (`odpowiedzData` nowsza niż zapamiętana na tym telefonie); „Zobacz”
 * otwiera trening z tym ćwiczeniem i rozwija notatkę z nagraniem.
 */
const KLUCZ_OBEJRZANYCH = `obejrzane-${TOKEN}`;
let obejrzane = (() => {
  try { return JSON.parse(localStorage.getItem(KLUCZ_OBEJRZANYCH) ?? "{}") ?? {}; } catch { return {}; }
})();
const nowaOdpowiedz = (n) => Boolean(n.odpowiedzData && n.odpowiedzData > (obejrzane[n.id] ?? ""));
function oznaczObejrzane(n) {
  if (!n.odpowiedzData) return;
  obejrzane[n.id] = n.odpowiedzData;
  try { localStorage.setItem(KLUCZ_OBEJRZANYCH, JSON.stringify(obejrzane)); } catch { /* do zamknięcia aplikacji */ }
}
/** Nagrania z odpowiedzią i odpowiedź na notatkę — wszystko „od trenera” przy ćwiczeniu w tygodniu. */
function pozycjeOdTrenera(c, tydzien) {
  return [...(c.nagrania ?? []),
    ...(c.notatkaOdpowiedz ? [{ id: `notatka-${c.positionId}-${tydzien}`, odpowiedzData: c.notatkaOdpowiedz.data, rodzaj: "notatka" }] : [])];
}
function noweOdTrenera() {
  const lista = [];
  for (const t of widok?.tygodnie ?? []) {
    for (const d of t.dni) {
      for (const c of d.cwiczenia) {
        for (const n of pozycjeOdTrenera(c, t.tydzien)) {
          if (n.id === otwieraneNagranie || nowaOdpowiedz(n)) lista.push({ t, d, c, n });
        }
      }
    }
  }
  return lista.sort((a, b) => (b.n.odpowiedzData ?? "").localeCompare(a.n.odpowiedzData ?? ""));
}
function pokazNagranie({ t, d, c, n }) {
  oznaczObejrzane(n);
  biezacy = { tydzien: t.tydzien, dzien: d.dzien };
  otwarteNotatki.add(`${c.positionId}/${t.tydzien}`);
  otworz("#ekran-trening");
  requestAnimationFrame(() => {
    document.querySelector(`details.notatka-klienta[data-klucz="${CSS.escape(`${c.positionId}/${t.tydzien}`)}"]`)
      ?.scrollIntoView({ block: "center" });
  });
  rysujNoweOdTrenera();
}
function rysujNoweOdTrenera() {
  const karta = $("#nowe-od-trenera");
  const lista = widok ? noweOdTrenera().filter(({ n }) => nowaOdpowiedz(n)) : [];
  karta.classList.toggle("ukryty", !lista.length);
  if (!lista.length) return karta.replaceChildren();
  const { t, c, n } = lista[0];
  const opis = el("span", "nowe-opis");
  opis.append(el("strong", "", "💬 Nowe od trenera"),
    el("span", "", n.rodzaj === "notatka" ? "Odpowiedź na Twoją notatkę:" : "Odpowiedź na Twoje nagranie:"));
  // Nazwa ćwiczenia bez tłumaczenia, „tydzień N” — po angielsku też.
  const gdzie = el("span", "nowe-gdzie");
  const nazwa = el("span", "", c.nazwa);
  nazwa.setAttribute("translate", "no");
  gdzie.append(nazwa, el("span", "", ` · tydzień ${numerTygodnia(t)}`));
  opis.append(gdzie);
  if (lista.length > 1) opis.append(el("span", "drobne", `i jeszcze ${lista.length - 1}`));
  const zobacz = el("button", "glowny maly", "Zobacz");
  zobacz.onclick = () => pokazNagranie(lista[0]);
  karta.replaceChildren(opis, zobacz);
}

/**
 * Wejście z powiadomienia: `/k/<token>?nagranie=<id>` — od razu to ćwiczenie.
 * Raz; potem adres bez parametru, żeby odświeżenie nie skakało.
 */
let otwieraneNagranie = new URLSearchParams(location.search).get("nagranie");
function otworzNagranieZAdresu() {
  if (!otwieraneNagranie || !widok) return;
  const cel = noweOdTrenera().find(({ n }) => n.id === otwieraneNagranie);
  otwieraneNagranie = null;
  history.replaceState(null, "", location.pathname);
  if (cel) pokazNagranie(cel);
}

/*
 * Powiadomienia na telefon (29.11.2026): Web Push. Android — w przeglądarce;
 * iPhone/iPad — dopiero z aplikacji dodanej do ekranu początkowego (iOS 16.4+).
 * Stan: „nieobslugiwane”, „ios-dodaj”, „zablokowane”, „wylaczone”, „wlaczone”.
 */
const KLUCZ_PROPOZYCJI_POWIADOMIEN = `powiadomienia-nie-${TOKEN}`;
let stanPowiadomien = "nieobslugiwane";
const propozycjaPowiadomienOdrzucona = () => {
  try { return localStorage.getItem(KLUCZ_PROPOZYCJI_POWIADOMIEN) === "1"; } catch { return false; }
};
const odrzucPropozycjePowiadomien = () => {
  try { localStorage.setItem(KLUCZ_PROPOZYCJI_POWIADOMIEN, "1"); } catch { /* trudno */ }
};
const wspieraPowiadomienia = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const zB64u = (s) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(b, (z) => z.charCodeAt(0));
};
async function subskrypcjaTelefonu() {
  if (!wspieraPowiadomienia()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}
async function sprawdzPowiadomienia() {
  const ua = navigator.userAgent;
  const apple = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (!wspieraPowiadomienia()) stanPowiadomien = apple && !jestDodana() ? "ios-dodaj" : "nieobslugiwane";
  else if (Notification.permission === "denied") stanPowiadomien = "zablokowane";
  else {
    let sub = null;
    try { sub = await subskrypcjaTelefonu(); } catch { /* jak bez subskrypcji */ }
    stanPowiadomien = sub && Notification.permission === "granted" ? "wlaczone" : "wylaczone";
    // Serwer mógł zgubić subskrypcję (np. przeniesienie) — odnawiamy po cichu.
    if (sub && stanPowiadomien === "wlaczone") {
      fetch(`/api/klient/${TOKEN}/powiadomienia`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ subskrypcja: sub.toJSON() }) }).catch(() => {});
    }
  }
  rysujPowiadomienia();
}
const OPIS_POWIADOMIEN = {
  nieobslugiwane: "Ta przeglądarka nie pokazuje powiadomień",
  "ios-dodaj": "Na iPhonie najpierw dodaj aplikację do ekranu początkowego i otwórz ją stamtąd",
  zablokowane: "Zablokowane w ustawieniach telefonu — odblokuj je dla tej strony",
  wylaczone: "Wyłączone — dotknij, żeby wiedzieć, kiedy trener odpowie",
  wlaczone: "Włączone na tym telefonie — dotknij, żeby wyłączyć",
};
function rysujPowiadomienia() {
  // Tylko gdy trener włączył nagrania — o nich są powiadomienia.
  $("#pokaz-powiadomienia").classList.toggle("ukryty", !widok?.nagrania);
  $("#opis-powiadomien").textContent = OPIS_POWIADOMIEN[stanPowiadomien];
}
async function przelaczPowiadomienia() {
  if (stanPowiadomien === "ios-dodaj") {
    await okienko({ tytul: "Powiadomienia na iPhonie", akapity: [
      "iPhone pokazuje powiadomienia tylko z aplikacji dodanej do ekranu początkowego.",
      "Dotknij ikony udostępniania (kwadrat ze strzałką), potem „Do ekranu początkowego”. Otwórz aplikację z ikony i włącz powiadomienia w „Więcej”.",
    ], tak: "Rozumiem" });
    return;
  }
  if (stanPowiadomien === "nieobslugiwane" || stanPowiadomien === "zablokowane") {
    await okienko({ tytul: "Powiadomienia", akapity: [OPIS_POWIADOMIEN[stanPowiadomien] + "."], tak: "Rozumiem" });
    return;
  }
  try {
    if (stanPowiadomien === "wlaczone") {
      const sub = await subskrypcjaTelefonu();
      if (sub) {
        await fetch(`/api/klient/${TOKEN}/powiadomienia`, { method: "DELETE", headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
    } else {
      if (await Notification.requestPermission() !== "granted") { await sprawdzPowiadomienia(); return; }
      const { klucz } = await (await fetch(`/api/klient/${TOKEN}/powiadomienia`)).json();
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: zB64u(klucz) });
      const odp = await fetch(`/api/klient/${TOKEN}/powiadomienia`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ subskrypcja: sub.toJSON() }) });
      if (!odp.ok) { await sub.unsubscribe(); throw new Error(); }
      odrzucPropozycjePowiadomien();
    }
  } catch {
    alert("Nie udało się zmienić powiadomień — sprawdź zasięg i spróbuj jeszcze raz.");
  }
  await sprawdzPowiadomienia();
  rysuj();
}
$("#pokaz-powiadomienia").onclick = () => przelaczPowiadomienia();
// „Więcej” → „Licznik przerw”: włącza / wyłącza i przywraca ukryty przycisk w treningu.
$("#ustaw-przerwy").onclick = () => { pisz(KLUCZ_PRZYCISKU_PRZERW, null); ustawLicznikPrzerw(!licznikPrzerw()); };

function komunikatNagrania(p, tekst) {
  p.textContent = tekst;
  p.classList.remove("ukryty");
}

/** Jedno nagranie: odtwarzacz, komentarz i ocena trenera, usunięcie. */
function kartaNagrania(n) {
  const k = el("div", "nagranie-klienta");
  const wideo = el("video");
  wideo.controls = true;
  wideo.preload = "metadata";
  wideo.playsInline = true;
  wideo.src = `/api/klient/${TOKEN}/nagranie?id=${encodeURIComponent(n.id)}`;
  k.append(wideo);
  if (n.ocena || n.komentarz) {
    const kom = el("div", `komentarz-trenera ${n.ocena === "technika OK" ? "ok" : n.ocena ? "popraw" : ""}`);
    kom.append(el("strong", "", n.ocena ? `Trener: ${n.ocena === "technika OK" ? "✓ technika OK" : "△ do poprawy"}` : "Trener:"));
    if (n.komentarz) {
      const t = el("p", "", n.komentarz);
      t.setAttribute("translate", "no");
      kom.append(t);
    }
    k.append(kom);
  }
  // Zdjęcia z zaznaczeniami i filmy od trenera w odpowiedzi (29.11.2026).
  if (n.odpowiedzi?.length) {
    const odp = el("div", "komentarz-trenera odpowiedzi-trenera");
    odp.append(el("strong", "", "Od trenera:"));
    for (const o of n.odpowiedzi) {
      const adres = `/api/klient/${TOKEN}/odpowiedz?id=${encodeURIComponent(o.id)}`;
      if (o.typ.startsWith("image/")) {
        const a = el("a");
        a.href = adres;
        a.target = "_blank";
        a.rel = "noopener";
        const img = el("img");
        img.src = adres;
        img.alt = "Zaznaczenia trenera";
        img.loading = "lazy";
        a.append(img);
        odp.append(a);
      } else {
        const v = el("video");
        v.controls = true;
        v.preload = "metadata";
        v.playsInline = true;
        v.src = adres;
        odp.append(v);
      }
    }
    k.append(odp);
  }
  if (!n.ocena && !n.komentarz && !n.odpowiedzi?.length) {
    k.append(el("p", "drobne", "Trener jeszcze nie skomentował."));
  }
  const usun = el("button", "poboczny maly", "Usuń nagranie");
  usun.onclick = async () => {
    const tak = await okienko({ tytul: "Usunąć nagranie?", akapity: ["Trener też przestanie je widzieć."],
      tak: "Usuń", nie: "Zostaw" });
    if (!tak) return;
    try {
      const odp = await fetch(`/api/klient/${TOKEN}/nagranie?id=${encodeURIComponent(n.id)}`, { method: "DELETE" });
      if (!odp.ok) throw new Error();
      const nowy = await odp.json();
      if (nowy?.tygodnie) { widok = nowy; zapiszWidokLokalnie(); }
      rysuj();
    } catch {
      alert("Nie udało się usunąć — sprawdź zasięg i spróbuj jeszcze raz.");
    }
  };
  k.append(usun);
  return k;
}

/** Wysłanie nagrania: długość i rozmiar sprawdzone przed wysłaniem, pasek postępu. */
async function wyslijNagranieKlienta(c, tydzien, plikWideo, postep) {
  const { maksS, maksMB } = widok.nagrania;
  if (plikWideo.size > maksMB * 1024 * 1024) {
    komunikatNagrania(postep, `Nagranie jest za duże (najwięcej ${maksMB} MB). Nagraj krótszy fragment — do ${maksS} s.`);
    return;
  }
  const dlugosc = await new Promise((gotowe) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { gotowe(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => gotowe(null);
    v.src = URL.createObjectURL(plikWideo);
  });
  if (dlugosc && Number.isFinite(dlugosc) && dlugosc > maksS + 2) {
    komunikatNagrania(postep, `Nagranie trwa ${Math.round(dlugosc)} s — najwyżej ${maksS} s. Przytnij je w galerii telefonu.`);
    return;
  }
  const adres = `/api/klient/${TOKEN}/nagranie?planId=${encodeURIComponent(widok.planId)}`
    + `&positionId=${encodeURIComponent(c.positionId)}&tydzien=${tydzien}`;
  komunikatNagrania(postep, "Wysyłam… 0%");
  const xhr = new XMLHttpRequest();
  xhr.open("POST", adres);
  xhr.setRequestHeader("content-type", plikWideo.type || "video/mp4");
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) postep.textContent = `Wysyłam… ${Math.round((e.loaded / e.total) * 100)}%`;
  };
  xhr.onload = () => {
    let odp = null;
    try { odp = JSON.parse(xhr.responseText); } catch { /* nie JSON */ }
    if (xhr.status >= 200 && xhr.status < 300 && odp?.tygodnie) {
      widok = odp;
      zapiszWidokLokalnie();
      otwarteNotatki.add(`${c.positionId}/${tydzien}`);
      rysuj();
    } else {
      komunikatNagrania(postep, odp?.blad ?? "Nie udało się wysłać nagrania. Spróbuj jeszcze raz.");
    }
  };
  xhr.onerror = () => komunikatNagrania(postep, "Nie udało się wysłać — sprawdź zasięg i spróbuj jeszcze raz.");
  xhr.send(plikWideo);
}

/** „Co to jest RPE?" — zwinięte objaśnienie skali. */
function objasnienieRPE() {
  const d = el("details", "rpe");
  d.append(el("summary", "", "Co to jest RPE?"));
  d.append(el("p", "", "RPE mówi, jak ciężka ma być seria. Najprościej liczyć, "
    + "ile powtórzeń zostaje Ci w zapasie — ile jeszcze zrobiłbyś czysto, "
    + "gdybyś nie przerwał."));
  const tabela = el("div", "rpe-tabela");
  for (const [rpe, opis] of [
    ["10", "nic w zapasie — więcej się nie da"],
    ["9", "1 w zapasie"],
    ["8", "2 w zapasie"],
    ["7", "3 w zapasie"],
    ["6", "4 i więcej"],
  ]) {
    tabela.append(el("span", "rpe-liczba", `RPE ${rpe}`), el("span", "", opis));
  }
  d.append(tabela);
  d.append(el("p", "", "Połówki leżą pomiędzy: RPE 7,5 to 2–3 w zapasie."));
  d.append(el("p", "", "Przykład: „8 powt. · RPE 8” — ciężar, przy którym po ósmym "
    + "powtórzeniu czujesz, że dwa kolejne jeszcze byś zrobił. Wyszło za lekko? "
    + "Dołóż w następnej serii i wpisz ją — policzę od nowa."));
  return d;
}

/** Dla ćwiczenia bez ciężaru: jak go dobrać i co się stanie z wpisaną serią. */
function wskazowkaDoboru(c) {
  const blok = el("div", "dobor");
  blok.append(el("p", "", `${jakDobrac(c.powtorzenia, c.rpe)} `
    + "Wpisz, co podniosłeś — z tej serii policzę Twoje ciężary na cały plan."));
  blok.append(objasnienieRPE());
  return blok;
}

/** Na panelu stoi „dobierz” — ciężaru z planu jeszcze nie ma, klient go wybiera. */
const dobieraCiezar = (c) => Boolean(c.dobierzCiezar || c.ciezarWybieraKlient);

/** Czy przy ćwiczeniu jest już pełna seria — ta, z której policzymy ciężar. */
const seriaWpisana = (c) =>
  (c.serieWykonane ?? []).some((x) => x?.ciezar > 0 && x?.powtorzenia > 0)
  || (c.ciezarWykonany > 0 && c.powtorzeniaWykonane > 0);

/**
 * Instrukcja doboru ciężaru — tylko do chwili, w której klient wpisze serię.
 *
 * Zgłoszone z testów na żywym planie: po wpisaniu serii instrukcja wisiała
 * dalej i wyglądało to tak, jakby wpis nie zadziałał. Po wpisie zostaje jedno
 * zdanie. Zwykle widać je ułamek sekundy, zanim wróci policzony ciężar —
 * na dłużej zostaje tylko bez zasięgu, kiedy seria czeka w kolejce.
 */
function doborCiezaru(c) {
  if (seriaWpisana(c)) {
    return el("p", "dobor dobor-zapisane", "✓ Seria zapisana — z niej policzę Twój ciężar.");
  }
  // Seria bez pary — sam ciężar albo same powtórzenia. Z niej nic się nie
  // policzy, a bez tego zdania klient widzi tylko, że instrukcja dalej wisi.
  const polowka = (c.serieWykonane ?? []).find((x) => !pustaSeria(x));
  if (polowka) {
    const blok = wskazowkaDoboru(c);
    blok.prepend(el("p", "dobor-brakuje", polowka.ciezar
      ? "Dopisz powtórzenia do serii — bez nich nie policzę ciężaru."
      : "Dopisz ciężar do serii — bez niego nie policzę reszty planu."));
    return blok;
  }
  return wskazowkaDoboru(c);
}

/**
 * Ciężar „ręcznie", a trener go nie wpisał — klient dobiera go sam.
 *
 * Zgłoszone przy „Dead bug izo + OH": w panelu pole kg stało na wierzchu,
 * a na liście w kolumnie ciężaru wisiał napis z BAZY „ręczne ustawienie",
 * a pola chowały się pod „+ zapisz, co poszło". Teraz w kolumnie stoi
 * „dobierz", pola są otwarte, a zdanie znika po pierwszej pełnej serii.
 * Bez RPE-owej instrukcji z `wskazowkaDoboru` — nic się tu nie liczy z 1RM.
 */
const wlasnyCiezarDoWpisania = (c) => c.ciezarWybieraKlient && !seriaWpisana(c);
const wskazowkaWlasnegoCiezaru = () => el("p", "dobor dobor-wlasny",
  "Ciężar dobierasz sam — wpisz, z jakim robisz serie. Zostanie na kolejne tygodnie.");

/** Skąd się wziął ciężar — w tym treningu, w którym go policzyliśmy. */
const notkaKalibracji = (k) => el("p", "kalibracja", k.zmiana
  // Inny ciężar niż w planie w środku cyklu (17.10.2026).
  ? `✓ Reszta planu liczona od Twojej serii: ${liczba(k.ciezar)} kg × ${k.powtorzenia}`
  : `✓ Policzone z Twojej serii: ${liczba(k.ciezar)} kg × ${k.powtorzenia} `
    + `przy RPE ${liczba(k.rpe)}`);

/**
 * Tygodnie po cyklu (decyzja trenera z 25.09.2026): deload — lżej, RPE niżej,
 * bez TOP SETU; maksy — jedno powtórzenie na maksa w każdym boju, jednego
 * dnia. Numer na ekranie przychodzi z serwera: bez deloadu maksy są siódme.
 */
const tydzienWidoku = (nr) => widok.tygodnie.find((x) => x.tydzien === nr);
/** `1 ćwiczenie · 2 ćwiczenia · 5 ćwiczeń` — ta sama reguła co w konsoli. */
function odmiana(n, [jeden, kilka, wiele]) {
  const ostatnia = n % 10;
  const dwie = n % 100;
  if (n === 1) return jeden;
  if (ostatnia >= 2 && ostatnia <= 4 && !(dwie >= 12 && dwie <= 14)) return kilka;
  return wiele;
}
const numerTygodnia = (t) => t?.numer ?? t?.tydzien;
const dopisekTygodnia = (rodzaj) =>
  rodzaj === "deload" ? " · deload" : rodzaj === "maksy" ? " · maksy" : "";
const nazwaDnia = (t, d) =>
  t?.rodzaj === "maksy" ? "Dzień maksów" : `Dzień ${RZYMSKIE[d.dzien - 1]}`;
/**
 * Nagłówek treningu i panelu: tydzień małą linijką nad dniem, dzień duży.
 * Było „Dzień I · tydzień 3” jednym ciągiem, a pod spodem „0 z 7 ćwiczeń
 * zaczętych” — trener (17.10.2026): „napisy trochę zlewają się ze sobą”.
 */
function naglowekDnia(gdzie, t, d) {
  $(`#${gdzie}-tydzien`).textContent =
    `Tydzień ${numerTygodnia(t)} z ${widok.tygodnie.length}${dopisekTygodnia(t?.rodzaj)}`;
  $(`#${gdzie}-tytul`).textContent = nazwaDnia(t, d);
}
const OPIS_TYGODNIA = {
  deload: "Tydzień lżejszy: RPE niżej, bez TOP SETU — odpoczynek przed kolejnym cyklem.",
  maksy: "Jedno powtórzenie na maksa w każdym boju — wszystko jednego dnia.",
};

/**
 * Test 1RM dwuboju (trener, 16.10.2026). Przy rwaniu i zarzucie seria do
 * odmowy nie ma sensu i jest ryzykowna, a dobór według RPE nie działa —
 * plan stoi w procentach. Bez 1RM klient w pierwszym treningu dochodzi do
 * najcięższego czystego powtórzenia, a wpisane idzie jako seria maksymalna
 * (1 powtórzenie). Z niej serwer liczy cały plan; potem serie z planu.
 */
// Trener, 16.10.2026: „nie podoba mi się ten opis »najpierw test 1RM« —
// mało naturalny”. Teraz językiem sali: „sprawdź swój maks”.
// 17.10.2026: tym samym językiem co blok przy ćwiczeniu (brzmienie trenera).
const TEST_1RM_DWUBOJU = "Stopniowo zwiększaj ciężar, aż dojdziesz do najcięższego powtórzenia, "
  + "które jesteś w stanie zrobić dynamicznie i z zachowaniem dobrej techniki. "
  + "Wpisz ten ciężar — powtórzenia: 1.";
const TOP_SET_DWUBOJU_BEZ_1RM = "Najpierw sprawdź swój maks — przy seriach tego ćwiczenia. "
  + "Od niego policzę ciężar TOP SETU.";

/**
 * Ćwiczenia, przy których test 1RM odbył się w tym treningu — po dojściu do
 * maksimum klient jest rozgrzany, więc rampy do serii roboczych już nie
 * pokazujemy. Pamięć tej sesji wystarczy: rampa i tak znika po 1. serii.
 */
const poTescie1RM = new Set();
const kluczTestu = (c) => `${widok?.planId}:${biezacy?.tydzien}:${biezacy?.dzien}:${c.positionId}`;

function blokProbyMaksu(c) {
  const blok = el("div", "dobor proba-maksu");
  blok.append(el("p", "proba-tytul", "Najpierw sprawdź swój maks"));
  // Brzmienie trenera, 17.10.2026.
  blok.append(el("p", "", "Stopniowo zwiększaj ciężar, aż dojdziesz do najcięższego powtórzenia, "
    + "które jesteś w stanie zrobić dynamicznie i z zachowaniem dobrej techniki. Wpisz ten "
    + "ciężar — na jego podstawie będą policzone ciężary w reszcie planu."));
  const wiersz = el("div", "proba-pola");
  const pole = el("input");
  pole.type = "number"; pole.inputMode = "decimal"; pole.min = "0"; pole.step = "0.5";
  pole.placeholder = "kg";
  pole.setAttribute("aria-label", "Twój maks w kilogramach");
  const zapisz = el("button", "glowny", "Zapisz maks");
  zapisz.type = "button";
  const notka = el("p", "drobne proba-notka");
  zapisz.onclick = async () => {
    const kg = Number(String(pole.value).replace(",", "."));
    if (!(kg > 0)) { pole.focus(); return; }
    zapisz.disabled = true;
    poTescie1RM.add(kluczTestu(c));
    await wyslij("/serie", { cwiczenieId: c.cwiczenieId, ciezar: kg, powtorzenia: 1 }, () => {
      const p = widok?.doZmierzenia.find((x) => x.cwiczenieId === c.cwiczenieId);
      if (p) { p.ciezar = kg; p.powtorzenia = 1; p.oneRM = kg; }
    }, { odswiez: false });
    // Ciężary liczy serwer — bez zasięgu test czeka w kolejce, a plan się
    // przeliczy, gdy wróci połączenie.
    const swiezy = dzienBiezacy()?.cwiczenia.find((x) => x.positionId === c.positionId);
    if (swiezy?.probaMaksu) {
      zapisz.disabled = false;
      notka.textContent = `✓ Zapisane: ${liczba(kg)} kg. Ciężary policzę, gdy wróci zasięg.`;
      return;
    }
    if (!$("#ekran-seria").classList.contains("ukryty")) rysujPanel();
    else rysujTrening();
  };
  pole.onkeydown = (e) => { if (e.key === "Enter") zapisz.click(); };
  wiersz.append(pole, el("span", "razy", "kg × 1"), zapisz);
  blok.append(wiersz, notka);
  return blok;
}

/**
 * Próba maksymalna — co zrobić i co wpisać. Ciężar w planie to obecne 1RM:
 * punkt odniesienia, nie polecenie. Wynik wchodzi do kolejnego cyklu.
 */
function wskazowkaMaksu(c) {
  if (seriaWpisana(c)) {
    return el("p", "dobor dobor-zapisane", "✓ Wynik zapisany — trener dostanie go do kolejnego cyklu.");
  }
  return el("p", "dobor dobor-maks",
    "Rozgrzej się stopniowo, potem jedno powtórzenie na maksa (RPE 10). "
    + (typeof c.ciezar === "number"
      ? `Twoje obecne 1RM to ${liczba(c.ciezar)} kg — jeśli idzie lekko, dołóż. `
      : "")
    + "Wpisz ciężar, który udało się podnieść.");
}

/**
 * Licznik pod tytułem dnia. Próby maksymalnej się nie ocenia — liczy się,
 * ile wyników jest wpisanych. Osobno, bo wpis wyniku nie przerysowuje listy.
 */
function pokazPostepTreningu(d) {
  const t = tydzienWidoku(biezacy.tydzien);
  const wpisane = d.cwiczenia.filter((c) => seriaWpisana(c)).length;
  // Bez „ocenionych": w panelu „OK" się nie klika (brak oceny = OK), więc
  // licznik ocen nic by nie mówił. Liczy ćwiczenia, w których coś się już
  // działo — wpisana seria albo ocena.
  const zaczete = d.cwiczenia.filter((c) => seriaWpisana(c) || c.feedback).length;
  $("#trening-postep").textContent = d.ukonczony
    ? "Trening zakończony"
    : t?.rodzaj === "maksy"
      ? `${wpisane} z ${d.cwiczenia.length} wyników wpisanych`
      : `${zaczete} z ${d.cwiczenia.length} ćwiczeń zaczętych`;
}

/**
 * Rozgrzewka na początek dnia — to, co trener wpisał przy dniu w konsoli
 * (25.09.2026). Zwijana: rozwinięta, dopóki w dniu nic nie jest zrobione,
 * potem zwinięta, żeby nie zabierała miejsca w środku treningu.
 */
function kartaRozgrzewki(r, otwarta) {
  const karta = el("details", "rozgrzewka");
  karta.open = otwarta;
  karta.append(el("summary", "", "Rozgrzewka"));
  const lista = el("ul", "rozgrzewka-lista");
  for (const linia of r.linie) lista.append(el("li", "", linia));
  karta.append(lista);
  // Film z YouTube gra w karcie w aplikacji (16.10.2026), inny link otwiera
  // się jak dotąd. Tylko http(s) — serwer sprawdza to samo, a tu i tak nie ufamy.
  const film = przyciskFilmu(r.film, r.karta);
  if (film) karta.append(film);
  return karta;
}

/** Czy w dniu jest już cokolwiek zrobione — wtedy rozgrzewka się zwija. */
const cosZrobione = (d) => d.ukonczony
  || d.cwiczenia.some((c) => seriaWpisana(c) || (c.serieWykonane ?? []).some((x) => !pustaSeria(x)));

/** Pierwszy trening, którego klient jeszcze nie zrobił — tam prowadzi „zacznij od razu". */
function pierwszyNiezrobiony() {
  for (const t of widok.tygodnie) {
    const d = t.dni.find((x) => !x.ukonczony);
    if (d) return { tydzien: t.tydzien, dzien: d.dzien };
  }
  return null;
}

/** Tygodnie rozwinięte albo zwinięte ręką klienta — wygrywają z domyślnym. */
const rozwinieteTygodnie = new Map();

function rysujTygodnie() {
  const kontener = $("#tygodnie");
  kontener.replaceChildren();

  // Przycisk do następnego treningu — pierwszego niedomkniętego. Zaczęty,
  // a niedomknięty (klient wyszedł w połowie) to „wróć", nie „następny".
  // Cykl zakończony przez trenera — nie ma już „następnego treningu”.
  const cel = widok.zakonczony ? null : pierwszyNiezrobiony();
  const nastepny = $("#nastepny-trening");
  nastepny.classList.toggle("ukryty", !cel);
  if (cel) {
    const t = tydzienWidoku(cel.tydzien);
    const d = t.dni.find((x) => x.dzien === cel.dzien);
    const zaczety = d.cwiczenia.some((c) => c.feedback
      || (c.serieWykonane ?? []).some((x) => !pustaSeria(x)));
    // Karta zamiast jednej linijki (18.10.2026): co, który dzień, skład.
    nastepny.replaceChildren(
      el("span", "cta-etykieta", zaczety ? "Wróć do treningu" : "Następny trening"),
      el("span", "cta-cel", `${nazwaDnia(t, d)} · tydzień ${numerTygodnia(t)}`),
      el("span", "cta-sklad", d.cwiczenia.map((c) => c.nazwa).filter(Boolean).join(" · ")),
    );
    nastepny.onclick = () => {
      biezacy = { ...cel };
      otworz("#ekran-trening");
    };
  }

  // Rozwinięty jest tydzień następnego treningu, reszta zwinięta do jednej
  // linijki (26.09.2026). Osiemnaście jednakowych kafelków „Dzień I · 7 ćwiczeń"
  // trzeba było przewijać, żeby znaleźć, gdzie się jest. Po całym cyklu —
  // ostatni tydzień.
  const biezacyTydzien = cel?.tydzien
    ?? (widok.zakonczony ? widok.tygodnie.findLast((t) => t.dni.some((d) => d.ukonczony))?.tydzien : undefined)
    ?? widok.tygodnie.at(-1)?.tydzien;
  for (const t of widok.tygodnie) {
    const zrobioneDni = t.dni.filter((d) => d.ukonczony).length;
    const caly = t.dni.length > 0 && zrobioneDni === t.dni.length;
    const teraz = t.tydzien === biezacyTydzien && !caly && !widok.zakonczony;
    const blok = el("details", `tydzien ${t.rodzaj ? `po-cyklu ${t.rodzaj}` : ""}`
      + `${caly ? " zrobiony" : ""}${teraz ? " biezacy" : ""}`);
    blok.open = rozwinieteTygodnie.get(t.tydzien) ?? t.tydzien === biezacyTydzien;
    const naglowek = el("summary", "tydzien-tytul");
    // „Tydzień 1 z 6 ···· 1 z 3” — dwa razy „z” w jednym wierszu zlewało się
    // (trener, 17.10.2026). Numer tygodnia mocno, „z 6” i licznik słabiej,
    // a licznik mówi, czego: treningów.
    const nazwa = el("span", "tydzien-nazwa");
    nazwa.append(el("strong", "", `Tydzień ${numerTygodnia(t)}`),
      el("span", "z-ilu", `z ${widok.tygodnie.length}`));
    if (t.rodzaj) nazwa.append(el("span", `znaczek-tygodnia ${t.rodzaj}`, t.rodzaj));
    // Karta tygodnia (18.10.2026): ikona stanu, nazwa, pod nią kropki
    // treningów i licznik słowami.
    const ikona = el("span", "tydzien-ikona", caly ? "✓" : "");
    ikona.setAttribute("aria-hidden", "true");
    const kropki = el("span", "tydzien-kropki");
    kropki.setAttribute("aria-hidden", "true");
    for (const d of t.dni) kropki.append(el("span", `kropka${d.ukonczony ? " pelna" : ""}`));
    const postep = el("span", "tydzien-postep");
    postep.append(kropki, el("span", `tydzien-stan${caly ? " caly" : ""}`,
      `${zrobioneDni} z ${t.dni.length} `
      + odmiana(t.dni.length, ["treningu", "treningów", "treningów"])));
    const opis = el("span", "tydzien-opis");
    opis.append(nazwa, postep);
    naglowek.append(ikona, opis);
    // Klik, a nie zdarzenie „toggle": to drugie strzela też przy ustawieniu
    // `open` wyżej i zapamiętałoby domyślny stan jako wybór klienta — tydzień 1
    // zostałby rozwinięty na zawsze.
    naglowek.addEventListener("click", () => rozwinieteTygodnie.set(t.tydzien, !blok.open));
    blok.append(naglowek);
    if (t.rodzaj) blok.append(el("p", "drobne opis-tygodnia", OPIS_TYGODNIA[t.rodzaj] ?? ""));

    for (const d of t.dni) {
      const nastepny = cel && cel.tydzien === t.tydzien && cel.dzien === d.dzien;
      const pominiety = !!widok.zakonczony && !d.ukonczony;
      const kafel = el("button",
        `dzien-kafel${d.ukonczony ? " zrobiony" : ""}${nastepny ? " nastepny" : ""}${pominiety ? " pominiety" : ""}`);
      const n = d.cwiczenia.length;
      const gora = el("span", "kafel-gora");
      gora.append(el("span", "nazwa", nazwaDnia(t, d)));
      gora.append(el("span", "ile", t.rodzaj === "maksy"
        ? `${n} ${odmiana(n, ["bój", "boje", "bojów"])}`
        : `${n} ${odmiana(n, ["ćwiczenie", "ćwiczenia", "ćwiczeń"])}`));
      if (d.ukonczony) gora.append(el("span", "ptaszek", "✓"));
      if (pominiety) gora.append(el("span", "znacznik-pominiety", "pominięty"));
      kafel.append(gora);
      // Co to za dzień — pierwsze ćwiczenia jedną linijką. „Dzień II" nic nie
      // mówi, „Barbell back squat · Barbell row…" od razu.
      const sklad = d.cwiczenia.map((c) => c.nazwa).filter(Boolean).join(" · ");
      if (sklad) kafel.append(el("span", "sklad", sklad));
      kafel.onclick = () => {
        biezacy = { tydzien: t.tydzien, dzien: d.dzien };
        otworz("#ekran-trening");
      };
      blok.append(kafel);
    }
    kontener.append(blok);
  }
}

function dzienBiezacy() {
  const t = widok.tygodnie.find((x) => x.tydzien === biezacy.tydzien);
  return t?.dni.find((d) => d.dzien === biezacy.dzien) ?? null;
}

function rysujTrening() {
  const d = dzienBiezacy();
  if (!d) return;

  const t = tydzienWidoku(biezacy.tydzien);
  naglowekDnia("trening", t, d);
  pokazPostepTreningu(d);
  // W dniu maksów ocen nie ma, a serwer niczego za klienta nie dopisuje.
  $("#notka-ok").classList.toggle("ukryty", t?.rodzaj === "maksy");

  // TOP SETY nie stoją już nad listą — każdy idzie przed swoim ćwiczeniem
  // (niżej, w `kontener`), bo w dniu może ich być kilka (27.09.2026).
  $("#topset").classList.add("ukryty");

  // ćwiczenia
  const stan = stanProwadzenia(d);
  const kontener = $("#cwiczenia");
  const opis = t?.rodzaj ? [el("p", "drobne opis-tygodnia", OPIS_TYGODNIA[t.rodzaj] ?? "")] : [];
  const rozgrzewka = d.rozgrzewka ? [kartaRozgrzewki(d.rozgrzewka, !cosZrobione(d))] : [];
  const topy = topSetyDnia(d);
  // TOP SET, którego ćwiczenia nie ma na liście (nie powinno się zdarzyć),
  // staje na początku — tak jak dawniej stał każdy.
  const bezCwiczenia = topy.filter((ts) => !d.cwiczenia.some((c) => c.positionId === ts.positionId));
  kontener.replaceChildren(...opis, ...rozgrzewka,
    ...bezCwiczenia.map((ts) => kartaTopSetu(ts, d, stan)),
    ...d.cwiczenia.flatMap((c) => [
      ...topy.filter((ts) => ts.positionId === c.positionId).map((ts) => {
        const karta = kartaTopSetu(ts, d, stan);
        karta.dataset.grupa = grupaKarty(c);
        return karta;
      }),
      kartaCwiczenia(c, stan),
    ]));
  oznaczGrupy(kontener);

  rysujJakTrenowac(t, d);

  $("#zakoncz").textContent = d.ukonczony ? "Trening zakończony ✓" : "Zakończ trening";
  $("#zakoncz").disabled = d.ukonczony;

  // Wejście w prowadzenie. Po domkniętym treningu nie ma dokąd prowadzić,
  // a w środku zaczętego przycisk musi mówić „wróć", nie „zacznij" — inaczej
  // wygląda jak propozycja rozpoczęcia wszystkiego od nowa.
  // Przycisk mówi, dokąd wraca — lista pokazuje to samo przy ćwiczeniu.
  $("#prowadz").classList.toggle("ukryty", d.ukonczony);
  $("#prowadz").textContent = !stan
    ? "▶ Prowadź mnie seria po serii"
    : stan.tu
      ? `▶ Wróć do treningu — ${opisKroku(stan.tu, d)}`
      : "▶ Wszystkie serie zrobione — zakończ trening";
}

/**
 * „Jak trenować” nad przyciskiem prowadzenia. Trener, 16.10.2026: „poinformować
 * użytkownika, że wpisanie ciężaru powoduje dostosowanie ciężaru w reszcie
 * planu, a alternatywą są przyciski za lekkie / za ciężkie … i że można robić
 * trening, patrząc po prostu na listę ćwiczeń i oznaczać zrobione, ewentualnie
 * przejść do prowadzenia — żeby jasno zaznaczyć, że nie jest konieczne
 * wchodzenie w panele”.
 *
 * Zgodnie z tym, jak liczy aplikacja: kolejne tygodnie zmienia **ocena**;
 * wpisany ciężar idzie do historii i do trenera (propozycja 1RM, decyduje
 * trener), w prowadzeniu — do następnej serii. Na resztę planu przechodzi
 * tylko przy „dobierz” (kalibracja, ciężar klienta przy ręcznym ustawieniu).
 *
 * Rozwinięte, dopóki klient raz nie zwinie — potem zostaje linijką.
 * W dniu maksów nie ma ocen ani prowadzenia serii roboczych, więc go nie ma.
 */
function rysujJakTrenowac(t, d) {
  const ramka = $("#jak-trenowac");
  ramka.classList.toggle("ukryty", t?.rodzaj === "maksy");
  ramka.open = !jakTrenowacZwiniete;
  const punkt = (tytul, ...tresc) => {
    const li = el("li");
    li.append(el("strong", "", tytul), ` — ${tresc.filter(Boolean).join(" ")}`);
    return li;
  };
  const zMasaCiala = d.cwiczenia.some((c) => naMasieCiala(c));
  const naCzasWDniu = d.cwiczenia.some((c) => naCzas(c));
  const coZmienia = [zMasaCiala ? "przy masie ciała — liczba powtórzeń" : null,
    naCzasWDniu ? "przy ćwiczeniach na czas — czas utrzymania" : null].filter(Boolean).join(", ");
  $("#jak-trenowac-tresc").replaceChildren(
    punkt("Z listy", "rób ćwiczenia z tej listy, w swoim tempie, i odhaczaj zrobione przyciskiem",
      "„OK” (albo „Za trudne” / „Za łatwe”, jeśli tak było). Ciężaru nie musisz wpisywać.",
      "Na koniec wybierz „Zakończ trening”."),
    punkt("Z prowadzeniem", "„▶ Prowadź mnie seria po serii” pokazuje każdą serię osobno,",
      "z przerwą. Nie musisz z niego korzystać — do listy wrócisz w każdej chwili."),
    // Od 17.10.2026 wpisany inny ciężar liczy resztę planu (trener: „niech ta
    // seria będzie podstawą do wyliczenia obciążeń do całej reszty planu”).
    punkt("Ciężar na kolejne tygodnie", "zrobiłeś inny ciężar niż w planie? Wpisz go —",
      "od tej serii policzę resztę planu. Nie chcesz wpisywać? Wystarczy ocena:",
      "„Za trudne” — lżej, „Za łatwe” — ciężej"
      + (coZmienia ? ` (${coZmienia}).` : "."),
      d.cwiczenia.some((c) => c.dwuboj) ? "Przy rwaniu i zarzucie liczy się tylko ocena." : ""),
    ...(d.cwiczenia.some(dobieraCiezar)
      ? [punkt("Wyjątek: „dobierz”", "tam ciężar wybierasz sam. Z pierwszej wpisanej serii",
        "policzę go na resztę planu.")]
      : []),
    // Dwubój bez 1RM (16.10.2026) — test pojedynczego w pierwszym treningu.
    ...(d.cwiczenia.some((c) => c.probaMaksu)
      // Trener, 17.10.2026: „które jesteś w stanie zrobić dynamicznie…”;
      // dwa zdania zamiast przecinka przed „i wpisz je”.
      ? [punkt("Rwanie i zarzut bez maksa", "najpierw stopniowo dojdź do najcięższego powtórzenia,",
        "które jesteś w stanie zrobić dynamicznie i z zachowaniem dobrej techniki. Wpisz je —",
        "na jego podstawie będą policzone ciężary w reszcie planu.")]
      : []),
  );
}

/**
 * Zadanie serii jako równe kolumny z podpisem nad liczbą, a pod nimi drobno RPE.
 *
 * Dwie rundy uwag z testów. Najpierw: duży ciężar obok drobnych powtórzeń
 * i serii czytał się jak ciężar z dopiskiem — stąd równe kolumny. Potem:
 * w panelu za mało widać, **która to seria**, a za bardzo RPE, które po
 * pierwszym tygodniu nie jest już tak ważne (ciężar jest policzony). Seria
 * dostała więc własną kolumnę, a RPE zeszło do drobnej linijki pod spodem.
 */
function kolumnyZadania({
  seria, zSerii, ciezar, dobierz, serie, powtorzenia, rpe, jednostronne, podpisCiezaru = "Ciężar",
  dopisekCiezaru = null, dopisekPowtorzen = null, procent = null, proba = false, czas = false, naprzemienne = false,
}) {
  const blok = el("div", "zadanie-blok");
  const siatka = el("div", "zadanie-kolumny");
  const kolumna = (klasa, podpis, wartosc, jednostka, dopisek) => {
    const k = el("div", `kolumna ${klasa}`);
    k.append(el("span", "podpis", podpis));
    const w = el("span", "wartosc", wartosc);
    if (jednostka) w.append(el("small", "", ` ${jednostka}`));
    k.append(w);
    if (dopisek) k.append(el("span", "dopisek", dopisek));
    siatka.append(k);
  };
  if (seria != null) kolumna("kolumna-seria", "Seria", String(seria), `z ${zSerii}`);
  // Na czas bez gumy (27.10.2026) — kolumny ciężaru nie ma, czas stoi obok.
  if (czas && ciezar === "czas") { /* bez kolumny ciężaru */ }
  else if (typeof ciezar === "number") {
    kolumna("kolumna-ciezar", podpisCiezaru, liczba(ciezar), "kg", dopisekCiezaru);
  }
  else if (dobierz) kolumna("kolumna-ciezar slowo dobierz", podpisCiezaru, "dobierz");
  // Dwubój bez 1RM (16.10.2026): ciężar wyjdzie z testu pojedynczego.
  else if (proba) kolumna("kolumna-ciezar slowo dobierz", podpisCiezaru, "sprawdź maks");
  else kolumna("kolumna-ciezar slowo", podpisCiezaru, String(ciezar || "—"), null, dopisekCiezaru);
  if (serie != null) kolumna("kolumna-serie", "Serie", String(serie));
  kolumna(`kolumna-powt${czas ? " kolumna-czas" : ""}`, czas ? "Czas" : serie != null ? "Powt." : "Powtórzenia",
    String(powtorzenia ?? "—"), czas ? "s" : null,
    [jednostronne ? "na stronę" : null,
      // Naprzemienne (20.11.2026): liczba łącznie, obok ile na każdą stronę.
      naprzemienne && !czas && powtorzenia > 0 ? `naprzemiennie, ${powtorzenia / 2} na stronę` : null,
      dopisekPowtorzen].filter(Boolean).join(" · ") || null);
  blok.append(siatka);
  // Samo „RPE 8", bez „2 w zapasie" — trener: dopisek zbędny. Co znaczy
  // RPE, mówi „Co to jest RPE?" tam, gdzie klient dobiera ciężar.
  // Dwubój (16.10.2026): procent 1RM zamiast RPE — z niego idzie ciężar.
  if (procent) blok.append(el("div", "rpe-linia", `${liczba(procent)} % 1RM`));
  else if (rpe) blok.append(el("div", "rpe-linia", `RPE ${liczba(rpe)}`));
  return blok;
}

/**
 * „▶ Tu jesteś" albo „✓ zrobione" — dotknięcie wraca do panelu prowadzenia.
 * Przy „tu jesteś" dokładnie tam, gdzie klient wyszedł (z trwającą przerwą),
 * przy pozostałych — do tego ćwiczenia.
 */
function przyciskStanu(tekst, tuJestes, pasuje) {
  const b = el("button", `stan-prowadzenia ${tuJestes ? "tu" : ""}`, tekst);
  b.onclick = () => {
    const d = dzienBiezacy();
    if (!d) return;
    wczytajProwadzenie(d);
    if (!tuJestes) przejdzDoCwiczenia(krokiDnia(d), pasuje);
    otworz("#ekran-seria");
  };
  return b;
}

/**
 * Jedna karta ćwiczenia na liście dnia.
 *
 * `stan` to prowadzenie tego dnia (albo `null`). Klient wychodzi z panelu na
 * listę w środku treningu i ma od razu widzieć, gdzie jest: które ćwiczenia
 * ma za sobą, przy którym stoi i którą serię robi.
 */
/**
 * TOP SETY dnia z widoku. Od 27.09.2026 lista, każdy przy swoim ćwiczeniu.
 * Widok zapisany w telefonie przed tą zmianą ma jeden `topSet` bez ćwiczenia
 * — wtedy stoi on przed pierwszym ćwiczeniem dnia, jak dawniej.
 */
function topSetyDnia(d) {
  const lista = d.topSety ?? (d.topSet ? [{ ...d.topSet,
    positionId: d.topSet.positionId ?? d.cwiczenia[0]?.positionId }] : []);
  return lista.filter((ts) => ts?.cwiczenie);
}

/**
 * Rozgrzewka rampą przed pierwszą ciężką serią (trener, 02.10.2026). Kroki
 * i ciężary liczy silnik (`rampa.ts`): lekko × 8–10, 50 % × 5, 70 % × 3,
 * 85 % × 1. Serie rampy się nie zapisują.
 */
/*
 * Rampa zwinięta (20.11.2026), jak „Co to jest RPE?” — trener: „żeby nie
 * pokazywało się od razu, tylko było schowane i można sobie to otworzyć”.
 * Rozwinięta zostaje rozwinięta przy przerysowaniu (po ocenie, po serii),
 * do zamknięcia aplikacji — po kroku rampy jako kluczu.
 */
const otwarteRampy = new Set();
function blokRampy(r) {
  const blok = el("details", "rampa");
  const klucz = `${r.przed}:${r.cel ?? ""}:${JSON.stringify(r.schemat ?? r.kroki)}`;
  blok.open = otwarteRampy.has(klucz);
  blok.addEventListener("toggle", () => (blok.open ? otwarteRampy.add(klucz) : otwarteRampy.delete(klucz)));
  blok.append(el("summary", "rampa-tytul", "Rozgrzewka rampą"));
  const kroki = el("div", "rampa-kroki");
  const opis = el("p", "drobne");
  blok.append(kroki, opis);
  const potem = r.przed === "topset" ? "TOP SET" : "pierwsza seria robocza";
  const ciezaru = r.przed === "topset" ? "TOP SETU" : "pierwszej serii roboczej";
  let pole = null;
  /*
   * Bez ciężaru docelowego (klient dopiero dobiera) była sama „lekko × 8–10”
   * i ogólne zdanie — trener, 04.10.2026: „dziwny i niejasny”. Teraz pełny
   * schemat w procentach, a w panelu, gdy klient wpisze w pole ciężar, który
   * planuje, rampa liczy się w kilogramach — tą samą regułą co w silniku
   * (`krokiRampy`, schemat i skok przychodzą z serwera).
   */
  const rysuj = () => {
    const wpisany = pole ? Number(String(pole.value).replace(",", ".")) || null : null;
    const cel = r.cel ?? wpisany;
    const lista = r.cel != null ? r.kroki : cel && r.schemat ? krokiZCelu(cel, r.schemat, r.skok) : null;
    // Trener, 05.10.2026: przy „× 8–10”, „× 5” dopisać, że to powtórzenia.
    const krok = (ile, powtorzenia) => {
      const e = el("span", "rampa-krok", `${ile} × ${powtorzenia} `);
      e.append(el("span", "rampa-powt", "powt."));
      return e;
    };
    const ile = (k) => k.ciezar === null ? "lekko" : `${liczba(k.ciezar)} kg`;
    kroki.replaceChildren(...(lista
      ? lista.map((k) => krok(ile(k), k.powtorzenia))
      : r.schemat
        ? r.schemat.map((k) => krok(k.procent === null ? "lekko" : `${k.procent}%`, k.powtorzenia))
        : r.kroki.map((k) => krok(ile(k), k.powtorzenia))));
    opis.textContent = cel
      ? `Dalej ${potem} — ${liczba(cel)} kg.`
      : `Procenty liczysz od ciężaru ${ciezaru}, który dobierasz.`
        + (pole ? " Wpisz go w pole niżej — pokażę rampę w kilogramach." : "");
  };
  // Pole ciężaru powstaje w panelu później niż ramka — podpina się je osobno.
  blok.polacz = (p) => {
    if (r.cel != null || !p) return;
    pole = p;
    p.addEventListener("input", rysuj);
    rysuj();
  };
  rysuj();
  // Trener, 02.10.2026: „Tych serii nie wpisujesz” było nieintuicyjne — nie
  // wiadomo było, o które serie chodzi. Teraz wprost: rozgrzewkowe.
  blok.append(el("p", "drobne rampa-uwaga", r.przed === "topset"
    ? "Serii rozgrzewkowych nie wpisujesz — zapis zaczyna się od TOP SETU."
    : "Serii rozgrzewkowych nie wpisujesz — wpisujesz dopiero serie robocze."));
  return blok;
}

/** Kroki rampy do wpisanego ciężaru — ta sama reguła co `krokiRampy` w silniku. */
function krokiZCelu(cel, schemat, skok) {
  const s = Math.max(Number(skok) || 0, 0.5);
  const kroki = [];
  let poprzedni = 0;
  for (const { procent, powtorzenia } of schemat) {
    if (procent === null) { kroki.push({ ciezar: null, powtorzenia }); continue; }
    const ciezar = Number((Math.round((cel * procent / 100) / s) * s).toFixed(2));
    if (ciezar <= poprzedni || ciezar >= cel) continue;
    kroki.push({ ciezar, powtorzenia });
    poprzedni = ciezar;
  }
  return kroki;
}

/** TOP SET dnia po `positionId` — ten obiekt, który jest teraz w widoku. */
const topSetW = (d, positionId) => (d?.topSety ?? []).find((x) => x.positionId === positionId);

/**
 * Zapis TOP SETU od klienta: ocena („za trudne” / „za łatwe”, bez „OK”)
 * i ciężar, jeśli był inny niż w planie. Trener, 02.10.2026: **tylko
 * informacja dla niego** — serie robocze się od tego nie zmieniają.
 */
function zapiszTopSet(d, positionId, { feedback, kg }) {
  const ts = topSetW(d, positionId);
  const plan = typeof ts?.ciezar === "number" ? ts.ciezar : null;
  const inny = kg > 0 && kg !== plan ? kg : null;
  const klient = feedback || inny ? { ...(feedback ? { feedback } : {}), ...(inny ? { kg: inny } : {}) } : null;
  if (JSON.stringify(klient) === JSON.stringify(ts?.klient ?? null)) return;
  wyslij("/topset", { positionId, tydzien: biezacy.tydzien, feedback: feedback || null, kg: inny },
    () => { const teraz = topSetW(dzienBiezacy(), positionId); if (teraz) teraz.klient = klient; },
    { odswiez: false });
}

/**
 * Ocena TOP SETU — dwa przyciski, drugie dotknięcie zdejmuje. `poZmianie`
 * dostaje nową ocenę (albo `null`).
 */
function ocenyTopSetu(wybrana, poZmianie) {
  const oceny = el("div", "oceny oceny-topsetu");
  const przyciski = [];
  for (const [wartosc, etykieta, klasa] of [["za trudne", "Za trudne", "trudne"], ["za łatwe", "Za łatwe", "latwe"]]) {
    const b = el("button", "ocena-przycisk", etykieta);
    b.type = "button";
    b.onclick = () => {
      wybrana = wybrana === wartosc ? null : wartosc;
      for (const [x, w, k] of przyciski) x.className = `ocena-przycisk ${wybrana === w ? `wybrana ${k}` : ""}`;
      poZmianie(wybrana);
    };
    przyciski.push([b, wartosc, klasa]);
    oceny.append(b);
  }
  for (const [x, w, k] of przyciski) x.className = `ocena-przycisk ${wybrana === w ? `wybrana ${k}` : ""}`;
  return oceny;
}

/** Karta TOP SETU na liście dnia — przed ćwiczeniem, do którego należy. */
/*
 * TOP SET (12.11.2026). Trener: „zrobiłem większy top set, a nie aktualizuje
 * to kolejnych tygodni — poprawmy albo chociaż dodajmy informację, ile kg było
 * w poprzednich tygodniach”. Inny ciężar liczy teraz kolejne TOP SETY (silnik,
 * `zTopSetuKlienta`); serie robocze dalej bez zmian.
 */
const PODPOWIEDZ_TOP_SETU = "Jeśli było OK — nic nie klikaj. Inny ciężar policzy kolejne TOP SETY, "
  + "serii roboczych nie zmienia.";
/** „Ostatnio (T2): 130 kg” — i skąd dzisiejszy ciężar, gdy liczy się od niego. */
function linijkaTopSetu(ts) {
  if (!ts.ostatnio) return null;
  const tekst = `Ostatnio (T${ts.ostatnio.tydzien}): ${liczba(ts.ostatnio.kg)} kg`
    + (ts.zTopSetuKlienta ? ` — dziś policzone od Twojego TOP SETU ${liczba(ts.zTopSetuKlienta.kg)} kg` : "");
  return el("p", "ostatnio", tekst);
}

function kartaTopSetu(ts, d, stan) {
  const karta = el("div", "topset");
  karta.dataset.topset = ts.positionId;
  const lp = d.cwiczenia.find((c) => c.positionId === ts.positionId)?.lp;
  karta.append(el("div", "etykieta", lp ? `TOP SET · ${lp.replace(/\.$/, "")}` : "TOP SET"));
  const wiersz = el("div", "wiersz");
  wiersz.append(el("span", "", ts.cwiczenie.nazwa));
  wiersz.append(el("span", "ciezar", typeof ts.ciezar === "number"
    ? `${liczba(ts.ciezar)} kg`
    : ts.ciezar === "— brak 1RM" ? "dobierz" : String(ts.ciezar || "—")));
  karta.append(wiersz);
  karta.append(el("div", "drobne", `1 powtórzenie · ${ts.procent
    ? `${liczba(ts.procent)} % 1RM` : `RPE ${liczba(ts.rpe)}`}`));
  if (ts.ciezar === "— brak 1RM") {
    karta.append(el("div", "drobne", ts.procent ? TOP_SET_DWUBOJU_BEZ_1RM : jakDobrac(1, ts.rpe)));
  }
  const historia = linijkaTopSetu(ts);
  if (historia) karta.append(historia);
  const klucz = `topset-${ts.positionId}`;
  const rampa = d.cwiczenia.find((c) => c.positionId === ts.positionId)?.rampa;
  if (rampa?.przed === "topset" && !d.ukonczony && !stan?.zrobione.has(klucz)) {
    karta.append(blokRampy(rampa));
  }
  // Ocena i inny ciężar — informacja dla trenera (02.10.2026).
  if (!d.ukonczony || ts.klient) {
    karta.append(el("p", "drobne podpowiedz-oceny", PODPOWIEDZ_TOP_SETU));
    karta.append(ocenyTopSetu(ts.klient?.feedback ?? null, (f) =>
      zapiszTopSet(d, ts.positionId, { feedback: f, kg: topSetW(d, ts.positionId)?.klient?.kg ?? 0 })));
    const inny = el("label", "inny-ciezar");
    const pole = el("input");
    pole.type = "number"; pole.inputMode = "decimal"; pole.min = "0"; pole.step = "0.5";
    pole.placeholder = "";
    pole.value = ts.klient?.kg ?? "";
    pole.onchange = () => zapiszTopSet(d, ts.positionId,
      { feedback: topSetW(d, ts.positionId)?.klient?.feedback ?? null, kg: Number(pole.value) || 0 });
    inny.append(el("span", "", "Inny ciężar niż w planie?"), pole, el("span", "", "kg"));
    karta.append(inny);
  }
  const pasuje = (k) => k.typ === "topset" && k.slotTopSetu === ts.positionId;
  const tu = stan?.tu?.klucz === klucz;
  karta.classList.toggle("biezace", tu);
  if (tu || stan?.zrobione.has(klucz)) {
    karta.append(przyciskStanu(tu ? "▶ Tu jesteś" : "✓ zrobione", tu, pasuje));
  } else if (!d.ukonczony) {
    const b = przyciskStanu("▶ Zacznij to ćwiczenie", false, pasuje);
    b.classList.add("start");
    karta.append(b);
  }
  return karta;
}

function kartaCwiczenia(c, stan = null) {
  const tuJestes = stan?.tu?.positionId === c.positionId;
  const karta = el("div", `cwiczenie ${tuJestes ? "biezace" : ""}`);
  karta.dataset.position = c.positionId;
  karta.dataset.grupa = grupaKarty(c);

  const gora = el("div", "cwiczenie-gora");
  gora.append(el("span", "lp", c.lp || ""));
  gora.append(el("span", "nazwa", c.nazwa));
  // Z kartą (opis + film w aplikacji) — przycisk; bez niej — link jak dotąd.
  const film = przyciskFilmu(c.film, c.karta);
  if (film) gora.append(film);
  karta.append(gora);
  const uwaga = uwagaTrenera(c);
  if (uwaga) karta.append(uwaga);
  const notatka = notatkaINagrania(c);
  if (notatka) karta.append(notatka);

  const pasuje = (k) => k.positionId === c.positionId;
  const ile = stan ? stan.kroki.filter(pasuje).filter((k) => stan.zrobione.has(k.klucz)).length : 0;
  if (stan) {
    const jego = stan.kroki.filter(pasuje);
    if (tuJestes) {
      karta.append(przyciskStanu(`▶ Tu jesteś · seria ${stan.tu.seria} z ${stan.tu.zSerii}`,
        true, pasuje));
    } else if (jego.length > 0 && ile === jego.length) {
      karta.append(przyciskStanu("✓ zrobione", false, pasuje));
    } else if (ile > 0) {
      // Nie „zrobione" i nie na zielono — to słowo i ten kolor znaczą tu koniec.
      const b = przyciskStanu(`◐ zaczęte · ${ile} z ${jego.length} serii`, false, pasuje);
      b.classList.add("zaczete");
      karta.append(b);
    }
  }
  // Nietknięte ćwiczenie też ma wejście w prowadzenie — prosto do jego
  // pierwszej serii, niezależnie od kolejności. Zgłoszone z testów: z listy
  // dało się wrócić tylko do ćwiczeń już zaczętych, a klient na sali robi to,
  // co akurat wolne. Po domkniętym treningu nie ma dokąd prowadzić.
  if (!tuJestes && ile === 0 && !dzienBiezacy()?.ukonczony) {
    const b = przyciskStanu("▶ Zacznij to ćwiczenie", false, pasuje);
    b.classList.add("start");
    karta.append(b);
  }

  // Bez 1RM zamiast „— brak 1RM", które brzmiało jak awaria, stoi zaproszenie
  // do dobrania ciężaru. Klient nie musi wiedzieć, co to 1RM.
  karta.append(kolumnyZadania({
    ciezar: c.ciezar,
    dobierz: c.dobierzCiezar || c.ciezarWybieraKlient || (c.maks && typeof c.ciezar !== "number"),
    serie: c.serie, powtorzenia: c.powtorzenia, rpe: c.rpe, jednostronne: c.jednostronne, naprzemienne: c.naprzemienne,
    procent: c.procent, proba: c.probaMaksu, czas: naCzas(c),
    podpisCiezaru: c.maks ? "1RM teraz" : "Ciężar",
    // „jak w T1" — ręczny ciężar przeniesiony z tygodnia, w którym go wybrano.
    dopisekCiezaru: c.ciezarZTygodnia ? `jak w T${c.ciezarZTygodnia}` : dopisekGumy(c),
  }));
  const historia = linijkaOstatnio(c);
  if (historia) karta.append(historia);
  if (c.dobierzCiezar) karta.append(doborCiezaru(c));
  if (c.probaMaksu) karta.append(blokProbyMaksu(c));
  if (wlasnyCiezarDoWpisania(c)) karta.append(wskazowkaWlasnegoCiezaru());
  if (c.maks) karta.append(wskazowkaMaksu(c));
  if (c.kalibracja) karta.append(notkaKalibracji(c.kalibracja));
  // Rampa przed pierwszą serią roboczą — dopóki ćwiczenie nie jest zaczęte.
  // Przy teście 1RM dwuboju nie: sam test to dochodzenie do ciężaru.
  if (c.rampa?.przed === "seria" && ile === 0 && !seriaWpisana(c) && !dzienBiezacy()?.ukonczony
    && !c.probaMaksu && !poTescie1RM.has(kluczTestu(c))) {
    karta.append(blokRampy(c.rampa));
  }

  // Na liście „OK" zostaje (trener, 27.09.2026) — tu widać cały dzień naraz
  // i można nim odhaczyć ćwiczenie. Bez oceny przy końcu treningu serwer
  // i tak zapisuje OK.
  const oceny = el("div", "oceny");
  for (const [wartosc, etykieta, klasa] of [
    ["za trudne", "Za trudne", "trudne"],
    ["OK", "OK", "ok"],
    ["za łatwe", "Za łatwe", "latwe"],
  ]) {
    const b = el("button",
      `ocena-przycisk ${c.feedback === wartosc ? `wybrana ${klasa}` : ""}`, etykieta);
    b.onclick = async () => {
      const nowa = c.feedback === wartosc ? null : wartosc;
      if (nowa === "za łatwe" && !(await czyNaPewnoLatwe(c, biezacy.tydzien))) return;
      korektaZListy(c, nowa);
      oznaczWProwadzeniu(c, nowa);
      wyslij("/odczucie",
        { positionId: c.positionId, tydzien: biezacy.tydzien, feedback: nowa },
        () => { c.feedback = nowa; });
    };
    oceny.append(b);
  }
  // Próby na RPE 10 nie ma jak ocenić „za łatwo" — liczy się wpisany wynik.
  if (!c.maks) karta.append(oceny);
  karta.append(polaWykonania(c));
  return karta;
}

/**
 * Jedna karta od nowa, z tego, co właśnie wróciło z serwera — reszta listy
 * zostaje nietknięta. Pomijamy, gdy klient pisze w tej karcie: podmiana pola
 * pod palcem zamyka na telefonie klawiaturę w połowie liczby.
 */
function odswiezKarte(positionId) {
  const stara = $(`#cwiczenia [data-position="${positionId}"]`);
  const c = dzienBiezacy()?.cwiczenia.find((x) => x.positionId === positionId);
  if (!stara || !c || stara.contains(document.activeElement)) return;
  stara.replaceWith(kartaCwiczenia(c, stanProwadzenia(dzienBiezacy())));
  oznaczGrupy($("#cwiczenia"));
}

/**
 * Ćwiczenia robione razem stoją na liście razem (trener, 17.10.2026: „jak jest
 * B1 i B2, to są blisko siebie, a później delikatna przerwa przed C1, żeby
 * wizualnie oddzielić ćwiczenia, które robi się wspólnie”). Grupa to litera
 * z numeru — ta sama, po której prowadzenie robi superserie. Bez numeru —
 * każde osobno. TOP SET należy do grupy swojego ćwiczenia.
 */
const grupaKarty = (c) => c.grupa || `bez-${c.positionId}`;
function oznaczGrupy(kontener) {
  const karty = [...kontener.children].filter((k) => k.dataset.grupa);
  // Krawędź (18.10.2026): każda grupa — także pojedyncze ćwiczenie — swoim
  // kolorem, na przemian; karty jednej superserii połączone (CSS `.ciasno`).
  let numer = -1;
  karty.forEach((k, i) => {
    if (k.dataset.grupa !== karty[i - 1]?.dataset.grupa) numer++;
    k.classList.toggle("grupa-a", numer % 2 === 0);
    k.classList.toggle("grupa-b", numer % 2 === 1);
    k.classList.toggle("ciasno",
      karty[i + 1]?.dataset.grupa === k.dataset.grupa && k.nextElementSibling === karty[i + 1]);
    k.classList.toggle("w-grupie-dalej",
      karty[i - 1]?.dataset.grupa === k.dataset.grupa && k.previousElementSibling === karty[i - 1]);
  });
}

/**
 * Serie w jednej linijce: „80 · 90 · 85 · 80 kg × 6", a przy różnych
 * powtórzeniach „80×6 · 90×6 · 85×5".
 *
 * Jedna linijka, nie wiersz na serię: trener prosił, żeby nie zasypywać
 * klienta liczbami, a cztery serie w jednym zdaniu czyta się jednym rzutem oka.
 */
function opisSerii(serie, jedn = "powt.") {
  const wszystkie = listaSerii(serie ?? []);
  // Dziura w środku zostaje na swoim miejscu jako „—": „— · 10×10 · 10×10"
  // mówi, że pierwsza seria nie jest wpisana, a nie że były dwie.
  if (wszystkie.some(pustaSeria)) {
    return wszystkie.map((x) => (pustaSeria(x) ? "—" : zapisSerii(x, jedn))).join(" · ");
  }
  const s = wszystkie;
  if (s.length === 0) return "";
  if (s.every((x) => !x.ciezar)) return `${s.map((x) => x.powtorzenia).join(" · ")} ${jedn}`;
  const powt = s[0].powtorzenia;
  if (powt && s.every((x) => x.ciezar && x.powtorzenia === powt)) {
    return `${s.map((x) => liczba(x.ciezar)).join(" · ")} kg × ${powt}`;
  }
  return s.map((x) => zapisSerii(x, jedn)).join(" · ");
}

/**
 * „Ostatnio (T1): 60 · 62,5 kg × 8" — co klient zrobił przy tym ćwiczeniu
 * ostatnim razem. Jedna linijka, zawsze widoczna: na siłowni nikt niczego nie
 * rozwija (w Base44 była to zwijana sekcja). Liczy serwer, patrz `ostatnio`.
 *
 * Bez oceny. Dopisek „· za trudne" czytał się jak ocena zaznaczona z góry
 * w nowym treningu (trener, 25.09.2026). Ocena robi swoje w ciężarze —
 * tego tygodnia nie dotyczy i nie ma tu czego oglądać.
 */
function linijkaOstatnio(c) {
  const o = c.ostatnio;
  if (!o) return null;
  const kiedy = o.cykl ? `poprzedni cykl, T${o.tydzien}` : `T${o.tydzien}`;
  return el("p", "ostatnio", `Ostatnio (${kiedy}): ${opisSerii(o.serie, jednostka(c))}`);
}

/** Serie ćwiczenia wpisane w tym treningu — ze wszystkich stron te same dane. */
const serieWykonane = (c) => c.serieWykonane ?? [];

/**
 * Jedna seria słowami: „9×11", a bez ciężaru „11 powt.", bez powtórzeń „10 kg".
 * Goła liczba („1: 11") nie mówiła, czy to kilogramy, czy powtórzenia.
 */
const zapisSerii = (x, jedn = "powt.") => (x.ciezar && x.powtorzenia ? `${liczba(x.ciezar)}×${x.powtorzenia}`
  : x.ciezar ? `${liczba(x.ciezar)} kg` : `${x.powtorzenia} ${jedn}`);

/**
 * Liczby, które pokazujemy w polach serii `i`: to, co już wpisane, a gdy
 * czegoś brak — poprzednia seria, a przy pierwszej plan.
 *
 * Zgłoszone z testów: pole ciężaru pokazywało szare „9" z planu, klient
 * wpisał tylko powtórzenia i zapisało się „11" bez ciężaru — bo szara liczba
 * była tylko podpowiedzią. Od tego czasu obowiązuje jedna zasada: **liczba,
 * którą widać w polu, to liczba, która się zapisze.**
 */
function podpowiedzSerii(c, i, serie) {
  const wlasna = serie[i];
  const poprzednia = serie[i - 1];
  // Ocena „za trudne / za łatwe" przy poprzedniej serii: ta dostaje ciężar
  // ±5 % od tego, co klient właśnie podniósł (trener, 26.09.2026).
  const korekta = prowadzenie?.korekty?.[c.positionId];
  // Poprzednia seria z inną liczbą powtórzeń niż w planie: ta wraca do
  // powtórzeń z planu, z ciężarem o tym samym wysiłku (04.10.2026).
  const dopasowany = !wlasna?.ciezar && !wlasna?.powtorzenia && poprzednia?.ciezar
    ? naPowtorzeniaPlanu(poprzednia.ciezar, poprzednia.powtorzenia, c) : null;
  const baza = dopasowany ?? poprzednia?.ciezar;
  const skorygowana = !wlasna?.ciezar && poprzednia?.ciezar && korekta?.od === i + 1;
  // Na masie ciała ocena zmienia powtórzenia następnej serii o ±1 (trener,
  // 02.10.2026: „miałem 10 powtórzeń, zaznaczyłem »za trudne«, a w kolejnej
  // serii znowu 10”). Dalsze serie idą za tym, co klient zrobił.
  // Na czas (27.10.2026) tak samo, krokiem rosnącym z czasem (45 s → 40 s).
  const naPowtorzenia = !skorygowana && ocenaZmieniaLiczbe(c) && !wlasna?.powtorzenia
    && poprzednia?.powtorzenia && korekta?.od === i + 1;
  const zmianaLiczby = naPowtorzenia ? krokLiczby(c, poprzednia.powtorzenia) : 0;
  return {
    ciezar: skorygowana
      ? poKorekcie(baza, korekta.kierunek, c.skokKg)
      : wlasna?.ciezar ?? baza ?? (typeof c.ciezar === "number" ? c.ciezar : null),
    powtorzenia: naPowtorzenia
      ? Math.max(1, poprzednia.powtorzenia + korekta.kierunek * zmianaLiczby)
      : dopasowany !== null ? Number(c.powtorzenia)
      : wlasna?.powtorzenia ?? poprzednia?.powtorzenia ?? (c.powtorzenia || null),
    korekta: skorygowana || naPowtorzenia ? korekta.kierunek : 0,
    /** Ciężar, od którego liczona jest korekta — do opisu „o 5%” albo „o 1 kg”. */
    zCiezaru: skorygowana ? baza : null,
    /** Dopasowanie do powtórzeń z planu: z jakiej serii i na ile kg. */
    dopasowanie: dopasowany !== null
      ? { zKg: poprzednia.ciezar, zPowt: poprzednia.powtorzenia, kg: dopasowany } : null,
    /** Korekta poszła w powtórzenia, nie w ciężar (masa ciała) — albo w czas. */
    korektaPowtorzen: Boolean(naPowtorzenia),
    /** O ile — przy czasie krok rośnie z czasem. */
    zmianaLiczby,
    /** Skąd ciężar w polu — do dopisku pod dużą liczbą. */
    zrodlo: skorygowana ? "korekta" : wlasna?.ciezar ? "wlasna" : dopasowany !== null ? "dopasowana"
      : poprzednia?.ciezar ? "poprzednia" : "plan",
  };
}

/** Korekta serii po ocenie: 5 %, jak korekta tygodnia z ocen. */
const KOREKTA_SERII = 0.05;

/**
 * Ciężar po korekcie ±5 %, zaokrąglony do skoku z BAZY (co najmniej 0,5 kg).
 * Gdy 5 % nie sięga skoku, ciężar i tak idzie o krok — klient powiedział
 * „za trudne" i ta sama liczba byłaby odpowiedzią „nie słyszę". Krok jak
 * w silniku (`krokWidoczny`, trener 02.10.2026: „nie wyłapało 5 kg — niech
 * przeskakuje na 4 kg”): do 10 kg o 1 kg do pełnych kilogramów, wyżej o skok.
 * Dotąd zawsze o skok, więc 5 kg przy skoku 2,5 spadało do 2,5.
 */
const MALY_CIEZAR_KG = 10;
/** „o 5%”, gdy tyle wyszło; przy małym ciężarze albo całym skoku — „o 1 kg”, „o 2,5 kg”. */
const oIle = (przed, po) => (przed && Math.abs(po - przed) / przed > 0.07
  ? `o ${liczba(Math.abs(po - przed))} kg` : "o 5%");
/**
 * Ciężar na powtórzenia z planu o tym samym wysiłku co zrobiona seria —
 * z tabeli RPE silnika (`widok.tabelaRPE`), przy RPE z planu. `null`, gdy
 * nie ma czego dopasowywać (te same powtórzenia, brak liczb, poza tabelą).
 *
 * Trener, 04.10.2026: „3 serie po 8 powtórzeń, a ktoś zrobi 10 w pierwszej —
 * aplikacja powinna dopasować ciężar do 8 powtórzeń, żeby spełniało to
 * założenia planu”. 12 kg × 10 przy RPE 8 to tyle co ~12,9 kg × 8 → 12,5 kg.
 */
function naPowtorzeniaPlanu(kg, powt, c) {
  const t = widok?.tabelaRPE;
  const plan = Number(c.powtorzenia);
  const rpe = Number(c.rpe);
  // Dwubój (16.10.2026): RPE to tylko odpowiednik procentu — nie przeliczamy.
  if (!t || !(kg > 0) || !(powt > 0) || !(plan > 0) || powt === plan || c.maks || c.procent) return null;
  const zrobione = t[powt]?.[rpe];
  const docelowe = t[plan]?.[rpe];
  if (!zrobione || !docelowe) return null;
  const s = Math.max(Number(c.skokKg) || 0, 0.5);
  return Number((Math.round((kg * docelowe) / zrobione / s) * s).toFixed(2));
}

function poKorekcie(kg, kierunek, skok) {
  const s = Math.max(Number(skok) || 0, 0.5);
  let nowy = Math.round((kg * (1 + kierunek * KOREKTA_SERII)) / s) * s;
  if (nowy === kg) {
    nowy = kg > MALY_CIEZAR_KG ? kg + kierunek * s
      : kierunek < 0 ? Math.max(0.5, Math.ceil(kg - 1)) : Math.floor(kg + 1);
  }
  return Math.max(0, Number(nowy.toFixed(2)));
}

/**
 * Ocena w panelu — przy każdej serii, nie tylko przy ostatniej.
 *
 * Trener, 26.09.2026: „ktoś pierwszą serię zrobił normalnie, ale w drugiej
 * stwierdził, że jest za ciężko — wtedy aplikacja powinna mu już na trzeciej
 * pokazać ułatwioną wersję". I zaraz: „nie chciałbym, żeby ktoś pomyślał, że
 * w każdej serii musi kliknąć OK". Stąd przy seriach przed ostatnią tylko
 * „za trudne / za łatwe", bez „OK" i ze zdaniem, że nic nie trzeba klikać.
 * Od 27.09.2026 tak samo przy ostatniej („OK" zostało tylko na liście).
 *
 * Od 02.10.2026 ocena należy do jednej serii (`prowadzenie.ocenySerii`):
 * przy następnej przyciski są neutralne, a ponowne „za trudne” obniża
 * kolejną serię jeszcze raz. Do trenera i do kolejnych tygodni idzie ocena
 * z najpóźniejszej ocenionej serii; drugie dotknięcie zdejmuje ocenę tej
 * serii. „Za łatwe” w T1–T2 najpierw pokazuje okienko (`czyNaPewnoLatwe`).
 *
 * Bez przerysowania panelu: klient mógł już wpisać liczby tej serii,
 * a przerysowanie wracało do podpowiedzi i kasowało je (tak było przy
 * ocenie z ostatniej serii do 26.09).
 */
function ocenaWPanelu(k, c, wCiezar, bezCiezaru, wPowt) {
  const blok = el("div", "ocena-w-panelu");
  const ostatnia = k.ostatniaSeria;
  /*
   * Ocena należy do TEJ serii (trener, 02.10.2026): „za trudne” przy serii 1
   * zmniejsza serię 2, ale przy serii 2 przyciski wracają do neutralnych —
   * żeby dało się znowu kliknąć „za trudne” i zejść jeszcze niżej. Dotąd
   * stała zaznaczona i drugie dotknięcie ją zdejmowało zamiast obniżać.
   * Do trenera i do kolejnych tygodni idzie ostatnia ocena z serii.
   */
  prowadzenie.ocenySerii ??= {};
  const ocenySerii = (prowadzenie.ocenySerii[c.positionId] ??= {});
  const wczesniejsza = Object.keys(ocenySerii).map(Number).filter((n) => n < k.seria)
    .sort((a, b) => a - b).at(-1);
  // W panelu te same dwa przyciski przy każdej serii, także przy ostatniej —
  // bez „OK" (trener, 27.09.2026: „w panelach nie ma ono sensu", brak
  // kliknięcia i tak oznacza OK). Na liście „OK" zostaje.
  blok.append(el("div", "pytanie", "Za ciężko albo za lekko?"));
  // Trener, 16.10.2026: klient ma wiedzieć, że ocena sięga dalej niż ta seria.
  const co = naMasieCiala(c) ? "powtórzenia" : naCzas(c) ? "czas" : "ciężar";
  // Dwubój (16.10.2026): o ciężarze decyduje technika i szybkość sztangi.
  if (c.dwuboj) {
    blok.append(el("p", "drobne podpowiedz-dwuboju",
      "Oceniaj technikę i szybkość sztangi, nie zmęczenie."));
  }
  blok.append(el("p", "drobne podpowiedz-oceny", !ostatnia
    ? `Jeśli jest OK — nic nie klikaj. Jeśli nie, dopasuję następną serię i ${co} `
      + "w kolejnych tygodniach."
    : wczesniejsza
      ? `Ocena z serii ${wczesniejsza} („${ocenySerii[wczesniejsza]}”) zostaje dla kolejnych `
        + "tygodni. Kliknij, tylko jeśli ostatnia seria była inna."
      : `Jeśli było OK — nic nie klikaj. Ocena zmienia ${co} w kolejnych tygodniach.`));
  const oceny = el("div", "oceny");
  const notka = el("p", "korekta-serii");
  const przyciski = [];
  const pokaz = () => {
    for (const [b, wartosc, klasa] of przyciski) {
      b.className = `ocena-przycisk ${ocenySerii[k.seria] === wartosc ? `wybrana ${klasa}` : ""}`;
    }
    const korekta = prowadzenie.korekty?.[c.positionId];
    const baza = Number(String(wCiezar.value).replace(",", ".")) || null;
    const powt = Number(wPowt?.value) || null;
    const nastepna = !ostatnia && korekta?.od === k.seria + 1;
    if (nastepna && !bezCiezaru && baza) {
      // Inne powtórzenia niż w planie — najpierw ten sam wysiłek na plan.
      const podstawa = naPowtorzeniaPlanu(baza, powt, c) ?? baza;
      const kg = poKorekcie(podstawa, korekta.kierunek, c.skokKg);
      notka.textContent = `Następna seria: ${liczba(kg)} kg`
        + `${podstawa !== baza ? ` × ${c.powtorzenia}` : ""} `
        + `(${korekta.kierunek < 0 ? "lżej" : "ciężej"} ${oIle(podstawa, kg)}).`;
    } else if (nastepna && naCzas(c) && powt) {
      const krok = krokCzasu(powt);
      notka.textContent = `Następna seria: ${Math.max(1, powt + korekta.kierunek * krok)} s `
        + `(o ${krok} s ${korekta.kierunek < 0 ? "krócej" : "dłużej"}).`;
    } else if (nastepna && naMasieCiala(c) && powt) {
      // Naprzemienne (20.11.2026) — o 2, po jednym na stronę.
      const krok = krokLiczby(c, powt);
      notka.textContent = `Następna seria: ${Math.max(krok, powt + korekta.kierunek * krok)} powt. `
        + `(o ${krok} ${korekta.kierunek < 0 ? "mniej" : "więcej"}).`;
    } else {
      notka.textContent = "";
    }
  };
  const warianty = [["za trudne", "Za trudne", "trudne"], ["za łatwe", "Za łatwe", "latwe"]];
  for (const [wartosc, etykieta, klasa] of warianty) {
    const b = el("button", "ocena-przycisk", etykieta);
    b.onclick = async () => {
      const nowa = ocenySerii[k.seria] === wartosc ? null : wartosc;
      if (nowa === "za łatwe" && !(await czyNaPewnoLatwe(c, prowadzenie.tydzien))) return;
      if (nowa) ocenySerii[k.seria] = nowa;
      else delete ocenySerii[k.seria];
      // Ocena tygodnia: z najpóźniejszej ocenionej serii; bez żadnej — brak.
      const numery = Object.keys(ocenySerii).map(Number).sort((a, b) => a - b);
      const tygodnia = numery.length ? ocenySerii[numery.at(-1)] : null;
      if (tygodnia !== (c.feedback ?? null)) {
        wyslij("/odczucie",
          { positionId: c.positionId, tydzien: prowadzenie.tydzien, feedback: tygodnia },
          () => { c.feedback = tygodnia; }, { odswiez: false });
      }
      if (!ostatnia) {
        prowadzenie.korekty ??= {};
        if (nowa) {
          prowadzenie.korekty[c.positionId] = { od: k.seria + 1, kierunek: nowa === "za trudne" ? -1 : 1 };
        } else if (prowadzenie.korekty[c.positionId]?.od === k.seria + 1) {
          delete prowadzenie.korekty[c.positionId];
        }
      }
      zapiszProwadzenie();
      pokaz();
    };
    przyciski.push([b, wartosc, klasa]);
    oceny.append(b);
  }
  // Zmiana liczby w polu zmienia i zapowiedź następnej serii.
  wCiezar.addEventListener("input", pokaz);
  wPowt?.addEventListener("input", pokaz);
  blok.append(oceny, notka);
  pokaz();
  return blok;
}

/**
 * Okienko z pytaniem — własne, nie `confirm()`: systemowe na iPadzie ma
 * nagłówek z adresem strony i nie mieści kilku akapitów. `true` po „tak”.
 */
function okienko({ tytul, akapity, tak, nie }) {
  return new Promise((rozstrzygnij) => {
    const tlo = el("div", "okienko-tlo");
    const karta = el("div", "okienko");
    karta.setAttribute("role", "dialog");
    karta.setAttribute("aria-modal", "true");
    karta.append(el("h2", "", tytul), ...akapity.map((t) => el("p", "", t)));
    const zamknij = (wynik) => { tlo.remove(); rozstrzygnij(wynik); };
    const bTak = el("button", "glowny szeroki", tak);
    const bNie = el("button", "poboczny szeroki", nie);
    bTak.onclick = () => zamknij(true);
    bNie.onclick = () => zamknij(false);
    tlo.onclick = (e) => { if (e.target === tlo) zamknij(false); };
    // Bez „nie” — samo „Rozumiem” (informacja, nie pytanie).
    karta.append(bTak, ...(nie ? [bNie] : []));
    tlo.append(karta);
    document.body.append(tlo);
    (nie ? bNie : bTak).focus();
  });
}

/**
 * „Za łatwe” w pierwszych tygodniach — najpierw słowo wyjaśnienia.
 *
 * Trener, 02.10.2026: „pierwsze tygodnie nie powinny być skrajnie ciężkie,
 * więc użytkownik musi się liczyć z tym, że ćwiczenie i tak progresuje
 * trudnością do ostatniego tygodnia, a jak oznaczy od razu, że jest za lekkie,
 * to na koniec może się okazać już za ciężkie. Mimo wszystko musi mieć
 * możliwość zmiany — to tylko informacja”. Raz na ćwiczenie w tygodniu:
 * kto potwierdził, nie słyszy tego drugi raz przy kolejnej serii.
 */
const TYGODNIE_ROZRUCHU = [1, 2];
const uprzedzoneLatwe = new Set();

async function czyNaPewnoLatwe(c, tydzien) {
  if (c.maks || !TYGODNIE_ROZRUCHU.includes(tydzien) || tydzienWidoku(tydzien)?.rodzaj) return true;
  const klucz = `${widok?.planId}:${tydzien}:${c.positionId}`;
  if (uprzedzoneLatwe.has(klucz)) return true;
  const zapas = wZapasie(c.rpe);
  const ostatnia = Number(zapas.split("–").pop());
  const slowo = zapas === "1" ? "powtórzenie" : ostatnia <= 4 ? "powtórzenia" : "powtórzeń";
  const rpe = !c.procent && Number(c.rpe) > 0 && Number(c.rpe) < 10
    ? `W tym tygodniu celujemy w RPE ${liczba(c.rpe)}, czyli ${zapas} ${slowo} `
      + "w zapasie. Jeśli tyle mniej więcej Ci zostało, ćwiczenie jest "
      + "dokładnie takie, jakie ma być."
    : null;
  const tak = await okienko({
    tytul: "Plan dopiero się rozkręca",
    akapity: [
      "Pierwsze tygodnie są celowo lżejsze. Z każdym tygodniem ciężar i wysiłek "
        + "rosną — aż do ostatniego, najbardziej wymagającego tygodnia.",
      ...(rpe ? [rpe] : []),
      "„Za łatwe” podniesie ciężar we wszystkich kolejnych tygodniach. Wtedy "
        + "najtrudniejszy tydzień może okazać się za ciężki.",
      "Jeśli zapasu było wyraźnie więcej — śmiało, oznacz. To Twój plan.",
    ],
    tak: "Oznacz „za łatwe”",
    nie: "Zostaw bez zmiany",
  });
  if (tak) uprzedzoneLatwe.add(klucz);
  return tak;
}

/**
 * Ocena z listy dnia poprawia też dalsze serie tego dnia (trener, 02.10.2026:
 * „6 serii wyciskania, na 3 serii zaznaczy »za lekkie« — poprawia nie tylko
 * kolejne tygodnie, ale już kolejne serie w tym dniu”). Ten sam zapis co
 * w panelu prowadzenia (`prowadzenie.korekty`), więc lista i panel mówią to
 * samo: następna niewpisana seria ±5 % od ostatniej wpisanej, dalsze za nią.
 */
function korektaZListy(c, ocena) {
  const d = dzienBiezacy();
  if (!d || c.maks) return;
  const wpisane = listaSerii(serieWykonane(c)).length;
  wczytajProwadzenie(d);
  prowadzenie.korekty ??= {};
  if ((ocena === "za trudne" || ocena === "za łatwe") && wpisane > 0 && wpisane < (c.serie || 1)) {
    prowadzenie.korekty[c.positionId] = { od: wpisane + 1, kierunek: ocena === "za trudne" ? -1 : 1 };
  } else {
    delete prowadzenie.korekty[c.positionId];
  }
  zapiszProwadzenie();
}

/*
 * Ocena na liście odhacza ćwiczenie w prowadzeniu (24.12.2026). Trener:
 * „jeżeli ktoś z widoku całego treningu na liście oznacza ćwiczenie jako
 * OK / za lekkie / za trudne, to w panelach treningowych (tam, gdzie liczy się
 * przerwa) ćwiczenie również odhacza się jako zakończone”. Wyjątek z 02.10:
 * „za trudne / za łatwe” w połowie ćwiczenia (wpisane 3 z 6 serii) poprawia
 * kolejne serie tego dnia — wtedy odhaczamy tylko serie już wpisane.
 * Zdjęcie oceny zdejmuje to, co odhaczyła lista (`zListy`), i nic więcej.
 */
function oznaczWProwadzeniu(c, ocena) {
  const d = dzienBiezacy();
  if (!d) return;
  wczytajProwadzenie(d);
  const kroki = krokiDnia(d);
  const wlasne = kroki.filter((k) => (k.typ === "seria" && k.positionId === c.positionId) || k.slotTopSetu === c.positionId);
  prowadzenie.zListy ??= {};
  const poprzednie = prowadzenie.zListy[c.positionId] ?? [];
  const zrobione = new Set(prowadzenie.zrobione.filter((x) => !poprzednie.includes(x)));
  delete prowadzenie.zListy[c.positionId];
  if (ocena) {
    const wpisane = listaSerii(serieWykonane(c)).length;
    const wPolowie = ocena !== "OK" && wpisane > 0 && wpisane < (c.serie || 1);
    const doOdhaczenia = wPolowie ? wlasne.filter((k) => k.typ === "topset" || k.seria <= wpisane) : wlasne;
    const dodane = doOdhaczenia.filter((k) => !zrobione.has(k.klucz)).map((k) => k.klucz);
    for (const klucz of dodane) zrobione.add(klucz);
    if (dodane.length) prowadzenie.zListy[c.positionId] = dodane;
  }
  prowadzenie.zrobione = [...zrobione];
  // Panel stał na odhaczonej serii — przechodzi do następnej niezrobionej.
  const tu = kroki[prowadzenie.krok];
  if (tu && zrobione.has(tu.klucz)) {
    prowadzenie.krok = nastepnaNiezrobiona(kroki, zrobione, prowadzenie.krok);
    prowadzenie.doKiedy = null;
    prowadzenie.przerwa = 0;
  }
  zapiszProwadzenie();
}

const pustaSeria = (s) => !s || (!s.ciezar && !s.powtorzenia);

/**
 * Lista serii do wysłania: dziury wypełnione pustymi seriami (żeby kolejne nie
 * zmieniły numerów), puste z końca odcięte — serwer robi to samo.
 */
function listaSerii(serie) {
  const lista = Array.from(serie, (x) => x ?? { ciezar: null, powtorzenia: null });
  while (lista.length > 0 && pustaSeria(lista.at(-1))) lista.pop();
  return lista;
}

/**
 * Wysyłka wszystkich serii ćwiczenia. Telefon zmienia widok od razu;
 * najcięższą — tę, która idzie do 1RM — wylicza serwer.
 */
function wyslijSerie(c, serie) {
  return wyslij("/odczucie",
    // `bylo` — z czego ten ekran wychodził; serwer nie skasuje serii z drugiego urządzenia.
    { positionId: c.positionId, tydzien: biezacy.tydzien, serie, bylo: serieWykonane(c) },
    () => {
      c.serieWykonane = serie;
      // Karta nie przerysowuje się po zapisie, więc po pierwszej odpowiedzi
      // serwera trzyma obiekt z poprzedniego widoku. Zapis musi trafić też
      // do tego, który jest teraz w pamięci — inaczej licznik dnia i kopia
      // w telefonie (bez zasięgu) nie widziały drugiej połowy serii.
      const teraz = dzienBiezacy()?.cwiczenia.find((x) => x.positionId === c.positionId);
      if (teraz) teraz.serieWykonane = serie;
    },
    { odswiez: false });
}

/**
 * Co faktycznie poszło na sztandze. Ocena mówi „jak było", to mówi „ile było" —
 * i dopiero z tego da się policzyć nowe 1RM bez proszenia o serię maksymalną.
 *
 * Zwinięte, bo na siłowni nikt nie chce wypełniać formularza. Zwinięte pokazuje
 * wpisane serie w jednej linijce; rozwinięte — wiersz na serię, odsłaniane po
 * jednym: widać tylko te wpisane i jedną pustą na następną. Cztery puste wiersze
 * naraz wyglądałyby jak formularz do wypełnienia w całości, a nie trzeba.
 */
function polaWykonania(c) {
  const blok = el("div", "wykonanie");

  /**
   * Co klient robił w tym miejscu, zanim trener podmienił ćwiczenie.
   *
   * Tylko do odczytu i pod prawdziwą nazwą. Wpuszczenie tych liczb do pól
   * niżej dałoby się zapisać na nowo — już pod ćwiczeniem, którego wtedy
   * nie było.
   */
  if (c.wczesniej) {
    const w = c.wczesniej;
    const ile = [
      w.ciezarWykonany != null ? `${liczba(w.ciezarWykonany)} kg` : null,
      w.powtorzeniaWykonane != null ? `× ${w.powtorzeniaWykonane}` : null,
      w.feedback,
    ].filter(Boolean).join(" ");
    const wiersz = el("p", "wczesniej");
    wiersz.append(el("span", "etykieta", "Wcześniej tutaj: "),
      el("span", "nazwa", w.nazwa), el("span", "", ile ? ` — ${ile}` : ""));
    blok.append(wiersz);
  }

  const bezCiezaru = BEZ_POLA_CIEZARU.includes(c.ciezar);
  const planowane = Math.max(1, c.serie || 1);
  const serie = serieWykonane(c).map((x) => ({ ...x }));   // kopia robocza wierszy

  // Przy ćwiczeniu bez ciężaru pola są od razu na wierzchu, dopóki klient nie
  // wpisze serii: tu wpis nie jest dodatkiem, tylko jedynym źródłem ciężarów.
  const otwarte = otwarteWykonania.has(c.positionId)
    || ((c.dobierzCiezar || c.ciezarWybieraKlient || c.maks) && !seriaWpisana(c));

  // Po treningu: linijka, co poszło, i osobno „edytuj". Formularz na wierzchu
  // wyglądał jak coś do wypełnienia, a to jest zapis — do poprawienia literówki
  // albo do dopisania serii przez kogoś, kto trenuje z listy, nie z prowadzenia.
  const opisEl = el("span", "wykonanie-opis");
  const przelacz = el("button", "wykonanie-przelacz");
  const podpisz = () => {
    const opis = opisSerii(serie, jednostka(c));
    opisEl.textContent = opis ? `Zrobione: ${opis}` : "";
    // „Wpisz serie ręcznie” (19.10.2026, trener) — dawniej „+ zapisz, co poszło”.
    przelacz.textContent = opis ? "✎ edytuj" : "Wpisz serie ręcznie";
  };
  podpisz();
  const pola = el("div", `wykonanie-pola ${otwarte ? "" : "ukryty"}`);

  przelacz.onclick = () => {
    const zwiniete = pola.classList.toggle("ukryty");
    if (zwiniete) otwarteWykonania.delete(c.positionId);
    else {
      otwarteWykonania.add(c.positionId);
      [...pola.querySelectorAll("input")].find((i) => i.value === "")?.focus();
    }
  };

  const zapisz = async () => {
    const lista = listaSerii(serie);
    if (JSON.stringify(lista) === JSON.stringify(serieWykonane(c))) return;
    const bylDobor = c.dobierzCiezar;
    const wysylka = wyslijSerie(c, lista);
    podpisz();
    if (!wlasnyCiezarDoWpisania(c)) {
      blok.closest(".cwiczenie")?.querySelector(".dobor-wlasny")?.remove();
    }
    // Próba maksymalna: zdanie „wpisz wynik" zmienia się w „wynik zapisany",
    // a licznik dnia liczy wpisane wyniki — bez przerysowania karty.
    if (c.maks) {
      blok.closest(".cwiczenie")?.querySelector(".dobor")?.replaceWith(wskazowkaMaksu(c));
      const d = dzienBiezacy();
      if (d) pokazPostepTreningu(d);
    }

    // Ćwiczenie bez ciężaru: ta seria właśnie go ustala. Instrukcja znika od
    // razu — bez przerysowania, bo klient może jeszcze stać w polu obok —
    // a gdy serwer odda policzony ciężar, karta rysuje się od nowa.
    if (bylDobor) {
      blok.closest(".cwiczenie")?.querySelector(".dobor")?.replaceWith(doborCiezaru(c));
      if (seriaWpisana(c)) {
        await wysylka;
        odswiezKarte(c.positionId);
      }
    }
  };

  /*
   * Wiersz na każdą serię z planu — przy 3 seriach trzy wiersze.
   *
   * Przed pierwszą wpisaną serią pola są puste. Były tu kiedyś szare
   * podpowiedzi (poprzednia seria albo plan) i zgłoszone z testów wyszło, że
   * nie da się ich odróżnić od wpisanych: niepełna seria („18 kg" bez
   * powtórzeń) i pusty wiersz z podpowiedziami 18 × 8 wyglądały jak dwie
   * zapisane serie.
   *
   * Po pierwszej pełnej serii kolejne wiersze wypełniają się same (trener,
   * 27.09.2026: „po wpisaniu pierwszej serii reszta powinna się sama
   * uzupełnić") — ale jako **propozycja**: przerywana ramka, blade liczby
   * i przycisk ✓. Zapisuje się dopiero po ✓ albo po poprawieniu liczby, więc
   * dalej zapisuje się dokładnie to, co klient zatwierdził, a nie to, co mu
   * się podsunęło. „✓ Pozostałe tak samo" zatwierdza wszystkie naraz — dla
   * tych, którzy wpisują po treningu.
   */
  // Ocena „za trudne / za łatwe” po wpisanych seriach — propozycje dalszych
  // idą ±5 % od ostatniej wpisanej (patrz `korektaZListy`).
  const korekta = () => (biezacy ? prowadzenieTegoDnia(dzienBiezacy())?.korekty?.[c.positionId] : null);
  const propozycja = (i) => {
    if (c.maks || !pustaSeria(serie[i])) return null;
    for (let j = i - 1; j >= 0; j--) {
      const s = serie[j];
      if (s?.powtorzenia && (bezCiezaru || s.ciezar)) {
        const k = korekta();
        const poOcenie = k?.od === j + 2;
        // Inne powtórzenia niż w planie — propozycja wraca do planu, z ciężarem
        // o tym samym wysiłku (04.10.2026).
        const dopasowany = bezCiezaru ? null : naPowtorzeniaPlanu(s.ciezar, s.powtorzenia, c);
        const baza = dopasowany ?? s.ciezar;
        const ciezar = bezCiezaru ? null
          : poOcenie ? poKorekcie(baza, k.kierunek, c.skokKg) : baza;
        // Masa ciała: ocena przestawia powtórzenia o ±1 (02.10.2026); czas — o krok (27.10.2026).
        const powtorzenia = poOcenie && ocenaZmieniaLiczbe(c)
          ? Math.max(1, s.powtorzenia + k.kierunek * krokLiczby(c, s.powtorzenia))
          : dopasowany !== null ? Number(c.powtorzenia) : s.powtorzenia;
        return { ciezar, powtorzenia, zCiezaru: baza, dopasowany: dopasowany !== null, zPowtorzen: s.powtorzenia };
      }
    }
    return null;
  };
  const wiersze = [];
  const stopka = el("div", "propozycje-stopka ukryty");
  const opisPropozycji = el("span", "opis-propozycji");
  const odswiezPropozycje = () => {
    wiersze.forEach((r, i) => {
      const p = propozycja(i);
      r.w.classList.toggle("proponowana", Boolean(p));
      r.potwierdz.classList.toggle("ukryty", !p);
      // Pod palcem niczego nie podmieniamy — klient może właśnie pisać.
      if (document.activeElement === r.wCiezar || document.activeElement === r.wPowt) return;
      if (p) {
        r.wCiezar.value = p.ciezar ?? "";
        r.wPowt.value = p.powtorzenia ?? "";
      } else if (pustaSeria(serie[i])) {
        r.wCiezar.value = "";
        r.wPowt.value = "";
      }
    });
    stopka.classList.toggle("ukryty", !wiersze.some((_, i) => propozycja(i)));
    // Skąd blade liczby — z poprzedniej serii albo po ocenie ±5 %.
    const pierwsza = wiersze.findIndex((_, i) => propozycja(i));
    const k = korekta();
    const poOcenie = pierwsza >= 0 && k?.od === pierwsza + 1;
    const p0 = pierwsza >= 0 ? propozycja(pierwsza) : null;
    const naPlan = p0?.dopasowany ? ` × ${p0.powtorzenia} (powtórzenia z planu)` : "";
    opisPropozycji.textContent = poOcenie && !bezCiezaru
      ? `Blade liczby to propozycja: ${liczba(p0.ciezar)} kg${naPlan} — `
        + `${k.kierunek < 0 ? "lżej" : "ciężej"} ${oIle(p0.zCiezaru, p0.ciezar)} po Twojej ocenie. `
        + "Po serii dotknij ✓ albo popraw."
      : p0?.dopasowany && !bezCiezaru
        ? `Blade liczby to propozycja: ${liczba(p0.ciezar)} kg × ${p0.powtorzenia} — tyle powtórzeń, `
          + "ile w planie, z ciężarem o tym samym wysiłku co Twoja seria. Po serii dotknij ✓ albo popraw."
      : poOcenie && naCzas(c)
        ? `Blade liczby to propozycja: ${p0.powtorzenia} s — o ${Math.abs(p0.powtorzenia - p0.zPowtorzen)} s `
          + `${k.kierunek < 0 ? "krócej" : "dłużej"} po Twojej ocenie. Po serii dotknij ✓ albo popraw.`
      : poOcenie && naMasieCiala(c)
        ? `Blade liczby to propozycja: ${p0.powtorzenia} powt. — o 1 ${k.kierunek < 0 ? "mniej" : "więcej"} `
          + "po Twojej ocenie. Po serii dotknij ✓ albo popraw."
        : "Blade liczby to propozycja z poprzedniej serii — po serii dotknij ✓ albo popraw.";
  };
  const wiersz = (i) => {
    const w = el("div", "wiersz-serii");
    w.append(el("span", "nr", `${i + 1}.`));
    const wCiezar = el("input");
    wCiezar.placeholder = "kg";
    wCiezar.value = serie[i]?.ciezar ?? "";
    const wPowt = el("input");
    wPowt.placeholder = jednostka(c);
    wPowt.value = serie[i]?.powtorzenia ?? "";
    for (const x of [wCiezar, wPowt]) {
      x.type = "number";
      x.inputMode = "decimal";
      x.min = "0";
    }
    const zmien = () => {
      // Kto pisze, ten chce dalej pisać — karta odświeżona po zapisie zostaje
      // rozwinięta, zamiast chować wiersze spod palca.
      otwarteWykonania.add(c.positionId);
      // Poprawka w wierszu z propozycją zapisuje cały wiersz — tak, jak stoi.
      serie[i] = {
        ciezar: bezCiezaru ? null : Number(String(wCiezar.value).replace(",", ".")) || null,
        powtorzenia: Number(wPowt.value) || null,
      };
      zapisz();
      odswiezPropozycje();
    };
    for (const x of [wCiezar, wPowt]) {
      x.onchange = zmien;
      /*
       * Klient przepisał bladą propozycję tymi samymi liczbami (25.12.2026):
       * przeglądarka nie zgłasza wtedy zmiany, bo wartość jest ta sama, i seria
       * zostawała niezapisana, choć ktoś ją właśnie wpisał ręcznie.
       */
      let pisane = false;
      x.addEventListener("input", () => { pisane = true; });
      x.addEventListener("blur", () => {
        if (pisane && x.value !== "" && pustaSeria(serie[i])) zmien();
        pisane = false;
      });
    }
    if (!bezCiezaru) w.append(wCiezar, el("span", "razy", "kg ×"));
    w.append(wPowt, el("span", "razy", jednostka(c)));
    const potwierdz = el("button", "potwierdz-serie ukryty", "✓");
    potwierdz.title = "Zrobione tak, jak stoi";
    potwierdz.setAttribute("aria-label", `Seria ${i + 1} zrobiona tak, jak stoi`);
    potwierdz.onclick = () => {
      const p = propozycja(i);
      if (!p) return;
      otwarteWykonania.add(c.positionId);
      serie[i] = { ciezar: p.ciezar, powtorzenia: p.powtorzenia };
      zapisz();
      odswiezPropozycje();
    };
    w.append(potwierdz);
    wiersze.push({ w, wCiezar, wPowt, potwierdz });
    return w;
  };

  const wierszy = Math.max(planowane, serie.length);
  for (let i = 0; i < wierszy; i++) pola.append(wiersz(i));
  const wszystkie = el("button", "link wszystkie-tak-samo", "✓ Pozostałe serie tak samo");
  wszystkie.onclick = () => {
    otwarteWykonania.add(c.positionId);
    for (let i = 0; i < wiersze.length; i++) {
      const p = propozycja(i);
      if (p) serie[i] = { ciezar: p.ciezar, powtorzenia: p.powtorzenia };
    }
    zapisz();
    odswiezPropozycje();
  };
  stopka.append(opisPropozycji, wszystkie);
  pola.append(stopka);
  odswiezPropozycje();

  const naglowek = el("div", "wykonanie-naglowek");
  naglowek.append(opisEl, przelacz);
  blok.append(naglowek, pola);
  return blok;
}

// ── prowadzenie: seria po serii ────────────────────────────────────
//
// Drugi sposób na ten sam trening. Lista dnia zostaje i zostać musi — jest
// przeglądem: pokazuje wszystko naraz, pozwala wrócić do dowolnego ćwiczenia
// i niczego nie narzuca. Ale na sali klient nie przegląda, tylko wykonuje:
// seria, przerwa, następna. Ekran z dwunastoma ćwiczeniami wymaga wtedy od
// niego pamiętania, przy którym z nich jest — i to jest cała różnica między
// „mam plan w telefonie" a „telefon mnie prowadzi".
//
// Wybór należy do klienta: przycisk „Prowadź mnie" stoi nad listą, a wyjście
// z prowadzenia wraca dokładnie tam. Wpisane serie widać w obu miejscach,
// bo to te same dane.

const KLUCZ_PROWADZENIA = `prowadzenie-${TOKEN}`;

/*
 * Licznik przerw — domyślnie wyłączony (24.12.2026). Trener: „dodaj opcję
 * wyłączenia licznika przerwy; wyjściowo wyłączony, ale z widocznym
 * przyciskiem, który go włącza — i z możliwością schowania tego przycisku,
 * jeżeli klient stwierdzi, że go nie potrzebuje”. Wybór zostaje w tym
 * telefonie; w „Więcej” → „Licznik przerw” zawsze da się to zmienić.
 */
const KLUCZ_PRZERW = `przerwy-${TOKEN}`;
const KLUCZ_PRZYCISKU_PRZERW = `przerwy-przycisk-${TOKEN}`;
const czytaj = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const pisz = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* bez pamięci */ } };
const licznikPrzerw = () => czytaj(KLUCZ_PRZERW) === "1";
const przyciskPrzerwUkryty = () => czytaj(KLUCZ_PRZYCISKU_PRZERW) === "ukryty";
function ustawLicznikPrzerw(wl) {
  pisz(KLUCZ_PRZERW, wl ? "1" : null);
  // Wyłączenie w trakcie przerwy — przerwa się kończy, następna seria od razu.
  if (!wl && prowadzenie?.doKiedy) { prowadzenie.doKiedy = null; prowadzenie.przerwa = 0; zapiszProwadzenie(); }
  opiszUstawieniePrzerw();
}
function opiszUstawieniePrzerw() {
  const opis = $("#opis-przerw");
  if (!opis) return;
  opis.textContent = (licznikPrzerw() ? "Włączony — po serii odlicza przerwę" : "Wyłączony — dotknij, żeby włączyć")
    + (przyciskPrzerwUkryty() ? " · przycisk w treningu ukryty" : "");
}
// Opis w „Więcej” od razu — tu, za definicjami (wcześniej stałe jeszcze nie istnieją).
opiszUstawieniePrzerw();

/** Przycisk pod serią w panelu prowadzenia — chyba że klient go ukrył. */
function przelacznikPrzerw() {
  const wiersz = el("div", "przelacznik-przerw");
  if (przyciskPrzerwUkryty()) return wiersz;
  const wl = licznikPrzerw();
  const b = el("button", `poboczny przycisk-przerw${wl ? " wlaczony" : ""}`, wl ? "⏱ Licznik przerw: włączony" : "⏱ Włącz licznik przerw");
  b.type = "button";
  b.setAttribute("aria-pressed", String(wl));
  b.title = wl ? "Dotknij, żeby wyłączyć odliczanie przerw" : "Po każdej serii odliczy przerwę z planu";
  b.onclick = () => { ustawLicznikPrzerw(!wl); rysujPanel(); };
  const ukryj = el("button", "link", "ukryj ten przycisk");
  ukryj.type = "button";
  ukryj.title = "Przywrócisz go w „Więcej” → „Licznik przerw”";
  ukryj.onclick = () => { pisz(KLUCZ_PRZYCISKU_PRZERW, "ukryty"); opiszUstawieniePrzerw(); rysujPanel(); };
  wiersz.append(b, ukryj);
  return wiersz;
}
/** O ile jedno dotknięcie „+30 s" przedłuża przerwę. */
const DOLOZ_SEKUND = 30;
/**
 * Przerwa dla widoku zapisanego lokalnie, zanim serwer zaczął ją podawać.
 * Jedyne miejsce, w którym klient zna tę liczbę — regułę trzyma silnik
 * (`przerwa.ts`), tu stoi wyłącznie ratunek na stary zapis w pamięci.
 */
const PRZERWA_GDY_BRAK = 90;
/** Progresje, przy których kilogramów nie ma czego wpisywać. */
const BEZ_POLA_CIEZARU = ["masa ciała", "czas", "dystans", "guma"];

/**
 * Ćwiczenie na masie ciała — także z gumą („Spanish Squat”, „RNT Step-Up”):
 * w kolumnie ciężaru stoi wtedy „guma”, a ocena dalej zmienia powtórzenia.
 */
const naMasieCiala = (c) => c.ciezar === "masa ciała" || (c.ciezar === "guma" && c.progresja === "masa ciała");

/**
 * Ćwiczenie na czas (27.10.2026, trener: „klient powinien mieć możliwość
 * wpisania ilości sekund, jakie udało mu się utrzymać”) — liczba w kolumnie
 * powtórzeń to sekundy, a ocena zmienia je krokiem rosnącym z czasem.
 */
const naCzas = (c) => c?.progresja === "czas";
/** Jednostka liczby w kolumnie powtórzeń. */
const jednostka = (c) => (naCzas(c) ? "s" : "powt.");
/** Krok oceny przy czasie: okrągły, co najmniej 10 % — ta sama reguła co `krokCzasu` w silniku (`czas.ts`). */
const krokCzasu = (s) => [1, 2, 5, 10, 15, 30, 60].find((k) => k >= Math.max(s, 1) * 0.1) ?? 60;
/** Ocena zmienia liczbę w kolumnie powtórzeń (masa ciała: o 1, czas: o krok) zamiast ciężaru. */
const ocenaZmieniaLiczbe = (c) => naMasieCiala(c) || naCzas(c);
/** O ile ocena zmienia tę liczbę. */
const krokLiczby = (c, n) => (naCzas(c) ? krokCzasu(n) : c?.naprzemienne ? 2 : 1);

/** Pod „guma” w kolumnie ciężaru — czym jest to ćwiczenie poza gumą (17.10.2026). */
const dopisekGumy = (c) => c.ciezar !== "guma" ? null
  : ({ czas: "na czas", asysta: "asysta", dystans: "na dystans" })[c.progresja] ?? null;

/** Stan jednego prowadzonego treningu. Naraz pamiętamy jeden — patrz `wczytajProwadzenie`. */
let prowadzenie = null;
/** Uchwyt odliczania. Jedyny w aplikacji — dlatego trzyma go zmienna, nie panel. */
let tykanie = null;

const czasTekst = (sek) => {
  const s = Math.max(0, Math.round(sek));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Dzień rozłożony na kroki — po jednym na każdą serię.
 *
 * Superserie idą naprzemiennie: B1 seria 1, B2 seria 1, przerwa, B1 seria 2…
 * Tak się je robi na sali i tak stoją w arkuszu — wspólna litera w `lp` to
 * właśnie superseria. Odliczanie wchodzi dopiero po ostatnim ćwiczeniu rundy;
 * między B1 a B2 przerwy nie ma, bo na tym polega superseria. Przerwa rundy
 * trwa tyle, ile każe jej najcięższe ćwiczenie — liczona wg lżejszego
 * odsyłałaby klienta do sztangi niedoodpoczętego przez cały plan.
 */
function krokiDnia(d) {
  const kroki = [];
  const topy = topSetyDnia(d);
  const krokTopSetu = (ts) => ({
    typ: "topset",
    klucz: `topset-${ts.positionId}`,
    // Nie `positionId` — ten klucz znaczy „seria tego ćwiczenia" i mapa dnia
    // liczyłaby TOP SET do jego serii.
    slotTopSetu: ts.positionId,
    lp: d.cwiczenia.find((c) => c.positionId === ts.positionId)?.lp ?? "",
    // Karta z filmem także przy TOP SECIE (09.10.2026) — to samo ćwiczenie.
    karta: d.cwiczenia.find((c) => c.positionId === ts.positionId)?.karta ?? null,
    rpe: ts.rpe,
    procent: ts.procent ?? null,
    nazwa: ts.cwiczenie.nazwa,
    ciezar: ts.ciezar,
    przerwa: ts.przerwaSekundy ?? PRZERWA_GDY_BRAK,
    koniecRundy: true,
  });
  // TOP SET, którego ćwiczenia nie ma na liście, idzie na początek dnia.
  for (const ts of topy) {
    if (!d.cwiczenia.some((c) => c.positionId === ts.positionId)) kroki.push(krokTopSetu(ts));
  }

  const grupy = [];
  for (const c of d.cwiczenia) {
    const ostatnia = grupy[grupy.length - 1];
    if (ostatnia && c.grupa && ostatnia.litera === c.grupa) ostatnia.cwiczenia.push(c);
    else grupy.push({ litera: c.grupa, cwiczenia: [c] });
  }

  for (const g of grupy) {
    // TOP SET przed pracą swojego ćwiczenia, nie na początku dnia: A1 — TOP
    // SET i robocze, B1 — TOP SET i robocze (trener, 27.09.2026).
    for (const c of g.cwiczenia) {
      for (const ts of topy.filter((x) => x.positionId === c.positionId)) kroki.push(krokTopSetu(ts));
    }
    const rundy = Math.max(...g.cwiczenia.map((c) => c.serie || 1));
    for (let r = 1; r <= rundy; r++) {
      const wRundzie = g.cwiczenia.filter((c) => (c.serie || 1) >= r);
      const przerwa = Math.max(...wRundzie.map((c) => c.przerwaSekundy ?? PRZERWA_GDY_BRAK));
      wRundzie.forEach((c, i) => kroki.push({
        typ: "seria",
        klucz: `${c.positionId}#${r}`,
        positionId: c.positionId,
        seria: r,
        zSerii: c.serie || 1,
        wGrupie: g.cwiczenia.length > 1,
        litera: g.litera,
        koniecRundy: i === wRundzie.length - 1,
        ostatniaSeria: r === (c.serie || 1),
        przerwa,
      }));
    }
  }
  return kroki;
}

/**
 * Stan prowadzenia dla dnia, który klient właśnie otworzył.
 *
 * Pamiętamy **jeden** trening naraz. Klient robi jeden trening na raz i wraca
 * do tego samego; osobny wpis na każdy dzień cyklu byłby zapasem na sytuację,
 * która się nie zdarza, a kosztowałby pytanie „który z siedmiu zaczętych
 * treningów masz na myśli".
 *
 * Wpis z innego cyklu odpada po `planId`: gdy trener wyśle nowy plan w środku
 * tygodnia, numer kroku ze starego nie znaczy już nic.
 */
function prowadzenieTegoDnia(d) {
  // Po „↺ Resetuj plan” (10.10.2026) postęp sprzed resetu nie pasuje — klient
  // zaczyna trening od pierwszej serii, a nie tam, gdzie stał przed resetem.
  const pasuje = (p) => p && p.planId === widok.planId
    && (p.resetOd ?? null) === (widok.resetOd ?? null)
    && p.tydzien === biezacy.tydzien && p.dzien === d.dzien;
  if (pasuje(prowadzenie)) return prowadzenie;
  try {
    const zapisane = JSON.parse(localStorage.getItem(KLUCZ_PROWADZENIA) || "null");
    return pasuje(zapisane) ? zapisane : null;
  } catch { return null; }   // uszkodzony zapis — zaczynamy od zera
}

function wczytajProwadzenie(d) {
  prowadzenie = prowadzenieTegoDnia(d) ?? {
    planId: widok.planId,
    resetOd: widok.resetOd ?? null,
    tydzien: biezacy.tydzien,
    dzien: d.dzien,
    krok: 0,          // seria na ekranie — nie postęp; postęp to `zrobione`
    zrobione: [],     // klucze serii zatwierdzonych przyciskiem
    doKiedy: null,    // znacznik czasu końca przerwy, nie liczba sekund — patrz odliczanie
    przerwa: 0,
  };
  // Zapis sprzed 23.09 znał tylko numer kroku: wszystko przed nim było zrobione.
  if (!Array.isArray(prowadzenie.zrobione)) {
    prowadzenie.zrobione = krokiDnia(d).slice(0, prowadzenie.krok).map((k) => k.klucz);
  }
}

/**
 * Pierwsza niezrobiona seria po `od`, a gdy za nią nic nie zostało — pierwsza
 * niezrobiona od początku dnia. Klient, który przeskoczył ćwiczenie, bo
 * maszyna była zajęta, wraca do niego na końcu, zamiast je zgubić.
 * `kroki.length`, gdy zrobione jest wszystko.
 */
function nastepnaNiezrobiona(kroki, zrobione, od) {
  const po = kroki.findIndex((k, i) => i > od && !zrobione.has(k.klucz));
  const cel = po >= 0 ? po : kroki.findIndex((k) => !zrobione.has(k.klucz));
  return cel >= 0 ? najwczesniejszaSeria(kroki, zrobione, cel) : kroki.length;
}

/**
 * Serie jednego ćwiczenia zawsze po kolei (06.11.2026). Trener: „na karcie
 * B1 i B3 jest 1/3, a po wejściu w panel w jednym seria 1 z 3, w drugim
 * 2 z 3 — pojawia się przy przeskakiwaniu po ćwiczeniach w różnej
 * kolejności”. Po skoku do B3 „dalej” szło w kolejności superserii od
 * miejsca skoku, czyli do B1 seria 2 — choć seria 1 B1 była niezrobiona.
 * Teraz, gdy to ćwiczenie ma wcześniejszą niezrobioną serię, idziemy do niej:
 * „1/3” na kafelku i „seria 2 z 3” w panelu znaczą wtedy zawsze to samo.
 */
function najwczesniejszaSeria(kroki, zrobione, i) {
  const k = kroki[i];
  if (k?.typ !== "seria") return i;
  const wczesniej = kroki.findIndex((x) => x.typ === "seria" && x.positionId === k.positionId && !zrobione.has(x.klucz));
  return wczesniej >= 0 && wczesniej < i ? wczesniej : i;
}

/**
 * Przejście do ćwiczenia: do pierwszej jego niezrobionej serii, a gdy
 * wszystkie są zrobione — do pierwszej, żeby dało się ją obejrzeć i poprawić.
 * Trwająca przerwa przepada: klient sam zdecydował, że idzie gdzie indziej.
 */
function przejdzDoCwiczenia(kroki, pasuje) {
  const zrobione = new Set(prowadzenie.zrobione);
  const niezrobiona = kroki.findIndex((k) => pasuje(k) && !zrobione.has(k.klucz));
  const pierwsza = kroki.findIndex(pasuje);
  if (pierwsza < 0) return;
  prowadzenie.krok = niezrobiona >= 0 ? niezrobiona : pierwsza;
  prowadzenie.doKiedy = null;
  prowadzenie.przerwa = 0;
  zapiszProwadzenie();
}

/**
 * Gdzie klient jest w prowadzonym treningu tego dnia — dla listy dnia.
 * `null`, gdy prowadzenia w tym dniu jeszcze nie było.
 */
function stanProwadzenia(d) {
  const p = prowadzenieTegoDnia(d);
  if (!p) return null;
  const kroki = krokiDnia(d);
  const zrobione = new Set(Array.isArray(p.zrobione)
    ? p.zrobione : kroki.slice(0, p.krok).map((k) => k.klucz));
  if (zrobione.size === 0) return null;
  return { kroki, zrobione, tu: p.krok < kroki.length ? kroki[p.krok] : null };
}

function zapiszProwadzenie() {
  try { localStorage.setItem(KLUCZ_PROWADZENIA, JSON.stringify(prowadzenie)); }
  catch { /* pełna pamięć — trening i tak się odbędzie */ }
}

/**
 * Serie wpisane w tym treningu przy tym ćwiczeniu — z widoku, czyli z serwera.
 * Do 23.09 żyły osobno w pamięci prowadzenia, tylko dla jednego treningu
 * i tylko w tym telefonie; lista dnia i trener widzieli z nich jedną.
 */
const serieCwiczenia = (positionId) =>
  dzienBiezacy()?.cwiczenia.find((x) => x.positionId === positionId)?.serieWykonane ?? [];

function rysujSerie() {
  const d = dzienBiezacy();
  if (!d) return;
  wczytajProwadzenie(d);
  rysujPanel();
}

function rysujPanel() {
  const d = dzienBiezacy();
  if (!d || !prowadzenie) return;
  const kroki = krokiDnia(d);
  const panel = $("#panel");
  panel.replaceChildren();

  const tp = tydzienWidoku(prowadzenie.tydzien);
  naglowekDnia("seria", tp, d);
  const zrobione = new Set(prowadzenie.zrobione);
  const ileZrobionych = kroki.filter((k) => zrobione.has(k.klucz)).length;
  $("#seria-postep").textContent = prowadzenie.krok >= kroki.length
    ? "Wszystkie serie za Tobą"
    : `Seria ${prowadzenie.krok + 1} z ${kroki.length} · zrobione ${ileZrobionych}`;
  $("#pasek-wypelnienie").style.width =
    `${Math.round((100 * ileZrobionych) / Math.max(1, kroki.length))}%`;

  panel.append(mapaDnia(d, kroki, zrobione));

  if (prowadzenie.krok >= kroki.length) {
    zatrzymajOdliczanie();
    panel.append(panelKonca(d));
    return;
  }

  // Przerwa, która skończyła się, zanim ktokolwiek patrzył. Klient zamyka
  // aplikację w szatni i wraca do niej nazajutrz — bez tego wchodziłby na
  // licznik z zerem i na wibrację za trening sprzed doby.
  if (prowadzenie.doKiedy && zostaloSekund() <= 0) {
    prowadzenie.doKiedy = null;
    prowadzenie.przerwa = 0;
    zapiszProwadzenie();
  }

  const k = kroki[prowadzenie.krok];
  if (prowadzenie.doKiedy) {
    panel.append(panelPrzerwy(k, d), przelacznikPrzerw(), zakonczWczesniej(d, kroki, zrobione));
    uruchomOdliczanie();
    return;
  }
  zatrzymajOdliczanie();
  // Rozgrzewka przed pierwszą serią — dopóki w dniu nic nie jest zrobione.
  if (d.rozgrzewka && zrobione.size === 0 && !cosZrobione(d)) {
    panel.append(kartaRozgrzewki(d.rozgrzewka, true));
  }
  if (zrobione.has(k.klucz)) panel.append(przegladZrobionej(k, kroki, zrobione, d));
  panel.append(k.typ === "topset" ? panelTopSetu(k, kroki) : panelSerii(k, kroki, d));
  panel.append(przelacznikPrzerw(), zakonczWczesniej(d, kroki, zrobione));
}

/*
 * „Zakończ trening” w panelu prowadzenia (18.12.2026). Trener: „dodajmy
 * możliwość kończenia treningu z tego panelu, który liczy też przerwy — teraz
 * trzeba się cofnąć do poprzedniego”. Pod serią i pod przerwą; gdy zostały
 * serie — najpierw pytanie, co się z nimi stanie.
 */
function zakonczWczesniej(d, kroki, zrobione) {
  const stopka = el("div", "zakoncz-z-panelu");
  if (d.ukonczony) return stopka;
  const przycisk = el("button", "poboczny szeroki", "⏹ Zakończ trening");
  przycisk.onclick = async () => {
    const zostalo = kroki.filter((k) => !zrobione.has(k.klucz)).length;
    if (zostalo > 0) {
      const bezOceny = d.cwiczenia.filter((c) => !c.feedback && !c.maks).length;
      const tak = await okienko({
        tytul: "Zakończyć trening?",
        akapity: [
          `Zostało serii: ${zostalo}. Trening zapisze się z tym, co już wpisałeś.`,
          ...(bezOceny > 0 ? [`Ćwiczenia bez oceny (${bezOceny}) zapiszą się jako „OK”.`] : []),
        ],
        tak: "Zakończ trening",
        nie: "Wracam do serii",
      });
      if (!tak) return;
    }
    zakonczTrening();
  };
  stopka.append(przycisk);
  return stopka;
}

/**
 * Mapa dnia: ćwiczenia jako kafelki nad panelem — zrobione, zaczęte i to,
 * przy którym klient stoi. Dotknięcie przenosi do ćwiczenia.
 *
 * Dotąd dało się tylko cofać seria po serii, a przy superseriach „wstecz"
 * skakało naprzemiennie między dwoma ćwiczeniami — powrót do A1 z połowy
 * treningu wymagał kilkunastu dotknięć. Mapa działa też do przodu: maszyna
 * zajęta, więc klient robi najpierw co innego, a przeskoczone ćwiczenie
 * czeka na niego na końcu.
 */
function mapaDnia(d, kroki, zrobione) {
  const mapa = el("div", "mapa-dnia");
  const tu = kroki[prowadzenie.krok];
  const pozycje = [
    // TOP SET bez ćwiczenia na liście — osobno, na początku.
    ...kroki.filter((k) => k.typ === "topset" && !d.cwiczenia.some((c) => c.positionId === k.slotTopSetu))
      .map((k) => ({ etykieta: "TS", lp: "TOP", nazwa: `TOP SET · ${k.nazwa}`, grupa: "TOP",
        pasuje: (x) => x.klucz === k.klucz })),
    ...d.cwiczenia.flatMap((c) => {
      const lp = (c.lp || "").replace(/\.$/, "") || "•";
      // Ćwiczenie bez numeru nie należy do żadnej superserii — stoi osobno.
      const grupa = c.grupa || `bez-${c.positionId}`;
      return [
        // TOP SET tego ćwiczenia — kafelek „TS" tuż przed nim, w jego grupie.
        ...(kroki.some((k) => k.typ === "topset" && k.slotTopSetu === c.positionId)
          ? [{ etykieta: "TS", lp: `TS-${lp}`, nazwa: `TOP SET · ${c.nazwa}`, grupa,
            pasuje: (k) => k.typ === "topset" && k.slotTopSetu === c.positionId }]
          : []),
        { etykieta: lp, lp, nazwa: c.nazwa, grupa, pasuje: (k) => k.positionId === c.positionId },
      ];
    }),
  ];
  // Kafelki jednej litery stoją ciasno obok siebie, między literami jest
  // odstęp — B1 B2 to jedna superseria i ma to być widać na pierwszy rzut oka.
  let grupa = null;
  let biezacaGrupa = null;
  for (const poz of pozycje) {
    if (poz.grupa !== biezacaGrupa) {
      grupa = el("div", "grupa-mapy");
      mapa.append(grupa);
      biezacaGrupa = poz.grupa;
    }
    const jego = kroki.filter(poz.pasuje);
    if (jego.length === 0) continue;
    const ile = jego.filter((k) => zrobione.has(k.klucz)).length;
    const stan = ile === jego.length ? "zrobione" : ile > 0 ? "zaczete" : "";
    const b = el("button", `kafel-mapy ${stan} ${tu && poz.pasuje(tu) ? "tu" : ""}`,
      `${ile === jego.length ? "✓ " : ""}${poz.etykieta}`);
    b.dataset.lp = poz.lp;
    // Zaczęte — licznik zamiast koloru. Zielona ramka przy „2 z 3" wyglądała
    // na pierwszy rzut oka jak ćwiczenie skończone (zgłoszone z testów).
    if (stan === "zaczete") b.append(el("span", "licznik-mapy", ` ${ile}/${jego.length}`));
    b.title = `${poz.nazwa} — zrobione ${ile} z ${jego.length}`;
    b.onclick = () => { przejdzDoCwiczenia(kroki, poz.pasuje); rysujPanel(); };
    grupa.append(b);
  }
  // Grupa, w której żadne ćwiczenie nie miało kroków, nie zostawia dziury.
  for (const g of mapa.querySelectorAll(".grupa-mapy:empty")) g.remove();
  return mapa;
}

/**
 * Seria już zrobiona, otwarta jeszcze raz — z mapy albo strzałką wstecz.
 * Klient może ją poprawić, a jedno dotknięcie wraca tam, gdzie skończył.
 * Przerwy przy poprawce nie ma: to nie jest kolejna seria, tylko zapis.
 */
function przegladZrobionej(k, kroki, zrobione, d) {
  const blok = el("div", "przeglad-zrobionej");
  blok.append(el("span", "", "✓ Ta seria jest już zrobiona — możesz ją poprawić."));
  const cel = nastepnaNiezrobiona(kroki, zrobione, prowadzenie.krok);
  const wroc = el("button", "link", cel >= kroki.length
    ? "↩ Wróć do końca treningu"
    : `↩ Wróć do: ${opisKroku(kroki[cel], d)}`);
  wroc.onclick = () => {
    prowadzenie.krok = cel;
    zapiszProwadzenie();
    rysujPanel();
  };
  blok.append(wroc);
  // Trener, 23.10.2026: „zaznaczyłem je przypadkiem — dodaj możliwość cofania”.
  const cofnijTe = el("button", "link cofnij-serie", "↺ Cofnij — ta seria nie była zrobiona");
  cofnijTe.type = "button";
  cofnijTe.onclick = () => cofnijSerie(k, kroki, d);
  blok.append(cofnijTe);
  return blok;
}

/**
 * Cofnięcie zrobionej serii (trener, 23.10.2026: „zaznaczyłem je przypadkiem
 * — dodaj możliwość cofania”). Seria wraca do niezrobionych i staje na
 * ekranie, a znika to, co się przy niej zapisało: kilogramy i powtórzenia,
 * ocena tej serii (razem z oceną tygodnia, jeśli to ona ją ustaliła)
 * i korekta następnej serii. Przy TOP SECIE — jego ciężar i ocena.
 * Zakończony trening zostaje zakończony — to osobna decyzja klienta.
 */
async function cofnijSerie(k, kroki, d) {
  const topset = k.typ === "topset";
  const c = topset ? null : d.cwiczenia.find((x) => x.positionId === k.positionId);
  const wpis = c ? serieWykonane(c)[k.seria - 1] : null;
  const zapisanyTopSet = topset ? topSetW(d, k.slotTopSetu)?.klient ?? null : null;
  const oceny = c ? prowadzenie.ocenySerii?.[c.positionId] : null;
  const coZniknie = [
    ...(wpis && !pustaSeria(wpis)
      ? [`wpisane ${wpis.ciezar && wpis.powtorzenia ? `${liczba(wpis.ciezar)} kg × ${wpis.powtorzenia} powt.` : zapisSerii(wpis, jednostka(c))}`]
      : []),
    ...(zapisanyTopSet?.kg ? [`ciężar ${liczba(zapisanyTopSet.kg)} kg`] : []),
    ...(oceny?.[k.seria] || zapisanyTopSet?.feedback ? [`ocena „${oceny?.[k.seria] ?? zapisanyTopSet.feedback}”`] : []),
  ];
  const tak = await okienko({
    tytul: "Cofnąć tę serię?",
    akapity: [
      topset ? `TOP SET · ${k.nazwa}` : opisKroku(k, d),
      `Seria wróci do niezrobionych${coZniknie.length ? `, a ${coZniknie.join(" i ")} — znikną` : ""}.`,
    ],
    tak: "Cofnij serię",
    nie: "Zostaw",
  });
  if (!tak) return;

  prowadzenie.zrobione = prowadzenie.zrobione.filter((x) => x !== k.klucz);
  prowadzenie.krok = Math.max(0, kroki.findIndex((x) => x.klucz === k.klucz));
  prowadzenie.doKiedy = null;
  prowadzenie.przerwa = 0;
  if (topset) {
    if (zapisanyTopSet) {
      wyslij("/topset", { positionId: k.slotTopSetu, tydzien: biezacy.tydzien, feedback: null, kg: null },
        () => { const teraz = topSetW(dzienBiezacy(), k.slotTopSetu); if (teraz) teraz.klient = null; },
        { odswiez: false });
    }
  } else if (c) {
    if (wpis && !pustaSeria(wpis)) {
      const serie = serieWykonane(c).slice();
      serie[k.seria - 1] = { ciezar: null, powtorzenia: null };
      wyslijSerie(c, listaSerii(serie));
    }
    if (oceny?.[k.seria]) {
      delete oceny[k.seria];
      // Ocena tygodnia — jak przy ocenianiu: z najpóźniejszej ocenionej serii.
      const numery = Object.keys(oceny).map(Number).sort((a, b) => a - b);
      const tygodnia = numery.length ? oceny[numery.at(-1)] : null;
      if (tygodnia !== (c.feedback ?? null)) {
        wyslij("/odczucie", { positionId: c.positionId, tydzien: prowadzenie.tydzien, feedback: tygodnia },
          () => { c.feedback = tygodnia; }, { odswiez: false });
      }
    }
    if (prowadzenie.korekty?.[c.positionId]?.od === k.seria + 1) delete prowadzenie.korekty[c.positionId];
  }
  zapiszProwadzenie();
  rysujPanel();
}

/** „C1. Incline dumbbell curl · seria 3 z 3" albo „TOP SET". */
function opisKroku(k, d) {
  if (k.typ === "topset") return `TOP SET · ${k.nazwa}`;
  const c = d.cwiczenia.find((x) => x.positionId === k.positionId);
  return `${c?.lp ?? ""} ${c?.nazwa ?? ""} · seria ${k.seria} z ${k.zSerii}`.trim();
}

/** Nagłówek panelu: numer w planie, nazwa, film (karta w aplikacji albo link). */
function gloweczka(lp, nazwa, film, karta = null) {
  const gora = el("div", "panel-gora");
  if (lp) gora.append(el("span", "lp", lp));
  gora.append(el("span", "nazwa", nazwa));
  const przycisk = przyciskFilmu(film, karta);
  if (przycisk) gora.append(przycisk);
  return gora;
}

function panelTopSetu(k, kroki) {
  const karta = el("div", "panel-karta topset-panel");
  karta.append(el("div", "etykieta", "TOP SET"));
  karta.append(gloweczka(k.lp || "", k.nazwa, null, k.karta ?? null));
  // Uwaga trenera do ćwiczenia, przy którym stoi TOP SET.
  const uwaga = uwagaTrenera(dzienBiezacy()?.cwiczenia.find((c) => c.positionId === k.slotTopSetu));
  if (uwaga) karta.append(uwaga);
  const bezCiezaru = k.ciezar === "— brak 1RM";
  karta.append(kolumnyZadania({
    ciezar: k.ciezar, dobierz: bezCiezaru && !k.procent, proba: bezCiezaru && !!k.procent,
    powtorzenia: 1, rpe: k.rpe, procent: k.procent,
  }));
  if (bezCiezaru) karta.append(el("p", "dobor", k.procent ? TOP_SET_DWUBOJU_BEZ_1RM : jakDobrac(1, k.rpe)));
  const historiaTopSetu = linijkaTopSetu(topSetW(dzienBiezacy(), k.slotTopSetu) ?? {});
  if (historiaTopSetu) karta.append(historiaTopSetu);
  const d = dzienBiezacy();
  const rampa = d?.cwiczenia.find((c) => c.positionId === k.slotTopSetu)?.rampa;
  const ramkaRampy = rampa?.przed === "topset" && !prowadzenie.zrobione.includes(k.klucz)
    ? blokRampy(rampa) : null;
  if (ramkaRampy) karta.append(ramkaRampy);
  karta.append(el("p", "drobne", "Jedno ciężkie powtórzenie przed pracą — sprawdzian dnia."));

  /*
   * Ciężar i ocena TOP SETU (trener, 02.10.2026). Pole stoi z ciężarem
   * z planu — zmienia się tylko, gdy klient zrobił inny. Ocena bez „OK”,
   * jak przy seriach. Jedno i drugie idzie do trenera jako informacja;
   * serie robocze zostają, bo „top set mógłby być za ciężki, a robocze okej”.
   */
  const zapisany = topSetW(d, k.slotTopSetu)?.klient ?? null;
  const pole = el("input");
  pole.type = "number"; pole.inputMode = "decimal"; pole.min = "0"; pole.step = "0.5";
  pole.placeholder = "kg";
  pole.value = zapisany?.kg ?? (typeof k.ciezar === "number" ? k.ciezar : "");
  const pola = el("div", "pola-topsetu");
  pola.append(pole, el("span", "", "kg × 1"));
  karta.append(pola);
  ramkaRampy?.polacz(pole);
  let ocena = zapisany?.feedback ?? null;
  // TOP SET bez 1RM — klient sam dobiera ciężar jednego powtórzenia, więc tak
  // jak przy seriach: bez „za ciężko / za lekko” (trener, 10.10.2026) i bez
  // zdania o ocenie — instrukcja doboru wyżej mówi, co zrobić (13.10.2026).
  if (!bezCiezaru) {
    const blokOceny = el("div", "ocena-w-panelu");
    blokOceny.append(el("div", "pytanie", "Za ciężko albo za lekko?"));
    blokOceny.append(el("p", "drobne podpowiedz-oceny",
      PODPOWIEDZ_TOP_SETU));
    blokOceny.append(ocenyTopSetu(ocena, (f) => {
      ocena = f;
      zapiszTopSet(d, k.slotTopSetu, { feedback: f, kg: Number(pole.value) || 0 });
    }));
    karta.append(blokOceny);
  }

  const zrobione = el("button", "glowny szeroki",
    prowadzenie.zrobione.includes(k.klucz) ? "Dalej" : "Zrobione");
  zrobione.onclick = () => {
    zapiszTopSet(d, k.slotTopSetu, { feedback: ocena, kg: Number(pole.value) || 0 });
    dalej(k, kroki);
  };
  karta.append(zrobione);
  karta.append(cofnij());
  return karta;
}

function panelSerii(k, kroki, d) {
  const c = d.cwiczenia.find((x) => x.positionId === k.positionId);
  const karta = el("div", "panel-karta");
  if (!c) {
    // Trener podmienił ćwiczenie w trakcie treningu. Rzadkie, ale możliwe —
    // i lepiej przeskoczyć krok niż pokazać pusty panel.
    karta.append(el("p", "drobne", "Tego ćwiczenia nie ma już w planie."));
    const pomin = el("button", "glowny szeroki", "Dalej");
    pomin.onclick = () => dalej(k, kroki);
    karta.append(pomin);
    return karta;
  }

  karta.append(gloweczka(c.lp, c.nazwa, c.film, c.karta));
  if (k.wGrupie) karta.append(el("div", "seria-numer", `superseria ${k.litera}`));
  const uwaga = uwagaTrenera(c);
  if (uwaga) karta.append(uwaga);
  const notatka = notatkaINagrania(c);
  if (notatka) karta.append(notatka);

  // Wcześniej stały tu szare podpowiedzi z planu, a zapisywało się tylko to,
  // co klient wpisał sam. Zgłoszone z testów: przy „9 kg · 10 powt." wpisane
  // samo „11" zapisało się jako 11 powtórzeń bez ciężaru, choć na ekranie
  // stało 9. Pusty zostaje tylko ciężar, którego nie ma skąd wziąć — przy
  // ćwiczeniu, w którym klient dopiero go dobiera.
  const bezCiezaru = BEZ_POLA_CIEZARU.includes(c.ciezar);
  const podpowiedz = podpowiedzSerii(c, k.seria - 1, serieCwiczenia(c.positionId));
  // Duża liczba mówi to samo co pole: dwie różne liczby na jednym ekranie
  // („50" wyżej, „45" w polu) każą zgadywać, która obowiązuje (trener,
  // 26.09.2026). Klient zrobił drugą serię na 45 — trzecia stoi na 45, a plan
  // zostaje w dopisku. Przy maksach nie: tam duża liczba to obecne 1RM,
  // a pole to próba.
  const zPola = !bezCiezaru && !c.maks && typeof podpowiedz.ciezar === "number"
    && podpowiedz.ciezar !== c.ciezar ? podpowiedz.ciezar : null;
  const skorygowany = podpowiedz.korekta && !bezCiezaru;

  // Powtórzenia po ocenie (masa ciała) — duża liczba mówi to samo co pole.
  const powtZPola = podpowiedz.korektaPowtorzen ? podpowiedz.powtorzenia : null;
  karta.append(kolumnyZadania({
    seria: k.seria, zSerii: k.zSerii, ciezar: zPola ?? c.ciezar,
    dobierz: c.dobierzCiezar || c.ciezarWybieraKlient || (c.maks && typeof c.ciezar !== "number"),
    powtorzenia: powtZPola ?? c.powtorzenia, rpe: c.rpe, jednostronne: c.jednostronne, naprzemienne: c.naprzemienne,
    procent: c.procent, proba: c.probaMaksu, czas: naCzas(c),
    dopisekPowtorzen: powtZPola !== null && c.powtorzenia ? `w planie ${c.powtorzenia}` : null,
    podpisCiezaru: c.maks ? "1RM teraz" : "Ciężar",
    // „jak w T1" — ręczny ciężar przeniesiony z tygodnia, w którym go wybrano.
    dopisekCiezaru: zPola === null ? (c.ciezarZTygodnia ? `jak w T${c.ciezarZTygodnia}` : dopisekGumy(c))
      : typeof c.ciezar === "number" ? `w planie ${liczba(c.ciezar)}`
      : podpowiedz.zrodlo === "korekta" ? "po Twojej ocenie"
      : podpowiedz.zrodlo === "dopasowana" ? `na ${c.powtorzenia} powt.`
      : podpowiedz.zrodlo === "poprzednia" ? `jak w serii ${k.seria - 1}` : null,
  }));
  const historia = linijkaOstatnio(c);
  if (historia) karta.append(historia);
  if (c.dobierzCiezar) karta.append(doborCiezaru(c));
  if (c.probaMaksu) karta.append(blokProbyMaksu(c));
  if (wlasnyCiezarDoWpisania(c)) karta.append(wskazowkaWlasnegoCiezaru());
  if (c.maks) karta.append(wskazowkaMaksu(c));
  if (c.kalibracja) karta.append(notkaKalibracji(c.kalibracja));
  // Rampa przed pierwszą serią roboczą (bez TOP SETU przy tym ćwiczeniu).
  const ramkaRampy = !c.probaMaksu && !poTescie1RM.has(kluczTestu(c)) && c.rampa?.przed === "seria" && k.seria === 1
    && !prowadzenie.zrobione.includes(k.klucz)
    ? blokRampy(c.rampa) : null;
  if (ramkaRampy) karta.append(ramkaRampy);

  // Co już poszło w tym treningu przy tym ćwiczeniu.
  const wpisane = serieCwiczenia(c.positionId).filter(Boolean);
  if (wpisane.length > 0) {
    const pasek = el("div", "serie-wpisane");
    // Podpis przed kafelkami — goły „1: 10×9" nie mówił, co to jest.
    // „Poprzednie", gdy wszystkie są przed tą serią; przy powrocie do
    // zrobionej serii część jest za nią, więc wtedy po prostu „wpisane".
    const numery = wpisane.map((s, i) => (pustaSeria(s) ? null : i)).filter((i) => i !== null);
    pasek.append(el("span", "etykieta-serii",
      numery.every((i) => i < k.seria - 1) ? "Poprzednie serie:" : "Wpisane serie:"));
    /*
     * Kafelek to przycisk: dotknięcie otwiera tę serię do poprawki.
     *
     * Zgłoszone z testów: po wejściu w zrobione ćwiczenie dało się poprawić
     * tylko pierwszą serię — „Zapisz poprawkę" wraca tam, gdzie klient był,
     * a do serii 2 i 3 nie było drogi. Seria na ekranie jest podświetlona
     * i nieaktywna; seria ponad plan (klient zrobił więcej) nie ma kroku,
     * więc też nie prowadzi nigdzie.
     */
    let klikalnych = 0;
    wpisane.forEach((s, i) => {
      if (!s.ciezar && !s.powtorzenia) return;
      const tutaj = i + 1 === k.seria;
      const cel = kroki.findIndex((x) => x.klucz === `${c.positionId}#${i + 1}`);
      const chip = el("button", `chip ${tutaj ? "biezaca" : ""}`, `${i + 1}: ${zapisSerii(s, jednostka(c))}`);
      chip.type = "button";
      chip.setAttribute("aria-label", `Seria ${i + 1}: ${zapisSerii(s, jednostka(c))}${tutaj ? " — na ekranie" : " — popraw"}`);
      if (tutaj || cel < 0) chip.disabled = true;
      else {
        klikalnych += 1;
        chip.onclick = () => {
          prowadzenie.krok = cel;
          prowadzenie.doKiedy = null;
          prowadzenie.przerwa = 0;
          zapiszProwadzenie();
          rysujPanel();
        };
      }
      pasek.append(chip);
    });
    if (klikalnych > 0) pasek.append(el("span", "etykieta-serii", "dotknij, by poprawić"));
    if (numery.length > 0) karta.append(pasek);
  }

  // Pola „co poszło" od razu z prawdziwymi liczbami: poprzednia seria, a przy
  // pierwszej plan. Klient zmienia tylko to, co było inaczej, i dotyka
  // „Zakończ serię" — zapisuje się dokładnie to, co widać w polach.
  //
  const pola = el("div", "panel-pola");
  const wCiezar = el("input");
  wCiezar.placeholder = "kg";
  wCiezar.value = podpowiedz.ciezar ?? "";
  const wPowt = el("input");
  wPowt.placeholder = jednostka(c);
  wPowt.value = podpowiedz.powtorzenia ?? "";
  for (const i of [wCiezar, wPowt]) {
    i.type = "number";
    i.inputMode = "decimal";
    i.min = "0";
  }
  if (!bezCiezaru) pola.append(wCiezar, el("span", "razy", "kg ×"));
  pola.append(wPowt, el("span", "razy", jednostka(c)));
  // Naprzemienne (20.11.2026): nieparzysta liczba to zwykle jedna strona
  // policzona podwójnie albo pominięta — przypomnienie, bez blokowania zapisu.
  if (c.naprzemienne && !naCzas(c)) {
    const nieparzyste = el("p", "drobne nieparzyste ukryty",
      "Naprzemiennie wpisz łącznie z obu stron — liczba zwykle parzysta.");
    const pokaz = () => nieparzyste.classList.toggle("ukryty", !(Number(wPowt.value) % 2));
    wPowt.addEventListener("input", pokaz);
    pokaz();
    karta.append(nieparzyste);
  }
  // Ciężar w polu to nie plan, tylko korekta po ocenie z poprzedniej serii —
  // mówimy wprost, skąd się wziął.
  if (skorygowany) {
    karta.append(el("p", "korekta-serii", `${podpowiedz.korekta < 0 ? "Lżej" : "Ciężej"} `
      + `${oIle(podpowiedz.zCiezaru, podpowiedz.ciezar)} `
      + `po Twojej ocenie „${podpowiedz.korekta < 0 ? "za trudne" : "za łatwe"}”: `
      + `${liczba(podpowiedz.ciezar)} kg.`));
  }
  if (podpowiedz.dopasowanie && !bezCiezaru) {
    const dp = podpowiedz.dopasowanie;
    karta.append(el("p", "korekta-serii dopasowanie-serii",
      `Na ${c.powtorzenia} powtórzeń z planu: ${liczba(dp.kg)} kg — tyle samo wysiłku co Twoja `
      + `seria ${k.seria - 1} (${liczba(dp.zKg)} kg × ${dp.zPowt}).`));
  }
  if (podpowiedz.korektaPowtorzen && naCzas(c)) {
    karta.append(el("p", "korekta-serii", `O ${podpowiedz.zmianaLiczby} s ${podpowiedz.korekta < 0 ? "krócej" : "dłużej"} `
      + `po Twojej ocenie „${podpowiedz.korekta < 0 ? "za trudne" : "za łatwe"}”: `
      + `${podpowiedz.powtorzenia} s.`));
  } else if (podpowiedz.korektaPowtorzen) {
    // Naprzemienne (20.11.2026) — o 2 powtórzenia.
    karta.append(el("p", "korekta-serii", `${podpowiedz.zmianaLiczby === 2 ? "O 2 powtórzenia" : "O 1 powtórzenie"} ${podpowiedz.korekta < 0 ? "mniej" : "więcej"} `
      + `po Twojej ocenie „${podpowiedz.korekta < 0 ? "za trudne" : "za łatwe"}”: `
      + `${podpowiedz.powtorzenia} powt.`));
  }
  karta.append(pola);
  // Co robi wpisany ciężar (trener, 16.10.2026) — przy pierwszej serii
  // ćwiczenia, gdy ciężar jest z planu. Przy „dobierz” mówi to instrukcja
  // doboru („z tej serii policzę Twoje ciężary na cały plan”).
  if (k.seria === 1 && !bezCiezaru && !c.maks && !dobieraCiezar(c) && typeof c.ciezar === "number") {
    karta.append(el("p", "drobne wpisany-ciezar", c.dwuboj
      ? "Podniosłeś inny ciężar? Wpisz go — następną serię policzę od niego. "
        + "Kolejne tygodnie zmienia ocena niżej."
      // 17.10.2026: inny ciężar liczy resztę planu, nie tylko ten trening.
      : "Podniosłeś inny ciężar? Wpisz go — od tej serii policzę resztę planu. "
        + "Nie chcesz wpisywać? Wystarczy ocena niżej."));
  }
  // Klient dobiera ciężar: wpisany w pole przelicza rampę na kilogramy.
  ramkaRampy?.polacz(wCiezar);

  // Ocena przy każdej serii — przy wcześniejszych bez „OK", patrz ocenaWPanelu.
  // Bez oceny, gdy klient dopiero dobiera ciężar (trener, 10.10.2026: „jeżeli
  // ktoś ma na panelu »dobierz ciężar«, bo jeszcze nie robił tego ćwiczenia,
  // nie powinny być widoczne opcje za lekko / za ciężko”). Nie ma ciężaru
  // z planu, do którego by się odnosiła — a poszłaby do trenera i do kolejnych
  // tygodni jako korekta ciężaru, który klient sam wybrał. Za lekko? Dokłada
  // w następnej serii i ją wpisuje — od niej liczymy od nowa.
  // Bez zdania w miejscu oceny (trener, 13.10.2026: „ten opis nie ma sensu na
  // tym panelu, bo i tak nie mamy tutaj tych przycisków”) — co robić, mówi
  // instrukcja doboru nad polami.
  // Przy teście 1RM dwuboju też bez oceny — nie ma jeszcze ciężaru z planu.
  if (!c.maks && !dobieraCiezar(c) && !c.probaMaksu) {
    karta.append(ocenaWPanelu(k, c, wCiezar, bezCiezaru, wPowt));
  }

  const poprawka = prowadzenie.zrobione.includes(k.klucz);
  const zakoncz = el("button", "glowny szeroki", poprawka ? "Zapisz poprawkę" : "Zakończ serię");
  zakoncz.onclick = () => {
    zapiszSerie(k, c, bezCiezaru ? null : wCiezar.value, wPowt.value);
    dalej(k, kroki);
  };
  karta.append(zakoncz);
  karta.append(cofnij());
  return karta;
}

/** „← poprzednia" — jedno błędne dotknięcie nie może kosztować treningu. */
function cofnij() {
  const blok = el("div", "pod-panelem");
  if (prowadzenie.krok > 0) {
    const b = el("button", "link", "← poprzednia seria");
    b.onclick = () => {
      prowadzenie.krok = Math.max(0, prowadzenie.krok - 1);
      prowadzenie.doKiedy = null;
      zapiszProwadzenie();
      rysujPanel();
    };
    blok.append(b);
  }
  const lista = el("button", "link", "Cały dzień na liście");
  lista.onclick = () => otworz("#ekran-trening");
  blok.append(lista);
  return blok;
}

/**
 * Zapis jednej serii. Idzie cała lista serii ćwiczenia — serwer trzyma
 * wszystkie, a najcięższą (tę, z której liczy się 1RM) wylicza sam.
 */
function zapiszSerie(k, c, ciezarTekst, powtTekst) {
  const ciezar = Number(String(ciezarTekst ?? "").replace(",", ".")) || null;
  const powtorzenia = Number(powtTekst) || null;
  const serie = serieWykonane(c).slice();
  while (serie.length < k.seria - 1) serie.push({ ciezar: null, powtorzenia: null });
  serie[k.seria - 1] = { ciezar, powtorzenia };
  const lista = listaSerii(serie);
  if (JSON.stringify(lista) === JSON.stringify(serieWykonane(c))) return;
  // Po odpowiedzi serwera panel rysuje się od nowa (24.12.2026): bez licznika
  // przerw następna seria wchodzi od razu, zanim serwer policzy ciężar z tej
  // (pierwsza seria przy „dobierz”, inny ciężar niż w planie) — i zostawała
  // przy „dobierz” albo starym ciężarze. Dotąd ten czas dawała przerwa.
  wyslijSerie(c, lista).then(odswiezPanelPoZapisie);
}

function odswiezPanelPoZapisie() {
  if ($("#ekran-seria")?.classList.contains("ukryty")) return;
  const aktywny = document.activeElement;
  // Pod palcem niczego nie podmieniamy — klient może właśnie wpisywać.
  if (aktywny && $("#panel")?.contains(aktywny) && aktywny.tagName === "INPUT") return;
  rysujPanel();
}

/** Krok do przodu. Przerwa wchodzi po rundzie — i nigdy po ostatniej serii dnia. */
function dalej(k, kroki) {
  const zrobione = new Set(prowadzenie.zrobione);
  const poprawka = zrobione.has(k.klucz);
  zrobione.add(k.klucz);
  prowadzenie.zrobione = [...zrobione];
  const teraz = kroki.findIndex((x) => x.klucz === k.klucz);
  prowadzenie.krok = nastepnaNiezrobiona(kroki, zrobione, teraz);
  const koniecTreningu = prowadzenie.krok >= kroki.length;
  const zPrzerwa = licznikPrzerw() && !poprawka && !koniecTreningu && k.koniecRundy && k.przerwa > 0;
  prowadzenie.doKiedy = zPrzerwa ? Date.now() + k.przerwa * 1000 : null;
  prowadzenie.przerwa = zPrzerwa ? k.przerwa : 0;
  zapiszProwadzenie();
  // I w drugą stronę (24.12.2026): ostatnia seria ćwiczenia zrobiona w panelu,
  // a oceny nie było — na liście ćwiczenie odhacza się jako „OK”. Ocena przy
  // serii („za trudne / za łatwe”) zostaje, jak była.
  if (k.typ === "seria") {
    const c = dzienBiezacy()?.cwiczenia.find((x) => x.positionId === k.positionId);
    const wszystkie = kroki.filter((x) => x.typ === "seria" && x.positionId === k.positionId).every((x) => zrobione.has(x.klucz));
    if (c && !c.feedback && !c.maks && wszystkie) {
      wyslij("/odczucie", { positionId: c.positionId, tydzien: biezacy.tydzien, feedback: "OK" },
        () => { c.feedback = "OK"; }, { odswiez: false });
    }
  }
  rysujPanel();
}

function panelPrzerwy(nastepny, d) {
  const karta = el("div", "panel-karta przerwa");

  const pierscien = el("div", "pierscien");
  pierscien.id = "pierscien";
  const srodek = el("div", "pierscien-srodek");
  const licznik = el("div", "licznik", czasTekst(zostaloSekund()));
  licznik.id = "licznik";
  srodek.append(licznik, el("div", "etykieta", "PRZERWA"));
  pierscien.append(srodek);
  karta.append(pierscien);

  const opis = nastepny.typ === "topset"
    ? `TOP SET · ${nastepny.nazwa}`
    : (() => {
      const c = d.cwiczenia.find((x) => x.positionId === nastepny.positionId);
      return c ? `${c.lp} ${c.nazwa} · seria ${nastepny.seria} z ${nastepny.zSerii}` : "";
    })();
  karta.append(el("p", "dalej", `Dalej: ${opis}`));

  const akcje = el("div", "akcje-przerwy");
  const pomin = el("button", "glowny", "Pomiń przerwę");
  pomin.onclick = () => zakonczPrzerwe(false);
  const dodaj = el("button", "poboczny", `+${DOLOZ_SEKUND} s`);
  dodaj.onclick = () => {
    prowadzenie.doKiedy += DOLOZ_SEKUND * 1000;
    prowadzenie.przerwa += DOLOZ_SEKUND;
    zapiszProwadzenie();
    odswiezOdliczanie();
  };
  akcje.append(pomin, dodaj);
  karta.append(akcje);
  return karta;
}

/**
 * Odliczanie liczone ze **znacznika końca**, nie z odejmowania sekundy co tyknięcie.
 *
 * Telefon na siłowni leży zablokowany w kieszeni, a przeglądarka w tle zwalnia
 * albo zatrzymuje `setInterval`. Licznik odejmujący po jednym pokazałby po
 * powrocie czas, który nie minął — i odesłał klienta do sztangi za wcześnie
 * albo kazał mu czekać w nieskończoność. Ze znacznika wychodzi zawsze prawda,
 * choćby aplikacja nie tykała ani razu.
 */
const zostaloSekund = () =>
  prowadzenie?.doKiedy ? (prowadzenie.doKiedy - Date.now()) / 1000 : 0;

function uruchomOdliczanie() {
  if (tykanie) return;
  tykanie = setInterval(odswiezOdliczanie, 500);
}

function zatrzymajOdliczanie() {
  if (tykanie) { clearInterval(tykanie); tykanie = null; }
}

function odswiezOdliczanie() {
  if (!prowadzenie?.doKiedy) { zatrzymajOdliczanie(); return; }
  const zostalo = zostaloSekund();
  if (zostalo <= 0) { zakonczPrzerwe(true); return; }
  const licznik = $("#licznik");
  if (!licznik) { zatrzymajOdliczanie(); return; }   // panel zniknął spod licznika
  licznik.textContent = czasTekst(zostalo);
  const przeszlo = 100 * (1 - zostalo / Math.max(1, prowadzenie.przerwa));
  $("#pierscien")?.style.setProperty("--wypelnienie", `${Math.min(100, przeszlo)}%`);
}

/** `samo` = przerwa doszła do zera. Wtedy telefon ma dać znać — leży w kieszeni. */
function zakonczPrzerwe(samo) {
  zatrzymajOdliczanie();
  prowadzenie.doKiedy = null;
  prowadzenie.przerwa = 0;
  zapiszProwadzenie();
  // Wibracja działa na Androidzie; iPhone ją ignoruje i nic się nie dzieje.
  // Lepsze to niż nic — dźwięku nie odtworzymy, bo przeglądarka wymaga
  // dotknięcia ekranu tuż przed, a klient trzyma wtedy sztangę.
  if (samo) { try { navigator.vibrate?.([200, 100, 200]); } catch { /* brak wsparcia */ } }
  rysujPanel();
}

function panelKonca(d) {
  const karta = el("div", "panel-karta koniec-panel");
  karta.append(el("div", "duzy-znak", "✓"));
  karta.append(el("h2", "", "Wszystkie serie za Tobą"));

  const wpisane = d.cwiczenia.flatMap(serieWykonane).filter((s) => !pustaSeria(s)).length;
  const bezOceny = d.cwiczenia.filter((c) => !c.feedback && !c.maks).length;
  karta.append(el("p", "drobne",
    `Zapisanych serii: ${wpisane}.`
    + (bezOceny > 0 ? ` Ćwiczenia bez oceny (${bezOceny}) zapiszą się jako „OK".` : "")));

  const zakoncz = el("button", "glowny szeroki", d.ukonczony ? "Trening zakończony ✓" : "Zakończ trening");
  zakoncz.disabled = d.ukonczony;
  zakoncz.onclick = () => zakonczTrening();
  karta.append(zakoncz);

  const cofnijSie = el("button", "link", "← wróć do ostatniej serii");
  cofnijSie.onclick = () => {
    prowadzenie.krok = Math.max(0, prowadzenie.krok - 1);
    zapiszProwadzenie();
    rysujPanel();
  };
  const pod = el("div", "pod-panelem");
  pod.append(cofnijSie);
  karta.append(pod);
  return karta;
}

/**
 * Domknięcie dnia — tak samo z listy, jak z prowadzenia.
 *
 * Niezatwierdzone propozycje (24.12.2026). Trener: „klienci zgłaszali, że
 * czasami nie zapisują im się treningi, mimo że wpisali wszystkie dane
 * i kliknęli Zakończ trening”. Na liście po pierwszej serii kolejne wiersze
 * wypełniają się blado — jako propozycja, zapisywana dopiero po ✓. Wyglądały
 * jak wpisane, więc klient kończył trening z jedną zapisaną serią, a reszta
 * przepadała. Teraz „Zakończ trening” pyta i zapisuje je jednym dotknięciem.
 */
async function zakonczTrening() {
  const d = dzienBiezacy();
  if (!d || d.ukonczony) return;
  const naLiscie = !$("#ekran-trening")?.classList.contains("ukryty");
  const zPropozycjami = naLiscie
    ? [...document.querySelectorAll("#cwiczenia .wykonanie-pola:not(.ukryty)")]
      .filter((p) => p.querySelector(".wiersz-serii.proponowana"))
    : [];
  if (zPropozycjami.length > 0) {
    const serii = zPropozycjami.reduce((a, p) => a + p.querySelectorAll(".wiersz-serii.proponowana").length, 0);
    const tak = await okienko({
      tytul: "Zapisać pozostałe serie?",
      akapity: [
        `Blade liczby to propozycje kolejnych serii (${serii}) — zapisują się dopiero po ✓.`,
        "Zapisać je tak, jak stoją, i zakończyć trening?",
      ],
      tak: "Zapisz i zakończ",
      nie: "Wróć i popraw",
    });
    if (!tak) return;
    for (const p of zPropozycjami) p.querySelector(".wszystkie-tak-samo")?.click();
  }
  wyslij("/dzien", { dzien: d.dzien, tydzien: biezacy.tydzien }, () => {
    d.ukonczony = true;
    for (const c of d.cwiczenia) c.feedback ??= "OK";
  }).then((wyslane) => {
    if (wyslane && zapis.stan().niezapisane.length === 0) potwierdz("✓ Trening zapisany u trenera");
  });
  zatrzymajOdliczanie();
  wroc();
}

function rysujPomiary() {
  const kontener = $("#pomiary");
  kontener.replaceChildren();

  if (widok.doZmierzenia.some((p) => !p.bezSerii && !p.dwuboj)) {
    kontener.append(el("p", "wskazowka-pomiarow",
      `Jedna seria do odmowy, przy dobrej technice. Najwyżej ${MAKS_POWTORZEN} `
      + "powtórzeń — jeśli wychodzi więcej, dołóż kilogramów i spróbuj ponownie. "
      + "Seria liczy się dopiero po „Zapisz”."));
  }

  for (const p of widok.doZmierzenia) kontener.append(kartaPomiaru(p));
}

/**
 * 1RM z ciężaru i powtórzeń — podgląd przed zapisem, z tabeli silnika, którą
 * przysyła serwer (`procent1RM`). `null`, gdy nie ma z czego (stary widok
 * w pamięci telefonu albo powtórzenia poza tabelą). Zapisane 1RM liczy serwer.
 */
function podglad1RM(ciezar, powtorzenia) {
  const procent = widok?.procent1RM?.[powtorzenia];
  if (!(ciezar > 0) || !(procent > 0)) return null;
  const x = ciezar / (procent / 100);
  return Math.round((x + Number.EPSILON * x) * 10) / 10;
}

/**
 * Skąd jest 1RM, które plan liczy teraz — w osobnej linijce nad polami.
 *
 * Trener 02.10.2026: 1RM policzone z serii na treningu stało w kolumnie obok
 * pustych pól serii maksymalnej, jakby z nich wyszło. Teraz liczba obok pól
 * to wyłącznie podgląd tego, co jest w polach.
 */
function zrodlo1RM(p) {
  const blok = el("div", "obecne-1rm");
  if (!p.oneRM) {
    blok.append(el("div", "wartosc-1rm", "Jeszcze bez 1RM"));
    blok.append(el("p", "powod",
      "Wpisz serię maksymalną albo zrób serię na treningu — policzę 1RM z niej."));
    return blok;
  }
  const wiersz = el("div", "wartosc-1rm");
  wiersz.append("Twoje 1RM teraz: ", el("strong", "", `${liczba(p.oneRM)} kg`));
  blok.append(wiersz);
  if (p.kalibracja) {
    blok.append(el("p", "powod",
      `Policzone z Twojej serii na treningu: ${liczba(p.kalibracja.ciezar)} kg × `
      + `${p.kalibracja.powtorzenia} przy RPE ${liczba(p.kalibracja.rpe)}.`));
  } else if (p.ciezar && p.powtorzenia) {
    const z = p.zastapionaKalibracja;
    blok.append(el("p", "powod",
      `Z serii maksymalnej: ${liczba(p.ciezar)} kg × ${p.powtorzenia}.`
      + (z?.oneRM ? ` Zastąpiła 1RM z treningu (${liczba(z.oneRM)} kg) — `
        + "po usunięciu serii wróci." : "")));
  } else {
    blok.append(el("p", "powod", "Ustawione przez trenera."));
  }
  return blok;
}

function kartaPomiaru(p) {
  const karta = el("div", "pomiar");
  karta.dataset.cwiczenie = p.cwiczenieId;
  const nazwa = el("div", "nazwa", p.nazwa);
  const film = przyciskFilmu(p.film, p.karta, " ▶");
  if (film) nazwa.append(film);
  karta.append(nazwa);

  /*
   * Ćwiczenia, przy których nie ma czego mierzyć — masa ciała, czas,
   * dystans, ciężar ustawiany wprost przez trenera.
   *
   * Zostają na liście, ale bez pól. Wcześniej pola były wszędzie: klient
   * wpisywał „10 kg × 15" przy ćwiczeniu na masie ciała, a w planie widział
   * „masa ciała" i miał prawo sądzić, że aplikacja zgubiła jego liczby.
   * Jedno zdanie zamiast dwóch pól kosztuje mniej niż kwadrans zastanawiania
   * się, co się zepsuło.
   */
  if (p.bezSerii) {
    karta.classList.add("bez-serii");
    karta.append(el("p", "powod", p.bezSerii));
    return karta;
  }

  // Dwubój (16.10.2026): nie seria do odmowy, tylko najcięższe czyste powtórzenie.
  if (p.dwuboj) karta.append(el("p", "powod proba-pomiaru", TEST_1RM_DWUBOJU));
  karta.append(zrodlo1RM(p));

  const naglowki = el("div", "etykiety");
  naglowki.append(el("span", "", "ciężar"), el("span", "", "powt."), el("span", "", "1RM z serii"));
  karta.append(naglowki);

  const pola = el("div", "pola");
  const wCiezar = el("input");
  const wPowt = el("input");
  for (const [input, wartosc, tytul] of [
    // Dwubój: test to jedno powtórzenie — pole stoi od razu z jedynką.
    [wCiezar, p.ciezar, "kg"], [wPowt, p.powtorzenia ?? (p.dwuboj ? 1 : null), "powt."],
  ]) {
    input.type = "number";
    input.inputMode = "decimal";
    input.min = "0";
    input.placeholder = tytul;
    input.value = wartosc ?? "";
  }
  // Tabela RPE kończy się na piętnastu powtórzeniach — powyżej nie ma
  // z czego policzyć ciężaru. Lepiej powiedzieć to przy polu niż odmówić
  // po wysłaniu.
  wPowt.max = String(MAKS_POWTORZEN);
  wPowt.title = `Najwyżej ${MAKS_POWTORZEN} powtórzeń — przy większej liczbie `
    + "dołóż kilogramów.";
  const rm = el("span", "rm", "—");
  pola.append(wCiezar, wPowt, rm);
  karta.append(pola);

  /*
   * Zapis dopiero przyciskiem (trener 02.10.2026: „wpisanie serii maksymalnej
   * zmienia ten RM bezpowrotnie — jak coś wpiszę testowo i usunę, to się
   * zapisuje”). Wcześniej seria szła na serwer przy wyjściu z pola i od razu
   * przestawiała ciężary w całym planie. Teraz pola tylko liczą podgląd obok,
   * a plan zmienia się po „Zapisz”.
   */
  const akcje = el("div", "akcje-pomiaru");
  const zapiszPrzycisk = el("button", "zapisz-pomiar", "Zapisz serię");
  const notka = el("p", "notka-pomiaru");
  akcje.append(zapiszPrzycisk);
  const maSerie = Boolean(p.ciezar && p.powtorzenia && !p.kalibracja);
  if (maSerie) {
    const usun = el("button", "link usun-pomiar", p.zastapionaKalibracja?.oneRM
      ? `Usuń serię — wróci 1RM z treningu (${liczba(p.zastapionaKalibracja.oneRM)} kg)`
      : "Usuń serię");
    usun.onclick = () => {
      // Bez kalibracji pod spodem usunięcie zostawia ćwiczenie bez 1RM —
      // a plan bez ciężarów. To nie może się stać jednym przypadkowym dotknięciem.
      if (!p.zastapionaKalibracja && !confirm(
        "Usunąć serię maksymalną? Ćwiczenie zostanie bez 1RM, dopóki nie wpiszesz "
        + "nowej serii albo nie zrobisz serii na treningu.")) return;
      wyslijPomiar(p, karta, 0, 0);
    };
    akcje.append(usun);
  }
  karta.append(akcje, notka);

  const odswiez = () => {
    const ciezar = Number(wCiezar.value) || 0;
    const powtorzenia = Number(wPowt.value) || 0;
    const pelna = ciezar > 0 && powtorzenia > 0;
    const bezZmian = ciezar === (maSerie ? p.ciezar : 0) && powtorzenia === (maSerie ? p.powtorzenia : 0);
    const wynik = pelna ? podglad1RM(ciezar, powtorzenia) : null;
    rm.textContent = wynik ? `${liczba(wynik)} kg` : "—";
    rm.classList.toggle("niezapisane", pelna && !bezZmian);
    zapiszPrzycisk.classList.toggle("ukryty", !pelna || bezZmian || powtorzenia > MAKS_POWTORZEN);
    notka.textContent = !pelna || bezZmian ? ""
      : powtorzenia > MAKS_POWTORZEN ? `Najwyżej ${MAKS_POWTORZEN} powtórzeń — dołóż kilogramów.`
        : p.kalibracja ? "Niezapisane. „Zapisz” zastąpi 1RM z treningu — usunięcie serii je przywróci."
          : "Niezapisane — plan zmieni się po „Zapisz”.";
  };
  wCiezar.oninput = odswiez;
  wPowt.oninput = odswiez;
  zapiszPrzycisk.onclick = () =>
    wyslijPomiar(p, karta, Number(wCiezar.value) || 0, Number(wPowt.value) || 0);
  wPowt.onkeydown = (e) => {
    if (e.key === "Enter" && !zapiszPrzycisk.classList.contains("ukryty")) zapiszPrzycisk.click();
  };
  odswiez();
  return karta;
}

/**
 * Zapis albo usunięcie (0 × 0) serii maksymalnej. Kartę rysuje od nowa —
 * zapis idzie przyciskiem, więc nikt nie pisze w tym momencie w polu.
 */
async function wyslijPomiar(p, karta, ciezar, powtorzenia) {
  await wyslij("/serie", { cwiczenieId: p.cwiczenieId, ciezar, powtorzenia }, () => {
    // Bez zasięgu karta ma od razu pokazać to, co pokaże serwer. Zmiana idzie
    // do widoku, który jest teraz w pamięci — karta mogła powstać z poprzedniego.
    p = widok?.doZmierzenia.find((x) => x.cwiczenieId === p.cwiczenieId) ?? p;
    if (ciezar > 0) {
      if (p.kalibracja) {
        p.zastapionaKalibracja = { oneRM: p.oneRM, ...p.kalibracja };
        p.kalibracja = null;
      }
      p.ciezar = ciezar;
      p.powtorzenia = powtorzenia;
      p.oneRM = podglad1RM(ciezar, powtorzenia) ?? p.oneRM;
    } else {
      const z = p.zastapionaKalibracja;
      p.ciezar = null;
      p.powtorzenia = null;
      p.oneRM = z?.oneRM ?? null;
      p.kalibracja = z ? { ciezar: z.ciezar, powtorzenia: z.powtorzenia, rpe: z.rpe } : null;
      p.zastapionaKalibracja = null;
    }
  }, { odswiez: false });
  const swiezy = widok?.doZmierzenia.find((x) => x.cwiczenieId === p.cwiczenieId) ?? p;
  if (karta.isConnected) karta.replaceWith(kartaPomiaru(swiezy));
  rysuj({ pomiary: false });   // baner „uzupełnij 1RM" i ciężary w planie
}

/**
 * Podpowiedź o dodaniu do ekranu głównego.
 *
 * Aplikacja ma ikonę, otwiera się na pełnym ekranie i działa bez zasięgu —
 * ale **nikt tego sam nie odkrywa**. Bez jednego zdania klient do końca cyklu
 * będzie otwierał link z SMS-a, czyli używał zakładki zamiast aplikacji.
 *
 * Trener, 17.10.2026: „wchodząc teraz w link do planu nie ma informacji
 * o możliwości dodania skrótu do ekranu startowego, tak jak było wcześniej —
 * dodaj z powrotem z możliwością chowania go”. Do tego dnia podpowiedź
 * czekała na pierwszy domknięty trening i znikała na zawsze po „Nie teraz” —
 * po resecie planu albo u kogoś, kto raz ją odłożył, nie było jej wcale.
 * Teraz:
 *   1. od pierwszego wejścia w link — rozwinięta;
 *   2. „Schowaj” albo dotknięcie nagłówka zwija ją do jednej linijki
 *      i tak zostaje (pamięć telefonu); dotknięcie linijki rozwija ją z powrotem;
 *   3. nigdy, gdy aplikacja jest już dodana (otwarta z ikony);
 *   4. „✕” w nagłówku usuwa ją na dobre (trener, 17.10.2026: „poza opcją
 *      chowania dodajmy też x, którym się ją usuwa”);
 *   5. ta sama treść jest na stałe w „Więcej” — „Dodaj do ekranu głównego”
 *      (19.10.2026; wcześniej, od 18.10, pozycja tam tylko przywracała
 *      usuniętą podpowiedź). „✕” stoi tuż przy strzałce zwijania — trafienie
 *      w niego przypadkiem nie zabiera już tej informacji.
 * Dawne „Nie teraz” (ten sam klucz w pamięci) liczy się jak zwinięcie.
 *
 * Android daje na to zdarzenie i przycisk. iOS nie daje nic — tam zostaje
 * napisanie wprost, w co dotknąć, bo inaczej podpowiedź jest bezużyteczna.
 */
let zdarzenieInstalacji = null;

addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  zdarzenieInstalacji = e;
  if (widok) rysujInstalacje();   // przycisk „Dodaj” pojawia się, gdy Android pozwoli
});
// Dodana z przycisku albo z menu przeglądarki — podpowiedź znika od razu.
addEventListener("appinstalled", () => $("#baner-instalacji").classList.add("ukryty"));

const jestDodana = () =>
  matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

/**
 * Stan karty na górze (zwinięta / usunięta) zapisany razem z resetem planu
 * (20.10.2026, trener: „jeżeli ktoś pozamyka te karty z instrukcjami na górze
 * X-em, to po resecie planu z konsoli trenera one wracają”). Zapis to
 * „usunieta|<resetOd>”: po „↺ Resetuj plan” serwer podaje nowe `resetOd`,
 * zapis przestaje pasować i karta wraca rozwinięta — jak „Skąd wziąć ciężary”,
 * która ma reset w kluczu (`kluczZwiniecia`). Zapis sprzed tej zmiany (bez
 * „|”) dostaje przy pierwszym odczycie znacznik bieżącego resetu — nie wraca
 * bez powodu, a po następnym resecie już tak.
 */
const pamiecKart = new Map();   // gdy telefon nie da nic zapisać — do zamknięcia aplikacji
const znacznikResetu = () => widok?.resetOd ?? "";
function stanKarty(klucz) {
  let zapis = pamiecKart.get(klucz);
  if (zapis === undefined) {
    try { zapis = localStorage.getItem(klucz); } catch { zapis = null; }
    pamiecKart.set(klucz, zapis);
  }
  if (!zapis) return null;
  const kreska = zapis.indexOf("|");
  if (kreska < 0) {
    ustawStanKarty(klucz, zapis);
    return zapis;
  }
  return zapis.slice(kreska + 1) === znacznikResetu() ? zapis.slice(0, kreska) : null;
}
function ustawStanKarty(klucz, stan) {
  const zapis = stan ? `${stan}|${znacznikResetu()}` : null;
  pamiecKart.set(klucz, zapis);
  try {
    if (zapis) localStorage.setItem(klucz, zapis);
    else localStorage.removeItem(klucz);
  } catch { /* pełna pamięć — stan trwa do zamknięcia aplikacji */ }
}

/** Stan podpowiedzi: brak — rozwinięta, „zwinieta” (i dawne „nie”), „usunieta”. */
const instalacjaZwinieta = () => Boolean(stanKarty(KLUCZ_INSTALACJI));
const instalacjaUsunieta = () => stanKarty(KLUCZ_INSTALACJI) === "usunieta";

/** `przelacz` — czy ustawić `open` samemu; przy dotknięciu nagłówka robi to przeglądarka. */
function zwinInstalacje(zwin, przelacz = true) {
  ustawStanKarty(KLUCZ_INSTALACJI, zwin ? "zwinieta" : null);
  if (przelacz) $("#baner-instalacji").open = !zwin;
}

/** iPhone: udostępnianie na dole; iPad (także podający się za Maca): u góry. */
function tekstInstalacji() {
  const ua = navigator.userAgent;
  const iPad = /ipad/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const iPhone = /iphone|ipod/i.test(ua);
  if (zdarzenieInstalacji) {
    return "Dodaj tę stronę do ekranu głównego — otworzy się jak aplikacja, "
      + "na pełnym ekranie i bez szukania linku.";
  }
  if (iPhone || iPad) {
    return `Dotknij ikony udostępniania ${iPad ? "u góry" : "na dole"} (kwadrat ze strzałką), `
      + "potem „Do ekranu początkowego”. Trening otworzy się jak aplikacja, bez szukania linku.";
  }
  return "W menu przeglądarki (⋮) wybierz „Dodaj do ekranu głównego”. Trening "
    + "otworzy się jak aplikacja, bez szukania linku.";
}

function usunInstalacje() {
  ustawStanKarty(KLUCZ_INSTALACJI, "usunieta");
  rysujInstalacje();
}

function rysujInstalacje() {
  const baner = $("#baner-instalacji");
  // Karta w „Więcej” — zawsze, także gdy trening jest już otwierany z ikony.
  $("#info-instalacja-tresc").textContent = jestDodana()
    ? "Trening jest już na ekranie głównym — otwierasz go z ikony, jak aplikację."
    : tekstInstalacji();
  $("#info-zainstaluj").classList.toggle("ukryty", jestDodana() || !zdarzenieInstalacji);
  if (jestDodana() || instalacjaUsunieta()) {
    baner.classList.add("ukryty");
    return;
  }
  $("#instalacja-tresc").textContent = tekstInstalacji();
  $("#zainstaluj").classList.toggle("ukryty", !zdarzenieInstalacji);
  baner.open = !instalacjaZwinieta();
  baner.classList.remove("ukryty");
}

// Klik, a nie „toggle” — jak przy banerze ciężarów: w chwili kliknięcia
// `open` ma jeszcze stan sprzed przełączenia.
$("#baner-instalacji > summary").addEventListener("click", () => {
  zwinInstalacje($("#baner-instalacji").open, false);
});
$("#instalacja-nie").onclick = () => zwinInstalacje(true);
// Instrukcja z adresem powrotu (18.10.2026, trener: „po wejściu w »jak
// korzystać z aplikacji« ze skrótu dodanego do ekranu telefonu nie ma
// strzałki powrotnej”). Otwierana w nowej karcie lądowała z ikony w oknie
// bez historii i bez paska przeglądarki — nie było jak wrócić do planu.
const ADRES_INSTRUKCJI = `/instrukcja?wroc=${encodeURIComponent(`/k/${TOKEN}`)}`;
$("#pokaz-instrukcje").href = ADRES_INSTRUKCJI;
$("#instrukcja-otworz").href = ADRES_INSTRUKCJI;
// „✕” siedzi w nagłówku — bez `preventDefault` dotknięcie zwijałoby baner.
$("#instalacja-usun").addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  usunInstalacje();
});
async function zainstaluj() {
  if (!zdarzenieInstalacji) return;
  zdarzenieInstalacji.prompt();
  const { outcome } = await zdarzenieInstalacji.userChoice;
  zdarzenieInstalacji = null;
  if (outcome === "accepted") $("#baner-instalacji").classList.add("ukryty");
  rysujInstalacje();
}
$("#zainstaluj").onclick = zainstaluj;
$("#info-zainstaluj").onclick = zainstaluj;

/**
 * Instrukcja na górze strony głównej (18.10.2026). Trener: „klient napisał,
 * że na instrukcję i filmik natrafił dopiero po przeklikaniu samodzielnie
 * wszystkiego w planie, więc chyba musimy dać go gdzieś na górze, ale
 * z możliwością minimalizowania / usunięcia tej informacji”. Dotąd był tylko
 * link na samym dole, w „Więcej”.
 *   1. od pierwszego wejścia rozwinięta, zaraz pod „Następnym treningiem”;
 *   2. „Schowaj”, dotknięcie nagłówka albo obejrzenie instrukcji zwija ją
 *      do jednej linijki i tak zostaje (pamięć telefonu);
 *   3. „✕” usuwa ją — instrukcja zostaje w „Więcej”;
 *   4. po „↺ Resetuj plan” w konsoli wraca rozwinięta (`stanKarty`).
 * Układ i zachowanie jak przy podpowiedzi o ekranie głównym.
 */
const KLUCZ_INSTRUKCJI = `instrukcja-${TOKEN}`;
/** Brak — rozwinięta, „zwinieta”, „usunieta”. */
const ustawInstrukcje = (stan) => ustawStanKarty(KLUCZ_INSTRUKCJI, stan);

function rysujInstrukcje() {
  const baner = $("#baner-instrukcji");
  const stan = stanKarty(KLUCZ_INSTRUKCJI);
  baner.classList.toggle("ukryty", stan === "usunieta");
  baner.open = !stan;
}

// Klik, a nie „toggle” — w chwili kliknięcia `open` ma jeszcze stan sprzed przełączenia.
$("#baner-instrukcji > summary").addEventListener("click", () => {
  ustawInstrukcje($("#baner-instrukcji").open ? "zwinieta" : null);
});
$("#instrukcja-schowaj").onclick = () => {
  ustawInstrukcje("zwinieta");
  rysujInstrukcje();
};
// Obejrzana — po powrocie do planu zostaje sama linijka.
$("#instrukcja-otworz").addEventListener("click", () => ustawInstrukcje("zwinieta"));
// „✕” siedzi w nagłówku — bez `preventDefault` dotknięcie zwijałoby baner.
$("#instrukcja-usun").addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  ustawInstrukcje("usunieta");
  rysujInstrukcje();
});

// ── obsługa przycisków ─────────────────────────────────────────────
$("#wroc-z-treningu").onclick = wroc;
$("#wroc-z-pomiarow").onclick = wroc;
$("#wroc-z-modulow").onclick = wroc;
$("#wroc-z-postepu").onclick = wroc;
$("#do-pomiarow").onclick = () => otworz("#ekran-pomiary");
// Zwinięcie banera „Skąd wziąć ciężary”. Klik, a nie zdarzenie „toggle” —
// z tego samego powodu co przy tygodniach: „toggle” strzela też wtedy, gdy
// `rysuj` ustawia `open`, i zapisałby stan domyślny jako wybór klienta.
// W chwili kliknięcia `open` ma jeszcze stan sprzed przełączenia.
$("#pomiary-baner > summary").addEventListener("click", () => {
  const zwija = $("#pomiary-baner").open;
  pomiaryZwinieteW = zwija ? kluczZwiniecia() : null;
  try {
    if (zwija) localStorage.setItem(KLUCZ_ZWINIECIA_POMIAROW, pomiaryZwinieteW);
    else localStorage.removeItem(KLUCZ_ZWINIECIA_POMIAROW);
  } catch { /* pełna pamięć — zwinięcie trwa do zamknięcia aplikacji */ }
});
// „Jak trenować” — zwinięte raz zostaje zwinięte (też po kolejnych dniach).
$("#jak-trenowac > summary").addEventListener("click", () => {
  jakTrenowacZwiniete = $("#jak-trenowac").open;
  try {
    if (jakTrenowacZwiniete) localStorage.setItem(KLUCZ_ZWINIECIA_JAK, "1");
    else localStorage.removeItem(KLUCZ_ZWINIECIA_JAK);
  } catch { /* pełna pamięć — zwinięcie trwa do zamknięcia aplikacji */ }
});
// „✕” w nagłówku — bez `preventDefault` dotknięcie zwijałoby kartę.
$("#pomiary-usun").addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  pomiaryUsunieteW = kluczZwiniecia();
  try { localStorage.setItem(KLUCZ_USUNIECIA_POMIAROW, pomiaryUsunieteW); } catch { /* do zamknięcia */ }
  $("#pomiary-baner").classList.add("ukryty");
});
// Prosto w prowadzenie — tam każda seria ma własny panel z objaśnieniem, jak
// dobrać ciężar, a tego właśnie potrzebuje ktoś, kto zaczyna bez 1RM.
function zacznijOdRazu() {
  const cel = widok.zakonczony ? null : pierwszyNiezrobiony();
  if (!cel) return;
  biezacy = cel;
  otworz("#ekran-seria");
}
$("#od-razu").onclick = zacznijOdRazu;

/**
 * Klient sam kończy cykl (23.11.2026). Trener: „klient może sam zakończyć
 * cykl bez wypełnionych wszystkich treningów, ale przy kończeniu musi
 * wyskakiwać pytanie o potwierdzenie, żeby ktoś nie zrobił tego przypadkiem”.
 * Domyślny przycisk okienka to „Nie, wracam do planu”.
 */
$("#zakoncz-cykl").onclick = async () => {
  const dni = widok.tygodnie.flatMap((t) => t.dni);
  const zrobione = dni.filter((d) => d.ukonczony).length;
  const zostalo = dni.length - zrobione;
  const tak = await okienko({
    tytul: "Zakończyć cykl?",
    akapity: [
      `Za Tobą ${zrobione} z ${dni.length} treningów. Pozostałe (${zostalo}) zostaną oznaczone jako pominięte.`,
      "Trener zobaczy, że zakończyłeś cykl, i przygotuje kolejny plan. Twoje wpisy zostają.",
      "Tego nie cofniesz sam — tylko trener może przywrócić cykl.",
    ],
    tak: "Tak, zakończ cykl",
    nie: "Nie, wracam do planu",
  });
  if (!tak) return;
  wyslij("/koniec", {}, () => {
    widok.zakonczony = true;
    widok.zakonczonyPrzez = "klient";
  });
};
// Te same dwie drogi na stałe w „Więcej” (19.10.2026).
$("#info-od-razu").onclick = zacznijOdRazu;
$("#info-do-pomiarow").onclick = () => otworz("#ekran-pomiary");
$("#pokaz-pomiary").onclick = () => otworz("#ekran-pomiary");
$("#pokaz-moduly").onclick = () => otworz("#ekran-moduly");
$("#pokaz-postep").onclick = () => otworz("#ekran-postep");
$("#wroc-z-serii").onclick = () => otworz("#ekran-trening");
$("#prowadz").onclick = () => otworz("#ekran-seria");

// Powrót do aplikacji po zablokowanym ekranie. Bez tego licznik przerwy
// dochodził do zera w tle, a klient po odblokowaniu telefonu widział przez
// chwilę czas sprzed blokady — czyli dokładnie to, czemu znacznik końca
// zamiast odejmowania miał zapobiec.
addEventListener("visibilitychange", () => {
  if (!document.hidden && prowadzenie?.doKiedy) odswiezOdliczanie();
});

$("#zakoncz").onclick = () => zakonczTrening();

/** Cały ekran zastąpiony jednym komunikatem — bez planu nie ma czego rysować. */
function komunikat(tytul, tresc) {
  document.body.replaceChildren();
  const blok = el("div", "komunikat-pelny");
  blok.append(el("h1", "", tytul), el("p", "", tresc));
  document.body.append(blok);
}

// ── start ──────────────────────────────────────────────────────────
(async () => {
  // Najpierw to, co mamy lokalnie — żeby aplikacja otworzyła się bez sieci.
  // Uszkodzony zapis nie może jej zatrzymać: plan przyjdzie z serwera.
  let zapamietany = null;
  try { zapamietany = JSON.parse(czytaj(KLUCZ_WIDOKU) || "null"); } catch { /* pobierzemy */ }
  if (zapamietany) {
    // Z tym, co jeszcze czeka w kolejce — pamięć widoku mogła się nie zapisać.
    widok = nalozCzekajace(zapamietany, zapis.zadania());
    await ustawJezyk(widok.jezyk);
    rysuj();
  }
  pokazStanZapisu();

  try {
    const { ok, swiezy } = await pobierzPlan();
    if (ok) {
      // Link działa, ale trener nie wysłał jeszcze planu — między cyklami
      // albo po cofnięciu planu do szkicu. Klient planu nie widzi wcale
      // (trener, 01.11.2026: „po zmianie statusu z »wysłany« na »szkic«
      // klient ma tracić widok tego planu całkiem”). Dotąd zostawał na
      // ekranie zapamiętany plan z banerem „Trener przygotowuje nowy plan”.
      //
      // Najpierw jednak kolejka: oceny i serie z odbytego treningu muszą
      // dojść do trenera, zanim plan zniknie z telefonu. Bez sieci tu nie
      // dochodzimy (pobranie wyżej się nie uda) — klient ma wtedy plan
      // z pamięci, a kolejka czeka.
      if (swiezy.czekaNaPlan) {
        if (zapis.stan().czeka > 0) await synchronizuj(false);
        try { localStorage.removeItem(KLUCZ_WIDOKU); } catch { /* bez pamięci */ }
        await ustawJezyk(swiezy.jezyk);
        // Samo imię (02.12.2026, trener: „nawet jak klient wpisany jest imieniem
        // i nazwiskiem — Cześć Jakub, bez nazwiska”).
        komunikat(`Cześć ${String(swiezy.klient ?? "").trim().split(/\s+/)[0]}!`,
          "Trener przygotowuje Twój plan. Ten link zostaje ten sam — "
          + "otwórz go ponownie, gdy dostaniesz wiadomość.");
        zarejestrujWorkera();
        return;
      }
      await ustawJezyk(widok.jezyk);
      rysuj();
    } else if (!zapamietany) {
      // Awaria serwera to nie zły link — klient niepotrzebnie prosiłby o nowy.
      if (linkNieaktualny) komunikat("Link nieaktualny", "Poproś trenera o nowy.");
      else komunikat("Serwer chwilowo nie odpowiada", "Spróbuj ponownie za kilka minut.");
      return;
    }
  } catch {
    if (!zapamietany) {
      komunikat("Brak połączenia i nic zapisanego", "Otwórz raz z zasięgiem.");
      return;
    }
  }

  await synchronizuj();
  zarejestrujWorkera();
  otworzNagranieZAdresu();
  sprawdzPowiadomienia();
})();

function zarejestrujWorkera() {
  if ("serviceWorker" in navigator) {
    // Zakres jawnie z korzenia, bo klient otwiera `/k/<token>`, a plik workera
    // leży w `/klient/`. Domyślny zakres to katalog pliku — worker rejestrował
    // się poprawnie i nigdy nie przejmował strony, którą klient faktycznie
    // otwiera. Tryb offline był przez to ozdobą: bez zasięgu przeglądarka
    // pokazywała własny błąd, a zapisany lokalnie plan nie miał kto odczytać.
    // Szerszy zakres wymaga nagłówka `Service-Worker-Allowed` od serwera.
    navigator.serviceWorker.register("/klient/sw.js", { scope: "/" })
      .catch(() => { /* nieistotne — aplikacja działa, tylko bez trybu offline */ });
  }
}
