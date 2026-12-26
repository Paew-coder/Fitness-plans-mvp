/**
 * Wskazówki do przysiadu — ekran, WERSJA TESTOWA (26.12.2026).
 * Liczenie w `wskazowki.js`; tu tylko panel pod tabelami powtórzeń.
 *
 * Wskazówki widzi tylko trener: nie trafiają do JSON, CSV ani do wyników
 * zapisanych u klienta. „Pokazuj” wyłącza je na tym urządzeniu — w badaniu
 * trenera jest warunek „bez wskazówki”.
 */
import { OPIS_ZRODLA, wskazowkiPrzysiadu } from "./wskazowki.js";

const $ = (s) => document.querySelector(s);
const el = (tag, klasa, ...tresc) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  e.append(...tresc.filter((t) => t !== null && t !== undefined));
  return e;
};

const KLUCZ = "craftmyplan-ruch-wskazowki-schowane";
const schowane = () => { try { return localStorage.getItem(KLUCZ) === "1"; } catch { return false; } };
const zapamietaj = (schowaj) => {
  try { if (schowaj) localStorage.setItem(KLUCZ, "1"); else localStorage.removeItem(KLUCZ); } catch { /* bez pamięci */ }
};

const STAN = { ok: ["bez uwag", "dobrze"], wskazowka: ["wskazówka", "uwaga"], nie: ["nie sprawdzone", "brak"] };

/**
 * @param {object} e — ekran analizy: `sesja()`, `profil()`, `strona()`,
 *   `ujecie()`, `srodek()` (wynik `srodekSesji` albo `null`), `pasmo()`,
 *   `pokazKlatke(i)`.
 */
export function ustawWskazowki(e) {
  let powtorzenia = [];
  const przelacznik = $("#pokaz-wskazowki");
  przelacznik.checked = !schowane();
  przelacznik.addEventListener("change", () => { zapamietaj(!przelacznik.checked); rysuj(); });

  const doKlatki = (i, tekst) => {
    const b = el("button", "link pokaz-w-filmie", tekst);
    b.type = "button";
    b.addEventListener("click", () => {
      e.pokazKlatke(i);
      // Panel jest pod tabelami — bez przewinięcia filmu nie byłoby widać.
      $("#odtwarzacz").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return b;
  };

  /** Rozwinięte „dlaczego…” — zmiana strony czy ciężaru ich nie zwija. */
  let rozwiniete = new Set();

  function karta(w, glowna) {
    const szczegoly = el("details", "szczegoly-wskazowki", el("summary", "", "dlaczego i na czym to widać"), el("p", "", w.dlaczego));
    szczegoly.dataset.wskazowka = w.id;
    szczegoly.open = rozwiniete.has(w.id);
    if (w.srodek) szczegoly.append(el("p", "", w.srodek));
    szczegoly.append(
      el("ul", "", ...w.wiersze.map((r) => el("li", "", `Powtórzenie ${r.numer}: ${r.tekst} `, doKlatki(r.klatka, `klatka ${r.klatka + 1}`)))),
      el("p", "wskazowka", `${w.pomiar} Skąd: ${OPIS_ZRODLA[w.zrodlo]}.`),
    );
    return el("div", `karta-wskazowki${glowna ? " glowna-wskazowka" : ""}`,
      glowna ? el("span", "etykieta-wskazowki", "Najważniejsza wskazówka") : null,
      el("p", "tekst-wskazowki", w.tekst),
      el("p", "widac-wskazowke", `Widać ${w.widac}, ${w.pewnosc}. `, doKlatki(w.klatka, "pokaż w filmie")),
      szczegoly);
  }

  function lista(sprawdzenia) {
    return el("ul", "sprawdzenia-przysiadu", ...sprawdzenia.map((s) => {
      const [napis, klasa] = STAN[s.stan];
      return el("li", "", el("span", `ocena-normy ${klasa}`, napis), el("span", "", el("strong", "", s.nazwa), s.tekst ? ` — ${s.tekst.replace(/\.$/, "")}` : ""));
    }));
  }

  function rysuj() {
    const widoczny = !!e.sesja() && e.profil().id === "przysiad";
    $("#panel-wskazowek").classList.toggle("ukryty", !widoczny);
    const tresc = $("#tresc-wskazowek");
    rozwiniete = new Set([...tresc.querySelectorAll("details[open]")].map((d) => d.dataset.wskazowka));
    const pokaz = widoczny && przelacznik.checked;
    $("#opis-wskazowek").classList.toggle("ukryty", !pokaz);
    if (!pokaz) { tresc.replaceChildren(); return; }
    const w = wskazowkiPrzysiadu({ sesja: e.sesja(), strona: e.strona(), powtorzenia, srodek: e.srodek(), pasmo: e.pasmo(), ujecie: e.ujecie() });
    const czesci = [];
    if (w.stan === "wskazowki") czesci.push(...w.wskazowki.map((x, i) => karta(x, i === 0)));
    else if (w.stan === "stabilnie") czesci.push(el("p", "bez-wskazowek", "Nic z tego, co widać na tym filmie, nie przekracza progów."));
    else czesci.push(el("p", "bez-wskazowek", w.powod));
    // Bez powtórzeń, przy skosie albo za małej liczbie klatek powód jest jeden — lista by go tylko powtarzała.
    if (w.sprawdzenia.some((s) => s.tekst)) czesci.push(lista(w.sprawdzenia));
    tresc.replaceChildren(...czesci);
  }

  return {
    odswiez(podsumowanie) { powtorzenia = podsumowanie; rysuj(); },
  };
}
