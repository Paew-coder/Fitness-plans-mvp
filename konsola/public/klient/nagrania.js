/**
 * Rozmowa z trenerem przy ćwiczeniu: uwaga trenera, nagrania klienta, „Nowe
 * od trenera” na górze strony i wejście z powiadomienia. Sam blok „Twoja
 * notatka” — z zapisem notatki — rysuje `notatkaINagrania` w `app.js`.
 */

import { otworz, rysuj, zapiszWidokLokalnie } from "./akcje.js";
import { $, el, numerTygodnia, okienko } from "./pomocnicze.js";
import { TOKEN, ustawBiezacy, ustawWidok, widok } from "./stan.js";

/**
 * Uwaga trenera do ćwiczenia (30.10.2026) — zwinięta, rozwija się dotknięciem.
 * Trener: „na liście i w panelu ma być widoczna — może nie od razu, ale
 * w formie rozwijanej, żeby nie zajmowała dużo miejsca”. Rozwinięta zostaje
 * rozwinięta, gdy lista się przerysuje (po każdej ocenie i serii) — i ta sama
 * na liście i w panelu, do zamknięcia aplikacji. Tekst trenera nie idzie przez
 * słownik (`translate="no"`): w planie po angielsku przychodzi z serwera
 * już przetłumaczony.
 */
const otwarteUwagi = new Set();
export function uwagaTrenera(c) {
  if (!c?.uwaga?.length) return null;
  const blok = el("details", "uwaga-trenera");
  blok.open = otwarteUwagi.has(c.positionId);
  blok.ontoggle = () => (blok.open ? otwarteUwagi.add(c.positionId) : otwarteUwagi.delete(c.positionId));
  blok.append(el("summary", "", "Uwaga trenera"));
  const tresc = el("div", "uwaga-tresc");
  tresc.setAttribute("translate", "no");
  for (const linia of c.uwaga) tresc.append(el("p", "", linia));
  blok.append(tresc);
  return blok;
}

/** Notatki rozwinięte przez klienta — `<ćwiczenie>/<tydzień>`, do zamknięcia aplikacji. */
export const otwarteNotatki = new Set();

/*
 * Nowe od trenera (29.11.2026). Trener: „klient powinien dostawać
 * powiadomienie o tym, że trener dodał komentarz do filmu”. Na górze
 * aplikacji karta z odpowiedzią, której klient jeszcze nie oglądał
 * (`odpowiedzData` nowsza niż zapamiętana na tym telefonie); „Zobacz”
 * otwiera trening z tym ćwiczeniem i rozwija notatkę z nagraniem.
 */
const KLUCZ_OBEJRZANYCH = `obejrzane-${TOKEN}`;
let obejrzane = (() => {
  try { return JSON.parse(localStorage.getItem(KLUCZ_OBEJRZANYCH) ?? "{}") ?? {}; } catch { return {}; }
})();
export const nowaOdpowiedz = (n) => Boolean(n.odpowiedzData && n.odpowiedzData > (obejrzane[n.id] ?? ""));
export function oznaczObejrzane(n) {
  if (!n.odpowiedzData) return;
  obejrzane[n.id] = n.odpowiedzData;
  try { localStorage.setItem(KLUCZ_OBEJRZANYCH, JSON.stringify(obejrzane)); } catch { /* do zamknięcia aplikacji */ }
}
/** Nagrania z odpowiedzią i odpowiedź na notatkę — wszystko „od trenera” przy ćwiczeniu w tygodniu. */
export function pozycjeOdTrenera(c, tydzien) {
  return [...(c.nagrania ?? []),
    ...(c.notatkaOdpowiedz ? [{ id: `notatka-${c.positionId}-${tydzien}`, odpowiedzData: c.notatkaOdpowiedz.data, rodzaj: "notatka" }] : [])];
}
function noweOdTrenera() {
  const lista = [];
  for (const t of widok?.tygodnie ?? []) {
    for (const d of t.dni) {
      for (const c of d.cwiczenia) {
        for (const n of pozycjeOdTrenera(c, t.tydzien)) {
          if (n.id === otwieraneNagranie || nowaOdpowiedz(n)) lista.push({ t, d, c, n });
        }
      }
    }
  }
  return lista.sort((a, b) => (b.n.odpowiedzData ?? "").localeCompare(a.n.odpowiedzData ?? ""));
}
function pokazNagranie({ t, d, c, n }) {
  oznaczObejrzane(n);
  ustawBiezacy({ tydzien: t.tydzien, dzien: d.dzien });
  otwarteNotatki.add(`${c.positionId}/${t.tydzien}`);
  otworz("#ekran-trening");
  requestAnimationFrame(() => {
    document.querySelector(`details.notatka-klienta[data-klucz="${CSS.escape(`${c.positionId}/${t.tydzien}`)}"]`)
      ?.scrollIntoView({ block: "center" });
  });
  rysujNoweOdTrenera();
}
export function rysujNoweOdTrenera() {
  const karta = $("#nowe-od-trenera");
  const lista = widok ? noweOdTrenera().filter(({ n }) => nowaOdpowiedz(n)) : [];
  karta.classList.toggle("ukryty", !lista.length);
  if (!lista.length) return karta.replaceChildren();
  const { t, c, n } = lista[0];
  const opis = el("span", "nowe-opis");
  opis.append(el("strong", "", "💬 Nowe od trenera"),
    el("span", "", n.rodzaj === "notatka" ? "Odpowiedź na Twoją notatkę:" : "Odpowiedź na Twoje nagranie:"));
  // Nazwa ćwiczenia bez tłumaczenia, „tydzień N” — po angielsku też.
  const gdzie = el("span", "nowe-gdzie");
  const nazwa = el("span", "", c.nazwa);
  nazwa.setAttribute("translate", "no");
  gdzie.append(nazwa, el("span", "", ` · tydzień ${numerTygodnia(t)}`));
  opis.append(gdzie);
  if (lista.length > 1) opis.append(el("span", "drobne", `i jeszcze ${lista.length - 1}`));
  const zobacz = el("button", "glowny maly", "Zobacz");
  zobacz.onclick = () => pokazNagranie(lista[0]);
  karta.replaceChildren(opis, zobacz);
}

/**
 * Wejście z powiadomienia: `/k/<token>?nagranie=<id>` — od razu to ćwiczenie.
 * Raz; potem adres bez parametru, żeby odświeżenie nie skakało.
 */
let otwieraneNagranie = new URLSearchParams(location.search).get("nagranie");
export function otworzNagranieZAdresu() {
  if (!otwieraneNagranie || !widok) return;
  const cel = noweOdTrenera().find(({ n }) => n.id === otwieraneNagranie);
  otwieraneNagranie = null;
  history.replaceState(null, "", location.pathname);
  if (cel) pokazNagranie(cel);
}

export function komunikatNagrania(p, tekst) {
  p.textContent = tekst;
  p.classList.remove("ukryty");
}

/** Jedno nagranie: odtwarzacz, komentarz i ocena trenera, usunięcie. */
export function kartaNagrania(n) {
  const k = el("div", "nagranie-klienta");
  const wideo = el("video");
  wideo.controls = true;
  wideo.preload = "metadata";
  wideo.playsInline = true;
  wideo.src = `/api/klient/${TOKEN}/nagranie?id=${encodeURIComponent(n.id)}`;
  k.append(wideo);
  if (n.ocena || n.komentarz) {
    const kom = el("div", `komentarz-trenera ${n.ocena === "technika OK" ? "ok" : n.ocena ? "popraw" : ""}`);
    kom.append(el("strong", "", n.ocena ? `Trener: ${n.ocena === "technika OK" ? "✓ technika OK" : "△ do poprawy"}` : "Trener:"));
    if (n.komentarz) {
      const t = el("p", "", n.komentarz);
      t.setAttribute("translate", "no");
      kom.append(t);
    }
    k.append(kom);
  }
  // Zdjęcia z zaznaczeniami i filmy od trenera w odpowiedzi (29.11.2026).
  if (n.odpowiedzi?.length) {
    const odp = el("div", "komentarz-trenera odpowiedzi-trenera");
    odp.append(el("strong", "", "Od trenera:"));
    for (const o of n.odpowiedzi) {
      const adres = `/api/klient/${TOKEN}/odpowiedz?id=${encodeURIComponent(o.id)}`;
      if (o.typ.startsWith("image/")) {
        const a = el("a");
        a.href = adres;
        a.target = "_blank";
        a.rel = "noopener";
        const img = el("img");
        img.src = adres;
        img.alt = "Zaznaczenia trenera";
        img.loading = "lazy";
        a.append(img);
        odp.append(a);
      } else {
        const v = el("video");
        v.controls = true;
        v.preload = "metadata";
        v.playsInline = true;
        v.src = adres;
        odp.append(v);
      }
    }
    k.append(odp);
  }
  if (!n.ocena && !n.komentarz && !n.odpowiedzi?.length) {
    k.append(el("p", "drobne", "Trener jeszcze nie skomentował."));
  }
  const usun = el("button", "poboczny maly", "Usuń nagranie");
  usun.onclick = async () => {
    const tak = await okienko({ tytul: "Usunąć nagranie?", akapity: ["Trener też przestanie je widzieć."],
      tak: "Usuń", nie: "Zostaw" });
    if (!tak) return;
    try {
      const odp = await fetch(`/api/klient/${TOKEN}/nagranie?id=${encodeURIComponent(n.id)}`, { method: "DELETE" });
      if (!odp.ok) throw new Error();
      const nowy = await odp.json();
      if (nowy?.tygodnie) { ustawWidok(nowy); zapiszWidokLokalnie(); }
      rysuj();
    } catch {
      alert("Nie udało się usunąć — sprawdź zasięg i spróbuj jeszcze raz.");
    }
  };
  k.append(usun);
  return k;
}

/** Wysłanie nagrania: długość i rozmiar sprawdzone przed wysłaniem, pasek postępu. */
export async function wyslijNagranieKlienta(c, tydzien, plikWideo, postep) {
  const { maksS, maksMB } = widok.nagrania;
  if (plikWideo.size > maksMB * 1024 * 1024) {
    komunikatNagrania(postep, `Nagranie jest za duże (najwięcej ${maksMB} MB). Nagraj krótszy fragment — do ${maksS} s.`);
    return;
  }
  const dlugosc = await new Promise((gotowe) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { gotowe(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => gotowe(null);
    v.src = URL.createObjectURL(plikWideo);
  });
  if (dlugosc && Number.isFinite(dlugosc) && dlugosc > maksS + 2) {
    komunikatNagrania(postep, `Nagranie trwa ${Math.round(dlugosc)} s — najwyżej ${maksS} s. Przytnij je w galerii telefonu.`);
    return;
  }
  const adres = `/api/klient/${TOKEN}/nagranie?planId=${encodeURIComponent(widok.planId)}`
    + `&positionId=${encodeURIComponent(c.positionId)}&tydzien=${tydzien}`;
  komunikatNagrania(postep, "Wysyłam… 0%");
  const xhr = new XMLHttpRequest();
  xhr.open("POST", adres);
  xhr.setRequestHeader("content-type", plikWideo.type || "video/mp4");
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) postep.textContent = `Wysyłam… ${Math.round((e.loaded / e.total) * 100)}%`;
  };
  xhr.onload = () => {
    let odp = null;
    try { odp = JSON.parse(xhr.responseText); } catch { /* nie JSON */ }
    if (xhr.status >= 200 && xhr.status < 300 && odp?.tygodnie) {
      ustawWidok(odp);
      zapiszWidokLokalnie();
      otwarteNotatki.add(`${c.positionId}/${tydzien}`);
      rysuj();
    } else {
      komunikatNagrania(postep, odp?.blad ?? "Nie udało się wysłać nagrania. Spróbuj jeszcze raz.");
    }
  };
  xhr.onerror = () => komunikatNagrania(postep, "Nie udało się wysłać — sprawdź zasięg i spróbuj jeszcze raz.");
  xhr.send(plikWideo);
}
