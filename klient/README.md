# Aplikacja klienta

Dzisiejszy trening w telefonie. Klient dostaje jeden link, otwiera go i widzi
swój plan z policzonymi ciężarami. Kod leży w
[`../konsola/public/klient/`](../konsola/public/klient/) — chodzi na tym samym
serwerze co konsola trenera.

## Ekran startowy i wygląd

**Lista tygodni.** Rozwinięty jest tylko tydzień następnego treningu; pozostałe
to po jednej linijce: *Tydzień 3 z 6 · 0 z 3 ▸*, a skończony *✓ 3 z 3*
na zielono. Dotknięcie nagłówka rozwija tydzień i aplikacja to pamięta do
zamknięcia. Kafelek dnia ma pod nazwą skład — *Barbell back squat · Barbell
row · …* — bo samo „Dzień II" nic nie mówi, a kafelek, do którego prowadzi
*Następny trening*, ma ramkę w akcencie. Dotąd było osiemnaście jednakowych
kafelków „Dzień I · 7 ćwiczeń" do przewijania.

**Tytuł** to samo imię klienta; cykl stoi w podtytule — *Cykl 2 · 4 z 18
treningów za Tobą*. „Marek X 1.0" mówiło o wersji pliku, nie o kliencie.

**Jedna czcionka.** Podpisy, liczby i przyciski szły pismem maszynowym obok
zwykłego — wyglądało to technicznie i trochę przypadkowo. Teraz całość jest
czcionką systemu (na iPhonie SF), a cyfry mają równą szerokość, więc liczby
dalej stoją w słupkach.

**iPad.** Ten sam układ, tylko większy: szersza kolumna, większa podstawa
czcionki, większe liczby w panelu i pierścień przerwy. Dotąd na iPadzie stała
wąska kolumna telefonu na środku pustego ekranu.

**Panel na wąskim telefonie.** Kolumny *Seria · Ciężar · Powtórzenia* mają
szerokość po treści, a liczby na bardzo wąskim ekranie odrobinę maleją.
Przy trzech równych kolumnach „77,5 kg" wjeżdżało na powtórzenia („77,5 kg6").
Przegląd klienta mierzy to na ekranie 360 px.

## Postęp przez wszystkie cykle

> **Od 17.10.2026 schowany** (trener: „usuńmy na razie zakładkę »twój postęp«
> — dodamy ją kiedyś, jak będzie lepiej dopracowana”). Ekran i kod zostają,
> przycisk wraca przełącznikiem `POSTEP_WIDOCZNY` w `konsola/public/klient/app.js`.

Ekran *Twój postęp* zaczyna się teraz od tego, czego arkusz nie pokazywał nigdy:
ile cykli klient ma za sobą, od kiedy trenuje, ile treningów domknął — i jak
zmieniał się jego ciężar maksymalny **przez kolejne cykle**, a nie tylko w tych
sześciu tygodniach: `100 → 112,5 → 125 kg (+25%)`.

Historia pobiera się osobnym zapytaniem, dopiero przy otwarciu tego ekranu —
widok treningu wraca z serwera przy każdym dotknięciu oceny i nie ma po co
przeliczać przy tym wszystkich cykli. Raz pobrana zapisuje się lokalnie, więc
następnym razem widać ją od razu, także bez zasięgu. Szkiców klient nie widzi
także tutaj.

## Zanim wyślesz link — sprawdź, czy jest do wysłania

Konsola uruchomiona na Twoim komputerze stoi pod adresem `localhost`. To słowo
znaczy „to urządzenie" — więc **na telefonie klienta wskazuje jego telefon**.
Skopiowany link nie ma prawa zadziałać: klient dostaje „nie można nawiązać
połączenia", Ty nie wiesz dlaczego, i na tym kończy się pierwszy cykl.

Konsola mówi o tym teraz wprost w okienku z linkiem. Są dwa wyjścia:

**Ta sama sieć Wi-Fi.** Ustaw hasło (`npm run haslo`) — bez niego konsola
celowo nie przyjmuje połączeń z innych urządzeń. Wtedy w okienku pojawi się
gotowy adres tego komputera w sieci, na przykład
`http://192.168.1.23:4173/k/…`. Ten komputer musi być włączony, a telefon
w tej samej sieci: dobre na spróbowanie z jednym klientem, za mało na co dzień.

> **Nieaktualne:** hasło nie jest do tego potrzebne. Link klienta działa w tej samej sieci od razu, bo jego kluczem jest sam link; hasło chroni ekrany trenera.

**Własny serwer.** Klient wchodzi zawsze i skądkolwiek, niezależnie od tego,
czy Twój laptop jest włączony. Instrukcja od zera: [`../WDROZENIE.md`](../WDROZENIE.md).

## Jak to działa u Ciebie

1. W konsoli otwórz kartotekę klienta → **Link dla klienta** → skopiuj adres.
2. Wyślij go klientowi. **Raz** — ten sam adres działa przez kolejne cykle.
3. Klient otwiera na telefonie, może dodać do ekranu głównego jak zwykłą aplikację.

Link należy do klienta, nie do planu: gdy oznaczysz nowy cykl jako *wysłany*,
klient zobaczy go pod tym samym adresem. Szkic nie jest widoczny — do czasu
wysyłki klient widzi „trener przygotowuje Twój plan". Wcześniej token wisiał
przy planie, więc każdy cykl znaczył nowy link, a stary zamrażał klienta
na poprzednim planie.

Link wygląda tak: `http://…/k/Zvy1GXQUGwM4wLdCqXC-Xh0Jno1V5Zed`

## Co widzi klient

**Wybór treningu** — sześć tygodni, dni w każdym, odhaczone oznaczone ptaszkiem.

> **Nieaktualne od 22.11.2026:** tygodni jest od 4 do 12, zależnie od planu (punkt 140 roadmapy).

**Trening** — ćwiczenia po kolei, a TOP SET tuż przed ćwiczeniem, do którego należy
(A1: TOP SET i robocze, B1: TOP SET i robocze — w dniu może być ich kilka; tak samo
w prowadzeniu i na mapie dnia, gdzie ma kafelek „TS").

**Rozgrzewka rampą** (od 02.10.2026) — przed pierwszą ciężką serią ćwiczenia
głównego albo złożonego: przed TOP SETEM, a bez niego przed pierwszą serią
roboczą. Ramka *„Rozgrzewka rampą: lekko × 8–10 · 65 kg × 5 · 90 kg × 3 ·
110 kg × 1 — dalej TOP SET, 130 kg. Serii rozgrzewkowych nie wpisujesz — zapis
zaczyna się od TOP SETU."* (do 02.10 było „Tych serii nie wpisujesz” — trener:
nie wiadomo, o które serie chodzi). Ciężary liczy
silnik (`rampa.ts`): 50 / 70 / 85 % ciężaru docelowego, zaokrąglone do skoku
ćwiczenia; krok, który nie rośnie, odpada. Rampa stoi przy ćwiczeniu z TOP
SETEM, przy boju głównym (G, S) i przy ćwiczeniu złożonym z BAZY (współczynnik
1,0) — tylko z progresją w kilogramach i tylko przy pierwszym wystąpieniu
ćwiczenia w dniu. Na liście znika, gdy ćwiczenie jest zaczęte; w panelu stoi
przy TOP SECIE albo serii 1. **Bez ciężaru docelowego** (klient dobiera, brak
1RM) — pełny schemat w procentach (*„lekko × 8–10 · 50% × 5 · 70% × 3 · 85% × 1 —
procenty liczysz od ciężaru pierwszej serii roboczej, który dobierasz"*),
a w panelu ciężar wpisany w pole od razu przelicza rampę na kilogramy (60 kg →
30 · 42,5 · 50 kg). Do 04.10.2026 stało tam samo „lekko × 8–10” i ogólne zdanie —
trener: „dziwny i niejasny”. Schemat i skok przychodzą z serwera (`rampa.schemat`,
`rampa.skok`), telefon liczy tą samą regułą co silnik (`krokiZCelu`).

**TOP SET: ocena i inny ciężar** (od 02.10.2026). W panelu pole z ciężarem
z planu (`130 kg × 1`) i *„Za ciężko albo za lekko?"* z `Za trudne` / `Za
łatwe` — bez `OK`, z dopiskiem *„Jeśli było OK — nic nie klikaj. Ocena idzie
do trenera, serii roboczych nie zmienia."* Na liście te same przyciski i pole
*„Inny ciężar niż w planie?"*. Zapis (`/topset`) trafia do
`slot.tygodnie[t].topSetKlienta` i konsola pokazuje go na pasku TOP SETU
(*„klient: za trudne · zrobił 125,0 kg"*). **Tylko informacja dla trenera**
(jego decyzja): serie robocze i kolejne tygodnie się nie zmieniają, bo „top
set mógłby być za ciężki, a robocze okej" — robocze klient koryguje oceną po
pierwszej serii roboczej.

Każde ćwiczenie z linkiem do filmu i z zadaniem
w równych kolumnach: `CIĘŻAR · SERIE · POWT.`, podpis nad liczbą, wszystkie liczby
tej samej wielkości. Pod nimi drobno samo *„RPE 8"* (dopisek „2 w zapasie"
był i zniknął — trener uznał go za zbędny). W panelu prowadzenia pierwsza kolumna
to **numer serii** — `SERIA 3 z 3 · CIĘŻAR 10 kg · POWTÓRZENIA 9` — a kafelki
wpisanych serii mają podpis *„Poprzednie serie:"* i są przyciskami: dotknięcie
*„2: 80×8"* otwiera serię 2 do poprawki (seria na ekranie jest podświetlona),
a *„↩ Wróć do"* prowadzi z powrotem tam, gdzie klient był.

Pod zadaniem — na liście i w panelu — jedna linijka historii: *„Ostatnio (T1):
100 · 100 kg × 5"*, bez oceny (czytała się jak zaznaczona z góry). To, co klient zrobił przy tym ćwiczeniu ostatnim
razem (także w innym dniu); w pierwszym tygodniu nowego cyklu — z poprzedniego.

Tak po dwóch rundach uwag z testów: najpierw duży ciężar obok drobnych powtórzeń
czytał się jak ciężar z dopiskiem; potem w panelu za mało było widać, która to
seria, a za bardzo RPE, które po pierwszym tygodniu (ciężar już policzony) nie
jest tak ważne. Wspólna litera (`B1`, `B2`) ma wspólny pasek z boku —
to superseria, jak w arkuszu. Przy ćwiczeniu jednostronnym widnieje **na stronę**.

**Ocena jednym dotknięciem** — `Za trudne` / `OK` / `Za łatwe`. To dokładnie
kolumna `H` z arkusza, tylko że kciukiem.

**Co poszło** — pod oceną jest zwinięte `+ zapisz, co poszło`. Kto chce, wpisuje
faktyczny ciężar i powtórzenia **każdej serii**; kto nie chce, ocenia i idzie
dalej. Nic nie jest obowiązkowe, bo na siłowni nikt nie wypełnia formularzy.

Żeby nie zasypywać liczbami: po treningu karta pokazuje wpisane serie **w jednej
linijce** — *Zrobione: 80 · 90 · 85 · 80 kg × 6*, a przy różnych powtórzeniach
*80×6 · 90×6 · 85×5* — i obok **✎ edytuj**. To zapis, nie formularz do
wypełnienia; edycja służy do poprawienia literówki (100 zamiast 10 poszłoby
prosto do propozycji 1RM) i do dopisania serii przez kogoś, kto trenuje z listy,
a nie z prowadzenia. Rozwinięte daje wiersz na każdą serię z planu — przy trzech
seriach trzy wiersze.

**Liczba, którą widać w polu, to liczba, która się zapisze.** W prowadzeniu pola
stoją od razu z prawdziwymi liczbami — poprzednia seria, a przy pierwszej plan —
i klient zmienia tylko to, co było inaczej, a zatwierdza przyciskiem. Na liście
nie ma żadnych szarych liczb: puste pole jest puste („kg", „powt."). Zgłoszone
z testów: podpowiedzi nie dało się odróżnić od wpisanych liczb — jedna niepełna
seria („18 kg" bez powtórzeń) i pusty wiersz z podpowiedziami 18 × 8 wyglądały
jak dwie zapisane serie. Niepełna seria przy ćwiczeniu, w którym klient dobiera
ciężar, dostaje zdanie, czego brakuje („Dopisz powtórzenia — bez nich nie
policzę ciężaru"). Niewpisana seria w środku pokazuje się jako „—".

**Kolejne serie na liście proponują się same** (27.09.2026, trener: „po wpisaniu
pierwszej serii reszta powinna się sama uzupełnić"). Po pierwszej pełnej serii
następne wiersze stoją z liczbami poprzedniej — ale jako propozycja: przerywana
ramka, blade liczby i przycisk **✓**. Zapisuje się dopiero po ✓ (jedno dotknięcie
na serię), po poprawieniu liczby (wtedy cały wiersz, tak jak stoi) albo po
**„✓ Pozostałe serie tak samo"** — dla tych, którzy wpisują po treningu. Dzięki
temu dalej zapisuje się dokładnie to, co klient zatwierdził, a „Zrobione: …" liczy
tylko zatwierdzone serie.

**Serie maksymalne** — jedna z dwóch dróg na start cyklu (niżej). Nad polami
każdego ćwiczenia stoi obecne 1RM i skąd jest (*„Twoje 1RM teraz: 41,4 kg —
policzone z Twojej serii na treningu: 30 kg × 8 przy RPE 8"*, z serii
maksymalnej albo od trenera). Liczba obok pól to tylko podgląd 1RM z tego, co
w nich wpisane (*„≈ 59,6 kg"*, z tabeli silnika, także bez zasięgu). Plan zmienia
się dopiero po **„Zapisz serię”**; seria, która zastępuje 1RM z treningu, mówi
to przed zapisem, a po zapisie ma *„Usuń serię — wróci 1RM z treningu
(41,4 kg)"*. Do 02.10.2026 seria szła na serwer przy wyjściu z pola i kasowała
1RM z treningu na dobre — trener: „jak coś wpiszę testowo i usunę, to się
zapisuje”. Serwer trzyma teraz zastąpioną kalibrację przy serii
(`zastapionaKalibracja`) i przywraca ją, gdy seria zostanie usunięta. Usunięcie
serii bez kalibracji pod spodem pyta o potwierdzenie — ćwiczenie zostałoby bez
1RM.

**Twój postęp** — osobny ekran: frekwencja tydzień po tygodniu, waga i postęp
w każdym ćwiczeniu. Punkty tydzień po tygodniu to najcięższa seria
(*55 kg × 9 · 1RM ≈ 79,1 kg*), a nagłówek karty porównuje **siłę, nie kilogramy
na sztandze**: *„1RM ≈ 79,1 → 77,5 kg (−2%)"*. Kilogramy zmienia sam plan
(w T4 restartuje blok niżej), więc porównane wprost mówiły „−5 kg (−9%)" komuś,
kto zrobił dwa powtórzenia więcej. Przy jednym tygodniu wpisów stoi *„Na razie
wpisy z jednego tygodnia — zmianę zobaczysz po kolejnym"* i zdanie, że liczą się
tygodnie z wpisanym ciężarem i powtórzeniami — sama ocena ich nie ma (dawne
„Pierwszy pomiar" myliło przy ćwiczeniu wcześniej tylko ocenionym). Ciężar
ustawiany ręcznie (np. Dead bug z 2 kg) nie dostaje 1RM — porównuje same
kilogramy. Punkt idzie do ćwiczenia, które klient faktycznie robił, także po
podmianie w slocie. Wszystko liczy
się z tego, co klient sam wpisał przy ćwiczeniach — jedyne dodatkowe pole to
waga, jeden wpis na dzień.

**Oddech i bieg** — osobny ekran, gdy trener wypełni te moduły w konsoli.

*Trening oddechowy* (od 27.09.2026 z objaśnieniami): ile razy w tygodniu, poziom
i wynik TWOT, potem trzy kroki — rozgrzewka, praca, wyciszenie — a przy każdym
dawka i **jak to zrobić** (Breathe Light, bezdech w marszu, kadencja 4–6):
teksty trenera z zakładki ODDECH arkusza. Pod spodem ramka *Przerwij, gdy…*
i zwinięte *Jak zmierzyć TWOT?* oraz *Kiedy powtórzyć test?*. Wcześniej klient
widział samą dawkę w skrótach i nie było wiadomo, o co chodzi.

*Bieg* — sześć tygodni, rozwinięty ten, w którym klient jest w planie. Każda
jednostka: nazwa i czas, duże **tempo na kilometr**, przebieg krok po kroku
(rozgrzewka, odcinki, trucht, schłodzenie), a drobno szacowany dystans i
**tętno orientacyjnie**. Zestaw przy N biegach w tygodniu: spokojny · progowy ·
długie wybieganie · interwały · spokojny z przebieżkami (pierwsze N).

## Dwie drogi na start

Gdy w planie są ćwiczenia bez 1RM, nad listą tygodni stoi baner **Skąd wziąć
ciężary** z dwoma przyciskami:

* **Zacznij trening od razu** — klient dobiera ciężar sam, według RPE z planu.
  Przy „8 powt. · RPE 8" bierze taki, żeby po ósmym powtórzeniu mieć jeszcze dwa
  w zapasie. Pierwsza wpisana seria zamienia się w 1RM, a z niego liczy się cały
  cykl. Przycisk prowadzi prosto w [prowadzenie](#prowadzenie--seria-po-serii),
  na pierwszy niezrobiony trening.
* **Najpierw serie maksymalne** — jak dotąd: jedna seria do odmowy na ćwiczenie.

Baner **da się zwinąć** (od 10.10.2026) — dotknięcie nagłówka zostawia jedną
spokojną linijkę: *Skąd wziąć ciężary … 6 do ustalenia ▸*. Klient,
który wybrał już drogę i trenuje, nie musi mieć całej karty nad listą przy
każdym wejściu. Telefon pamięta zwinięcie do końca cyklu; nowy plan pokazuje
baner znowu cały, bo przynosi nowe ćwiczenia bez ciężarów. Gdy ciężary są już
we wszystkich ćwiczeniach, baner znika sam — zwinięty czy nie.

Tam, gdzie ciężaru jeszcze nie ma, zamiast „— brak 1RM" klient widzi **dobierz
ciężar** i jedno zdanie, jak to zrobić. Pola na wpisanie serii są od razu na
wierzchu — bo tu wpis nie jest dodatkiem, tylko jedynym źródłem ciężarów.
Przy każdym takim miejscu jest zwinięte **Co to jest RPE?**: skala w pięciu
wierszach (RPE 10 — nic w zapasie … RPE 6 — cztery i więcej) i jeden przykład.

Po pierwszej serii następna ma już ciężar — **ten, który klient podniósł**
(po zaokrągleniu do skoku), z dopiskiem *„✓ Policzone z Twojej serii: 60 kg × 8
przy RPE 8"*. Pierwsza seria wyszła za lekko? Kolejna z tego samego treningu
poprawia wyliczenie.

Instrukcja doboru **znika w chwili wpisania serii** — tak samo na liście dnia,
jak w prowadzeniu. Wisząca dalej wyglądała tak, jakby wpis nie zadziałał
(zgłoszone z testów na planie Marka X). Bez zasięgu zamiast niej zostaje
*„✓ Seria zapisana — z niej policzę Twój ciężar"*, dopóki seria czeka w kolejce.

Zasady, które za tym stoją:

* **Kalibruje wyłącznie ćwiczenie bez 1RM.** Gdy 1RM już jest, wpisane serie idą
  do trenera jako propozycja — zmiana istniejącego 1RM to jego decyzja.
* **Seria maksymalna wygrywa zawsze.** Wpisana później zastępuje wyliczenie.
* **Ocena „za łatwe / za trudne" nie wchodzi do wyliczenia** — działa już przez
  mnożnik i podnosi albo obniża ciężar w kolejnym tygodniu. Policzona dwa razy
  dałaby skok, którego nikt nie zaplanował.
* **Trener widzi, skąd jest 1RM.** W konsoli pod wierszem serii maksymalnych:
  *„z serii roboczej klienta: 60 kg × 8 przy RPE 8 · T1, dzień I"*.

## Prowadzenie — seria po serii

Nad listą ćwiczeń stoi **`▶ Prowadź mnie seria po serii`**. To ten sam trening,
pokazany inaczej: **jeden panel naraz** zamiast całego dnia.

Panel mówi, co teraz: ćwiczenie, która to seria z ilu, ciężar dużą czcionką,
powtórzenia i RPE. Pod spodem dwa pola — ile poszło naprawdę. Puste pola są
w porządku; kto nie chce pisać, dotyka **`Zakończ serię`** i idzie dalej.

**Duża liczba to ta sama liczba, co w polu.** Plan 3 × 10 na 50 kg, druga seria
zrobiona na 45 — trzecia stoi na 45 i w polu, i dużą czcionką, z dopiskiem
*„w planie 50"*. Do 26.09 duża liczba zostawała na planie, a pole szło za
poprzednią serią: dwie różne liczby na jednym ekranie. Powtórzenia dużą
czcionką zostają z planu — to cel serii. Przy maksach duża liczba to dalej
obecne 1RM.

Po serii wchodzi **przerwa z odliczaniem** — pierścień, czas w środku,
`Pomiń przerwę` i `+30 s`. Gdy dojdzie do zera, telefon zawibruje (Android;
iPhone tego nie robi) i sam pokaże następną serię.

> **Nieaktualne od 24.12.2026:** licznik przerw jest domyślnie wyłączony. Klient włącza go przyciskiem pod serią albo w „Więcej” (punkt 197 roadmapy).

Ile trwa przerwa, **liczy silnik z `coeff`** — tej samej liczby, która w BAZIE
mówi, jak ciężkie jest ćwiczenie:

| ćwiczenie | przerwa |
|---|---|
| bój główny (coeff 1,0) | 3 min |
| pomocnicze złożone (0,75) | 2 min |
| semi-izolacja (0,5) | 1,5 min |
| izolacja (0,25) | 1 min |

Trzy rzeczy, które ten tryb robi inaczej, niż mogłoby się wydawać:

**Superserie idą naprzemiennie.** `B1` seria 1 → `B2` seria 1 → przerwa →
`B1` seria 2… Między `B1` a `B2` przerwy nie ma, bo na tym polega superseria.
Przerwa rundy trwa tyle, ile każe jej najcięższe ćwiczenie.

**Odliczanie przeżywa zablokowany telefon.** Liczy się ze znacznika końca,
a nie z odejmowania sekundy co tyknięcie — przeglądarka w tle zwalnia albo
zatrzymuje liczniki, więc odejmowanie pokazałoby po powrocie czas, który nie
minął. Tak samo przeżywa zamknięcie aplikacji: miejsce w treningu zostaje
w telefonie, wpisane serie — na serwerze, a przycisk zmienia się na **`▶ Wróć do przerwanego
treningu`**.

**Do trenera idą wszystkie serie, do 1RM — najcięższa.** Trener widzi w konsoli
całą listę pod ciężarem z planu, bo „90 · 85 · 80" mówi co innego niż samo „90":
przy planie na 80 kg klient przestrzelił i opadł z sił. Propozycja nowego 1RM
dalej liczy się z najcięższej serii — ostatnia byłaby zwykle najsłabsza, bo
zmęczona. Najcięższą wybiera serwer, nie telefon. Serie wpisane w prowadzeniu
widać też na liście dnia i odwrotnie — to te same dane.

**„Za łatwe” w pierwszych tygodniach** (od 02.10.2026) — w T1 i T2, w panelu
i na liście, najpierw okienko *„Plan dopiero się rozkręca"*: pierwsze tygodnie
są celowo lżejsze, wysiłek rośnie do ostatniego tygodnia; w tym tygodniu celujemy
w RPE X, czyli tyle powtórzeń w zapasie; „za łatwe” podniesie ciężar we
wszystkich kolejnych tygodniach, a najtrudniejszy może okazać się za ciężki;
*„Jeśli zapasu było wyraźnie więcej — śmiało, oznacz. To Twój plan."* Przyciski
`Oznacz „za łatwe”` i `Zostaw bez zmiany` — informacja, nie zakaz (trener). Raz
na ćwiczenie w tygodniu. „Za trudne” okienka nie ma.

**Ocena na liście poprawia też dalsze serie dnia** (od 02.10.2026). Trener:
„6 serii wyciskania, na 3 serii zaznaczy »za lekkie« — poprawia nie tylko
kolejne tygodnie, ale już kolejne serie w tym dniu". W panelu działało to od
26.09; teraz lista robi to samo: po ocenie przy wpisanych seriach propozycje
dalszych idą ±5 % od ostatniej wpisanej (*„Blade liczby to propozycja: 70 kg —
ciężej o 5% po Twojej ocenie"*). Wspólny zapis z panelem
(`prowadzenie.korekty`), więc oba widoki mówią to samo.

**Ocena zawsze coś zmienia — także mały ciężar i masa ciała** (od 02.10.2026).
Trener: „przy 5 kg nasze »za trudne« coś zmieni, czy za mały jest %? Niech
przeskakuje na 4 kg” i „miałem 10 powtórzeń, zaznaczyłem »za trudne«, a w kolejnej
serii znowu 10”. Gdy ±5 % ginie w zaokrągleniu do skoku: **do 10 kg** ciężar idzie
o 1 kg do pełnych kilogramów (5 → 4, 7,5 → 7), **wyżej** o skok ćwiczenia (12,5 → 10,
jak dotąd). Dotąd 5 kg przy skoku 2,5 spadało do 2,5 w serii, a w kolejnych
tygodniach nie zmieniało się wcale. Ta sama reguła w panelu, w propozycjach na
liście i w silniku (`krokWidoczny` / `widocznaZmiana`); opis mówi „o 1 kg” zamiast
„o 5%”, gdy tak wyszło. **Masa ciała:** ocena przy serii zmienia następną o ±1
powtórzenie (panel: duża liczba z dopiskiem „w planie 10” i zdanie *„O 1 powtórzenie
mniej po Twojej ocenie…”*; lista: propozycje), kolejne serie idą za tym, co klient
zrobił; w kolejnych tygodniach silnik i tak odejmuje/dodaje 1 powtórzenie na ocenę
(maks. ±3) — tak liczył arkusz.

**Inne powtórzenia niż w planie — następna seria wraca do planu** (od
04.10.2026). Trener: „3 serie po 8 na stronę, a ktoś zrobi 10 w pierwszej —
aplikacja powinna dopasować ciężar do 8 powtórzeń, żeby spełniało to założenia
planu”. Dotąd następna seria kopiowała poprzednią (12 kg × 10). Teraz w panelu
i w propozycjach na liście następna seria ma powtórzenia z planu i ciężar o tym
samym wysiłku z tabeli RPE silnika (przy RPE z planu), zaokrąglony do skoku:
12 kg × 10 przy RPE 8 → 12,5 kg × 8; 15 kg × 12 → 17,5 kg × 8. W panelu zdanie
*„Na 8 powtórzeń z planu: 12,5 kg — tyle samo wysiłku co Twoja seria 1 (12 kg ×
10)."*, na liście opis propozycji. Mniej powtórzeń niż w planie działa w drugą
stronę (lżej). Ocena „za trudne / za łatwe” liczy się od tego dopasowanego
ciężaru. Gdy różnica ginie w zaokrągleniu do skoku (15 kg × 10 → 16,1 → 15),
ciężar zostaje, a powtórzenia wracają do planu. Tabela przychodzi w widoku
(`tabelaRPE`), liczy `naPowtorzeniaPlanu`; masa ciała i maksy bez zmian.

**Ocena przy każdej serii, ale bez obowiązku.** Pod polami każdej serii — także
ostatniej — stoi pytanie *„Za ciężko albo za lekko?"* z dwoma przyciskami —
`Za trudne` i `Za łatwe` — i dopisek *„Jeśli jest OK — nic nie klikaj"* (przy
ostatniej: *„Jeśli było OK — nic nie klikaj. Ocena zmienia ciężar w kolejnych
tygodniach."*). W panelu nie ma `OK`: klient pomyślałby, że musi go dotykać, a
ćwiczenie bez oceny i tak zapisuje się przy końcu treningu jako OK. Do 27.09
przy ostatniej serii stało pełne `Za trudne / OK / Za łatwe` — trener: „w
panelach nie ma ono sensu". Na liście dnia `OK` zostaje: tam widać cały dzień
naraz i można nim odhaczyć ćwiczenie. Dotknięcie
dopasowuje **następną serię**: ciężar faktycznie zrobiony w tej serii ±5 %,
zaokrąglony do skoku ćwiczenia z BAZY (57,5 kg „za trudne" → 55 kg). Duża
liczba „Ciężar" pokazuje wtedy 55 z dopiskiem „w planie 57,5", nad polami stoi,
skąd ta liczba; kto wpisze swoją, ma swoją. Ta sama ocena
idzie do trenera i do następnych tygodni jak dotąd (jedna na ćwiczenie w tygodniu,
ostatnia oceniona seria wygrywa). Od 02.10.2026 ocena **należy do jednej
serii**: przy następnej przyciski są neutralne, a ponowne „za trudne” obniża
kolejną serię jeszcze raz (trener: „przeszło do następnej serii oznaczenie
»za trudne«, a powinno się zresetować na neutralne"). Drugie dotknięcie
zdejmuje ocenę tej serii. Przy ostatniej serii, gdy wcześniej była ocena, stoi
*„Ocena z serii 2 („za trudne”) zostaje dla kolejnych tygodni. Kliknij, tylko
jeśli ostatnia seria była inna."* Oceny serii trzyma pamięć prowadzenia
(`prowadzenie.ocenySerii`). Licznik nad treningiem pokazuje *„X z N ćwiczeń
zaczętych"* (wpisana seria albo ocena) — dawne „ocenionych" nie dochodziło do N,
skoro OK się nie klika. Ocena nie przerysowuje panelu, więc
wpisane liczby zostają w polach (do 26.09 dotknięcie oceny przy ostatniej serii
je czyściło).

Lista dnia nie znika — `Cały dzień na liście` przenosi do niej w każdej chwili
i pokazuje to samo, tylko naraz.

**Gdzie jestem i jak wrócić.** Nad panelem stoi mapa dnia — kafelek na każde
ćwiczenie (`TOP   ✓ A1   B1 2/3  B2   C1 C2 …`): zrobione na zielono z ptaszkiem,
zaczęte bez zieleni, z licznikiem serii (`2/3`), to, przy którym klient stoi —
w ramce. Zieleń znaczy wyłącznie „skończone": zielona ramka przy dwóch seriach
z trzech wyglądała na pierwszy rzut oka jak ćwiczenie zrobione. Kafelki
jednej litery stoją ciasno obok siebie, a między literami jest odstęp — superseria
widać od razu jako parę, i na wąskim ekranie nie rozdziela się jej na dwie linie.
Dotknięcie kafelka przenosi do ćwiczenia:

* **do zrobionego** — seria otwiera się z dopiskiem *„Ta seria jest już zrobiona
  — możesz ją poprawić"*, przycisk mówi **Zapisz poprawkę**, a po zapisie klient
  wraca tam, gdzie skończył. Bez przerwy: poprawka to zapis, nie kolejna seria.
  Obok jest *„↩ Wróć do: C1 Incline dumbbell curl · seria 3 z 3"*, gdy nic nie
  trzeba poprawiać;
* **do przodu** — maszyna zajęta, więc klient robi najpierw co innego.
  Przeskoczone ćwiczenie czeka i wraca na końcu, zamiast przepaść.

Na **liście dnia** bieżące ćwiczenie ma ramkę i napis **▶ Tu jesteś · seria 2 z 3**,
skończone — **✓ zrobione** (na zielono), zaczęte — *◐ zaczęte · 1 z 3 serii*
(na szaro). Każdy z tych
napisów wraca do panelu: „Tu jesteś" dokładnie tam, gdzie klient wyszedł (także
w trwającą przerwę), pozostałe — do tego ćwiczenia. Ćwiczenie jeszcze nietknięte
ma **▶ Zacznij to ćwiczenie** — prosto do jego pierwszej serii w panelu,
w dowolnej kolejności (także TOP SET). Przycisk nad listą mówi,
dokąd wraca: *▶ Wróć do treningu — C1. Incline dumbbell curl · seria 3 z 3*.

## Ciężar ustawiany ręcznie zostaje na kolejne tygodnie

Przy ćwiczeniach z progresją „ręczne ustawienie" (np. SLDL balance) ciężar, który
klient raz wpisze przy serii — albo trener w konsoli — przechodzi na kolejne
tygodnie: *„2 kg · jak w T1"*. Nowy wpis zastępuje go od swojego tygodnia.

## Następny trening jednym dotknięciem

Na górze listy tygodni stoi przycisk *„▶ Następny trening: tydzień 3 · Dzień I"*
— pierwszy niedomknięty dzień, otwierany od razu. Gdy klient wyszedł z treningu
w połowie, przycisk mówi *„▶ Wróć do treningu"*. Po całym cyklu znika.

## Film w aplikacji — karta ćwiczenia (test OPEX, od 09.10.2026)

Przy *Barbell bench press* **▶ film** nie wyprowadza już do YouTube, tylko
otwiera kartę nad treningiem: *Wyciskanie sztangi leżąc* / *Barbell Bench
Press*, odtwarzacz YouTube (film z biblioteki OPEX Fitness, `playsinline`,
tryb ochrony prywatności), podpis *„Film: OPEX Fitness / YouTube”*, mięśnie
główne i pomocnicze, sprzęt, kategoria. *„Wróć do treningu”*, ✕, Esc albo
systemowe „wstecz” zamykają kartę i zatrzymują film — wpisane ciężary
i powtórzenia zostają, ekran się nie przewija. Ten sam przycisk jest
w nagłówku panelu serii (także przy TOP SECIE) i przy seriach maksymalnych.
Pozostałe ćwiczenia — jak dotąd link. Szczegóły i lista do sprawdzenia
ręcznie: [`docs/07-filmy-cwiczen.md`](../docs/07-filmy-cwiczen.md).

**Kilka nagrań (od importu bibliotek, 09.10.2026).** Kartę z filmem ma teraz
każde ćwiczenie z bibliotek Theory of Motion i Catalyst oraz 76 ćwiczeń BAZY.
Gdy nagrań jest kilka, nad filmem stoi rząd przycisków *Pokaz* / *Poradnik ·
4:00* (przy kilku pokazach *Pokaz 1*, *Pokaz 2*…) — wybór podmienia film w tej
samej ramce, razem z podpisem źródła. Przy wielu nagraniach rząd przewija się
w bok, żeby *„Wróć do treningu”* zostało na ekranie. Opis bibliotek:
[`docs/08-biblioteki-cwiczen.md`](../docs/08-biblioteki-cwiczen.md).

## Rozgrzewka

Jeśli trener wpisał rozgrzewkę przy dniu, klient widzi na początku dnia kartę
*Rozgrzewka* — wiersz po wierszu, z filmem, jeśli jest. Rozwinięta, dopóki
w dniu nic nie jest zrobione; w prowadzeniu stoi nad pierwszą serią.

## Po cyklu: deload i maksy

Trener włącza w konsoli (**Po cyklu: + deload, + maksy**) jeden albo oba
tygodnie po sześciu tygodniach pracy. Klient widzi je na liście jako
*Tydzień 7 z 8 · deload* i *Tydzień 8 z 8 · maksy*, każdy z jednym zdaniem,
o co chodzi.

* **Deload** — te same dni i ćwiczenia co w T6, RPE o 1 niżej, bez TOP SETU.
  Zwykły trening, tylko lżejszy.
* **Dzień maksów** — jeden dzień, wszystkie boje naraz. Przy każdym *1RM teraz*
  (obecne 1RM jako punkt odniesienia), zdanie „rozgrzej się stopniowo, potem
  jedno powtórzenie na maksa" i otwarte pole na wynik. Bez ocen — próby na
  RPE 10 nie ma jak ocenić; licznik pod tytułem liczy wpisane wyniki.
  Wynik trafia do kolejnego cyklu jako seria maksymalna.

## Pętla się domyka

To jest sedno fazy 2. Ocena klienta wraca do silnika i zmienia ciężar
w kolejnym tygodniu — bez wysyłania czegokolwiek, bez odsyłania arkusza.

Sprawdzone na żywo:

| ćwiczenie | ocena w T1 | ciężar T1 | mnożnik | ciężar T2 |
|---|---|---|---|---|
| Barbell bench press | za łatwe | 85 kg | 1,05 | **87,5 kg** |
| Barbell row | za trudne | 62,5 kg | 0,95 | **57,5 kg** |
| Rope pushdown | *(bez oceny)* | 29 kg | 1,00 | 27 kg |

Trzeci wiersz też się zmienił, choć mnożnik został 1 — bo automat akcesoriów
podnosi powtórzenia z 10 na 11, a wyższe powtórzenia to niższy %1RM. Tak działa
arkusz i tak ma być.

Dodatkowo każde dotknięcie ląduje w **historii wykonań** — czego arkusz nie ma
w ogóle. To materiał na automatyczną aktualizację 1RM i porównanie cykli w fazie 3.

## Działa bez zasięgu

Na siłowni zasięg bywa żaden, więc nic nie może się zgubić:

- **Szkielet aplikacji** siedzi w cache przeglądarki (service worker), więc otwiera
  się offline.
- **Plan** leży w pamięci przeglądarki po pierwszym otwarciu z zasięgiem.
- **Oceny** zapisują się lokalnie od razu i czekają w kolejce; wysyłają się same,
  gdy wróci połączenie. U góry widnieje wtedy pasek „Offline".

Warunek jest jeden: klient musi otworzyć link **raz z zasięgiem**, żeby plan
zdążył się pobrać.

> **To przez długi czas nie działało — i wyglądało, jakby działało.** Service
> worker leży w `/klient/`, więc rejestrował się z domyślnym zakresem
> `/klient/`. Klient otwiera `/k/<token>`, czyli adres **spoza** tego zakresu:
> worker instalował się poprawnie i nigdy nie przejmował strony, którą klient
> faktycznie otwiera. Bez zasięgu przeglądarka pokazywała własny błąd, a plan
> zapisany lokalnie nie miał kto odczytać. Widać to było dopiero w narzędziach
> przeglądarki: `navigator.serviceWorker.controller === null`.
>
> Naprawa wymaga zgody trzech miejsc: rejestracji z `scope: "/"`, nagłówka
> `Service-Worker-Allowed: /` od serwera i filtra w samym workerze, żeby przy
> szerszym zakresie nie zaczął obsługiwać konsoli trenera. Pilnuje tego pięć
> testów w `konsola/testy/offline-klienta.test.ts`.
>
> Sprawdzone po naprawie: pierwsze wejście z zasięgiem, potem tryb samolotowy —
> aplikacja otwiera się, pokazuje plan i historię przez cykle.


**Słaby zasięg nie gubi serii.** Zapisy idą po kolei, a widok z serwera telefon
przyjmuje dopiero wtedy, gdy kolejka jest pusta. Wcześniej przyjmował odpowiedź
na każdy zapis — a ta niesie stan sprzed zapisów czekających za nim. Gdy zasięg
gasł w połowie kolejki, telefon zostawał z widokiem bez serii wpisanej przed
chwilą, a kolejna seria tego ćwiczenia zapisywała się na starej liście
i poprzednia przepadała.
## Postęp przez wszystkie cykle — sprawdzony na dwóch

Blok „Przez wszystkie cykle" pojawia się dopiero od drugiego cyklu, więc
jednocyklowe przejście nigdy go nie dotykało — a to jedyne miejsce, w którym
klient widzi, że przez pół roku cokolwiek się zmieniło.

Sprawdzone na prawdziwym przebiegu: klient trenuje cykl pierwszy z serią
maksymalną 120 kg × 3, potem dostaje cykl drugi i wpisuje 140 kg × 3.
Trajektoria pokazuje **1RM 127 → 148,1 kg, czyli +16,6%** — i tyle właśnie
widzi na telefonie. Przejście klikane potwierdza też, że po wysłaniu drugiego
cyklu **telefon sam na niego przechodzi**, bez nowego linku.

## Na ekranie głównym wygląda jak aplikacja

Klient może dodać link do ekranu głównego telefonu — otwiera się wtedy bez
paska adresu, na pełnym ekranie, z własną ikoną. Od zwykłej zakładki różni ją
właśnie ikona, a tu była pułapka: **iOS nie czyta ikon z manifestu**. Bierze
wyłącznie `apple-touch-icon` i wyłącznie PNG. Bez tego iPhone stawiał na
ekranie głównym **zrzut strony** — rozmazany prostokąt z fragmentem treningu.

Ikona (sztanga na ciemnym tle, w kolorze akcentu konsoli) leży w trzech
rozmiarach, razem z wersją maskowalną dla Androida, który przycina ikony do
własnego kształtu. Wszystkie trafiają do pamięci telefonu razem z aplikacją,
więc działają bez zasięgu.

Rysuje je [`konsola/narzedzia/ikony.py`](../konsola/narzedzia/ikony.py) — bez
żadnych bibliotek, sam PNG składany z `zlib`. Ikona zapisana bez źródła to
plik, którego za pół roku nikt nie umie zmienić.

### Klient musi jeszcze wiedzieć, że może ją dodać

Ikona i pełny ekran nic nie dają, jeśli klient do końca cyklu otwiera link
z SMS-a. **Nikt sam nie odkrywa, że stronę da się dodać do ekranu głównego** —
na iPhonie to schowane pod ikoną udostępniania, na Androidzie w menu.

Aplikacja mówi o tym sama — od 17.10.2026 tak (trener: „nie ma informacji
o możliwości dodania skrótu, tak jak było wcześniej — dodaj z powrotem
z możliwością chowania go”):

1. **od pierwszego wejścia w link**, jako rozwinięty baner „Dodaj do ekranu
   głównego” (wcześniej dopiero po pierwszym treningu i tylko raz —
   po resecie planu albo „nie teraz” nie było jej wcale);
2. **„Schowaj” albo dotknięcie nagłówka** zwija ją do jednej linijki i tak
   zostaje; dotknięcie linijki rozwija ją z powrotem;
3. **nigdy**, gdy aplikacja jest już dodana (otwarta z ikony);
4. **„✕”** w nagłówku usuwa ją na dobre (17.10.2026).

Instrukcja zależy od urządzenia: iPhone — ikona udostępniania na dole,
iPad — u góry, potem „Do ekranu początkowego”; Android — przycisk albo menu (⋮).

Android pozwala zrobić to jednym przyciskiem i tak też jest zrobione. iOS nie
daje na to żadnego mechanizmu, więc tam zostaje napisanie wprost, w co dotknąć —
bez tego podpowiedź byłaby bezużyteczna.

## Aktualizacje docierają same

Aplikacja klienta zapisuje się w telefonie, żeby otwierała się bez zasięgu —
i to jest cały sens tego rozwiązania. Ma jednak drugą stronę: plik raz
zapisany zostaje tam na długo. Przez pierwsze wersje worker odpowiadał
wyłącznie z zapisanej kopii, więc **poprawka docierała do klienta tylko wtedy,
gdy ktoś pamiętał podbić numer wersji w kodzie workera**. Zabezpieczenie
oparte na pamięci: jedno przeoczenie i wszyscy klienci zostają ze starym
kodem, bez żadnego objawu po stronie trenera.

Teraz jest inaczej: aplikacja otwiera się **z kopii** (czyli natychmiast,
także w piwnicy bez zasięgu), a świeża wersja pobiera się **w tle** i wchodzi
w życie przy następnym otwarciu. Kolejność jest celowa — „najpierw sieć"
dawałoby świeższy kod kosztem tego, po co ten mechanizm w ogóle istnieje.

Sprawdzone klikaniem, nie na słowo: `npm run przeglad-klienta` podmienia plik
aplikacji na dysku i potwierdza, że zmiana dociera przy drugim otwarciu.
Ta sama kontrola puszczona na starym kodzie pokazuje, że zmiana **nie
docierała nigdy**, choćby klient otwierał aplikację bez końca.

## O bezpieczeństwie — wprost

Link jest kluczem. Kto go ma, ten widzi plan; nie ma hasła ani logowania.

Przy kilkunastu klientach uważam to za proporcjonalne: plan treningowy to nie
dane medyczne, a konta z hasłami to osobny kawałek pracy i osobny kłopot dla
klienta. Token ma 192 bity losowości, więc zgadnąć się go nie da.

Co z tego wynika w praktyce:

- Link nie powinien trafiać na grupowe czaty ani nigdzie publicznie.
- Gdyby wyciekł — **Unieważnij link** w konsoli. Stary przestaje działać
  natychmiast, generujesz nowy.
- Każdy plan ma własny token. Unieważnienie jednego nie rusza pozostałych.

> **Nieaktualne:** link należy do klienta, nie do planu (faza 5). Unieważnienie odcina klienta od wszystkich jego planów, aż dostanie nowy link.

Gdy klientów będzie kilkuset albo dojdą dane wrażliwe (kontuzje, historia
zdrowotna), trzeba to zamienić na prawdziwe konta. Wtedy też przyda się baza
danych z `docs/03-architektura.md`.

> **Nieaktualne:** baza danych już jest (SQLite). Od 29.11.2026 aplikacja przechowuje też notatki i nagrania klientów, więc pytanie o prawdziwe konta wraca: [`docs/05-do-zrobienia.md`](../docs/05-do-zrobienia.md).

## Czego jeszcze nie ma

- Powiadomień o zaplanowanym treningu.
- Dźwięku na koniec przerwy — tylko wibracja. Przeglądarka odtworzy dźwięk
  wyłącznie tuż po dotknięciu ekranu, a klient trzyma wtedy sztangę.
- Kalendarza z datami treningów i przesuwaniem ich na inny dzień
  (punkt 2 z [`docs/05-base44-co-przeniesc.md`](../docs/05-base44-co-przeniesc.md)).

## Plan zatwierdzony przez trenera (od 10.10.2026)

Telefon pokazuje plan w wersji, którą trener zatwierdził. Gdy trener poprawia
plan w konsoli, klient trenuje dalej na poprzedniej wersji — nic mu nie znika
w połowie treningu — a zmiany zobaczy po zatwierdzeniu. Jego oceny i ciężary
z tego czasu zostają w obu wersjach. Szczegóły: `konsola/wersja-robocza.ts`.

## Dwubój: procent 1RM i „sprawdź swój maks” (od 16.10.2026)

Przy rwaniu i zarzucie zamiast „RPE 8” stoi „70 % 1RM” — ciężar idzie wprost
z procentu. Bez 1RM w kolumnie ciężaru jest „sprawdź maks”, a nad polami blok
„Najpierw sprawdź swój maks” (trener: „najpierw test 1RM” było mało
naturalne): klient dochodzi do najcięższego powtórzenia zrobionego czysto
i szybko, wpisuje ciężar i „Zapisz maks” — idzie to jako seria maksymalna × 1, a plan
przelicza się od razu (bez zasięgu — gdy wróci). Do tego czasu bez oceny
i bez rampy; po teście w tym treningu rampy też nie ma (klient jest
rozgrzany). Przy ocenie zdanie: „Oceniaj technikę i szybkość sztangi, nie
zmęczenie”. Na ekranie serii maksymalnych przy dwuboju instrukcja
pojedynczego zamiast serii do odmowy, pole powtórzeń z jedynką.

## „Jak trenować” na ekranie dnia (od 16.10.2026)

Nad przyciskiem prowadzenia zwijany baner: trenować można z samej listy
(odhaczyć „OK”, ciężaru nie trzeba wpisywać), prowadzenie seria po serii jest
nieobowiązkowe. Ciężar na kolejne tygodnie zmienia wpisany inny ciężar albo
ocena „Za trudne / Za łatwe”. Wyjątek — „dobierz”: z pierwszej wpisanej serii
liczy się reszta planu. Zwinięty raz zostaje zwinięty. Szczegóły: roadmapa,
punkty 63 i 74.

## Inny ciężar niż w planie liczy resztę planu (od 17.10.2026)

Klient miał zrobić 40 kg × 8, a zrobił 45 kg × 9 — wpisuje to, a od tego
tygodnia do końca planu ciężary liczą się od tej serii (1RM w górę o ok.
17 %). Przerobione tygodnie zostają, jakie były. Mniej niż w planie — reszta
planu lżejsza. Nie chce wpisywać — wystarczy ocena. Nie liczy się: ciężar jak
w planie z inną liczbą powtórzeń (od tego jest ocena), różnica ponad 30 %
(trafia do Ciebie jako propozycja 1RM), ciężar wpisany przez Ciebie na
sztywno, rwanie i zarzut. W konsoli przy serii maksymalnej widać, z której
serii i od którego tygodnia; nadpisanie pól to cofa. Szczegóły: roadmapa,
punkt 74.

> **Nieaktualne od 18.12.2026:** rwanie i zarzut też przeliczają się po wpisaniu innego ciężaru w środku cyklu (punkt 187 roadmapy).

## Tydzień nad dniem, guma w kolumnie ciężaru (od 17.10.2026)

Nagłówek treningu: małą linijką „TYDZIEŃ 3 Z 6”, pod nią „Dzień I”. Lista
tygodni: „**Tydzień 3** z 6”, licznik „1 z 3 treningów”. Ćwiczenia z gumą
bez kilogramów mają w kolumnie ciężaru „guma” (pod spodem „na czas”,
„asysta”…) zamiast nazwy progresji.

## Dobieranie ciężaru bez oceny „za lekko / za ciężko” (od 10.10.2026)

Gdy na panelu stoi **„dobierz”** — klient jeszcze nie robił tego ćwiczenia
i ciężaru z planu nie ma — oceny „Za ciężko albo za lekko?” nie ma (od
13.10.2026 także bez zdania w jej miejscu). Co zrobić, gdy wyszło za lekko,
mówi instrukcja doboru nad polami: „dołóż w następnej serii i wpisz ją”.
Ocena wraca, gdy ciężar jest już policzony z pierwszej serii. Tak samo przy
TOP SECIE bez 1RM.
