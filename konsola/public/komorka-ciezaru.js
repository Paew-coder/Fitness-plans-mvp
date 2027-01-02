/**
 * Ciężar w wierszu planu: pole do wpisania, znaczki ocen i to, co klient
 * naprawdę zrobił. Wydzielone z `app.js` (25.12.2026).
 */
import { el, liczba } from "./wspolne.js";
import { obraz, tydzien } from "./stan.js";
import { cwiczenie } from "./katalog-cwiczen.js";
import { opisSerii } from "./opis-cwiczenia.js";
import { tNr } from "./tygodnie-planu.js";
import { zapiszPozniej } from "./zapis-planu.js";
import { powodWidelek } from "./widelki.js";

/**
 * Co klient zrobił przy tym ćwiczeniu w oglądanym tygodniu — wszystkie serie,
 * pod ciężarem z planu.
 *
 * Do 23.09 trener nie widział tego w tabeli wcale, a baza trzymała tylko
 * najcięższą serię. Przy planie na 80 kg „90 · 85 · 80" mówi coś innego niż
 * samo „90": klient przestrzelił i opadł z sił. Wpisy sprzed tej zmiany znają
 * tylko najcięższą parę i tak się pokazują — jako jedna seria.
 */
export function zrobioneWTygodniu(slot) {
  const w = (obraz.zapisany.wykonania ?? []).find((x) => x.positionId === slot.positionId
    && x.tydzien === tydzien && (!x.cwiczenieId || x.cwiczenieId === slot.cwiczenieId));
  if (!w) return null;
  const serie = w.serie ?? (w.ciezarWykonany || w.powtorzeniaWykonane
    ? [{ ciezar: w.ciezarWykonany ?? null, powtorzenia: w.powtorzeniaWykonane ?? null }]
    : []);
  // Ćwiczenie na czas — sekundy (27.10.2026).
  const opis = opisSerii(serie, cwiczenie(slot.cwiczenieId)?.progresja === "czas" ? "s" : "powt.");
  if (!opis) return null;
  const e = el("div", "zrobione", `zrobione: ${opis}`);
  e.title = "Serie wpisane przez klienta w tym tygodniu. Do propozycji 1RM idzie najcięższa.";
  return e;
}

/**
 * Ciężar w tabeli planu — pole, nie napis.
 *
 * Silnik od początku umie przyjąć ciężar wpisany ręcznie (`ciezarOverride`):
 * progresja go zachowuje, kopia na nowy cykl czyści, testy tego pilnują.
 * Brakowało jedynego, co widzi trener — miejsca, w którym da się go wpisać.
 * W arkuszu było to zwykłe wpisanie liczby do komórki z formułą.
 *
 * Zasada jest ta sama co przy powtórzeniach, więc nie trzeba jej tłumaczyć:
 * **puste pole znaczy „licz automatem"**, a podpowiedź pokazuje, co z tego
 * wychodzi. Wpisana liczba wygrywa i jest podpisana kropką — bo ciężar, który
 * nie reaguje na 1RM ani na oceny klienta, musi się różnić od reszty.
 *
 * Przy ćwiczeniach bez ciężaru (masa ciała, czas, dystans) zostaje sam napis:
 * kilogramy nie mają się tam do czego odnieść.
 */
export function komorkaCiezaru(parametry, wyliczony) {
  const ciezar = wyliczony?.ciezar;
  const progresja = wyliczony?.cwiczenie?.progresja;
  /*
   * „Ręczne ustawienie" to jedyna progresja bez ciężaru, przy której ciężar
   * jednak jest — tylko nie bierze się z 1RM, bo tak stoi w BAZIE.
   *
   * Dotąd wpadała do tego samego worka, co masa ciała i czas: komórka
   * pokazywała napis i nie dawała pola. Czyli aplikacja pisała „ustaw
   * ręcznie" i nie dawała gdzie. Zgłoszone z używania przy „SLDL balance":
   * trener wpisał serię maksymalną, zobaczył napis zamiast kilogramów
   * i nie miał jak tego poprawić.
   */
  // Guma (17.10.2026) — opór dobiera klient, pola na kilogramy nie ma.
  const recznie = progresja === "ręczne ustawienie" && ciezar !== "guma";
  const bezCiezaru = typeof ciezar === "string" && !ciezar.startsWith("—") && !recznie;
  const komorka = el("td", typeof ciezar === "number" ? "ciezar" : "ciezar brak");

  if (bezCiezaru) {
    const napis = el("span", "", String(ciezar));
    napis.title = ciezar === "guma"
      ? "Ćwiczenie z gumą — opór dobiera klient, kilogramów tu nie ma."
      : "To ćwiczenie nie chodzi na kilogramy — seria maksymalna nic tu nie policzy.";
    komorka.append(napis);
    return komorka;
  }

  const input = el("input");
  input.type = "number"; input.step = "0.5"; input.min = "0";
  input.className = "pole-ciezaru";
  input.value = parametry.ciezarOverride ?? "";
  // Komunikat („— brak 1RM") stał jako podpowiedź w polu na trzy cyfry
  // i ucinał się do „— bra". Teraz stoi pod polem, w całości.
  const komunikat = typeof ciezar === "string" && ciezar.startsWith("—") ? ciezar.slice(2) : null;
  input.placeholder = recznie
    ? (typeof ciezar === "number" ? liczba(ciezar) : "ręcznie")
    : (typeof ciezar === "number" ? liczba(ciezar) : komunikat ? "kg" : String(ciezar ?? "—"));
  input.title = parametry.ciezarOverride !== undefined
    ? "Ciężar wpisany ręcznie. Wyczyść pole, żeby wrócić do liczonego."
    : (recznie
      ? "To ćwiczenie nie liczy ciężaru z 1RM — wpisz kilogramy tutaj. "
        + "Seria maksymalna nic przy nim nie zmieni."
      : wyliczony?.widelki ? "Puste = liczony z wyniku klienta (widełki). Wpisz, żeby ustalić ten tydzień — dalej liczy się to, co klient zrobi."
      : "Puste = liczony z 1RM, RPE i ocen klienta. Wpisz, żeby ustalić na sztywno.");
  input.onchange = () => {
    if (input.value === "") delete parametry.ciezarOverride;
    else parametry.ciezarOverride = Number(input.value);
    zapiszPozniej();
  };
  komorka.append(input);
  if (komunikat && parametry.ciezarOverride === undefined) {
    komorka.append(el("div", "komunikat-ciezaru", komunikat));
  }
  // Ręczny ciężar bez wpisu w tym tygodniu: skąd się wziął (26.09.2026).
  const zrodlo = wyliczony?.ciezarZrodlo;
  if (zrodlo && parametry.ciezarOverride === undefined) {
    const kto = zrodlo.kto === "klient" ? "wybór klienta" : "Twój wpis";
    komorka.append(el("div", "komunikat-ciezaru zrodlo-ciezaru",
      zrodlo.tydzien === tydzien ? kto : `z ${tNr(zrodlo.tydzien)} · ${kto}`));
  }

  if (parametry.ciezarOverride !== undefined) {
    komorka.classList.add("reczny");
    komorka.append(el("span", "znacznik-reczny", "●"));
  }
  const powod = powodWidelek(wyliczony);
  if (powod) {
    const p = el("div", "powod-widelek", powod.tekst);
    p.title = powod.tytul;
    komorka.append(p);
  }
  // Podniesione o skok, bo zaokrąglenie zjadało wzrost (18.10.2026).
  if (wyliczony?.widocznyPostep && parametry.ciezarOverride === undefined) {
    const z = el("span", "znacznik-jedn znacznik-postep", "↑");
    z.title = "Podniesione o jeden skok: mniej powtórzeń i wyższe RPE niż tydzień wcześniej, "
      + "a po zaokrągleniu wychodził ten sam ciężar — bez tego tydzień wyglądałby jak cofnięcie.";
    komorka.append(z);
  }
  if (wyliczony?.cwiczenie?.jednostronne && typeof wyliczony?.ciezar === "number") {
    komorka.append(el("span", "znacznik-jedn", "↔"));
  }
  komorka.append(...znacznikOcen(wyliczony));
  return komorka;
}

/**
 * Ile oceny klienta przesuwają ciężar w tym tygodniu.
 *
 * Bez tego ocena potrafi wyglądać na zignorowaną. Zgłoszone z użycia: klient
 * ocenił Barbell SLDL jako „za trudne", a ciężar w T2 został ten sam. I słusznie
 * — korekta to 5%, a ciężar zaokrągla się do skoku z BAZY, który przy sztandze
 * wynosi 2,5 kg. Poniżej 25 kg pięć procent nie sięga połowy skoku, więc liczba
 * nie ma jak drgnąć. To jest zachowanie arkusza (MROUND), nie awaria — ale
 * dopóki nigdzie nie stało, że korekta w ogóle zadziałała, wyglądało na jedno
 * i drugie tak samo.
 */
function znacznikOcen(wyliczony) {
  const mnoznik = wyliczony?.mnoznik;
  if (typeof mnoznik !== "number" || mnoznik === 1) return [];

  const procent = Math.round((mnoznik - 1) * 100);
  if (procent === 0) return [];
  const skok = Math.max(wyliczony?.cwiczenie?.skokKg ?? 0, 0.5);

  const znacznik = el("span",
    `znacznik-ocena ${procent > 0 ? "wyzej" : "nizej"}`,
    `${procent > 0 ? "+" : "−"}${Math.abs(procent)}%`);
  znacznik.title =
    `Oceny klienta z wcześniejszych tygodni przesuwają ciężar o ${procent > 0 ? "+" : "−"}`
    + `${Math.abs(procent)}%. Wynik zaokrągla się do skoku ${liczba(skok)} kg z BAZY, `
    + `więc przy małych ciężarach liczba może zostać ta sama.`;
  return [znacznik];
}
