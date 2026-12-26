/**
 * Wskazówki do przysiadu — ekran, WERSJA TESTOWA (26.12.2026).
 * Liczenie w `wskazowki.js`; tu tylko panel pod tabelami powtórzeń.
 *
 * Wskazówki widzi tylko trener: nie trafiają do JSON, CSV ani do wyników
 * zapisanych u klienta. Na obraz (i nagrywany z niego film) trafiają dopiero
 * po włączeniu „💡 Wskazówki” pod filmem. „Pokazuj” wyłącza je na tym urządzeniu — w badaniu
 * trenera jest warunek „bez wskazówki”.
 */
import { OPIS_ZRODLA, wskazowkiPrzysiadu } from "./wskazowki.js";
import { chwileNaFilmie, rysujWskazowkiNaFilmie } from "./wskazowki-na-filmie.js";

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
 *   `pokazKlatke(i)`, `rysuj()` (obraz od nowa).
 */
export function ustawWskazowki(e) {
  let powtorzenia = [];
  let chwile = [];
  const przelacznik = $("#pokaz-wskazowki");
  przelacznik.checked = !schowane();
  przelacznik.addEventListener("change", () => { zapamietaj(!przelacznik.checked); rysuj(); });

  /*
   * Wskazówki na obrazie (27.12.2026) — wyłączone po każdym otwarciu strony:
   * trafiają do zrzutu i nagrywanego filmu, więc włącza je trener, świadomie.
   */
  const naFilmie = $("#wskazowki-na-filmie");
  let wlaczone = false;
  function pokazPrzycisk(widoczny) {
    const sa = chwile.length > 0;
    naFilmie.classList.toggle("ukryty", !widoczny);
    naFilmie.disabled = !sa;
    naFilmie.setAttribute("aria-pressed", String(wlaczone && sa));
    naFilmie.textContent = !sa ? "💡 Brak wskazówek" : wlaczone ? "💡 Wskazówki ✓" : "💡 Wskazówki";
    $("#wskazowki-w-nagraniu").classList.toggle("ukryty", !(widoczny && wlaczone && sa));
  }
  naFilmie.addEventListener("click", () => { wlaczone = !wlaczone; pokazPrzycisk(true); e.rysuj(); });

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
    chwile = [];
    if (!pokaz) {
      tresc.replaceChildren();
      pokazPrzycisk(false);
      if (wlaczone && e.sesja()) e.rysuj();
      return;
    }
    const w = wskazowkiPrzysiadu({ sesja: e.sesja(), strona: e.strona(), powtorzenia, srodek: e.srodek(), pasmo: e.pasmo(), ujecie: e.ujecie() });
    const czesci = [];
    if (w.stan === "wskazowki") czesci.push(...w.wskazowki.map((x, i) => karta(x, i === 0)));
    else if (w.stan === "stabilnie") czesci.push(el("p", "bez-wskazowek", "Nic z tego, co widać na tym filmie, nie przekracza progów."));
    else czesci.push(el("p", "bez-wskazowek", w.powod));
    // Bez powtórzeń, przy skosie albo za małej liczbie klatek powód jest jeden — lista by go tylko powtarzała.
    if (w.sprawdzenia.some((s) => s.tekst)) czesci.push(lista(w.sprawdzenia));
    tresc.replaceChildren(...czesci);
    chwile = chwileNaFilmie(w.wskazowki, e.sesja().klatki);
    pokazPrzycisk(true);
    if (wlaczone) e.rysuj();
  }

  return {
    odswiez(podsumowanie) { powtorzenia = podsumowanie; rysuj(); },
    rysujNaklad(ctx, klatka, dpr) { if (wlaczone && chwile.length) rysujWskazowkiNaFilmie(ctx, chwile, klatka, dpr); },
  };
}
