/**
 * Przyciski przy ćwiczeniu w planie: bój główny (G), pauza, siłowy, TOP SET,
 * RPE „↗” i powtórzenia „±” — kiedy wolno ich użyć i co zmieniają.
 * Ciężary liczy z tego silnik. Wydzielone z `app.js` (25.12.2026).
 */
import { api } from "./wspolne.js";
import { obraz, ustawObraz } from "./stan.js";
import { rysujDni, rysujPlan } from "./nawigacja.js";
import { opiszZmianeSerwera } from "./cofanie.js";
import { cwiczenie } from "./katalog-cwiczen.js";
import { liczbaTygodni, tygodnieRobocze, wyliczonyTydzienNr } from "./tygodnie-planu.js";
import { poZapisieTrenera, zapiszPozniej } from "./zapis-planu.js";

/**
 * Bój główny: pozycja A i ćwiczenie złożone (coeff 1,0). Ta sama reguła,
 * co w silniku — tylko po to, żeby nie pokazywać przycisków, które przy boju
 * i tak nic nie robią.
 */
export function bojGlowny(slot) {
  return slot.bojGlowny ?? bojGlownyZReguly(slot);
}
// Ta sama reguła co w silniku (`BOJE`, 16.10.2026): przysiady, martwe ciągi
// i bench — na każdej pozycji; serwer oznacza je na liście ćwiczeń.
function bojGlownyZReguly(slot) {
  return Boolean(cwiczenie(slot.cwiczenieId)?.boj);
}

/**
 * Pauzowane wyciskanie i przysiad — własna progresja z periodyzacji trenera
 * (02.10.2026), na każdej pozycji. Ta sama reguła co w silniku (`pauzaSlotu`):
 * nie, gdy trener ustawił „G”, i nie w hipertrofii bez „S”.
 */
export const pauzowane = (slot) => Boolean(cwiczenie(slot.cwiczenieId)?.pauza);
export function liczonyPauza(slot) {
  if (!pauzowane(slot) || slot.bojGlowny !== undefined) return false;
  return !planHipertroficzny() || Boolean(slot.bojSilowy);
}

/**
 * Dwubój — rwanie i zarzut (16.10.2026): progresja w % 1RM na każdej pozycji,
 * także w hipertrofii (tam tabela objętościowa). Ta sama reguła co w silniku
 * (`dwubojSlotu`): nie, gdy trener ustawił „G”.
 */
export const dwubojowe = (slot) => Boolean(cwiczenie(slot.cwiczenieId)?.dwuboj);
export const liczonyDwuboj = (slot) => dwubojowe(slot) && slot.bojGlowny === undefined;

/**
 * RPE 7,5 → 10 (17.10.2026). Trener: „przycisk, który będzie wpisywał
 * w danym ćwiczeniu samo RPE od 1 tygodnia — 7,5, przeskok o 0,5, tak żeby
 * w 6 tygodniu było RPE 10 — i to, że wtedy ciężar liczy się na podstawie RPE”.
 *
 * Wpisuje liczby, a nie ukrytą regułę: trener widzi je w tabeli i może
 * poprawić każdą. Powtórzenia stają się stałe — z T1 (wpisane albo z planu)
 * do tygodni, w których trener nic nie wpisał — bo przy rosnących
 * powtórzeniach rosnące RPE nie podniosłoby ciężaru. Akcesorium dostaje „R”
 * (ciężar z RPE co tydzień, nie trzymany z bloku); bój i pauzowane liczą
 * z RPE i tak.
 *
 * Wyłączenie (19.10.2026, trener: „przy kliknięciu i odkliknięciu powtórzenia
 * zostają zmienione na sztywno tą samą wartością i nie wracają do stanu
 * wyjściowego”) przywraca stan sprzed „↗”, zapamiętany przy włączeniu
 * (`przedRpeRosnacym`): RPE trenera, tryb ciężaru, a powtórzenia wpisane przez
 * przycisk znikają — chyba że trener je potem zmienił.
 */
/**
 * RPE „↗” na tygodnie tego planu (22.11.2026, plany 4–12 tygodni): od 7,5
 * w T1 do 10 w ostatnim, równo, zaokrąglone do 0,5. Przy sześciu — 7,5 → 10 co 0,5.
 */
const rpeRosnace = (plan) => {
  const n = liczbaTygodni(plan);
  return tygodnieRobocze(plan).map((t, i) => [t, Math.round((7.5 + 2.5 * i / (n - 1)) * 2) / 2]);
};
export function rpeRosnaceMozliwe(slot) {
  const c = cwiczenie(slot.cwiczenieId);
  return !!c && ["kg", "dodatkowy ciężar"].includes(c.progresja) && !liczonyDwuboj(slot);
}
export const maRpeRosnace = (slot) => rpeRosnace(obraz.zapisany.plan).every(([t, rpe]) => slot.tygodnie?.[t]?.rpe === rpe);
export function przelaczRpeRosnace(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  slot.tygodnie ??= {};
  if (maRpeRosnace(slot)) {
    const przed = slot.przedRpeRosnacym;
    for (const t of tygodnieRobocze(obraz.zapisany.plan)) {
      const p = slot.tygodnie[t];
      if (!p) continue;
      const rpe = przed?.rpe?.[t];
      if (rpe == null) delete p.rpe;
      else p.rpe = rpe;
      const wpisane = przed?.powtorzenia?.[t];
      if (wpisane !== undefined && p.powtorzenia === wpisane) delete p.powtorzenia;
    }
    if (przed?.trybCiezaru) slot.trybCiezaru = przed.trybCiezaru;
    else delete slot.trybCiezaru;
    delete slot.przedRpeRosnacym;
    zapiszPozniej(`${lp} · bez RPE 7,5 → 10`);
  } else {
    const t1 = wyliczonyTydzienNr(1)?.sloty.find((s) => s.positionId === slot.positionId);
    const powtorzenia = slot.tygodnie[1]?.powtorzenia ?? t1?.powtorzenia;
    const przed = { rpe: {}, powtorzenia: {}, trybCiezaru: slot.trybCiezaru ?? null };
    for (const [t, rpe] of rpeRosnace(obraz.zapisany.plan)) {
      const p = (slot.tygodnie[t] ??= {});
      przed.rpe[t] = p.rpe ?? null;
      p.rpe = rpe;
      if (powtorzenia && p.powtorzenia === undefined) {
        p.powtorzenia = powtorzenia;
        przed.powtorzenia[t] = powtorzenia;
      }
    }
    slot.przedRpeRosnacym = przed;
    if (!bojGlowny(slot) && !liczonyPauza(slot)) slot.trybCiezaru = "licz z RPE";
    zapiszPozniej(`${lp} · RPE 7,5 → 10`);
  }
  rysujDni();
}

/**
 * „±” — powtórzenia całej progresji od T1 (19.10.2026). Trener: „opcja zmiany
 * ilości powtórzeń, w której — w zależności od tego, w jaki sposób progresuje
 * dane ćwiczenie — powtórzenia dopasowują mi się do liczby powtórzeń
 * z 1 tygodnia: ćwiczenie idzie T1–T3 8–10 i T4–T6 8–10, wpiszę w T1 10 —
 * idzie 10–12 i 10–12; idzie T1–T6 10–15, wpiszę 12 — idzie 12–17. Wyjątkiem
 * są ćwiczenia główne z własną periodyzacją”.
 *
 * Okienko podsuwa to, co stoi w T1 — także liczbę, którą trener właśnie wpisał
 * w pole (wtedy wystarczy OK). Liczy serwer (`powtorzeniaOdT1` w silniku):
 * przesunięcie względem progresji z planu, wpisane powtórzenia ustępują.
 * Pierwsza wersja liczyła różnicę od bieżącego T1 — po wpisaniu 6 w pole
 * i „±” z 6 wychodziło zero: „w T2 nadal jest 9 po zmianie, a nie 7”.
 * Puste pole wraca do progresji z planu. Najpierw czeka na zapis tego, co
 * trener właśnie wpisał w tabeli.
 */
export function przesuniecieMozliwe(slot) {
  return !!cwiczenie(slot.cwiczenieId) && !bojGlowny(slot) && !liczonyPauza(slot) && !liczonyDwuboj(slot);
}
export const zeZnakiemPowt = (n) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
export function przesunPowtorzenia(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  const teraz = tygodnieRobocze(obraz.zapisany.plan).map((t) => slot.tygodnie?.[t]?.powtorzenia
    ?? wyliczonyTydzienNr(t)?.sloty.find((s) => s.positionId === slot.positionId)?.powtorzenia);
  if (teraz.some((x) => typeof x !== "number")) return;
  // Na czas (27.10.2026) — te same liczby to sekundy utrzymania.
  const czas = cwiczenie(slot.cwiczenieId)?.progresja === "czas";
  const odpowiedz = prompt(czas
    ? `${lp}: czas T1–T${teraz.length} teraz ${teraz.join(" · ")} s.\n`
      + "Ile sekund w T1? Pozostałe tygodnie ułożą się od tej liczby według progresji ćwiczenia.\n"
      + "Puste pole — powrót do progresji z planu."
    : `${lp}: powtórzenia T1–T${teraz.length} teraz ${teraz.join(" · ")}.\n`
      + "Ile powtórzeń w T1? Pozostałe tygodnie ułożą się od tej liczby według progresji ćwiczenia.\n"
      + "Puste pole — powrót do progresji z planu.",
  String(teraz[0]));
  if (odpowiedz === null) return;
  const t1 = odpowiedz.trim() === "" ? null : Number(odpowiedz.trim().replace(",", "."));
  if (t1 !== null && !Number.isInteger(t1)) {
    alert("Wpisz liczbę całkowitą.");
    return;
  }
  poZapisieTrenera(async () => {
    try {
      opiszZmianeSerwera(t1 === null ? `${lp} · powtórzenia z planu` : `${lp} · powtórzenia od T1 = ${t1}`);
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/tygodnie`, {
        method: "POST",
        body: { tryb: "powtorzenia-od-t1", positionId: slot.positionId, t1 },
      }));
      rysujPlan();
    } catch (err) {
      alert(err.message);
    }
  });
}

/**
 * „G” przy pauzowanym: zwykły bój ↔ progresja pauzowana. Bez trzeciego stanu
 * („akcesorium”) — trener wybrał, że pauzowane liczy się swoją progresją
 * zawsze, a „G” ma tylko robić z niego zwykły bój.
 */
export function przelaczBojPauzy(slot) {
  if (slot.bojGlowny === true) delete slot.bojGlowny;
  else slot.bojGlowny = true;
  // Ten sam przełącznik przy dwuboju — procent też należy do jego progresji.
  for (const p of Object.values(slot.tygodnie ?? {})) {
    delete p.serie; delete p.powtorzenia; delete p.rpe; delete p.procent;
  }
  zapiszPozniej();
  rysujDni();
}

/**
 * „G" — bój główny z decyzji trenera, w obie strony (26.09.2026: front squat
 * na B1 u Marka X miał liczyć się jak bój). Zmiana roli czyści serie,
 * powtórzenia i RPE tego ćwiczenia, żeby weszła progresja właściwa nowej
 * roli — stare liczby akcesorium zasłoniłyby progresję boju. Oceny klienta
 * i ciężary wpisane ręcznie zostają.
 */
export function przelaczBojGlowny(slot) {
  const nowy = !bojGlowny(slot);
  if (nowy === bojGlownyZReguly(slot)) delete slot.bojGlowny;
  else slot.bojGlowny = nowy;
  // Akcesorium nie bywa bojem siłowym — znacznik odchodzi razem z rolą.
  if (!nowy) delete slot.bojSilowy;
  for (const p of Object.values(slot.tygodnie ?? {})) {
    delete p.serie; delete p.powtorzenia; delete p.rpe;
  }
  zapiszPozniej();
  rysujDni();
}

/** Plan w części hipertroficznej (cz. 1 albo cz. 2). */
export function planHipertroficzny() {
  return ["hipertrofia", "hipertrofia 2"].includes(obraz.zapisany.plan.czescPlanu);
}

/**
 * „S" — bój siłowy w planie hipertroficznym (trener, 27.09.2026: „żeby móc
 * zrobić standardowo ćwiczenie główne razem z TOP SETEM w hipertrofii").
 * Bój liczy się wtedy jak w części siłowej — cz. 1 jak objętość, cz. 2 jak
 * intensywność — a akcesoria zostają hipertroficzne. Włączenie stawia przy
 * nim TOP SET dnia, wyłączenie go zdejmuje; liczby boju czyszczą się jak
 * przy „G", żeby weszła właściwa progresja.
 */
export function przelaczBojSilowy(slot) {
  const nowy = !slot.bojSilowy;
  if (nowy) slot.bojSilowy = true;
  else delete slot.bojSilowy;
  for (const p of Object.values(slot.tygodnie ?? {})) {
    delete p.serie; delete p.powtorzenia; delete p.rpe;
  }
  if (nowy !== jestTopSetem(slot)) przelaczTopSet(slot);
  else { zapiszPozniej(); rysujDni(); }
}

/**
 * Wpis TOP SETU przy tym ćwiczeniu — najpierw włączony. Od 27.09.2026 każde
 * ćwiczenie ma własny wpis; stare plany i import arkusza mają po jednym na
 * dzień, z `slotPositionId` wskazującym ćwiczenie.
 */
function topSetSlotu(slot) {
  const przy = (obraz.zapisany.plan.topSety ?? []).filter((t) => t.slotPositionId === slot.positionId);
  return przy.find((t) => t.wlaczony) ?? przy[0];
}

/** Czy TOP SET stoi właśnie przy tym ćwiczeniu. */
export function jestTopSetem(slot) {
  return !!topSetSlotu(slot)?.wlaczony;
}

/**
 * Czy przy tym ćwiczeniu TOP SET jest zwyczajowy — wiedza trenera z BAZY,
 * przysłana razem z katalogiem. Służy podpowiedzi w dymku i niczemu więcej:
 * dodać TOP SET można wszędzie.
 */
export function zwyczajowyTopSet(slot) {
  return !!cwiczenie(slot.cwiczenieId)?.zwyczajowyTopSet;
}

/**
 * Dodaje TOP SET przy tym ćwiczeniu albo go zdejmuje. Inne TOP SETY dnia
 * zostają — do 27.09.2026 w dniu był jeden i kliknięcie przenosiło go tutaj,
 * ale trener chce w Rozbudowanym TOP SET przed A1 i przed B1.
 */
export function przelaczTopSet(slot) {
  const plan = obraz.zapisany.plan;
  if (!Array.isArray(plan.topSety)) plan.topSety = [];
  const top = topSetSlotu(slot);
  if (top) top.wlaczony = !top.wlaczony;
  else plan.topSety.push({ dzien: slot.dzien, wlaczony: true, slotPositionId: slot.positionId });
  zapiszPozniej();
  rysujDni();
}
