/**
 * Strony dla klienta otwierane bez logowania: aplikacja pod linkiem `/k/…`,
 * polityka prywatności i instrukcja. Która ścieżka jest bez logowania,
 * decyduje `dlaKlienta` w `serwer.ts`, nie ten plik.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { PUBLIC, plikStatyczny } from "./pliki.ts";
import { DALEJ, type Wynik, type ZadaniePubliczne } from "./zadanie.ts";

/** `/k/…`, `/prywatnosc`, `/instrukcja` (też po angielsku). */
export async function trasyStron({ req, res, sciezka }: ZadaniePubliczne): Promise<Wynik> {
  if (sciezka.startsWith("/k/")) {
    if (plikStatyczny("/klient/index.html", res, req)) return;
  }

  // Polityka prywatności dla klienta (29.11.2026). Dane administratora
  // z .env na serwerze — w repozytorium (publicznym) ich nie ma.
  if (sciezka === "/prywatnosc" || sciezka === "/prywatnosc/") {
    const szablon = readFileSync(join(PUBLIC, "prywatnosc", "index.html"), "utf-8");
    const ucieczka = (t: string) => t.replace(/[&<>"]/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[z]!));
    const administrator = process.env.DANE_ADMINISTRATORA?.trim();
    const kontakt = process.env.KONTAKT_ADMINISTRATORA?.trim();
    const html = szablon
      .replace("{{ADMINISTRATOR}}", administrator ? ucieczka(administrator) : "Twój trener — osoba, od której masz link do planu")
      .replace("{{KONTAKT}}", kontakt ? ucieczka(kontakt) : "napisz do trenera tak, jak kontaktujesz się z nim na co dzień");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
    return void res.end(html);
  }

  // Instrukcja dla klienta (18.10.2026) — link do wysłania przed pierwszym
  // planem. Poza `/klient/`, żeby nie łapał jej service worker aplikacji:
  // film szedłby wtedy przez jego pamięć, która zakresów bajtów nie zna.
  if (sciezka === "/instrukcja" || sciezka === "/instrukcja/") {
    if (plikStatyczny("/instrukcja/index.html", res, req)) return;
  }
  // Po angielsku (27.10.2026) — dla klientów z planem po angielsku.
  if (sciezka === "/instrukcja/en" || sciezka === "/instrukcja/en/") {
    if (plikStatyczny("/instrukcja/en/index.html", res, req)) return;
  }

  return DALEJ;
}
