/**
 * Ekran „Twój postęp”: historia przez wszystkie cykle, frekwencja, waga
 * i ciężary na ćwiczeniach. Przycisk do niego jest na razie schowany —
 * patrz `POSTEP_WIDOCZNY` w `oddech-bieg.js`.
 */

import { wyslij } from "./akcje.js";
import { $, czytaj, dopisekTygodnia, el, liczba, zeZnakiem } from "./pomocnicze.js";
import { TOKEN, widok } from "./stan.js";

export const KLUCZ_HISTORII = `historia-${TOKEN}`;
let historia = null;           // wszystkie cykle — dociągana przy otwarciu postępu

/**
 * Postęp klienta. Wszystko liczy się z tego, co sam wpisał przy ćwiczeniach —
 * nie ma tu osobnego formularza do wypełniania poza wagą.
 */
/**
 * Historia przez wszystkie cykle.
 *
 * Pobierana osobno i tylko przy otwarciu ekranu postępu: widok treningu wraca
 * z serwera przy każdym dotknięciu oceny, a historii nie ma po co przeliczać
 * dwadzieścia razy w trakcie jednego treningu. Zapisujemy ją lokalnie, więc
 * przy następnym wejściu widać ją od razu, także bez zasięgu.
 */
export async function wczytajHistorie() {
  const zapamietana = czytaj(KLUCZ_HISTORII);
  if (zapamietana && !historia) {
    try { historia = JSON.parse(zapamietana); } catch { /* uszkodzone — pobierzemy */ }
  }
  try {
    const odp = await fetch(`/api/klient/${TOKEN}/historia`);
    if (odp.ok) {
      historia = await odp.json();
      try { localStorage.setItem(KLUCZ_HISTORII, JSON.stringify(historia)); } catch { /* pełna pamięć */ }
    }
  } catch { /* brak sieci — zostaje zapamiętana */ }
}

/** `100 → 112,5 → 125` */
function ciagLiczb(wartosci) {
  return wartosci.map((w) => liczba(w)).join(" → ");
}

function rysujHistorie(kontener) {
  if (!historia || historia.razem.cykli < 2) return;

  const blok = el("div", "cwiczenie");
  blok.append(el("div", "modul-tytul", "Przez wszystkie cykle"));

  const miesiace = historia.razem.dniWspolpracy === null
    ? null : Math.round(historia.razem.dniWspolpracy / 30);
  const czesci = [`${historia.razem.cykli} cykle`];
  if (miesiace) czesci.push(`${miesiace} ${miesiace === 1 ? "miesiąc" : "miesięcy"}`);
  if (historia.razem.zaplanowanych > 0) {
    czesci.push(`${historia.razem.ukonczonych} z ${historia.razem.zaplanowanych} treningów`);
  }
  blok.append(el("div", "modul-poziom", czesci.join(" · ")));

  if (historia.cwiczenia.length === 0) {
    blok.append(el("p", "brama",
      "Gdy to samo ćwiczenie wróci w kolejnym cyklu, zobaczysz tu, jak zmienił się ciężar."));
  }
  for (const c of historia.cwiczenia) {
    const w = el("div", "modul-blok");
    w.append(el("span", "nazwa", c.nazwa));
    const zmiana = c.zmianaProc === null ? ""
      : `  (${c.zmianaProc > 0 ? "+" : ""}${String(c.zmianaProc).replace(".", ",")}%)`;
    w.append(el("span", "tresc", `${ciagLiczb(c.punkty.map((p) => p.oneRM))} kg${zmiana}`));
    blok.append(w);
  }
  blok.append(el("p", "brama", "Szacowany ciężar maksymalny na wejściu w każdy cykl."));
  kontener.append(blok);
}

export function rysujPostep() {
  const p = widok.postep;
  const kontener = $("#postep");
  kontener.replaceChildren();
  if (!p) return;

  rysujHistorie(kontener);

  // frekwencja
  const f = el("div", "cwiczenie");
  f.append(el("div", "modul-tytul", "Frekwencja"));
  f.append(el("div", "modul-poziom",
    `${p.frekwencja.ukonczonych} z ${p.frekwencja.zaplanowanych} treningów`));
  for (const t of p.frekwencja.tygodnie) {
    const w = el("div", "modul-blok");
    w.append(el("span", "nazwa", `Tydzień ${t.numer ?? t.tydzien}${dopisekTygodnia(t.rodzaj)}`));
    const kropki = el("span", "tresc kropki");
    for (let i = 0; i < t.zDnia; i++) {
      kropki.append(el("span", `kropka ${i < t.ukonczonych ? "zrobiona" : ""}`, "●"));
    }
    w.append(kropki);
    f.append(w);
  }
  kontener.append(f);

  // waga
  //
  // Zgłoszone z testów: wpisanej wagi nie dało się zatwierdzić. Zapis szedł
  // dopiero po stuknięciu obok pola — nic o tym nie mówiło — a po nim pole
  // się czyściło, u góry dalej stało „—" i wyglądało to, jakby wpis zniknął.
  // Teraz jest przycisk (i Enter), a zapisana waga pokazuje się od razu.
  const waga = el("div", "cwiczenie");
  waga.append(el("div", "modul-tytul", "Waga ciała"));
  const ostatnia = p.waga.punkty.at(-1);
  const poziom = el("div", "modul-poziom", ostatnia
    ? `${liczba(ostatnia.kg)} kg${p.waga.zmianaKg ? `  (${zeZnakiem(p.waga.zmianaKg)} kg)` : ""}`
    : "—");
  waga.append(poziom);
  const formularz = el("form", "pole-wagi");
  const wKg = el("input");
  wKg.type = "number";
  wKg.inputMode = "decimal";
  wKg.min = "0";
  wKg.step = "0.1";
  wKg.placeholder = "np. 78,5";
  wKg.setAttribute("aria-label", "Dzisiejsza waga w kg");
  const zapiszWage = el("button", "glowny", "Zapisz");
  zapiszWage.type = "submit";
  formularz.append(wKg, el("span", "razy", "kg"), zapiszWage);
  const potwierdzenie = el("p", "potwierdzenie-wagi ukryty");
  formularz.onsubmit = (e) => {
    e.preventDefault();
    const kg = Number(String(wKg.value).replace(",", ".")) || 0;
    // Te same granice co na serwerze — lepiej powiedzieć przy polu, niż
    // żeby zapis odbił się od serwera bez słowa wyjaśnienia.
    if (kg < 20 || kg > 400) {
      potwierdzenie.textContent = "Wpisz wagę w kilogramach, np. 78,5.";
      potwierdzenie.classList.remove("ukryty");
      potwierdzenie.classList.add("blad");
      wKg.focus();
      return;
    }
    wyslij("/waga", { kg }, () => {
      // Dzień lokalny telefonu, nie UTC. Ważenie o wpół do pierwszej w nocy
      // lądowało pod wczorajszą datą, bo w UTC to jeszcze wczoraj — a serwer
      // zapisywał je pod dzisiejszą. Na ekranie pojawiały się dwa wpisy.
      const dzisiaj = new Date().toLocaleDateString("sv-SE");
      p.waga.punkty = [...p.waga.punkty.filter((x) => x.data !== dzisiaj), { data: dzisiaj, kg }];
    }, { odswiez: false });
    wKg.value = "";
    wKg.blur();
    poziom.textContent = `${liczba(kg)} kg`;
    potwierdzenie.textContent = `✓ Zapisano: ${liczba(kg)} kg · dziś`;
    potwierdzenie.classList.remove("ukryty", "blad");
  };
  waga.append(formularz, potwierdzenie);
  waga.append(el("p", "brama",
    "Wpisz swoją dzisiejszą wagę — najlepiej zmierzoną rano, po przebudzeniu."));
  if (p.waga.punkty.length > 1) {
    waga.append(el("p", "brama", p.waga.punkty
      .slice(-6)
      .map((x) => `${x.data.slice(5)} ${liczba(x.kg)}`)
      .join("  ·  ")));
  }
  kontener.append(waga);

  // ćwiczenia
  //
  // To zdanie stało wcześniej luzem pod kartą wagi — i czytało się jak jej
  // podpis. „Waga" znaczy wtedy dwie różne rzeczy w odległości dwóch linijek:
  // wagę ciała w polu wyżej i ciężar na sztandze w zdaniu niżej. Pierwsze
  // pytanie trenera po otwarciu tego ekranu brzmiało dokładnie „o co tu chodzi
  // z tą wagą". Zdanie dostaje więc własną kartę z własnym tytułem.
  if (p.cwiczenia.length === 0) {
    const pusta = el("div", "cwiczenie");
    pusta.append(el("div", "modul-tytul", "Ciężary na ćwiczeniach"));
    pusta.append(el("p", "brama",
      "Wpisuj przy ćwiczeniach, ile faktycznie podniosłeś — tutaj zobaczysz, jak to rośnie."));
    kontener.append(pusta);
    return;
  }
  for (const c of p.cwiczenia) {
    const karta = el("div", "cwiczenie");
    karta.append(el("div", "modul-tytul", c.nazwa));
    // Nagłówek z siły (szacowane 1RM), nie z kilogramów na sztandze — te
    // zmienia sam plan. Przy jednym tygodniu nie ma z czym porównać, więc
    // zamiast „bez zmiany" mówimy wprost, że to pierwszy pomiar.
    //
    // Liczą się tylko tygodnie z wpisanym ciężarem i powtórzeniami. Zgłoszone
    // z testów: „Pierwszy pomiar" przy ćwiczeniu robionym już wcześniej —
    // wtedy tylko ocenionym, bez serii. Stąd zdanie, co się tu liczy.
    //
    // Ciężar ustawiany ręcznie (bez1RM) porównuje same kilogramy.
    const jedenTydzien = (c.tygodni ?? 1) < 2;
    const [od, do_] = c.bez1RM
      ? [c.ciezarPierwszy, c.ciezarOstatni] : [c.oneRMPierwszy, c.oneRMOstatni];
    const co = c.bez1RM ? "Ciężar" : "1RM ≈";
    karta.append(el("div", "modul-poziom", jedenTydzien
      ? "Na razie wpisy z jednego tygodnia — zmianę zobaczysz po kolejnym"
      : od === do_
        ? `${co} ${liczba(do_)} kg — bez zmiany`
        : `${co} ${liczba(od)} → ${liczba(do_)} kg`
          + (!c.bez1RM && c.zmiana1RMProc != null ? `  (${zeZnakiem(c.zmiana1RMProc)}%)` : "")));
    if (jedenTydzien) {
      karta.append(el("p", "drobne",
        "Liczą się tygodnie z wpisanym ciężarem i powtórzeniami — sama ocena ich nie ma."));
    }
    for (const punkt of c.punkty) {
      const w = el("div", "modul-blok");
      w.append(el("span", "nazwa",
        `Tydzień ${punkt.numer ?? punkt.tydzien}${dopisekTygodnia(punkt.rodzaj)}`));
      w.append(el("span", "tresc", `${liczba(punkt.ciezar)} kg × ${punkt.powtorzenia}`
        + (punkt.oneRM != null ? `  ·  1RM ≈ ${liczba(punkt.oneRM)} kg` : "")));
      karta.append(w);
    }
    kontener.append(karta);
  }
}
