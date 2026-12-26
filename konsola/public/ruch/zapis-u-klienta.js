/**
 * „Zapisz u klienta” — wspólne dla biegu, przysiadu i innych ćwiczeń.
 * Do 25.12.2026 zapisywał się tylko bieg (`bieg-ekran.js`, 05.12.2026).
 *
 * Wszystko, co liczy MediaPipe, dzieje się w przeglądarce trenera; na serwer
 * idzie film i podsumowanie, dopiero po „Zapisz analizę u klienta”.
 *
 * Zapisana analiza z profilu klienta: `/ruch/?analiza=<id>` (bieg:
 * `?tryb=bieg&bieg=<id>`) — film z serwera, „Analizuj”, a zapis aktualizuje
 * wyniki. `?klient=<id>` — klient od razu wybrany.
 *
 * Zapis należy do FILMU: po wczytaniu innego nagrania „Zapisz” robi nowy
 * wpis, zamiast podmieniać wyniki pod poprzednim filmem.
 */
import { PROFIL } from "./profile.js";

const $ = (s) => document.querySelector(s);
const NAZWY = { bieg: "Bieg", przysiad: "Przysiad", ogolny: "Ćwiczenie" };
const nazwaCwiczenia = (id) => NAZWY[id] ?? PROFIL[id]?.krotko ?? NAZWY.ogolny;
const liczba = (n) => Number(n).toFixed(1).replace(".", ",");

const odczytaj = async (r, domyslny) => {
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.blad) throw new Error(d.blad ?? domyslny);
  return d;
};

/**
 * @param {object} e — ekran analizy: `sesja()`, `profil()`, `plikFilmu()`,
 *   `otworzPlik(plik)`, `gotowe()` (czy są wyniki do zapisania),
 *   `podsumowanie(nazwa)` (wyniki do zapisu), `przywroc(zapis, plik)`
 *   (ustawienia zapisanej analizy — przed liczeniem filmu), `zajete()` (trwa
 *   liczenie), `opisUstawien()`. `plikFilmu()` to film, z którego są wyniki.
 */
export function ustawZapisUKlienta(e) {
  const parametry = new URLSearchParams(location.search);
  const zAdresu = parametry.get("analiza") ?? parametry.get("bieg");
  let klientZAdresu = parametry.get("klient");
  /** Film → jego zapis: `{ id, klient: { id, nazwa }, notatka, nazwa, cwiczenie, wyniki }`. */
  const zapisy = new WeakMap();
  /** Nagranie, do którego należą teraz pola panelu. */
  let pola = { sesja: null, plik: null };
  /** Ustawienia ostatnio widziane i te, które zostały po poprzednim nagraniu. */
  let ustawieniaTeraz = [];
  let przeniesione = [];
  let klienci = null;

  const zapis = () => { const p = e.plikFilmu(); return p ? zapisy.get(p) ?? null : null; };

  function rysujKlienta() {
    const wybor = $("#klient-zapisu");
    const z = zapis();
    if (z) {
      wybor.replaceChildren(new Option(z.klient.nazwa ?? "klient", z.klient.id));
    } else {
      const poprzedni = wybor.disabled ? klientZAdresu : wybor.value || klientZAdresu;
      wybor.replaceChildren(new Option("— wybierz klienta —", ""),
        ...(klienci ?? []).map((k) => new Option(k.nazwa, k.id)), new Option("➕ nowy klient…", "__nowy"));
      wybor.value = poprzedni && [...wybor.options].some((o) => o.value === poprzedni) ? poprzedni : "";
    }
    wybor.disabled = !!z;
    $("#zapisz-u-klienta").textContent = z ? "Zaktualizuj wyniki w zapisie" : "Zapisz analizę u klienta";
    pokazNowego();
  }
  const pokazNowego = () => $("#nowy-klient-pole").classList.toggle("ukryty", $("#klient-zapisu").value !== "__nowy");
  async function wczytajKlientow() {
    try { klienci = await odczytaj(await fetch("/api/klienci", { cache: "no-store" })); } catch { klienci ??= []; }
    rysujKlienta();
  }

  const powiedz = (tekst, link = null) => {
    const s = $("#stan-zapisu");
    s.replaceChildren(tekst);
    if (!link) return;
    const a = document.createElement("a");
    a.textContent = link.tekst;
    a.href = link.href;
    s.append(" ", a);
  };

  /*
   * Płeć, ciężar, masa ciała (w biegu wzrost i prędkość) zostają na ekranie po
   * poprzednim filmie. W profilu następnej osoby byłyby cudze — więc widać je
   * tu przed zapisem, wyróżnione, dopóki trener ich nie zmieni.
   */
  function rysujUstawienia() {
    if (!e.gotowe()) return;
    ustawieniaTeraz = e.opisUstawien();
    // Każde pole osobno: poprawiony ciężar nie znaczy, że sprawdzona jest masa ciała.
    const cudze = (u) => !zapis() && przeniesione.some((p) => p.id === u.id && p.wartosc === u.wartosc);
    const zostaly = ustawieniaTeraz.filter(cudze);
    const swoje = ustawieniaTeraz.filter((u) => !cudze(u));
    const lista = (u) => u.map((x) => x.opis).join(" · ");
    const p = $("#ustawienia-zapisu");
    p.textContent = [
      zostaly.length ? `Z poprzedniego nagrania zostało: ${lista(zostaly)}. Sprawdź, czy to dane tej osoby.` : "",
      swoje.length ? `Zapisze się też: ${lista(swoje)}.` : "",
    ].filter(Boolean).join(" ");
    p.classList.toggle("do-sprawdzenia", zostaly.length > 0);
  }
  document.addEventListener("change", rysujUstawienia);

  /** Po każdej analizie, wczytaniu pliku, dołączeniu filmu i zmianie ćwiczenia. */
  function odswiez() {
    const jest = e.gotowe();
    $("#panel-zapisu").classList.toggle("ukryty", !jest);
    $("#nazwa-ruchu-pole").classList.toggle("ukryty", e.profil().id !== "ogolny");
    if (!jest) return;
    const sesja = e.sesja();
    const plik = e.plikFilmu();
    /*
     * To samo nagranie: ta sama analiza (także z dołączonym właśnie filmem)
     * albo ponowne liczenie tego samego filmu. Nie po nazwie — każde nagranie
     * klienta otwarte z konsoli nazywa się „nagranie-klienta”.
     */
    const pierwsze = !pola.sesja && !pola.plik;
    const toSamo = pierwsze || sesja === pola.sesja || (!!plik && plik === pola.plik);
    pola = { sesja, plik };
    if (!toSamo) {
      // Notatka i klient poprzedniego nagrania nie przechodzą na następną osobę.
      const z = zapis();
      $("#notatka-zapisu").value = z?.notatka ?? "";
      $("#nazwa-ruchu").value = z?.nazwa ?? "";
      $("#nowy-klient").value = "";
      if (!$("#klient-zapisu").disabled) $("#klient-zapisu").value = klientZAdresu ?? "";
      przeniesione = ustawieniaTeraz;
      powiedz("");
    }
    rysujKlienta();
    rysujUstawienia();
  }

  $("#klient-zapisu").addEventListener("change", () => {
    pokazNowego();
    if ($("#klient-zapisu").value === "__nowy") $("#nowy-klient").focus();
  });

  $("#zapisz-u-klienta").addEventListener("click", async () => {
    if (!e.gotowe()) return;
    const b = $("#zapisz-u-klienta");
    // Wszystko z chwili kliknięcia — wysyłka filmu trwa, a na ekranie może się już zmienić nagranie.
    const plik = e.plikFilmu();
    const cwiczenie = e.profil().id;
    const nazwa = $("#nazwa-ruchu").value;
    const wyniki = e.podsumowanie(nazwa);
    const notatka = $("#notatka-zapisu").value;
    // Sztanga jeszcze się śledzi — wyniki byłyby niepełne.
    if (e.zajete()) return powiedz("Poczekaj, aż skończy się liczenie, i kliknij jeszcze raz.");
    b.disabled = true;
    // Wysyłka mogła skończyć się przy następnym nagraniu — komunikat mówi, którego dotyczy.
    const powiedzOTym = (tekst, link, poInnym) => (e.plikFilmu() === plik ? powiedz(tekst, link) : powiedz(poInnym));
    try {
      if (!plik) throw new Error("Brak filmu — nagraj albo wgraj nagranie jeszcze raz (do analizy z pliku można dołączyć film w panelu „Zapis”).");
      let z = zapisy.get(plik);
      if (!z) {
        const wybor = $("#klient-zapisu").value;
        const nowy = $("#nowy-klient").value.trim();
        if (!wybor) throw new Error("Wybierz klienta albo „➕ nowy klient…”.");
        if (wybor === "__nowy" && !nowy) throw new Error("Wpisz imię i nazwisko nowego klienta.");
        const zapytanie = new URLSearchParams({ cwiczenie, ...(wybor === "__nowy" ? { nowyKlient: nowy } : { klientId: wybor }) });
        powiedz(`Wysyłam film (${liczba(plik.size / 1048576)} MB)…`);
        const d = await odczytaj(await fetch(`/api/analizy-biegu?${zapytanie}`, {
          method: "POST", headers: { "content-type": (plik.type || "video/mp4").split(";")[0] }, body: plik,
        }), "Nie udało się zapisać.");
        z = { id: d.id, klient: { id: d.klientId, nazwa: d.klient } };
        zapisy.set(plik, z);
        klientZAdresu = null;
      }
      // Od razu, nie po udanym zapisie wyników — inaczej notatka ginęłaby przy przejściu na inny film.
      Object.assign(z, { notatka, nazwa, cwiczenie, wyniki });
      const d = await odczytaj(await fetch(`/api/analizy-biegu/${encodeURIComponent(z.id)}`, {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ wyniki, notatka, cwiczenie }),
      }), "Nie udało się zapisać wyników.");
      powiedzOTym(`✓ Zapisano u: ${d.klient}.`, { tekst: "Otwórz profil klienta →",
        href: `/?klient=${encodeURIComponent(z.klient.id)}&zakladka=analiza&panel=analizy-ruchu` },
      `Poprzednie nagranie zapisane u: ${d.klient}. To na ekranie jeszcze nie.`);
    } catch (err) {
      const powod = err instanceof TypeError ? "Brak połączenia z serwerem — spróbuj jeszcze raz." : err.message;
      powiedzOTym(powod, null, `Poprzednie nagranie (${plik?.name ?? "bez filmu"}) się NIE zapisało: ${powod} Wczytaj je jeszcze raz.`);
    } finally {
      b.disabled = false;
      wczytajKlientow();
    }
  });

  // ── zapisana analiza z profilu klienta ───────────────────────────
  if (zAdresu) {
    const przycisk = $("#analizuj-zapisane");
    $("#baner-zapisu").classList.remove("ukryty");
    (async () => {
      try {
        const adres = `/api/analizy-biegu/${encodeURIComponent(zAdresu)}`;
        const meta = await odczytaj(await fetch(adres, { cache: "no-store" }), "Nie ma takiej analizy.");
        const nazwa = meta.wyniki?.nazwa || nazwaCwiczenia(meta.cwiczenie);
        const dzien = new Date(meta.data);
        $("#opis-zapisanego").textContent = `${nazwa}: ${meta.klient ?? "klient"} · ${dzien.toLocaleDateString("pl-PL")}`;
        const r = await fetch(`${adres}/film`, { cache: "no-store" });
        if (!r.ok) throw new Error("Nie udało się pobrać filmu.");
        const blob = await r.blob();
        const plik = new File([blob], `${meta.cwiczenie}-${dzien.toISOString().slice(0, 10)}.${blob.type.includes("webm") ? "webm" : "mp4"}`, { type: blob.type });
        zapisy.set(plik, { id: meta.id, klient: { id: meta.klientId, nazwa: meta.klient }, notatka: meta.notatka ?? "", nazwa: meta.wyniki?.nazwa ?? "", cwiczenie: meta.cwiczenie, wyniki: meta.wyniki });
        // Zawsze z ostatniego zapisu, nie z chwili wejścia na stronę — wyniki mogły być od tego czasu poprawione.
        let przywrocone = false;
        const przywroc = () => {
          const z = zapisy.get(plik);
          e.przywroc(z, plik);
          przywrocone = true;
          if (e.sesja()) return;
          $("#notatka-zapisu").value = z.notatka;
          $("#nazwa-ruchu").value = z.nazwa;
          pola = { sesja: null, plik };
          // Gdyby trener wczytał teraz film innej osoby — to są dane tej zapisanej.
          ustawieniaTeraz = e.opisUstawien();
        };
        // Film się pobierał, a trener mógł już zacząć inny — wtedy ustawienia wracają dopiero po „Analizuj”.
        if (!e.sesja() && !e.zajete()) przywroc();
        przycisk.disabled = false;
        przycisk.textContent = "Analizuj nagranie";
        przycisk.onclick = () => {
          if (!e.zajete() && (!przywrocone || (e.sesja() && e.plikFilmu() !== plik))) przywroc();
          return e.otworzPlik(plik);
        };
      } catch (b) {
        przycisk.textContent = "Nie udało się wczytać";
        $("#opis-zapisanego").textContent = b.message;
      }
    })();
  }
  wczytajKlientow();

  return { odswiez };
}
