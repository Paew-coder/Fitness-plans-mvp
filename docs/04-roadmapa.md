# 04 — Roadmapa i migracja

> **Jak czytać ten plik (stan na 25.12.2026).** To historia zmian: nic z niej nie znika, a nowe punkty dochodzą na końcu listy. Opis obecnej aplikacji jest w [`00-stan-aplikacji.md`](00-stan-aplikacji.md), a lista spraw otwartych w [`05-do-zrobienia.md`](05-do-zrobienia.md).
>
> * Każdy punkt opisuje stan **z dnia, w którym powstał**. Gdy dwa punkty mówią co innego, obowiązuje **późniejszy**.
> * Fazy 0–6 na początku to pierwotny plan z sierpnia 2026. Wszystkie są zamknięte.
> * Dopisek „**Nieaktualne od …**” w ramce pokazuje miejsca, które się zmieniły.
> * Punkty 1–7 to decyzje z początku projektu; punkt 1 mówi, że klienci stacjonarni zostają poza systemem.
> * Punktu 192 nie ma: numeracja przeskakuje ze 191 na 193.
> * Punkt najszybciej znaleźć wyszukiwaniem, np. `**74.`
>
> **Części pliku:** [Faza 0](#faza-0--jądro-i-złoty-zestaw-testowy) · [Faza 1](#faza-1--konsola-trenera-klient-dalej-na-arkuszu) · [Faza 2](#faza-2--aplikacja-klienta) · [Faza 3](#faza-3--to-czego-arkusz-nie-umiał) · [Faza 3,5](#faza-35--wersja-produkcyjna-dla-trenera) · [Faza 4](#faza-4--warstwa-ai) · [Faza 5](#faza-5--klient-jako-encja-nie-kolumna) · [Faza 6](#faza-6--progresja-z-szablonu-i-dwa-błędy-które-ją-zasłaniały) · [Migracja danych](#migracja-danych) · [Decyzje podjęte — punkty 1–198](#decyzje-podjęte)
>
> **Punkty według tematu**
>
> | Temat | Numery punktów |
> |---|---|
> | Progresja, RPE, części planu | 2, 7, 11, 22, 23, 27, 31–33, 43, 58, 82, 97, 100, 118, 140, 214, 216, 217, 219 |
> | Ciężary, 1RM, oceny klienta | 8, 12, 15–18, 26, 28, 39, 41, 44, 45, 48, 59, 61, 74, 84–86, 98, 132, 133, 186–188, 190 |
> | TOP SET i rozgrzewka | 5, 6, 25, 34, 40, 47, 133, 136 |
> | Dwubój olimpijski | 65, 66, 71, 81, 187 |
> | Baza ćwiczeń i klasyfikacja | 3, 14, 36, 46, 62, 64, 67–69, 76, 77, 79, 92, 105, 116, 117, 121, 122, 124, 125, 135 |
> | Filmy ćwiczeń | 50–52, 62, 104–107 |
> | Szablony, dobór ćwiczeń, Base44 | 9, 10, 13, 24, 30, 42 |
> | Układanie planu w konsoli | 4, 21, 53–57, 80, 96, 99, 123, 126, 128, 130, 131, 142, 150, 155, 169–172, 198 |
> | Profil klienta, stres, analiza | 127, 137–139, 145–149, 151–154, 156, 163, 185, 198 |
> | Aplikacja klienta na telefonie | 19, 20, 29, 37, 38, 60, 63, 70, 72, 73, 75, 83, 87–89, 93–95, 101–103, 113, 129, 189, 194, 195, 197 |
> | Zakończenie cyklu, „Wymaga uwagi” | 143, 144, 164, 166 |
> | Notatki, nagrania, odpowiedzi, powiadomienia | 157–162, 166, 167, 171, 198 |
> | Język angielski i instrukcja dla klienta | 91, 119, 120 |
> | Analiza ruchu i biegu | 49, 108–112, 114, 115, 134, 141, 165, 168, 173–184 |
> | Bieg i oddech w planie | 35 |
> | Arkusz (eksport, import) | 5, 86, 90, 96, 140 |
> | Serwer, kopie, bezpieczeństwo, prywatność | 78, 107, 116, 158, 159, 191, 193, 196 |

## Zasada prowadząca

**Arkusz przestaje być używany dopiero wtedy, gdy aplikacja policzy to samo co on — co do grosza.** Do tego momentu obie rzeczy chodzą równolegle, a arkusz jest wyrocznią. Żadna faza poniżej nie wymaga porzucenia arkusza z góry.

> **Nieaktualne:** okres równoległej pracy z arkuszem jest zamknięty. Plany powstają w konsoli, a klient dostaje je w telefonie. Arkusz `.xlsx` został jako dodatkowy eksport, i to tylko dla planów na 6 tygodni (punkt 140).

Fazy są ułożone tak, że każda daje coś użytecznego sama z siebie i żadna nie jest wyrzucana w następnej.

---

## Faza 0 — Jądro i złoty zestaw testowy

*Nic dla klienta. Wszystko dla reszty projektu.*

1. Repo, TypeScript, pakiet `silnik/` bez zależności.
2. Wgranie danych referencyjnych z `docs/dane/` (już wyciągnięte i zweryfikowane).
3. Implementacja funkcji z `02-silnik-obliczeniowy.md`, po kolei:
   `oblicz1RM` → `procent1RM` → `mnoznikAdaptacji` → `korektaPowtorzen` → `powtorzeniaAkcesorium` → `obliczCiezar` → `stresSlotu` → `bilansTygodnia` → `ocenaNorm` → walidatory.
4. Zrzut 3–4 realnych planów z Dysku do JSON (przeliczonych, `data_only=True`).
5. Testy: dla każdego slotu × tygodnia zgodność ciężaru co do grosza i stresu do 0,1.

**Wyjście fazy:** biblioteka, której liczby zgadzają się z arkuszem. Bez tego reszta jest zgadywaniem.

**Miejsca, gdzie się wyłoży za pierwszym razem** (sprawdzić najpierw): kolejność zaokrągleń w trybie `trzymaj z bloku`, `MAX(skok kg; 0,5)`, kumulacja mnożnika przez restart w T4, ćwiczenia bez kg wyświetlające nazwę progresji zamiast liczby, deduplikacja 1RM przez `MAX`.

---

## Faza 1 — Konsola trenera, klient dalej na arkuszu

*Pierwsza faza, która oszczędza czas — Twój.*

1. ~~Import istniejącego planu z `.xlsx`~~ — **zrobione**. `silnik/src/import-arkusza.ts`, mapowanie slotów po `position_id`, wykrywanie ćwiczeń spoza BAZY.
2. ~~Walidacja planu z czytelnym raportem~~ — **zrobione**. `npm run sprawdz -- plan.xlsx`: co blokuje wysyłkę, co sprawdzić, obciążenie z normami, zgodność arkusza z silnikiem.
3. ~~Kreator planu: 5 dni × 12 slotów, dobór z filtrem kategorii, analiza na żywo~~ — **zrobione**. [`konsola/`](../konsola/README.md).
4. ~~Eksport do `.xlsx` w formacie 5.18~~ — **zrobione**. Klient dostaje arkusz z żywymi formułami i niczego nie zauważa. Sprawdzone: plan z konsoli → arkusz → przeliczenie → 500 wartości zgodnych.
5. ~~Import istniejącego planu do konsoli~~ — **zrobione**. Wczytuje plik 5.17/5.18, wypisuje ćwiczenia spoza BAZY. Kółko domknięte: konsola → arkusz → konsola daje te same liczby.
6. ~~Przenoszenie slotów~~ — **zrobione**. Strzałki zamieniają treść slotów, nie wiersze — `position_id` i `Lp.` zostają przy miejscu, jak w arkuszu.
7. ~~Kopiowanie planu jako nowej wersji~~ — **zrobione**. Kopia czyści odczucia klienta i wskazuje poprzedni cykl, więc ostrzeżenie o powtórkach działa od razu.

**Faza 1 domknięta.** Plany powstają w konsoli, wychodzą jako arkusz, wracają z powrotem.

**Postgres odłożony.** Konsola zapisuje plany do plików JSON i chodzi u trenera na komputerze bez stawiania serwera. Schemat z `03-architektura.md` zostaje aktualny — silnik nie wie, skąd biorą się dane, więc podmiana magazynu na bazę to zmiana jednego pliku. Bazy potrzeba dopiero przy fazie 2, gdy klient loguje się z telefonu.

> **Nieaktualne od fazy 3,5:** dane nie leżą już w plikach JSON, tylko w bazie SQLite (`node:sqlite`). Postgresa nie ma i nie jest potrzebny.

**Nowy walidator, którego nie było w planie** — `POZA_BAZA`. Ćwiczenie wpisane z literówką nie trafia do BAZY, więc arkusz pomija slot po cichu: bez ciężaru, bez stresu, poza objętością. Żadna z 11 kontroli w zakładce Analiza tego nie łapie.

**Wyjście fazy:** plany powstają w aplikacji, wychodzą jako arkusz. Znika LISTY, znika ręczne pilnowanie kolejności wierszy, znika kopiowanie plików przy nowej wersji, pojawia się walidacja przed wysyłką.

**To jest moment, w którym można się zatrzymać na dłużej.** Jeśli reszta projektu utknie, faza 1 sama w sobie zwraca kilka godzin przy każdym nowym planie.

---

## Faza 2 — Aplikacja klienta

*Faza, w której arkusz przestaje jeździć mailem.*

1. ~~Dostęp klienta, PWA, offline-first~~ — **zrobione**. Zamiast kont: link z tokenem (192 bity), do unieważnienia w konsoli. Service worker + kolejka w przeglądarce, więc oceny nie giną bez zasięgu.
2. ~~Ekran `Serie maksymalne`, ekran treningu, feedback trzystanowy~~ — **zrobione**. [`klient/`](../klient/README.md).
3. ~~Pętla zamyka się w aplikacji~~ — **zrobione i sprawdzone na żywo**: „za łatwe" w T1 → mnożnik 1,05 → ciężar 85 → 87,5 kg w T2. Bez odsyłania arkusza.
4. ~~Historia wykonań~~ — **zrobione**. Każde dotknięcie zapisuje się z datą.
5. ~~Wpisywanie faktycznie wykonanego ciężaru i powtórzeń~~ — **zrobione**. Pola zwinięte pod oceną: kto chce, dotyka „zapisz, co poszło"; kto nie chce, ocenia i idzie dalej.
6. ~~Ekran postępu klienta: 1RM w czasie, frekwencja, waga~~ — **zrobione**. Ciężary w czasie z szacowanym 1RM, frekwencja tydzień po tygodniu, log wagi (jeden wpis na dzień).
7. Eksport `.xlsx` zostaje. Klienci stacjonarni i ci, którzy wolą arkusz, dostają arkusz.

**O dostępie bez hasła — świadomy kompromis.** Kto ma link, ten widzi plan. Przy kilkunastu klientach to proporcjonalne, a konta z hasłami to osobny kawałek pracy i kłopot dla klienta. Gdy dojdą setki klientów albo dane wrażliwe (kontuzje, historia zdrowotna), trzeba to zamienić na prawdziwe konta — i wtedy przyda się baza z `03-architektura.md`.

> **Do przemyślenia od 29.11.2026:** aplikacja przechowuje też nagrania i notatki klientów (punkty 157–160), więc link bez hasła otwiera więcej niż sam plan. Sprawa jest na liście: [`05-do-zrobienia.md`](05-do-zrobienia.md).

**Wyjście fazy:** klient online realizuje plan z telefonu, trener widzi realizację.

---

## Faza 3 — To, czego arkusz nie umiał

**Domknięta.** Kolejność była wg tego, co najczęściej bolało:

1. ~~**Walidator powtórek między cyklami**~~ — `POWTORKA_Z_POPRZEDNIEGO`. **Zrobione.** Otwarty temat Marka Nowaka (nakładanie się ćwiczeń) rozwiązał się sam.
2. ~~**Automatyczna aktualizacja 1RM z wykonań**~~ — **zrobione.** `silnik/src/odczyt-1rm.ts` odwraca wzór arkusza: `1RM = ciężar / (%1RM z tabeli)`, gdzie RPE bierze się z planu skorygowanego odczuciem (±1 stopień). Mediana z ostatnich trzech serii, żeby jedna pomyłka przy wpisywaniu nie zawyżyła wyniku. W konsoli karta **1RM z serii roboczych** — propozycja z oceną zaufania, przyjmowana kliknięciem. Nic nie zmienia się samo.
3. ~~**Porównanie cykli**~~ — **zrobione.** `silnik/src/porownanie-cykli.ts`: objętość, wzorce ruchu, 1RM na wejściu, ćwiczenia powtórzone / nowe / usunięte. W konsoli karta *Wobec poprzedniego cyklu*, widoczna gdy plan wskazuje poprzedni. Opisuje, nie ocenia — mniej objętości przy powrocie po kontuzji to dokładnie to, co trzeba.
4. ~~**Moduły ODDECH i BIEG**~~ — **zrobione.** `silnik/src/oddech.ts` i `silnik/src/bieg.ts`, oba sprawdzone przeciwko 5.18 przeliczonemu w LibreOffice (262 wartości). W konsoli karty *Oddech* i *Bieg*, u klienta osobny ekran „Oddech i bieg".
5. ~~**Przegląd wszystkich klientów**~~ — **zrobione.** Panel *Wymaga uwagi* na górze listy: kto stanął, kto nie zaczął, kto nie ma linku, komu kończy się cykl. Plus tydzień cyklu przy każdym planie.

---

## Faza 3,5 — Wersja produkcyjna dla trenera

*Decyzja podjęta: najpierw narzędzie dla trenera i jego klientów, SaaS dla innych trenerów później. A jest warunkiem koniecznym dla B, więc nic z tej fazy się nie marnuje.*

1. ~~**Baza danych zamiast plików JSON**~~ — **zrobione.** SQLite (`node:sqlite`, wbudowane w Node 22, dalej zero zależności). Powód: klient odhacza trening z telefonu w tej samej chwili, w której trener otwiera jego plan — pliki nie znoszą dwóch zapisów naraz. Zapis idzie w transakcji. **Każdy wiersz od początku nosi `trener_id`**, choć trener jest jeden; to jedyna rzecz, której nie da się dołożyć później bez przepisywania wszystkiego. 11 testów magazynu, `npm run migruj` przenosi stare pliki.
2. ~~**Logowanie trenera**~~ — **zrobione.** Dwa tryby rozpoznawane automatycznie, bez przełącznika w konfiguracji: bez hasła konsola przyjmuje połączenia tylko z tej samej maszyny, z hasłem wymaga logowania zawsze. `scrypt` z `node:crypto`, sesje w bazie (unieważnialne), ciasteczko `HttpOnly` + `SameSite=Lax` + `Secure` za HTTPS. `npm run haslo`. 15 testów.
3. ~~**Wdrożenie**~~ — **zrobione.** `Dockerfile`, `docker-compose.yml` z Caddy (certyfikat sam się bierze i odnawia) i [`WDROZENIE.md`](../WDROZENIE.md) pisane dla nietechnicznego czytelnika. Obraz zbudowany i sprawdzony naprawdę: healthcheck, bramka bez hasła, logowanie, eksport `.xlsx` w kontenerze.
4. ~~**Kopie zapasowe**~~ — **zrobione.** `npm run kopia` przez `backup()` z `node:sqlite`, bo zwykłe skopiowanie pliku w trybie WAL potrafi dać bazę bez ostatnich treningów. W `docker compose` osobna usługa robi to raz na dobę i trzyma 30 ostatnich.

**Czego ta faza świadomie nie robi:** płatności w aplikacji. Rozliczenia z klientami zostają tak, jak są. Płatności mają sens dopiero przy SaaS dla innych trenerów.

**Dane zdrowotne — decyzja odłożona.** Aplikacja celowo nie przechowuje kontuzji ani historii leczenia, więc dostęp przez link bez hasła zostaje proporcjonalny. Gdy to się zmieni, wchodzą dane szczególnej kategorii wg RODO: prawdziwe konta klientów, szyfrowanie, umowy powierzenia. Schemat jest na to przygotowany — notatki wrażliwe pójdą do osobnej tabeli, nie do dokumentu planu.

> **Częściowo nieaktualne od 29.11.2026:** pola na kontuzje i historię leczenia dalej nie ma, ale klient może wpisać notatkę dowolnej treści i wysłać nagranie (punkty 157 i 158). Polityka prywatności prosi, żeby nie podawać informacji o zdrowiu; aplikacja tego nie sprawdza.

---

## Faza 4 — Warstwa AI

**Domknięta.** Weszła dopiero po tym, jak jądro było sprawdzone przeciwko arkuszowi — i to jest cała różnica między asystentem a generatorem planów. Trzy zadania z `03-architektura.md` §6, żadne nie dotyka liczb:

1. ~~**Propozycja szkieletu + dobór ćwiczeń w ramach kategorii**~~ — **zrobione.** Jedno zadanie, bo w praktyce nie da się ich rozdzielić: kategoria bez ćwiczenia to pusty slot. Model dostaje cel, staż, sprzęt, liczbę dni, notatkę i ćwiczenia z poprzedniego cyklu; oddaje układ dni z ID-kami z BAZY. Wszystko, co wróci, przechodzi weryfikację katalogiem — ID spoza bazy wypada, kategoria bierze się z BAZY, nadmiar jest przycinany, powtórki dostają znacznik. Do planu trafia dopiero po kliknięciu, a jeśli coś nadpisze, przycisk mówi ile.
2. ~~**Odczytanie analizy słowami**~~ — **zrobione.** Model dostaje gotowy raport liczbowy z silnika i mówi, co z niego wynika. Nie liczy, nie ocenia planu, nie podaje wartości do wpisania.
3. ~~**Sygnał zdrowotny**~~ — **zrobione**, choć w §6 był tylko zdaniem. Deterministyczna lista rdzeni słów (ból, kontuzja, leczenie) podnosi ostrzeżenie niezależnie od modelu — bo model może przeoczyć, a to jest ta jedna rzecz, której przeoczyć nie wolno.

**Granica, której nie wolno przesunąć:** AI nie liczy ciężaru, RPE, serii ani powtórzeń. Liczy je silnik, deterministycznie. Pilnują tego testy — m.in. taki, który po wstawieniu propozycji sprawdza, że żadne pole liczbowe planu nie zostało tknięte.

**Bez klucza do API funkcja jest wyłączona, nie zepsuta.** Konsola startuje, plany się liczą, klient ćwiczy; nieaktywne są dwa przyciski. To jest warunek, żeby aplikacja została narzędziem, a nie nakładką na cudze API.

**Prywatność:** do modelu nie idzie nazwisko klienta ani żadne dane z bazy poza doborem ćwiczeń i policzonymi liczbami. Notatka trenera nigdzie się nie zapisuje — leci przy jednym zapytaniu i znika.

40 testów warstwy AI, w tym pełna droga zapytania przez podstawiony serwer HTTP — bez ani jednego zapytania do prawdziwego API.

---

## Faza 5 — Klient jako encja, nie kolumna

**Domknięta.** Faza spoza pierwotnego planu — wyszła z używania aplikacji, a nie z dokumentu. Przez pierwsze cztery fazy klient był kolumną tekstową w planie i to wystarczało dokładnie do chwili, w której okazało się, że trzy rzeczy nie mają gdzie mieszkać:

1. ~~**Link dostępowy**~~ — token wisiał przy planie, więc każdy nowy cykl znaczył nowy adres do wysłania, a stary link zamrażał klienta na poprzednim planie. Teraz token należy do klienta i sam prowadzi do jego aktualnego cyklu. Szkic pozostaje niewidoczny: klient widzi komunikat, że plan jest w przygotowaniu.
2. ~~**Waga ciała**~~ — tabela była kluczowana planem, więc wykres zerował się co sześć tygodni. Waga należy do człowieka, nie do sześciotygodniowego dokumentu.
3. ~~**Historia dłuższa niż jeden cykl**~~ — `silnik/src/historia-klienta.ts` plus ekran kartoteki: 1RM przez kolejne cykle, obciążenie i wzorce cykl po cyklu, frekwencja, waga. Porównanie dwóch sąsiednich cykli mówi, co się zmieniło; to odpowiada na pytanie, co się dzieje z tym człowiekiem od roku.

Przy okazji **panel „Wymaga uwagi" liczy klientami**, nie planami: wcześniej klient z trzema zamkniętymi cyklami wołał o uwagę trzy razy.

**Dwie rzeczy wyszły dopiero przy sprawdzaniu tego na ekranie:**

- **Nie było jak zmienić statusu planu.** Odznaka „szkic / wysłany / zakończony" była tylko do czytania, więc każdy plan zostawał szkicem na zawsze. Wcześniej to nie przeszkadzało; odkąd klient widzi wyłącznie plan wysłany, oznaczało to, że nie zobaczyłby nic. Status jest teraz w pasku nad planem, a przestawienie go na *wysłany* przy otwartych błędach wymaga potwierdzenia.
- **Pusty plan przechodził kontrolę.** Arkusz nie potrzebował takiego sprawdzenia, bo plik z planem zawsze miał treść. W aplikacji pusty plan powstaje jednym kliknięciem i dało się go wysłać — klient zobaczyłby pusty ekran. Doszedł walidator `PLAN_PUSTY`.

**Porządek w kartotekach.** Skoro klient jest encją, pomyłka w nazwisku zakłada osobę, a nie psuje pola tekstowego — i trzeba umieć ją posprzątać. Kartoteka dostała *usuń* (bez tego kartoteka bez cykli zostawała na liście na zawsze) i *połącz*, które przenosi cykle, wykonania i wagę do właściwej osoby zamiast kazać wpisywać wszystko od nowa. Przy przenoszeniu numery cykli idą dalej za tym, co cel już ma, więc w kartotece nie stają obok siebie dwa „1.0". Zmiana nazwy na nazwę istniejącego klienta jest odrzucana i odsyła do scalenia.

> **Nieaktualne od 22.11.2026:** wszędzie, gdzie wyżej i niżej mowa o „sześciu tygodniach”, plan może mieć od 4 do 12 tygodni (punkt 140).

**Konsola działa na telefonie.** Zmierzone i naprawione: strona nie jedzie w bok na żadnym z trzech ekranów (wcześniej 912 px treści przy 390 px okna na ekranie planu). Tabela slotów przewija się we własnej ramce, formularze schodzą pod listę klientów — z telefonu się zagląda, a nie zakłada nowe plany.

**Migracja jest prawdziwa, nie deklaratywna.** Schemat podnosi się z wersji 1 do 2 przy pierwszym starcie: z nazw w planach powstają klienci (dopasowanie po slugu, więc „Zofia K" i „zofia k." to jedna osoba), token przechodzi z najnowszego planu na klienta, waga z wszystkich cykli scala się w jedną historię. Test buduje bazę w starym schemacie, wypełnia ją i sprawdza, że nic nie zginęło — łącznie z tym, że **link, który klient ma w telefonie, dalej działa**.

---

## Faza 6 — Progresja z szablonu i dwa błędy, które ją zasłaniały

**Domknięta.** Faza znowu spoza planu: wyszła z pytania „co trener robi najczęściej".

~~**Wypełnianie sześciu tygodni**~~ — **zrobione.** `silnik/src/progresja.ts` niesie blok odczytany z `MasterTemplate-5-18.xlsx`: bój główny 6×6 @6,5 → 5×6 @7 → 5×5 @7 → 4×5 @7,5 → 5×4 @7,5 → 6×3 @7,5, akcesoria trzy serie przy RPE 8 w pierwszym bloku i 9 w drugim (C2 i D2 o stopień wyżej). Do tego kopiowanie jednego tygodnia na pozostałe. Wartości lądują w polach **widocznie**, jako liczby do poprawienia — nie jako ukryta domyślność, bo to była właśnie pułapka, przez którą arkusz pokazywał kiedyś inne ciężary niż konsola.

**Dwa błędy znalezione po drodze — oba istniały od dawna i oba były niewidoczne:**

- **Przełączanie tygodni nie działało w ogóle.** Zakładki `T1…T6` stały w `<label>`, a kliknięcie w `<label>` uruchamia jego kontrolkę — czyli pierwszy przycisk w środku. Klik w „T4" wracał natychmiast na „T1". Ekran planu istnieje po to, żeby ustawiać sześć tygodni parametrów, i przez cały czas pokazywał wyłącznie pierwszy. Handler w JavaScripcie jest poprawny i nawet się uruchamia — z kodu tego nie widać, widać dopiero w przeglądarce.
- **Polski cudzysłów zamykał łańcuchy.** `"użyj „Połącz" — historia zostanie"` to składniowo koniec łańcucha po słowie „Połącz". Trafiło się trzy razy, za każdym razem kończąc serwerem, który się nie uruchamia. Doszedł test parsujący **wszystkie** źródła bez ich wykonywania — także `serwer.ts`, którego zwykły import postawiłby nasłuch.

---

## Migracja danych

### Krok 1 — katalog ćwiczeń

`docs/dane/baza-cwiczen.json` (164 pozycje) → tabela `cwiczenia`. Gotowe do wgrania.

> **Nieaktualne:** BAZA ma dziś 169 ćwiczeń, w tym 16 z dopiskiem do sprawdzenia i 50 bez filmu (część linków usunięto w punktach 104 i 105). Do tego doszło 3420 ćwiczeń z bibliotek filmów (punkt 51). Katalog leży w plikach silnika, a nie w tabeli bazy.

Przed wgraniem, jedna decyzja: **16 pozycji czekających na decyzję** (14 `DO WERYFIKACJI` + 2 `UZUPEŁNIĆ`, których kontrola w arkuszu nie łapie) — wgrać z flagą `do_weryfikacji = true` i przepuścić przez kolejkę roboczą. Lista w `01-analiza-zrodel.md` §1, gotowa do wyświetlenia komendą `npm run policz -- kontrola`.

Dodatkowo **26 ćwiczeń bez filmu** — nie blokuje migracji, ale walidator `BEZ_FILMU` będzie o nich przypominał przy każdym planie, w którym się pojawią.

**Dwa otwarte tematy klientów z `STAN-PROJEKTU.md` są nieaktualne — 5.17 je zamyka:**
- *Klient C, brakuje „Tricep pushdown" w BAZIE.* Jest: **`EX-0194 Tricep cable pushdown`** (Tricep, part `b`, coeff 0,25, progresja kg). Wskazany tam zamiennik `EX-0170` to `Rope pushdown` — też Tricep/`b`/0,25. Kategoria Tricep ma w 5.17 dziewięć pozycji.
- *Klient B, propozycje zamienników.* Wszystkie trzy są w bazie: `EX-0004 Arnold press`, `EX-0019 Bayesian curl`, `EX-0195 Tricep JM press`.

Numeracja `EX-` sięga `EX-0203` przy 164 wypełnionych wierszach — ID nie są ciągłe, bo część pozycji została zwinięta przez `scalone_id`. Import musi iść po ID, nie po pozycji w zakresie.

### Krok 2 — plany klientów

~30 plików z Dysku. Nie wszystkie warto przenosić — część to warianty i testy (`TEST – Zofia K 3.0`, trzy kopie `Zofia K 2.0` z tego samego dnia, `Plan Sprint GPT`).

Rekomendacja: przenieść **najnowszą wersję każdego aktywnego klienta** plus jedną wstecz (żeby walidator powtórek miał na czym pracować). Reszta zostaje na Dysku jako archiwum.

Aktywni wg `STAN-PROJEKTU.md`: Klient B (3.0), Klient C, Klient D (1.0), Plan-trenera-3tyg.
Widoczne na Dysku i warte sprawdzenia, czy nadal aktywne: jeszcze ośmiu klientów.

Mapowanie: sloty po `position_id`, ćwiczenia po nazwie z ręcznym rozstrzyganiem. Plany 4.0, warianty 3-dniowe i Rehab mają inny układ kolumn — **importer ich nie obsługuje i nie powinien próbować**. Osobna ścieżka albo świadome pominięcie.

> **Nieaktualne od 19.10.2026:** konsola nie ma już ekranu wczytywania arkusza (punkt 96). Zostało polecenie `npm run wczytaj-arkusze`. Lista planów wyżej to stan z sierpnia 2026.

### Krok 3 — Base44

Nie migrować. Katalog to 1 rekord, plan testowy odwołuje się do ćwiczeń, których w BAZIE nie ma pod tymi nazwami. Wartość Base44 to ekrany — te przenoszą się jako projekt UI, nie jako dane.

---

## Decyzje podjęte

Pięć pytań, które blokowały fazę 1 — rozstrzygnięte 15.08.2026.

**1. Klienci stacjonarni zostają poza systemem.**
Aktualnych nie migrujemy. `CLAUDE.md` mówi wprost: inny układ, nie mieszać założeń — i tak zostaje. Schemat zachowuje `klienci.user_id = null` jako furtkę na przyszłość, ale kreator planu projektujemy wyłącznie pod układ 6-tygodniowy.

**2. Przełącznik objętość / intensywność zostaje ręczny.**
Bez automatycznego przełączania w połowie cyklu. `czesc_planu` pozostaje własnością planu, ustawianą przez trenera — dokładnie jak `Analiza!B5` dziś. Silnik już tak działa.

**3. Katalog: bez `dom / siłownia`, z oznaczeniem ćwiczeń jednostronnych.**
Na razie tylko siłownia, więc pole lokalizacji nie wchodzi. Jednostronne — wchodzi jako oznaczenie:

- **19 pozycji** ma jawny marker w nazwie (`s/a`, `s/l`, `alternating`) → oznaczone automatycznie.
- **11 pozycji** to wzorce z natury jednostronne bez markera (`bulgarian`, `pistol`, `lunge`, `step up`, `split squat`) → wypisane jako kandydaci i **potwierdzone przez trenera 15.08.2026**.
- Razem **30 oznaczonych** z 164.
- `B/l dragonflag eccentric` ma marker *przeciwny* (obustronne) i celowo nie jest oznaczone.

Mechanizm „do potwierdzenia" zostaje w silniku pusty — przyda się przy ćwiczeniach dokładanych do bazy w przyszłości.

Lista: [`dane/jednostronne.json`](dane/jednostronne.json), podgląd: `npm run policz -- kontrola`.

**3a. Serie i powtórzenia przy jednostronnych znaczą NA STRONĘ.** *(rozstrzygnięte)*

Zapis `3 × 10` to sesyjnie **6 serii roboczych**. Arkusz liczy 3 — czyli zaniża objętość i stres tych 30 pozycji dwukrotnie.

Silnik dostał opcję `liczenieJednostronnych`, **domyślnie `"jak w arkuszu"`**. Powód jest praktyczny: normy objętości w zakładce Analiza (`s` 4–7, `b` 8–13, `r` 7–11 serii na dzień) powstały na planach liczonych po staremu. Przełączenie bez przeliczenia norm wypchnęłoby z zakresu każdy plan zawierający pracę jednostronną — na przykładowym dniu z trzema takimi pozycjami stres tygodniowy rośnie z 4,18 do 7,55.

`porownajLiczenieJednostronnych(plan)` pokazuje różnicę dla dowolnego planu i wskazuje, przy których wzorcach zmienia się ocena normy.

**Do zrobienia przy fazie 1 — jedna z dwóch dróg:**
- przeliczyć normy na nowe liczenie i przełączyć tryb na stałe, albo
- zostawić liczenie jak jest, a klientowi po prostu wyświetlać „na stronę”.

**Rozstrzygnięte 25.09.2026: zostaje jak w arkuszu.** Trener: „zostawmy jak jest”. Normy powstały na tym liczeniu (przy planie z dwoma jednostronnymi przełączenie zmieniało stres z 16,6 „w normie” na 20,3 „powyżej”, choć plan nie był cięższy), a lokalnie każda strona i tak robi swoje serie. Klient widzi „na stronę”, konsola pod wzorcami pokazuje różnicę. Wariant „podwójnie tylko w stresie centralnym” zostaje do rozważenia, gdyby praktyka pokazała, że jednostronne męczą ogólnie bardziej.

Warto przy tym rozważyć, czy płaskie ×2 jest właściwe na wszystkich trzech osiach stresu: koszt **obwodowy na kończynę** się nie podwaja (każda strona dostaje swoje `3 × 10`), podwaja się raczej **centralny**. Szczegóły: [`02-silnik-obliczeniowy.md`](02-silnik-obliczeniowy.md) §8a.

**4. Zmiana liczby dni w trakcie cyklu — funkcja do dodania, nie na start.**
Dziś nie ma takiej możliwości i to zostaje. Silnik jest na to gotowy: `dniTreningowe` wylicza się z faktycznie wypełnionych slotów, a wszystkie normy skalują się tą liczbą — więc dołożenie tego później to zmiana w UI, nie w jądrze.

> **Uwaga (25.12.2026):** decyzja z sierpnia. Wysłany plan można dziś poprawiać w wersji roboczej i zatwierdzić (punkt 56), ale osobnej funkcji zmiany liczby dni nie ma.

**5. TOP SET w arkuszu naprawiony.**
Zrobione: [`arkusz/`](../arkusz/README.md) produkuje 5.18. Przy okazji wyszły dwa nieznane wcześniej błędy — brakujące formuły `START!B7` i `T1!G8`, oba na slocie `D1-S02`. Naprawione jako osobne, możliwe do pominięcia poprawki.

**6. TOP SET stawia trener — przy dowolnym ćwiczeniu.** *(20.09.2026)*

Aplikacja nie rozstrzyga, gdzie TOP SET może być. W konsoli każdy wypełniony wiersz ma przycisk „T": kliknięcie stawia TOP SET przy tym ćwiczeniu, kolejne — zdejmuje. W dniu jest jeden, jak jeden wiersz TOP SET w arkuszu, więc kliknięcie gdzie indziej przenosi go, zamiast dokładać drugi. *(Zmienione 27.09.2026 — punkt 34: TOP SETÓW w dniu może być kilka.)* W nowym planie nie ma go wcale.

Osobno od tego zapisana jest **wiedza trenera**, słowami z 20.09.2026: *„zazwyczaj top set będzie tylko do ćwiczeń barbell bench press, low bar squat, high bar squat, deadlift, sumo deadlift — w innych przypadkach się nie zdarza niezależnie od coeff"*. Lista siedzi w [`silnik/src/top-set.ts`](../silnik/src/top-set.ts) i **niczego nie blokuje** — służy podpowiedzi w konsoli i rozpisywaniu planów, gdy będzie automatyczne.

Krótko przedtem TOP SET pojawiał się wyłącznie przy ćwiczeniu z `coeff` 1,0 i tylko w pierwszym wierszu dnia. To było za wąsko i za szeroko naraz: odbierało trenerowi wybór, a jednocześnie proponowało TOP SET przy dipach, wykrokach i cleanie, bo one też mają 1,0.

Jeden przypis do nazw: „high bar squat" to w BAZIE `Barbell back squat` — przysiad ze sztangą wysoko, domyślny wariant bez dopisku.

**`Sumo deadlift` dodany do katalogu 20.09.2026** jako `EX-0204`, z parametrami jak `Deadlift` (Lower pull, part `d`, coeff 1,0, skok 2,5 kg, progresja w kg). W BAZIE 5.17 go nie było — to pierwsza pozycja katalogu spoza arkusza, oznaczona `wiersz_baza: null` i notatką w `uwagi`. Nagrania jeszcze nie ma, więc kontrola planu zgłasza przy nim „Ćwiczenie bez nagrania" — to ostrzeżenie, nie błąd, i zniknie po dodaniu linku do `docs/dane/baza-cwiczen.json`.

**7. Drugi cykl ma własną progresję boju — cz.2 z arkuszy.** *(20.09.2026)*

Przełącznik *Część planu* zmieniał dotąd tylko zakres powtórzeń akcesoriów. Od teraz zmienia też bój główny, bo tak jest w szablonach trenera — „rozpisywanie bench pressa w cz.1 było inne niż w cz.2".

| Część planu | T1 | T2 | T3 | T4 | T5 | T6 |
|---|---|---|---|---|---|---|
| objętość (cz.1) | 6×6 @6,5 | 5×6 @7 | 5×5 @7 | 4×5 @7,5 | 5×4 @7,5 | 6×3 @7,5 |
| intensywność (cz.2) | 6×4 @7 | 6×4 @7 | 5×4 @7,5 | 5×3 @7,5 | 5×3 @8 | 6×2 @8 |

Odczytane z „Szablon 3 dni, 3 złożone cz.1 / cz.2" (Day I, sześć tygodni) i sprawdzone na drugim komplecie — „3 dni, 6 złożonych, 6 akcesoriów cz.2" ma w boju te same liczby. Kolumna `objętość` jest tożsama z tym, co niesie MasterTemplate 5.18: 5.18 wziął bój właśnie z Day I części pierwszej.

Przy okazji potwierdziło się, że **akcesoria już były zrobione dobrze**: cz.1 w arkuszu to 3×8 i 3×10 przy RPE 8/9, cz.2 to 3×6 i 3×8 — dokładnie to, co automat powtórzeń liczy z `coeff` przy przełączniku objętość/intensywność.

Czego świadomie nie przenosimy: różnic między dniami. W arkuszach Day II i III mają o serię mniej i nierówne RPE (cz.2 Day II: 5×3 w T4, 4×2 w T5, znów 4×3 w T6). MasterTemplate spłaszczył to do Day I i tak zostaje.

**RPE TOP SETU rośnie przez cykl** — domknięte tego samego dnia, po decyzji trenera („zróbmy rosnące RPE tak samo jak było w cz.1 i cz.2, z takim samym skalowaniem"):

| Część planu | T1 | T2 | T3 | T4 | T5 | T6 |
|---|---|---|---|---|---|---|
| objętość (cz.1) | — | 6 | 6,5 | 7 | 7,5 | 8 |
| intensywność (cz.2) | — | 7 | 7,5 | 8 | 8,5 | 9 |

Pół stopnia na tydzień, części różni punkt wyjścia. **W T1 TOP SETU nie ma** i to nie jest przeoczenie — tak jest w obu arkuszach; w szablonie stoi tam `null`, bo „nie ma" to co innego niż „jest, na RPE 6". Trener potwierdził też, że w cz.2 tydzień drugi celowo powtarza pierwszy i różni się wyłącznie tym, że dochodzi TOP SET.

`TopSet.rpe` (jedna liczba na cykl) ustąpił miejsca `TopSet.rpeTygodni` — liczbom wpisanym ręcznie, osobno na każdy tydzień. Puste znaczy „z szablonu", wpisane wygrywa (także w T1, gdzie przywraca TOP SET), wyczyszczenie wraca do szablonu. Dokładnie jak pola serii i powtórzeń w tabeli niżej.

Migracja bazy do wersji 5 rozstrzyga starą liczbę tak: **7 kasuje** (nikt jej nie wybrał, tyle wpisywał szkielet nowego planu — zostawienie zablokowałoby rampę po cichu w każdym istniejącym planie), **każdą inną przepisuje na wszystkie sześć tygodni** (tam trener liczbę zmienił, więc jest wyborem).

**Eksport do .xlsx niesie rampę w całości** — po sprawdzeniu okazało się, że arkusz miał ją od zawsze. Jedna komórka na cykl to przełącznik TOP SETU (kolumna `B`, stoi w T1, reszta lustrzy); RPE (kolumna `F`) ma każdy tydzień własne, a stoją w nim dokładnie te liczby: 6 / 6,5 / 7 / 7,5 / 8. Spłaszczał to nasz wypełniacz, który pisał tylko do T1.

Zostało dołożenie jednej rzeczy, której w arkuszu naprawdę nie było: **pusty RPE znaczy „w tym tygodniu TOP SETU nie ma"** (poprawka 4 w [`arkusz/`](../arkusz/README.md), 90 komórek). Bez niej wyczyszczona komórka dawała `MATCH` bez trafienia → `IFERROR` → 0 → `MROUND` z zera, czyli **TOP SET na 0 kg** zamiast pustego wiersza — a pusty pierwszy tydzień to w szablonach trenera reguła, nie wyjątek.

**8. Tryb liczenia ciężaru przy pojedynczym ćwiczeniu.** *(20.09.2026)*

`SlotPlanu.trybCiezaru` nadpisuje `plan.trybAkcesoriow` dla jednego wiersza; pusto = jak w planie. Powód wprost od trenera: „licz z RPE wydaje mi się że nie jest przydatny bo zmienia wszystkie akcesoria naraz — zróbmy tak żeby dało się poszczególne ćwiczenia przełączyć". Przełącznik przy planie zostaje jako wartość domyślna dla nowych wierszy.

**9. Szkielety z Base44 — wyciągnięte 21.09.2026.**

Cztery szkielety FBW (1, 2, 3 i 4 dni) leżą w [`dane/szkielety-base44.json`](dane/szkielety-base44.json), z nazwami ćwiczeń **takimi, jakie są w Base44** — mapowanie na BAZĘ 5.17 jest osobną decyzją i część nazw odpowiednika nie ma.

Gdzie były: aplikacja „Główna wersja 10.05.26r." (`69ff4766434f5b4424fe682a`), encja `SavedPlan` — pięć rekordów, z czego dwa identyczne. Nowsza aplikacja „CraftMyPlan" (`6a005660818ba6a6c28f8b7d`) ma dziś `SavedPlan` **pusty** i jedno ćwiczenie w katalogu, więc szkielety siedzą wyłącznie w tej starszej.

Czego dalej nie da się przeczytać: **kodu aplikacji**. `template_id` (`fbw_3dni_6w`) wskazuje na szablon zdefiniowany w plikach, a dostęp do plików wymaga planu Builder — tak samo jak przy pierwszej analizie w fazie 0. Struktura dni i tak jest w rekordach, więc kod nie jest do tego potrzebny.

Dwie rzeczy warte odnotowania przy przenoszeniu:
* **To są szkielety FBW, nie układ 5.17.** Mają 7–8 pozycji w dniu (A1, B1/B2, C1/C2, D1/D2, E1/E2) i bój główny na A1 — więc wpasowują się w nasz szkielet 5 dni × 12 slotów bez naciągania.
* **Katalogi się rozjechały.** Z jedenastu nazw cztery trafiają w BAZĘ dokładnie, cztery po poprawieniu zapisu (`High Bar Back Squat` → `Barbell back squat`, `Conventional Deadlift` → `Deadlift`, `Overhead Barbell Press` → `Barbell OHP`, `Pull-Up` → `Pull up`), a trzy nie mają w BAZIE odpowiednika w ogóle: `Close-Grip Bench Press`, `Machine Shoulder Press` i samo `Plank` (BAZA ma wyłącznie warianty: `Plank contralateral`, `Plank leg raises`, `Copenhagen plank`…).

**10. Szablony z ekranu „Wybierz szablon" — wyciągnięte 21.09.2026.**

To jest to, o co trenerowi chodziło: **14 gotowych szkieletów** z aplikacji „CraftMyPlan", w [`dane/szablony-base44.json`](dane/szablony-base44.json). Każdy ma układ dni (kategoria na pozycji, z oznaczeniem boju głównego) **i pełną progresję: serie × powtórzenia × RPE dla każdej pozycji, tydzień po tygodniu, razem z TOP SETEM**.

| Rodzina | Warianty | Bój główny |
|---|---|---|
| Klasyczny (`fbw_*dni_6w`) | 1, 2, 3, 4 dni | z TOP SETEM od T2 |
| Rozbudowany (`fbw_*_6cwiczen_6w`) | 1, 2, 3, 4 dni | dwa boje na dzień |
| Hipertroficzny (`hyper_*`) | 1, 2, 3, 4 dni | **bez TOP SETU**, 4×12–14 |
| Kontynuacje bloków (`*_v2`) | 2 i 3 dni | TOP SET o stopień wyżej |

Skąd, skoro plików nie da się czytać: szablony siedzą w kodzie, ale kod jedzie do przeglądarki. Publiczny pakiet `https://craftmyplan.base44.app/assets/index-*.js` zawiera je w całości; `GET /api/apps/{id}/coding/export-to-zip` w katalogu API też je odda, ale zwraca binarny zip, którego narzędzie nie przepuszcza.

**Kategorie zgadzają się z naszymi co do jednej** — różni je wyłącznie wielkość liter (`Upper Push Horizontal` ↔ `Upper push horizontal`). Dziewięć, te same.

**Co z tego wynika dla silnika — i gdzie jest sprzeczność:**

* **„Klasyczny 2 dni" to dokładnie nasza kolumna `objętość`.** T1 6×6 @6,5, dalej 5×6 @7 → 5×5 @7 → 4×5 @7,5 → 5×4 @7,5 → 6×3 @7,5, a TOP SET wchodzi od T2 na RPE 6 i rośnie do 8. Niezależne potwierdzenie tego, co wczoraj weszło z arkuszy.
* **Kontynuacja bloku w aplikacji znaczy co innego niż cz.2 w arkuszu.** W aplikacji `*_v2` zostawia pracę bez zmian i podnosi wyłącznie TOP SET (7 → 9). W arkuszu cz.2 zmienia samą pracę (6×4 → 6×2), a TOP SET podnosi przy okazji. **To są dwa różne pomysły na to samo słowo i trzeba wybrać jeden.**
* **Klasyczny 3 i 4 dni ma jeszcze inną progresję boju** — 6×4 @7 → 5×4 @7 → 5×4 @7,5 → 4×3 @7,5 → 5×3 @8 → 6×2 @8. Podobna do naszej `intensywność`, ale nie ta sama (T2 i T4 się różnią).
* **Hipertroficzny nie mieści się w dzisiejszym automacie powtórzeń.** Stoi na 4×12–14 przy RPE 8/9, a `powtorzeniaBazowe` zna dwie kolumny: 8/10 (objętość) i 6/8 (intensywność).

  **Rozstrzygnięte 21.09.2026:** trzecia kolumna — „hipertrofia", 12/14 — wchodzi, ale **nie teraz**. Trener: „możemy zrobić osobną progresję 12/14. Na razie zaplanujmy bez dodawania". Czyli jest to zaplanowane, nie zapomniane: zakres powtórzeń akcesoriów rozszerza się o trzecią wartość `CzescPlanu`, a bój główny w tej rodzinie nie ma TOP SETU w ogóle.

**11. Periodyzacja, z której wzięło się wszystko — 21.09.2026.**

Trener przysłał arkusz periodyzacji siłowej, na której opierał swoje plany (ciężary przykładowe). Przepisany do [`dane/periodyzacja-13-tygodni.json`](dane/periodyzacja-13-tygodni.json) — **ze zrzutu ekranu, więc liczby warto sprawdzić z oryginałem**, zanim ktoś na nich coś policzy.

**Rozstrzygnięcie przy okazji:** „część 2" znaczy **kolejny sześciotygodniowy plan, w którym zmienia się też praca** — czyli wersja z arkusza, ta, która jest w kodzie. Wersja z Base44 (praca stoi, rośnie sam TOP SET) odpada.

Periodyzacja potwierdza obie kolumny `PROGRESJA_BOJU` u źródła. Wyciskanie:

| | T1 | T2 | T3 | T4 | T5 |
|---|---|---|---|---|---|
| Blok I | 6×6 | 5×6 | 5×5 | 4×5 | 5×4 |
| Blok II | 6×4 | 5×4 | 5×3 | 5×3 | 6×2 |

To jest dokładnie nasza `objętość` i `intensywność`, tylko rozłożone na pięć tygodni zamiast sześciu. TOP SET wchodzi od drugiego tygodnia — trzeci niezależny dowód na to samo.

**Czego w aplikacji nie ma, a w periodyzacji jest:**

* **Deload.** Po każdym bloku idzie tydzień lżejszy — mniej serii, niższe RPE (przysiad 97,5 kg 5×4 @7 po 102,5 kg 4×4 @9), bez TOP SETU. Nasz cykl ma sześć tygodni roboczych i nic takiego.
* **Tydzień 13: max out.** Jedno powtórzenie na RPE 10 w trzech bojach — to jest naturalne wejście w kolejny cykl, bo daje nowy 1RM. Dziś trener wpisuje serię maksymalną ręcznie.
* **Trzynaście tygodni jako całość** — dwa bloki po 5 + dwa deloady + max out. Aplikacja zna sześciotygodniowy cykl i nic ponad.

**RPE w periodyzacji a RPE w planach — rozstrzygnięte przez porównanie z kilogramami.**

Najpierw wyglądało to na „training max": ciężary robocze w periodyzacji wypadały 4–9 punktów procentowych poniżej tego, co daje tabela RPE od podanego 1RM. Po zestawieniu trzech rzeczy naraz — kilogramów z periodyzacji, jej własnej kolumny RPE i RPE z arkuszy cz.1/cz.2 — wyjaśnienie okazało się prostsze i mocniej poparte. **Nie ma żadnego training maxa. Jest różnica w tym, co kto wpisał w kolumnę RPE.**

Wyciskanie, 1RM 115 kg, blok I (serie robocze):

| serie × powt. | kg | ile to naprawdę RPE wg tabeli | periodyzacja pisze | arkusz cz.1 pisze |
|---|---|---|---|---|
| 6×6 | 80 | 6,5 | 7,5 | **6,5** |
| 5×6 | 82,5 | 7 | 8 | **7** |
| 5×5 | 85 | 7 | 8,5 | **7** |
| 4×5 | 87,5 | 7,5 | 8,5 | **7,5** |
| 5×4 | 90 | 7 | 9 | 7,5 |

I to samo w bloku II: arkusz trafia 5 razy na 5, periodyzacja jest wyżej o 0,5–1. **Kolumna RPE w arkuszach cz.1/cz.2 odtwarza kilogramy z periodyzacji prawie dokładnie; kolumna RPE w samej periodyzacji jest o 0,5–1,5 wyższa od tego, co te kilogramy znaczą w tabeli.** Czyta się to jak zamierzony wysiłek, nie jak odczyt z tabeli.

Wniosek dla silnika: **liczenie ze 100 % wpisanego 1RM jest w porządku** i nie trzeba żadnego mnożnika — bo arkusze, z których wzięte są nasze liczby, już się z kilogramami zgadzają.

**Ale przy TOP SECIE jest odwrotnie.** Tam kilogramy z periodyzacji zgadzają się z JEJ RPE (3 na 4 dokładnie), a rampa z arkusza jest niżej:

| | T2 | T3 | T4 | T5 |
|---|---|---|---|---|
| aplikacja (rampa z arkusza) | 95 kg · RPE 6 | 97,5 · 6,5 | 100 · 7 | 102,5 · 7,5 |
| periodyzacja | 100 kg | 102,5 | 105 | 107,5 |

Równe **5 kg lżej w każdym tygodniu** — czyli cały punkt RPE.

**Rozstrzygnięte 21.09.2026: zostaje niżej.** Trener wyjaśnił też, skąd wzięła się różnica w seriach roboczych — obniżał RPE u siebie świadomie, żeby przy liczeniu ze 100 % 1RM (tak liczy arkusz) wychodziły ciężary podobne do periodyzacji, która liczyła z mniejszego procentu. Najprostsze rozwiązanie po jego stronie i trafne. Przy TOP SECIE ta sama korekta poszła odruchowo, choć tam nie była potrzebna — kilogramy TOP SETU z periodyzacji to 87–93,5 % maksa, czyli dokładnie tabela przy 100 %.

Mimo to liczby zostają, i to jest decyzja, nie przeoczenie: *„żeby wartości kilogramów nadawały się dla trenujących mniej zaawansowanych i były bezpieczniejsze, skoro z aplikacji ma korzystać szerokie grono odbiorców"*. Periodyzacja powstała dla jednej osoby pod okiem trenera; aplikacja rozpisuje pojedyncze na maksimum komuś, kogo nikt nie obserwuje. Zapisane w `silnik/src/top-set.ts` przy samej tabeli i przypięte testem, żeby podniesienie tych liczb wymagało decyzji.

**12. Pierwsze godziny z Markiem X — 21.09.2026.**

Cztery rzeczy z prawdziwego używania, wszystkie o tym samym: **aplikacja działała zgodnie z BAZĄ i nigdzie tego nie mówiła.**

* **„SLDL balance" — wpisana seria maksymalna, a w ciężarze napis „ręczne ustawienie".** To był jedyny prawdziwy błąd z tej czwórki: przy tej progresji komórka ciężaru pokazywała napis i **nie dawała pola**. Aplikacja pisała „ustaw ręcznie" i nie dawała gdzie. Silnik od początku honorował `ciezarOverride` także tam — brakowało wyłącznie pola w konsoli.
* **„Dead bug izo + OH" — wpisany maks 10 kg × 15, a w planie „masa ciała".** Zachowanie poprawne, komunikat żaden. Teraz ćwiczenia bez serii maksymalnej (25 ze 165) zostają na liście pomiarów, ale zamiast pól mają jedno zdanie, dlaczego nie ma czego mierzyć. Zdania trzyma `silnik/src/seria-maksymalna.ts`; test pilnuje, żeby kopia w `public/app.js` brzmiała identycznie.
* **Granica 15 powtórzeń nie była nigdzie napisana**, a odmowa serwera brzmiała „trener zmienił plan" — przy serii na 16 powtórzeń nieprawda, z której nic nie wynika. Granica stoi teraz przy polu (`max`), nad listą i w komunikacie, który mówi, **co zrobić**: dołóż kilogramów, żeby zmieścić się w piętnastu. Aplikacja klienta pokazuje odmowę słowami serwera, nie własnym domysłem.

**Rozstrzygnięte przy okazji 21.09.2026:** pole ciężaru **nie** otwiera się przy ćwiczeniach na masie ciała. Padło pytanie, czy pozwolić wpisać tam stałe 2 kg (trener rozważał to przy „Dead bug izo + OH"); odpowiedź brzmi nie — „niech zostanie masa ciała tak jak jest". Pole ręcznego ciężaru ma wyłącznie progresja `ręczne ustawienie`, bo tylko ona mówi wprost, że ciężar ma się wziąć spoza 1RM.

**Zmiana 24.09.2026:** trener jednak przestawił „Dead bug izo + OH” (EX-0049) z `masa ciała` na `ręczne ustawienie` — w `docs/dane/baza-cwiczen.json`, skąd generuje się katalog silnika. Zasada wyżej zostaje: masa ciała nadal nie ma pola ciężaru; zmieniło się tylko to jedno ćwiczenie, które teraz dostaje pole ręcznego ciężaru w konsoli, a klient widzi ten ciężar w planie i może zapisać kilogramy. Test w `konsola/testy/seria-maksymalna.test.ts` pilnuje, żeby nie wróciło po cichu. Tego samego dnia poprawiony telefon: dopóki trener nie wpisze ciężaru, klient widzi w kolumnie „dobierz” (zamiast napisu z BAZY „ręczne ustawienie”), jedno zdanie, że ciężar dobiera sam, i otwarte pola kg — na liście tak samo jak w prowadzeniu. Flaga `ciezarWybieraKlient` w widoku klienta; nic się z tego wpisu nie liczy do 1RM.

**13. Jak dużo da się przeczytać z Base44 bez planu Builder — 21.09.2026.**

Trener zapytał, co zrobić, żeby dało się tamtą aplikację przestudiować dokładnie. Sprawdzone, co jest dostępne na jego obecnym planie:

| Droga | Stan |
|---|---|
| Pliki źródłowe przez MCP (`grep`, `read_file`) | **nie** — wymaga planu Builder |
| Synchronizacja z GitHubem | **nie** — `402: GitHub Integration is not available on your current plan` |
| Eksport projektu do `.zip` | **nie** — „ZIP file export is only available on Builder, Pro, Elite and Enterprise plans". Wywołanie API wróciło z błędem „binary_response" po naszej stronie, więc przez chwilę wyglądało na dostępne; rozstrzygnął ekran w Base44 |
| Opublikowany pakiet JS | **tak, bez żadnego planu** — `https://craftmyplan.base44.app/assets/index-*.js` |
| Source map do tego pakietu | nie — 404 |

Pakiet jest zminifikowany (bez komentarzy, nazwy zmienne pomieszane), ale **cała logika i wszystkie teksty są w środku**. Stamtąd wzięły się szablony z punktu 10; teraz doszły teksty interfejsu — [`dane/teksty-base44.json`](dane/teksty-base44.json), 144 pozycje.

**Płatna jest więc każda droga do źródła z komentarzami.** Ale okazało się, że nie jest potrzebna: pakiet, choć zminifikowany, zachowuje **strukturę JSX, klasy CSS, nazwy pól danych i wszystkie teksty**. Mieszają się tylko nazwy zmiennych lokalnych. Sprawdzone na dwóch rzeczach naraz:

* ekran ćwiczenia z komunikatem o braku max setu czyta się wprost, razem z układem przycisków (`Zakończ serię`, `Historia / najlepsza seria`, `Szacowane 1RM`);
* wzór liczący 1RM z serii roboczej to `ciężar / (%1RM / 100)` — **ten sam, co nasz `oneRMzSerii`**, z tą samą tabelą RPE.

**I rzecz, która okazała się najcenniejsza: cała rozmowa trenera z AI Base44 jest do odczytania** — `GET /api/apps/{id}/chat/full-conversation`, bez żadnego planu. Między 600 a 1200 wiadomości od maja 2026. Są tam jego własne polecenia, czyli **zamiar**, którego zminifikowany kod nie niesie nigdy: co miało robić, dlaczego tak, co go w poprzedniej wersji uwierało. Do wiadomości doczepione są zrzuty ekranu (`file_urls`), też publiczne.

Jedno ograniczenie tej drogi: argumenty wywołań narzędzi (a w nich treść plików) bywają **ucięte do 500 znaków**, chyba że wywołanie czekało na zgodę trenera. Czyli z rozmowy odtworzy się zamiar i nazwy plików, ale nie całe pliki.

**Czego naprawdę nie da się dostać za darmo:** funkcji backendowych (`functions/*.js`, uruchamianych po stronie Base44). W pakiecie klienta ich nie ma — widać je wyłącznie we fragmentach z rozmowy. Dla ekranów, o które trenerowi chodzi (kalendarz, panele treningu, licznik przerwy), nie ma to znaczenia: to wszystko dzieje się w przeglądarce.

Wniosek: do przestudiowania tamtej aplikacji **nie trzeba kupować planu**. Gdyby przy jakimś ekranie zabrakło szczegółu, w menu Base44 jest „This page's files" — trener otwiera konkretną stronę i wkleja jej kod, bez wykupywania całości.

**Funkcja, o którą trener zapytał, jest w tamtej aplikacji zrobiona** — teksty z pakietu mówią to wprost: *„Brak wpisanego max setu — 1RM zostanie wyliczone po wpisaniu ciężaru podczas treningu"*, *„Ciężar możesz uzupełnić podczas pierwszego treningu"*, *„Max set zapisany — kolejne serie będą już z wyliczonym ciężarem"*. Czyli klient może pominąć serie maksymalne i skalibrować plan pierwszym treningiem.

W CraftMyPlan silnik umie to od dawna (`oneRMzSerii` liczy 1RM z serii roboczej, z RPE poprawionym o ocenę). Brakuje trzech rzeczy po stronie ekranów:
1. pole ciężaru w planie klienta zamiast liczby — dziś jest, ale zwinięte pod „zapisz, co poszło";
2. sensownego stanu, gdy 1RM jeszcze nie ma — dziś klient widzi „— brak 1RM" zamiast zaproszenia do dobrania ciężaru;
3. instrukcji: dwie drogi na start i czym jest RPE.

**Cztery rzeczy do przypomnienia** (trener: „trzymaj te 4 rzeczy i przypomnisz później"):

1. ~~**Biblioteka szkieletów z Base44**~~ — zrobione 25.09.2026 (punkt 24); trzy nazwy bez odpowiednika zostają pustą pozycją z kategorią.
2. ~~**Deload i tydzień max out**~~ — zrobione 25.09.2026 na prośbę trenera, przed pełnym cyklem z klientem (punkt 22).
3. ~~**Progresja hipertroficzna 12/14**~~ — zrobione 25.09.2026 (punkt 23).
4. **Scalenie gałęzi roboczej do `main`** — decyzja trenera. **25.09.2026: zostaje jak jest.** Serwer bierze zmiany z gałęzi roboczej co kwadrans (od 17.10.2026 co minutę) i trener woli to od zatwierdzania. Wersja testowa (`test.craftmyplan.pl` na gałęzi roboczej, klienci na `main` po „Merge") — do przypomnienia przed pierwszym pełnym cyklem z prawdziwym klientem.

**14. Wiosłowanie zostaje akcesorium, a trening dostaje prowadzenie — 22.09.2026.**

Dwie decyzje po analizie aplikacji z Base44.

**Wiosłowanie nie jest bojem głównym.** Pytanie wisiało otwarte od 20.09, a `diff_class` z tamtej aplikacji przyniosło dowód w drugą stronę: `Barbell Row` i `Pendlay Row` są tam liczone do ćwiczeń głównych mimo coeff 0,75. Trener rozstrzygnął odwrotnie — *„wiosłowania nie zaliczajmy do boju głównego tylko liczmy je jako akcesorium"*. Bojem głównym pozostaje wyłącznie ćwiczenie z coeff 1,0 w pozycji A; wiosłowanie w A1 dostaje progresję akcesorium. Kod nie wymagał zmiany — pytanie było otwarte, nie usterka. Zapisane przy `jestBojemGlownym` w [`silnik/src/szablon-boju.ts`](../silnik/src/szablon-boju.ts).

**Punkt 1 z listy „co przenieść" jest zrobiony** — trening panel po panelu z licznikiem przerwy, [`docs/05-base44-co-przeniesc.md`](05-base44-co-przeniesc.md#1-trening-panel-po-panelu-z-licznikiem-przerwy---zrobione-22092026). Nowe: `silnik/src/przerwa.ts` (przerwa liczona z `coeff`: 180 / 120 / 90 / 60 s — liczby wzięte wprost z aplikacji trenera), ekran `#ekran-seria` w aplikacji klienta, sekcja 22 w `npm run przeglad-klienta` i `konsola/testy/przerwa.test.ts`.

Trzy rzeczy zrobione **inaczej niż w Base44**, bo trener uprzedził, że tamta aplikacja nie wszędzie działała poprawnie:

| rzecz | tam | u nas |
|---|---|---|
| superseria | przerwa po każdej serii, także między `B1` a `B2` | `B1` s1 → `B2` s1 → przerwa; przerwa rundy wg najcięższego ćwiczenia |
| licznik | `setInterval` odejmujący 1 — na zablokowanym telefonie zwalniał razem z przeglądarką | znacznik końca; po odblokowaniu telefonu czas jest prawdziwy |
| zapis serii | każda seria nadpisywała poprzednią | do trenera idzie **najcięższa** (z niej liczy się 1RM), wszystkie widać na panelu |

Do zrobienia zostaje reszta listy z punktu 05, po kolei: kalendarz z przesuwaniem treningów (2), kalibracja pierwszym treningiem (3), podgląd planu przy ustawianiu startu (4), historia ćwiczenia w panelu (5), rozgrzewka jako pozycja planu (6).

> **Nieaktualne:** z tej listy kalibracja (punkt 15), historia ćwiczenia w panelu i rozgrzewka (punkt 25) są zrobione, a przy dacie startu konsola pokazuje koniec cyklu. Otwarty jest tylko kalendarz, odłożony decyzją trenera (punkt 15).

**15. Kalendarz odłożony, kalibracja pierwszym treningiem zrobiona — 23.09.2026.**

**Kalendarz (punkt 2 z listy 05) — odłożony decyzją trenera:** *„pomińmy narazie kalendarz. Wrócimy do tego pomysłu jak przyjdzie na to czas"*. Powody: w Base44 kalendarz nadrabiał brak trenera, a u nas pytanie „czy klient nadąża" ma już odpowiedź w panelu „wymaga uwagi" (`stanął`, `nie zaczął`); plan siłowy jest sekwencją, nie terminarzem, więc daty przy treningach produkują „Pominięty" tam, gdzie nie ma błędu; to najdroższa pozycja listy — jedyna, która rusza model danych. Wrócić do niego, gdy żywy klient się pogubi albo trener zacznie prowadzić kilkunastu naraz — i wtedy razem z przypomnieniami, bo kalendarz bez nich to połowa funkcji.

**Kalibracja pierwszym treningiem (punkt 3) — zrobiona.** Klient bez serii maksymalnych może zacząć od razu: dobiera ciężar według RPE z planu, a pierwsza wpisana seria staje się 1RM ćwiczenia i z niego liczy się cały cykl. Opis dla klienta: [`klient/README.md`](../klient/README.md#dwie-drogi-na-start); różnica wobec Base44 (tam pierwsza seria szła do upadku, u nas jest zwykłą serią roboczą na RPE z planu): [`05-base44-co-przeniesc.md`](05-base44-co-przeniesc.md).

Trzy braki wymienione w punkcie 13 są zamknięte: pola na ciężar są od razu na wierzchu, gdy ciężaru nie ma; zamiast `— brak 1RM` stoi „dobierz ciężar" z jednym zdaniem jak; dwie drogi na start i objaśnienie RPE są w banerze i przy każdym ćwiczeniu do dobrania.

Nowe: `konsola/kalibracja.ts`, `oneRMzKalibracji` w `silnik/src/odczyt-1rm.ts`, opcjonalne pole `kalibracja` przy wpisie serii maksymalnej (silnik go nie czyta — wpis ma postać `1RM × 1`, tę samą co przyjęta propozycja, więc arkusz i eksport działają bez zmian). Testy: `konsola/testy/kalibracja.test.ts`, trzy w `api-klienta.test.ts`, sekcja 23 w `przeglad-klienta`, sekcja 13d w `przeglad-ekranow`.

Przy okazji trzy błędy, każdy złapany przejściem w przeglądarce:

* **Baner „brakuje ciężarów" nie znikał nigdy w planie z ćwiczeniem na masie ciała.** Liczył je do brakujących, a one 1RM nie dostaną z definicji. Wprowadzone 21.09, kiedy takie ćwiczenia zostały na liście pomiarów.
* **Lista tygodni i ekran serii maksymalnych nie odświeżały się po powrocie z treningu.** Zapis z treningu idzie bez przerysowania (klient pisze), więc baner wisiał, choć 1RM już był. Dotyczyło też zapisu z listy.
* **Wpisanie samego ciężaru serii maksymalnej, bez powtórzeń, kasowało na serwerze poprzedni wpis** — zanim klient dopisał drugie pole. Przy kalibracji znaczyłoby to utratę 1RM i ciężarów w całym planie. Teraz seria idzie do serwera tylko w komplecie.

Następne z listy 05: podgląd planu przy ustawianiu startu (4), historia ćwiczenia w panelu (5), rozgrzewka jako pozycja planu (6).

**16. Poprawki z testów na planie Marka X — 23.09.2026.**

* **Instrukcja doboru ciężaru wisiała po wpisaniu serii.** Zapis z listy dnia celowo nie przerysowuje ekranu (żeby nie zamknąć klawiatury w połowie liczby), więc karta zostawała w stanie sprzed wpisu. Teraz instrukcja znika w chwili wpisania pełnej serii, a karta rysuje się od nowa, gdy wróci policzony ciężar. W prowadzeniu ta sama zasada.
* **Równoległe opróżnianie kolejki offline** — błąd starszy niż kalibracja. Dwa szybkie zapisy (ciężar, a zaraz powtórzenia) wysyłały kolejkę dwa razy naraz; odpowiedź na starszy zapis potrafiła przyjść później i nadpisać świeższy widok. Kontrola z przeglądu klienta łapała to co drugi przebieg. Teraz opróżnianie idzie łańcuchem — po poprawce sześć przebiegów z rzędu bez błędu.

**17. Wszystkie serie ćwiczenia, nie tylko najcięższa — 23.09.2026.**

Pytanie trenera: czy w „co poszło" pokazywać wszystkie serie, skoro nie chce zasypywać klienta liczbami. Rozstrzygnięcie: **wszystkie, ale w jednej linijce** (`80 · 90 · 85 · 80 kg × 6`). Do tej pory serie żyły wyłącznie w telefonie i tylko dla jednego treningu naraz, a do bazy szła jedna para — najcięższa. Trener widział „90×6" i zakładał 4 × 6 na 90, a klient przy planie na 80 kg zrobił 90, 85, 80: przestrzelił i opadł z sił.

* **Baza, wersja 6:** kolumna `serie_json` przy wykonaniu. Stare wpisy zostają z `NULL` i pokazują się jako jedna seria — rozpisanie ich na wszystkie serie z planu byłoby wymyślaniem liczb.
* **Serwer** przyjmuje listę serii (`serie`) i sam wylicza z niej najcięższą, która dalej karmi 1RM: propozycje, kalibrację, postęp. Sama para (z aplikacji sprzed zmiany, jeszcze w pamięci telefonu) zapisuje się jako jedna seria.
* **Telefon:** zwinięte „co poszło" to jedna linijka; rozwinięte — wiersz na serię, odsłaniane po jednym. Prowadzenie zapisuje każdą serię na serwer, więc lista dnia i prowadzenie pokazują to samo, a serie przeżywają zmianę telefonu.
* **Konsola:** pod ciężarem w tabeli tygodnia linijka *„zrobione: …"* — do tej pory trener nie widział w tabeli, co klient podniósł, wcale.

Moduł: `konsola/serie-wykonane.ts`. Testy: `serie-wykonane.test.ts`, pięć w `api-klienta.test.ts`, dwa w `migracja.test.ts`, kontrole w obu przeglądach, pięć nowych prób w `sprawdz-odpornosc`.

**18. „Liczba, którą widać w polu, to liczba, która się zapisze" — 23.09.2026.** Z drugiej tury testów na planie Marka X:

* W prowadzeniu pole ciężaru pokazywało szare „9" z planu; trener wpisał tylko powtórzenia (11 zamiast 10) i zapisało się **„11" bez ciężaru**. Teraz pola stoją od razu z prawdziwymi liczbami (poprzednia seria, przy pierwszej plan), a na liście puste pole z szarą podpowiedzią liczy się jak ta podpowiedź. Do pola pod palcem niczego nie wstawiamy — pierwsza wersja poprawki tak robiła i przegląd złapał, że „6" wstawione w chwili przejścia do pola sklejało się z wpisywanym „5" w „65".
* Seria bez ciężaru pisze się „11 powt.", a nie gołe „11".
* Lista po treningu pokazuje *Zrobione: …* i osobno **✎ edytuj** zamiast formularza na wierzchu. Pytanie trenera „po co tam edycja": do poprawienia literówki, która poszłaby prosto do 1RM, i dla klientów trenujących z listy, bez prowadzenia.
* Drugi zrzut trenera („✎ zmień, co poszło" z jedną parą pól) pokazywał wersję sprzed punktu 17 — serwer albo telefon nie miały jeszcze aktualizacji.

**19. Na liście żadnych szarych liczb; słaby zasięg nie gubi serii — 23.09.2026.**

* Pytanie trenera: „dlaczego przy B2 są zapisane 2 serie, skoro w ćwiczeniu są 3?". Zapisana była **jedna**, niepełna („18 kg" bez powtórzeń). Drugi wiersz był pustym wierszem na następną serię z szarymi podpowiedziami 18 × 8 — nie do odróżnienia od wpisanych. Podpowiedzi z listy zniknęły (zostały w prowadzeniu, gdzie zatwierdza się je przyciskiem), wierszy jest tyle, ile serii w planie, niepełna seria przy dobieraniu ciężaru mówi, czego brakuje, a dziura w środku pokazuje się jako „—" (także w konsoli).
* **Kolejka przyjmowała widok z odpowiedzi na każdy zapis**, także gdy za nim czekały kolejne. Przy zasięgu gasnącym w połowie kolejki telefon zostawał z widokiem bez serii wpisanej przed chwilą — i następna seria tego ćwiczenia zapisywała się na starej liście, gubiąc poprzednią. Teraz widok z serwera przychodzi dopiero po opróżnieniu kolejki. Sekcja 24 przeglądu klienta odtwarza to zerwanym połączeniem; ze starą regułą kontrola czerwienieje.

**20. Powrót do zrobionych ćwiczeń i „Tu jesteś" na liście — 23.09.2026.**

Prośba trenera: w panelach ma być możliwość powrotu do ćwiczeń oznaczonych jako zrobione, a na liście dnia po wyjściu z paneli — widać, w którym momencie treningu się jest.

* Prowadzenie pamięta teraz, **które serie są zrobione**, a nie tylko numer bieżącego kroku. Dotąd cofnięcie gubiło postęp: wszystko przed numerem kroku uchodziło za zrobione, wszystko po nim — za niezrobione.
* **Mapa dnia** nad panelem — kafelek na ćwiczenie, stan zrobione / zaczęte / tu. Dotknięcie przenosi do pierwszej niezrobionej serii ćwiczenia, a przy zrobionym — do pierwszej, do poprawki. Działa też do przodu (zajęta maszyna); przeskoczone ćwiczenie wraca na końcu.
* **Zrobiona seria otwarta ponownie** ma dopisek, przycisk *Zapisz poprawkę* i link *↩ Wróć do: …*. Po poprawce klient wraca do pierwszej niezrobionej serii, bez przerwy.
* **Lista dnia**: *▶ Tu jesteś · seria X z Y* z ramką przy bieżącym ćwiczeniu, *✓ zrobione*, *◐ zrobione X z Y serii* — każdy napis wraca do panelu. Przycisk nad listą mówi, dokąd wraca.
* Stary zapis prowadzenia (sam numer kroku) przelicza się przy wczytaniu na listę zrobionych serii — nikt nie traci zaczętego treningu przez aktualizację.

**21. Konsola tak samo na laptopie i na iPadzie — 23.09.2026.**

Trener pracuje na zmianę na laptopie i na iPadzie. Przegląd konsoli sprawdzał tylko laptop i telefon, więc iPad dostawał wersję dla myszy: przyciski przy ćwiczeniu 14×11 px (rozmiary pod palec włączały się poniżej 760 px) i objaśnienia wyłącznie w dymkach po najechaniu. Teraz rozmiary pod palec zależą od sposobu sterowania (`pointer: coarse`), objaśnienia są widocznym tekstem na obu urządzeniach (legenda nad tabelą, podpowiedzi pod przełącznikami, „treningi: 2 z 12 + 1 zaczęty" zamiast „2+1/12"), a przyciski przy ćwiczeniu widać zawsze i wszędzie w tym samym układzie. Przegląd konsoli dostał dwa nowe ekrany: iPad w pionie i w poziomie. Szczegóły: [`konsola/README.md`](../konsola/README.md#laptop-i-ipad--to-samo-tak-samo).

**22. Deload i tydzień maksów — 25.09.2026.**

Trener: „czy byłoby możliwe dodanie jako opcji w konsoli trenera dodawanie komuś do planu albo maxów albo tygodnia deloadu?". Wzór z jego periodyzacji (`dane/periodyzacja-13-tygodni.json`), decyzje trenera w trzech punktach:

* **Deload (T7)** — „jak T6, RPE niżej, bez TOP SETU". Serie i powtórzenia z T6 (z poprawkami trenera i podmianą ćwiczenia z T4–T6), RPE **o 1 niżej**, ale nie niżej niż 6 — tam zaczyna się tabela. Najpierw stało „o 2" wprost z periodyzacji; trener: „zrób tak, żeby było to spójne z resztą planu". Periodyzacja zapisuje RPE o 0,5–1,5 wyżej niż jego plany (ustalone 21.09 na kilogramach), więc jej „o 2" to w skali planu „o 1": deload waży wtedy średnio 91,5 % ostatniego tygodnia, w periodyzacji 91,4 % (12 ćwiczeń, 87–96 %). Przy „o 2" wychodziło 85 %, a akcesoria w trybie „trzymaj z bloku" 79–83 %. Test porównuje te kilogramy z `dane/periodyzacja-13-tygodni.json`. Ciężar liczy się z tabeli jak zawsze, z korektą z ocen klienta. Każdą liczbę da się poprawić ręcznie; w deloadzie nie ma », T ani R.
* **Maksy (T8)** — 1 × 1 @ RPE 10, **wszystkie boje jednego dnia**. Domyślnie przysiady, wyciskanie leżąc i martwe ciągi z planu (lista od TOP SETU), po razie; trener zaznacza w konsoli inne. Ciężar w planie to obecne 1RM — dla klienta „1RM teraz", punkt odniesienia. Bez ocen „za łatwe/za trudne".
* **Kolejność jak w periodyzacji** — najpierw deload, potem maksy. Oba to osobne przełączniki „Po cyklu". Klucze tygodni są stałe (7 deload, 8 maksy), żeby włączenie deloadu po fakcie nie przenosiło wpisów klienta; bez deloadu maksy są na ekranie tygodniem siódmym.
* **Wynik maksów wchodzi do nowego cyklu sam** — „Nowa wersja" wstawia go jako serię maksymalną (`zTygodniaMaksow`, konsola pisze skąd), a propozycja z serii roboczych dla tego boju znika.
* Tygodnie po cyklu leżą osobno (`tygodnieDodatkowe`): średnie, normy objętości, porównania cykli i historia liczą się dalej z sześciu tygodni pracy. Stres deloadu i maksów nie jest oceniany normą.

Przy okazji wyszedł błąd sprzed tej zmiany: po podmianie ćwiczenia od T4 (`cwiczenieIdOverride`) wpis klienta zapisywał się pod starym ćwiczeniem ze slotu, a telefon pokazywał go jako „wcześniej tutaj". Serwer zapisuje teraz ćwiczenie z danego tygodnia.

**23. Hipertrofia jako trzecia część planu — 25.09.2026.**

Zaplanowana 21.09 („możemy zrobić osobną progresję 12/14"), dodana na prośbę trenera. Przełącznik *Część planu* ma trzecią pozycję, **hipertrofia (12/14)**:

* **Bój główny** — 4 × 12 → 13 → 14 na RPE 8, w drugim bloku to samo na RPE 9. Liczby z szablonów „Hipertroficzny 1–4 dni" z aplikacji trenera w Base44 (pozycja A); tamte szablony stoją na tej samej skali RPE co nasze („Klasyczny 2 dni" to dokładnie nasza `objętość`).
* **Bez TOP SETU** — tak jest we wszystkich czterech szablonach. Wpisane ręcznie RPE TOP SETU dalej wygrywa.
* **Akcesoria 12/14** — trzecia kolumna obok 8/10 i 6/8: coeff ≥ 0,75 zaczyna od 12, lżejsze od 14, plus tydzień w bloku (+0, +1, +2), nie ponad 15 z tabeli. Serie i RPE akcesoriów jak w pozostałych częściach (3 serie, RPE 8 / 9).
* **Eksport** — arkusz 5.18 zna dwie części, więc przy hipertrofii powtórzenia akcesoriów jadą wpisane wprost (jego automat liczyłby 8/10).

**24. Szablony z Base44 w konsoli — 25.09.2026.**

Trener: „dodaj szkielety z planów z Base44 do wykorzystania w konsoli trenera". Przy planie jest lista **Szablon z Base44** — 14 pozycji z `dane/szablony-base44.json`, generowanych do `silnik/src/dane/szablony.ts` (serwer w Dockerze nie ma katalogu `docs/`).

* Szablon rozpisuje **układ**: dni, numerację (A1, A2, B1/B2…), kategorię każdej pozycji i TOP SET tam, gdzie stał w Base44. Pozycje za ostatnią zostają bez numeru, jak zapas w pustym planie.
* *(Wycofane 26.09.2026 — punkt 30.)* Przy czterech szablonach, dla których trener miał w Base44 zapisany plan (`dane/szkielety-base44.json`), wchodzi też **dobór ćwiczeń** — nazwy zmapowane na BAZĘ (`High Bar Back Squat` → `Barbell back squat` itd.). Trzy bez odpowiednika (`Close-Grip Bench Press`, `Machine Shoulder Press`, `Plank`) zostają pustą pozycją z kategorią; konsola pisze, ile pozycji czeka i których nazw brak. Test pilnuje, że każde zmapowane ćwiczenie pasuje kategorią do swojej pozycji.
* **Liczb z Base44 szablon nie przenosi.** Serie, powtórzenia i RPE liczy „Część planu"; szablon ustawia ją na start: klasyczne i rozbudowane → objętość, „(część 2)" → intensywność, hipertroficzne → hipertrofia.
* Plan, w którym klient już coś wpisał, jest historią — serwer odmawia i radzi nową wersję. Przy planie z wybranymi ćwiczeniami konsola pyta przed nadpisaniem.

**25. Rozgrzewka na początek dnia — 25.09.2026.**

Trener: „rozgrzewkę też dajmy jako opcjonalne miejsce, żeby wrzucić komuś przed planem (widoczne np. na początku dnia 1 / dnia 2 itd.)". Przy każdym dniu w konsoli jest *+ rozgrzewka*: tekst wiersz po wierszu i link do filmu (tylko http(s) — trafia wprost do `href` u klienta, serwer sprawdza). Ta sama w każdym tygodniu, w deloadzie też; w dniu maksów nie, bo tam każdy bój ma własną instrukcję rozgrzewki. Klient widzi kartę na początku dnia — rozwiniętą, dopóki nic nie zrobił — i w pierwszym panelu prowadzenia. Nie wchodzi do stresu ani objętości.

**26. Ręczny ciężar zostaje do końca planu — 26.09.2026.**

Trener przy „SLDL balance" (progresja `ręczne ustawienie`): „skoro są odgórnie ustalone powtórzenia i serie, to jak klient dobierze sobie ciężar w T1, to zostaje on do końca planu". Dotąd bez wpisu trenera w danym tygodniu stało „dobierz" i klient wybierał ciężar co tydzień od nowa.

* Serwer zapisuje przy wpisie serii ciężar wybrany przez klienta (`ciezarKlienta`, najcięższa seria, razem z ćwiczeniem) w parametrach tego tygodnia.
* Silnik szuka wstecz: wybór klienta albo wpis trenera z najbliższego wcześniejszego tygodnia; w tym samym tygodniu klient przed trenerem (jego ciężar już się odbył). Wpis trenera w danym tygodniu wygrywa zawsze. Tylko przy tym samym ćwiczeniu — podmiana przerywa przenoszenie. Działa też w deloadzie.
* Klient widzi „2 kg · jak w T1", konsola pod pustym polem „z T1 · wybór klienta" albo „z T1 · Twój wpis". Eksport wpisuje ten ciężar do arkusza. Nowa wersja planu zaczyna czysto.
* Ciężaru nie podnosimy samoczynnie: SLDL balance i Dead bug mają w BAZIE skok 0 kg. Oceny klienta zmieniają przy tej progresji powtórzenia (±1 na ocenę), jak dotąd.
* Wpisy sprzed tej zmiany nie mają zapisanego wyboru — wystarczy raz wpisać ciężar (klient przy serii albo trener w konsoli).

**27. Bój główny z decyzji trenera — przycisk „G" — 26.09.2026.**

Trener: front squat w planie Marka X „liczy się jak ćwiczenie akcesoryjne — chciałbym, żeby liczył się jak ćwiczenie główne". Front squat ma coeff 1,0, ale stał na B1, a reguła (22.09) mówi: bój główny to pozycja A **i** ćwiczenie złożone. Reguła zostaje — bez niej każdy przysiad z B1 w szablonach dostałby 6 × 6 — a trener dostał przy każdym ćwiczeniu przycisk **„G"**: podświetlony, gdy ćwiczenie liczy się jak bój; kliknięcie przestawia rolę w obie strony (`SlotPlanu.bojGlowny`, pusto = reguła). Zmiana roli czyści serie, powtórzenia i RPE tego ćwiczenia, żeby weszła progresja nowej roli; oceny i ręczne ciężary zostają. Kontrola „akcesorium na pozycji A" milknie, gdy trener rozstrzygnął sam.

Przy okazji dwie poprawki: „progresja 5.18" i kopiowanie tygodnia gubiły ciężar wybrany przez klienta (punkt 26), a eksport do arkusza rozpoznawał bój po samej literze A — funkcją z importu, która po cichu pomijała `coeff`.

**28. Ocena przy każdej serii i lżejsza następna seria — 26.09.2026.**

Trener: „ktoś pierwszą zrobił normalnie, ale w drugiej stwierdził, że jest za ciężkie — wtedy aplikacja powinna mu już na 3 serii pokazać ułatwioną wersję. Z drugiej strony nie chciałbym, żeby ktoś pomyślał, że w każdej serii musi kliknąć OK".

* W panelu prowadzenia każda seria poza ostatnią ma **`Za trudne` / `Za łatwe`** bez `OK`, z dopiskiem „Jeśli jest OK — nic nie klikaj". Ostatnia seria ma pełną ocenę jak dotąd.
* Ocena przy serii zmienia **następną serię tego treningu**: ciężar faktycznie wpisany ±5 %, zaokrąglony do skoku ćwiczenia (`skokKg` z BAZY, w widoku klienta od tej zmiany). Gdy zaokrąglenie wróciłoby do tej samej liczby, schodzi o jeden skok. Duża liczba „Ciężar" pokazuje wtedy ciężar po korekcie z dopiskiem „w planie …", a nad polami stoi zdanie, skąd ta liczba. To podpowiedź w polu — klient zmienia ją jak każdą inną; silnik niczego tu nie liczy od nowa.
* Ta sama ocena idzie do trenera i do następnych tygodni bez zmian (jedna na ćwiczenie w tygodniu, ostatnia wygrywa) i przy ostatniej serii stoi zaznaczona.
* **Duża liczba „Ciężar" w panelu idzie za polem** także bez oceny — trener: „zmieńmy tak, że duża liczba też się zmienia". Druga seria na 45 kg przy planie 50 → trzecia pokazuje 45 z dopiskiem „w planie 50". Powtórzenia zostają z planu; przy maksach duża liczba to dalej obecne 1RM.
* Korekta trzyma się miejsca w treningu (`prowadzenie.korekty`), więc przeżywa przerwę i zamknięcie aplikacji; ręcznie wpisany ciężar w następnej serii ją wyłącza.

Przy okazji błąd: dotknięcie oceny przy ostatniej serii przerysowywało panel i czyściło wpisane, jeszcze niezapisane liczby.

**29. Poprawki wyglądu przed samodzielnym testem — 26.09.2026.**

Trener poprosił o ocenę wyglądu, a potem o poprawki z dwóch pierwszych grup („popraw 1 i 2"; logo jeszcze nie ma, marka zostaje na później).

* **Błędy:** w panelu na telefonie ciężar wjeżdżał na powtórzenia („77,5 kg6"); link filmu przy rozgrzewce miał domyślny niebieski z podkreśleniem; w konsoli znacznik „TS" przy A1 był ucięty do „T" pod listą ćwiczeń (teraz stoi pod numerem, razem z „RPE"); podpis strony startowej konsoli mówił, że plan idzie do klienta jako arkusz.
* **Lista tygodni:** rozwinięty tydzień następnego treningu, reszta zwinięta do linijki z licznikiem; skład dnia na kafelku; następny trening z ramką.
* **iPad:** większa podstawa czcionki i szersza kolumna.
* **Jedna czcionka** zamiast pisma maszynowego przy podpisach i liczbach; cyfry o równej szerokości.
* **Tytuł u klienta:** samo imię, cykl w podtytule.

Szczegóły: `klient/README.md`, „Ekran startowy i wygląd". Przegląd klienta sprawdza zwijanie tygodni, tytuł i kolumny panelu na ekranie 360 px (ta kontrola jest czerwona na starym układzie).

**30. Szablony pod nazwami z Base44, bez ćwiczeń — 26.09.2026.**

Trener po pierwszym użyciu: „nazwy się nie zgadzają, są jakieś wersje »z ćwiczeniami«, gdzie nie powinno być czegoś takiego, a jak wybrałem jeden z takich, to rozpisały się głupoty — jakieś pomijanie kolejności ćwiczeń (bez D1) i nie wiem, skąd akurat takie ćwiczenia są wybrane".

* **Nazwy.** Konsola pokazywała wewnętrzne nazwy z kodu Base44 („FBW 3 dni – 3 główne ćwiczenia", „FBW 6 ćwiczeń złożonych" — bez liczby dni, choć ma trzy). Trener zna je z ekranu „Wybierz szablon" jako **Klasyczny / Rozbudowany / Hipertroficzny – 1…4 dni** i kontynuacje „(cz. 2)". Mapę id → nazwa i opisy rodzin wyciągnięto z tego samego publicznego pakietu: [`dane/rodziny-szablonow-base44.json`](dane/rodziny-szablonow-base44.json). Lista w konsoli jest pogrupowana w te rodziny, w kolejności z Base44. Ekran Base44 pokazuje 24 warianty, ale treść ma tylko 14: dziesięć kontynuacji „(cz. 2)” (Klasyczny 1 i 4 dni, cały Rozbudowany i Hipertroficzny) Base44 po cichu zastępuje szablonem „Klasyczny – 3 dni” (`rejestr[id] || fbw_3dni_6w` w opublikowanym kodzie). Kontynuacja ma ten sam układ co część 1, a różni się progresją boju i akcesoriami 6–8 zamiast 8–10 — u nas robi to przełącznik „Część planu: intensywność (cz. 2)” przy dowolnym szablonie.
* **Bez ćwiczeń.** Dobór w czterech szablonach pochodził z pięciu zapisanych planów w „Głównej wersji 10.05.26r." — trener go nie rozpoznał, a trzy nazwy spoza BAZY zostawiały w środku dnia puste pozycje. Szablon rozpisuje teraz tylko układ: dni, numerację, kategorie i TOP SET. `szkielety-base44.json` zostaje w `docs/dane/` jako zapis, generator go nie czyta.
* **Cały szkielet na ekranie.** Konsola chowała puste pozycje po ostatnim ćwiczeniu, więc po szablonie widać było samo A1 w każdym dniu. Pozycja z kategorią to część szkieletu i jest widoczna; chowany jest tylko zapas bez kategorii. Przegląd ekranów sprawdza osiem wierszy dnia I z kategoriami (na starej regule — jeden).

Układ czternastu szablonów (pozycje, kategorie, TOP SET) jest identyczny jak przed zmianą — sprawdzone porównaniem starego i nowego pliku.

**31. Kontynuacja to część planu, nie osobny szablon; hipertrofia cz. 2 — 27.09.2026.**

Trener: „skoro mamy przełącznik na intensywność, co jest 2 częścią planu, to usuńmy z szablonów te wersje (cz. 2), bo to jest mylące — tylko upewnijmy się, że wszystkie szablony mają swój odpowiednik jako cz. 2".

* **Lista szablonów** ma 12 pozycji: Klasyczny, Rozbudowany i Hipertroficzny po 1–4 dni. Dwie kontynuacje „(cz. 2)” zniknęły — w Base44 miały ten sam układ co część 1, a u nas drugą część ustawia *Część planu*.
* **Hipertrofia cz. 2** — czwarta wartość `CzescPlanu` („hipertrofia 2”). Każdy szablon ma teraz drugą część: siłowe → *intensywność (cz.2)*, hipertroficzne → *hipertrofia (cz.2)*; test liczy każdy szablon w obu częściach.
* **Liczby hipertrofii** (trener, 27.09): cz. 1 — bój 4 × 12 → 13 → 14, akcesoria złożone 10–12, izolacje 12–14 (do 27.09 było 12/14, czyli 12–14 i 14–15); cz. 2 — bój 4 × 10 → 11 → 12, akcesoria 8–10 i 10–12. RPE jak dotąd: 8 w pierwszym bloku, 9 w drugim; bez TOP SETU. Plany zapisane jako „hipertrofia” liczą się od razu nowymi zakresami.
* Eksport do arkusza wpisuje przy obu częściach hipertrofii powtórzenia wprost — arkusz 5.18 zna tylko dwie części siłowe.

**32. Bój siłowy w planie hipertroficznym — przycisk „S” — 27.09.2026.**

Trener: „dodaj taką opcję, żeby móc zrobić standardowo ćwiczenie główne razem z TOP SETEM w hipertrofii”.

* Przy boju głównym w planie hipertroficznym jest przycisk **„S”** (`SlotPlanu.bojSilowy`). Taki bój liczy się jak w części siłowej tego samego etapu: hipertrofia cz. 1 → *objętość* (6×6 @6,5 … 6×3 @7,5), cz. 2 → *intensywność* (6×4 @7 … 6×2 @8), a jego TOP SET dostaje RPE części siłowej (od T2: 6 → 8 albo 7 → 9). Akcesoria zostają hipertroficzne.
* Włączenie „S” stawia przy tym ćwiczeniu TOP SET dnia, wyłączenie go zdejmuje; liczby boju czyszczą się jak przy „G”, żeby weszła właściwa progresja. Zdjęcie roli boju („G”) zdejmuje też „S”.
* Poza hipertrofią znacznik nic nie zmienia (`czescBoju` w `szablon-boju.ts`). Testy silnika sprawdzają obie części i to, że bez znacznika reguły się nie zmieniły (na wyłączonej regule są czerwone); przegląd konsoli klika „S” tam i z powrotem.
* Przy okazji: zmiana *Części planu* przerysowuje tabelę od razu — przycisk „S” pojawia się i znika bez przeładowania.

**33. „Wpisz progresję” i pytanie przy zmianie części planu — 27.09.2026.**

* Przycisk „progresja 5.18” nazywa się **„wpisz progresję”** (trener: nazwa starego arkusza „dziwnie tam wygląda”); podpowiedź i pytanie przed nadpisaniem mówią, z której części planu biorą się liczby.
* Pułapka: po „wpisz progresję” liczby boju stoją w polach na stałe i wygrywają z częścią planu — zmiana cz. 1 → cz. 2 zostawiała bój z liczbami cz. 1. Teraz zmiana „Części planu” przy boju z wpisanymi liczbami pyta, czy przepisać je nową częścią. „Tak” przepisuje **tylko boje główne** (`zastosujProgresje(..., { tylkoBoje: true })`, tryb `progresja-bojow`); ręczne poprawki przy akcesoriach zostają. „Nie” zostawia wpisane liczby.
* Przegląd konsoli sprawdza obie odpowiedzi; test silnika — że akcesorium z ręczną poprawką zostaje nietknięte.

**34. Kilka TOP SETÓW w jednym dniu — 27.09.2026.**

Trener przy szablonie Rozbudowanym: „A1 barbell bench press robię TOP SET i później robocze, a następnie B1 low bar squat i tam też na początek TOP SET i później robocze".

* **Silnik:** `plan.topSety` może mieć kilka włączonych wpisów w dniu, każdy przy swoim ćwiczeniu (`slotPositionId`). `TopSetWyliczony` niesie `positionId`, TOP SETY idą w kolejności tabeli, dwa wpisy przy jednym ćwiczeniu liczą się raz, a każdy TOP SET to +1 seria w podsumowaniu dnia.
* **Konsola:** „T” przełącza TOP SET przy tym jednym ćwiczeniu — kliknięcie w innym wierszu dokłada drugi, zamiast go przenosić. Nad tabelą pasek na każdy TOP SET (z numerem ćwiczenia), każdy z własnym RPE tygodnia i „✕”.
* **Telefon:** TOP SET stoi tuż przed swoim ćwiczeniem — na liście dnia (karta „TOP SET · A1”), w prowadzeniu (przed pierwszą rundą swojej grupy) i na mapie dnia (kafelek „TS” w grupie ćwiczenia). Przerwa po nim liczy się z jego ćwiczenia. Widok klienta ma `topSety`; `topSet` (pierwszy) zostaje dla telefonów ze starą wersją aplikacji w pamięci.
* **Eksport:** arkusz ma jeden wiersz TOP SETU na dzień — idzie pierwszy w kolejności tabeli.
* Testy silnika (dwa TOP SETY, kolejność, podsumowanie), API klienta i eksportu; przegląd konsoli (drugi „T” dokłada, kolejny zdejmuje tylko swój) i przegląd klienta (dwa TOP SETY przed swoimi ćwiczeniami, w prowadzeniu z przerwą 3 i 2 min).

**35. Bieg na tempie i czasie, nowy zestaw jednostek; oddech z objaśnieniami — 27.09.2026.**

Trener: „zakresy tętna są tylko poglądowe, a rozpiska dotyczy głównie tempa na kilometr i czasu. Popraw nazwy treningów biegowych, bo mamy tylko spokojny i ciągły — może jakiś progowy / interwały? Co do treningu oddechowego — pokazuje się tak, że za bardzo nie wiadomo, o co chodzi”.

* **Zestaw jednostek** (trener wybrał „stały zestaw”): przy N biegach w tygodniu pierwsze N z listy — spokojny · progowy (dawny „interwał progowy” z arkusza: odcinki 4 min, 2 min truchtu, 20 min rozgrzewki i schłodzenia) · długie wybieganie · interwały (nowe: odcinki 3 min w tempie interwałowym, 2 min truchtu) · spokojny z przebieżkami (nowe: 6 × 20 s). W arkuszu przy 2–3 biegach były tylko spokojne i „ciągły”, progowy dopiero przy piątym, a tempa interwałowego nie używała żadna jednostka. „Bieg ciągły” wypadł z zestawu. Wzory minut, mnożniki tygodni i liczby biegów, tempa i strefy — bez zmian; złoty test porównuje teraz jednostki z arkuszem po rodzaju (spokojny, długie, progowy), nie po miejscu na liście. Stary układ zostaje w `bieg-parametry.json` (`jednostki_z_arkusza`).
* **Rozpiska na tempie i czasie:** silnik oddaje przy jednostce nazwę, przebieg krok po kroku (`kroki`) i tempo spokojne rozgrzewki; telefon pokazuje duże tempo na kilometr i czas, a dystans i **tętno orientacyjnie** drobno. Tygodnie biegu zwijane, rozwinięty bieżący. Konsola: krótkie nazwy (progowy 4×4′, interwały 5×3′), kolumna „tętno ≈”, lista temp tylko używanych.
* **Oddech:** klient widzi przy każdym kroku dawki, jak go zrobić — teksty trenera z zakładki ODDECH arkusza (Breathe Light, bezdech w marszu, przerwa, kadencja 4–6), ramkę „Przerwij, gdy…”, zwinięte „Jak zmierzyć TWOT?” i „Kiedy powtórzyć test?”, swój wynik TWOT i poziom. Teksty w `oddech-progi.json` (`instrukcje`), generowane do `OBJASNIENIA_ODDECHU`; jedno zdanie retestu zmienione („Nowy wynik przekaż trenerowi” — w konsoli wpisuje go trener).
* Testy silnika: zestaw przy 1–5 biegach, bieg progowy, interwały, przebieżki; przegląd klienta: nazwy, tempo /km, tętno orientacyjnie, technika oddechu.

**36. Poprawki w BAZIE z testu trenera — 27.09.2026.**

* **Reverse Nordic** (EX-0169) i **Glute crusher** (EX-0092): progresja `kg` → `masa ciała` („każe mi dobrać ciężar, a to ćwiczenie jest bez ciężarowe”). Bez pola ciężaru i bez serii maksymalnej; oceny klienta zmieniają powtórzenia (±1), jak przy innych ćwiczeniach na masie ciała. Ćwiczeń bez serii maksymalnej jest teraz 27 ze 165.
* **Halfkneeling wood chopper** (EX-0095) dopisany do ćwiczeń jednostronnych — serie i powtórzenia na stronę, klient widzi „na stronę”. Jednostronnych jest 31.
* Zmiany w `docs/dane/baza-cwiczen.json` i `jednostronne.json`, generowane do katalogu silnika; testy pilnują wszystkich trzech.

**37. Lista dnia: kolejne serie proponują się same — 27.09.2026.**

Trener (zrzut z listy dnia, Deadlift po serii kalibrującej): „jeżeli ktoś chciałby ćwiczyć w takim widoku, to po wpisaniu pierwszej serii reszta powinna mu się sama uzupełnić".

* Po pierwszej pełnej serii kolejne wiersze dostają liczby poprzedniej serii jako **propozycję** — przerywana ramka, blade liczby, przycisk ✓ — tak jak panel prowadzenia podsuwa poprzednią serię.
* Zapis dopiero po ✓, po poprawce liczby (zapisuje się cały wiersz, jak stoi) albo po „✓ Pozostałe serie tak samo”. Wcześniejsza uwaga z testów (podpowiedzi nie do odróżnienia od wpisanych serii) zostaje uszanowana: propozycja wygląda inaczej niż zapis, a „Zrobione: …” liczy tylko zatwierdzone serie. Przed pierwszą serią pola dalej są puste.
* Przegląd klienta (sekcja 28): pola puste przed pierwszą serią, 5 propozycji po pierwszej i żadna na serwerze, ✓ zapisuje jedną, poprawka zapisuje wiersz i przestawia dalsze propozycje, „Pozostałe serie tak samo” zapisuje resztę.

**38. Panel prowadzenia bez „OK” — 27.09.2026.**

Trener: „w 3 serii nie musimy dodawać tego OK — brak kliknięcia czegokolwiek oznacza ćwiczenie jako OK”, a potem: „możemy zostawić to OK w widoku całego planu, a nie w panelach — w panelach tylko nie ma ono sensu”.

* **Panel:** przy każdej serii, także ostatniej, tylko „Za trudne” i „Za łatwe” (na pół szerokości) i dopisek „Jeśli jest OK — nic nie klikaj” (przy ostatniej „Jeśli było OK — nic nie klikaj. Ocena zmienia ciężar w kolejnych tygodniach.”). Pytanie zawsze „Za ciężko albo za lekko?”.
* **Lista dnia:** bez zmian — „Za trudne / OK / Za łatwe”.
* Ćwiczenie bez oceny zapisuje się przy końcu treningu jako OK, jak dotąd. Licznik nad treningiem: „X z N ćwiczeń zaczętych” (wpisana seria albo ocena) zamiast „ocenionych”.
* Przegląd klienta: panel przy ostatniej serii bez „OK” z dopiskiem, lista z „OK” pośrodku.

**39. Serie maksymalne: „Zapisz”, a 1RM z treningu da się przywrócić — 02.10.2026.**

Trener (zrzut z iPada): „1RM jest już widoczne z boku, po prawej od okienek, a chciałbym, żeby było gdzieś indziej, bo wpisanie serii maksymalnej zmienia ten RM bezpowrotnie — jak coś wpiszę testowo i usunę, to się zapisuje jako seria do 1RM. Może dodajmy przycisk »zapisz« albo małą informację, że dany 1RM był liczony z serii”.

* **Skąd 1RM — nad polami:** „Twoje 1RM teraz: X kg” i źródło (seria z treningu z RPE, seria maksymalna albo trener). Kolumna obok pól („1RM z serii”) pokazuje tylko podgląd z wpisanych liczb — blady, z „≈”, dopóki seria nie jest zapisana. Podgląd liczy telefon z tabeli %1RM silnika, którą serwer dosyła w widoku (`procent1RM`).
* **„Zapisz serię”:** plan zmienia się dopiero po przycisku (albo Enter w polu powtórzeń). Przy ćwiczeniu z 1RM z treningu nad przyciskiem stoi, że zapis je zastąpi, a usunięcie serii przywróci. Powyżej 15 powtórzeń przycisku nie ma, a przy polu stoi, co zrobić.
* **Przywracanie:** seria maksymalna z telefonu zapamiętuje kalibrację, którą zastąpiła (`zastapionaKalibracja`, także przez kolejne poprawki). „Usuń serię — wróci 1RM z treningu (X kg)” ją przywraca. Usunięcie serii bez kalibracji pod spodem pyta o potwierdzenie.
* Przy okazji: etykiety równo nad polami, strzałka filmu w kolorze akcentu.
* Testy API (zapamiętanie, poprawka, przywrócenie, tabela %1RM), kształtu planu (uszkodzone `zastapionaKalibracja`); przegląd klienta: bez „Zapisz” plan stoi, podgląd obok, zapis, „Usuń serię” przywraca 1RM z treningu, 16 powtórzeń bez przycisku.

**40. Rozgrzewka rampą i ocena TOP SETU — 02.10.2026.**

Trener (zrzut z iPada, TOP SET B1 Barbell low bar squat): „przy ćwiczeniach głównych / złożonych, zarówno jak zaczynają się serią albo TOP SETEM, nie powinna być informacja, żeby zrobić rozgrzewkę stopniowo, zakładając coraz większy ciężar (rampa)? Poza tym przy samym TOP SECIE nie dajemy opcji za łatwe / za trudne albo dopisania innego ciężaru? Nie wiem, jak by to wpłynęło na resztę serii roboczych, bo może być tak, że dla kogoś TOP SET byłby za ciężki, a robocze byłyby okej”. Wybrał rampę z ciężarami i ocenę TOP SETU jako samą informację dla siebie.

* **Rampa** (`silnik/src/rampa.ts`): lekko × 8–10, 50 % × 5, 70 % × 3, 85 % × 1 ciężaru pierwszej ciężkiej serii — TOP SETU, a bez niego pierwszej serii roboczej — zaokrąglone do skoku ćwiczenia; krok, który nie rośnie albo dochodzi do celu, odpada. Przy ćwiczeniu z TOP SETEM, boju głównym (G, S) i złożonym z BAZY (coeff 1,0), z progresją w kg, przy pierwszym wystąpieniu w dniu; nie w tygodniu maksów (tam jest własna instrukcja). Serwer dokłada `rampa` do ćwiczenia w widoku klienta. Telefon: ramka na liście (do zaczęcia ćwiczenia) i w panelu (TOP SET albo seria 1).
* **TOP SET od klienta:** pole z ciężarem z planu i „Za trudne” / „Za łatwe” (bez „OK”) w panelu, te same przyciski i „Inny ciężar niż w planie?” na liście. `POST /topset` → `slot.tygodnie[t].topSetKlienta` (`feedback`, `kg` — tylko gdy inny niż w planie); oba puste kasują wpis, „OK” i TOP SET, którego nie ma, dostają 400. Silnik tego nie czyta: serie robocze i kolejne tygodnie bez zmian. Progresja i kopiowanie tygodni wpisu nie gubią i nie rozmnażają, nowy cykl go nie przenosi, zapis trenera przejmuje go przy konflikcie. Konsola: „klient: za trudne · zrobił X kg” na pasku TOP SETU w tym tygodniu.
* Testy: silnik (kroki rampy, kiedy rampa, progresja zachowuje wpis TOP SETU), API (rampa w widoku, zapis i brak wpływu na robocze, „OK” i brak TOP SETU odrzucone), kształt planu; przegląd klienta (rampa na liście i w panelu, ocena i inny ciężar TOP SETU idą do trenera, robocze bez zmian, rampa boju bez TOP SETU); przegląd konsoli (wpis klienta zostaje po zapisie trenera i stoi na pasku).

**41. „Za łatwe” w T1–T2 z wyjaśnieniem; ocena na liście poprawia dalsze serie dnia — 02.10.2026.**

Trener: „czy nie powinno być tak, że ktoś ma 6 serii wyciskania i na 3 serii zaznaczy, że ćwiczenie jest za lekkie, to arkusz poprawia mu nie tylko kolejne tygodnie, ale już kolejne serie w tym dniu? Możemy też pomyśleć o informacji, gdy ktoś będzie chciał zmienić ćwiczenie na »za lekkie« na początku planu, w 1 albo 2 tygodniu — pierwsze tygodnie nie powinny być skrajnie ciężkie, ćwiczenie i tak progresuje trudnością do ostatniego tygodnia, a jak oznaczy od razu, że jest za lekkie, to na koniec może się okazać za ciężkie. Mimo wszystko musi mieć możliwość zmiany, a to tylko informacja”.

* **Dalsze serie dnia:** w panelu prowadzenia od 26.09 (ocena przy serii 3 → seria 4 ±5 %, dalsze idą za nią). Na liście dnia ocena zmieniała dotąd tylko kolejne tygodnie — teraz propozycje dalszych serii idą ±5 % od ostatniej wpisanej, z dopiskiem skąd. Wspólny zapis z panelem (`prowadzenie.korekty`, `korektaZListy`).
* **Okienko w T1–T2** przy „za łatwe” (panel i lista): „Plan dopiero się rozkręca” — tygodnie celowo lżejsze, RPE tego tygodnia i zapas powtórzeń, skutek dla najtrudniejszego tygodnia, „Jeśli zapasu było wyraźnie więcej — śmiało, oznacz. To Twój plan.” Przyciski „Oznacz »za łatwe«” / „Zostaw bez zmiany”; raz na ćwiczenie w tygodniu; własne okienko zamiast `confirm()` (na iPadzie systemowe ma adres strony w nagłówku i nie mieści akapitów).
* Przegląd klienta: okienko w T1, „Zostaw bez zmiany” niczego nie zapisuje, po „Oznacz” ocena zapisana i dalsze serie 5 % ciężej, „Pozostałe serie tak samo” zapisuje skorygowane.

**42. Dobór ćwiczeń jednym kliknięciem — 02.10.2026.**

Trener: „czy możemy dodać funkcję, że w konsoli po wybraniu szablonu albo po wpisaniu kategorii w wybranej przeze mnie kolejności będzie możliwość wygenerowania ćwiczeń automatycznie jednym kliknięciem? Miałem już taką funkcję w Base44”. Import innych arkuszy — odłożony (trener i tak planuje nową BAZĘ i filmy).

* **Reguła** wyciągnięta z generatora Base44 (funkcja `tEe` w opublikowanym pakiecie: kategoria slotu; `is_main` → klasa „main” z preferencją listy klasycznych bojów; B → coef ≥ 0,65 bez „main”; reszta → coef ≤ 0,5; losowanie) i przełożona na BAZĘ: A = coeff 1,0 (najpierw `KLASYCZNE_BOJE`), B = 0,75, C–E = ≤ 0,5, najbliższy coeff, gdy kategoria nie ma docelowego. OHP i wiosłowanie (0,75) na A nie trafiają — bojem głównym jest tylko 1,0 (decyzja z 22.09).
* **Decyzje trenera** (inaczej niż w Base44, gdzie nic nie pilnowało powtórek): nigdy dwa razy w dniu; bój na A może wrócić w innym dniu; akcesoria bez powtórek w planie, dopóki kategoria ma inne (reguła pozycji ma pierwszeństwo przed „bez powtórek”); bez „DO WERYFIKACJI”; „do pustych” zostawia wybory trenera, „wszystko od nowa” pyta i omija pozycje z wpisami klienta.
* `silnik/src/dobor-cwiczen.ts` (`dobierzCwiczenia`, `kandydaci`), `POST /api/plany/:id/dobierz` (zwraca obraz planu i `dobor`: ile wstawiono, gdzie nie było kandydata, ile pozycji z historią zostało), konsola: pole „Dobierz ćwiczenia” z przyciskami *do pustych* / *wszystko od nowa* i podsumowaniem.
* Testy silnika (12 szablonów × 20 losowań: pozycje wypełnione z własnej kategorii, bez powtórek w dniu, bez „DO WERYFIKACJI”; reguła A/B/C–E; akcesoria bez powtórek; „od nowa” omija historię; najbliższy coeff), API (do pustych, drugi raz nic, od nowa omija pozycję z oceną klienta), przegląd konsoli (20 pozycji z ich kategorii, A1 trenera zostaje, „od nowa” pyta).

**43. Progresja ćwiczeń pauzowanych; jaśniejsze zdanie pod rampą — 02.10.2026.**

Trener (zrzut panelu B1 Bench press paused 3sec liczony 3×8 @8 jak akcesorium i zrzut swojej periodyzacji: Blok I/II po 5 tygodni + deload, max out w 13.): „ćwiczenia paused bench press i paused squat mają w tej periodyzacji swoją własną progresję — możemy ją zaimplementować?” oraz „»tych serii nie wpisujesz« popraw, żeby było jaśniej, że chodzi o te rozgrzewkowe”.

* **Decyzje trenera:** cz.1 = Blok I, cz.2 = Blok II; T1–T5 jak w arkuszu, T6 jak T5 (deload T7 wychodzi z T6); pauzowany przysiad w cz.1 jak RAW squat z Bloku I; dodać „Barbell low bar squat paused 3sec” do BAZY (EX-0205: Lower push, 1,0, skok 2,5, kg, bez filmu); zawsze, na każdej pozycji; „G” robi zwykły bój.
* **Silnik:** `PAUZOWANE` (EX-0022, EX-0205), `PROGRESJA_PAUZY`, `pauzaSlotu`, `parametrySzablonu` (jedno źródło dla planu i „wpisz progresję”); ciężar liczony jak bój (z RPE co tydzień); slot niesie `pauza`. „wpisz progresję” i przepisanie po zmianie części obejmują pauzowane. Ciężary z silnika zgadzają się z arkuszem trenera (85 · 87,5 · 90 · 92,5 kg przy 1RM 102).
* **Konsola:** znacznik „P” przy Lp., „G” przy pauzowanym przełącza progresja pauzowana ↔ zwykły bój, „R” ukryte (ciężar i tak z RPE). `/api/cwiczenia` niesie `pauza`. **Eksport:** pauzowane jadą do arkusza z powtórzeniami i ciężarem wpisanymi wprost.
* **Rampa:** „Tych serii nie wpisujesz” → „Serii rozgrzewkowych nie wpisujesz — wpisujesz dopiero serie robocze” (przed TOP SETEM: „— zapis zaczyna się od TOP SETU”), osobną linijką.
* Plany z liczbami wpisanymi wcześniej „wpisz progresję” trzymają stare liczby akcesorium, dopóki trener nie kliknie „wpisz progresję” jeszcze raz.
* Testy silnika (`pauzowane.test.ts`: obie części, oba ćwiczenia, A1/C1, „G”, hipertrofia i „S”, deload, wpisanie i przepisanie progresji), eksportu, liczników BAZY (166, bez filmu 28); przegląd konsoli („P” i 5×3 @7,5 na A1, „G” → 6×6 i z powrotem), przegląd klienta (nowe zdanie pod rampą).

**44. Ocena w panelu należy do jednej serii — 02.10.2026.**

Trener (zrzuty: Poliquin step up, „za trudne” przy serii 1 → seria 2 na 10 kg, ale przy serii 2 „Za trudne” dalej zaznaczone): „przeszło do następnej serii to oznaczenie »za trudne«, a powinno się zresetować na neutralne, gdyby ktoś chciał znowu oznaczyć »za trudne«, żeby ciężar zmniejszył się ponownie”.

* Panel trzyma ocenę każdej serii osobno (`prowadzenie.ocenySerii`): przy następnej przyciski neutralne; ponowne „za trudne” obniża kolejną serię jeszcze raz (65 kg po 67,5). Dotąd zaznaczenie pochodziło z oceny ćwiczenia na tydzień, więc drugie dotknięcie zdejmowało ocenę zamiast obniżać ciężar.
* Do trenera i do kolejnych tygodni idzie ocena z najpóźniejszej ocenionej serii; drugie dotknięcie zdejmuje ocenę tej serii (i jej korektę następnej). Przy ostatniej serii zdanie, która ocena zostaje dla kolejnych tygodni. Lista dnia bez zmian (jedna ocena na ćwiczenie, z „OK”).
* Przegląd klienta (sekcja 27): przy serii 3 nic nie zaznaczone, ponowne „za trudne” → „Następna seria: 65 kg”, drugie dotknięcie zdejmuje, ocena tygodnia z serii 2 zostaje; przy ostatniej serii przyciski neutralne i zdanie o serii 2. Ze starą logiką trzy kontrole czerwone.

**45. Ocena zawsze coś zmienia: mały ciężar o 1 kg, masa ciała o 1 powtórzenie — 02.10.2026.**

Trener: „jeżeli w danym ćwiczeniu ciężary są bardzo małe, np. 5 kg, to nasze oznaczenie »za trudne« coś zmieni, czy za mały jest %? (…) niech przeskakuje na 4 kg” oraz „mam zrobić ćwiczenie na 10 powtórzeń i jak zaznaczyłem, że jest za trudne, to w kolejnej serii znowu 10 — najlepiej, żeby powtórzenia spadały od następnej serii o 1 albo rosły o 1, a reszta dni/tygodni dostosowała się do tego przesunięcia”.

* **Było:** w serii — gdy 5 % ginęło w zaokrągleniu, o cały skok (5 kg → 2,5 kg przy skoku 2,5); w kolejnych tygodniach — wcale (5 × 0,95 = 4,75 → znów 5). Masa ciała: w serii nic; w tygodniach ±1 powtórzenie na ocenę (z arkusza).
* **Jest:** gdy ocena ginie w zaokrągleniu — do 10 kg o 1 kg do pełnych kilogramów (5 → 4, 7,5 → 7, 10 → 9), wyżej o skok (12,5 → 10). Silnik: `krokWidoczny`, `widocznaZmiana` w obu drogach liczenia ciężaru (z RPE i „trzymaj z bloku”), tyle kroków, ile ocen netto; slot dostaje `zmianaPoOcenie`, a eksport wpisuje wtedy ciężar wprost (arkusz zaokrągliłby z powrotem). Telefon: `poKorekcie` z tą samą regułą; opisy „o 1 kg”, gdy to nie 5 %.
* **Masa ciała w serii:** ocena → następna seria ±1 powtórzenie (panel: duża liczba, dopisek „w planie”, zdanie skąd; lista: propozycje i opis), dalsze serie za tym, co klient zrobił. Kolejne tygodnie — jak dotąd ±1 na ocenę, maks. ±3. Inne dni z tym samym ćwiczeniem to osobne pozycje planu — ocena jednej ich nie zmienia.
* Testy silnika (krok, liczba kroków, plan z małym ciężarem i znacznikiem, masa ciała −1 w T2–T3), eksportu; przegląd klienta (sekcja 29: 5 kg → 4 kg na liście, Knee raises 10 → 9 na liście i w panelu). Bez reguł trzy kontrole czerwone.

**46. Poprawki w BAZIE: Swiss ball leg curl i Bird dog row — 04.10.2026.**

Trener: „Swiss ball leg curl pokazuje, żeby dobrać ciężar, a ono jest bez — a bird dog row na odwrót, tam powinien być ciężar”.

* **Swiss ball leg curl** (EX-0190): `kg` → `masa ciała`, skok 0. Bez pola ciężaru i bez serii maksymalnej; oceny zmieniają powtórzenia (±1).
* **Bird dog row** (EX-0035): `masa ciała` → `kg`, skok 2,5 kg jak pozostałe wiosłowania hantlą. Bez 1RM klient dobiera ciężar według RPE, a pierwsza seria liczy resztę.
* Liczba ćwiczeń bez serii maksymalnej bez zmian (27 — jedno weszło, jedno wyszło). Test silnika pilnuje obu; na starych danych czerwony.

**47. Rampa bez ciężaru docelowego — w procentach, a w panelu w kilogramach — 04.10.2026.**

Trener: „opis rozgrzewki — rampy w ćwiczeniu barbell bench press przed wpisanym jeszcze jakimkolwiek ciężarem był dziwny i niejasny”. Bez 1RM (klient dobiera ciężar) rampa miała sam krok „lekko × 8–10” i zdanie „Potem 2–3 serie z rosnącym ciężarem…”.

* Teraz pełny schemat w procentach: „lekko × 8–10 · 50% × 5 · 70% × 3 · 85% × 1” i „Procenty liczysz od ciężaru pierwszej serii roboczej (TOP SETU), który dobierasz.”
* W panelu (seria 1 albo TOP SET) dopisek „Wpisz go w pole niżej — pokażę rampę w kilogramach” — wpisany ciężar od razu przelicza kroki (60 kg → 30 · 42,5 · 50 kg) i zdanie „Dalej pierwsza seria robocza — 60 kg”.
* Serwer dokłada do rampy `schemat` (`SCHEMAT_RAMPY`) i `skok`; telefon liczy kroki tą samą regułą co silnik (`krokiZCelu`). Stary widok w pamięci telefonu bez schematu pokazuje rampę jak dotąd.
* Przegląd klienta (sekcja 29): schemat w procentach na liście, przeliczenie po wpisaniu 60 kg w panelu; bez podpięcia pola kontrola czerwona.
* 05.10.2026, trener: „do tych liczb 8–10, × 5 itd. dopiszmy powt.” — każdy krok kończy się bladym „powt.” („lekko × 8–10 powt.”, „50% × 5 powt.”, „30 kg × 5 powt.”), żeby było jasne, że to powtórzenia, a nie procenty czy kilogramy.

**48. Inne powtórzenia niż w planie — następna seria wraca do planu z dopasowanym ciężarem — 04.10.2026.**

Trener (zrzut: Split squat 3 × 8 na stronę, seria 1: 12 kg × 10, propozycje 12 × 10): „jeżeli ktoś zrobi 10 powtórzeń w pierwszej serii, to nie powinno być tak, że aplikacja i tak dopasowuje mu ten ciężar do 8 powtórzeń, żeby spełniało to założenia planu?”.

* Następna seria (panel i propozycje na liście) dostaje powtórzenia z planu i ciężar o tym samym wysiłku: `kg × %1RM(plan, RPE) / %1RM(zrobione, RPE)` z tabeli RPE silnika, zaokrąglone do skoku. 12 × 10 @8 → 12,5 × 8 (to, co pokazuje plan); 15 × 12 → 17,5 × 8; mniej powtórzeń → lżej. Założenie: seria była na RPE z planu — jeśli nie, od tego jest ocena, która liczy się od dopasowanego ciężaru.
* Serwer dokłada do widoku `tabelaRPE`; telefon: `naPowtorzeniaPlanu` w `podpowiedzSerii`, w propozycjach listy i w zapowiedzi „Następna seria”. Zdanie w panelu („Na 8 powtórzeń z planu: …”), opis propozycji na liście. Bez zmian: masa ciała (tam liczą się powtórzenia), maksy, seria z już wpisanymi liczbami.
* Przegląd klienta (sekcja 29): Split squat z 1RM, seria 1 z 12 powtórzeniami przy planie 8 → lista i panel 17,5 kg × 8 ze zdaniem skąd; bez dopasowania dwie kontrole czerwone.

**49. Analiza ruchu — MediaPipe Pose Landmarker, prototyp dla przysiadu — 07.10.2026.**

Trener: „moduł analizy ruchu: nagrać kamerą albo wgrać wideo, MediaPipe klatka po klatce z landmarkami i połączeniami, pełny zestaw punktów zapisany na przyszłość, kąty i trajektorie, zatrzymanie na dowolnej klatce, sugerowana pozycja punktu — na razie bez AI”.

* Strona `/ruch/` w konsoli (link „Analiza ruchu”), za tym samym logowaniem; bez logowania — ekran logowania, po nim powrót na analizę. Analiza w przeglądarce, film nie wychodzi z urządzenia.
* Czysta logika w modułach ES (`public/ruch/`: szkielet, geometria, przebieg, profile, sesja) — 31 testów w `testy/analiza-ruchu.test.ts`; ekran, MediaPipe, nakładka i wykres osobno.
* Każda klatka filmu dokładnie raz: odtwarzanie z pauzą na klatce zamiast przewijania (34 s zamiast 235 s na filmie 12 s), zgubione przy obciążeniu klatki uzupełniane; programowa karta graficzna → procesor.
* Zapis JSON: 33 punkty obrazu + 33 punkty 3D na klatkę, czas w ms, sugestie (`autor`: trener, później ai). CSV do arkusza. Wczytanie zapisu także bez filmu.
* Kąty kliniczne 2D/3D z pewnością i rozpoznaniem ujęcia (z boku / z przodu / skos) — kąt niewidoczny z danego ujęcia oznaczony „?” z powodem. Przysiad: powtórzenia, czasy, największe zgięcia, głębokość, kolana względem stóp.
* MediaPipe przypięte na 0.10.35: od 1.0 biblioteka wysyła do Google statystyki użycia (wymagałoby zgody klientów). Przegląd ruchu blokuje i zgłasza każde połączenie poza bibliotekę i model — z 1.0.1 robi się czerwony.
* `npm run przeglad-ruchu`: 50 kontroli na prawdziwych filmach (przód, bok, kamera); opis i dalsze kroki w `docs/06-analiza-ruchu.md`. Do decyzji trenera: zapis analiz w bazie przy kliencie.
* 09.10.2026, trener: „co to jest to .json? próbowałem nagranie ekranu i się nie da” — przycisk przyjmował tylko JSON, więc film był wyszarzony. Teraz „Otwórz zapisaną analizę” z wyjaśnieniem pod przyciskami (plik .json z „Pobierz analizę”), a oba przyciski przyjmują i film, i zapis — film idzie do analizy, zapis na ekran.

**50. Film w aplikacji — test biblioteki OPEX Fitness na Barbell Bench Press — 09.10.2026.**

Trener: „przetestuj integrację z biblioteką ćwiczeń OPEX Fitness na jednym ćwiczeniu — film na karcie ćwiczenia, bez opuszczania aplikacji, IFrame Player API z playsinline, baza niezależna od źródła wideo, w przyszłości własne MP4”.

* Film: „Barbell Bench Press - OPEX Exercise Library” (`ejI1Nlsul9k`, 9 s), kanał `@OPEXFitness` (`UCCgDGih2kSp0A6W_0cVYuaQ`, podlinkowany z opexfit.com); osadzanie dozwolone (oEmbed). Tylko metadane, bez pobierania filmu.
* Ćwiczenie było już w BAZIE (EX-0011, z tym samym filmem jako linkiem) — dostało pola opisu (`nazwa_en`, `nazwa_pl`, mięśnie, sprzęt, `rodzaj`), bez duplikatu i bez zmiany `nazwa`.
* Filmy osobno od BAZY: `docs/dane/filmy-cwiczen.json` → `silnik/src/dane/filmy.ts`, `wideo.ts` (`wideoCwiczenia`, `kartaCwiczenia`, `sprawdzFilmy`); typ `youtube` albo `plik` (własne MP4 bez zmian w BAZIE). Serwer: `karta` w widoku klienta, `wideo` w `/api/cwiczenia`.
* Aplikacja klienta: karta ćwiczenia (`karta-cwiczenia.js`) z odtwarzaczem YouTube (IFrame Player API, `playsinline=1`, youtube-nocookie, ramka z `strict-origin-when-cross-origin` przy `no-referrer` strony), opisem i podpisem źródła; z listy, z panelu serii (także TOP SET) i z serii maksymalnych. „Wstecz” zamyka kartę, wpisane liczby zostają. Moduł w pamięci offline (test pilnuje każdego importu `app.js`). SW `trening-v62`.
* Sprawdzone: testy silnika i konsoli, `npm run przeglad-filmu` (telefon i komputer, prawdziwy odtwarzacz: właściwy film zgłoszony przez API, start przyjęty, dane treningu zostają, własny plik gra/pauza/przewija). Samo odtwarzanie obrazu YouTube nie do sprawdzenia w tym środowisku — lista do sprawdzenia ręcznie w `docs/07-filmy-cwiczen.md`.

**51. Biblioteki ćwiczeń z filmami — Theory of Motion i Catalyst Athletics — 09.10.2026.**

Trener: „przygotuj bazę ćwiczeń na bazie kanału Theory of Motion Exercise Library razem z ich filmami … coeff, part i kategoria … całą ich bibliotekę … Catalyst z filmami poradnikowymi — to samo ćwiczenie może mieć dwa nagrania … jeżeli nie będziesz pewien, zostaw do weryfikacji”.

* Cały kanał Theory of Motion (3469 filmów) i playlista Catalyst „Olympic Weightlifting Exercise Library” (618), każdy film sprawdzony oEmbedem (osadzanie dozwolone). Tylko metadane, bez pobierania filmów.
* `docs/dane/biblioteka-cwiczen.json`: 3420 ćwiczeń (ToM 2928, Catalyst 492) z kategorią, part, coeff, progresją, skokiem, jednostronnością, rodzajem i sprzętem; 2221 pewnych, 1199 „DO WERYFIKACJI” z kodem powodu (KOMPLEKS 463, MOBILNOSC 320, KATEGORIA 197, JEDNOSTRONNE 145, COEFF 106, KONDYCJA 79, PROGRESJA 24, NAZWA 14). Zasady: `docs/dane/zasady-klasyfikacji.md`. Kettlebell — skok 4 kg (do potwierdzenia).
* To samo ćwiczenie = jeden wpis: 76 ćwiczeń BAZY trenera dostało filmy (160), pary ToM–Catalyst łączone (pokaz + poradnik). `filmy-cwiczen.json`: 3916 filmów z rolą `demonstracja` / `poradnik`; `sprawdzFilmy` pilnuje duplikatów i ról zamiast „jednego filmu”.
* Generator nie losuje ćwiczeń z bibliotek (`katalog.bazaTrenera`). Konsola: wyszukiwarka po całej bazie (PL/EN, filtry, podgląd karty), dopisek „(biblioteka)”; eksport dopisuje brakujące ćwiczenia do zakładki BAZA szablonu z rozszerzeniem zakresów i formuł LISTY. `/api/cwiczenia` gzipem, karta z `/api/karta-cwiczenia`.
* Klient: karta z przyciskami *Pokaz* / *Poradnik* (jeden rząd, przewijany), CSS karty wspólny z konsolą. SW `trening-v64`.
* Weryfikacja: `silnik/narzedzia/weryfikacja-bibliotek.py arkusz` → arkusz z grupami, linkami do filmów i listami decyzji (OK, USUŃ = ukryte, poprawki, przypięcie poradnika, odpięcie filmu) → `zastosuj`. Kolejny import nie nadpisuje decyzji trenera. Narzędzia importu: `silnik/narzedzia/import-bibliotek/`.
* Sprawdzone: testy silnika i konsoli, `przeglad-ekranow` (13b: wyszukiwarka, podgląd, slot, eksport i import), `przeglad-filmu` (6 nagrań przy wyciskaniu, poradnik, cała karta na ekranie), `przeglad-klienta`. Ręcznie: odtwarzanie pokazu i poradnika na iPhonie/iPadzie i komputerze. Opis: `docs/08-biblioteki-cwiczen.md`.

**52. Filmy wybranych ćwiczeń jednym dotknięciem w planie — 10.10.2026.**

Trener (zrzut z iPada, edycja planu): „na etapie wyboru ćwiczenia chciałbym, żeby była szybsza możliwość zobaczenia, jakie filmy są załączone do wybranych przeze mnie ćwiczeń”.

* Obok 🔎 w każdym wierszu **▶** z liczbą nagrań („▶ 6” przy wyciskaniu, „▶ 2” przy Goblet Squat) — otwiera kartę tego ćwiczenia z przyciskami *Pokaz* / *Poradnik*, bez wyszukiwarki; „Zamknij podgląd” wraca do planu bez zmian. Bez filmu przycisk wyszarzony, w pustym wierszu niewidoczny.
* Ćwiczenia BAZY bez wpisu w filmach, ale z linkiem YouTube w arkuszu (72), też grają w karcie — `kartaPodgladu` / `idZLinkuYoutube` w `wideo.ts`, pole `filmZArkusza` w `/api/cwiczenia`. U klienta bez zmian (tam tylko filmy sprawdzone oEmbedem).
* Układ: lista + 🔎 + ▶ w jednym rzędzie (lista bez naturalnej szerokości, żeby długa opcja nie rozpychała tabeli); na telefonie przyciski linijkę pod listą. Sprawdzone: przegląd ekranów (stan ▶ w każdym wierszu, karta z wiersza, telefon i iPad bez wystawania poza ekran), testy silnika i konsoli.

**53. Cofanie zmian w planie — ↶ Cofnij i ⌘Z — 10.10.2026.**

Trener (zrzut z iPada, właśnie dodane „Overhead Split Squat”): „chciałbym mieć możliwość cofać dodane ćwiczenie — np. klawiszem cofania od razu”.

* **↶ Cofnij** w prawym dolnym rogu ekranu planu (widoczny także przy przewiniętym planie), z opisem kroku: „B2 · Overhead Split Squat”. **⌘Z / Ctrl+Z** robi to samo, **⇧⌘Z / Ctrl+Y** i **↷ Ponów** przywracają. Do 50 kroków w obrębie otwartego planu; ponowne otwarcie planu zaczyna od nowa.
* Krok = stan planu sprzed zmiany (plan, data startu, status). Seria szybkich zmian (pisanie w polu) to jeden krok. W polu liczby/tekstu ⌘Z cofa samo pole (przeglądarka), na liście wyboru i poza polami — plan.
* Cofa się też to, co robi serwer, bo zmienia tylko plan: wypełnienie i rozniesienie tygodni, progresja bojów, szablon, losowanie ćwiczeń, wstawienie z asystenta, przyjęcie 1RM, status. ▲▼ przenosi razem ze slotem wykonania klienta (poza planem), więc cofa się przestawieniem w drugą stronę.
* Cofnięcie nigdy nie zabiera wpisów klienta: oceny, jego ciężary i TOP SETY zostają z bieżącego planu; gdy klient wpisał coś w międzyczasie, zapis i tak przechodzi przez scalanie (409 → przejęcie wpisów klienta).
* Przegląd ekranów (13c): dodanie → ⌘Z → pusto, ⇧⌘Z → wraca, przycisk „Cofnij”, ▼ i cofnięcie, liczba serii, plan w bazie identyczny jak przed, ocena klienta wpisana w międzyczasie zostaje.

**54. Backspace usuwa ćwiczenie albo kategorię; fokus przez przerysowanie tabeli — 10.10.2026.**

Trener: „cofnij działa, ale potrzebuję usuwania danego ćwiczenia klawiszem backspace — możliwość usunięcia nazwy ćwiczenia albo nazwy kategorii”.

* **Backspace / Delete** na liście ćwiczenia czyści wiersz (jak „— wybierz —”), na liście kategorii — wraca do „— pełna baza —”. Każde to krok do cofnięcia (⌘Z), z opisem „C1 · usunięte ćwiczenie” / „C1 · bez kategorii”. Przy ćwiczeniu, które klient już robił, konsola jak dotąd pyta, od którego tygodnia je zdjąć. Podpowiedź w legendzie nad tabelą.
* Po zapisie tabela rysuje się od nowa i fokus ginął — po Backspace nie dało się od razu wybrać innego ćwiczenia z klawiatury, a Tab między polami gubił się w połowie. Teraz fokus wraca na to samo pole w tym samym wierszu (wiersz po `positionId`, komórka, pole), z kursorem w tym samym miejscu.
* Przegląd ekranów (13c): Backspace na ćwiczeniu (zapisane, fokus zostaje), ⌘Z przywraca, Backspace na kategorii, cofanie po kolei do stanu wyjścia, Tab po zapisie.

**55. Numer pozycji (Lp.) do zmiany w wierszu — A1 i A2 przed B1 — 10.10.2026.**

Trener: „co mogę zrobić, żeby w dniu 1 było ćwiczenie A1 i A2 i dopiero później B1?”.

* Numeracja dnia była stała jak w pustym arkuszu (A1 · B1 B2 · C1 C2 · D1 D2 · E1 E2), choć szablony z Base44 miały już układy z A2. Teraz numer w kolumnie Lp. to lista (kropkowane podkreślenie): A1–H4 albo „—”. W arkuszu wystarczało wpisać inny numer — tu tak samo. Zmiana to krok do cofnięcia („B1 → A2”).
* Numer niesie znaczenie, jak w arkuszu: wspólna litera = superseria (u klienta jedna grupa), litera A = miejsce boju głównego (coeff 1,0 liczy się jak bój, „G” przestawia), C2 i D2 o stopień wyżej w szablonie akcesoriów. Eksport wpisuje numer do arkusza, import go czyta.
* Kontrola planu: ostrzeżenie „pierwsze miejsce dnia bez boju” tylko dla A1 (akcesorium w A2 przy boju to normalna superseria); nowe ostrzeżenie o tym samym numerze dwa razy w dniu. Serwer przyjmuje numer jako krótki tekst.
* Testy silnika (A2 z bojem i z akcesorium, powtórzony numer), kształtu planu, przegląd ekranów (B1 → A2 zapisane, u klienta grupa A, „Cofnij”).

**56. Wersja robocza planu — zmiany czekają na zatwierdzenie — 10.10.2026.**

Trener: „możemy dodać funkcję taką, że jak wprowadzam zmiany, to nie wpływa to na aktualne plany klientów, chyba że to zatwierdzę?”.

* Plan, który klient już ma (wysłany albo zakończony): pierwsza zmiana trenera odkłada kopię tego, co klient widzi. Telefon czyta odtąd tę kopię; konsola pracuje jak dotąd na planie trenera — tabela, ▲▼, tygodnie, szablon, losowanie, asystent, 1RM, eksport i cofanie bez zmian. Szkic (klient go nie widzi) zapisuje się od razu, jak dotąd; powrót do szkicu kończy czekanie.
* Nad planem pasek „Zmiany czekają na zatwierdzenie” — od kiedy, lista zmian (dodane / usunięte / podmienione ćwiczenie, parametry T1–T6, numer, przestawienie, ustawienia planu) i dwa przyciski: **✓ Zatwierdź — pokaż klientowi** albo **Odrzuć zmiany** (plan wraca do wersji klienta; ⌘Z przywraca odrzucone). Cofnięcie wszystkich zmian do wersji klienta chowa pasek samo. W kartotece przy cyklu znacznik „zmiany czekają”.
* Wpisy klienta w czasie czekania (oceny, jego ciężary, TOP SETY, serie maksymalne, wykonania) idą do obu wersji — trener widzi je przy pracy, a zatwierdzenie ani odrzucenie ich nie zabiera. ▲▼ przy czekających zmianach: mapa pozycji, żeby wykonania stały u klienta i u trenera przy właściwych ćwiczeniach.
* Od razu, bez zatwierdzania: data startu, status i moduły oddech/bieg.
* Baza: wersja 7 (`plan_klienta_json`, `pozycje_klienta_json`, `zmiany_od`; kopia przed migracją jak zawsze). Logika: `konsola/wersja-robocza.ts`; zapis w `magazyn.zapisz` (widok trenera / widok klienta); trasy `/zatwierdz`, `/odrzuc`.
* Testy: `testy/wersja-robocza.test.ts` (logika i cała droga przez serwer, 17), migracja, testy API zaktualizowane o zatwierdzanie; przeglądy ekranów (pasek, Zatwierdź, Odrzuć, ⌘Z) i klienta.

**57. „↺ Resetuj plan” i „Wybierz szablon” — 10.10.2026.**

Trener: „z poziomu konsoli chcę mieć przycisk, który resetuje plan, żeby ktoś mógł zacząć go od początku — z pytaniem o potwierdzenie, żeby nie zrobić tego przypadkiem. W miejscu »Szablon z Base44« samo »Wybierz szablon«”.

* **↺ Resetuj plan** w nagłówku planu. Okno mówi, co zniknie — wpisy klienta z tego cyklu: ukończone treningi, zapisane wykonania (ciężary, serie), oceny, ciężary i TOP SETY wybrane przez klienta, 1RM wyliczone z jego treningu — i co zostaje: cały plan trenera (ćwiczenia, serie, powtórzenia, RPE, ciężary wpisane na sztywno), serie maksymalne, waga klienta. Pole „Ustaw start na dziś” (zaznaczone, gdy start jest w przeszłości). „Tego nie da się cofnąć”; fokus na „Anuluj”, więc Enter nic nie resetuje; jedyne wyjścia: „Resetuj plan — od początku” albo „Anuluj”.
* Przy czekających zmianach (wersja robocza) reset czyści wpisy klienta w obu wersjach, a zmiany trenera dalej czekają. Historia cofania startuje od nowa — ⌘Z nie przywróciłby wykonań, które leżą poza planem.
* Serwer: `POST /api/plany/:id/reset` (`magazyn.resetujPostep`, `bezWpisowKlienta` w `wersja-robocza.ts`), data startu sprawdzana jak przy zapisie.
* „Szablon z Base44” → **„Wybierz szablon”**.
* Testy: reset przez serwer (wpisy klienta i 1RM z treningu znikają w obu wersjach, plan trenera i czekająca zmiana zostają, data startu, zła data — odmowa), przegląd ekranów (okno, „Anuluj” nic nie rusza, reset, start od dziś).

**58. Masa ciała: powtórzenia rosną przez cały cykl, bez restartu w T4 — 10.10.2026.**

Trener: „ćwiczenie glute crusher na tygodnie 1–3 ma progresję 10–12 powtórzeń, bo jest z masą ciała, ale na tygodnie 4–6 znowu ma 10–12, co jest bez sensu, bo ktoś powtarza to samo. W tego typu ćwiczeniu powinno być od T1 do T6 10–15 powtórzeń, i w innych ćwiczeniach typu glute crusher tak samo”.

* Automat powtórzeń akcesoriów (baza z coeff + przesunięcie tygodnia) restartował w T4 — przy ciężarze słusznie, bo blok II podnosi RPE. Przy progresji „masa ciała” nie ma czego dociążyć, więc przesunięcie idzie teraz przez cały cykl (`offsetCyklu`): objętość coeff 0,5 → 10, 11, 12, 13, 14, 15; coeff 0,75 (Pull up, Dips) → 8 … 13; intensywność o 2 niżej; hipertrofia 12 … 15 (tabela kończy się na 15). Deload wraca do powtórzeń z T1 (trener: „deload może wracać liczbą powtórzeń do T1” — RPE o 1 niżej nic nie ujmuje, gdy nie ma ciężaru); z ciężarem deload dalej jak T6 z RPE o 1 niżej. Korekta z ocen klienta (±1 powtórzenie za 5%) działa jak dotąd, w granicach 1–15.
* Dotyczy wszystkich ćwiczeń z progresją „masa ciała” — 17 w BAZIE trenera (Glute crusher, Push up, Pull up, Dips, Knee raises, Reverse Nordic, Swiss ball leg curl…) i tych z bibliotek. Powtórzenia wpisane ręcznie przez trenera — bez zmian. Akcesoria z ciężarem, „czas”, „dystans” i „ręczne ustawienie” — jak dotąd.
* Zmiana w automacie, więc działa od razu we wszystkich planach (także wysłanych — to nie zmiana trenera w planie, nie czeka na zatwierdzenie). Eksport wpisuje te powtórzenia do arkusza wprost — formuła arkusza zaczęłaby blok od nowa.
* Testy: automat (trzy części planu, obcięcie), plan z Glute crusherem obok akcesorium z ciężarem (restart zostaje), eksport.

**59. Przy „dobierz ciężar” bez „za lekko / za ciężko” — 10.10.2026.**

Trener: „w trakcie treningu, jeżeli ktoś ma na panelu »dobierz ciężar«, bo jeszcze nie robił tego ćwiczenia, nie powinny być widoczne opcje »za lekko« / »za ciężko«, nie uważasz?”. Zgoda: nie ma ciężaru z planu, do którego ocena by się odnosiła, a poszłaby do trenera i do kolejnych tygodni jako korekta ciężaru, który klient sam wybrał — choć instrukcja doboru i tak mówi „wyszło za lekko? dołóż w następnej serii i wpisz ją”.

* Panel serii: gdy stoi „dobierz” (brak 1RM albo ręczne ustawienie bez wpisu trenera), zamiast oceny jedno zdanie: „Za lekko albo za ciężko? Nic nie klikaj — zmień ciężar w następnej serii i wpisz go. Ocena pojawi się, gdy ciężar będzie już ustalony.” Gdy ciężar jest już policzony z pierwszej serii, ocena wraca. TOP SET bez 1RM — tak samo. Masa ciała (ocena zmienia powtórzenia) i lista ćwiczeń — bez zmian. SW `trening-v66`.
* Przegląd klienta: przy dobieraniu brak oceny i jest zdanie; po pierwszej serii ocena wraca.

**60. Reset planu czyści też postęp treningu w telefonie — 10.10.2026.**

Trener: „po zresetowaniu planu usunęły mi się zapisane ciężary, ale serie zostały zapisane — byłem nadal w serii 2 z 6 i musiałem znowu dobrać ciężar, czyli nie zresetował się plan całkowicie”.

* Przyczyna: postęp prowadzonego treningu (zrobione serie, bieżąca seria, oceny serii, korekty) żyje w pamięci telefonu, kluczowany planem, tygodniem i dniem. Reset czyścił bazę, a telefon wznawiał trening tam, gdzie stał — z ciężarem do dobrania, bo 1RM z treningu zniknęło.
* Teraz reset zapisuje znacznik (`reset_od`, baza w wersji 8), widok klienta go niesie, a telefon porzuca postęp sprzed resetu — trening zaczyna się od pierwszej serii. Baner „Skąd wziąć ciężary” wraca rozwinięty, jak przy nowym planie.
* Zadania z kolejki offline niosą znacznik, który telefon widział; zapis sprzed resetu serwer odrzuca (409 z wyjaśnieniem), zamiast przywrócić to, co trener wyczyścił. Zadania bez znacznika (starsza wersja aplikacji) przechodzą jak dotąd. SW `trening-v67`.
* Przegląd klienta (sekcja 30): dwie serie w prowadzeniu, reset, ponowne wejście — „Seria 1 z 9 · zrobione 0” zamiast „zrobione 2”; zapis ze starym znacznikiem — 409, z bieżącym — przechodzi. Testy: znacznik w widoku, odmowa, zgodność wstecz, migracja.

**61. Bez zdania „Za lekko albo za ciężko?” przy dobieraniu ciężaru — 13.10.2026.**

Trener (zrzut panelu ze strzałką): „ten opis (za ciężko / za lekko…) nie ma sensu na tym panelu, bo i tak nie mamy tutaj tych przycisków. Musimy to jakoś zmienić”.

* Zdanie z punktu 59 usunięte z panelu serii i z TOP SETU bez 1RM — w miejscu oceny nie ma nic. Co zrobić przy złym ciężarze, mówi już instrukcja doboru nad polami („Wpisz, co podniosłeś — z tej serii policzę Twoje ciężary na cały plan”) i opis RPE („Wyszło za lekko? Dołóż w następnej serii…”). SW `trening-v68`.
* Przegląd klienta: przy dobieraniu nie ma oceny ani zdania o „za lekko / za ciężko” poza opisem RPE; po pierwszej serii ocena wraca.

**62. Dragonflag ekscentryczny na masie ciała; film z arkusza gra w aplikacji — 16.10.2026.**

Trener: „ćwiczenie s/l dragonflag eccentric ma dopisane »dobierz ciężar«, mimo że ciężar nie jest tam wykorzystywany. Poza tym przycisk film przenosi do YouTube zamiast otwierać film w aplikacji”.

* **S/l dragonflag eccentric** (EX-0174) i **B/l dragonflag eccentric** (EX-0006, ten sam ruch obunóż): `kg` → `masa ciała`, skok 0. Bez „dobierz ciężar” i bez serii maksymalnej; oceny zmieniają powtórzenia, powtórzenia rosną przez cały cykl (punkt 58). Ćwiczeń BAZY bez serii maksymalnej: 29 (było 27).
* **Film w aplikacji**: ćwiczenia BAZY bez wpisu w filmach miały u klienta zwykły link do YouTube (w aplikacji grały tylko filmy sprawdzone oEmbedem). Sprawdzone 16.10.2026: 71 z 72 takich linków da się osadzić; jeden — **Barbell row dead stop pins** (EX-0017, `youtu.be/qelbH7YGpms`) — jest na YouTube niedostępny, do podmiany w arkuszu. Teraz link YouTube z arkusza gra w karcie w aplikacji (podpis „wybrany przez trenera”); film, którego nie da się odtworzyć, karta opisuje w ramce z linkiem do YouTube. Film rozgrzewki dnia — tak samo. Link spoza YouTube zostaje linkiem. SW `trening-v69`.
* Testy: progresja obu dragonflagów, liczba ćwiczeń bez serii maksymalnej, karta klienta z linku (każde ćwiczenie BAZY z linkiem YouTube ma kartę), karta rozgrzewki, widok klienta. Przegląd filmu: przycisk karty przy ćwiczeniu z linkiem z arkusza, film `t5Ft8OMG_D8` w karcie, podpis bez „arkusza”; przegląd klienta: przycisk filmu w rozgrzewce.

**63. „Jak trenować” na ekranie dnia; co robi wpisany ciężar — 16.10.2026.**

Trener: „poinformować użytkownika o tym, że wpisanie przez niego w panelu ciężaru powoduje dostosowanie ciężaru w reszcie planu, a alternatywą jest któryś z przycisków za lekkie / za ciężkie … ewentualnie informacja, że można robić trening, patrząc po prostu na listę ćwiczeń, i oznaczać zrobione ćwiczenia, ewentualnie przejść do prowadzenia — żeby jasno zaznaczyć, że nie jest konieczne wchodzenie w panele”.

Tekst zgodny z tym, jak aplikacja liczy: **kolejne tygodnie zmienia ocena** (przy masie ciała — powtórzenia). Wpisany ciężar, gdy ciężar jest z planu, idzie do historii i do trenera (propozycja 1RM — decyduje trener), a w prowadzeniu do następnej serii; na resztę planu przechodzi tylko przy „dobierz” (kalibracja z pierwszej serii, ciężar klienta przy ręcznym ustawieniu).

* **Ekran dnia — „Jak trenować”** (zwijany baner nad „▶ Prowadź mnie seria po serii”): z listy (odhaczanie „OK”, ciężaru nie trzeba wpisywać, „Zakończ trening”), z prowadzeniem (nieobowiązkowe, powrót do listy w każdej chwili), co zmienia ciężar na kolejne tygodnie; w dniu z „dobierz” — wyjątek. Rozwinięty, dopóki klient raz go nie zwinie (pamięć telefonu). W dniu maksów go nie ma.
* **Panel**: przy pierwszej serii ćwiczenia z ciężarem z planu — „Podniosłeś inny ciężar? Wpisz go — następną serię policzę od niego. Kolejne tygodnie zmienia ocena niżej.” Podpowiedź oceny przed ostatnią serią: „dopasuję następną serię i ciężar (powtórzenia) w kolejnych tygodniach”. Przy „dobierz” bez zmian — tam mówi instrukcja doboru. SW `trening-v70`.
* Przegląd klienta: treść, miejsce przed prowadzeniem, zwinięcie zostaje, wyjątek „dobierz” w dniu z doborem, brak w dniu maksów; zdanie o wpisanym ciężarze tylko przy pierwszej serii i nie przy „dobierz”.

**64. Dziewięć kolejnych ćwiczeń BAZY na masie ciała — 16.10.2026.**

Trener (o liście ćwiczeń z `kg`, przy których i tak nie ma obciążenia): „wszystkie ćwiczenia, które wymieniłeś, powinny być z masą ciała”.

* `kg` → `masa ciała`, skok 0: **Toes to bar** (EX-0191), **GHD flexion** (EX-0090), **Incline sit-ups** (EX-0113), **Supine pigeon abs** (EX-0189), **Back extension** (EX-0007), **Box jump** (EX-0036), **Horizontal jump** (EX-0104), **Seated broad jump** (EX-0176), **Extensive plyo jumps s/l** (EX-0085). Bez „dobierz ciężar” i bez serii maksymalnej; oceny zmieniają powtórzenia, powtórzenia rosną przez cały cykl (punkt 58).
* Skoki dostają ten sam automat powtórzeń co reszta masy ciała (np. coeff 0,5 w części siłowej: T1 8 → T6 13). Gdy przy skokach ma być mniej powtórzeń, trener wpisuje je ręcznie w slocie.
* Ćwiczeń BAZY bez serii maksymalnej: 38 (było 29). Test silnika pilnuje wszystkich dziewięciu.

**65. Dwubój olimpijski — rwanie i zarzut w % 1RM — 16.10.2026.**

Trener poprosił o sposób rozpisywania periodyzacji dla clean / snatch z blokiem objętościowym i intensyfikującym. Po propozycji: „to, co zaproponowałeś, mi się podoba i może tak być … skok 1 kg, wdrażaj całość”.

* **Dlaczego procenty:** tabela RPE zaczyna się od RPE 6 (76,5 % przy trójkach, 79,5 % przy dwójkach) — techniczna objętość na 70–75 % się w niej nie mieści; w dwuboju o ciężarze decyduje technika i szybkość, nie zapas powtórzeń.
* **Tabela** (`PROGRESJA_DWUBOJU`): cz.1 objętość 6×3 @70 · 6×3 @72 · 5×3 @75 · 6×2 @75 · 6×2 @78 · 5×2 @80 %; cz.2 intensyfikacja 6×2 @80 · 6×2 @82 · 5×2 @85 · 8×1 @85 · 7×1 @88 · 5×1 @90 %. Deload 4×2 @70 %. TOP SET opcjonalny, tylko cz.2 od T4: 88 · 91 · 93 %. Hipertrofia — tabela objętościowa, „S” — siłowa tego etapu. Ciężar = 1RM tego ćwiczenia × % × korekta z ocen, skok 1 kg (przy Clean 1RM 100: 70 · 72 · 75 · 75 · 78 · 80 kg).
* **Ćwiczenia** (`DWUBOJ`, 33): Clean i Clean pins z BAZY; z bibliotek rwanie i zarzut ze sztangą — pełne, power, z zawieszenia (hang, high/mid/low), z bloków, zarzut z podrzutem. Bez ciągów, martwych ciągów, ćwiczeń technicznych (muscle, tall, no jump, z pozycji mocy, segmentowe), kompleksów, hantli i kettlebelli. Na każdej pozycji; „G” robi zwykły bój.
* **1RM:** od trenera, z serii maksymalnej klienta (przy dwuboju: najcięższe czyste powtórzenie, nie seria do odmowy) albo z tygodnia maksów (domyślnie bierze też dwubój). Bez 1RM klient robi w pierwszym treningu test pojedynczego — zapis jako seria maksymalna × 1 — zamiast doboru według RPE. Serie robocze dwuboju nie kalibrują 1RM i nie idą do propozycji 1RM (seria na 70 % nic nie mówi o maksimum).
* **Konsola:** znacznik „D”, w kolumnie RPE procent (pole `procent` tygodnia, 20–120), TOP SET w % (`procentTygodni`), „wpisz progresję” i zmiana części planu przepisują dwubój. **Telefon:** „70 % 1RM” zamiast RPE, „test 1RM” i blok testu, ocena z dopiskiem o technice i szybkości, punkt w „Jak trenować”. **Eksport:** powtórzenia i ciężary wprost; TOP SET dwuboju idzie do arkusza z RPE najbliższym procentowi (arkusz nie zna procentów). SW `trening-v71`.
* Testy: silnik (`dwuboj.test.ts` — lista, obie tabele, Snatch od własnego 1RM, procent trenera, ocena, brak 1RM, „G”, hipertrofia i „S”, deload, TOP SET, tydzień maksów, „wpisz progresję”), serwer (widok klienta, brak kalibracji, test 1RM liczy plan, bez propozycji, kształt procentu, lista ćwiczeń), eksport. Przeglądy: konsola (znacznik, procent, wpis, „G” w obie strony), telefon (sekcja 31: lista, „Jak trenować”, panel z testem, 70 kg po teście, bez rampy po teście, ocena z dopiskiem, seria maksymalna 100 × 1, ekran serii maksymalnych, szerokość telefonu).

**66. Dwubój: „sprawdź swój maks” zamiast „test 1RM” — 16.10.2026.**

Trener: „nie podoba mi się ten opis »najpierw test 1RM« przy ćwiczeniu Clean — mało naturalny jest”.

* Językiem sali: w kolumnie ciężaru „sprawdź maks”, blok „Najpierw sprawdź swój maks” („rozgrzej się i dokładaj w kolejnych podejściach, aż dojdziesz do najcięższego powtórzenia, które zrobisz czysto i szybko… następnie robisz już serie z planu” — końcówka wg trenera), przycisk „Zapisz maks”, w „Jak trenować” punkt „Rwanie i zarzut bez maksa”, na ekranie serii maksymalnych „Twój maks to najcięższe powtórzenie zrobione czysto i szybko…”. Działanie bez zmian. SW `trening-v72`.

**67. Ćwiczenia z własną progresją — na każdej pozycji — 16.10.2026.**

Trener: „rozpisuję teraz plan i mam ćwiczenie barbell bench press jako B1 i liczy mi się jako akcesorium — zrób tak, żeby ćwiczenia, które mają swoją własną progresję, zawsze miały ją docelowo w planie niezależnie od miejsca w rozpisce”.

* **Reguła boju** (`jestBojemGlownym`): złożone z ciężarem (coeff 1,0, progresja `kg` albo `dodatkowy ciężar`) — bój na każdej pozycji. Złożone bez kilogramów (Dips na masie ciała, Bulgarian squat assisted) — jak dotąd tylko w A; poza A ich własny automat. Pauzowane i dwubój — już wcześniej na każdej pozycji. „G” dalej przestawia rolę w obie strony (wyłączone = akcesorium z decyzji trenera). Konsola liczy tę samą regułę (`bojGlownyZReguly`).
* Teraz bojem są więc wszędzie m.in.: Barbell bench press, back / low bar / front squat, Deadlift, Sumo, Trap bar, RDL, Hip thrust barbell, Push press, Pull up / Dips weighted, Walking lunges, Landmine core, Squat izo (15 sek) i 42 ćwiczenia z coeff 1,0 z bibliotek.
* **Migracja bazy v9:** przy takich ćwiczeniach poza A zdejmuje liczby akcesorium wpisane przyciskiem „wpisz progresję” (3 serie i dokładnie RPE akcesorium, bez powtórzeń) — inaczej bench na B1 wyszedłby „3 × 6 @ 8”. Ręczne zmiany trenera, oceny i ciężary klienta zostają; plan trenera i wersja klienta.
* **Import z arkusza:** arkusz liczy bój tylko w A, więc takie ćwiczenie poza A wchodzi z wyłączonym „G” — plan zostaje tym, czym był w arkuszu. **Eksport:** bój poza A idzie z ciężarem wprost (arkusz trzymałby go z bloku jak akcesorium).
* Testy: silnik (front squat na B1 — bój; „G” wyłączone — akcesorium; dipy na masie ciała poza A — swój automat), migracja v9 (liczby automatu znikają, ręczne i ocena zostają, „G” wyłączone nietknięte), eksport (bench na B1). Przegląd konsoli: przysiad przeniesiony na B1 z podświetlonym „G” i progresją boju, wyłączenie „G”.

**68. Bojem tylko przysiady, martwe ciągi i bench — 16.10.2026.**

Trener, po punkcie 67 (lista złożonych, które stały się bojem wszędzie): „zostaw jako boje tylko przysiady, martwe ciągi, bench — te mniej oczywiste mogą liczyć się jako akcesoria”.

* **Reguła:** bój = ćwiczenie z listy `BOJE` (przysiady, martwe ciągi, bench ze sztangą — 9 z BAZY, w tym dwa pauzowane, i 21 wariantów z bibliotek), **na każdej pozycji**. Pozycja przestała decydować. Pozostałe złożone z coeff 1,0 — Hip thrust barbell, RDL, Push press, Pull up / Dips weighted, Pull up eccentric weighted, Walking lunges, Landmine core, Squat izo, Dips, Bulgarian squat assisted, jerki i hip lifty z bibliotek — liczą się jak akcesoria, także na A1. „G” dalej przestawia rolę w obie strony; pauzowane i dwubój — własne progresje.
* **Lista zamiast obniżenia coeff w BAZIE:** coeff decyduje też o powtórzeniach akcesoriów i o stresie w analizie — trener chciał zmienić rolę, nie te liczby.
* **Migracja bazy v10:** przy złożonych, które przestały być bojem, zdejmuje liczby boju wpisane przyciskiem „wpisz progresję” (trójka serie / powtórzenia / RPE identyczna z szablonem boju dla części planu). Ręczne zmiany trenera, oceny i ciężary klienta zostają; „G” trenera też. v9 (punkt 67) działa już według listy.
* **Import z arkusza:** arkusz rozstrzyga pozycją, aplikacja ćwiczeniem — rozbieżność zapisuje się jako „G” (złożone z coeff 1,0 w A — bój jak w arkuszu; bój poza A — akcesorium). **Eksport:** gdy rola w aplikacji i pozycja w arkuszu się rozjeżdżają, ciężar idzie wprost; w pozycji A zawsze powtórzenia wprost.
* Testy: silnik (bench na B1, deadlift na C1 — bój; push press, hip thrust, RDL, Squat izo, lunges, pull up weighted na A1 — akcesorium; lista bojów kompletna i tylko przysiady / martwe / bench z coeff 1,0), migracja v10, eksport (push press na A1). Przeglądy konsoli i telefonu bez zmian zielone.

**69. Ćwiczenia naprzemienne liczone na stronę — 17.10.2026.**

Trener: „gorilla row robi się naprzemian, ale w bazie mamy je jako ćwiczenie jednostronne, przez co wychodzi tam mała liczba powtórzeń (np. 8), a chciałbym, żeby to było liczone tak, że 8 robi jedna ręka, czyli łącznie 16 — chyba trzeba poprawić to i tego typu ćwiczenia na dwustronne”.

* Było odwrotnie: Gorilla row stało jako **dwustronne**, więc „8” znaczyło 8 łącznie. To, czego trener chce („8 na rękę, łącznie 16”), w aplikacji to oznaczenie „jednostronne” — serie i powtórzenia **na stronę**, z dopiskiem „na stronę” u klienta. Tak już stały „alternating” z BAZY (Arnold press, Dumbbell bench / OH / incline press alternating).
* **BAZA** (`jednostronne.json`, potwierdzone): Gorilla row, Seesaw press, Seated seesaw press (nogi proste), Bear renegade row. Jednostronnych w BAZIE: 35 (było 31).
* **Biblioteki** (`jednostronne: "tak"`): 16 naprzemiennych z hantlami / kettlebellami — seesaw press i row (2DB, 2KB, half kneeling, staggered), renegade row (w tym z kolan i ISO).
* Liczenie serii bez zmian („jak w arkuszu” — 3 serie, nie 6). Liczba powtórzeń z automatu też bez zmian — zmienia się jej znaczenie: na stronę.
* Dalej tego samego dnia, po odpowiedziach trenera — też **na stronę**:
  * **Dead bug** — „tak jak gorilla row”: w BAZIE Dead bug straight legs i Deadbug OH, w bibliotekach 11 dynamicznych (bez izometrii na czas i bez opuszczania obu nóg naraz). Dead bug izo + OH (izometria) bez zmian.
  * **Bird dog row** — „klasyczne raz na jedną stronę, a raz na drugą”: BAZA i DB Bird Dog Row z biblioteki. W aplikacji jedno i drugie (naprzemiennie albo najpierw jedna strona) to te same powtórzenia na stronę.
  * **Kettlebell march** — „kettel po jednej stronie, np. 10 kroków (po 5 na nogę), po zmianie strony kettla znowu 10”: na stronę = na stronę kettla. Tak samo 1KB Suitcase March i 2KB Offset + Overhead Rack Marching z bibliotek. Marsze z dwoma kettlebellami bez zmiany strony zostają dwustronne; Suitcase carry (dystans) bez zmian.
  * **Naprzemienne z masą ciała z bibliotek** — „liczymy naprzemiennie tak jak gorilla row”: 18 (shoulder taps, push up + alternating shoulder tap, prone alternating superman, alternating lying leg raise, marsze leżąc i w moście, knee to elbow, psoas march, penguin marches, wall marching). Wersje na czas (ISO, plank marching) bez zmian. Psoas march stracił znacznik „DO WERYFIKACJI – JEDNOSTRONNE”, offset marching — kod JEDNOSTRONNE (zostaje NAZWA).
  * Jednostronnych w BAZIE: 39.

**70. Podpowiedź „Dodaj trening do ekranu głównego” od pierwszego wejścia, zwijana — 17.10.2026.**

Trener: „wchodząc teraz w link do planu nie ma informacji o tej możliwości dodania skrótu / ikony do ekranu startowego tak jak było wcześniej — dodaj z powrotem z możliwością chowania go”.

* Przyczyna: podpowiedź czekała na pierwszy domknięty trening i po „Nie teraz” znikała na zawsze — po „↺ Resetuj plan” albo u kogoś, kto raz ją odłożył, nie było jej wcale.
* Teraz zwijany baner (jak „Skąd wziąć ciężary”) od pierwszego wejścia w link, rozwinięty. „Schowaj” albo dotknięcie nagłówka zwija go do jednej linijki i tak zostaje (pamięć telefonu); dotknięcie linijki rozwija. Dawne „Nie teraz” liczy się jak zwinięcie. Nie ma go, gdy aplikacja jest otwarta z ikony; po dodaniu przyciskiem (Android) znika.
* Treść wg urządzenia: iPhone — udostępnianie „na dole”, iPad (także podający się za Maca) — „u góry”, potem „Do ekranu początkowego”; Android z przyciskiem „Dodaj do ekranu głównego” albo „W menu przeglądarki (⋮)…”. SW `trening-v74`.
* Przegląd klienta: widoczna od pierwszego wejścia, po treningu dalej, „Schowaj” zwija, zostaje zwinięta po ponownym otwarciu, dotknięcie rozwija.

**71. Opis maksa przy dwuboju — brzmienie trenera — 17.10.2026.**

Trener (zrzut karty Clean): „opis powinien być bardziej w stylu: stopniowo zwiększaj ciężar, aż dojdziesz do najcięższego powtórzenia, które jesteś w stanie zrobić dynamicznie i z zachowaniem dobrej techniki. Wpisz ten ciężar — na jego podstawie będą policzone ciężary w reszcie planu”.

* Blok „Najpierw sprawdź swój maks” — dokładnie to zdanie. Tym samym językiem ekran serii maksymalnych („…dynamicznie i z zachowaniem dobrej techniki. Wpisz ten ciężar — powtórzenia: 1.”) i punkt „Rwanie i zarzut bez maksa” w „Jak trenować”. SW `trening-v76`.

**72. „✕” przy podpowiedzi o ekranie głównym — 17.10.2026.**

Trener: „poza opcją chowania tej informacji o ekranie głównym dodajmy też x, którym się ją usuwa”.

* „✕” w nagłówku banera (na samym końcu, za strzałką zwijania) usuwa podpowiedź na dobre — pamięć telefonu, także po ponownym otwarciu. „Schowaj” i dotknięcie nagłówka dalej tylko zwijają. Tytuł skrócony do „Dodaj do ekranu głównego”, żeby z krzyżykiem mieścił się w jednej linii na wąskim telefonie (360 px). SW `trening-v77`.
* Przegląd klienta: „✕” usuwa od razu i podpowiedź nie wraca po ponownym otwarciu.

**73. „Twój postęp” schowany; poprawka zdania o maksie — 17.10.2026.**

Trener: „usuńmy na razie zakładkę »twój postęp« z treningu — dodamy ją kiedyś, jak będzie lepiej dopracowana”, oraz w „Jak trenować”: „powinno być »powtórzenia, które jesteś w stanie zrobić dynamicznie…«, a przed »i wpisz je« chyba nie powinno być przecinka”.

* **„Twój postęp”:** przycisk na liście tygodni schowany. Ekran, jego kod i dane zostają — wraca jednym przełącznikiem (`POSTEP_WIDOCZNY` w `klient/app.js`; w pamięci telefonu `postep-widoczny` = „1” pokazuje go — tak robi przegląd klienta, który dalej sprawdza ten ekran). Konsola trenera bez zmian.
* **Zdanie:** „Rwanie i zarzut bez maksa — najpierw stopniowo dojdź do najcięższego powtórzenia, które jesteś w stanie zrobić dynamicznie i z zachowaniem dobrej techniki. Wpisz je — na jego podstawie będą policzone ciężary w reszcie planu.” Dwa zdania zamiast przecinka przed „i wpisz je” (przecinek zamykał wtrącone zdanie podrzędne, ale tak czyta się prościej). SW `trening-v78`.

**74. Wpisany inny ciężar liczy resztę planu; czytelniejsze tygodnie i dni; guma — 17.10.2026.**

Trener: „po namyśle zróbmy jednak tak, że jeżeli ktoś wpisze inny ciężar — np. miał zrobić 40 kg × 8, a zrobił 45 kg × 9 — to niech ta seria będzie podstawą do wyliczenia obciążeń do całej reszty planu, a nie tylko do końca tego dnia treningowego”; „napisy dzień / tydzień zlewają się ze sobą”; „przy SL Glute Bridge ISO Band Hip Flexion jest wpisane »czas« przy kolumnie ciężar, a to jest ćwiczenie z gumą — musimy zrobić osobny wpis w tamto miejsce dla ćwiczeń z gumą”.

* **Inny ciężar w środku cyklu** (`konsola/kalibracja.ts`). Najcięższa seria z treningu, przeliczona na powtórzenia z planu (przy RPE z planu), do ciężaru z planu — w tej proporcji zmienia się 1RM. Przykład trenera: 40 × 8 → 45 × 9 to ok. +17 %. Zmiana działa **od tygodnia tej serii do końca planu**; przerobione tygodnie zostają przy ciężarach, które klient wtedy dostał (`wczesniej` przy wpisie serii maksymalnej — silnik bierze 1RM tygodnia, `rozwiaz1RM(id, serie, tydzien)`). Akcesoria „trzymaj z bloku” idą w górę razem z bojem (ciężar z T1/T4 przeskalowany do 1RM tygodnia). Kolejna seria z tego samego treningu poprawia zmianę od tej samej podstawy (plan sprzed zmiany), powrót do ciężaru z planu przywraca plan.
* **Kiedy nie:** ciężar jak w planie (same powtórzenia — od tego jest ocena), różnica ponad 30 % (pomyłka w wpisie albo inne ćwiczenie — idzie do propozycji 1RM dla trenera), ciężar wpisany przez trenera na sztywno, ciężar ręczny niesiony z tygodnia, dwubój (procenty), deload i tydzień maksów, zaległy trening z tygodnia wcześniejszego niż ostatnia zmiana, sama ocena wysłana później.
* **Trener widzi** w serii maksymalnej: „z serii roboczej klienta: 92,5 kg × 5 przy RPE 7 · T3, dzień I (w planie było 85 kg) · od T3 do końca planu, wcześniej 1RM 113 kg”. Nadpisanie pól zamienia wpis w zwykłą serię maksymalną. Seria, która ustaliła 1RM, nie wraca już jako propozycja 1RM. „Resetuj plan” wraca do serii maksymalnej sprzed zmian (`pierwotne`). Nowa wersja planu bierze obecne 1RM, bez tygodni sprzed zmiany. Eksport: przy takim ćwiczeniu ciężary idą liczbami wprost (arkusz ma jedno 1RM na ćwiczenie).
* **Klient widzi:** „Jak trenować” — „Ciężar na kolejne tygodnie — zrobiłeś inny ciężar niż w planie? Wpisz go — od tej serii policzę resztę planu. Nie chcesz wpisywać? Wystarczy ocena…”; w panelu przy pierwszej serii — „Podniosłeś inny ciężar? Wpisz go — od tej serii policzę resztę planu. Nie chcesz wpisywać? Wystarczy ocena niżej.”; przy ćwiczeniu po zmianie — „✓ Reszta planu liczona od Twojej serii: 92,5 kg × 5”. Przy dwuboju bez zmian (liczy się ocena).
* **Tydzień i dzień:** w nagłówku treningu i prowadzenia tydzień stoi małą linijką nad dniem („TYDZIEŃ 3 Z 6”, kolorem akcentu), a pod nim duże „Dzień I” i postęp osobno. Lista: „**Tydzień 3** z 6” (numer mocno, „z 6” słabiej), deload i maksy jako znaczek, licznik „1 z 3 treningów”. Przycisk: „▶ Następny trening: Dzień I, tydzień 3”.
* **Guma** (`zGuma` w `silnik/src/typy.ts`): guma w sprzęcie albo „band” w nazwie, a progresja bez kilogramów (czas, ręczne ustawienie, asysta, masa ciała, dystans) — 136 ćwiczeń. W kolumnie ciężaru „guma”, pod spodem „na czas” / „asysta” / „na dystans”; bez pola na kilogramy u klienta i w konsoli, bez serii maksymalnej („Ćwiczenie z gumą — opór dobiera się gumą, nie kilogramami.”). Guma razem ze sztangą, hantlami, kettlem czy wyciągiem zostaje przy kilogramach. Guma na masie ciała („Spanish Squat”, „RNT Step-Up”) dalej zmienia po ocenie powtórzenia. SW `trening-v79`.
* Testy: silnik (`guma.test.ts`, `zmiana-1rm.test.ts`), konsola (`kalibracja.test.ts` — przykład trenera, mniej niż w planie, same powtórzenia, akcesorium z bloku, poprawka, druga zmiana, zaległy trening, 30 %, ciężar trenera, reset; API — guma, zmiana od T3, notka w telefonie, sama ocena; eksport). Przeglądy: nagłówek dnia z tygodniem nad nim, lista tygodni, nowe zdania.

**75. Ćwiczenia robione razem stoją razem — 17.10.2026.**

Trener: „na liście wyświetlającej dany dzień treningowy może zróbmy tak, że jak jest ćwiczenie np. B1 i B2, to są one blisko siebie, i później jakaś przerwa delikatna przed C1 — tak żeby wizualnie oddzielić ćwiczenia, które robi się wspólnie”.

* Lista dnia u klienta: karty jednej litery (B1, B2) stoją ciasno (odstęp ok. 6 px), między literami przerwa (ok. 22 px). Grupa to ta sama litera, po której prowadzenie układa superserie; TOP SET należy do grupy swojego ćwiczenia, ćwiczenie bez numeru stoi osobno. Inne ekrany bez zmian. SW `trening-v80`.
* Przegląd klienta: odstęp w grupie mniejszy niż między grupami.

**76. Dwa ćwiczenia dodane do BAZY — 17.10.2026.**

Trener: „dodaj mi do bazy ćwiczenie S/l clean i B/l dragonflag bent knees” (z linkiem do filmu „Dragon Flags (bent legs)”).

* **B/l dragonflag bent knees** (EX-3626): Core, part c, coeff 0,75, masa ciała, obustronne — jak B/l dragonflag eccentric. Film z linku gra w aplikacji.
* **S/l clean** (EX-3627): Lower pull, part d, coeff 0,5, kg, skok 1 kg, na jednej nodze — powtórzenia na stronę. Parametry jak Bulgarian clean plyo, skok jak Clean. Poza listą dwuboju — progresja zwykłego akcesorium. Bez filmu (kontrola planu zgłosi „bez nagrania”, dopóki trener nie poda linku).
* Numery za bibliotekami filmów (import bierze kolejny numer po wszystkich). BAZA trenera: 164 z arkusza + 4 dodane.

**77. Własne ćwiczenia w konsoli — 17.10.2026.**

Trener: „dodaj możliwość wpisywania własnej nazwy ćwiczenia podczas tworzenia planu — razem z coeff, part, kategorią itp.”

* **Konsola:** w liście ćwiczeń pozycji „＋ Własne ćwiczenie…”, w wyszukiwarce „Nie ma na liście? Dodaj własne ćwiczenie” (z wpisaną nazwą). Okienko: nazwa, kategoria (domyślnie z szkieletu pozycji), wzorzec ruchu (part), coeff, progresja, skok (tylko przy kg / dodatkowym ciężarze), jednostronne, film. Po zapisie ćwiczenie stoi w pozycji, na liście z dopiskiem „· własne”; ✎ obok poprawia pola we wszystkich planach. Brak pola i zajęta nazwa — komunikat w okienku od razu.
* **Zaplecze** (`konsola/cwiczenia-wlasne.ts`): tabela `cwiczenie_wlasne` (schemat v11), numery `WL-0001…`. Przy starcie serwera i po każdej zmianie ćwiczenia wchodzą do katalogu silnika (`katalog.ustawWlasne`) — plan, telefon, eksport (zakładka BAZA) i import arkusza widzą je jak każde inne. Serwer sprawdza pola jeszcze raz (nazwa wolna w całym katalogu, kategoria, part, coeff 1/0,75/0,5/0,25, progresja, skok 0–20 kg, link). `/api/cwiczenia-wlasne` — lista trenera, `POST` dodaje, `PUT /…/WL-…` poprawia. Generator ich nie losuje.
* Testy: `konsola/testy/cwiczenia-wlasne.test.ts` (dodanie, odmowy, skok bez kg, w planie z ciężarem i na telefonie z filmem, poprawka we wszystkich planach, restart serwera), eksport, migracja (v11). Przegląd ekranów: odmowa przy zajętej nazwie, zapis z pól okienka, „· własne” i ✎, poprawka coeff liczy się od razu, „Nie ma na liście?” z nazwą.

**78. Serwer bierze zmiany co minutę — 17.10.2026.**

Trener: „jest możliwe, żeby zmiany były od razu, a nie po tych 15 minutach?”

* `konsola/wdrozenie/aktualizuj-serwer.sh`: cron co minutę zamiast co kwadrans — poprawka jest na serwerze w 1–3 minuty (do minuty na zauważenie, reszta to kopia bazy i przebudowa). Stary wpis „*/15” skrypt przestawia sam przy pierwszym przebiegu po aktualizacji — bez logowania się na serwer; nowa instalacja (`instaluj.sh`) od razu co minutę.
* Blokada `flock` — przebudowa trwa dłużej niż minuta, drugi przebieg nie zacznie drugiej obok. Przebieg „bez zmian” nie zapycha logu (1440 linijek na dobę), tylko nadpisuje `aktualizacja-ostatnio.txt`.
* Kopie przed aktualizacją we własnej puli (`przed-aktualizacja`, 30 ostatnich) — przy kilku aktualizacjach dziennie nie wypychają codziennych (te zostają na miesiąc).
* Natychmiast co do sekundy dałby tylko webhook z GitHuba albo GitHub Actions z kluczem SSH — oba wymagają ustawień w GitHubie i na serwerze, a i tak zostaje przebudowa (ok. minuty). Co minutę daje prawie to samo bez żadnej konfiguracji.
* Sprawdzone na próbnym repozytorium z podstawionym cronem: przestawienie wpisu, jeden wpis do logu, wyjście przy zajętej blokadzie. Test puli kopii w `testy/kopie.test.ts`.

**79. Bez dopisku „(biblioteka)” — 17.10.2026.**

Trener: „usuń z niektórych nazw ćwiczeń »(biblioteka)«, jeżeli nie jest ona potrzebna”.

* Konsola: ćwiczenie z biblioteki filmów w wierszu planu stoi samą nazwą. Dopisek zostaje tylko jeden — „(spoza szkieletu)”, gdy kategoria ćwiczenia nie pasuje do kategorii pozycji (tak samo dla BAZY, bibliotek i własnych). Skąd jest ćwiczenie, dalej widać w wyszukiwarce 🔎 (źródło w opisie pod nazwą). Telefon klienta i arkusz nigdy go nie pokazywały.

**80. 🗑 — usunięcie ćwiczenia z pozycji — 17.10.2026.**

Trener (zrzut planu z „Landmine core” w D1): „chciałbym teraz możliwość usuwania wybranych ćwiczeń … przycisk x albo kosz, może być z pytaniem o potwierdzenie”.

* Konsola: 🗑 w każdym wierszu z ćwiczeniem (obok 🔎 i ▶; w pustym wierszu niewidoczny, kolumna się nie przesuwa). Pytanie: „Usunąć „Landmine core” z D1?”, przy ćwiczeniu, które klient już robił — dopisek, że jego wpisy zostaną w historii, a z planu zniknie we wszystkich tygodniach. Po „OK” znika ćwiczenie i ustawienia trenera pod nie (serie, powtórzenia, RPE, procent, ciężar na sztywno, podmiany, „G”, „S”, „R”); numer pozycji i kategoria szkieletu zostają. ⌘Z / „Cofnij” przywraca.
* Przegląd ekranów: pytanie z nazwą i „Anuluj” bez zmian, „OK” usuwa i zapisuje, „Cofnij” przywraca, w pustym wierszu kosza nie widać; cele dotykowe ≥ 24 px na telefonie i iPadzie.

**81. S/l clean z progresją jak Clean — 17.10.2026.**

Trener: „moje ćwiczenie s/l clean — zrób, żeby progresja w nim przebiegała podobnie jak w zwykłym clean”.

* S/l clean (EX-3627) na liście dwuboju (`DWUBOJ`, teraz 34): ten sam blok objętościowy i intensyfikujący w % 1RM, deload 4 × 2 na 70 %, TOP SET 88 / 91 / 93 % w intensyfikacji, „Najpierw sprawdź swój maks” bez 1RM, ocena techniki i szybkości sztangi. Procent od własnego 1RM (na jedną nogę), powtórzenia na stronę. Przykład: 1RM 50 kg → T1–T6 35 · 36 · 38 · 38 · 39 · 40 kg (objętość). Konsola pokazuje „D” i procent zamiast RPE; „G” robi z niego zwykły bój.
* Migracja v12: przy ćwiczeniach dwuboju w zapisanych planach znikają liczby akcesorium wpisane kiedyś przyciskiem „wpisz progresję” (3 serie i RPE akcesorium) — inaczej wygrywałyby z tabelą dwuboju. Ręczne zmiany trenera, „G”, oceny i ciężary klienta zostają. Plan trenera i wersja u klienta.
* Testy: silnik (`dwuboj.test.ts` — S/l clean jak Clean, na stronę), migracja v12.

**82. ↗ — RPE 7,5 → 10 przy stałych powtórzeniach — 17.10.2026.**

Trener: „do przycisków, które są po lewej stronie przy każdym ćwiczeniu — typu G — dodajmy przycisk, który będzie wpisywał w danym ćwiczeniu samo RPE od 1 tygodnia — 7,5, przeskok o 0,5, tak żeby w 6 tygodniu było RPE 10 — i to, że wtedy ciężar liczy się na podstawie RPE. Przyda mi się do ćwiczeń, w których będę chciał zostawić daną liczbę powtórzeń i progresować ciężarem”.

* Konsola: „↗” w siatce przy Lp. (obok G, R, T), przy ćwiczeniach na kilogramy i z dodatkowym ciężarem, poza dwubojem (tam procenty) i tygodniami po cyklu. Kliknięcie wpisuje RPE 7,5 · 8 · 8,5 · 9 · 9,5 · 10 w T1–T6, stałe powtórzenia (z T1 — wpisane albo z planu — do tygodni bez wpisu) i „R” (ciężar z RPE co tydzień, nie z bloku); bój i pauzowane liczą z RPE i tak. Liczby stoją w tabeli i każdą da się poprawić. Znacznik „RPE↗” przy numerze, ↗ podświetlone. Drugie kliknięcie zdejmuje RPE i „R”, powtórzenia zostają; ⌘Z cofa. Przykład: wiosłowanie 1RM 80 kg, 8 powtórzeń → 55 kg w T1, 65 kg w T6.
* Eksport: przy „R” (i „↗”) ciężary idą do arkusza wprost — arkusz zna tylko tryb całego planu i trzymałby ciężar z bloku. Dotąd sam „R” rozjeżdżał się z arkuszem po cichu.
* Testy: eksport (RPE, powtórzenia i ciężar wprost); przegląd ekranów — wpisanie drabinki, stałe powtórzenia, „R”, liczone RPE i T6 cięższy niż T1, znacznik, zdjęcie, dwa razy „Cofnij”, brak ↗ w deloadzie.

**83. Niebieska krawędź tylko przy superserii — 18.10.2026.**

Trener (zrzut: E1 i E2 z krawędzią, F1 bez): „dlaczego niektóre kafelki mają niebieską krawędź, a niektóre nie?” — wybrana opcja 1.

* Telefon: krawędź stała na sztywno przy literach B–E (superserie w szablonie arkusza) — samotne C1 ją miało, para F1 + F2 nie. Teraz tylko przy prawdziwej superserii: co najmniej dwa ćwiczenia dnia z tą samą literą. Mówi to samo co odstęp między grupami (punkt 75) i „superseria B” w prowadzeniu. SW `trening-v81`.
* Przegląd klienta: krawędź przy B1 i B2, bez niej przy samotnym A1.

**84. Single Arm Lat Pullover — skok 1 kg — 18.10.2026.**

Trener (zrzut z telefonu, T2: „ciężar 5 kg”, „Ostatnio (T1): 6 · 6 · 6 kg × 10”): „dlaczego tutaj ciężar został 5 kg, skoro ostatnio wpisałem wszystkie serie z 6 kg? Nie powinno się dostosować?”

* Przyczyna: ćwiczenie z biblioteki Theory of Motion miało skok 2,5 kg. Seria z 6 kg zmieniała 1RM (punkt 74), ale ciężar w planie zaokrąglał się do 2,5 · 5 · 7,5 kg — 6 kg nie było na tej siatce, więc wracało 5 (symulacja: 1RM 7,5 → 9 kg, plan dalej 5 kg w T1–T3, 7,5 w T4).
* EX-2497 Single Arm Lat Pullover: skok 1 kg (jak w BAZIE trenera przy małych ćwiczeniach na wyciągu i z hantlami: „Cable lateral raise s/a”, „Dumbbell curl”), oznaczone jako zatwierdzone — ponowny import bibliotek tego nie cofnie. Ta sama symulacja: 6 kg w T1 → 6 kg w T1–T6.
* Szerzej: w bibliotekach 694 ćwiczenia z hantlami, kettlem albo wyciągiem mają skok 2,5 kg (448 — 4 kg przy kettlach, 228 — 1 kg). Do decyzji trenera, czy przestawić małe (coeff 0,25–0,5) na 1 kg.

> **Rozstrzygnięte tego samego dnia:** punkty 85 i 86 (mniejsze ćwiczenia przestawione na 1 kg).

**85. Mniejsze ćwiczenia z hantlami i na wyciągu — skok 1 kg — 18.10.2026.**

Trener: „tak, przestaw mniejsze na 1 kg” (dalszy ciąg punktu 84).

* Biblioteki filmów: 275 ćwiczeń z coeff 0,25–0,5 z hantlami albo na wyciągu (bez sztangi, trap bara, landmine i maszyny) — skok 1 kg zamiast 2,5. Duże ćwiczenia z hantlami (coeff 0,75–1, 401 pozycji) zostają na 2,5 kg; kettle — na 4 kg.
* Reguła importu (`silnik/narzedzia/import-bibliotek/reguly.py`) przestawiona tak samo — kolejny import da ten sam wynik.
* BAZA trenera bez zmian — 13 mniejszych ćwiczeń z hantlami i na wyciągu ma tam 2,5 kg (m.in. Cable row, Dumbbell fly, Seated cable facepull); do decyzji trenera.

**86. Mniejsze ćwiczenia BAZY na 1 kg; eksport z wartościami aplikacji; widoczny postęp — 18.10.2026.**

Trener: „tak, przestaw je też na 1 kg”, oraz: „na przykładzie single arm lat pullover jest już 6 kg na 10–12 powt. T1–T3 z RPE 8, ale później po zmianie RPE na 9 i powrocie na 10 powtórzeń ciężar nadal zostaje 6, bo zmiana jest za mała — co możemy zrobić, żeby uniknąć tego w planie, bo T4 wygląda tak samo jak T1 i jest to cofnięcie progresu”.

* **BAZA trenera — skok 1 kg:** Cable fly, Cable row, Cable row s/a, Dumbbell external rotation, Dumbbell fly, Dumbbell s/a Arnold press, Dumbbell s/a row, Halfkneeling s/a cable pull, Hinged dumbbell row, Hip flexors cable, Incline dumbbell fly, Jefferson cable, Seated cable facepull — i Bird dog row (wiosłowanie hantlą, ten sam skok co Dumbbell s/a row).
* **Eksport — zakładka BAZA z wartościami aplikacji:** szablon 5.18 trzymał swoje stare kategorie, part, coeff, skok i progresję (46 rozbieżności: masa ciała przy 9 ćwiczeniach i dragonflagach, skok 1 kg przy Clean, nowe skoki 1 kg…), więc arkusz liczył inaczej niż konsola. `wypelnij-arkusz.py` nadpisuje teraz te pola w wierszach, które szablon zna. Sprawdzone na wygenerowanym arkuszu (Cable row — skok 1, S/l dragonflag — masa ciała). Kółko przez LibreOffice w tym środowisku nie rusza — LibreOffice nie otwiera tu nawet niezmienionego szablonu.
* **Widoczny postęp** (`silnik/src/plan.ts`): gdy powtórzeń jest mniej niż tydzień wcześniej, a plan zakłada większy ułamek 1RM, a po zaokrągleniu do skoku wychodzi tyle samo albo mniej — ciężar idzie o jeden skok w górę. Przykład trenera: 6 × 10–12 w T1–T3 → T4 7 × 10 przy RPE 9, T5–T6 trzymają 7. Po ocenie „za trudne” (mnożnik niższy niż tydzień wcześniej) nic się nie podnosi. Tylko ciężar liczony — wpis trenera, ciężar ręczny i dwubój bez zmian. Konsola: „↑” przy ciężarze z wyjaśnieniem; eksport wpisuje go wprost.
* Testy: silnik (`widoczny-postep.test.ts`, trzy testy trybu ciężaru z nowym skokiem Cable row), eksport.

**87. Krawędź przy każdej grupie, kolory na przemian, superseria połączona — 18.10.2026.**

Trener: „zróbmy tak, że jak ćwiczenie jest w superserii, to są połączone tą krawędzią — wszystkie ćwiczenia mogą mieć krawędź, te pojedyncze tak samo, tylko niech zmienia się ich kolor na przemian”.

* Telefon, lista dnia: każda karta ma krawędź po lewej (4 px). Kolejne grupy — pojedyncze ćwiczenie albo superseria — na przemian niebieska i fioletowa. Karty jednej superserii łączy ciągła krawędź przez odstęp między nimi, złączone rogi bez zaokrąglenia. TOP SET w grupie swojego ćwiczenia; bieżące ćwiczenie zostaje przy kolorze swojej grupy. Zastępuje punkt 83 (krawędź tylko przy superserii). SW `trening-v82`.
* Przegląd klienta: krawędź przy każdym ćwiczeniu, A1 innym kolorem niż B1 + B2, B1 i B2 połączone.

**88. Strona główna aplikacji klienta — przejrzyściej, bez zmiany działania — 18.10.2026.**

Trener (zrzut listy tygodni): „to jest teraz tak naprawdę strona główna / panel główny aplikacji klienta. Jesteśmy w stanie zmienić to, żeby było bardziej przejrzyste i wyglądało profesjonalniej, ale tak, żeby nie zmieniać działania aplikacji?”

* **Nagłówek:** „Twój plan treningowy” małą linijką, imię większe, pod nim znaczek „Cykl 8”, „5 z 18 treningów za Tobą” i pasek postępu cyklu.
* **Następny trening:** karta zamiast jednej linijki — „Wróć do treningu” / „Następny trening” małymi literami, „Dzień III · tydzień 2” dużo, skład dnia pod spodem, strzałka po prawej.
* **Tygodnie:** nagłówek sekcji „Tygodnie cyklu”, każdy tydzień jako zaokrąglona karta z ikoną stanu (✓ zrobiony na zielono, kropka — bieżący, puste kółko — przyszły), kropkami treningów i licznikiem; bieżący obwiedziony akcentem, zrobione przygaszone. Dni w środku na tle o ton jaśniejszym; zrobione przygaszone, następny obwiedziony.
* **Więcej:** „Serie maksymalne” (i „Oddech i bieg”, gdy jest) jako pozycja z opisem i strzałką.
* Działanie bez zmian — te same przyciski, identyfikatory, zwijanie tygodni, banery. SW `trening-v83`. Przegląd klienta: karta następnego treningu (etykieta, dzień, skład), znaczek cyklu i pasek.

**89. Złączenie krawędzi superserii bez przerwy — 18.10.2026.**

Trener (zrzut B1/B2): „miejsca łączenia tych krawędzi wyglądają źle, bo jest tam przerwa”.

* Przerwę robiły dwie rzeczy: zaokrąglone (3 px) rogi przy złączeniu i cienka górna ramka dolnej karty, która przecinała łącznik.
* Teraz rogi po stronie złączenia są proste, a łącznik zaczyna się tuż pod górną kartą, sięga przez odstęp i górną ramkę dolnej karty i leży nad nimi — krawędź idzie jednym pasem. Sprawdzone na powiększonym zrzucie (×3) w ciemnym i jasnym motywie. SW `trening-v84`.

**90. Eksport arkusza pobiera się na urządzenie trenera — 18.10.2026.**

Trener: „gdzie się eksportuje ten plan jako plik xlsx, bo go nie widzę?”

* Dotąd „Eksportuj arkusz” zapisywał plik na dysku i pokazywał ścieżkę. To działało, póki konsola stała na laptopie; na serwerze była to ścieżka na dysku serwera, nieosiągalna z laptopa i iPada.
* Teraz `GET /api/plany/<id>/eksport` oddaje sam plik (nazwa „<Klient> <wersja>.0.xlsx”, polskie litery w `filename*`). Konsola pobiera go od razu; okno mówi, gdzie go szukać (laptop: Pobrane, iPad: Pliki → Pobrane) i ma przycisk „⬇ Pobierz jeszcze raz”, gdyby Safari zatrzymało pierwsze pobranie. Kopia na dysku serwera zostaje jak dotąd.
* Testy: `eksport-pobieranie.test.ts` (nagłówek, plik zip z nazwą klienta, 404 dla nieistniejącego planu); przegląd ekranów łapie pobranie w przeglądarce i czyta z pliku zakładkę BAZA.

**91. Instrukcja dla klienta: strona, film i prezentacja — 18.10.2026.**

Trener: „czy jesteś w stanie przygotować mi jakieś wideo / prezentację / instrukcję używania tej aplikacji, którą będę mógł wysyłać klientom przed ich pierwszym planem?”

* **Strona `/instrukcja`** (bez logowania, bez danych — przykładowy klient „Jan Przykładowy”): film, „W skrócie” w pięciu krokach, osiem kroków ze zrzutami (otwórz plan, ekran główny, skąd wziąć ciężary, RPE, trening z listy i superserie, ocena i wpis serii, prowadzenie z przerwą, zakończenie i tryb offline), częste pytania. Jasny i ciemny motyw jak w aplikacji; teksty bez form rodzajowych tam, gdzie się da.
* **Film** 1080×1920, ~75 s, MP4 — dwanaście plansz z ekranami i podpisami, przejścia płynne. **Prezentacja PDF** — te same plansze. Oba do pobrania ze strony.
* **Skąd:** `npm run instrukcja` — aplikacja klienta na świeżej bazie, przykładowy plan na 3 dni, zrzuty z iPhone’a (×3) z zaznaczeniem, gdzie dotknąć; plansze składa Chromium, film i WebP ffmpeg. Po zmianach w aplikacji klienta wystarczy puścić jeszcze raz.
* **Gdzie trener ją ma:** okno „Link dla klienta” — link do instrukcji i przycisk „Kopiuj link + instrukcję”. **Klient:** „Więcej” → „Jak korzystać z aplikacji” (nowa karta). SW `trening-v85`.
* **Serwer:** odpowiedzi 206 na zakres bajtów (bez nich Safari na iPhonie nie włącza filmu), typy WebP, MP4 i PDF. Strona poza `/klient/`, żeby film nie szedł przez service worker.
* Testy: brama dostępu (instrukcja bez logowania, zakresy 206/416, podobny adres dalej za hasłem); przeglądy: link w aplikacji klienta i w oknie linku w konsoli.

**92. „Raised bird dog” → „Elevated bird dog” — 18.10.2026.**

Trener: „zmień nazwę ćwiczenia w bazie z raised bird dog na Elevated bird dog”.

* BAZA (`docs/dane/baza-cwiczen.json`, EX-0167) i dane silnika z generatora. Plany trzymają ID, więc każdy plan, konsola i telefon klienta pokazują nową nazwę od razu; wczytanie starego arkusza znajduje ćwiczenie po ID z ukrytej kolumny.
* Eksport: szablon 5.18 zna EX-0167 pod starą nazwą. Wiersz zakładki BAZA odnajduje się teraz po ID i dostaje nową nazwę (`dopisz_do_bazy`) — wcześniej doszedłby drugi wiersz z tym samym ID, a stara nazwa została w arkuszu klienta. Dotyczy też każdej przyszłej zmiany nazwy. Test: `eksport-pobieranie.test.ts` (bez poprawki: dwa wiersze, z poprawką: jeden).

**93. Usuniętą podpowiedź o ekranie głównym da się przywrócić — 18.10.2026.**

Trener: „u [klienta] w planie znowu nie ma tego okienka informującego o tym, że można dodać skrót do planu do ekranu startowego”.

* Podpowiedź chowa się tylko w dwóch przypadkach: trening otwarty z ikony (skrót już jest) albo „✕” dotknięte na tym telefonie — telefon pamięta to dla tego linku. „✕” stał ok. 10 px od strzałki zwijania, a cały nagłówek zwija baner — przypadkowe trafienie chowało podpowiedź na dobre, bez drogi powrotu. To samo, gdy link klienta był testowany na innym telefonie.
* Teraz: usunięta podpowiedź (poza aplikacją otwartą z ikony) ma pozycję „Dodaj do ekranu głównego” w „Więcej” — dotknięcie przywraca ją rozwiniętą i przewija do niej. Odstęp „✕” od strzałki większy. Zdanie o tym w instrukcji dla klienta (krok 2). SW `trening-v86`.
* Przegląd klienta: pozycji nie ma, póki podpowiedź jest; po „✕” jest; przywrócona — rozwinięta i zostaje po ponownym otwarciu.

**94. Powrót z instrukcji do planu w aplikacji z ekranu głównego — 18.10.2026.**

Trener: „po wejściu w »jak korzystać z aplikacji« ze skrótu dodanego do ekranu telefonu nie ma strzałki powrotnej do panelu głównego planu treningowego”.

* Przyczyna: link otwierał instrukcję w nowej karcie (punkt 91). W aplikacji otwartej z ikony nie ma paska przeglądarki ani strzałki wstecz, a nowe okno nie ma historii — przycisk powrotu na stronie pokazywał się tylko przy historii, więc nie było go wcale.
* Teraz: instrukcja otwiera się w tym samym oknie, a aplikacja dopisuje adres powrotu (`/instrukcja?wroc=/k/<token>`). Strona pokazuje wtedy przyklejony u góry pasek „← Wróć do planu”: z historią cofa (plan wraca tam, gdzie był), bez niej przechodzi pod adres planu. Przyjmowany jest wyłącznie adres planu na tej stronie (`/k/…`) — instrukcja wysłana linkiem albo z obcym adresem paska nie ma. SW `trening-v87`.
* Przegląd klienta: link z adresem powrotu i bez nowej karty, pasek przyklejony (widoczny także na dole strony), powrót z historią i bez niej (okno jak z ikony), brak paska bez adresu planu i z obcym adresem.

**95. Instrukcja na górze strony głównej klienta — 18.10.2026.**

Trener: „klient mi napisał, że na instrukcję i filmik natrafił dopiero po przeklikaniu samodzielnie wszystkiego w planie, więc chyba musimy dać go gdzieś na górze, ale z możliwością minimalizowania / usunięcia tej informacji”.

* Karta „Jak korzystać z aplikacji” zaraz pod „Następnym treningiem”, nad „Skąd wziąć ciężary” i podpowiedzią o ekranie głównym: „Pierwszy raz? Minutowy film i instrukcja krok po kroku…”, przyciski „▶ Obejrzyj instrukcję” i „Schowaj”.
* Od pierwszego wejścia rozwinięta. „Schowaj”, dotknięcie nagłówka albo obejrzenie instrukcji zwija ją do jednej linijki i tak zostaje (pamięć telefonu, osobno dla każdego linku); dotknięcie linijki rozwija. „✕” usuwa ją — instrukcja zostaje w „Więcej”. Ten sam wygląd i zachowanie co podpowiedź o ekranie głównym. SW `trening-v88`.
* `npm run instrukcja` chowa tę kartę na zrzutach — instrukcja nie pokazuje linku do samej siebie, a obecne zrzuty i film zostają aktualne.
* Przegląd klienta: na pierwszym ekranie, pod następnym treningiem i nad resztą; „Schowaj” → linijka, zostaje po ponownym otwarciu, rozwija się dotknięciem; po obejrzeniu sama linijka; „✕” usuwa, „Więcej” zostaje; usunięta nie wraca.

**96. Konsola bez „Wczytaj plan z arkusza”, nowy plan bez przykładowego nazwiska — 19.10.2026.**

Trener: „z konsoli trenera usuńmy opcję wczytaj z arkusza, a w opcji nowy plan usuńmy to »np. Zofia K«”.

* Z listy klientów zniknął panel „Wczytaj plan z arkusza” (z obsługą w `app.js`), a pole „Klient” w „Nowym planie” nie ma już podpowiedzi z nazwiskiem.
* Mechanizm wczytywania został w tle: `npm run wczytaj-arkusze` (cały katalog plików) i `POST /api/import` na serwerze. Z tego drugiego korzysta przegląd ekranów — wyeksportowany arkusz wraca z tymi samymi ćwiczeniami, a tak powstały klient służy dalej do sprawdzenia scalania kartotek. Przycisk da się przywrócić bez zmian po stronie serwera.
* Przegląd ekranów: brak panelu i podpowiedzi na liście; arkusz przyjęty przez serwer (201).

**97. Progresja dwóch ćwiczeń i „Wpisz serie ręcznie” — 19.10.2026.**

Trener (zrzut karty D1): „na tym ćwiczeniu jest wpisany w ciężarze czas, a to ćwiczenie jest robione z ciężarem (z piłką). W side plank hip drop jest czas, a to jest z masą ciała. Poza tym zamiast »+ zapisz, co poszło« dajmy »Wpisz serie ręcznie«”.

* **Supine Iso Adduction Knees to Chest** (EX-3601, biblioteka Catalyst): progresja „czas” → „kg”, skok 1 kg. Reguła importu dała „czas” po słowie „Iso” i nie rozpoznała piłki. Wpis ma „zatwierdzone” — kolejny import bibliotek zachowuje poprawkę (`buduj.py`, `POLA_TRENERA`).
* **Side plank hip drop** (EX-0181, BAZA): „czas” → „masa ciała”. Eksport poprawia ten wiersz w zakładce BAZA szablonu sam (pola uzgadniane).
* Obie zmiany działają od razu we wszystkich planach z tymi ćwiczeniami: zamiast „czas” w kolumnie ciężaru — kilogramy (najpierw „dobierz”) albo masa ciała.
* **Aplikacja klienta:** przycisk pól serii na karcie ćwiczenia — „Wpisz serie ręcznie” (dawniej „+ zapisz, co poszło”); po wpisaniu dalej „✎ edytuj”. Zdanie o nim w instrukcji (krok 6), zrzuty, film i PDF instrukcji odświeżone. SW `trening-v89`.
* **Przegląd filmów:** kontrola „ekran nie przewinięty” mierzyła położenie przed kliknięciem „▶ film”, a Playwright przed kliknięciem sam przewija stronę do przycisku (u góry karty, pola serii niżej) — dlatego od kilku dni była czerwona przy działającej aplikacji. Teraz pomiar pod otwartą kartą; po zamknięciu położenie to samo co do piksela.

**98. Kilogramy przy dwóch ćwiczeniach z piłką, „↗” wraca do stanu wyjściowego, „±” przesuwa powtórzenia — 19.10.2026.**

Trener: „tak, przestaw oba na kg. Poza tym przy kliknięciu strzałki ustawiającej RPE od 7,5 do 10 i odkliknięciu jej powtórzenia zostają zmienione na sztywno tą samą wartością i nie wracają do stanu wyjściowego. Chciałbym jeszcze opcję zmiany ilości powtórzeń, w której w zależności od tego, w jaki sposób progresuje dane ćwiczenie, powtórzenia dopasowują mi się do liczby powtórzeń z 1 tygodnia (…) wyjątkiem są ćwiczenia główne z własną periodyzacją”.

* **Hooklying Adductor Squeeze** (EX-1797, „czas”) i **Glute Bridge with MB Squeeze** (EX-1629, „masa ciała”) → „kg”, skok 1 kg, „zatwierdzone” (import bibliotek zachowuje).
* **„↗” wyłączone wraca do stanu sprzed włączenia.** Włączenie zapamiętuje w pozycji (`przedRpeRosnacym`) RPE trenera, tryb ciężaru i tygodnie, którym wpisało powtórzenia; wyłączenie przywraca RPE i tryb, a te powtórzenia usuwa — chyba że trener je potem zmienił. Pozycje, przy których „↗” wyłączono przed tą poprawką, nie mają zapisu — powtórzenia z nich zdejmuje „±” z pustym polem.
* **„±” — przesunięcie powtórzeń.** Okienko pyta o T1; cała progresja idzie o tyle samo (8–10/8–10 → 10–12/10–12; masa ciała 10–15 → 12–17). Silnik: `przesunieciePowtorzen` w pozycji, doliczane do automatu akcesorium (deload przy masie ciała — z przesuniętego T1); liczby wpisane w tygodniach (także przez „↗”) idą o tę samą różnicę. Nie przy boju, pauzowanych i dwuboju. Puste pole — progresja z planu (bez przesunięcia i bez wpisanych powtórzeń). Znacznik „powt. +2”, wpis w legendzie, 🗑 czyści, zmiana widoczna w „Zmiany czekają na zatwierdzenie”, eksport wpisuje powtórzenia wprost.
* **Granica 15 powtórzeń tylko przy ciężarze z tabeli %1RM** (kg, dodatkowy ciężar — `PROGRESJE_Z_TABELI`): automat bez tabeli sięga do 30, a kontrola „Powtórzenia poza tabelą” nie zgłasza masy ciała, czasu ani gumy. Przy masie ciała ocena „za łatwe” może więc teraz dać w T6 więcej niż 15.
* Testy: silnik `przesuniecie-powtorzen.test.ts` (7), eksport (1); przegląd ekranów: „↗” wraca do stanu wyjściowego, „±” o 2 (kształt, znacznik), odmowa powyżej 15, puste pole, brak „±” przy boju, „Cofnij”.

**99. Bez „Kopiuj link + instrukcję” — 19.10.2026.**

Trener: „przycisk kopiuj link i instrukcję nie działa prawidłowo, więc możesz go usunąć — zostaw tylko ten faktyczny link do instrukcji, który jest wyżej”. Okno „Link dla klienta”: „Kopiuj link”, link do instrukcji i „Unieważnij link”. Przegląd ekranów pilnuje, że przycisku nie ma, a link do instrukcji się otwiera.

**100. „±” liczy od progresji z planu — 19.10.2026.**

Trener: „ten nowy przycisk nie działa — jak wpisuję tam 6 zamiast 8, jak było wyjściowo, to kolejne tygodnie się nie dostosowują, bo w T2 nadal jest 9 po zmianie, a nie 7”.

* Przyczyna: „±” przesuwał o różnicę między nową liczbą a **bieżącym** T1. Po wpisaniu 6 w pole T1 i kliknięciu „±” okienko podsuwało 6 — różnica zero, nic się nie działo (odtworzone w przeglądarce: 6 · 9 · 10 · 8 · 9 · 10).
* Teraz liczy serwer (`powtorzeniaOdT1` w silniku, `POST …/tygodnie` z trybem `powtorzenia-od-t1`): przesunięcie = T1 − T1 z progresji planu, powtórzenia wpisane w T1–T6 ustępują, więc cała progresja idzie od T1 bez względu na to, czy liczbę wpisano w okienku, czy wcześniej w polu. Przy „↗” wszystkie tygodnie dostają liczbę z T1 (stałe powtórzenia), a po wyłączeniu „↗” zostaje automat od T1. Okienko podsuwa liczbę z pola T1; konsola najpierw czeka na zapis tego, co trener właśnie wpisał. Odmowa (powyżej 15 przy ciężarze, bój) przychodzi z serwera z wyjaśnieniem.
* Testy: silnik +7 (m.in. „najpierw 6 w T1, potem ±”), przegląd ekranów: ten sam przebieg w przeglądarce (6 · 7 · 8 · 6 · 7 · 8 przy 8–10), cofanie czterech kroków.

**101. Instrukcja: przy dobieraniu ciężaru powtórzenia nie są sztywne — 19.10.2026.**

Trener: „jeżeli ktoś dobiera ciężar w trakcie treningu, a nie z serii maksymalnej, i ma np. zrobić 8 powtórzeń przy RPE 8, a okaże się, że zrobił 10 i to było jego RPE (2 w zapasie), to też może to wpisać, a ciężar się dostosuje. Nie trzeba za wszelką cenę trzymać się liczby powtórzeń — musimy o tym poinformować i w instrukcji napisanej, i na filmie”.

* Sprawdzone na serwerze: „dobierz” przy 8 @ RPE 8, wpisane 30 kg × 8 → T2 30 kg, T4 32,5 kg; wpisane 30 kg × 10 → T2 32,5 kg, T4 35 kg (silnik liczy 1RM z wpisanych powtórzeń przy RPE z planu).
* **Strona `/instrukcja`:** krok 3 — pierwsza seria to ciężar i tyle powtórzeń, ile naprawdę wyszło, plus ramka z przykładem (8 w planie, 10 zrobione z 2 w zapasie → wpisz 10; od razu widać 32,5 kg × 8 w podpowiedziach kolejnych serii; liczy się zapas z planu); krok 6 — „wpisuj to, co naprawdę zrobiłeś”, zrzut „W planie 8 — wpisane 10”; nowe pytanie w „Częstych pytaniach” (także w drugą stronę: 6 zamiast 8 → lżej).
* **Film i PDF:** nowa plansza „Dobierasz ciężar? Powtórzenia nie są sztywne” (plan 8 przy RPE 8, wyszło 10 i nadal 2 w zapasie → wpisz 10 — ciężary pójdą w górę), z zaznaczonym planem i wpisem; wpis na karcie we wszystkich zrzutach to 30 × 10. Film ~83 s, 13 plansz.

**102. Karty na górze z „✕”, ich treść na stałe w „Więcej” — 19.10.2026.**

Trener (zrzut trzech kart): „wszystkie te zakładki na górze niech mają X, żeby je usunąć, czyli to »skąd wziąć ciężary« też, ale za to na dole żeby wszystkie te informacje były w zakładkach na stałe”.

* **„Skąd wziąć ciężary” ma „✕”** (jak „Jak korzystać z aplikacji” i „Dodaj do ekranu głównego”). Usunięcie per cykl, jak zwijanie (`pomiary-usuniete-<token>` = klucz cyklu): nowy plan z nowymi ćwiczeniami bez ciężarów przynosi kartę z powrotem — tak trener ustalił 10.10.2026.
* **„Więcej” na stałe**, bez względu na karty na górze: „Jak korzystać z aplikacji” (link), „Skąd wziąć ciężary” (rozwijana: obie drogi z działającymi przyciskami, zdanie, że dobierając ciężar wpisuje się powtórzenia, które wyszły, i „Co to jest RPE?”), „Dodaj do ekranu głównego” (rozwijana: ta sama podpowiedź, na Androidzie przycisk instalacji; otwarta z ikony — że trening już tam jest). Zastępuje pozycję, która od 18.10 tylko przywracała usuniętą podpowiedź (punkt 93).
* Instrukcja dla klienta: krok 1 — karty na górze zwija się albo usuwa, wszystko jest też w „Więcej”; krok 2 — zdanie o „Więcej”; zrzuty, film i PDF odświeżone (✕ przy „Skąd wziąć ciężary”). SW `trening-v90`.
* Przegląd klienta: trzy stałe pozycje od pierwszego wejścia; po „✕” podpowiedź instalacji rozwija się w „Więcej”; „Skąd wziąć ciężary” w „Więcej” (drogi, RPE, zdanie o powtórzeniach), „✕” na górze, nie wraca po ponownym otwarciu; dalsza droga „zacznij od razu” przyciskiem z „Więcej”.

**103. Karty zamknięte „✕” wracają po „Resetuj plan” — 20.10.2026.**

Trener: „zrób tak, że jeżeli ktoś pozamyka te karty z instrukcjami na górze X-em, to po resecie planu z konsoli trenera one wracają”.

* „Skąd wziąć ciężary” miało już reset w kluczu zapisu (`kluczZwiniecia` = plan@resetOd). „Jak korzystać z aplikacji” i „Dodaj do ekranu głównego” zapisują teraz stan razem ze znacznikiem resetu (`stanKarty` / `ustawStanKarty`: „usunieta|<resetOd>”): po „↺ Resetuj plan” serwer podaje nowe `resetOd`, zapis przestaje pasować i karty wracają rozwinięte. Zapis sprzed zmiany (bez „|”) dostaje przy pierwszym odczycie znacznik bieżącego resetu — nic nie wraca bez powodu.
* Okno „↺ Resetuj plan” w konsoli mówi o tym trenerowi. SW `trening-v91`.
* Przegląd klienta: trzy karty zamknięte „✕”, po ponownym otwarciu schowane, po resecie wszystkie rozwinięte; ponowne „✕” po resecie działa jak wcześniej.

**104. Bez nagrań z prywatnego kanału trenera — 23.10.2026.**

Trener: „popraw bazę ćwiczeń tak, żeby nie było w niej żadnych nagrań z [mojego prywatnego] kanału. Cała reszta nagrań może zostać — to często są moi klienci i nie chcę ich nigdzie wstawiać”.

* Autor każdego linku YouTube spoza zweryfikowanych bibliotek (ToM, Catalyst, OPEX) sprawdzony przez oEmbed: 14 filmów z prywatnego kanału trenera przy 15 ćwiczeniach BAZY (jeden film wisiał przy dwóch). Linki usunięte z `docs/dane/baza-cwiczen.json` (pole `film: null`), z katalogu silnika (generator) i z zakładki BAZA szablonu `arkusz/MasterTemplate-5-18.xlsx` — eksport planu do xlsx bierze wiersze BAZY z szablonu. Filmy z kanału CraftMyPlan i z innych kanałów zostały.
* Dwa z tych ćwiczeń (Eccentric pull up, Incline dumbbell press) mają filmy z bibliotek i klient widzi je jak dotąd; 13 zostało bez filmu — kontrola planu zgłosi przy nich „Ćwiczenie bez nagrania”, dopóki trener nie poda nowego linku. Ta kontrola liczy teraz także filmy z bibliotek (wcześniej patrzyła tylko na link z arkusza).
* Ćwiczenia własne trenera i filmy rozgrzewek leżą w bazie na serwerze, nie w repozytorium — tych zmiana nie dotyczy. Stare wersje plików zostają w historii repozytorium.

**105. Bez filmów z kanału CraftMyPlan; nowe ćwiczenie „Barbell shrugs behind the back” — 23.10.2026.**

Trener: „usuń też filmy z kanału CraftMyPlan. Poza tym dodaj mi to ćwiczenie do bazy” (link do filmu „Barbell Shrugs Behind The Back”).

* 6 linków z kanału CraftMyPlan usunięte tak samo jak w punkcie 104 (BAZA, katalog silnika, zakładka BAZA szablonu arkusza). Filmy z bibliotek zostają u Dumbbell bench press (4), Dumbbell bench press alternating (1) i Incline dumbbell press alternating (2). Bez filmu zostały Dumbbell over head press, Dumbbell over head press alternating i Dumbbell s/a Arnold press.
* **Barbell shrugs behind the back** (EX-3628): Upper pull vertical (szrugsy wg zasad klasyfikacji), part r, coeff 0,25 (izolacja, jak Calf raises), kg, skok 2,5 kg, obustronne. Film z kanału My PT Hub (sprawdzony oEmbedem: osadzanie dozwolone) gra w aplikacji z podpisem „wybrany przez trenera”. BAZA trenera: 164 z arkusza + 5 dodanych.

**106. Filmy Catalyst Athletics bez 7-sekundowego intro — 23.10.2026.**

Trener: „filmiki na kanale Catalyst Athletics zaczynają się 7-sekundowym intro, które jest irytujące podczas korzystania z aplikacji — mogłyby się zaczynać akurat z tego kanału od 7 sekundy?”

* Ustawienie przy źródle, nie przy 618 wpisach: `pomin_poczatek_s: 7` w `filmy-cwiczen.json` (i w imporcie bibliotek, żeby kolejny import go nie zgubił). Odtwarzacz w aplikacji i w podglądzie konsoli dostaje `start=7`; czas na przycisku „Poradnik” jest bez intro. Przewinąć do początku dalej można. Film krótszy niż intro + 5 s grałby od początku (Catalyst ma najkrótszy 31 s). Link „Otwórz na YouTube” bez zmian.
* Testy: silnik (`wideo.test.ts`: Catalyst od 7 s, inne kanały od początku, krótki film, kontrola danych 1–60 s), przegląd filmu (poradnik Catalyst z `start=7`, pokaz OPEX bez).
* Automat na serwerze (`aktualizuj-serwer.sh`) umie przejść na przepisaną historię gałęzi — przygotowanie do punktu 107. SW `trening-v92`.

**107. Linki do filmów trenera usunięte z historii repozytorium — 23.10.2026.**

Trener: „wyczyść też te linki z historii repozytorium”.

* `git filter-repo` na gałęzi (od pierwszego commita `main`, który zostaje nietknięty): w każdej wersji plików 20 linków z punktów 104–105 zamienione na `null` (BAZA, katalog silnika, dwa testy), a w każdej wersji szablonu arkusza wyczyszczone ich napisy w zakładce BAZA. Po przepisaniu żaden osiągalny obiekt gałęzi nie zawiera tych filmów; drzewo ostatniej wersji identyczne jak przed przepisaniem. Wszystkie commity mają nowe numery — numery commitów sprzed 23.10.2026 zapisane w tym dokumencie już nie istnieją.
* Wysłane z `--force-with-lease`. Automat na serwerze przeszedł na nową historię sam (punkt 106) — potwierdzone tym, że serwer podał nowy SW.
* Czego to nie usuwa: kopii po stronie GitHuba (stare commity zostają dostępne pod dawnym numerem, póki GitHub ich nie wyczyści — o to prosi się GitHub Support) i kopii, które ktoś zdążył pobrać lub rozwidlić.

**108. Analiza ruchu: wybór punktów widocznych na obrazie — 23.10.2026.**

Trener (pytanie o zaznaczenia w „Trajektoriach”, które nie chowały punktów): „dodajmy faktycznie tą opcję, żebym mógł samodzielnie ustalić, jakie punkty będą widoczne na analizie — chciałbym np. móc obserwować tylko punkty po prawej stronie bez lewej w niektórych sytuacjach”.

* „Punkty na obrazie” pod przełącznikami (zwinięte; w nagłówku stan: „wszystkie”, „tylko prawa strona”, „6 z 13”…): przyciski „Wszystkie”, „Tylko prawa strona”, „Tylko lewa strona” i pole przy każdym z 13 głównych punktów, z kropką w kolorze strony. Schowany punkt znika z obrazu razem z liniami, kątem przy nim, palcami i stopą; przy jednej stronie znikają też oko, ucho i kącik ust drugiej. Dotknięcie obrazu nie wybiera schowanego punktu. Dane bez zmian — tabele, wykres, trajektorie i zapis mają wszystkie punkty. „Tylko prawa / lewa” przestawia też stronę ciała dla kątów. Wybór zostaje w przeglądarce na tym urządzeniu. Opis w `docs/06-analiza-ruchu.md` (5a).
* Testy: `analiza-ruchu.test.ts` (+4: przynależność 33 punktów, „tylko prawa”, rysowanie na płótnie zapisującym kolory i linie, kąt i dotknięcie przy schowanym punkcie). Przegląd ruchu (+11, bez filmu — sztuczna analiza): piksele lewej strony na obrazie 314 → 0 po „Tylko prawa strona”, prawa zostaje; strona kątów P; tabela z obiema stronami; dotknięcie schowanego kolana; „6 z 13”; wybór po ponownym otwarciu; telefon i iPad bez przewijania w bok; „Wszystkie”.

**109. Analiza ruchu od pierwszej klatki filmu — 23.10.2026.**

Trener: „jak wstawiam nagranie przysiadu do analizy, to aplikacja ucina mi początek filmu, gdzie dana osoba stoi prosto jeszcze przed wykonaniem przysiadu, i filmik startuje, jak już zaczyna robić przysiad. Potrzebuję, żeby filmiki zaczynały się od samego początku — tak jak je prześlę — bo zależy mi też na oznaczonych punktach w pozycji początkowej”.

* Przyczyna (`detektor.js`): analiza brała klatki zgłaszane w trakcie odtwarzania, a przerwy przed pierwszą zgłoszoną klatką nie uzupełniała. Pierwsza klatka przepadała zawsze; gdy odtwarzanie ruszało wolno (Safari, pierwsze uruchomienie modelu) — cały początek. Odtworzone w przeglądzie: przy 1,2 s bez zgłoszeń analiza zaczynała się od 1000 ms, 90 ze 120 klatek. Ekran po analizie stawał na pierwszej policzonej klatce — stąd „film startuje od przysiadu”.
* Teraz: klatka 0 liczona przed startem odtwarzania, przerwa za nią uzupełniana przewinięciem jak każda inna (także przy „najwyżej 15/30 kl./s”), ostatnie klatki po końcu odtwarzania — też (najwyżej trzy). Dotyczy wgranego filmu i nagrania kamerą. Zapisane wcześniej analizy (.json) mają dalej ucięty początek — wystarczy przeliczyć film jeszcze raz.
* Przegląd ruchu, „Początek filmu” (+10): film z licznikiem klatek (ffmpeg, 4 s, 30 kl./s) — każda klatka, obciążony procesor, wolny start odtwarzania, 15 kl./s i 15 kl./s z wolnym startem: pierwsza klatka 0 ms, komplet klatek, największa przerwa jedna klatka, po analizie film stoi na początku. Na starej wersji wszystkie pięć czerwone.

**110. Punkty na obrazie — układ jak ciało, od razu widoczne — 23.10.2026.**

Trener: „możesz mi te punkty jakoś ułożyć w sposób bardziej przejrzysty? I tak, żeby to było od razu widoczne bez konieczności rozwijania — ewentualnie może być możliwość zwinięcia tego z powrotem”.

* Zamiast 13 pól w rzędzie — tabela: wiersze od głowy do stóp (głowa, bark, łokieć, nadgarstek, biodro, kolano, staw skokowy), kolumny Lewa i Prawa z kropką koloru strony, jak w tabeli kątów. Pole w nagłówku kolumny zaznacza lub odznacza całą stronę (pół-zaznaczone, gdy strona jest schowana częściowo). Przyciski „Wszystkie / Tylko prawa / Tylko lewa strona” obok tabeli, na telefonie pod nią w rzędzie.
* Panel od razu rozwinięty, w ramce; „zwiń” / „rozwiń” w nagłówku, zwinięcie zostaje na tym urządzeniu.
* Przegląd ruchu (+6): układ wierszy i kolumn, nagłówek kolumny pół-zaznaczony, pokazuje i chowa całą stronę, zwinięcie i jego zapamiętanie; telefon i iPad bez przewijania w bok.

**111. Trajektorie tylko przy widocznych punktach — 23.10.2026.**

Trener: „zrób tak, że jeżeli mamy trajektorie ruchu kolana, biodra i barku, ale któryś z tych punktów nie jest oznaczony, np. bark, to wtedy nie wyświetla się jego trajektoria — wyświetlają się tylko te, które mają swój punkt oznaczony”.

* `rysujKlatke`: trajektoria rysuje się tylko przy punkcie widocznym w „Punkty na obrazie” (`punktWidoczny`). Wybór trajektorii zostaje — po ponownym zaznaczeniu punktu droga wraca; na liście trajektorii przy schowanym punkcie dopisek „schowany”. Tabela trajektorii (zakres ruchu) bez zmian.
* „Tylko prawa / lewa strona” przenosi wybrane trajektorie na widoczną stronę (te same stawy i kolory) — inaczej przy ujęciu, w którym bliżej kamery jest druga strona, wszystkie by zniknęły.
* Testy: `analiza-ruchu.test.ts` (+1: droga barku znika, biodra zostaje); przegląd ruchu (+5, piksele kolorów trajektorii w środku ruchu: bark schowany → 0 px fioletu, biodro zostaje, dopisek „schowany”, powrót, przeniesienie na prawą).

**112. Środek ciężkości — metoda segmentowa (de Leva K/M, Braune–Fischer) — 23.10.2026.**

Trener (po rozmowie o pracy magisterskiej, de Levie i MediaPipe): „dodajmy do aplikacji możliwość analizy środka ciężkości tą metodą segmentową zgodnie z tym, co pisaliśmy — De Leva razem z rozróżnieniem na płeć, plus to wygładzenie trajektorii itd.”.

* Panel „Środek ciężkości” w analizie ruchu: model segmentów (de Leva 1996 — kobieta / mężczyzna, Braune i Fischer jak w pracy magisterskiej), obciążenie (kg, na barkach albo w dłoniach) z masą ciała, wygładzanie (Butterworth 6 Hz w obie strony). Odczyt dla bieżącej klatki, wykres w % z pasami powtórzeń (blada linia bez wygładzania), kolumna „ŚC” w tabeli powtórzeń, przełącznik „środek ciężkości” na obrazie (symbol, pion do stóp, droga). Ustawienia w zapisie JSON, wynik w CSV (5 kolumn).
* Z boku — strona z „Strona ciała” podwójnie (jak w pracy: „RA 3+3%”), wynik nad stopą (pięta 0%, palce 100%); z przodu — obie strony, między stopami. Klatka niepewna, gdy słabo widoczne punkty segmentów mają ponad 10% masy ciała.
* Parametry de Levy z Tabeli 4 (pierwszy wiersz segmentu), sprawdzone z przedrukiem tabeli i dokumentacją Visual3D; przybliżenia (głowa — środek uszu, tułów od środka barków, punkty MediaPipe zamiast środków stawów) opisane na ekranie i w `docs/06-analiza-ruchu.md` (5b).
* Testy: `analiza-ruchu.test.ts` (+11: masy modeli = 100%, przykład z pracy Xc 3,69 / Yc 4,84, strona podwójnie i niezależność od zgadywanej strony, środek uda 40,95/36,12%, nad stopą w obie strony, między stopami, obciążenie, filtr — stała / 1 Hz / 12 Hz / bez przesunięcia / luki, całe nagranie, JSON i CSV). Przegląd ruchu (+16, sztuczny przysiad z boku i z przodu): prośba o model, modele, „nad stopą” z lewą stroną podwójnie, symbol i droga na obrazie, wykres, kolumna „ŚC”, K ≠ M, obciążenie bez masy i z masą (środek wyżej), bez wygładzania, przełącznik, CSV, powrót z zapisu, telefon i iPad, „między stopami” z przodu.
* Tego samego dnia, trener: „nie widzę środka ciężkości na nagraniu” — przełącznik był zaznaczony, ale model (płeć) wybiera się w panelu niżej i nic o tym nie mówiło. Teraz przy przełączniku „środek ciężkości” stoi wyraźny przycisk „wybierz płeć osoby →” (przewija do panelu, podświetla go i ustawia kursor na liście modeli; to samo po zaznaczeniu przełącznika bez modelu), a po wyborze — nazwa modelu z „zmień”. Przegląd ruchu +3.

**113. Cofnięcie zrobionej serii w aplikacji klienta — 23.10.2026.**

Trener (zrzut z prowadzonego treningu: A1 i A2 z „✓”, „Ta seria jest już zrobiona — możesz ją poprawić”): „chciałbym, żebyśmy dodali możliwość cofania serii — tutaj mi pokazuje, że już mam zrobioną część serii z tego dnia treningowego, ale zaznaczyłem je przypadkiem”.

* Przy zrobionej serii, pod „↩ Wróć do…”, przycisk „↺ Cofnij — ta seria nie była zrobiona”. Najpierw okienko „Cofnąć tę serię?” z nazwą ćwiczenia, numerem serii i tym, co zniknie (np. „wpisane 90 kg × 6 powt.”, ocena) — „Cofnij serię” / „Zostaw”.
* Po cofnięciu: seria wraca do niezrobionych i stoi na ekranie z „Zakończ serię”; znika znacznik na mapie dnia i w liczniku „zrobione”; jej kilogramy i powtórzenia znikają też u trenera (lista serii bez niej), ocena tej serii — z oceną tygodnia, jeśli to ona ją ustaliła — i korekta następnej serii. Przy TOP SECIE — jego ciężar i ocena. Zakończony trening zostaje zakończony. SW `trening-v93`.
* Przegląd klienta (+6): przycisk przy zrobionej serii, pytanie z wpisanymi liczbami, „Zostaw” niczego nie zmienia, cofnięta seria na ekranie i licznik o jeden mniej, liczby znikają u trenera, ponowne zrobienie zapisuje serię i prowadzi dalej.

**114. Analiza ruchu: środek ciężkości obok filmu, kąty w najgłębszym punkcie, pełne nazwy — 23.10.2026.**

Trener: „segment »Środek ciężkości« dajmy bliżej samego ekranu z nagraniem, tak, żeby było możliwe obserwowanie jednocześnie nagrania i wykresu. W »Powtórzeniach« są maksymalne kąty i to jest okej, ale w pracy magisterskiej sczytywałem zakresy w stawach w najgłębszym momencie przysiadu — możemy też dodać coś takiego, bez usuwania tego, co już mamy? Możemy też dostosować nazwy — zamiast »stopa« zgięcie grzbietowe stawu skokowego”.

* Panel „Środek ciężkości” na górze prawej kolumny, obok filmu (wykres na wysokości filmu); w jednej kolumnie — zaraz pod filmem i przełącznikami (CSS: kolumny `display: contents`, kolejność). Obciążenie zwinięte z opisem w nagłówku, „wygładzanie” pod wykresem, opis metody pod „Jak to jest liczone”.
* Tabela powtórzeń: wiersz z czasami („Powtórzenie 1 · ruch · w dół · w górę”), pod nim „największe w ruchu” i „w najgłębszym punkcie” (klatka z biodrem najniżej — `najglebszaKlatka`); biodro względem kolana, rozstaw kolan do stóp i środek ciężkości z tej klatki, wiersz przenosi do niej. Osiem kolumn zamiast dwunastu — tabela mieści się obok filmu na laptopie i na iPadzie bez przewijania w bok.
* Pełne nazwy: zgięcie kolana / biodra, zgięcie grzbietowe stawu skokowego (też w tabeli kątów i na wykresie), pochylenie tułowia, biodro względem kolana, rozstaw kolan do stóp; opis pod tabelą tłumaczy oba wskaźniki.
* Testy: `analiza-ruchu.test.ts` (+1: najgłębsza klatka). Przegląd ruchu (+10): panel obok filmu na szerokim ekranie i pod filmem w jednej kolumnie (telefon, iPad), układ i nazwy tabeli, tabela bez przewijania, wiersz → klatka z biodrem najniżej, kąty „w najgłębszym punkcie” zgodne z tabelą kątów tej klatki, obciążenie zwinięte i opis w nagłówku. Próg przerwy przy 15 kl./s poprawiony na ≤ 1,5 kroku (dopuszczalne z założenia).

**115. Analiza ruchu: punkt sztangi do badania high bar / low bar — 24.10.2026.**

Trener (badanie do doktoratu: przysiad high bar bez wskazówki, high bar ze wskazówką, low bar, kamera z boku): „rozbuduj moduł analizy ruchu o punkt sztangi, który zastąpi obecne liczenie obciążenia w punkcie barku… narzędzie musi odróżnić high bar od low bar”. Szczegóły: `docs/06-analiza-ruchu.md`, 5c; instrukcja dla trenera: `docs/instrukcja-badania-sztanga.md`.

* Punkt sztangi: koniec gryfu zaznaczony na klatce 1 przed analizą („Przysiad ze sztangą”, lupa przy przeciąganiu) albo po niej; śledzony w tym samym przejściu co MediaPipe, bez bibliotek — wzór obrazu (NCC) albo kolorowa naklejka. Pewność w każdej klatce, „?” poza wynikami. Poprawka na dowolnej klatce = punkt kontrolny, śledzenie liczy się od niego do następnego (przejście przez film bez MediaPipe), cofnięcie poprawki, „następna klatka „?””, „Śledź od nowa”.
* Obciążenie „sztanga — punkt na obrazie” (domyślne, gdy jest punkt sztangi); barki i dłonie zostają. Trzy wyniki osobno — ciało, sztanga, układ (ciało + sztanga) — w px i % stopy, surowo i po tym samym filtrze; na filmie trzy znaki z drogami, na wykresie trzy linie, pas śródstopia 40–60% (do zmiany) na filmie i w tle wykresu.
* Tabela „Środek ciężkości i sztanga w powtórzeniach”: na początku, najdalej w stronę palców w zejściu (z klatką), w najgłębszym punkcie, zakres przód–tył (cały, w dół, w górę), czas w śródstopiu; „i” z dymkiem przy każdej nowej mierze.
* Zapis: JSON wersja 2 (punkt sztangi w każdej klatce, ustawienia śledzenia i pasma, kod osoby, warunek; wersja 1 otwiera się jak dotąd), CSV klatek — nowe kolumny na końcu, nowy CSV powtórzeń (powtórzenie × wynik × seria). Nazwy plików z kodu osoby i warunku. Wersja narzędzia (`0.2.0+commit`, `GET /api/wersja`; commit zapisywany przy wdrożeniu) i parametry analizy w każdym pliku — do zamrożenia na badanie, gdy trener powie.
* Testy: `analiza-ruchu.test.ts` (+17: śledzenie znacznika w obu trybach, zasłonięcie, punkty kontrolne, środek układu ręcznie, high vs low bar, miary i % w śródstopiu, stary plik wersji 1, zapis i CSV, wersja narzędzia). Przegląd ruchu (+36): sztuczny film z ffmpeg (znacznik na znanym torze) — zaznaczenie przed analizą z lupą, śledzenie ≤ 2 px, poprawka i jej cofnięcie, naklejka, analiza z pliku bez filmu; trzy wyniki, legenda, wykres z pasmem, tabela miar, dymki, CSV powtórzeń, JSON z wersją; telefon i iPad bez przewijania w bok.

**116. Ćwiczenie tylko do tego planu, poprawka perspektywy gryfu, bez imion klientów w repozytorium — 27.10.2026.**

Trener: „dodaj poprawkę perspektywy i usuń imiona klientów. Poza tym chciałbym możliwość wpisywania ćwiczeń do planu treningowego jednorazowo — wpisuję dane ćwiczenie do tego planu, który tworzę, ale nie dodaje się ono do bazy ćwiczeń”.

* **Ćwiczenie tylko do tego planu:** w liście przy pozycji „＋ Ćwiczenie tylko do tego planu…” (obok „＋ Własne ćwiczenie do bazy…”); to samo okienko z polem „Tylko w tym planie — nie dodawaj do bazy ćwiczeń”. Zaplecze: własne ćwiczenie z `jednorazowe` i `planId` — w katalogu silnika jak każde (ciężar, telefon, eksport, import), ale konsola nie podsuwa go na liście ani w wyszukiwarce innych planów (poza tym, w którym już stoi — np. następny cykl), asystent AI go nie zna. Ta sama nazwa i ustawienia w planie innej osoby — to samo ćwiczenie; inne ustawienia — odmowa z powodem. Odznaczenie przy poprawce przenosi je do bazy. Plan musi być tego trenera.
* **Poprawka perspektywy** w analizie ruchu: odległość kamery i długość gryfu → punkt sztangi przesunięty z końca gryfu na jego środek, `x' = c + (x − c)·(D − L/2)/D`; wyniki sztangi i układu po poprawce, punkt w klatkach jak na obrazie; kropka środka gryfu na filmie; parametry w JSON i na końcu CSV; przypomnienie przed zapisem. `docs/06-analiza-ruchu.md` 5c, instrukcja badania — krok z pomiarem i wpisaniem odległości.
* **Czas klatki z obrazu:** przejście przez film czasem dostawało obraz następnej klatki z czasem poprzedniej (punkt sztangi i sylwetka o klatkę za późno, ok. co trzeci przegląd). Czas bierze się teraz z `VideoFrame`, przeskoczona klatka dopełnia się jak zgubiona. Przy okazji niestabilne sprawdzenie zwinięcia „Punktów na obrazie” w przeglądzie (przeładowanie przed zapisem w pamięci przeglądarki).
* **Imiona klientów** z dokumentacji, komentarzy, testów i narzędzi zamienione na zmyślone (np. „Zofia K”, „Marek Nowak”), imię trenera — na „trener”. Testy sprawdzają to samo (polskie znaki, literówka w imieniu, kolejność). W starych wersjach w historii repozytorium imiona dalej są — do decyzji trenera.
* Testy: `cwiczenia-wlasne.test.ts` (+5), `ai.test.ts` (+1), `analiza-ruchu.test.ts` (+3). Przegląd ekranów (+6): dwie pozycje na liście, okienko z polem, zapis z planem, dopisek i ✎, nowy cykl bez tego ćwiczenia na listach i w wyszukiwarce. Przegląd ruchu (+4, razem 110): przypomnienie, prośba o odległość, poprawka według wzoru, kropka w miejscu ze wzoru. Przegląd ekranów — razem 224.

**117. Baza ćwiczeń w konsoli — przeglądanie i poprawianie każdego ćwiczenia — 27.10.2026.**

Trener: „zrób tak, żebym miał możliwość dostępu do całej bazy ćwiczeń tak po prostu, a nie tylko podczas wybierania ćwiczenia do planu, i zrób tak, żebym miał możliwość edytowania każdego ćwiczenia z bazy”.

* **Ekran „Baza ćwiczeń”** (przycisk na ekranie głównym): cała baza — arkusz, własne, biblioteki — z szukaniem jak w wyszukiwarce przy planie, filtrem kategorii i źródła (także „Poprawione przez Ciebie”, „Do weryfikacji”, „Tylko do planów”), po 100 na raz; bez słów najpierw Twoja baza, potem biblioteki. ▶ filmy, ✎ poprawka, „＋ Własne ćwiczenie” bez planu.
* **Poprawka każdego ćwiczenia** — to samo okienko co przy własnym. Ćwiczenie z arkusza albo biblioteki: zapis jako poprawka w bazie danych konsoli (`cwiczenie_poprawka`, schemat v13; tylko pola różne od plików — reszta dalej idzie za plikami), `katalog.ustawPoprawki` przy starcie i po każdej zmianie, więc plan, telefon, eksport i import widzą ćwiczenie poprawione; znaczek „poprawione”, w okienku „W plikach bazy: …” i „Przywróć oryginał”; „Sprawdzone” zdejmuje „do weryfikacji”. Okienko mówi, w ilu planach stoi ćwiczenie (i ile z nich wysłanych). Zapis bez różnic zdejmuje poprawkę. Nazwa musi być wolna w całym katalogu.
* Zaplecze: `PUT /api/cwiczenia/{id}`, `DELETE /api/cwiczenia/{id}/poprawka`, `GET /api/cwiczenia/{id}/uzycie`; lista ćwiczeń przeliczana po poprawce. Katalog silnika: `ustawPoprawki`, `oryginal`, `bazaTrenera` z poprawkami (generator widzi poprawioną kategorię).
* Testy: `baza-cwiczen.test.ts` (8: poprawka nazwy i coeff z oryginałem na liście, w planie i na telefonie, ile planów, tylko różnice, biblioteka i „sprawdzone”, odmowy, restart, przywrócenie; katalog z poprawkami), migracja (v13). Przegląd ekranów (+17, razem 241): przycisk, licznik i „pokaż więcej”, kolejność, filtry, szukanie, okienko z liczbą planów, poprawka i znaczek, oryginał i przywrócenie, „sprawdzone”, telefon i iPad bez wystawania, powrót.

**118. Progresja w grupach i guma do wyboru przy każdym ćwiczeniu — 27.10.2026.**

Trener (ze zrzutem listy progresji w okienku „Własne ćwiczenie do bazy”): „uporządkuj jakoś te metody progresji — przykładowo nie mam opcji do wybrania przy tym ćwiczeniu, które chcę zrobić z gumą”.

* **Lista progresji w trzech grupach:** Kilogramy (kg z 1RM, dodatkowy ciężar, ręczne), Guma — opór dobiera klient (rosną powtórzenia; guma jako pomoc, np. podciąganie; guma na czas; powtórzenia ustalasz sam), Bez obciążenia (masa ciała, asysta, czas, dystans). Pod listą zdanie, co wybrana progresja robi w planie i na telefonie; skok tylko przy kilogramach.
* **Guma wskazana wprost:** dotąd wychodziła wyłącznie z nazwy („band”) albo sprzętu. Teraz pole `guma` w ćwiczeniu — przy własnych i jako poprawka ćwiczeń z bazy (dopisanie albo zdjęcie). Zapisuje się tylko wtedy, gdy mówi co innego niż nazwa i sprzęt; `zGuma` bierze je przed nazwą, ale nie przed kilogramami. Na liście bazy i w wyszukiwarce „guma (masa ciała)”.
* Testy: silnik `guma.test.ts` (+1), `cwiczenia-wlasne.test.ts` (+2: zapis z nazwą i bez, kilogramy; w planie i na telefonie „guma”), `baza-cwiczen.test.ts` (+1: guma przy ćwiczeniu z pliku dopisana i zdjęta). Przegląd ekranów (+4, razem 245): trzy grupy, zdanie pod listą i brak skoku, zapis i wiersz bazy, ponowne otwarcie.

**119. Plan po angielsku — pole przy linku dla klienta — 27.10.2026.**

Trener: „dodaj mi opcję przed wysłaniem linku z planem do klienta, żeby oznaczyć dany plan na anglojęzyczny — wtedy, jeżeli to zaznaczę, cały plan z linku ma być przetłumaczony na język angielski”.

* **Konsola:** w okienku „Link dla klienta” pole „Plan po angielsku” (plan z ekranu planu; z kartoteki — plan, który klient widzi). Pod nim teksty trenera, których nie zna żaden słownik — linie rozgrzewki i polskie nazwy ćwiczeń — do wpisania po angielsku albo z propozycją AI (zapis dopiero po sprawdzeniu). Zmiana języka nie jest zmianą planu: bez wersji roboczej, bez zmiany znacznika; nowy cykl przejmuje język i tłumaczenia.
* **Serwer:** schemat v14 (`plan.jezyk`, `plan.tlumaczenia_json`), `GET/PUT /api/plany/{id}/jezyk`, `POST /api/plany/{id}/tlumacz` (propozycje AI, bez nazwiska klienta, nic nie zapisuje). Widok telefonu: `jezyk: "en"`, nazwy ćwiczeń i linie rozgrzewki podmienione (tylko całe napisy, tylko w tych polach), karta filmu z nazwą angielską; komunikat „trener przygotowuje plan” też po angielsku.
* **Telefon:** `angielski.js` — słownik całych zdań i wzory zdań z liczbami; tłumaczy gotowy ekran (także dorysowywany) i okienko potwierdzenia, przecinek dziesiętny na kropkę. Wczytuje się tylko przy planie po angielsku — polska aplikacja bez zmian. Imię klienta nietłumaczone. Powrót do polskiego przeładowuje stronę. Service worker `trening-v94` (z angielską instrukcją — `v95`).
* Testy: `plan-po-angielsku.test.ts` (9: teksty trenera, propozycje AI bez nazwiska i bez zapisu, zapis bez ruszania planu, widok telefonu, odmowy, nowy cykl i komunikat między cyklami, powrót do polskiego, podmiana tylko w nazwach, sprawdzanie tłumaczeń), migracja (v14). Przegląd klienta (+12, razem 271): audyt słownika na całej polskiej aplikacji (brak tłumaczeń; bez zmian tylko nazwy, rozgrzewka, liczby), strona główna, tydzień i dzień, dzień treningu z rozgrzewką i „Last time (W1)”, panel serii, karta filmu, serie maksymalne, telefon bez przewijania w bok, powrót do polskiego. Przegląd ekranów (+5, razem 250).

**120. Instrukcja dla klienta po angielsku — 27.10.2026.**

Trener: „tak, zrób instrukcję po angielsku”.

* **Strona `/instrukcja/en`:** tłumaczenie polskiej instrukcji (film, prezentacja PDF, osiem kroków ze zrzutami, częste pytania), pasek „← Back to your plan”. Zrzuty, film i PDF nagrane z prawdziwej aplikacji na planie po angielsku („John Example”) — `npm run instrukcja -- en` zapisuje je do `public/instrukcja/en/`, polskich nie rusza; plansze filmu po angielsku (`PLANSZE_EN`).
* **Gdzie trafia klient:** aplikacja przy planie po angielsku prowadzi „How to use the app” (karta na górze i „More”) do `/instrukcja/en`; okno „Link dla klienta” po zaznaczeniu „Plan po angielsku” podaje adres angielskiej instrukcji, po odznaczeniu — polskiej.
* Testy: `plan-po-angielsku.test.ts` (+1: strona po angielsku bez polskich napisów, wszystkie zrzuty, film i PDF z folderu `en`, polska pod starym adresem). Przegląd klienta (+1, razem 272), przegląd ekranów (+1, razem 251).

**121. Mobilność stawów — siedem nowych kategorii, ćwiczenie w kilku kategoriach — 27.10.2026.**

Trener: „czy możemy dodać nowe kategorie dla ćwiczeń mobility? Każdy staw żeby miał swoją kategorię i do niej przypasowane ćwiczenia — Spine, Shoulder, Elbow, Wrist, Hip, Knee, Ankle mobility. Jeżeli jakieś ćwiczenie spełnia warunki dla obu kategorii, może pokazywać się w obu — Front foot elevated split squat będzie Lower push i Ankle mobility, Dumbbell flys — Upper push horizontal i Shoulder mobility”.

* **Silnik:** `KATEGORIE` = 9 z BAZY + 7 mobilności (`KATEGORIE_MOBILNOSCI`); `kategorieDodatkowe` w ćwiczeniu („także w”); `wKategorii` — lista w slocie, generator „do pustych” i kontrola szkieletu liczą też dodatkowe. Ciężar, stres, arkusz i eksport — z kategorii głównej. Szkielet AI zostaje przy kategoriach siłowych.
* **Dane:** `silnik/narzedzia/mobilnosc.py` — reguły na nazwach, powtarzalne. 288 mobilizacji i rozciągań z bibliotek: staw jako kategoria główna (dotąd kategoria umowna, „do weryfikacji”; dawna zostaje w `kategoria_umowna`), kolejne stawy jako „także w”. Ok. 85 ćwiczeń siłowych z dużym zakresem ruchu (rozpiętki, pullover, deficit push-up, FFE split squat, cossack, ATG, sissy, reverse nordic, pistol, overhead squat, Jefferson curl…) — mobilność jako „także w”, kategoria z arkusza bez zmian. Celowo bez RDL, good morning i wykroków bocznych. Zasady: `docs/dane/zasady-klasyfikacji.md`.
* **Konsola:** kategorie mobilności w szkielecie wiersza, liście, wyszukiwarce i filtrze bazy (z kategoriami dodatkowymi; w wierszu „Lower push + Ankle mobility”); okienko ćwiczenia — kategorie w grupach „Siła” i „Mobilność stawów” i pola „Także w kategoriach” (własne i poprawki ćwiczeń z bazy; bez pola w zapisie — zostają, jakie były).
* Testy: silnik `mobilnosc.test.ts` (5: lista kategorii, przykłady trenera, każda kategoria ma ćwiczenia, spójność danych i BAZA z kategoriami z arkusza, kontrola szkieletu i poprawka), `cwiczenia-wlasne.test.ts` (+1), `baza-cwiczen.test.ts` (+1). Przegląd ekranów (+5, razem 256).

**122. Ćwiczenia na czas — sekundy w planie i u klienta, ocena zmienia czas — 27.10.2026.**

Trener (przy „Wall drill calf izo hold s/l”): „w ćwiczeniach tego typu powinienem mieć możliwość wpisania konkretnego czasu, a klient — ilości sekund, jakie udało mu się utrzymać. Przyciski za łatwe / za trudne powinny też dostosowywać czas: przy 5 s »za trudne« daje 4 s, przy 45 s — 40 s; wartość skaluje się z tym, jak duża będzie zmiana”.

* **Silnik:** `silnik/src/czas.ts` — przy progresji „czas” liczba powtórzeń to sekundy; `krokCzasu` (najmniejszy z 1/2/5/10/15/30/60 s, który ma co najmniej 10 % czasu), `czasPoOcenie` (krok po kroku, 1–600 s). Ocena klienta zmienia czas w kolejnych tygodniach, także wpisany przez trenera (bez deloadu). „±” i automat przyjmują do 600 s.
* **Konsola:** pole powtórzeń w wierszu z jednostką „s” i podpowiedzią; „±” pyta o sekundy; „Zrobione: 45 s”; granica serii 0–600.
* **Aplikacja klienta:** kolumna „Czas” bez ciężaru, pole sekund w panelu, „Następna seria: 40 s (o 5 s krócej)”, propozycja w kolejnej serii, opis w „Jak trenować”; tłumaczenia w `angielski.js`; service worker `trening-v96`.
* Testy: silnik `czas.test.ts` (4: kroki, czas po ocenie, plan po ocenach, „±” do 600 s). Przegląd klienta (+6, razem 278), przegląd ekranów (+2, razem 258).

**123. Uwaga trenera do ćwiczenia — 30.10.2026.**

Trener: „dodaj mi możliwość wpisywania uwag do wybranych ćwiczeń — w konsoli trenera ma być możliwość dopisania uwagi do ćwiczenia, i jeżeli taka uwaga została dopisana przy powiedzmy ćwiczeniu C2, to i na liście wyświetlanej, i w panelu ma być ona widoczna — może nie od razu, ale w formie rozwijanej, żeby nie zajmowała dużo miejsca”.

* **Plan:** `SlotPlanu.uwaga` (tekst, do 500 znaków — `ksztalt-planu.ts`), jedna na cały cykl. Silnik jej nie liczy. Przechodzi z ćwiczeniem przy ▲▼ (`/przenies`) i do nowego cyklu; 🗑 i wyczyszczenie pozycji ją zdejmują. Wersja robocza: „Dzień 1 C2: … — uwaga dla klienta” na liście zmian.
* **Konsola:** 💬 w wierszu (obok ▶ i 🗑, w pustym wierszu niewidoczny), okienko z polem na kilka wierszy, „Zapisz” / „Usuń uwagę” / „Anuluj”; pierwsza linijka uwagi pod nazwą ćwiczenia, ucięta, nie rozpycha tabeli.
* **Aplikacja klienta:** widok telefonu niesie `uwaga` wiersz po wierszu; zwinięte „▸ 💬 Uwaga trenera” pod nazwą na liście, w panelu serii i przy TOP SECIE; stan rozwinięcia wspólny dla listy i panelu, przetrwa przerysowanie. Plan po angielsku: linie uwagi w tekstach do tłumaczenia (`tekstyTrenera`, „Uwaga · dzień 1 C2”), podmieniane jak rozgrzewka; „Coach's note” w słowniku. Service worker `trening-v97`.
* Testy: `uwaga-do-cwiczenia.test.ts` (8: kształt planu, lista zmian, tłumaczenie; trasy — widok telefonu, odmowa za długiej, czekanie na „Zatwierdź”, plan po angielsku, ▲▼). Przegląd klienta (+5, razem 283), przegląd ekranów (+4, razem 262; telefon i iPad oglądane już z uwagą w wierszu).

**124. Plyometria — nowa kategoria ćwiczeń — 30.10.2026.**

Trener: „dodajmy jeszcze kolejną kategorię ćwiczeń i pasujące do niej ćwiczenia — Plyometria, gdzie będą wszystkie ćwiczenia plyometryczne typu np. skoki”.

* **Silnik:** `KATEGORIA_PLYOMETRII` w `KATEGORIE` (po siłowych, przed mobilnością) — 17 kategorii. Zawsze jako dodatkowa: kategoria główna zostaje, bo z niej arkusz 5.18 i szkielet asystenta.
* **Dane:** `silnik/narzedzia/mobilnosc.py` liczy teraz wszystkie kategorie dodatkowe (sekcja 3 — plyometria): 212 ćwiczeń z rodzajem „plyometria” z bibliotek, 8 z BAZY trenera (skok, plyo, slam piłką w nazwie), 13 kompleksów ze skokiem — razem 233. Kondycja i dwubój celowo poza. Mobilność bez zmian (sprawdzone porównaniem plików). Reguły w `docs/dane/zasady-klasyfikacji.md`.
* **Konsola:** Plyometria w szkielecie wiersza, liście, wyszukiwarce i filtrze bazy; okienko ćwiczenia — grupa „Plyometria” w kategoriach i pole w „Także w kategoriach”; wyszukiwarka zna „plyo / plyometr / pliometr”.
* Testy: silnik `plyometria.test.ts` (4: miejsce na liście, BAZA trenera, biblioteki i wyjątki, kontrola szkieletu), `mobilnosc.test.ts` (17 kategorii). Przegląd ekranów (+3, razem 265: filtr — 233 ćwiczenia, Box jump „Lower push + Plyometria”, okienko).

**125. ✎ przy każdym ćwiczeniu w wierszu; SL Glute Bridge ISO Band Hip Flexion na powtórzenia — 30.10.2026.**

Trener (zrzut wiersza z „10 s”): „to ćwiczenie akurat powinno być na powtórzenia, a nie na czas — popraw i dodaj mi możliwość edytowania wszystkich ćwiczeń tak, jak mogę edytować te swoje, poprzez kliknięcie ikony długopisu przy nich w konsoli trenera”.

* **Dane:** EX-2579 SL Glute Bridge ISO Band Hip Flexion — progresja „czas” → „masa ciała” (z gumą; ocena klienta zmienia liczbę powtórzeń). Testy `guma.test.ts` i `api-klienta.test.ts` (guma na telefonie) poprawione.
* **Konsola:** ✎ w wierszu przy każdym ćwiczeniu, nie tylko własnym — to samo okienko co na ekranie „Baza ćwiczeń”; ćwiczenie z arkusza albo biblioteki dostaje poprawkę (obejmuje każdy plan z nim, „Przywróć” wraca do oryginału). Na iPadzie przyciski przy ćwiczeniu schodzą linijkę niżej, zamiast wypychać tabelę.
* Testy: przegląd ekranów (+1, razem 266).

**126. ▲▼ przenosi „G”, „S”, „R”, „±”, „↗” i TOP SET razem z ćwiczeniem — 30.10.2026.**

Błąd: `/przenies` zamieniał tylko ćwiczenie, kategorię, tygodnie i uwagę. Trasa powstała 16.08.2026, przed przyciskami przy wierszu, i nikt ich do niej nie dopisał — zostawały na starym wierszu. „R” na B1 po przestawieniu B1 w górę liczyło ciężar ćwiczeniu, które weszło na jego miejsce; „↗” wyłączone po przestawieniu nie wracało do stanu wyjściowego, bo ten stan został gdzie indziej; wersja robocza pokazywała przy obu ćwiczeniach „ustawienia”, których nikt nie zmieniał. Celowe to nie było: „G” od 16.10.2026 nie zależy od pozycji (`bojGlownySlotu`), a 🗑 zdejmuje wszystkie te pola razem z ćwiczeniem.

* **Serwer:** `trescA`/`trescB` w `/przenies` niosą też `bojGlowny`, `bojSilowy`, `trybCiezaru`, `przesunieciePowtorzen`, `przedRpeRosnacym`. Mapa pozycji wersji roboczej (`przestaw`) bez zmian — lista zmian porównuje ćwiczenie z tym samym ćwiczeniem u klienta, więc teraz mówi samo „przestawione”.
* **TOP SET:** wskazuje ćwiczenie pozycją (`topSety[].slotPositionId`) i tak samo zostawał na miejscu — stawał przed ćwiczeniem, które weszło, i liczył się z jego 1RM. `/przenies` zamienia pozycje we wszystkich wpisach TOP SETU, także wyłączonych (ponowne „T” przywraca RPE tygodni zapisane przy ćwiczeniu); dzień bez zmian. `podsumujZmiany` porównuje TOP SETY na pozycjach klienta (`naKlienta`), żeby samo przestawienie nie wychodziło jako „Plan: TOP SETY”.
* Testy: `przestawienie-wierszy.test.ts` (3: każdy przycisk zmienia liczby w planie hipertroficznym; ▼ i ▲ — pola przy ćwiczeniach, TOP SET przy hip thruście, Lp. na miejscu, liczby każdego ćwiczenia z TOP SETEM jak przed przestawieniem; lista zmian bez „ustawień” i „TOP SETÓW”), `wersja-robocza.test.ts` (+2). Przegląd ekranów bez zmian (262).

**127. Wykres stresu w cyklu — 30.10.2026.**

Trener: „dodaj do konsoli trenerskiej jakieś dane albo jakiś wykres, który pokazuje stres, jaki ktoś ma w planie treningowym — jak on rośnie itp.”.

* **Konsola, karta „Obciążenie” przy planie:** wykres słupkowy (SVG, bez bibliotek) — słupek na tydzień T1–T6 i tygodnie po cyklu (bledsze), w słupku stres centralny i obwodowy, nad nim zmiana wobec poprzedniego tygodnia w %, w tle pas normy tygodniowej (12–18 × dni), obrysowany tydzień otwarty w tabeli. Przełącznik: całość / przysiad / m. ciąg / wycisk. / wiosł. / core. Pod wykresem zdanie: T1 → T6 w % i liczbach, szczyt (gdy nie w T6), deload wobec T6, tygodnie ponad i poniżej normy. Dymek nad słupkiem — liczby. Liczby z silnika (`bilans`), konsola tylko rysuje.
* Testy: przegląd ekranów (+2, razem 268; przyciski przełącznika ≥ 24 px na telefonie i iPadzie).

**128. Plan cofnięty do szkicu znika z telefonu — 01.11.2026.**

Trener (zrzut z banerem „Trener przygotowuje nowy plan” nad starym planem): „po tym, jak zmienię status z »wysłany« na »szkic«, chcę, żeby klient tracił widok tego planu całkiem, a nie że ma do niego dostęp cały czas”.

* **Aplikacja klienta:** gdy serwer mówi „czeka na plan”, telefon najpierw wysyła kolejkę (oceny i serie z odbytego treningu dochodzą do trenera), potem kasuje zapamiętany plan i pokazuje tylko „Cześć …! Trener przygotowuje Twój plan…”. Baner nad starym planem usunięty (HTML i słownik). Bez sieci klient dalej widzi plan z pamięci — telefon nie wie jeszcze, że plan cofnięto. Service worker `trening-v98`.
* Testy: przegląd klienta, sekcja 18 — plan znika, zapamiętany widok skasowany, zaległa ocena u trenera, po ponownym wysłaniu plan wraca (razem 282).

**129. Serie jednego ćwiczenia zawsze po kolei przy przeskakiwaniu — 06.11.2026.**

Trener (zrzuty B1 i B3): „na górnej karcie B1 i B3 mają 1/3, a po wejściu w panel w jednym jest seria 1 z 3, a w drugim 2 z 3 — pojawia się przy przeskakiwaniu po ćwiczeniach w różnej kolejności”.

* **Przyczyna:** po skoku do innego ćwiczenia „dalej” szło w kolejności superserii od miejsca skoku — do B1 seria 2, choć B1 seria 1 była niezrobiona. Klient robił serię 2 jako pierwszą, kafelek mówił „1/3”, a panel potem wracał do „seria 1 z 3”.
* **Aplikacja klienta:** `najwczesniejszaSeria` — gdy następny krok to seria ćwiczenia, które ma wcześniejszą niezrobioną serię, panel idzie do niej. Licznik na kafelku i numer serii w panelu znaczą zawsze to samo. Service worker `trening-v99`.
* Testy: przegląd klienta (+1, razem 283) — skok do B2 w drugiej rundzie, po nim B1 seria 2 (nie 3), kafelki 1/3 i 2/3.

**130. Nazwa planu — 06.11.2026.**

Trener (zrzut „Wymaga uwagi” z „Klient 2.0”): „dodasz mi możliwość edytowania nazwy planu?”.

* **Plan:** nowe pole `tytul` (do 60 znaków). Nie `nazwa` — tę każdy plan ma od założenia (imię klienta z tamtego dnia) i po zmianie imienia klienta udawałaby nazwę planu. Trasa `PUT /api/plany/:id/nazwa` zapisuje w planie trenera i w wersji klienta naraz — bez wersji roboczej i bez „Zatwierdź” (to opis dla trenera, nie zmiana treningu). Puste pole zdejmuje nazwę. Nowy cykl przejmuje nazwę z poprzedniego.
* **Konsola:** „✎ nazwa planu” w nagłówku planu; nazwa obok „Klient N.0” w nagłówku, na liście cykli klienta, w „Wymaga uwagi” i w wyborze poprzedniego cyklu. Klient w aplikacji jej nie widzi.
* Testy: `nazwa-planu.test.ts` (3: bez nazwy, zapis bez wersji roboczej + lista i kartoteka, odmowa za długiej i zdjęcie nazwy). Przegląd ekranów (+1, razem 269).

**131. Nazwa planu zastępuje „Klient N.0” — 06.11.2026.**

Trener (zrzut listy cykli z „2.0 · Klient” i „1.0”): „od razu niech się zmienia np. na 1.0, jak w tym przypadku, bez zachowywania poprzedniej wersji”.

* **Konsola:** nazwa planu (`tytul`) stoi **zamiast** „Klient N.0” — w nagłówku planu, na liście cykli, w „Wymaga uwagi”, w wyborze poprzedniego cyklu i w okienku resetu. ✎ przy nagłówku; okienko podsuwa nazwę, którą widać; puste pole albo wpisana nazwa domyślna — z powrotem „Klient N.0”. Numer cyklu w bazie (`wersja`) się nie zmienia — kolejność cykli i „Nowa wersja” liczą się jak dotąd.
* Testy: przegląd ekranów (+1, razem 270: nazwa zamiast „Klient N.0”, puste pole wraca do domyślnej).

**132. Inny ciężar w środku cyklu liczy się z ciężaru, przy którym klient został — 12.11.2026.**

Trener (bench D1, T4 107,5 × 3, zrobione 105 i cztery serie po 103): „robiłem na 103 kg, bo było za ciężko — mimo że wpisałem tak wszystkie serie, kolejny tydzień pokazuje mi 110 kg, więc chyba nie przeliczyło się poprawnie po moich korektach”.

* **Przyczyna:** plan się przeliczył, ale z **najcięższej** serii (105 × 3 → 1RM ok. 125,7 → T5 110). Pozostałe cztery serie po 103 nie miały wpływu.
* **Serwer:** do zmiany 1RM w środku cyklu (`kalibracja.ts`) idzie teraz `seriaRobocza` — ciężar zrobiony w największej liczbie serii, przy remisie późniejszy (rozgrzewanie się kończy się ciężarem roboczym), powtórzenia najwięcej przy nim. Najcięższa seria zostaje tam, gdzie chodzi o siłę: `ciezarWykonany` i propozycja 1RM na kolejny cykl. W przykładzie trenera T5 107,5 i T6 110 (było 110 i 115 przy 1RM z 105).
* Testy: `kalibracja.test.ts` (+2: wybór serii roboczej, przykład trenera). Przegląd klienta bez zmian (283).

**133. Inny ciężar w TOP SECIE liczy kolejne TOP SETY; „Ostatnio” przy TOP SECIE — 12.11.2026.**

Trener (TOP SET przysiadu: plan 125 kg, zrobione 130, w kolejnym tygodniu 127,5): „mimo iż zrobiłem większy top set, nie aktualizuje to kolejnych tygodni — poprawmy albo chociaż dodajmy informację, ile kg było w poprzednich tygodniach w top setach”.

* **Silnik:** TOP SET liczy się od ostatniego innego ciężaru klienta z wcześniejszego tygodnia (to samo ćwiczenie): kg × % 1RM tego tygodnia / % 1RM tamtego, zaokrąglone do skoku (`zTopSetuKlienta`). Np. 130 kg przy RPE 8 → kolejny przy RPE 8,5 ok. 132,5. Serie robocze bez zmian (decyzja z 02.10.2026). Sama ocena TOP SETU dalej nic nie liczy.
* **Aplikacja klienta:** przy TOP SECIE (lista i panel) „Ostatnio (T2): 130 kg” — ciężar klienta albo z planu, gdy dzień był domknięty; gdy dzisiejszy ciężar idzie od TOP SETU klienta — dopisek „dziś policzone od Twojego TOP SETU 130 kg”. Podpowiedź: „Inny ciężar policzy kolejne TOP SETY, serii roboczych nie zmienia”. Tłumaczenia; service worker `trening-v100`.
* Testy: silnik `kilka-top-setow.test.ts` (+1), przegląd klienta (+1, razem 284).

**134. Analiza ruchu: udo względem poziomu, opis pozycji w dole, dół przysiadu w CSV — 13.11.2026.**

Trener: „czy możemy wnioskować o głębokości przysiadu na podstawie ustawienia biodra względem kolana? Czy analiza umożliwia zarejestrowanie, w którym momencie przysiad był najniższy, i opisanie jakoś tej pozycji?” — po odpowiedzi: „zrób punkty 1, 2 i 3”.

* **Udo względem poziomu** (`udoDoPoziomu`, stopnie): 0° = równolegle, + = biodro poniżej kolana; nowa kolumna tabeli powtórzeń obok „biodro względem kolana” (% uda). `klasaGlebokosci`: poniżej równoległej / równolegle (±5°, `PROG_ROWNOLEGLEJ_ST`) / powyżej równoległej.
* **Opis słowny** (`opisDolu`): wiersz „W dole: …” pod każdym powtórzeniem — głębokość, kąty kolana, biodra, stawu skokowego i tułowia w najgłębszej klatce, z boku kolano względem palców (% długości stopy), z przodu rozstaw kolan do stóp. Tylko liczby, bez ocen.
* **CSV powtórzeń:** 16 nowych kolumn (czasy zejścia i wstawania, udo do poziomu, biodro względem kolana, głębokość słowem, kąty w dole i największe, kolano do palców, rozstaw kolan, opis) w każdym wierszu powtórzenia; bez środka ciężkości — wiersz na powtórzenie (przycisk widoczny także wtedy).
* Testy: `analiza-ruchu.test.ts` (kąt, klasy, zdanie, kolumny CSV), przegląd ruchu (+2, razem 112).

**135. Ćwiczenia naprzemienne — powtórzenia łącznie, zawsze parzyste — 20.11.2026.**

Trener: „gdy ćwiczenie jest robione naprzemiennie — w T1 robię 12 powtórzeń na przemian, a w T2 muszę zrobić 14, żeby strony były symetryczne — licznik przeskakuje z 12 na 13, co w tego typu ćwiczeniach nie ma sensu”. Decyzje: liczba łącznie, nieparzyste w górę, „alternating” z bibliotek to naprzemienne, nie jednostronne.

* **Silnik:** `Cwiczenie.naprzemienne`; `parzystePowtorzenia` — po progresji, ocenach i wpisie trenera nieparzyste w górę (13 → 14), ponad tabelę %1RM w dół (15 → 14). Ocena przy masie ciała o 2. Stres z łącznej liczby, jak dotąd.
* **Dane:** `generuj-dane.py` — „alternating”, „alt.”, „naprzemiennie” w nazwie: 125 ćwiczeń (4 z BAZY trenera: Arnold press, DB bench, DB OHP, incline DB press — dotąd jednostronne). Jednostronne bez nich: 36 w BAZIE.
* **Konsola:** „⇄” w liście, wyszukiwarce i bazie; przy polu powtórzeń „7/str.” i podpowiedź; w okienku ✎ kratka „Naprzemienne” (wyklucza „Jednostronne”); legenda. Poprawka i własne ćwiczenie bez pola — wartość zostaje.
* **Aplikacja klienta:** „naprzemiennie, 6 na stronę” przy liczbie powtórzeń; przypomnienie przy nieparzystej liczbie w panelu (bez blokady); korekty po ocenie o 2. Tłumaczenia; service worker `trening-v101`.
* Testy: silnik `naprzemienne.test.ts` (4), `jednostkowe.test.ts` (36 jednostronnych + 4 naprzemienne); konsola `baza-cwiczen.test.ts` (+1); przegląd ekranów (+1, razem 271), przegląd klienta (+3, razem 287).

**136. Rampa zwinięta; odstęp „Zamknij” w oknie konsoli — 20.11.2026.**

Trener (zrzuty): „popraw to, że tutaj te przyciski nachodzą na siebie” (okno „Link dla klienta”) i „to warm up ramp zrób, żeby nie pokazywało się od razu, ale działało jak to z RPE — wyjściowo schowane i można sobie to otworzyć”.

* **Aplikacja klienta:** „Rozgrzewka rampą” jako zwinięte „▸” (jak „Co to jest RPE?”) — na liście, w panelu serii i przy TOP SECIE; rozwinięta zostaje rozwinięta przy przerysowaniu. Service worker `trening-v102`.
* **Konsola:** „Zamknij” pod przyciskami okna z odstępem; przyciski okna zawijają się zamiast nachodzić.
* Testy: przegląd klienta (+1, razem 288: rampa zwinięta, dotknięcie rozwija), przegląd ekranów bez zmian (271).

**137. Profil klienta — zakładki Teraz · Dziennik treningów · Historia — 20.11.2026.**

Trener: „lepiej, żeby analiza każdego klienta była osobno po wejściu w niego w konsoli trenera — klienci mają swoje panele/profile, gdzie widoczne są ich plany treningowe, analiza dotychczasowych planów i treningów, zebrane w przejrzystej i spójnej formie” — „tak, zrób to z zakładkami”.

* **Teraz:** cykle (Otwórz, Nowa wersja); bieżący cykl (nazwa, tydzień cyklu, realizacja tydzień po tygodniu, „Otwórz plan”); ciężary inne niż w planie (ponad 2%, po ćwiczeniu) i 1RM zmienione serią z treningu (przed → po); oceny klienta razem i przy ćwiczeniach; wykres stresu (ten sam co przy planie); uwagi do ćwiczeń. Bez aktywnego planu — najnowszy cykl z wpisami.
* **Dziennik treningów:** trening = cykl × tydzień × dzień, od najnowszego, przez wszystkie cykle (do 80); domknięty / zaczęty, liczba ocen „za trudne / za łatwe” i innych ciężarów; po rozwinięciu każde ćwiczenie: serie klienta, plan tego tygodnia, ocena, TOP SET, znacznik „lżej / ciężej”.
* **Historia:** 1RM przez cykle (z małą linią trendu), obciążenie, wzorce ruchu, frekwencja, waga.
* **Kod:** `konsola/profil-klienta.ts` (`dziennikTreningow`, `terazKlienta`, `roznicaCiezaru`) — w kartotece (`/api/klienci/:id`) pola `teraz`, `dziennik`, `normy`. `wykresStresu` i `rysujRealizacje` w konsoli przyjmują dane z zewnątrz (plan albo profil).
* Testy: `profil-klienta.test.ts` (3), przegląd ekranów (+1, razem 272; telefon i iPad z nowym ekranem bez wystających elementów).

**138. Profil klienta: dwie zakładki — Plany i Analiza — 20.11.2026.**

Trener: „oddzielmy jednak te panele, gdzie jest bieżący cykl treningowy, od tego, gdzie jest cała analiza — Dziennik treningów / Historia / Analiza to wszystko ma być jedną zakładką, a drugą jest ten bieżący plan, to miejsce, gdzie je rozpisuję, tak jak do tej pory”.

* **Plany** (domyślna): lista cykli — Otwórz, Nowa wersja, usuń — jak przed profilem.
* **Analiza:** bieżący cykl (realizacja, ciężary i 1RM), dziennik treningów, 1RM przez cykle; z boku oceny, stres w bieżącym cyklu, uwagi do ćwiczeń, obciążenie, wzorce ruchu, frekwencja, waga.
* Przegląd ekranów: kontrola profilu przepisana na dwie zakładki (razem 272).

**139. Analiza klienta: ciężary i 1RM opisane słowami — 22.11.2026.**

Trener (zrzut „T5: 105,0 × 3 · 126,0 → 120,3 kg”): „wytłumacz mi, co tu widzę — ten zapis cyfr”, potem „możesz zmienić”.

* Karta „Ciężary i 1RM w bieżącym cyklu”: nazwa w pierwszej linijce, opis w drugiej — „1 z 5 treningów lżej niż plan”, „T5: zrobione 105 kg × 3 → 1RM 126,0 → 120,3 kg (−4,5%), od T5 do końca cyklu”, „T1: ćwiczenie bez 1RM — z serii 35 kg × 12 ustalone 1RM 56 kg”. Mieści się na telefonie.

**140. Liczba tygodni planu: od 4 do 12 — 22.11.2026.**

Trener: „dodaj mi możliwość zmiany ilości tygodni w planie w konsoli trenera — zarówno nowe plany, jak i edytowanie aktualnych”. Decyzje: 4–12 tygodni; progresja w blokach po 3 tygodnie; arkusz tylko przy 6 tygodniach.

* **Gdzie:** pole „Tygodnie” w formularzu nowego planu i „Liczba tygodni” na pasku ustawień planu (obok zakładek tygodni). U wysłanego planu zmiana czeka na „Zatwierdź” jak każda inna („Plan: liczba tygodni”).
* **Progresja:** blok I (T1–T3) jak T1–T3 szablonu, każdy następny blok jak T4–T6: T7–T9 z RPE o 0,5 wyżej, T10–T12 o 1,0 (najwyżej 10; dwubój +2 % 1RM na blok). Krótszy cykl ucina (4 tygodnie = T1–T4 jak dotąd). „Trzymaj z bloku” niesie ciężar z pierwszego tygodnia bloku (T8/T9 z T7). Oceny klienta i TOP SET klienta liczą się przez cały cykl. „Wpisz progresję”, „»”, „±”, „↗” (RPE 7,5 → 10 rozłożone równo na wszystkie tygodnie) i podmiana ćwiczenia obejmują wszystkie tygodnie planu.
* **Deload i maksy:** po ostatnim tygodniu roboczym — deload „jak ostatni tydzień, RPE o 1 niżej”; na ekranie T(N+1) i T(N+2).
* **Skrócenie niczego nie kasuje:** wpisy z ucinanych tygodni zostają w bazie i wracają po wydłużeniu; konsola pyta, gdy klient już coś w nich wpisał.
* **Arkusz:** szablon trenera ma zakładki T1–T6, więc przy innej długości „Eksportuj arkusz” pokazuje wyjaśnienie zamiast pliku (serwer: 409).
* **Dane:** pole planu `tygodni` (pusto = 6). Klucze tygodni bez zmian dla T1–T6, deloadu (7) i maksów (8); T7–T12 to klucze 9–14 — stare wpisy klientów niczego nie tracą. Mapowanie w `silnik/src/tygodnie.ts`.
* Testy: silnik `liczba-tygodni.test.ts` (14), konsola `liczba-tygodni.test.ts` (8), przegląd ekranów (+4). Aplikacja klienta: napis na koniec cyklu z liczbą tygodni (po angielsku też), SW `trening-v103`.

**141. Analiza ruchu: „Przełącz kamerę” naprawdę przełącza — 22.11.2026.**

Trener: „jak wejdę w »Nagraj kamerą«, to opcja »Przełącz kamerę« nie działa, bo mam cały czas tylko przednią kamerkę pokazaną i nie da się włączyć tylnej”.

* Przyczyna: przełącznik prosił przeglądarkę tylko o kierunek (`facingMode`), a część telefonów i iPadów to pomija i daje zawsze tę samą kamerę.
* Teraz: przełączenie wybiera konkretną kamerę z listy urządzeń — z przedniej tylną (po nazwie, pierwszą — zwykle główny obiektyw), z tylnej przednią; gdy nazwy nic nie mówią, następną. Wybrana kamera zostaje przy kolejnym „Nagraj kamerą”. Gdy przeglądarka widzi tylko jedną kamerę — komunikat zamiast cichego braku zmiany.
* Przegląd ruchu: telefon z dwiema kamerami, który pomija `facingMode` — przednia → tylna → przednia (+1).
* Liczba tygodni (pkt 140): trener zostawia przy dwuboju +2 % 1RM na blok.

**142. Nagłówek konsoli: Baza ćwiczeń, Analiza ruchu i Wyloguj jako wyraźne przyciski — 22.11.2026.**

Trener: „popraw mi przyciski Baza ćwiczeń, Analiza ruchu i Wyloguj, tak żeby były bardziej widoczne i wyglądały profesjonalnie”.

* Zamiast bladych linków — przyciski z ikoną i ramką (42 px wysokości), po najechaniu w kolorze akcentu; „Wyloguj” spokojniejszy, osobno, po najechaniu na czerwono. Adres konta w dymku zamiast w podpisie („Wyloguj (adres)” rozpychało nagłówek).
* Telefon: Baza ćwiczeń i Analiza ruchu obok siebie, równej szerokości, „Wyloguj” pod nimi na całą szerokość.

**143. „⏹ Zakończ cykl” — zakończenie cyklu z pominiętym treningiem — 23.11.2026.**

Trener: „zrobiłem wszystkie treningi poza drugim w 5. tygodniu i już go nie zrobię — chciałbym mieć opcję, żeby zakończyć cały cykl bez wypełniania tego ostatniego treningu; zdarza się, że jeden trening zostanie pominięty, a mimo to chciałbym zakończyć cykl”.

* Konsola: przycisk „⏹ Zakończ cykl” w nagłówku wysłanego planu (to samo co status „zakończony”, który dotąd prawie nic nie zmieniał). Pyta, mówiąc, ile treningów jest za klientem i ile zostanie pominiętych. Realizacja: „… · cykl zakończony, 1 pominięty”. Klient z zakończonym cyklem nie woła o uwagę. Cofnięcie: status „wysłany”.
* Telefon: zamiast „Następnego treningu” baner „Cykl zakończony — Trener zakończył ten cykl. Za Tobą 9 z 10 treningów, 1 pominięty…”, niezrobione treningi z przerywaną ramką i znaczkiem „pominięty”. Wpisy zostają; zaległy zapis z kolejki telefonu dalej dochodzi. Po angielsku też. SW `trening-v104`.
* Testy: `zakonczenie-cyklu.test.ts` (3).

**144. Klient sam kończy cykl w aplikacji — 23.11.2026.**

Trener: „czy klient może sam zakończyć cykl bez wypełnionych wszystkich treningów?” — po dwóch wariantach do wyboru: „dodajmy drugi sposób [klient kończy sam], ale przy kończeniu musi wyskakiwać pytanie o potwierdzenie, żeby ktoś nie zrobił tego przypadkiem”.

* Telefon: pod listą tygodni „Nie zrobisz już pozostałych treningów? — Zakończ cykl” (tylko gdy cykl trwa i coś zostało). Okienko „Zakończyć cykl?” — ile za klientem, ile będzie pominiętych, że trener zobaczy, że cofnąć może tylko trener; „Tak, zakończ cykl” / „Nie, wracam do planu”. Potem baner „Zakończyłeś ten cykl…” i treningi „pominięty”, jak po zakończeniu przez trenera. Działa z kolejką bez zasięgu. Po angielsku też. SW `trening-v105`.
* Serwer: `POST /api/klient/:token/koniec` — tylko wysłany plan; drugi raz bez zmian. Baza w wersji 15: `plan.zakonczony_przez_klienta` (kiedy); powrót do „wysłany” gasi znacznik.
* Konsola: na liście „Wymaga uwagi” na samej górze „sam zakończył cykl dziś (9 z 10 treningów) — czas na nowy plan” (aż trener wyśle kolejny plan); w Realizacji „cykl zakończył klient, 1 pominięty”. Cofnięcie: status „wysłany”.
* Testy: `zakonczenie-cyklu.test.ts` (+4, razem 7), migracja (+1).

**145. Analiza klienta: 1RM na starcie planu → najwyższy szacowany z treningów — 23.11.2026.**

Trener (o linijce „T5: zrobione 105,0 kg × 3 → 1RM 126,0 → 120,3 kg”): „wolałbym, żeby w tamtym miejscu był zapis, który porównuje, jaki miałem 1RM w danym ćwiczeniu na początku planu, a jaki mam aktualnie, i z czego to zostało wyliczone — z której serii z którego tygodnia albo np. z top setu — po prostu najwyższy szacowany wynik”.

* Karta „Ciężary i 1RM w bieżącym cyklu”, w miejsce „1RM zmienione serią z treningu”: przy każdym ćwiczeniu „126,0 kg → 131,5 kg (+4,4%)” i pod spodem źródło — „z TOP SETU T3: 122,5 kg × 1 @ RPE 8”, „z serii T3: 70 kg × 10 @ RPE 8, ocena „za łatwe””, „z tygodnia maksów (T8): 130 kg × 1”; gdy plan liczy już od innego 1RM (zmiana w środku cyklu) — „· plan liczy teraz od 120,3 kg”.
* Szacunek z każdej serii z ciężarem (RPE z planu tego tygodnia, ocena przesuwa je o 1 — jak w propozycjach 1RM), z TOP SETU z ciężarem klienta i z tygodnia maksów (1 × 1 = 1RM). Dwubój nie (RPE to tam tylko odpowiednik %). Na starcie: 1RM obowiązujące w T1; ćwiczenie, któremu 1RM ustaliła dopiero seria — „bez 1RM na starcie”.
* Najwyższy szacunek nie zmienia planu — plan dalej liczy się jak dotąd (kalibracja, propozycje 1RM z mediany).
* Kod: `terazKlienta` → `oneRMCwiczen` (zamiast `zmiany1RM`). Test: `profil-klienta.test.ts` (+1).

**146. Analiza klienta: 1RM z treningów bez RPE — pierwszy trening → najwyższy — 23.11.2026.**

Trener (o „129,0 kg → 129,0 kg (±0,0%)”, gdzie oba 129 wyszły z RPE): „możemy zrobić tak, żeby do wyliczeń maxów w tych podsumowaniach nie uwzględniać RPE? Jeżeli na początku robiłem 100 × 4, a na końcu 105 × 3, to z tego porównuj maxa — chyba że z top setu wyszło więcej, to wtedy top set”.

* Zamiast pkt 145: seria liczy się tak, jakby szła do upadku (tabela przy RPE 10: 3 powt. = 94,5 %, 4 = 91,5 %), oceny klienta nic nie zmieniają; TOP SET z ciężarem klienta i maksy (1 powtórzenie) — ciężar wprost. 100 × 4 → 109,3 kg, 105 × 3 → 111,1 kg.
* „na początku” — najlepszy wynik z pierwszego tygodnia, w którym ćwiczenie ma serie; „najwyższy” — z całego cyklu. Pod spodem: „na początku T1: 100 kg × 4 · najwyższy T5: 105 kg × 3” (albo „TOP SET T3: …”, „maksy T8: …”; „najwyższy już na początku — …”, gdy to ta sama seria). 1RM z planu (serie maksymalne, zmiany w środku cyklu) nie miesza się już z tym porównaniem.
* Test: `profil-klienta.test.ts` (przepisany).

**147. Karta „Ciężary i 1RM w bieżącym cyklu” — dwa osobne bloki — 23.11.2026.**

Trener: „te dwie sekcje bardzo zlewają się ze sobą i są mało przejrzyste — popraw”.

* Dwa bloki z własnym nagłówkiem i jednym zdaniem opisu, rozdzielone grubszą linią; 1RM najpierw.
* **1RM z treningów:** wiersz na tle — nazwa, „NA POCZĄTKU 109,3 kg / T2: 100 kg × 4” → „NAJWYŻSZY 115,0 kg / TOP SET T5: 115 kg × 1” i zmiana w kolorowym znaczniku (zielony w górę, czerwony w dół). Telefon: nazwa nad liczbami.
* **Inny ciężar niż w planie:** nazwa i znaczniki „lżej · 1 z 5” (bursztynowy) / „ciężej · 2 z 5” (niebieski).

**148. Analiza: panele zwijane, wyjściowo zwinięte; „Progress 1RM w bieżącym cyklu” — 23.11.2026.**

Trener: „dodaj możliwość zwijania poszczególnych paneli w analizie — wyjściowo wszystkie mają być zwinięte i pokazują się dopiero, jak kliknę np. »Ciężary i 1RM w bieżącym cyklu« — swoją drogą zmieńmy ten tytuł na »Progress 1RM w bieżącym cyklu«”.

* Wszystkie panele zakładki Analiza (bieżący cykl, Progress 1RM, dziennik, 1RM przez cykle i karty z boku) startują zwinięte — widać same tytuły ze strzałką. Klik w tytuł (albo Enter / spacja) rozwija i zwija. Rozwinięte zostają rozwinięte przy kolejnym kliencie, do odświeżenia strony.
* „Ciężary i 1RM w bieżącym cyklu” → „Progress 1RM w bieżącym cyklu”.
* Przegląd ekranów: +1 (zwinięte na start, klik rozwija, Enter zwija).

**149. Więcej z liczenia stresu: ranking ćwiczeń, zaplanowany a zrobiony, skoki obciążenia — 23.11.2026.**

Trener: „czy możemy jakieś sensowne dane jeszcze wyciągnąć z naszego systemu liczenia stresu? może jakieś poszczególne o ćwiczeniach?”, potem „zrób punkty 1, 2 i 3”.

* **Stres ćwiczeń w cyklu** (Analiza, panel; przy planie karta „Stres ćwiczeń”, 8 pierwszych): udział każdego ćwiczenia w stresie całkowitym tygodni roboczych (pasek), wzorzec i ile z jego stresu to centralny, a ile obwodowy. `stresCwiczen` w `silnik/src/analiza-stresu.ts`.
* **Stres zaplanowany a zrobiony** (Analiza): ten sam `stresSlotu`, ale z serii klienta — każda seria z jego powtórzeniami, RPE z planu tego tygodnia przesunięte oceną (±1, jak przy 1RM); ocena bez serii albo domknięty dzień — jak w planie. Tylko odbyte treningi (tydzień w toku nie wygląda na niewykonany); deload tak, maksy nie. Cały cykl, tydzień po tygodniu (z liczbą treningów), ćwiczenie po ćwiczeniu; procent w znaczniku (< 85 % czerwony, > 115 % niebieski). `stresZrobiony` w `konsola/profil-klienta.ts`.
* **Skoki obciążenia** (Analiza; przy planie ostrzeżenie pod wykresem w „Obciążeniu”): stres tygodnia względem poprzedniego i względem średniej z 3 poprzednich — ⚠ przy wzroście o ponad 20 % albo ponad 1,3× średniej (jak stosunek obciążenia ostrego do przewlekłego — sygnał, nie norma); plan i — gdzie klient trenował — zrobione. `skokiStresu`.
* Nic z tego nie zmienia planu. Testy: silnik `analiza-stresu.test.ts` (2), konsola `profil-klienta.test.ts` (+2).

**150. Pasek ustawień planu uporządkowany — 23.11.2026.**

Trener (zrzut paska): „uporządkuj mi ten panel i popraw na bardziej profesjonalny”.

* Na górze osobny pasek z zakładkami tygodni (T1…, deload, maksy). Pod nim trzy grupy z nagłówkami: **Cykl** (liczba tygodni, start, status, po cyklu), **Progresja** (część planu, akcesoria domyślnie, wpisz progresję), **Ćwiczenia** (szablon, dobierz ćwiczenia).
* Pola w siatce, równej wysokości (36 px), etykiety zwykłą czcionką zamiast wersalików, krótsze podpowiedzi (pełny opis deloadu w dymku). Grupy obok siebie od 1100 px; na iPadzie i telefonie jedna pod drugą, pola w grupie obok siebie.
* Identyfikatory pól bez zmian — zachowanie konsoli to samo.

**151. Analiza: bez panelu „Stres zaplanowany a zrobiony” — 23.11.2026.**

Trener: „tę zakładkę możemy usunąć z analizy”. Panel zdjęty; stres zrobiony liczy się dalej (`stresZrobiony`) — do kolumny „Zrobione” w „Skokach obciążenia”.

**152. „1RM przez cykle” z treningów, bez RPE — 23.11.2026.**

Trener (zrzut „Barbell bench press 129 → 120,3 kg, −6,7%”): „to chyba jest nieaktualne, bo jest ten problem z RM w bench press, o którym pisaliśmy”.

* Dotąd panel brał 1RM z planu na wejściu w cykl (T1), więc obniżka 1RM serią w środku cyklu (126 → 120,3) przeszła do kolejnego cyklu i wyglądała jak spadek siły; ćwiczenia z 1RM wpisanym raz stały na „0%”.
* Teraz ta sama miara co „Progress 1RM”: w każdym cyklu najwyższy szacunek z treningów — z ciężaru i powtórzeń, bez RPE; TOP SET i maksy ciężarem wprost. Cykl bez serii ćwiczenia nie ma punktu. W dymku przy wierszu: cykl po cyklu, wynik i z której serii.
* Kod: `szacunki1RM` (wspólne z „Progress 1RM”) i `oneRMPrzezCykle` w `konsola/profil-klienta.ts`; kartoteka — pole `sciezki1RM`. Test: `profil-klienta.test.ts` (+1). Ekran postępu klienta w telefonie bez zmian.

**153. Stres przy każdym ćwiczeniu w tabeli planu — 23.11.2026.**

Trener: „pamiętam z Excela, że miałem cyferki stresu do każdego ćwiczenia i mogłem z nich coś wywnioskować przy rozpisywaniu — przy wyciskaniu ok. 5,0 to już dosyć dużo, 4,5 jeszcze znośnie”, potem „dodaj liczbę stresu przy każdym ćwiczeniu w tabeli planu”.

* Kolumna „Stres” (była „stres t/c/p”, drobnym szarym pismem): stres całkowity ćwiczenia w wybranym tygodniu wyraźnie, pod nim centralny (c) i obwodowy (o). Ten sam wzór co w arkuszu; dymek z opisem przy nagłówku.
* iPad w pionie i telefon (tam kolumny nie ma): „stres 3,00” pod nazwą ćwiczenia.
* Stres na wzorzec ruchu w tygodniu — jak dotąd w karcie „Wzorce ruchu”.

**154. Stres przy połówkach RPE — sprawdzone; RPE spoza siatki nie daje już stresu 0 — 24.11.2026.**

Trener: „sprawdź, czy nasz licznik stresu w pojedynczym ćwiczeniu dobrze liczy wartości RPE z połówkami — np. RPE 7,5 — czy liczy jako 7 albo 8”.

* Sprawdzone: tabele stresu (całkowity, centralny, obwodowy) mają osobne wiersze co 0,5 RPE — 7,5 liczy się swoim wierszem (5 powt.: 7 → 0,6, 7,5 → 0,7, 8 → 0,8), nie jak 7 ani 8.
* Znaleziona pułapka: RPE spoza siatki (np. 7,3 wpisane ręcznie) dawało po cichu stres 0. Teraz stres bierze najbliższą połówkę (i całe powtórzenia), a konsola zapisuje wpisane RPE (ćwiczenie i TOP SET) zaokrąglone do 0,5. Tabela %1RM bez zmian — jak w arkuszu: spoza siatki „ustaw ręcznie”.
* Test: `analiza-stresu.test.ts` (+1).

**155. „👁 Otwórz plan” w nagłówku planu — 24.11.2026.**

Trener: „jak wchodzę w plan danego klienta z konsoli, żeby była też opcja »otwórz plan«, żebym mógł od razu do niego zajrzeć — aktualnie wchodzę w niego przez link dla klienta”.

* Przycisk obok „Link dla klienta”: nowa karta z planem tak, jak widzi go klient w telefonie (ten sam adres `/k/…`). Klient bez linku — link zakłada się w tle, karta otwiera się od razu (bez blokady wyskakujących okien). Przy szkicu pytanie, bo klient szkicu nie widzi.
* Przegląd ekranów: +1.

**156. Ćwiczenia, które klient już robił — przy rozpisywaniu i w profilu — 24.11.2026.**

Trener: „żeby w profilu klienta zapamiętywały się ćwiczenia, które już robił — jak robił Dumbbell row w jakimś cyklu, a ja mu wpiszę to do kolejnego w konsoli, to chcę, żeby mi się pokazywało, że już robił, i np. jakim ciężarem albo jaki 1RM”.

* **Plan:** na liście wyboru ćwiczenia ↺ przy tych, które klient robił w innych cyklach; po wybraniu pod nazwą „↺ robił w 1.0 · ostatnio 67,5 kg × 10 (1.0 T3) · 1RM ~89,4 kg”, w dymku: liczba treningów, serie ostatniego treningu z oceną, skąd najwyższy 1RM, 1RM w planie.
* **Profil → Analiza:** panel „Ćwiczenia, które robił” — wszystkie ćwiczenia z jego treningów, od ostatnio robionych: ostatni ciężar, 1RM z treningów, 1RM w planie, cykle.
* Liczone z wpisów klienta (to ćwiczenie, które faktycznie robił), 1RM jak w „Progress 1RM” (bez RPE); rozpisywany plan pominięty. `cwiczeniaKlienta` w `konsola/profil-klienta.ts`. Test: `profil-klienta.test.ts` (+1).

**157. Notatki i nagrania klienta przy ćwiczeniu, z komentarzem trenera — 29.11.2026.**

Trener: „opcja przy każdym ćwiczeniu, żeby klient mógł dopisać uwagi — w konsoli muszę widzieć, jakie notatki, przy jakim ćwiczeniu i w którym tygodniu”, potem „klienci mogliby dodawać nagrania siebie przy ćwiczeniu, a ja w konsoli mógłbym dodać komentarz / ocenić” — „wprowadźmy to z tymi zabezpieczeniami: włącznik przy kliencie — jak nie będzie działało, odznaczę i wszystko jak po staremu”.

* **Telefon:** pod ćwiczeniem zwinięte „📝 Twoja notatka (i nagrania)”. Notatka należy do tygodnia; w kolejnych telefon pokazuje ostatnią jako przypomnienie („Twoja notatka z tygodnia 1: …”), bez przełączników. Idzie kolejką, działa bez zasięgu; nie „zaczyna” treningu. Przy włączonych nagraniach: „🎥 Dodaj nagranie” (za pierwszym razem okienko: kto zobaczy, do 60 s, z boku, można usunąć), sprawdzenie długości i rozmiaru przed wysłaniem, pasek postępu; pod nagraniem ocena i komentarz trenera („Trener: △ do poprawy — …”), „Usuń nagranie”. Po angielsku też. SW `trening-v106`.
* **Konsola:** w profilu klienta „🎥 Nagrania: wł./wył.” (domyślnie wył.; wyłączenie chowa przycisk w telefonie, nagrania zostają). Analiza → „Notatki i nagrania klienta”: od najnowszych, przy każdym cykl · tydzień · dzień · Lp.; nagranie z odtwarzaczem, oceną („✓ technika OK” / „△ do poprawy”), komentarzem i „usuń”. W tabeli planu pod ćwiczeniem „📝 klient (T1): … · 🎥 2 · 1 bez komentarza”. „Wymaga uwagi”: „N nagrań czeka na Twój komentarz”.
* **Zabezpieczenia:** plik do 100 MB (`NAGRANIE_MAKS_MB`), wszystkie razem do 5000 MB (`NAGRANIA_LIMIT_MB`), na dysku musi zostać 2000 MB (`NAGRANIA_WOLNE_MB`) — inaczej odmowa z komunikatem, a reszta aplikacji działa dalej. Zapis strumieniem prosto na dysk, przerwany przy przekroczeniu (bez śladu). Odtwarzanie z `Range` (Safari). Pliki w `dane/nagrania/` (wolumen `dane`), bez kopii zapasowych bazy; sprzątanie plików po usuniętych planach przy starcie.
* **Dane:** baza w wersji 16 — `klient.nagrania`, tabele `notatka_klienta` i `nagranie`. Kod: `konsola/od-klienta.ts`. Testy: `od-klienta.test.ts` (6), migracja (+1).
* Dalej (do zrobienia później): odesłanie klientowi analizy ruchu z naniesionymi kątami i komentarzem głosowym.

> **Zrobione tego samego dnia:** punkt 160.

**158. Polityka prywatności w aplikacji klienta, z rozdziałem o nagraniach — 29.11.2026.**

Trener: „możesz dodać to [nagrania] w polityce prywatności?”. Polityki dotąd nie było.

* Strona `/prywatnosc` (bez logowania): kto jest administratorem, jakie dane, po co i na jakiej podstawie (umowa — plan i wpisy; zgoda — nagrania, wizerunek), nagrania (widzi tylko trener, nie są publikowane, analiza ruchu w przeglądarce trenera, „Usuń nagranie” = wycofanie zgody, przechowywane najdłużej do końca współpracy), notatki (prośba, by nie wpisywać danych o zdrowiu), hosting i asystent AI (bez imienia, notatek i nagrań), prawa (w tym skarga do PUODO), pamięć telefonu, YouTube przy filmach, link jak klucz.
* Dane administratora z `.env` na serwerze (`DANE_ADMINISTRATORA`, `KONTAKT_ADMINISTRATORA`, z ucieczką HTML) — w publicznym repozytorium ich nie ma; bez nich „Twój trener”. Instrukcja w `WDROZENIE.md`.
* Telefon: „Więcej → Prywatność”; w okienku przed pierwszym nagraniem „Szczegóły: Więcej → Prywatność.” SW `trening-v107`. Strona tylko po polsku.
* To wzór do przejrzenia z prawnikiem. Test: `od-klienta.test.ts` (+1).

**159. Nagrania usuwają się same po zakończeniu współpracy — 29.11.2026.**

Trener: „dodaj automatyczne usuwanie nagrań po zakończeniu współpracy. usuń ten napis na szaro”.

* Koniec współpracy = klient nie ma wysłanego planu i od 90 dni (`NAGRANIA_PO_DNIACH`) nic się u niego nie dzieje: ostatni trening, ukończony dzień, notatka, nagranie albo zmiana planu są starsze. Wtedy wszystkie jego nagrania znikają z dysku i z bazy. Serwer sprawdza to przy starcie i co 12 godzin. Wysłany plan chroni nagrania zawsze.
* Usunięcie klienta w konsoli kasuje pliki jego nagrań od razu (wcześniej dopiero przy następnym starcie).
* Polityka prywatności mówi to wprost; w konsoli pod „Nagrania (N)” podpowiedź o regule.
* Telefon: pole notatki bez szarej podpowiedzi „np. siedzisko na 4…”. SW `trening-v108`.
* Kod: `usunWygasleNagrania`, `usunNagraniaKlienta` w `konsola/od-klienta.ts`. Test: `wygasle-nagrania.test.ts` (2).

**160. Odpowiedź trenera na nagranie: zdjęcie z zaznaczeniami albo film z analizą i głosem — 29.11.2026.**

Trener: „możliwość w konsoli odsyłania zdjęć w odpowiedzi na nagranie klienta — zaznaczę, co robili źle czerwonymi liniami, a co dobrze zielonymi”, „opcja dodania filmu w odpowiedzi”, „możliwość podłożenia głosu pod analizę”, „pobranie całego filmu z zaznaczonymi kątami”.

* **Konsola, karta nagrania:** „✏️ Zaznacz na klatce” — zatrzymana klatka w rysowniku: kolory „źle” (czerwony) i „dobrze” (zielony), linia, strzałka, okrąg, odręcznie, cofnij (też Ctrl+Z), „Wyślij klientowi” albo „Pobierz”. „📎 Dodaj zdjęcie lub film” — dowolny plik (np. film pobrany z analizy). „🔬 Otwórz w analizie ruchu” — analiza od razu z tym nagraniem. Pod kartą „Twoja odpowiedź (N)” z podglądem i „usuń”. Odpowiedź liczy się jak komentarz („Wymaga uwagi” przestaje wołać).
* **Analiza ruchu, panel „Film i zrzut z analizą”:** „📷 Zrzut klatki z zaznaczeniami” (film + kąty, linie, środek ciężkości → rysownik), „🎬 Nagraj cały film z kątami” (od początku do końca, w tempie spod ▶︎), „● Nagrywam, sam steruję” (trener odtwarza, zatrzymuje, przewija, a nagranie leci do „Zakończ”), „🎙 z moim głosem” (mikrofon pod obraz). Wynik: podgląd, „⬇ Pobierz film”, a przy nagraniu klienta (`/ruch/?nagranie=<id>`) — „Wyślij klientowi”. Nagrywa przeglądarka (`captureStream` + `MediaRecorder`, MP4 albo WebM, do 1280 px, 4 Mb/s).
* **Telefon:** pod nagraniem „Od trenera:” ze zdjęciami (dotknięcie otwiera w pełnym rozmiarze) i filmami. Po angielsku też. SW `trening-v109`.
* **Serwer:** baza w wersji 17 — tabela `odpowiedz_nagrania`. Zdjęcie do 20 MB (`ODPOWIEDZ_ZDJECIE_MB`), film do 200 MB (`ODPOWIEDZ_FILM_MB`), najwyżej 10 przy nagraniu; liczą się do wspólnego limitu nagrań i wolnego miejsca. Znikają razem z nagraniem (także przy automatycznym usuwaniu po końcu współpracy i przy usunięciu klienta). Polityka prywatności o tym mówi.
* Kod: `public/rysownik.js`, `public/ruch/dla-klienta.js`, `od-klienta.ts`. Testy: `od-klienta.test.ts` (+1), `wygasle-nagrania.test.ts`, migracja; przegląd analizy ruchu (+11).

**161. Powiadomienia na telefon klienta i „Nowe od trenera” — 29.11.2026.**

Trener: „klient powinien dostawać powiadomienie o tym, że trener dodał komentarz do filmu itp.”.

* **Powiadomienie na telefon (Web Push):** komentarz, ocena, zdjęcie albo film trenera przy nagraniu → „Trener odpowiedział na Twoje nagranie” + ćwiczenie i tydzień (bez imienia, bez treści komentarza). Kilka zmian w ciągu 30 s (`POWIADOMIENIA_OPOZNIENIE_S`) = jedno powiadomienie; ten sam komentarz zapisany drugi raz — bez. Dotknięcie otwiera aplikację od razu na tym ćwiczeniu z rozwiniętą notatką (`/k/<token>?nagranie=<id>`). Po angielsku dla planów po angielsku.
* **Włączanie u klienta:** Więcej → „Powiadomienia” (stan: włączone / wyłączone / zablokowane / „na iPhonie najpierw dodaj aplikację do ekranu początkowego”) i jednorazowa propozycja pod nagraniem („🔔 Chcesz wiedzieć, kiedy trener odpowie?”). Android — w przeglądarce; iPhone/iPad — tylko z aplikacji dodanej do ekranu początkowego (iOS 16.4+).
* **„💬 Nowe od trenera”** na górze aplikacji — działa zawsze, także bez powiadomień: odpowiedź, której klient jeszcze nie oglądał, „Zobacz” prowadzi do ćwiczenia. Znika po obejrzeniu.
* **Konsola:** przy nagraniach „🔔 Klient ma włączone powiadomienia” albo „🔕 … zobaczy po otwarciu aplikacji”.
* **Serwer:** baza w wersji 18 — `klucz_vapid` (klucz serwera, tworzony raz) i `subskrypcja_push`. Szyfrowanie RFC 8291 i podpis VAPID na `node:crypto`, bez bibliotek. Adres subskrypcji tylko `https` ze znanych usług (Google, Apple, Mozilla, Microsoft) — link klienta nie może kazać serwerowi wysyłać pod dowolny adres. 404/410 z usługi kasuje subskrypcję. Kontakt w podpisie: `POWIADOMIENIA_KONTAKT` w `.env` (domyślnie adres projektu). Polityka prywatności: rozdział „Powiadomienia”. SW `trening-v110`.
* Kod: `konsola/powiadomienia.ts`. Test: `powiadomienia.test.ts` (8 — szyfrowanie odszyfrowane „telefonem”, podpis, lista usług, cała droga przez serwer).

**162. Nagrania z Androida (HEVC) — czarny obraz w konsoli; serwer przerabia na H.264 — 29.11.2026.**

Trener: klient wstawił nagranie z galerii (nie iPhone), „ja widzę czarny obraz”. Przyczyna: telefony z Androidem (np. Samsung) zapisują często HEVC (H.265), czasem 10-bit HDR; telefon je odtwarza, Chrome na komputerze nie — słychać dźwięk, obraz czarny (w przeglądarce `videoWidth` = 0).

* Serwer sprawdza każde nagranie (`ffprobe`) i jeśli obraz nie jest H.264 8-bit albo jest większy niż 1280 px — przerabia je w tle (`ffmpeg`: H.264 + AAC, dłuższy bok do 1280 px, `faststart`, niższy priorytet, jedno naraz). Oryginał znika, zostaje mniejsza kopia. To samo z filmami trenera w odpowiedzi (np. VP9 z Chrome — dla iPhone'a).
* Nagrania sprzed tej zmiany są niesprawdzone (baza v19, kolumna `sprawdzone`) — serwer przejrzy je po starcie, więc to, które już przyszło czarne, naprawi się samo.
* Konsola: przy nagraniu w trakcie przeróbki „⏳ Serwer przerabia to nagranie…”, a gdy przeglądarka nie pokazuje obrazu — wyjaśnienie.
* `ffmpeg` w obrazie Dockera (`Dockerfile`); bez niego (instalacja na komputerze) nic się nie przerabia, a konsola mówi, co zrobić. `NAGRANIA_BEZ_KONWERSJI=1` wyłącza przeróbkę.
* Kod: `konsola/konwersja-nagran.ts`. Test: `konwersja-nagran.test.ts` (3: HEVC 10-bit 1080p → H.264 720p z dźwiękiem; H.264 bez zmian; VP9 trenera → H.264).

**163. Suma stresu pod każdym dniem treningowym — 03.12.2026.**

Trener: „w konsoli trenera pod każdym dniem treningowym daj mi zsumowane wartości stresu, jakie są w tym dniu”. Pod tabelą dnia: „Stres dnia I — 9,00 · centralny 5,92 · obwodowy 10,88” dla wybranego tygodnia, z tych samych liczb co kolumna „Stres” (suma po ćwiczeniach). Widać też na telefonie i iPadzie, gdzie kolumny „Stres” nie ma.

**164. Zakończony cykl bez przypomnień — 05.12.2026.**

Trener: „plan 1.0 skończyłem, ale parę ćwiczeń pominąłem przez małą kontuzję — jeżeli cykl jest zakończony, nie powinno być już przypomnień”. Przy cyklu w statusie „zakończony” (lista cykli i lista klientów) zamiast „▲ treningi: 9 z 10 · 1 zaczęty · 15 dni temu — zapytaj, co się dzieje” jest spokojne „✓ cykl zakończony · 9 z 10 treningów” (pominięte w dymku). W Realizacji zakończonego cyklu znika też uwaga o treningach zaczętych bez domknięcia. „Wymaga uwagi” liczyło się już wcześniej tylko z planów wysłanych.

**165. Analiza biegu na bieżni — 05.12.2026.**

Trener: „narzędzie do przeprowadzania analizy biegu, które dobrze sprawdzi się na bieżni … nagrywam bieg i po nagraniu dodaję nagranie do profilu klienta albo tworzę nowego … zmiana prędkości (slow motion), strzałki zielone / czerwone … nałożenie naszego narzędzia dostosowanego do biegu … »podskakiwanie« biodra, czubka głowy — czy bardziej opada przy kontakcie lewej czy prawej nogi … środek ciężkości … normy … overstriding”.

* **Wejście:** konsola → „Analiza biegu” (nagłówek) = `/ruch/?tryb=bieg`: ćwiczenie „Bieg (bieżnia)”, kamera prosi o 120 kl./s, pola: wzrost (cm), prędkość bieżni (km/h), płeć (model środka ciężkości); „Jak nagrać bieg na bieżni”. Tempo odtwarzania od 0,1×. Zrzut z rysownikiem (czerwone / zielone) i film z kątami (z głosem) — jak przy nagraniach klientów.
* **Liczenie (`public/ruch/bieg.js`):** pierwszy kontakt i oderwanie każdej stopy (najniższy punkt stopy przy pasie bieżni), poprawka zamian lewa ↔ prawa noga; na każdym kroku: pięta przed linią pionu z bioder (cm), kąt goleni, kąt stopy, zgięcie kolana w kontakcie i największe w podporze, czas kontaktu, opadanie bioder / głowy / środka ciężkości po kontakcie. Całość: kadencja, długość kroku i współczynnik pionowy (z prędkością), podskakiwanie bioder / środka ciężkości / głowy, pochylenie tułowia, różnice L–P (kąty w °, reszta w %). Centymetry ze wzrostu: udo + podudzie ≈ 0,491 wzrostu (Drillis i Contini).
* **Normy (orientacyjne, ze źródłami):** podskakiwanie i współczynnik pionowy — progi Garmina (czujnik w pasie); kąt goleni i stopy w kontakcie — Souza 2016 (zasada) i liczby z badania 2D 2022; zgięcie kolana w kontakcie ok. 13° ± 4°, największe w podporze ok. 40–45° (normatywne 2D); kadencja — Heiderscheit 2011 (+5–10% zmniejsza obciążenie kolana); różnice L–P — próg umowny. Wskazówki nagrania: rozgrzewka 6–10 min, z boku, 120 kl./s, ≥ 7 kroków na nogę.
* **Ekran:** panel „Bieg” (tabela z oceną „w normie / na granicy / poza normą”, lewa vs prawa, wykres podskakiwania bioder, środka ciężkości i głowy z kontaktami L/P, lista kroków — klik przenosi do kontaktu), na obrazie linia pionu z bioder i pięta w kontakcie z odległością (kolor wg normy).
* **Zapis u klienta:** istniejący albo „➕ nowy klient…” (imię i nazwisko), notatka; na serwer idzie film (przerabiany na H.264) i podsumowanie. Profil klienta → Analiza → „Analizy biegu”: liczby, notatka, film, „🔬 Otwórz w analizie biegu” (`?bieg=<id>` — liczy od nowa, „Zaktualizuj wyniki w zapisie”), „usuń”. Po zapisie link „Otwórz profil klienta →” (`/?klient=<id>&zakladka=analiza`).
* **Serwer:** baza v20 — `analiza_biegu`; trasy `POST /api/analizy-biegu?klientId=|nowyKlient=`, `GET`/`PUT`/`DELETE /api/analizy-biegu/:id`, `GET …/film`. Limit filmu `ANALIZA_BIEGU_MB` (400). Usuwanie: z klientem, przy scaleniu idą do klienta docelowego, poza tym po `ANALIZY_PO_DNIACH` (365) bez aktywności i bez wysłanego planu. Polityka prywatności: „Nagrania wykonane przez trenera”.
* Testy: `analiza-biegu.test.ts` (10, sztuczny biegacz `narzedzia/sztuczny-bieg.ts`), `analizy-biegu.test.ts` (4), migracja; przegląd analizy ruchu (+10).

**166. „Wymaga uwagi”: nowe notatki klienta — 08.12.2026.**

Trener: „w sekcji »wymaga uwagi« informuj mnie też o tym, czy klient dodał sobie jakąś notatkę / nagranie”. Nagrania wołały już („N nagrań czeka na Twój komentarz”, dopóki nie ma komentarza, oceny albo odpowiedzi). Doszło „N nowych notatek od klienta” — notatki wpisane albo zmienione po ostatnim przejrzeniu. „Otwórz” przy takim powodzie prowadzi od razu do Analizy z rozwiniętym panelem „Notatki i nagrania klienta” (nowe z 🆕); rozwinięcie panelu oznacza je jako przejrzane i powód znika. Baza v21: `klient.przejrzane_od_klienta` (dotychczasowe notatki — przejrzane, żeby lista nie zalała trenera). Test: `od-klienta.test.ts` (+1).

**167. Odpowiedź trenera na notatkę klienta — 11.12.2026.**

Trener: „możemy dodać możliwość odpowiadania na komentarze / notatki klientów?”. W konsoli (profil → Analiza → „Notatki i nagrania klienta”) pod każdą notatką „Odpowiedz” / „Zmień odpowiedź” (pusta usuwa). Klient widzi „Trener: …” pod swoją notatką przy ćwiczeniu, kartę „💬 Nowe od trenera — Odpowiedź na Twoją notatkę” i — przy włączonych powiadomieniach — „Trener odpisał na Twoją notatkę” (bez treści; dotknięcie otwiera ćwiczenie). Zmiana notatki przez klienta nie kasuje odpowiedzi; usunięcie notatki — tak. Baza v22: `notatka_klienta.odpowiedz`, `odpowiedz_data`. Trasa `PUT /api/notatki`. Testy: `od-klienta.test.ts` (+1), `powiadomienia.test.ts` (+1). SW o wersję wyżej.

**168. Analiza ruchu: powiększony odtwarzacz; bieg — kontakt stopy metodą Zeni — 11.12.2026.**

Trener: „żeby dało się powiększyć obraz i nadal na powiększonym zatrzymywać / wznawiać / przeskakiwać klatka po klatce”.

* „⛶ Powiększ” (albo klawisz F) przy sterowaniu: film i sterowanie na cały ekran (pełny ekran przeglądarki, gdzie się da; na iPhonie warstwa na całe okno). Klatka po klatce, ▶︎/❚❚, suwak i tempo działają dalej, strzałki i spacja też; „✕ Zamknij” albo Esc wraca. Płótno ze szkieletem dopasowuje się samo.
* Bieg: na nagraniu z iPhone'a (pionowo, 30 kl./s) wyszło „pięta −30 cm za biodrami, goleń −50°” — za kontakt brana była tylna stopa tuż po oderwaniu (wysokość stopy nad pasem). Teraz pierwszy kontakt = pięta najdalej przed biodrami, oderwanie = palce najdalej za biodrami (Zeni i in. 2008, metoda z położenia punktów); kierunek biegu z ruchu stopy przy pasie.

**169. Pasek tygodni przyklejony u góry planu — 11.12.2026.**

Trener: „żeby ten panel z numerem tygodnia i przełącznikami zjeżdżał razem ze mną, jak scrolluję — łatwe śledzenie zmian pojedynczego ćwiczenia przy przeskakiwaniu przez kolejne tygodnie”. Pasek „Tydzień T1 … T6” wyszedł nad panel ustawień i trzyma się góry ekranu przez cały plan (z cieniem, gdy już stoi); zmiana tygodnia nie przewija strony. Prawa kolumna (wykres stresu) przykleja się pod nim, przewijanie do pola zostawia miejsce na pasek (`scroll-padding-top`), a okienka są nad nim. Na telefonie `overflow-x: clip` zamiast `hidden` — „hidden” na `body` psuł przyklejanie.

**170. Ustawienia planu wysuwane z przyklejonego paska tygodni — 12.12.2026.**

Trener: „na tym pasku, który zjechał ze mną w dół strony, opcja wysunięcia przycisków »cykl«, »progresja«, »ćwiczenia«”. Gdy pasek tygodni stoi u góry ekranu, ma przycisk „⚙ Cykl · Progresja · Ćwiczenia ▾”: panel ustawień wysuwa się pod paskiem (w jego miejscu zostaje odstęp tej samej wysokości — strona nie skacze), przewija się, gdy jest dłuższy niż ekran. Zamyka: ten sam przycisk, Esc, klik obok albo powrót na górę strony (wtedy panel i tak widać na swoim miejscu).

**171. Notatki klienta z numerem tygodnia pod ćwiczeniem w planie — 12.12.2026.**

Trener: „żeby w tym miejscu w konsoli dało się również odczytać notatkę klienta z informacją, w którym tygodniu ją dodał”. Zamiast „📝 1 notatka klienta” — każda notatka osobno: „📝 T3: treść” (z wybranego tygodnia pierwsza, „(ten tydzień)”, potem od najnowszej), „↩ odpisałeś”, gdy jest odpowiedź. Długa — dwie linijki, klik rozwija całą; nie rozpycha kolumny. Nagrania w osobnej linijce z tygodniami („🎥 1 nagranie (T2) · 1 bez komentarza”).

**172. Podmiana ćwiczenia „od T…” zmieniała wszystkie tygodnie — 12.12.2026.**

Trener: „aplikacja zapytała, od jakiego tygodnia ma się zmienić ćwiczenie (klientka zrobiła 4 tygodnie), zaznaczyłem od 5, a zmieniło się we wszystkich”. Przyczyna: wybór ćwiczenia zapisuje plan po 350 ms; gdy pytanie było otwarte dłużej, odpowiedź serwera podmieniała cały plan, a „Od T5” zmieniało już starą kopię pozycji, której nikt nie zapisywał. Poprawki: odpowiedź na pytanie szuka pozycji w aktualnym planie (także po pobraniu 1RM); odpowiedź serwera nie nadpisuje planu, gdy w międzyczasie czeka nowszy zapis (zmiana w trakcie zapisu nie ginie — dotyczy każdej edycji przy wolnym internecie); po „Od T…” od razu „zapisywanie…”. Przegląd konsoli czeka 1,5 s przed odpowiedzią (odtwarza sytuację trenera; bez poprawki — błąd).

**173. „✏️ Rysuj” przy sterowaniu filmem w analizie ruchu i biegu — 12.12.2026.**

Trener: „w analizie biegu chciałem takie narzędzia jak przy odpowiedzi na nagrania klientów — rysowanie kresek, strzałek”. Rysownik był tylko w panelu „Film i zrzut z analizą” niżej („📷 Zrzut klatki”). Teraz „✏️ Rysuj” stoi obok ▶︎ i „⛶ Powiększ”: zatrzymana klatka z kątami → czerwone / zielone linie, strzałki, okręgi, odręcznie → pobierz (albo wyślij klientowi przy jego nagraniu). Na powiększonym odtwarzaczu rysownik otwiera się w nim; Esc zamyka tylko rysownik. Obraz w rysowniku większy (do wysokości okna).

**174. Bieg: środek ciężkości bez pasa śródstopia — 12.12.2026.** W trybie „Bieg (bieżnia)” środek ciężkości to sam punkt z rzutem na podłoże: bez zielonego pasa śródstopia na obrazie, na wykresie i w legendzie, a pola ustawień pasa są ukryte (także po wczytaniu zapisanej analizy biegu). Przysiad i inne ćwiczenia bez zmian.

**175. Rysowanie na żywym filmie w analizie ruchu i biegu — 12.12.2026.** „✏️ Rysuj” przełącza kursor w tryb rysowania po filmie (czerwone/zielone linie, strzałki, okręgi, odręcznie, cofnij, wyczyść), a ▶︎, klatki, suwak, tempo i klawisze ← → spacja działają dalej — także na powiększonym odtwarzaczu. Kreski zostają na obrazie, aż się je wyczyści; rysują się na płótnie z kątami, więc trafiają do zrzutu klatki („📷 Zapisz klatkę”: pobierz / wyślij klientowi) i do nagrywanego filmu. Nowy film czyści kreski.

**176. Okno powiększenia („🔍 Lupa”) w analizie ruchu i biegu — 13.12.2026.** Przeciągnięty prostokąt na filmie (żółta przerywana ramka) pokazuje się obok w żółtym oknie w powiększeniu ~2,5×, na żywo przy ▶︎, klatkach i tempie, także na powiększonym odtwarzaczu i razem z rysowaniem. Obie ramki da się przesuwać i zmieniać im rozmiar (róg); ✕ albo drugi klik zamyka. Ramki rysują się na płótnie z kątami, więc trafiają do zrzutu klatki i nagrywanego filmu.

**177. „Punkty na obrazie” tuż pod filmem — 12.12.2026.** Panel wyboru punktów przeniesiony zaraz pod przełączniki filmu (przed panel biegu i „Film i zrzut”), na laptopie, iPadzie i telefonie.

**178. Prostsze panele „Bieg” i „Klatka” — 12.12.2026.** Bieg: podsumowanie w kafelkach (podskakiwanie bioder, środka ciężkości i głowy w jednym), tabela lewa/prawa z czterema najważniejszymi wierszami i „＋ więcej” na resztę, liczba kroków w nagłówku kolumn, a przy mniej niż 2 krokach na nogę różnice szare z uwagą „nagraj 10–20 s”. Klatka: opisy kątów w dymku i pod „Co oznaczają kąty”, przechył barków i bioder przy ujęciu z boku pod „＋ 2 kąty…”, współrzędne punktów zwinięte. Wszystkie dane zostają.

**179. Bieg bez sztangi — 12.12.2026.** W trybie „Bieg (bieżnia)” chowają się wszystkie elementy sztangi: „Zaznacz koniec gryfu”, śledzenie, poprawka perspektywy, „Jak nagrać i zaznaczyć sztangę”, opcja „sztanga” w miejscu obciążenia i podpowiedź o gryfie. Przy przysiadzie bez zmian.

**180. Bieg bez pól badania przysiadu — 12.12.2026.** W „Zapisie” trybu biegu nie ma „Kod osoby” i „Warunek” (high bar / low bar) ani przypomnienia o nich; pobieranie .json i .csv zostaje. Przy przysiadzie bez zmian.

**181. Trajektorie: pięty i palce stóp do wyboru — 12.12.2026.** Profil biegu rysował drogę pięty domyślnie, ale pięty nie było na liście, więc nie dało się jej odznaczyć. Na liście są teraz pięty L/P i palce stóp L/P, a każdy wybrany punkt spoza listy też się na niej pokazuje.

**182. Bieg: kadencja z ruchu bioder, kontakty z przedniej pięty, film sam się odświeża — 12.12.2026.** Na prawdziwym nagraniu (26 s, iPhone, 30 kl./s) wyszła kadencja 64 przy 11 krokach. Kadencja liczy się teraz z okresu podskakiwania bioder (autokorelacja, 100–260 kroków/min), a kontakty stóp służą do sprawdzenia; przy rozbieżności > 15% pojawia się uwaga, że wartości L/P są z mniejszej liczby kroków. Kontakty szukane na pięcie, która jest z przodu (niezależnie od tego, jak model nazwał nogi), kadencja zapasowa — z mediany odstępów. W profilu klienta karta analizy z filmem w przeróbce (HEVC → H.264) sprawdza co 15 s i sama podmienia film.

**183. Przesuwanie narysowanych kresek na filmie — 13.12.2026.** W trybie „✏️ Rysuj” chwyt za narysowaną kreskę, strzałkę, okrąg albo odręczny kształt przesuwa go w całości; chwyt za koniec linii lub strzałki zmienia tylko ten koniec (kierunek i długość). Kursor „rączka” nad kreską. „Cofnij” cofa też przesunięcia.

**184. Usuwanie pojedynczej kreski, dwukolorowy napis kontaktu i widełki norm — 13.12.2026.** Rysowanie na filmie: dotknięcie kreski zaznacza ją (biała poświata), „🗑 usuń zaznaczoną” albo Delete ją usuwa, „cofnij” przywraca. Napis przy pierwszym kontakcie: odległość pięty i kąt goleni mają osobne kolory, każdy wg swoich progów. Panel biegu: widełki zielone / pomarańczowe / czerwone dla pięty przed linią bioder (≤ 15 / 15–25 / > 25 cm) i kąta goleni (≤ 7 / 7–10 / > 10°). Progi stałe — nie zależą od wzrostu ani prędkości.

**185. Historia ćwiczenia w profilu klienta — 18.12.2026.** Nowa zakładka „Historia ćwiczenia”: wybór ćwiczenia (z liczbą cykli), kafelki 1RM w planie i najlepszego szacunku z treningów na cykl, wykres 1RM trening po treningu (1RM w planie — schodki; szacunek bez RPE; szacunek z RPE planu przesuniętym oceną), a pod nim cykle obok siebie — tydzień po tygodniu plan (serie × powtórzenia @RPE, ciężar i „skąd”: 1RM tygodnia × % z tabeli RPE × mnożnik z ocen → zaokrąglenie) i to, co klient zrobił (serie, data, lżej/ciężej, szacunek 1RM, ocena). Nazwy w „Ćwiczenia, które robił” i „1RM przez cykle” otwierają tę zakładkę. `historiaCwiczenia` i `cwiczeniaPlanow` w `profil-klienta.ts`, `GET /api/klienci/:id/cwiczenie/:cwiczenieId`.

**186. Sygnał z ciężaru bez podwójnego liczenia — 18.12.2026.** Seria cięższa niż w planie z założonymi powtórzeniami liczy się jak „za łatwe”, seria lżejsza (choćby ostatnia) — jak „za trudne”; przy obu decyduje późniejsza. Działa jak ocena (±5% od następnego tygodnia), gdy klient sam nie ocenił — ocena klienta wygrywa. Jeden sygnał na trening: większy ciężar w ostatniej serii i „za łatwe” to jeden wzrost. Gdy trening już zmienił 1RM w tę stronę (ciężar z większości serii inny niż w planie), mnożnik nie dokłada drugiego kroku (`wliczoneW1RM`). Pola `sygnalCiezaru` i `wliczoneW1RM` w tygodniu slotu (wpisy klienta — reset, wersja robocza, nowy cykl), `odczucieTygodnia` w silniku, `sygnalZSerii` w `kalibracja.ts`. Historia ćwiczenia pokazuje „≈ za łatwe / ≈ za trudne” i „w 1RM”. Działa dla treningów zapisanych od teraz.

**187. Dwubój: inny ciężar w środku cyklu zmienia 1RM — 18.12.2026.** Trener: Clean w T1 6 × 2 po 43 kg przy planie 39 kg, a T2 dalej 40 kg. Dwubój był wyłączony z przeliczania 1RM serią roboczą; teraz w środku cyklu działa jak przy innych bojach (pierwsza kalibracja bez 1RM — nadal tylko próbą pojedynczego). 1RM dokładnie z ciężaru i procentu (bez proporcji do zaokrąglonego ciężaru planu). Sygnał z ciężaru działa też przy dwuboju. Treningi zapisane wcześniej — bez zmian (trener ustawia 1RM ręcznie albo klient zapisuje serie ponownie).

**188. Sygnał z ciężaru: cięższa seria z mniejszą liczbą powtórzeń — 18.12.2026.** Liczy się jak „za łatwe” także wtedy, gdy powtórzeń jest mniej niż w planie, ale seria przeliczona na powtórzenia z planu (tabela RPE, RPE planu) daje więcej niż ciężar planu — np. 120 × 4 zamiast 100 × 5. Słabsza po przeliczeniu — nic.

**189. „⏹ Zakończ trening” w panelu prowadzenia — 18.12.2026.** Trener: kończenie treningu wymagało cofnięcia się z panelu, który liczy przerwy, do listy dnia. Przycisk stoi teraz pod panelem serii i pod przerwą; gdy zostały serie, okienko mówi ile i że ćwiczenia bez oceny zapiszą się jako „OK” („Zakończ trening” / „Wracam do serii”). Po wszystkich seriach — jak dotąd panel końca. Wersja angielska, SW `trening-v113`.

**190. „Zmień ciężary od następnego treningu” w Historii ćwiczenia — 18.12.2026.** Przy każdym niezakończonym planie: −2,5 / +2,5 / +5 kg (najmniejsze 1RM, przy którym każdy niezrobiony tydzień zmienia się co najmniej o tyle) albo wpisane 1RM; podgląd „było → będzie” tydzień po tygodniu, zrobione tygodnie zostają przy starym 1RM (`wczesniej`). „Klient zobaczy od razu” zatwierdza zmianę — chyba że w planie czekają inne zmiany trenera (wtedy zatwierdza się w planie). `zmiana-1rm.ts`, `POST /api/plany/:id/1rm-podglad` i `/1rm-od-teraz`.

**191. Serwer sam się podnosi i nie zapycha dysku — 21.12.2026.** Trener: „konsola nie działa — link się nie otwiera”. Automat aktualizacji (co minutę): gdy konsola nie działa — uruchamia ją, także bez nowej wersji; kopia przed aktualizacją z jednorazowego kontenera, gdy konsola leży (dotąd brak kopii blokował każdą poprawkę); po przebudowie i przy < 1,5 GB wolnego — usuwa nieużywane obrazy i cache Dockera (nigdy woluminów). Logi kontenerów z limitem 3 × 10 MB.

**193. Kopia poza serwerem — „💾 Kopia na Twoim komputerze” — 24.12.2026.** Po awarii z wygasłym abonamentem serwera trener: „przygotuj kopię bazy poza serwerem”. Pasek na liście klientów: „Pobierz bazę” (spójna kopia `.db`, `backup()` z `node:sqlite`) i „Pobierz nagrania” (paczka `.tar` strumieniem, własny zapis ustar — bez bibliotek), kiedy ostatnio pobrano (`dane/kopia-pobrana.json`), po 7 dniach wyraźne przypomnienie. Tylko przy jednym trenerze w instalacji. `kopia-pobrana.ts`, `GET /api/kopia/stan|baza|nagrania`, odtworzenie — README, „Kopia na Twoim komputerze”.

**194. Ocena na liście ↔ panel prowadzenia — 24.12.2026.** Ocena ćwiczenia na liście dnia (OK / za łatwe / za trudne) odhacza jego serie (i TOP SET) w panelu prowadzenia, panel przechodzi do następnej niezrobionej; zdjęcie oceny zdejmuje tylko to, co odhaczyła lista (`zListy`). Wyjątek z 02.10: „za trudne / za łatwe” w połowie ćwiczenia (część serii wpisana) odhacza tylko wpisane serie, a reszta dostaje korektę jak dotąd. W drugą stronę: ostatnia seria ćwiczenia zrobiona w panelu bez oceny — na liście „OK”. Dostosowanie ciężaru w kolejnych tygodniach — bez zmian (mnożnik z ocen). SW `trening-v114`.

**195. „Nie zapisują się treningi” — blade propozycje przy „Zakończ trening” — 24.12.2026.** Trener: klienci wpisali wszystkie dane, kliknęli „Zakończ trening”, a trening się nie zapisał. Przyczyna: na liście po pierwszej serii kolejne wiersze wypełniają się blado jako propozycja zapisywana dopiero po ✓ — wyglądały jak wpisane, więc zapisywała się tylko pierwsza seria. „Zakończ trening” na liście sprawdza teraz widoczne niezatwierdzone propozycje i pyta „Zapisać pozostałe serie?” („Zapisz i zakończ” — zapisuje je jak „✓ Pozostałe serie tak samo” i domyka dzień; „Wróć i popraw” — nic nie zamyka). Kolejka offline i serwer sprawdzone — tam zapisy nie giną (zapis po kolei, przy braku sieci czeka, odmowy mają powód, zaległe zapisy trafiają do swojego planu także po zmianie statusu). Wersja angielska, SW `trening-v115`.

**196. Limit prób logowania do konsoli — 24.12.2026.** Trener zapytał, czy ktoś z linkiem do planu mógłby z pomocą AI dostać się do konsoli. Przegląd: link klienta (24 losowe bajty) otwiera tylko trasy `/api/klient/<token>` tego klienta; konsola wymaga sesji trenera (hasło scrypt, ciasteczko HttpOnly/SameSite/Secure); w publicznym repozytorium nie ma haseł ani danych. Luka: logowanie bez limitu prób — teraz 8 nieudanych prób z jednego adresu = 15 min przerwy (429), adres za Caddym z `x-forwarded-for`.

**197. Licznik przerw domyślnie wyłączony — 24.12.2026.** Trener: „opcja wyłączenia licznika przerwy; wyjściowo wyłączony, ale z widocznym przyciskiem, który go włącza, i z możliwością schowania tego przycisku”. Po „Zakończ serię” panel przechodzi od razu do następnej serii; pod serią (i pod przerwą) „⏱ Włącz licznik przerw” / „⏱ Licznik przerw: włączony” i „ukryj ten przycisk”; „Więcej” → „Licznik przerw” włącza/wyłącza i przywraca ukryty przycisk. Wybór w pamięci telefonu, osobno dla każdego linku. Bez przerwy panel odświeża się po odpowiedzi serwera — inaczej druga seria po „dobierz” zostawała bez policzonego ciężaru. Wersja angielska, SW `trening-v116`.

**198. Uproszczenie konsoli — 24.12.2026.** Trener: „wprowadźmy zmiany odnośnie uproszczenia konsoli — punkty 1, 2, 3”.
1. *Analiza w profilu klienta:* na wierzchu, rozwinięte i bez zwijania — realizacja bieżącego cyklu, notatki i nagrania, oceny klienta, skrót „📈 Otwórz historię ćwiczenia”. Reszta (progres 1RM, stres, skoki, dziennik, analizy biegu, ćwiczenia, frekwencja, waga, ścieżki 1RM) pod „Więcej analiz” — nagłówek mówi, co tam jest; rozwinięte zostaje rozwinięte w tej przeglądarce. Wejście w Analizę oznacza notatki jako przejrzane (panel stoi teraz rozwinięty).
2. *Ustawienia planu:* rzadkie — „Po cyklu” (deload, maksy), „Akcesoria domyślnie”, „Wypełnij tygodnie” — pod „⚙ Zaawansowane”; nagłówek pokazuje, co z nich jest włączone, żeby nic się nie schowało.
3. *Skrzynka „Od klientów”* na ekranie głównym (`skrzynka-od-klientow.ts`, `GET /api/od-klientow`): notatki bez odpowiedzi, nagrania bez komentarza, „za trudne” z 14 dni — od wszystkich klientów, pogrupowane po kliencie, od najświeższych. Odpowiedź na notatkę od razu w skrzynce (klient dostaje powiadomienie); „✓ Przeczytane” zdejmuje notatki i oceny klienta; nagranie zostaje do komentarza („Obejrzyj i skomentuj”). „Wymaga uwagi” nie dubluje już notatek i nagrań — zostają w nim sprawy treningów.

199. **Zapis treningu, który nie ginie — i klient, który to widzi** (25.12.2026, etap 1 stabilizacji).
     Trener: „klient powinien zawsze wiedzieć, czy trening został zapisany, oczekuje na synchronizację,
     czy wystąpił błąd”. Codex odtworzył utratę treningu przy pełnej pamięci telefonu; potwierdzone
     w przeglądarce (ekran: trening zakończony, serwer: nic).
     - **Kolejka w osobnym module** `public/klient/zapis.js`, bez dotykania ekranu, z testami.
     - Pełna pamięć: aplikacja zwalnia to, co serwer odda jeszcze raz (historia, zapamiętany plan),
       a gdy to nie wystarcza — trzyma zapis w otwartej aplikacji, wysyła i prosi, żeby jej nie zamykać.
     - Strona logowania wi-fi, 503 i cisza serwera (limit 30 s) to „spróbuj później”, nie „zapisane”
       ani „odrzucone”. Próby wracają same co 10 s do 5 min — dotąd dopiero przy następnym zapisie.
     - Zapis, na którym serwer się wywraca, nie zatrzymuje reszty. Uszkodzona pamięć nie blokuje zapisów.
     - Po ponownym otwarciu na plan nakładane jest to, co jeszcze czeka w kolejce. Bez tego kolejna seria
       zapisywała się na krótszej liście i kasowała poprzednie.
     - Nieaktualny link: niewysłany trening zostaje w telefonie (dotąd był wyrzucany).
     - Zakończenie cyklu wysłane sprzed „↺ Resetuj plan” nie zamyka planu zaczętego od nowa.
     - Blada propozycja przepisana ręcznie tymi samymi liczbami też się zapisuje; zgaszenie ekranu
       w trakcie wpisywania zapisuje liczbę z pola.
     - **Na ekranie:** w nagłówku „✓ Zapisane u trenera” / „⏳ Czeka na wysłanie” / „⚠ Nie wszystko
       zapisane”, a na pasku — ile wpisów czeka, „✓ Trening zapisany u trenera” albo co się nie zapisało
       i dlaczego (zostaje, aż klient dotknie „Rozumiem”).
     - Nowy przegląd `npm run przeglad-zapisu` i testy `zapis-klienta`, `ponowiony-zapis`.
     - Zostaje: data serii i wagi to dzień wysłania, nie treningu.

200. **Kopie na komputerze trenera: baza i nagrania osobno, odtworzenie sprawdzone** (25.12.2026, etap 2 stabilizacji).
     - Osobna data i osobne przypomnienie po 7 dniach dla bazy i dla nagrań (o nagraniach tylko, gdy jakieś są).
       Dotąd pobranie samej bazy uciszało przypomnienie o nagraniach.
     - Przerwane pobieranie nie liczy się jako kopia i nie zostawia na serwerze otwartych plików.
     - Pobrana baza nie zawiera sesji logowania — znaleziony plik nie wpuści nikogo do konsoli.
     - Test `odtworzenie-z-kopii` przechodzi całą drogę: pobranie, pusty katalog, odtworzenie, drugi serwer,
       te same plany, linki, serie i nagrania. Kolejność w `konsola/README.md` poprawiona: baza, nagrania,
       dopiero potem start — odwrotna kasowała nagrania.
     - Odtwarzanie nagrań w przeglądarce też nie zostawia już otwartych plików po przewinięciu i zamknięciu.

201. **Telefon i tablet naraz** (25.12.2026, etap 4 stabilizacji). Zapis niesie całą listę serii ćwiczenia, więc
     ekran otwarty wcześniej kasował serie wpisane na drugim urządzeniu. Telefon dosyła teraz, z jakiej listy
     wychodził (`bylo`), a serwer zmienia tylko serie ruszone na tym ekranie (`scalSerie` w `klient/zapis.js`,
     jedna reguła dla serwera i telefonu). Ta sama seria poprawiona w obu miejscach — wygrywa zapis, który
     dotarł później. Starsza aplikacja w telefonie działa jak dotąd. Po minucie w tle plan odświeża się sam.
     Ocena i notatka: dalej wygrywa ostatni zapis.

202. **Testy przed każdym wdrożeniem i testy na Windowsie** (25.12.2026, stabilizacja, etap 3).
    - GitHub uruchamia komplet testów przy każdym wysłaniu zmian (`.github/workflows/testy.yml`). Serwer instaluje nową wersję dopiero, gdy `testy-linux` przejdą dla dokładnie tego commita; przy czerwonych zostaje na poprzedniej i wpisuje UWAGĘ do logu. Dotąd instalował wszystko bez sprawdzania.
    - Gdy GitHub nie odpowiada przez godzinę, wersja wchodzi bez wyniku (kopia bazy i tak powstaje wcześniej). Wersja, która raz nie przeszła testów, nigdy nie wejdzie tą drogą. Nagły wypadek: `--bez-testow`.
    - Błędy testów na Windowsie wynikały ze środowiska: kasowanie plików, które trzymał jeszcze niezamknięty proces, brak `unzip` i `python3`, ścieżki `C:\…`, końce linii, cudzysłowy w `npm test`. Poprawione testy, żaden nie został wyłączony.
    - Testy nie używają już stałych portów — dwa zestawy na jednym komputerze nie psują sobie wyników.

203. **Pilna poprawka serwera** (25.12.2026, wgrana klientom tego samego dnia za zgodą trenera).
    - Zniekształcone zapytanie, bez logowania, kończyło pracę całego serwera. Teraz dostaje odmowę.
    - Serwer czytał plan, zanim dostał całą treść zapisu. Przy słabym zasięgu zapis trwał sekundy i kasował to, co w tym czasie doszło z drugiego urządzenia albo od trenera, choć obie strony widziały „zapisane”. Teraz najpierw cała treść, potem plan. Pliki (nagrania, arkusz) idą osobną drogą jak dotąd.
    - Granica wielkości zapytań (2 MB, arkusz 20 MB); próby logowania liczą się przed sprawdzeniem hasła, więc wysłane naraz nie omijają limitu.
    - Telefon zapisuje nową wersję aplikacji w całości albo wcale (`sw.js`, v117) — przygotowanie pod podział aplikacji na moduły (v118).

204. **Naprawy po audycie** (25.12.2026, stabilizacja).
    - Zapis ponowiony przez telefon ma numer i nie cofa poprawki zrobionej w międzyczasie na tablecie (baza w wersji 23, `zapis_z_telefonu`).
    - Nagrania, których nie zna baza, nie znikają przy starcie: czekają 30 dni w osobnym folderze i wracają razem z właściwą bazą. Dotąd odtworzenie starszej kopii kasowało nowsze nagrania.
    - Gdy zapis trenera minie się z zapisem klienta, konsola przenosi wszystkie wpisy klienta, także zdjęte. Dotąd gubiła sygnał ciężaru i ciężary mogły wzrosnąć dwa razy (`public/wpisy-klienta.js`).
    - Eksport i wczytanie arkusza nie zatrzymują serwera (najwyżej minuta), a na serwerze nie zostaje plik z imieniem klienta. Na Windowsie Python jest szukany także jako `python` i `py`.
    - Usunięty plan znika razem z nagraniami. Kopie bazy najdłużej 90 dni, pięć najnowszych każdego rodzaju zawsze.
    - Imię klienta wpisane przez trenera w tekst nie wychodzi do AI (zamiast niego `[KLIENT]`, w odpowiedzi wraca).
    - Automat aktualizacji ponawia nieudaną przebudowę. Ponowna instalacja nie kasuje ustawień z `.env`, a limity nagrań z `.env` naprawdę działają.
    - Konsola bez hasła nie wpuszcza przez tunel ani z obcej strony. ffmpeg otwiera tylko prawdziwe filmy z dysku.
    - Testy pilnują reguł zapisanych w dwóch miejscach (silnik i telefon) oraz tego, by nowe pole planu nie zginęło po drodze.

205. **Podział trzech największych plików** (25.12.2026, stabilizacja, etap 5). Kod przeniesiony dosłownie, bez zmiany działania i wyglądu.
    - Konsola: `public/app.js` 5766 → 890 linii, 35 plików. Wspólny stan w `stan.js`, zmieniany tylko przez funkcje `ustaw…`.
    - Aplikacja klienta: `public/klient/app.js` 4457 → 2660 linii, 13 plików. Nowy plik trzeba dopisać do `SZKIELET` w `sw.js`.
    - Serwer: `serwer.ts` 3372 → ok. 1330 linii, trasy i obliczenia widoków w `konsola/serwer/`. Trasa zwraca `DALEJ`, gdy adres nie jest jej. 3468 porównanych zapytań dało te same odpowiedzi.

206. **Zapis treningów: poprawki po niezależnym sprawdzeniu** (25.12.2026, stabilizacja). Drugi przegląd próbował zepsuć zapis z punktów 199 i 201 i znalazł luki:
    - Odpowiedź serwera przerysowywała ekran w trakcie pisania i kasowała niedokończoną notatkę. Teraz aplikacja czeka, aż klient skończy.
    - Plan pobrany w chwili, gdy wychodziły zaległe wpisy, mógł je zdjąć z ekranu. Jest pobierany jeszcze raz.
    - Notatka, waga i test maksa pokazują „Zapisane” dopiero wtedy, gdy są u trenera; wcześniej „Czeka na wysłanie”.
    - Telefon zgaszony w połowie wpisywania liczby nie wysyła urwanej liczby („6” z „60”). Szkic czeka na powrót klienta, także po zamknięciu aplikacji.
    - Po zmianie linku przez trenera wpisy czekające pod starym linkiem wychodzą pod nowym — tylko z tego samego planu.
    - Wpisy czekają i wysyłają się także wtedy, gdy na ekranie nie ma jeszcze planu. „Nie zapisano” znika samo po poprawieniu serii.
    - Każdy nowy scenariusz ma test, który bez poprawki nie przechodzi (`npm run przeglad-zapisu`).

207. **Raport testów z Windowsa od drugiego asystenta** (25.12.2026, stabilizacja). 25 nieudanych i 7 anulowanych testów na wersji z rana 25.12: wszystkie z przyczyn środowiska albo samych testów, w obecnej wersji przechodzą. Do poprawy w aplikacji było jedno: na Windowsie bez Pythona eksport pisał o „braku uprawnień do zapisu” — teraz mówi, że nie znalazł Pythona. Dwa testy kopii padały czasem bez powodu (ułamki milisekund, wygasające połączenie).

208. **Decyzje trenera po stabilizacji** (25.12.2026).
    - Panel „Waga ciała” zniknął z profilu klienta („na razie usuń”): klienci nie mają gdzie wpisać wagi, odkąd ekran „Twój postęp” jest schowany (73). Zapisane pomiary zostają w bazie, trasa zapisu też — panel da się przywrócić.
    - Gdy GitHub przez godzinę nie poda wyniku testów, nowa wersja wchodzi bez niego (202) — zostaje.
    - W dokumentach zamiast listy klientów z początku projektu są oznaczenia „Klient B, C…”.

209. **Zapis analizy przysiadu i innych ćwiczeń u klienta** (25.12.2026). Trener: „dodaj mi możliwość zapisywania też analizy ruchu / przysiadu w zakładce danego klienta”. Dotąd zapisywał się tylko bieg (165).
    - „Zapisz u klienta” jest teraz przy każdej analizie: klient istniejący albo nowy, notatka, przy „Inne ćwiczenie” także nazwa. Na serwer idzie film i podsumowanie: kąty w najniższym punkcie każdego powtórzenia, głębokość, środek ciężkości, czasy; bez powtórzeń — zakres każdego kąta.
    - W profilu: Analiza → Więcej analiz → „Analizy ruchu i biegu” (dawniej „Analizy biegu”). Link po zapisie otwiera od razu ten panel, a przyciski „Nowa analiza” i „Otwórz w analizie ruchu” przy nagraniu klienta podpowiadają jego nazwisko.
    - „Otwórz w analizie ruchu” przywraca płeć, ciężar, stronę ciała i zaznaczony koniec gryfu; film liczy się od nowa. Ręczne poprawki toru sztangi zostają tylko w pliku .json.
    - Kod osoby z badania nie trafia do profilu — obok nazwiska przestałby być anonimowy.
    - Przy okazji poprawiony błąd zapisu biegu: po zapisaniu jednego filmu i wczytaniu następnego „Zapisz” podmieniało wyniki pierwszej osoby, a drugi film nie zapisywał się wcale. Teraz każde nagranie ma osobny wpis, a klient i notatka się czyszczą.
    - Poprawki po niezależnym przeglądzie, przed wgraniem: film jest na stałe powiązany ze swoimi wynikami, więc „Zapisz” kliknięte w trakcie liczenia następnego filmu nie wyśle go do poprzedniej osoby. Drugi film w trakcie liczenia musi poczekać. Kod osoby z badania też przechodzi tylko przy tym samym filmie, a nie przy tej samej nazwie pliku.
    - Płeć, ciężar i masa ciała (w biegu wzrost i prędkość) zostają na ekranie po poprzednim filmie, tak jak dotąd. Przed zapisem widać je w panelu, wyróżnione, dopóki nie zostaną zmienione.
    - W trakcie liczenia poprzednie wyniki są schowane, a nowego nagrania z kamery nie da się zacząć: istniałoby tylko w pamięci i mogło przepaść.
    - Próba na filmie z prawdziwym człowiekiem: gryf zaznaczony na dalszej klatce niż pierwsza ginął przy zapisie, a ciężar po ponownej analizie po cichu przechodził ze sztangi na barki. Zapisują się teraz wszystkie zaznaczenia gryfu, a także pole „Klatki”; w biegu również płeć i model.
    - Ponowna analiza zapisanego filmu może dać kąty inne o 1–4°, bo serwer przerabia film na mniejszy H.264. Ten sam plik liczony drugi raz daje dokładnie to samo.
    - Podgląd odtwarzania kopii (`npm run przywroc`) nie pisze już „nic nie powinno zniknąć”, gdy liczba planów się zgadza: treningi, notatki i analizy dodane po kopii znikną z bazy.
    - Baza w wersji 24: kolumna `cwiczenie` w `analiza_biegu` (dotychczasowe wpisy to bieg). Limity te same co przy biegu: 400 MB na film, usuwanie po roku bez aktywności.

210. **Zrobione tygodnie i dni widać w planie** (26.12.2026). Trener: „dodajmy coś takiego, że w konsoli trenera jest też widoczne, które tygodnie / dni danego planu zostały już zrobione”. Dotąd panel „Realizacja” mówił tylko, ile dni w tygodniu, a nie które.
    - Pod numerem tygodnia kropka na każdy dzień planu: pełna — zrobiony, w połowie — zaczęty bez „Zakończ trening”, pusta — jeszcze nie. Tydzień zrobiony w całości ma zieloną ramkę. Kropki są też na pasku przyklejonym u góry.
    - Przy nazwie dnia „✓ zrobiony pn 21.12” albo „zaczęty pn 21.12”. „Pominięty” dopiero po zakończeniu cyklu. Zanim klient ruszy, oznaczeń nie ma.
    - Kropki w „Realizacji” stoją teraz w kolejności dni, a dymek mówi, który to dzień i kiedy.
    - Serwer dokłada do `realizacja.tygodnie` listę `dni` (`dzien`, `stan`, `data`); baza i obliczenia bez zmian.

211. **Nowe ćwiczenia w analizie ruchu: martwy ciąg, martwy ciąg rumuński, wykroki, wyciskanie nad głowę** (26.12.2026). Trener: „dodajmy możliwość analizy innych ćwiczeń takich jak martwy ciąg / wykroki itp.”
    - Każde ma liczenie powtórzeń, własną tabelę, CSV, zapis u klienta i kartę w profilu. Miary i opisy opisuje profil (`tabela` w `ruch/cwiczenia/*.js`), a ekran, CSV i karta czytają je z jednego miejsca — następne ćwiczenie to nowy plik.
    - Martwy ciąg: start, sztanga na wysokości kolan, wyprost. Rumuński: stanie i najniższy punkt. Wykroki: przednia noga rozpoznawana w każdym powtórzeniu, także na przemian. Wyciskanie: start i góra, odchylenie tułowia, tor dłoni.
    - Bez ocen „dobrze / źle” — same pomiary. Zaokrąglenia pleców nie widać (model nie ma punktów na kręgosłupie) i ekran to mówi. Gdy talerz zasłania goleń i stopę, zamiast zmyślonych kątów jest „—”; **wykres i tabela „Kąty” tej ochrony nie mają**.
    - Przysiad, bieg i „Inne ćwiczenie” liczą się dokładnie jak przedtem — porównane liczba po liczbie z poprzednią wersją (badanie trenera).
    - Sprawdzone na prawdziwych filmach: martwy ciąg, wykroki, wyciskanie. Rumuńskiego na prawdziwym filmie jeszcze nie sprawdzono.
    - Wykroki: model potrafi na dole ruchu zamienić lewą nogę z prawą. Przednia noga to dlatego ta, która jest z przodu przez większość powtórzenia, a w zamienionych klatkach kąty bierze się z drugiej strony. Zgadza się na 9 z 9 filmów, na których widać nogę z przodu.
    - Filmy z przodu: przy „Kątach” 2D część powtórzeń może się nie policzyć (na jednym filmie przysiadu 0 z 10, w 3D 10 z 10). Ekran podpowiada wtedy przełączenie na 3D.
    - W trakcie liczenia analizy nie da się zmienić ćwiczenia — wcześniej zapis mógł dostać zły rodzaj.
212. **Wskazówki do przysiadu — wersja testowa** (26.12.2026). Trener: „spróbować dodać automatyczne instrukcje … przykładowo »nie cofaj kolana gdy zaczynasz wstawać z pozycji dolnej«”; najczęstsze błędy: „cofanie kolan, odrywanie pięt, koślawienie kolan i zwiększanie pochylenia tułowia podczas wstawania”.
    - Panel pod tabelami przysiadu: najważniejsza wskazówka, dlaczego, pomiar w każdym powtórzeniu i przejście do klatki, a niżej — co sprawdzono i czego na tym filmie nie widać. Koślawienie tylko z przodu, reszta z boku. Cofanie kolan razem z pochyleniem tułowia to jedna wskazówka.
    - Widzi je tylko trener: nie zapisują się u klienta ani w plikach badania; „pokazuj” je wyłącza (warunek „bez wskazówki”). Same reguły, bez AI.
    - Progi są **wstępne** — dla żadnego z tych błędów nie znaleziono opublikowanej granicy w przysiadzie ze sztangą. Sprawdzone na sztucznych nagraniach ze znanym błędem; na prawdziwych filmach tylko brak fałszywych alarmów. Zasady, źródła i pytania do trenera: [`09-wskazowki-przysiad.md`](09-wskazowki-przysiad.md).

213. **Wskazówki do przysiadu na filmie** (27.12.2026). Trener: „czy możemy dodać możliwość podczas analizy, żeby móc włączyć wyświetlanie wskazówek na nagraniu w odpowiednim momencie?”
    - Przycisk „💡 Wskazówki” pod filmem, także na powiększeniu. W powtórzeniu z błędem, od 0,4 s przed nim do 1,4 s po nim, na obrazie jest krótkie hasło (np. „Nie cofaj kolan, klatka w górę”) i zaznaczone miejsce: kolano, pięta albo linia tułowia.
    - Domyślnie wyłączone po każdym otwarciu strony, bo to, co widać na obrazie, trafia do zrzutu i nagrywanego filmu. Gdy są włączone, panel „Film i zrzut z analizą” o tym mówi. „Pokazuj” w panelu wskazówek wyłącza też przycisk (warunek „bez wskazówki”).
    - Przy okazji: na powiększeniu miejsce pod filmem liczy się z prawdziwej wysokości przycisków — na telefonie pionowy film nie wypycha ich już z ekranu.

214. **Widełki — podwójna progresja przy pojedynczym ćwiczeniu, przycisk „W”** (26.12.2026). Trener: „zamiast stałej liczby powtórzeń ćwiczenie ma zakres, np. 3 × 8–12 @8. Klient trzyma ten sam ciężar i dokłada powtórzenia”. O podwyżce decyduje wynik klienta, a nie numer tygodnia. **Na osobnej gałęzi — czeka na zgodę trenera przed wgraniem klientom.** Domyślnie wyłączone; plany bez „W” liczą się tak jak dotąd.
    - **Ciężar na następny tydzień:** wszystkie serie na górze zakresu — jeden skok w górę; pierwsza seria poniżej dołu — w dół (zaraz po podwyżce może zabraknąć 1–2 powtórzeń); reszta — ten sam ciężar i cel o 1 powtórzenie wyżej. „Za trudne” wstrzymuje podwyżkę, a drugi raz z rzędu obniża ciężar. „Za łatwe” daje cel o 2 wyżej. Bez wpisanych serii nic się nie zmienia.
    - **Krok:** do 10 kg po 1 kg. Powyżej w górę o skok ćwiczenia albo 2,5%, w dół o skok albo 5% (co większe), zawsze na wielokrotności skoku.
    - Zawsze liczone od pierwszego tygodnia z serii klienta, więc spóźniony zapis z telefonu daje ten sam wynik (`silnik/src/widelki.ts`). Tygodnie jeszcze niezrobione pokazują ostatni znany ciężar z dopiskiem „od wyniku”. Domyślnie 3 serie i RPE 8, deload: dół zakresu i 90% ciężaru.
    - **Konsola:** okienko „W” (zakres, ciężar startowy, ostrzeżenie o za wąskim zakresie), znacznik `8–12` przy numerze, powód pod ciężarem, np. „↑ T4: 3 × 12”. G, S, R, ↗ i ± znikają na czas widełek. **Telefon:** zakres zamiast jednej liczby, cel na dziś i „Jak działają widełki?”.
    - **Uściślenia uzgodnione z trenerem:**
      - W ostatniej serii pole podpowiada najwyżej górę zakresu minus 1 (naprzemienne: minus 2), żeby samo zatwierdzanie nie dawało podwyżki.
      - Seria cięższa od pozostałych, zrobiona w zakresie, liczy się jak seria na górze.
      - „Za trudne” drugi raz z rzędu: tydzień bez serii nie przerywa, zmiana ciężaru zeruje, a „za trudne” przy pełnej górze się nie liczy.
      - Włączenie w środku cyklu działa od pierwszego niezrobionego tygodnia i od ciężaru, na którym klient ostatnio pracował. Po wyłączeniu zrobione tygodnie zostają, a dalej wraca plan sprzed włączenia.
      - Podmiana ćwiczenia „od T…” zaczyna nowe od początku. Nowy cykl rusza od ciężaru, który wyszedł po ostatnim tygodniu.
      - Bez 1RM pierwsza seria i tak je ustala, także przy wpisanym ciężarze startowym — potrzebuje go TOP SET.
      - „wpisz progresję” (szablon 5.18) pomija ćwiczenia w widełkach. „+2,5 kg” z historii ćwiczenia wpisuje ciężar w najbliższy niezrobiony tydzień.
      - Serwer przy każdym zapisie planu przepisuje serie klienta z historii treningów do planu (`konsola/widelki-wyniki.ts`), bo silnik nie widzi wykonań.
      - W arkuszu są zwykłe liczby (środek zakresu i ciężar), bez samego zakresu: w tygodniach nie ma kolumny na uwagi.
    - **Czego nie robi:** nie zmienia 1RM w środku cyklu i nie zgaduje przyszłych podwyżek. Nie działa przy dwuboju, masie ciała, czasie, dystansie, asyście, gumie i ręcznym ustawieniu.
    - Rozdział dla trenera: [`instrukcja-trenera.pdf`](instrukcja-trenera.pdf), z `npm run instrukcja -- trener`. Osobny plik, bo strona `/instrukcja` jest dla klientów.

215. **„»” i „wpisz progresję” nie zmieniają już ciężarów klienta** (29.12.2026). Gdy klient wziął w T1 inny ciężar niż w planie, plan zapamiętuje to przy T1 (`sygnalCiezaru`, `wliczoneW1RM`, punkt z 18.12). Kopiowanie tygodnia rozniosło ten znak na cały cykl: jedna cięższa seria dawała w T6 87,5 kg zamiast 80, jedna lżejsza 65 zamiast 72,5. „Wpisz progresję” go kasowało: korekta znikała albo liczyła się drugi raz (87,5 zamiast 85). Przyczyna: silnik miał własną, niepełną listę wpisów klienta. Teraz lista jest jedna (`POLA_KLIENTA` w `silnik/src/plan.ts`), a serwer bierze ją stamtąd. Plany, w których błąd już zaszedł, nie zmieniają się same — patrz `05-do-zrobienia.md`.

216. **Do 20 powtórzeń przy ćwiczeniu z ciężarem** (02.01.2027). Trener: „czy możemy umożliwić liczby powtórzeń powyżej 15? w B2 chciałbym dać 16, żeby wyszło po 8 na stronę”. Granica 15 brała się z tabeli %1RM, która tam się kończy.
    - Działa w polu „powt.”, w „±” i w widełkach. Z „±” najwyżej 18 w T1, bo progresja dokłada 2. Od 16 do 20 tabela jest przedłużona krokiem 2 % 1RM na powtórzenie — to szacunek, prawdziwy ciężar pokaże pierwszy trening.
    - Trening z planu powyżej 15 ustala 1RM i daje sygnał z ciężaru jak każdy inny. Seria maksymalna dalej do 15, szacunki 1RM w profilu klienta i propozycja 1RM na nowy cykl też.
    - Plany do 15 powtórzeń liczą się tak samo: 14 663 losowe plany, 0 różnic między starym a nowym silnikiem. Wyjątek: ćwiczenie, w którym „±” razem z późniejszą zmianą ćwiczenia albo części planu wychodziło ponad 15 i było ucinane do 15 — teraz dostaje pełną liczbę, do 20.

217. **Podmiana ćwiczenia zostaje po „»” i „wpisz progresję”** (02.01.2027, za zgodą trenera). Podmiana „od T5” i jej 1RM należą teraz do tygodnia, tak jak wpisy klienta. Dotąd „wpisz progresję” i „»” z wcześniejszego tygodnia ją zdejmowały, a „»” z T5 wstawiało nowe ćwiczenie także w zrobione T1–T4. „Wpisz progresję” daje każdemu tygodniowi liczby ćwiczenia, które w nim stoi. Pytanie przed kliknięciem mówi, że podmiany zostają.

218. **Plany zepsute przez kopiowanie same się naprawiają** (02.01.2027, za zgodą trenera; ciąg dalszy punktu 215). Jednorazowa migracja bazy (wersja 25, z kopią zrobioną tuż przed nią) zdejmuje `sygnalCiezaru` i `wliczoneW1RM` z tygodni, w których klient nie wpisał żadnego ciężaru — w planie trenera i w wersji klienta. Ciężary w tych planach wracają do prawidłowych. Każdy zapis planu pilnuje tego samego, bo konsola otwarta na starej wersji mogłaby znak oddać (`konsola/sygnaly.ts`). Znaku skasowanego wcześniej przez „wpisz progresję” nie da się odtworzyć.

219. **Naprzemienne z ciężarem rosną po jednym powtórzeniu na stronę** (02.01.2027). Trener: „w B2 powinno się zmienić w 3 tygodniu na 16 powtórzeń automatycznie z progresji”. Progresja dokładała 1 powtórzenie łącznie, więc 12 · 13 · 14 po zaokrągleniu do parzystych dawało 12 · 14 · 14 i T3 bez postępu.
    - Teraz dokłada 2 łącznie: 12 · 14 · 16, a bez „±” np. 10 · 12 · 14. Z „±” najwyżej 16 w T1 (16 · 18 · 20). Deload bierze powtórzenia z ostatniego tygodnia, jak dotąd.
    - 15 idzie na 16, nie na 14 — reguła „w dół” była z czasów granicy 15 (punkt 216).
    - Masa ciała bez zmian (10 · 12 · 12 · 14 · 14 · 16): tam powtórzenia rosną przez cały cykl i po 2 tygodniowo doszłyby do 20.
    - Zmienia też trwające plany z takim ćwiczeniem. Powtórzenia naprzemiennych idą do pliku Excel wprost — jego formuła liczyła nieparzyste.

220. **Losowanie ćwiczeń: plyometria tylko w kategorii „Plyometria”** (02.01.2027). Trener: „żeby »do pustych« / »wszystko od nowa« wrzucało tylko ćwiczenia plyometryczne, jeżeli jest tam kategoria plyometryczne, a nie jakaś inna”. Box jump i 7 innych z bazy stoi też w „Lower push”, „Lower pull” albo „Upper push horizontal”, więc trafiały w zwykłe pozycje. Ręczny wybór z listy bez zmian.

221. **Telefon: „Serie maksymalne” wyżej i wyróżnione; instrukcja i film odświeżone** (02.01.2027). Trener: „serie maksymalne możemy bardziej wyszczególnić / dać wyżej, nad »Więcej« … jeżeli wprowadzamy zmiany, których wcześniej nie było, to musimy też aktualizować instrukcję”.
    - Karta 🏋️ stoi zaraz pod tygodniami cyklu, w kolorze akcentu, z liczbą ćwiczeń bez ciężaru („12 do ustalenia”).
    - Instrukcja (strona, film, PDF; po polsku i angielsku) mówiła jeszcze „przerwa liczy się sama”. Teraz: licznik przerw włącza się pod serią. Doszły: karta serii maksymalnych, notatka i nagranie dla trenera, kończenie treningu z prowadzenia, pytanie „Zapisać pozostałe serie?”. Film ma 16 plansz i trwa 1 min 46 s.
    - `npm run instrukcja` znów działa (zatrzymywała się na wyłączonym liczniku przerw). Zasada o aktualizowaniu instrukcji dopisana do `AGENTS.md`.
    - Przy okazji: w planie po angielsku na ekranie przerwy było „Dalej: … set 2 of 6” — teraz „Next:”. SW `trening-v121`.

222. **Inne ćwiczenie w wierszu zaczyna bez uwagi i opcji poprzedniego** (02.01.2027, prośba trenera). Nowa wersja planu kopiuje wiersze razem z komentarzem 💬 i przyciskami po lewej; po zmianie ćwiczenia zostawały przy nowym.
    - Znikają: uwaga, TOP SET, „G”, „S”, „R”, „↗”, „±”, „W”, a z tygodni podmiana „od T…”, jej 1RM i ciężar na sztywno. Każda opcja oddaje liczby tak, jak po wyłączeniu przyciskiem. Serie, powtórzenia i RPE wpisane ręcznie zostają (🗑 czyści także je). „Cofnij” oddaje wszystko jednym krokiem.
    - To samo przy wyborze przez 🔎, opróżnieniu wiersza, 🗑 i „Od początku cyklu”. Przy „Od T…” w trakcie cyklu uwaga i opcje zostają, bo należą też do zrobionych tygodni. Ćwiczenie wybrane w pustym wierszu niczego nie kasuje (TOP SET z szablonu).
    - „Wszystko od nowa”: wylosowane inne ćwiczenie też bez uwagi i opcji, ale TOP SET zostaje — należy do pozycji w szablonie.
    - Widełki: dotąd po zmianie ćwiczenia zakres zostawał; teraz „W” też się wyłącza. Jedna reguła dla konsoli i serwera: `konsola/public/reset-cwiczenia.js`.

223. **Każde naprzemienne rośnie po jednym powtórzeniu na stronę** (02.01.2027). Trener przy Goblet Cossack Squat z masą ciała (12 w T1): „w T3 znowu nie zmienił się na 16 z 14 w T2, popraw wszędzie ten błąd”. Punkt 219 objął tylko ćwiczenia z ciężarem.
    - Masa ciała: 12 · 14 · 16 · 18 · 20 · 22 przez cały cykl (dotąd 12 · 14 · 14 · 16 · 16 · 18), czyli 6 → 11 na stronę — tyle samo kroków, co przy zwykłym ćwiczeniu z masą ciała. Guma, asysta i „ręczne ustawienie”: 10 · 12 · 14 w każdym bloku. Na czas bez zmian (sekundy).
    - Bez tabeli %1RM najwyżej 40 łącznie (20 na stronę), dotąd 30. Zmienia też trwające plany.
    - Porównanie ze starym silnikiem na całej bazie: różnią się tylko naprzemienne. Nowy test przechodzi po wszystkich naprzemiennych z bazy.

224. **Po zakończeniu cyklu klient nie widzi już planu** (02.01.2027). Trener: „jeżeli klient nawet sam zakończy sobie cykl, to chcę, żeby wyświetliło mu się coś w tym stylu, jak ja zmieniam w konsoli plan na szkic … nie widzi dalej podglądu planu”.
    - Zamiast listy treningów: „Cześć Jan! Ten cykl jest już zakończony, a trener przygotowuje Twój kolejny plan. Ten link zostaje ten sam…” i „Za Tobą 9 z 10 treningów”. Tak samo, gdy cykl kończy trener w konsoli. Dotąd zostawała lista z treningami „pominięty” i banerem (punkty 143–144).
    - Zostaje tylko karta „Nowe od trenera”, gdy trener odpowie na ostatnie nagranie albo notatkę. Zaległe zapisy z telefonu dalej dochodzą. Status „wysłany” przywraca plan.
    - „Zakończ cykl” jest teraz także po zrobieniu wszystkich treningów („Masz już wszystko wpisane?”). Sam ostatni trening planu nie chowa — klient może jeszcze coś poprawić. Okienko z pytaniem mówi, że treningów nie będzie widać.
    - Klient widzi teraz zawsze najnowszy cykl (`aktywnyPlan`). Dotąd, gdy poprzedni cykl został „wysłany”, po zakończeniu nowego telefon wracał do starego planu.
    - Trening otwarty z odpowiedzi trenera w zakończonym cyklu jest bez „Zakończ trening” i „Prowadź mnie”.
    - Konsola: pytanie przy kończeniu cyklu i przy „👁 Otwórz plan” mówi, co klient zobaczy. Instrukcja klienta (PL i EN): odpowiedź na „Kiedy zobaczę kolejny plan?”. SW `trening-v122`.

225. **Próba powrotu z pobranych kopii** (02.01.2027). Trener: „sprawdź, czy baza i nagrania pobierają się w takiej formie, że na wypadek awarii będziesz wiedział dokładnie, jak je wykorzystać i identycznie odtworzyć aplikację”.
    - Na zmyślonych danych, na kontenerach jak na serwerze: konsola z filmami (HEVC, przerobione na H.264) → pobranie obu plików → skasowanie serwera → nowy, pusty → polecenia z README. Konsola, linki klientów i filmy identyczne.
    - Test `odtworzenie-z-kopii` wypełnia teraz każdą tabelę (analizy, własne ćwiczenia, poprawki, tłumaczenia, zmiany do zatwierdzenia, powiadomienia) i nie przejdzie, gdy dojdzie nowa tabela, której nie obejmuje.
    - README: co gdzie leży w kopiach i czego w nich nie ma (`.env`, DNS). Aplikacja bez zmian.

**Kopia bazy poza serwerem — odłożona 26.09.2026, zrobiona 24.12.2026 (punkt 193).**

Propozycja: przycisk „Pobierz kopię" w konsoli z przypomnieniem po tygodniu. Automatyczne kopie (raz na dobę, 30 ostatnich) leżą na tym samym serwerze co baza, więc nie chronią przed utratą serwera. Trener: „nie zajmujmy się tym teraz, ryzyko faktycznie jest małe". Do tego czasu kopię poza serwer da się ściągnąć ręcznie (`WDROZENIE.md`, „Kopie zapasowe"). Wrócić, gdy klientów będzie więcej.

## Co jest zrobione tym dokumentem

- Silnik 5.17 rozłożony na funkcje z sygnaturami i wzorami — `02-silnik-obliczeniowy.md`.
- Dane referencyjne wyciągnięte i zweryfikowane przeciwko plikowi — `docs/dane/`.
- Schemat bazy, warstwy, ekrany, rekomendacja stacku — `03-architektura.md`.
- Rozbieżności instrukcja ↔ plik wypisane, jeden ze znanych błędów zamknięty jako naprawiony — `01-analiza-zrodel.md`.

Czego nie ma i wymaga Twojej decyzji przed startem fazy 0: pięć punktów wyżej.

> **Nieaktualne:** to podsumowanie pierwszej wersji dokumentu z sierpnia 2026. Wszystkie pięć decyzji zapadło, a fazy 0–6 są zamknięte. Obecny stan: [`00-stan-aplikacji.md`](00-stan-aplikacji.md).
