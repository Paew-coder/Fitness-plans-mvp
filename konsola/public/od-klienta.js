/**
 * Notatki i nagrania od klienta w jego profilu, z odpowiedzią trenera.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, dataKrotko, el, liczba, RZYMSKIE } from "./wspolne.js";
import { kartoteka } from "./stan.js";
import { otworzRysownik, wyslijOdpowiedz } from "./rysownik.js";

/**
 * Notatki i nagrania klienta (29.11.2026). Trener: „w konsoli muszę widzieć,
 * jakie notatki, przy jakim ćwiczeniu i w którym tygodniu klient dodał”,
 * a przy nagraniu „dodać komentarz / ocenić”. Od najnowszych; nagranie
 * z odtwarzaczem, oceną i komentarzem, który klient zobaczy pod ćwiczeniem.
 */
const OCENY_NAGRAN = ["technika OK", "do poprawy"];
export function rysujOdKlienta(od) {
  const kontener = $("#od-klienta");
  kontener.replaceChildren();
  const notatki = od?.notatki ?? [];
  const nagrania = od?.nagrania ?? [];
  if (!notatki.length && !nagrania.length) {
    kontener.append(el("p", "wskazowka", kartoteka?.klient?.nagrania
      ? "Klient nie dodał jeszcze notatek ani nagrań."
      : "Klient nie dodał jeszcze notatek. Nagrania włączysz przyciskiem „🎥 Nagrania” u góry."));
    return;
  }
  const gdzie = (x) => `${x.nazwaPlanu ?? `${x.wersja}.0`} · T${x.numer}${x.dzien ? ` · dzień ${RZYMSKIE[x.dzien - 1] ?? x.dzien}` : ""}`
    + `${x.lp ? ` · ${x.lp}` : ""}`;
  if (nagrania.length) {
    kontener.append(el("p", "etykieta-sekcji", `Nagrania (${nagrania.length})`));
    kontener.append(el("p", "opis-bloku",
      "Usuwają się same po 90 dniach bez wysłanego planu i bez aktywności klienta (koniec współpracy) — tak mówi polityka prywatności."));
    // Powiadomienia na telefon klienta (29.11.2026).
    kontener.append(el("p", "opis-bloku", kartoteka?.klient?.powiadomienia
      ? "🔔 Klient ma włączone powiadomienia — o Twoim komentarzu, ocenie, zdjęciu albo filmie dowie się na telefonie (po ok. 30 s, kilka zmian naraz = jedno powiadomienie)."
      : "🔕 Klient nie ma włączonych powiadomień — Twoją odpowiedź zobaczy po otwarciu aplikacji (na górze „Nowe od trenera”). Powiadomienia włącza u siebie: Więcej → Powiadomienia."));
    for (const n of nagrania) kontener.append(kartaNagraniaTrenera(n, gdzie(n)));
  }
  if (notatki.length) {
    kontener.append(el("p", "etykieta-sekcji", `Notatki (${notatki.length})`));
    const przejrzane = kartoteka?.klient?.przejrzaneOdKlienta ?? "";
    for (const n of notatki) {
      const w = el("div", "wiersz-notatki-klienta");
      const nowa = n.data > przejrzane;
      w.append(el("span", "nazwa-1rm", `${nowa ? "🆕 " : ""}${n.nazwa}`), el("span", "zrodlo-1rm", `${gdzie(n)} · ${dataKrotko(n.data)}${nowa ? " · nowa" : ""}`),
        el("p", "tresc-notatki", n.tekst));
      w.append(odpowiedzNaNotatke(n));
      kontener.append(w);
    }
  }
}

/**
 * Odpowiedź na notatkę klienta (11.12.2026). Trener: „możemy dodać możliwość
 * odpowiadania na komentarze / notatki klientów?”. Klient widzi ją pod
 * ćwiczeniem (z powiadomieniem, jeśli je włączył). Pusta — usuwa odpowiedź.
 */
function odpowiedzNaNotatke(n) {
  const blok = el("div", "odpowiedz-na-notatke");
  const pokazana = el("p", "tresc-odpowiedzi", "");
  const pole = el("textarea", "pole-uwagi");
  pole.rows = 2;
  pole.maxLength = 1000;
  pole.placeholder = "Odpowiedz klientowi — zobaczy to pod ćwiczeniem";
  pole.value = n.odpowiedz ?? "";
  const zapisz = el("button", "", n.odpowiedz ? "Zmień odpowiedź" : "Odpowiedz");
  const stan = el("span", "zapis", "");
  const rysuj = () => {
    pokazana.textContent = n.odpowiedz ? `Twoja odpowiedź (${dataKrotko(n.odpowiedzData)}): ${n.odpowiedz}` : "";
    pokazana.classList.toggle("ukryty", !n.odpowiedz);
    zapisz.textContent = n.odpowiedz ? "Zmień odpowiedź" : "Odpowiedz";
    pole.classList.toggle("ukryty", !!n.odpowiedz && !blok.classList.contains("edycja"));
  };
  zapisz.onclick = async () => {
    if (n.odpowiedz && !blok.classList.contains("edycja")) {
      blok.classList.add("edycja");
      rysuj();
      pole.focus();
      return;
    }
    try {
      const po = await api("/api/notatki", { method: "PUT",
        body: { planId: n.planId, positionId: n.positionId, tydzien: n.tydzien, odpowiedz: pole.value.trim() || null } });
      n.odpowiedz = po.odpowiedz;
      n.odpowiedzData = po.odpowiedzData;
      blok.classList.remove("edycja");
      stan.textContent = n.odpowiedz ? "wysłano" : "usunięto";
      rysuj();
    } catch (err) { alert(err.message); }
  };
  const akcje = el("div", "akcje-nagrania");
  akcje.append(zapisz, stan);
  blok.append(pokazana, pole, akcje);
  rysuj();
  return blok;
}

const maOdpowiedz = (n) => !!(n.komentarz || n.ocena || n.odpowiedzi?.length);

/**
 * Notatki i nagrania przejrzane (08.12.2026) — przy rozwinięciu panelu.
 * Wtedy „N nowych notatek od klienta” znika z „Wymaga uwagi”.
 */
export function rozwinOdKlienta() {
  const sekcja = $("#panel-od-klienta");
  sekcja.classList.remove("zwiniety");
  sekcja.querySelector(":scope > h2")?.setAttribute("aria-expanded", "true");
  oznaczPrzejrzaneOdKlienta();
  sekcja.scrollIntoView({ block: "start" });
}
export async function oznaczPrzejrzaneOdKlienta() {
  if (!kartoteka?.klient?.id) return;
  try { await api(`/api/klienci/${kartoteka.klient.id}/przejrzane`, { method: "POST" }); } catch { /* następnym razem */ }
}

function kartaNagraniaTrenera(n, gdzie) {
  const k = el("div", `nagranie-trenera ${maOdpowiedz(n) ? "" : "bez-komentarza"}`);
  k.append(el("span", "nazwa-1rm", n.nazwa), el("span", "zrodlo-1rm", `${gdzie} · ${dataKrotko(n.data)}`
    + ` · ${liczba(n.rozmiar / 1048576, 1)} MB${maOdpowiedz(n) ? "" : " · czeka na komentarz"}`));
  const wideo = el("video");
  wideo.controls = true;
  wideo.preload = "metadata";
  wideo.playsInline = true;
  wideo.src = `/api/nagrania/${encodeURIComponent(n.id)}`;
  /*
   * Czarny obraz (29.11.2026): nagranie z Androida w HEVC — telefon je
   * odtwarza, Chrome na komputerze nie (słychać dźwięk, obraz czarny). Serwer
   * przerabia takie na H.264 (`konwersja-nagran.ts`); do tego czasu — wyjaśnienie.
   */
  const formatu = el("p", "opis-bloku uwaga-formatu ukryty", "");
  const bezObrazu = () => {
    formatu.textContent = n.przygotowywane
      ? "⏳ Serwer przerabia to nagranie na format, który pokaże każda przeglądarka (z telefonu przyszło w HEVC). Odśwież stronę za minutę."
      : "Ta przeglądarka nie pokazuje obrazu tego nagrania (format z telefonu, zwykle HEVC). Serwer przerabia takie nagrania sam — "
        + "jeśli po odświeżeniu dalej jest czarne, otwórz je w Safari albo Edge, albo poproś administratora o ffmpeg na serwerze.";
    formatu.classList.remove("ukryty");
  };
  if (n.przygotowywane) bezObrazu();
  wideo.addEventListener("loadedmetadata", () => { if (!wideo.videoWidth) bezObrazu(); });
  const ocena = el("select");
  for (const [w, t] of [["", "— bez oceny —"], ...OCENY_NAGRAN.map((o) => [o, o === "technika OK" ? "✓ technika OK" : "△ do poprawy"])]) {
    const o = el("option", "", t);
    o.value = w;
    ocena.append(o);
  }
  ocena.value = n.ocena ?? "";
  const komentarz = el("textarea", "pole-uwagi");
  komentarz.rows = 2;
  komentarz.maxLength = 1000;
  komentarz.placeholder = "Komentarz dla klienta — zobaczy go pod ćwiczeniem";
  komentarz.value = n.komentarz ?? "";
  const zapisz = el("button", "glowny", "Zapisz komentarz");
  const stan = el("span", "zapis", "");
  zapisz.onclick = async () => {
    try {
      await api(`/api/nagrania/${encodeURIComponent(n.id)}`, { method: "PUT",
        body: { komentarz: komentarz.value.trim() || null, ocena: ocena.value || null } });
      stan.textContent = "zapisano";
      n.komentarz = komentarz.value.trim() || null;
      n.ocena = ocena.value || null;
      k.classList.toggle("bez-komentarza", !maOdpowiedz(n));
    } catch (err) { alert(err.message); }
  };
  const usun = el("button", "link", "usuń nagranie");
  usun.onclick = async () => {
    if (!confirm("Usunąć nagranie? Klient też przestanie je widzieć.")) return;
    try {
      await api(`/api/nagrania/${encodeURIComponent(n.id)}`, { method: "DELETE" });
      k.remove();
    } catch (err) { alert(err.message); }
  };
  const akcje = el("div", "akcje-nagrania");
  akcje.append(ocena, zapisz, stan, usun);

  /*
   * Odpowiedź zdjęciem albo filmem (29.11.2026). Trener: „odsyłanie zdjęć
   * w odpowiedzi na nagranie — zaznaczę, co robili źle czerwonymi liniami,
   * a co dobrze zielonymi”, i „opcja dodania filmu w odpowiedzi”. Klient
   * widzi je pod ćwiczeniem, pod komentarzem.
   */
  const odpowiedzi = el("div", "odpowiedzi-nagrania");
  const stanOdp = el("span", "zapis", "");
  const poOdpowiedzi = (nowe) => {
    n.odpowiedzi = nowe.odpowiedzi ?? [];
    rysujOdpowiedzi();
    k.classList.toggle("bez-komentarza", !maOdpowiedz(n));
  };
  const rysujOdpowiedzi = () => {
    odpowiedzi.replaceChildren();
    if (!n.odpowiedzi?.length) return;
    odpowiedzi.append(el("span", "etykieta-odpowiedzi", `Twoja odpowiedź (${n.odpowiedzi.length}) — klient widzi ją pod ćwiczeniem:`));
    const lista = el("div", "lista-odpowiedzi");
    for (const o of n.odpowiedzi) {
      const pozycja = el("div", "odpowiedz-nagrania");
      const adres = `/api/odpowiedzi/${encodeURIComponent(o.id)}`;
      if (o.typ.startsWith("image/")) {
        const a = el("a");
        a.href = adres;
        a.target = "_blank";
        a.rel = "noopener";
        const img = el("img");
        img.src = adres;
        img.alt = "Zdjęcie z zaznaczeniami";
        img.loading = "lazy";
        a.append(img);
        pozycja.append(a);
      } else {
        const v = el("video");
        v.controls = true;
        v.preload = "metadata";
        v.playsInline = true;
        v.src = adres;
        pozycja.append(v);
      }
      const usunOdp = el("button", "link", "usuń");
      usunOdp.onclick = async () => {
        if (!confirm("Usunąć tę odpowiedź? Klient przestanie ją widzieć.")) return;
        try { poOdpowiedzi(await api(adres, { method: "DELETE" })); } catch (err) { alert(err.message); }
      };
      pozycja.append(el("span", "zrodlo-1rm", `${o.typ.startsWith("image/") ? "zdjęcie" : "film"} · ${dataKrotko(o.data)}`), usunOdp);
      lista.append(pozycja);
    }
    odpowiedzi.append(lista);
  };
  const wyslij = async (blob) => {
    stanOdp.textContent = "wysyłam…";
    try {
      poOdpowiedzi(await wyslijOdpowiedz(n.id, blob));
      stanOdp.textContent = "wysłano";
    } catch (err) {
      stanOdp.textContent = "";
      throw err;
    }
  };
  const rysuj = el("button", "", "✏️ Zaznacz na klatce");
  rysuj.title = "Zatrzymaj nagranie na klatce i narysuj czerwone (źle) i zielone (dobrze) linie";
  rysuj.onclick = () => {
    if (wideo.readyState < 2 || !wideo.videoWidth) {
      alert("Puść nagranie i zatrzymaj je na klatce, którą chcesz zaznaczyć.");
      return;
    }
    wideo.pause();
    otworzRysownik(wideo, {
      tytul: `${n.nazwa} — zaznacz, co źle (czerwony), a co dobrze (zielony)`,
      wyslij,
      nazwaPliku: `klatka-${n.id.slice(0, 6)}.jpg`,
    });
  };
  const plik = el("input");
  plik.type = "file";
  plik.accept = "image/*,video/*";
  plik.className = "ukryty-plik";
  plik.onchange = async () => {
    const f = plik.files?.[0];
    plik.value = "";
    if (!f) return;
    try { await wyslij(f); } catch (err) { alert(err.message); }
  };
  const dodaj = el("button", "", "📎 Dodaj zdjęcie lub film");
  dodaj.title = "Np. film z analizy ruchu z kątami i Twoim głosem albo zrzut ekranu z zaznaczeniami";
  dodaj.onclick = () => plik.click();
  const analiza = el("a", "przycisk", "🔬 Otwórz w analizie ruchu");
  // Klient w adresie — analizę jego nagrania można zapisać u niego jednym kliknięciem.
  analiza.href = `/ruch/?nagranie=${encodeURIComponent(n.id)}&klient=${encodeURIComponent(kartoteka.klient.id)}`;
  analiza.target = "_blank";
  analiza.rel = "noopener";
  analiza.title = "Analiza z kątami; film z zaznaczeniami (i głosem) wyślesz stamtąd od razu klientowi";
  const akcjeOdp = el("div", "akcje-nagrania");
  akcjeOdp.append(rysuj, dodaj, plik, analiza, stanOdp);
  rysujOdpowiedzi();
  k.append(wideo, formatu, komentarz, akcje, odpowiedzi, akcjeOdp);
  return k;
}
