/**
 * Wskazówki na obrazie (27.12.2026).
 *
 * Trener: „możemy dodać możliwość podczas analizy, żeby móc włączyć
 * wyświetlanie wskazówek na nagraniu w odpowiednim momencie?”.
 *
 * Krótkie hasło u góry obrazu i zaznaczone miejsce na ciele, chwilę przed
 * błędem i chwilę po nim. Rysuje się na tym samym płótnie co kąty, więc trafia
 * też do zrzutu i nagrywanego filmu — dlatego domyślnie jest wyłączone.
 */
import { PROG_WIDOCZNOSCI, rozwiazywacz } from "./szkielet.js";

/** Od kiedy do kiedy względem klatki z pomiarem, w ms filmu: przy 1× da się przeczytać, przy 0,5× trwa dwa razy dłużej. */
export const PRZED_MS = 400;
export const PO_MS = 1400;

/** Wskazówki z `wskazowkiPrzysiadu` → `[{ od, do, tekst, zaznacz }]` w ms filmu, od najważniejszej. */
export function chwileNaFilmie(wskazowki, klatki) {
  return wskazowki.flatMap((w) => w.wiersze.map((r) => {
    const t = klatki[r.klatka].t;
    return { od: t - PRZED_MS, do: t + PO_MS, tekst: r.naFilmie.tekst, zaznacz: r.naFilmie.zaznacz };
  }));
}

/** Co widać w chwili `t`: hasła bez powtórzeń i miejsca do zaznaczenia. */
export function wChwili(chwile, t) {
  const teraz = chwile.filter((c) => t >= c.od && t <= c.do);
  return { teksty: [...new Set(teraz.map((c) => c.tekst))], zaznacz: teraz.flatMap((c) => c.zaznacz) };
}

const BURSZTYN = "#ffb020";

/** Tekst w wierszach nie szerszych niż `szer`. */
function zawin(ctx, tekst, szer) {
  const wiersze = [""];
  for (const slowo of tekst.split(" ")) {
    const proba = `${wiersze[wiersze.length - 1]} ${slowo}`.trim();
    if (wiersze[wiersze.length - 1] && ctx.measureText(proba).width > szer) wiersze.push(slowo);
    else wiersze[wiersze.length - 1] = proba;
  }
  return wiersze;
}

export function rysujWskazowkiNaFilmie(ctx, chwile, klatka, dpr = 1) {
  const { teksty, zaznacz } = wChwili(chwile, klatka.t);
  if (!teksty.length) return;
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";

  // Miejsce na ciele: staw — pierścień, para punktów — odcinek (tułów).
  const p = klatka.p ? rozwiazywacz(klatka.p.map(([x, y, , v]) => ({ x: x * w, y: y * h, z: 0, v }))) : () => null;
  const punkt = (id) => { const q = p(id); return q && q.v >= PROG_WIDOCZNOSCI ? q : null; };
  const r = Math.max(14 * dpr, Math.min(w, h) * 0.035);
  for (const miejsce of zaznacz) {
    const q = [miejsce].flat().map(punkt);
    if (q.some((x) => !x)) continue;
    ctx.beginPath();
    if (q.length === 1) ctx.arc(q[0].x, q[0].y, r, 0, Math.PI * 2);
    else { ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); }
    ctx.lineWidth = 7 * dpr;
    ctx.strokeStyle = "rgba(0, 0, 0, .5)";
    ctx.stroke();
    ctx.lineWidth = 4 * dpr;
    ctx.strokeStyle = BURSZTYN;
    ctx.stroke();
  }

  // Hasła u góry: błędy są w dolnej części ruchu, więc nie zasłaniają osoby.
  const pismo = Math.max(15 * dpr, Math.min(30 * dpr, w * 0.045));
  ctx.font = `600 ${pismo}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textBaseline = "middle";
  const [odstep, wysokosc] = [pismo * 0.6, pismo * 1.3];
  let y = odstep;
  for (const tekst of teksty) {
    const wiersze = zawin(ctx, tekst, w - 5 * odstep);
    const szer = Math.max(...wiersze.map((t) => ctx.measureText(t).width)) + 2.4 * odstep;
    const wys = wiersze.length * wysokosc + odstep;
    const x = (w - szer) / 2;
    ctx.fillStyle = "rgba(14, 17, 22, .84)";
    ctx.fillRect(x, y, szer, wys);
    ctx.fillStyle = BURSZTYN;
    ctx.fillRect(x, y, odstep * 0.4, wys);
    ctx.fillStyle = "#ffffff";
    wiersze.forEach((t, i) => ctx.fillText(t, x + 1.4 * odstep, y + odstep / 2 + (i + 0.5) * wysokosc));
    y += wys + odstep * 0.6;
  }
  ctx.restore();
}
