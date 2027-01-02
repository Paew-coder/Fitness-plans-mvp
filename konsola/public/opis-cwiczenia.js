/**
 * Ćwiczenie w jednej linijce: serie, kilogramy, co klient robił wcześniej.
 * Same napisy — bez rysowania. Wydzielone z `app.js` (25.12.2026).
 */
import { liczba, odmiana } from "./wspolne.js";

export const kgKrotko = (n) => liczba(n, 1).replace(",0", "");
/**
 * Serie w jednej linijce: „80 · 90 · 85 · 80 kg × 6", a przy różnych
 * powtórzeniach „80×6 · 90×6 · 85×5". Ten sam zapis co w telefonie klienta.
 */
export function opisSerii(serie, jedn = "powt.") {
  const kg = (n) => liczba(n).replace(",0", "");
  const pusta = (x) => !x || (!x.ciezar && !x.powtorzenia);
  const wszystkie = [...(serie ?? [])];
  while (wszystkie.length > 0 && pusta(wszystkie.at(-1))) wszystkie.pop();
  const jedna = (x) => (x.ciezar && x.powtorzenia ? `${kg(x.ciezar)}×${x.powtorzenia}`
    : x.ciezar ? `${kg(x.ciezar)} kg` : `${x.powtorzenia} ${jedn}`);
  // Dziura w środku zostaje jako „—": „— · 10×10" to niewpisana pierwsza
  // seria, a nie trening z jedną serią.
  if (wszystkie.some(pusta)) return wszystkie.map((x) => (pusta(x) ? "—" : jedna(x))).join(" · ");
  const s = wszystkie;
  if (s.length === 0) return "";
  if (s.every((x) => !x.ciezar)) return `${s.map((x) => x.powtorzenia).join(" · ")} ${jedn}`;
  const powt = s[0].powtorzenia;
  if (powt && s.every((x) => x.ciezar && x.powtorzenia === powt)) {
    return `${s.map((x) => kg(x.ciezar)).join(" · ")} kg × ${powt}`;
  }
  return s.map(jedna).join(" · ");
}

/**
 * Ćwiczenie, które klient już robił (24.11.2026) — jedna linijka pod nazwą
 * w planie i w profilu: „↺ robił w 1.0 · ostatnio 30 kg × 10 (1.0 T6) · 1RM ~40 kg”.
 */
export const cyklNazwa = (w) => `${w}.0`;
export function opisSerii1(serie) {
  const najciezsza = [...serie].sort((a, b) => (b.ciezar ?? 0) - (a.ciezar ?? 0))[0];
  if (!najciezsza) return "";
  return najciezsza.ciezar ? `${liczba(najciezsza.ciezar)} kg × ${najciezsza.powtorzenia ?? "—"}`
    : `× ${najciezsza.powtorzenia ?? "—"}`;
}
export function opisHistoriiCwiczenia(h) {
  const czesci = [`↺ robił w ${h.cykle.map(cyklNazwa).join(", ")}`];
  if (h.ostatnio) czesci.push(`ostatnio ${opisSerii1(h.ostatnio.serie)} (${cyklNazwa(h.ostatnio.wersja)} T${h.ostatnio.tydzien})`);
  if (h.najwyzszy) czesci.push(`1RM ~${liczba(h.najwyzszy.oneRM, 1)} kg`);
  return czesci.join(" · ");
}
export function szczegolyHistoriiCwiczenia(h) {
  const linie = [`${h.nazwa}: ${h.treningow} ${odmiana(h.treningow, ["trening", "treningi", "treningów"])} w cyklach ${h.cykle.map(cyklNazwa).join(", ")}`];
  if (h.ostatnio) {
    linie.push(`Ostatnio (${cyklNazwa(h.ostatnio.wersja)} T${h.ostatnio.tydzien}, ${new Date(h.ostatnio.data).toLocaleDateString("pl-PL")}): `
      + h.ostatnio.serie.map((x) => x.ciezar ? `${liczba(x.ciezar)} × ${x.powtorzenia ?? "—"}` : `× ${x.powtorzenia ?? "—"}`).join(", ")
      + (h.ostatnio.feedback && h.ostatnio.feedback !== "OK" ? ` — ocena „${h.ostatnio.feedback}”` : ""));
  }
  if (h.najwyzszy) {
    const z = h.najwyzszy.zrodlo;
    linie.push(`Najwyższy 1RM z treningów (bez RPE): ${liczba(h.najwyzszy.oneRM, 1)} kg — ${cyklNazwa(h.najwyzszy.wersja)} `
      + `${z.rodzaj === "top set" ? "TOP SET " : z.rodzaj === "maksy" ? "maksy " : ""}T${z.tydzien}: ${liczba(z.ciezar)} kg × ${z.powtorzenia}`);
  }
  if (h.oneRMPlanu) linie.push(`1RM w planie ${cyklNazwa(h.oneRMPlanu.wersja)}: ${liczba(h.oneRMPlanu.oneRM, 1)} kg`);
  return linie.join("\n");
}
