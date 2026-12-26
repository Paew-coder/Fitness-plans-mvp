/**
 * Widełki w telefonie (26.12.2026): cel na dziś słowami i podpowiedź kolejnej
 * serii tego samego treningu. Ciężar na dany tydzień liczy serwer
 * (`silnik/src/widelki.ts`); tu jest tylko to, co musi działać bez zasięgu.
 */
import { pustaSeria } from "./opis-serii.js";
import { el, liczba, MALY_CIEZAR_KG, wZapasie } from "./pomocnicze.js";

const doSkoku = (x, s, zaokr) => Number((zaokr(Number((x / s).toFixed(6))) * s).toFixed(2));

/** Krok ciężaru w górę i w dół — te same liczby co `wGoreWidelek` i `wDolWidelek` w silniku. */
export function krokWidelek(kg, kierunek, skok) {
  if (kg <= MALY_CIEZAR_KG) return kierunek < 0 ? Math.max(0.5, Math.ceil(kg - 1)) : Math.floor(kg + 1);
  const s = Math.max(Number(skok) || 0, 0.5);
  const zmiana = Math.max(s, Math.round((kg * (kierunek < 0 ? 0.05 : 0.025)) / s) * s);
  return kierunek < 0 ? Math.max(0.5, doSkoku(kg - zmiana, s, Math.ceil)) : doSkoku(kg + zmiana, s, Math.floor);
}

/** Po podwyżce tyle powtórzeń może w pierwszej serii brakować do dołu zakresu. */
const LUZ_PO_PODWYZCE = 2;

/**
 * Seria `i` (od zera) po poprzedniej: ciężar i liczba powtórzeń do pól.
 *
 * Liczba w polu to nie cel, tylko to, co zapisze się bez poprawiania — stąd
 * powtórzenia z tej samej serii ostatniego treningu. Ostatnia seria nigdy nie
 * podpowiada góry zakresu: kto tylko zatwierdza, nie dostanie przez to
 * podwyżki, której nie wypracował.
 */
export function seriaWidelek(c, poprzednia, i, ocena = 0, poZaTrudnej = false) {
  const w = c.widelki;
  const ostatnio = w.ostatnio;
  const zOstatniego = (kg) => {
    const s = ostatnio?.serie?.[i];
    return s?.powtorzenia && s.ciezar === kg ? s.powtorzenia : null;
  };
  const wynik = (ciezar, powtorzenia, reszta = {}) => ({
    ciezar, powtorzenia: i === c.serie - 1 ? Math.min(powtorzenia, w.do - w.krok) : powtorzenia, zmiana: null, ...reszta,
  });
  if (!poprzednia?.ciezar) {
    const kg = typeof c.ciezar === "number" ? c.ciezar : null;
    return wynik(kg, zOstatniego(kg) ?? (w.rodzaj === "gora" ? w.od : w.srodek));
  }
  const { ciezar: kg, powtorzenia: powt } = poprzednia;
  const inny = (kierunek, dlaczego) => wynik(krokWidelek(kg, kierunek, c.skokKg), w.od, { zmiana: "ciezar", kierunek, dlaczego });
  if (powt && ocena < 0) {
    return powt - w.krok < w.od ? inny(-1, "ocena") : wynik(kg, powt - w.krok, { zmiana: "powtorzenia", kierunek: -1, dlaczego: "ocena" });
  }
  if (powt && ocena > 0) {
    if (powt >= w.do) return inny(1, "ocena");
    const wiecej = wynik(kg, Math.min(w.do, powt + w.krok));
    return wiecej.powtorzenia > powt ? { ...wiecej, zmiana: "powtorzenia", kierunek: 1, dlaczego: "ocena" } : wiecej;
  }
  const brakuje = w.od - (powt || w.od);
  const tuzPoPodwyzce = ostatnio && kg > ostatnio.ciezar && brakuje <= LUZ_PO_PODWYZCE;
  if (i === 1 && brakuje > 0 && !tuzPoPodwyzce) return inny(-1, "pierwsza seria");
  // „Za trudne” wcześniej w tym treningu: 10 → 9 i nie z powrotem 11, choć tyle było ostatnio.
  const bylo = zOstatniego(kg) ?? powt ?? w.srodek;
  return wynik(kg, poZaTrudnej && powt ? Math.min(bylo, powt) : bylo);
}

/** Seria `i` od ostatniej wpisanej: kolejne niewpisane idą jedna za drugą, jak podpowiedzi. */
export function podpowiedzWidelek(c, i, serie, korekta) {
  let j = i - 1;
  while (j >= 0 && (pustaSeria(serie[j]) || !serie[j].ciezar)) j--;
  if (j < 0) return seriaWidelek(c, null, i);
  let p = serie[j];
  for (let n = j + 1; n <= i; n++) p = seriaWidelek(c, p, n, korekta?.od === n + 1 ? korekta.kierunek : 0,
    korekta?.kierunek < 0 && korekta.od <= n);
  return p;
}

/** Cel na dziś — jedno, dwa zdania pod kolumnami zadania. */
export function celWidelek(c) {
  const w = c.widelki;
  const o = w.ostatnio;
  if (w.rodzaj === "gora" && o) {
    return `Nowy ciężar: ${liczba(c.ciezar)} kg (było ${liczba(o.ciezar)}). Powtórzeń będzie mniej, celuj w co najmniej ${w.od}.`;
  }
  if (w.rodzaj === "dol" && o) return `Lżej niż ostatnio: ${liczba(c.ciezar)} kg. Wróć do zakresu ${w.od}–${w.do}.`;
  if (w.rodzaj === "dalej" && o) {
    const bylo = o.serie.filter((s) => s.ciezar && s.powtorzenia)
      .map((s) => (s.ciezar === o.ciezar ? String(s.powtorzenia) : `${liczba(s.ciezar)}×${s.powtorzenia}`)).join(" · ");
    const cel = w.cel.join(" · ");
    return `Ostatnio ${bylo}. Dziś ${cel === bylo ? "powtórz" : "spróbuj"} ${cel}.`;
  }
  // Ciężar klient dopiero dobiera — mówi o tym instrukcja doboru.
  if (typeof c.ciezar !== "number") return null;
  const rpe = Number(c.rpe) || 8;
  if (rpe >= 10) return `Zrób tyle powtórzeń, ile dasz radę czysto. Zacznij od ok. ${w.srodek}.`;
  return `Zrób tyle powtórzeń, żeby ${zostaly(rpe)} w zapasie. Zacznij od ok. ${w.srodek}.`;
}
/** „zostało Ci 1”, „zostały Ci 2”, „zostało Ci 5”. */
function zostaly(rpe) {
  const zapas = wZapasie(rpe);
  const n = Number(zapas.split("–").pop());
  return `${n >= 2 && n <= 4 ? "zostały" : "zostało"} Ci ${zapas}`;
}

/** Linijka z celem i zwinięte „Jak działają widełki?”. */
export function blokWidelek(c) {
  const blok = el("div", "widelki-klienta");
  const cel = celWidelek(c);
  // Twarde spacje: „11 · 10 · 9” nie rozpada się na dwie linie.
  if (cel) blok.append(el("p", "cel-widelek", cel.replaceAll(" · ", "\u00a0·\u00a0")));
  const { od, do: gora, krok } = c.widelki;
  const d = el("details", "rpe jak-widelki");
  d.append(el("summary", "", "Jak działają widełki?"));
  const przyklad = [gora - 2 * krok, gora - 3 * krok, gora - 4 * krok].map((x) => Math.max(od, x));
  const rpe = Number(c.rpe) || 8;
  for (const t of [
    `Masz zakres powtórzeń: ${od}–${gora}. Trzymaj ten sam ciężar i z treningu na trening próbuj zrobić trochę więcej powtórzeń.`
      + (rpe < 10 ? ` Kończ serię, gdy ${zostaly(rpe).replace(/^zosta\S+ Ci/, (x) => `${x.startsWith("zostały") ? "zostają" : "zostaje"} Ci mniej więcej`)} w zapasie.` : ""),
    przyklad[0] > przyklad[1]
      ? `Powtórzenia mogą spadać z serii na serię, np. ${przyklad.join(", ")}. To normalne.`
      : "Powtórzenia mogą spadać z serii na serię. To normalne.",
    `Gdy zrobisz ${gora} we wszystkich seriach, aplikacja sama dołoży ciężar.`,
    "Wpisuj tyle powtórzeń, ile naprawdę zrobiłeś.",
  ]) d.append(el("p", "", t));
  blok.append(d);
  return blok;
}

/** Zdanie o zmianie względem poprzedniej serii; `null` — bez zmian. */
export function opisZmianyWidelek(c, p, zKg) {
  if (!p.zmiana) return null;
  const ocena = `po Twojej ocenie „${p.kierunek < 0 ? "za trudne" : "za łatwe"}”`;
  if (p.zmiana === "powtorzenia") {
    return `${c.widelki.krok === 2 ? "O 2 powtórzenia" : "O 1 powtórzenie"} ${p.kierunek < 0 ? "mniej" : "więcej"} ${ocena}: ${p.powtorzenia} powt.`;
  }
  if (p.dlaczego === "pierwsza seria") return `Pierwsza seria wyszła poniżej ${c.widelki.od} powt. — teraz lżej: ${liczba(p.ciezar)} kg.`;
  return `${p.kierunek < 0 ? "Lżej" : "Ciężej"} o ${liczba(Math.abs(p.ciezar - zKg))} kg ${ocena}: ${liczba(p.ciezar)} kg.`;
}

/** To samo pod przyciskami oceny, zanim klient zakończy serię. */
export function zapowiedzWidelek(c, p, zKg, zPowt) {
  if (p.zmiana === "ciezar") {
    return `Następna seria: ${liczba(p.ciezar)} kg × ${p.powtorzenia} (${p.kierunek < 0 ? "lżej" : "ciężej"} o ${liczba(Math.abs(p.ciezar - zKg))} kg).`;
  }
  return p.zmiana === "powtorzenia"
    ? `Następna seria: ${p.powtorzenia} powt. (o ${Math.abs(p.powtorzenia - zPowt)} ${p.kierunek < 0 ? "mniej" : "więcej"}).` : "";
}
