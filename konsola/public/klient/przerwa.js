/**
 * Przerwa między seriami: licznik, który klient włącza i ukrywa, samo
 * odliczanie i panel „PRZERWA” w prowadzeniu.
 *
 * Długość przerwy podaje serwer przy każdym ćwiczeniu — tu się jej nie liczy.
 */

import { rysujPanel } from "./akcje.js";
import { $, czasTekst, czytaj, el, pisz } from "./pomocnicze.js";
import { prowadzenie, zapiszProwadzenie } from "./prowadzenie.js";
import { TOKEN } from "./stan.js";

/*
 * Licznik przerw — domyślnie wyłączony (24.12.2026). Trener: „dodaj opcję
 * wyłączenia licznika przerwy; wyjściowo wyłączony, ale z widocznym
 * przyciskiem, który go włącza — i z możliwością schowania tego przycisku,
 * jeżeli klient stwierdzi, że go nie potrzebuje”. Wybór zostaje w tym
 * telefonie; w „Więcej” → „Licznik przerw” zawsze da się to zmienić.
 */
const KLUCZ_PRZERW = `przerwy-${TOKEN}`;
const KLUCZ_PRZYCISKU_PRZERW = `przerwy-przycisk-${TOKEN}`;
export const licznikPrzerw = () => czytaj(KLUCZ_PRZERW) === "1";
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
// „Więcej” → „Licznik przerw”: włącza / wyłącza i przywraca ukryty przycisk w treningu.
$("#ustaw-przerwy").onclick = () => { pisz(KLUCZ_PRZYCISKU_PRZERW, null); ustawLicznikPrzerw(!licznikPrzerw()); };

/** Przycisk pod serią w panelu prowadzenia — chyba że klient go ukrył. */
export function przelacznikPrzerw() {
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
/** Uchwyt odliczania. Jedyny w aplikacji — dlatego trzyma go zmienna, nie panel. */
let tykanie = null;

export function panelPrzerwy(nastepny, d) {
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
export const zostaloSekund = () =>
  prowadzenie?.doKiedy ? (prowadzenie.doKiedy - Date.now()) / 1000 : 0;

export function uruchomOdliczanie() {
  if (tykanie) return;
  tykanie = setInterval(odswiezOdliczanie, 500);
}

export function zatrzymajOdliczanie() {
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

// Powrót do aplikacji po zablokowanym ekranie. Bez tego licznik przerwy
// dochodził do zera w tle, a klient po odblokowaniu telefonu widział przez
// chwilę czas sprzed blokady — czyli dokładnie to, czemu znacznik końca
// zamiast odejmowania miał zapobiec.
addEventListener("visibilitychange", () => {
  if (!document.hidden && prowadzenie?.doKiedy) odswiezOdliczanie();
});
