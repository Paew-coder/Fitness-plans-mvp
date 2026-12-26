/**
 * Zapisane analizy ruchu i biegu w profilu klienta.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, dataKrotko, el, liczba, odmiana } from "./wspolne.js";
import { miaryProfilu, NAZWA_NOGI, nazwaMiary, sredniaMiary, wartoscMiary } from "./ruch/cwiczenia/miary.js";
import { klasaGlebokosci, PROFIL } from "./ruch/profile.js";

const RODZAJ = { bieg: "Bieg", przysiad: "Przysiad", ogolny: "Ćwiczenie" };
const nazwaRodzaju = (id) => RODZAJ[id] ?? PROFIL[id]?.krotko ?? RODZAJ.ogolny;
const jest = (v) => v !== null && v !== undefined;
const katPoziomu = (v) => (Math.abs(v) < 0.5 ? "0°" : `${liczba(Math.abs(v), 0)}° ${v > 0 ? "pod" : "nad"} poziomem`);

/** „śr. 118° (112–124°)” — średnia i zakres z powtórzeń; jedno powtórzenie — sama wartość. */
function sredniaIZakres(wartosci, jednostka, miejsc = 0, opis = null) {
  const w = wartosci.filter(jest);
  if (!w.length) return null;
  const srednia = w.reduce((a, b) => a + b, 0) / w.length;
  const [min, maks] = [Math.min(...w), Math.max(...w)];
  if (w.length === 1 || liczba(min, miejsc) === liczba(maks, miejsc)) return opis ? opis(srednia) : `${liczba(srednia, miejsc)}${jednostka}`;
  // Kierunek słowem („nad”/„pod”), więc także w zakresie — sam minus nic by nie mówił.
  if (opis) return `śr. ${opis(srednia)} (od ${opis(min)} do ${opis(maks)})`;
  // „do” zamiast kreski przy liczbach ujemnych — „−5–3” czyta się źle.
  return `śr. ${liczba(srednia, miejsc)}${jednostka} (${liczba(min, miejsc)}${min < 0 ? " do " : "–"}${liczba(maks, miejsc)}${jednostka})`;
}

/**
 * Przysiad i inne ćwiczenia (25.12.2026): średnia i zakres z powtórzeń,
 * a każde powtórzenie osobno — pod „Powtórzenia”. Bez powtórzeń („Inne
 * ćwiczenie”) — od–do każdego kąta.
 */
function wynikiRuchu(w) {
  const czesci = [];
  const t = el("table", "tabela-dziennika");
  const wiersz = (etykieta, wartosc) => {
    if (!wartosc) return;
    const r = el("tr");
    r.append(el("td", "", etykieta), el("td", "mono", wartosc));
    t.append(r);
  };
  const powt = w.powtorzenia ?? [];
  if (powt.length) {
    const z = (klucz) => powt.map((r) => r[klucz]);
    const udo = z("udoDoPoziomu").filter(jest);
    if (udo.length) {
      const srednia = udo.reduce((a, b) => a + b, 0) / udo.length;
      wiersz("Głębokość (udo w najniższym punkcie)", `${klasaGlebokosci(srednia)} — ${sredniaIZakres(udo, "°", 0, katPoziomu)}`);
    }
    wiersz("Zgięcie kolana w dole", sredniaIZakres(z("kolano"), "°"));
    wiersz("Zgięcie biodra w dole", sredniaIZakres(z("biodro"), "°"));
    wiersz("Zgięcie grzbietowe stawu skokowego", sredniaIZakres(z("skokowy"), "°"));
    wiersz("Pochylenie tułowia w dole", sredniaIZakres(z("tulow"), "°"));
    wiersz("Rozstaw kolan do stóp", sredniaIZakres(z("kolanaDoStop"), "", 2));
    wiersz(w.ujecie === "bok" ? "Środek ciężkości nad stopą w dole (% od pięty)" : "Środek ciężkości między stopami w dole",
      sredniaIZakres(z("srodek"), "%"));
    wiersz("Czas w dół / w górę", `${sredniaIZakres(z("zejscie"), " s", 1) ?? "—"} / ${sredniaIZakres(z("wstawanie"), " s", 1) ?? "—"}`);
  } else {
    for (const k of w.zakresy ?? []) {
      const [min, maks] = [liczba(k.min, 0), liczba(k.maks, 0)];
      wiersz(k.nazwa, min === maks ? `${maks}°` : `${min}${k.min < 0 ? " do " : "–"}${maks}°`);
    }
  }
  if (t.rows.length) czesci.push(t);
  if (powt.length > 1) {
    const szczegoly = el("details", "powtorzenia-analizy");
    const lista = el("ol");
    for (const r of powt) {
      lista.append(el("li", "", [
        jest(r.udoDoPoziomu) ? `${klasaGlebokosci(r.udoDoPoziomu)}, udo ${katPoziomu(r.udoDoPoziomu)}` : null,
        jest(r.kolano) ? `kolano ${liczba(r.kolano, 0)}°` : null, jest(r.biodro) ? `biodro ${liczba(r.biodro, 0)}°` : null,
        jest(r.skokowy) ? `skokowy ${liczba(r.skokowy, 0)}°` : null, jest(r.tulow) ? `tułów ${liczba(r.tulow, 0)}°` : null,
      ].filter(Boolean).join(" · ") || "—"));
    }
    szczegoly.append(el("summary", "", w.liczbaPowtorzen > powt.length ? `Powtórzenia (pierwsze ${powt.length} z ${w.liczbaPowtorzen})` : `Powtórzenia (${powt.length})`), lista);
    czesci.push(szczegoly);
  }
  if (w.strona) {
    czesci.push(opisStrony(w));
  }
  return czesci;
}

/** Zdanie o stronie, układzie i ujęciu pod wynikami. */
const opisStrony = (w, zeStrona = true) => el("p", "wskazowka", `${zeStrona ? `Strona ${w.strona === "P" ? "prawa" : "lewa"}, kąty` : "Kąty z przedniej nogi,"} ${w.uklad === "3d" ? "3D (model)" : "2D (obraz)"}${w.ujecie === "przod" ? ", ujęcie z przodu" : w.ujecie === "skos" ? ", ujęcie skośne" : ""}.`);

/**
 * Martwy ciąg, RDL, wykroki, wyciskanie (26.12.2026): miary z profilu
 * ćwiczenia. Na karcie najważniejsze (`tabela.glowne`), reszta — po otwarciu
 * w analizie. Przy zmianie nóg każda noga osobno, bo o porównanie chodzi.
 */
function wynikiMiar(w, profil) {
  const powt = w.powtorzenia ?? [];
  const t = el("table", "tabela-dziennika");
  const wiersz = (etykieta, wartosc) => {
    const r = el("tr");
    r.append(el("td", "", etykieta), el("td", "mono", wartosc));
    t.append(r);
  };
  const nogi = ["L", "P"].filter((n) => powt.some((r) => r.noga === n));
  const miary = miaryProfilu(profil).filter((m) => profil.tabela.glowne.includes(m.klucz) && w.miary.includes(m.klucz))
    .sort((a, b) => profil.tabela.glowne.indexOf(a.klucz) - profil.tabela.glowne.indexOf(b.klucz));
  const wartosc = (r, m) => r.wartosci[w.miary.indexOf(m.klucz)];
  const zNogami = (f) => (nogi.length > 1
    ? nogi.map((n) => `${NAZWA_NOGI[n]}: ${f(powt.filter((r) => r.noga === n)) ?? "—"}`).join(" / ") : f(powt));
  if (nogi.length === 1) wiersz("Przednia noga", NAZWA_NOGI[nogi[0]]);
  if (nogi.length > 1) wiersz("Powtórzenia na nogę", nogi.map((n) => `${NAZWA_NOGI[n]} ${powt.filter((r) => r.noga === n).length}`).join(" / ")
    + (w.liczbaPowtorzen > powt.length ? ` (z pierwszych ${powt.length})` : ""));
  for (const m of miary) wiersz(nazwaMiary(m), zNogami((lista) => sredniaMiary(m, lista.map((r) => wartosc(r, m)))));
  const czasy = profil.tabela.czasy.map((c, i) => [c.nazwa, sredniaIZakres(powt.map((r) => r.czasy[i]), " s", 1)]).filter(([, v]) => v);
  if (czasy.length) wiersz(`Czas: ${czasy.map(([n]) => n).join(" / ")}`, czasy.map(([, v]) => v).join(" / "));
  const czesci = [];
  if (powt.length) czesci.push(t);
  else czesci.push(el("p", "wskazowka", profil.tabela.puste));
  if (powt.length > 1) {
    const szczegoly = el("details", "powtorzenia-analizy");
    const lista = el("ol");
    for (const r of powt) {
      lista.append(el("li", "", [r.noga ? `${NAZWA_NOGI[r.noga]} noga` : null,
        ...miary.filter((m) => jest(wartosc(r, m))).map((m) => `${m.krotko} ${wartoscMiary(m, wartosc(r, m))}`),
        r.bezPowrotu ? "bez opuszczania na filmie" : null].filter(Boolean).join(" · ") || "—"));
    }
    szczegoly.append(el("summary", "", w.liczbaPowtorzen > powt.length ? `Powtórzenia (pierwsze ${powt.length} z ${w.liczbaPowtorzen})` : `Powtórzenia (${powt.length})`), lista);
    czesci.push(szczegoly);
  }
  czesci.push(opisStrony(w, !nogi.length));
  return czesci;
}

/**
 * Analizy biegu przy kliencie (05.12.2026). Trener: nagrywa bieg na bieżni
 * w „Analiza biegu” i zapisuje u klienta. Tu: data, najważniejsze liczby,
 * notatka, film i „🔬 Otwórz w analizie” (liczy wszystko od nowa). Od
 * 25.12.2026 na tej samej liście przysiad i inne ćwiczenia.
 */
export function rysujAnalizy(lista, klientId) {
  const kontener = $("#analizy-biegu");
  kontener.replaceChildren();
  // Klient w adresie — w „Zapisz u klienta” jest od razu wybrany.
  const klient = `klient=${encodeURIComponent(klientId)}`;
  const nowa = el("div", "akcje-nagrania");
  for (const [tekst, href] of [["➕ Nowa analiza ruchu", `/ruch/?${klient}`], ["➕ Nowa analiza biegu", `/ruch/?tryb=bieg&${klient}`]]) {
    const a = el("a", "przycisk", tekst);
    a.href = href;
    nowa.append(a);
  }
  if (!lista.length) {
    kontener.append(el("p", "wskazowka", "Brak zapisanych analiz. Zrób analizę przysiadu, biegu albo innego ćwiczenia i wybierz w niej „Zapisz analizę u klienta”."), nowa);
    return;
  }
  const f = (n, m = 1) => (n === null || n === undefined ? "—" : liczba(n, m));
  const zn = (n) => (n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${liczba(n, 1)}`);
  for (const a of lista) {
    const w = a.wyniki ?? {};
    const j = w.jednostka ?? "cm";
    const k = el("div", "nagranie-trenera analiza-biegu");
    const bieg = a.cwiczenie === "bieg";
    const kg = w.ustawienia?.srodek?.obciazenieKg;
    k.append(el("span", "nazwa-1rm", `${w.nazwa || nazwaRodzaju(a.cwiczenie)} · ${dataKrotko(a.data)}`),
      el("span", "zrodlo-1rm", [kg > 0 ? `${liczba(kg, Number.isInteger(kg) ? 0 : 1)} kg` : null,
        w.liczbaPowtorzen ? `${w.liczbaPowtorzen} ${odmiana(w.liczbaPowtorzen, ["powtórzenie", "powtórzenia", "powtórzeń"])}` : null, w.predkoscKmh ? `${liczba(w.predkoscKmh, 1)} km/h` : null, w.krokow ? `${w.krokow} kroków` : null,
        `${liczba(a.rozmiar / 1048576, 1)} MB`].filter(Boolean).join(" · ")));
    if (a.wyniki && !bieg) {
      k.append(...(PROFIL[a.cwiczenie]?.tabela && w.miary ? wynikiMiar(w, PROFIL[a.cwiczenie]) : wynikiRuchu(w)));
    } else if (a.wyniki) {
      const t = el("table", "tabela-dziennika");
      const wiersz = (etykieta, wartosc) => { const r = el("tr"); r.append(el("td", "", etykieta), el("td", "mono", wartosc)); t.append(r); };
      wiersz("Kadencja", w.kadencja ? `${w.kadencja} kroków/min` : "—");
      wiersz("Podskakiwanie bioder / środka ciężkości / głowy", `${f(w.oscylacjaBioder)} / ${f(w.oscylacjaSrodka)} / ${f(w.oscylacjaGlowy)} ${j}`);
      if (w.wspolczynnikPionowy !== null && w.wspolczynnikPionowy !== undefined) wiersz("Współczynnik pionowy", `${f(w.wspolczynnikPionowy)}%`);
      const L = w.strony?.L ?? {}, P = w.strony?.P ?? {};
      wiersz("Pięta przed linią bioder (L / P)", `${zn(L.pietaPrzedBiodrami)} / ${zn(P.pietaPrzedBiodrami)} ${j}`);
      wiersz("Kąt goleni w kontakcie (L / P)", `${zn(L.katGoleni)}° / ${zn(P.katGoleni)}°`);
      wiersz("Opadanie bioder po kontakcie (L / P)", `${f(L.opadanieBioder)} / ${f(P.opadanieBioder)} ${j}`);
      k.append(t);
    } else {
      k.append(el("p", "wskazowka", "Wyniki nie zostały zapisane — otwórz w analizie i zapisz."));
    }
    if (a.notatka) k.append(el("p", "tresc-notatki", a.notatka));
    const wideo = el("video");
    wideo.controls = true;
    wideo.preload = "metadata";
    wideo.playsInline = true;
    wideo.src = `/api/analizy-biegu/${encodeURIComponent(a.id)}/film`;
    if (a.przygotowywane) {
      /*
       * Film z iPhone'a (HEVC) — do końca przeróbki Edge pokazuje czarny obraz
       * (12.12.2026). Zamiast „odśwież za minutę” — karta sama sprawdza co 15 s
       * i po przeróbce podmienia film.
       */
      const info = el("p", "opis-bloku", "⏳ Serwer przerabia film na format, który pokaże każda przeglądarka (z iPhone'a przychodzi w HEVC) — film pokaże się sam, gdy skończy.");
      k.append(info);
      const sprawdzaj = setInterval(async () => {
        if (!k.isConnected) return clearInterval(sprawdzaj);
        try {
          const b = await api(`/api/analizy-biegu/${encodeURIComponent(a.id)}`);
          if (b.przygotowywane) return;
          clearInterval(sprawdzaj);
          info.remove();
          wideo.src = `/api/analizy-biegu/${encodeURIComponent(a.id)}/film?v=${Date.now()}`;
        } catch { /* spróbuje za chwilę */ }
      }, 15_000);
    }
    const otworz = el("a", "przycisk", bieg ? "🔬 Otwórz w analizie biegu" : "🔬 Otwórz w analizie ruchu");
    otworz.href = bieg ? `/ruch/?tryb=bieg&bieg=${encodeURIComponent(a.id)}` : `/ruch/?analiza=${encodeURIComponent(a.id)}`;
    const usun = el("button", "link", "usuń analizę");
    usun.onclick = async () => {
      if (!confirm("Usunąć tę analizę razem z filmem?")) return;
      try {
        await api(`/api/analizy-biegu/${encodeURIComponent(a.id)}`, { method: "DELETE" });
        k.remove();
      } catch (err) { alert(err.message); }
    };
    const akcje = el("div", "akcje-nagrania");
    akcje.append(otworz, usun);
    k.append(wideo, akcje);
    kontener.append(k);
  }
  kontener.append(nowa);
}
