/**
 * ↶ Cofnij i ↷ Ponów w otwartym planie oraz przestawianie wierszy ▲▼.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api } from "./wspolne.js";
import { obraz, ustawObraz } from "./stan.js";
import { rysujAnalize, rysujDni, rysujPlan, zapiszPozniej } from "./nawigacja.js";

/** Oceny, ciężary i TOP SETY klienta z `swiezyPlan` na `mojPlan` — tydzień po tygodniu. */
export function przepiszWpisyKlienta(mojPlan, swiezyPlan) {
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
export const historia = {
  idPlanu: null, obraz: null, stan: null, wstecz: [], naprzod: [],
  wSerii: false, numerZapisu: 0, przywracanie: false, zajete: false, opisSerwera: null,
};
const MAKS_KROKOW = 50;
export const migawka = () => JSON.stringify({
  plan: obraz.zapisany.plan, dataStartu: obraz.zapisany.dataStartu, status: obraz.zapisany.status,
});

function zacznijHistorie() {
  Object.assign(historia, {
    idPlanu: obraz.zapisany.id, obraz, stan: migawka(), wstecz: [], naprzod: [],
    wSerii: false, opisSerwera: null,
  });
  rysujCofanie();
}

export function dopiszKrok(krok) {
  historia.wstecz.push(krok);
  if (historia.wstecz.length > MAKS_KROKOW) historia.wstecz.shift();
  historia.naprzod = [];
  rysujCofanie();
}

/** Następna zmiana przez serwer dostanie ten opis na przycisku „Cofnij”. */
export const opiszZmianeSerwera = (opis) => { historia.opisSerwera = opis; };

/** Po `rysujPlan`: czy serwer podmienił plan (szablon, tygodnie, losowanie…)? */
export function sledzZmianySerwera() {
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
export async function przestaw(positionId, kierunek, { doHistorii = true } = {}) {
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
