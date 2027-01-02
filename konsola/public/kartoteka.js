/**
 * Profil klienta: nagłówek, zakładki, lista cykli i przyciski przy kliencie
 * (nazwa, łączenie, usuwanie, nagrania, link). Wydzielone z `app.js` (25.12.2026).
 */
import { $, api, el, odmiana, odmianaPominietych } from "./wspolne.js";
import {
  kartoteka, ustawKartoteke, ustawObraz, ustawTydzien, ustawZakladkeProfilu, zakladkaProfilu,
} from "./stan.js";
import { otworzPlan, pokazListe, rysujPlan } from "./nawigacja.js";
import {
  rysujCwiczeniaKlienta, rysujDziennik, rysujHistorieFrekwencji, rysujHistorieObciazenia,
  rysujHistorieWzorcow, rysujSciezki1RM, rysujTeraz,
} from "./analiza-klienta.js";
import { rysujAnalizy } from "./analizy-biegu.js";
import { pokazHistorieCwiczenia } from "./historia-cwiczenia.js";
import { pokazLinkKlienta } from "./link-klienta.js";
import { pokazModal, zamknijModal } from "./modal.js";
import { oznaczPrzejrzaneOdKlienta, rysujOdKlienta } from "./od-klienta.js";

/**
 * Jednym spojrzeniem: czy ten klient ćwiczy.
 * Tego arkusz nie mówił nigdy — trzeba było otworzyć plik i zgadywać.
 */
export function sygnalAktywnosci(r) {
  if (!r) return el("span", "");
  if (!r.maDostep) return el("span", "sygnal brak", "bez linku");

  /*
   * Cykl zakończony (05.12.2026, trener: „plan 1.0 skończyłem, ale parę ćwiczeń
   * pominąłem przez małą kontuzję — jeżeli cykl jest zakończony, nie powinno być
   * już przypomnień”). Bez ▲, bez „zapytaj, co się dzieje” i bez „zaczętych” —
   * samo podsumowanie; pominięte to normalna rzecz.
   */
  if (r.zakonczony) {
    const s = el("span", "sygnal zakonczony", `✓ cykl zakończony · ${r.ukonczonych} z ${r.zaplanowanych} treningów`);
    s.title = r.ukonczonych < r.zaplanowanych
      ? `${r.zaplanowanych - r.ukonczonych} ${odmianaPominietych(r.zaplanowanych - r.ukonczonych)} — cykl zamknięty, bez przypomnień`
      : "Wszystkie treningi zrobione";
    return s;
  }

  const dni = r.dniOdOstatniej;
  if (dni === null) return el("span", "sygnal czeka", "nie zaczął");

  const opis = dni === 0 ? "dziś" : dni === 1 ? "wczoraj" : `${dni} dni temu`;
  const klasa = dni <= 3 ? "aktywny" : dni <= 10 ? "zwolnil" : "stanal";
  const znak = { aktywny: "●", zwolnil: "●", stanal: "▲" }[klasa];
  // Słowami, nie „2+1/12": objaśnienie tego zapisu stało tylko w dymku po
  // najechaniu myszą, a na iPadzie dymków nie ma.
  // „·", nie „+": plus czytał się jak dodawanie (2 + 1 = 3 treningi?),
  // a zaczęty trening nie jest domkniętym.
  const zaczete = r.rozpoczetych
    ? ` · ${r.rozpoczetych} ${odmiana(r.rozpoczetych, ["zaczęty", "zaczęte", "zaczętych"])}`
    : "";
  const rada = klasa === "stanal" ? " — zapytaj, co się dzieje" : "";
  const s = el("span", `sygnal ${klasa}`,
    `${znak} treningi: ${r.ukonczonych} z ${r.zaplanowanych}${zaczete} · ${opis}${rada}`);
  s.title = klasa === "stanal"
    ? "Ponad 10 dni bez treningu — warto zapytać, co się dzieje"
    : r.rozpoczetych
      ? `Ostatnia aktywność ${opis}; ${r.rozpoczetych} treningów zaczętych bez domknięcia`
      : `Ostatni trening ${opis}`;
  return s;
}

// Porównanie dwóch sąsiednich cykli mówi, co się zmieniło. Ten ekran odpowiada
// na pytanie szersze i jedyne, które trener naprawdę zadaje przy czwartej
// wersji planu: co się dzieje z tym człowiekiem od roku.
export async function otworzKlienta(id) {
  ustawKartoteke(await api(`/api/klienci/${id}`));
  rysujKartoteke();
}

function rysujKartoteke() {
  $("#ekran-lista").classList.add("ukryty");
  $("#ekran-plan").classList.add("ukryty");
  $("#ekran-baza").classList.add("ukryty");
  $("#ekran-klient").classList.remove("ukryty");

  const { klient, historia, plany } = kartoteka;
  $("#nazwa-klienta").textContent = klient.nazwa;
  $("#cykli-klienta").textContent = klient.token ? "ma link" : "bez linku";
  $("#cykli-klienta").className = `odznaka ${klient.token ? "wyslany" : "szkic"}`;
  $("#podsumowanie-klienta").textContent = kartoteka.podsumowanie;

  rysujCykle(plany);
  rysujTeraz(kartoteka.teraz);
  rysujDziennik(kartoteka.dziennik ?? []);
  rysujSciezki1RM(kartoteka.sciezki1RM ?? historia.cwiczenia);
  rysujCwiczeniaKlienta(kartoteka.cwiczeniaKlienta);
  rysujOdKlienta(kartoteka.odKlienta);
  rysujAnalizy(kartoteka.analizyBiegu ?? [], kartoteka.klient.id);
  // „Więcej analiz” — w nagłówku to, co tam czeka, gdy jest czego szukać.
  const ileAnaliz = (kartoteka.analizyBiegu ?? []).length;
  const ileTreningow = (kartoteka.dziennik ?? []).length;
  $("#opis-wiecej-analiz").textContent = [
    "progres 1RM, stres, skoki obciążenia",
    ileTreningow ? `dziennik (${ileTreningow} ${odmiana(ileTreningow, ["trening", "treningi", "treningów"])})` : "dziennik treningów",
    ileAnaliz ? `analizy ruchu i biegu (${ileAnaliz})` : "analizy ruchu i biegu",
    "ćwiczenia, frekwencja",
  ].join(", ");
  // Włącznik nagrań od klienta (29.11.2026).
  const nagraniaWl = !!kartoteka.klient.nagrania;
  $("#nagrania-klienta").textContent = `🎥 Nagrania: ${nagraniaWl ? "wł." : "wył."}`;
  $("#nagrania-klienta").classList.toggle("aktywny", nagraniaWl);
  $("#nagrania-klienta").setAttribute("aria-pressed", String(nagraniaWl));
  rysujHistorieObciazenia(historia.cykle);
  rysujHistorieWzorcow(historia.wzorce);
  rysujHistorieFrekwencji(historia.cykle);
  pokazZakladke(zakladkaProfilu);
}

/*
 * Profil klienta (20.11.2026). Trener: „klienci mają swoje panele/profile,
 * gdzie widoczne są ich plany treningowe, analiza dotychczasowych planów
 * i treningów, zebrane w przejrzystej i spójnej formie”, potem: „oddzielmy
 * bieżący cykl, gdzie je rozpisuję, od całej analizy”. Dwie zakładki: Plany
 * (cykle — jak dotąd) i Analiza (bieżący cykl, dziennik treningów, historia).
 * Wybrana zakładka zostaje przy przejściu do innego klienta. Liczby liczy
 * serwer (`profil-klienta.ts`) — tu tylko rysunek.
 */
export function pokazZakladke(nazwa) {
  ustawZakladkeProfilu(nazwa);
  for (const b of document.querySelectorAll("#zakladki-profilu button")) {
    const ta = b.dataset.zakladka === nazwa;
    b.classList.toggle("aktywny", ta);
    b.setAttribute("aria-selected", String(ta));
  }
  for (const z of ["plany", "analiza", "cwiczenie"]) {
    $(`#zakladka-${z}`).classList.toggle("ukryty", z !== nazwa);
  }
  if (nazwa === "cwiczenie") pokazHistorieCwiczenia();
  // Notatki i nagrania stoją teraz rozwinięte na wierzchu Analizy (24.12.2026)
  // — wejście w Analizę to ich przejrzenie (znika powód z „Wymaga uwagi”).
  if (nazwa === "analiza" && kartoteka?.klient?.id) oznaczPrzejrzaneOdKlienta();
}
// „Więcej analiz” rozwinięte zostaje rozwinięte — w tej przeglądarce.
try { if (localStorage.getItem("konsola-wiecej-analiz") === "1") $("#wiecej-analiz").open = true; } catch { /* bez pamięci */ }
$("#wiecej-analiz").addEventListener("toggle", (e) => {
  // Otwarte linkiem z analizy ruchu — to nie wybór trenera, nie zapamiętujemy.
  if (e.target.dataset.zLinku) { delete e.target.dataset.zLinku; return; }
  try { localStorage.setItem("konsola-wiecej-analiz", e.target.open ? "1" : "0"); } catch { /* bez pamięci */ }
});
for (const b of document.querySelectorAll("#zakladki-profilu button")) {
  b.onclick = () => pokazZakladke(b.dataset.zakladka);
}

/**
 * Zwijane panele w Analizie (23.11.2026). Trener: „dodaj możliwość zwijania
 * poszczególnych paneli w analizie — wyjściowo wszystkie mają być zwinięte
 * i pokazują się dopiero, jak kliknę np. »Progress 1RM w bieżącym cyklu«”.
 * Tytuł jest przyciskiem (klik, Enter, spacja); strzałka rysuje się w CSS,
 * więc tytuł, który konsola przepisuje („Bieżący cykl: …”), jej nie gubi.
 * Rozwinięte zostają rozwinięte przy kolejnym kliencie — do odświeżenia strony.
 */
for (const sekcja of document.querySelectorAll("#zakladka-analiza .panel, #zakladka-analiza .karta")) {
  const naglowek = sekcja.querySelector(":scope > h2, :scope > h3");
  // Najważniejsze na wierzchu (24.12.2026) są zawsze rozwinięte — bez zwijania.
  if (!naglowek || sekcja.classList.contains("stala")) continue;
  sekcja.classList.add("zwijany", "zwiniety");
  naglowek.setAttribute("role", "button");
  naglowek.tabIndex = 0;
  naglowek.setAttribute("aria-expanded", "false");
  const przelacz = () => {
    const zwiniety = sekcja.classList.toggle("zwiniety");
    naglowek.setAttribute("aria-expanded", String(!zwiniety));
  };
  naglowek.addEventListener("click", przelacz);
  naglowek.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); przelacz(); }
  });
}

/** Prosto do „Analizy ruchu i biegu” — po zapisaniu analizy u klienta (25.12.2026). */
export function rozwinAnalizyRuchu() {
  const wiecej = $("#wiecej-analiz");
  if (!wiecej.open) {
    wiecej.dataset.zLinku = "1";
    wiecej.open = true;
  }
  const sekcja = $("#panel-analizy-ruchu");
  sekcja.classList.remove("zwiniety");
  sekcja.querySelector(":scope > h2")?.setAttribute("aria-expanded", "true");
  sekcja.scrollIntoView({ block: "start" });
}

function rysujCykle(plany) {
  const lista = $("#lista-cykli");
  lista.replaceChildren();
  if (plany.length === 0) {
    lista.append(el("p", "wskazowka", "Ten klient nie ma jeszcze żadnego cyklu."));
    return;
  }

  // Co robią przyciski przy cyklu — dotąd tylko w dymku „Nowej wersji".
  lista.append(el("p", "wskazowka",
    "„Otwórz” — edycja tego cyklu. „Nowa wersja” — kolejny cykl z tym samym "
    + "doborem ćwiczeń, połączony z tym."));

  // Najnowszy na górze — tam trener pracuje.
  for (const p of [...plany].reverse()) {
    const wiersz = el("div", "pozycja");
    const nazwa = el("div", "nazwa");
    nazwa.append(p.nazwaPlanu ? el("span", "nazwa-cyklu", p.nazwaPlanu) : `${p.wersja}.0`);
    if (p.id === kartoteka.aktywnyPlanId) {
      const znacznik = el("span", "znacznik-aktywny", "← widzi klient");
      znacznik.title = "Ten plan otwiera się pod linkiem klienta";
      nazwa.append(znacznik);
    }
    const status = el("span", `odznaka ${p.status.replace(/[łą]/g, "l")}`, p.status);
    if (p.zmianyCzekaja) {
      const czeka = el("span", "znacznik-zmian", "zmiany czekają");
      czeka.title = "Zmiany trenera czekają na zatwierdzenie — klient trenuje na poprzedniej wersji";
      nazwa.append(czeka);
    }

    const opisCyklu = p.cykl.doStartu !== null ? ` · start za ${p.cykl.doStartu} dni`
      : p.cykl.tydzien === null ? ""
        : p.cykl.poCyklu ? " · po cyklu" : ` · T${p.cykl.tydzien}/${p.cykl.tygodni ?? 6}`;
    const meta = el("div", "meta", `${p.cwiczen} ćwiczeń${opisCyklu}`);

    wiersz.append(nazwa, status, meta, sygnalAktywnosci(p.realizacja));

    const otworz = el("button", "", "Otwórz");
    otworz.onclick = () => otworzPlan(p.id);
    const kopiuj = el("button", "", "Nowa wersja");
    kopiuj.title = "Kopiuje dobór ćwiczeń jako kolejną wersję i łączy z tym cyklem";
    kopiuj.onclick = async () => {
      try {
        ustawObraz(await api(`/api/plany/${p.id}/kopia`, { method: "POST", body: {} }));
        ustawTydzien(1);
        rysujPlan();
      } catch (err) {
        alert(err.message);
      }
    };
    const usun = el("button", "link", "usuń");
    usun.onclick = async () => {
      if (!confirm(`Usunąć cykl ${p.wersja}.0? Znikną też oceny i wpisy klienta z tego cyklu.`)) return;
      await api(`/api/plany/${p.id}`, { method: "DELETE" });
      otworzKlienta(kartoteka.klient.id);
    };
    wiersz.append(otworz, kopiuj, usun);
    lista.append(wiersz);
  }
}

$("#wroc-do-klientow").onclick = pokazListe;

$("#nowy-cykl").onclick = async () => {
  const ostatni = kartoteka.plany.at(-1);
  const wersja = (ostatni?.wersja ?? 0) + 1;
  try {
    ustawObraz(ostatni
      ? await api(`/api/plany/${ostatni.id}/kopia`, { method: "POST", body: { wersja } })
      : await api("/api/plany", {
          method: "POST",
          body: { klient: kartoteka.klient.nazwa, wersja: 1 },
        }));
    ustawTydzien(1);
    rysujPlan();
  } catch (err) {
    alert(err.message);
  }
};

$("#zmien-nazwe").onclick = async () => {
  const nazwa = prompt("Nazwa klienta:", kartoteka.klient.nazwa);
  if (!nazwa?.trim() || nazwa === kartoteka.klient.nazwa) return;
  // Identyfikator zostaje — poprawienie literówki nie może rozdzielić historii.
  ustawKartoteke(await api(`/api/klienci/${kartoteka.klient.id}`, {
    method: "PUT", body: { nazwa },
  }));
  rysujKartoteke();
};

$("#link-klienta-karta").onclick = () => pokazLinkKlienta(kartoteka.klient.id);

/**
 * Scalenie dwóch kartotek tej samej osoby.
 *
 * Bierze się to z literówki w nazwisku: „Zofa K" i „Zofia K" to dwie
 * kartoteki, a orientuje się to zwykle po cyklu pracy. Usunięcie i wpisanie
 * od nowa znaczyłoby stratę wykonań, wagi i historii — scalenie je zachowuje.
 */
$("#polacz-klienta").onclick = async () => {
  const inni = (await api("/api/klienci")).filter((k) => k.id !== kartoteka.klient.id);
  if (inni.length === 0) return alert("Nie ma z kim łączyć — to jedyny klient.");

  const wybor = el("select");
  for (const k of inni) {
    const o = el("option", "", `${k.nazwa} — ${k.cykli} ${odmiana(k.cykli, ["cykl", "cykle", "cykli"])}`);
    o.value = k.id;
    wybor.append(o);
  }
  const pole = el("label", "", "Przenieś wszystko do ");
  pole.append(wybor);
  const pola = el("div", "pola-modulu");
  pola.append(pole);

  const polacz = el("button", "glowny", "Połącz");
  polacz.onclick = async () => {
    const cel = inni.find((k) => k.id === wybor.value);
    if (!confirm(
      `Wszystkie cykle, wykonania i pomiary wagi klienta „${kartoteka.klient.nazwa}" ` +
      `przejdą do „${cel.nazwa}", a ta kartoteka zniknie. Tego nie da się cofnąć. Na pewno?`)) return;
    polacz.disabled = true;
    try {
      const wynik = await api(`/api/klienci/${kartoteka.klient.id}/polacz`, {
        method: "POST", body: { celId: wybor.value },
      });
      zamknijModal();
      ustawKartoteke(wynik.kartoteka);
      rysujKartoteke();
    } catch (err) {
      alert(err.message);
      polacz.disabled = false;
    }
  };
  const anuluj = el("button", "", "Anuluj");
  anuluj.onclick = zamknijModal;
  const akcje = el("div", "akcje-modala");
  akcje.append(polacz, anuluj);

  pokazModal("Połącz z innym klientem",
    el("p", "", `Kartoteka „${kartoteka.klient.nazwa}" zostanie przeniesiona w całości i zniknie.`),
    pola,
    el("p", "wskazowka",
      "Link dostępowy przechodzi tylko wtedy, gdy klient docelowy jeszcze go nie ma. " +
      "Jeśli ma własny, zostaje jego — a stary adres przestaje działać."),
    akcje);
  $("#modal-zamknij").classList.add("ukryty");
};

$("#usun-klienta").onclick = async () => {
  const k = kartoteka.klient;
  const cykli = kartoteka.plany.length;
  const opis = cykli === 0
    ? "Ten klient nie ma żadnych cykli."
    : `Znikną ${cykli} ${odmiana(cykli, ["cykl", "cykle", "cykli"])} razem z ocenami klienta, `
      + "wpisanymi ciężarami i historią wagi.";
  if (!confirm(`Usunąć klienta „${k.nazwa}"?\n\n${opis}\nTego nie da się cofnąć.`)) return;

  // Kartoteka bez cykli to zwykle ślad po literówce — dlatego usuwanie jest
  // tu w ogóle, a nie tylko przy pojedynczych planach.
  await api(`/api/klienci/${k.id}`, { method: "DELETE" });
  pokazListe();
};

$("#panel-od-klienta > h2").addEventListener("click", () => {
  if (!$("#panel-od-klienta").classList.contains("zwiniety")) oznaczPrzejrzaneOdKlienta();
});

$("#nagrania-klienta").onclick = async () => {
  const wlacz = !kartoteka.klient.nagrania;
  try {
    ustawKartoteke(await api(`/api/klienci/${kartoteka.klient.id}/nagrania`, { method: "PUT", body: { wlaczone: wlacz } }));
    otworzKlienta(kartoteka.klient.id);
  } catch (err) { alert(err.message); }
};
