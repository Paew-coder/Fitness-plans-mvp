/**
 * Okno powiększenia (13.12.2026). Trener (zrzut z programu do analizy biegu):
 * „chciałbym również w funkcjach takie okienko do powiększania jak on ma”.
 *
 * Przeciągasz prostokąt na filmie (żółta przerywana ramka) — obok pojawia się
 * żółte okno z tym miejscem w powiększeniu, na żywo: film gra, klatki
 * przeskakują, a okno pokazuje to samo miejsce. Obie ramki da się przesuwać
 * (chwyć środek) i zmieniać ich rozmiar (chwyć róg). Ramki i powiększenie
 * rysują się na płótnie z kątami, więc trafiają do zrzutu klatki i do filmu.
 *
 * Położenia są w ułamkach obrazu (0–1), więc przeżywają „⛶ Powiększ”.
 */
const ZOLTY = "#FFE234";
const MIN = 0.04;
const ogranicz = (v, a, b) => Math.min(b, Math.max(a, v));

export function oknoLupy({ scena, odswiez, naZmiane = () => {} }) {
  let stan = null;          // { zrodlo: {x,y,w,h}, okno: {x,y,w,h} }
  let zaznaczanie = false;  // czeka na przeciągnięcie prostokąta
  let rysowany = null;

  const div = (klasa) => { const d = document.createElement("div"); d.className = klasa; return d; };
  const warstwa = div("warstwa-lupy");
  const ramkaZrodla = div("lupa-ramka lupa-zrodlo ukryty");
  const ramkaOkna = div("lupa-ramka lupa-okno ukryty");
  for (const r of [ramkaZrodla, ramkaOkna]) r.append(div("lupa-uchwyt"));
  const zamknij = document.createElement("button");
  zamknij.type = "button";
  zamknij.className = "lupa-zamknij";
  zamknij.textContent = "✕";
  zamknij.title = "Zamknij okno powiększenia";
  zamknij.setAttribute("aria-label", "Zamknij okno powiększenia");
  ramkaOkna.append(zamknij);
  scena.append(warstwa, ramkaZrodla, ramkaOkna);

  const wUlamkach = (e) => {
    const r = scena.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const proporcja = () => stan.zrodlo.h / stan.zrodlo.w;  // okno ma kształt źródła

  function ulozOkno(zrodlo) {
    // Powiększenie ~2,5×, okno najwyżej 45% szerokości — w rogu po drugiej stronie.
    const w = ogranicz(zrodlo.w * 2.5, 0.2, 0.45);
    let h = w * (zrodlo.h / zrodlo.w);
    const skala = h > 0.6 ? 0.6 / h : 1;
    const okno = { w: w * skala, h: h * skala };
    const naLewo = zrodlo.x + zrodlo.w / 2 > 0.5;
    okno.x = naLewo ? 0.02 : 0.98 - okno.w;
    okno.y = 0.03;
    return okno;
  }

  function polozRamki() {
    for (const [ramka, p] of [[ramkaZrodla, stan?.zrodlo], [ramkaOkna, stan?.okno]]) {
      ramka.classList.toggle("ukryty", !p);
      if (!p) continue;
      Object.assign(ramka.style, { left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` });
    }
  }

  // Zaznaczanie nowego prostokąta.
  warstwa.addEventListener("pointerdown", (e) => {
    if (!zaznaczanie) return;
    e.preventDefault();
    warstwa.setPointerCapture?.(e.pointerId);
    const p = wUlamkach(e);
    rysowany = { a: p, b: p };
  });
  warstwa.addEventListener("pointermove", (e) => {
    if (!rysowany) return;
    rysowany.b = wUlamkach(e);
    odswiez();
  });
  const koniecZaznaczania = () => {
    if (!rysowany) return;
    const { a, b } = rysowany;
    rysowany = null;
    const zrodlo = {
      x: ogranicz(Math.min(a.x, b.x), 0, 1), y: ogranicz(Math.min(a.y, b.y), 0, 1),
      w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
    };
    zrodlo.w = Math.min(zrodlo.w, 1 - zrodlo.x);
    zrodlo.h = Math.min(zrodlo.h, 1 - zrodlo.y);
    if (zrodlo.w < MIN || zrodlo.h < MIN) { odswiez(); return; }  // samo kliknięcie — czekamy dalej
    stan = { zrodlo, okno: ulozOkno(zrodlo) };
    ustawZaznaczanie(false);
    polozRamki();
    odswiez();
  };
  warstwa.addEventListener("pointerup", koniecZaznaczania);
  warstwa.addEventListener("pointercancel", koniecZaznaczania);

  // Przesuwanie (środek) i zmiana rozmiaru (róg) obu ramek.
  function chwyc(ramka, ktora) {
    ramka.addEventListener("pointerdown", (e) => {
      if (e.target === zamknij || !stan) return;
      e.preventDefault();
      e.stopPropagation();
      ramka.setPointerCapture?.(e.pointerId);
      const start = wUlamkach(e);
      const p0 = { ...stan[ktora] };
      const rog = e.target.classList.contains("lupa-uchwyt");
      const ruch = (ev) => {
        const p = wUlamkach(ev);
        const dx = p.x - start.x;
        const dy = p.y - start.y;
        const r = stan[ktora];
        if (rog) {
          r.w = ogranicz(p0.w + dx, MIN, 1 - p0.x);
          if (ktora === "okno") r.h = r.w * proporcja();
          else r.h = ogranicz(p0.h + dy, MIN, 1 - p0.y);
          if (ktora === "okno" && r.y + r.h > 1) { r.h = 1 - r.y; r.w = r.h / proporcja(); }
          if (ktora === "zrodlo") {
            // Okno trzyma szerokość, a wysokość idzie za kształtem źródła.
            const o = stan.okno;
            o.h = Math.min(o.w * proporcja(), 1 - o.y);
            o.w = o.h / proporcja();
          }
        } else {
          r.x = ogranicz(p0.x + dx, 0, 1 - r.w);
          r.y = ogranicz(p0.y + dy, 0, 1 - r.h);
        }
        polozRamki();
        odswiez();
      };
      const pusc = () => {
        ramka.removeEventListener("pointermove", ruch);
        ramka.removeEventListener("pointerup", pusc);
        ramka.removeEventListener("pointercancel", pusc);
      };
      ramka.addEventListener("pointermove", ruch);
      ramka.addEventListener("pointerup", pusc);
      ramka.addEventListener("pointercancel", pusc);
    });
  }
  chwyc(ramkaZrodla, "zrodlo");
  chwyc(ramkaOkna, "okno");
  zamknij.addEventListener("click", () => wylacz());

  function ustawZaznaczanie(tak) {
    zaznaczanie = tak;
    warstwa.classList.toggle("aktywna", tak);
    scena.classList.toggle("zaznacza-lupe", tak);
    naZmiane();
  }
  function wylacz() {
    stan = null;
    rysowany = null;
    ustawZaznaczanie(false);
    polozRamki();
    odswiez();
  }

  return {
    /** Przycisk „🔍 Lupa”: włącz zaznaczanie albo zamknij okno. */
    przelacz() {
      if (stan || zaznaczanie) wylacz();
      else ustawZaznaczanie(true);
    },
    wlaczona: () => !!stan || zaznaczanie,
    zaznacza: () => zaznaczanie,
    wylacz,
    /** Ramki i powiększenie — na płótnie `ctx` (piksele płótna), już po całym obrazie. */
    rysuj(ctx) {
      const { width: w, height: h } = ctx.canvas;
      const grubosc = Math.max(2, Math.round(Math.max(w, h) / 260));
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (rysowany) {
        const { a, b } = rysowany;
        ctx.strokeStyle = ZOLTY;
        ctx.lineWidth = grubosc;
        ctx.setLineDash([grubosc * 3, grubosc * 2]);
        ctx.strokeRect(Math.min(a.x, b.x) * w, Math.min(a.y, b.y) * h, Math.abs(b.x - a.x) * w, Math.abs(b.y - a.y) * h);
      }
      if (stan) {
        const z = stan.zrodlo;
        const o = stan.okno;
        const sx = Math.round(z.x * w), sy = Math.round(z.y * h);
        const sw = Math.max(1, Math.round(z.w * w)), sh = Math.max(1, Math.round(z.h * h));
        // Kopia miejsca (film + szkielet + kreski), zanim okno je zasłoni.
        const kopia = document.createElement("canvas");
        kopia.width = sw;
        kopia.height = sh;
        kopia.getContext("2d").drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        ctx.setLineDash([grubosc * 3, grubosc * 2]);
        ctx.strokeStyle = ZOLTY;
        ctx.lineWidth = grubosc;
        ctx.strokeRect(sx, sy, sw, sh);
        ctx.setLineDash([]);
        const ox = o.x * w, oy = o.y * h, ow = o.w * w, oh = o.h * h;
        ctx.fillStyle = "#000";
        ctx.fillRect(ox, oy, ow, oh);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(kopia, ox, oy, ow, oh);
        ctx.lineWidth = grubosc * 2;
        ctx.strokeRect(ox, oy, ow, oh);
      }
      ctx.restore();
    },
  };
}
