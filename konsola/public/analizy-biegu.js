/**
 * Zapisane analizy biegu w profilu klienta.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, dataKrotko, el, liczba } from "./wspolne.js";

/**
 * Analizy biegu przy kliencie (05.12.2026). Trener: nagrywa bieg na bieżni
 * w „Analiza biegu” i zapisuje u klienta. Tu: data, najważniejsze liczby,
 * notatka, film i „🔬 Otwórz w analizie biegu” (liczy wszystko od nowa).
 */
export function rysujAnalizyBiegu(lista) {
  const kontener = $("#analizy-biegu");
  kontener.replaceChildren();
  const nowa = el("a", "przycisk", "➕ Nowa analiza biegu");
  nowa.href = "/ruch/?tryb=bieg";
  if (!lista.length) {
    kontener.append(el("p", "wskazowka", "Brak analiz biegu. Nagraj bieg w „Analiza biegu” (u góry konsoli) i zapisz go u tego klienta."), nowa);
    return;
  }
  const f = (n, m = 1) => (n === null || n === undefined ? "—" : liczba(n, m));
  const zn = (n) => (n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${liczba(n, 1)}`);
  for (const a of lista) {
    const w = a.wyniki ?? {};
    const j = w.jednostka ?? "cm";
    const k = el("div", "nagranie-trenera analiza-biegu");
    k.append(el("span", "nazwa-1rm", `Bieg · ${dataKrotko(a.data)}`),
      el("span", "zrodlo-1rm", [w.predkoscKmh ? `${liczba(w.predkoscKmh, 1)} km/h` : null, w.krokow ? `${w.krokow} kroków` : null,
        `${liczba(a.rozmiar / 1048576, 1)} MB`].filter(Boolean).join(" · ")));
    if (a.wyniki) {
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
    const otworz = el("a", "przycisk", "🔬 Otwórz w analizie biegu");
    otworz.href = `/ruch/?tryb=bieg&bieg=${encodeURIComponent(a.id)}`;
    const usun = el("button", "link", "usuń analizę");
    usun.onclick = async () => {
      if (!confirm("Usunąć tę analizę biegu razem z filmem?")) return;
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
