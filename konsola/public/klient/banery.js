/**
 * Karty na górze strony głównej: „Dodaj do ekranu głównego” i instrukcja —
 * zwijanie, usuwanie i powrót po „↺ Resetuj plan”. Ta sama treść jest na stałe
 * w „Więcej”.
 */

import { $ } from "./pomocnicze.js";
import { TOKEN, widok } from "./stan.js";

const KLUCZ_INSTALACJI = `instalacja-${TOKEN}`;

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

export const jestDodana = () =>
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

export function rysujInstalacje() {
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
export const ADRES_INSTRUKCJI = `/instrukcja?wroc=${encodeURIComponent(`/k/${TOKEN}`)}`;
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

export function rysujInstrukcje() {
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
