/**
 * Zakładka „Ćwiczenie” w profilu klienta: jedno ćwiczenie cykl po cyklu.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, dataKrotko, el, liczba, RZYMSKIE } from "./wspolne.js";
import { kartoteka } from "./stan.js";
import { pokazZakladke } from "./nawigacja.js";
import { cyklNazwa, kgKrotko, opisSerii } from "./opis-cwiczenia.js";

$("#do-historii-cwiczenia").onclick = () => otworzHistorieCwiczenia(cwiczenieHistorii);

/*
 * Historia ćwiczenia (18.12.2026). Trener: „opcja sprawdzenia historii danego
 * ćwiczenia — w jasny i przejrzysty sposób: powtórzenia / serie / ciężar
 * w danym dniu treningowym, w danym planie, łatwo porównać z kolejnym planem,
 * gdzie jest kontynuacja; do tego, jak zmieniał się 1RM”. Liczy serwer
 * (`historiaCwiczenia` w profil-klienta.ts) — tu wykres 1RM i cykle obok siebie.
 */
let cwiczenieHistorii = null;
export function otworzHistorieCwiczenia(cwiczenieId) {
  cwiczenieHistorii = cwiczenieId;
  pokazZakladke("cwiczenie");
  $("#zakladki-profilu").scrollIntoView({ block: "start", behavior: "smooth" });
}
export async function pokazHistorieCwiczenia() {
  const lista = kartoteka?.cwiczeniaPlanow ?? [];
  const wybor = $("#wybor-cwiczenia-historii");
  const kontener = $("#historia-cwiczenia");
  if (!lista.length) {
    wybor.replaceChildren();
    kontener.replaceChildren(el("p", "wskazowka", "Ten klient nie ma jeszcze żadnego ćwiczenia w planach."));
    return;
  }
  if (!lista.some((c) => c.cwiczenieId === cwiczenieHistorii)) cwiczenieHistorii = lista[0].cwiczenieId;
  wybor.replaceChildren(...lista.map((c) => {
    const o = new Option(`${c.nazwa} · ${c.cykle.length === 1 ? "cykl" : "cykle"} ${[...c.cykle].sort((a, b) => a - b).map(cyklNazwa).join(", ")}`, c.cwiczenieId);
    o.selected = c.cwiczenieId === cwiczenieHistorii;
    return o;
  }));
  kontener.replaceChildren(el("p", "wskazowka", "Wczytuję…"));
  const id = cwiczenieHistorii;
  try {
    const h = await api(`/api/klienci/${kartoteka.klient.id}/cwiczenie/${encodeURIComponent(id)}`);
    if (id !== cwiczenieHistorii) return;
    rysujHistorieCwiczenia(h);
  } catch (err) {
    kontener.replaceChildren(el("p", "blad", err.message));
  }
}
$("#wybor-cwiczenia-historii").onchange = (e) => { cwiczenieHistorii = e.target.value; pokazHistorieCwiczenia(); };

/** „Skąd ten ciężar” — 1RM tego tygodnia × % z tabeli RPE × mnożnik z ocen → zaokrąglenie. */
function skadCiezar(p) {
  if (!p) return "";
  if (p.nadpisany) return "ciężar wpisany ręcznie";
  // Widełki (26.12.2026): z wyniku klienta, nie z 1RM.
  if (p.widelki && !p.widelki.od1RM) {
    const w = p.widelki;
    const powod = { gora: `wszystkie serie po ${w.do}`, "pierwsza seria": `pierwsza seria ${w.zPierwszej}`,
      "za trudne": "drugi raz „za trudne”", trener: "wpis trenera" }[w.powod] ?? (w.zTygodnia ? null : "ciężar startowy");
    return `widełki ${w.od}–${w.do}${w.zTygodnia ? ` · z T${w.zTygodnia}` : ""}${powod ? `: ${powod}` : ""}`;
  }
  if (p.zrodlo) return `ciężar z T${p.zrodlo.tydzien} (${p.zrodlo.kto === "klient" ? "wybór klienta" : "wpis trenera"})`;
  if (p.ciezar === null || !p.oneRM || !p.procent1RM) return p.ciezarOpis || "";
  const surowy = p.oneRM * (p.procent1RM / 100) * (p.mnoznik ?? 1);
  return `${kgKrotko(p.oneRM)} × ${liczba(p.procent1RM, 1).replace(",0", "")}%`
    + (p.mnoznik && p.mnoznik !== 1 ? ` × ${liczba(p.mnoznik, 2)} (oceny i zmiany ciężaru)` : "")
    + ` = ${liczba(surowy, 1)} → ${kgKrotko(p.ciezar)}`
    + (p.zmianaPoOcenie ? " · krok po ocenie" : "")
    + (p.widocznyPostep ? " · +skok, bo zaokrąglenie zjadło postęp" : "");
}

function rysujHistorieCwiczenia(h) {
  const kontener = $("#historia-cwiczenia");
  kontener.replaceChildren();
  if (!h.cykle.length) {
    kontener.append(el("p", "wskazowka", "To ćwiczenie nie stoi w żadnym planie tego klienta."));
    return;
  }

  // Podsumowanie 1RM cykl po cyklu.
  const podsumowanie = el("div", "podsumowanie-historii-cwiczenia");
  for (const c of h.cykle) {
    const k = el("div", "kafelek-cyklu-cwiczenia");
    k.append(el("strong", "", `${cyklNazwa(c.wersja)}${c.tytul ? ` · ${c.tytul}` : ""}`),
      el("span", "", c.oneRMPlanu ? `1RM w planie ${kgKrotko(c.oneRMPlanu)} kg` : "bez 1RM w planie"),
      el("span", "wskazowka", c.najlepszyBezRPE ? `najlepszy z treningów ~${kgKrotko(c.najlepszyBezRPE)} kg` : "bez serii z ciężarem"));
    podsumowanie.append(k);
  }
  kontener.append(podsumowanie);

  // Wykres 1RM: trening po treningu — z planu (z niego liczą się ciężary) i szacunki.
  const punkty = [];
  for (const c of h.cykle) {
    for (const poz of c.pozycje) {
      for (const t of poz.tygodnie) {
        if (!t.zrobione) continue;
        punkty.push({ wersja: c.wersja, etykieta: `${cyklNazwa(c.wersja)} T${t.tydzien}`, data: t.zrobione.data,
          plan: t.plan?.oneRM ?? null, bez: t.zrobione.oneRM ?? null, z: t.zrobione.oneRMzRPE ?? null });
      }
    }
  }
  punkty.sort((a, b) => a.data.localeCompare(b.data));
  if (punkty.some((p) => p.bez || p.plan)) kontener.append(wykres1RMcwiczenia(punkty));

  kontener.append(el("p", "opis-bloku",
    "Plan — tak, jak stoi teraz (po ocenach i zmianach). Pod ciężarem: skąd się wziął — 1RM tego tygodnia × % z tabeli RPE "
    + "× mnożnik z ocen klienta (każde „za łatwe” +5%, „za trudne” −5%, w cyklu), potem zaokrąglenie do skoku. "
    + "Bez oceny liczy się zmiana ciężaru: seria cięższa z pełnymi powtórzeniami (albo mocniejsza po przeliczeniu na powtórzenia z planu, np. 120 × 4 zamiast 100 × 5) ≈ „za łatwe”, lżejsza ≈ „za trudne” — "
    + "jeden sygnał na trening; gdy trening już zmienił 1RM w tę stronę („w 1RM”), mnożnik go nie dokłada. "
    + "Szacunek 1RM z treningu: bez RPE (seria jak do upadku, jak „Progress 1RM”) / z RPE planu przesuniętym oceną "
    + "(jak propozycja 1RM do następnego cyklu)."));

  // Cykle obok siebie — te same tygodnie w tych samych wierszach.
  const siatka = el("div", "siatka-historii-cwiczenia");
  for (const c of h.cykle) {
    const karta = el("section", "karta-historii-cwiczenia");
    const naglowek = el("div", "naglowek-karty-historii");
    naglowek.append(el("h3", "", `Plan ${cyklNazwa(c.wersja)}${c.tytul ? ` · ${c.tytul}` : ""}`),
      el("span", `odznaka ${c.status === "wysłany" ? "wyslany" : c.status === "szkic" ? "szkic" : ""}`, c.status));
    karta.append(naglowek);
    if (c.dataStartu) karta.append(el("p", "wskazowka", `start ${dataKrotko(c.dataStartu)}`));
    if (c.status !== "zakończony") karta.append(panelZmiany1RM(c, h.cwiczenieId));
    for (const poz of c.pozycje) {
      karta.append(el("h4", "", `Dzień ${RZYMSKIE[poz.dzien - 1] ?? poz.dzien} · ${poz.lp}`));
      const tabela = el("table", "tabela-historii-cwiczenia");
      const gl = el("tr");
      for (const n of ["T", "Plan", "Zrobione", "Ocena"]) gl.append(el("th", "", n));
      tabela.append(gl);
      for (const t of poz.tygodnie) {
        const w = el("tr", t.zrobione ? "" : "bez-wpisu");
        w.append(el("td", "tydzien", `T${t.tydzien}${t.rodzaj ? ` ${t.rodzaj}` : ""}`));
        const plan = el("td", "plan");
        if (t.plan) {
          plan.append(el("div", "mono", `${t.plan.serie} × ${t.plan.widelki ? `${t.plan.widelki.od}–${t.plan.widelki.do}` : t.plan.powtorzenia}${t.plan.rpe ? ` @${liczba(t.plan.rpe, 1).replace(",0", "")}` : ""}`
            + `${t.plan.ciezar !== null ? ` · ${kgKrotko(t.plan.ciezar)} kg` : ""}`));
          const skad = skadCiezar(t.plan);
          if (skad) plan.append(el("div", "skad-ciezar", skad));
        } else plan.append(el("div", "wskazowka", `w planie: ${t.innePlanu ?? "—"}`));
        if (t.topSet) plan.append(el("div", "drobne-ts", `TOP SET @${liczba(t.topSet.rpe ?? 0, 1).replace(",0", "")}`
          + `${t.topSet.ciezar ? ` · ${kgKrotko(t.topSet.ciezar)} kg` : ""}`));
        const zrobione = el("td", "zrobione");
        if (t.zrobione) {
          zrobione.append(el("div", "mono", opisSerii(t.zrobione.serie) || "sama ocena"));
          if (t.zrobione.roznica) zrobione.append(el("span", `znacznik-roznicy ${t.zrobione.roznica === "lżej" ? "lzej" : "ciezej"}`, t.zrobione.roznica));
          const meta = [dataKrotko(t.zrobione.data),
            t.zrobione.oneRM ? `1RM ~${kgKrotko(t.zrobione.oneRM)}${t.zrobione.oneRMzRPE ? ` / ${kgKrotko(t.zrobione.oneRMzRPE)}` : ""} kg` : null]
            .filter(Boolean).join(" · ");
          zrobione.append(el("div", "skad-ciezar", meta));
          if (t.topSet?.kg) zrobione.append(el("div", "drobne-ts", `TOP SET ${kgKrotko(t.topSet.kg)} kg${t.topSet.feedback ? ` · ${t.topSet.feedback}` : ""}`));
        } else if (t.inneZrobione) {
          zrobione.append(el("div", "wskazowka", `zrobił: ${t.inneZrobione}`));
        } else zrobione.append(el("span", "wskazowka", "—"));
        const fb = t.zrobione?.feedback ?? null;
        // Bez oceny klienta — sygnał z ciężaru (cięższa / lżejsza seria) liczy się jak ocena.
        const odczucie = fb ?? t.sygnal ?? null;
        const ocena = el("td", `ocena-dziennika ${odczucie === "za trudne" ? "trudne" : odczucie === "za łatwe" ? "latwe" : ""}`,
          fb ?? (t.sygnal ? `≈ ${t.sygnal}` : "—"));
        if (!fb && t.sygnal) {
          ocena.title = t.sygnal === "za łatwe" ? "Bez oceny — seria cięższa niż w planie, z pełnymi powtórzeniami albo mocniejsza po przeliczeniu na powtórzenia z planu; liczy się jak „za łatwe”."
            : "Bez oceny — seria lżejsza niż w planie; liczy się jak „za trudne”.";
        }
        if (t.wliczoneW1RM && (fb ?? t.sygnal) === t.wliczoneW1RM) {
          ocena.append(el("div", "skad-ciezar", "w 1RM"));
          ocena.title = "Ten trening już zmienił 1RM w tę stronę — ocena nie dokłada drugi raz mnożnika.";
        }
        w.append(plan, zrobione, ocena);
        tabela.append(w);
      }
      const przewijanie = el("div", "przewijanie-tabeli");
      przewijanie.append(tabela);
      karta.append(przewijanie);
    }
    siatka.append(karta);
  }
  kontener.append(siatka);
}

/*
 * Zmiana ciężarów od następnego treningu (18.12.2026). Trener: „jak widzę coś
 * takiego w historii ćwiczenia i chciałbym zwiększyć mu ciężary w obecnym
 * planie — np. wszystkie dni w 9.0 o 2,5 kg”. „+2,5 kg” liczy serwer: najmniejsze
 * 1RM, przy którym każdy niezrobiony tydzień idzie co najmniej o 2,5 kg w górę.
 * Podgląd „było → będzie”, zrobione tygodnie bez zmian.
 */
function panelZmiany1RM(c, cwiczenieId) {
  const blok = el("details", "zmien-ciezary");
  blok.append(el("summary", "", `⬆⬇ Zmień ciężary od następnego treningu${c.oneRMPlanu ? ` · 1RM ${kgKrotko(c.oneRMPlanu)} kg` : ""}`));
  const przyciski = el("div", "przyciski-zmiany-1rm");
  const pole = el("input");
  pole.type = "number"; pole.step = "0.1"; pole.min = "1"; pole.inputMode = "decimal";
  pole.placeholder = "1RM"; pole.setAttribute("aria-label", "Nowe 1RM w kg");
  if (c.oneRMPlanu) pole.value = String(c.oneRMPlanu);
  const podglad = el("div", "podglad-zmiany-1rm");
  const stan = el("p", "wskazowka", "Wybierz, o ile zmienić ciężary, albo wpisz nowe 1RM.");
  const zatwierdzEtykieta = el("label", "zatwierdz-1rm");
  const zatwierdz = el("input");
  zatwierdz.type = "checkbox"; zatwierdz.checked = true;
  zatwierdzEtykieta.append(zatwierdz, " klient zobaczy od razu");
  const zapisz = el("button", "glowny", "Zapisz nowe ciężary");
  zapisz.disabled = true;
  let biezace = null;
  let zmianaKg = null;   // „+2,5 kg” — przy widełkach idzie wprost w ciężar
  const pokaz = async (cialo) => {
    stan.textContent = "Liczę…";
    try {
      const p = await api(`/api/plany/${c.planId}/1rm-podglad`, { method: "POST", body: { cwiczenieId, ...cialo } });
      biezace = p.oneRM;
      zmianaKg = cialo.kg ?? null;
      const wWidelkach = p.wiersze.some((w) => w.widelki);
      const zmianaCiezaru = p.wiersze.some((w) => !w.zrobiony && w.po !== w.przed);
      if (p.oneRM > 0) pole.value = String(p.oneRM);
      podglad.replaceChildren();
      const tabela = el("table", "tabela-historii-cwiczenia");
      const gl = el("tr");
      for (const n of ["T", "Gdzie", "Było", "Będzie"]) gl.append(el("th", "", n));
      tabela.append(gl);
      for (const w of p.wiersze) {
        const r = el("tr", w.zrobiony ? "bez-wpisu" : "");
        const roznica = w.przed !== null && w.po !== null ? w.po - w.przed : 0;
        r.append(el("td", "tydzien", `T${w.tydzien}${w.zrobiony ? " ✓" : ""}`),
          el("td", "", `Dzień ${RZYMSKIE[w.dzien - 1] ?? w.dzien} · ${w.lp}`),
          el("td", "mono", w.przed !== null ? `${kgKrotko(w.przed)} kg` : "—"),
          el("td", `mono ${roznica > 0 ? "wzrost" : roznica < 0 ? "spadek" : ""}`,
            w.zrobiony ? "zrobione — bez zmian" : w.po !== null ? `${kgKrotko(w.po)} kg${roznica ? ` (${roznica > 0 ? "+" : ""}${kgKrotko(roznica)})` : ""}` : "—"));
        tabela.append(r);
      }
      podglad.append(tabela);
      stan.textContent = (wWidelkach && p.oneRM === p.oneRMTeraz
        ? (zmianaCiezaru ? "Ćwiczenie idzie widełkami: nowy ciężar wpisze się w najbliższy niezrobiony tydzień, dalej decyduje wynik klienta. 1RM bez zmian."
          : "Ćwiczenie idzie widełkami — samo 1RM nie zmienia ciężaru. Użyj „+2,5 kg” albo wpisz ciężar w tabeli planu.")
        : `1RM ${kgKrotko(p.oneRMTeraz)} → ${kgKrotko(p.oneRM)} kg. Zrobione tygodnie zostają przy starym 1RM.`)
        + (p.czekajaInneZmiany ? " W tym planie czekają już inne Twoje zmiany — tę zatwierdzisz razem z nimi w planie." : "");
      zatwierdzEtykieta.classList.toggle("ukryty", !!p.czekajaInneZmiany || c.status === "szkic");
      zapisz.disabled = wWidelkach && p.oneRM === p.oneRMTeraz ? !zmianaCiezaru : !(p.oneRM > 0) || p.oneRM === p.oneRMTeraz;
    } catch (err) {
      stan.textContent = err.message;
      zapisz.disabled = true;
    }
  };
  for (const kg of [-2.5, 2.5, 5]) {
    const b = el("button", "", `${kg > 0 ? "+" : "−"}${kgKrotko(Math.abs(kg))} kg`);
    b.type = "button";
    b.title = `Każdy niezrobiony tydzień ${kg > 0 ? "co najmniej o" : "o"} ${kgKrotko(Math.abs(kg))} kg ${kg > 0 ? "w górę" : "w dół"}`;
    b.onclick = () => pokaz({ kg });
    przyciski.append(b);
  }
  const pokazPole = el("button", "link", "pokaż dla tego 1RM");
  pokazPole.type = "button";
  pokazPole.onclick = () => pokaz({ oneRM: Number(String(pole.value).replace(",", ".")) });
  pole.onkeydown = (e) => { if (e.key === "Enter") pokazPole.click(); };
  const wpis = el("label", "wpis-1rm");
  wpis.append("albo 1RM ", pole, " kg ", pokazPole);
  przyciski.append(wpis);
  zapisz.onclick = async () => {
    if (!biezace && !zmianaKg) return;
    zapisz.disabled = true;
    try {
      const r = await api(`/api/plany/${c.planId}/1rm-od-teraz`, { method: "POST",
        body: { cwiczenieId, oneRM: biezace, kg: zmianaKg, zatwierdz: zatwierdz.checked } });
      const info = r.zatwierdzone ? "Zapisane — klient widzi nowe ciężary."
        : r.czeka ? "Zapisane — zmiana czeka na zatwierdzenie w planie (klient widzi jeszcze stare ciężary)."
          : "Zapisane.";
      await pokazHistorieCwiczenia();
      const nowy = document.querySelector(".zmien-ciezary > .wskazowka");
      if (nowy) nowy.textContent = info;
      document.querySelector(".zmien-ciezary")?.setAttribute("open", "");
    } catch (err) {
      stan.textContent = err.message;
      zapisz.disabled = false;
    }
  };
  const akcje = el("div", "akcje-zmiany-1rm");
  akcje.append(zatwierdzEtykieta, zapisz);
  blok.append(przyciski, stan, podglad, akcje);
  return blok;
}

/** Wykres 1RM ćwiczenia: z planu (schodki), szacunek bez RPE i z RPE — trening po treningu. */
function wykres1RMcwiczenia(punkty) {
  const NS = "http://www.w3.org/2000/svg";
  const W = 720, H = 220, L = 46, P = 12, G = 16, D = 34;
  const wartosci = punkty.flatMap((p) => [p.plan, p.bez, p.z]).filter((v) => v);
  let min = Math.min(...wartosci), max = Math.max(...wartosci);
  if (max - min < 10) { const s = (max + min) / 2; min = s - 5; max = s + 5; }
  const zapas = (max - min) * 0.08;
  min -= zapas; max += zapas;
  const x = (i) => L + (punkty.length === 1 ? (W - L - P) / 2 : ((W - L - P) * i) / (punkty.length - 1));
  const y = (v) => G + (H - G - D) * (1 - (v - min) / (max - min));
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "wykres-1rm-cwiczenia");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "1RM trening po treningu");
  const dodaj = (tag, atr, tekst) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(atr)) e.setAttribute(k, v);
    if (tekst !== undefined) e.textContent = tekst;
    svg.append(e);
    return e;
  };
  // Siatka: 4 poziomy.
  for (let k = 0; k <= 3; k++) {
    const v = min + ((max - min) * k) / 3;
    dodaj("line", { x1: L, x2: W - P, y1: y(v), y2: y(v), class: "siatka" });
    dodaj("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", class: "os" }, kgKrotko(v));
  }
  // Granice cykli.
  punkty.forEach((p, i) => {
    if (i === 0 || punkty[i - 1].wersja !== p.wersja) {
      const gx = i === 0 ? x(0) : (x(i) + x(i - 1)) / 2;
      if (i > 0) dodaj("line", { x1: gx, x2: gx, y1: G - 6, y2: H - D + 4, class: "granica-cyklu" });
      dodaj("text", { x: i === 0 ? gx : gx + 4, y: H - 8, class: "os etykieta-cyklu" }, cyklNazwa(p.wersja));
    }
  });
  const linia = (klucz, klasa, schodki = false) => {
    let d = "", poprzedni = null;
    punkty.forEach((p, i) => {
      const v = p[klucz];
      if (!v) { poprzedni = null; return; }
      if (poprzedni === null) d += `M${x(i)},${y(v)}`;
      else if (schodki) d += `H${x(i)}V${y(v)}`;
      else d += `L${x(i)},${y(v)}`;
      poprzedni = v;
    });
    if (d) dodaj("path", { d, class: `seria ${klasa}` });
    punkty.forEach((p, i) => {
      if (!p[klucz]) return;
      const k = dodaj("circle", { cx: x(i), cy: y(p[klucz]), r: schodki ? 2.5 : 4, class: `punkt ${klasa}` });
      const t = document.createElementNS(NS, "title");
      t.textContent = `${p.etykieta} (${dataKrotko(p.data)}): ${kgKrotko(p[klucz])} kg`;
      k.append(t);
    });
  };
  linia("plan", "plan", true);
  linia("z", "z-rpe");
  linia("bez", "bez-rpe");
  const opak = el("div", "wykres-historii-cwiczenia");
  const legenda = el("div", "legenda-historii-cwiczenia");
  for (const [klasa, tekst] of [["plan", "1RM w planie (z niego ciężary)"], ["bez-rpe", "szacunek z treningu, bez RPE"], ["z-rpe", "szacunek z RPE planu i oceną"]]) {
    const s = el("span", "");
    s.append(el("i", `znak-serii ${klasa}`), tekst);
    legenda.append(s);
  }
  opak.append(svg, legenda);
  return opak;
}
