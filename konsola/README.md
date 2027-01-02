# Konsola trenera

Plany powstają tutaj, do klienta idą jako arkusz. Klient nie zauważa zmiany.

> **Nieaktualne:** to opis z pierwszej fazy. Dziś klient dostaje **link do aplikacji w telefonie**, a arkusz jest dodatkowym eksportem dla planów na 6 tygodni.

```bash
cd konsola
npm start          # → http://localhost:4173
```

Nic nie trzeba instalować ani stawiać. Node 22, zero zależności, dane w jednym
pliku SQLite obok. Chodzi na Twoim komputerze i nic nie wychodzi na zewnątrz —
z jednym wyjątkiem, który sam włączasz kluczem do API: [asystent](#asystent--co-robi-a-czego-nie).
[Analiza ruchu](#analiza-ruchu-od-07102026) pobiera z internetu tylko bibliotekę
MediaPipe i model (raz) — film i wyniki zostają na urządzeniu.

> **Nieaktualne:** konsola może też stać na serwerze ([`WDROZENIE.md`](../WDROZENIE.md)). Poza asystentem AI wysyła na zewnątrz powiadomienia na telefony klientów, a filmy ćwiczeń odtwarza YouTube. Plan ma od 4 do 12 tygodni, więc „sześć tygodni” niżej to długość domyślna.

## Co robi

**Układasz plan** — 5 dni × 12 slotów, ćwiczenie wybierasz z listy filtrowanej
kategorią szkieletu. Serie, powtórzenia i RPE ustawiasz osobno dla każdego
z sześciu tygodni.

**Szablony z Base44** — lista *Szablon z Base44* przy planie wstawia jeden
z 12 Twoich szablonów (Klasyczny, Rozbudowany, Hipertroficzny – 1…4 dni):
dni, numerację, kategorie pozycji i TOP SET. Ćwiczenia wybierasz sam albo
losujesz (niżej). Liczby liczy *Część planu*; kontynuacja „(cz. 2)” to ten sam
szablon z drugą częścią.

**Dobierz ćwiczenia** (od 02.10.2026) — jednym kliknięciem, do kategorii
z kolumny *Szkielet* (z szablonu albo ustawionych przez Ciebie w Twojej
kolejności). Reguła z generatora Base44: **A** — bój (współczynnik 1,0,
najpierw klasyczne: przysiady, martwe ciągi, wyciskanie leżąc, podciąganie
z obciążeniem), **B** — złożone (0,75), **C–E** — akcesoria (0,5 i mniej);
w kategorii bez takiego ćwiczenia najbliższy współczynnik. To samo ćwiczenie
nigdy dwa razy w dniu; bój na A może wrócić w innym dniu, akcesoria nie
powtarzają się w planie, dopóki kategoria ma inne. Pomija ćwiczenia „DO
WERYFIKACJI”. Ćwiczenia plyometryczne (Box jump itp.) wstawia tylko tam, gdzie
kategoria to „Plyometria”, choć są też np. w Lower push (od 02.01.2027). *do pustych* — tylko pozycje bez ćwiczenia, Twoje wybory
zostają; *wszystko od nowa* — po pytaniu losuje wszystkie, poza pozycjami,
przy których klient już coś zapisał. Losowanie według reguły, nie AI; serii,
powtórzeń, RPE i ciężarów nie dotyka. Silnik: `dobor-cwiczen.ts`, serwer:
`POST /api/plany/:id/dobierz`.

**Rozgrzewka dnia** — *+ rozgrzewka* przy dniu: tekst wiersz po wierszu i link
do filmu. Ta sama w każdym tygodniu; klient widzi ją na początku dnia.

**Ćwiczenia pauzowane — własna progresja** (od 02.10.2026). *Bench press
paused 3sec* i *Barbell low bar squat paused 3sec* (dodany do BAZY, film do
dopisania) liczą się progresją z Twojej periodyzacji, na każdej pozycji:
cz.1 = Blok I, cz.2 = Blok II, T1–T5 jak w arkuszu, T6 jak T5. Wyciskanie:
cz.1 5×3 @7,5 · 5×3 @8 · 4×3 @8 · 5×3 @8,5 · 5×2 @8,5 (·T6 jak T5), cz.2 5×4 @8 ·
5×4 @8 · 5×3 @8 · 5×4 @9 · 4×3 @8,5. Przysiad: cz.1 jak RAW squat z Bloku I
(4×5 @7 · 4×5 @8 · 4×5 @8,5 · 4×4 @8,5 · 4×4 @9), cz.2 jak pause lowbar
z Bloku II (4×5 @8 · 4×5 @8,5 · 4×4 @8,5 · 4×4 @9 · 4×5 @9). Ciężar z 1RM tego
ćwiczenia i RPE, co tydzień — przy 1RM ≈ 102 kg wychodzi 85 · 87,5 · 90 ·
92,5 kg, jak w Twoim arkuszu. Przy Lp. znacznik „P”; „G” przełącza na zwykły
bój i z powrotem. W hipertrofii jak dotąd, chyba że „S”. Zmiana części planu
pyta o przepisanie także ich liczb. Eksport wpisuje do arkusza powtórzenia
i ciężary wprost (arkusz tej progresji nie zna). Silnik: `PROGRESJA_PAUZY`,
`pauzaSlotu` w `szablon-boju.ts`.

**Dwubój — rwanie i zarzut w % 1RM** (od 16.10.2026). Clean, Clean pins
i 31 wersji rwania i zarzutu z bibliotek (pełne, power, z zawieszenia,
z bloków, zarzut z podrzutem) liczą się własną tabelą w procentach, na każdej
pozycji. Cz.1 (blok objętościowy): 6×3 @70 · 6×3 @72 · 5×3 @75 · 6×2 @75 ·
6×2 @78 · 5×2 @80 %. Cz.2 (intensyfikujący): 6×2 @80 · 6×2 @82 · 5×2 @85 ·
8×1 @85 · 7×1 @88 · 5×1 @90 %. Deload 4×2 @70 %, TOP SET (opcjonalny) w cz.2
od T4: 88 · 91 · 93 %. Hipertrofia — tabela objętościowa („S” — siłowa tego
etapu). Skok 1 kg. W tabeli przy Lp. znacznik „D”, w kolumnie RPE stoi
procent (wpisany idzie do planu jako `procent`); „G” przełącza na zwykły bój
i z powrotem. Bez 1RM klient robi w pierwszym treningu test najcięższego
czystego powtórzenia (zapis jako seria maksymalna × 1); dobór z RPE
i propozycje 1RM z serii roboczych dwuboju nie działają celowo. Tydzień
maksów domyślnie bierze też dwubój. Eksport: powtórzenia i ciężary wprost.

**Bój główny przyciskiem „G"** — przy ćwiczeniu: podświetlone, gdy liczy się jak
bój (progresja bloku, ciężar z RPE co tydzień). Od 16.10.2026 bojem są
**przysiady, martwe ciągi i bench ze sztangą — na każdej pozycji** (lista
`BOJE`: 9 z BAZY, 21 wariantów z bibliotek); bench na B1 nie wymaga już „G”.
Pozostałe złożone (hip thrust, RDL, push press, podciąganie i dipy z obciążeniem,
wykroki, Landmine core, Squat izo) liczą się jak akcesoria, także na A1.
Pauzowane i dwubój — własne progresje. Kliknięcie „G” zmienia rolę w obie
strony. Plan wczytany z arkusza zostaje jak w arkuszu (rozbieżność zapisana
jako „G”); migracje bazy v9/v10 zdjęły liczby, które „wpisz progresję” wpisał
przy starej roli ćwiczenia.

**Cztery części planu** — siłowe *objętość (cz.1)* i *intensywność (cz.2)*
oraz *hipertrofia (cz.1)* i *hipertrofia (cz.2)*, obie bez TOP SETU:

| | bój główny | akcesoria złożone (coeff ≥ 0,75) | izolacje |
|---|---|---|---|
| hipertrofia cz.1 | 4 × 12 → 13 → 14, RPE 8, potem 9 | 10–12 | 12–14 |
| hipertrofia cz.2 | 4 × 10 → 11 → 12, RPE 8, potem 9 | 8–10 | 10–12 |

**Bój siłowy w hipertrofii — przycisk „S"** przy boju głównym (tylko w planie
hipertroficznym): ten bój liczy się jak w części siłowej — przy cz.1 jak
*objętość*, przy cz.2 jak *intensywność* — razem z TOP SETEM, który włącza się
przy nim sam. Akcesoria zostają hipertroficzne. Drugie kliknięcie wraca do
hipertrofii i zdejmuje TOP SET.

**Po cyklu: deload i maksy** — przełączniki *+ deload* i *+ maksy* dokładają
tydzień 7 (serie i powtórzenia z T6, RPE o 1 niżej, bez TOP SETU) i tydzień 8
(1 × 1 @ RPE 10, wszystkie boje jednego dnia). W zakładce maksów zaznaczasz
boje — domyślnie przysiady, wyciskanie leżąc i martwe z planu — i widzisz
wynik klienta obok obecnego 1RM. *Nowa wersja* bierze ten wynik jako serię
maksymalną sama. Eksport do arkusza dokłada wtedy zakładki *T7 deload* i *T8 maksy*
z liczbami policzonymi w konsoli (bez formuł — szablon 5.18 zna sześć tygodni).

**Widzisz skutki od razu.** Ciężar, stres na trzech osiach, bilans wzorców ruchu,
obciążenie tydzień po tygodniu z oceną normy — wszystko przelicza się przy każdej
zmianie, tak jak w arkuszu.

**Kontrola przed wysyłką.** Panel po prawej pokazuje, co blokuje wysyłkę (pusty
plan, brak serii maksymalnej, powtórzenia poza tabelą) i co warto sprawdzić
(ćwiczenie bez nagrania, niezgodne ze szkieletem, powtórka z poprzedniego cyklu).

**Eksport do arkusza** — `Eksportuj arkusz` tworzy plik w formacie 5.18
z żywymi formułami, walidacjami i zakładkami ODDECH/BIEG i pobiera go na
urządzenie, na którym otwarta jest konsola (laptop: Pobrane; iPad: Pliki →
Pobrane). Na serwerze nic po nim nie zostaje.

**Wczytanie istniejącego planu** — od 19.10.2026 bez przycisku w konsoli
(trener: „z konsoli trenera usuńmy opcję wczytaj z arkusza”). Mechanizm został:
`npm run wczytaj-arkusze` przenosi cały katalog plików `.xlsx` w układzie
5.17/5.18, a serwer przyjmuje pojedynczy plik pod `POST /api/import` — z tego
korzysta przegląd ekranów, sprawdzając, że wyeksportowany arkusz wraca z tymi
samymi ćwiczeniami. Ćwiczenia, których nie ma w BAZIE, są wypisywane osobno —
te sloty zostają puste i trzeba je dobrać ręcznie.

**Widzisz, czy klient ćwiczy.** Karta *Realizacja* pokazuje treningi tydzień
po tygodniu: kropka pełna to trening domknięty, blada to zaczęty (klient oceniał
ćwiczenia, ale nie kliknął „Zakończ trening" — na siłowni zdarza się to
notorycznie). Na liście klientów każdy ma sygnał: *aktywny* / *zwolnił* /
*stanął*. Arkusz nie odpowiadał na to pytanie w ogóle.

**Co klient faktycznie podniósł.** Pod ciężarem z planu, w tabeli oglądanego
tygodnia, stoi drobna linijka *„zrobione: 90 · 85 · 80 kg × 6"* — wszystkie
serie, które klient wpisał przy tym ćwiczeniu. Wpisy sprzed 23.09.2026 znają
tylko najcięższą serię i tak się pokazują.

**1RM z serii roboczych.** Jeśli klient wpisuje, ile faktycznie podniósł, konsola
proponuje nowe 1RM policzone z tych serii — zamiast wysyłać go na kolejną serię
maksymalną. Przy każdej propozycji widać, z czego wyszła i czy można jej ufać.
Przyjmujesz kliknięciem; bez kliknięcia nic się nie zmienia.

Ta propozycja czeka też na początku nowego cyklu — i tam jest najbardziej
potrzebna. Serie maksymalne przechodzą do nowego planu razem z doborem
ćwiczeń, więc wygląda on na kompletny, a liczy z 1RM sprzed sześciu tygodni:
klient przez ten czas urósł, każdy ciężar wychodzi za lekki i **nic tego nie
widać**. Wykonania z poprzedniego cyklu są najlepszym, co w tym momencie mamy,
więc konsola wyciąga je stamtąd i podpisuje: „Z cyklu 1.0 — ten dopiero się
zaczyna". Wykonanie z bieżącego cyklu, gdy już będzie, wygrywa ze starszym.

**Ciężar wpisany ręcznie.** Kolumna CIĘŻAR jest polem, nie napisem — zasada
ta sama co przy powtórzeniach: **puste znaczy „licz automatem"**, a podpowiedź
pokazuje, co z tego wychodzi. Wpisana liczba wygrywa, dostaje kropkę i ramkę
w kolorze akcentu, a kontrola planu wymienia wszystkie takie miejsca — ciężar,
który nie reaguje ani na 1RM, ani na oceny klienta, nie może wyglądać jak reszta.

Do czego to służy: maszyna z ustalonymi płytkami, ograniczenie po kontuzji,
ćwiczenie z progresją „ręczne ustawienie", slot bez serii maksymalnej, który
mimo to ma dziś mieć ciężar. Silnik przyjmował to od początku (`ciezarOverride`
zachowywany przez progresję, czyszczony przy nowym cyklu) — brakowało jedynego,
co widzi trener: miejsca, w którym da się wpisać. W arkuszu było to zwykłe
wpisanie liczby do komórki z formułą.

Przez arkusz przechodzi tak samo: w wyeksportowanym pliku w tej komórce staje
liczba zamiast formuły, a przy wczytaniu z powrotem wraca jako nadpisanie.
Sprawdza to `npm run sprawdz-kolko`.

**Inne ćwiczenie w wierszu** (np. w nowej wersji planu) zaczyna bez komentarza 💬
i bez opcji po lewej: TOP SET, „G”, „S”, „R”, „↗”, „±”, „W”. Serie, powtórzenia
i RPE wpisane ręcznie zostają. ⌘Z / „Cofnij” oddaje wszystko (`reset-cwiczenia.js`).

**Podmiana ćwiczenia w środku cyklu.** Kontuzja w czwartym tygodniu, zajęty
stojak, cokolwiek — zmieniasz ćwiczenie w slocie, w którym klient przerobił już
trzy tygodnie. Konsola pyta wtedy **od którego tygodnia** ma obowiązywać zmiana:

- **Od T4** — przerobione tygodnie zostają takie, jakie były. Tak robi to arkusz
  i tak wygląda prawda: klient zrobił tamto ćwiczenie, nie to nowe.
- **Od początku cyklu** — przepisuje wszystko, także tygodnie, które się odbyły.
  Do prostowania pomyłek, nie do kontuzji.

> **Dlaczego to nie jest drobiazg.** Zanim to powstało, każda podmiana
> przepisywała cały cykl. Ekran postępu klienta pokazywał wtedy, że podniósł
> 110, 115 i 120 kg w ćwiczeniu, **którego nigdy nie robił** — a tydzień pierwszy
> w planie zmieniał ciężar ze 102,5 na 87,5 kg. Zapis tego, co się faktycznie
> odbyło, był po cichu przepisywany.

Silnik przy podmienionym ćwiczeniu nie sięga po jego serię maksymalną, tylko po
1RM podany wprost — dokładnie jak arkusz w kolumnie AA. Konsola przepisuje tam
serię maksymalną nowego ćwiczenia, jeśli jest w planie, więc ciężar liczy się od
razu. Przez arkusz przechodzi to tak samo: podmieniony tydzień ma w kolumnie
ĆWICZENIE inną nazwę, a wczytanie z powrotem odtwarza podmianę.

**Podmiana ćwiczenia, które klient już ocenił.** Mnożnik adaptacji liczy się
z odczuć **slotu**, nie ćwiczenia — tak samo jak w arkuszu. Po podmianie oceny
zostają i działają dalej: dwa razy „za łatwe" przy przysiadzie podniosłoby
o 10% ciężar ćwiczenia, którego klient nawet nie robił. W arkuszu było
identycznie, tylko trener miał ten wiersz przed oczami.

Konsola pyta w chwili podmiany: zostawić oceny czy wyczyścić. Nie decyduje za
Ciebie, bo bywa, że to ten sam ruch na innym sprzęcie i oceny mają prawo zostać.
Czyszczone są wyłącznie oceny **w planie** — historia wykonań klienta zostaje
w obu przypadkach, bo ten trening naprawdę się odbył.

**Wymaga uwagi.** Panel na górze listy: kto stanął (ponad 10 dni bez treningu),
komu wysłałeś plan, a on nie zaczął, kto nie dostał linku, komu kończy się cykl.
Cała jego wartość polega na tym, że **milczy, gdy nie ma o czym mówić** — panel
wołający o wszystkich jest tym samym co panel wyłączony. Pilnuje tego trzynaście
testów, które cofają daty w bazie, bo inaczej sprawdzenie „ktoś nie ćwiczy od
jedenastu dni" trwałoby jedenaście dni.
Jeden wiersz na klienta i tylko o jego bieżącym planie — szkice to jeszcze nie
zobowiązanie, a zamknięte cykle nie mają po co wołać. Przy kilkunastu klientach
arkusz wymagał otwarcia kilkunastu plików, żeby to zauważyć.

**Kartoteka klienta.** Konsola myśli ludźmi, nie dokumentami: na wejściu jest
lista klientów, a cykle leżą w kartotece każdego z nich. Widać tam wszystkie
plany po kolei, 1RM przez kolejne cykle (`100 → 112,5 → 125 kg`), obciążenie
i wzorce ruchu cykl po cyklu, frekwencję i wagę ciała. Porównanie dwóch
sąsiednich cykli mówi, co się zmieniło; kartoteka odpowiada na pytanie szersze —
co się dzieje z tym człowiekiem od roku.

**Jeden link na klienta, na stałe.** Wcześniej token dostępowy wisiał przy
planie, więc każdy nowy cykl znaczył nowy adres do wysłania, a stary link
zamrażał klienta na poprzednim planie. Teraz link należy do klienta: oznaczasz
nowy plan jako *wysłany* i klient widzi go pod tym samym adresem. Szkice nie są
widoczne — do czasu wysyłki klient widzi „trener przygotowuje Twój plan".

**Porządek w kartotekach.** Literówka w nazwisku zakłada drugą osobę, a widać
to zwykle po cyklu pracy. Dlatego kartoteka ma trzy operacje: *zmień nazwę*
(identyfikator zostaje, więc historia się nie rozjeżdża), *połącz* (przenosi
cykle, wykonania i wagę do właściwej kartoteki i kasuje pomyłkową — link
przechodzi, jeśli cel jeszcze go nie ma) i *usuń*. Zmiana nazwy na nazwę
istniejącego klienta jest odrzucana z podpowiedzią, żeby nie powstały dwie
kartoteki o tej samej nazwie.

**Wypełnianie sześciu tygodni.** Nie jest potrzebne: puste pola liczą się same i pokazują wynik na szaro. *Wpisz progresję* (do 27.09 „progresja 5.18”) wpisuje te liczby na stałe do wszystkich tygodni
blok z Twojego szablonu, a **która** to progresja, zależy od przełącznika
*Część planu*:

| Część planu | Bój główny przez sześć tygodni |
|---|---|
| objętość (cz.1) | 6×6 @6,5 → 5×6 @7 → 5×5 @7 → 4×5 @7,5 → 5×4 @7,5 → 6×3 @7,5 |
| intensywność (cz.2) | 6×4 @7 → 6×4 @7 → 5×4 @7,5 → 5×3 @7,5 → 5×3 @8 → 6×2 @8 |

Akcesoria w obu przypadkach: trzy serie przy RPE 8 w pierwszym bloku i 9
w drugim, a powtórzenia liczy automat z `coeff` — na objętość 8/10, na
intensywność 6/8. Przycisk `»` przy wierszu rozprowadza bieżący tydzień tego
jednego ćwiczenia na pozostałe. Jedno i drugie zostawia oceny klienta i ręcznie
ustawione ciężary na miejscu.

**Drugi cykl tego samego klienta** to więc: *nowy cykl* (kopiuje poprzedni),
przestawienie *Części planu* na **intensywność** i wpisanie nowych serii
maksymalnych. Ćwiczenia można zostawić te same — wyższy 1RM sam podniesie
ciężary — albo podmienić; kontrola planu i tak ostrzeże, co było w poprzednim
cyklu.

**TOP SET** dodajesz przyciskiem **`T`** przy dowolnym wierszu, a drugie kliknięcie
go zdejmuje. W dniu może być ich kilka — np. przed A1 i przed B1 w Rozbudowanym;
każdy ma nad tabelą własny pasek z RPE i ciężarem. Do arkusza (eksport) idzie
pierwszy w dniu, bo arkusz ma na dzień jeden wiersz TOP SETU. RPE rośnie samo
przez cykl, tak jak w Twoich arkuszach:

| Część planu | T1 | T2 | T3 | T4 | T5 | T6 |
|---|---|---|---|---|---|---|
| objętość (cz.1) | — | 6 | 6,5 | 7 | 7,5 | 8 |
| intensywność (cz.2) | — | 7 | 7,5 | 8 | 8,5 | 9 |

W T1 TOP SETU nie ma — tak jest w arkuszach. Pole RPE w pasku nad dniem dotyczy
**tygodnia, który masz na ekranie**: puste pokazuje liczbę z szablonu jako
podpowiedź, wpisana wygrywa (także w T1 — wtedy TOP SET tam będzie),
wyczyszczenie wraca do szablonu.

Wyeksportowany arkusz niesie tę samą rampę — RPE TOP SETU ma w nim każdy tydzień
własne. Wymaga to szablonu z poprawką 4 ([`arkusz/`](../arkusz/README.md));
plik w repozytorium już ją ma.

**Ciężar akcesorium: z bloku czy z RPE.** *Akcesoria domyślnie* nad planem
ustawia to dla całego planu, ale pojedyncze ćwiczenie przestawia się
przyciskiem **`R`** przy jego wierszu — wtedy przy Lp. stoi znacznik `RPE`.
Różnica dotyczy tygodni T2, T3, T5 i T6: *trzymaj z bloku* zostawia sztangę
z pierwszego tygodnia bloku i pozwala rosnąć powtórzeniom, *licz z RPE* liczy
ciężar od nowa co tydzień, więc przy rosnących powtórzeniach sztanga schodzi.

Te liczby nie są niczyim pomysłem — zostały odczytane z
`arkusz/MasterTemplate-5-18.xlsx`. Wcześniej konsola kazała wpisywać je od zera:
przy planie na trzy dni po piętnaście pozycji to około dziewięćdziesięciu pól
i jedyne miejsce, w którym aplikacja była gorsza od arkusza.

**Status planu** ustawiasz w pasku nad planem: *szkic → wysłany → zakończony*.
To nie jest etykieta, tylko przełącznik widoczności: klient widzi wyłącznie plan
oznaczony jako wysłany. Gdy przestawiasz na *wysłany* przy otwartych błędach
kontroli, konsola wypisuje je i pyta wprost — decyzja jest Twoja, ale musi paść
świadomie. Jeśli klient nie ma jeszcze linku, dostajesz go od razu po wysłaniu.

**Działa na telefonie.** Trener nie siedzi przy biurku — między klientami
zagląda tu z telefonu. Lista, panel *Wymaga uwagi* i kartoteka układają się
w jedną kolumnę; tabela slotów, która ma osiem kolumn z polami, przewija się
we własnej ramce, a nie całą stroną. Układanie planu jest wygodniejsze na
dużym ekranie, ale zajrzenie do klienta działa wszędzie.

**Wobec poprzedniego cyklu.** Gdy plan wskazuje poprzedni cykl, karta pokazuje
różnice: objętość, wzorce ruchu, 1RM na wejściu, które ćwiczenia wróciły,
które są nowe, a które wypadły. Arkusz widzi jeden plan naraz — to porównanie
wymagało otwarcia dwóch plików obok siebie.

**Asystent.** Dwa przyciski w panelu bocznym. *Zaproponuj szkielet* — podajesz
cel, staż, sprzęt i liczbę dni, dostajesz układ dni z konkretnymi ćwiczeniami
z BAZY, z uzasadnieniem przy każdej pozycji. *Odczytaj analizę* — model czyta
policzone liczby i mówi, co z nich wynika. Szczegóły niżej: [Asystent](#asystent--co-robi-a-czego-nie).

**Oddech i bieg.** Dwa kalkulatory z zakładek ODDECH i BIEG. Wpisujesz wynik
testu TWOT — wychodzi dawka oddechowa; klient widzi ją z objaśnieniem techniki
każdego kroku (teksty z arkusza). Wpisujesz wiek i bieg testowy — wychodzi sześć
tygodni jednostek z czasem i tempem; tętno tylko orientacyjnie. Od 27.09.2026
zestaw jednostek jest stały — przy N biegach w tygodniu pierwsze N z listy:

| | jednostka | przebieg |
|---|---|---|
| 1 | Bieg spokojny | 30 min spokojnie |
| 2 | Bieg progowy | 10 min rozgrzewki · odcinki 4 min w tempie progowym, 2 min truchtu · 10 min schłodzenia |
| 3 | Długie wybieganie | 45 min spokojnie |
| 4 | Interwały | 10 min rozgrzewki · odcinki 3 min w tempie interwałowym, 2 min truchtu · 10 min schłodzenia |
| 5 | Bieg spokojny z przebieżkami | 30 min spokojnie + 6 × 20 s przebieżki |

Minuty rosną przez cykl (T4 lżejszy) i zależą od liczby biegów w tygodniu — wzory
jak w arkuszu. Klient widzi jedno i drugie na telefonie, w zakładce *Oddech i bieg*.

## Resetuj plan (od 10.10.2026)

**↺ Resetuj plan** w nagłówku planu: klient zaczyna cykl od pierwszego treningu.
Okno potwierdzenia wylicza, co zniknie (ukończone treningi, wykonania, oceny,
ciężary wybrane przez klienta, 1RM z jego treningu) i co zostaje (cały plan
trenera, serie maksymalne, waga klienta); opcjonalnie ustawia start na dziś.
Nie da się tego cofnąć. Telefon klienta po resecie zaczyna trening od pierwszej
serii (znacznik `reset_od`), a zaległe zapisy z kolejki offline sprzed resetu
serwer odrzuca.

## Wersja robocza — zmiany czekają na zatwierdzenie (od 10.10.2026)

Plan, który klient już ma, zmienia się u klienta dopiero po zatwierdzeniu.
Pierwsza zmiana trenera odkłada kopię tego, co klient widzi; nad planem pojawia
się pasek **„Zmiany czekają na zatwierdzenie”** z listą zmian i przyciskami
**✓ Zatwierdź — pokaż klientowi** / **Odrzuć zmiany**. Oceny i ciężary klienta
z czasu czekania trafiają do obu wersji. Szkic zapisuje się od razu (klient go
nie widzi); data startu, status i moduły oddech/bieg — też od razu. Logika:
[`wersja-robocza.ts`](wersja-robocza.ts), testy: `testy/wersja-robocza.test.ts`.

## Numer pozycji (Lp.) w wierszu (od 10.10.2026)

Numer w kolumnie Lp. (kropkowane podkreślenie) to lista A1–H4: dotknięcie
i wybór, np. B1 → A2, żeby dzień szedł A1, A2, B1. Wspólna litera to
superseria (u klienta jedna grupa), litera A — miejsce boju głównego (jak
w arkuszu). Ten sam numer dwa razy w dniu daje ostrzeżenie w kontroli planu.

## Cofanie zmian w planie (od 10.10.2026)

**↶ Cofnij** w prawym dolnym rogu planu albo **⌘Z / Ctrl+Z** cofa ostatnią zmianę
(np. „B2 · Overhead Split Squat”), **↷ Ponów** / **⇧⌘Z / Ctrl+Y** ją przywraca —
do 50 kroków, w obrębie otwartego planu. Cofa zmiany z tabeli i to, co robi
serwer (tygodnie, szablon, losowanie, asystent, 1RM, status); ▲▼ — przestawieniem
z powrotem. Wpisy klienta (oceny, jego ciężary) zostają zawsze. W polu tekstowym
⌘Z cofa samo pole, jak w każdej przeglądarce.

**↗** w kolumnie Lp. (od 17.10.2026, przy ćwiczeniach na kilogramy, poza
dwubojem) wpisuje RPE 7,5 · 8 · 8,5 · 9 · 9,5 · 10 w T1–T6, ustala stałe
powtórzenia (z T1, chyba że w tygodniu wpisane inne) i włącza liczenie ciężaru
z RPE („R”) — ciężar rośnie co tydzień przy tej samej liczbie powtórzeń. Przy
numerze znacznik „RPE↗”. Drugie kliknięcie przywraca stan sprzed „↗” (od
19.10.2026): RPE trenera, tryb ciężaru, a powtórzenia wpisane przez przycisk
znikają, o ile trener ich potem nie zmienił; ⌘Z cofa. Eksport wpisuje takie
ciężary do arkusza wprost — arkusz zna tylko tryb całego planu (to samo przy
samym „R”).

**W** w kolumnie Lp. (od 26.12.2026, przy ćwiczeniach na kilogramy i z ciężarem
dodatkowym, poza dwubojem) włącza widełki — zakres powtórzeń, np. 8–12. Klient
trzyma ciężar i dokłada powtórzenia; gdy we wszystkich seriach dojdzie do góry,
ciężar rośnie o krok, a gdy pierwsza seria wypadnie poniżej dołu — maleje.
Reguła jest w `silnik/src/widelki.ts`, a wyniki klienta przepisuje do planu
serwer przy każdym zapisie (`widelki-wyniki.ts`). „Wyłącz” przywraca stan
sprzed włączenia; tygodnie zrobione w widełkach zostają.

**±** w kolumnie Lp. (od 19.10.2026, poza bojem, pauzowanymi i dwubojem —
mają własną periodyzację) układa powtórzenia całej progresji od T1: okienko
pyta o T1 (podsuwa to, co stoi w polu T1 — wpisaną właśnie liczbę wystarczy
potwierdzić), pozostałe tygodnie idą według progresji ćwiczenia. 8–10 i 8–10
z T1 = 10 daje 10–12 i 10–12; przy masie ciała 10–15 z T1 = 12 daje 12–17.
Liczy serwer (`powtorzeniaOdT1` w silniku): przesunięcie względem progresji
z planu (`przesunieciePowtorzen`, doliczane do automatu — przy masie ciała
ocena klienta dalej dokłada powtórzenia), a powtórzenia wpisane w T1–T6
ustępują; przy „↗” wszystkie tygodnie dostają liczbę z T1. Przy ciężarze
granicą jest 20 powtórzeń (od 02.01.2027; powyżej 15 procent z przedłużenia
tabeli, `procentPlanu`) — dalej odmowa z wyjaśnieniem; bez
ciężaru do 30. Puste pole wraca do progresji z planu. Przy numerze znacznik
„powt. +2”; eksport wpisuje takie powtórzenia do arkusza wprost.

**🗑** przy ćwiczeniu (od 17.10.2026) usuwa je z pozycji po potwierdzeniu: znika
ćwiczenie i to, co było pod nie ustawione (serie, powtórzenia, RPE, ciężar na
sztywno, „G”, „S”, „R”); numer i kategoria pozycji zostają, wpisy klienta
zostają w historii. ⌘Z / „Cofnij” przywraca.

**Backspace / Delete** na liście ćwiczenia usuwa ćwiczenie z wiersza, na liście
kategorii — kategorię („— pełna baza —”); ⌘Z przywraca. Po zapisie i
przerysowaniu tabeli fokus wraca na to samo pole, więc z klawiatury da się
pracować bez myszy.

## Własne ćwiczenia (od 17.10.2026)

Ćwiczenia, którego nie ma w BAZIE ani w bibliotekach, nie trzeba już dopisywać
do plików. W liście ćwiczeń przy pozycji ostatnia opcja **„＋ Własne
ćwiczenie…”** (albo w wyszukiwarce 🔎 „Nie ma na liście? Dodaj własne
ćwiczenie” — z wpisaną już nazwą) otwiera okienko: nazwa, kategoria, wzorzec
ruchu (part), coeff, progresja, skok, jednostronne, film. Po zapisie ćwiczenie
od razu stoi w pozycji i zostaje w Twojej bazie na kolejne plany (na liście
z dopiskiem „· własne”). **✎** obok poprawia pola — zmiana obejmuje każdy plan
z tym ćwiczeniem.

Liczy się jak każde inne: ciężar z 1RM, stres, telefon klienta (film z linku
gra w aplikacji), eksport (dopisane do zakładki BAZA), import arkusza po
nazwie. Nazwa musi być wolna — okienko mówi od razu, gdy takie ćwiczenie już
jest. Generator „do pustych” ich nie losuje. Numery `WL-0001…` — osobne od
BAZY i bibliotek. Dane w bazie konsoli (tabela `cwiczenie_wlasne`), nie
w repozytorium.

**Ćwiczenie tylko do tego planu** (od 27.10.2026) — w liście przy pozycji
„**＋ Ćwiczenie tylko do tego planu…**”: to samo okienko z zaznaczonym
„Tylko w tym planie — nie dodawaj do bazy ćwiczeń”. Liczy się w planie jak
każde inne (ciężar, telefon klienta, eksport), ale nie trafia na listę wyboru
ani do wyszukiwarki w innych planach (wyjątek: plan, w którym już stoi — np.
następny cykl), a asystent AI go nie podsuwa. Na liście ma dopisek „· tylko
w tym planie”. Odznaczenie pola przy poprawce (✎) przenosi je do bazy.
Ta sama nazwa i te same ustawienia w planie innej osoby — to samo ćwiczenie;
inne ustawienia pod tą samą nazwą — odmowa (nazwa znaczy jedno ćwiczenie,
import arkusza szuka po nazwie). W danych: własne ćwiczenie z `jednorazowe`
i `planId`.

**Progresja w grupach i guma** (od 27.10.2026). Lista progresji w okienku ma
trzy grupy: **Kilogramy** (kg z 1RM, dodatkowy ciężar, ręczne), **Guma —
opór dobiera klient** (rosną powtórzenia, guma jako pomoc — np. podciąganie,
guma na czas, powtórzenia ustalasz sam) i **Bez obciążenia** (masa ciała,
asysta, czas, dystans). Pod listą jedno zdanie, co dana progresja robi
w planie i na telefonie. Guma to progresja bez kilogramów z dopiskiem
„guma”: w kolumnie ciężaru stoi „guma”, klient sam dobiera opór. Dotąd guma
wychodziła tylko z nazwy („band”) albo ze sprzętu — teraz da się ją wskazać
(i zdjąć) przy każdym ćwiczeniu, także z bazy. W danych: pole `guma`
(zapisane tylko wtedy, gdy mówi co innego niż nazwa i sprzęt); przy
kilogramach guma nie zmienia ciężaru.

## Mobilność stawów (od 27.10.2026)

Siedem nowych kategorii obok dziewięciu z arkusza: **Spine, Shoulder, Elbow,
Wrist, Hip, Knee, Ankle mobility**. Są wszędzie tam, gdzie kategorie: kategoria
wiersza w planie (szkielet), lista ćwiczeń w wierszu, wyszukiwarka, filtr na
ekranie „Baza ćwiczeń”, okienko ćwiczenia (lista w dwóch grupach: „Siła”
i „Mobilność stawów”).

Ćwiczenie może stać w kilku kategoriach: ma **kategorię główną** (z niej
ciężar, arkusz, eksport) i pola **„Także w kategoriach”** — np. Front foot
elevated split squat: Lower push i Ankle mobility, Dumbbell fly: Upper push
horizontal i Shoulder mobility. Pokazuje się wtedy na listach obu, a kontrola
„kategoria ćwiczenia nie zgadza się ze szkieletem” liczy obie. Ok. 370 ćwiczeń
przypisanych regułami (mobilizacje z bibliotek dostały staw jako kategorię
główną, ćwiczenia siłowe z dużym zakresem ruchu — mobilność jako „także w”);
reguły i to, czego celowo nie przypisano, w `docs/dane/zasady-klasyfikacji.md`.
Wszystko do przejrzenia: filtr kategorii na ekranie bazy i ✎ przy ćwiczeniu.

## Ćwiczenia na czas (od 27.10.2026)

Przy ćwiczeniach z progresją **„czas”** (izometrie, planki, wiszenia —
np. Wall drill calf izo hold) liczba w polu powtórzeń to **sekundy
utrzymania**. W wierszu planu pole ma jednostkę „s”, „±” pyta o sekundy w T1.
Klient widzi kolumnę „Czas” (np. „45 s”), w panelu serii wpisuje, ile sekund
udało mu się utrzymać, a u trenera stoi „Zrobione: 45 s”.

„Za trudne” / „za łatwe” skracają albo wydłużają czas — następną serię
i kolejne tygodnie — o krok, który rośnie z czasem: ok. 10 % zaokrąglone do
1, 2, 5, 10, 15, 30 albo 60 s. Przykłady: 5 s → 4 s, 20 s → 18 s,
45 s → 40 s, 90 s → 80 s. Dwie oceny to dwa kroki (45 → 40 → 35 s). Czas od
1 do 600 s. Tygodnie deload liczą się jak dotąd, bez korekty z ocen. Stres
liczy się z sekund jak z powtórzeń (tabela kończy się na 15).

## Uwaga do ćwiczenia (od 30.10.2026)

Przy każdym ćwiczeniu w planie przycisk **💬** (obok ▶ i 🗑) otwiera okienko
z uwagą dla klienta, np. „Łokcie blisko tułowia, na dole pauza 2 s”. Do 500
znaków, można pisać w kilku wierszach; ta sama uwaga obowiązuje w każdym
tygodniu. Gdy uwaga jest, 💬 jest podświetlone, a pod nazwą ćwiczenia stoi
jej pierwsza linijka (dotknięcie otwiera całą do poprawki albo „Usuń uwagę”).
Uwaga przechodzi razem z ćwiczeniem przy ▲▼ i do nowego cyklu, znika po
usunięciu ćwiczenia z pozycji (🗑).

U klienta uwaga stoi pod nazwą ćwiczenia jako zwinięte **„▸ 💬 Uwaga
trenera”**: na liście dnia, w panelu serii i przy TOP SECIE tego ćwiczenia.
Dotknięcie ją rozwija. Rozwinięta zostaje rozwinięta przy przechodzeniu
między listą a panelem. W wysłanym planie nowa albo zmieniona uwaga czeka na
„Zatwierdź” jak każda zmiana (na liście zmian: „uwaga dla klienta”). W planie
po angielsku linie uwagi są w okienku „Link dla klienta” do przetłumaczenia,
tak jak rozgrzewka, a nagłówek to „Coach's note”.

## Notatki i nagrania klienta (od 29.11.2026)

- **Notatki:** klient dopisuje notatkę pod ćwiczeniem (w danym tygodniu;
  w kolejnych widzi ostatnią jako przypomnienie). Widzisz je w tabeli planu
  pod ćwiczeniem i w profilu → Analiza → „Notatki i nagrania klienta”.
- **Nagrania:** włączasz przy kliencie („🎥 Nagrania: wł.” w profilu).
  Klient dodaje nagranie pod ćwiczeniem (do 60 s); Ty w profilu odtwarzasz,
  oceniasz („✓ technika OK” / „△ do poprawy”) i komentujesz — klient widzi
  to pod ćwiczeniem. Nowe nagrania bez komentarza są na liście „Wymaga uwagi”.
  Wyłączenie chowa przycisk w telefonie; dotychczasowe nagrania zostają.
- Limity: plik do 100 MB, wszystkie razem do 5 GB, na dysku zostaje min.
  2 GB (zmienne `NAGRANIE_MAKS_MB`, `NAGRANIA_LIMIT_MB`, `NAGRANIA_WOLNE_MB`).
  Pliki leżą w `dane/nagrania/` — kopia zapasowa bazy ich nie obejmuje.

### Odpowiedź trenera na nagranie — zdjęcia i filmy (od 29.11.2026)

Przy nagraniu w konsoli: „✏️ Zaznacz na klatce” (rysownik — czerwone „źle”, zielone „dobrze”: linia, strzałka, okrąg, odręcznie), „📎 Dodaj zdjęcie lub film”, „🔬 Otwórz w analizie ruchu”. W analizie ruchu panel „Film i zrzut z analizą”: zrzut klatki z kątami do rysownika, film z kątami (cały albo „sam steruję”), opcjonalnie z głosem z mikrofonu; pobranie albo — gdy analiza otwarta z nagrania klienta — „Wyślij klientowi”. Klient widzi to pod nagraniem jako „Od trenera:”.

Trasy: `POST /api/nagrania/:id/odpowiedz` (ciało = plik, typ w `content-type`: PNG/JPG/WebP albo MP4/MOV/WebM), `GET`/`DELETE /api/odpowiedzi/:id`, klient: `GET /api/klient/:token/odpowiedz?id=`. Limity: `ODPOWIEDZ_ZDJECIE_MB` (20), `ODPOWIEDZ_FILM_MB` (200), 10 odpowiedzi przy nagraniu. Tabela `odpowiedz_nagrania` (baza v17); odpowiedzi znikają razem z nagraniem.

### Analiza biegu na bieżni (od 05.12.2026)

Konsola → „Analiza biegu” (`/ruch/?tryb=bieg`): nagranie albo plik z bieżni (z boku), wzrost i prędkość bieżni → kroki, overstriding (pięta przed linią bioder, kąt goleni i stopy), zgięcie kolana, czas kontaktu, podskakiwanie bioder / głowy / środka ciężkości, kadencja, współczynnik pionowy, lewa vs prawa — z orientacyjnymi normami i źródłami (`public/ruch/bieg.js`, ekran `bieg-ekran.js`). Zapis u istniejącego albo nowego klienta (`analizy-biegu.ts`, baza v20), w profilu: Analiza → „Analizy ruchu i biegu”. Od 25.12.2026 tak samo zapisuje się przysiad i inne ćwiczenia (`public/ruch/zapis-u-klienta.js`, baza v24, `?cwiczenie=przysiad|ogolny`); zapisana analiza otwiera się pod `/ruch/?analiza=<id>`. `.env`: `ANALIZA_BIEGU_MB` (400), `ANALIZY_PO_DNIACH` (365).

### Nagrania przerabiane na H.264 (od 29.11.2026)

Nagrania z Androida bywają w HEVC — Chrome na komputerze pokazuje wtedy czarny obraz. Serwer sprawdza każde nagranie i odpowiedź trenera (`ffprobe`) i w razie potrzeby przerabia je w tle na H.264 + AAC do 1280 px (`ffmpeg`, `konwersja-nagran.ts`). Wymaga `ffmpeg` (jest w obrazie Dockera); `NAGRANIA_BEZ_KONWERSJI=1` wyłącza. Baza v19: kolumna `sprawdzone` (0 — czeka, 1 — gotowe, 2 — nie udało się).

### Powiadomienia na telefon klienta (od 29.11.2026)

Komentarz, ocena, zdjęcie albo film trenera przy nagraniu → powiadomienie Web Push „Trener odpowiedział na Twoje nagranie” (ćwiczenie i tydzień, bez imienia i treści). Klient włącza je w „Więcej → Powiadomienia” (iPhone: aplikacja dodana do ekranu początkowego). Bez powiadomień — karta „💬 Nowe od trenera” na górze aplikacji. Moduł `powiadomienia.ts`, baza v18 (`klucz_vapid`, `subskrypcja_push`). Trasy klienta: `GET`/`POST`/`DELETE /api/klient/:token/powiadomienia`. `.env`: `POWIADOMIENIA_KONTAKT` (np. `mailto:…`, opcjonalnie), `POWIADOMIENIA_OPOZNIENIE_S` (30). Serwer musi móc łączyć się z usługami powiadomień (fcm.googleapis.com, *.push.apple.com, updates.push.services.mozilla.com, *.notify.windows.com).

### Automatyczne usuwanie nagrań (od 29.11.2026)

Gdy klient nie ma wysłanego planu i przez 90 dni (`NAGRANIA_PO_DNIACH`) nie ma u niego żadnej aktywności (trening, ukończony dzień, notatka, nagranie, zmiana planu), serwer usuwa wszystkie jego nagrania — przy starcie i co 12 godzin. Usunięcie klienta kasuje pliki jego nagrań od razu. Tak też mówi `/prywatnosc`.

## Zakończenie cyklu przed ostatnim treningiem (od 23.11.2026)

Gdy treningu nie da się już zrobić, a cykl ma się skończyć:

- **Trener:** „⏹ Zakończ cykl” w nagłówku wysłanego planu (to samo co status
  „zakończony”) — z pytaniem, ile treningów zostanie pominiętych.
- **Klient:** „Zakończ cykl” pod listą tygodni w aplikacji — zawsze
  z okienkiem potwierdzenia, także po zrobieniu wszystkich treningów. Trener widzi to na liście „Wymaga uwagi”
  („sam zakończył cykl … — czas na nowy plan”) i w Realizacji.

Od 02.01.2027 telefon nie pokazuje wtedy planu, tylko „Ten cykl jest już
zakończony, a trener przygotowuje Twój kolejny plan…” (i „Nowe od trenera”, gdy
odpowiesz na nagranie albo notatkę). W konsoli niezrobione treningi są
„pominięte”. Wpisy klienta zostają. Cofnięcie: status planu z powrotem na „wysłany”.

## Liczba tygodni planu (od 22.11.2026)

Plan ma od 4 do 12 tygodni roboczych (domyślnie 6). Ustawiasz to w polu
„Tygodnie” przy zakładaniu planu albo w „Liczba tygodni” na pasku ustawień
otwartego planu — u wysłanego planu zmiana czeka na „Zatwierdź”.

- Progresja idzie blokami po 3 tygodnie: T1–T3 jak dotąd, każdy następny
  blok jak T4–T6, a od T7 z RPE o 0,5 wyżej na blok (T7–T9 +0,5,
  T10–T12 +1,0). Krótszy plan po prostu się kończy.
- Deload i maksy stoją zaraz po ostatnim tygodniu.
- Skrócenie planu nic nie kasuje — wpisy klienta z uciętych tygodni wracają
  po wydłużeniu.
- Arkusz do pobrania jest tylko przy 6 tygodniach (szablon ma zakładki
  T1–T6); przy innej długości konsola wyjaśnia, dlaczego go nie ma.

## Profil klienta (od 20.11.2026)

Po wejściu w klienta dwie zakładki:

- **Plany** — cykle klienta: Otwórz, Nowa wersja, usuń. Tu rozpisujesz plany,
  jak dotąd.
- **Analiza** — panele zwinięte na start, klik w tytuł rozwija. Wszystko o tym, jak klient trenuje: bieżący cykl
  (realizacja tydzień po tygodniu, ciężary inne niż w planie, zmiany 1RM
  z treningów), **dziennik treningów** (każdy trening od najnowszego; po
  rozwinięciu serie klienta obok planu, ocena, TOP SET, „lżej / ciężej”),
  stres ćwiczeń (kto „robi” stres cyklu), skoki obciążenia tydzień do tygodnia, 1RM przez cykle z linią trendu, a z boku oceny klienta, stres w bieżącym
  cyklu, uwagi do ćwiczeń, obciążenie, wzorce ruchu, frekwencja i waga.

> **Nieaktualne od 18.12.2026 i 24.12.2026:** jest trzecia zakładka, **Historia ćwiczenia** (punkt 185). W Analizie najważniejsze panele stoją rozwinięte na wierzchu, a reszta jest pod „Więcej analiz” (punkt 198).

## Wykres stresu w cyklu (od 30.10.2026)

W karcie „Obciążenie” obok planu: słupek na każdy tydzień (T1–T6, deload,
maksy), w nim stres centralny (ciemniej) i obwodowy (jaśniej), nad nim zmiana
wobec poprzedniego tygodnia w %. Zielony pas to norma tygodniowa. Przyciski
nad wykresem pokazują jeden wzorzec ruchu (przysiad, martwy ciąg, wyciskanie,
wiosłowanie, core). Pod spodem jednym zdaniem: o ile stres rośnie od T1 do T6,
gdzie jest szczyt, ile schodzi deload i które tygodnie są poza normą.

## ✎ przy każdym ćwiczeniu w planie (od 30.10.2026)

Długopis ✎ w wierszu planu stoi przy każdym ćwiczeniu, nie tylko przy
własnych. Otwiera to samo okienko co ekran „Baza ćwiczeń”: kategoria, coeff,
progresja (np. czas → masa ciała), skok, jednostronne. Poprawka ćwiczenia
z arkusza albo biblioteki obejmuje każdy plan, w którym ono jest; „Przywróć”
w okienku wraca do oryginału.

## Plyometria (od 30.10.2026)

Kategoria **Plyometria**: skoki, podskoki, pogo, depth jump, rzuty i slamy
piłką lekarską, kompleksy ze skokiem — 233 ćwiczenia (8 z Twojej bazy, reszta
z bibliotek). Plyometria jest zawsze „także w”: Box jump zostaje w Lower push
(z niej arkusz i asystent) i pokazuje się też na liście „Plyometria”. Jest
wszędzie tam, gdzie kategorie: szkielet wiersza, lista w wierszu,
wyszukiwarka, filtr bazy, okienko ćwiczenia (własna grupa w kategoriach
i pole w „Także w kategoriach”). Kondycja (burpees, pajacyki, skipy) i dwubój
celowo poza nią — reguły w `docs/dane/zasady-klasyfikacji.md`.

## Baza ćwiczeń (od 27.10.2026)

Na ekranie głównym przycisk **„Baza ćwiczeń”** — cała baza w jednym miejscu,
bez otwierania planu: ćwiczenia z arkusza, Twoje własne i biblioteki filmów
(Theory of Motion, Catalyst Athletics), razem ok. 3600. Szukanie po słowach
w dowolnej kolejności, ze skrótami i po polsku (jak w wyszukiwarce przy
planie), filtr kategorii i źródła (także „Poprawione przez Ciebie”, „Do
weryfikacji”, „Tylko do planów”), po 100 na raz. Bez wpisanych słów —
najpierw Twoja baza i własne, potem biblioteki, po alfabecie. ▶ — filmy.

**Każde ćwiczenie da się poprawić** — dotknięcie albo ✎ otwiera okienko
z polami: nazwa, kategoria, wzorzec ruchu, coeff, progresja, skok,
jednostronne, film. Okienko mówi, w ilu planach ćwiczenie stoi (także
wysłanych klientom) — zmiana obejmie każdy z nich. Ćwiczenie z arkusza albo
biblioteki: poprawka zapisuje się w konsoli (tabela `cwiczenie_poprawka`,
tylko zmienione pola; pliki bazy zostają), znaczek „poprawione”, w okienku —
co było w plikach i **„Przywróć oryginał”**. Ćwiczenie „do weryfikacji”:
pole „Sprawdzone” zdejmuje dopisek. Własne ćwiczenia poprawia się jak dotąd.
„＋ Własne ćwiczenie” dodaje ćwiczenie do bazy bez otwierania planu.

## Plan po angielsku (od 27.10.2026)

W okienku **„Link dla klienta”** (z ekranu planu i z kartoteki) na górze pole
**„Plan po angielsku”**. Zaznaczone — klient pod tym samym linkiem widzi cały
plan po angielsku: przyciski, podpowiedzi, opis RPE, oddech i bieg, serie
maksymalne, kartę filmu, komunikaty. Zmiana działa od razu, nie jest zmianą
planu (nie czeka na zatwierdzenie), a nowy cykl ją przejmuje. Odznaczenie
wraca do polskiego — telefon przeładuje się sam.

Teksty, które wpisałeś Ty — **linie rozgrzewki** i **polskie nazwy ćwiczeń**
(własne) — pokazują się pod polem: wpisz je po angielsku i „Zapisz
tłumaczenia”, albo „Zaproponuj tłumaczenie (AI)” (gdy asystent jest włączony;
propozycje widać w przerywanej ramce, zapisują się dopiero przyciskiem).
Bez tłumaczenia taki tekst zostaje u klienta po polsku. Do AI idą wyłącznie
te teksty — bez nazwiska klienta i bez liczb do liczenia. Imię wpisane w samą
uwagę („Jan, pilnuj kolana”) wychodzi jako `[KLIENT]` i wraca w odpowiedzi
(`ai/bez-imienia.ts`).

Jak to działa: serwer wysyła telefonowi `jezyk: "en"` i podmienione teksty
trenera (`plan-po-angielsku.ts`, kolumny `jezyk` i `tlumaczenia_json`,
schemat v14); napisy aplikacji tłumaczy telefon słownikiem całych zdań
(`public/klient/angielski.js`), który wczytuje się tylko przy planie po
angielsku — polska aplikacja zostaje bez zmian. Przegląd klienta sprawdza
słownik: przechodzi całą polską aplikację i zgłasza każdy napis bez
tłumaczenia, a na końcu ogląda ekrany po angielsku. Instrukcja dla klienta
ma wersję angielską — `/instrukcja/en` (niżej).

## Instrukcja dla klienta (od 18.10.2026)

Strona `/instrukcja` — do wysłania klientowi przed pierwszym planem. Otwiera
się bez logowania i bez tokenu, bo nie ma w niej żadnych danych: ekrany
pokazują przykładowego klienta „Jan Przykładowy”. Na stronie:

- film 1080×1920 (~75 s, MP4) — dwanaście plansz z ekranami aplikacji
  i podpisami; nadaje się też do wysłania przez WhatsApp,
- te same plansze jako prezentacja PDF,
- opis krok po kroku ze zrzutami i częste pytania.

Link do instrukcji stoi w oknie „Link dla klienta”, pod linkiem do planu.
Klient ma ją w aplikacji dwa razy:
na górze strony głównej, pod „Następnym treningiem” (karta zwijana do jednej
linijki, „✕” ją usuwa; po obejrzeniu zwija się sama), i na stałe w „Więcej”
— „Jak korzystać z aplikacji”. Otwiera się w tym samym oknie z paskiem
„← Wróć do planu”.

Zrzuty, film i PDF robi `npm run instrukcja` z prawdziwej aplikacji klienta
na świeżej bazie (Playwright z Chromium i ffmpeg z libx264/libwebp). Po
zmianach w `public/klient/` wystarczy puścić to jeszcze raz. Tekst strony
(`public/instrukcja/index.html`) i podpisy plansz (`PLANSZE` w
`narzedzia/instrukcja.ts`) są pisane ręcznie — po zmianie działania
aplikacji trzeba je przejrzeć.

**Po angielsku** (od 27.10.2026): `/instrukcja/en` — ta sama strona,
film, PDF i zrzuty z aplikacji po angielsku (przykładowy klient „John
Example”). Klient z planem po angielsku dostaje ją w aplikacji zamiast
polskiej, a okno „Link dla klienta” po zaznaczeniu „Plan po angielsku”
podaje jej adres. Zrzuty, film i PDF: `npm run instrukcja -- en` (do
`public/instrukcja/en/`, polskie pliki zostają); tekst strony
(`public/instrukcja/en/index.html`) i podpisy plansz (`PLANSZE_EN`) to
tłumaczenie polskich — po zmianie polskich przejrzyj i te.

Film iPhone odtwarza tylko przez zapytania o zakres bajtów — serwer odpowiada
na nie kodem 206 (`plikStatyczny`). Strona leży poza `/klient/`, żeby nie
przechodziła przez service worker aplikacji.

## Biblioteki ćwiczeń z filmami (od 09.10.2026)

Poza BAZĄ trenera (168) konsola zna 3420 ćwiczeń z bibliotek Theory of Motion
i Catalyst Athletics, każde z kategorią, part, coeff, progresją i skokiem
(1199 oznaczonych „DO WERYFIKACJI”). Lista w slocie pokazuje jak dotąd BAZĘ
trenera; **🔎** obok (albo ostatnia opcja listy) otwiera wyszukiwarkę po
całości — po polsku i angielsku, z filtrami kategorii i źródła, z ▶ podglądem
karty i filmów. Wybrane ćwiczenie z biblioteki stoi w slocie
samą nazwą (do 17.10.2026 z dopiskiem „(biblioteka)” — trener kazał zdjąć), a **▶** (z liczbą nagrań, np. „▶ 6”) przy każdym wybranym
ćwiczeniu otwiera jego filmy jednym dotknięciem — także link YouTube z arkusza
przy ćwiczeniach BAZY. Eksport dopisuje ćwiczenia z bibliotek do zakładki BAZA szablonu (z rozszerzeniem
zakresów i formuł LISTY). Generator ich nie losuje. `/api/cwiczenia` idzie
gzipem, filmy do karty z `/api/karta-cwiczenia?id=`. Opis, liczby, weryfikacja:
[`docs/08-biblioteki-cwiczen.md`](../docs/08-biblioteki-cwiczen.md).

## Filmy ćwiczeń — test biblioteki OPEX (od 09.10.2026)

Barbell bench press (EX-0011 — ten sam, który już był w BAZIE, bez
duplikatu) ma opis (nazwa polska, mięśnie, sprzęt, kategoria) i film
z oficjalnego kanału OPEX Fitness, odtwarzany w aplikacji klienta w karcie
ćwiczenia. Filmy leżą osobno od BAZY (`docs/dane/filmy-cwiczen.json`,
`silnik/src/wideo.ts`): zamiana YouTube na własny MP4 to zmiana jednego wpisu.
W bibliotece `/api/cwiczenia` ćwiczenie ma liczbę filmów (`filmow`); karta
z filmami przychodzi z `/api/karta-cwiczenia`. Do planu dodaje się jak każde inne. Opis, sprawdzenia i lista do sprawdzenia ręcznie:
[`docs/07-filmy-cwiczen.md`](../docs/07-filmy-cwiczen.md). Przegląd:
`npm run przeglad-filmu`.

## Analiza ruchu (od 07.10.2026)

Link **Analiza ruchu** na ekranie głównym → strona `/ruch/`, za tym samym
logowaniem. **Wgraj wideo** (na iPadzie: aparat albo biblioteka) albo **Nagraj
kamerą** → MediaPipe Pose Landmarker liczy sylwetkę w każdej klatce filmu,
w przeglądarce — film nie wychodzi z urządzenia.

- **Na obrazie** szkielet (lewa strona pomarańczowa, prawa niebieska), kąty
  przy stawach, trajektorie wybranych punktów. ◀︎ / ▶︎ i strzałki — klatka po
  klatce; suwak, odtwarzanie 0,25–1×.
- **Zatrzymana klatka**: kąty (L i P) i punkty z położeniem w pikselach
  i widocznością; „wszystkie 33 punkty” pokazuje pełny zestaw MediaPipe.
- **Kąty** w konwencji klinicznej (0° = wyprost): kolano, biodro, zgięcie
  grzbietowe stopy, łokieć, ramię względem tułowia, pochylenie tułowia, głowa
  względem tułowia i przed barkami, przechył barków i bioder. 2D z obrazu albo
  3D z modelu. Kąt, którego z danego ujęcia nie widać (np. stopa z przodu),
  jest oznaczony „?” z powodem.
- **Przysiad**: powtórzenia liczone same, w każdym czasy zejścia i wstawania,
  największe zgięcia, biodro względem kolana w dole, kolana względem stóp
  (z przodu); wiersz przenosi do dołu powtórzenia. Od 13.11.2026 także
  **udo względem poziomu** w stopniach (0° = równolegle; próg „równolegle”
  ±5°), zdanie „W dole: poniżej równoległej — udo 8° pod poziomem, kolano
  zgięte 118°, …” pod każdym powtórzeniem i te same liczby w „Pobierz CSV
  (powtórzenia)” (kąty w dole i największe, czasy, głębokość słowem, opis). „Inne ćwiczenie” — to samo
  bez liczenia powtórzeń.
- **Sugerowana pozycja**: wybierz punkt → „Zaznacz sugerowaną pozycję” →
  dotknij obrazu. ● obecna → ○ sugerowana, z wyliczeniem, jak to zmienia
  kąty, i notatką.
- **Zapis**: JSON (wszystkie 33 punkty w każdej klatce, z czasem i sugestiami)
  i CSV do arkusza. JSON otwiera się z powrotem przyciskiem **Otwórz zapisaną
  analizę** — także bez filmu (sam szkielet), film można dołączyć później.
  Oba przyciski przyjmują i film (także nagranie ekranu), i zapis.

Szczegóły, format danych i plan dalszych kroków: [`docs/06-analiza-ruchu.md`](../docs/06-analiza-ruchu.md).
Przegląd na prawdziwym filmie: `npm run przeglad-ruchu` (opis w pliku).

## Dlaczego wybór z listy, a nie wpisywanie

Ćwiczenie zawsze wybiera się z rozwijanej listy. To nie jest wygoda — to
zabezpieczenie.

W arkuszu nazwę wpisuje się ręcznie. Literówka sprawia, że BAZA nie znajduje
ćwiczenia, a wtedy slot **przestaje istnieć dla wszystkich obliczeń**: bez
ciężaru, bez stresu, poza objętością — a w planie wygląda normalnie. Żadna
z 11 kontroli w zakładce Analiza tego nie łapie. Wybór z listy usuwa ten błąd
z definicji.

**Nowa wersja planu** — `Nowa wersja` na liście kopiuje dobór ćwiczeń, serie,
powtórzenia i RPE jako kolejną wersję dla tego samego klienta. Znikają odczucia
klienta (należą do wykonanego cyklu — nowy zaczyna od mnożnika 1) i ręczne
nadpisania ciężaru. Kopia od razu wskazuje poprzedni cykl, więc ostrzeżenie
o powtórkach działa bez ustawiania czegokolwiek.

**Zmiana kolejności** — strzałki przy numerze pozycji, widoczne po najechaniu
na wiersz. Zamieniają **treść** slotów, nie całe wiersze: `position_id` i `Lp.`
należą do miejsca w planie, nie do ćwiczenia — dokładnie jak w arkuszu, gdzie
przenosi się tylko widoczny zakres komórek, a kolumny techniczne zostają.

Z ćwiczeniem idzie wszystko, co trener przy nim ustawił: parametry tygodni,
uwaga 💬, „G”, „S”, „R”, „±”, stan sprzed „↗” i TOP SET (od 30.10.2026 —
wcześniej te przyciski i TOP SET zostawały na starym wierszu i liczyły
ćwiczenie, które weszło na jego miejsce). Liczby przestawionego ćwiczenia się nie zmieniają: od 16.10.2026
pozycja nie decyduje też o boju głównym — przysiad na B1 dalej jest bojem.

## Powtórki z poprzedniego cyklu

Przy tworzeniu planu można wskazać poprzedni cykl klienta. Wtedy konsola ostrzega,
jeśli ćwiczenie już w nim było — realizacja zasady „sprawdzać poprzednie plany,
żeby unikać powtórzeń". W arkuszu wymagało to otwierania starych plików ręcznie.

## Sprawdzone

```bash
npm run sprawdz-kolko         # wymaga LibreOffice, trwa ~2 minuty
```

Pełne kółko w jednym poleceniu: plan ułożony w konsoli → eksport do `.xlsx` →
przeliczenie arkusza w LibreOffice → porównanie z silnikiem (**758 wartości,
wszystkie zgodne**) → wczytanie tego samego pliku z powrotem → porównanie
z planem wyjściowym (**786 wartości: ćwiczenia, serie, powtórzenia, RPE,
odczucia, ciężary ręczne i policzone oraz stres — identycznie, zero różnic**).

Arkusz liczy dokładnie to, co pokazywała konsola, a konsola czyta z powrotem
dokładnie to, co arkusz. Na tym stoi cała umowa tej aplikacji, więc kontrola
jest jedną komendą, a nie kilkunastoma — bo rytuał do powtarzania ręcznie
po każdej zmianie w eksporcie po prostu przestaje się powtarzać.

> **Co ta kontrola wykryła.** Slot, w którym trener nie ruszył serii ani RPE,
> wychodził z konsoli jako „nie ustawione". Wypełniacz pomijał puste pola, więc
> w arkuszu zostawały wartości szablonu (6 serii, RPE 6,5 dla boju głównego
> w T1), a silnik liczył swoje (1 seria, RPE 8) — klient dostawał inne liczby
> niż te, które trener widział na ekranie. Do tego eksport w ogóle nie zapisywał
> odczuć klienta, choć import je czytał, więc odesłany arkusz startował od
> mnożnika 1 i od T2 rozjeżdżał się jeszcze bardziej. Jedno i drugie naprawione;
> pilnuje tego sześć testów w `testy/eksport.test.ts`, które nie potrzebują
> ani Pythona, ani LibreOffice.

Wymaga LibreOffice i Pythona z `openpyxl`, więc nie chodzi w `npm test` —
przeliczenie arkusza trwa kilkadziesiąt sekund.

> **I co przeoczyło.** Właśnie to przeliczenie. Identyfikator ćwiczenia stoi
> w arkuszu w ukrytej kolumnie liczonej formułą, a plik prosto z eksportu nie
> ma jeszcze policzonych formuł — ich wartości wpisuje dopiero Excel albo
> LibreOffice przy pierwszym otwarciu. Kółko szło przez przeliczenie, więc
> działało; wczytanie pliku **wprost po eksporcie**, bez otwierania go w
> arkuszu kalkulacyjnym, dawało plan bez ani jednego ćwiczenia — i meldunek
> o powodzeniu. Teraz, gdy w tej kolumnie nic nie stoi, rozstrzyga nazwa
> z kolumny ĆWICZENIE (ta sama BAZA, to samo źródło co formuła), a import,
> który nie rozpoznał niczego, **odmawia zamiast zakładać pusty plan**.
> Pilnuje tego dziewięć testów w `../silnik/testy/import-arkusza.test.ts`.

Ta sama kontrola na dowolnym własnym pliku:

```bash
cd ../silnik
npm run sprawdz -- "/ścieżka/do/Zofia K 4.0.xlsx"
```

## Asystent — co robi, a czego nie

Asystent ma trzy zadania i ani jedno z nich nie polega na liczeniu.

**Czego nie robi nigdy:** nie podaje ciężaru, RPE, serii ani powtórzeń.
Te liczy silnik — deterministycznie, z 93 testami przeciwko arkuszowi.
Model dobiera ćwiczenia i opisuje policzone liczby słowami. Gdyby liczył
sam, straciłbyś jedyną rzecz, która w tej aplikacji jest pewna.

**Propozycja szkieletu.** Podajesz cel, staż, sprzęt, liczbę dni i notatkę.
Dostajesz układ dni: A1 bój główny, pary B1/B2 jako superserie, wszystko
z ID-ków, które naprawdę są w BAZIE. Model zna rozkład wzorców ruchu i normy
objętości, więc równoważy plan po `part`, nie po nazwach ćwiczeń. Jeśli plan
wskazuje poprzedni cykl, wie, czego nie powtarzać.

Zanim propozycja pokaże się na ekranie, przechodzi weryfikację katalogiem:
- ID spoza BAZY **wypada** (z wypisaniem, co i dlaczego),
- kategoria bierze się z BAZY, nie z odpowiedzi modelu,
- to samo ćwiczenie dwa razy w dniu zostaje raz,
- nadmiar pozycji i nadmiar dni jest przycinany do tego, co mieści się w planie,
- powtórka z poprzedniego cyklu, brak filmu i „DO WERYFIKACJI" dostają znacznik,
- brakujące wzorce ruchu są wypisane po nazwie.

Do planu nic nie trafia samo. Klikasz *Wstaw do planu* — a jeśli w tych dniach
coś już stoi, przycisk mówi wprost, ile pozycji zniknie. Wstawienie wymienia
dzień w całości razem z seriami i RPE: należały do poprzednich ćwiczeń,
a przeniesione na nowe byłyby cudzymi liczbami pod cudzą nazwą.

**Odczytanie analizy.** Model dostaje gotowy raport — stres tygodniowy na trzech
osiach, serie per wzorzec, oceny względem norm, realizację, odczucia klienta —
i mówi, co w nim widzi. Może wskazać kierunek („rozważ mniej objętości
w wyciskaniu w T3"); wartość ustala trener.

**Sygnał zdrowotny.** Jeśli w notatce padnie słowo o bólu, kontuzji czy leczeniu,
nad propozycją pojawia się ostrzeżenie i przypomnienie, czyja to decyzja.
Wykrywa to deterministyczna lista rdzeni słów, a **nie** model — bo model może
przeoczyć, a to jest ta jedna rzecz, której przeoczyć nie wolno.

**Notatka nigdzie się nie zapisuje.** Leci do API przy tym jednym zapytaniu
i znika razem z odpowiedzią. Baza nie przechowuje żadnych danych o zdrowiu —
tak długo, jak ich nie ma, tak długo nie trzeba ich chronić. Do modelu nie
idzie też nazwisko klienta: do dobrania ćwiczeń jest niepotrzebne.

### Włączenie

```bash
export ANTHROPIC_API_KEY="sk-ant-..."     # klucz z console.anthropic.com
npm start
```

Bez klucza konsola startuje normalnie i wszystko poza asystentem działa tak
samo — dwa przyciski są po prostu nieaktywne, z wyjaśnieniem dlaczego.

Każde zapytanie kosztuje ułamek dolara i konsola pokazuje ile, pod odpowiedzią.
Katalog ćwiczeń (165 pozycji) jest oznaczony do cache, więc drugie i kolejne zapytanie
w ciągu paru minut płaci za niego dziesiątą część ceny.

> **Nieaktualna liczba:** BAZA ma 169 ćwiczeń. Od 27.10.2026 asystent proponuje też tłumaczenia tekstów trenera na angielski ([niżej](#plan-po-angielsku-od-27102026)).

**Model może przysłać byle co.** Odpowiedź przychodzi w narzuconym schemacie,
więc *powinna* mieć właściwy kształt — ale weryfikacja istnieje właśnie po to,
żeby modelowi nie ufać, a sama zakładała, że przynajmniej kształt się zgadza.
`null` albo lista dni jako tekst kończyły się błędem 500 zamiast zdania po
polsku. Teraz zły kształt znaczy „model nic sensownego nie przysłał": propozycja
wychodzi pusta, a trener czyta dlaczego. Lista uwag jest przycięta do dwudziestu
pozycji plus „i jeszcze N podobnych" — tysiąc linijek to nie jest informacja.

## Gdy zabraknie Pythona

Eksport i wczytywanie arkuszy idą przez Pythona, bo tylko `openpyxl` czyta
format `.xlsx`. Na świeżo postawionym komputerze tej biblioteki zwykle nie ma
— i to jest najbardziej prawdopodobna rzecz, która nie zadziała przy pierwszym
uruchomieniu.

> **Co widziałeś wcześniej.** Przy eksporcie: surowy ślad stosu z Pythona —
> angielskie „ModuleNotFoundError", ścieżki z dysku, nazwy plików źródłowych.
> Przy wczytywaniu arkusza jeszcze gorzej: „Nie udało się odczytać pliku. Czy
> to arkusz w układzie 5.17/5.18?" — czyli aplikacja obwiniała **Twój plik**
> za swój własny brak, a Ty szukałbyś błędu w arkuszu.

Teraz oba miejsca mówią jednym zdaniem, czego brakuje i co wpisać:

```
Brakuje biblioteki openpyxl, bez której nie da się czytać ani zapisywać
arkuszy. Zainstaluj ją w terminalu: pip install openpyxl
```

Rozpoznawane są cztery przypadki: brak Pythona, brak `openpyxl`, brak innej
biblioteki (z jej nazwą) i brak uprawnień do zapisu. Cokolwiek innego zostaje
przy komunikacie z miejsca wywołania — zły plik dalej jest nazywany złym
plikiem. Pełny ślad stosu ląduje w logu serwera, bo tam jest od tego; do Ciebie
idzie jedno zdanie, bez ścieżek z dysku.

## Skala

```bash
npm run sprawdz-skale         # ~30 sekund, bez dodatkowych narzędzi
```

Pozostałe kontrole chodzą po jednym albo dwóch planach. Tymczasem kilka miejsc
w konsoli **przelicza plany w pętli**: lista klientów, panel „wymaga uwagi"
i lista cykli. Koszt rośnie razem z książką — a tego nie widać przy dwóch
klientach na testach, tylko po roku pracy.

Ta kontrola zasiewa **czterdziestu klientów po sześć cykli** (240 planów, każdy
po czternaście pozycji na sześć tygodni) i mierzy. Zmierzone dziś:

| | |
|---|---|
| lista klientów | 56 ms |
| panel „wymaga uwagi" | 13 ms |
| lista planów | 64 ms |
| kartoteka klienta | 5 ms |
| otwarcie planu | 6 ms |

Progi w kontroli są hojne (0,8–1,5 s). Nie chodzi o milisekundy, tylko o
wychwycenie zmiany rzędu wielkości — zapytań w pętli albo przeliczania całego
cyklu tam, gdzie potrzebna jest jedna liczba.

Sprawdzane jest też to, co przy tej skali najważniejsze: że **panel uwagi
wybiera, a nie woła wszystkich**. Przy realnym rozrzucie dat startu wywołuje
czternastu z czterdziestu, pilniejszych wyżej.

## Konsola w telefonie

Konsola jest zrobiona do pracy przy dużym ekranie — plan na sześć tygodni
z ośmioma kolumnami tego wymaga. Ale zaglądasz do niej też z ręki: sprawdzić,
co klient ma dzisiaj, zobaczyć kto stanął, przełączyć status.

Zmierzone na ekranie 390 px (iPhone 13): żaden ekran nie przewija się w bok.
W tabeli planu na telefonie **znikają dwie kolumny, których się tam nie czyta** —
szkielet jest pomocą przy układaniu, a stres to analiza z panelu obok. Zostaje
to, po co się tam zagląda: ćwiczenie, serie, powtórzenia i **ciężar**.

> Zanim to powstało, na telefonie mieściły się kolumny ĆWICZENIE i SZKIELET,
> a ciężary stały poza ekranem — czyli akurat ta liczba, po którą sięga się
> z ręki. Przy dużym ekranie nic się nie zmieniło: wszystkie kolumny są na
> swoim miejscu.

Zakładki tygodni i pola paska ustawień mają na telefonie wysokość pod palec,
a nie pod kursor.

## Laptop i iPad — to samo, tak samo

Trener pracuje na zmianę na laptopie i na iPadzie, więc konsola ma na obu
**wyglądać i działać tak samo**. Do 23.09.2026 tak nie było:

* rozmiary pod palec włączały się tylko poniżej 760 px, czyli na telefonie —
  iPad (szerokość laptopa) dostawał przyciski przy ćwiczeniu **14×11 px**;
* znaczenie przycisków `» T R`, znaczników `TS RPE ● ↔ +5%`, licznika
  „2+1/12" i obu przełączników w pasku ustawień stało **wyłącznie w dymkach**
  po najechaniu myszą — na iPadzie nie było go wcale;
* przyciski przy ćwiczeniu na laptopie pokazywały się dopiero po najechaniu,
  a na iPadzie stały zawsze — to samo miejsce wyglądało inaczej.

Teraz:

* **pod palec na każdym ekranie dotykowym** — o tym decyduje sposób
  sterowania (`pointer: coarse`), a nie szerokość ekranu;
* **legenda znaków nad tabelą planu** (zwijana, zapamiętuje stan),
  objaśnienia pod przełącznikami, legenda kropek w *Realizacji*, a zamiast
  „2+1/12" — *„● treningi: 2 z 12 + 1 zaczęty · dziś"*;
* **przyciski przy ćwiczeniu widać zawsze**, na obu urządzeniach, w tym samym
  układzie dwa na trzy;
* podświetlenie po najechaniu tylko przy myszce — iPad nie zostawia już
  przycisku „wciśniętego" po dotknięciu;
* komunikat „brak 1RM" stoi pod polem ciężaru w całości, zamiast ucinać się
  w polu do „— bra";
* panel boczny schodzi pod plan poniżej 1300 px, więc iPad w poziomie mieści
  całą tabelę; w pionie (jak na telefonie) ustępują kolumny szkielet i stres.

`npm run przeglad-ekranow` przechodzi konsolę na laptopie, na telefonie
i na iPadzie w pionie i w poziomie — z tymi samymi kontrolami: nic nie wystaje
poza ekran, żaden cel nie jest mniejszy niż 24 px, w przycisk da się trafić
palcem, legenda i opis aktywności są widoczne.

## Kopia na Twoim komputerze (od 24.12.2026)

Automatyczne kopie (codziennie i przed każdą aktualizacją) leżą na tym samym
serwerze co baza — gdy serwer zniknie, znikają razem z nim. Dlatego na ekranie
listy klientów jest pasek **„💾 Kopia na Twoim komputerze”**:

- **Pobierz bazę** — jeden plik `craftmyplan-baza-RRRR-MM-DD.db`: plany,
  klienci, treningi, oceny, notatki. Spójny także w trakcie pracy (`backup()`
  z `node:sqlite`). Waży setki kilobajtów.
- **Pobierz nagrania** — paczka `craftmyplan-nagrania-RRRR-MM-DD.tar`: filmy
  klientów, odpowiedzi trenera, analizy biegu. Może ważyć dużo — pobieraj rzadziej.
- Pasek pokazuje **osobno datę pobrania bazy i datę pobrania nagrań**, i osobno
  o nich przypomina po **7 dniach** — świeża baza nie ucisza przypomnienia
  o nagraniach. O nagraniach przypomina tylko wtedy, gdy jakieś są.
  Daty leżą w `dane/kopia-pobrana.json`.
- **Przerwane pobieranie się nie liczy**: data zapisuje się dopiero, gdy serwer
  wysłał cały plik. Mimo to zerknij, czy przeglądarka pokazuje pobieranie jako
  ukończone — małego pliku serwer zdąży się pozbyć, zanim zauważy zerwane łącze.
- W pobranej bazie **nie ma sesji logowania** — nikt nie wejdzie nią do konsoli
  bez hasła. Są w niej jednak dane klientów i ich linki, więc trzymaj ją
  w prywatnym miejscu. Po odtworzeniu logujesz się od nowa, tym samym hasłem.
- Tylko w instalacji z jednym trenerem (baza obejmuje wszystkich trenerów).

Pliki zapisz u siebie i najlepiej także w chmurze (np. Google Drive).

**Co gdzie jest.** Te dwa pliki to komplet tylko razem: film w paczce nazywa się
numerem (`nagrania/1/<numer>.mp4`), a czyj jest, z którego planu, ćwiczenia
i tygodnia, wie baza (tabele `nagranie`, `odpowiedz_nagrania`, `analiza_biegu`,
kolumna `plik`). Opis każdej tabeli: `baza/schemat.sql`. Starszą bazę nowszy kod
sam doprowadza do bieżącego kształtu przy starcie.

**Czego w nich nie ma** i skąd to wziąć:

- program — z GitHuba (gałąź, z której aktualizuje się serwer);
- plik `.env` z serwera: domena, e-mail do certyfikatu, klucz asystenta AI
  (nowy z panelu Anthropic), dane administratora na stronie prywatności, zmienione
  limity nagrań — trzeba wpisać od nowa (`WDROZENIE.md`);
- kierowanie domeny na nowy serwer (DNS). Domena musi zostać ta sama — od niej
  zależą linki klientów, ikony na telefonach i powiadomienia;
- to, co doszło po pobraniu. Gdy baza i nagrania są z różnych dni, plany działają,
  a brakujący film pokazuje się jako „nie ma”.

**Odtworzenie całej aplikacji z pobranych plików** (na serwerze, w
`~/Fitness-plans-mvp/konsola`, oba pliki w tym katalogu). Na nowym serwerze
najpierw zwykłe wdrożenie z `docker compose up -d` — pusta konsola zakłada
katalogi, do których trafiają kopie.

```
tar -xf craftmyplan-nagrania-RRRR-MM-DD.tar
docker compose cp craftmyplan-baza-RRRR-MM-DD.db konsola:/app/konsola/dane/kopie/
docker compose stop konsola
docker compose run --rm --no-deps konsola npm run przywroc -- dane/kopie/craftmyplan-baza-RRRR-MM-DD.db --wykonaj
docker compose cp nagrania/. konsola:/app/konsola/dane/nagrania/
docker compose up -d
```

Bez Dockera (konsola na komputerze, w katalogu `konsola`, konsola zatrzymana):

```
npm run przywroc -- /ścieżka/do/craftmyplan-baza-RRRR-MM-DD.db --wykonaj
tar -xf /ścieżka/do/craftmyplan-nagrania-RRRR-MM-DD.tar -C dane
npm start
```

**Kolejność ma znaczenie: baza, potem nagrania, na końcu start.** Filmy, których
nie zna baza, konsola przy starcie odkłada na 30 dni do `dane/nagrania-odlozone/`
i dopiero potem kasuje; gdy wróci baza, która je zna, następny start przywróci
je na miejsce. Gdy baza nie zna żadnego nagrania, konsola nie rusza niczego
i pisze o tym w logu. Odłożonych filmów nie ma w „Pobierz nagrania”.
A gdy konsola wystartuje bez plików nagrań, uznaje filmy za nie do odczytania i nie
przerobi już tych z Androida na format, który pokazuje Chrome. Rozpakowany
katalog `nagrania/` po wszystkim skasuj z serwera. Całą drogę przechodzi test
`testy/odtworzenie-z-kopii.test.ts` — z każdą tabelą bazy. 02.01.2027 przećwiczone
też na prawdziwych kontenerach, poleceniami z tej instrukcji.

## Odporność serwera

Konsola obsługuje jednego trenera, ale jego klienci wchodzą z zewnątrz — więc
żadne żądanie nie może położyć procesu. Do tej pory mogło, i to bez hasła:

> **`GET /klient/` zabijało cały serwer.** Adres wskazuje katalog, a sprawdzenie
> „czy plik istnieje" jest dla katalogu prawdziwe. Serwer wysyłał nagłówki
> i dopiero potem próbował odczytać katalog jako plik — wyjątek leciał **po**
> rozpoczęciu odpowiedzi, obsługa błędu próbowała odpowiedzieć drugi raz,
> a to rzucało już spoza bloku `try` i kończyło proces. Konsola znikała razem
> z dostępem wszystkich klientów.
>
> Najgorsze: `/klient/` było dokładnie tym adresem, który otwierała aplikacja
> **dodana do ekranu głównego** — `start_url` w manifeście prowadził do
> katalogu zamiast do linku klienta. Klient instalował sobie skrót, dotykał go
> i kładł trenerowi serwer.

Naprawione w trzech warstwach: katalog nie udaje pliku, odpowiedź wysyła się
dokładnie raz, a wyjątek w obsłudze żądania w najgorszym razie zrywa jedno
połączenie. Manifest nie narzuca już adresu startowego, więc aplikacja otwiera
ten, pod którym klient ją dodał. Pilnuje tego trzynaście testów, łącznie
z próbami wyjścia poza katalog publiczny.

```bash
npm run sprawdz-odpornosc     # ~10 sekund, bez dodatkowych narzędzi
```

Dziewięćdziesiąt dwie próby na trzydziestu sześciu adresach: katalogi zamiast
plików, wyjścia poza `public/`, obcięty JSON, tablica zamiast obiektu, liczba
zamiast nazwiska, pięćdziesiąt tysięcy znaków w nazwie, znaki sterujące,
nieskończoności w polach liczbowych, metody, których adres nie obsługuje.
Osiem kontroli: że serwer zawsze odpowiada, że złe wejście dostaje odmowę (4xx),
a nie awarię (5xx), że w komunikacie nie ma śladów wnętrza, że wartości spoza
świata są **odrzucane, a nie zapisywane**, i że po całej serii dane klienta
są co do liczby takie same jak przed nią.

> **Dlaczego 4xx zamiast 500 to nie kosmetyka.** Kolejka offline w telefonie
> klienta czyta te kody: 5xx znaczy „serwer ma zły dzień, spróbuj później",
> 4xx znaczy „tego nie da się zapisać nigdy, wyrzuć zadanie". Zniekształcone
> żądanie odsyłane z kodem 500 wracałoby w nieskończoność i zatykało kolejkę —
> czyli ten sam błąd, który już raz naprawialiśmy, wpuszczony tylnymi drzwiami.

Nazwisko klienta ma teraz własną kontrolę, bo trafia do identyfikatora planu,
do nazwy pliku eksportu i na ekran klienta: najwyżej 120 znaków, bez znaków
sterujących. Numer cyklu musi być całkowity z zakresu 1–999.

> **„Nie wywala się" to nie to samo co „waliduje".** Pierwszy przebieg tej
> kontroli wyszedł na zielono przy sprawdzaniu samych kodów odpowiedzi —
> a potem okazało się, że serwer **przyjmował i zapisywał** prawie wszystko:
> ocenę z tygodnia 99, ciężar −100 kg, sto tysięcy powtórzeń, wagę biliona
> kilogramów, domknięcie dnia, którego w planie nie ma. Najgorsza była seria
> maksymalna: 100 kg × 999 powtórzeń podmieniało tę prawdziwą i przeliczało
> ciężary na całe sześć tygodni. Nieznane odczucie dawało z kolei 500 — czyli
> kolejka w telefonie wracałaby z nim w nieskończoność.
>
> **To samo po stronie trenera.** Zapis planu — największe i najbardziej
> złożone wejście w całym API — rozsypywał ciało żądania wprost na zapisany
> rekord. Znaczyło to, że jedno żądanie mogło podmienić **cokolwiek**:
> właściciela planu, datę utworzenia, a nawet historię wykonań klienta. Plan
> jako tekst albo bez listy slotów kończył się piątką z komunikatem z wnętrza
> Node'a; plan z `serieMaksymalne` jako tekstem zapisywał się bez słowa i psuł
> dopiero przy odczycie — czyli trener tracił dostęp do cyklu, którego przed
> chwilą używał. Zapis zmienia teraz dokładnie trzy rzeczy, które trener
> zmienia z ekranu (plan, datę startu, status), a kształt planu sprawdza
> `ksztalt-planu.ts` na granicy. Data 30 lutego też już nie przechodzi —
> `Date.parse` przyjmował ją i po cichu przesuwał cykl na 2 marca.
>
> Klient nie jest przeciwnikiem, ale jest **bez nadzoru**: zamiast 100 kg wpisze
> 1000, a kolejka sprzed dwóch cykli przyniesie numer tygodnia, którego już nie
> ma. Zapisy z telefonu mają teraz granice — tydzień 1–6, dzień z planu, ciężar
> 0–1000 kg, powtórzenia do 200 (w serii maksymalnej do 15, bo dalej nie ma
> z czego liczyć 1RM), waga 20–400 kg, odczucie z trzech dozwolonych. Granice
> są szeroko postawione: mają odciąć to, co nie może być prawdziwe, a nie
> zgadywać, co klient miał na myśli.

## Gdy trener i klient piszą naraz

Scenariusz jest zwyczajny, nie wymyślony: masz otwarty plan wieczorem, a klient
w tej samej chwili kończy trening i ocenia serię.

> **Co się działo.** Ocena szła do bazy i podnosiła ciężar w kolejnym tygodniu.
> Potem zapisywałeś swoją kopię — sprzed oceny — i **ocena znikała**, a ciężar
> wracał do poprzedniego. Sprawdzone na liczbach: 105 → 110 kg po ocenie,
> z powrotem 105 kg po Twoim zapisie.
>
> Najgorsze było to, czego nie widać: w panelu **Realizacja ocena dalej
> widniała**, bo tam czyta się z historii wykonań, a nie z planu. Miałeś więc
> pełne przekonanie, że wszystko działa, a klient przez sześć tygodni dostawał
> na sztangę o pięć kilogramów za mało.

Zapis niesie teraz znacznik wersji, na której się oparł. Gdy w bazie jest coś
nowszego, zapis nie przechodzi, a w odpowiedzi wraca świeży plan — konsola
przenosi z niego to, co należy do klienta (oceny i serie maksymalne wpisane
z telefonu), i zapisuje jeszcze raz. **Bez pytania Cię o cokolwiek**, bo nie
ma tu sprzeczności do rozstrzygania: każda strona zmieniała co innego.

Sprawdzone w obie strony — siedem testów na samym API i przejście klikane
w przeglądarce, gdzie klient ocenia trening w trakcie pracy konsoli, a na
końcu na ekranie są obie zmiany naraz.

## Aktualizacja u trenera

Konsola nie ma service workera ani numeru wersji w adresie — aktualizuje się
w miejscu: pobierasz nową wersję, restartujesz, odświeżasz stronę. Do tej pory
serwer nie wysyłał **żadnych** nagłówków o świeżości, więc przeglądarka robiła
z plikami to, co uznała za stosowne: raz pobierała na nowo, raz trzymała starą
kopię. Po aktualizacji mogłeś więc oglądać starą konsolę i mieć pełne prawo
sądzić, że poprawka po prostu nie działa.

Każdy plik ma teraz znacznik wersji (rozmiar + czas zmiany) i `cache-control:
no-cache` — co, wbrew nazwie, nie znaczy „nie zapisuj", tylko „zapisz, ale
zawsze pytaj". Odpowiedzią na to pytanie jest zwykle 304 bez treści, czyli
**taniej** niż pobranie pliku, a jednocześnie bez ryzyka, że zostaniesz ze
starą wersją.

To ta sama rodzina błędu, co po stronie klienta (opisana w
[`../klient/README.md`](../klient/README.md)) — z tą różnicą, że konsoli nie
ratował żaden worker.

## Dostęp — dwa tryby

Konsola sama rozpoznaje, w którym trybie chodzi. Nie ma przełącznika
w konfiguracji, bo przełącznik dałoby się zostawić w złej pozycji przy
wdrożeniu — a to jest dokładnie ta pomyłka, po której cudze plany treningowe
leżą w internecie.

**Lokalny (domyślny).** Konto bez hasła. Konsola przyjmuje połączenia
**wyłącznie z tego komputera**; zapytanie z zewnątrz dostaje odmowę
z wyjaśnieniem. Tak ma być, dopóki konsola stoi u Ciebie na biurku.

**Z hasłem.** Gdy ustawisz hasło, logowanie jest wymagane zawsze — także
lokalnie. To jedyny tryb, w którym wolno wystawić konsolę na świat.

```bash
npm run haslo              # ustaw albo zmień hasło
npm run haslo -- --usun    # wróć do trybu lokalnego
```

Ustawienie albo zmiana hasła **wylogowuje wszystkie urządzenia** — również
zgubiony telefon. Sesja trwa 30 dni i siedzi w bazie, nie w podpisanym
ciasteczku, właśnie po to, żeby dało się ją unieważnić natychmiast.

Wystawiając konsolę na zewnątrz, postaw ją za HTTPS i ustaw `ZA_HTTPS=1` —
ciasteczko sesji dostanie wtedy flagę `Secure`. HTTPS nie jest tu ozdobą:
link klienta zawiera token w adresie.

**Aplikacja klienta chodzi obok tego wszystkiego.** Jej kluczem jest token
w linku i logowanie trenera jej nie dotyczy — klient nie ma i nie potrzebuje
konta.

## Gdzie leżą dane

```
konsola/dane/craftmyplan.db                 baza SQLite — wszystkie plany
konsola/dane/konsola-dziala.json            ślad po uruchomionej konsoli
konsola/dane/nagrania/                      filmy klientów i odpowiedzi trenera
konsola/dane/kopie/                         automatyczne kopie bazy
```

Plany, klienci i treningi to jeden plik (`craftmyplan.db`). Kopia zapasowa to `npm run kopia`, powrót z niej —
`npm run przywroc`; przeniesienie na inny komputer albo na serwer to
skopiowanie tego samego pliku. Katalog `dane/` jest poza repozytorium,
plany klientów nie trafiają na GitHub.

`konsola-dziala.json` to numer procesu i port działającej konsoli; znika przy
jej zatrzymaniu. Niczego nie blokuje — służy wyłącznie do tego, żeby
odtwarzanie bazy odmówiło, gdy konsola jeszcze chodzi.

**Dlaczego baza, skoro wcześniej wystarczały pliki JSON.** Bo klient odhacza
trening z telefonu w tej samej chwili, w której Ty otwierasz jego plan.
Pliki nie znoszą dwóch zapisów naraz — jeden po cichu wygrywa, drugi znika.
Baza zapisuje wszystko w transakcji: albo cały plan, albo nic. Sprawdzone:
dwanaście ocen wysłanych równocześnie, wszystkie na miejscu.

`node:sqlite` jest wbudowane w Node 22, więc dalej zero zależności i zero
instalowania czegokolwiek.

**Kopia zapasowa — robi się sama**

Konsola kopiuje bazę **raz na dobę** (przy starcie i potem w tle) oraz
**przed każdą migracją**. Kopie leżą w `konsola/dane/kopie/`, zostaje 30
ostatnich; kopie sprzed migracji liczą się osobno, żeby nie wypadły spod
codziennych akurat wtedy, gdy są potrzebne.

To nie jest ozdoba. Instrukcja mówiła dotąd: „przed aktualizacją zrób kopię" —
i tak samo mówi każda instrukcja na świecie, po czym nikt tego nie robi.
W tych danych leży po sześć tygodni pracy każdego klienta, a jedno kliknięcie
„Usuń klienta" kasowało je bezpowrotnie.

Kopia na żądanie — na przykład na pendrive albo na Dysk — dalej jest:

```bash
npm run kopia                    # do konsola/dane/kopie/
npm run kopia -- /sciezka/gdzies # np. na Dysk
```

Nie kopiuj pliku `.db` ręcznie w trakcie pracy konsoli: baza chodzi w trybie
WAL, więc część świeżych zapisów siedzi w pliku obok. `npm run kopia` robi to
poprawnie na działającej bazie.

**Dni liczą się w dniach, nie w dobach**

Konsola mówi przy każdym kliencie, kiedy ostatnio ćwiczył: „dziś", „wczoraj",
„7 dni temu". Ta sama liczba ustawia kolor sygnału i zapala ostrzeżenie
„stanął" po dziesięciu dniach.

Liczy się ją w **dniach kalendarzowych, w polskiej strefie czasu**. Brzmi jak
drobiazg, a nie jest: wcześniej liczyło się upływ godzin przez dwadzieścia
cztery, więc trening domknięty w poniedziałek o 19:00 pokazywał się we wtorek
rano jako „dziś" — a klient tego dnia nie ćwiczył wcale. Ludzie trenują
wieczorem, więc to był przypadek typowy, nie brzegowy.

Strefa jest podana wprost, a nie brana z komputera: kontener na serwerze
chodzi w UTC, laptop w czasie polskim, i między północą a drugą w nocy
różnią się datą. Zmienna `STREFA_CRAFTMYPLAN` zmienia ją na inną.

**Gdy plik z danymi przestanie się otwierać**

Konsola nie wstanie i powie dlaczego — po polsku, razem z tym, co wpisać:

```
  Plik z danymi jest uszkodzony i nie da się go otworzyć.
  /Users/ty/CraftMyPlan/konsola/dane/craftmyplan.db

  Kopie zapasowe robią się same. Żeby zobaczyć, co masz do wyboru:
      npm run przywroc
```

Diagnoza bez następnego kroku byłaby w takiej chwili bezużyteczna — dlatego
każdy z tych komunikatów kończy się tym, co wpisać albo co zrobić.

Rada zależy od przyczyny, bo przyczyny wołają o co innego. Uszkodzony plik →
odtworzenie z kopii. Brak praw do katalogu, pełny dysk, dysk tylko do
odczytu → naprawienie tego, a nie sięganie po kopię: odtworzenie nie pomaga,
gdy nie ma gdzie zapisać.

> Na Macu najczęstszy przypadek to uruchomienie aplikacji prosto z pobranego
> archiwum. Konsola mówi wtedy wprost: przenieś cały katalog aplikacji do
> swoich dokumentów i uruchom ponownie.

**Powrót z kopii — jedna komenda**

```bash
npm run przywroc                        # co masz do wyboru
npm run przywroc -- <plik>              # co się stanie, nic nie zmienia
npm run przywroc -- <plik> --wykonaj    # odtwarza naprawdę
```

Kopia zapasowa nie jest plikiem — jest obietnicą, że da się wrócić. Dopóki
nikt tej drogi nie przeszedł, obietnica jest niesprawdzona.

Bez argumentu narzędzie wypisuje kopie **razem z zawartością**: ile klientów,
ile planów, kiedy ostatnia zmiana. Po nazwie `craftmyplan-2026-08-19T…` nie da
się wybrać; po „12 klientów, 41 planów, 19 sierpnia" — da się. Ze wskazanym
plikiem, ale bez `--wykonaj`, pokazuje samą różnicę: ile pracy zniknie.

Obecna baza jest przed nadpisaniem odkładana obok, jako
`craftmyplan-przed-odtworzeniem-*.db`. Najczęstszy błąd przy odtwarzaniu to
sięgnięcie po niewłaściwą kopię — z tego pliku wracasz tą samą komendą.

> **Dlaczego nie zwykłe skopiowanie pliku.** Instrukcja wdrożeniowa mówiła
> dotąd: zatrzymaj konsolę, skopiuj kopię na miejsce bazy, uruchom. **To po
> cichu nie działało.** Świeże zapisy siedzą w `craftmyplan.db-wal` obok
> głównego pliku; nadpisanie samego `.db` zostawia je na dysku, a SQLite
> dokleja je przy pierwszym otwarciu. Sprawdzone na prawdziwej bazie: po takim
> „odtworzeniu" w środku stał dokładnie ten plan, przed którym się uciekało —
> bez jednego słowa ostrzeżenia. A gdy kopia pochodzi z innego momentu niż
> zostawiony WAL, doklejane strony trafiają w plik, do którego nie należą;
> wtedy to już nie „nic się nie stało", tylko uszkodzona baza.
>
> `npm run przywroc` kasuje pliki obok, sprawdza kopię **zanim** cokolwiek
> nadpisze, odmawia przy uruchomionej konsoli i po odtworzeniu porównuje, czy
> w bazie faktycznie stoi to, co było w kopii.

**Przeprowadzka z arkuszy — cały katalog naraz**

```bash
npm run wczytaj-arkusze -- ~/Plany            # podgląd, nic nie zapisuje
npm run wczytaj-arkusze -- ~/Plany --wykonaj  # wczytuje naprawdę
```

Dotychczasowe plany leżą w plikach `.xlsx`, po jednym na cykl. Wczytywanie ich
pojedynczo z ekranu — z ręcznym wpisywaniem nazwiska i numeru cyklu przy
każdym — to przy kilkunastu klientach godzina klikania, czyli dokładnie ta
przeszkoda, przez którą przeprowadzka się nie odbywa.

Nazwisko i cykl biorą się z nazwy pliku: `Zofia K 4.0.xlsx` → klient
„Zofia K", cykl 4. Rozumiane jest też `Plan Zofia K 4.0.xlsx` i wersja
bez `.0`. Czego nie da się odczytać, to **zostaje pominięte i wypisane** —
lepiej powiedzieć „nie rozumiem tej nazwy" niż założyć klienta o nazwisku
„Kopia (2)". Pominięty plik wczytasz z ekranu; źle rozpoznanego nie
zauważyłbyś, dopóki nie zajrzysz do kartoteki.

Cykle jednego klienta wchodzą po kolei i **łączą się w łańcuch**, więc od razu
działa ostrzeżenie o powtórkach ćwiczeń i propozycja 1RM z poprzedniego cyklu.
Wszystko wchodzi jako **szkic** — żaden plan nie staje się widoczny dla klienta,
dopóki sam nie przestawisz statusu. Powtórne uruchomienie pomija to, co już
jest, więc można je puścić drugi raz bez obawy o duplikaty.

**Masz plany z poprzedniej wersji?**

```bash
npm run migruj     # pliki JSON → baza; pliki zostają nietknięte
```

**Wielu trenerów.** Każdy wiersz w bazie od początku nosi `trener_id`, choć
dziś trener jest jeden i konsola nie ma logowania. To jedyna rzecz, której
nie da się dołożyć później bez przepisywania wszystkiego — a jest darmowa,
dopóki robi się ją od razu.

> **Nieaktualne:** konsola ma logowanie ([dwa tryby](#dostęp--dwa-tryby)). Dalej nie ma rejestracji kolejnych trenerów.

## Przegląd ekranów

```bash
npm run przeglad-ekranow      # wymaga Playwrighta z Chromium, trwa ~40 sekund
```

Idzie tą samą drogą co trener: lista klientów → nowy plan → ułożenie cyklu →
eksport i wysyłka → wczytanie tego samego arkusza z powrotem → kartoteka
klienta, nowy cykl, poprawienie nazwiska, scalenie dwóch kartotek, usunięcie.
Po każdym kliknięciu pyta **serwer**, czy coś się faktycznie zapisało. Ekran,
który ładnie wygląda i nic nie zapisuje, wypada tu na czerwono.

> **Co ten przegląd wykrył.** Cztery błędy, których nie widać ani w kodzie,
> ani w `npm test`. Zakładki tygodni siedziały w `<label>`, więc każde
> kliknięcie trafiało w T1 i konsola pokazywała wyłącznie pierwszy tydzień.
> Panel serii maksymalnych nie odrysowywał się po dobraniu ćwiczenia, więc
> pola pojawiały się dopiero po ponownym otwarciu planu. Pola tej serii
> kasowały się nawzajem: wpisanie ciężaru czyściło powtórzenia i odwrotnie —
> czyli **serii maksymalnej nie dało się wpisać wcale**, a bez niej nie liczy
> się żaden ciężar. A wczytanie własnego, dopiero co wyeksportowanego arkusza
> dawało **pusty plan i komunikat o powodzeniu** (opis niżej).

Drugi przegląd chodzi po aplikacji klienta — po telefonie:

```bash
npm run przeglad-klienta      # wymaga Playwrighta z Chromium, trwa ~35 sekund
npm run instrukcja            # zrzuty, film i PDF instrukcji dla klienta (+ ffmpeg)
```

Otwiera link na ekranie 390×844 i przechodzi pętlę, dla której cała aplikacja
powstała: klient dostaje policzony ciężar → ocenia serię → **ocena podnosi
ciężar w kolejnym tygodniu** → zapisuje, ile faktycznie podniósł → domyka
trening → wpisuje serię maksymalną i wagę → widzi swój postęp, a trener widzi
realizację. Ostatnia sekcja przechodzi cały trening **w trybie prowadzenia**:
panel po panelu, z licznikiem przerwy, superserią naprzemienną i przeładowaniem
strony w środku przerwy — żeby sprawdzić, że odliczanie przeżywa zablokowany
telefon. Sprawdza przy tym, że liczba na telefonie to **dokładnie** ta,
którą policzył silnik — rozjazd tutaj znaczy, że klient trenuje wg innych
liczb niż trener.

Przegląd sprawdza też to, co dzieje się bez zasięgu — bo tam wyszły dwa
błędy, każdy cichy i każdy o liczby.

> **Zapis, który dotarł po zmianie cyklu.** Klient trenuje bez zasięgu, a
> kolejka wychodzi dopiero w domu — czasem po kilku dniach. Jeśli w tym czasie
> trener wysłał kolejny cykl, zapis szedł do planu **aktywnego w chwili
> dotarcia**: oceny z poprzedniego cyklu przepadały bez śladu, a nowy dostawał
> odczucia z treningu, którego jeszcze nie było — i liczył z nich ciężary na
> kolejne tygodnie. Teraz każde zadanie niesie identyfikator cyklu, którego
> dotyczy, i trafia tam, gdzie należy; na ekran wraca zawsze cykl aktywny,
> więc telefon sam przechodzi na nowy plan.
>
> **Odrzucone zadanie blokowało kolejkę.** Brak sieci i odmowa serwera
> kończyły się tak samo: zadanie zostawało na czele kolejki. Wystarczyło,
> żeby trener wyjął ćwiczenie z planu, gdy klient był offline — ocena tego
> ćwiczenia nie mogła się już zapisać nigdy, a każda kolejna czekała za nią.
> Klient oceniał, ekran potwierdzał, do trenera nie docierało już nic. Teraz
> odmowa (4xx) wyrzuca zadanie i mówi o tym klientowi; brak sieci i awaria
> serwera dalej znaczą „spróbuj później".

Sam interfejs klienta ma też pokrycie bez przeglądarki — `testy/api-klienta.test.ts`
stawia serwer i sprawdza, do którego cyklu trafia każdy rodzaj zapisu.

Testy jednostkowe pilnują silnika i serwera, ale nie dotykają przeglądarki.
Te przeglądy są po to, żeby po zmianach w `public/` nie trzeba było klikać
ręcznie — i żeby nie odpuścić klikania wtedy, gdy zmiana wygląda niewinnie.

## Przed wdrożeniem

```bash
npm run sprawdz-wdrozenie     # wymaga Dockera, trwa ~2 minuty
```

Buduje obraz, stawia kontener **na bazie w starym schemacie** — takiej, jaką ma
działająca instalacja — i sprawdza dwadzieścia rzeczy, które muszą działać na
serwerze: czy migracja podniosła bazę sama, czy nie zginął żaden plan, czy link,
który klient ma w telefonie, dalej prowadzi do jego aktualnego cyklu, czy eksport
arkusza i kopia zapasowa chodzą w kontenerze, i czy bramka dostępu odmawia bez
hasła, a wpuszcza po zalogowaniu.

Te kontrole robiło się dotąd ręcznie i przez to nie robiło się ich wcale.
A psują się cicho: dołożony plik, którego `Dockerfile` nie kopiuje, wychodzi
dopiero na serwerze, przy pierwszym kliknięciu.

## Aktualizacja z wcześniejszej wersji

Baza podnosi się sama przy pierwszym uruchomieniu — z kolumny tekstowej
`plan.klient` powstają klienci, a token dostępowy i waga ciała przechodzą
z planu na klienta. **Link, który klient ma już w telefonie, działa dalej**
i od tej pory sam pokazuje aktualny cykl.

Migracja nie kasuje danych, ale zmienia układ tabel — dlatego konsola robi
kopię **sama, tuż przed nią**, i mówi w konsoli, gdzie ją położyła. Gdybyś
chciał mieć jeszcze jedną, u siebie:

```bash
npm run kopia
```

> **Baza z wersji sprzed wersjonowania schematu** też się podniesie. Wcześniej
> nie: konsola pytała taką bazę o numer wersji, tabeli z numerami tam jeszcze
> nie było i aplikacja **nie wstawała wcale** — z komunikatem o błędzie SQL,
> na pliku pełnym danych. Test migracji buduje teraz dokładnie taką bazę,
> bez tej tabeli, bo tylko wtedy sprawdza to, co naprawdę może się zdarzyć.

## Czego jeszcze nie ma

- Kont dla klientów — dziś dostęp daje token w linku.
- Rejestracji kolejnych trenerów i płatności. Baza jest na to gotowa
  (`trener_id` w każdej tabeli), interfejsu jeszcze nie ma.

## Jak to jest zbudowane

| Plik | Odpowiada za |
|---|---|
| `serwer.ts` | HTTP bez frameworka: wejście żądania, bramka logowania, kolejność tras, telefon klienta, start |
| `serwer/zadanie.ts` | umowa między `serwer.ts` a trasami (`DALEJ` = to nie moja trasa) |
| `serwer/trasy-*.ts` | trasy trenera i strony publiczne: ćwiczenia, klienci, plan, nagrania, bieg, kopia |
| `serwer/realizacja.ts`, `propozycje-1rm.ts`, `obraz-planu.ts`, `kartoteka.ts`, `uwaga.ts` | co konsola pokazuje trenerowi — bez żądań i odpowiedzi |
| `serwer/widok-klienta.ts` | plan widziany w telefonie klienta |
| `serwer/pliki.ts`, `serwer/wartosci.ts` | pliki z `public/`; sprawdzanie wartości z żądań |
| `baza/schemat.sql` | tabele; każda z `trener_id` |
| `baza/polaczenie.ts` | otwarcie bazy, wersja schematu |
| `baza/kopie.ts` | kopie zapasowe: dobowa, przed migracją, na żądanie |
| `magazyn.ts` | zapis i odczyt klientów i planów |
| `baza/migracje.ts` | doprowadzenie istniejącej bazy do aktualnego schematu |
| `nazwy.ts` | nazwa klienta → identyfikator (jedno miejsce dla trzech modułów) |
| `uklad-planu.ts` | szablon 5 dni × 12 slotów i numeracja Lp. |
| `ksztalt-planu.ts` | granica: czy to, co przyszło z sieci, jest w ogóle planem |
| `blad-pythona.ts` | awaria Pythona przetłumaczona na zdanie z konkretną radą |
| `uwierzytelnianie.ts` | hasło, sesje, tryb dostępu |
| `ai/klient.ts` | jedyne miejsce, które wychodzi do internetu |
| `ai/szkielet.ts` | propozycja szkieletu i jej weryfikacja katalogiem |
| `ai/analiza.ts` | odczytanie policzonych liczb słowami |
| `ai/sygnaly.ts` | wykrywanie sygnałów zdrowotnych w notatce |
| `testy/` | 294 testy magazynu, migracji, eksportu, składni, trybu offline, logowania i asystenta (`npm test`) |
| `eksport-xlsx.ts` | przygotowanie danych do wypełnienia szablonu |
| `wczytaj-arkusz.ts` | arkusz → zapisany plan; jedna droga dla ekranu i narzędzia |
| `narzedzia/wczytaj-arkusze.ts` | wczytanie całego katalogu arkuszy jedną komendą |
| `narzedzia/wypelnij-arkusz.py` | wpisanie ich do 5.18 bez ruszania formuł |
| `narzedzia/sprawdz-wdrozenie.ts` | cała ścieżka wdrożeniowa na obrazie Dockera |
| `narzedzia/przeglad-ekranow.ts` | klikanie po kontrolkach konsoli w przeglądarce |
| `narzedzia/przeglad-klienta.ts` | pętla klienta na telefonie, od oceny po zmianę ciężaru |
| `narzedzia/sprawdz-kolko.ts` | kółko konsola → arkusz → konsola, wartość po wartości |
| `narzedzia/sprawdz-odpornosc.ts` | całe API zapytane źle — 108 prób, serwer ma przeżyć i odmówić |
| `narzedzia/sprawdz-skale.ts` | 40 klientów × 6 cykli — czy konsola nadąża |
| `narzedzia/przegladarka.ts` | serwer na czystej bazie i Chromium — wspólne dla obu przeglądów |
| `public/ruch/` | analiza ruchu: `szkielet`, `geometria`, `przebieg`, `profile`, `sesja` (czysta logika, testy w `testy/analiza-ruchu.test.ts`), `detektor` (MediaPipe), `rysowanie`, `wykres`, `app` (ekran) |
| `narzedzia/przeglad-ruchu.ts` | analiza ruchu na prawdziwym filmie w Chromium, z prawdziwym MediaPipe |
| `public/klient/karta-cwiczenia.js` | karta ćwiczenia z filmem w aplikacji klienta (YouTube IFrame Player API albo własny plik) |
| `narzedzia/przeglad-filmu.ts` | karta z filmem OPEX na telefonie i komputerze, z prawdziwym odtwarzaczem YouTube; przełączanie pokaz / poradnik |
| `public/wybor-cwiczenia.js` | wyszukiwarka ćwiczeń (BAZA + biblioteki filmów) z podglądem karty |
| `public/wlasne-cwiczenie.js` | okienko własnego ćwiczenia (nazwa, kategoria, part, coeff, progresja, skok, jednostronne, film) |
| `cwiczenia-wlasne.ts` | własne ćwiczenia trenera: zapis w bazie, sprawdzenie pól, wpięcie do katalogu silnika |
| `poprawki-cwiczen.ts` | poprawki trenera do ćwiczeń z BAZY i bibliotek (ekran „Baza ćwiczeń”): tylko zmienione pola, wpięcie do katalogu, przywrócenie oryginału, w ilu planach stoi ćwiczenie |
| `plan-po-angielsku.ts` | plan po angielsku: teksty trenera do tłumaczenia, propozycje AI, podmiana w widoku telefonu |
| `public/klient/angielski.js` | aplikacja klienta po angielsku — słownik zdań, wczytywany tylko przy planie po angielsku |
| `public/klient/karta-cwiczenia.css` | wygląd karty ćwiczenia — wspólny dla klienta i podglądu w konsoli |
| `public/` | interfejs — czysty HTML/CSS/JS, bez frameworka |
| `public/klient/` | aplikacja klienta na telefon (PWA) |

> **Nieaktualne w tabeli:** `ai/klient.ts` nie jest już jedynym miejscem, które łączy się z internetem (`powiadomienia.ts` wysyła powiadomienia, a `narzedzia/aktualizuj.ts` pobiera nową wersję). Testów konsoli jest 1056, nie 294 (25.12.2026). W tabeli brakuje nowszych plików, m.in. `profil-klienta.ts`, `kalibracja.ts`, `od-klienta.ts`, `konwersja-nagran.ts`, `powiadomienia.ts`, `analizy-biegu.ts`, `kopia-pobrana.ts`, `wersja-robocza.ts`, `skrzynka-od-klientow.ts` i `public/klient/zapis.js`; każdy ma opis na początku pliku.

Cała matematyka to [`../silnik/`](../silnik/README.md). Konsola niczego nie
liczy sama — gdyby liczyła, mielibyśmy dwa źródła prawdy i jedno z nich
prędzej czy później by się rozjechało.
