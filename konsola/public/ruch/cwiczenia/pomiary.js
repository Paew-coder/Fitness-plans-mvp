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

/** Tyle ms w obie strony obejmuje odczyt w chwili powtórzenia. */
const OKOLICA_MS = 100;

/**
 * Wartość `f` w klatce `i` jako mediana z ±0,1 s. Jedna klatka, w której punkt
 * na chwilę odskoczył, zmieniała odczyt o kilkanaście stopni (131° zamiast
 * 116° na starcie martwego ciągu), a w pozycjach krańcowych ciało prawie stoi,
 * więc sąsiednie klatki mówią to samo. Mniej niż połowa klatek z wynikiem → `null`.
 */
export function wOkolicy(n, i, f) {
  if (i === null || i === undefined) return null;
  let od = i, doK = i;
  while (od > 0 && n.czasy[i] - n.czasy[od - 1] <= OKOLICA_MS) od--;
  while (doK < n.ile - 1 && n.czasy[doK + 1] - n.czasy[i] <= OKOLICA_MS) doK++;
  const w = [];
  for (let k = od; k <= doK; k++) w.push(f(k));
  const pewne = w.filter((v) => v !== null && v !== undefined);
  return pewne.length * 2 >= w.length ? medianaLiczb(pewne) : null;
}

/** Punkt w chwili powtórzenia — mediana z ±0,1 s, osobno w poziomie i w pionie. */
export function punktWOkolicy(n, i, rdzen, strona) {
  const [x, y] = ["x", "y"].map((os) => wOkolicy(n, i, (k) => n.punkt(k, rdzen, strona)?.[os] ?? null));
  return x === null || y === null ? null : { x, y };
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

/** Stopa krótsza na obrazie niż taka część podudzia = kamera stoi za bardzo skośnie, żeby mierzyć w jej długościach. */
const MIN_STOPA = 0.4;

/**
 * Stopa w powtórzeniu — mediana z klatek, w których ją widać. Stopy stoją przez
 * cały ruch, a talerze na ziemi zasłaniają je akurat na starcie martwego ciągu.
 * Z boku stopa ma ok. połowy podudzia; na filmie mocno skośnym skraca się do
 * jednej trzeciej i „% długości stopy” rośnie do kilkuset — wtedy `null`.
 */
export function stopaWZakresie(n, od, doK, strona) {
  const piety = [], palce = [], podudzia = [];
  for (let i = od; i <= doK; i++) {
    const a = n.punkt(i, "heel", strona), b = n.punkt(i, "foot_index", strona);
    if (!a || !b) continue;
    piety.push(a.x); palce.push(b.x);
    const k = n.punkt(i, "knee", strona), s = n.punkt(i, "ankle", strona);
    if (k && s) podudzia.push(Math.hypot(k.x - s.x, k.y - s.y));
  }
  if (!piety.length) return null;
  const pieta = { x: medianaLiczb(piety) }, czubek = { x: medianaLiczb(palce) };
  if (podudzia.length && Math.abs(czubek.x - pieta.x) < MIN_STOPA * medianaLiczb(podudzia)) return null;
  return { pieta, palce: czubek };
}

/** Odchylenie długości podudzia albo miejsca kostki (w długościach podudzia), od którego punkt jest zmyślony. */
const ZMYSLONA_GOLEN = 0.2;

/**
 * Czy podudzie w powtórzeniu jest naprawdę widoczne (martwy ciąg, RDL — stopy
 * stoją). Talerze zasłaniają goleń i stopę, a model i tak wpisuje je z wysoką
 * pewnością, za każdym razem gdzie indziej (kolano „89°” w wyproście). Kostka,
 * która się nie rusza, i stała długość podudzia to jedyny sprawdzian: na
 * prawdziwych filmach z boku zmyślonych klatek było 0–1%, a przy zasłoniętej
 * goleni 42–88%. Więcej niż 30% → nie wierzymy żadnej; mniej → tylko tym złym.
 * Zwraca funkcję `pewne(i)` z polem `zasloniete`.
 */
export function pewneNogi(n, od, doK, strona) {
  const podudzie = (i) => {
    const k = n.punkt(i, "knee", strona), s = n.punkt(i, "ankle", strona);
    return k && s ? { s, dl: Math.hypot(k.x - s.x, k.y - s.y) } : null;
  };
  const klatki = Array.from({ length: doK - od + 1 }, (_, i) => podudzie(od + i));
  const widoczne = klatki.filter(Boolean);
  const [dl, x, y] = [(q) => q.dl, (q) => q.s.x, (q) => q.s.y].map((f) => medianaLiczb(widoczne.map(f)));
  const dobra = (q) => !!q && Math.abs(q.dl - dl) <= ZMYSLONA_GOLEN * dl && Math.hypot(q.s.x - x, q.s.y - y) <= ZMYSLONA_GOLEN * dl;
  const zasloniete = klatki.filter((q) => !dobra(q)).length > 0.3 * klatki.length;
  return Object.assign((i) => !zasloniete && dobra(podudzie(i)), { zasloniete });
}

export const UWAGA_ZASLONIETE = "goleń i stopa są zasłonięte (zwykle talerzami) — bez zgięcia kolana, pochylenia goleni i dłoni nad stopą";

/** Długość tułowia na obrazie (bark–biodro), mediana powtórzenia — skala, której talerze nie zasłaniają. */
export function dlugoscTulowia(n, od, doK, strona) {
  const w = [];
  for (let i = od; i <= doK; i++) {
    const r = n.punkt(i, "shoulder", strona), b = n.punkt(i, "hip", strona);
    if (r && b) w.push(Math.hypot(r.x - b.x, r.y - b.y));
  }
  return medianaLiczb(w);
}

/** O ile dłoń przesunęła się w przód i w tył, w % długości tułowia. */
export function torDloni(n, od, doK, strona) {
  const tulow = widacPrzodTyl(n) ? dlugoscTulowia(n, od, doK, strona) : null;
  const x = tulow ? rozpietosc(od, doK, (i) => punktWOkolicy(n, i, "wrist", strona)?.x ?? null) : null;
  return x === null ? null : (x / tulow) * 100;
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

/** Wartość kąta z tabeli kątów (`katy`) w klatce; niepewna → `null`. Miary powtórzenia biorą ją przez `wOkolicy`. */
export function katWKlatce(katy, i, grupa, strona) {
  const w = katy[i]?.[strona ? `${grupa}_${strona.toLowerCase()}` : grupa];
  return w && w.pewnosc >= PROG_WIDOCZNOSCI ? w.wartosc : null;
}

/** Seria kąta: strona z analizy, a gdy w klatce niepewna — druga (jak przy przysiadzie). */
export const seriaZZapasem = (katy, grupa, strona) =>
  katy.map((_, i) => katWKlatce(katy, i, grupa, strona) ?? katWKlatce(katy, i, grupa, drugaStrona(strona)));

/** Sekundy między klatkami; `null`, gdy którejś nie ma. */
export const sekundy = (n, od, doK) => (od === null || doK === null ? null : (n.czasy[doK] - n.czasy[od]) / 1000);
