/**
 * Analiza biegu — ekran (05.12.2026). Liczenie w `bieg.js`; tu panele,
 * rysunek na obrazie, wykres podskakiwania i zapis u klienta.
 *
 * Wejście z konsoli: „Analiza biegu” → `/ruch/?tryb=bieg` (ćwiczenie „Bieg”,
 * nagrywanie do 120 kl./s, pola wzrost / prędkość bieżni / płeć). Zapisana
 * analiza z profilu klienta: `/ruch/?tryb=bieg&bieg=<id>` — film z serwera,
 * „Analizuj”, a zapis aktualizuje wyniki.
 *
 * Wszystko, co liczy MediaPipe, dzieje się w przeglądarce trenera; na serwer
 * idzie film i podsumowanie, dopiero po „Zapisz analizę u klienta”.
 */
import { analizaBiegu, JAK_NAGRAC_BIEG, NORMY_BIEGU, ocenaNormy, podsumowanieBiegu } from "./bieg.js";

const $ = (s) => document.querySelector(s);
const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};
const liczba = (n, m = 1) => (n === null || n === undefined ? "—" : Number(n).toFixed(m).replace(".", ","));
const znak = (n, m = 1) => {
  if (n === null || n === undefined) return "—";
  const z = Number(Number(n).toFixed(m));
  return z === 0 ? liczba(0, m) : `${z > 0 ? "+" : ""}${liczba(z, m)}`;
};
const OPIS_OCENY = { dobrze: "w normie", uwaga: "na granicy", poza: "poza normą" };

/**
 * @param {object} e — ekran analizy: `sesja()`, `biezaca()`, `pokazKlatke(i)`,
 *   `plikFilmu()` (ostatnio wczytany film), `otworzPlik(plik)`, `rysuj()`,
 *   `profil()` (bieżący profil ćwiczenia).
 */
export function ustawBieg(e) {
  const parametry = new URLSearchParams(location.search);
  const tryb = parametry.get("tryb") === "bieg";
  const zapisana = parametry.get("bieg");
  const stan = { wynik: null, zapisanaId: zapisana, klientZapisu: null };

  const opcje = () => {
    const wzrost = Number($("#wzrost-biegacza").value);
    const predkosc = Number(String($("#predkosc-biezni").value).replace(",", "."));
    return {
      wzrostCm: wzrost >= 100 && wzrost <= 230 ? wzrost : null,
      predkoscKmh: predkosc >= 2 && predkosc <= 35 ? predkosc : null,
      model: $("#plec-biegacza").value,
    };
  };
  const jestBieg = () => e.profil()?.id === "bieg";

  // ── tryb z konsoli ───────────────────────────────────────────────
  if (tryb) {
    document.title = "Analiza biegu — CraftMyPlan";
    $(".naglowek-ruchu h1").textContent = "Analiza biegu";
    const pod = $(".naglowek-ruchu .podtytul");
    if (pod) pod.textContent = "Bieżnia, kamera z boku → kroki, overstriding, podskakiwanie bioder, głowy i środka ciężkości, lewa i prawa noga.";
    $("#cwiczenie").value = "bieg";
    $("#cwiczenie").dispatchEvent(new Event("change"));
  }
  const lista = $("#lista-jak-nagrac-bieg");
  for (const t of JAK_NAGRAC_BIEG) lista.append(el("li", "", t));
  const pokazUstawienia = () => {
    const bieg = $("#cwiczenie").value === "bieg";
    $("#ustawienia-biegu").classList.toggle("ukryty", !bieg);
    $("#jak-nagrac-bieg").classList.toggle("ukryty", !bieg);
    $(".przelacznik-sztangi").classList.toggle("ukryty", bieg);
    // W biegu bez pasa śródstopia — sam środek ciężkości i jego rzut na podłoże.
    $("#ustawienia-pasma")?.classList.toggle("ukryty", bieg);
    // Sztanga (koniec gryfu, śledzenie, perspektywa) — tylko przy przysiadzie (12.12.2026).
    document.body.classList.toggle("tryb-bieg", bieg);
    // Safari nie chowa opcji listy przez CSS — wyłączona i ukryta wprost.
    const opcjaSztangi = $('#miejsce-obciazenia option[value="sztanga"]');
    if (opcjaSztangi) { opcjaSztangi.hidden = bieg; opcjaSztangi.disabled = bieg; }
    if (bieg) {
      $("#ze-sztanga").checked = false;
      if ($("#miejsce-obciazenia").value === "sztanga") {
        $("#miejsce-obciazenia").value = "barki";
        $("#miejsce-obciazenia").dispatchEvent(new Event("change"));
      }
    }
  };
  $("#cwiczenie").addEventListener("change", pokazUstawienia);
  pokazUstawienia();
  for (const id of ["#wzrost-biegacza", "#predkosc-biezni", "#plec-biegacza"]) {
    $(id).addEventListener("change", () => { if (e.sesja() && jestBieg()) przelicz(); });
  }

  // ── zapisana analiza z profilu klienta ───────────────────────────
  if (zapisana) {
    const baner = $("#baner-biegu");
    const przycisk = $("#analizuj-zapisany-bieg");
    baner.classList.remove("ukryty");
    (async () => {
      try {
        const meta = await (await fetch(`/api/analizy-biegu/${encodeURIComponent(zapisana)}`, { cache: "no-store" })).json();
        if (meta.blad) throw new Error(meta.blad);
        stan.klientZapisu = { id: meta.klientId, nazwa: meta.klient };
        $("#opis-zapisanego-biegu").textContent = `Analiza biegu: ${meta.klient ?? "klient"} · ${new Date(meta.data).toLocaleDateString("pl-PL")}`;
        if (meta.wyniki?.wzrostCm) $("#wzrost-biegacza").value = meta.wyniki.wzrostCm;
        if (meta.wyniki?.predkoscKmh) $("#predkosc-biezni").value = String(meta.wyniki.predkoscKmh).replace(".", ",");
        if (meta.notatka) $("#notatka-biegu").value = meta.notatka;
        const r = await fetch(`/api/analizy-biegu/${encodeURIComponent(zapisana)}/film`, { cache: "no-store" });
        if (!r.ok) throw new Error("Nie udało się pobrać filmu.");
        const blob = await r.blob();
        const plik = new File([blob], `bieg-${new Date(meta.data).toISOString().slice(0, 10)}.${blob.type.includes("webm") ? "webm" : "mp4"}`, { type: blob.type });
        przycisk.disabled = false;
        przycisk.textContent = "Analizuj nagranie";
        przycisk.onclick = () => e.otworzPlik(plik);
        rysujWyborKlienta();
      } catch (b) {
        przycisk.textContent = "Nie udało się wczytać";
        $("#opis-zapisanego-biegu").textContent = b.message;
      }
    })();
  }

  // ── liczenie i panele ────────────────────────────────────────────
  function przelicz() {
    // Ćwiczenie mogło przyjść z wczytanej analizy (bez zmiany listy) — pola i pas śródstopia wg niego.
    pokazUstawienia();
    const s = e.sesja();
    stan.wynik = s && jestBieg() ? analizaBiegu(s, opcje()) : null;
    $("#panel-biegu").classList.toggle("ukryty", !stan.wynik);
    $("#panel-zapisu-biegu").classList.toggle("ukryty", !stan.wynik);
    if (!stan.wynik) return;
    rysujWyniki();
    rysujStrony();
    rysujKroki();
    rysujWykres();
    $("#uwagi-biegu").textContent = stan.wynik.uwagi.join(" ");
    e.rysuj();
  }

  const chip = (klucz, wartosc) => {
    const o = ocenaNormy(klucz, wartosc);
    if (!o) return null;
    const c = el("span", `ocena-normy ${o}`, OPIS_OCENY[o]);
    c.title = NORMY_BIEGU[klucz]?.opis ?? "";
    return c;
  };

  /*
   * Uproszczenie (12.12.2026). Trener: „tutaj się bardzo dużo dzieje — uprościć
   * bez utraty funkcjonalności”. Podsumowanie — kafelki zamiast tabeli (trzy
   * podskakiwania w jednym); lewa/prawa — cztery najważniejsze wiersze na
   * wierzchu, reszta pod „＋ więcej”. Opisy i normy — w dymkach i w „Normy”.
   */
  const kafelek = (etykieta, wartosc, ocena, info) => {
    const k = el("div", "kafelek-biegu");
    if (info) k.title = info;
    k.append(el("span", "etykieta-kafelka", etykieta), el("strong", "wartosc-kafelka", wartosc));
    if (ocena) k.append(ocena);
    return k;
  };

  function rysujWyniki() {
    const w = stan.wynik;
    const j = w.jednostka;
    const cm = j === "cm";
    const siatka = el("div", "kafelki-biegu");
    const podskoki = el("div", "kafelek-biegu kafelek-podskokow");
    podskoki.title = `${NORMY_BIEGU.oscylacja.opis} Głowa — środek głowy (nos i uszy); czubka głowy model nie ma.`;
    podskoki.append(el("span", "etykieta-kafelka", "Podskakiwanie"));
    for (const [nazwa, v, norma] of [["biodra", w.oscylacjaBioder, true], ["środek ciężkości", w.oscylacjaSrodka, true], ["głowa", w.oscylacjaGlowy, false]]) {
      const r = el("div", "podskok");
      r.append(el("span", "", nazwa), el("strong", "", `${liczba(v)} ${j}`));
      const c = norma && cm ? chip("oscylacja", v) : null;
      if (c) r.append(c);
      podskoki.append(r);
    }
    siatka.append(
      kafelek("Kadencja", w.kadencja ? `${w.kadencja} kroków/min` : "—", null, NORMY_BIEGU.kadencja.opis),
      kafelek("Długość kroku", w.dlugoscKrokuCm ? `${w.dlugoscKrokuCm} cm` : "—", null,
        w.dlugoscKrokuCm ? "Z prędkości bieżni i kadencji." : "Wpisz prędkość bieżni, żeby ją policzyć."),
      kafelek("Współczynnik pionowy", w.wspolczynnikPionowy !== null ? `${liczba(w.wspolczynnikPionowy)}%` : "—",
        chip("wspolczynnikPionowy", w.wspolczynnikPionowy),
        `${NORMY_BIEGU.wspolczynnikPionowy.opis}${w.wspolczynnikPionowy === null ? " Wpisz wzrost i prędkość bieżni." : ""}`),
      kafelek("Pochylenie tułowia", `${znak(w.pochylenieTulowia)}°`, null, "Do przodu dodatnie; linia biodra–bark od pionu, mediana z nagrania."),
      podskoki,
    );
    $("#wyniki-biegu").replaceChildren(siatka);
  }

  const WIERSZE_STRON = [
    // [klucz, etykieta, format, norma, zawsze widoczny]
    ["pietaPrzedBiodrami", (j) => `Pięta przed linią bioder (${j})`, (v) => znak(v), "odlegloscPiety", true],
    ["katGoleni", () => "Kąt goleni (+ kostka przed kolanem)", (v) => `${znak(v)}°`, "katGoleni", true],
    ["kolanoWKontakcie", () => "Zgięcie kolana w kontakcie", (v) => `${liczba(v, 0)}°`, "kolanoWKontakcie", true],
    ["czasKontaktuMs", () => "Czas kontaktu z podłożem", (v) => `${liczba(v, 0)} ms`, null, true],
    ["katStopy", () => "Kąt stopy (+ palce w górę)", (v) => `${znak(v)}°`, "katStopy", false],
    ["kolanoNajwyzej", () => "Największe zgięcie kolana w podporze", (v) => `${liczba(v, 0)}°`, "kolanoNajwyzej", false],
    ["opadanieBioder", (j) => `Opadanie bioder po kontakcie (${j})`, (v) => liczba(v), null, false],
    ["opadanieGlowy", (j) => `Opadanie głowy po kontakcie (${j})`, (v) => liczba(v), null, false],
    ["opadanieSrodka", (j) => `Opadanie środka ciężkości (${j})`, (v) => liczba(v), null, false],
  ];
  let wszystkieWiersze = false;

  /*
   * Widełki (13.12.2026): zielone / pomarańczowe / czerwone dla pięty przed
   * linią bioder i kąta goleni — te same progi, którymi barwią się liczby
   * i napis na filmie. Progi są stałe (nie zależą od wzrostu ani prędkości).
   */
  function widelki(cm) {
    const blok = el("div", "widelki-biegu");
    const fmt = (v) => String(v).replace(".", ",");
    for (const [klucz, nazwa, jedn] of [["odlegloscPiety", "Pięta przed linią bioder", " cm"], ["katGoleni", "Kąt goleni", "°"]]) {
      const [a, b] = NORMY_BIEGU[klucz].progi;
      const w = el("div", "wiersz-widelek");
      w.title = NORMY_BIEGU[klucz].opis;
      w.append(el("span", "nazwa-widelek", nazwa));
      if (klucz === "odlegloscPiety" && !cm) {
        w.append(el("span", "wskazowka", "w centymetrach po wpisaniu wzrostu"));
      } else {
        w.append(el("span", "ocena-normy dobrze", `≤ ${fmt(a)}${jedn}`),
          el("span", "ocena-normy uwaga", `${fmt(a)}–${fmt(b)}${jedn}`),
          el("span", "ocena-normy poza", `> ${fmt(b)}${jedn}`));
      }
      blok.append(w);
    }
    return blok;
  }

  function rysujStrony() {
    const w = stan.wynik;
    const j = w.jednostka;
    const cm = j === "cm";
    const krokow = { L: w.strony.L.krokow ?? 0, P: w.strony.P.krokow ?? 0 };
    // Z jednego kroku na nogę różnica L/P nic nie mówi — szara, z wyjaśnieniem.
    const malo = Math.min(krokow.L, krokow.P) < 2;
    const t = el("table", `tabela tabela-biegu-strony${wszystkieWiersze ? " wszystkie-wiersze" : ""}`);
    const g = el("tr");
    const krokiOpis = (n) => `${n} ${n === 1 ? "krok" : n >= 2 && n <= 4 ? "kroki" : "kroków"}`;
    g.append(el("th", "", "W pierwszym kontakcie i w podporze"));
    for (const [s, n] of [["L", "Lewa"], ["P", "Prawa"]]) {
      const th = el("th", "liczba", n);
      th.append(el("span", "kroki-strony", krokiOpis(krokow[s])));
      g.append(th);
    }
    g.append(el("th", "liczba", "Różnica"));
    t.append(g);
    for (const [klucz, etykieta, format, norma, zawsze] of WIERSZE_STRON) {
      const r = el("tr", zawsze ? "" : "wiersz-dodatkowy");
      const th = el("th", "", etykieta(j));
      if (norma) th.title = NORMY_BIEGU[norma].opis;
      r.append(th);
      const normaWartosci = norma === "odlegloscPiety" && !cm ? null : norma;
      for (const s of ["L", "P"]) {
        const v = w.strony[s][klucz];
        const td = el("td", "liczba", format(v));
        const o = normaWartosci ? ocenaNormy(normaWartosci, v) : null;
        if (o) td.classList.add(`wartosc-${o}`);
        r.append(td);
      }
      const roznica = w.asymetria[klucz];
      const tdR = el("td", "liczba", roznica ? `${roznica.jednostka === "°" ? liczba(roznica.wartosc) : roznica.wartosc}${roznica.jednostka}` : "—");
      if (malo) {
        tdR.classList.add("niepewny");
        tdR.title = "Za mało kroków na jedną z nóg, żeby porównać — nagraj dłużej (10–20 s biegu).";
      } else {
        const o = roznica ? ocenaNormy(roznica.norma, roznica.wartosc) : null;
        if (o && o !== "dobrze") tdR.classList.add(`wartosc-${o}`);
        tdR.title = NORMY_BIEGU[roznica?.norma ?? "asymetria"].opis;
      }
      r.append(tdR);
      t.append(r);
    }
    const ileDodatkowych = WIERSZE_STRON.filter((x) => !x[4]).length;
    const wiecej = el("button", "link wiecej-wierszy", wszystkieWiersze ? "− mniej"
      : `＋ więcej (${ileDodatkowych}): kąt stopy, największe zgięcie kolana, opadanie bioder, głowy i środka ciężkości`);
    wiecej.type = "button";
    wiecej.onclick = () => { wszystkieWiersze = !wszystkieWiersze; rysujStrony(); };
    const czesci = [t, wiecej, widelki(cm)];
    if (malo) {
      czesci.unshift(el("p", "wskazowka uwaga-krokow",
        `Za mało kroków (lewa ${krokiOpis(krokow.L)}, prawa ${krokiOpis(krokow.P)}) — różnice między nogami są orientacyjne. Nagraj 10–20 s biegu.`));
    }
    $("#strony-biegu").replaceChildren(...czesci);
  }

  function rysujKroki() {
    const w = stan.wynik;
    $("#opis-krokow-biegu").textContent = `Kroki (${w.kroki.length}) — dotknij, żeby przejść do pierwszego kontaktu`;
    const t = el("table", "tabela tabela-krokow-biegu");
    const g = el("tr");
    for (const n of ["#", "Noga", "Czas", `Pięta przed biodrami (${w.jednostka})`, "Goleń", "Kolano", "Kontakt"]) g.append(el("th", "", n));
    t.append(g);
    w.kroki.forEach((k, i) => {
      const r = el("tr", "wiersz-kroku");
      r.append(el("td", "", String(i + 1)), el("td", "", k.strona === "L" ? "lewa" : "prawa"), el("td", "liczba", `${liczba(k.t / 1000, 2)} s`),
        el("td", "liczba", znak(k.pietaPrzedBiodrami)), el("td", "liczba", `${znak(k.katGoleni)}°`),
        el("td", "liczba", `${liczba(k.kolanoWKontakcie, 0)}°`), el("td", "liczba", `${liczba(k.czasKontaktuMs, 0)} ms`));
      r.onclick = () => e.pokazKlatke(k.klatka);
      t.append(r);
    });
    $("#kroki-biegu").replaceChildren(t);
  }

  /** Wykres: biodra, głowa i środek ciężkości w pionie (w górę = wyżej), kontakty L/P. */
  function rysujWykres() {
    const w = stan.wynik;
    const s = e.sesja();
    const n = s.klatki.length;
    const W = 640, H = 170, M = 22;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("class", "wykres-svg wykres-biegu-svg");
    const serie = [["biodra", "#1baf7a", "biodra"], ["srodek", "#9085e9", "środek ciężkości"], ["glowa", "#eda100", "głowa"]];
    const wartosci = serie.flatMap(([k]) => (w.serie[k] ?? []).filter((v) => v !== null).map((v, _i, a) => v - a.reduce((x, y) => x + y, 0) / a.length));
    const zakres = Math.max(1, ...wartosci.map(Math.abs));
    const x = (i) => M + ((W - 2 * M) * i) / Math.max(1, n - 1);
    const y = (v) => H / 2 + (v / zakres) * (H / 2 - M);   // y obrazu: w dół = niżej, tak jak na filmie
    for (const k of w.kroki) {
      const l = document.createElementNS(NS, "line");
      l.setAttribute("x1", x(k.klatka)); l.setAttribute("x2", x(k.klatka));
      l.setAttribute("y1", M - 8); l.setAttribute("y2", H - 4);
      l.setAttribute("class", `kontakt-biegu strona-${k.strona}`);
      svg.append(l);
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", x(k.klatka) + 2); t.setAttribute("y", M - 10);
      t.setAttribute("class", `podpis-kontaktu strona-${k.strona}`);
      t.textContent = k.strona;
      svg.append(t);
    }
    for (const [k, kolor] of serie) {
      const dane = w.serie[k];
      if (!dane) continue;
      const sr = dane.filter((v) => v !== null);
      const m = sr.reduce((a, b) => a + b, 0) / (sr.length || 1);
      let d = "";
      dane.forEach((v, i) => { if (v !== null) d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(v - m).toFixed(1)}`; });
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("class", "wykres-linia");
      p.setAttribute("stroke", kolor);
      svg.append(p);
    }
    const kursor = document.createElementNS(NS, "line");
    kursor.setAttribute("class", "kursor-biegu");
    kursor.setAttribute("y1", 0); kursor.setAttribute("y2", H);
    svg.append(kursor);
    stan.kursor = (i) => { kursor.setAttribute("x1", x(i)); kursor.setAttribute("x2", x(i)); };
    stan.kursor(e.biezaca());
    svg.addEventListener("click", (ev) => {
      const r = svg.getBoundingClientRect();
      const i = Math.round((((ev.clientX - r.left) / r.width) * W - M) / (W - 2 * M) * (n - 1));
      e.pokazKlatke(Math.max(0, Math.min(n - 1, i)));
    });
    const legenda = el("div", "legenda-ruchu");
    for (const [, kolor, nazwa] of serie) {
      const s1 = el("span", "pozycja-legendy");
      const kropka = el("span", "kropka-legendy");
      kropka.style.background = kolor;
      s1.append(kropka, document.createTextNode(` ${nazwa}`));
      legenda.append(s1);
    }
    legenda.append(el("span", "pozycja-legendy", "| pionowe kreski — pierwszy kontakt L / P · niżej na wykresie = niżej na filmie"));
    $("#wykres-biegu").replaceChildren(legenda, svg);
  }

  // Normy i źródła — raz.
  const normy = $("#normy-biegu");
  for (const n of Object.values(NORMY_BIEGU)) {
    const p = el("p", "wskazowka");
    p.append(el("strong", "", `${n.nazwa}: `), document.createTextNode(`${n.opis} `), el("em", "", `Źródło: ${n.zrodlo}.`));
    normy.append(p);
  }
  normy.append(el("p", "wskazowka", "Normy są orientacyjne — to sygnał, gdzie spojrzeć na filmie, nie diagnoza. "
    + "Pomiar z jednej kamery (2D) ma błąd kilku stopni i centymetrów; porównuj tę samą osobę w tych samych warunkach."));

  // ── rysunek na obrazie ───────────────────────────────────────────
  /** Linia pionu z bioder; w pierwszym kontakcie — pięta i odległość od linii. */
  function rysujNaklad(ctx) {
    if (!stan.wynik || !$("#pokaz-bieg").checked) return;
    const s = e.sesja();
    const i = e.biezaca();
    const { width: w, height: h } = ctx.canvas;
    const sx = w / s.wideo.szerokosc;
    const sy = h / s.wideo.wysokosc;
    const k = s.klatki[i];
    if (!k?.p) return;
    const biodroX = ((k.p[23][0] + k.p[24][0]) / 2) * w;
    const biodroY = ((k.p[23][1] + k.p[24][1]) / 2) * h;
    const podloze = Math.max(...stan.wynik.kroki.map((x) => x.rysunek.podloze ?? 0)) * sy || h * 0.95;
    const grubosc = Math.max(2, w / 500);
    ctx.save();
    ctx.lineWidth = grubosc;
    ctx.setLineDash([grubosc * 4, grubosc * 3]);
    ctx.strokeStyle = "rgba(80, 200, 255, .95)";
    ctx.beginPath();
    ctx.moveTo(biodroX, biodroY);
    ctx.lineTo(biodroX, podloze);
    ctx.stroke();
    ctx.setLineDash([]);
    // Krok, w którego podporze jesteśmy — pięta z pierwszego kontaktu.
    const krok = stan.wynik.kroki.find((x) => i >= x.klatka && i <= x.oderwanie);
    if (krok) {
      const px = krok.rysunek.pieta.x * sx;
      const py = krok.rysunek.pieta.y * sy;
      const bx = krok.rysunek.biodra.x * sx;
      const norma = stan.wynik.jednostka === "cm" ? ocenaNormy("odlegloscPiety", krok.pietaPrzedBiodrami) : null;
      const kolor = norma === "poza" ? "#ff4d4d" : norma === "uwaga" ? "#ffb020" : "#3fdc7c";
      ctx.strokeStyle = kolor;
      ctx.fillStyle = kolor;
      ctx.beginPath();
      ctx.arc(px, py, grubosc * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx, py - grubosc * 4);
      ctx.lineTo(px, py - grubosc * 4);
      ctx.stroke();
      /*
       * Osobne kolory (13.12.2026): odległość pięty — wg progów odległości,
       * kąt goleni — wg progów goleni. Wcześniej cały napis miał kolor odległości.
       */
      const kolorOceny = (o) => (o === "poza" ? "#ff4d4d" : o === "uwaga" ? "#ffb020" : o === "dobrze" ? "#3fdc7c" : "#ffffff");
      const czesci = [
        [`${krok.strona === "L" ? "lewa" : "prawa"}: `, "#ffffff"],
        [`${znak(krok.pietaPrzedBiodrami)} ${stan.wynik.jednostka}`, kolorOceny(norma)],
        [" · goleń ", "#ffffff"],
        [`${znak(krok.katGoleni, 0)}°`, kolorOceny(ocenaNormy("katGoleni", krok.katGoleni))],
      ];
      ctx.font = `600 ${Math.max(12, w / 60)}px system-ui, sans-serif`;
      ctx.lineWidth = grubosc * 1.5;
      ctx.strokeStyle = "rgba(0,0,0,.75)";
      const szerokosc = czesci.reduce((a, [t]) => a + ctx.measureText(t).width, 0);
      let tx = Math.min(Math.max(8, Math.min(bx, px)), w - szerokosc - 8);
      for (const [tekst, kolorCzesci] of czesci) {
        ctx.strokeText(tekst, tx, py - grubosc * 8);
        ctx.fillStyle = kolorCzesci;
        ctx.fillText(tekst, tx, py - grubosc * 8);
        tx += ctx.measureText(tekst).width;
      }
    }
    ctx.restore();
    stan.kursor?.(i);
  }
  $("#pokaz-bieg").addEventListener("change", () => e.rysuj());

  // ── zapis u klienta ──────────────────────────────────────────────
  let klienci = [];
  async function rysujWyborKlienta() {
    const wybor = $("#klient-biegu");
    if (stan.klientZapisu) {
      wybor.replaceChildren(new Option(stan.klientZapisu.nazwa ?? "klient", stan.klientZapisu.id));
      wybor.disabled = true;
      $("#zapisz-bieg").textContent = "Zaktualizuj wyniki w zapisie";
      return;
    }
    try { klienci = await (await fetch("/api/klienci", { cache: "no-store" })).json(); } catch { klienci = []; }
    const poprzedni = wybor.value;
    wybor.replaceChildren(new Option("— wybierz klienta —", ""),
      ...klienci.map((k) => new Option(k.nazwa, k.id)), new Option("➕ nowy klient…", "__nowy"));
    wybor.value = poprzedni && [...wybor.options].some((o) => o.value === poprzedni) ? poprzedni : "";
    $("#nowy-klient-biegu-pole").classList.toggle("ukryty", wybor.value !== "__nowy");
  }
  $("#klient-biegu").addEventListener("change", () => {
    $("#nowy-klient-biegu-pole").classList.toggle("ukryty", $("#klient-biegu").value !== "__nowy");
    if ($("#klient-biegu").value === "__nowy") $("#nowy-klient-biegu").focus();
  });
  const stanZapisu = (tekst, link = null) => {
    const s = $("#stan-zapisu-biegu");
    s.replaceChildren(tekst);
    if (link) {
      const a = el("a", "", link.tekst);
      a.href = link.href;
      s.append(" ", a);
    }
  };
  $("#zapisz-bieg").addEventListener("click", async () => {
    if (!stan.wynik) return;
    const b = $("#zapisz-bieg");
    const wyniki = podsumowanieBiegu(stan.wynik, opcje());
    const notatka = $("#notatka-biegu").value;
    b.disabled = true;
    try {
      let id = stan.zapisanaId;
      let klientId = stan.klientZapisu?.id;
      if (!id) {
        const plik = e.plikFilmu();
        if (!plik) throw new Error("Brak filmu — nagraj albo wgraj bieg jeszcze raz.");
        const wybor = $("#klient-biegu").value;
        const nowy = $("#nowy-klient-biegu").value.trim();
        if (!wybor) throw new Error("Wybierz klienta albo „➕ nowy klient…”.");
        if (wybor === "__nowy" && !nowy) throw new Error("Wpisz imię i nazwisko nowego klienta.");
        const zapytanie = wybor === "__nowy" ? `nowyKlient=${encodeURIComponent(nowy)}` : `klientId=${encodeURIComponent(wybor)}`;
        stanZapisu(`Wysyłam film (${liczba(plik.size / 1048576, 1)} MB)…`);
        const r = await fetch(`/api/analizy-biegu?${zapytanie}`, {
          method: "POST", headers: { "content-type": (plik.type || "video/mp4").split(";")[0] }, body: plik,
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.blad ?? "Nie udało się zapisać.");
        id = d.id;
        klientId = d.klientId;
        stan.zapisanaId = id;
        stan.klientZapisu = { id: d.klientId, nazwa: d.klient };
      }
      const r = await fetch(`/api/analizy-biegu/${encodeURIComponent(id)}`, {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ wyniki, notatka }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.blad ?? "Nie udało się zapisać wyników.");
      stanZapisu(`✓ Zapisano u: ${d.klient}.`, { tekst: "Otwórz profil klienta →", href: `/?klient=${encodeURIComponent(klientId)}&zakladka=analiza` });
      rysujWyborKlienta();
    } catch (err) {
      stanZapisu(err.message);
    } finally {
      b.disabled = false;
    }
  });
  if (!zapisana) rysujWyborKlienta();

  return { przelicz, rysujNaklad, wynik: () => stan.wynik, zapisana: () => stan.zapisanaId };
}
