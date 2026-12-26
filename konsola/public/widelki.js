/**
 * „W” — widełki przy ćwiczeniu (26.12.2026): okienko z zakresem powtórzeń
 * i ciężarem startowym oraz to, co z widełek widać w wierszu planu.
 * Ciężary liczy silnik (`silnik/src/widelki.ts`), zapis idzie przez serwer.
 */
import { $, api, el } from "./wspolne.js";
import { kgKrotko } from "./opis-cwiczenia.js";
import { obraz, tydzien, ustawObraz } from "./stan.js";
import { rysujPlan } from "./nawigacja.js";
import { opiszZmianeSerwera } from "./cofanie.js";
import { cwiczenie } from "./katalog-cwiczen.js";
import { pokazModal, zamknijModal } from "./modal.js";
import { bojGlowny, liczonyDwuboj } from "./przyciski-wiersza.js";
import { tNr } from "./tygodnie-planu.js";
import { poZapisieTrenera } from "./zapis-planu.js";

/** Ta sama reguła co w silniku (`widelkiMozliwe`). */
export function widelkiMozliwe(slot) {
  const c = cwiczenie(slot.cwiczenieId);
  return !!c && ["kg", "dodatkowy ciężar"].includes(c.progresja) && !c.guma && !liczonyDwuboj(slot);
}
/** Włączone i niewyłączone w trakcie cyklu. */
export const maWidelki = (slot) => !!slot.widelki && slot.widelki.doTygodnia == null && widelkiMozliwe(slot);

/** Zakres na start: bój główny 4–6, pozostałe złożone 6–10, izolacje 8–12. */
function proponowanyZakres(slot) {
  if (bojGlowny(slot)) return { od: 4, do: 6 };
  return (cwiczenie(slot.cwiczenieId)?.coeff ?? 0.5) >= 0.75 ? { od: 6, do: 10 } : { od: 8, do: 12 };
}

const OPIS = [
  "Klient trzyma ten sam ciężar i co tydzień próbuje zrobić więcej powtórzeń. Gdy we wszystkich seriach dojdzie do "
    + "górnej liczby, aplikacja dołoży ciężar. Gdy pierwsza seria wypadnie poniżej dolnej, aplikacja go zmniejszy.",
  "„Za trudne” wstrzymuje podwyżkę, a drugi raz z rzędu zmniejsza ciężar. „Za łatwe” podnosi cel powtórzeń.",
  "Warunek: klient wpisuje powtórzenia w każdej serii.",
];

export async function otworzWidelki(slot) {
  const lp = slot.lp?.replace(/\.$/, "") || "ćwiczenie";
  const c = cwiczenie(slot.cwiczenieId);
  const wlaczone = maWidelki(slot);
  // Czy klient ma już serie w tych widełkach — wtedy ciężar startowy ma swoje
  // za sobą. Mówi serwer (`podgladWidelek`), bo zna treningi i wyłączenia.
  let zWynikiem = false;
  const zakres = slot.widelki ?? proponowanyZakres(slot);

  const pole = (nazwa, wartosc, krok) => {
    const input = el("input");
    input.type = "number"; input.name = nazwa; input.step = krok; input.min = "0";
    input.inputMode = "decimal";
    input.value = wartosc ?? "";
    input.oninput = sprawdzPozniej;
    input.onkeydown = (e) => { if (e.key === "Enter") wlacz(); };
    return input;
  };
  const etykieta = (tekst, input, jednostka) => {
    const l = el("label", "", tekst);
    const r = el("span", "pole-z-jednostka");
    r.append(input);
    if (jednostka) r.append(el("small", "", jednostka));
    l.append(r);
    return l;
  };
  const krok = c?.naprzemienne ? "2" : "1";
  const od = pole("widelki-od", zakres.od, krok);
  const gora = pole("widelki-do", zakres.do, krok);
  const start = pole("widelki-start", wlaczone ? slot.widelki.startKg : null, "0.5");
  const uwaga = el("p", "wskazowka ostrzezenie widelki-uwaga");
  const oStarcie = el("small", "podpowiedz-pola widelki-start-opis");

  const ustawienie = () => ({
    od: od.value === "" ? null : Number(od.value), do: gora.value === "" ? null : Number(gora.value),
    startKg: start.value === "" ? null : Number(start.value),
  });
  let zegar = null, numer = 0;
  function sprawdzPozniej() {
    clearTimeout(zegar);
    if (start.value !== "") oStarcie.textContent = "";   // też wtedy, gdy zakres jest zły
    zegar = setTimeout(sprawdz, 250);
  }
  async function sprawdz() {
    const moj = ++numer;
    let p;
    try {
      p = await api(`/api/plany/${obraz.zapisany.id}/widelki-podglad`, { method: "POST",
        body: { positionId: slot.positionId, widelki: ustawienie() } });
    } catch (err) {
      if (moj === numer) uwaga.textContent = err.message;
      return;
    }
    if (moj !== numer) return;
    const w = p.waski;
    uwaga.textContent = w
      ? `Skok ${kgKrotko(w.skok)} kg przy ${kgKrotko(w.kg)} kg to dużo: po podwyżce wyjdzie ok. ${w.powtorzenia} powt. `
        + (w.szerszy ? `Ustaw szerszy zakres, np. ${w.szerszy.od}–${w.szerszy.do}.` : "Rozważ zwykłą progresję.")
      : "";
    if (!zWynikiem) {
      start.placeholder = p.kg !== null ? kgKrotko(p.kg) : "";
      oStarcie.textContent = start.value !== "" ? ""
        : p.kg === null ? "Puste pole ciężaru: nie ma 1RM, więc klient dobierze ciężar w pierwszej serii."
        : p.od1RM ? `Puste pole ciężaru = z 1RM: ${kgKrotko(p.kg)} kg.`
        : `Puste pole ciężaru = tyle, na ilu klient teraz pracuje: ${kgKrotko(p.kg)} kg.`;
    }
  }

  const zapisz = async (widelki, opis) => {
    zamknijModal();
    opiszZmianeSerwera(`${lp} · ${opis}`);
    try {
      ustawObraz(await api(`/api/plany/${obraz.zapisany.id}/tygodnie`, { method: "POST",
        body: { tryb: "widelki", positionId: slot.positionId, widelki } }));
      rysujPlan();
    } catch (err) { alert(err.message); }
  };
  const przycisk = (klasa, tekst, akcja) => {
    const b = el("button", klasa, tekst);
    b.type = "button";
    b.onclick = akcja;
    return b;
  };
  const wlacz = async () => {
    const u = ustawienie();
    try {   // Zły zakres mówi o sobie w okienku, zanim się zamknie.
      await api(`/api/plany/${obraz.zapisany.id}/widelki-podglad`, { method: "POST", body: { positionId: slot.positionId, widelki: u } });
    } catch (err) { uwaga.textContent = err.message; return; }
    zapisz(u, `widełki ${u.od}–${u.do}`);
  };
  const akcje = el("div", "akcje-modala");
  akcje.append(przycisk("glowny", wlaczone ? "Zapisz" : "Włącz", wlacz));
  if (wlaczone) akcje.append(przycisk("", "Wyłącz", () => zapisz(null, "bez widełek")));
  akcje.append(przycisk("", "Anuluj", zamknijModal));

  // Zmiana czeka na zapis tego, co trener przed chwilą wpisał w tabeli.
  await new Promise(poZapisieTrenera);
  try {
    zWynikiem = (await api(`/api/plany/${obraz.zapisany.id}/widelki-podglad`, { method: "POST",
      body: { positionId: slot.positionId, widelki: ustawienie() } })).zWynikiem;
  } catch { /* powód pokaże `sprawdz` w okienku */ }

  const pola = el("div", "pola-widelek");
  pola.append(etykieta("Od", od, "powt."), etykieta("Do", gora, "powt."));
  if (!zWynikiem) pola.append(etykieta("Ciężar startowy", start, "kg"));
  pokazModal(`Widełki ${lp}: ${c?.nazwa ?? slot.cwiczenieId}`,
    el("p", "tytul-widelek", "Widełki: najpierw powtórzenia, potem ciężar."),
    ...OPIS.map((t) => el("p", "wskazowka opis-widelek", t)),
    pola,
    ...(zWynikiem
      ? [el("small", "podpowiedz-pola widelki-start-opis", "Klient już trenuje w widełkach. Chcesz zmienić ciężar? Wpisz go w tabeli, w najbliższym tygodniu.")]
      : [oStarcie]),
    uwaga, akcje);
  $("#modal-zamknij").classList.add("ukryty");
  sprawdz();
  od.focus();
}

/** Powód ciężaru pod liczbą w tabeli: „↑ T4: 3 × 12”, „↓ T2: pierwsza seria 6”, „od wyniku”. */
export function powodWidelek(wyliczony) {
  const w = wyliczony?.widelki;
  if (!w || wyliczony.ciezarNadpisany) return null;
  const serie = (w.ostatnio?.serie ?? []).filter((s) => s.ciezar && s.powtorzenia);
  const opis = serie.map((s) => (s.ciezar === w.ostatnio.ciezar ? s.powtorzenia : `${kgKrotko(s.ciezar)}×${s.powtorzenia}`)).join(" · ");
  const zrobil = w.ostatnio ? `Ostatnio (${tNr(w.zTygodnia)}): ${kgKrotko(w.ostatnio.ciezar)} kg, ${opis} powt. ` : "";
  const cel = `Cel: ${w.cel.join(" · ")}.`;
  if (w.odWyniku) {
    return { tekst: "od wyniku", tytul: `${zrobil}Ciężar zależy od wyniku wcześniejszego tygodnia — na razie ostatni znany.` };
  }
  const z = w.zTygodnia !== undefined ? tNr(w.zTygodnia) : "";
  if (w.powod === "gora") return { tekst: `↑ ${z}: ${serie.length} × ${w.do}`, tytul: `${zrobil}Wszystkie serie na górze zakresu. ${cel}` };
  if (w.powod === "pierwsza seria") {
    const pierwsza = serie.find((s) => s.ciezar === w.ostatnio.ciezar)?.powtorzenia;
    return { tekst: `↓ ${z}: pierwsza seria ${pierwsza}`, tytul: `${zrobil}Pierwsza seria poniżej ${w.od}. ${cel}` };
  }
  if (w.powod === "za trudne") return { tekst: `↓ ${z}: 2 × „za trudne”`, tytul: `${zrobil}Drugi raz z rzędu „za trudne” na tym samym ciężarze. ${cel}` };
  if (w.zTygodnia === undefined) return null;
  return { tekst: `cel ${w.cel.join(" · ")}`, tytul: `${zrobil}Ten sam ciężar, więcej powtórzeń.` };
}

/** Po zmianie ćwiczenia w całym wierszu: zakres zostaje, kilogramy starego nie. */
export function widelkiPoZmianieCwiczenia(slot) {
  if (!slot.widelki) return;
  if (widelkiMozliwe(slot)) {
    delete slot.widelki.startKg;
    if (cwiczenie(slot.cwiczenieId)?.naprzemienne) {
      slot.widelki.od = Math.max(2, slot.widelki.od - (slot.widelki.od % 2));
      slot.widelki.do = Math.max(slot.widelki.od + 2, slot.widelki.do - (slot.widelki.do % 2));
    }
    return;
  }
  // Ćwiczenie bez kilogramów — wraca plan sprzed „W”.
  for (const [t, p] of Object.entries(slot.przedWidelkami ?? {})) {
    slot.tygodnie ??= {};
    slot.tygodnie[t] = { ...p, ...(slot.tygodnie[t] ?? {}) };
  }
  delete slot.widelki;
  delete slot.przedWidelkami;
}

/** Komórka powtórzeń w widełkach: zakres zamiast pola — jednej liczby się tu nie wpisuje. */
export function komorkaZakresu(slot, wyliczony) {
  const w = wyliczony.widelki;
  const td = el("td", "liczba zakres-widelek");
  const deload = !!obraz.wynik.tygodnieDodatkowe?.some((t) => t.tydzien === tydzien);
  const b = el("button", "zakres", deload ? String(wyliczony.powtorzenia) : `${w.od}–${w.do}`);
  b.type = "button";
  b.title = deload ? "Deload: dół zakresu i 90% ostatniego ciężaru" : `Widełki ${w.od}–${w.do} powtórzeń — kliknij, żeby zmienić`;
  b.onclick = () => otworzWidelki(slot);
  td.append(b);
  if (wyliczony.cwiczenie?.naprzemienne && !deload) {
    td.classList.add("naprzemienne");
    td.append(el("span", "jednostka", `${w.od / 2}–${w.do / 2}/str.`));
  }
  return td;
}
