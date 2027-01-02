/**
 * Miary ćwiczenia zadeklarowane w profilu (26.12.2026).
 *
 * Profil ma `tabela`:
 *   chwile  — klatki powtórzenia, z których czyta się pozycję: `{ id, nazwa, w }`
 *             („na starcie”, „w dole”…) — wiersze tabeli,
 *   kolumny — co się w nich mierzy: `{ id, nazwa, jednostka, … }`,
 *   ruch    — miary całego powtórzenia (tor dłoni, zmiana tułowia…),
 *   czasy   — fazy: `{ id, nazwa }`, w sekundach,
 *   glowne  — klucze miar, które idą na kartę w profilu klienta.
 * Ekran, zapis u klienta, profil klienta i CSV czytają stąd — nowe ćwiczenie
 * to nowy profil, bez zmian w tamtych miejscach.
 *
 * Powtórzenie z `podsumowanie` profilu: `{ numer, noga?, czas, czasy: {id: s},
 * klatki: {chwila: indeks}, wartosci: {klucz: liczba|null}, uwaga? }`,
 * klucz miary w chwili: `<chwila>_<kolumna>`, np. `start_biodro`.
 *
 * Czysty moduł: bez DOM, działa w przeglądarce, w konsoli i w testach Node.
 */

/** Środek ciężkości — ta sama kolumna w każdym ćwiczeniu, gdy trener wybrał model (płeć). */
export const KOLUMNA_SRODKA = {
  id: "srodek", nazwa: "środek ciężkości nad stopą", krotko: "środek ciężkości", jednostka: "%", miejsc: 0, csv: "srodek_nad_stopa",
  opis: "Nad którym miejscem stopy jest środek ciężkości: pięta 0%, palce 100%.",
};

const JEDNOSTKA_CSV = { "°": "st", "%": "proc", "×": "stosunek", s: "s" };

/** Płaska lista miar profilu: chwile × kolumny, potem miary całego ruchu. */
export function miaryProfilu(profil) {
  const t = profil.tabela;
  if (!t) return [];
  const kolumny = [...t.kolumny, ...(t.srodek ? [KOLUMNA_SRODKA] : [])];
  return [
    ...t.chwile.flatMap((ch) => kolumny.filter((k) => !k.tylkoW || k.tylkoW.includes(ch.id)).map((k) => ({
      ...k, klucz: `${ch.id}_${k.id}`, chwila: ch.id,
      nazwa: `${k.nazwa} ${ch.w}`, krotko: `${k.krotko ?? k.nazwa} ${ch.w}`,
      csv: `${k.csv ?? k.id}_${ch.csv ?? ch.id}_${JEDNOSTKA_CSV[k.jednostka]}`,
    }))),
    ...t.ruch.map((m) => ({ ...m, klucz: m.id, chwila: null, krotko: m.krotko ?? m.nazwa,
      csv: `${m.csv ?? m.id}_${JEDNOSTKA_CSV[m.jednostka]}` })),
  ];
}

const duza = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** Nazwa miary od dużej litery — do wiersza w profilu klienta. */
export const nazwaMiary = (m) => duza(m.nazwa);

const zPrzecinkiem = (n, miejsc) => Number(n).toFixed(miejsc).replace(".", ",").replace(/^-(0(,0+)?)$/, "$1").replace("-", "−");

/**
 * Wartość do pokazania. `kierunki: [dodatni, ujemny]` — zamiast znaku słowo
 * („12° w tył”), bo sam minus nic nie mówi; blisko zera — bez słowa. Pusty
 * napis = kierunek zwykły, już nazwany w nagłówku (węższa tabela na telefonie).
 * `zmiana` — miara jest różnicą, więc plus też ma być widać.
 */
export function wartoscMiary(m, v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const miejsc = m.miejsc ?? 0;
  if (m.kierunki) {
    const liczba = zPrzecinkiem(Math.abs(v), miejsc);
    const zero = Number(Math.abs(v).toFixed(miejsc)) === 0;
    return `${liczba}${m.jednostka}${zero ? "" : ` ${m.kierunki[v > 0 ? 0 : 1]}`}`.trim();
  }
  const liczba = zPrzecinkiem(v, miejsc);
  return `${m.zmiana && Number(v.toFixed(miejsc)) > 0 ? "+" : ""}${liczba}${m.jednostka}`;
}

/** „śr. 92° (88–95°)” — średnia i zakres z powtórzeń; jedna wartość — sama. */
export function sredniaMiary(m, wartosci) {
  const w = wartosci.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  if (!w.length) return null;
  const srednia = w.reduce((a, b) => a + b, 0) / w.length;
  let zakres = [Math.min(...w), Math.max(...w)];
  // Wszystkie w jedną stronę: kierunek raz, przy średniej — a zakres od mniejszej liczby.
  let bezKierunku = m;
  if (m.kierunki && zakres[0] * zakres[1] >= 0) {
    zakres = zakres.map(Math.abs).sort((a, b) => a - b);
    bezKierunku = { ...m, kierunki: null };
  }
  const [min, maks] = zakres.map((v) => wartoscMiary(bezKierunku, v));
  if (min === maks) return wartoscMiary(m, srednia);
  return `śr. ${wartoscMiary(m, srednia)} (od ${min} do ${maks})`;
}

/** Powtórzenia z położeniem środka ciężkości w chwilach powtórzenia; `null` — bez wybranego modelu albo bez pewnej stopy (to w niej się mierzy). */
export function zeSrodkiem(profil, powtorzenia, srodekWKlatce) {
  if (!profil.tabela?.srodek) return powtorzenia;
  return powtorzenia.map((r) => ({ ...r, wartosci: { ...r.wartosci, ...Object.fromEntries(
    profil.tabela.chwile.map((ch) => [`${ch.id}_srodek`, (r.bezStopy ? null : srodekWKlatce?.(r.klatki[ch.id])) ?? null])) } }));
}

export const NAZWA_NOGI = { L: "lewa", P: "prawa" };
