/**
 * Słowny i liczbowy opis serii: co jest wpisane, w jakiej jednostce, jak to
 * zapisać w jednej linijce i w kolumnach zadania. Wspólne dla listy dnia
 * i panelu prowadzenia — oba miejsca mają mówić to samo.
 */

import { el, liczba } from "./pomocnicze.js";

/** Czy przy ćwiczeniu jest już pełna seria — ta, z której policzymy ciężar. */
export const seriaWpisana = (c) =>
  (c.serieWykonane ?? []).some((x) => x?.ciezar > 0 && x?.powtorzenia > 0)
  || (c.ciezarWykonany > 0 && c.powtorzeniaWykonane > 0);

/** Czy w dniu jest już cokolwiek zrobione — wtedy rozgrzewka się zwija. */
export const cosZrobione = (d) => d.ukonczony
  || d.cwiczenia.some((c) => seriaWpisana(c) || (c.serieWykonane ?? []).some((x) => !pustaSeria(x)));

/**
 * Zadanie serii jako równe kolumny z podpisem nad liczbą, a pod nimi drobno RPE.
 *
 * Dwie rundy uwag z testów. Najpierw: duży ciężar obok drobnych powtórzeń
 * i serii czytał się jak ciężar z dopiskiem — stąd równe kolumny. Potem:
 * w panelu za mało widać, **która to seria**, a za bardzo RPE, które po
 * pierwszym tygodniu nie jest już tak ważne (ciężar jest policzony). Seria
 * dostała więc własną kolumnę, a RPE zeszło do drobnej linijki pod spodem.
 */
export function kolumnyZadania({
  seria, zSerii, ciezar, dobierz, serie, powtorzenia, rpe, jednostronne, podpisCiezaru = "Ciężar",
  dopisekCiezaru = null, dopisekPowtorzen = null, procent = null, proba = false, czas = false, naprzemienne = false, zakres = null,
}) {
  const blok = el("div", "zadanie-blok");
  const siatka = el("div", "zadanie-kolumny");
  const kolumna = (klasa, podpis, wartosc, jednostka, dopisek) => {
    const k = el("div", `kolumna ${klasa}`);
    k.append(el("span", "podpis", podpis));
    const w = el("span", "wartosc", wartosc);
    if (jednostka) w.append(el("small", "", ` ${jednostka}`));
    k.append(w);
    if (dopisek) k.append(el("span", "dopisek", dopisek));
    siatka.append(k);
  };
  if (seria != null) kolumna("kolumna-seria", "Seria", String(seria), `z ${zSerii}`);
  // Na czas bez gumy (27.10.2026) — kolumny ciężaru nie ma, czas stoi obok.
  if (czas && ciezar === "czas") { /* bez kolumny ciężaru */ }
  else if (typeof ciezar === "number") {
    kolumna("kolumna-ciezar", podpisCiezaru, liczba(ciezar), "kg", dopisekCiezaru);
  }
  else if (dobierz) kolumna("kolumna-ciezar slowo dobierz", podpisCiezaru, "dobierz");
  // Dwubój bez 1RM (16.10.2026): ciężar wyjdzie z testu pojedynczego.
  else if (proba) kolumna("kolumna-ciezar slowo dobierz", podpisCiezaru, "sprawdź maks");
  else kolumna("kolumna-ciezar slowo", podpisCiezaru, String(ciezar || "—"), null, dopisekCiezaru);
  if (serie != null) kolumna("kolumna-serie", "Serie", String(serie));
  kolumna(`kolumna-powt${czas ? " kolumna-czas" : ""}`, czas ? "Czas" : serie != null ? "Powt." : "Powtórzenia",
    zakres ? `${zakres.od}–${zakres.do}` : String(powtorzenia ?? "—"), czas ? "s" : null,
    [jednostronne ? "na stronę" : null,
      // Naprzemienne (20.11.2026): liczba łącznie, obok ile na każdą stronę.
      naprzemienne && zakres ? `naprzemiennie, ${zakres.od / 2}–\u2060${zakres.do / 2} na stronę`
        : naprzemienne && !czas && powtorzenia > 0 ? `naprzemiennie, ${powtorzenia / 2} na stronę` : null,
      dopisekPowtorzen].filter(Boolean).join(" · ") || null);
  blok.append(siatka);
  // Samo „RPE 8", bez „2 w zapasie" — trener: dopisek zbędny. Co znaczy
  // RPE, mówi „Co to jest RPE?" tam, gdzie klient dobiera ciężar.
  // Dwubój (16.10.2026): procent 1RM zamiast RPE — z niego idzie ciężar.
  if (procent) blok.append(el("div", "rpe-linia", `${liczba(procent)} % 1RM`));
  else if (rpe) blok.append(el("div", "rpe-linia", `RPE ${liczba(rpe)}`));
  return blok;
}

/**
 * Serie w jednej linijce: „80 · 90 · 85 · 80 kg × 6", a przy różnych
 * powtórzeniach „80×6 · 90×6 · 85×5".
 *
 * Jedna linijka, nie wiersz na serię: trener prosił, żeby nie zasypywać
 * klienta liczbami, a cztery serie w jednym zdaniu czyta się jednym rzutem oka.
 */
export function opisSerii(serie, jedn = "powt.") {
  const wszystkie = listaSerii(serie ?? []);
  // Dziura w środku zostaje na swoim miejscu jako „—": „— · 10×10 · 10×10"
  // mówi, że pierwsza seria nie jest wpisana, a nie że były dwie.
  if (wszystkie.some(pustaSeria)) {
    return wszystkie.map((x) => (pustaSeria(x) ? "—" : zapisSerii(x, jedn))).join(" · ");
  }
  const s = wszystkie;
  if (s.length === 0) return "";
  if (s.every((x) => !x.ciezar)) return `${s.map((x) => x.powtorzenia).join(" · ")} ${jedn}`;
  const powt = s[0].powtorzenia;
  if (powt && s.every((x) => x.ciezar && x.powtorzenia === powt)) {
    return `${s.map((x) => liczba(x.ciezar)).join(" · ")} kg × ${powt}`;
  }
  return s.map((x) => zapisSerii(x, jedn)).join(" · ");
}

/**
 * „Ostatnio (T1): 60 · 62,5 kg × 8" — co klient zrobił przy tym ćwiczeniu
 * ostatnim razem. Jedna linijka, zawsze widoczna: na siłowni nikt niczego nie
 * rozwija (w Base44 była to zwijana sekcja). Liczy serwer, patrz `ostatnio`.
 *
 * Bez oceny. Dopisek „· za trudne" czytał się jak ocena zaznaczona z góry
 * w nowym treningu (trener, 25.09.2026). Ocena robi swoje w ciężarze —
 * tego tygodnia nie dotyczy i nie ma tu czego oglądać.
 */
export function linijkaOstatnio(c) {
  const o = c.ostatnio;
  if (!o) return null;
  const kiedy = o.cykl ? `poprzedni cykl, T${o.tydzien}` : `T${o.tydzien}`;
  return el("p", "ostatnio", `Ostatnio (${kiedy}): ${opisSerii(o.serie, jednostka(c))}`);
}

/** Serie ćwiczenia wpisane w tym treningu — ze wszystkich stron te same dane. */
export const serieWykonane = (c) => c.serieWykonane ?? [];

/**
 * Jedna seria słowami: „9×11", a bez ciężaru „11 powt.", bez powtórzeń „10 kg".
 * Goła liczba („1: 11") nie mówiła, czy to kilogramy, czy powtórzenia.
 */
export const zapisSerii = (x, jedn = "powt.") => (x.ciezar && x.powtorzenia ? `${liczba(x.ciezar)}×${x.powtorzenia}`
  : x.ciezar ? `${liczba(x.ciezar)} kg` : `${x.powtorzenia} ${jedn}`);

export const pustaSeria = (s) => !s || (!s.ciezar && !s.powtorzenia);

/**
 * Lista serii do wysłania: dziury wypełnione pustymi seriami (żeby kolejne nie
 * zmieniły numerów), puste z końca odcięte — serwer robi to samo.
 */
export function listaSerii(serie) {
  const lista = Array.from(serie, (x) => x ?? { ciezar: null, powtorzenia: null });
  while (lista.length > 0 && pustaSeria(lista.at(-1))) lista.pop();
  return lista;
}
/** Progresje, przy których kilogramów nie ma czego wpisywać. */
export const BEZ_POLA_CIEZARU = ["masa ciała", "czas", "dystans", "guma"];

/**
 * Ćwiczenie na masie ciała — także z gumą („Spanish Squat”, „RNT Step-Up”):
 * w kolumnie ciężaru stoi wtedy „guma”, a ocena dalej zmienia powtórzenia.
 */
export const naMasieCiala = (c) => c.ciezar === "masa ciała" || (c.ciezar === "guma" && c.progresja === "masa ciała");

/**
 * Ćwiczenie na czas (27.10.2026, trener: „klient powinien mieć możliwość
 * wpisania ilości sekund, jakie udało mu się utrzymać”) — liczba w kolumnie
 * powtórzeń to sekundy, a ocena zmienia je krokiem rosnącym z czasem.
 */
export const naCzas = (c) => c?.progresja === "czas";
/** Jednostka liczby w kolumnie powtórzeń. */
export const jednostka = (c) => (naCzas(c) ? "s" : "powt.");

/** Pod „guma” w kolumnie ciężaru — czym jest to ćwiczenie poza gumą (17.10.2026). */
export const dopisekGumy = (c) => c.ciezar !== "guma" ? null
  : ({ czas: "na czas", asysta: "asysta", dystans: "na dystans" })[c.progresja] ?? null;

/** „C1. Incline dumbbell curl · seria 3 z 3" albo „TOP SET". */
export function opisKroku(k, d) {
  if (k.typ === "topset") return `TOP SET · ${k.nazwa}`;
  const c = d.cwiczenia.find((x) => x.positionId === k.positionId);
  return `${c?.lp ?? ""} ${c?.nazwa ?? ""} · seria ${k.seria} z ${k.zSerii}`.trim();
}
