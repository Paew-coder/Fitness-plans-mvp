# Wskazówki do przysiadu — wersja testowa

26.12.2026. Panel „Wskazówki do przysiadu” na stronie analizy ruchu (`/ruch/`), tylko przy ćwiczeniu „Przysiad”.
Liczenie: `konsola/public/ruch/wskazowki.js` (progi w stałej `PROGI`), ekran: `wskazowki-ekran.js`,
testy: `konsola/testy/wskazowki-przysiadu.test.ts`.

**Zasady panelu**

- Same reguły na punktach z filmu — bez AI. Nie mówi nic o ciężarach, seriach, RPE ani o ryzyku urazu.
- Widzi go tylko trener. Wskazówki nie trafiają do pliku JSON ani CSV i nie zapisują się u klienta.
- „Pokazuj” chowa treść i pamięta to na danym urządzeniu — na warunek „bez wskazówki” w badaniu.
- Najwyżej trzy wskazówki, pierwsza to najważniejsza. Każda ma pomiar w każdym powtórzeniu i przejście do klatki.
- Pod wskazówkami lista: co sprawdzono, a czego na tym filmie nie widać i dlaczego.

## Co sprawdza

Cztery błędy, które trener wskazał jako najczęstsze, i środek ciężkości, na który wpływają.

| Co | Skąd widać | Kiedy pojawia się wskazówka |
|---|---|---|
| Cofanie kolan | z boku | od najniższego punktu do ⅓ drogi bioder w górę kolano cofa się o co najmniej **12% długości stopy** (ok. 3 cm) **i** jest o **8%** bardziej z tyłu niż w zejściu na tej samej wysokości bioder (wystarczy 4%, gdy w tym samym powtórzeniu pochyla się tułów) **albo** ma już za sobą **40%** całego swojego powrotu |
| Pochylenie tułowia przy wstawaniu | z boku | do ⅔ drogi w górę tułów pochyla się o co najmniej **6° bardziej niż w dole** **i** o **4°** bardziej niż w zejściu na tej samej wysokości bioder |
| Odrywanie pięt | z boku | pięta względem palców wyżej niż w staniu o co najmniej **12% długości stopy** (ok. 3 cm) |
| Koślawienie kolan | z przodu | w dolnej połowie ruchu rozstaw kolan spada poniżej **0,8** rozstawu stawów skokowych |
| Środek ciężkości nad stopą | z boku, po wybraniu płci | co najmniej **5% stopy** poza pasmem śródstopia (zwykle 40–60%) **i** co najmniej 5% dalej niż na początku powtórzenia |

Dlaczego tak, a nie prościej:

- **Kolana muszą kiedyś wrócić.** Błędem jest dopiero duże cofnięcie na samym początku. Dlatego liczy się tylko
  pierwsza ⅓ drogi i porównanie z zejściem: na tej samej wysokości bioder kolano powinno być mniej więcej tam, gdzie było.
- **Samo duże pochylenie to nie błąd** — zależy od długości uda i tułowia oraz ruchomości stawu skokowego.
  Liczy się tylko to, czy rośnie przy wstawaniu.
- **Porównanie tułowia z zejściem** jest potrzebne, bo przy środku ciężkości stale nad stopą tułów i tak pochyla się
  o ok. 4°, gdy udo mija poziom (policzone na sylwetce) — w dół i w górę tak samo.
- **Kolana i tułów razem to jeden błąd.** Gdy choć w jednym powtórzeniu widać oba, pokazuje się jedna wspólna wskazówka.
- **Środek ciężkości to skutek.** Gdy w tym samym powtórzeniu jest już inna wskazówka, panel tylko dopisuje do niej,
  o ile środek się przesunął. Często prawie wcale: kolana idą w tył, a tułów to wyrównuje, pochylając się do przodu.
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
- Fry, Smith, Schilling 2003 (czytane streszczenie; 7 osób) — zablokowanie kolan przed wyjściem do przodu: większe
  pochylenie, dużo większy moment w biodrach, mniejszy w kolanach. Badano ułożenie kolan, nie samo cofanie przy
  wstawaniu. PMID 14636100
- Graber i in. 2023 (czytane streszczenie; 100 osób) — im bardziej pochylony tułów i im mniej pochylona goleń, tym więcej
  pracy bioder w stosunku do kolan. PMC10518215
- Ishida i in. 2022 (16 osób) — w dwóch porównywanych warunkach nacisk wypadał średnio na 44% i 54% długości stopy,
  czyli w paśmie 40–60%. https://www.jssm.org/jssm-21-341.xml-Fulltext
- Omówienie pracy Fuglsang i in. 2017 (czytane tylko omówienie) — ruchomość stawu skokowego tłumaczyła 45% różnic
  w pochyleniu tułowia, proporcje ciała kolejne 15%. https://www.strongerbyscience.com/research-spotlight-ankle-mobility/
- Hawkins i in. 2025 (przegląd 36 badań) — skupienie na efekcie ruchu zwykle daje lepszą organizację ruchu niż skupienie
  na części ciała. https://eprints.leedsbeckett.ac.uk/id/eprint/11932
- Schurr i in. 2017 (czytane streszczenie, przysiad na jednej nodze) — zwykła kamera z boku dobrze zgadza się
  z pomiarem 3D, a kolano z przodu słabo (r = 0,31). Koślawienie to więc najmniej pewny pomiar z czterech. PMC5380858

**Zasady trenerskie opisane w literaturze:** Myer i in. 2014 (ocena przysiadu ze sztangą) — barki i biodra wstają w tym
samym tempie, cała stopa na podłodze, kolana nad palcami. https://pmc.ncbi.nlm.nih.gov/articles/PMC4262933

**Nasze liczby:** wszystkie progi z tabeli. W przeczytanych pracach nie znaleźliśmy gotowego progu dla żadnego z nich;
6° dla tułowia leży między średnimi wartościami z pracy Larsena (3,3° i 7,8°).

## Na czym progi były sprawdzane

**Żaden próg nie został jeszcze ustawiony na prawdziwym przysiadzie z boku** — nie znaleźliśmy takiego nagrania na
wolnej licencji. Liczby pochodzą z geometrii i z prób na sztucznej sylwetce (równowaga środka ciężkości, znane błędy,
drżenie punktów). Z prawdziwych filmów (spoza repozytorium):

| Film | Co powiedział panel |
|---|---|
| przysiad z przodu, 3 powtórzenia, kolana na zewnątrz | koślawienie: w porządku (najwęziej 1,14 rozstawu stóp); reszta — „nie widać z przodu” |
| trzy przysiady pod skosem (35–45°, z przodu i z tyłu) | „film nagrany pod skosem”, bez wskazówek |
| wykrok w tył z boku (próba, czy punkty z prawdziwego filmu wywołają fałszywy alarm) | kolana najwyżej 6%, tułów najwyżej 2° — bez wskazówki; pięta tylnej nogi — wykryta słusznie |

Próba na siłę: te same filmy ze skosu policzone tak, jakby były z boku, dały fałszywe wskazówki o piętach (stopy były
ucięte kadrem) i o środku ciężkości. Dlatego przy skosie panel milczy.

## Ograniczenia

- Kamera musi stać **dokładnie** z boku albo z przodu, na wysokości bioder, z całymi stopami w kadrze. Przy skosie
  te same liczby kłamią — sprawdzone: patrz wyżej.
- Koślawienie liczy się ze zdjęcia płaskiego: palce mocno na zewnątrz i bardzo szeroki rozstaw stóp zmieniają wynik,
  a pokazuje się tylko oba kolana razem, bez strony lewej i prawej.
- But ciężarowy nie przeszkadza (liczy się zmiana względem stania). Talerz zasłaniający bark, biodro albo rękę — tak.
- Przysiad bez zejścia na filmie (film zaczyna się w dole) nie jest oceniany.
- Panel nie ocenia głębokości, tempa ani zaokrąglania pleców: głębokość zależy od celu i jest już w tabeli powtórzeń,
  a pleców z punktów barku i biodra nie widać.

## Pytania do trenera

1. **Cofanie kolan:** czy 12% długości stopy (ok. 3 cm) w pierwszej ⅓ wstawania to dobra granica? Od ilu reagujesz?
2. **Tułów:** czy 6° więcej niż w dole to już błąd? Przy ciężarze bliskim maksymalnego badania pokazują średnio podobny
   wzrost — czy wtedy próg ma być wyższy?
3. **Tułów w obie strony:** jeśli ktoś pochyla się tak samo mocno w zejściu i przy wstawaniu, panel nic nie mówi. Tak ma być?
4. **Sztanga nisko na plecach:** czy cofanie kolan oceniasz wtedy łagodniej? Panel nie wie, gdzie leży sztanga.
5. **Pięty:** czy ważne jest dopiero 3 cm, czy już samo odciążenie pięty? (Mniejsze zmiany giną w błędzie punktów.)
6. **Koślawienie:** czy 0,8 rozstawu stóp to dobra granica? Czy małe zejście kolan do środka na starcie wstawania pomijać?
7. **Jedno powtórzenie z pięciu:** pokazywać wskazówkę (tak jest teraz, z dopiskiem „tylko w powtórzeniu…”), czy od dwóch?
8. **Kolejność:** cztery błędy mają teraz równą wagę i wygrywa ten, który widać w większej liczbie powtórzeń.
   Czy któryś ma być zawsze pierwszy?
9. **Słowa:** które zdania mówisz klientom inaczej?
10. **Filmy:** najbardziej potrzebne są 2–3 nagrania dokładnie z boku i z przodu, przy których wiesz, że błąd jest,
    i kilka, przy których wiesz, że go nie ma — na nich ustawimy progi.
