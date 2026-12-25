/**
 * Analiza obok planu: stres i objętość oglądanego tygodnia, wzorce, uwagi.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, el, liczba, procentZnak } from "./wspolne.js";
import { obraz, tydzien } from "./stan.js";
import { rysujStresCwiczen } from "./analiza-stresu.js";
import { etykietaTygodnia, tNr, wyliczonyTydzienNr } from "./tygodnie-planu.js";
import { wykresStresu } from "./wykres-stresu.js";

export function rysujAnalize() {
  // uwagi
  const kontener = $("#uwagi");
  kontener.replaceChildren();
  const bledy = obraz.uwagi.filter((u) => u.poziom === "blad");
  const ostrzezenia = obraz.uwagi.filter((u) => u.poziom === "ostrzezenie");

  if (bledy.length === 0 && ostrzezenia.length === 0) {
    kontener.append(el("p", "wskazowka", "✓ Plan można wysłać klientowi."));
  }
  for (const u of [...bledy, ...ostrzezenia]) {
    const wpis = el("div", `uwaga-wpis ${u.poziom}`);
    wpis.append(el("div", "opis", `${u.poziom === "blad" ? "✗" : "⚠"} ${u.opis} (${u.pozycje.length})`));
    const lista = el("ul");
    for (const p of u.pozycje.slice(0, 5)) lista.append(el("li", "", p));
    if (u.pozycje.length > 5) lista.append(el("li", "", `… i ${u.pozycje.length - 5} więcej`));
    wpis.append(lista);
    kontener.append(wpis);
  }

  // obciążenie tydzień po tygodniu
  const obciazenie = $("#obciazenie");
  obciazenie.replaceChildren(wykresStresu());
  const maks = Math.max(...obraz.wynik.tygodnie.map((t) => t.bilans.razem), 0.001);
  const dni = obraz.wynik.dniTreningowe;
  if (dni > 0) {
    const [min, max] = obraz.normy.stresTygodniowy;
    obciazenie.append(el("p", "wskazowka", `norma ${min * dni}–${max * dni} na tydzień`));
  }
  for (const t of obraz.wynik.tygodnie) {
    obciazenie.append(wierszMiary(tNr(t.tydzien), t.bilans.razem, maks, t.ocenaStresu));
  }
  // Po cyklu bez oceny normą: lżej niż norma to cel deloadu, a maksy to
  // kilka pojedynczych powtórzeń.
  for (const t of obraz.wynik.tygodnieDodatkowe ?? []) {
    obciazenie.append(wierszMiary(etykietaTygodnia(obraz.zapisany.plan, t.tydzien),
      t.bilans.razem, maks, ""));
  }
  // Skoki stresu planu (23.11.2026) — ostrzeżenie pod wykresem.
  (obraz.skokiPlanu ?? []).forEach((s, i) => {
    if (!s.skok) return;
    const t = obraz.wynik.tygodnie[i];
    obciazenie.append(el("p", "ostrzezenie-skoku",
      `⚠ ${tNr(t.tydzien)}: ${s.zmiana > 0.2 ? `${procentZnak(s.zmiana)} względem poprzedniego tygodnia` : ""}`
      + `${s.zmiana > 0.2 && s.doSredniej > 1.3 ? " · " : ""}`
      + `${s.doSredniej > 1.3 ? `${liczba(s.doSredniej, 2)}× średniej z poprzednich` : ""}`));
  });
  rysujStresCwiczen($("#stres-cwiczen"), obraz.stresCwiczen, { ile: 8 });

  // wzorce ruchu
  const wzorce = $("#wzorce");
  wzorce.replaceChildren();
  const biezacy = wyliczonyTydzienNr(tydzien) ?? obraz.wynik.tygodnie.at(-1);
  const bilans = biezacy.bilans;
  const maksWzorca = Math.max(...bilans.wzorce.map((w) => w.calkowity), 0.001);
  const SKROT_WZORCA = { s: "przysiad", d: "m. ciąg", b: "wycisk.", r: "wiosł.", c: "core" };
  for (const w of bilans.wzorce) {
    const ocena = obraz.wynik.ocenaObjetosci[w.part];
    wzorce.append(wierszMiary(SKROT_WZORCA[w.part] ?? w.part, w.calkowity, maksWzorca,
      biezacy.rodzaj ? "" : ocena?.ocena ?? ""));
  }
  if (bilans.razem > 0) {
    const proc = (x) => Math.round((x / bilans.razem) * 100);
    wzorce.append(el("p", "wskazowka",
      `dolne/górne ${proc(bilans.dolne)}%/${proc(bilans.gorne)}% · ` +
      `centr./obw. ${Math.round(bilans.centralny / (bilans.centralny + bilans.obwodowy) * 100) || 0}%/` +
      `${Math.round(bilans.obwodowy / (bilans.centralny + bilans.obwodowy) * 100) || 0}%`));
  }
  const ile = obraz.jednostronne?.slotowJednostronnych ?? 0;
  if (ile > 0) {
    const rzeczownik = ile === 1 ? "ćwiczenie jednostronne" : "ćwiczenia jednostronne";
    const slowo = ile === 1 ? rzeczownik : (ile < 5 ? rzeczownik : "ćwiczeń jednostronnych");
    wzorce.append(el("p", "wskazowka",
      `↔ ${ile} ${slowo} — licząc obie strony stres to ` +
      `${liczba(obraz.jednostronne.stresRazemObieStrony)} zamiast ` +
      `${liczba(obraz.jednostronne.stresRazemJakWArkuszu)}`));
  }
}

function wierszMiary(etykieta, wartosc, maks, ocena) {
  const wiersz = el("div", "wiersz-miary");
  const pelne = Math.round((wartosc / maks) * 10);
  wiersz.append(
    el("span", "etykieta", etykieta),
    el("span", "pasek", "█".repeat(pelne) + "░".repeat(Math.max(0, 10 - pelne))),
    el("span", "wartosc", liczba(wartosc)),
  );
  const klasa = ocena.includes("poniżej") ? "pod" : ocena.includes("powyżej") ? "nad" : "ok";
  wiersz.append(el("span", `ocena ${klasa}`, ocena));
  return wiersz;
}
