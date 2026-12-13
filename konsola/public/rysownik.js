/**
 * Rysownik na klatce (29.11.2026) — wspólny dla konsoli i analizy ruchu.
 *
 * Trener: „chcę im wysyłać screeny, gdzie zaznaczę sobie, co robili źle
 * czerwonymi liniami, a co dobrze zielonymi liniami”. Klatka z nagrania (albo
 * z analizy, razem z kątami) → linie, strzałki, okręgi i odręczne kreski
 * w dwóch kolorach → „Wyślij klientowi” (odpowiedź na nagranie) albo „Pobierz”.
 *
 * Bez zależności. `otworzRysownik(zrodlo, opcje)` — `zrodlo` to płótno albo
 * film (bieżąca klatka); obraz kopiuje się od razu, więc film może grać dalej.
 */

export const KOLORY_RYSOWNIKA = {
  zle: { kolor: "#E53935", opis: "źle" },
  dobrze: { kolor: "#2EAD4B", opis: "dobrze" },
};
export const NARZEDZIA_RYSOWNIKA = [
  ["linia", "／ linia"],
  ["strzalka", "➜ strzałka"],
  ["okrag", "◯ okrąg"],
  ["reka", "✎ odręcznie"],
];

/** Kopia bieżącej klatki filmu albo płótna — w rozmiarze źródła (dłuższy bok najwyżej `maks`). */
export function kopiaKlatki(zrodlo, maks = 1920) {
  const w0 = zrodlo.videoWidth ?? zrodlo.width;
  const h0 = zrodlo.videoHeight ?? zrodlo.height;
  const skala = Math.min(1, maks / Math.max(w0, h0));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w0 * skala));
  c.height = Math.max(1, Math.round(h0 * skala));
  c.getContext("2d").drawImage(zrodlo, 0, 0, c.width, c.height);
  return c;
}

/** Jeden kształt na płótnie. Współrzędne w pikselach obrazu. */
export function rysujKsztalt(ctx, k, grubosc) {
  ctx.save();
  ctx.strokeStyle = k.kolor;
  ctx.fillStyle = k.kolor;
  ctx.lineWidth = grubosc;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Ciemna obwódka — kreska widoczna i na jasnym, i na ciemnym tle.
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = grubosc * 0.8;
  const [a, b] = [k.punkty[0], k.punkty.at(-1)];
  ctx.beginPath();
  if (k.narzedzie === "okrag") {
    ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2 || 1, Math.abs(b.y - a.y) / 2 || 1, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (k.narzedzie === "reka") {
    ctx.moveTo(a.x, a.y);
    for (const p of k.punkty.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  } else {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (k.narzedzie === "strzalka") {
      const kat = Math.atan2(b.y - a.y, b.x - a.x);
      const grot = grubosc * 4;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - grot * Math.cos(kat - 0.45), b.y - grot * Math.sin(kat - 0.45));
      ctx.lineTo(b.x - grot * Math.cos(kat + 0.45), b.y - grot * Math.sin(kat + 0.45));
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};

/**
 * Okno rysownika. `opcje.wyslij(blob)` — przycisk „Wyślij klientowi” (bez
 * niego tylko „Pobierz”); `opcje.nazwaPliku` — nazwa pobranego pliku.
 * Zwraca obietnicę, która kończy się po zamknięciu okna.
 */
export function otworzRysownik(zrodlo, { tytul = "Zaznacz na klatce", wyslij = null, nazwaPliku = "klatka.jpg", kontener = document.body } = {}) {
  const obraz = kopiaKlatki(zrodlo);
  const plotno = el("canvas", "rysownik-plotno");
  plotno.width = obraz.width;
  plotno.height = obraz.height;
  const ctx = plotno.getContext("2d");
  const grubosc = Math.max(4, Math.round(Math.max(obraz.width, obraz.height) / 130));
  const ksztalty = [];
  let rysowany = null;
  let kolor = "zle";
  let narzedzie = "linia";

  const odswiez = () => {
    ctx.drawImage(obraz, 0, 0);
    for (const k of ksztalty) rysujKsztalt(ctx, k, grubosc);
    if (rysowany) rysujKsztalt(ctx, rysowany, grubosc);
    cofnij.disabled = !ksztalty.length;
    wyczysc.disabled = !ksztalty.length;
  };
  const punkt = (e) => {
    const r = plotno.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (plotno.width / r.width), y: (e.clientY - r.top) * (plotno.height / r.height) };
  };
  plotno.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    plotno.setPointerCapture?.(e.pointerId);
    rysowany = { narzedzie, kolor: KOLORY_RYSOWNIKA[kolor].kolor, punkty: [punkt(e)] };
  });
  plotno.addEventListener("pointermove", (e) => {
    if (!rysowany) return;
    const p = punkt(e);
    if (rysowany.narzedzie === "reka") rysowany.punkty.push(p);
    else rysowany.punkty[1] = p;
    odswiez();
  });
  const koniec = () => {
    if (!rysowany) return;
    const [a, b] = [rysowany.punkty[0], rysowany.punkty.at(-1)];
    // Samo dotknięcie bez ruchu nic nie rysuje.
    if (rysowany.punkty.length > 1 && Math.hypot(b.x - a.x, b.y - a.y) > grubosc) ksztalty.push(rysowany);
    rysowany = null;
    odswiez();
  };
  plotno.addEventListener("pointerup", koniec);
  plotno.addEventListener("pointercancel", koniec);

  const tlo = el("div", "rysownik-tlo");
  const okno = el("div", "rysownik");
  okno.setAttribute("role", "dialog");
  okno.setAttribute("aria-label", tytul);
  const naglowek = el("div", "rysownik-naglowek");
  naglowek.append(el("strong", "", tytul));
  const zamknij = el("button", "link", "zamknij ✕");
  zamknij.type = "button";
  naglowek.append(zamknij);

  const pasek = el("div", "rysownik-pasek");
  const grupaKolorow = el("div", "rysownik-grupa");
  const przyciskiKolorow = Object.entries(KOLORY_RYSOWNIKA).map(([id, k]) => {
    const b = el("button", `rysownik-kolor kolor-${id}`, k.opis);
    b.type = "button";
    b.style.setProperty("--kolor", k.kolor);
    b.onclick = () => { kolor = id; zaznacz(); };
    b.dataset.id = id;
    return b;
  });
  grupaKolorow.append(...przyciskiKolorow);
  const grupaNarzedzi = el("div", "rysownik-grupa");
  const przyciskiNarzedzi = NARZEDZIA_RYSOWNIKA.map(([id, opis]) => {
    const b = el("button", "rysownik-narzedzie", opis);
    b.type = "button";
    b.onclick = () => { narzedzie = id; zaznacz(); };
    b.dataset.id = id;
    return b;
  });
  grupaNarzedzi.append(...przyciskiNarzedzi);
  const cofnij = el("button", "", "↶ cofnij");
  cofnij.type = "button";
  cofnij.onclick = () => { ksztalty.pop(); odswiez(); };
  const wyczysc = el("button", "link", "wyczyść");
  wyczysc.type = "button";
  wyczysc.onclick = () => { ksztalty.length = 0; odswiez(); };
  const grupaEdycji = el("div", "rysownik-grupa");
  grupaEdycji.append(cofnij, wyczysc);
  pasek.append(grupaKolorow, grupaNarzedzi, grupaEdycji);
  const zaznacz = () => {
    for (const b of przyciskiKolorow) b.classList.toggle("wybrany", b.dataset.id === kolor);
    for (const b of przyciskiNarzedzi) b.classList.toggle("wybrany", b.dataset.id === narzedzie);
  };

  const scena = el("div", "rysownik-scena");
  scena.append(plotno);
  const akcje = el("div", "rysownik-akcje");
  const stan = el("span", "zapis", "");
  const doBloba = () => new Promise((ok) => plotno.toBlob(ok, "image/jpeg", 0.92));
  const pobierz = el("button", "", "⬇ Pobierz");
  pobierz.type = "button";
  pobierz.onclick = async () => {
    const blob = await doBloba();
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url;
    a.download = nazwaPliku;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  akcje.append(el("span", "wskazowka", "Przeciągnij po obrazie, żeby narysować."), stan, pobierz);
  if (wyslij) {
    const wyslijPrzycisk = el("button", "glowny", "Wyślij klientowi");
    wyslijPrzycisk.type = "button";
    wyslijPrzycisk.onclick = async () => {
      wyslijPrzycisk.disabled = true;
      stan.textContent = "wysyłam…";
      try {
        await wyslij(await doBloba());
        zamknijOkno();
      } catch (err) {
        stan.textContent = "";
        alert(err.message);
        wyslijPrzycisk.disabled = false;
      }
    };
    akcje.append(wyslijPrzycisk);
  }
  okno.append(naglowek, pasek, scena, akcje);
  tlo.append(okno);
  // `kontener` — np. powiększony odtwarzacz na pełnym ekranie (poza nim okno byłoby niewidoczne).
  kontener.append(tlo);
  zaznacz();
  odswiez();

  let gotowe;
  const koniecOkna = new Promise((ok) => { gotowe = ok; });
  const naKlawisz = (e) => {
    // Strzałki i spacja nie przewijają filmu pod oknem.
    if (["ArrowLeft", "ArrowRight", " "].includes(e.key)) e.stopPropagation();
    // Esc zamyka tylko rysownik — nie powiększony odtwarzacz pod nim.
    if (e.key === "Escape") { e.stopPropagation(); zamknijOkno(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); cofnij.click(); }
  };
  function zamknijOkno() {
    document.removeEventListener("keydown", naKlawisz, true);
    tlo.remove();
    gotowe();
  }
  document.addEventListener("keydown", naKlawisz, true);
  zamknij.onclick = zamknijOkno;
  tlo.addEventListener("click", (e) => { if (e.target === tlo) zamknijOkno(); });
  return koniecOkna;
}

/**
 * Odpowiedź trenera na nagranie klienta — zdjęcie albo film (29.11.2026).
 * Zwraca nagranie z listą odpowiedzi; błąd serwera — po polsku.
 */
export async function wyslijOdpowiedz(nagranieId, blob) {
  const typ = (blob.type || "").split(";")[0] || "application/octet-stream";
  const odp = await fetch(`/api/nagrania/${encodeURIComponent(nagranieId)}/odpowiedz`, {
    method: "POST", headers: { "content-type": typ }, body: blob,
  });
  const dane = await odp.json().catch(() => ({}));
  if (!odp.ok) throw new Error(dane.blad ?? "Nie udało się wysłać.");
  return dane;
}

/**
 * Rysowanie na żywym filmie (12.12.2026). Trener: „przed jak i po powiększeniu
 * obrazu w analizie biegu chciałbym mieć opcję przełączenia kursora na funkcję
 * rysowania, ale jednocześnie móc zatrzymywać / wznawiać / przeskakiwać wideo
 * klatkami”. Kreski leżą na obrazie (jak na tablicy), film gra pod nimi.
 *
 * `scena` — element z filmem (dostaje przezroczystą warstwę na dotyk),
 * `pasek` — miejsce na przyciski, `odswiez()` — przerysuj obraz.
 * Kształty są w ułamkach obrazu (0–1), więc przeżywają powiększenie;
 * rysuje je `rysuj(ctx, w, h)` na płótnie z kątami — dzięki temu trafiają też
 * do zrzutu klatki i do nagrywanego filmu.
 */
export function warstwaRysowania({ scena, pasek, odswiez, zapiszKlatke = null }) {
  const ksztalty = [];
  let rysowany = null;
  let kolor = "zle";
  let narzedzie = "strzalka";
  let wlaczona = false;

  const warstwa = el("div", "warstwa-rysowania");
  warstwa.setAttribute("aria-hidden", "true");
  scena.append(warstwa);
  const punkt = (e) => {
    const r = warstwa.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  /*
   * Przesuwanie narysowanych kresek (13.12.2026). Trener: „daj mi możliwość
   * przesuwania już narysowanych kresek / strzałek”. Chwyt za kreskę — cała
   * jedzie; chwyt za koniec linii albo strzałki — zmienia się tylko ten koniec
   * (kierunek i długość). Gdzie indziej — rysuje się nowa. „Cofnij” cofa też
   * przesunięcie.
   */
  const historia = [];   // { typ: "dodaj" } | { typ: "przesun", ksztalt, punkty }
  let chwyt = null;      // { ksztalt, tryb: "calosc" | 0 | "koniec", start, punkty }
  let wybrany = null;    // kreska zaznaczona dotknięciem — do usunięcia (13.12.2026)
  const wPx = (p, r) => ({ x: p.x * r.width, y: p.y * r.height });
  const doOdcinka = (p, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    const t = d2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d2)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  const odleglosc = (k, p, r) => {
    const q = wPx(p, r);
    const pts = k.punkty.map((x) => wPx(x, r));
    const [a, b] = [pts[0], pts.at(-1)];
    if (k.narzedzie === "okrag") {
      const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const rx = Math.max(1, Math.abs(b.x - a.x) / 2), ry = Math.max(1, Math.abs(b.y - a.y) / 2);
      const kat = Math.atan2((q.y - c.y) / ry, (q.x - c.x) / rx);
      return Math.hypot(q.x - (c.x + rx * Math.cos(kat)), q.y - (c.y + ry * Math.sin(kat)));
    }
    if (k.narzedzie === "reka") {
      let min = Infinity;
      for (let n = 1; n < pts.length; n++) min = Math.min(min, doOdcinka(q, pts[n - 1], pts[n]));
      return min;
    }
    return doOdcinka(q, a, b);
  };
  const trafienie = (p, e) => {
    const r = warstwa.getBoundingClientRect();
    const tol = e.pointerType === "mouse" ? 10 : 22;
    for (let n = ksztalty.length - 1; n >= 0; n--) {
      const k = ksztalty[n];
      if (k.narzedzie === "linia" || k.narzedzie === "strzalka") {
        const q = wPx(p, r);
        if (Math.hypot(q.x - wPx(k.punkty.at(-1), r).x, q.y - wPx(k.punkty.at(-1), r).y) <= tol) return { ksztalt: k, tryb: "koniec" };
        if (Math.hypot(q.x - wPx(k.punkty[0], r).x, q.y - wPx(k.punkty[0], r).y) <= tol) return { ksztalt: k, tryb: 0 };
      }
      if (odleglosc(k, p, r) <= tol) return { ksztalt: k, tryb: "calosc" };
    }
    return null;
  };
  warstwa.addEventListener("pointerdown", (e) => {
    if (!wlaczona) return;
    e.preventDefault();
    warstwa.setPointerCapture?.(e.pointerId);
    const p = punkt(e);
    const t = trafienie(p, e);
    if (t) {
      chwyt = { ...t, start: p, punkty: t.ksztalt.punkty.map((x) => ({ ...x })) };
      warstwa.style.cursor = "grabbing";
      return;
    }
    wybrany = null;
    stanPrzyciskow();
    rysowany = { narzedzie, kolor: KOLORY_RYSOWNIKA[kolor].kolor, punkty: [p] };
  });
  warstwa.addEventListener("pointermove", (e) => {
    const p = punkt(e);
    if (chwyt) {
      const { ksztalt, tryb, start, punkty } = chwyt;
      if (tryb === "calosc") {
        const [dx, dy] = [p.x - start.x, p.y - start.y];
        ksztalt.punkty = punkty.map((x) => ({ x: x.x + dx, y: x.y + dy }));
      } else if (tryb === "koniec") ksztalt.punkty[ksztalt.punkty.length - 1] = p;
      else ksztalt.punkty[0] = p;
      odswiez();
      return;
    }
    if (!rysowany) {
      // Kursor: „rączka” nad kreską, krzyżyk w pustym miejscu.
      if (wlaczona && e.pointerType === "mouse") {
        const t = trafienie(p, e);
        warstwa.style.cursor = !t ? "" : t.tryb === "calosc" ? "grab" : "crosshair";
        warstwa.title = t ? (t.tryb === "calosc" ? "Przeciągnij, żeby przesunąć" : "Przeciągnij koniec, żeby zmienić kierunek") : "";
      }
      return;
    }
    if (rysowany.narzedzie === "reka") rysowany.punkty.push(p);
    else rysowany.punkty[1] = p;
    odswiez();
  });
  const koniec = () => {
    if (chwyt) {
      const ruszony = chwyt.ksztalt.punkty.some((x, n) => Math.hypot(x.x - chwyt.punkty[n].x, x.y - chwyt.punkty[n].y) > 0.002);
      if (ruszony) historia.push({ typ: "przesun", ksztalt: chwyt.ksztalt, punkty: chwyt.punkty });
      // Dotknięcie bez ruchu zaznacza kreskę (drugie — odznacza); przesunięta też zostaje zaznaczona.
      wybrany = ruszony || wybrany !== chwyt.ksztalt ? chwyt.ksztalt : null;
      chwyt = null;
      warstwa.style.cursor = "";
      odswiez();
      stanPrzyciskow();
      return;
    }
    if (!rysowany) return;
    const [a, b] = [rysowany.punkty[0], rysowany.punkty.at(-1)];
    if (rysowany.punkty.length > 1 && Math.hypot(b.x - a.x, b.y - a.y) > 0.01) {
      ksztalty.push(rysowany);
      historia.push({ typ: "dodaj", ksztalt: rysowany });
    }
    rysowany = null;
    odswiez();
    stanPrzyciskow();
  };
  warstwa.addEventListener("pointerup", koniec);
  warstwa.addEventListener("pointercancel", koniec);

  // Pasek: kolory, narzędzia, cofnij, wyczyść, zapisz klatkę.
  const przycisk = (tekst, klasa = "") => {
    const b = el("button", klasa, tekst);
    b.type = "button";
    return b;
  };
  const grupaKolorow = el("div", "rysownik-grupa");
  const przyciskiKolorow = Object.entries(KOLORY_RYSOWNIKA).map(([id, k]) => {
    const b = przycisk(k.opis, `rysownik-kolor kolor-${id}`);
    b.style.setProperty("--kolor", k.kolor);
    b.dataset.id = id;
    b.onclick = () => { kolor = id; zaznacz(); };
    return b;
  });
  grupaKolorow.append(...przyciskiKolorow);
  const grupaNarzedzi = el("div", "rysownik-grupa");
  const przyciskiNarzedzi = NARZEDZIA_RYSOWNIKA.map(([id, opis]) => {
    const b = przycisk(opis, "rysownik-narzedzie");
    b.dataset.id = id;
    b.onclick = () => { narzedzie = id; zaznacz(); };
    return b;
  });
  grupaNarzedzi.append(...przyciskiNarzedzi);
  const cofnij = przycisk("↶ cofnij");
  cofnij.title = "Cofnij ostatnią kreskę albo przesunięcie (Ctrl+Z)";
  cofnij.onclick = () => {
    const ostatni = historia.pop();
    if (ostatni?.typ === "przesun") ostatni.ksztalt.punkty = ostatni.punkty;
    else if (ostatni?.typ === "dodaj") ksztalty.splice(ksztalty.indexOf(ostatni.ksztalt), 1);
    else if (ostatni?.typ === "usun") ksztalty.splice(Math.min(ostatni.indeks, ksztalty.length), 0, ostatni.ksztalt);
    if (wybrany && !ksztalty.includes(wybrany)) wybrany = null;
    odswiez();
    stanPrzyciskow();
  };
  const wyczysc = przycisk("wyczyść", "link");
  wyczysc.onclick = () => wyczyscWszystko();
  const usun = przycisk("🗑 usuń zaznaczoną");
  usun.title = "Usuń zaznaczoną kreskę (dotknij kreski, potem tu — albo klawisz Delete)";
  usun.onclick = () => usunWybrany();
  function usunWybrany() {
    if (!wybrany) return;
    const indeks = ksztalty.indexOf(wybrany);
    if (indeks >= 0) {
      ksztalty.splice(indeks, 1);
      historia.push({ typ: "usun", ksztalt: wybrany, indeks });
    }
    wybrany = null;
    odswiez();
    stanPrzyciskow();
  }
  const grupaEdycji = el("div", "rysownik-grupa");
  grupaEdycji.append(usun, cofnij, wyczysc);
  if (zapiszKlatke) {
    const zapisz = przycisk("📷 Zapisz klatkę");
    zapisz.title = "Klatka z kreskami — pobierz albo wyślij klientowi";
    // Bez białej poświaty zaznaczenia na zapisanej klatce.
    zapisz.onclick = () => { wybrany = null; odswiez(); stanPrzyciskow(); zapiszKlatke(); };
    grupaEdycji.append(zapisz);
  }
  const wskazowka = el("span", "wskazowka", "Rysuj po filmie — ▶︎, klatki i tempo działają dalej. Przeciągnij kreskę, żeby ją przesunąć, a jej koniec — żeby zmienić kierunek. Dotknij kreski i „🗑”, żeby ją usunąć.");
  pasek.replaceChildren(grupaKolorow, grupaNarzedzi, grupaEdycji, wskazowka);
  const zaznacz = () => {
    for (const b of przyciskiKolorow) b.classList.toggle("wybrany", b.dataset.id === kolor);
    for (const b of przyciskiNarzedzi) b.classList.toggle("wybrany", b.dataset.id === narzedzie);
  };
  const stanPrzyciskow = () => {
    cofnij.disabled = !historia.length;
    wyczysc.disabled = !ksztalty.length;
    usun.disabled = !wybrany;
  };
  function wyczyscWszystko() {
    ksztalty.length = 0;
    historia.length = 0;
    rysowany = null;
    chwyt = null;
    wybrany = null;
    odswiez();
    stanPrzyciskow();
  }
  zaznacz();
  stanPrzyciskow();

  document.addEventListener("keydown", (e) => {
    if (!wlaczona || document.querySelector(".rysownik")) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "z") {
      e.preventDefault();
      cofnij.click();
    } else if ((e.key === "Delete" || e.key === "Backspace") && wybrany
      && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      usunWybrany();
    }
  });

  return {
    wlacz(tak) {
      wlaczona = tak;
      warstwa.classList.toggle("aktywna", tak);
      scena.classList.toggle("rysuje", tak);
      pasek.classList.toggle("ukryty", !tak);
      if (!tak) { rysowany = null; wybrany = null; stanPrzyciskow(); odswiez(); }
    },
    wlaczona: () => wlaczona,
    liczba: () => ksztalty.length,
    wyczysc: wyczyscWszystko,
    /** Kreski na płótnie `w` × `h` (piksele płótna). */
    rysuj(ctx, w, h) {
      const grubosc = Math.max(3, Math.round(Math.max(w, h) / 160));
      const wPikselach = (k) => ({ ...k, punkty: k.punkty.map((p) => ({ x: p.x * w, y: p.y * h })) });
      // Zaznaczona kreska — biała poświata pod spodem.
      if (wybrany && ksztalty.includes(wybrany)) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        rysujKsztalt(ctx, { ...wPikselach(wybrany), kolor: "#FFFFFF" }, grubosc * 2.6);
        ctx.restore();
      }
      for (const k of ksztalty) rysujKsztalt(ctx, wPikselach(k), grubosc);
      if (rysowany && rysowany.punkty.length > 1) rysujKsztalt(ctx, wPikselach(rysowany), grubosc);
    },
  };
}
