/**
 * Porównanie z poprzednim cyklem i propozycje nowego 1RM.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el, liczba } from "./wspolne.js";
import { obraz, ustawObraz } from "./stan.js";
import { rysujPlan } from "./nawigacja.js";
import { opiszZmianeSerwera } from "./cofanie.js";
import { cwiczenie } from "./katalog-cwiczen.js";

/**
 * Co się zmieniło wobec poprzedniego cyklu.
 *
 * Arkusz widzi jeden plan naraz — to porównanie wymagało otwarcia dwóch
 * plików obok siebie. Karta pokazuje różnice, ale ich nie ocenia: mniej
 * objętości przy powrocie po kontuzji to dokładnie to, co trzeba.
 */
export function rysujPorownanie() {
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
export function rysujPropozycje1RM() {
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
