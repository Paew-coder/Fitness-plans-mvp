# Zasady dla asystentów AI (Codex i inni)

Projekt prowadzi trener (nie programista). Główne prace robi Claude Code;
inni asystenci robią **drobne zmiany i odpowiadają na pytania**. Czytaj ten
plik przed każdym zadaniem.

## Czym jest projekt
CraftMyPlan — plany treningowe siłowe dla klientów trenera.
- `silnik/` — obliczenia planu (ciężary z 1RM, tabela RPE, progresja, stres). Czysty TypeScript.
- `konsola/` — serwer (`serwer.ts`, Node 22, `node:sqlite`, **zero zależności npm**) i strony:
  - `konsola/serwer/` — trasy i widoki serwera, po jednym pliku na temat,
  - `konsola/public/` — konsola trenera (`app.js` spina ekrany z pozostałych plików, wspólny stan w `stan.js`),
  - `konsola/public/klient/` — aplikacja klienta na telefon (PWA; `app.js` i moduły, zapis treningów w `zapis.js`, `angielski.js`, `sw.js`; nowy plik dopisz do `SZKIELET` w `sw.js`),
  - `konsola/public/ruch/` — analiza ruchu (przysiad, bieg).
- `docs/` — dokumentacja; **`docs/04-roadmapa.md` to historia wszystkich zmian** (numerowane punkty) — zacznij od niej, żeby zrozumieć, co i dlaczego zrobiono.
- Kod, komentarze, nazwy i commity są po polsku.

## Twarde zasady
1. **Nigdy nie wysyłaj zmian na gałąź `claude/craftmyplan-training-app-hokugh` ani na `main`.**
   Serwer produkcyjny co minutę sam instaluje wszystko z tej gałęzi — niesprawdzona zmiana trafia od razu do klientów.
   Pracuj na własnej gałęzi `codex/<krótki-opis>`. Trener poprosi Claude'a o sprawdzenie i włączenie zmian.
2. **Żadnych danych klientów.** `konsola/dane/` (baza, nagrania) nie jest i nie może być w repozytorium.
   Nie wpisuj prawdziwych imion klientów do kodu, testów, dokumentacji ani commitów — używaj zmyślonych („Jan Przykładowy”).
   Repozytorium jest publiczne: żadnych haseł, kluczy, adresów serwera, danych hostingu.
3. **Bez nowych zależności npm** — tylko wbudowane moduły Node 22.
4. **Asystent AI nigdy nie liczy ciężarów, RPE, serii ani powtórzeń** — to robi silnik. AI tylko opisuje i podpowiada.
5. **Nie zmieniaj logiki obliczeń w `silnik/` ani w `konsola/kalibracja.ts`** bez wyraźnej prośby trenera — od tego zależą plany klientów.

## Przy każdej zmianie
- Testy muszą przechodzić: `cd konsola && npm test` oraz `cd silnik && npm test`.
  Przy zmianach ekranów są też przeglądy w przeglądarce: `npm run przeglad-ekranow` (konsola), `npm run przeglad-klienta` (telefon),
  `npm run przeglad-zapisu` (czy trening nie ginie: brak internetu, pełna pamięć, awaria serwera).
- Zmiana w aplikacji klienta (`konsola/public/klient/`):
  - podbij numer `CACHE` w `konsola/public/klient/sw.js` (np. `trening-v116` → `trening-v117`), inaczej telefony nie dostaną nowej wersji;
  - każdy nowy polski napis dodaj też po angielsku w `konsola/public/klient/angielski.js` (tablica `SLOWNIK`, a dla tekstów z liczbami — `WZORY`).
  - jeśli zmiana jest widoczna dla klienta, zaktualizuj instrukcję i film (prośba trenera, 02.01.2027): teksty w
    `konsola/public/instrukcja/index.html` i `en/index.html`, plansze w `konsola/narzedzia/instrukcja.ts`, potem
    `npm run instrukcja` i `npm run instrukcja -- en`.
- Wszystko ma działać na laptopie, iPadzie i telefonie, bez przewijania w bok.
- Dopisz punkt do `docs/04-roadmapa.md` (kolejny numer, data, co i dlaczego) — tuż przed linią
  „**Kopia bazy poza serwerem — odłożona 26.09.2026, zrobiona 24.12.2026 (punkt 193).**”.
- Commit po polsku, z dopiskiem `Co-Authored-By: Codex` na końcu, żeby było widać, kto co zmienił.

## Odpowiadając trenerowi
Po polsku, prostym językiem, bez żargonu, krótko. Jeśli pytanie dotyczy tego, jak coś działa,
sprawdź w kodzie i w `docs/04-roadmapa.md`, zamiast zgadywać. Gdy zmiana jest duża albo dotyka
obliczeń planu — zaproponuj, żeby zrobił ją Claude.
