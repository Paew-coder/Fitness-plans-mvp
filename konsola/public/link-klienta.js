/**
 * Okienko „Link dla klienta”: adres, wiadomość i język planu.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { api, el } from "./wspolne.js";
import { kartoteka } from "./stan.js";
import { otworzKlienta } from "./nawigacja.js";
import { pokazModal, zamknijModal } from "./modal.js";

/**
 * Link dla klienta. Jeden na klienta i na stałe — nie na plan.
 *
 * Wcześniej token wisiał przy planie, więc każdy nowy cykl znaczył nowy adres
 * do wysłania, a stary link zamrażał klienta na poprzednim planie. Teraz ten
 * sam adres pokazuje po prostu aktualny cykl.
 */
/**
 * Plan po angielsku (27.10.2026). Trener: „dodaj mi opcję przed wysłaniem
 * linku z planem do klienta, żeby oznaczyć dany plan na anglojęzyczny — wtedy
 * cały plan z linku ma być przetłumaczony na język angielski”.
 *
 * Pole przy linku zmienia język planu od razu (osobno od zapisu planu — nie
 * czeka na zatwierdzenie). Napisy aplikacji tłumaczy telefon; teksty trenera,
 * których żaden słownik nie zna — linie rozgrzewki i polskie nazwy ćwiczeń —
 * trener wpisuje tu po angielsku, sam albo z propozycją AI (do poprawienia
 * przed zapisem). Bez tłumaczenia tekst zostaje u klienta po polsku.
 */
async function sekcjaJezyka(planId, naZmiane = () => {}) {
  const sekcja = el("div", "jezyk-planu");
  let stan;
  try {
    stan = await api(`/api/plany/${planId}/jezyk`);
  } catch {
    return sekcja;
  }
  const wiersz = el("label", "jezyk-przelacznik");
  const pole = el("input");
  pole.type = "checkbox";
  pole.id = "plan-po-angielsku";
  pole.checked = stan.jezyk === "en";
  wiersz.append(pole, el("span", "", "Plan po angielsku — klient zobaczy cały plan w aplikacji po angielsku"));
  const komunikat = el("p", "wskazowka jezyk-komunikat");
  const teksty = el("div", "jezyk-teksty");
  const pola = new Map();

  const zbierz = () => Object.fromEntries([...pola].map(([pl, input]) => [pl, input.value.trim()]).filter(([, en]) => en));
  const zapisz = async (opis) => {
    try {
      stan = await api(`/api/plany/${planId}/jezyk`, { method: "PUT",
        body: { jezyk: pole.checked ? "en" : "pl", tlumaczenia: zbierz() } });
      for (const input of pola.values()) input.classList.remove("propozycja-ai");
      komunikat.textContent = opis;
      naZmiane(stan.jezyk);
    } catch (blad) {
      komunikat.textContent = blad.message;
    }
  };

  const rysujTeksty = () => {
    teksty.replaceChildren();
    pola.clear();
    teksty.classList.toggle("ukryty", !pole.checked);
    if (!pole.checked) return;
    if (stan.teksty.length === 0) {
      teksty.append(el("p", "wskazowka", "W planie nie ma Twoich tekstów do przetłumaczenia — cała reszta tłumaczy się sama."));
      return;
    }
    teksty.append(el("p", "wskazowka",
      "Te teksty wpisałeś Ty — przetłumacz je, bo inaczej klient zobaczy je po polsku. Resztę aplikacja tłumaczy sama."));
    for (const t of stan.teksty) {
      const w = el("label", "jezyk-tekst");
      const input = el("input");
      input.value = t.en ?? "";
      input.placeholder = "po angielsku";
      input.maxLength = 500;
      input.dataset.pl = t.pl;
      w.append(el("span", "jezyk-gdzie", t.gdzie), el("span", "jezyk-pl", t.pl), input);
      pola.set(t.pl, input);
      teksty.append(w);
    }
    const akcje = el("div", "akcje-modala");
    const zapiszB = el("button", "glowny", "Zapisz tłumaczenia");
    zapiszB.onclick = () => zapisz("Tłumaczenia zapisane — klient zobaczy je po odświeżeniu planu.");
    akcje.append(zapiszB);
    if (stan.ai) {
      const ai = el("button", "", "Zaproponuj tłumaczenie (AI)");
      ai.onclick = async () => {
        const puste = [...pola].filter(([, input]) => !input.value.trim()).map(([pl]) => pl);
        if (puste.length === 0) { komunikat.textContent = "Wszystkie teksty mają już tłumaczenie."; return; }
        ai.disabled = true;
        komunikat.textContent = "Tłumaczę…";
        try {
          const { propozycje } = await api(`/api/plany/${planId}/tlumacz`, { method: "POST", body: { teksty: puste } });
          for (const [pl, en] of Object.entries(propozycje)) {
            const input = pola.get(pl);
            if (input && !input.value.trim()) { input.value = en; input.classList.add("propozycja-ai"); }
          }
          komunikat.textContent = "Propozycje AI wpisane — sprawdź je i zapisz.";
        } catch (blad) {
          komunikat.textContent = blad.message;
        } finally {
          ai.disabled = false;
        }
      };
      akcje.append(ai);
    }
    teksty.append(akcje);
  };

  pole.onchange = async () => {
    await zapisz(pole.checked
      ? "Plan oznaczony jako angielski — klient zobaczy go po angielsku przy najbliższym otwarciu linku."
      : "Plan znów po polsku.");
    rysujTeksty();
  };
  rysujTeksty();
  naZmiane(stan.jezyk);
  sekcja.append(wiersz, teksty, komunikat);
  return sekcja;
}

export async function pokazLinkKlienta(klientId, planId = null) {
  try {
    const { sciezka, widocznyPlan } = await api(`/api/klienci/${klientId}/link`, {
      method: "POST", body: {},
    });
    const adres = `${location.origin}${sciezka}`;

    const pole = el("code", "", adres);
    const kopiuj = el("button", "glowny", "Kopiuj link");
    kopiuj.onclick = async () => {
      try {
        await navigator.clipboard.writeText(adres);
        kopiuj.textContent = "Skopiowane ✓";
      } catch {
        kopiuj.textContent = "Zaznacz i skopiuj ręcznie";
      }
    };
    const uniewaznij = el("button", "", "Unieważnij link");
    uniewaznij.onclick = async () => {
      if (!confirm("Stary link przestanie działać u klienta. Na pewno?")) return;
      await api(`/api/klienci/${klientId}/link`, { method: "DELETE" });
      zamknijModal();
      if (kartoteka?.klient.id === klientId) otworzKlienta(klientId);
    };
    // Instrukcja dla klienta (18.10.2026): film i opis krok po kroku pod
    // stałym adresem — do wysłania razem z linkiem przed pierwszym planem.
    // Sam link; „Kopiuj link + instrukcję” zdjęty 19.10.2026 — trener: „nie
    // działa prawidłowo, więc możesz go usunąć”.
    const akcje = el("div", "akcje-modala");
    akcje.append(kopiuj, uniewaznij);

    const linkInstrukcji = el("a", "");
    linkInstrukcji.target = "_blank";
    linkInstrukcji.rel = "noopener";
    // Plan po angielsku — instrukcja też po angielsku (27.10.2026).
    const ustawInstrukcje = (jezyk) => {
      const instrukcja = `${location.origin}/instrukcja${jezyk === "en" ? "/en" : ""}`;
      linkInstrukcji.href = instrukcja;
      linkInstrukcji.textContent = instrukcja;
    };
    ustawInstrukcje("pl");
    // Język planu, który klient zobaczy pod tym linkiem — przed wysłaniem.
    const planJezyka = planId ?? widocznyPlan ?? kartoteka?.plany?.at(-1)?.id ?? null;
    const tresc = [
      ...(planJezyka ? [await sekcjaJezyka(planJezyka, ustawInstrukcje)] : []),
      el("p", "", "Wyślij klientowi. Otworzy się na telefonie, działa też bez zasięgu."),
      pole,
      el("p", "wskazowka", "Przed pierwszym planem dołącz instrukcję — film i opis krok po kroku:"),
      linkInstrukcji,
    ];

    /**
     * Adres z paska przeglądarki bywa nie do wysłania.
     *
     * Trener kopiuje to, co widzi — czyli `localhost`. A na telefonie klienta
     * `localhost` znaczy jego własny telefon: link nie ma prawa zadziałać i nic
     * tego nie tłumaczy. Klient dostaje „nie można nawiązać połączenia",
     * trener nie wie dlaczego, i na tym kończy się pierwszy cykl.
     */
    const lokalny = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(location.origin);
    if (lokalny) {
      const ja = await api("/api/ja");
      if (ja.adresyWSieci?.length) {
        tresc.push(el("p", "wskazowka ostrzezenie",
          "⚠ Ten adres działa tylko na tym komputerze — „localhost” na telefonie "
          + "klienta znaczy jego telefon. Wyślij mu ten:"));
        for (const adres of ja.adresyWSieci) {
          tresc.push(el("code", "", `${adres}${sciezka}`));
        }
        tresc.push(el("p", "wskazowka",
          "Działa z telefonu w tej samej sieci Wi-Fi — także bez hasła do "
          + "konsoli, bo kluczem do planu jest sam link. Ten komputer musi być "
          + "włączony, a konsola uruchomiona. Żeby klient miał dostęp zawsze "
          + "i skądkolwiek — postaw konsolę na serwerze (instrukcja "
          + "WDROZENIE.md)."));
      } else {
        tresc.push(el("p", "wskazowka ostrzezenie",
          "⚠ Ten adres działa tylko na tym komputerze — „localhost” na telefonie "
          + "klienta znaczy jego telefon, więc link nie zadziała."));
        tresc.push(el("p", "wskazowka",
          "Nie widzę tego komputera w żadnej sieci — sprawdź Wi-Fi. Żeby klient "
          + "miał dostęp zawsze i skądkolwiek, postaw konsolę na serwerze: "
          + "instrukcja w pliku WDROZENIE.md."));
      }
    }
    // Szkic nie pokazuje się klientowi — lepiej powiedzieć to teraz niż
    // pozwolić wysłać link do pustej strony.
    tresc.push(widocznyPlan
      ? el("p", "wskazowka",
          "Ten sam link działa przez kolejne cykle: gdy oznaczysz nowy plan jako " +
          "wysłany, klient zobaczy go bez wymiany adresu.")
      : el("p", "wskazowka ostrzezenie",
          "⚠ Klient nie ma jeszcze aktywnego planu — zobaczy komunikat, że czekasz " +
          "z przygotowaniem. Szkic nie jest widoczny; oznacz plan jako „wysłany”."));
    tresc.push(el("p", "wskazowka",
      "Kto ma link, ten widzi plan — bez hasła. Przy kilkunastu klientach to " +
      "proporcjonalne. Gdyby link wyciekł, unieważnij go i wygeneruj nowy."));

    pokazModal("Link dla klienta", ...tresc, akcje);
  } catch (err) {
    alert(err.message);
  }
}
