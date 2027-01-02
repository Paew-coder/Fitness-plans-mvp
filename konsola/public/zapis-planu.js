/**
 * Zapis planu na serwer: z krótką zwłoką po każdej zmianie i z pogodzeniem
 * tego, co w międzyczasie wpisał klient. Wydzielone z `app.js` (25.12.2026).
 */
import { $, api } from "./wspolne.js";
import { obraz, poZapisie, ustawObraz, ustawPoZapisie } from "./stan.js";
import { rysujAnalize, rysujDni, rysujSerieMax } from "./nawigacja.js";
import { dopiszKrok, historia, migawka } from "./cofanie.js";
import { przepiszWpisyKlienta } from "./wpisy-klienta.js";

let czekaZapis = null;

/**
 * Co należy do klienta, a nie do trenera.
 *
 * Oceny treningu i serie maksymalne wpisane z telefonu trafiają do tego samego
 * planu, który trener ma otwarty na ekranie. Gdy oba zapisy się miną, wygrywa
 * ten późniejszy — i kopia trenera, sprzed oceny, kasowała to, co klient
 * właśnie wpisał. Ciężary wracały do poprzednich, bez śladu na ekranie.
 *
 * Serwer odrzuca teraz zapis oparty na nieaktualnej wersji i oddaje świeży
 * plan. Tutaj przenosimy z niego to, co należy do klienta, na to, co trener
 * ma przed sobą — i zapisujemy jeszcze raz. Bez pytania go o cokolwiek, bo
 * nie ma tu żadnej sprzeczności do rozstrzygnięcia: każda strona zmieniała
 * co innego.
 */
function przejmijOdKlienta(mojPlan, swiezyPlan) {
  przepiszWpisyKlienta(mojPlan, swiezyPlan);
  mojPlan.serieMaksymalne = swiezyPlan.serieMaksymalne;
  return mojPlan;
}

export function zapiszPozniej(opis = null) {
  if (obraz !== historia.obraz && obraz?.zapisany.id === historia.idPlanu) historia.obraz = obraz;
  if (!historia.przywracanie && !historia.wSerii && historia.stan) {
    dopiszKrok({ stan: historia.stan, opis: opis ?? "zmiana w planie" });
    historia.wSerii = true;
  }
  historia.opisSerwera = null;
  const numer = ++historia.numerZapisu;
  $("#zapis").textContent = "zapisywanie…";
  clearTimeout(czekaZapis);
  czekaZapis = setTimeout(async () => {
    const wyslij = () => api(`/api/plany/${obraz.zapisany.id}`, {
      method: "PUT",
      body: {
        plan: obraz.zapisany.plan,
        dataStartu: obraz.zapisany.dataStartu,
        status: obraz.zapisany.status,
        zmieniony: obraz.zapisany.zmieniony,
      },
    });

    /*
     * Zmiana w trakcie zapisu (12.12.2026). Odpowiedź serwera podmieniała cały
     * plan — także wtedy, gdy trener zdążył w międzyczasie coś zmienić (np.
     * „Od T5” w pytaniu o podmianę) i ta zmiana czeka już na kolejny zapis.
     * Wtedy zostaje plan z ekranu; z odpowiedzi bierzemy tylko znacznik wersji,
     * a resztę przyniesie następny zapis.
     */
    const przyjmij = (odp) => {
      if (numer !== historia.numerZapisu && odp.zapisany.id === obraz.zapisany.id) {
        obraz.zapisany.zmieniony = odp.zapisany.zmieniony;
        return false;
      }
      ustawObraz(odp);
      return true;
    };
    try {
      let przyjeta;
      try {
        przyjeta = przyjmij(await wyslij());
      } catch (err) {
        if (!err.aktualny) throw err;
        // Ktoś nas ubiegł — godzimy obie wersje i próbujemy raz jeszcze.
        obraz.zapisany.plan = przejmijOdKlienta(obraz.zapisany.plan, err.aktualny.zapisany.plan);
        obraz.zapisany.zmieniony = err.aktualny.zapisany.zmieniony;
        przyjeta = przyjmij(await wyslij());
      }
      if (!przyjeta) return;   // następny zapis już czeka — on narysuje wynik
      historia.obraz = obraz;
      // Krok skończony, gdy po nim nic więcej nie czeka na zapis.
      if (numer === historia.numerZapisu) Object.assign(historia, { stan: migawka(), wSerii: false });
      $("#zapis").textContent = "zapisano";
      rysujAnalize();
      rysujDni();
      rysujSerieMax();
      if (poZapisie) { const f = poZapisie; ustawPoZapisie(null); f(); }
    } catch (err) {
      $("#zapis").textContent = `błąd: ${err.message}`;
    }
  }, 350);
}

/** Najpierw dokończony zapis trenera — zatwierdzenie ma objąć ostatnią zmianę. */
export function poZapisieTrenera(wykonaj) {
  if ($("#zapis").textContent === "zapisywanie…") ustawPoZapisie(wykonaj);
  else wykonaj();
}
