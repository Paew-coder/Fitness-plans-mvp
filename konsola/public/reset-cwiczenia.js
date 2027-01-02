/**
 * Inne ćwiczenie w wierszu zaczyna czysto (02.01.2027). Trener: „jak robię
 * nową wersję planu i zmieniam ćwiczenie na inne, komentarze i opcje po lewej
 * stronie, takie jak top set, mają się resetować i nie przechodzić do nowego”.
 *
 * Znikają: uwaga 💬, TOP SET, „G”, „S”, „R”, „↗”, „±”, „W” oraz to, co w
 * tygodniach należało do starego ćwiczenia (podmiana „od T…”, ręczny 1RM,
 * ciężar na sztywno). Opcja oddaje przy tym liczby tak, jak po wyłączeniu jej
 * przyciskiem: „W” i „↗” przywracają to, co było przed nimi, „G” i „S”
 * czyszczą serie, powtórzenia i RPE. Serie, powtórzenia i RPE wpisane ręcznie
 * zostają. Wpisów klienta nie dotyka.
 *
 * Czysty moduł (bez ekranu) — używa go konsola i losowanie ćwiczeń na serwerze.
 * `topSet: false` zostawia TOP SET: przy losowaniu należy do szablonu.
 */
const TYGODNIA = ["cwiczenieIdOverride", "oneRMReczny", "ciezarOverride"];
const LICZBY_ROLI = ["serie", "powtorzenia", "rpe", "procent"];

/** „W” oddaje serie, powtórzenia i RPE sprzed włączenia. */
function zdejmijWidelki(slot) {
  if (!slot.widelki) return;
  for (const [t, p] of Object.entries(slot.przedWidelkami ?? {})) {
    slot.tygodnie ??= {};
    slot.tygodnie[t] = { ...p, ...(slot.tygodnie[t] ?? {}) };
  }
  delete slot.widelki;
  delete slot.przedWidelkami;
}

/** „↗” oddaje RPE i powtórzenia — poza tymi, które trener potem zmienił. */
function zdejmijRpeRosnace(slot) {
  const przed = slot.przedRpeRosnacym;
  if (!przed) return;
  const tygodnie = Object.keys(przed.rpe ?? {}).sort((a, b) => a - b);
  tygodnie.forEach((t, i) => {
    const p = slot.tygodnie?.[t];
    if (!p) return;
    const wpisaneRpe = Math.round((7.5 + 2.5 * i / (tygodnie.length - 1)) * 2) / 2;
    if (p.rpe === wpisaneRpe) {
      if (przed.rpe[t] == null) delete p.rpe;
      else p.rpe = przed.rpe[t];
    }
    const wpisane = przed.powtorzenia?.[t];
    if (wpisane !== undefined && p.powtorzenia === wpisane) delete p.powtorzenia;
  });
  delete slot.przedRpeRosnacym;
}

/** Czyści ustawienia starego ćwiczenia w miejscu. Zwraca, czy coś zniknęło. */
export function wyczyscUstawieniaCwiczenia(plan, slot, { topSet = true } = {}) {
  const przed = JSON.stringify([slot, plan.topSety]);
  zdejmijWidelki(slot);
  zdejmijRpeRosnace(slot);
  const zmianaRoli = slot.bojGlowny !== undefined || slot.bojSilowy !== undefined;
  for (const p of Object.values(slot.tygodnie ?? {})) {
    for (const pole of zmianaRoli ? [...TYGODNIA, ...LICZBY_ROLI] : TYGODNIA) delete p?.[pole];
  }
  for (const pole of ["bojGlowny", "bojSilowy", "trybCiezaru", "przesunieciePowtorzen", "uwaga"]) delete slot[pole];
  if (topSet) {
    // Wpis zostaje wyłączony, bez RPE i procentów starego — włączone „T” zaczyna od szablonu.
    for (const [i, t] of (plan.topSety ?? []).entries()) {
      if (t.slotPositionId !== slot.positionId) continue;
      plan.topSety[i] = { dzien: t.dzien, wlaczony: false, slotPositionId: t.slotPositionId };
    }
  }
  return JSON.stringify([slot, plan.topSety]) !== przed;
}
