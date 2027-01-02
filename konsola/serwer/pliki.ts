/**
 * Pliki statyczne z `public/` — z typem, znacznikiem wersji i kawałkami (Range).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const KATALOG = dirname(fileURLToPath(import.meta.url));

export const PUBLIC = join(KATALOG, "..", "public");

const TYPY: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  // Ikony aplikacji klienta. Bez właściwego typu przeglądarka dostaje
  // „application/octet-stream" i ma pełne prawo ikonę odrzucić — a wtedy
  // dodanie do ekranu głównego daje zrzut strony zamiast sztangi.
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  // Instrukcja dla klienta (18.10.2026): zrzuty, film i prezentacja.
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
};

function plikCzytelny(sciezka: string): boolean {
  try {
    return statSync(sciezka).isFile();
  } catch {
    return false;
  }
}

/**
 * Znacznik wersji pliku — rozmiar i czas zmiany.
 *
 * Wystarcza, żeby przeglądarka spytała „czy się zmieniło" i dostała krótką
 * odpowiedź, zamiast pobierać całość albo trzymać starą kopię w nieskończoność.
 */
function znacznik(sciezka: string): string {
  const st = statSync(sciezka);
  return `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
}

export function plikStatyczny(sciezkaUrl: string, res: ServerResponse, req?: IncomingMessage): boolean {
  const wzgledna = normalize(sciezkaUrl === "/" ? "/index.html" : sciezkaUrl).replace(/^(\.\.[/\\])+/, "");
  const pelna = join(PUBLIC, wzgledna);
  // `existsSync` jest prawdziwe także dla katalogu — a próba odczytania go
  // jako pliku leci wyjątkiem **po** wysłaniu nagłówków. Żądanie `/klient/`
  // zabijało w ten sposób cały serwer: obsługa błędu próbowała odpowiedzieć
  // drugi raz i wywalała proces. Bez hasła, jednym GET-em.
  if (!pelna.startsWith(PUBLIC) || !plikCzytelny(pelna)) return false;

  const naglowki: Record<string, string> = {
    "content-type": TYPY[extname(pelna)] ?? "application/octet-stream",
  };

  // Service worker klienta leży w `/klient/`, a musi obsługiwać `/k/<token>`.
  // Przeglądarka pozwala na szerszy zakres tylko wtedy, gdy serwer sam na to
  // przyzwoli tym nagłówkiem. Bez niego rejestracja z `scope: "/"` jest
  // odrzucana i aplikacja klienta traci tryb offline.
  if (wzgledna === "/klient/sw.js") naglowki["service-worker-allowed"] = "/";

  /**
   * Aplikacja aktualizuje się w miejscu, więc przeglądarka musi za każdym
   * razem **spytać**, czy plik się zmienił. Bez żadnych nagłówków robiła to,
   * co uznała za stosowne: raz pobierała na nowo, raz trzymała starą kopię.
   * Trener po aktualizacji widziałby wtedy starą konsolę, bez żadnego objawu
   * poza tym, że poprawka „nie działa".
   *
   * `no-cache` nie znaczy „nie zapisuj" — znaczy „zapisz, ale zawsze pytaj".
   * Ze znacznikiem wersji odpowiedź na to pytanie to zwykle 304 bez treści,
   * czyli taniej niż pobranie pliku.
   */
  naglowki["cache-control"] = "no-cache";
  naglowki.etag = znacznik(pelna);
  naglowki["accept-ranges"] = "bytes";

  if (req?.headers["if-none-match"] === naglowki.etag) {
    res.writeHead(304, { etag: naglowki.etag, "cache-control": "no-cache" });
    res.end();
    return true;
  }

  /**
   * Kawałek pliku (18.10.2026). Safari na iPhonie i iPadzie gra wideo
   * wyłącznie przez zapytania o zakres bajtów — bez odpowiedzi 206 film
   * w instrukcji dla klienta w ogóle się nie włącza.
   */
  const zakres = /^bytes=(\d*)-(\d*)$/.exec(String(req?.headers.range ?? ""));
  if (zakres) {
    const tresc = readFileSync(pelna);
    const rozmiar = tresc.length;
    const [, a, b] = zakres;
    const od = a === "" ? Math.max(0, rozmiar - Number(b)) : Number(a);
    const doBajtu = a === "" || b === "" ? rozmiar - 1 : Math.min(Number(b), rozmiar - 1);
    if ((a === "" && b === "") || od > doBajtu) {
      res.writeHead(416, { "content-range": `bytes */${rozmiar}` });
      res.end();
      return true;
    }
    res.writeHead(206, {
      ...naglowki,
      "content-range": `bytes ${od}-${doBajtu}/${rozmiar}`,
      "content-length": String(doBajtu - od + 1),
    });
    res.end(tresc.subarray(od, doBajtu + 1));
    return true;
  }

  res.writeHead(200, naglowki);
  res.end(readFileSync(pelna));
  return true;
}
