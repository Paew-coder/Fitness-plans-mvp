/**
 * Pasek „Kopia na Twoim komputerze” na liście klientów.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el, liczba } from "./wspolne.js";

/*
 * Kopia poza serwerem (24.12.2026). Trener, po awarii z wygasłym abonamentem
 * serwera: „przygotuj kopię bazy poza serwerem”. Dwa pliki na komputer:
 * baza (plany, klienci, treningi, notatki) i nagrania. Każda ma swoją datę
 * pobrania i swoje przypomnienie po tygodniu (25.12.2026).
 */
const rozmiarTekst = (b) => (b >= 1e9 ? `${liczba(b / 1e9, 1)} GB` : b >= 1e6 ? `${liczba(b / 1e6, 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
export async function odswiezPasekKopii() {
  const pasek = $("#pasek-kopii");
  let s;
  try { s = await api("/api/kopia/stan"); } catch { pasek.classList.add("ukryty"); return; }
  pasek.classList.remove("ukryty");
  pasek.classList.toggle("przypomnij", s.przypomnij);
  const opis = el("div", "opis-kopii");
  opis.append(el("strong", "", "💾 Kopia na Twoim komputerze"));
  const wiersz = (nazwa, data, dni, przypomnij, nigdy) => {
    const kiedy = data === null ? "jeszcze nie pobrano" : `pobrano ${new Date(data).toLocaleString("pl-PL", { dateStyle: "long", timeStyle: "short" })}`;
    const uwaga = !przypomnij ? "" : data === null ? ` — ${nigdy}` : ` — minęło ${dni} dni, pobierz świeżą kopię.`;
    opis.append(el("div", przypomnij ? "pilne" : "", `${nazwa}: ${kiedy}${uwaga}`));
  };
  wiersz("Baza", s.baza, s.dniOdBazy, s.przypomnijBaza,
    "dane klientów są dziś tylko na serwerze. Pobierz i zapisz u siebie (najlepiej też w chmurze, np. na Google Drive).");
  if (s.plikowNagran > 0 || s.nagrania !== null) {
    wiersz("Nagrania", s.nagrania, s.dniOdNagran, s.przypomnijNagrania, "filmy są dziś tylko na serwerze.");
  }
  const przyciski = el("div", "przyciski-kopii");
  const link = (href, tekst, tytul) => {
    const a = el("a", "przycisk", tekst);
    a.href = href;
    a.title = tytul;
    // Data pojawia się dopiero po pobraniu całego pliku, a nagrania mogą iść długo.
    a.addEventListener("click", () => { for (const sek of [4, 30, 120, 600]) setTimeout(odswiezPasekKopii, sek * 1000); });
    return a;
  };
  przyciski.append(link("/api/kopia/baza", `Pobierz bazę (${rozmiarTekst(s.rozmiarBazy)})`,
    "Plany, klienci, treningi, oceny, notatki — jeden plik .db. Odtworzenie: README, „Kopia na Twoim komputerze”."));
  if (s.plikowNagran > 0) {
    przyciski.append(link("/api/kopia/nagrania", `Pobierz nagrania (${rozmiarTekst(s.rozmiarNagran)})`,
      `Filmy klientów, Twoje odpowiedzi i analizy biegu — ${s.plikowNagran} plików w jednej paczce .tar.`));
  }
  pasek.replaceChildren(opis, przyciski);
}
