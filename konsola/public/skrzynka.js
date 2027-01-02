/**
 * Góra listy klientów: „Od klientów” (notatki i nagrania) i „Wymaga uwagi”.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, dataKrotko, el, odmiana } from "./wspolne.js";
import { ustawZakladkeProfilu } from "./stan.js";
import { otworzKlienta } from "./nawigacja.js";
import { rozwinOdKlienta } from "./od-klienta.js";

/**
 * Skrzynka „Od klientów” (24.12.2026). Trener: „uprość konsolę” — notatki,
 * nagrania i „za trudne” od wszystkich klientów w jednym miejscu, pogrupowane
 * po kliencie. Na notatkę odpowiadasz od razu tutaj; „✓ Przeczytane” zdejmuje
 * notatki i oceny klienta (to samo robi wejście w jego Analizę). Nagranie
 * zostaje, dopóki go nie skomentujesz — „Otwórz” prowadzi prosto do niego.
 */
export function rysujSkrzynke(grupy) {
  const panel = $("#panel-skrzynka");
  const lista = $("#skrzynka-lista");
  lista.replaceChildren();
  const ile = grupy.reduce((a, g) => a + g.wpisy.length, 0);
  panel.classList.toggle("ukryty", ile === 0);
  $("#skrzynka-licznik").textContent = String(ile);
  if (!ile) return;

  const kiedy = (iso) => {
    const dzien = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
    const dni = Math.round((dzien(Date.now()) - dzien(iso)) / 86_400_000);
    return dni <= 0 ? "dziś" : dni === 1 ? "wczoraj" : dni < 7 ? `${dni} dni temu` : dataKrotko(iso);
  };
  const otworzAnalize = async (klientId) => {
    ustawZakladkeProfilu("analiza");
    await otworzKlienta(klientId);
    rozwinOdKlienta();
  };

  for (const g of grupy) {
    const blok = el("div", "skrzynka-klient");
    const naglowek = el("div", "skrzynka-naglowek");
    naglowek.append(el("span", "nazwa", g.klient), el("span", "meta", g.nazwaPlanu ?? ""));
    const akcje = el("span", "skrzynka-akcje");
    const otworz = el("button", "", "Otwórz");
    otworz.type = "button";
    otworz.title = "Analiza klienta — notatki i nagrania na górze";
    otworz.onclick = () => otworzAnalize(g.klientId);
    akcje.append(otworz);
    if (g.wpisy.some((w) => w.rodzaj !== "nagranie")) {
      const przeczytane = el("button", "poboczny", "✓ Przeczytane");
      przeczytane.type = "button";
      przeczytane.title = "Zdejmuje notatki i oceny tego klienta ze skrzynki (nagrania zostają do komentarza)";
      przeczytane.onclick = async () => {
        przeczytane.disabled = true;
        await api(`/api/klienci/${g.klientId}/przejrzane`, { method: "POST" });
        rysujSkrzynke(await api("/api/od-klientow"));
      };
      akcje.append(przeczytane);
    }
    naglowek.append(akcje);
    blok.append(naglowek);

    for (const w of g.wpisy) {
      const wiersz = el("div", `skrzynka-wpis rodzaj-${w.rodzaj.replace(" ", "-")}`);
      const ikona = { "notatka": "📝", "nagranie": "🎥", "za trudne": "😣" }[w.rodzaj];
      const co = { "notatka": "notatka", "nagranie": "nagranie czeka na komentarz", "za trudne": "„za trudne”" }[w.rodzaj];
      wiersz.append(el("div", "skrzynka-opis",
        `${ikona} ${co} · ${w.lp ? `${w.lp}. ` : ""}${w.nazwa} · T${w.numer} · ${kiedy(w.data)}`));
      if (w.tekst) wiersz.append(el("div", "skrzynka-tekst", `„${w.tekst}”`));
      if (w.rodzaj === "notatka") {
        const odpowiedz = el("button", "link", "Odpowiedz");
        odpowiedz.type = "button";
        odpowiedz.onclick = () => {
          odpowiedz.remove();
          const pole = el("textarea", "skrzynka-odpowiedz");
          pole.rows = 2;
          pole.maxLength = 1000;
          pole.placeholder = "Odpowiedź — klient zobaczy ją przy ćwiczeniu i dostanie powiadomienie";
          const wyslij = el("button", "glowny", "Wyślij");
          wyslij.type = "button";
          wyslij.onclick = async () => {
            const tekst = pole.value.trim();
            if (!tekst) { pole.focus(); return; }
            wyslij.disabled = true;
            try {
              await api("/api/notatki", { method: "PUT",
                body: { planId: w.planId, positionId: w.positionId, tydzien: w.tydzien, odpowiedz: tekst } });
              rysujSkrzynke(await api("/api/od-klientow"));
            } catch (e) { wyslij.disabled = false; alert(e.message); }
          };
          const rzad = el("div", "skrzynka-rzad-odpowiedzi");
          rzad.append(pole, wyslij);
          wiersz.append(rzad);
          pole.focus();
        };
        wiersz.append(odpowiedz);
      }
      if (w.rodzaj === "nagranie") {
        const obejrzyj = el("button", "link", "Obejrzyj i skomentuj");
        obejrzyj.type = "button";
        obejrzyj.onclick = () => otworzAnalize(g.klientId);
        wiersz.append(obejrzyj);
      }
      blok.append(wiersz);
    }
    lista.append(blok);
  }
}

/**
 * Kto dziś wymaga uwagi. Przy kilkunastu klientach arkusz wymagał otwarcia
 * kilkunastu plików, żeby zauważyć, że ktoś zniknął — tu widać to od razu.
 */
export function rysujUwage(pozycje) {
  const panel = $("#panel-uwaga");
  const lista = $("#uwaga-lista");
  lista.replaceChildren();
  panel.classList.toggle("ukryty", pozycje.length === 0);
  if (pozycje.length === 0) return;

  const opisPowodu = (p) => ({
    // Najpilniejszy powód na tej liście: klient nie ma już czego trenować.
    "zrobiony": `przerobił cały cykl (${p.ukonczonych} treningów) — czas na nowy`,
    // Nagrania klienta bez komentarza (29.11.2026).
    "nagrania": `${p.ile} ${odmiana(p.ile, ["nagranie czeka", "nagrania czekają", "nagrań czeka"])} na Twój komentarz`,
    // Nowe notatki klienta od ostatniego przejrzenia (08.12.2026).
    "notatki": `${p.ile} ${odmiana(p.ile, ["nowa notatka", "nowe notatki", "nowych notatek"])} od klienta`,
    // Klient sam zakończył cykl w aplikacji (23.11.2026).
    "zakonczyl klient": `sam zakończył cykl ${p.dni === 0 ? "dziś" : p.dni === 1 ? "wczoraj" : `${p.dni} dni temu`} `
      + `(${p.ukonczonych} z ${p.zaplanowanych} treningów) — czas na nowy plan`,
    "stanal": `${p.dni} dni bez treningu`,
    "nie zaczal": `plan wysłany ${p.dni} dni temu, klient jeszcze nie zaczął`,
    "bez linku": "wysłany, ale klient nie ma linku",
    "koniec cyklu": p.doKonca <= 0
      ? "cykl kończy się dziś"
      : `cykl kończy się za ${p.doKonca} dni`,
    "po cyklu": `cykl skończył się ${p.dni} dni temu — czas na nową wersję`,
  }[p.rodzaj] ?? p.rodzaj);

  for (const w of pozycje) {
    const wiersz = el("div", "pozycja");
    wiersz.append(el("div", "nazwa", w.nazwaPlanu ?? `${w.klient} ${w.wersja}.0`));
    wiersz.append(el("span", "meta powody", w.powody.map(opisPowodu).join(" · ")));
    const otworz = el("button", "", "Otwórz");
    // Przy notatkach i nagraniach — od razu Analiza z rozwiniętym panelem (08.12.2026).
    const odKlienta = w.powody.some((p) => p.rodzaj === "notatki" || p.rodzaj === "nagrania");
    otworz.onclick = async () => {
      if (odKlienta) ustawZakladkeProfilu("analiza");
      await otworzKlienta(w.klientId);
      if (odKlienta) rozwinOdKlienta();
    };
    wiersz.append(otworz);
    lista.append(wiersz);
  }
}
