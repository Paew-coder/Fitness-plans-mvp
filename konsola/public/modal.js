/**
 * Okienko na środku ekranu — otwieranie i zamykanie.
 * Wydzielone z `app.js` (25.12.2026).
 */
import { $ } from "./wspolne.js";

export function pokazModal(tytul, ...dzieci) {
  $("#modal-tytul").textContent = tytul;
  $("#modal-body").replaceChildren(...dzieci);
  $("#modal-zamknij").classList.remove("ukryty");
  $("#modal").classList.remove("ukryty");
}

export function zamknijModal() {
  $("#modal").classList.add("ukryty");
}

$("#modal-zamknij").onclick = () => $("#modal").classList.add("ukryty");
