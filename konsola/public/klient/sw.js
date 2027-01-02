/**
 * Service worker — żeby aplikacja otworzyła się bez zasięgu.
 *
 * Trzymamy tylko szkielet (HTML, CSS, JS). Dane planu idą przez localStorage
 * w app.js, bo muszą przetrwać także wtedy, gdy przeglądarka wyczyści cache.
 */
const CACHE = "trening-v121";
// `index.html` musi być w tej liście: bez niego pierwsza wizyta zapisuje tylko
// arkusz stylów i skrypt, a sama strona trafia do cache dopiero przy drugim
// wejściu — czyli offline działał od trzeciej wizyty, nie od pierwszej.
const SZKIELET = [
  "/klient/index.html", "/klient/style.css", "/klient/karta-cwiczenia.css",
  // Moduły aplikacji — `app.js` importuje resztę; brak jednego to pusty ekran bez zasięgu.
  "/klient/app.js", "/klient/zapis.js", "/klient/karta-cwiczenia.js",
  "/klient/stan.js", "/klient/pomocnicze.js", "/klient/akcje.js",
  "/klient/opis-serii.js", "/klient/ciezary.js", "/klient/widelki.js", "/klient/prowadzenie.js", "/klient/przerwa.js",
  "/klient/banery.js", "/klient/oddech-bieg.js", "/klient/postep.js",
  "/klient/powiadomienia.js", "/klient/nagrania.js", "/klient/pomiary.js",
  "/klient/angielski.js",
  "/klient/manifest.json",
  "/klient/ikona-180.png", "/klient/ikona-192.png", "/klient/ikona-512.png",
];

/**
 * Worker jest zarejestrowany z zakresu `/`, bo klient otwiera `/k/<token>`.
 * Szeroki zakres znaczy jednak, że przez ten kod przechodzą też adresy konsoli
 * trenera — a tych nie wolno serwować z cache aplikacji klienta.
 */
function nasze(sciezka) {
  return sciezka.startsWith("/k/") || sciezka.startsWith("/klient/");
}

/**
 * Aplikacja to kilkanaście plików, które importują się nawzajem — nowy `app.js`
 * ze starym albo brakującym modułem nie uruchomi się wcale. Dlatego komplet
 * trafia do pamięci dopiero wtedy, gdy pobrało się wszystko (25.12.2026).
 */
async function pobierz(plik) {
  const odp = await fetch(plik, { cache: "no-cache" });
  if (!odp.ok) throw new Error(`${plik}: ${odp.status}`);
  // Cała treść od razu: połączenie urwane w połowie pliku ma przerwać pobieranie, nie zapis.
  return [plik, new Response(await odp.blob(), { headers: { "content-type": odp.headers.get("content-type") ?? "" } })];
}
const pobierzKomplet = () => Promise.all(SZKIELET.map(pobierz));
async function zapiszKomplet(komplet) {
  const magazyn = await caches.open(CACHE);
  await Promise.all(komplet.map(([plik, odp]) => magazyn.put(plik, odp)));
}

self.addEventListener("install", (e) => {
  e.waitUntil(pobierzKomplet().then(zapiszKomplet).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((klucze) => Promise.all(klucze.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;

  // Zapytania o dane zawsze z sieci — app.js sam radzi sobie z brakiem odpowiedzi.
  if (url.pathname.startsWith("/api/")) return;

  // Wszystko poza aplikacją klienta zostawiamy przeglądarce.
  if (!nasze(url.pathname)) return;

  // Adres /k/<token> to zawsze ta sama strona.
  const zapytanie = url.pathname.startsWith("/k/") ? "/klient/index.html" : e.request;

  e.respondWith(odpowiedz(e, zapytanie));
});

/**
 * Z cache od razu, ale z odświeżeniem w tle.
 *
 * Wcześniej było samo „z cache, a jak nie ma, to z sieci" — czyli plik raz
 * zapisany zostawał u klienta **na zawsze**. Nowa wersja aplikacji docierała
 * do niego wyłącznie wtedy, gdy ktoś pamiętał podbić `CACHE` w tym pliku.
 * Do tej pory pamiętałem, ale to jest zabezpieczenie oparte na pamięci:
 * jedno przeoczenie i wszyscy klienci zostają ze starym kodem, bez żadnego
 * objawu po stronie trenera.
 *
 * Kolejność jest celowa. Najpierw cache, bo aplikacja ma się otworzyć na
 * siłowni w piwnicy, gdzie zasięgu nie ma — czekanie na sieć znaczyłoby biały
 * ekran. Odświeżenie leci obok i wchodzi w życie przy następnym otwarciu.
 * „Sieć najpierw" dałaby świeższy kod kosztem tego, po co ten worker istnieje.
 *
 * Odświeżamy komplet naraz, nie plik po pliku (25.12.2026, podział `app.js`
 * na moduły) — patrz `odswiezKomplet`.
 */
async function odpowiedz(e, zapytanie) {
  const magazyn = await caches.open(CACHE);
  const zCache = await magazyn.match(zapytanie);
  e.waitUntil(odswiezKomplet());   // odświeżenie kończy się nawet po oddaniu odpowiedzi
  if (zCache) return zCache;
  const zSieci = await fetch(e.request).catch(() => null);
  return zSieci ?? (await magazyn.match("/klient/index.html")) ?? Response.error();
}

/**
 * Pliki zmienione na serwerze bez podbicia `CACHE` (i te, które przeglądarka
 * wyrzuciła z pamięci) — wszystkie albo żaden.
 *
 * Gdy serwer ma już inną wersję (`CACHE` w jego `sw.js` jest inne), nie ruszamy
 * nic: nowa wersja może mieć moduły, których ten worker nie zna. Jej komplet
 * pobierze jej własny worker przy instalacji, do osobnej pamięci, a do tego
 * czasu telefon ma całą poprzednią wersję.
 *
 * Jedno wejście prosi o kilkanaście plików naraz — odświeżenie jest wspólne.
 */
let odswiezanie = null;
function odswiezKomplet() {
  odswiezanie ??= (async () => {
    const komplet = await pobierzKomplet();
    const worker = await fetch("/klient/sw.js", { cache: "no-cache" });
    if (worker.ok && (await worker.text()).includes(`const CACHE = "${CACHE}";`)) await zapiszKomplet(komplet);
  })().catch(() => { /* brak sieci — zostaje to, co jest */ }).finally(() => { odswiezanie = null; });
  return odswiezanie;
}

/*
 * Powiadomienia (29.11.2026): trener odpowiedział na nagranie. Serwer wysyła
 * zaszyfrowane { tytul, tresc, url, tag } (`konsola/powiadomienia.ts`);
 * dotknięcie otwiera aplikację na tym ćwiczeniu — w oknie, które już jest
 * otwarte, albo w nowym.
 */
self.addEventListener("push", (e) => {
  let w = {};
  try { w = e.data ? e.data.json() : {}; } catch { /* pusta — ogólny tekst */ }
  e.waitUntil(self.registration.showNotification(w.tytul || "Trener odpowiedział na Twoje nagranie", {
    body: w.tresc || "",
    tag: w.tag || "od-trenera",
    icon: "/klient/ikona-192.png",
    badge: "/klient/ikona-192.png",
    data: { url: typeof w.url === "string" && w.url.startsWith("/k/") ? w.url : "/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", location.origin).href;
  e.waitUntil((async () => {
    const okna = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const sciezka = new URL(url).pathname;
    const okno = okna.find((o) => new URL(o.url).pathname === sciezka);
    if (okno) {
      await okno.focus();
      return okno.navigate(url).catch(() => {});
    }
    return self.clients.openWindow(url);
  })());
});
