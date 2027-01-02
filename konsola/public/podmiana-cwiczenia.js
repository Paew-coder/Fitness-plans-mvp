/**
 * Zmiana ćwiczenia w wierszu, który ma już wpisy: usunięcie z pozycji
 * i pytanie, od którego tygodnia podmiana ma obowiązywać. Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el } from "./wspolne.js";
import { obraz } from "./stan.js";
import { rysujDni } from "./nawigacja.js";
import { cwiczenie } from "./katalog-cwiczen.js";
import { pokazModal, zamknijModal } from "./modal.js";
import { liczbaTygodni, numerRoboczy, tygodnieRobocze } from "./tygodnie-planu.js";
import { zapiszPozniej } from "./zapis-planu.js";
import { wyczyscUstawieniaCwiczenia } from "./reset-cwiczenia.js";

/**
 * Podmiana ćwiczenia w slocie, który klient już ocenił.
 *
 * Mnożnik adaptacji liczy się z odczuć **slotu**, nie ćwiczenia — tak jak
 * w arkuszu. Po podmianie oceny zostają i działają dalej: dwa razy „za łatwe"
 * przy przysiadzie podniosą o 10% ciężar ćwiczenia, którego klient nawet nie
 * robił. W arkuszu było tak samo, tylko trener miał ten wiersz przed oczami.
 *
 * Nie decydujemy za trenera — bywa, że podmiana jest kosmetyczna (ten sam
 * ruch na innym sprzęcie) i oceny mają pełne prawo zostać. Pytamy w chwili,
 * w której to się dzieje, bo później nie widać już, że coś się wydarzyło.
 *
 * Czyścimy wyłącznie oceny **w planie**. Zapis w historii wykonań zostaje:
 * klient naprawdę zrobił ten trening i naprawdę tak go ocenił.
 */
/**
 * Usunięcie ćwiczenia z pozycji (17.10.2026) — po potwierdzeniu. Pozycja
 * zostaje (numer, kategoria szkieletu), znika ćwiczenie i to, co trener
 * ustawił pod nie: serie, powtórzenia, RPE, ciężar na sztywno, podmiany,
 * uwaga i opcje po lewej („T”, „G”, „S”, „R”, „↗”, „±”, „W”). Wpisy klienta (oceny, jego ciężary) zostają w historii.
 * ⌘Z cofa jak każdy krok.
 */
const LICZBY_TYGODNIA = ["serie", "powtorzenia", "rpe", "procent"];
export function usunZPozycji(slot) {
  const nazwa = cwiczenie(slot.cwiczenieId)?.nazwa ?? slot.cwiczenieId;
  const lp = slot.lp?.replace(/\.$/, "") || "tej pozycji";
  const robil = (obraz.zapisany.wykonania ?? []).some((w) => w.positionId === slot.positionId)
    || Object.values(slot.tygodnie ?? {}).some((p) => p?.feedback !== undefined);
  if (!confirm(`Usunąć „${nazwa}” z ${lp}?`
    + (robil ? "\n\nKlient już je robił — jego wpisy zostaną w historii, ale z planu ćwiczenie "
      + "zniknie we wszystkich tygodniach." : "")
    + "\n\nCofniesz to ⌘Z / Ctrl+Z.")) return;
  slot.cwiczenieId = null;
  wyczyscUstawieniaCwiczenia(obraz.zapisany.plan, slot);
  for (const p of Object.values(slot.tygodnie ?? {})) {
    for (const pole of LICZBY_TYGODNIA) delete p?.[pole];
  }
  zapiszPozniej(`${lp} · usunięte ćwiczenie`);
  rysujDni();
}

/**
 * Po wybraniu ćwiczenia w wierszu. Inne ćwiczenie na cały cykl zaczyna bez
 * uwagi i opcji starego (`reset-cwiczenia.js`). Przy „Od T…” uwaga i opcje
 * zostają — należą też do tygodni, które klient już zrobił.
 * Zwraca, czy coś wyczyszczono od razu.
 */
export function zapytajOPodmiane(slot, poprzednieCwiczenie) {
  if (!poprzednieCwiczenie || poprzednieCwiczenie === slot.cwiczenieId) return false;

  const nazwa = (id) => cwiczenie(id)?.nazwa ?? id;
  const nowe = slot.cwiczenieId;
  // Wiersz opróżniony — nic ze starego ćwiczenia nie czeka na następne.
  if (!nowe) return wyczyscUstawieniaCwiczenia(obraz.zapisany.plan, slot);

  // Tygodnie, w których ten slot ma już ślad treningu: ocenę albo zapisane
  // wykonanie. To jest historia, a nie plan — i nie wolno jej przepisać.
  const zrobione = new Set(
    Object.entries(slot.tygodnie ?? {})
      .filter(([, p]) => p?.feedback !== undefined)
      .map(([t]) => Number(t)),
  );
  for (const w of obraz.zapisany.wykonania ?? []) {
    if (w.positionId === slot.positionId) zrobione.add(Number(w.tydzien));
  }
  // Numery tygodni roboczych (T7 = klucz 9) — deload i maksy idą z ostatniego.
  const zrobioneNumery = [...zrobione].map(numerRoboczy).filter((n) => n !== null);
  const ostatniZrobiony = zrobioneNumery.length ? Math.max(...zrobioneNumery) : 0;

  // Nic się jeszcze nie odbyło — podmiana dotyczy całego cyklu i nie ma o co pytać.
  if (ostatniZrobiony === 0) return wyczyscUstawieniaCwiczenia(obraz.zapisany.plan, slot);

  const odTygodnia = Math.min(ostatniZrobiony + 1, liczbaTygodni(obraz.zapisany.plan));
  const przerobione = zrobioneNumery.sort((a, b) => a - b).map((t) => `T${t}`).join(", ");

  /**
   * Podmiana od wybranego tygodnia — mechanika z arkusza (`cwiczenieIdOverride`).
   *
   * Silnik przy podmienionym ćwiczeniu **nie sięga po jego serię maksymalną**,
   * tylko po 1RM wpisany ręcznie — dokładnie tak jak arkusz w kolumnie AA.
   * Gdybyśmy to obeszli, konsola pokazywałaby liczbę tam, gdzie arkusz pokazuje
   * „ustaw ręcznie", i oba przestałyby się zgadzać. Zamiast tego przepisujemy
   * tu serię maksymalną nowego ćwiczenia na ten ręczny 1RM, jeśli w planie jest.
   */
  /*
   * Pozycja z planu, który jest TERAZ (12.12.2026). Trener: „zaznaczyłem, że od
   * T5, a ćwiczenie zmieniło się we wszystkich tygodniach”. Wybór ćwiczenia
   * zapisuje plan po chwili; gdy trener czytał to pytanie dłużej, zapis zdążył
   * wrócić z serwera i podmienić cały plan — a „Od T5” zmieniało już starą,
   * nigdzie niezapisywaną kopię pozycji. Szukamy jej więc na nowo po numerze.
   */
  const pozycja = () => obraz.zapisany.plan.sloty.find((x) => x.positionId === slot.positionId) ?? slot;

  const odTegoTygodnia = async () => {
    // Od razu „zapisywanie…” — zanim przyjdzie 1RM, nie wisi stare „zapisano”.
    $("#zapis").textContent = "zapisywanie…";
    let slot = pozycja();
    slot.cwiczenieId = poprzednieCwiczenie;
    // 1RM liczymy wprost z serii maksymalnej nowego ćwiczenia. Szukanie go
    // wśród slotów planu nic nie daje — tego ćwiczenia jeszcze tam nie ma.
    const seria = obraz.zapisany.plan.serieMaksymalne.find((x) => x.cwiczenieId === nowe);
    const oneRM = seria
      ? (await api(`/api/1rm?ciezar=${seria.ciezar}&powt=${seria.powtorzenia}`)).oneRM
      : null;

    // Po zapytaniu o 1RM plan mógł znowu przyjść z serwera — pozycja jeszcze raz.
    slot = pozycja();
    slot.cwiczenieId = poprzednieCwiczenie;
    for (const t of tygodnieRobocze(obraz.zapisany.plan).filter((k) => numerRoboczy(k) >= odTygodnia)) {
      slot.tygodnie ??= {};
      slot.tygodnie[t] ??= {};
      slot.tygodnie[t].cwiczenieIdOverride = nowe;
      if (oneRM) slot.tygodnie[t].oneRMReczny = oneRM;
    }
    zamknijModal();
    zapiszPozniej();
  };

  const odPoczatku = () => {
    const slot = pozycja();
    for (const t of Object.keys(slot.tygodnie ?? {})) delete slot.tygodnie[t].feedback;
    wyczyscUstawieniaCwiczenia(obraz.zapisany.plan, slot);
    zamknijModal();
    zapiszPozniej();
    rysujDni();
  };

  const przycisk = (klasa, tekst, akcja) => {
    const b = el("button", klasa, tekst);
    b.onclick = akcja;
    return b;
  };
  const akcje = el("div", "akcje-modala");
  akcje.append(
    przycisk("glowny", `Od T${odTygodnia}`, odTegoTygodnia),
    przycisk("", "Od początku cyklu", odPoczatku),
  );

  const maSerie = obraz.zapisany.plan.serieMaksymalne.some((x) => x.cwiczenieId === nowe);

  pokazModal("Ten slot ma już przerobione treningi",
    el("p", "", `W ${slot.lp} był „${nazwa(poprzednieCwiczenie)}" i klient przerobił `
      + `go w ${przerobione}. Od którego tygodnia ma być „${nazwa(nowe)}"?`),
    el("p", "wskazowka",
      `Od T${odTygodnia} — przerobione tygodnie zostają takie, jakie były. `
      + "Tak robi to arkusz i tak wygląda prawda: klient zrobił tamto ćwiczenie, "
      + "nie to nowe."),
    el("p", "wskazowka ostrzezenie",
      "Od początku cyklu — przepisze też tygodnie, które się odbyły. Ekran postępu "
      + "klienta pokaże wtedy, że podniósł te ciężary w nowym ćwiczeniu, choć go "
      + "nie robił. Wybieraj to tylko przy prostowaniu pomyłki."),
    el("p", "wskazowka", maSerie
      ? "Seria maksymalna nowego ćwiczenia jest w planie — użyję jej jako 1RM "
        + "dla podmienionych tygodni."
      : "Nowe ćwiczenie nie ma jeszcze serii maksymalnej. Do czasu jej wpisania "
        + "podmienione tygodnie pokażą „— ustaw ręcznie”."),
    akcje);
  $("#modal-zamknij").classList.add("ukryty");
  return false;
}
