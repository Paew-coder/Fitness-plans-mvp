/**
 * Zapis treningu: kolejka w telefonie i wysyłanie do serwera.
 *
 * Wydzielone z `app.js` 25.12.2026 (etap stabilizacji). Moduł nie dotyka
 * ekranu — pamięć, sieć i blokadę dostaje z zewnątrz, więc każdy scenariusz
 * da się sprawdzić bez przeglądarki (`testy/zapis-klienta.test.ts`).
 *
 * Zasady, których tu pilnujemy:
 *  1. Zapis nigdy nie ginie po cichu. Pełna pamięć telefonu → zwalniamy to, co
 *     serwer odda jeszcze raz; jak dalej brak miejsca → zapis czeka w pamięci
 *     otwartej aplikacji i wychodzi od razu.
 *  2. „Spróbuj później” (brak sieci, chwilowy błąd serwera, strona logowania
 *     hotelowego wi-fi) to nie to samo, co „tego nie da się zapisać” (odmowa
 *     serwera z powodem). Pierwsze zostaje w kolejce, drugie trafia na listę
 *     niezapisanych, którą klient widzi, dopóki jej nie potwierdzi.
 *  3. Kolejność zapisów tego samego ćwiczenia jest zachowana — zapis niesie
 *     całą listę serii, więc starszy po nowszym cofnąłby trening.
 */

/** Ile czekamy na odpowiedź, zanim uznamy, że sieci nie ma. */
export const CZAS_ODPOWIEDZI_MS = 30_000;
/** Kody, które znaczą „spróbuj później”, choć zaczynają się od 4. */
const CHWILOWE = new Set([408, 425, 429]);
const NIEZAPISANYCH_NAJWYZEJ = 20;

/**
 * Tożsamość zadania. Po niej usuwamy je z kolejki — nie po miejscu na liście,
 * bo tę samą kolejkę może opróżniać druga otwarta karta. Zadania sprzed tej
 * wersji nie mają `id`; starczy ich treść.
 */
const tozsamosc = (z) => z.id ?? JSON.stringify(z);
let licznik = 0;
export const noweId = () => `${Date.now().toString(36)}-${(licznik++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Czego dotyczy zadanie: ćwiczenie w tygodniu, seria maksymalna, dzień… */
const cel = ({ sciezka, dane = {} }) =>
  [dane.planId, sciezka === "/topset" ? sciezka : "", dane.positionId ?? dane.cwiczenieId ?? sciezka, dane.tydzien, dane.dzien].join("|");

/** Rodzaj wpisu: serie i ocena tego samego ćwiczenia to dwie różne rzeczy. */
const rodzaj = (z) => [z.sciezka, cel(z), z.dane?.serie ? "serie" : ""].join("|");
/** Numery serii, które ten zapis zmienia (bez `bylo` — wszystkie). */
const zmienioneSerie = ({ serie, bylo }) => (Array.isArray(serie)
  ? Array.from({ length: Math.max(serie.length, bylo?.length ?? 0) }, (_, i) => i)
    .filter((i) => !Array.isArray(bylo) || !taSama(bylo[i], serie[i])) : []);

/** Kolejki po innych linkach na tym telefonie; odłożone uszkodzone pomijamy. */
const innaKolejka = (k, moja) => k.startsWith("kolejka-") && k !== moja && !k.endsWith("-uszkodzona");

/**
 * @param {object} o
 * @param {string} o.token        link klienta
 * @param {Storage} o.magazyn     `localStorage`; `klucze()` — nazwy wszystkich wpisów
 * @param {typeof fetch} o.pobierz
 * @param {() => boolean} [o.zwolnij]  zwalnia trochę miejsca; `false`, gdy nie ma już czego
 * @param {(praca: () => Promise<any>) => Promise<any>} [o.wylacznie]  jedno opróżnianie naraz między kartami
 * @param {(stan: object) => void} [o.zmiana]  wołane po każdej zmianie stanu
 * @param {(widok: object) => void} [o.nowyWidok]  plan z serwera, gdy nic już nie czeka —
 *   wołane od razu, żeby żaden zapis nie wszedł między sprawdzenie kolejki a podmianę widoku
 */
export function utworzKolejke({ token, magazyn, pobierz, zwolnij = () => false, wylacznie = (p) => p(), zmiana = () => {},
  nowyWidok = () => {}, czas = CZAS_ODPOWIEDZI_MS }) {
  const KLUCZ = `kolejka-${token}`;
  const KLUCZ_NIEZAPISANYCH = `niezapisane-${token}`;
  /** Zadania, które nie zmieściły się w pamięci telefonu — do zamknięcia aplikacji. */
  let ulotne = [];
  /** Cała lista niezapisanych, gdy nie zmieściła się w pamięci telefonu; inaczej `null`. */
  let niezapisaneUlotne = null;
  /** Załatwione, których nie dało się wykreślić z pamięci telefonu — bez tego szłyby w kółko. */
  const zalatwione = new Set();
  let wysyla = false;
  /** Dlaczego ostatnia próba stanęła: „siec”, „serwer”, „link” albo `null`. */
  let przyczyna = null;

  let uszkodzenieZgloszone = false;
  function czytajListe(klucz) {
    let tekst = null;
    try { tekst = magazyn.getItem(klucz); } catch { return []; }
    if (!tekst) return [];
    try {
      const lista = JSON.parse(tekst);
      if (Array.isArray(lista)) return lista.filter((z) => z && typeof z === "object");
    } catch { /* niżej */ }
    // Uszkodzona kolejka blokowała dotąd każdy następny zapis. Odkładamy ją
    // na bok (do ewentualnego odczytania) i zaczynamy od pustej.
    try { magazyn.setItem(`${klucz}-uszkodzona`, tekst); } catch { /* brak miejsca */ }
    try { magazyn.removeItem(klucz); } catch { /* trudno */ }
    // Klient ma o tym wiedzieć: te wpisy do trenera nie dojdą.
    if (!uszkodzenieZgloszone) {
      uszkodzenieZgloszone = true;
      odrzuc({ id: noweId(), sciezka: "/uszkodzone", dane: {}, opis: "Wpisy zapamiętane w telefonie" },
        "Pamięć telefonu się uszkodziła i nie da się ich odczytać. Sprawdź ostatni trening i wpisz to, czego brakuje.");
    }
    return [];
  }

  /** Zapis listy; przy braku miejsca zwalnia je i próbuje dalej. */
  function zapiszListe(klucz, lista) {
    const tekst = JSON.stringify(lista);
    for (;;) {
      try {
        if (lista.length === 0) magazyn.removeItem(klucz); else magazyn.setItem(klucz, tekst);
        return true;
      } catch {
        let zwolnione = false;
        try { zwolnione = zwolnij(); } catch { /* bez pamięci */ }
        if (!zwolnione) return false;
      }
    }
  }

  const wszystkie = () => [...czytajListe(KLUCZ), ...ulotne].filter((z) => !zalatwione.has(tozsamosc(z)));

  /** Zwolniło się miejsce? Zadania z otwartej aplikacji wracają do pamięci telefonu. */
  function utrwal() {
    if (ulotne.length > 0 && zapiszListe(KLUCZ, wszystkie())) ulotne = [];
    return ulotne.length === 0;
  }

  function usun(zadanie) {
    const id = tozsamosc(zadanie);
    const bez = (lista) => {
      const i = lista.findIndex((z) => tozsamosc(z) === id);
      return i < 0 ? lista : lista.filter((_, j) => j !== i);
    };
    ulotne = bez(ulotne);
    const zapisane = czytajListe(KLUCZ);
    const reszta = bez(zapisane);
    if (reszta.length === zapisane.length) return;
    if (zapiszListe(KLUCZ, reszta)) return;
    // Nie da się zapisać nawet krótszej listy: wysłane zadanie nie może w niej
    // zostać (przy następnym otwarciu poszłoby drugi raz, po nowszych).
    try { magazyn.removeItem(KLUCZ); } catch { /* trudno */ }
    if (zapiszListe(KLUCZ, reszta)) return;
    // Pamięć tylko do odczytu: zadanie zostało na liście — zapamiętujemy, że jest załatwione.
    if (czytajListe(KLUCZ).some((z) => tozsamosc(z) === id)) zalatwione.add(id);
    else ulotne = [...reszta, ...ulotne];
  }

  const niezapisane = () => niezapisaneUlotne ?? czytajListe(KLUCZ_NIEZAPISANYCH);

  function ustawNiezapisane(lista) {
    niezapisaneUlotne = zapiszListe(KLUCZ_NIEZAPISANYCH, lista) ? null : lista;
  }

  function odrzuc(zadanie, powod) {
    // Jedna seria to dwa zapisy (kilogramy i powtórzenia) — klient ma zobaczyć jeden wpis, nie dwa.
    const teSame = (n) => rodzaj(n) === rodzaj(zadanie);
    const lista = niezapisane();
    const numery = [...new Set([...lista.filter(teSame).flatMap((n) => n.numery ?? []), ...zmienioneSerie(zadanie.dane)])];
    ustawNiezapisane([...lista.filter((n) => !teSame(n)),
      { id: zadanie.id, sciezka: zadanie.sciezka, dane: zadanie.dane, opis: zadanie.opis, powod, kiedy: new Date().toISOString(), numery }]
      .slice(-NIEZAPISANYCH_NAJWYZEJ));
  }

  /**
   * Klient poprawił to, czego serwer nie przyjął, i poprawka doszła — „Nie
   * zapisano” znika samo. Przy seriach dopiero wtedy, gdy poprawione są
   * wszystkie odrzucone: następna seria nie załatwia poprzedniej.
   */
  function naprawione(zadanie) {
    const lista = niezapisane();
    if (lista.length === 0) return;
    const zmienione = new Set(zmienioneSerie(zadanie.dane));
    const nowa = lista.flatMap((n) => {
      if (rodzaj(n) !== rodzaj(zadanie)) return [n];
      const numery = (n.numery ?? []).filter((i) => !zmienione.has(i));
      return numery.length > 0 ? [{ ...n, numery }] : [];
    });
    if (JSON.stringify(nowa) !== JSON.stringify(lista)) ustawNiezapisane(nowa);
  }

  function stan() {
    return { czeka: wszystkie().length, ulotnych: ulotne.length, wysyla, przyczyna, niezapisane: niezapisane() };
  }
  const oglos = () => zmiana(stan());

  /** Jedno zadanie → co z nim dalej. */
  async function wyslijJedno(zadanie) {
    const przerwij = new AbortController();
    const zegar = setTimeout(() => przerwij.abort(), czas);
    try {
      // Po `idZapisu` serwer poznaje ponowienie i nie nakłada starego zapisu na
      // nowszy (z drugiego urządzenia albo drugiej karty). Starsze zadania go nie mają.
      const tresc = JSON.stringify(zadanie.id ? { ...zadanie.dane, idZapisu: String(zadanie.id) } : zadanie.dane);
      const odp = await pobierz(`/api/klient/${token}${zadanie.sciezka}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: tresc,
        signal: przerwij.signal,
        // Zapis w drodze dochodzi także wtedy, gdy klient właśnie zamyka aplikację.
        // Przeglądarka przyjmuje tak najwyżej 64 KB.
        ...(tresc.length < 30_000 ? { keepalive: true } : {}),
      });
      const dane = await odp.json().catch(() => undefined);
      // Odpowiedź, która nie jest nasza (np. strona logowania wi-fi z kodem
      // 200), nie znaczy, że trening jest u trenera.
      const nasza = dane !== null && typeof dane === "object";
      if (odp.ok) return nasza ? { co: "zapisane", dane } : { co: "siec" };
      if (nasza && dane.linkNieaktualny) return { co: "link" };
      // Tylko 500 z naszym komunikatem dotyczy tego zadania; 502–504 to cały serwer.
      if (odp.status >= 500) return nasza && odp.status === 500 ? { co: "to-zadanie" } : { co: "serwer" };
      if (CHWILOWE.has(odp.status) || !nasza || typeof dane.blad !== "string") return { co: "serwer" };
      return { co: "odmowa", powod: dane.blad };
    } catch {
      return { co: "siec" };
    } finally {
      clearTimeout(zegar);
    }
  }

  /**
   * Opróżnia kolejkę. Widok z serwera oddaje dopiero, gdy nic już nie czeka:
   * odpowiedź na zapis niesie stan sprzed zapisów, które stoją za nim, i wzięta
   * od razu zdejmowałaby z telefonu serię wpisaną przed chwilą.
   */
  async function oproznij() {
    let ostatniWidok = null;
    let odrzucone = 0;
    /*
     * Zadanie, na którym serwer się wywraca, nie może zatrzymać całej reszty.
     * Pomijamy je w tej próbie razem z późniejszymi o tym samym (kolejność!),
     * a zostaje w kolejce do następnej.
     */
    const pominieteCele = new Set();
    const pominiete = new Set();
    przyczyna = null;
    wysyla = true;
    try {
      for (;;) {
        const lista = wszystkie();
        const zadanie = lista.find((z) => !pominiete.has(tozsamosc(z)));
        if (!zadanie) break;
        // Zakończenie dnia i cyklu nie wyprzedza zapisów, które jeszcze czekają.
        const konczy = zadanie.sciezka === "/dzien" || zadanie.sciezka === "/koniec";
        if (pominieteCele.has(cel(zadanie)) || (konczy && pominiete.size > 0)) {
          pominiete.add(tozsamosc(zadanie));
          continue;
        }
        oglos();
        const wynik = await wyslijJedno(zadanie);
        if (wynik.co === "zapisane") {
          usun(zadanie);
          naprawione(zadanie);
          // Odpowiedź bez planu znaczy „zapisane, ale trener właśnie poprawia
          // cykl” — nie zastępuje planu, który klient ma na ekranie.
          if (wynik.dane.planId) ostatniWidok = wynik.dane;
        } else if (wynik.co === "odmowa") {
          usun(zadanie);
          odrzuc(zadanie, wynik.powod);
          odrzucone++;
        } else if (wynik.co === "to-zadanie") {
          pominiete.add(tozsamosc(zadanie));
          pominieteCele.add(cel(zadanie));
          przyczyna = "serwer";
        } else {
          przyczyna = wynik.co;
          break;
        }
      }
    } finally {
      wysyla = false;
      utrwal();
    }
    const wyslane = wszystkie().length === 0;
    if (wyslane && ostatniWidok) nowyWidok(ostatniWidok);
    oglos();
    return { wyslane, odrzucone };
  }

  /**
   * Trwające opróżnianie. Naraz może trwać tylko jedno — w tej karcie (łańcuch)
   * i między kartami (`wylacznie`). Równolegle te same zadania szły dwa razy,
   * a odpowiedź na starsze nadpisywała świeższy widok.
   */
  let trwa = Promise.resolve();

  return {
    /** Dopisuje zapis. Nie rzuca nigdy; `false` — tylko w otwartej aplikacji. */
    dodaj({ id = noweId(), sciezka, dane, opis }) {
      ulotne.push({ id, sciezka, dane: JSON.parse(JSON.stringify(dane)), ...(opis ? { opis } : {}) });
      const trwale = utrwal();
      oglos();
      return trwale;
    },
    wyslij() {
      const teraz = trwa.then(() => wylacznie(oproznij));
      trwa = teraz.catch(() => {});
      return teraz;
    },
    zadania: wszystkie,
    stan,
    /** Czy któreś z tych zadań już wyszło — z tej albo z innej karty. */
    wyszloZ(zadania) {
      const czekaja = new Set(wszystkie().map(tozsamosc));
      return zadania.some((z) => !czekaja.has(tozsamosc(z)));
    },
    /** Co się stało z zapisem: „czeka”, „odrzucone” albo „zapisane”. */
    los(id) {
      if (wszystkie().some((z) => z.id === id)) return "czeka";
      return niezapisane().some((n) => n.id === id) ? "odrzucone" : "zapisane";
    },
    /**
     * Trener dał nowy link, a na starym zostały niewysłane wpisy (25.12.2026):
     * bierzemy te, które dotyczą planu, który klient ma teraz — cudze, z innego
     * planu na tym samym telefonie, zostają. Idą przed nowymi, bo są starsze.
     * Ze starego miejsca znikają dopiero, gdy są zapisane w nowym.
     */
    przejmijPoStarymLinku(planId) {
      if (!planId) return;
      let klucze = [];
      try { klucze = (magazyn.klucze?.() ?? []).filter((k) => innaKolejka(k, KLUCZ)); } catch { /* bez pamięci */ }
      for (const klucz of klucze) {
        let lista = null;
        try { lista = JSON.parse(magazyn.getItem(klucz) ?? "null"); } catch { /* cudza uszkodzona — nie ruszamy */ }
        if (!Array.isArray(lista)) continue;
        const nasze = lista.filter((z) => z?.dane?.planId === planId);
        if (nasze.length === 0) continue;
        const teraz = czytajListe(KLUCZ);
        const mamy = new Set(teraz.map(tozsamosc));
        if (!zapiszListe(KLUCZ, [...nasze.filter((z) => !mamy.has(tozsamosc(z))), ...teraz])) continue;
        const reszta = lista.filter((z) => z?.dane?.planId !== planId);
        try {
          if (reszta.length > 0) magazyn.setItem(klucz, JSON.stringify(reszta)); else magazyn.removeItem(klucz);
        } catch { /* zostaną dwa razy — serwer pozna je po `idZapisu` */ }
      }
      oglos();
    },
    /** Klient przeczytał, czego nie udało się zapisać. */
    potwierdzNiezapisane() {
      niezapisaneUlotne = null;
      try { magazyn.removeItem(KLUCZ_NIEZAPISANYCH); } catch { niezapisaneUlotne = []; }
      oglos();
    },
  };
}

const pustaSeria = (s) => !s || (!s.ciezar && !s.powtorzenia);
const taSama = (a, b) => (pustaSeria(a) && pustaSeria(b))
  || ((a?.ciezar || null) === (b?.ciezar || null) && (a?.powtorzenia || null) === (b?.powtorzenia || null));

/**
 * Serie z dwóch urządzeń naraz (25.12.2026): telefon i tablet z tym samym planem.
 *
 * Zapis niesie całą listę serii, więc ekran otwarty wcześniej kasował to, co
 * klient wpisał na drugim. `bylo` to lista, z której ten ekran wychodził:
 * zmieniamy tylko serie, które klient na nim ruszył, resztę zostawiamy taką,
 * jaka jest u trenera. Ta sama seria poprawiona w obu miejscach — wygrywa
 * zapis, który przyszedł później. Używa tego serwer i `nalozCzekajace`.
 */
export function scalSerie(bylo, moje, teraz) {
  const wynik = Array.from({ length: Math.max(bylo.length, moje.length, teraz.length) }, (_, i) =>
    (taSama(bylo[i], moje[i]) ? teraz[i] : moje[i]) ?? { ciezar: null, powtorzenia: null });
  while (wynik.length > 0 && pustaSeria(wynik.at(-1))) wynik.pop();
  return wynik;
}

/**
 * Serie na otwartej karcie po odmowie serwera: to, czego u trenera nie ma,
 * przestaje być punktem wyjścia. Bez tego następny zapis mówiłby „tej serii
 * nie ruszałem” i na ekranie stałaby seria, której serwer nigdy nie dostał.
 */
export const bezOdrzuconych = (naKarcie, uTrenera) =>
  naKarcie.map((s, i) => (taSama(s, uTrenera[i]) ? s : { ciezar: null, powtorzenia: null }));

/**
 * Widok z serwera (albo starszy z pamięci) uzupełniony o to, co jeszcze czeka
 * w kolejce.
 *
 * Bez tego po ponownym otwarciu aplikacji bez zasięgu — albo gdy odczyt planu
 * się udał, a wysyłka nie — z ekranu znikały serie wpisane wcześniej. Następna
 * seria tego ćwiczenia zapisywała się wtedy na krótszej liście i u trenera
 * poprzednie przepadały.
 */
export function nalozCzekajace(widok, zadania) {
  if (!widok?.planId) return widok;
  for (const { sciezka, dane = {} } of zadania) {
    if (dane.planId && dane.planId !== widok.planId) continue;
    if ("resetOd" in dane && (dane.resetOd ?? null) !== (widok.resetOd ?? null)) continue;
    if (sciezka === "/koniec") { widok.zakonczony = true; widok.zakonczonyPrzez = "klient"; continue; }
    const dni = widok.tygodnie?.find((t) => t.tydzien === dane.tydzien)?.dni ?? [];
    if (sciezka === "/dzien") {
      const d = dni.find((x) => x.dzien === dane.dzien);
      if (d) {
        d.ukonczony = true;
        for (const c of d.cwiczenia ?? []) c.feedback ??= "OK";
      }
      continue;
    }
    for (const d of dni) {
      if (sciezka === "/topset") {
        const ts = (d.topSety ?? []).find((x) => x.positionId === dane.positionId);
        if (ts) {
          ts.klient = dane.feedback || dane.kg
            ? { ...(dane.feedback ? { feedback: dane.feedback } : {}), ...(dane.kg ? { kg: dane.kg } : {}) } : null;
        }
        continue;
      }
      const c = (d.cwiczenia ?? []).find((x) => x.positionId === dane.positionId);
      if (!c) continue;
      if (sciezka === "/notatka") c.notatka = dane.tekst || null;
      if (sciezka === "/odczucie") {
        if ("feedback" in dane) c.feedback = dane.feedback || null;
        if (Array.isArray(dane.serie)) {
          c.serieWykonane = Array.isArray(dane.bylo) ? scalSerie(dane.bylo, dane.serie, c.serieWykonane ?? []) : dane.serie;
        }
      }
    }
  }
  return widok;
}
