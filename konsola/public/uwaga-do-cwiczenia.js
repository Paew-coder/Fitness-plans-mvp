/**
 * 💬 Uwaga trenera do ćwiczenia — okienko z tekstem dla klienta.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, el } from "./wspolne.js";
import { rysujDni } from "./nawigacja.js";
import { cwiczenie } from "./katalog-cwiczen.js";
import { pokazModal, zamknijModal } from "./modal.js";
import { zapiszPozniej } from "./zapis-planu.js";

/**
 * Uwaga trenera do ćwiczenia (30.10.2026). Trener: „możliwość dopisania uwagi
 * do ćwiczenia — jeżeli dopisana przy C2, to i na liście, i w panelu ma być
 * widoczna; może nie od razu, ale w formie rozwijanej, żeby nie zajmowała
 * dużo miejsca”. Ta sama w każdym tygodniu; klient widzi ją zwiniętą pod
 * „Uwaga trenera”. Granica długości — `UWAGA_MAKS` w `ksztalt-planu.ts`.
 */
const UWAGA_MAKS = 500;
export function edytujUwage(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  const nazwa = cwiczenie(slot.cwiczenieId)?.nazwa ?? slot.cwiczenieId;
  const pole = el("textarea", "pole-uwagi");
  pole.name = "uwaga";
  pole.rows = 4;
  pole.maxLength = UWAGA_MAKS;
  pole.placeholder = "np. Łokcie blisko tułowia, na dole pauza 2 s.";
  pole.value = slot.uwaga ?? "";
  const ustaw = (tekst) => {
    const czysty = tekst.split("\n").map((l) => l.trimEnd()).join("\n").trim();
    zamknijModal();
    if (czysty === (slot.uwaga ?? "")) return;
    if (czysty) slot.uwaga = czysty;
    else delete slot.uwaga;
    zapiszPozniej(`${lp} · ${czysty ? "uwaga dla klienta" : "usunięta uwaga"}`);
    rysujDni();
  };
  const przycisk = (klasa, tekst, akcja) => {
    const b = el("button", klasa, tekst);
    b.type = "button";
    b.onclick = akcja;
    return b;
  };
  const akcje = el("div", "akcje-modala");
  akcje.append(przycisk("glowny", "Zapisz", () => ustaw(pole.value)));
  if (slot.uwaga) akcje.append(przycisk("", "Usuń uwagę", () => ustaw("")));
  akcje.append(przycisk("", "Anuluj", zamknijModal));
  pokazModal(`Uwaga do ${lp}: ${nazwa}`,
    el("p", "wskazowka", "Klient zobaczy ją przy tym ćwiczeniu — na liście i w panelu serii, "
      + "zwiniętą pod „Uwaga trenera” (rozwija ją dotknięciem). Ta sama w każdym tygodniu."),
    pole,
    el("small", "podpowiedz-pola", `do ${UWAGA_MAKS} znaków · Enter — nowa linia`),
    akcje);
  $("#modal-zamknij").classList.add("ukryty");   // wyjście bez zapisu jest jedno: „Anuluj”
  pole.focus();
}
