/**
 * Pomiary wspólne dla ćwiczeń z `cwiczenia/` — z jednej kamery z boku.
 *
 * Wszystko w stopniach albo w proporcjach ciała (% długości stopy, nogi…),
 * nigdy w centymetrach: z jednej kamery bez skali centymetrów nie ma.
 * Punkt słabo widoczny (poniżej 50%) → brak wyniku („—”), nie zgadywanie.
 *
 * Czysty moduł: bez DOM, działa w przeglądarce i w testach Node.
 */
import { punktyWUkladzie, ujecieNagrania } from "../geometria.js";
import { polozenieNadStopa } from "../srodek.js";
import { PROG_WIDOCZNOSCI, rozwiazywacz } from "../szkielet.js";

const STOPNIE = 180 / Math.PI;
const bok = (strona) => (strona === "P" ? "right" : "left");
export const drugaStrona = (strona) => (strona === "P" ? "L" : "P");

export function medianaLiczb(liczby) {
  const w = liczby.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!w.length) return null;
  return (w[Math.floor((w.length - 1) / 2)] + w[Math.ceil((w.length - 1) / 2)]) / 2;
}

/**
 * Nagranie gotowe do pomiarów: punkty klatek w pikselach, czasy i ujęcie.
 * `punkt(i, rdzen, strona)` — punkt klatki albo `null`, gdy go nie widać.
 */
export function nagranie(sesja) {
  const wymiary = { szerokosc: sesja.wideo.szerokosc, wysokosc: sesja.wideo.wysokosc };
  const klatki = sesja.klatki.map((k) => {
    const p = punktyWUkladzie(k, wymiary, "2d");
    return p ? rozwiazywacz(p) : null;
  });
  const surowy = (i, id) => klatki[i]?.(id) ?? null;
  const pewny = (q) => (q && q.v >= PROG_WIDOCZNOSCI ? q : null);
  return {
    ile: klatki.length,
    czasy: sesja.klatki.map((k) => k.t),
    ujecie: ujecieNagrania(sesja.klatki, wymiary),
    surowy: (i, rdzen, strona) => surowy(i, strona ? `${bok(strona)}_${rdzen}` : rdzen),
    punkt: (i, rdzen, strona) => pewny(surowy(i, strona ? `${bok(strona)}_${rdzen}` : rdzen)),
  };
}

/** Odległości przód–tył mają sens tylko wtedy, gdy oś przód–tył leży na obrazie. */
export const widacPrzodTyl = (n) => n.ujecie === "bok" || n.ujecie === "skos";

/**
 * W którą stronę obrazu osoba jest zwrócona: 1 — w prawo, −1 — w lewo.
 * Ze stóp (pięta → palce) i twarzy (ucho → nos), po wszystkich klatkach
 * zakresu — pojedyncza klatka potrafi mieć stopę zasłoniętą talerzem.
 */
export function kierunek(n, od = 0, doK = n.ile - 1) {
  let glosy = 0;
  for (let i = od; i <= doK; i++) {
    for (const s of ["left", "right"]) {
      const pieta = n.surowy(i, `${s}_heel`), palce = n.surowy(i, `${s}_foot_index`);
      if (pieta && palce) glosy += (palce.x - pieta.x) * Math.min(pieta.v, palce.v);
    }
    const nos = n.surowy(i, "nose"), glowa = n.surowy(i, "glowa");
    if (nos && glowa) glosy += (nos.x - glowa.x) * Math.min(nos.v, glowa.v);
  }
  return glosy < 0 ? -1 : 1;
}

/** Odcinek `a → b` względem pionu w stopniach: 0° — pionowo, + — pochylony w przód. */
export function odPionu(a, b, przod) {
  if (!a || !b || (a.x === b.x && a.y === b.y)) return null;
  return Math.atan2((b.x - a.x) * przod, a.y - b.y) * STOPNIE;
}

/** Goleń względem pionu: + = kolano wysunięte w przód przed staw skokowy. */
export const golenOdPionu = (n, i, strona, przod) => odPionu(n.punkt(i, "ankle", strona), n.punkt(i, "knee", strona), przod);

/** Tułów względem pionu ze znakiem: + = pochylony w przód, − = odchylony w tył. */
export function tulowZeZnakiem(n, i, przod) {
  const biodra = n.punkt(i, "srodek_bioder"), barki = n.punkt(i, "srodek_barkow");
  return odPionu(biodra, barki, przod);
}

/**
 * Stopa w powtórzeniu — mediana z klatek, w których ją widać. Stopy stoją przez
 * cały ruch, a talerze na ziemi zasłaniają je akurat na starcie martwego ciągu.
 */
export function stopaWZakresie(n, od, doK, strona) {
  const piety = [], palce = [];
  for (let i = od; i <= doK; i++) {
    const a = n.punkt(i, "heel", strona), b = n.punkt(i, "foot_index", strona);
    if (!a || !b) continue;
    piety.push(a.x); palce.push(b.x);
  }
  if (!piety.length) return null;
  return { pieta: { x: medianaLiczb(piety) }, palce: { x: medianaLiczb(palce) } };
}

/** Nad którym miejscem stopy jest punkt: pięta 0%, palce 100% (jak środek ciężkości). */
export const nadStopa = (punkt, stopa) => (punkt && stopa ? polozenieNadStopa(punkt.x, stopa) : null);

/** Różnica między największą i najmniejszą wartością `f(i)` w zakresie klatek; bez wartości — `null`. */
export function rozpietosc(od, doK, f) {
  const w = [];
  for (let i = od; i <= doK; i++) {
    const v = f(i);
    if (v !== null && v !== undefined) w.push(v);
  }
  return w.length ? Math.max(...w) - Math.min(...w) : null;
}

/** Klatka z największą wartością `f(i)`: `{ wartosc, klatka }` albo `null`. */
export function najwiekszaW(od, doK, f) {
  let naj = null;
  for (let i = od; i <= doK; i++) {
    const v = f(i);
    if (v !== null && v !== undefined && (naj === null || v > naj.wartosc)) naj = { wartosc: v, klatka: i };
  }
  return naj;
}

/** Wartość kąta z tabeli kątów (`katy`) w klatce — ta sama, którą widać w tabeli „Kąty”; niepewna → `null`. */
export function katWKlatce(katy, i, grupa, strona) {
  const w = katy[i]?.[strona ? `${grupa}_${strona.toLowerCase()}` : grupa];
  return w && w.pewnosc >= PROG_WIDOCZNOSCI ? w.wartosc : null;
}

/** Seria kąta: strona z analizy, a gdy w klatce niepewna — druga (jak przy przysiadzie). */
export const seriaZZapasem = (katy, grupa, strona) =>
  katy.map((_, i) => katWKlatce(katy, i, grupa, strona) ?? katWKlatce(katy, i, grupa, drugaStrona(strona)));

/** Sekundy między klatkami; `null`, gdy którejś nie ma. */
export const sekundy = (n, od, doK) => (od === null || doK === null ? null : (n.czasy[doK] - n.czasy[od]) / 1000);
