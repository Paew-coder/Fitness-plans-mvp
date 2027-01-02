/**
 * Analiza ruchu — ekran (07.10.2026).
 *
 * film (kamera albo plik) → MediaPipe klatka po klatce → 33 punkty na klatkę
 * → kąty i trajektorie → zatrzymana klatka z punktami → sugerowana pozycja.
 *
 * Logika bez DOM siedzi w osobnych modułach (szkielet, geometria, przebieg,
 * profile, sesja) i ma testy w `konsola/testy/analiza-ruchu.test.ts`.
 * Tu jest tylko ekran.
 */
import { analizujWideo, MODELE, przejdzFilm, przewin, utworzDetektor, WERSJA_MEDIAPIPE, wymiaryAnalizy } from "./detektor.js";
import { KAT, KATY, katyKlatki, pewny, punktyKlatki, stronaBlizejKamery, ujecieNagrania } from "./geometria.js";
import { miarySrodkaPowtorzen, pasmoZUstawien, WYNIKI } from "./miary-srodka.js";
import { chwilaKlatki, katySesji, klatkaDlaCzasu, klatkaWChwili, seria, trajektoria, zakresRuchu } from "./przebieg.js";
import { katStrony, opisDolu, PROFIL, PROFILE, przebiegProfilu, punktStrony } from "./profile.js";
import { zeSrodkiem } from "./cwiczenia/miary.js";
import { rysujTabeleMiar, usunSlownikMiar } from "./tabela-powtorzen.js";
import { kolorPunktu, KOLORY_TRAJEKTORII, punktPodPalcem, rysujKlatke } from "./rysowanie.js";
import {
  BladSesji, doCSV, doCSVMiar, doCSVPowtorzen, doJSON, klatekZSylwetka, klatkaZWyniku, nowaSesja, opisNarzedzia, opisSugestii, skutekSugestii,
  sugestieKlatki, ustawSugestie, usunSugestie, zJSON,
} from "./sesja.js";
import { GLOWNE_PUNKTY, lustro, nazwaPunktu, punktWidoczny, stronaPunktu, ukryteBezStrony } from "./szkielet.js";
import { DLUGOSC_GRYFU_M, MODELE_SRODKA, perspektywaZUstawien, poprawPerspektywe, srodekSesji, wzgledemStop } from "./srodek.js";
import {
  maSztange, nastepnyPunktKontrolny, PARAMETRY_SLEDZENIA, pewnySztangi, podsumowanieSledzenia, progSesji, punktDoZapisu,
  TRYBY_SLEDZENIA, utworzSledzenie, ZRODLA_PUNKTU,
} from "./sztanga.js";
import { wykresKatow } from "./wykres.js";
import { ustawDlaKlienta } from "./dla-klienta.js";
import { ustawBieg } from "./bieg-ekran.js";
import { ustawWskazowki } from "./wskazowki-ekran.js";
import { ustawZapisUKlienta } from "./zapis-u-klienta.js";
import { podsumowanieRuchu } from "./podsumowanie-ruchu.js";
import { warstwaRysowania } from "/rysownik.js";
import { oknoLupy } from "./okno-lupy.js";

/** Analiza biegu (05.12.2026) — ustawiana na końcu pliku, `bieg-ekran.js`. */
let biegEkran = null;
// Wskazówki do przysiadu, wersja testowa (26.12.2026) — `wskazowki-ekran.js`.
let wskazowkiEkran = null;
/** „Zapisz u klienta” (25.12.2026: także przysiad i inne ćwiczenia) — `zapis-u-klienta.js`. */
let zapisUKlienta = null;
/** Kreski na żywym filmie (12.12.2026) — `warstwaRysowania` z rysownik.js. */
let rysunki = null;
/** Okno powiększenia (13.12.2026) — `okno-lupy.js`. */
let lupaOkno = null;

const $ = (s) => document.querySelector(s);
const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};
const liczba = (n, miejsc = 0) => (n === null || n === undefined ? "—"
  : Number(n).toFixed(miejsc).replace(".", ",").replace(/^-0(,0+)?$/, "0$1"));
const sekundy = (ms) => `${liczba(ms / 1000, 2)} s`;

/* ── stan ekranu ────────────────────────────────────────────────── */

// Punkty schowane z obrazu (23.10.2026) — ustawienie trenera na tym urządzeniu,
// nie część analizy: zapis JSON ma zawsze wszystkie 33 punkty.
const KLUCZ_UKRYTYCH = "craftmyplan-ruch-ukryte-punkty";
function wczytajUkryte() {
  try {
    const lista = JSON.parse(localStorage.getItem(KLUCZ_UKRYTYCH) ?? "[]");
    return new Set(Array.isArray(lista) ? lista.filter((id) => GLOWNE_PUNKTY.includes(id)) : []);
  } catch {
    return new Set();
  }
}
function zapiszUkryte() {
  try { localStorage.setItem(KLUCZ_UKRYTYCH, JSON.stringify([...stan.ukryte])); } catch { /* bez pamięci — tylko do zamknięcia karty */ }
}

const stan = {
  sesja: null,
  katy: { "2d": null, "3d": null },
  uklad: "2d",
  strona: "auto",
  stronaAuto: "L",
  biezaca: 0,
  wybrany: null,
  wszystkie: false,
  ukryte: wczytajUkryte(),        // główne punkty schowane z obrazu
  pokazKaty: true,
  pokazTrajektorie: true,
  pokazSrodek: true,
  srodek: null,                   // środek ciężkości całego nagrania (srodekSesji) + droga
  ujecie: null,                   // „bok” / „przod” / „skos” — z całego nagrania
  wykresSrodka: null,
  trajektorie: new Map(),        // id punktu → kolor (stały, póki wybrany)
  trybSugestii: false,
  maWideo: false,
  wideoUrl: null,
  powtorzenia: [],
  uwagiPowtorzen: [],             // np. „nie liczę skłonu po sztangę” (cwiczenia/)
  miejsceTrenera: false,          // miejsce obciążenia wybrał trener — zmiana ćwiczenia go nie rusza
  trajektorieTrenera: false,      // tak samo z trajektoriami
  analiza: null,                  // { przerwij: bool } w trakcie
  wykres: null,
  odtwarzanie: null,              // zegar odtwarzania bez filmu
  pamiecTrajektorii: new Map(),   // id punktu → trajektoria (liczona raz na sesję)
  // Punkt sztangi (24.10.2026, badanie trenera: high bar / low bar).
  wersja: null,                   // wersja narzędzia z serwera, np. „0.2.0+a1b2c3d”
  zaznaczanie: null,              // przed analizą: { nazwa, x, y, tryb, blad } — koniec gryfu na klatce 1
  trybSztangi: false,             // „Popraw sztangę”: dotyk przesuwa punkt sztangi
  przeciaganieSztangi: false,
  lupa: null,                     // { x, y } w 0–1 — powiększenie przy przeciąganiu
  wszystkieKaty: false,           // pokaż też kąty do innego ujęcia (12.12.2026)
  sledzenie: null,                // { przerwij } — ponowne śledzenie w trakcie
  pokazWyniki: { cialo: true, sztanga: true, uklad: true },
  drogi: null,                    // drogi trzech wyników na obrazie (0–1)
  podsumowanie: [],               // powtórzenia z najgłębszym punktem (do miar i CSV)
};

const wideo = $("#wideo");
const plotno = $("#nakladka");
const ctx = plotno.getContext("2d");

const profil = () => PROFIL[stan.sesja?.cwiczenie ?? $("#cwiczenie").value] ?? PROFIL.ogolny;
/*
 * Bieg bez pasa śródstopia (12.12.2026). Trener: „w przypadku środka ciężkości
 * podczas biegania nie pokazujmy przedziału śródstopia — niech zostanie przy
 * przysiadzie; w biegu chcę widzieć tylko punkt i jego rzut na podłoże”.
 */
const bezPasma = () => profil().id === "bieg";
const strona = () => (stan.strona === "auto" ? stan.stronaAuto : stan.strona);
const wymiary = () => ({ szerokosc: stan.sesja.wideo.szerokosc, wysokosc: stan.sesja.wideo.wysokosc });

/** Trajektoria punktu z pamięci — przy odtwarzaniu nakładka rysuje się co klatkę. */
function trajektoriaPunktu(id) {
  if (!stan.pamiecTrajektorii.has(id)) stan.pamiecTrajektorii.set(id, trajektoria(stan.sesja, id));
  return stan.pamiecTrajektorii.get(id);
}

function katyUkladu() {
  if (!stan.katy[stan.uklad]) stan.katy[stan.uklad] = katySesji(stan.sesja, stan.uklad);
  return stan.katy[stan.uklad];
}

/* ── komunikaty ─────────────────────────────────────────────────── */

function komunikat(tekst, { informacja = false } = {}) {
  const k = $("#komunikat");
  k.textContent = tekst ?? "";
  k.classList.toggle("ukryty", !tekst);
  k.classList.toggle("informacja", informacja);
}

/* ── wybór źródła ───────────────────────────────────────────────── */

for (const p of PROFILE) $("#cwiczenie").append(new Option(p.nazwa, p.id));
for (const m of MODELE) $("#model").append(new Option(m.nazwa, m.id, m.id === "full", m.id === "full"));
const pokazUjecie = () => {
  const p = PROFIL[$("#cwiczenie").value];
  $("#wskazowka-ujecia").textContent = `Ujęcie: ${p.ujecie}`;
  // Kod osoby i warunek (high bar / low bar) to badanie przysiadu — nowe ćwiczenia ich nie mają.
  document.body.classList.toggle("bez-badania", !!p.tabela);
  $("#opis-ze-sztanga").textContent = p.tabela ? "Ćwiczenie ze sztangą — przed analizą zaznaczę koniec gryfu"
    : "Przysiad ze sztangą — przed analizą zaznaczę koniec gryfu";
};
/** Miejsce obciążenia bez wyboru trenera: na barkach, a gdy ćwiczenie trzyma ciężar w rękach — w dłoniach. */
const domyslneMiejsce = () => PROFIL[$("#cwiczenie").value].miejsceObciazenia ?? "barki";
function wpiszDomyslneMiejsce() {
  $("#miejsce-obciazenia").value = domyslneMiejsce();
  stan.miejsceTrenera = false;
}
/** Trajektorie, z którymi zaczyna ćwiczenie — do pierwszego wyboru trenera. */
function domyslneTrajektorie() {
  stan.trajektorie = new Map();
  stan.trajektorieTrenera = false;
  for (const rdzen of profil().trajektorie) dodajTrajektorie(punktStrony(rdzen, strona()));
}
/*
 * W trakcie liczenia ćwiczenia zmienić nie można: wynik dostaje to, które było
 * wybrane na początku, a zmiana trafiałaby do wyników poprzedniego filmu.
 */
function ustawAnalize(analiza) {
  stan.analiza = analiza;
  $("#cwiczenie").disabled = !!analiza;
  $("#cwiczenie").title = analiza ? "Ćwiczenie zmienisz po zakończeniu analizy — wyniki przeliczą się od razu" : "";
}
$("#cwiczenie").addEventListener("change", () => {
  pokazUjecie();
  if (!stan.miejsceTrenera && $("#miejsce-obciazenia").value !== "sztanga") wpiszDomyslneMiejsce();
  if (stan.sesja) {
    stan.sesja.cwiczenie = $("#cwiczenie").value;
    if (!stan.trajektorieTrenera) domyslneTrajektorie();
    przygotujWyniki({ zachowajKlatke: true });
  }
});
pokazUjecie();

/** Film w odtwarzaczu. Do zapisu u klienta idzie film SESJI (`filmySesji`), nie ten. */
let ostatniPlik = null;
/*
 * Sesja → film, z którego powstała (25.12.2026). Gdy trener wczyta następny
 * film, na ekranie są jeszcze wyniki poprzedniego — bez tego powiązania zapis
 * wysłałby nowy film z wynikami i do profilu poprzedniej osoby.
 */
const filmySesji = new WeakMap();
let numerWczytania = 0;
/** Czy w odtwarzaczu jest film, z którego są wyniki na ekranie (nazwa nie wystarcza — bywa ta sama). */
const filmZSesji = () => !!ostatniPlik && !!stan.sesja && filmySesji.get(stan.sesja) === ostatniPlik;

/**
 * Drugi film w trakcie liczenia podmieniłby obraz pod pierwszym, a nagranie
 * z kamery istnieje tylko w pamięci — więc jedno naraz, z wyjaśnieniem.
 * `wczytywanie: false` — wybór innego pliku wolno, zastępuje wczytywany.
 */
function zajete({ wczytywanie = true } = {}) {
  const powod = stan.analiza ? "Trwa analiza poprzedniego filmu — poczekaj na wynik albo kliknij „Przerwij”."
    : nagrywanie.trwa ? "Trwa nagrywanie — najpierw je zakończ."
      : stan.sledzenie || stan.wracaSztanga ? "Trwa śledzenie sztangi — poczekaj, aż się skończy, albo kliknij „Przerwij”."
        : wczytywanie && stan.wczytuje ? "Wczytuję film — spróbuj za chwilę." : null;
  if (powod) komunikat(powod, { informacja: true });
  return !!powod;
}

/**
 * Plik z którejkolwiek z dwóch kontrolek: film idzie do analizy, zapisana
 * analiza (.json) — na ekran. Trener, 09.10.2026: wybrał nagranie ekranu
 * przyciskiem „Wczytaj analizę (.json)” i „się nie da” — przycisk przyjmował
 * tylko JSON, więc film był wyszarzony. Teraz żadna droga nie jest ślepa.
 */
const zapisAnalizy = (plik) => /\.json$/i.test(plik.name) || /json/.test(plik.type);

async function otworzPlik(plik) {
  if (zajete({ wczytywanie: false })) return;
  if (zapisAnalizy(plik)) return otworzZapis(plik);
  await wczytajFilm(plik);
}

async function wczytajFilm(plik) {
  const numer = ++numerWczytania;
  stan.wczytuje = true;
  const ok = await zaladujWideo(plik);
  if (numer !== numerWczytania) return;   // wybrany już następny
  stan.wczytuje = false;
  if (!ok) return;                        // wyniki na ekranie zostają przy swoim filmie
  ostatniPlik = plik;
  await poWczytaniuFilmu(plik.name);
}

/**
 * Film wczytany: od razu analiza — albo, przy „Przysiad ze sztangą”, najpierw
 * zaznaczenie końca gryfu na klatce 1 (trener, 24.10.2026: „najlepiej na
 * klatce 0 przed analizą”), żeby sztanga liczyła się w tym samym przejściu.
 */
async function poWczytaniuFilmu(nazwa) {
  if ($("#ze-sztanga").checked) return pokazZaznaczanie(nazwa);
  await analizuj(nazwa);
}

const KLUCZ_ZE_SZTANGA = "craftmyplan-ruch-ze-sztanga";
try { $("#ze-sztanga").checked = localStorage.getItem(KLUCZ_ZE_SZTANGA) === "1"; } catch { /* bez pamięci */ }
$("#ze-sztanga").addEventListener("change", () => {
  try { localStorage.setItem(KLUCZ_ZE_SZTANGA, $("#ze-sztanga").checked ? "1" : "0"); } catch { /* bez pamięci */ }
});

// Wersja narzędzia do zapisu (trener cytuje ją w artykule). Bez serwera — „nieznana”.
fetch("/api/wersja", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => { stan.wersja = d?.wersja ?? null; rysujZapis(); })
  .catch(() => {});

for (const pole of ["#plik-wideo", "#plik-analizy"]) {
  $(pole).addEventListener("change", async (e) => {
    const plik = e.target.files?.[0];
    e.target.value = "";
    if (plik) await otworzPlik(plik);
  });
}

$("#analizuj-ponownie").addEventListener("click", async () => {
  if (!stan.maWideo || stan.sledzenie || zajete()) return;
  await poWczytaniuFilmu((filmZSesji() ? stan.sesja.wideo.nazwa : null) ?? ostatniPlik?.name ?? "nagranie");
});

/** Zapisana wcześniej analiza (.json z „Pobierz analizę”) — bez ponownego liczenia. */
async function otworzZapis(plik) {
  try {
    const sesja = zJSON(await plik.text());
    zatrzymaj();
    zwolnijWideo();
    ostatniPlik = null;
    numerWczytania++;
    stan.wczytuje = false;
    stan.zaznaczanie = null;
    $("#panel-zaznaczania").classList.add("ukryty");
    stan.sesja = sesja;
    rysunki?.wyczysc();
    lupaOkno?.wylacz();
    $("#cwiczenie").value = PROFIL[sesja.cwiczenie] ? sesja.cwiczenie : "ogolny";
    pokazUjecie();
    wpiszUstawieniaSrodka(sesja.srodekCiezkosci);
    ustawTrybSztangi(false);
    komunikat(`Wczytano analizę „${sesja.wideo.nazwa ?? plik.name}”. Film można dołączyć niżej, w „Zapis”.`, { informacja: true });
    przygotujWyniki();
  } catch (blad) {
    komunikat(blad instanceof BladSesji ? blad.message : `Nie udało się wczytać pliku: ${blad.message}`);
  }
}

$("#plik-dolacz").addEventListener("change", async (e) => {
  const plik = e.target.files?.[0];
  e.target.value = "";
  const sesja = stan.sesja;
  if (!plik || !sesja || zajete()) return;
  const numer = ++numerWczytania;
  stan.wczytuje = true;
  const ok = await zaladujWideo(plik);
  if (numer !== numerWczytania) return;
  stan.wczytuje = false;
  if (!ok) return;
  const roznica = Math.abs(wideo.videoWidth / wideo.videoHeight - stan.sesja.wideo.szerokosc / stan.sesja.wideo.wysokosc);
  if (roznica > 0.02) {
    komunikat("Ten film ma inne proporcje niż analiza — to chyba inne nagranie. Punkty nie trafiłyby w sylwetkę.");
    zwolnijWideo();
    pokazKlatke(stan.biezaca);
    return;
  }
  // Dołączony film należy do tej analizy — zapis u klienta wyśle właśnie jego.
  // Analiza, która zna już swój film (dołączany drugi raz), zostaje przy nim — inaczej zapis dodałby drugi wpis.
  if (!filmySesji.has(sesja)) filmySesji.set(sesja, plik);
  ostatniPlik = filmySesji.get(sesja);
  zapisUKlienta?.odswiez();
  komunikat("");
  pokazKlatke(stan.biezaca);
});

function zwolnijWideo() {
  if (stan.wideoUrl) URL.revokeObjectURL(stan.wideoUrl);
  stan.wideoUrl = null;
  stan.maWideo = false;
  wideo.removeAttribute("src");
  wideo.load();
  odswiezZrodlo();
}

/** Wczytuje film do odtwarzacza. `false` — przeglądarka go nie otworzy. */
async function zaladujWideo(plik) {
  komunikat("");
  zatrzymaj();
  if (stan.wideoUrl) URL.revokeObjectURL(stan.wideoUrl);
  stan.wideoUrl = URL.createObjectURL(plik);
  const gotowe = new Promise((ok) => {
    const sprzatnij = () => {
      wideo.removeEventListener("loadeddata", udane);
      wideo.removeEventListener("error", nieudane);
    };
    const udane = () => { sprzatnij(); ok(true); };
    const nieudane = () => { sprzatnij(); ok(false); };
    wideo.addEventListener("loadeddata", udane);
    wideo.addEventListener("error", nieudane);
  });
  wideo.src = stan.wideoUrl;
  wideo.load();
  const ok = await gotowe;
  if (!ok || !wideo.videoWidth) {
    komunikat("Ta przeglądarka nie odtworzy tego filmu. Nagrania HEVC z iPhone'a otwiera Safari; "
      + "w Chrome nagraj w trybie „Najbardziej zgodny” albo przez „Nagraj kamerą”.");
    stan.maWideo = false;
    odswiezZrodlo();
    return false;
  }
  stan.maWideo = true;
  odswiezZrodlo();
  return true;
}

function odswiezZrodlo() {
  $("#analizuj-ponownie").classList.toggle("ukryty", !stan.maWideo || !stan.sesja);
  $("#dolacz-wideo-rzad").classList.toggle("ukryty", !stan.sesja || stan.maWideo);
  $("#bez-filmu").classList.toggle("ukryty", stan.maWideo);
  wideo.classList.toggle("ukryty", !stan.maWideo);
}

/* ── zaznaczenie gryfu przed analizą (24.10.2026) ──────────────── */

const plotnoStartowe = $("#klatka-startowa");
let klatkaStartowa = null;   // klatka 1 w rozmiarze płótna analizy — tu się sprawdza punkt

const obrazPlotna = (c) => ({
  szerokosc: c.width, wysokosc: c.height,
  wytnij: (x, y, w, h) => c.getContext("2d", { willReadFrequently: true }).getImageData(x, y, w, h),
});

/**
 * Punkty gryfu postawione przez trenera w tym filmie: `{ tryb, punkty: [{ t, x, y }] }`,
 * z analizy na ekranie albo z zapisanej u klienta. `t: 0` — klatka 1. Bez
 * punktów z dalszych klatek ponowna analiza gubiła sztangę zaznaczoną później,
 * a obciążenie po cichu przechodziło na barki (25.12.2026).
 */
function punktyGryfu() {
  if (filmZSesji()) return punktyKontrolne(stan.sesja);
  return ostatniPlik && stan.sztangaZZapisu?.plik === ostatniPlik ? stan.sztangaZZapisu : null;
}

function punktyKontrolne(s) {
  const { kontrolne } = podsumowanieSledzenia(s);
  return kontrolne.length ? {
    tryb: s.sztanga?.tryb ?? null,
    punkty: kontrolne.slice(0, 30).map((i) => ({ t: i === 0 ? 0 : s.klatki[i].t, x: s.klatki[i].sztanga.x, y: s.klatki[i].sztanga.y })),
  } : null;
}

/** Punkty z dalszych klatek z powrotem na swoje miejsca, a sztanga śledzona od każdego z nich. */
async function przywrocPunktyGryfu(sesja, klatki) {
  stan.wracaSztanga = true;
  try {
    for (const k of klatki) if (stan.sesja !== sesja || !(await sledzOdKlatki(k))) break;
  } finally {
    stan.wracaSztanga = false;
  }
  odswiezPoSztandze();
}

async function pokazZaznaczanie(nazwa) {
  zatrzymaj();
  ustawTrybSztangi(false);
  // Ponowna analiza tego samego filmu — zaznaczenie z poprzedniej zostaje.
  // …tak samo punkt z analizy zapisanej u klienta (25.12.2026).
  const gryf = punktyGryfu();
  const poprzedni = gryf?.punkty.find((p) => p.t === 0) ?? null;
  stan.zaznaczanie = { nazwa, x: poprzedni?.x ?? null, y: poprzedni?.y ?? null, blad: null, ostrzezenie: null };
  if (TRYBY_SLEDZENIA[gryf?.tryb]) $("#tryb-sledzenia").value = gryf.tryb;
  $("#widok-analizy").classList.add("ukryty");
  $("#panel-zaznaczania").classList.remove("ukryty");
  await przewin(wideo, 0);
  const scena = $("#scena-zaznaczania");
  scena.style.aspectRatio = `${wideo.videoWidth} / ${wideo.videoHeight}`;
  scena.style.width = `min(100%, calc(68vh * ${wideo.videoWidth / wideo.videoHeight}))`;
  const { szerokosc, wysokosc } = wymiaryAnalizy(wideo);
  klatkaStartowa = document.createElement("canvas");
  klatkaStartowa.width = szerokosc;
  klatkaStartowa.height = wysokosc;
  klatkaStartowa.getContext("2d", { willReadFrequently: true }).drawImage(wideo, 0, 0, szerokosc, wysokosc);
  if (stan.zaznaczanie.x !== null) sprawdzZaznaczenie();
  else opiszZaznaczenie();
  rysujZaznaczanie();
  $("#panel-zaznaczania").scrollIntoView({ block: "start" });
}

function rysujZaznaczanie() {
  const z = stan.zaznaczanie;
  if (!z || !klatkaStartowa) return;
  const r = plotnoStartowe.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  plotnoStartowe.width = Math.max(1, Math.round(r.width * dpr));
  plotnoStartowe.height = Math.max(1, Math.round(r.height * dpr));
  rysujKlatke(plotnoStartowe.getContext("2d"), {
    dpr, klatka: null, tlo: klatkaStartowa,
    sztanga: z.x === null ? null : { x: z.x, y: z.y, pewny: !z.blad, zrodlo: ZRODLA_PUNKTU.korekta },
    lupa: stan.lupa ? { zrodlo: klatkaStartowa, szerokosc: klatkaStartowa.width, wysokosc: klatkaStartowa.height, ...stan.lupa } : null,
  });
}
new ResizeObserver(rysujZaznaczanie).observe($("#scena-zaznaczania"));

/** Punkt z klatki 1 próbnie na starcie śledzenia — w trybie naklejki przeskakuje na jej środek. */
function sprawdzZaznaczenie() {
  const z = stan.zaznaczanie;
  const obraz = obrazPlotna(klatkaStartowa);
  const w = utworzSledzenie({ tryb: $("#tryb-sledzenia").value }).start(obraz, z.x * obraz.szerokosc, z.y * obraz.wysokosc);
  z.blad = w.blad ?? null;
  z.ostrzezenie = w.ostrzezenie ?? null;
  if (!w.blad) {
    z.x = w.x / obraz.szerokosc;
    z.y = w.y / obraz.wysokosc;
  }
  opiszZaznaczenie();
}

function opiszZaznaczenie() {
  const z = stan.zaznaczanie;
  $("#analizuj-ze-sztanga").disabled = !z || z.x === null || !!z.blad;
  $("#stan-zaznaczania").textContent = !z || z.x === null ? "Gryf nie jest jeszcze zaznaczony."
    : z.blad ? z.blad
      : `Gryf zaznaczony${$("#tryb-sledzenia").value === "naklejka" ? " — środek naklejki" : ""}.`
        + (z.ostrzezenie ? ` ${z.ostrzezenie}` : " Można analizować.");
  $("#stan-zaznaczania").classList.toggle("niepewny", !!z?.blad);
}

function punktNaStartowym(e) {
  const r = plotnoStartowe.getBoundingClientRect();
  return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
}
plotnoStartowe.addEventListener("pointerdown", (e) => {
  if (!stan.zaznaczanie) return;
  plotnoStartowe.setPointerCapture(e.pointerId);
  Object.assign(stan.zaznaczanie, punktNaStartowym(e), { blad: null });
  stan.lupa = punktNaStartowym(e);
  rysujZaznaczanie();
});
plotnoStartowe.addEventListener("pointermove", (e) => {
  if (!stan.zaznaczanie || !stan.lupa) return;
  Object.assign(stan.zaznaczanie, punktNaStartowym(e));
  stan.lupa = punktNaStartowym(e);
  rysujZaznaczanie();
});
const koniecZaznaczania = () => {
  if (!stan.lupa) return;
  stan.lupa = null;
  sprawdzZaznaczenie();
  rysujZaznaczanie();
};
plotnoStartowe.addEventListener("pointerup", koniecZaznaczania);
plotnoStartowe.addEventListener("pointercancel", koniecZaznaczania);
$("#tryb-sledzenia").addEventListener("change", () => {
  if (stan.zaznaczanie?.x !== null && stan.zaznaczanie?.x !== undefined) sprawdzZaznaczenie();
  rysujZaznaczanie();
});
$("#analizuj-ze-sztanga").addEventListener("click", async () => {
  const z = stan.zaznaczanie;
  if (!z || z.x === null || z.blad) return;
  stan.zaznaczanie = null;
  $("#panel-zaznaczania").classList.add("ukryty");
  await analizuj(z.nazwa, { sztanga: { x: z.x, y: z.y, tryb: $("#tryb-sledzenia").value } });
});
$("#analizuj-bez-sztangi").addEventListener("click", async () => {
  const z = stan.zaznaczanie;
  if (!z) return;
  stan.zaznaczanie = null;
  $("#panel-zaznaczania").classList.add("ukryty");
  await analizuj(z.nazwa, { bezSztangi: true });
});

/** Ustawienia śledzenia zapisane w analizie — zmiana progu w kodzie nie zmienia starych plików. */
const ustawieniaSledzenia = (tryb) => ({
  tryb, prog: TRYBY_SLEDZENIA[tryb].prog, parametry: { ...PARAMETRY_SLEDZENIA }, narzedzie: stan.wersja,
});

/* ── analiza ────────────────────────────────────────────────────── */

/**
 * Analiza filmu. `sztanga` — `{ x, y, tryb }`: koniec gryfu zaznaczony na
 * klatce 1 (0–1) — śledzony w tym samym przejściu, na tym samym płótnie co MediaPipe.
 */
async function analizuj(nazwa, { sztanga = null, bezSztangi = false } = {}) {
  if (zajete()) return;
  const film = ostatniPlik;
  const gryf = bezSztangi ? null : punktyGryfu();
  // Punkt z klatki 1 wraca przez zaznaczanie; odznaczone „Przysiad ze sztangą” znaczy: bez sztangi.
  const dalszePunkty = !gryf || (!sztanga && gryf.punkty[0].t === 0) ? [] : gryf.punkty.filter((p) => p.t > 0);
  zatrzymaj();
  ustawTrybSztangi(false);
  /*
   * Poprzednie wyniki schowane na czas liczenia, tak jak przy pierwszym filmie:
   * suwak, strzałki i odtwarzanie przewijałyby film, który się właśnie liczy.
   */
  if (powiekszony()) ustawPowiekszenie(false);
  $("#widok-analizy").classList.add("ukryty");
  const wrocDoPoprzednich = () => $("#widok-analizy").classList.toggle("ukryty", !stan.sesja);
  const maksFps = Number($("#gestosc").value) || null;
  const model = $("#model").value;
  const panel = $("#panel-postepu");
  panel.classList.remove("ukryty");
  $("#pasek-postepu").removeAttribute("value");
  $("#opis-postepu").textContent = "Wczytuję model MediaPipe… Za pierwszym razem trwa to kilka sekund.";
  ustawAnalize({ przerwij: false });
  let detektor;
  try {
    detektor = await utworzDetektor(model);
  } catch (blad) {
    panel.classList.add("ukryty");
    ustawAnalize(null);
    wrocDoPoprzednich();
    komunikat(`Nie udało się wczytać MediaPipe (${blad.message}). Sprawdź połączenie z internetem — model pobiera się raz.`);
    return;
  }
  const sesja = nowaSesja({
    cwiczenie: $("#cwiczenie").value,
    wideo: { nazwa, szerokosc: wideo.videoWidth, wysokosc: wideo.videoHeight, czasTrwania: null },
    analiza: { biblioteka: `@mediapipe/tasks-vision ${WERSJA_MEDIAPIPE}`, model: `pose_landmarker_${model}`,
      delegat: detektor.delegat, maksFps, narzedzie: stan.wersja },
  });
  let sledzenie = sztanga ? utworzSledzenie({ tryb: sztanga.tryb }) : null;
  if (sztanga) sesja.sztanga = ustawieniaSledzenia(sztanga.tryb);
  let bladSztangi = null;
  // Sztanga na tym samym płótnie, w tej samej klatce co sylwetka.
  const sledzSztange = (k, obraz) => {
    if (!sledzenie || !obraz) return;
    if (k.i === 0) {
      const w = sledzenie.start(obraz, sztanga.x * obraz.szerokosc, sztanga.y * obraz.wysokosc);
      if (w.blad) { bladSztangi = w.blad; sledzenie = null; return; }
      k.sztanga = punktDoZapisu(w, obraz.szerokosc, obraz.wysokosc, ZRODLA_PUNKTU.korekta);
      return;
    }
    k.sztanga = punktDoZapisu(sledzenie.krok(obraz), obraz.szerokosc, obraz.wysokosc);
  };
  const start = performance.now();
  try {
    const wynik = await analizujWideo(wideo, detektor, {
      maksFps,
      odczyt: !!sledzenie,
      naKlatke: (t, w, obraz) => {
        const k = klatkaZWyniku(sesja.klatki.length, t, w?.landmarki, w?.swiat);
        sledzSztange(k, obraz);
        sesja.klatki.push(k);
      },
      postep: (ulamek) => {
        $("#pasek-postepu").value = ulamek;
        $("#opis-postepu").textContent = `Analiza klatka po klatce: ${sesja.klatki.length} klatek, ${liczba(ulamek * 100)}% filmu`
          + ` · ${detektor.delegat === "GPU" ? "karta graficzna" : "procesor"}`;
      },
      przerwano: () => stan.analiza?.przerwij,
    });
    sesja.wideo.czasTrwania = Math.round(wynik.czas * 1000);
    sesja.analiza.tryb = wynik.tryb;
    if (wynik.uzupelnione) sesja.analiza.uzupelnioneKlatki = wynik.uzupelnione;
    sesja.analiza.fps = Math.round(fpsSesji(sesja) * 100) / 100;
    sesja.analiza.czasAnalizyMs = Math.round(performance.now() - start);
    if (wynik.przerwano) {
      komunikat(sesja.klatki.length > 1
        ? `Analiza przerwana po ${sesja.klatki.length} klatkach — pokazuję to, co zdążyła policzyć.`
        : "Analiza przerwana.", { informacja: true });
    }
  } catch (blad) {
    komunikat(`Analiza się nie udała: ${blad.message}`);
    console.error(blad);
  } finally {
    detektor.zamknij();
    panel.classList.add("ukryty");
    ustawAnalize(null);
  }
  if (sesja.klatki.length === 0) return wrocDoPoprzednich();
  if (klatekZSylwetka(sesja) === 0) {
    komunikat("MediaPipe nie znalazł sylwetki w żadnej klatce. Cała osoba powinna być w kadrze, w dobrym świetle.");
  }
  if (bladSztangi) {
    delete sesja.sztanga;
    komunikat(`Sztanga nie jest śledzona: ${bladSztangi} Zaznacz ją w panelu „Środek ciężkości” („Zaznacz koniec gryfu”).`);
  }
  const klatkiGryfu = [];
  if (!bladSztangi) {
    for (const p of dalszePunkty) {
      const i = klatkaDlaCzasu(sesja.klatki, p.t);
      // Analiza przerwana wcześniej — tej chwili w niej nie ma.
      if (i < 1 || klatkiGryfu.includes(i) || Math.abs(sesja.klatki[i].t - p.t) > 100) continue;
      sesja.sztanga ??= ustawieniaSledzenia(TRYBY_SLEDZENIA[gryf.tryb] ? gryf.tryb : "wzorzec");
      sesja.klatki[i].sztanga = { x: p.x, y: p.y, pewnosc: 1, zrodlo: ZRODLA_PUNKTU.korekta };
      klatkiGryfu.push(i);
    }
  }
  // Ustawienia środka ciężkości (płeć, obciążenie) zostają z poprzedniej analizy;
  // kod osoby i warunek — tylko przy ponownej analizie tego samego filmu.
  if (stan.sesja?.badanie && film && filmySesji.get(stan.sesja) === film) sesja.badanie = { ...stan.sesja.badanie };
  stan.sesja = sesja;
  if (film) filmySesji.set(sesja, film);
  rysunki?.wyczysc();
  lupaOkno?.wylacz();
  if (maSztange(sesja)) $("#miejsce-obciazenia").value = "sztanga";
  przygotujWyniki();
  if (klatkiGryfu.length) await przywrocPunktyGryfu(sesja, klatkiGryfu);
}

$("#przerwij").addEventListener("click", () => {
  if (stan.analiza) stan.analiza.przerwij = true;
});

/** Klatki na sekundę z samych klatek (mediana odstępów) — do odtwarzania bez filmu. */
function fpsSesji(sesja) {
  const odstepy = sesja.klatki.slice(1).map((k, i) => k.t - sesja.klatki[i].t).sort((a, b) => a - b);
  const mediana = odstepy[Math.floor(odstepy.length / 2)];
  return mediana > 0 ? 1000 / mediana : 30;
}

/** Po analizie albo wczytaniu: kąty, strona, powtórzenia, wykres, pierwsza klatka. */
function przygotujWyniki({ zachowajKlatke = false } = {}) {
  const s = stan.sesja;
  stan.katy = { "2d": null, "3d": null };
  stan.pamiecTrajektorii = new Map();
  stan.stronaAuto = stronaBlizejKamery(s.klatki);
  if (!zachowajKlatke) {
    stan.biezaca = 0;
    stan.wybrany = null;
    stan.trybSugestii = false;
    domyslneTrajektorie();
  }
  $("#widok-analizy").classList.remove("ukryty");
  odswiezZrodlo();
  const { szerokosc, wysokosc } = s.wideo;
  const scena = $("#scena");
  scena.style.aspectRatio = `${szerokosc} / ${wysokosc}`;
  scena.style.setProperty("--proporcja", String(szerokosc / wysokosc));
  // Pionowy film z telefonu nie ma zająć całego ekranu w pionie.
  scena.style.width = `min(100%, calc(68vh * ${szerokosc / wysokosc}))`;
  $("#suwak").max = String(s.klatki.length - 1);
  const zSylwetka = klatekZSylwetka(s);
  const a = s.analiza ?? {};
  const widok = ujecieNagrania(s.klatki, s.wideo);
  stan.ujecie = widok;
  $("#info-analizy").textContent = [
    `${s.wideo.nazwa ?? "nagranie"} · ${s.wideo.szerokosc}×${s.wideo.wysokosc}`,
    `sylwetka w ${zSylwetka} z ${s.klatki.length} klatek`,
    widok === "przod" ? "ujęcie z przodu — zgięcia kolan i bioder dokładniej w 3D"
      : widok === "bok" ? "ujęcie z boku" : widok === "skos" ? "ujęcie skośne — kąty 2D przybliżone, porównaj z 3D" : null,
    a.model ? `${a.model.replace("pose_landmarker_", "model ")}${a.delegat ? ` (${a.delegat})` : ""}` : null,
    s.klatki.length > 1 ? `${liczba(fpsSesji(s), 1)} kl./s` : null,
    a.czasAnalizyMs ? `analiza ${liczba(a.czasAnalizyMs / 1000, 1)} s` : null,
  ].filter(Boolean).join(" · ");
  // Punkt sztangi bez sztangi w analizie — obciążenie wraca na barki.
  if ($("#miejsce-obciazenia").value === "sztanga" && !maSztange(s)) wpiszDomyslneMiejsce();
  $("#tryb-sledzenia-analizy").value = s.sztanga?.tryb ?? $("#tryb-sledzenia").value;
  wpiszBadanie();
  przeliczWyniki();
  biegEkran?.przelicz();
  zapisUKlienta?.odswiez();
  dopasujPlotno();
  pokazKlatke(Math.min(stan.biezaca, s.klatki.length - 1));
}

/** Podpisy przy końcach linii wykresu — krótkie, żeby się mieściły. */
const KROTKO = { kolano: "kolano", biodro: "biodro", skokowy: "zgięcie grzb.", tulow: "tułów", lokiec: "łokieć", ramie: "ramię" };

/** To, co zależy od układu (2D/3D) i strony: wykres, powtórzenia, trajektorie. */
function przeliczWyniki() {
  const katy = katyUkladu();
  const p = profil();
  const przebieg = przebiegProfilu(p, katy, strona(), stan.sesja);
  stan.powtorzenia = przebieg.powtorzenia;
  stan.uwagiPowtorzen = przebieg.uwagi;
  const czasy = stan.sesja.klatki.map((k) => k.t);
  const serie = p.wykres.map((grupa, n) => {
    const id = katStrony(grupa, strona());
    return { id, nazwa: KAT[id].nazwa, krotko: KROTKO[grupa] ?? grupa,
      kolor: `var(--seria-${n + 1})`, wartosci: seria(katy, id) };
  });
  $("#legenda").replaceChildren(...serie.map((s) => {
    const poz = el("span", "pozycja-legendy");
    const znak = el("span", "znak-serii");
    znak.style.background = s.kolor;
    poz.append(znak, s.nazwa);
    return poz;
  }), el("span", "pozycja-legendy", stan.uklad === "3d" ? "· układ 3D (model)" : "· układ 2D (obraz)"));
  const dane = { czasy, serie, powtorzenia: stan.powtorzenia, biezaca: stan.biezaca, naWybor: (i) => { zatrzymaj(); pokazKlatke(i); } };
  if (stan.wykres) stan.wykres.odswiez(dane);
  else stan.wykres = wykresKatow($("#wykres"), dane);
  przeliczSrodek();
  rysujPowtorzenia(katy);
  rysujWyborTrajektorii();
  rysujZapis();   // po powtórzeniach — od nich zależy, które pliki są do pobrania
}

/* ── klatka: obraz, tabele, sugestie ────────────────────────────── */

let licznikPrzewijania = 0;

async function pokazKlatke(i, { przewinFilm = true } = {}) {
  const s = stan.sesja;
  // W trakcie ponownego śledzenia sztangi film należy do śledzenia.
  if (!s || stan.sledzenie) return;
  stan.biezaca = Math.max(0, Math.min(s.klatki.length - 1, i));
  const k = s.klatki[stan.biezaca];
  $("#suwak").value = String(stan.biezaca);
  $("#czas").textContent = `${sekundy(k.t)} · klatka ${stan.biezaca + 1}/${s.klatki.length}`;
  stan.wykres?.ustawBiezaca(stan.biezaca);
  stan.wykresSrodka?.ustawBiezaca(stan.biezaca);
  rysuj();
  odswiezPanele();
  if (przewinFilm && stan.maWideo && wideo.paused) {
    const moje = ++licznikPrzewijania;
    await przewin(wideo, chwilaKlatki(s, stan.biezaca) / 1000);
    if (moje !== licznikPrzewijania) return;
    // Po przewinięciu — klatka filmu pod szkieletem już ta właściwa.
    rysuj();
  }
}

function rysuj() {
  if (!stan.sesja) return;
  const k = stan.sesja.klatki[stan.biezaca];
  const dpr = window.devicePixelRatio || 1;
  const trajektorie = stan.pokazTrajektorie ? [...stan.trajektorie].map(([id, kolor]) => ({
    id, kolor, biezacy: stan.biezaca,
    punkty: trajektoriaPunktu(id).map((q) => (q && q.v >= 0.5
      ? { x: q.x / stan.sesja.wideo.szerokosc, y: q.y / stan.sesja.wideo.wysokosc } : null)),
  })) : [];
  rysujKlatke(ctx, {
    dpr,
    /*
     * Klatka filmu rysowana pod szkieletem (06.12.2026). Trener: film z iPhone'a
     * (.mov, HEVC) w Edge — analiza widziała sylwetkę we wszystkich klatkach,
     * a na ekranie był czarny prostokąt: odtwarzacz nie pokazywał obrazu, który
     * przeglądarka umie odczytać. Rysujemy go sami — tak, jak bierze go analiza.
     */
    tlo: stan.maWideo && wideo.readyState >= 2 ? wideo : null,
    klatka: k,
    wszystkie: stan.wszystkie,
    ukryte: stan.ukryte,
    wybrany: stan.wybrany,
    katy: stan.pokazKaty ? katyKlatki(k, wymiary()) : null,
    strona: strona(),
    trajektorie,
    sugestie: sugestieKlatki(stan.sesja, stan.biezaca),
    srodek: stan.pokazSrodek && stan.pokazWyniki.cialo ? opcjeSrodka() : null,
    uklad: stan.pokazSrodek && stan.pokazWyniki.uklad ? opcjeUkladu() : null,
    sztanga: stan.pokazWyniki.sztanga || stan.trybSztangi ? opcjeSztangi() : null,
    pasmo: stan.pokazSrodek && !bezPasma() ? opcjePasma() : null,
    lupa: stan.lupa && stan.maWideo
      ? { zrodlo: wideo, szerokosc: wideo.videoWidth, wysokosc: wideo.videoHeight, ...stan.lupa } : null,
  });
  // Bieg: linia pionu z bioder i pięta w pierwszym kontakcie (05.12.2026).
  biegEkran?.rysujNaklad(ctx);
  // Przysiad: wskazówka w chwili błędu, gdy trener ją włączył (27.12.2026).
  wskazowkiEkran?.rysujNaklad(ctx, k, dpr);
  // Kreski trenera na wierzchu — trafiają też do zrzutu klatki i nagrywanego filmu.
  rysunki?.rysuj(ctx, plotno.width, plotno.height);
  // Okno powiększenia — na samym końcu, z gotowego obrazu (film + szkielet + kreski).
  lupaOkno?.rysuj(ctx);
}

function dopasujPlotno() {
  const r = plotno.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (plotno.width !== w || plotno.height !== h) {
    plotno.width = w;
    plotno.height = h;
  }
  rysuj();
}
new ResizeObserver(dopasujPlotno).observe($("#scena"));

function odswiezPanele() {
  const s = stan.sesja;
  const k = s.klatki[stan.biezaca];
  $("#tytul-klatki").textContent = `Klatka ${stan.biezaca + 1} · ${sekundy(k.t)}`;
  rysujTabeleKatow(k);
  rysujTabelePunktow(k);
  rysujSugestie();
  rysujOdczytSrodka();
  rysujPasekSztangi();
}

/** Kąty bieżącej klatki: grupy ze stroną w dwóch kolumnach (L, P), reszta w jednej. */
function rysujTabeleKatow(k) {
  const tabela = $("#tabela-katow");
  const katy = katyUkladu()[stan.biezaca];
  const naglowek = el("tr");
  naglowek.append(el("th", null, "Kąt"), el("th", "liczba", "L"), el("th", "liczba", "P"));
  const wiersze = [naglowek];
  if (!katy) {
    const w = el("tr");
    const td = el("td", "niepewny", k.p ? "W układzie 3D ta klatka nie ma punktów modelu." : "W tej klatce nie wykryto sylwetki.");
    td.colSpan = 3;
    w.append(td);
    tabela.replaceChildren(...wiersze, w);
    return;
  }
  const grupy = [...new Set(KATY.map((d) => d.grupa))];
  let dodatkowych = 0;
  for (const g of grupy) {
    const defs = KATY.filter((d) => d.grupa === g);
    // Kąt do innego ujęcia (przechył barków / bioder przy filmie z boku) — schowany pod „＋ …”.
    const innegoUjecia = defs[0].widacZ === "przodu" && stan.ujecie === "bok";
    if (innegoUjecia) dodatkowych++;
    const w = el("tr", innegoUjecia ? "kat-dodatkowy" : "");
    const nazwa = el("td");
    // Opis w dymku (i w „Co oznaczają kąty”) — tabela bez drugiej linijki pod każdą nazwą.
    nazwa.append(defs[0].nazwa.replace(/ [LP]$/, ""));
    nazwa.title = defs[0].opis;
    w.append(nazwa);
    const komorka = (d) => {
      const wynik = katy[d.id];
      const td = el("td", "liczba");
      if (!wynik) { td.textContent = "—"; return td; }
      td.textContent = `${liczba(wynik.wartosc)}${d.jednostka ?? "°"}`;
      if (!pewny(wynik)) {
        td.classList.add("niepewny");
        td.title = wynik.powod ? `niepewne — ${wynik.powod}` : `niepewne — punkt słabo widoczny (${liczba(wynik.pewnosc * 100)}%)`;
        td.textContent += "?";
      }
      return td;
    };
    if (defs.length === 2) w.append(komorka(defs[0]), komorka(defs[1]));
    else {
      const td = komorka(defs[0]);
      td.colSpan = 2;
      w.append(td);
    }
    wiersze.push(w);
  }
  tabela.replaceChildren(...wiersze);
  tabela.classList.toggle("wszystkie-katy", stan.wszystkieKaty);
  const wiecej = $("#wiecej-katow");
  wiecej.classList.toggle("ukryty", !dodatkowych);
  wiecej.textContent = stan.wszystkieKaty ? "− schowaj kąty do ujęcia z przodu"
    : `＋ ${dodatkowych === 1 ? "1 kąt" : `${dodatkowych} kąty`} do ujęcia z przodu (przechył barków i bioder)`;
}
$("#wiecej-katow").addEventListener("click", () => {
  stan.wszystkieKaty = !stan.wszystkieKaty;
  if (stan.sesja) rysujTabeleKatow(stan.sesja.klatki[stan.biezaca]);
});
// „Co oznaczają kąty” — opisy, które wcześniej stały pod każdą nazwą w tabeli.
$("#lista-opisow-katow").append(...[...new Map(KATY.map((d) => [d.grupa, d])).values()].flatMap((d) => [
  el("dt", null, d.nazwa.replace(/ [LP]$/, "")), el("dd", null, d.opis),
]));

function rysujTabelePunktow(k) {
  const tabela = $("#tabela-punktow");
  const naglowek = el("tr");
  naglowek.append(el("th", null, "Punkt"), el("th", "liczba", "x"), el("th", "liczba", "y"), el("th", "liczba", "widoczność"));
  const punkty = punktyKlatki(k, wymiary(), { wszystkie: stan.wszystkie });
  const wiersze = punkty.map((q) => {
    const w = el("tr", `klikalny${q.id === stan.wybrany ? " wybrany" : ""}`);
    w.dataset.punkt = q.id;
    const nazwa = el("td");
    const znak = el("span", "znak-strony");
    znak.style.background = stronaPunktu(q.id) ? kolorPunktu(q.id) : "var(--tekst-blady)";
    nazwa.append(znak, nazwaPunktu(q.id));
    const v = el("td", `liczba${q.v < 0.5 ? " niepewny" : ""}`, `${liczba(q.v * 100)}%`);
    w.append(nazwa, el("td", "liczba", liczba(q.x)), el("td", "liczba", liczba(q.y)), v);
    w.addEventListener("click", () => wybierzPunkt(q.id));
    return w;
  });
  if (wiersze.length === 0) {
    const w = el("tr");
    const td = el("td", "niepewny", "W tej klatce nie wykryto sylwetki.");
    td.colSpan = 4;
    w.append(td);
    wiersze.push(w);
  }
  tabela.replaceChildren(naglowek, ...wiersze);
  // Współrzędne schowane pod rozwinięciem — w nagłówku liczba punktów i wybrany punkt.
  $("#opis-punktow-klatki").textContent = `Współrzędne punktów (${punkty.length})`
    + (stan.wybrany ? ` · wybrany: ${nazwaPunktu(stan.wybrany)}` : "");
}

function wybierzPunkt(id) {
  stan.wybrany = id;
  if (!id) ustawTrybSugestii(false);
  rysuj();
  odswiezPanele();
}

/* ── sugerowana pozycja ─────────────────────────────────────────── */

function ustawTrybSugestii(wlaczony) {
  stan.trybSugestii = wlaczony && !!stan.wybrany;
  $("#scena").classList.toggle("tryb-sugestii", stan.trybSugestii);
  $("#instrukcja-sugestii").classList.toggle("ukryty", !stan.trybSugestii);
  const przycisk = $("#zaznacz-sugestie");
  przycisk.classList.toggle("aktywny", stan.trybSugestii);
  przycisk.textContent = stan.trybSugestii ? "Gotowe" : "Zaznacz sugerowaną pozycję";
}

$("#zaznacz-sugestie").addEventListener("click", () => {
  zatrzymaj();
  ustawTrybSugestii(!stan.trybSugestii);
});

function rysujSugestie() {
  const s = stan.sesja;
  $("#wybrany-punkt").textContent = stan.wybrany
    ? `Wybrany punkt: ${nazwaPunktu(stan.wybrany)} (klatka ${stan.biezaca + 1}).`
    : "Wybierz punkt na obrazie albo w tabeli punktów.";
  $("#zaznacz-sugestie").disabled = !stan.wybrany || !s.klatki[stan.biezaca].p;

  const naKlatce = sugestieKlatki(s, stan.biezaca);
  const skutek = skutekSugestii(s, stan.biezaca);
  $("#sugestie-klatki").replaceChildren(...naKlatce.map((sg) => {
    const ramka = el("div", "sugestia");
    const naglowek = el("div", "naglowek-sugestii");
    const usun = el("button", "link", "Usuń");
    usun.type = "button";
    usun.addEventListener("click", () => {
      usunSugestie(s, sg.id);
      rysuj();
      rysujSugestie();
    });
    naglowek.append(`● ${nazwaPunktu(sg.punkt)} → ○ sugerowana`, usun);
    const notatka = el("input");
    notatka.placeholder = "Notatka (np. „biodra dalej w tył”)";
    notatka.value = sg.notatka ?? "";
    notatka.addEventListener("input", () => { sg.notatka = notatka.value; });
    ramka.append(naglowek, notatka);
    return ramka;
  }));
  if (skutek.length) {
    const ramka = el("div", "sugestia");
    ramka.append(el("div", "naglowek-sugestii", "Jak to zmienia kąty (2D)"));
    const lista = el("ul");
    for (const r of skutek) lista.append(el("li", null, `${r.nazwa}: ${liczba(r.przed)}${r.jednostka} → ${liczba(r.po)}${r.jednostka}`));
    ramka.append(lista);
    $("#sugestie-klatki").append(ramka);
  }

  const inne = s.sugestie.filter((sg) => sg.klatka !== stan.biezaca);
  $("#naglowek-wszystkich-sugestii").classList.toggle("ukryty", inne.length === 0);
  $("#wszystkie-sugestie").replaceChildren(...inne.map((sg) => {
    const w = el("div", "sugestia-wiersz");
    const idz = el("button", "link", "Pokaż");
    idz.type = "button";
    idz.addEventListener("click", () => { zatrzymaj(); pokazKlatke(sg.klatka); });
    w.append(opisSugestii(sg), idz);
    return w;
  }));
}

/* ── dotyk na obrazie ───────────────────────────────────────────── */

let przeciaganie = false;

function punktNaPlotnie(e) {
  const r = plotno.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r };
}

plotno.addEventListener("pointerdown", (e) => {
  if (!stan.sesja || stan.sledzenie) return;
  zatrzymaj();
  const { x, y, r } = punktNaPlotnie(e);
  // „Popraw sztangę” — dotyk stawia koniec gryfu, przeciągnięcie go przesuwa.
  if (stan.trybSztangi) {
    stan.przeciaganieSztangi = true;
    plotno.setPointerCapture(e.pointerId);
    ustawPunktSztangi(x, y);
    return;
  }
  if (stan.trybSugestii && stan.wybrany) {
    ustawSugestie(stan.sesja, { klatka: stan.biezaca, punkt: stan.wybrany, x, y });
    przeciaganie = true;
    plotno.setPointerCapture(e.pointerId);
    rysuj();
    rysujSugestie();
    return;
  }
  const id = punktPodPalcem(stan.sesja.klatki[stan.biezaca], x * r.width, y * r.height, r.width, r.height,
    { wszystkie: stan.wszystkie, ukryte: stan.ukryte, zasieg: e.pointerType === "touch" ? 36 : 22 });
  wybierzPunkt(id);
});
plotno.addEventListener("pointermove", (e) => {
  if (stan.przeciaganieSztangi) {
    const { x, y } = punktNaPlotnie(e);
    ustawPunktSztangi(x, y);
    return;
  }
  if (!przeciaganie) return;
  const { x, y } = punktNaPlotnie(e);
  ustawSugestie(stan.sesja, { klatka: stan.biezaca, punkt: stan.wybrany, x, y });
  rysuj();
});
const koniecPrzeciagania = () => {
  if (stan.przeciaganieSztangi) {
    stan.przeciaganieSztangi = false;
    stan.lupa = null;
    poKorekcieSztangi(stan.biezaca);
    return;
  }
  if (!przeciaganie) return;
  przeciaganie = false;
  rysujSugestie();
};
plotno.addEventListener("pointerup", koniecPrzeciagania);
plotno.addEventListener("pointercancel", koniecPrzeciagania);

/* ── odtwarzanie i klatki ───────────────────────────────────────── */

function zatrzymaj() {
  if (!wideo.paused) wideo.pause();
  if (stan.odtwarzanie) {
    clearInterval(stan.odtwarzanie);
    stan.odtwarzanie = null;
  }
  $("#odtworz").textContent = "▶︎";
  $("#odtworz").setAttribute("aria-label", "Odtwórz");
}

function odtworz() {
  if (!stan.sesja || stan.sledzenie) return;
  const tempo = Number($("#tempo").value);
  $("#odtworz").textContent = "❚❚";
  $("#odtworz").setAttribute("aria-label", "Pauza");
  if (stan.biezaca >= stan.sesja.klatki.length - 1) pokazKlatke(0, { przewinFilm: !stan.maWideo });
  if (stan.maWideo) {
    wideo.playbackRate = tempo;
    if (stan.biezaca === 0) wideo.currentTime = 0;
    wideo.play().catch(() => zatrzymaj());
    sledzFilm();
    return;
  }
  // Bez filmu — sam szkielet, klatka po klatce w tempie nagrania.
  const fps = fpsSesji(stan.sesja);
  stan.odtwarzanie = setInterval(() => {
    if (stan.biezaca >= stan.sesja.klatki.length - 1) return zatrzymaj();
    pokazKlatke(stan.biezaca + 1, { przewinFilm: false });
  }, 1000 / (fps * tempo));
}

/** Podczas odtwarzania nakładka idzie za filmem — klatka najbliższa bieżącemu czasowi. */
function sledzFilm() {
  const krok = () => {
    if (wideo.paused || wideo.ended) {
      if (wideo.ended) zatrzymaj();
      return;
    }
    const i = Math.max(0, klatkaWChwili(stan.sesja.klatki, wideo.currentTime * 1000));
    if (i !== stan.biezaca) pokazKlatke(i, { przewinFilm: false });
    if ("requestVideoFrameCallback" in wideo) wideo.requestVideoFrameCallback(krok);
    else requestAnimationFrame(krok);
  };
  if ("requestVideoFrameCallback" in wideo) wideo.requestVideoFrameCallback(krok);
  else requestAnimationFrame(krok);
}
wideo.addEventListener("ended", zatrzymaj);

$("#odtworz").addEventListener("click", () => {
  const gra = stan.maWideo ? !wideo.paused : !!stan.odtwarzanie;
  if (gra) zatrzymaj();
  else odtworz();
});
$("#klatka-wstecz").addEventListener("click", () => { zatrzymaj(); pokazKlatke(stan.biezaca - 1); });
$("#klatka-dalej").addEventListener("click", () => { zatrzymaj(); pokazKlatke(stan.biezaca + 1); });
$("#suwak").addEventListener("input", (e) => { zatrzymaj(); pokazKlatke(Number(e.target.value)); });
$("#tempo").addEventListener("change", () => { if (!wideo.paused) wideo.playbackRate = Number($("#tempo").value); });

/*
 * Powiększenie (07.12.2026). Trener: „żeby dało się powiększyć obraz i nadal na
 * powiększonym zatrzymywać / wznawiać / przeskakiwać klatka po klatce”. Film
 * i sterowanie na cały ekran — przeglądarka chowa pasek adresu, gdzie może
 * (pełny ekran); iPhone go nie daje, więc wtedy sama warstwa na całe okno.
 * Esc albo „✕ Zamknij” wraca. Płótno dopasowuje się samo (ResizeObserver).
 */
const odtwarzacz = $("#odtwarzacz");
const powiekszony = () => odtwarzacz.classList.contains("powiekszony");
function ustawPowiekszenie(wlacz) {
  odtwarzacz.classList.toggle("powiekszony", wlacz);
  document.body.classList.toggle("bez-przewijania", wlacz);
  $("#powieksz").textContent = wlacz ? "✕ Zamknij" : "⛶ Powiększ";
  $("#powieksz").setAttribute("aria-pressed", String(wlacz));
  const pelny = document.fullscreenElement ?? document.webkitFullscreenElement;
  if (wlacz && !pelny) {
    const prosba = odtwarzacz.requestFullscreen ?? odtwarzacz.webkitRequestFullscreen;
    try { prosba?.call(odtwarzacz)?.catch?.(() => {}); } catch { /* bez pełnego ekranu — sama warstwa */ }
  } else if (!wlacz && pelny) {
    (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
  }
  dopasujPlotno();
}
$("#powieksz").addEventListener("click", () => ustawPowiekszenie(!powiekszony()));
// Miejsce pod filmem = prawdziwa wysokość przycisków: na telefonie zawijają się do kilku rzędów, a pionowy film by je wypchnął.
const miejscePodFilmem = new ResizeObserver(() => {
  const pod = [$(".sterowanie"), $("#pasek-rysowania")].reduce((suma, x) => suma + (x.offsetHeight ? x.offsetHeight + 8 : 0), 16);
  odtwarzacz.style.setProperty("--pod-scena", `${pod}px`);
});
for (const x of [$(".sterowanie"), $("#pasek-rysowania")]) miejscePodFilmem.observe(x);
for (const zdarzenie of ["fullscreenchange", "webkitfullscreenchange"]) {
  document.addEventListener(zdarzenie, () => {
    // Wyjście z pełnego ekranu klawiszem Esc albo gestem — zamyka też powiększenie.
    if (!(document.fullscreenElement ?? document.webkitFullscreenElement) && powiekszony()) ustawPowiekszenie(false);
  });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && powiekszony() && !document.querySelector(".rysownik")) { ustawPowiekszenie(false); return; }
  if (!stan.sesja || $("#widok-analizy").classList.contains("ukryty") || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey) { e.preventDefault(); ustawPowiekszenie(!powiekszony()); return; }
  if (e.key === "ArrowLeft") { e.preventDefault(); zatrzymaj(); pokazKlatke(stan.biezaca - 1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); zatrzymaj(); pokazKlatke(stan.biezaca + 1); }
  // Spacja na „dlaczego…” rozwija je — na pozostałych przyciskach dalej steruje filmem.
  else if (e.key === " " && document.activeElement?.tagName !== "SUMMARY") { e.preventDefault(); $("#odtworz").click(); }
});

/* ── przełączniki ───────────────────────────────────────────────── */

$("#pokaz-katy").addEventListener("change", (e) => { stan.pokazKaty = e.target.checked; rysuj(); });
$("#pokaz-trajektorie").addEventListener("change", (e) => { stan.pokazTrajektorie = e.target.checked; rysuj(); });
$("#wszystkie-punkty").addEventListener("change", (e) => {
  stan.wszystkie = e.target.checked;
  rysuj();
  odswiezPanele();
  rysujWyborTrajektorii();
});
$("#uklad").addEventListener("change", (e) => {
  stan.uklad = e.target.value;
  przeliczWyniki();
  odswiezPanele();
});
$("#strona").addEventListener("change", (e) => {
  stan.strona = e.target.value;
  if (!stan.sesja) return;
  przeliczWyniki();
  rysuj();
});

/* ── punkty na obrazie ──────────────────────────────────────────── */

// Trener, 23.10.2026: „chciałbym móc obserwować tylko punkty po prawej
// stronie bez lewej w niektórych sytuacjach”. Wybór dotyczy tylko obrazu.
function opisUkrytych() {
  const widoczne = GLOWNE_PUNKTY.length - stan.ukryte.size;
  if (stan.ukryte.size === 0) return "wszystkie";
  for (const [s, opis] of [["P", "tylko prawa strona"], ["L", "tylko lewa strona"]]) {
    const wzor = ukryteBezStrony(s);
    if (wzor.size === stan.ukryte.size && [...wzor].every((id) => stan.ukryte.has(id))) return opis;
  }
  return widoczne === 0 ? "żaden — sam film" : `${widoczne} z ${GLOWNE_PUNKTY.length}`;
}

// Układ jak ciało (trener, 23.10.2026: „ułóż te punkty w sposób bardziej
// przejrzysty”): wiersze od głowy do stóp, kolumny — strona lewa i prawa,
// jak w tabeli kątów. Pole w nagłówku kolumny — cała strona naraz.
const STAWY = ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"];
const STRONY = [["L", "left", "Lewa"], ["P", "right", "Prawa"]];

function polePunktu(id) {
  const pole = el("input");
  pole.type = "checkbox";
  pole.dataset.punkt = id;
  pole.setAttribute("aria-label", nazwaPunktu(id));
  pole.checked = !stan.ukryte.has(id);
  pole.addEventListener("change", () => {
    if (pole.checked) stan.ukryte.delete(id);
    else stan.ukryte.add(id);
    zmienionoUkryte();
  });
  return pole;
}

function rysujWyborPunktow() {
  $("#opis-punktow").textContent = opisUkrytych();
  const naglowek = el("tr");
  naglowek.append(el("th"));
  for (const [s, przedrostek, nazwa] of STRONY) {
    const ids = STAWY.map((staw) => `${przedrostek}_${staw}`);
    const widoczne = ids.filter((id) => !stan.ukryte.has(id)).length;
    const pole = el("input");
    pole.type = "checkbox";
    pole.dataset.strona = s;
    pole.setAttribute("aria-label", `${nazwa} strona — wszystkie punkty`);
    pole.checked = widoczne === ids.length;
    pole.indeterminate = widoczne > 0 && widoczne < ids.length;
    pole.addEventListener("change", () => {
      for (const id of ids) (pole.checked ? stan.ukryte.delete(id) : stan.ukryte.add(id));
      zmienionoUkryte();
    });
    const znak = el("span", "znak-strony");
    znak.style.background = kolorPunktu(`${przedrostek}_shoulder`);
    const etykieta = el("label");
    etykieta.append(pole, znak, nazwa);
    const th = el("th");
    th.append(etykieta);
    naglowek.append(th);
  }
  const glowa = el("tr");
  const poleGlowy = el("td", "srodek-punktow");
  poleGlowy.colSpan = 2;
  poleGlowy.append(polePunktu("glowa"));
  glowa.append(el("th", null, nazwaPunktu("glowa")), poleGlowy);
  const wiersze = STAWY.map((staw) => {
    const w = el("tr");
    w.append(el("th", null, nazwaPunktu(`left_${staw}`).replace(/ L$/, "")));
    for (const [, przedrostek] of STRONY) {
      const td = el("td");
      td.append(polePunktu(`${przedrostek}_${staw}`));
      w.append(td);
    }
    return w;
  });
  $("#wybor-punktow").replaceChildren(naglowek, glowa, ...wiersze);
}

function zmienionoUkryte() {
  zapiszUkryte();
  rysujWyborPunktow();
  rysujWyborTrajektorii();
  rysuj();
}

for (const przycisk of document.querySelectorAll(".szybki-wybor-punktow button")) {
  przycisk.addEventListener("click", () => {
    const s = przycisk.dataset.strona || null;
    stan.ukryte = ukryteBezStrony(s);
    // Jedna strona na obrazie — trajektorie przechodzą na nią (te same stawy,
    // te same kolory), inaczej schowane punkty zabrałyby je z obrazu.
    if (s) {
      const nowe = new Map();
      for (const [id, kolor] of stan.trajektorie) {
        const cel = stronaPunktu(id) && stronaPunktu(id) !== s ? lustro(id) : id;
        if (!nowe.has(cel)) nowe.set(cel, kolor);
      }
      stan.trajektorie = nowe;
    }
    // Jedna strona na obrazie — kąty (tabela, wykres, powtórzenia) też z niej.
    if (s && $("#strona").value !== s) {
      $("#strona").value = s;
      $("#strona").dispatchEvent(new Event("change"));
    }
    zmienionoUkryte();
  });
}
rysujWyborPunktow();

// Rozwinięte od razu; zwinięcie zostaje na tym urządzeniu.
const KLUCZ_ZWINIECIA_PUNKTOW = "craftmyplan-ruch-punkty-zwiniete";
try { if (localStorage.getItem(KLUCZ_ZWINIECIA_PUNKTOW) === "1") $("#punkty-obrazu").open = false; } catch { /* bez pamięci */ }
$("#punkty-obrazu").addEventListener("toggle", () => {
  try {
    if ($("#punkty-obrazu").open) localStorage.removeItem(KLUCZ_ZWINIECIA_PUNKTOW);
    else localStorage.setItem(KLUCZ_ZWINIECIA_PUNKTOW, "1");
  } catch { /* bez pamięci */ }
});

/* ── powtórzenia ────────────────────────────────────────────────── */

function rysujPowtorzenia(katy) {
  const p = profil();
  const panel = $("#panel-powtorzen");
  panel.classList.toggle("ukryty", !p.powtorzenia);
  if (!p.powtorzenia) {
    stan.podsumowanie = [];
    rysujMiarySrodka([]);
    return;
  }
  const tabela = $("#tabela-powtorzen");
  if (p.tabela) return rysujPowtorzeniaMiar(p, katy);
  usunSlownikMiar($("#tabela-powtorzen"), $("#opis-powtorzen"));
  const podsumowanie = p.podsumowanie(stan.sesja, katy, strona(), stan.powtorzenia);
  stan.podsumowanie = podsumowanie;
  const st = (m) => (m ? `${liczba(m.wartosc)}°` : "—");
  /*
   * Kąty dwa razy (trener, 23.10.2026): największe w całym ruchu — jak dotąd
   * — i w najgłębszym punkcie, czyli tam, gdzie w pracy magisterskiej
   * „sczytywał zakresy w stawach” (biodro najniżej). Dwa wiersze na
   * powtórzenie, te same kolumny jedna pod drugą — tabela mieści się obok
   * filmu, a wartości da się porównać wzrokiem. Nazwy pełne, bez „stopa”
   * zamiast zgięcia grzbietowego stawu skokowego.
   */
  const procent = (v) => (v === null || v === undefined ? "—" : `${liczba(v)}%`);
  const czasy = [
    ["ruch", (r) => sekundy(r.czas * 1000)],
    ["w dół", (r) => sekundy(r.zejscie * 1000)],
    ["w górę", (r) => sekundy(r.wstawanie * 1000)],
  ];
  const katyKolumny = [
    ["zgięcie kolana", "kolano"], ["zgięcie biodra", "biodro"],
    ["zgięcie grzbietowe stawu skokowego", "skokowy"], ["pochylenie tułowia", "tulow"],
  ];
  const wDole = [
    ["biodro względem kolana", (r) => (r.glebokosc === null ? "—"
      : `${r.glebokosc > 0 ? "pod" : "nad"} ${liczba(Math.abs(r.glebokosc))}%`)],
    // 13.11.2026: nachylenie uda w stopniach — 0° = równolegle.
    ["udo względem poziomu", (r) => (r.udoDoPoziomu === null || r.udoDoPoziomu === undefined ? "—"
      : `${liczba(Math.abs(r.udoDoPoziomu))}° ${r.udoDoPoziomu >= 0 ? "pod" : "nad"}`)],
    ["rozstaw kolan do stóp", (r) => (r.kolanaDoStop === null ? "—" : liczba(r.kolanaDoStop, 2))],
    ...(stan.srodek ? [[`środek ciężkości ${konczynySrodka() === "obie" ? "między stopami" : "nad stopą"}`,
      (r) => procent(stan.srodek.wzgledemGladkie[r.dol])]] : []),
  ];
  // Czasy w wierszu nad kątami — osiem kolumn zamiast dwunastu mieści się obok filmu i na iPadzie.
  const liczbaKolumn = 1 + katyKolumny.length + wDole.length;
  const naglowek = el("tr");
  for (const nazwa of ["", ...katyKolumny.map(([n]) => n), ...wDole.map(([n]) => n)]) {
    naglowek.append(el("th", "liczba", nazwa));
  }
  const wiersze = podsumowanie.flatMap((r) => {
    const doDolu = () => { zatrzymaj(); pokazKlatke(r.dol); };
    const opis = el("tr", "klikalny wiersz-powtorzenia");
    const maks = el("tr", "klikalny wiersz-maks");
    const dol = el("tr", "klikalny wiersz-dol");
    for (const w of [opis, maks, dol]) {
      w.title = "Pokaż najgłębszy punkt tego powtórzenia";
      w.addEventListener("click", doDolu);
    }
    const tytul = el("td", "", `Powtórzenie ${r.numer} · ${czasy.map(([n, f]) => `${n} ${f(r)}`).join(" · ")}`);
    tytul.colSpan = liczbaKolumn;
    opis.append(tytul);
    maks.append(el("td", "rodzaj-wiersza", "największe w ruchu"));
    dol.append(el("td", "rodzaj-wiersza", "w najgłębszym punkcie"));
    for (const [, klucz] of katyKolumny) {
      maks.append(el("td", "liczba", st(r[`${klucz}Maks`])));
      dol.append(el("td", "liczba", st(r[`${klucz}Dol`])));
    }
    for (const [, f] of wDole) {
      maks.append(el("td", "liczba", ""));
      dol.append(el("td", "liczba", f(r)));
    }
    // Pozycja w dole jednym zdaniem — pod liczbami tego powtórzenia.
    const slownie = opisDolu(r);
    if (!slownie) return [opis, maks, dol];
    const zdanie = el("tr", "klikalny wiersz-opis-dolu");
    zdanie.title = dol.title;
    zdanie.addEventListener("click", doDolu);
    const td = el("td", "", `W dole: ${slownie}.`);
    td.colSpan = liczbaKolumn;
    zdanie.append(td);
    return [opis, maks, dol, zdanie];
  });
  if (wiersze.length === 0) {
    const w = el("tr");
    const td = el("td", "niepewny", "Nie znalazłem pełnego powtórzenia (zejście i powrót).");
    td.colSpan = liczbaKolumn;
    w.append(td);
    wiersze.push(w);
  }
  tabela.replaceChildren(naglowek, ...wiersze);
  $("#opis-powtorzen").textContent = `Strona ${strona() === "L" ? "lewa" : "prawa"}, kąty ${stan.uklad === "3d" ? "3D" : "2D"}. `
    + "„Największe w ruchu” — najwięcej, ile było w powtórzeniu (każdy kąt w swojej klatce). "
    + "„W najgłębszym punkcie” — wszystko z jednej klatki: tej, w której biodro jest najniżej na obrazie "
    + "(jak krętarz najbliżej podłoża); wiersz przenosi do niej. "
    + "Biodro względem kolana: o ile biodro jest niżej („pod”) albo wyżej („nad”) niż kolano, w % długości uda — "
    + "„pod” = poniżej równoległej. "
    + "Rozstaw kolan do stóp: odległość kolan do odległości stawów skokowych, tylko przy ujęciu z przodu "
    + "(z boku kolana się nakrywają — wtedy „—”); poniżej 1 = kolana do środka, powyżej 1 = na zewnątrz."
    + (stan.srodek ? ` Środek ciężkości: ${konczynySrodka() === "obie" ? "lewa stopa 0%, prawa 100%" : "pięta 0%, palce 100%"}`
      + `${stan.srodek.wyniki.uklad ? " — układu (ciało + obciążenie); trzy wyniki osobno w tabeli niżej" : ""}.` : "");
  rysujMiarySrodka(podsumowanie);
}

/** Ćwiczenia z `cwiczenia/` (26.12.2026): kolumny i opisy z profilu. */
function rysujPowtorzeniaMiar(p, katy) {
  // Środek ciężkości tylko z boku — z przodu skala jest między stopami, a nie nad stopą.
  const srodekWKlatce = stan.srodek && konczynySrodka() !== "obie" ? (i) => stan.srodek.wzgledemGladkie[i] ?? null : null;
  stan.podsumowanie = zeSrodkiem(p, p.podsumowanie(stan.sesja, katy, strona(), stan.powtorzenia), srodekWKlatce);
  rysujTabeleMiar({
    tabela: $("#tabela-powtorzen"), opis: $("#opis-powtorzen"), profil: p, powtorzenia: stan.podsumowanie, zeSrodkiem: !!srodekWKlatce,
    doKlatki: (i) => { zatrzymaj(); pokazKlatke(i); }, uwagi: stan.uwagiPowtorzen,
    wstep: `${p.tabela.noga ? "Kąty" : `Strona ${strona() === "L" ? "lewa" : "prawa"}, kąty`} ${stan.uklad === "3d" ? "3D" : "2D"}.`
      + (stan.ujecie === "przod" ? " Ujęcie z przodu: zgięcia są przybliżone, a odległości przód–tył się nie liczą — nagraj z boku."
        : stan.ujecie === "skos" ? " Ujęcie skośne — liczby są przybliżone." : "")
      + (stan.ujecie !== "bok" && stan.uklad !== "3d" ? " Jeśli powtórzeń jest za mało, przełącz „Kąty” na 3D." : ""),
  });
  rysujMiarySrodka(stan.podsumowanie);
}

/* ── środek ciężkości ───────────────────────────────────────────── */

// Trener, 23.10.2026: „dodajmy możliwość analizy środka ciężkości metodą
// segmentową — De Leva razem z rozróżnieniem na płeć, plus wygładzenie”.
// Ustawienia z pól panelu; zapisują się w analizie (JSON) — po ponownym
// otwarciu wynik jest ten sam.
function ustawieniaSrodka() {
  const liczbaPola = (sel) => {
    const v = Number(String($(sel).value).replace(",", "."));
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  const pasmoPola = (sel) => {
    const v = Number(String($(sel).value).replace(",", "."));
    return Number.isFinite(v) ? v : NaN;
  };
  return {
    model: MODELE_SRODKA[$("#model-srodka").value] ? $("#model-srodka").value : null,
    obciazenieKg: liczbaPola("#obciazenie-kg") ?? 0,
    miejsce: $("#miejsce-obciazenia").value,
    masaCiala: liczbaPola("#masa-ciala"),
    wygladzanie: $("#wygladzanie-srodka").checked,
    pasmo: pasmoZUstawien([pasmoPola("#pasmo-od"), pasmoPola("#pasmo-do")]),
    // Poprawka perspektywy końca gryfu (27.10.2026) — liczby jak wpisane; sens sprawdza `perspektywaZUstawien`.
    perspektywa: $("#perspektywa-wlaczona").checked
      ? { odlegloscKameryM: liczbaPola("#odleglosc-kamery"), dlugoscGryfuM: liczbaPola("#dlugosc-gryfu") ?? DLUGOSC_GRYFU_M }
      : null,
  };
}

const MIEJSCA = ["sztanga", "barki", "dlonie"];
const OPIS_MIEJSCA = { sztanga: "na sztandze (koniec gryfu)", barki: "na barkach", dlonie: "w dłoniach" };

function wpiszUstawieniaSrodka(u) {
  $("#model-srodka").value = u?.model && MODELE_SRODKA[u.model] ? u.model : "";
  $("#obciazenie-kg").value = String(u?.obciazenieKg ?? 0);
  // Bez zapisanego miejsca: sztanga, gdy analiza ma jej punkt (trener, 24.10.2026: „domyślne, gdy punkt sztangi istnieje”).
  $("#miejsce-obciazenia").value = MIEJSCA.includes(u?.miejsce) ? u.miejsce
    : stan.sesja && maSztange(stan.sesja) ? "sztanga" : domyslneMiejsce();
  stan.miejsceTrenera = !["sztanga", domyslneMiejsce()].includes($("#miejsce-obciazenia").value);
  $("#masa-ciala").value = u?.masaCiala ? String(u.masaCiala) : "";
  $("#wygladzanie-srodka").checked = u?.wygladzanie !== false;
  const [od, doP] = pasmoZUstawien(u?.pasmo);
  $("#pasmo-od").value = String(od);
  $("#pasmo-do").value = String(doP);
  $("#perspektywa-wlaczona").checked = !!u?.perspektywa;
  $("#odleglosc-kamery").value = u?.perspektywa?.odlegloscKameryM ? String(u.perspektywa.odlegloscKameryM) : "";
  $("#dlugosc-gryfu").value = String(u?.perspektywa?.dlugoscGryfuM ?? DLUGOSC_GRYFU_M);
  if (u?.perspektywa) $("#ustawienia-perspektywy").open = true;
  // Analiza z obciążeniem — pola od razu widać.
  if (u?.obciazenieKg > 0) $("#obciazenie-srodka").open = true;
  rysujOpisObciazenia();
}

// „60 kg”, „62,5 kg” — bez „,0” przy pełnych kilogramach.
const kg = (v) => liczba(v, Number.isInteger(v) ? 0 : 1);

function rysujOpisObciazenia() {
  const u = ustawieniaSrodka();
  $("#opis-obciazenia").textContent = u.obciazenieKg > 0
    ? `${kg(u.obciazenieKg)} kg ${OPIS_MIEJSCA[u.miejsce] ?? OPIS_MIEJSCA.barki}`
      + (u.masaCiala ? ` · masa ciała ${kg(u.masaCiala)} kg` : " · brak masy ciała")
    : "bez obciążenia";
}

// Z boku dalsza ręka i noga są zasłonięte — liczymy stronę z „Strona ciała”
// podwójnie; z przodu i ze skosu — obie strony.
const konczynySrodka = () => (stan.ujecie === "bok" ? strona() : "obie");

/** Droga wyniku na obrazie (0–1), z serii wygładzonej. */
function drogaWyniku(w) {
  if (!w) return null;
  const { szerokosc, wysokosc } = stan.sesja.wideo;
  return w.xGladkie.map((x, i) => (x === null || w.yGladkie[i] === null ? null : { x: x / szerokosc, y: w.yGladkie[i] / wysokosc }));
}

function przeliczSrodek() {
  const s = stan.sesja;
  if (!s) return;
  const u = ustawieniaSrodka();
  const konczyny = konczynySrodka();
  if (u.model) s.srodekCiezkosci = { ...u, konczyny };
  else delete s.srodekCiezkosci;
  stan.srodek = null;
  stan.drogi = null;
  if (u.model) {
    stan.srodek = srodekSesji(s, {
      model: u.model, konczyny, wygladzanie: u.wygladzanie, fps: fpsSesji(s), perspektywa: u.perspektywa,
      obciazenie: u.obciazenieKg > 0 ? { kg: u.obciazenieKg, masaCiala: u.masaCiala, miejsce: u.miejsce } : null,
    });
    const { wyniki } = stan.srodek;
    stan.drogi = { cialo: drogaWyniku(wyniki.cialo), sztanga: drogaWyniku(wyniki.sztanga), uklad: drogaWyniku(wyniki.uklad) };
  } else if (maSztange(s)) {
    // Bez modelu segmentów — sama droga sztangi, z pewnych klatek.
    const prog = progSesji(s);
    stan.drogi = { sztanga: s.klatki.map((k) => (k.sztanga && pewnySztangi(k.sztanga, prog) ? { x: k.sztanga.x, y: k.sztanga.y } : null)) };
  }
  rysujWykresSrodka();
  rysujOpisSrodka();
  rysujOdczytSrodka();
  rysujWyborModeluSrodka();
  rysujOpisObciazenia();
  rysujPasekSztangi();
  rysujOpisPerspektywy();
  rysujZapis();
}

/** Nagłówek „Perspektywa: …” — czy poprawka działa i z jakimi liczbami. */
function rysujOpisPerspektywy() {
  const u = ustawieniaSrodka();
  const p = perspektywaZUstawien(u.perspektywa);
  $("#ustawienia-perspektywy").classList.toggle("ukryty", !stan.sesja || !maSztange(stan.sesja));
  $("#opis-perspektywy").textContent = !u.perspektywa ? "bez poprawki"
    : p ? `kamera ${liczba(p.odlegloscKameryM, 2).replace(/,?0+$/, "")} m · gryf ${liczba(p.dlugoscGryfuM, 2).replace(/,?0+$/, "")} m`
      : "wpisz odległość kamery (co najmniej metr dalej niż pół gryfu)";
  $("#opis-perspektywy").classList.toggle("niepewny", !!u.perspektywa && !p);
}

// Przy przełączniku „środek ciężkości” widać, czy model jest wybrany.
// Trener, 23.10.2026: „nie widzę środka ciężkości na nagraniu” — przełącznik
// był zaznaczony, ale płeć wybiera się w panelu niżej, a tego nic nie mówiło.
function rysujWyborModeluSrodka() {
  const przycisk = $("#wybierz-model-srodka");
  const model = ustawieniaSrodka().model;
  przycisk.classList.toggle("brak", !model);
  przycisk.textContent = model ? `${MODELE_SRODKA[model].nazwa} · zmień` : "wybierz płeć osoby →";
  przycisk.title = model ? "Zmień model segmentów w panelu „Środek ciężkości”"
    : "Środek ciężkości liczy się po wybraniu płci osoby (modelu segmentów) w panelu „Środek ciężkości”";
}

function pokazPanelSrodka() {
  const panel = $("#panel-srodka");
  panel.scrollIntoView({ behavior: "smooth", block: "center" });
  panel.classList.add("podswietlony");
  setTimeout(() => panel.classList.remove("podswietlony"), 1800);
  $("#model-srodka").focus({ preventScroll: true });
}

/** Środek ciężkości samego ciała na obrazie. Pion do stóp — przy nim, gdy nie ma środka układu. */
function opcjeSrodka() {
  const s = stan.srodek;
  const w = s?.klatki[stan.biezaca];
  if (!w) return null;
  const { szerokosc, wysokosc } = stan.sesja.wideo;
  const i = stan.biezaca;
  const c = s.wyniki.cialo;
  const zUkladem = stan.pokazWyniki.uklad && opcjeUkladu();
  return {
    x: (c.xGladkie[i] ?? w.cialo.x) / szerokosc,
    y: (c.yGladkie[i] ?? w.cialo.y) / wysokosc,
    pewny: w.cialo.pewny,
    podloga: zUkladem ? null : w.stopy.podloga / wysokosc,
    droga: stan.drogi?.cialo,
    biezacy: i,
  };
}

/** Środek ciężkości układu (ciało + obciążenie) — z pionem do stóp. */
function opcjeUkladu() {
  const s = stan.srodek;
  const w = s?.klatki[stan.biezaca];
  const u = s?.wyniki.uklad;
  if (!w || !u || !w.ladunek) return null;
  const { szerokosc, wysokosc } = stan.sesja.wideo;
  const i = stan.biezaca;
  return {
    x: (u.xGladkie[i] ?? w.x) / szerokosc,
    y: (u.yGladkie[i] ?? w.y) / wysokosc,
    pewny: w.pewny,
    podloga: w.stopy.podloga / wysokosc,
    droga: stan.drogi?.uklad,
    biezacy: i,
  };
}

/** Koniec gryfu: na obrazie punkt ze śledzenia (do sprawdzenia, czy trafia), droga — wygładzona. */
function opcjeSztangi() {
  const s = stan.sesja;
  const q = s?.klatki[stan.biezaca]?.sztanga;
  const droga = stan.drogi?.sztanga ?? null;
  if (!q) return droga ? { x: null, droga, biezacy: stan.biezaca } : null;
  // Po poprawce perspektywy — także środek gryfu, z którego liczą się wyniki.
  const p = perspektywaZUstawien(ustawieniaSrodka().perspektywa);
  const { szerokosc, wysokosc } = s.wideo;
  const srodekGryfu = p ? poprawPerspektywe({ x: q.x * szerokosc, y: q.y * wysokosc }, { szerokosc, wysokosc }, p) : null;
  return { x: q.x, y: q.y, pewny: pewnySztangi(q, progSesji(s)), zrodlo: q.zrodlo, droga, biezacy: stan.biezaca,
    poprawiony: srodekGryfu ? { x: srodekGryfu.x / szerokosc, y: srodekGryfu.y / wysokosc } : null };
}

/** Pas śródstopia nad stopą tej klatki — tylko z boku (z przodu skala jest między stopami). */
function opcjePasma() {
  const w = stan.srodek?.klatki[stan.biezaca];
  if (!w?.stopy?.pieta || konczynySrodka() === "obie") return null;
  const { szerokosc, wysokosc } = stan.sesja.wideo;
  const [od, doP] = ustawieniaSrodka().pasmo;
  const { pieta, palce, podloga } = w.stopy;
  if (Math.abs(palce.x - pieta.x) < 5) return null;
  const x = (proc) => (pieta.x + ((palce.x - pieta.x) * proc) / 100) / szerokosc;
  return { od: x(od), do: x(doP), podloga: podloga / wysokosc };
}

const opisSkali = () => (konczynySrodka() === "obie"
  ? ["między stopami", "lewa stopa 0% → prawa 100%"]
  : ["nad stopą", "pięta 0% → palce 100%"]);

function rysujOdczytSrodka() {
  const p = $("#odczyt-srodka");
  const s = stan.srodek;
  if (!stan.sesja) return;
  if (!s) {
    p.textContent = "Wybierz model segmentów (płeć osoby) — środek ciężkości policzy się w każdej klatce.";
    rysujWynikiSrodka();
    return;
  }
  const i = stan.biezaca;
  const w = s.klatki[i];
  p.replaceChildren();
  if (!w) { p.append(`Klatka ${i + 1}: MediaPipe nie znalazł tu sylwetki.`); rysujWynikiSrodka(); return; }
  const v = s.wzgledemGladkie[i] ?? wzgledemStop(w);
  const [gdzie, skala] = opisSkali();
  const u = ustawieniaSrodka();
  p.append(`Klatka ${i + 1}: środek ciężkości ${s.wyniki.uklad ? "układu (ciało + obciążenie) " : ""}${gdzie} `,
    el("strong", null, v === null ? "—" : `${liczba(v)}%`), ` (${skala})`);
  if (!w.cialo.pewny) {
    p.append(el("span", "niepewny", ` · ? niepewny — słabo widoczne punkty części ciała o masie ${liczba(w.niepewnaMasa * 100)}% ciała`));
  } else if (s.wyniki.uklad && !w.pewny) {
    p.append(el("span", "niepewny", " · ? niepewny — w tej klatce nie ma pewnego punktu sztangi"));
  }
  if (u.obciazenieKg > 0 && !u.masaCiala) p.append(el("span", "niepewny", " · podaj masę ciała, żeby doliczyć obciążenie"));
  if (u.obciazenieKg > 0 && u.masaCiala && u.miejsce === "sztanga" && !maSztange(stan.sesja)) {
    p.append(el("span", "niepewny", " · zaznacz koniec gryfu, żeby doliczyć obciążenie w punkcie sztangi"));
  }
  rysujWynikiSrodka();
}

/* Objaśnienia nowych miar (trener, 24.10.2026: „dymek przy każdej nowej mierze — co znaczy i jak to czytać”). */
const WYJASNIENIA = {
  cialo: "Środek ciężkości samego ciała — metoda segmentowa, model z listy wyżej. Bez sztangi. "
    + "W % stopy: pięta 0%, palce 100%.",
  sztanga: "Koniec gryfu na obrazie — tor sztangi. Śledzony klatka po klatce od punktu, który zaznaczyłeś. "
    + "W % stopy: nad którym miejscem stopy jest koniec gryfu. Czerwony pierścień na filmie ma siedzieć na końcu gryfu — jeśli ucieka, popraw go.",
  uklad: "Wspólny środek ciężkości ciała i sztangi: średnia ważona masą ciała i kilogramami na gryfie (sztanga w punkcie końca gryfu). "
    + "To on decyduje o równowadze: w pasie śródstopia ciężar jest nad środkiem stopy. High bar i low bar dają tu inny wynik, bo gryf leży w innym miejscu.",
  pasmo: "Pas śródstopia — stały, od pięty liczony w % długości stopy (domyślnie 40–60%; zmienisz w polach). "
    + "Na filmie zielony pas nad stopą, na wykresie — tło. Środek ciężkości układu w pasie = ciężar nad środkiem stopy.",
  start: "Położenie w pierwszej klatce powtórzenia (osoba jeszcze stoi przed zejściem). W % stopy: pięta 0%, palce 100%. "
    + "W dymku przy liczbie — piksele od pięty.",
  doPalcow: "O ile najdalej przesunął się w stronę palców w czasie zejścia, licząc od położenia na początku — w punktach % stopy. "
    + "„kl. 34” — klatka, w której to było (kliknij, żeby ją zobaczyć). Duża wartość = ciężar ucieka na palce.",
  wDole: "Położenie w najgłębszym punkcie — w klatce, w której biodro jest najniżej (ta sama, co kąty „w najgłębszym punkcie”).",
  zakres: "Różnica między położeniem najbardziej z przodu i najbardziej z tyłu w całym powtórzeniu, w punktach % stopy. "
    + "Mniej = mniejsze kołysanie przód–tył.",
  zakresDol: "Zakres przód–tył tylko w zejściu (od początku do najgłębszego punktu).",
  zakresGora: "Zakres przód–tył tylko we wstawaniu (od najgłębszego punktu do końca powtórzenia).",
  wPasmie: "Ile % czasu powtórzenia ten punkt był w pasie śródstopia. Klatki „?” się nie liczą. "
    + "Najważniejsze dla środka ciężkości układu: 100% = cały czas nad środkiem stopy.",
  niepewne: "Kreski pod wykresem — klatki „?”: program nie był pewny, gdzie jest gryf (zasłonięty, rozmazany, poza kadrem). "
    + "Nie wchodzą do wyników.",
};

const KOLOR_WYNIKU = { cialo: "var(--srodek)", sztanga: "var(--sztanga)", uklad: "var(--uklad)" };
const BLADY_WYNIKU = { cialo: "var(--srodek-blady)", sztanga: "var(--sztanga-blada)", uklad: "var(--uklad-blady)" };

/** Trzy wyniki z wartością w bieżącej klatce i polem „pokaż” — legenda obrazu i wykresu. */
function rysujWynikiSrodka() {
  const kontener = $("#wyniki-srodka");
  const s = stan.srodek;
  const dostepne = s ? WYNIKI.filter(({ id }) => s.wyniki[id]) : [];
  // Jeden wynik (samo ciało) — legenda niepotrzebna, odczyt wyżej mówi wszystko.
  kontener.classList.toggle("ukryty", dostepne.length < 2);
  if (dostepne.length < 2) return;
  const i = stan.biezaca;
  kontener.replaceChildren(...dostepne.map(({ id, krotko }) => {
    const w = s.wyniki[id];
    const v = w.wzgledemGladkie[i] ?? w.wzgledem[i];
    const etykieta = el("label", "wynik-srodka");
    etykieta.dataset.wynik = id;
    const pole = el("input");
    pole.type = "checkbox";
    pole.checked = stan.pokazWyniki[id];
    pole.addEventListener("change", () => {
      stan.pokazWyniki[id] = pole.checked;
      rysujWykresSrodka();
      rysuj();
    });
    const znak = el("span", `znak-wyniku znak-${id}`);
    etykieta.append(pole, znak, `${krotko} `, el("strong", null, v === null || v === undefined ? "?" : `${liczba(v)}%`));
    const pozycja = el("span", "pozycja-wyniku");
    pozycja.append(etykieta, info(WYJASNIENIA[id]));
    return pozycja;
  }));
  if (konczynySrodka() !== "obie" && !bezPasma()) {
    const pasmo = el("span", "pozycja-wyniku");
    const [od, doP] = ustawieniaSrodka().pasmo;
    pasmo.append(el("span", "znak-wyniku znak-pasma"), `śródstopie ${liczba(od)}–${liczba(doP)}%`, info(WYJASNIENIA.pasmo));
    kontener.append(pasmo);
  }
}

function rysujOpisSrodka() {
  const u = ustawieniaSrodka();
  const konczyny = konczynySrodka();
  const czesci = [
    "Metoda segmentowa: środek ciężkości każdej części ciała (głowa, tułów, ramiona, przedramiona, dłonie, uda, podudzia, stopy)"
      + " z punktów MediaPipe, a potem średnia ważona ich masą — w każdej klatce.",
  ];
  if (u.model) {
    czesci.push(`${MODELE_SRODKA[u.model].nazwa}.`);
    czesci.push(konczyny === "obie"
      ? "Ujęcie z przodu albo skośne — obie strony ciała osobno; wynik to położenie między stopami."
      : `Ujęcie z boku — strona ${konczyny === "L" ? "lewa" : "prawa"} (pole „Strona ciała”) liczona podwójnie, bo dalsza ręka`
        + " i noga są zasłonięte; wynik to położenie nad stopą.");
    czesci.push("Przybliżenia: punkty MediaPipe zamiast środków stawów, głowa — środek uszu, tułów — od środka barków do środka bioder.");
    if (u.wygladzanie) czesci.push("Wygładzanie: filtr Butterwortha 6 Hz w przód i w tył (bez przesunięcia w czasie); blada linia — bez wygładzania.");
    if (u.obciazenieKg > 0) {
      czesci.push(u.masaCiala
        ? `Obciążenie ${kg(u.obciazenieKg)} kg ${OPIS_MIEJSCA[u.miejsce] ?? OPIS_MIEJSCA.barki} doliczone do ${kg(u.masaCiala)} kg masy ciała`
          + " — to środek ciężkości układu (ciało + obciążenie); środek samego ciała liczy się obok."
        : "Obciążenie nie jest doliczone — brakuje masy ciała.");
    }
    if (maSztange(stan.sesja)) {
      czesci.push("Sztanga: koniec gryfu śledzony na obrazie od punktu, który zaznaczyłeś; w % stopy tak samo jak środek ciężkości."
        + " Na filmie i na wykresie: ciało — niebieski, sztanga — czerwony, układ — zielony.");
      const p = perspektywaZUstawien(u.perspektywa);
      czesci.push(p
        ? `Poprawka perspektywy: punkt sztangi przesunięty z końca gryfu na jego środek — kamera ${liczba(p.odlegloscKameryM, 2)} m,`
          + ` gryf ${liczba(p.dlugoscGryfuM, 2)} m (odległość od środka kadru × (D − L/2) / D).`
        : "Bez poprawki perspektywy: koniec gryfu jest bliżej kamery niż ciało, więc daleko od środka kadru wychodzi przesunięty"
          + " (poprawka w „Perspektywa”).");
    }
    czesci.push("„?” — klatka niepewna: słabo widoczne punkty części ciała o łącznej masie ponad 10% ciała (albo, dla sztangi i układu,"
      + " niepewny punkt sztangi).");
  }
  $("#opis-srodka").textContent = czesci.join(" ");
}

function rysujWykresSrodka() {
  const kontener = $("#wykres-srodka");
  const s = stan.srodek;
  kontener.classList.toggle("ukryty", !s);
  if (!s) return;
  const [gdzie] = opisSkali();
  const wygladzanie = ustawieniaSrodka().wygladzanie;
  const dostepne = WYNIKI.filter(({ id }) => s.wyniki[id]);
  const jeden = dostepne.length === 1;
  const serie = [];
  for (const { id, nazwa, krotko } of dostepne) {
    if (!stan.pokazWyniki[id] && !jeden) continue;
    const w = s.wyniki[id];
    if (wygladzanie) serie.push({ id: `${id}-surowy`, nazwa: jeden ? "bez wygładzania" : `${krotko} — bez wygładzania`, krotko: "", kolor: BLADY_WYNIKU[id], wartosci: w.wzgledem });
    serie.push({ id, nazwa: jeden ? `środek ciężkości ${gdzie}` : nazwa, krotko: jeden ? "ŚC" : krotko, kolor: KOLOR_WYNIKU[id], wartosci: w.wzgledemGladkie });
  }
  const zgubione = maSztange(stan.sesja) ? podsumowanieSledzenia(stan.sesja).zgubione : [];
  const [od, doP] = ustawieniaSrodka().pasmo;
  const dane = {
    czasy: stan.sesja.klatki.map((k) => k.t), serie, powtorzenia: stan.powtorzenia, biezaca: stan.biezaca,
    naWybor: (i) => { zatrzymaj(); pokazKlatke(i); },
    jednostka: "%", krokSiatki: 25, zakres: [0, 100], opis: "Środek ciężkości w czasie",
    pasy: konczynySrodka() === "obie" || bezPasma() ? [] : [{ od, do: doP, opis: "śródstopie" }],
    znaczniki: zgubione.length ? [{ indeksy: zgubione, klasa: "wykres-znacznik-sztangi", opis: "klatki „?” — sztanga niepewna" }] : [],
  };
  if (stan.wykresSrodka) stan.wykresSrodka.odswiez(dane);
  else stan.wykresSrodka = wykresKatow(kontener, dane);
}

for (const [pole, zdarzenie] of [["#model-srodka", "change"], ["#obciazenie-kg", "input"], ["#miejsce-obciazenia", "change"],
  ["#masa-ciala", "input"], ["#wygladzanie-srodka", "change"], ["#pasmo-od", "input"], ["#pasmo-do", "input"],
  ["#perspektywa-wlaczona", "change"], ["#odleglosc-kamery", "input"], ["#dlugosc-gryfu", "input"]]) {
  $(pole).addEventListener(zdarzenie, () => {
    if (pole === "#miejsce-obciazenia") stan.miejsceTrenera = true;
    if (!stan.sesja) return;
    przeliczSrodek();
    rysujPowtorzenia(katyUkladu());
    rysuj();
  });
}
$("#pokaz-srodek").addEventListener("change", (e) => {
  stan.pokazSrodek = e.target.checked;
  // Zaznaczony bez modelu — od razu tam, gdzie się go wybiera.
  if (stan.pokazSrodek && !ustawieniaSrodka().model) pokazPanelSrodka();
  rysuj();
});
$("#wybierz-model-srodka").addEventListener("click", pokazPanelSrodka);

/* ── sztanga: zaznaczenie, poprawki, ponowne śledzenie (24.10.2026) ── */

// Trener: „przeciągnięcie punktu na dowolnej klatce robi z niej punkt
// kontrolny, a śledzenie przelicza się od niego do przodu”.

function rysujPasekSztangi() {
  const s = stan.sesja;
  if (!s) return;
  const jest = maSztange(s);
  const p = jest ? podsumowanieSledzenia(s) : null;
  const k = s.klatki[stan.biezaca];
  $("#opis-sztangi").textContent = !jest ? "Sztanga: nie zaznaczona"
    : `Sztanga: pewna w ${p.pewnych} z ${p.klatek} klatek`
      + (p.zgubione.length ? ` · ${p.zgubione.length} × „?”` : "")
      + (p.kontrolne.length > 1 ? ` · poprawek: ${p.kontrolne.length - 1}` : "");
  const przycisk = $("#zaznacz-sztange");
  przycisk.textContent = stan.trybSztangi ? "Gotowe" : jest ? "Popraw sztangę" : "Zaznacz koniec gryfu";
  przycisk.classList.toggle("aktywny", stan.trybSztangi);
  przycisk.disabled = !!stan.sledzenie;
  $("#nastepna-niepewna").classList.toggle("ukryty", !p?.zgubione.length);
  $("#cofnij-korekte").classList.toggle("ukryty", !(stan.maWideo && k?.sztanga?.zrodlo === ZRODLA_PUNKTU.korekta
    && p?.kontrolne[0] !== stan.biezaca));
  $("#ustawienia-sledzenia").classList.toggle("ukryty", !jest);
  $("#opis-trybu-sledzenia").textContent = TRYBY_SLEDZENIA[s.sztanga?.tryb]?.nazwa ?? TRYBY_SLEDZENIA.wzorzec.nazwa;
  const instrukcja = $("#instrukcja-sztangi");
  instrukcja.classList.toggle("ukryty", !stan.trybSztangi);
  instrukcja.textContent = !jest
    ? "Dotknij środka końca gryfu na tej klatce (najlepiej na klatce 1). Przytrzymaj i przesuń, żeby trafić dokładnie — w rogu obrazu widać powiększenie."
    : "Przeciągnij czerwony pierścień na koniec gryfu na tej klatce. Po puszczeniu ta klatka staje się punktem kontrolnym (biała obwódka),"
      + ` a sztanga śledzi się od niej od nowa${stan.maWideo ? "" : " — bez filmu zmienia się tylko ta klatka"}.`
      + " Przechodź klatki strzałkami i poprawiaj, gdzie trzeba; „Gotowe” kończy.";
}

function ustawTrybSztangi(wlaczony) {
  stan.trybSztangi = wlaczony && !!stan.sesja;
  if (stan.trybSztangi) ustawTrybSugestii(false);
  $("#scena").classList.toggle("tryb-sztangi", stan.trybSztangi);
  if (!stan.sesja) return;
  rysujPasekSztangi();
  rysuj();
}

const ograniczJeden = (v) => Math.min(1, Math.max(0, v));

/** Punkt kontrolny w bieżącej klatce — postawiony palcem (pewność 1, źródło „korekta”). */
function ustawPunktSztangi(x, y) {
  const k = stan.sesja.klatki[stan.biezaca];
  k.sztanga = { x: Math.round(ograniczJeden(x) * 1e5) / 1e5, y: Math.round(ograniczJeden(y) * 1e5) / 1e5, pewnosc: 1, zrodlo: ZRODLA_PUNKTU.korekta };
  stan.lupa = { x: ograniczJeden(x), y: ograniczJeden(y) };
  rysuj();
}

async function poKorekcieSztangi(i) {
  const s = stan.sesja;
  if (!s.sztanga) {
    s.sztanga = ustawieniaSledzenia($("#tryb-sledzenia-analizy").value);
    // Pierwsze zaznaczenie — obciążenie przechodzi na punkt sztangi.
    $("#miejsce-obciazenia").value = "sztanga";
  }
  if (stan.maWideo) await sledzOdKlatki(i);
  else komunikat("Bez filmu poprawka zmienia tylko tę klatkę. Dołącz film („Zapis”), żeby śledzenie policzyło się od niej dalej.", { informacja: true });
  odswiezPoSztandze();
}

function odswiezPoSztandze() {
  przeliczSrodek();
  rysujPowtorzenia(katyUkladu());
  rysuj();
  odswiezPanele();
}

/**
 * Śledzenie od klatki `k` (punkt kontrolny) do następnego punktu kontrolnego —
 * przejście przez film bez MediaPipe. Klatki w tym odcinku dostają nowe punkty;
 * te, których przejście nie trafiło, zostają bez punktu (nie ze starym).
 * `true` — doszło do końca (nie przerwane, bez błędu).
 */
async function sledzOdKlatki(k) {
  const s = stan.sesja;
  const punkt = s.klatki[k]?.sztanga;
  if (!stan.maWideo || !punkt) return false;
  zatrzymaj();
  const koniec = nastepnyPunktKontrolny(s.klatki, k);
  for (let j = k + 1; j < koniec; j++) delete s.klatki[j].sztanga;
  const sledzenie = utworzSledzenie({ tryb: s.sztanga?.tryb ?? "wzorzec", parametry: s.sztanga?.parametry });
  const krok = 1000 / fpsSesji(s);
  const doSekundy = koniec < s.klatki.length ? (s.klatki[koniec - 1].t + s.klatki[koniec].t) / 2000 : Infinity;
  let wystartowalo = false;
  let ostatnia = k;
  let blad = null;
  stan.sledzenie = { przerwij: false };
  $("#postep-sztangi").classList.remove("ukryty");
  $("#pasek-postepu-sztangi").value = 0;
  rysujPasekSztangi();
  const ile = Math.max(1, koniec - k - 1);
  try {
    await przejdzFilm(wideo, {
      maksFps: s.analiza?.maksFps ?? null,
      odczyt: true,
      od: { sekundy: chwilaKlatki(s, k) / 1000, tMs: s.klatki[k].t },
      doSekundy,
      naObraz: (tMs, _plotno, obraz) => {
        if (blad) return;
        if (!wystartowalo) {
          wystartowalo = true;
          const w = sledzenie.start(obraz, punkt.x * obraz.szerokosc, punkt.y * obraz.wysokosc);
          if (w.blad) { blad = w.blad; stan.sledzenie.przerwij = true; return; }
          // Naklejka — punkt kontrolny na jej środku, tam, gdzie dalej idzie śledzenie.
          s.klatki[k].sztanga = punktDoZapisu(w, obraz.szerokosc, obraz.wysokosc, ZRODLA_PUNKTU.korekta);
          return;
        }
        const wynik = sledzenie.krok(obraz);
        const j = klatkaDlaCzasu(s.klatki, tMs);
        if (j <= ostatnia || j >= koniec || Math.abs(s.klatki[j].t - tMs) > krok / 2) return;
        s.klatki[j].sztanga = punktDoZapisu(wynik, obraz.szerokosc, obraz.wysokosc);
        ostatnia = j;
        $("#pasek-postepu-sztangi").value = (j - k) / ile;
        $("#opis-postepu-sztangi").textContent = `Śledzę sztangę: klatka ${j + 1} z ${koniec}`;
      },
      przerwano: () => stan.sledzenie?.przerwij,
    });
  } catch (e) {
    blad = e.message;
  }
  const przerwane = !!stan.sledzenie?.przerwij;
  stan.sledzenie = null;
  $("#postep-sztangi").classList.add("ukryty");
  if (blad) komunikat(`Śledzenie sztangi: ${blad}`);
  else if (przerwane) komunikat(`Śledzenie przerwane na klatce ${ostatnia + 1} — dalej sztanga nie ma punktu.`, { informacja: true });
  await pokazKlatke(k);
  return !blad && !przerwane;
}

/** Cały film od nowa — od każdego punktu kontrolnego po kolei (zaznaczenie i poprawki zostają). */
async function sledzOdNowa() {
  const s = stan.sesja;
  if (!s || stan.sledzenie) return;
  if (!stan.maWideo) {
    komunikat("Śledzenie od nowa potrzebuje filmu — dołącz go w „Zapis”.");
    return;
  }
  for (const c of podsumowanieSledzenia(s).kontrolne) if (!(await sledzOdKlatki(c))) break;
  odswiezPoSztandze();
}

$("#zaznacz-sztange").addEventListener("click", () => {
  if (!stan.sesja || stan.sledzenie) return;
  if (stan.trybSztangi) return ustawTrybSztangi(false);
  zatrzymaj();
  if (!maSztange(stan.sesja)) pokazKlatke(0);
  ustawTrybSztangi(true);
});
$("#nastepna-niepewna").addEventListener("click", () => {
  if (!stan.sesja) return;
  const { zgubione } = podsumowanieSledzenia(stan.sesja);
  if (!zgubione.length) return;
  zatrzymaj();
  pokazKlatke(zgubione.find((i) => i > stan.biezaca) ?? zgubione[0]);
});
$("#cofnij-korekte").addEventListener("click", async () => {
  const s = stan.sesja;
  const i = stan.biezaca;
  const k = s?.klatki[i];
  if (!k?.sztanga || k.sztanga.zrodlo !== ZRODLA_PUNKTU.korekta || !stan.maWideo || stan.sledzenie) return;
  const wczesniejsze = podsumowanieSledzenia(s).kontrolne.filter((c) => c < i);
  if (!wczesniejsze.length) return;
  k.sztanga.zrodlo = ZRODLA_PUNKTU.sledzenie;
  await sledzOdKlatki(wczesniejsze[wczesniejsze.length - 1]);
  await pokazKlatke(i);
  odswiezPoSztandze();
});
$("#tryb-sledzenia-analizy").addEventListener("change", async (e) => {
  const s = stan.sesja;
  if (!s) return;
  if (!maSztange(s)) { if (s.sztanga) Object.assign(s.sztanga, ustawieniaSledzenia(e.target.value)); return; }
  if (!stan.maWideo) {
    e.target.value = s.sztanga?.tryb ?? "wzorzec";
    komunikat("Zmiana sposobu śledzenia potrzebuje filmu — dołącz go w „Zapis”.");
    return;
  }
  Object.assign(s.sztanga, ustawieniaSledzenia(e.target.value));
  await sledzOdNowa();
});
$("#sledz-od-nowa").addEventListener("click", sledzOdNowa);
$("#przerwij-sztange").addEventListener("click", () => { if (stan.sledzenie) stan.sledzenie.przerwij = true; });

/* ── dymki z objaśnieniami (24.10.2026) ─────────────────────────── */

// Najechanie (komputer) albo dotknięcie (iPad, telefon) „i” przy mierze.
const dymek = el("div", "dymek ukryty");
dymek.setAttribute("role", "tooltip");
document.body.append(dymek);
let dymekDla = null;
let dymekPrzypiety = false;   // otwarty dotknięciem/kliknięciem — nie znika po zjechaniu myszą

function info(tekst, etykieta = "Co to znaczy?") {
  const b = el("button", "info", "i");
  b.type = "button";
  b.dataset.dymek = tekst;
  b.setAttribute("aria-label", `${etykieta} ${tekst}`);
  return b;
}

function pokazDymek(b) {
  dymek.textContent = b.dataset.dymek;
  dymek.classList.remove("ukryty");
  const r = b.getBoundingClientRect();
  const szer = Math.min(280, window.innerWidth - 16);
  dymek.style.width = `${szer}px`;
  dymek.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - szer / 2, window.innerWidth - szer - 8)) + window.scrollX}px`;
  dymek.style.top = `${r.bottom + 6 + window.scrollY}px`;
  dymekDla = b;
}
function ukryjDymek() {
  dymek.classList.add("ukryty");
  dymekDla = null;
  dymekPrzypiety = false;
}
// W fazie przechwytywania — „i” w klikalnym wierszu tabeli nie przenosi do klatki.
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("button.info");
  if (b) {
    e.stopPropagation();
    e.preventDefault();
    // Drugie kliknięcie zamyka; pierwsze (także po najechaniu myszą) — przypina.
    if (dymekDla === b && dymekPrzypiety) ukryjDymek();
    else {
      pokazDymek(b);
      dymekPrzypiety = true;
    }
    return;
  }
  if (!e.target.closest?.(".dymek")) ukryjDymek();
}, true);
if (window.matchMedia?.("(hover: hover)").matches) {
  document.addEventListener("mouseover", (e) => {
    const b = e.target.closest?.("button.info");
    if (b && dymekDla !== b && !dymekPrzypiety) pokazDymek(b);
  });
  document.addEventListener("mouseout", (e) => {
    const b = e.target.closest?.("button.info");
    if (b && !b.contains(e.relatedTarget) && !dymekPrzypiety) ukryjDymek();
  });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") ukryjDymek(); });

/* ── miary środka ciężkości i sztangi w powtórzeniach (24.10.2026) ── */

/**
 * Trzy wyniki w każdym powtórzeniu: na początku, najdalej w stronę palców
 * w zejściu, w najgłębszym punkcie, zakres przód–tył (cały, w dół, w górę),
 * czas w śródstopiu. Wartości w % stopy, piksele w dymku przy liczbie.
 */
function rysujMiarySrodka(podsumowanie) {
  // Tędy przechodzi każde przeliczenie powtórzeń i środka ciężkości — wskazówki liczą się z tych samych liczb.
  wskazowkiEkran?.odswiez(podsumowanie);
  const panel = $("#panel-miar-srodka");
  const s = stan.srodek;
  // „Zejście”, „wstawanie” i „najgłębszy punkt” to przysiad — inne ćwiczenia mają środek ciężkości w swojej tabeli powtórzeń.
  const pokaz = !!s && !!profil().powtorzenia && !profil().tabela && podsumowanie.length > 0;
  panel.classList.toggle("ukryty", !pokaz);
  // CSV powtórzeń także bez środka ciężkości — niesie pozycję w dole (13.11.2026).
  $("#pobierz-csv-powtorzen").classList.toggle("ukryty", !(profil().powtorzenia && podsumowanie.length > 0));
  if (!pokaz) return;
  const u = ustawieniaSrodka();
  const zBoku = konczynySrodka() !== "obie";
  const miary = miarySrodkaPowtorzen(s.wyniki, podsumowanie, { pasmo: u.pasmo, gladkie: u.wygladzanie });
  const proc = (v, znak = false) => (v === null || v === undefined ? "—" : `${znak && v > 0 ? "+" : ""}${liczba(v, 1)}%`);
  const px = (v, opis) => (v === null || v === undefined ? "" : `${liczba(v)} px${opis ? ` ${opis}` : ""}`);
  const doKlatki = (i) => () => { zatrzymaj(); pokazKlatke(i); };
  const kolumny = [
    ["na początku", WYJASNIENIA.start, (m) => [proc(m.start?.proc), px(m.start?.px, "od pięty"), m.start?.klatka]],
    ["najdalej w stronę palców (w dół)", WYJASNIENIA.doPalcow,
      (m) => [m.doPalcow ? `${proc(m.doPalcow.proc, true)} · kl. ${m.doPalcow.klatka + 1}` : "—",
        m.doPalcow ? `${px(m.doPalcow.px)} dalej niż na początku; położenie ${proc(m.doPalcow.polozenieProc)}` : "", m.doPalcow?.klatka]],
    ["w najgłębszym punkcie", WYJASNIENIA.wDole, (m) => [proc(m.wDole?.proc), px(m.wDole?.px, "od pięty"), m.wDole?.klatka]],
    ["zakres przód–tył", WYJASNIENIA.zakres, (m) => [proc(m.zakres.proc), px(m.zakres.px)]],
    ["zakres w dół", WYJASNIENIA.zakresDol, (m) => [proc(m.zakresZejscie.proc), px(m.zakresZejscie.px)]],
    ["zakres w górę", WYJASNIENIA.zakresGora, (m) => [proc(m.zakresWstawanie.proc), px(m.zakresWstawanie.px)]],
    ["czas w śródstopiu", WYJASNIENIA.wPasmie, (m) => [zBoku ? proc(m.wPasmie) : "—",
      zBoku ? `${m.klatekZWynikiem} z ${m.klatekWPowtorzeniu} klatek z wynikiem` : "tylko w ujęciu z boku"]],
  ];
  const naglowek = el("tr");
  naglowek.append(el("th", null, ""));
  for (const [nazwa, wyjasnienie] of kolumny) {
    const th = el("th", "liczba");
    th.append(nazwa, info(wyjasnienie));
    naglowek.append(th);
  }
  const wiersze = miary.flatMap((r) => {
    const opis = el("tr", "klikalny wiersz-powtorzenia");
    opis.title = "Pokaż najgłębszy punkt tego powtórzenia";
    opis.addEventListener("click", doKlatki(r.dol));
    const td = el("td", "", `Powtórzenie ${r.numer}`);
    td.colSpan = kolumny.length + 1;
    opis.append(td);
    const pod = WYNIKI.filter(({ id }) => r[id]).map(({ id, krotko }) => {
      const w = el("tr", `klikalny wiersz-wyniku wiersz-${id}`);
      w.addEventListener("click", doKlatki(r.dol));
      const nazwa = el("td", "rodzaj-wiersza");
      nazwa.append(el("span", `znak-wyniku znak-${id}`), krotko, info(WYJASNIENIA[id]));
      w.append(nazwa);
      for (const [, , f] of kolumny) {
        const [tekst, dymekPx, klatka] = f(r[id]);
        const komorka = el("td", "liczba", tekst);
        if (dymekPx) komorka.title = dymekPx;
        if (klatka !== undefined && klatka !== null) {
          komorka.classList.add("do-klatki");
          komorka.addEventListener("click", (e) => { e.stopPropagation(); doKlatki(klatka)(); });
        }
        w.append(komorka);
      }
      return w;
    });
    return [opis, ...pod];
  });
  $("#tabela-miar-srodka").replaceChildren(naglowek, ...wiersze);
  const [od, doP] = u.pasmo;
  $("#opis-miar-srodka").textContent = `Wartości w % długości stopy (${opisSkali()[1]}); w dymku przy liczbie — piksele.`
    + ` ${u.wygladzanie ? "Z serii wygładzonych (filtr 6 Hz)" : "Bez wygładzania"}; klatki „?” się nie liczą.`
    + ` Zejście — od początku do najgłębszego punktu (biodro najniżej), wstawanie — od niego do końca.`
    + (zBoku ? ` Śródstopie: ${liczba(od)}–${liczba(doP)}% stopy.` : " Czas w śródstopiu — tylko w ujęciu z boku.")
    + " Ta sama tabela, z surowymi i wygładzonymi wartościami, w „Pobierz CSV (powtórzenia)”.";
}

/* ── trajektorie ────────────────────────────────────────────────── */

function dodajTrajektorie(id) {
  if (stan.trajektorie.has(id) || stan.trajektorie.size >= KOLORY_TRAJEKTORII.length) return;
  const zajete = new Set(stan.trajektorie.values());
  stan.trajektorie.set(id, KOLORY_TRAJEKTORII.find((k) => !zajete.has(k)));
}

/*
 * Punkty do wyboru (12.12.2026). Trener: „dlaczego zaznaczona jest pięta P i nie
 * da się jej odznaczyć? Daj pięty jako opcje”. Profil biegu rysuje drogę pięty
 * domyślnie, a na liście były tylko główne punkty. Teraz są też pięty i palce
 * stóp — i każdy wybrany punkt, którego nie ma na liście, żeby dało się go odznaczyć.
 */
const PUNKTY_STOPY = ["left_heel", "right_heel", "left_foot_index", "right_foot_index"];
function punktyTrajektorii() {
  return [...new Set([...GLOWNE_PUNKTY, ...PUNKTY_STOPY, ...stan.trajektorie.keys()])];
}

function rysujWyborTrajektorii() {
  const lista = $("#wybor-trajektorii");
  lista.replaceChildren(...punktyTrajektorii().map((id) => {
    const etykieta = el("label");
    const pole = el("input");
    pole.type = "checkbox";
    pole.checked = stan.trajektorie.has(id);
    pole.disabled = !pole.checked && stan.trajektorie.size >= KOLORY_TRAJEKTORII.length;
    pole.addEventListener("change", () => {
      stan.trajektorieTrenera = true;
      if (pole.checked) dodajTrajektorie(id);
      else stan.trajektorie.delete(id);
      rysujWyborTrajektorii();
      rysuj();
    });
    etykieta.append(pole);
    if (stan.trajektorie.has(id)) {
      const znak = el("span", "znak-serii");
      znak.style.background = stan.trajektorie.get(id);
      etykieta.append(znak);
    }
    etykieta.append(nazwaPunktu(id));
    // Wybrana, ale punkt schowany w „Punkty na obrazie” — drogi na obrazie nie ma.
    if (stan.trajektorie.has(id) && !punktWidoczny(id, stan.ukryte)) {
      etykieta.classList.add("schowana");
      etykieta.title = "Punkt schowany w „Punkty na obrazie” — jego droga nie rysuje się na obrazie";
      etykieta.append(el("span", "dopisek-schowana", "schowany"));
    }
    return etykieta;
  }));
  const tabela = $("#tabela-trajektorii");
  const naglowek = el("tr");
  naglowek.append(el("th", null, "Punkt"), el("th", "liczba", "ruch poziomo"), el("th", "liczba", "ruch pionowo"), el("th", "liczba", "klatek"));
  const wiersze = [...stan.trajektorie.keys()].map((id) => {
    const z = zakresRuchu(trajektoriaPunktu(id));
    const w = el("tr");
    const nazwa = el("td");
    const znak = el("span", "znak-serii");
    znak.style.background = stan.trajektorie.get(id);
    nazwa.append(znak, nazwaPunktu(id));
    w.append(nazwa,
      el("td", "liczba", z ? `${liczba(z.poziomo)} px` : "—"),
      el("td", "liczba", z ? `${liczba(z.pionowo)} px` : "—"),
      el("td", "liczba", z ? String(z.klatek) : "0"));
    return w;
  });
  tabela.replaceChildren(naglowek, ...wiersze);
}

/* ── zapis ──────────────────────────────────────────────────────── */

function pobierz(tresc, nazwa, typ) {
  const url = URL.createObjectURL(new Blob([tresc], { type: typ }));
  const a = el("a");
  a.href = url;
  a.download = nazwa;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const czystaNazwa = (t) => String(t).replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "");

/**
 * Nazwa pliku. Z kodem osoby albo warunkiem (badanie trenera, 24.10.2026):
 * „P01_HB-bez-wskazowki_2026-11-03_analiza.json” — kod, warunek, data analizy,
 * rodzaj. Bez nich — jak dotąd, z nazwy filmu.
 */
const nazwaPliku = (rodzaj, rozszerzenie) => {
  const data = stan.sesja.utworzono.slice(0, 10);
  const b = badanie();
  if (b?.kodOsoby || b?.warunek) {
    return `${czystaNazwa(b.kodOsoby ?? "") || "bez-kodu"}_${b.warunek || "bez-warunku"}_${data}_${rodzaj}.${rozszerzenie}`;
  }
  const baza = czystaNazwa((stan.sesja.wideo.nazwa ?? "nagranie").replace(/\.[^.]+$/, ""));
  return `analiza-${baza}-${data}${rodzaj === "analiza" || rodzaj === "klatki" ? "" : `-${rodzaj}`}.${rozszerzenie}`;
};

/** Kod osoby i warunek badania — nie przy ćwiczeniach, które tych pól nie pokazują (wracają z przysiadem). */
function badanie() {
  return profil().tabela ? null : stan.sesja.badanie ?? null;
}

/** Sesja do pliku: z wersją narzędzia i parametrami analizy z chwili zapisu. */
function sesjaDoPliku() {
  stan.sesja.narzedzie = opisNarzedzia(stan.sesja, stan.wersja);
  return stan.sesja.badanie && !badanie() ? { ...stan.sesja, badanie: undefined } : stan.sesja;
}

$("#pobierz-json").addEventListener("click", () => {
  pobierz(doJSON(sesjaDoPliku()), nazwaPliku("analiza", "json"), "application/json");
});
// BOM na początku — bez niego Excel czyta polskie znaki jako krzaki.
$("#pobierz-csv").addEventListener("click", () => {
  pobierz(`\ufeff${doCSV(sesjaDoPliku())}`, nazwaPliku("klatki", "csv"), "text/csv;charset=utf-8");
});
$("#pobierz-csv-powtorzen").addEventListener("click", () => {
  const sesja = sesjaDoPliku();
  if (profil().tabela) {
    pobierz(`\ufeff${doCSVMiar(sesja, profil(), stan.podsumowanie)}`, nazwaPliku("powtorzenia", "csv"), "text/csv;charset=utf-8");
    return;
  }
  // Całe podsumowanie — z pozycją w najgłębszym punkcie i jej opisem.
  const powtorzenia = stan.podsumowanie.map((r) => ({ ...r, opisDolu: opisDolu(r) }));
  pobierz(`\ufeff${doCSVPowtorzen(sesja, powtorzenia)}`, nazwaPliku("powtorzenia", "csv"), "text/csv;charset=utf-8");
});

/* Badanie: kod osoby i warunek — do pliku, do CSV i do nazwy pliku. */
function wpiszBadanie() {
  const b = stan.sesja?.badanie ?? {};
  $("#kod-osoby").value = b.kodOsoby ?? "";
  $("#warunek").value = b.warunek ?? "";
  rysujZapis();
}
function zapiszBadanie() {
  const s = stan.sesja;
  if (!s) return;
  const kodOsoby = $("#kod-osoby").value.trim();
  const warunek = $("#warunek").value;
  if (!kodOsoby && !warunek) delete s.badanie;
  else s.badanie = { kodOsoby: kodOsoby || null, warunek: warunek || null };
  rysujZapis();
}
$("#kod-osoby").addEventListener("input", zapiszBadanie);
$("#warunek").addEventListener("change", zapiszBadanie);

/** Nazwy plików, wersja narzędzia i co jeszcze sprawdzić przed zapisem. */
function rysujZapis() {
  $("#wersja-narzedzia").textContent = `Wersja narzędzia: ${stan.wersja ?? "nieznana (konsola bez serwera)"} — zapisuje się w każdym pliku razem z parametrami analizy.`;
  const s = stan.sesja;
  if (!s) return;
  const doSprawdzenia = [];
  const u = ustawieniaSrodka();
  if (!u.model) doSprawdzenia.push("wybierz płeć osoby (model segmentów)");
  if (u.obciazenieKg > 0 && !u.masaCiala) doSprawdzenia.push("wpisz masę ciała");
  if (maSztange(s)) {
    const p = podsumowanieSledzenia(s);
    if (p.zgubione.length) doSprawdzenia.push(`sprawdź ${p.zgubione.length} ${p.zgubione.length === 1 ? "klatkę" : "klatek"} „?” sztangi`);
    if (!perspektywaZUstawien(u.perspektywa)) doSprawdzenia.push("włącz poprawkę perspektywy (odległość kamery)");
  }
  const kod = badanie()?.kodOsoby ?? "";
  // Kod osoby i warunek — tylko badanie przysiadu; w biegu pól nie ma (12.12.2026).
  if (!bezPasma() && !profil().tabela && (!kod || !s.badanie?.warunek)) doSprawdzenia.push("wpisz kod osoby i warunek");
  // Kod, nie imię — imię i nazwisko nie mają trafić do plików badania.
  const jakImie = /^[\p{Lu}][\p{Ll}]{2,}$/u.test(kod) || /\s/.test(kod);
  $("#nazwa-pliku").replaceChildren(
    `Pliki: ${nazwaPliku("analiza", "json")}, ${nazwaPliku("klatki", "csv")}`
      + `${stan.podsumowanie.length ? `, ${nazwaPliku("powtorzenia", "csv")}` : ""}.`,
    ...(jakImie ? [el("span", "niepewny", " Kod wygląda jak imię — wpisz kod osoby (np. P01), nie imię.")] : []),
    ...(doSprawdzenia.length ? [el("span", "do-sprawdzenia", ` Przed zapisem: ${doSprawdzenia.join(", ")}.`)] : []),
  );
}

/* ── nagrywanie kamerą ──────────────────────────────────────────── */

const nagrywanie = {
  strumien: null, rekorder: null, trwa: false, kawalki: [], kamera: "environment", start: 0, zegar: null,
  /** Wybrana kamera wprost (deviceId) — po „Przełącz kamerę”. Pusto = wg `kamera`. */
  urzadzenie: null,
};

/*
 * „Przełącz kamerę” (22.11.2026). Trener: „opcja »Przełącz kamerę« nie działa,
 * bo mam cały czas tylko przednią kamerkę i nie da się włączyć tylnej”.
 * Samo `facingMode` to tylko życzenie — część przeglądarek (Chrome na
 * Androidzie przy kilku obiektywach, iPad, laptopy) je pomija i daje zawsze tę
 * samą kamerę. Teraz przełączamy po konkretnym urządzeniu z listy kamer:
 * z przedniej na tylną (po nazwie), a gdy nazwy nic nie mówią — na następną.
 */
const TYLNA = /back|rear|environment|tyl|tył|główn|world/i;
const PRZEDNIA = /front|user|przed|selfie|facetime|face time/i;
const ROZDZIELCZOSC = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
// Bieg (05.12.2026): moment kontaktu stopy trwa kilka klatek — prosimy o tyle, ile kamera da (do 120 kl./s).
if (new URLSearchParams(location.search).get("tryb") === "bieg") ROZDZIELCZOSC.frameRate = { ideal: 120 };

async function listaKamer() {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && d.deviceId);
  } catch { return []; }
}

/** Czy ścieżka wideo to kamera przednia — z ustawień, a bez nich z nazwy. */
function przednia(sciezka) {
  const kierunek = sciezka?.getSettings?.().facingMode;
  if (kierunek) return kierunek === "user";
  if (PRZEDNIA.test(sciezka?.label ?? "")) return true;
  if (TYLNA.test(sciezka?.label ?? "")) return false;
  return null;
}

function typNagrania() {
  const kandydaci = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return kandydaci.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) ?? "";
}

async function wlaczKamere() {
  zatrzymajKamere();
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(window.isSecureContext
      ? "Ta przeglądarka nie daje dostępu do kamery."
      : "Kamera działa tylko przez https (albo na tym samym komputerze, localhost).");
  }
  // Najpierw wybrana kamera wprost, potem kierunek „na pewno”, na końcu „jeśli się da”.
  const proby = [
    ...(nagrywanie.urzadzenie ? [{ deviceId: { exact: nagrywanie.urzadzenie } }] : []),
    { facingMode: { exact: nagrywanie.kamera } },
    { facingMode: nagrywanie.kamera },
  ];
  let ostatniBlad = null;
  for (const proba of proby) {
    try {
      nagrywanie.strumien = await navigator.mediaDevices.getUserMedia({ video: { ...proba, ...ROZDZIELCZOSC }, audio: false });
      break;
    } catch (blad) {
      ostatniBlad = blad;
      if (blad.name === "NotAllowedError" || blad.name === "SecurityError") throw blad;
    }
  }
  if (!nagrywanie.strumien) throw ostatniBlad ?? new Error("brak kamery");
  const sciezka = nagrywanie.strumien.getVideoTracks()[0];
  nagrywanie.urzadzenie = sciezka?.getSettings?.().deviceId || nagrywanie.urzadzenie;
  const czyPrzednia = przednia(sciezka);
  if (czyPrzednia !== null) nagrywanie.kamera = czyPrzednia ? "user" : "environment";
  $("#podglad-kamery").srcObject = nagrywanie.strumien;
}

function zatrzymajKamere() {
  nagrywanie.strumien?.getTracks().forEach((t) => t.stop());
  nagrywanie.strumien = null;
  clearInterval(nagrywanie.zegar);
  $("#czas-nagrania").textContent = "";
}

$("#nagraj").addEventListener("click", async () => {
  komunikat("");
  zatrzymaj();
  try {
    await wlaczKamere();
    $("#panel-nagrywania").classList.remove("ukryty");
    $("#start-nagrywania").classList.remove("ukryty");
    $("#stop-nagrywania").classList.add("ukryty");
  } catch (blad) {
    komunikat(blad.name === "NotAllowedError"
      ? "Przeglądarka nie dostała zgody na kamerę. Zezwól w ustawieniach strony i spróbuj jeszcze raz."
      : `Nie udało się włączyć kamery: ${blad.message}`);
  }
});

$("#zmien-kamere").addEventListener("click", async () => {
  if (nagrywanie.rekorder?.state === "recording") return;
  const teraz = nagrywanie.strumien?.getVideoTracks()[0];
  const bylaPrzednia = przednia(teraz) ?? nagrywanie.kamera === "user";
  const kamery = await listaKamer();
  const obecna = teraz?.getSettings?.().deviceId ?? nagrywanie.urzadzenie;
  const inne = kamery.filter((k) => k.deviceId !== obecna);
  if (kamery.length > 0 && inne.length === 0) {
    komunikat("To urządzenie udostępnia przeglądarce tylko jedną kamerę.");
    return;
  }
  // Z przedniej — tylna (pierwsza z nazwą „back”, to zwykle główny obiektyw);
  // z tylnej — przednia; nazwy nic nie mówią — następna na liście.
  const docelowa = inne.find((k) => (bylaPrzednia ? TYLNA : PRZEDNIA).test(k.label))
    ?? inne.find((k) => !(bylaPrzednia ? PRZEDNIA : TYLNA).test(k.label))
    ?? kamery[(kamery.findIndex((k) => k.deviceId === obecna) + 1) % kamery.length];
  nagrywanie.kamera = bylaPrzednia ? "environment" : "user";
  nagrywanie.urzadzenie = docelowa?.deviceId ?? null;
  try {
    await wlaczKamere();
  } catch (blad) {
    // Wybrana kamera nie wstała — jeszcze raz samym kierunkiem.
    nagrywanie.urzadzenie = null;
    try { await wlaczKamere(); } catch (b2) { komunikat(`Nie udało się przełączyć kamery: ${b2.message ?? blad.message}`); }
  }
});

$("#start-nagrywania").addEventListener("click", () => {
  if (!nagrywanie.strumien || zajete()) return;
  if (stan.zaznaczanie) return komunikat("Najpierw zaznacz gryf w poprzednim filmie albo kliknij „Analizuj bez sztangi”.", { informacja: true });
  komunikat("");
  const typ = typNagrania();
  nagrywanie.kawalki = [];
  nagrywanie.rekorder = new MediaRecorder(nagrywanie.strumien, typ ? { mimeType: typ } : undefined);
  nagrywanie.rekorder.ondataavailable = (e) => { if (e.data.size) nagrywanie.kawalki.push(e.data); };
  nagrywanie.rekorder.onstop = async () => {
    const typPliku = nagrywanie.rekorder.mimeType || typ || "video/webm";
    const rozszerzenie = typPliku.includes("mp4") ? "mp4" : "webm";
    const plik = new File(nagrywanie.kawalki, `nagranie-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${rozszerzenie}`, { type: typPliku });
    zatrzymajKamere();
    $("#panel-nagrywania").classList.add("ukryty");
    nagrywanie.trwa = false;
    await wczytajFilm(plik);
  };
  nagrywanie.rekorder.start(250);
  nagrywanie.trwa = true;
  nagrywanie.start = performance.now();
  nagrywanie.zegar = setInterval(() => {
    $("#czas-nagrania").textContent = `● ${liczba((performance.now() - nagrywanie.start) / 1000, 1)} s`;
  }, 200);
  $("#start-nagrywania").classList.add("ukryty");
  $("#stop-nagrywania").classList.remove("ukryty");
});

$("#stop-nagrywania").addEventListener("click", () => {
  if (nagrywanie.rekorder?.state === "recording") nagrywanie.rekorder.stop();
});

$("#anuluj-nagrywanie").addEventListener("click", () => {
  if (nagrywanie.rekorder?.state === "recording") {
    nagrywanie.rekorder.onstop = null;
    nagrywanie.rekorder.stop();
    nagrywanie.trwa = false;
  }
  zatrzymajKamere();
  $("#panel-nagrywania").classList.add("ukryty");
});

/* Film i zrzut z analizą, nagranie klienta z konsoli (29.11.2026) — `dla-klienta.js`. */
const dlaKlienta = ustawDlaKlienta({
  wideo, plotno,
  maWideo: () => stan.maWideo,
  maSesje: () => !!stan.sesja && !stan.sledzenie,
  zatrzymaj, odtworz, pokazKlatke, komunikat, otworzPlik,
  nazwa: (rodzaj, rozszerzenie) => nazwaPliku(rodzaj, rozszerzenie),
});

/*
 * Rysowanie na żywym filmie (12.12.2026). Trener: „przed jak i po powiększeniu
 * obrazu chciałbym mieć opcję przełączenia kursora na funkcję rysowania, ale
 * jednocześnie móc zatrzymywać / wznawiać / przeskakiwać wideo klatkami”.
 * „✏️ Rysuj” przełącza kursor: przeciąganie po filmie rysuje, a ▶︎, klatki,
 * suwak, tempo i klawisze ← → spacja działają dalej. Kreski zostają na obrazie,
 * aż je wyczyścisz; „📷 Zapisz klatkę” otwiera zrzut (pobierz / wyślij).
 */
rysunki = warstwaRysowania({
  scena: $("#scena"),
  pasek: $("#pasek-rysowania"),
  odswiez: () => rysuj(),
  zapiszKlatke: () => $("#zrzut-klatki").click(),
});
function ustawRysowanie(wlacz) {
  rysunki.wlacz(wlacz);
  odtwarzacz.classList.toggle("rysuje", wlacz);
  $("#rysuj-na-klatce").setAttribute("aria-pressed", String(wlacz));
  $("#rysuj-na-klatce").textContent = wlacz ? "✏️ Rysuję ✓" : "✏️ Rysuj";
  dopasujPlotno();
}
$("#rysuj-na-klatce").addEventListener("click", () => ustawRysowanie(!rysunki.wlaczona()));

/*
 * „🔍 Lupa” (13.12.2026): przeciągnij prostokąt na filmie — obok pojawia się
 * okno z tym miejscem w powiększeniu, na żywo przy ▶︎ i klatkach. Ramki da się
 * przesuwać i zmieniać im rozmiar; drugi klik (albo ✕ na oknie) je zamyka.
 */
const stanLupy = () => {
  const b = $("#lupa-okno");
  b.setAttribute("aria-pressed", String(lupaOkno.wlaczona()));
  b.textContent = lupaOkno.zaznacza() ? "🔍 Zaznacz obszar…" : lupaOkno.wlaczona() ? "🔍 Lupa ✓" : "🔍 Lupa";
};
lupaOkno = oknoLupy({ scena: $("#scena"), odswiez: () => { rysuj(); stanLupy(); }, naZmiane: () => stanLupy() });
$("#lupa-okno").addEventListener("click", () => { lupaOkno.przelacz(); stanLupy(); });

/* Analiza biegu (05.12.2026) — `bieg-ekran.js`. */
biegEkran = ustawBieg({
  sesja: () => stan.sesja,
  biezaca: () => stan.biezaca,
  pokazKlatke: (i) => { zatrzymaj(); pokazKlatke(i); },
  rysuj,
  profil,
});

/* Wskazówki do przysiadu, wersja testowa (26.12.2026) — `wskazowki-ekran.js`. */
wskazowkiEkran = ustawWskazowki({
  sesja: () => stan.sesja,
  profil, strona,
  ujecie: () => stan.ujecie,
  srodek: () => stan.srodek,
  pasmo: () => ustawieniaSrodka().pasmo,
  pokazKlatke: (i) => { zatrzymaj(); pokazKlatke(i); },
  rysuj,
});

/* ── zapis u klienta (bieg od 05.12.2026, przysiad i inne od 25.12.2026) ── */

/** Wyniki przysiadu i innych ćwiczeń — te same liczby, co w tabeli powtórzeń. */
function podsumowanieDoZapisu(nazwa) {
  const s = stan.sesja;
  const katy = katyUkladu();
  return podsumowanieRuchu({
    profil: profil(),
    powtorzenia: stan.podsumowanie,
    serie: profil().wykres.map((grupa) => {
      const id = katStrony(grupa, strona());
      return { nazwa: KAT[id].nazwa, wartosci: seria(katy, id) };
    }),
    srodekWKlatce: (i) => stan.srodek?.wzgledemGladkie[i] ?? null,
    nazwa: profil().id === "ogolny" ? nazwa : "",
    ujecie: stan.ujecie, strona: strona(), uklad: stan.uklad,
    ustawienia: {
      model: s.analiza?.model?.replace("pose_landmarker_", "") ?? null,
      strona: stan.strona,
      srodek: ustawieniaSrodka(),
      maksFps: s.analiza?.maksFps ?? null,
      sztanga: punktyKontrolne(s),
    },
  });
}

/** Dane osoby, które pójdą do profilu razem z wynikami: `[{ id, wartosc, opis }]`. */
function opisUstawienZapisu() {
  if (profil().id === "bieg") {
    const [wzrost, predkosc] = [$("#wzrost-biegacza").value, $("#predkosc-biezni").value];
    const plec = $("#plec-biegacza");
    return [{ id: "plec", wartosc: plec.value, opis: `płeć: ${plec.selectedOptions[0]?.textContent}` },
      { id: "wzrost", wartosc: wzrost, opis: `wzrost ${wzrost} cm` },
      { id: "predkosc", wartosc: predkosc, opis: `bieżnia ${predkosc} km/h` }].filter((x) => x.wartosc);
  }
  const u = ustawieniaSrodka();
  return [
    { id: "model", wartosc: u.model, opis: `model: ${$("#model-srodka").selectedOptions[0].textContent}` },
    { id: "kg", wartosc: u.obciazenieKg, opis: `${kg(u.obciazenieKg)} kg ${OPIS_MIEJSCA[u.miejsce] ?? OPIS_MIEJSCA.barki}` },
    { id: "masa", wartosc: u.masaCiala, opis: `masa ciała ${kg(u.masaCiala)} kg` },
  ].filter((x) => x.wartosc);
}

/** Ustawienia zapisanej analizy na ekran — film policzy się z nimi jeszcze raz. */
function przywrocUstawienia(meta, plik) {
  $("#cwiczenie").value = PROFIL[meta.cwiczenie] ? meta.cwiczenie : "ogolny";
  pokazUjecie();
  biegEkran.przywroc(meta.cwiczenie === "bieg" ? meta.wyniki : null);
  stan.sztangaZZapisu = null;
  const u = meta.wyniki?.ustawienia;
  if (meta.cwiczenie !== "bieg") wpiszDomyslneMiejsce();
  if (!u) return;
  if (MODELE.some((m) => m.id === u.model)) $("#model").value = u.model;
  $("#gestosc").value = ["30", "15"].includes(String(u.maksFps)) ? String(u.maksFps) : "0";
  if (meta.cwiczenie === "bieg") return;
  stan.strona = ["L", "P"].includes(u.strona) ? u.strona : "auto";
  $("#strona").value = stan.strona;
  stan.uklad = meta.wyniki.uklad === "3d" ? "3d" : "2d";
  $("#uklad").value = stan.uklad;
  wpiszUstawieniaSrodka(u.srodek);
  // Zaznaczanie na klatce 1 tylko wtedy, gdy tam był punkt; punkty z dalszych klatek wracają same.
  $("#ze-sztanga").checked = u.sztanga?.punkty[0]?.t === 0;
  stan.sztangaZZapisu = u.sztanga?.punkty.length ? { ...u.sztanga, plik } : null;
  if (TRYBY_SLEDZENIA[u.sztanga?.tryb]) $("#tryb-sledzenia").value = u.sztanga.tryb;
}

zapisUKlienta = ustawZapisUKlienta({
  sesja: () => stan.sesja,
  profil,
  plikFilmu: () => (stan.sesja ? filmySesji.get(stan.sesja) ?? null : null),
  otworzPlik,
  zajete: () => !!(stan.analiza || nagrywanie.trwa || stan.wczytuje || stan.sledzenie || stan.wracaSztanga),
  opisUstawien: opisUstawienZapisu,
  gotowe: () => !!stan.sesja && (profil().id === "bieg" ? !!biegEkran.wynik() : klatekZSylwetka(stan.sesja) > 0),
  podsumowanie: (nazwa) => (profil().id === "bieg" ? biegEkran.podsumowanie() : podsumowanieDoZapisu(nazwa)),
  przywroc: przywrocUstawienia,
});

/* Dla przeglądu ruchu (Playwright): stan ekranu bez sięgania do środka modułu. */
window.__analizaRuchu = {
  sesja: () => stan.sesja,
  stan: () => ({ biezaca: stan.biezaca, wybrany: stan.wybrany, strona: strona(), uklad: stan.uklad,
    powtorzenia: stan.powtorzenia.length, trajektorie: [...stan.trajektorie.keys()], maWideo: stan.maWideo,
    ukryte: [...stan.ukryte],
    srodek: stan.srodek ? {
      model: ustawieniaSrodka().model, konczyny: konczynySrodka(),
      x: stan.srodek.xGladkie[stan.biezaca] ?? stan.srodek.klatki[stan.biezaca]?.x ?? null,
      y: stan.srodek.yGladkie[stan.biezaca] ?? stan.srodek.klatki[stan.biezaca]?.y ?? null,
      wzgledem: stan.srodek.wzgledemGladkie[stan.biezaca] ?? null,
      pewny: stan.srodek.klatki[stan.biezaca]?.pewny ?? null,
      // Trzy wyniki w bieżącej klatce (24.10.2026): % stopy i piksele filmu, wygładzone.
      wyniki: Object.fromEntries(WYNIKI.filter(({ id }) => stan.srodek.wyniki[id]).map(({ id }) => {
        const w = stan.srodek.wyniki[id];
        const i = stan.biezaca;
        return [id, { wzgledem: w.wzgledemGladkie[i], x: w.xGladkie[i], y: w.yGladkie[i] }];
      })),
    } : null,
    sztanga: stan.sesja ? {
      zaznaczanie: stan.zaznaczanie ? { x: stan.zaznaczanie.x, y: stan.zaznaczanie.y, blad: stan.zaznaczanie.blad } : null,
      tryb: stan.trybSztangi,
      sledzenie: !!stan.sledzenie,
      punkt: stan.sesja.klatki[stan.biezaca]?.sztanga ?? null,
      podsumowanie: maSztange(stan.sesja) ? podsumowanieSledzenia(stan.sesja) : null,
    } : { zaznaczanie: stan.zaznaczanie ? { x: stan.zaznaczanie.x, y: stan.zaznaczanie.y, blad: stan.zaznaczanie.blad } : null },
    wersja: stan.wersja,
    nagranieKlienta: dlaKlienta.nagranieKlienta,
    bieg: biegEkran?.wynik() ?? null,
  }),
};
