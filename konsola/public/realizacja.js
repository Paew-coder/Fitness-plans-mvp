/**
 * Realizacja planu — ile treningów klient zrobił, a ile pominął.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, el, odmiana, odmianaPominietych } from "./wspolne.js";
import { obraz } from "./stan.js";
import { etykietaTygodnia } from "./tygodnie-planu.js";

export function rysujRealizacje(r = obraz.realizacja, kontener = $("#realizacja"), plan = obraz.zapisany.plan) {
  kontener.replaceChildren();

  if (!r.maDostep) {
    kontener.append(el("p", "wskazowka",
      "Klient nie ma jeszcze linku. Kliknij „Link dla klienta” u góry."));
    return;
  }
  if (r.ukonczonych + r.rozpoczetych === 0) {
    kontener.append(el("p", "wskazowka", "Link wygenerowany, ale klient jeszcze nie ruszył."));
    return;
  }

  const opisCzasu = r.dniOdOstatniej === 0 ? "dziś"
    : r.dniOdOstatniej === 1 ? "wczoraj" : `${r.dniOdOstatniej} dni temu`;
  kontener.append(el("p", "wskazowka",
    `${r.ukonczonych} z ${r.zaplanowanych} treningów domkniętych · ostatnia aktywność ${opisCzasu}`
    + (r.zakonczony && r.zakonczonyPrzezKlienta ? " · cykl zakończył klient" : r.zakonczony ? " · cykl zakończony" : "")
    + (r.zakonczony && r.ukonczonych < r.zaplanowanych
      ? `, ${r.zaplanowanych - r.ukonczonych} ${odmianaPominietych(r.zaplanowanych - r.ukonczonych)}` : "")));

  for (const t of r.tygodnie) {
    const wiersz = el("div", "wiersz-miary");
    wiersz.append(el("span", "etykieta", etykietaTygodnia(plan, t.tydzien)));
    const kropki = el("span", "pasek");
    for (let i = 0; i < t.zDnia; i++) {
      const stan = i < t.ukonczonych ? "zrobiona"
        : i < t.ukonczonych + t.rozpoczetych ? "zaczeta" : "";
      const k = el("span", `kropka ${stan}`, "●");
      k.title = stan === "zrobiona" ? "trening domknięty"
        : stan === "zaczeta" ? "klient oceniał ćwiczenia, ale nie kliknął „Zakończ trening”"
        : "brak śladu";
      kropki.append(k);
    }
    wiersz.append(kropki);
    // Zgłoszone z iPada: „0 z 2 + 1 zaczęty" łamało się na trzy linijki
    // w wąskiej kolumnie, a „+" czytał się jak dodawanie. Teraz w jednej
    // linii: ile domkniętych z ilu, a obok — ile zaczętych bez domknięcia.
    const podpis = t.rozpoczetych
      ? `${t.ukonczonych} z ${t.zDnia} · ${t.rozpoczetych} ${odmiana(t.rozpoczetych, ["zaczęty", "zaczęte", "zaczętych"])}`
      : `${t.ukonczonych} z ${t.zDnia}`;
    wiersz.append(el("span", "wartosc wartosc-realizacji", podpis));
    kontener.append(wiersz);
  }

  // Legenda kropek — dotąd w dymku każdej z nich, czyli na iPadzie nigdzie.
  const legenda = el("p", "wskazowka legenda-kropek");
  legenda.append(
    el("span", "kropka zrobiona", "●"), document.createTextNode(" domknięty  "),
    el("span", "kropka zaczeta", "●"), document.createTextNode(" zaczęty, bez „Zakończ trening”  "),
    el("span", "kropka", "●"), document.createTextNode(" jeszcze nie"),
  );
  kontener.append(legenda);

  // Po zakończeniu cyklu niedomknięte treningi to już historia, nie sprawa do załatwienia.
  if (r.rozpoczetych && !r.zakonczony) {
    kontener.append(el("p", "wskazowka",
      `${r.rozpoczetych} × trening zaczęty, ale nie domknięty — oceny i tak liczą się do adaptacji.`));
  }

  const o = r.odczucia;
  if (o.latwe + o.ok + o.trudne > 0) {
    kontener.append(el("p", "wskazowka",
      `odczucia: ${o.trudne} × za trudne · ${o.ok} × OK · ${o.latwe} × za łatwe`));
  }
}
