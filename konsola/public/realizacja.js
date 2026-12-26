/**
 * Realizacja planu — ile treningów klient zrobił, a ile pominął.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, dataKrotko, el, odmiana, odmianaPominietych, RZYMSKIE } from "./wspolne.js";
import { obraz } from "./stan.js";
import { etykietaTygodnia, TYDZIEN_MAKSOW } from "./tygodnie-planu.js";

/* ── co zrobione: tygodnie i dni (26.12.2026) ───────────────────── */

const KLASA = { zrobiony: "zrobiona", zaczety: "zaczeta" };
const bezRoku = (iso) => dataKrotko(iso).replace(/\.\d{4}$/, "");

/** „Dzień II — zrobiony pn 21.12” — do dymka i dla czytnika ekranu. */
function opisDnia(d, tydzien, zakonczony) {
  const nazwa = tydzien === TYDZIEN_MAKSOW ? "Dzień maksów" : `Dzień ${RZYMSKIE[d.dzien - 1]}`;
  return `${nazwa} — ${d.stan === "zrobiony" ? `zrobiony ${bezRoku(d.data)}`
    : d.stan === "zaczety" ? `zaczęty ${bezRoku(d.data)}, bez „Zakończ trening”` : zakonczony ? "pominięty" : "jeszcze nie"}`;
}

/** Kropka na każdy dzień tygodnia, w kolejności dni planu. */
const kropkiDni = (t, zakonczony) => t.dni.map((d) => {
  const k = el("span", `kropka ${KLASA[d.stan] ?? ""}`, d.stan ? "●" : "○");
  k.title = opisDnia(d, t.tydzien, zakonczony);
  return k;
});

/** Kropki pod numerem tygodnia; tydzień zrobiony w całości — zielona ramka. */
export function oznaczTydzien(przycisk, tydzien) {
  const r = obraz.realizacja;
  const t = r?.tygodnie.find((x) => x.tydzien === tydzien);
  // Kropki rysuje styl, nie znak — napis na przycisku to dalej samo „T1”.
  // Zanim klient ruszy, trener układa plan — puste kropki tylko by przeszkadzały.
  if (!t?.dni.length || r.ukonczonych + r.rozpoczetych === 0) return;
  const kropki = el("span", "kropki-tygodnia");
  kropki.setAttribute("aria-hidden", "true");
  kropki.append(...t.dni.map((d) => el("span", `kropka-dnia ${KLASA[d.stan] ?? ""}`)));
  przycisk.append(kropki);
  przycisk.classList.toggle("tydzien-zrobiony", t.dni.every((d) => d.stan === "zrobiony"));
  const opis = t.dni.map((d) => opisDnia(d, tydzien, r.zakonczony)).join("\n");
  przycisk.title = opis;
  przycisk.setAttribute("aria-label", `${etykietaTygodnia(obraz.zapisany.plan, tydzien)}. ${opis.replaceAll("\n", ", ")}`);
}

/** „✓ zrobiony pn 21.12” przy nazwie dnia albo `null`, gdy nie ma czego pokazać. */
export function znacznikDnia(tydzien, dzien) {
  const r = obraz.realizacja;
  const d = r?.tygodnie.find((x) => x.tydzien === tydzien)?.dni.find((x) => x.dzien === dzien);
  if (!d) return null;
  if (d.stan === "zrobiony") return el("span", "stan-dnia zrobiony", `✓ zrobiony ${bezRoku(d.data)}`);
  if (d.stan === "zaczety") {
    const s = el("span", "stan-dnia zaczety", `zaczęty ${bezRoku(d.data)}`);
    s.title = "Klient coś w tym dniu zapisał, ale nie kliknął „Zakończ trening”.";
    return s;
  }
  // „Pominięty” dopiero po zakończeniu cyklu — wcześniej klient może to jeszcze zrobić.
  return r.zakonczony && r.ukonczonych + r.rozpoczetych > 0 ? el("span", "stan-dnia", "pominięty") : null;
}

export function rysujRealizacje(r = obraz.realizacja, kontener = $("#realizacja"), plan = obraz.zapisany.plan) {
  kontener.replaceChildren();

  if (!r.maDostep) {
    kontener.append(el("p", "wskazowka",
      "Klient nie ma jeszcze linku. Kliknij „Link dla klienta” u góry."));
    return;
  }
  if (r.ukonczonych + r.rozpoczetych === 0) {
    kontener.append(el("p", "wskazowka", "Link wygenerowany, ale klient jeszcze nie ruszył."));
    return;
  }

  const opisCzasu = r.dniOdOstatniej === 0 ? "dziś"
    : r.dniOdOstatniej === 1 ? "wczoraj" : `${r.dniOdOstatniej} dni temu`;
  kontener.append(el("p", "wskazowka",
    `${r.ukonczonych} z ${r.zaplanowanych} treningów domkniętych · ostatnia aktywność ${opisCzasu}`
    + (r.zakonczony && r.zakonczonyPrzezKlienta ? " · cykl zakończył klient" : r.zakonczony ? " · cykl zakończony" : "")
    + (r.zakonczony && r.ukonczonych < r.zaplanowanych
      ? `, ${r.zaplanowanych - r.ukonczonych} ${odmianaPominietych(r.zaplanowanych - r.ukonczonych)}` : "")));

  for (const t of r.tygodnie) {
    const wiersz = el("div", "wiersz-miary");
    wiersz.append(el("span", "etykieta", etykietaTygodnia(plan, t.tydzien)));
    const kropki = el("span", "pasek");
    kropki.append(...kropkiDni(t, r.zakonczony));
    wiersz.append(kropki);
    // Zgłoszone z iPada: „0 z 2 + 1 zaczęty" łamało się na trzy linijki
    // w wąskiej kolumnie, a „+" czytał się jak dodawanie. Teraz w jednej
    // linii: ile domkniętych z ilu, a obok — ile zaczętych bez domknięcia.
    const podpis = t.rozpoczetych
      ? `${t.ukonczonych} z ${t.zDnia} · ${t.rozpoczetych} ${odmiana(t.rozpoczetych, ["zaczęty", "zaczęte", "zaczętych"])}`
      : `${t.ukonczonych} z ${t.zDnia}`;
    wiersz.append(el("span", "wartosc wartosc-realizacji", podpis));
    kontener.append(wiersz);
  }

  // Legenda kropek — dotąd w dymku każdej z nich, czyli na iPadzie nigdzie.
  const legenda = el("p", "wskazowka legenda-kropek");
  legenda.append(
    el("span", "kropka zrobiona", "●"), document.createTextNode(" domknięty  "),
    el("span", "kropka zaczeta", "●"), document.createTextNode(" zaczęty, bez „Zakończ trening”  "),
    el("span", "kropka", "○"), document.createTextNode(r.zakonczony ? " pominięty" : " jeszcze nie"),
  );
  kontener.append(legenda);

  // Po zakończeniu cyklu niedomknięte treningi to już historia, nie sprawa do załatwienia.
  if (r.rozpoczetych && !r.zakonczony) {
    kontener.append(el("p", "wskazowka",
      `${r.rozpoczetych} × trening zaczęty, ale nie domknięty — oceny i tak liczą się do adaptacji.`));
  }

  const o = r.odczucia;
  if (o.latwe + o.ok + o.trudne > 0) {
    kontener.append(el("p", "wskazowka",
      `odczucia: ${o.trudne} × za trudne · ${o.ok} × OK · ${o.latwe} × za łatwe`));
  }
}
