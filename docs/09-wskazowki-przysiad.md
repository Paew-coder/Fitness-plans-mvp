# Wskazówki do przysiadu — wersja testowa

26.12.2026. Panel „Wskazówki do przysiadu” na stronie analizy ruchu (`/ruch/`), tylko przy ćwiczeniu „Przysiad”.
Liczenie: `konsola/public/ruch/wskazowki.js` (progi w stałej `PROGI`), ekran: `wskazowki-ekran.js`,
testy: `konsola/testy/wskazowki-przysiadu.test.ts`.

**Zasady panelu**

- Same reguły na punktach z filmu — bez AI. Nie mówi nic o ciężarach, seriach, RPE ani o ryzyku urazu.
- Widzi go tylko trener. Wskazówki nie trafiają do pliku JSON ani CSV i nie zapisują się u klienta.
- „💡 Wskazówki” pod filmem pokazują je na obrazie w chwili błędu (`wskazowki-na-filmie.js`). Po otwarciu strony wyłączone;
  włączone trafiają też do zrzutu i nagranego filmu — wtedy zobaczy je klient, jeśli trener mu ten film wyśle.
- „Pokazuj” chowa treść i pamięta to na danym urządzeniu — na warunek „bez wskazówki” w badaniu.
- Najwyżej trzy wskazówki, pierwsza to najważniejsza. Każda ma pomiar w każdym powtórzeniu i przejście do klatki.
- Pod wskazówkami lista: co sprawdzono, a czego na tym filmie nie widać i dlaczego.

## Co sprawdza

Cztery błędy, które trener wskazał jako najczęstsze, i środek ciężkości, na który wpływają.

| Co | Skąd widać | Kiedy pojawia się wskazówka |
|---|---|---|
| Cofanie kolan | z boku | od najniższego punktu do ⅓ drogi bioder w górę kolano cofa się o co najmniej **12% długości stopy** (ok. 3 cm) **i** jest o **8%** bardziej z tyłu niż w zejściu na tej samej wysokości bioder (wystarczy 4%, gdy w tym samym powtórzeniu pochyla się tułów) |
| Pochylenie tułowia przy wstawaniu | z boku | do ⅔ drogi w górę tułów pochyla się o co najmniej **6° bardziej niż w dole** **i** o **4°** bardziej niż w zejściu na tej samej wysokości bioder („lekko”) **albo** o co najmniej **10°** także wtedy, gdy zejście wyglądało tak samo, o ile tułów jest pochylony o co najmniej **40°** („wyraźnie”) |
| Odrywanie pięt | z boku | punkt pięty względem palców wyżej niż w staniu o co najmniej **30% długości stopy** **albo** o **25%**, gdy unosi się też kostka (o **12%**) |
| Koślawienie kolan | z przodu | przy wstawaniu, w dolnej połowie drogi, rozstaw kolan jest o co najmniej **0,10** rozstawu stóp mniejszy niż w zejściu na tej samej wysokości **i** wynosi poniżej **0,8** rozstawu stóp albo jedno kolano jest o **0,15** do środka od swojej kostki; rozstaw poniżej **0,65** — zawsze |
| Środek ciężkości nad stopą | z boku, po wybraniu płci | co najmniej **10% stopy** poza pasmem śródstopia (zwykle 40–60%) **i** co najmniej 5% dalej niż na początku powtórzenia |

Dlaczego tak, a nie prościej:

- **Kolana muszą wrócić, a przy dużym ciężarze cofają się szybko także u dobrych zawodników** (van den Tillaar 2020). Dlatego
  samo „12% stopy” nie wystarcza: rozstrzyga porównanie z zejściem — na tej samej wysokości bioder kolano powinno być
  mniej więcej tam, gdzie było.
- **Samo duże pochylenie to nie błąd** — zależy od długości uda i tułowia oraz ruchomości stawu skokowego.
  Liczy się tylko to, czy rośnie przy wstawaniu.
- **Pochylenie o 10° i więcej, do co najmniej 40° od pionu, to wskazówka niezależnie od zejścia**, bo błąd to pochylenie większe niż w dole.
  Warunek 40° chroni przysiad prawie pionowy: na prawdziwym filmie (osoba trzymająca się ławki) tułów szedł z 7° w dole do ok. 21° w połowie drogi, w obie strony tak samo. Gdy ktoś tak
  samo schodzi i wstaje, panel dopisuje, że to raczej nawyk ruchu niż utrata pozycji przy wstawaniu.
- **Porównanie tułowia z zejściem** przy 6–10° jest potrzebne, bo przy środku ciężkości stale nad stopą tułów i tak pochyla się
  o ok. 4°, gdy udo mija poziom (policzone na sylwetce) — w dół i w górę tak samo.
- **Kolana i tułów razem to jeden błąd.** Gdy choć w jednym powtórzeniu widać oba, pokazuje się jedna wspólna wskazówka.
- **Środek ciężkości to skutek.** Gdy w tym samym powtórzeniu jest już inna wskazówka, panel tylko dopisuje do niej,
  o ile środek się przesunął. Często prawie wcale: kolana idą w tył, a tułów to wyrównuje, pochylając się do przodu.
  Brak przesunięcia nie znaczy więc, że błędu nie ma.
- **Pasmo 40–60% stopy to nie norma z badań**, tylko ustawienie z panelu „Środek ciężkości”: w swobodnym przysiadzie bez ciężaru
  nacisk wypadał średnio na 36% stopy (Ishida 2025). Stąd zapas 10% poza pasmem.
- **Środek poza stopą na dłużej niż pół sekundy** nie daje wskazówki, tylko „nie sprawdzone”: tak się nie da ustać, więc ktoś
  usiadł (krzesło, skrzynia) albo punkty są błędne.
- Gdy na filmie jest sztanga, liczy się środek ciała z ciężarem. Bez wpisanych kilogramów panel o środku milczy.

**Ochrona przed fałszywym alarmem:** punkt o widoczności poniżej 50% nie bierze udziału; pojedyncze skoki punktu są
usuwane; przekroczenie musi trwać co najmniej 0,1 s (pięty i środek ciężkości 0,2 s); zmiana musi być większa niż
trzykrotne drżenie punktów w tym powtórzeniu; film pod skosem, poniżej 12 klatek na sekundę, bez pełnego powtórzenia
albo bez widocznych stóp — panel mówi, czego brakuje, i nie zgaduje.

## Treść wskazówek

| Błąd | Wskazówka |
|---|---|
| Kolana i tułów razem | „Zaczynając wstawać, nie cofaj kolan — odepchnij podłogę całą stopą i unoś klatkę razem z biodrami.” |
| Same kolana | „Zaczynając wstawać, nie cofaj kolan — zostaw je nad stopami i odepchnij podłogę całą stopą.” |
| Sam tułów | „Wstając, unoś klatkę i biodra w tym samym tempie — nie pochylaj się bardziej niż w dole.” |
| Pięty | „Trzymaj całą stopę na podłodze — pięta zostaje dociśnięta przez cały ruch.” |
| Koślawienie | „Prowadź kolana nad palcami stóp — wstając, rozpychaj podłogę na boki.” |
| Środek w stronę palców | „Trzymaj ciężar nad środkiem stopy — nie daj się przeciągnąć na palce.” |
| Środek w stronę pięt | „Trzymaj ciężar nad środkiem stopy — dociskaj podłogę także przodem stopy.” |

Wskazówki kierują uwagę głównie na zewnątrz („odepchnij podłogę”), bo tak zwykle lepiej układa się ruch (Hawkins 2025).

## Skąd to wiadomo

**Z badań (kierunek, nie gotowy próg):**

- Larsen, Kristiansen, van den Tillaar 2021 — przy ciężarze na 3 powtórzenia pochylenie rosło średnio z 48,6° w dole
  do 51,9° na początku wstawania i 56,4° w najwolniejszym miejscu. Pewien wzrost przy dużym ciężarze jest więc typowy.
  https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2021.691459/full
- van den Tillaar i in. 2020 (10 trójboistów, ciężar na 5 powtórzeń) — kąt w stawie
  skokowym 70° w dole, 74° po ok. 12% i 82° po ok. 40% drogi sztangi w górę. W przeliczeniu kolano cofa się wtedy o ok. 10%
  i 30% długości stopy (przeliczenie nasze). Między sztangą wysoko i nisko na plecach istotnych różnic nie było. https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2020.604177/full
- Fry, Smith, Schilling 2003 (czytane streszczenie; 7 osób) — zablokowanie kolan przed wyjściem do przodu: większe
  pochylenie, dużo większy moment w biodrach, mniejszy w kolanach. Badano ułożenie kolan, nie samo cofanie przy
  wstawaniu. PMID 14636100
- Graber i in. 2023 (czytane streszczenie; 100 osób) — im bardziej pochylony tułów i im mniej pochylona goleń, tym więcej
  pracy bioder w stosunku do kolan. PMC10518215
- Ishida i in. 2022 (16 osób) — w dwóch porównywanych warunkach nacisk wypadał średnio na 44% i 54% długości stopy,
  czyli w paśmie 40–60%. https://www.jssm.org/jssm-21-341.xml-Fulltext
- Chen i in. 2026 (11 osób, ciężar na 5 powtórzeń) — przy zgięciu kostki ograniczonym do 10° tułów pochylał się o 6,5° bardziej.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC13817187/
- Foley i in. 2017 — rozstaw kolan do kostek w zejściu ze sztangą na 3 powtórzenia: średnio 0,71 u trenujących i 0,81
  u nietrenujących (znaczniki na dole uda). Samo „poniżej 0,8” łapałoby więc wiele osób z normalną techniką.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC5534145/
- Ishida i in. 2025 (16 mężczyzn) — nacisk w swobodnym przysiadzie średnio na 36% stopy od pięty.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC11881122/
- Hawkins i in. 2025 (przegląd 36 badań) — skupienie na efekcie ruchu zwykle daje lepszą organizację ruchu niż skupienie
  na części ciała. https://eprints.leedsbeckett.ac.uk/id/eprint/11932
- Schurr i in. 2017 (czytane streszczenie, przysiad na jednej nodze) — zwykła kamera z boku dobrze zgadza się
  z pomiarem 3D, a kolano z przodu słabo (r = 0,31). Koślawienie to więc najmniej pewny pomiar z czterech. PMC5380858

**Zasady trenerskie opisane w literaturze:** Myer i in. 2014 (ocena przysiadu ze sztangą) — barki i biodra wstają w tym
samym tempie, cała stopa na podłodze, kolana nad palcami. https://pmc.ncbi.nlm.nih.gov/articles/PMC4262933

**Nasze liczby: wszystkie progi z tabeli.** Dla żadnego z czterech błędów nie znaleźliśmy w badaniach gotowego progu dla
przysiadu ze sztangą, ani badania, które sprawdza samo polecenie „nie cofaj kolan”. 6° i 10° dla tułowia są ustawione wokół
średnich z pracy Larsena (3,3–7,8°).

## Na czym progi były sprawdzane

Prawdziwych nagrań z boku mamy mało: **cztery filmy przysiadu do krzesła bez ciężaru, prawdopodobnie jednej osoby, bez
żadnego z czterech błędów.** Pokazują więc, czy panel nie alarmuje bez powodu — nie pokazują, czy łapie błąd u prawdziwej
osoby. To sprawdza na razie tylko sztuczna sylwetka. Nie mamy przysiadu ze sztangą dokładnie z boku.

| Film (spoza repozytorium, wolna licencja) | Co powiedział panel |
|---|---|
| cztery przysiady z boku, 13 powtórzeń | bez wskazówek: kolana najwyżej 3% stopy, tułów poniżej 4° |
| trzy przysiady z przodu, 18 powtórzeń (zmierzone 16) | koślawienie: bez wskazówek (najwęziej 0,93–1,14 rozstawu stóp) |
| przysiady pod skosem i z tyłu, pięć filmów | „film nagrany pod skosem”, bez wskazówek |
| wykroki z boku (próba punktu pięty: tylna pięta naprawdę jest w górze) | pięta wyżej o 86–95% — wykryta |

**Co te filmy zmieniły:**

- **Pięty: próg z 12% na 30% (25% razem z kostką).** Na filmach z boku stopa leży płasko, a punkt pięty z modelu i tak „podjeżdża” o 9–21%
  długości stopy, gdy goleń się pochyla. Przy 12% panel upominałby prawie każdego. Skutek: oderwania
  mniejszego niż ok. 4–5 cm ten pomiar nie pokaże — panel pisze to wprost, zamiast „pięty w porządku”.
- **Środek ciężkości: margines z 5% na 10%** — z tego samego powodu.
- Progów kolan i tułowia te filmy nie zmieniły.

Próba na siłę: filmy ze skosu policzone tak, jakby były z boku, dały fałszywe wskazówki o piętach i o środku ciężkości.
Dlatego przy skosie panel milczy.

## Ograniczenia

- Kamera musi stać **dokładnie** z boku albo z przodu, na wysokości bioder, z całymi stopami w kadrze. Przy skosie
  te same liczby kłamią — sprawdzone: patrz wyżej.
- Koślawienie liczy się ze zdjęcia płaskiego: palce mocno na zewnątrz i bardzo szeroki rozstaw stóp zmieniają wynik.
  Jedno kolano panel wykrywa tylko wtedy, gdy przy wstawaniu schodzi bardziej do środka niż w zejściu. Gdy kolana są wąsko
  tak samo w obie strony (0,65–0,8), panel nie daje wskazówki, tylko prosi, żeby obejrzeć film.
- But ciężarowy nie przeszkadza (liczy się zmiana względem stania). Talerz zasłaniający bark, biodro albo rękę — tak.
- Przysiad bez zejścia na filmie (film zaczyna się w dole) nie jest oceniany.
- Panel nie ocenia głębokości, tempa ani zaokrąglania pleców: głębokość zależy od celu i jest już w tabeli powtórzeń,
  a pleców z punktów barku i biodra nie widać.

## Pytania do trenera

1. **Cofanie kolan:** czy 12% długości stopy (ok. 3 cm) w pierwszej ⅓ wstawania to dobra granica? Od ilu reagujesz?
2. **Tułów:** czy 6° więcej niż w dole to już błąd? Przy ciężarze bliskim maksymalnego badania pokazują średnio podobny
   wzrost — czy wtedy próg ma być wyższy?
3. **Tułów w obie strony:** od 10° (i pochylenia co najmniej 40°) wskazówka pojawia się także wtedy, gdy ktoś tak samo schodzi i wstaje. Przy 6–10° panel wtedy
   milczy. Dobrze?
4. **Sztanga nisko na plecach:** czy cofanie kolan oceniasz wtedy łagodniej? Panel nie wie, gdzie leży sztanga.
5. **Pięty:** panel widzi dopiero wyraźne oderwanie (ok. 4–5 cm). Czy to wystarczy, czy mniejsze oznaczać samemu na filmie?
6. **Koślawienie:** czy 0,8 rozstawu stóp to dobra granica? Czy małe zejście kolan do środka na starcie wstawania pomijać?
7. **Jedno powtórzenie z pięciu:** pokazywać wskazówkę (tak jest teraz, z dopiskiem „tylko w powtórzeniu…”), czy od dwóch?
8. **Kolejność:** cztery błędy mają teraz równą wagę i wygrywa ten, który widać w większej liczbie powtórzeń.
   Czy któryś ma być zawsze pierwszy?
9. **Słowa:** które zdania mówisz klientom inaczej? W części literatury trenerskiej (Myer 2014) zaleca się ciężar bardziej na pięcie
   i biodra jako główny napęd — to inny nacisk niż „nie cofaj kolan”. Które podejście ma obowiązywać tutaj?
10. **Filmy:** najbardziej potrzebne są 2–3 nagrania dokładnie z boku i z przodu, przy których wiesz, że błąd jest,
    i kilka, przy których wiesz, że go nie ma — na nich ustawimy progi.
