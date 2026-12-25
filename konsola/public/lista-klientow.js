/**
 * Pierwszy ekran konsoli — lista klientów i zakładanie nowego planu.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el, odmiana } from "./wspolne.js";
import { ustawObraz, ustawTydzien } from "./stan.js";
import { rysujPlan } from "./nawigacja.js";
import { otworzKlienta, sygnalAktywnosci } from "./kartoteka.js";
import { odswiezPasekKopii } from "./pasek-kopii.js";
import { rysujSkrzynke, rysujUwage } from "./skrzynka.js";

// Konsola przez pierwsze fazy pokazywała płaską listę planów i to działało do
// mniej więcej trzydziestu pozycji. Trener myśli ludźmi, nie dokumentami —
// więc na wejściu są klienci, a cykle leżą w kartotece każdego z nich.
export async function pokazListe() {
  // Najpierw dane, potem przełączenie ekranu — inaczej przez moment widać
  // poprzednią zawartość listy. Lokalnie to niewidoczne, przez wolne łącze
  // wyglądałoby jak „usunąłem, a dalej jest".
  const [klienci, plany, uwaga, skrzynka] = await Promise.all([
    api("/api/klienci"), api("/api/plany"), api("/api/uwaga"), api("/api/od-klientow"),
  ]);

  $("#ekran-plan").classList.add("ukryty");
  $("#ekran-klient").classList.add("ukryty");
  $("#ekran-baza").classList.add("ukryty");
  $("#ekran-lista").classList.remove("ukryty");

  rysujSkrzynke(skrzynka);
  // Notatki i nagrania stoją w skrzynce „Od klientów” — w „Wymaga uwagi”
  // zostaje to, co dotyczy treningów (bez dublowania tych samych rzeczy).
  rysujUwage(uwaga.map((w) => ({ ...w, powody: w.powody.filter((p) => p.rodzaj !== "notatki" && p.rodzaj !== "nagrania") }))
    .filter((w) => w.powody.length > 0));
  odswiezPasekKopii();
  rysujPodpowiedziKlientow(klienci);
  rysujWyborPoprzedniego(plany);

  const lista = $("#lista-klientow");
  lista.replaceChildren();
  if (klienci.length === 0) {
    lista.append(el("p", "wskazowka", "Jeszcze nikogo tu nie ma. Utwórz pierwszy plan powyżej."));
    return;
  }

  for (const k of klienci) {
    const wiersz = el("div", "pozycja");
    wiersz.append(el("div", "nazwa", k.nazwa));

    const opisCyklu = !k.cykl ? ""
      : k.cykl.doStartu !== null ? ` · start za ${k.cykl.doStartu} dni`
        : k.cykl.tydzien === null ? ""
          : k.cykl.poCyklu ? " · po cyklu" : ` · T${k.cykl.tydzien}/${k.cykl.tygodni ?? 6}`;
    const cykle = `${k.cykli} ${odmiana(k.cykli, ["cykl", "cykle", "cykli"])}`;
    const biezacy = k.najnowszaWersja ? ` · ostatni ${k.najnowszaWersja}.0 (${k.statusNajnowszego})` : "";
    wiersz.append(el("div", "meta", `${cykle}${biezacy}${opisCyklu}`));

    wiersz.append(sygnalAktywnosci(k.realizacja ?? { maDostep: k.maLink, dniOdOstatniej: null }));

    const otworz = el("button", "", "Otwórz");
    otworz.onclick = () => otworzKlienta(k.id);
    wiersz.append(otworz);
    lista.append(wiersz);
  }
}

/** Podpowiedzi w polu „Klient" — żeby drugi cykl trafił do istniejącej osoby. */
function rysujPodpowiedziKlientow(klienci) {
  const lista = $("#klienci-podpowiedzi");
  lista.replaceChildren();
  for (const k of klienci) {
    const o = el("option");
    o.value = k.nazwa;
    lista.append(o);
  }
}

function rysujWyborPoprzedniego(plany) {
  const wybor = $('#form-nowy [name="poprzedniId"]');
  wybor.replaceChildren(el("option", "", "— brak —"));
  wybor.firstChild.value = "";
  for (const p of plany) {
    const opcja = el("option", "", p.nazwaPlanu ?? `${p.klient} ${p.wersja}.0`);
    opcja.value = p.id;
    wybor.append(opcja);
  }
}

$("#form-nowy").onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    const nowy = await api("/api/plany", {
      method: "POST",
      body: {
        klient: f.get("klient"),
        wersja: Number(f.get("wersja")),
        poprzedniId: f.get("poprzedniId") || undefined,
        // Liczba tygodni (22.11.2026) — 6 to domyślne, więc nie trzeba go wysyłać.
        ...(Number(f.get("tygodni")) && Number(f.get("tygodni")) !== 6 ? { tygodni: Number(f.get("tygodni")) } : {}),
      },
    });
    e.target.reset();
    ustawObraz(nowy);
    ustawTydzien(1);
    rysujPlan();
  } catch (err) {
    alert(err.message);
  }
};
