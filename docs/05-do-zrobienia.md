# Do zrobienia — stan na 26.12.2026

Lista zebrana z roadmapy i pozostałych dokumentów. Każda pozycja została sprawdzona w kodzie: to, co okazało się zrobione, tu nie trafiło. Numery w nawiasach to punkty w [`04-roadmapa.md`](04-roadmapa.md).

## Krytyczne — mogą kosztować utratę danych albo treningów

| Co | Stan | Dlaczego |
|---|---|---|
| **Kopia poza serwerem bez pamiętania o niej** | otwarte | Przypomnienie widać dopiero po otwarciu konsoli, a kopie automatyczne leżą na tym samym serwerze co baza (193, 200). |
| **Powrót do poprzedniej wersji** | otwarte | Po ręcznym cofnięciu wersji automat w ciągu minuty wróci do najnowszej, także zepsutej. Do czasu poprawki trzeba go najpierw wyłączyć: [`WDROZENIE.md`](../WDROZENIE.md#gdy-coś-nie-działa). |

## Ważne

| Co | Stan | Dlaczego |
|---|---|---|
| **Widełki („W”) — zgoda na wgranie** | gotowe na osobnej gałęzi, **do decyzji trenera** | Nowy sposób progresji (214). Klienci zobaczą go dopiero po „ok” trenera. |
| **Plany, w których „»” albo „wpisz progresję” już zmieniły ciężary klienta** | otwarte, **do decyzji trenera** | Sam błąd naprawiony 29.12.2026 (punkt 215), ale w planach, w których zaszedł wcześniej, rozniesiony znak został przy niezrobionych tygodniach. Można go zdjąć automatycznie (tydzień bez treningu klienta nie może mieć jego sygnału) — to zmieni ciężary w trwających planach, więc czeka na zgodę. Znaku skasowanego przez „wpisz progresję” nie da się odtworzyć. |
| **„»” i „wpisz progresję” kasują podmianę ćwiczenia** | otwarte, **do decyzji trenera** | Podmiana od T5 znika po „wpisz progresję” i po „»” z T1–T4, a „»” z T5 wpisuje nowe ćwiczenie także w T1–T4. Pytanie przed kliknięciem mówi tylko o seriach, powtórzeniach i RPE. Kod: `silnik/src/progresja.ts`, pola `cwiczenieIdOverride` i `oneRMReczny`. |
| **Widełki: cofnięta podmiana na ćwiczenie bez kilogramów** | otwarte, drobne | Podmiana na ćwiczenie bez kg w T5–T6, potem „W”, potem cofnięcie podmiany i „Wyłącz”: liczba serii wpisana przez trenera w tych tygodniach nie wraca (jest 3 zamiast np. 5). Trzeba ją wpisać jeszcze raz. |
| **Nagrania w kopii zapasowej** | otwarte | Kopie automatyczne obejmują samą bazę. Nagrania są w kopii tylko wtedy, gdy trener kliknie „Pobierz nagrania”. |
| **Dostęp klienta przez sam link** | otwarte, **do decyzji trenera** | Link bez hasła przyjęto, gdy otwierał tylko plan. Teraz otwiera też notatki i nagrania klienta (157–160). |
| **Wersja testowa przed klientami** | otwarte, **do decyzji trenera** | Osobne miejsce do sprawdzenia zmiany, zanim zobaczą ją klienci (13, „Cztery rzeczy do przypomnienia”). 25.09.2026 trener zostawił obecny sposób. |
| **16 ćwiczeń BAZY z dopiskiem do sprawdzenia** | otwarte, **do decyzji trenera** | 14 „DO WERYFIKACJI” i 2 „UZUPEŁNIĆ”. Można je poprawić na ekranie „Baza ćwiczeń”. |

## Opcjonalne

**Ćwiczenia i filmy**

- 50 ćwiczeń BAZY bez filmu w danych repozytorium (104, 105).
- 1198 ćwiczeń z bibliotek czeka na weryfikację, w tym 143 bez decyzji, czy są jednostronne. Nie przeszkadza to w pracy, bo automat ich nie dobiera ([opis](08-biblioteki-cwiczen.md#6-weryfikacja-przez-trenera)).

**Aplikacja klienta**

- Kalendarz treningów z przesuwaniem dat i przypomnieniami. Odłożony przez trenera (15).
- Dopracowany ekran „Twój postęp” (73).
- Waga klienta: pole w telefonie i wykres w konsoli. Panel usunięty 25.12.2026 na życzenie trenera, dane zostały (208).
- Dźwięk na koniec przerwy. Dziś jest tylko wibracja, której iPhone nie obsługuje.

**Analiza ruchu** ([opis](06-analiza-ruchu.md#9-co-dalej))

- Wskazówki do przysiadu: ustawić progi na filmach klientów, na których trener widzi błąd (2–3 z boku, 2–3 z przodu), i poprawić słowa ([pytania](09-wskazowki-przysiad.md)).
- Martwy ciąg rumuński: sprawdzić na prawdziwym filmie z boku.
- Kolejne ćwiczenia: wyciskanie na ławce, wiosłowanie, hip thrust.
- Szkielet na żywo podczas nagrywania.
- Podpowiedzi AI, zatwierdzane przez trenera.

**Plan i silnik**

- Eksport do arkusza dla planów innych niż 6-tygodniowe (140).
- Jednostronne liczone podwójnie tylko w stresie centralnym, gdyby praktyka pokazała taką potrzebę (3a).

**Porządki w kodzie** (z audytu 25.12.2026)

- Zapisy pod starym linkiem, gdy trener zmienił link **i** zaczął nowy plan, zostają w telefonie (206). Tak samo, gdy nowy link klient otworzy w innej przeglądarce niż stary.
- Trasy telefonu (`/api/klient/…`) i ekran treningu dalej w dużych plikach; można je wydzielić przy następnej zmianie.
- Po konflikcie zapisu konsola bierze listę serii maksymalnych z serwera — 1RM wpisane przez trenera w tej samej chwili ginie.
- „Podmień od początku” zostawia przy nowym ćwiczeniu sygnał ciężaru z poprzedniego.
- Dwa komunikaty w telefonie mówią o tygodniach 1–6, choć plan może mieć 12.
- `narzedzia/sprawdz-kolko.ts` woła nieistniejącą już trasę eksportu.
- `npm run instrukcja` (instrukcja dla klientów) zatrzymuje się na zrzucie przerwy: licznik przerw jest teraz domyślnie wyłączony. Opublikowana instrukcja działa, ale nadal mówi „Przerwa liczy się sama”. Wersja dla trenera (`-- trener`) działa.

**Większe kroki, świadomie odłożone**

- Prawdziwe konta klientów.
- Rejestracja innych trenerów i płatności.
- Połączenie gałęzi roboczej z `main`. 25.09.2026: „zostaje jak jest” (13).

## Do potwierdzenia przez trenera

Tego nie da się sprawdzić w kodzie:

- Czy dane administratora do polityki prywatności są wpisane na serwerze. Bez nich strona pisze ogólnie „Twój trener”.
- Czy z historii repozytorium zniknęły dawne imiona klientów (116).
- Czy na prawdziwym iPhonie seria wpisana do połowy przed zgaszeniem ekranu czeka po powrocie (206) — sprawdzone tylko w przeglądarce.
- Czy przełączanie „Pokaz” / „Poradnik” zostało sprawdzone na prawdziwym iPhonie i iPadzie ([lista](07-filmy-cwiczen.md#5-sprawdzone)).

## Jak prowadzić tę listę

Zrobioną rzecz usuń stąd i opisz jako nowy punkt w [`04-roadmapa.md`](04-roadmapa.md). Nową dopisz od razu z priorytetem.
