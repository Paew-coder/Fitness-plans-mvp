/**
 * Prowadzenie „seria po serii” — kroki dnia i postęp zapisany w telefonie.
 *
 * Tu jest sam stan i reguły przechodzenia między seriami. Ekran prowadzenia
 * rysuje `app.js` (`rysujPanel`), a przerwę między seriami — `przerwa.js`.
 *
 * `prowadzenie` podmienia wyłącznie `wczytajProwadzenie`; inne pliki czytają
 * je i zmieniają pola wewnątrz, a potem wołają `zapiszProwadzenie`.
 */

import { listaSerii, serieWykonane } from "./opis-serii.js";
import { biezacy, dzienBiezacy, TOKEN, widok } from "./stan.js";

/**
 * TOP SETY dnia z widoku. Od 27.09.2026 lista, każdy przy swoim ćwiczeniu.
 * Widok zapisany w telefonie przed tą zmianą ma jeden `topSet` bez ćwiczenia
 * — wtedy stoi on przed pierwszym ćwiczeniem dnia, jak dawniej.
 */
export function topSetyDnia(d) {
  const lista = d.topSety ?? (d.topSet ? [{ ...d.topSet,
    positionId: d.topSet.positionId ?? d.cwiczenia[0]?.positionId }] : []);
  return lista.filter((ts) => ts?.cwiczenie);
}

/**
 * Ocena z listy dnia poprawia też dalsze serie tego dnia (trener, 02.10.2026:
 * „6 serii wyciskania, na 3 serii zaznaczy »za lekkie« — poprawia nie tylko
 * kolejne tygodnie, ale już kolejne serie w tym dniu”). Ten sam zapis co
 * w panelu prowadzenia (`prowadzenie.korekty`), więc lista i panel mówią to
 * samo: następna niewpisana seria ±5 % od ostatniej wpisanej, dalsze za nią.
 */
export function korektaZListy(c, ocena) {
  const d = dzienBiezacy();
  if (!d || c.maks) return;
  const wpisane = listaSerii(serieWykonane(c)).length;
  wczytajProwadzenie(d);
  prowadzenie.korekty ??= {};
  if ((ocena === "za trudne" || ocena === "za łatwe") && wpisane > 0 && wpisane < (c.serie || 1)) {
    prowadzenie.korekty[c.positionId] = { od: wpisane + 1, kierunek: ocena === "za trudne" ? -1 : 1 };
  } else {
    delete prowadzenie.korekty[c.positionId];
  }
  zapiszProwadzenie();
}

/*
 * Ocena na liście odhacza ćwiczenie w prowadzeniu (24.12.2026). Trener:
 * „jeżeli ktoś z widoku całego treningu na liście oznacza ćwiczenie jako
 * OK / za lekkie / za trudne, to w panelach treningowych (tam, gdzie liczy się
 * przerwa) ćwiczenie również odhacza się jako zakończone”. Wyjątek z 02.10:
 * „za trudne / za łatwe” w połowie ćwiczenia (wpisane 3 z 6 serii) poprawia
 * kolejne serie tego dnia — wtedy odhaczamy tylko serie już wpisane.
 * Zdjęcie oceny zdejmuje to, co odhaczyła lista (`zListy`), i nic więcej.
 */
export function oznaczWProwadzeniu(c, ocena) {
  const d = dzienBiezacy();
  if (!d) return;
  wczytajProwadzenie(d);
  const kroki = krokiDnia(d);
  const wlasne = kroki.filter((k) => (k.typ === "seria" && k.positionId === c.positionId) || k.slotTopSetu === c.positionId);
  prowadzenie.zListy ??= {};
  const poprzednie = prowadzenie.zListy[c.positionId] ?? [];
  const zrobione = new Set(prowadzenie.zrobione.filter((x) => !poprzednie.includes(x)));
  delete prowadzenie.zListy[c.positionId];
  if (ocena) {
    const wpisane = listaSerii(serieWykonane(c)).length;
    const wPolowie = ocena !== "OK" && wpisane > 0 && wpisane < (c.serie || 1);
    const doOdhaczenia = wPolowie ? wlasne.filter((k) => k.typ === "topset" || k.seria <= wpisane) : wlasne;
    const dodane = doOdhaczenia.filter((k) => !zrobione.has(k.klucz)).map((k) => k.klucz);
    for (const klucz of dodane) zrobione.add(klucz);
    if (dodane.length) prowadzenie.zListy[c.positionId] = dodane;
  }
  prowadzenie.zrobione = [...zrobione];
  // Panel stał na odhaczonej serii — przechodzi do następnej niezrobionej.
  const tu = kroki[prowadzenie.krok];
  if (tu && zrobione.has(tu.klucz)) {
    prowadzenie.krok = nastepnaNiezrobiona(kroki, zrobione, prowadzenie.krok);
    prowadzenie.doKiedy = null;
    prowadzenie.przerwa = 0;
  }
  zapiszProwadzenie();
}

// ── prowadzenie: seria po serii ────────────────────────────────────
//
// Drugi sposób na ten sam trening. Lista dnia zostaje i zostać musi — jest
// przeglądem: pokazuje wszystko naraz, pozwala wrócić do dowolnego ćwiczenia
// i niczego nie narzuca. Ale na sali klient nie przegląda, tylko wykonuje:
// seria, przerwa, następna. Ekran z dwunastoma ćwiczeniami wymaga wtedy od
// niego pamiętania, przy którym z nich jest — i to jest cała różnica między
// „mam plan w telefonie" a „telefon mnie prowadzi".
//
// Wybór należy do klienta: przycisk „Prowadź mnie" stoi nad listą, a wyjście
// z prowadzenia wraca dokładnie tam. Wpisane serie widać w obu miejscach,
// bo to te same dane.

const KLUCZ_PROWADZENIA = `prowadzenie-${TOKEN}`;
/**
 * Przerwa dla widoku zapisanego lokalnie, zanim serwer zaczął ją podawać.
 * Jedyne miejsce, w którym klient zna tę liczbę — regułę trzyma silnik
 * (`przerwa.ts`), tu stoi wyłącznie ratunek na stary zapis w pamięci.
 */
const PRZERWA_GDY_BRAK = 90;

/** Stan jednego prowadzonego treningu. Naraz pamiętamy jeden — patrz `wczytajProwadzenie`. */
export let prowadzenie = null;

/**
 * Dzień rozłożony na kroki — po jednym na każdą serię.
 *
 * Superserie idą naprzemiennie: B1 seria 1, B2 seria 1, przerwa, B1 seria 2…
 * Tak się je robi na sali i tak stoją w arkuszu — wspólna litera w `lp` to
 * właśnie superseria. Odliczanie wchodzi dopiero po ostatnim ćwiczeniu rundy;
 * między B1 a B2 przerwy nie ma, bo na tym polega superseria. Przerwa rundy
 * trwa tyle, ile każe jej najcięższe ćwiczenie — liczona wg lżejszego
 * odsyłałaby klienta do sztangi niedoodpoczętego przez cały plan.
 */
export function krokiDnia(d) {
  const kroki = [];
  const topy = topSetyDnia(d);
  const krokTopSetu = (ts) => ({
    typ: "topset",
    klucz: `topset-${ts.positionId}`,
    // Nie `positionId` — ten klucz znaczy „seria tego ćwiczenia" i mapa dnia
    // liczyłaby TOP SET do jego serii.
    slotTopSetu: ts.positionId,
    lp: d.cwiczenia.find((c) => c.positionId === ts.positionId)?.lp ?? "",
    // Karta z filmem także przy TOP SECIE (09.10.2026) — to samo ćwiczenie.
    karta: d.cwiczenia.find((c) => c.positionId === ts.positionId)?.karta ?? null,
    rpe: ts.rpe,
    procent: ts.procent ?? null,
    nazwa: ts.cwiczenie.nazwa,
    ciezar: ts.ciezar,
    przerwa: ts.przerwaSekundy ?? PRZERWA_GDY_BRAK,
    koniecRundy: true,
  });
  // TOP SET, którego ćwiczenia nie ma na liście, idzie na początek dnia.
  for (const ts of topy) {
    if (!d.cwiczenia.some((c) => c.positionId === ts.positionId)) kroki.push(krokTopSetu(ts));
  }

  const grupy = [];
  for (const c of d.cwiczenia) {
    const ostatnia = grupy[grupy.length - 1];
    if (ostatnia && c.grupa && ostatnia.litera === c.grupa) ostatnia.cwiczenia.push(c);
    else grupy.push({ litera: c.grupa, cwiczenia: [c] });
  }

  for (const g of grupy) {
    // TOP SET przed pracą swojego ćwiczenia, nie na początku dnia: A1 — TOP
    // SET i robocze, B1 — TOP SET i robocze (trener, 27.09.2026).
    for (const c of g.cwiczenia) {
      for (const ts of topy.filter((x) => x.positionId === c.positionId)) kroki.push(krokTopSetu(ts));
    }
    const rundy = Math.max(...g.cwiczenia.map((c) => c.serie || 1));
    for (let r = 1; r <= rundy; r++) {
      const wRundzie = g.cwiczenia.filter((c) => (c.serie || 1) >= r);
      const przerwa = Math.max(...wRundzie.map((c) => c.przerwaSekundy ?? PRZERWA_GDY_BRAK));
      wRundzie.forEach((c, i) => kroki.push({
        typ: "seria",
        klucz: `${c.positionId}#${r}`,
        positionId: c.positionId,
        seria: r,
        zSerii: c.serie || 1,
        wGrupie: g.cwiczenia.length > 1,
        litera: g.litera,
        koniecRundy: i === wRundzie.length - 1,
        ostatniaSeria: r === (c.serie || 1),
        przerwa,
      }));
    }
  }
  return kroki;
}

/**
 * Stan prowadzenia dla dnia, który klient właśnie otworzył.
 *
 * Pamiętamy **jeden** trening naraz. Klient robi jeden trening na raz i wraca
 * do tego samego; osobny wpis na każdy dzień cyklu byłby zapasem na sytuację,
 * która się nie zdarza, a kosztowałby pytanie „który z siedmiu zaczętych
 * treningów masz na myśli".
 *
 * Wpis z innego cyklu odpada po `planId`: gdy trener wyśle nowy plan w środku
 * tygodnia, numer kroku ze starego nie znaczy już nic.
 */
export function prowadzenieTegoDnia(d) {
  // Po „↺ Resetuj plan” (10.10.2026) postęp sprzed resetu nie pasuje — klient
  // zaczyna trening od pierwszej serii, a nie tam, gdzie stał przed resetem.
  const pasuje = (p) => p && p.planId === widok.planId
    && (p.resetOd ?? null) === (widok.resetOd ?? null)
    && p.tydzien === biezacy.tydzien && p.dzien === d.dzien;
  if (pasuje(prowadzenie)) return prowadzenie;
  try {
    const zapisane = JSON.parse(localStorage.getItem(KLUCZ_PROWADZENIA) || "null");
    return pasuje(zapisane) ? zapisane : null;
  } catch { return null; }   // uszkodzony zapis — zaczynamy od zera
}

export function wczytajProwadzenie(d) {
  prowadzenie = prowadzenieTegoDnia(d) ?? {
    planId: widok.planId,
    resetOd: widok.resetOd ?? null,
    tydzien: biezacy.tydzien,
    dzien: d.dzien,
    krok: 0,          // seria na ekranie — nie postęp; postęp to `zrobione`
    zrobione: [],     // klucze serii zatwierdzonych przyciskiem
    doKiedy: null,    // znacznik czasu końca przerwy, nie liczba sekund — patrz odliczanie
    przerwa: 0,
  };
  // Zapis sprzed 23.09 znał tylko numer kroku: wszystko przed nim było zrobione.
  if (!Array.isArray(prowadzenie.zrobione)) {
    prowadzenie.zrobione = krokiDnia(d).slice(0, prowadzenie.krok).map((k) => k.klucz);
  }
}

/**
 * Pierwsza niezrobiona seria po `od`, a gdy za nią nic nie zostało — pierwsza
 * niezrobiona od początku dnia. Klient, który przeskoczył ćwiczenie, bo
 * maszyna była zajęta, wraca do niego na końcu, zamiast je zgubić.
 * `kroki.length`, gdy zrobione jest wszystko.
 */
export function nastepnaNiezrobiona(kroki, zrobione, od) {
  const po = kroki.findIndex((k, i) => i > od && !zrobione.has(k.klucz));
  const cel = po >= 0 ? po : kroki.findIndex((k) => !zrobione.has(k.klucz));
  return cel >= 0 ? najwczesniejszaSeria(kroki, zrobione, cel) : kroki.length;
}

/**
 * Serie jednego ćwiczenia zawsze po kolei (06.11.2026). Trener: „na karcie
 * B1 i B3 jest 1/3, a po wejściu w panel w jednym seria 1 z 3, w drugim
 * 2 z 3 — pojawia się przy przeskakiwaniu po ćwiczeniach w różnej
 * kolejności”. Po skoku do B3 „dalej” szło w kolejności superserii od
 * miejsca skoku, czyli do B1 seria 2 — choć seria 1 B1 była niezrobiona.
 * Teraz, gdy to ćwiczenie ma wcześniejszą niezrobioną serię, idziemy do niej:
 * „1/3” na kafelku i „seria 2 z 3” w panelu znaczą wtedy zawsze to samo.
 */
function najwczesniejszaSeria(kroki, zrobione, i) {
  const k = kroki[i];
  if (k?.typ !== "seria") return i;
  const wczesniej = kroki.findIndex((x) => x.typ === "seria" && x.positionId === k.positionId && !zrobione.has(x.klucz));
  return wczesniej >= 0 && wczesniej < i ? wczesniej : i;
}

/**
 * Przejście do ćwiczenia: do pierwszej jego niezrobionej serii, a gdy
 * wszystkie są zrobione — do pierwszej, żeby dało się ją obejrzeć i poprawić.
 * Trwająca przerwa przepada: klient sam zdecydował, że idzie gdzie indziej.
 */
export function przejdzDoCwiczenia(kroki, pasuje) {
  const zrobione = new Set(prowadzenie.zrobione);
  const niezrobiona = kroki.findIndex((k) => pasuje(k) && !zrobione.has(k.klucz));
  const pierwsza = kroki.findIndex(pasuje);
  if (pierwsza < 0) return;
  prowadzenie.krok = niezrobiona >= 0 ? niezrobiona : pierwsza;
  prowadzenie.doKiedy = null;
  prowadzenie.przerwa = 0;
  zapiszProwadzenie();
}

/**
 * Gdzie klient jest w prowadzonym treningu tego dnia — dla listy dnia.
 * `null`, gdy prowadzenia w tym dniu jeszcze nie było.
 */
export function stanProwadzenia(d) {
  const p = prowadzenieTegoDnia(d);
  if (!p) return null;
  const kroki = krokiDnia(d);
  const zrobione = new Set(Array.isArray(p.zrobione)
    ? p.zrobione : kroki.slice(0, p.krok).map((k) => k.klucz));
  if (zrobione.size === 0) return null;
  return { kroki, zrobione, tu: p.krok < kroki.length ? kroki[p.krok] : null };
}

export function zapiszProwadzenie() {
  try { localStorage.setItem(KLUCZ_PROWADZENIA, JSON.stringify(prowadzenie)); }
  catch { /* pełna pamięć — trening i tak się odbędzie */ }
}
