# CraftMyPlan — projekt aplikacji treningowej

Projekt aplikacji zbudowanej wokół silnika z **MasterTemplate 5.17** — arkusza, który
liczy ciężary z RPE i 1RM, model stresu na trzech osiach, bilans wzorców ruchu
i pętlę adaptacji na feedbacku klienta.

Dokumentacja opisuje, **jak ten silnik faktycznie działa** (zweryfikowane w pliku,
nie z pamięci) i **jak przenieść go do aplikacji** bez utraty ani jednej liczby.

## Dokumenty

| | |
|---|---|
| **[`00-stan-aplikacji.md`](docs/00-stan-aplikacji.md)** | **Zacznij tutaj:** co aplikacja robi dziś, z czego się składa, gdzie są dane |
| **[`05-do-zrobienia.md`](docs/05-do-zrobienia.md)** | **Lista rzeczy do zrobienia z priorytetami** |
| [`04-roadmapa.md`](docs/04-roadmapa.md) | Pełna historia zmian: fazy, decyzje trenera i ponumerowane punkty |
| [`WDROZENIE.md`](WDROZENIE.md) | Serwer: instalacja, aktualizacje, kopie zapasowe |
| [`konsola/README.md`](konsola/README.md) · [`klient/README.md`](klient/README.md) · [`silnik/README.md`](silnik/README.md) | Szczegóły konsoli trenera, aplikacji klienta i silnika |
| [`06-analiza-ruchu.md`](docs/06-analiza-ruchu.md) · [`instrukcja-badania-sztanga.md`](docs/instrukcja-badania-sztanga.md) | Analiza ruchu i instrukcja badania przysiadu |
| [`07-filmy-cwiczen.md`](docs/07-filmy-cwiczen.md) · [`08-biblioteki-cwiczen.md`](docs/08-biblioteki-cwiczen.md) | Filmy ćwiczeń i biblioteki filmów |
| [`05-base44-co-przeniesc.md`](docs/05-base44-co-przeniesc.md) | *Historyczne:* analiza aplikacji z Base44 i co z niej przenieśliśmy |
| [`01-analiza-zrodel.md`](docs/01-analiza-zrodel.md) | *Historyczne:* co robi arkusz 5.17, rozbieżności instrukcja ↔ plik, gdzie jest Base44 |
| [`02-silnik-obliczeniowy.md`](docs/02-silnik-obliczeniowy.md) | Jądro rozłożone na funkcje czyste — wzory, sygnatury, plan testów |
| [`03-architektura.md`](docs/03-architektura.md) | *Projekt z sierpnia 2026, w dużej części nieaktualny:* warstwy, baza, ekrany, miejsce dla AI |

## Dane referencyjne

Wyciągnięte z 5.17 i sprawdzone przeciwko komórkom arkusza:

| Plik | Zawartość |
|---|---|
| [`dane/tabele-przeliczeniowe.json`](docs/dane/tabele-przeliczeniowe.json) | RPE → %1RM (powt. 1–15 × RPE 6–10) + 3 tabele stresu |
| [`dane/baza-cwiczen.json`](docs/dane/baza-cwiczen.json) | 164 ćwiczenia z arkusza + dodane przez trenera: kategoria, part, coeff, skok kg, progresja, film, uwagi |
| [`dane/oddech-progi.json`](docs/dane/oddech-progi.json) | 5 progów TWOT → dawka oddechowa |
| [`dane/bieg-parametry.json`](docs/dane/bieg-parametry.json) | strefy tętna, tempa, wzory jednostek biegowych |
| [`dane/jednostronne.json`](docs/dane/jednostronne.json) | 30 ćwiczeń jednostronnych |

## Trzy rzeczy, które trzeba wiedzieć przed czytaniem

**1. Plik wygrywa nad instrukcją.** `CLAUDE.md` opisuje 3 dni i zakładkę PANEL — 5.17
ma 5 dni i zakładkę `Analiza`. Wszystko poniżej opisuje plik.

**2. Znany błąd „przełączniki B4/B5 jako C3/C4" jest już naprawiony w 5.17.**
Zero odwołań do `Analiza!$C$3`/`$C$4` w XML. Przełącznik „trzymaj z bloku" działa.
Błąd TOP SET (formuły zaszyte w wierszu 7) — potwierdzony i naprawiony w 5.18,
razem z dwoma nieznanymi wcześniej brakami formuł.

**3. Base44 „CraftMyPlan" nie ma silnika.** Ma poprawne ekrany i 1 ćwiczenie w katalogu.
Nie ma tabeli RPE, tabel stresu, skoku kg, pętli feedbacku ani reguł ciężaru per tydzień.
To prototyp UI, nie aplikacja do dokończenia.

## Silnik

W [`silnik/`](silnik/) leży działające jądro: ciężary, stres, bilans, walidacja.
Zero zależności, Node 22 uruchamia je wprost.

```bash
cd silnik
npm test                                        # 364 testy (25.12.2026), w tym porównania z arkuszem
npm run sprawdz -- "Plan klienta.xlsx"          # co jest nie tak z planem
npm run policz -- 1rm 80 5                      # 1RM z serii maksymalnej
npm run policz -- blok "Rope pushdown" --1rm 40 # sześć tygodni naraz
npm run policz -- kontrola                      # listy robocze z BAZY
```

Szczegóły i sposób dokładania własnych planów do testów: [`silnik/README.md`](silnik/README.md).

## Gdzie leży kod

Cała aplikacja jest na gałęzi **`claude/craftmyplan-training-app-hokugh`**.
Na `main` stoi na razie sam pierwszy commit, więc pobranie domyślnej gałęzi
daje katalog z jednym plikiem.

- **Pobranie paczki:** [Code → Download ZIP na tej
  gałęzi](https://github.com/Paew-coder/Fitness-plans-mvp/tree/claude/craftmyplan-training-app-hokugh)
- **Klonowanie:** `git clone -b claude/craftmyplan-training-app-hokugh https://github.com/Paew-coder/Fitness-plans-mvp.git`

Scalenie gałęzi do `main` to decyzja właściciela repozytorium — dopóki nie
zapadnie, wszystkie instrukcje wskazują gałąź wprost.

## Uruchomienie

> **Konsola trenera potrzebuje komputera — Maca albo Windowsa.** Na iPadzie
> ani na telefonie nie uruchomi się, bo Node.js na nich nie istnieje. To nie
> jest ograniczenie do obejścia: iOS nie pozwala uruchamiać takich programów.
>
> Aplikacja klienta to co innego — ta działa na telefonie i tablecie, bo jest
> zwykłą stroną otwieraną z linku. Na iPadzie zobaczysz więc to, co widzi
> klient; planu ułożysz na komputerze.

Jedyne, co trzeba mieć zainstalowane, to **Node 22** ze strony
[nodejs.org](https://nodejs.org) (wersja LTS). Aplikacja nie ma ani jednej
zewnętrznej biblioteki — nie ma czego doinstalowywać.

Instalator Node'a na Macu to plik `.pkg`. Po dwukliku ma otworzyć się **okno
instalatora** z przyciskami „Kontynuuj" i „Zainstaluj", a na końcu napis
„Instalacja zakończyła się pomyślnie". Jeśli zamiast okna widzisz samą stronę
z tekstem („This package has installed: Node.js…"), to znaczy, że plik został
tylko **otwarty do podglądu** — nic się nie zainstalowało.

Instalator na Windowsie na końcu proponuje **„Install Additional Tools for
Node.js"** — czarne okno z napisem „Press any key to continue". Tego okna nie
trzeba. Doinstalowuje ono Pythona i narzędzia Microsoftu do kompilowania
bibliotek (siedem gigabajtów plus aktualizacje Windowsa), a CraftMyPlan nie ma
ani jednej biblioteki do skompilowania. **Zamknij to okno krzyżykiem** — Node
jest już wtedy zainstalowany, sam napis o tym mówi („You can close this window
to stop now").

Potem wystarczy kliknąć plik w głównym katalogu projektu:

| System | Plik |
|---|---|
| Mac | `Uruchom CraftMyPlan.command` |
| Windows | `Uruchom CraftMyPlan.bat` |

Sprawdza wersję Node'a, uruchamia konsolę i sam otwiera przeglądarkę pod
`http://localhost:4173`. Okno terminala musi zostać otwarte — jego zamknięcie
wyłącza aplikację. Gdy czegoś brakuje, plik mówi po polsku czego i zostawia
okno otwarte, zamiast zniknąć.

**Kliknięcie drugi raz nic nie psuje.** Gdy konsola już chodzi, plik po prostu
otwiera przeglądarkę i kończy pracę — nie próbuje uruchomić drugiej. Gdy port
zajmuje inny program, mówi to wprost i podpowiada, jak uruchomić konsolę na
innym porcie.

> Na Macu przy pierwszym kliknięciu system może odmówić otwarcia pliku
> pobranego z internetu. Wtedy: **prawy przycisk → Otwórz → Otwórz**. Raz.

> Na Windowsie może wyskoczyć niebieskie okno „System Windows ochronił Twój
> komputer". Wtedy: **Więcej informacji → Uruchom mimo to**. Też raz.
>
> Pobraną paczkę trzeba najpierw **rozpakować** — prawy przycisk na pliku ZIP →
> „Wyodrębnij wszystkie". Kliknięcie pliku w podglądzie ZIP-a nie zadziała,
> bo obok niego nie ma reszty projektu; program powie wtedy wprost, że nie
> znalazł katalogu `konsola`.

### Telefon klienta

Link dla klienta **działa z telefonu od razu** — wystarczy, że telefon jest
w tej samej sieci Wi-Fi, a komputer z konsolą włączony. Hasło nie jest do tego
potrzebne: kluczem do planu jest sam link.

Jedno zastrzeżenie: adres z paska przeglądarki (`localhost`) na cudzym
telefonie znaczy *ten telefon*, więc nie da się go wysłać. Okno „Link dla
klienta" podaje pod spodem właściwy adres — ten z numerami, na przykład
`http://192.168.0.14:4173/k/…`. Ten trzeba przepisać albo wysłać.

Ten sam adres wypisuje się w czarnym oknie zaraz po uruchomieniu konsoli,
pod nagłówkiem „Z telefonu w tej samej sieci".

#### Telefon ładuje stronę bez końca

Biała strona i pasek postępu, który stoi, albo „serwer przestał odpowiadać" —
to **nie jest zły adres**. Zły adres kończy się natychmiastowym „nie można
połączyć". Zawieszenie znaczy, że pakiety **znikają po drodze**.

Poniżej kolejność, która to rozstrzyga. Spisana po pierwszym prawdziwym
uruchomieniu u trenera, gdzie zajęło to półtorej godziny — bo dwie pierwsze
rzeczy z tej listy wyglądają na zrobione, kiedy zrobione nie są.

**1. Czy konsola w ogóle odpowiada.** Na **komputerze** otwórz
`http://ADRES-Z-NUMERAMI:4173/zdrowie` (z numerami, nie `localhost`). Słowo
`ok` znaczy, że szukać trzeba między urządzeniami. Cisza — że konsola nie
chodzi (zamknięte czarne okno, wyłączony komputer) albo adres jest nieaktualny.

**2. Czy oba urządzenia są w jednej sieci.** Adres telefonu: iOS — Ustawienia →
Wi-Fi → ⓘ → „Adres IP"; Android — Ustawienia → Wi-Fi → nazwa sieci. Pierwsze
trzy liczby muszą się zgadzać z adresem komputera (`192.168.100.` **.19** vs
`192.168.100.` **.6** — zgadza się). Jeśli nie — telefon siedzi w sieci
gościnnej albo na wzmacniaczu z własnym adresowaniem i żadne ustawienie
Windows tego nie naprawi.

**3. Profil sieci na karcie, która jest naprawdę używana.** To jest ta pułapka,
która kosztuje najwięcej. Adres IP **i** ustawienie „Publiczna/Prywatna"
należą do **karty sieciowej**, nie do komputera. Kabel ma własne, Wi-Fi ma
własne. Przepięcie się z jednego na drugie zmienia oba naraz — a strony
ustawień Wi-Fi w ogóle nie pokazują „Typu profilu sieciowego", dopóki Wi-Fi
nie jest używane, więc można go tam szukać do wieczora.

Ustawienia → Sieć i internet → kliknij połączenie z dopiskiem **„Połączono"**
(`Ethernet` przy kablu, nazwa sieci przy Wi-Fi) → **„Typ profilu sieciowego"**
→ **Prywatna**. Na „Publicznej" Windows celowo ukrywa komputer przed całą
siecią lokalną.

**4. Zgoda dla Node'a w zaporze.** Wyszukaj „zapora" → Zapora Windows Defender
→ „Zezwalaj aplikacji…" → **„Zmień ustawienia"** (bez tego kwadraciki są
zablokowane) → **Node.js JavaScript Runtime**, kolumna **Prywatne**.

Na liście potrafią być **dwa wpisy o tej samej nazwie, z odwrotnie
zaznaczonymi kolumnami** — jeden z „Prywatne", drugi z „Publiczne". Zaznaczyć
trzeba **Prywatne przy obu**; wystarczy jeden wpis bez tego, żeby połączenie
nie przechodziło. Gdy Node'a nie ma wcale: „Zezwól na dostęp innej aplikacji"
→ `C:\Program Files\nodejs\node.exe`.

**5. Router rozdziela urządzenia.** Rzadsze, zwykle na sieciach dla gości
(*izolacja klientów*, *AP isolation*). Sprawdza się to najszybciej hotspotem
z telefonu: podłącz do niego komputer i telefon, odczytaj nowy adres komputera
i spróbuj linku. Jeśli tam działa — winny jest router.

Osobna przyczyna, niezwiązana z siecią: **przeglądarka wbudowana w Messengera
czy WhatsAppa**. Otwórz link w zwykłej przeglądarce (••• → „Otwórz
w przeglądarce").

### Hasło do konsoli trenera

To osobna sprawa. Sama konsola — ekrany, na których układasz plany — bez hasła
obsługuje **tylko ten komputer**; każde inne urządzenie w sieci dostaje odmowę.
Hasło zdejmuje to ograniczenie i jest warunkiem postawienia konsoli na serwerze
(`WDROZENIE.md`). Ustawia się je kliknięciem:

| System | Plik |
|---|---|
| Mac | `Ustaw haslo konsoli.command` |
| Windows | `Ustaw haslo konsoli.bat` |

Pyta o e-mail i hasło (minimum 10 znaków) i wypisuje adresy, pod którymi
konsola jest widoczna w sieci. Od tej chwili prosi o logowanie także na tym
komputerze; `npm run haslo -- --usun` cofa to. Hasło działa natychmiast, bez
restartu konsoli — wystarczy odświeżyć stronę.

Z terminala, dla tych którzy wolą:

```bash
cd konsola
npm start          # → http://localhost:4173
```

Eksport i import arkusza wymagają dodatkowo Pythona z biblioteką `openpyxl`
(`pip install openpyxl`). Bez nich reszta konsoli działa normalnie.

## Aktualizacja — i gdzie są Twoje dane

Konsola wypisuje przy starcie, gdzie trzyma bazę:

```
  Dane: /Users/ty/Desktop/Fitness-plans-mvp/konsola/dane/craftmyplan.db
```

To jest **jedyny plik, na którym Ci zależy**: wszyscy klienci, wszystkie cykle,
oceny i waga. Reszta katalogu to program, który da się odtworzyć w każdej chwili.

### Aktualizacja jednym kliknięciem

| System | Plik |
|---|---|
| Mac | `Aktualizuj CraftMyPlan.command` |
| Windows | `Aktualizuj CraftMyPlan.bat` |

Pobiera najnowszą wersję programu i podmienia pliki **w tym samym katalogu**.
Katalogu `konsola/dane/` nie dotyka w ogóle — klienci, plany, oceny i waga
zostają na miejscu. Przed podmianą robi kopię bazy, a pliki, których nie ma
już w paczce, tylko wypisuje, zamiast je kasować. Konsola musi być wtedy
zamknięta; jeśli działa, narzędzie odmawia i mówi dlaczego.

Z terminala to samo: `npm run aktualizuj` pokazuje, co by się zmieniło,
`npm run aktualizuj -- --wykonaj` zmienia naprawdę.

> **Jeśli zamiast tego pobierasz ZIP z przeglądarki** — uważaj. Nowa paczka
> rozpakowuje się do **nowego katalogu obok starego**, razem z pustym `dane/`.
> Twoi klienci zostają w starym, a konsola z nowego katalogu wystartuje pusta.
> Zanim skasujesz stary folder, przenieś z niego cały katalog `konsola/dane/`.

### Klienci zostali w poprzedniej paczce

Jeśli konsola wystartowała pusta, bo dane zostały w starym katalogu — nie
szukaj ich po dysku ręcznie. Od tego jest osobny plik:

| System | Plik |
|---|---|
| Mac | `Odzyskaj dane.command` |
| Windows | `Odzyskaj dane.bat` |

Przeszukuje katalog domowy i okolice projektu, otwiera każdą znalezioną bazę
i wypisuje, ilu jest w niej klientów i kiedy była ostatnio używana. Wybierasz
numer, resztę robi sam — razem z plikami obocznymi, o które najłatwiej się
potknąć. Dotychczasową bazę odkłada wcześniej do `kopie/`, więc pomyłka
w wyborze jest do cofnięcia.

Z terminala: `npm run znajdz-dane` wypisuje listę, `npm run znajdz-dane --
--wykonaj 2` przenosi drugą pozycję.

Dlaczego to w ogóle powstało: pierwsze ręczne przeniesienie danych między
paczkami zajęło u trenera godzinę i skończyło się folderem „dane — kopia"
wklejonym sam w siebie. Po drodze było sześć kopii projektu w dwóch miejscach,
schowek skasowany przez skopiowanie ścieżki i baza, w której `craftmyplan.db`
miał cztery kilobajty, a plik obok niego 1,7 MB. Każdy z tych kroków da się
zrobić źle po cichu.

> **Przenoś cały katalog `dane/`, nigdy sam plik `craftmyplan.db`.** Baza
> chodzi w trybie WAL: świeże zapisy siedzą w pliku obok, `craftmyplan.db-wal`,
> i trafiają do głównego dopiero co jakiś czas. Zdarza się, że `.db` ma cztery
> kilobajty i datę sprzed tygodnia, a `-wal` obok niego prawie dwa megabajty
> z dzisiaj — wtedy skopiowanie samego `.db` daje bazę sprzed tygodnia i nic
> tego nie sygnalizuje. Katalog `dane/` zawiera oba pliki plus kopie zapasowe.

> **Nie trzymaj projektu w OneDrive, na Dysku Google ani w Dropboxie** —
> także nie na Pulpicie, jeśli Twój Pulpit jest synchronizowany (ścieżka
> `C:\Users\…\OneDrive\Pulpit`). Synchronizacja podmienia i blokuje pliki
> w trakcie pracy, a baza otwarta w tej samej chwili potrafi się przez to
> uszkodzić. Dobre miejsce to zwykły katalog na dysku, na przykład
> `C:\CraftMyPlan`. Kopie zapasowe konsola robi sama.

Kto pobrał projekt przez `git clone` (polecenie w sekcji wyżej), ma jeszcze
trzecią drogę — jedna komenda, dane nietknięte:

```bash
git pull origin claude/craftmyplan-training-app-hokugh
```

Niezależnie od sposobu — kopie zapasowe robią się same, raz na dobę i przed
każdą migracją, i leżą w `konsola/dane/kopie/`.

## Konsola trenera

Układasz plan (5 dni × 12 slotów), widzisz ciężary i analizę na żywo, kontrola
pokazuje co blokuje wysyłkę, przycisk eksportuje arkusz w formacie 5.18.
Sprawdzone całe kółko, jednym poleceniem (`npm run sprawdz-kolko`): plan
z konsoli → arkusz → przeliczenie w LibreOffice (**758 wartości zgodnych
z silnikiem**) → wczytanie z powrotem do konsoli (**786 wartości identycznych
z planem wyjściowym, zero różnic**).

> **Częściowo nieaktualne:** klient dostaje dziś link do aplikacji, a nie arkusz. Eksport arkusza działa przy planach na 6 tygodni; ekranu wczytywania arkusza nie ma od 19.10.2026 (zostało `npm run wczytaj-arkusze`).

Dwie rzeczy, których arkusz nie miał: karta **Realizacja** (czy klient w ogóle
ćwiczy — domknięte i zaczęte treningi tydzień po tygodniu) i **1RM z serii
roboczych** (propozycja nowego 1RM policzona z tego, co klient faktycznie
podnosił, zamiast kolejnej serii maksymalnej). Do tego moduły **Oddech** i
**Bieg** — te same kalkulatory co w zakładkach ODDECH i BIEG, sprawdzone
wartość po wartości.

**Kartoteka klienta** — konsola myśli ludźmi, nie dokumentami. Lista klientów
na wejściu, a w kartotece każdego z nich: wszystkie cykle po kolei, 1RM przez
kolejne cykle, obciążenie i wzorce ruchu cykl po cyklu, frekwencja i waga.
Link dla klienta jest jeden i na stałe — nowy cykl nie wymaga wysyłania nowego
adresu.

> **Nieaktualne od listopada 2026:** kartoteka to dziś profil klienta z zakładkami Plany, Analiza i Historia ćwiczenia.

**Asystent AI** — dwa przyciski: *Zaproponuj szkielet* (układ dni z konkretnymi
ćwiczeniami z BAZY, pod cel, staż i sprzęt) i *Odczytaj analizę* (co wynika
z policzonych liczb, słowami). Granica jest ostra i pilnowana testami: **AI nie
liczy ciężaru, RPE ani serii** — od tego jest silnik. Bez klucza do API funkcja
jest wyłączona, a cała reszta konsoli działa tak samo.

Konsola ma własny przegląd: `npm run przeglad-ekranow` przechodzi drogą trenera
w prawdziwej przeglądarce — lista, plan, eksport, wczytanie arkusza z powrotem,
kartoteka — i po każdym kliknięciu pyta serwer, czy coś się faktycznie
zapisało. Wyszły z tego cztery błędy niewidoczne w testach: **serii maksymalnej
nie dało się wpisać wcale**, bo dwa pola kasowały się nawzajem, a wczytanie
własnego, dopiero co wyeksportowanego arkusza dawało **pusty plan i komunikat
o powodzeniu**.

Szczegóły: [`konsola/README.md`](konsola/README.md).

## Aplikacja klienta

W konsoli: **Link dla klienta** → wysyłasz adres → klient otwiera na telefonie.
Widzi dzisiejszy trening z policzonymi ciężarami, ocenia jednym dotknięciem,
działa bez zasięgu.

Pętla się domyka: ocena klienta zmienia ciężar w kolejnym tygodniu, bez
odsyłania arkusza. Kto chce, dopisuje jeszcze, ile faktycznie podniósł — i z
tego wychodzi nowe 1RM oraz jego własny ekran postępu.

Kto woli być prowadzony, dotyka **`▶ Prowadź mnie seria po serii`**: jeden panel
naraz, licznik przerwy liczony z `coeff` ćwiczenia, superserie naprzemiennie.
Miejsce w treningu zostaje w telefonie, więc przerwany trening da się podjąć
tam, gdzie się skończyło.

> **Nieaktualne od 24.12.2026:** licznik przerw jest domyślnie wyłączony, klient włącza go sam.

Serie maksymalne nie są obowiązkowe. Klient może **zacząć trening od razu**
i dobrać ciężar według RPE z planu — pierwsza wpisana seria zamienia się w 1RM,
a z niego liczy się cały cykl. W konsoli widzisz przy takim 1RM, z której serii
przyszło.

Że ta pętla naprawdę się domyka, sprawdza `npm run przeglad-klienta`: otwiera
link na ekranie telefonu i przechodzi ją całą — ocena „za łatwe” w pierwszym
tygodniu podnosi ciężar w drugim z 90 na 95 kg. Szczegóły i uwagi
o bezpieczeństwie: [`klient/README.md`](klient/README.md).

## Postawienie na serwerze

Konsola domyślnie chodzi na Twoim komputerze i wtedy nic więcej nie trzeba.
Gdy ma być dostępna z telefonu i z drugiego komputera — a klienci mają
otwierać linki niezależnie od tego, czy Twój laptop jest włączony:

**[`WDROZENIE.md`](WDROZENIE.md)** — instrukcja od zera. Serwer, domena,
HTTPS z automatycznym certyfikatem, kopie zapasowe raz na dobę.

Kopie robią się same także na laptopie: raz na dobę i przed każdą migracją
bazy. Nie trzeba o nich pamiętać — bo o kopiach, o których trzeba pamiętać,
się nie pamięta.

## Poprawki do arkusza

[`arkusz/`](arkusz/README.md) robi z 5.17 plik **5.18** z czterema poprawkami:
TOP SET czytający bój główny zamiast pierwszego slotu, dwie brakujące formuły
(`START!B7` i `T1!G8`), które wyszły przy testowaniu, oraz pusty RPE znaczący
„w tym tygodniu TOP SETU nie ma" — bez tego wyczyszczona komórka dawała TOP SET
na 0 kg zamiast pustego wiersza. Oryginał zostaje nietknięty, każda poprawka
jest do pominięcia osobno.

## Jak to jest sprawdzane

Sześć poleceń, każde jedną komendą. Nie są ozdobą — każde powstało po błędzie,
którego poprzednie nie umiały złapać.

```bash
cd konsola
npm test                    # 1056 testów (25.12.2026), bez żadnych narzędzi zewnętrznych
npm run przeglad-ekranow    # klikanie po konsoli w prawdziwej przeglądarce
npm run przeglad-klienta    # pętla klienta na telefonie, z trybem offline
npm run sprawdz-kolko       # konsola → arkusz → konsola, wartość po wartości
npm run sprawdz-odpornosc   # 108 prób zapytania API źle
npm run sprawdz-skale       # 40 klientów × 6 cykli — czy nadąża
npm run sprawdz-wdrozenie   # cała ścieżka wdrożeniowa na obrazie Dockera
```

Po co tyle rodzajów: **każdy łapie co innego, a żaden nie łapie wszystkiego.**
Testy jednostkowe nie dotykają przeglądarki i nie wykryły, że zakładki tygodni
nie działają. Przeglądy klikane chodzą po adresach, które aplikacja generuje
sama, i nie wykryły, że jedno wejście na `/klient/` kładło serwer. Kontrola
odporności pytała najpierw tylko o kody odpowiedzi i nie wykryła, że serwer
przyjmuje ciężar −100 kg. Za każdym razem brakującą kategorię pokazywał
dopiero błąd, który się przez nią przecisnął.

## Gdzie to jest

Fazy 0–6 z [`04-roadmapa.md`](docs/04-roadmapa.md) są domknięte: jądro
sprawdzone przeciwko arkuszowi, konsola trenera, aplikacja klienta, to czego
arkusz nie umiał, wersja produkcyjna (baza, logowanie, wdrożenie, kopie),
warstwa AI, kartoteka klienta i progresja z szablonu.

**Czego jeszcze nie było: prawdziwego klienta.** Aplikacja nie poprowadziła
jeszcze ani jednego cyklu z żywym człowiekiem — i to jest teraz jedyna rzecz,
która realnie posunie ją dalej. Wszystko, co dało się sprawdzić bez tego,
zostało sprawdzone; kolejne błędy tej klasy, co dotychczasowe, wychodzą już
tylko z używania.

> **Nieaktualne:** klienci już trenują z aplikacją (np. punkty 16 i 195 roadmapy). Po fazach 0–6 doszło prawie 200 kolejnych punktów.

Otwarte decyzje — liczenie ćwiczeń jednostronnych i to, czy aplikacja ma kiedyś
przechowywać dane o zdrowiu — są zapisane na końcu roadmapy. Model SaaS dla
innych trenerów (rejestracja, subskrypcje) jest świadomie odłożony: najpierw
narzędzie ma być używane na co dzień.

> **Nieaktualne od 25.09.2026:** ćwiczenia jednostronne są rozstrzygnięte (punkt 3a roadmapy). Aktualna lista spraw otwartych: [`docs/05-do-zrobienia.md`](docs/05-do-zrobienia.md).
