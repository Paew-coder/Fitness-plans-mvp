# Stan aplikacji — 25.12.2026

Krótki opis tego, co CraftMyPlan robi **dziś**. Sprawdzony w kodzie, nie przepisany ze starszych dokumentów. Co dalej: [lista rzeczy do zrobienia](05-do-zrobienia.md). Skąd się to wzięło: [historia zmian](04-roadmapa.md).

## Co robi dla trenera

Konsola działa w przeglądarce, na laptopie, iPadzie i telefonie.

- **Układanie planu.** Do 5 dni i 12 pozycji w dniu, od 4 do 12 tygodni, a po nich opcjonalnie deload i dzień maksów. Są szablony, dobór ćwiczeń jednym kliknięciem, TOP SETY, superserie, rozgrzewka dnia i uwagi do ćwiczeń.
- **Ciężary liczą się same** z 1RM, tabeli RPE i ocen klienta. Obok widać obciążenie (stres), objętość i ostrzeżenia, np. o ćwiczeniu powtórzonym z poprzedniego cyklu.
- **Widełki** („W” przy ćwiczeniu, 214): zakres powtórzeń zamiast jednej liczby. Ciężar rośnie dopiero, gdy klient zrobi górę zakresu we wszystkich seriach. Na osobnej gałęzi, czeka na zgodę trenera ([instrukcja](instrukcja-trenera.pdf)).
- **Wersja robocza.** Zmiany w wysłanym planie klient widzi dopiero po „Zatwierdź”. Zmiany da się cofnąć.
- **Baza ćwiczeń:** 169 ćwiczeń trenera i 3420 z bibliotek filmów. Trener może dodać własne i poprawić każde.
- **Praca z klientami.** Skrzynka „Od klientów” (notatki, nagrania, oceny „za trudne”), panel „Wymaga uwagi” i profil klienta: plany, analiza, historia ćwiczenia.
- **Analiza ruchu i biegu** z filmu (niżej).
- **Dodatki.** Plan po angielsku, moduły biegu i oddechu, eksport do arkusza Excel (tylko plany na 6 tygodni).
- **Asystent AI** (tylko z kluczem do API): proponuje układ ćwiczeń, opisuje analizę słowami i podsuwa tłumaczenia. **Nie liczy** ciężarów, RPE, serii ani powtórzeń.

## Co robi dla klienta

Klient dostaje **jeden stały link**, bez konta i hasła. Może dodać go do ekranu głównego telefonu jak aplikację.

- Widzi dzisiejszy trening: ciężary, serie, powtórzenia i filmy ćwiczeń.
- Zapisuje serie na liście albo w prowadzeniu „seria po serii”. Licznik przerw jest domyślnie wyłączony.
- Ocenia ćwiczenie („OK”, „za łatwe”, „za trudne”). Ocena albo inny wpisany ciężar zmienia ciężary na dalszą część planu.
- Może zacząć bez serii maksymalnych. Ciężary policzą się wtedy z pierwszej wpisanej serii.
- Wysyła notatki i nagrania, a potem ogląda odpowiedzi trenera. Powiadomienia włącza sam.
- Po pierwszym otwarciu z zasięgiem trenuje także **bez internetu**. Zapisy czekają w telefonie i wychodzą, gdy wróci sieć. Na ekranie widać, czy trening jest u trenera, czeka, czy się nie zapisał.

## Z czego się składa

| Część | Do czego służy |
|---|---|
| [`silnik/`](../silnik/README.md) | Same obliczenia: ciężary, progresja, stres, kontrola planu. Nie zna bazy ani internetu. |
| [`konsola/`](../konsola/README.md) | Serwer, baza danych i ekrany trenera. Serwer pyta silnik o wszystkie liczby. |
| [`konsola/public/klient/`](../klient/README.md) | Aplikacja klienta w telefonie. Korzysta z tego samego serwera. |
| [`konsola/public/ruch/`](06-analiza-ruchu.md) | Analiza ruchu. Film liczy się w przeglądarce trenera, bez wysyłania do zewnętrznej usługi. Film z podsumowaniem można zapisać przy kliencie (bieg, przysiad, martwy ciąg, wykroki, wyciskanie nad głowę, inne), a pełną analizę do pliku. |

Całość działa na Node 22, bez dodatkowych bibliotek npm. Eksport do Excela wymaga Pythona, a przerabianie nagrań programu `ffmpeg`; oba są w obrazie serwera.

## Gdzie są dane i kopie

- **Plany, klienci, treningi, oceny i notatki** są w jednym pliku bazy SQLite, w `konsola/dane/`. Nagrania to osobne pliki w tym samym katalogu. Nic z tego nie trafia do repozytorium.
- **Kopie bazy robią się same:** raz na dobę, przed przebudową bazy i przed każdą aktualizacją serwera. Zostaje 30 ostatnich z każdego rodzaju, najdłużej 90 dni (pięć najnowszych zawsze). Leżą na tym samym serwerze co baza i **nie obejmują nagrań**.
- **Kopię poza serwerem robi trener:** „Pobierz bazę” i „Pobierz nagrania” na liście klientów. Konsola przypomina po 7 dniach, ale tylko wtedy, gdy się ją otworzy.
- **Powrót z kopii:** `npm run przywroc`, opis w [`konsola/README.md`](../konsola/README.md#kopia-na-twoim-komputerze-od-24122026).
- Nagrania klienta usuwają się po 90 dniach bez aktywności i bez wysłanego planu, a analizy ruchu i biegu po roku.

## Jak zmiany trafiają do klientów

1. Zmiana trafia na gałąź roboczą w GitHubie.
2. Serwer sprawdza ją co minutę. Gdy jest coś nowego i testy przeszły, robi kopię bazy, pobiera zmianę i uruchamia się na nowo.
3. Telefon pobiera nową wersję w tle i pokazuje ją przy następnym otwarciu.

**Przed wdrożeniem GitHub uruchamia komplet testów** (202). Wersja, która ich nie przejdzie, nie trafia do klientów. Gdy GitHub nie odpowiada przez godzinę, wersja wchodzi bez wyniku, po zrobieniu kopii bazy. Testów jest ponad 1600 (364 silnika, reszta konsoli) i na 25.12.2026 wszystkie przechodzą.

## Czego świadomie nie ma

- Kont i haseł dla klientów: dostęp daje link.
- Rejestracji innych trenerów i płatności.
- Pól na kontuzje i historię leczenia.
- Kalendarza treningów z datami.

## Pozostałe dokumenty

| Dokument | Zawartość |
|---|---|
| [`05-do-zrobienia.md`](05-do-zrobienia.md) | Co jest do zrobienia, z priorytetami |
| [`instrukcja-trenera.pdf`](instrukcja-trenera.pdf) | Instrukcja dla trenera, na razie rozdział „Widełki” |
| [`04-roadmapa.md`](04-roadmapa.md) | Pełna historia zmian i decyzji, ze spisem tematów |
| [`WDROZENIE.md`](../WDROZENIE.md) | Serwer: instalacja, aktualizacje, kopie |
| [`README.md`](../README.md) | Uruchomienie na własnym komputerze |
| [`02-silnik-obliczeniowy.md`](02-silnik-obliczeniowy.md) | Wzory z arkusza (późniejsze zmiany są w roadmapie) |
| [`06-analiza-ruchu.md`](06-analiza-ruchu.md), [`instrukcja-badania-sztanga.md`](instrukcja-badania-sztanga.md) | Analiza ruchu i badanie przysiadu |
| [`09-wskazowki-przysiad.md`](09-wskazowki-przysiad.md) | Wskazówki do przysiadu (wersja testowa): zasady, progi, źródła |
| [`07-filmy-cwiczen.md`](07-filmy-cwiczen.md), [`08-biblioteki-cwiczen.md`](08-biblioteki-cwiczen.md), [`zasady-klasyfikacji.md`](dane/zasady-klasyfikacji.md) | Filmy, biblioteki i zasady opisywania ćwiczeń |
| [`arkusz/README.md`](../arkusz/README.md) | Poprawki w arkuszu 5.18 |
| [`01-analiza-zrodel.md`](01-analiza-zrodel.md), [`03-architektura.md`](03-architektura.md), [`05-base44-co-przeniesc.md`](05-base44-co-przeniesc.md) | Historyczne: analiza i projekt sprzed budowy aplikacji |
