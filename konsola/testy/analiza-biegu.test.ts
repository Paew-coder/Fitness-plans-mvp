/**
 * Analiza biegu (05.12.2026) — liczenie na sztucznym biegaczu ze znanymi
 * wartościami (`narzedzia/sztuczny-bieg.ts`).
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { analizaBiegu, kontaktyStopy, NOGA_DO_WZROSTU, NORMY_BIEGU, ocenaNormy, okresKroku, podsumowanieBiegu } from "../public/ruch/bieg.js";
import { INDEKS } from "../public/ruch/szkielet.js";
import { sztucznyBieg, UDO, PODUDZIE } from "../narzedzia/sztuczny-bieg.ts";

const WZROST = 180;
const CM_NA_PX = (NOGA_DO_WZROSTU * WZROST) / (UDO + PODUDZIE);
const blisko = (a: number | null, b: number, tol: number, opis: string) =>
  assert.ok(a !== null && Math.abs(a - b) <= tol, `${opis}: ${a} zamiast ${b} ± ${tol}`);

describe("analiza biegu", () => {
  const w = analizaBiegu(sztucznyBieg(), { wzrostCm: WZROST, predkoscKmh: 10 });

  test("kroki obu nóg na zmianę, kierunek w prawo, skala z wzrostu", () => {
    assert.equal(w.kierunek, 1);
    assert.equal(w.jednostka, "cm");
    blisko(w.nogaPx, 300, 2, "długość nogi w px");
    // 4 s × 170/min ≈ 11 kroków; bez urwanych na brzegach.
    assert.ok(w.kroki.length >= 9 && w.kroki.length <= 12, `${w.kroki.length} kroków`);
    for (let i = 1; i < w.kroki.length; i++) assert.notEqual(w.kroki[i]!.strona, w.kroki[i - 1]!.strona, "L i P na zmianę");
    assert.equal(w.zamianNog, 0);
  });

  test("kadencja i długość kroku z prędkości bieżni", () => {
    blisko(w.kadencja, 170, 3, "kadencja");
    blisko(w.dlugoscKrokuCm, ((10 / 3.6) / (170 / 60)) * 100, 3, "długość kroku");
  });

  test("overstriding: pięta przed linią bioder w kontakcie (55 px, wykryte do 2 klatek wcześniej)", () => {
    for (const s of ["L", "P"] as const) {
      const v = w.strony[s].pietaPrzedBiodrami;
      assert.ok(v !== null && v >= 45 * CM_NA_PX && v <= 56 * CM_NA_PX, `${s}: ${v} cm`);
      assert.ok((w.strony[s].katStopy ?? 0) > 5, "palce w górę przy lądowaniu");
    }
    // Kąt goleni: kostka przed kolanem → dodatni, za kolanem → ujemny — liczony z tych samych punktów.
    const sesja = sztucznyBieg();
    for (const k of w.kroki.slice(0, 4)) {
      const p = sesja.klatki[k.klatka].p;
      const [kol, kos] = k.strona === "L" ? [p[25], p[27]] : [p[26], p[28]];
      const oczekiwany = (Math.atan2((kos[0] - kol[0]) * 1280, (kos[1] - kol[1]) * 720) * 180) / Math.PI;
      blisko(k.katGoleni, oczekiwany, 0.1, `kąt goleni ${k.strona}`);
    }
  });

  test("czas kontaktu i zgięcie kolana w rozsądnym zakresie", () => {
    for (const s of ["L", "P"] as const) {
      const c = w.strony[s].czasKontaktuMs!;
      assert.ok(c >= 230 && c <= 340, `${s}: ${c} ms`);
      assert.ok(w.strony[s].kolanoNajwyzej! > w.strony[s].kolanoWKontakcie!, "w podporze kolano zgina się bardziej");
    }
  });

  test("oscylacja bioder ≈ 24 px w cm; symetria L/P", () => {
    blisko(w.oscylacjaBioder, 24 * CM_NA_PX, 0.8, "oscylacja bioder");
    assert.ok(w.oscylacjaGlowy !== null && w.oscylacjaSrodka !== null);
    assert.ok(w.wspolczynnikPionowy !== null && w.wspolczynnikPionowy > 0);
    assert.ok((w.asymetria.pietaPrzedBiodrami?.wartosc ?? 0) < 10, `asymetria ${w.asymetria.pietaPrzedBiodrami?.wartosc}%`);
    assert.equal(w.asymetria.katGoleni?.jednostka, "°", "kąty — różnica w stopniach, nie w %");
    assert.ok((w.asymetria.katGoleni?.wartosc ?? 9) < 3);
    blisko(w.pochylenieTulowia, 5, 1, "pochylenie tułowia");
  });

  test("biodra opadają bardziej przy prawej nodze — widać to w L/P", () => {
    const a = analizaBiegu(sztucznyBieg({ wiecejPrawaPx: 10 }), { wzrostCm: WZROST });
    assert.ok(a.strony.P.opadanieBioder! > a.strony.L.opadanieBioder! + 1,
      `L ${a.strony.L.opadanieBioder} cm, P ${a.strony.P.opadanieBioder} cm`);
    assert.ok((a.asymetria.opadanieBioder?.wartosc ?? 0) > 20);
  });

  test("zamiana nóg w kilku klatkach (model pomylił L z P) — poprawiona, kroki te same", () => {
    const a = analizaBiegu(sztucznyBieg({ zamienione: [100, 101, 102, 250] }), { wzrostCm: WZROST });
    assert.ok(a.zamianNog >= 2, `${a.zamianNog}`);
    assert.equal(a.kroki.length, w.kroki.length);
  });

  test("biegacz w lewo, a model pomylił twarz — kierunek z bieżni, wyniki te same", () => {
    const a = analizaBiegu(sztucznyBieg({ wLewo: true, twarzOdwrotnie: true }), { wzrostCm: WZROST });
    assert.equal(a.kierunek, -1);
    blisko(a.strony.L.pietaPrzedBiodrami, w.strony.L.pietaPrzedBiodrami!, 0.2, "pięta przed biodrami");
    blisko(a.strony.P.katGoleni, w.strony.P.katGoleni!, 0.2, "kąt goleni");
  });

  test("bez wzrostu — w % długości nogi; mało klatek na sekundę — uwaga", () => {
    const a = analizaBiegu(sztucznyBieg({ fps: 30 }));
    assert.equal(a.jednostka, "% nogi");
    assert.ok(a.uwagi.some((u: string) => u.includes("kl./s")));
    assert.ok(a.uwagi.some((u: string) => u.includes("wzrostu")));
  });

  test("normy: progi i zakresy; podsumowanie do zapisu bez serii klatek", () => {
    assert.equal(ocenaNormy("oscylacja", 8), "dobrze");
    assert.equal(ocenaNormy("oscylacja", 10), "uwaga");
    assert.equal(ocenaNormy("oscylacja", 12), "poza");
    assert.equal(ocenaNormy("kolanoWKontakcie", 15), "dobrze");
    assert.equal(ocenaNormy("kolanoWKontakcie", 2), "poza");
    assert.equal(ocenaNormy("kadencja", 170), null, "bez progu — tylko wskazówka");
    for (const n of Object.values(NORMY_BIEGU)) assert.ok(n.zrodlo && n.opis);
    const p = podsumowanieBiegu(w, { wzrostCm: WZROST, predkoscKmh: 10 });
    assert.ok(!("ustawienia" in p));
    assert.equal(podsumowanieBiegu(w, { ustawienia: { plec: "deleva-k" } }).ustawienia.plec, "deleva-k");
    assert.ok(!("serie" in p) && !("kroki" in p));
    assert.ok(JSON.stringify(p).length < 3000);
  });

  test("kontakty: odcinki na ziemi, krótsze niż 2 klatki pominięte", () => {
    assert.deepEqual(kontaktyStopy([0, 10, 10, 0, 10, 0, 10, 10, 10], 5),
      [{ od: 1, do: 2 }, { od: 6, do: 8, otwarty: true }]);
  });

  test("prawdziwe nagranie: 30 kl./s, 26 s, nogi zamienione długo i zgubione klatki — kadencja dalej dobra", () => {
    // 12.12.2026: na filmie z iPhone'a (26 s) wyszła kadencja 64 i 11 kroków —
    // szukanie szczytów osobno dla każdej nogi gubiło kroki, gdy model mylił nogi.
    const fps = 30;
    const zamienione = Array.from({ length: 26 * fps }, (_, i) => i).filter((i) => (i >= 120 && i < 420) || (i >= 560 && i < 600));
    const sesja = sztucznyBieg({ fps, sekundy: 26, kadencja: 160, zamienione });
    // Co 37. klatka bez sylwetki (rozmazanie).
    for (let i = 5; i < sesja.klatki.length; i += 37) (sesja.klatki[i] as { p: unknown }).p = null;
    const r = analizaBiegu(sesja, { wzrostCm: WZROST, predkoscKmh: 10 });
    blisko(r.kadencja, 160, 5, "kadencja");
    const oczekiwane = (26 * 160) / 60;
    assert.ok(r.kroki.length >= oczekiwane * 0.8, `${r.kroki.length} kroków z ok. ${Math.round(oczekiwane)}`);
  });

  test("punkty obu nóg na jednej nodze (MediaPipe przy mijaniu nóg) — kadencja z ruchu bioder", () => {
    const fps = 30;
    const sesja = sztucznyBieg({ fps, sekundy: 26, kadencja: 160 });
    // Lewa noga „siada” na prawej przez większość nagrania — kontakty lewej giną.
    const pary = ["hip", "knee", "ankle", "heel", "foot_index"].map((r) => [INDEKS[`left_${r}`], INDEKS[`right_${r}`]]);
    sesja.klatki.forEach((k: { p: number[][] | null }, i: number) => {
      if (!k.p || i < 60 || i > 700) return;
      for (const [l, p] of pary) k.p[l!] = [...k.p[p!]!];
    });
    const r = analizaBiegu(sesja, { wzrostCm: WZROST, predkoscKmh: 10 });
    blisko(r.kadencja, 160, 5, "kadencja");
    blisko(okresKroku(r.serie.biodra, fps), 160, 5, "okres z bioder");
  });
});
