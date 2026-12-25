/**
 * Powiadomienia na telefon o odpowiedzi trenera: stan, włączanie i wyłączanie
 * w „Więcej”. Samo wyświetlenie powiadomienia robi `sw.js`.
 */

import { rysuj } from "./akcje.js";
import { jestDodana } from "./banery.js";
import { $, okienko } from "./pomocnicze.js";
import { TOKEN, widok } from "./stan.js";

/*
 * Powiadomienia na telefon (29.11.2026): Web Push. Android — w przeglądarce;
 * iPhone/iPad — dopiero z aplikacji dodanej do ekranu początkowego (iOS 16.4+).
 * Stan: „nieobslugiwane”, „ios-dodaj”, „zablokowane”, „wylaczone”, „wlaczone”.
 */
const KLUCZ_PROPOZYCJI_POWIADOMIEN = `powiadomienia-nie-${TOKEN}`;
export let stanPowiadomien = "nieobslugiwane";
export const propozycjaPowiadomienOdrzucona = () => {
  try { return localStorage.getItem(KLUCZ_PROPOZYCJI_POWIADOMIEN) === "1"; } catch { return false; }
};
export const odrzucPropozycjePowiadomien = () => {
  try { localStorage.setItem(KLUCZ_PROPOZYCJI_POWIADOMIEN, "1"); } catch { /* trudno */ }
};
const wspieraPowiadomienia = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const zB64u = (s) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(b, (z) => z.charCodeAt(0));
};
async function subskrypcjaTelefonu() {
  if (!wspieraPowiadomienia()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}
export async function sprawdzPowiadomienia() {
  const ua = navigator.userAgent;
  const apple = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (!wspieraPowiadomienia()) stanPowiadomien = apple && !jestDodana() ? "ios-dodaj" : "nieobslugiwane";
  else if (Notification.permission === "denied") stanPowiadomien = "zablokowane";
  else {
    let sub = null;
    try { sub = await subskrypcjaTelefonu(); } catch { /* jak bez subskrypcji */ }
    stanPowiadomien = sub && Notification.permission === "granted" ? "wlaczone" : "wylaczone";
    // Serwer mógł zgubić subskrypcję (np. przeniesienie) — odnawiamy po cichu.
    if (sub && stanPowiadomien === "wlaczone") {
      fetch(`/api/klient/${TOKEN}/powiadomienia`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ subskrypcja: sub.toJSON() }) }).catch(() => {});
    }
  }
  rysujPowiadomienia();
}
const OPIS_POWIADOMIEN = {
  nieobslugiwane: "Ta przeglądarka nie pokazuje powiadomień",
  "ios-dodaj": "Na iPhonie najpierw dodaj aplikację do ekranu początkowego i otwórz ją stamtąd",
  zablokowane: "Zablokowane w ustawieniach telefonu — odblokuj je dla tej strony",
  wylaczone: "Wyłączone — dotknij, żeby wiedzieć, kiedy trener odpowie",
  wlaczone: "Włączone na tym telefonie — dotknij, żeby wyłączyć",
};
export function rysujPowiadomienia() {
  // Tylko gdy trener włączył nagrania — o nich są powiadomienia.
  $("#pokaz-powiadomienia").classList.toggle("ukryty", !widok?.nagrania);
  $("#opis-powiadomien").textContent = OPIS_POWIADOMIEN[stanPowiadomien];
}
export async function przelaczPowiadomienia() {
  if (stanPowiadomien === "ios-dodaj") {
    await okienko({ tytul: "Powiadomienia na iPhonie", akapity: [
      "iPhone pokazuje powiadomienia tylko z aplikacji dodanej do ekranu początkowego.",
      "Dotknij ikony udostępniania (kwadrat ze strzałką), potem „Do ekranu początkowego”. Otwórz aplikację z ikony i włącz powiadomienia w „Więcej”.",
    ], tak: "Rozumiem" });
    return;
  }
  if (stanPowiadomien === "nieobslugiwane" || stanPowiadomien === "zablokowane") {
    await okienko({ tytul: "Powiadomienia", akapity: [OPIS_POWIADOMIEN[stanPowiadomien] + "."], tak: "Rozumiem" });
    return;
  }
  try {
    if (stanPowiadomien === "wlaczone") {
      const sub = await subskrypcjaTelefonu();
      if (sub) {
        await fetch(`/api/klient/${TOKEN}/powiadomienia`, { method: "DELETE", headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
    } else {
      if (await Notification.requestPermission() !== "granted") { await sprawdzPowiadomienia(); return; }
      const { klucz } = await (await fetch(`/api/klient/${TOKEN}/powiadomienia`)).json();
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: zB64u(klucz) });
      const odp = await fetch(`/api/klient/${TOKEN}/powiadomienia`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ subskrypcja: sub.toJSON() }) });
      if (!odp.ok) { await sub.unsubscribe(); throw new Error(); }
      odrzucPropozycjePowiadomien();
    }
  } catch {
    alert("Nie udało się zmienić powiadomień — sprawdź zasięg i spróbuj jeszcze raz.");
  }
  await sprawdzPowiadomienia();
  rysuj();
}
$("#pokaz-powiadomienia").onclick = () => przelaczPowiadomienia();
