/**
 * Drobne rzeczy wspólne dla ekranów aplikacji klienta: elementy strony, liczby
 * i odmiana po polsku, pamięć telefonu, okienko z pytaniem.
 *
 * Bez stanu aplikacji i bez zależności od innych plików.
 */

const RZYMSKIE = ["I", "II", "III", "IV", "V"];

export const $ = (s) => document.querySelector(s);
export const el = (tag, klasa, tekst) => {
  const e = document.createElement(tag);
  if (klasa) e.className = klasa;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
};
export const liczba = (n) => Number(n).toFixed(1).replace(".", ",").replace(",0", "");

export const zeZnakiem = (n) => `${n > 0 ? "+" : ""}${liczba(n)}`;
/** `1 ćwiczenie · 2 ćwiczenia · 5 ćwiczeń` — ta sama reguła co w konsoli. */
export function odmiana(n, [jeden, kilka, wiele]) {
  const ostatnia = n % 10;
  const dwie = n % 100;
  if (n === 1) return jeden;
  if (ostatnia >= 2 && ostatnia <= 4 && !(dwie >= 12 && dwie <= 14)) return kilka;
  return wiele;
}
export const numerTygodnia = (t) => t?.numer ?? t?.tydzien;
export const dopisekTygodnia = (rodzaj) =>
  rodzaj === "deload" ? " · deload" : rodzaj === "maksy" ? " · maksy" : "";
export const nazwaDnia = (t, d) =>
  t?.rodzaj === "maksy" ? "Dzień maksów" : `Dzień ${RZYMSKIE[d.dzien - 1]}`;

/**
 * Okienko z pytaniem — własne, nie `confirm()`: systemowe na iPadzie ma
 * nagłówek z adresem strony i nie mieści kilku akapitów. `true` po „tak”.
 */
export function okienko({ tytul, akapity, tak, nie }) {
  return new Promise((rozstrzygnij) => {
    const tlo = el("div", "okienko-tlo");
    const karta = el("div", "okienko");
    karta.setAttribute("role", "dialog");
    karta.setAttribute("aria-modal", "true");
    karta.append(el("h2", "", tytul), ...akapity.map((t) => el("p", "", t)));
    const zamknij = (wynik) => { tlo.remove(); rozstrzygnij(wynik); };
    const bTak = el("button", "glowny szeroki", tak);
    const bNie = el("button", "poboczny szeroki", nie);
    bTak.onclick = () => zamknij(true);
    bNie.onclick = () => zamknij(false);
    tlo.onclick = (e) => { if (e.target === tlo) zamknij(false); };
    // Bez „nie” — samo „Rozumiem” (informacja, nie pytanie).
    karta.append(bTak, ...(nie ? [bNie] : []));
    tlo.append(karta);
    document.body.append(tlo);
    (nie ? bNie : bTak).focus();
  });
}
export const czytaj = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const pisz = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* bez pamięci */ } };

export const czasTekst = (sek) => {
  const s = Math.max(0, Math.round(sek));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Ile powtórzeń w zapasie przy danym RPE: 8 → „2", 7,5 → „2–3".
 * To definicja skali, nie reguła planu — dlatego może stać w telefonie.
 */
export const wZapasie = (rpe) => {
  const z = 10 - rpe;
  return Number.isInteger(z) ? String(z) : `${Math.floor(z)}–${Math.ceil(z)}`;
};

/** Do tylu kilogramów ciężar zmienia się o 1 kg, wyżej o skok ćwiczenia — jak `krokWidoczny` w silniku. */
export const MALY_CIEZAR_KG = 10;
