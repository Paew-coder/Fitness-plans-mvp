/**
 * Analiza biegu na bieżni (05.12.2026) — liczenie bez DOM.
 *
 * Trener: „potrzebowałbym narzędzia do analizy biegu, które dobrze sprawdzi
 * się na bieżni … sprawdzalibyśmy dodatkowo »podskakiwanie« biodra, ewentualnie
 * czubka głowy — czy bardziej opada przy kontakcie lewej czy prawej nogi …
 * środek ciężkości też … overstriding, czyli pierwszy kontakt stopy z ziemią
 * w odniesieniu do linii poprowadzonej pionowo w dół od bioder”.
 *
 * Wejście: sesja z MediaPipe (kamera z boku). Wyjście: kroki (pierwszy
 * kontakt i oderwanie każdej stopy), na każdym kroku overstriding (pięta przed
 * linią bioder, kąt goleni, kąt stopy), zgięcie kolana w kontakcie i najwyższe
 * w podporze, czas kontaktu, opadanie biodra / głowy / środka ciężkości po
 * kontakcie; całość: kadencja, oscylacja pionowa, długość kroku i współczynnik
 * pionowy (z prędkością bieżni), pochylenie tułowia, różnice lewa–prawa.
 *
 * Centymetry z wzrostu biegacza: udo + podudzie ≈ 0,491 wzrostu (Drillis
 * i Contini) — długość nogi w pikselach to mediana z nagrania. Bez wzrostu
 * odległości są w % długości nogi.
 *
 * Normy (`NORMY_BIEGU`) — orientacyjne, ze źródłami; to sygnał do spojrzenia,
 * nie diagnoza. Nogi z boku potrafią się „zamienić” w MediaPipe (lewa ↔ prawa)
 * — `poprawZamiany` łapie nagłe zamiany po ciągłości ruchu.
 */
import { punktyWUkladzie } from "./geometria.js";
import { INDEKS } from "./szkielet.js";
import { fpsZKlatek, srodekSesji, wygladzTrajektorie } from "./srodek.js";

/** Udo + podudzie jako ułamek wzrostu (Drillis i Contini, 1966). */
export const NOGA_DO_WZROSTU = 0.491;

/**
 * Normy i wskazówki — orientacyjne. `progi`: [dobrze do, uwaga do]; powyżej —
 * „poza normą”. Źródła w `zrodlo`.
 */
export const NORMY_BIEGU = {
  oscylacja: {
    nazwa: "Oscylacja pionowa (biodra / środek ciężkości)", jednostka: "cm",
    progi: [8.9, 10.9],
    opis: "Garmin (czujnik w pasie): < 6,8 cm bardzo mało, 6,8–8,9 dobrze, 9,0–10,9 przeciętnie, 11–13 dużo, > 13 bardzo dużo.",
    zrodlo: "Garmin — Vertical Oscillation and Vertical Ratio Data (czujnik w pasie)",
  },
  wspolczynnikPionowy: {
    nazwa: "Współczynnik pionowy (oscylacja / długość kroku)", jednostka: "%",
    progi: [8.3, 10.0],
    opis: "Garmin (pas): < 6,5% bardzo dobrze, 6,5–8,3 dobrze, 8,4–10,0 przeciętnie, 10,1–11,9 słabo, > 11,9 bardzo słabo. Wymaga prędkości bieżni.",
    zrodlo: "Garmin — Vertical Oscillation and Vertical Ratio Data",
  },
  katGoleni: {
    nazwa: "Kąt goleni w pierwszym kontakcie", jednostka: "°",
    progi: [7, 10],
    opis: "Goleń pionowo (≈ 0°) albo kolano przed kostką (< 0°) rozprasza siły lepiej; kostka wyraźnie przed kolanem to znak overstridingu. "
      + "Dla porównania: ok. 6° u biegaczy bez bólu, 10° z bólem (2D, Souza 2016 — zasada; liczby z badania 2022).",
    zrodlo: "Souza 2016, An Evidence-Based Videotaped Running Biomechanics Analysis (PM&R Clin N Am 27:217–236)",
  },
  katStopy: {
    nazwa: "Kąt stopy w pierwszym kontakcie", jednostka: "°",
    progi: [12, 18],
    opis: "Większy kąt (palce w górę, lądowanie na pięcie z wysuniętą stopą) wiąże się z większą siłą reakcji podłoża. Ok. 9° bez bólu, 18° z bólem.",
    zrodlo: "Souza 2016; badanie 2D 2022 (biegacze z bólem SI i bez)",
  },
  odlegloscPiety: {
    nazwa: "Pięta przed linią bioder w pierwszym kontakcie", jednostka: "cm",
    progi: [15, 25],
    opis: "Overstriding: stopa ląduje daleko przed linią pionu z bioder. Brak jednej normy — im bliżej linii, tym mniejsze hamowanie; mniejsza odległość przychodzi zwykle z wyższą kadencją.",
    zrodlo: "Heiderscheit i in. 2011 (MSSE 43:296–302) — kadencja a odległość pięty od środka ciężkości",
  },
  kolanoWKontakcie: {
    nazwa: "Zgięcie kolana w pierwszym kontakcie", jednostka: "°",
    zakres: [10, 25],
    opis: "Ok. 13° ± 4° (2D). Mało zgięte kolano przy lądowaniu (prawie proste) to kolejny znak overstridingu.",
    zrodlo: "Normatywne 2D (biegacze młodzieżowi, n = 53); Souza 2016",
  },
  kolanoNajwyzej: {
    nazwa: "Największe zgięcie kolana w podporze", jednostka: "°",
    zakres: [35, 50],
    opis: "Ok. 40–45° (2D).",
    zrodlo: "Normatywne 2D (biegacze młodzieżowi i dorośli)",
  },
  kadencja: {
    nazwa: "Kadencja", jednostka: "kroków/min",
    opis: "Bez jednej „właściwej” liczby. Podniesienie o 5–10% zmniejsza obciążenie kolana (i biodra przy +10%), skraca krok i zmniejsza podskakiwanie — bez wyraźnego kosztu tlenowego do +10%.",
    zrodlo: "Heiderscheit i in. 2011, Effects of step rate manipulation on joint mechanics during running",
  },
  asymetria: {
    nazwa: "Różnica lewa–prawa", jednostka: "%",
    progi: [10, 20],
    opis: "Odległości, czasy i opadanie: różnica w % średniej obu stron — powyżej ok. 10% warto popatrzeć, powyżej 20% wyraźna asymetria (próg umowny).",
    zrodlo: "Próg umowny (często używany w ocenie symetrii chodu i biegu)",
  },
  asymetriaKata: {
    nazwa: "Różnica lewa–prawa (kąty)", jednostka: "°",
    progi: [3, 6],
    opis: "Kąty: różnica w stopniach (procent przy kątach bliskich zera nic nie mówi) — od ok. 3° warto popatrzeć, od 6° wyraźnie (próg umowny; błąd pomiaru 2D to kilka stopni).",
    zrodlo: "Próg umowny",
  },
};

/** Wskazówki do nagrania. */
export const JAK_NAGRAC_BIEG = [
  "Rozgrzewka na bieżni 6–10 minut przed nagraniem — wcześniej bieg na bieżni odbiega od zwykłego.",
  "Kamera z boku, prostopadle do bieżni, na statywie, na wysokości bioder, 3–4 m od biegacza; cała sylwetka i pas bieżni w kadrze.",
  "Jeśli telefon pozwala — 120 kl./s (zwolnione tempo); najmniej 60 kl./s. Dobre światło, obcisły strój w kolorze innym niż tło.",
  "Co najmniej 7 kroków każdą nogą — od tylu średnia jest stabilna. 10–20 s nagrania wystarcza.",
  "Wpisz wzrost (centymetry zamiast pikseli) i prędkość bieżni (długość kroku i współczynnik pionowy).",
];

const NOGA = ["hip", "knee", "ankle", "heel", "foot_index"];
const ZAMIENIANE = ["knee", "ankle", "heel", "foot_index"];
const idx = (strona, rdzen) => INDEKS[`${strona === "L" ? "left" : "right"}_${rdzen}`];

const mediana = (w) => {
  const s = w.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const percentyl = (w, p) => {
  const s = w.filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : null;
};
const srednia = (w) => {
  const s = w.filter((x) => x !== null && Number.isFinite(x));
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null;
};
const odl = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const stopnie = (r) => (r * 180) / Math.PI;
const zaokr = (n, m = 1) => (n === null || !Number.isFinite(n) ? null : Math.round(n * 10 ** m) / 10 ** m);

/** Kąt przy `b` (stopnie, 0–180). */
function kat(a, b, c) {
  const u = { x: a.x - b.x, y: a.y - b.y };
  const v = { x: c.x - b.x, y: c.y - b.y };
  const cos = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1);
  return stopnie(Math.acos(Math.max(-1, Math.min(1, cos))));
}

/**
 * Nogi z boku: MediaPipe czasem nagle zamienia lewą z prawą. Klatka po
 * klatce sprawdzamy, czy przypisanie „na odwrót” leży dużo bliżej poprzedniej
 * klatki — wtedy zamieniamy kolano, kostkę, piętę i palce. Zwraca nowe
 * tablice punktów i liczbę poprawionych klatek.
 */
export function poprawZamiany(punktyKlatek) {
  let poprzednie = null;
  let zamian = 0;
  const wynik = punktyKlatek.map((p) => {
    if (!p) return p;
    const q = p.slice();
    if (poprzednie) {
      let tak = 0;
      let naOdwrot = 0;
      for (const r of ZAMIENIANE) {
        const [l, pr] = [idx("L", r), idx("P", r)];
        tak += odl(q[l], poprzednie[l]) + odl(q[pr], poprzednie[pr]);
        naOdwrot += odl(q[l], poprzednie[pr]) + odl(q[pr], poprzednie[l]);
      }
      if (naOdwrot < tak * 0.6) {
        for (const r of ZAMIENIANE) {
          const [l, pr] = [idx("L", r), idx("P", r)];
          [q[l], q[pr]] = [q[pr], q[l]];
        }
        zamian++;
      }
    }
    poprzednie = q;
    return q;
  });
  return { punkty: wynik, zamian };
}

/** Odcinki kontaktu stopy z podłożem: `[{ od, do }]` (indeksy klatek, włącznie). */
export function kontaktyStopy(wysokosci, prog, { minKlatek = 2 } = {}) {
  const odcinki = [];
  let od = null;
  wysokosci.forEach((y, i) => {
    const naZiemi = y !== null && y >= prog;
    if (naZiemi && od === null) od = i;
    if (!naZiemi && od !== null) {
      if (i - od >= minKlatek) odcinki.push({ od, do: i - 1 });
      od = null;
    }
  });
  if (od !== null && wysokosci.length - od >= minKlatek) odcinki.push({ od, do: wysokosci.length - 1, otwarty: true });
  return odcinki;
}

/**
 * Cała analiza biegu.
 * @param sesja — z `nowaSesja` + klatki MediaPipe (kamera z boku)
 * @param opcje — `wzrostCm`, `predkoscKmh` (bieżnia), `model` (środek ciężkości)
 */
export function analizaBiegu(sesja, { wzrostCm = null, predkoscKmh = null, model = "deleva-m" } = {}) {
  const wymiary = { szerokosc: sesja.wideo.szerokosc, wysokosc: sesja.wideo.wysokosc };
  const klatki = sesja.klatki;
  const n = klatki.length;
  const fps = fpsZKlatek(klatki) || 30;
  const czas = klatki.map((k) => k.t);
  const { punkty, zamian } = poprawZamiany(klatki.map((k) => punktyWUkladzie(k, wymiary, "2d")));
  const pt = (i, strona, rdzen) => punkty[i]?.[idx(strona, rdzen)] ?? null;
  const widoczny = (q) => q && q.v >= 0.3;

  // Kierunek biegu z nosa przed uszami (+1 w prawo, −1 w lewo) — wstępnie;
  // pewniej z bieżni niżej (stopa w podporze jedzie do tyłu).
  let kierunek = Math.sign(mediana(punkty.map((p) => {
    if (!p) return null;
    const uszy = (p[INDEKS.left_ear].x + p[INDEKS.right_ear].x) / 2;
    return p[INDEKS.nose].x - uszy;
  })) ?? 1) || 1;

  // Skala: długość nogi (udo + podudzie) w pikselach — mediana z obu stron.
  const nogaPx = mediana(punkty.flatMap((p) => (p ? ["L", "P"].map((s) => {
    const [h, k, a] = ["hip", "knee", "ankle"].map((r) => p[idx(s, r)]);
    return widoczny(h) && widoczny(k) && widoczny(a) ? odl(h, k) + odl(k, a) : null;
  }) : [])));
  const cmNaPx = wzrostCm && nogaPx ? (NOGA_DO_WZROSTU * wzrostCm) / nogaPx : null;
  const naCm = (px) => (px === null ? null : cmNaPx ? px * cmNaPx : (px / nogaPx) * 100);
  const jednostka = cmNaPx ? "cm" : "% nogi";

  // Biodra, głowa (nos i uszy — czubka głowy MediaPipe nie ma; głowa jest
  // sztywna, więc jej ruch w pionie jest ten sam) i barki — środki.
  const srodekPar = (i, a, b) => {
    const p = punkty[i];
    if (!p) return null;
    const [x, y] = [p[INDEKS[a]], p[INDEKS[b]]];
    return { x: (x.x + y.x) / 2, y: (x.y + y.y) / 2 };
  };
  const biodra = punkty.map((_, i) => srodekPar(i, "left_hip", "right_hip"));
  const barki = punkty.map((_, i) => srodekPar(i, "left_shoulder", "right_shoulder"));
  const glowa = punkty.map((p) => (p ? {
    x: (p[INDEKS.nose].x + p[INDEKS.left_ear].x + p[INDEKS.right_ear].x) / 3,
    y: (p[INDEKS.nose].y + p[INDEKS.left_ear].y + p[INDEKS.right_ear].y) / 3,
  } : null));
  const gladz = (w) => wygladzTrajektorie(w, fps);
  const yBioder = gladz(biodra.map((q) => q?.y ?? null));
  const yGlowy = gladz(glowa.map((q) => q?.y ?? null));
  let ySrodka = null;
  try { ySrodka = srodekSesji(sesja, { model }).yGladkie; } catch { ySrodka = null; }

  // Podłoże (do rysunku i kierunku): 97. percentyl najniższego punktu stopy.
  const strony = {};
  for (const s of ["L", "P"]) {
    const wys = punkty.map((_, i) => {
      const [h, t] = [pt(i, s, "heel"), pt(i, s, "foot_index")];
      return h && t ? Math.max(h.y, t.y) : null;
    });
    strony[s] = { wys, podloze: percentyl(wys, 0.97), odcinki: [] };
  }

  // Kierunek z bieżni (06.12.2026): stopa na pasie jedzie do tyłu — przy
  // podłożu przesuwa się przeciwnie do kierunku biegu. Pewniejsze niż twarz.
  const przesuniecia = [];
  for (const s of ["L", "P"]) {
    const { wys, podloze } = strony[s];
    if (podloze === null || !nogaPx) continue;
    for (let i = 1; i < n; i++) {
      const [a, b] = [pt(i - 1, s, "ankle"), pt(i, s, "ankle")];
      if (a && b && wys[i] !== null && wys[i] >= podloze - 0.06 * nogaPx) przesuniecia.push(b.x - a.x);
    }
  }
  if (przesuniecia.length >= 5) {
    const zBiezni = -Math.sign(mediana(przesuniecia));
    if (zBiezni) kierunek = zBiezni;
  }

  /*
   * Pierwszy kontakt i oderwanie (07.12.2026) — metoda Zeni i in. (2008):
   * kontakt = pięta najdalej PRZED biodrami, oderwanie = palce najdalej ZA
   * biodrami. Dawniej z wysokości stopy nad pasem — na nagraniu z iPhone'a
   * (pionowo, 30 kl./s) tylna stopa tuż po oderwaniu wyglądała jak „kontakt”
   * i wychodziło „pięta −30 cm za biodrami, goleń −50°”.
   */
  const okno = Math.max(2, Math.round(0.12 * fps));
  const odstep = Math.round(0.4 * fps);   // ta sama noga nie stawia stopy częściej niż co 0,4 s
  for (const s of ["L", "P"]) {
    const wzgledem = (rdzen) => gladz(punkty.map((_, i) => {
      const q = pt(i, s, rdzen);
      return q && biodra[i] ? (q.x - biodra[i].x) * kierunek : null;
    }));
    const pieta = wzgledem("heel");
    const palce = wzgledem("foot_index");
    const srodekPiety = mediana(pieta);
    const szczyty = [];
    for (let i = okno; i < n - okno; i++) {
      const v = pieta[i];
      if (v === null || srodekPiety === null || v <= srodekPiety) continue;
      let maks = true;
      for (let j = i - okno; j <= i + okno && maks; j++) if (j !== i && pieta[j] !== null && pieta[j] > v) maks = false;
      if (!maks) continue;
      const ostatni = szczyty.at(-1);
      if (ostatni !== undefined && i - ostatni < odstep) {
        if (v > pieta[ostatni]) szczyty[szczyty.length - 1] = i;
        continue;
      }
      szczyty.push(i);
    }
    for (const [k, ic] of szczyty.entries()) {
      // Oderwanie: palce najdalej za biodrami przed następnym kontaktem tej nogi.
      const granica = Math.min(n - 1, szczyty[k + 1] ?? ic + Math.round(0.6 * fps));
      let to = null;
      for (let j = ic + 1; j <= granica; j++) if (palce[j] !== null && (to === null || palce[j] < palce[to])) to = j;
      const otwarty = to === null || to >= n - 1 || (szczyty[k + 1] === undefined && to === granica);
      strony[s].odcinki.push({ od: ic, do: to ?? ic, ...(otwarty ? { otwarty: true } : {}) });
    }
  }

  // Kroki: każdy pełny kontakt (bez urwanego na początku i końcu nagrania).
  const kroki = [];
  for (const s of ["L", "P"]) {
    for (const o of strony[s].odcinki) {
      if (o.od === 0 || o.otwarty) continue;
      const i = o.od;
      const [b, k, a, h, t] = NOGA.map((r) => pt(i, s, r));
      if (!b || !k || !a || !h || !t || !biodra[i]) continue;
      const przodPiety = (h.x - biodra[i].x) * kierunek;
      const katGoleni = stopnie(Math.atan2((a.x - k.x) * kierunek, a.y - k.y));
      const katStopy = stopnie(Math.atan2(h.y - t.y, (t.x - h.x) * kierunek));
      const zgiecieKolana = (od, doK) => {
        let maks = null;
        for (let j = od; j <= doK; j++) {
          const [bj, kj, aj] = ["hip", "knee", "ankle"].map((r) => pt(j, s, r));
          if (bj && kj && aj) maks = Math.max(maks ?? -Infinity, 180 - kat(bj, kj, aj));
        }
        return maks;
      };
      const opadanie = (y) => {
        if (!y || y[i] === null) return null;
        let maks = y[i];
        for (let j = i; j <= o.do; j++) if (y[j] !== null) maks = Math.max(maks, y[j]);
        return naCm(maks - y[i]);
      };
      kroki.push({
        strona: s, klatka: i, oderwanie: o.do, t: czas[i],
        czasKontaktuMs: zaokr(czas[o.do] - czas[i] + 1000 / fps, 0),
        pietaPrzedBiodrami: zaokr(naCm(przodPiety)),
        katGoleni: zaokr(katGoleni),
        katStopy: zaokr(katStopy),
        kolanoWKontakcie: zaokr(180 - kat(b, k, a)),
        kolanoNajwyzej: zaokr(zgiecieKolana(i, o.do)),
        opadanieBioder: zaokr(opadanie(yBioder)),
        opadanieGlowy: zaokr(opadanie(yGlowy)),
        opadanieSrodka: zaokr(opadanie(ySrodka)),
        // Na rysunek: punkt pięty i linia bioder w tej klatce (piksele filmu).
        rysunek: { pieta: { x: h.x, y: h.y }, biodra: { ...biodra[i] }, podloze: strony[s].podloze },
      });
    }
  }
  kroki.sort((a, b) => a.klatka - b.klatka);

  // Oscylacja: od kontaktu do następnego kontaktu (jeden krok), wahanie w pionie.
  const wahanie = (y) => {
    if (!y) return null;
    const w = [];
    for (let j = 0; j + 1 < kroki.length; j++) {
      const odcinek = y.slice(kroki[j].klatka, kroki[j + 1].klatka + 1).filter((v) => v !== null);
      if (odcinek.length > 1) w.push(Math.max(...odcinek) - Math.min(...odcinek));
    }
    return w.length ? naCm(srednia(w)) : null;
  };
  const czasKrokow = kroki.length > 1 ? (kroki.at(-1).t - kroki[0].t) / 1000 : null;
  const kadencja = czasKrokow ? ((kroki.length - 1) / czasKrokow) * 60 : null;
  const dlugoscKrokuCm = predkoscKmh && kadencja ? ((predkoscKmh / 3.6) / (kadencja / 60)) * 100 : null;
  const oscylacjaBioder = wahanie(yBioder);
  const oscylacjaSrodka = wahanie(ySrodka);
  const oscylacjaDoKroku = cmNaPx ? (oscylacjaSrodka ?? oscylacjaBioder) : null;

  const pochylenie = mediana(punkty.map((_, i) => (biodra[i] && barki[i]
    ? stopnie(Math.atan2((barki[i].x - biodra[i].x) * kierunek, biodra[i].y - barki[i].y)) : null)));

  const POLA = ["pietaPrzedBiodrami", "katGoleni", "katStopy", "kolanoWKontakcie", "kolanoNajwyzej", "czasKontaktuMs",
    "opadanieBioder", "opadanieGlowy", "opadanieSrodka"];
  const naStrone = (s) => Object.fromEntries([["krokow", kroki.filter((k) => k.strona === s).length],
    ...POLA.map((p) => [p, zaokr(srednia(kroki.filter((k) => k.strona === s).map((k) => k[p])))])]);
  const lewa = naStrone("L");
  const prawa = naStrone("P");
  // Różnica stron: kąty w stopniach, reszta w % średniej (przy kątach bliskich
  // zera procent wychodzi absurdalny: −0,3° i −0,6° to „67%”).
  const KATOWE = new Set(["katGoleni", "katStopy", "kolanoWKontakcie", "kolanoNajwyzej"]);
  const asymetria = Object.fromEntries(POLA.map((p) => {
    const [a, b] = [lewa[p], prawa[p]];
    if (a === null || b === null) return [p, null];
    if (KATOWE.has(p)) return [p, { wartosc: zaokr(Math.abs(a - b)), jednostka: "°", norma: "asymetriaKata" }];
    const sr = (Math.abs(a) + Math.abs(b)) / 2;
    return [p, sr > 0 ? { wartosc: zaokr((Math.abs(a - b) / sr) * 100, 0), jednostka: "%", norma: "asymetria" } : null];
  }));

  return {
    fps: zaokr(fps, 0), kierunek, jednostka, cmNaPx, nogaPx: zaokr(nogaPx, 0), zamianNog: zamian,
    kroki,
    kadencja: zaokr(kadencja, 0),
    dlugoscKrokuCm: zaokr(dlugoscKrokuCm, 0),
    oscylacjaBioder: zaokr(oscylacjaBioder),
    oscylacjaGlowy: zaokr(wahanie(yGlowy)),
    oscylacjaSrodka: zaokr(oscylacjaSrodka),
    wspolczynnikPionowy: oscylacjaDoKroku !== null && dlugoscKrokuCm ? zaokr((oscylacjaDoKroku / dlugoscKrokuCm) * 100) : null,
    pochylenieTulowia: zaokr(pochylenie),
    strony: { L: lewa, P: prawa },
    asymetria,
    serie: { biodra: yBioder, glowa: yGlowy, srodek: ySrodka },
    uwagi: [
      ...(kroki.length < 6 ? ["Mało kroków w nagraniu — średnie będą niepewne (najlepiej ≥ 7 kroków każdą nogą)."] : []),
      ...(fps < 50 ? [`Film ma ${zaokr(fps, 0)} kl./s — moment kontaktu jest przybliżony (zalecane 120, najmniej 60).`] : []),
      ...(!cmNaPx ? ["Bez wzrostu biegacza odległości są w % długości nogi, nie w centymetrach."] : []),
      ...(zamian > 0 ? [`Poprawiono ${zamian} ${zamian === 1 ? "klatkę" : "klatek"}, w których model zamienił lewą nogę z prawą.`] : []),
    ],
  };
}

/** Ocena wartości wg normy: „dobrze”, „uwaga”, „poza” albo `null` (bez normy). */
export function ocenaNormy(klucz, wartosc) {
  const n = NORMY_BIEGU[klucz];
  if (!n || wartosc === null || wartosc === undefined) return null;
  if (n.progi) return wartosc <= n.progi[0] ? "dobrze" : wartosc <= n.progi[1] ? "uwaga" : "poza";
  if (n.zakres) {
    const [a, b] = n.zakres;
    const margines = (b - a) * 0.25;
    return wartosc >= a && wartosc <= b ? "dobrze" : wartosc >= a - margines && wartosc <= b + margines ? "uwaga" : "poza";
  }
  return null;
}

/** Podsumowanie do zapisu u klienta (bez serii klatek). */
export function podsumowanieBiegu(w, { wzrostCm = null, predkoscKmh = null } = {}) {
  return {
    wzrostCm, predkoscKmh, jednostka: w.jednostka, fps: w.fps,
    krokow: w.kroki.length, kadencja: w.kadencja, dlugoscKrokuCm: w.dlugoscKrokuCm,
    oscylacjaBioder: w.oscylacjaBioder, oscylacjaGlowy: w.oscylacjaGlowy, oscylacjaSrodka: w.oscylacjaSrodka,
    wspolczynnikPionowy: w.wspolczynnikPionowy, pochylenieTulowia: w.pochylenieTulowia,
    strony: w.strony, asymetria: w.asymetria,
  };
}
