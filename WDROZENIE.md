# Postawienie konsoli na serwerze

Instrukcja od zera. Zakłada, że nie robiłeś tego wcześniej.

**Kiedy tego potrzebujesz:** gdy chcesz mieć dostęp do konsoli z telefonu
i z drugiego komputera, a klienci mają otwierać swoje linki bez oglądania się
na to, czy Twój laptop jest włączony.

**Kiedy tego NIE potrzebujesz:** jeśli konsola ma chodzić tylko na Twoim
komputerze. Wtedy wystarczy `npm start` i możesz przestać czytać.

---

## Co będzie potrzebne

| | Ile to kosztuje |
|---|---|
| Serwer (VPS) — najmniejszy wystarczy | ~20–40 zł/mies. |
| Domena, np. `craftmyplan.pl` | ~50–80 zł/rok |

Do wyboru: Mikr.us, OVH, Hetzner, DigitalOcean. Najtańszy plan da radę —
konsola jest lekka, a baza to jeden plik.

---

## Szybka droga — jedna komenda

Kroki 3–6 poniżej są opisane po to, żeby było wiadomo, co się dzieje. Jeśli
nie chcesz wiedzieć, tylko mieć — po zalogowaniu na serwer wklej to:

```bash
curl -fsSL https://raw.githubusercontent.com/Paew-coder/Fitness-plans-mvp/claude/craftmyplan-training-app-hokugh/konsola/wdrozenie/instaluj.sh | bash -s -- twojadomena.pl twoj@email.pl
```

Zainstaluje Dockera, pobierze kod, zapisze konfigurację, uruchomi konsolę
i ustawi automat aktualizacji. Zostanie jedno — hasło, o które trzeba zapytać
osobno, bo wpisuje się je z klawiatury (Krok 7).

Da się ją powtórzyć na działającej instalacji: pobiera wtedy zmiany
i przebudowuje, zamiast zakładać wszystko od nowa. Danych nie dotyka.

Kroki 1 i 2 — serwer, domena i zalogowanie — i tak trzeba zrobić samemu.

---

## Krok 1 — serwer i domena

1. Wykup VPS. Wybierz **Ubuntu 24.04**. Dostaniesz adres IP i hasło do konta
   `root` (albo klucz SSH).
2. Wykup domenę. W panelu domeny dodaj rekord **A** wskazujący na adres IP
   serwera. Rozejście się tego po świecie trwa od kilku minut do kilku godzin.

Sprawdź, czy zadziałało — na swoim komputerze:

```bash
ping twojadomena.pl
```

Ma odpowiadać adresem IP serwera.

## Krok 2 — wejście na serwer

```bash
ssh root@twojadomena.pl
```

Wszystkie dalsze komendy wpisujesz **na serwerze**, w tym oknie.

## Krok 3 — Docker

Docker pozwala uruchomić aplikację bez ręcznego instalowania Node, Pythona
i reszty. Jedna komenda:

```bash
curl -fsSL https://get.docker.com | sh
```

## Krok 4 — pobranie aplikacji

```bash
git clone -b claude/craftmyplan-training-app-hokugh \
  https://github.com/Paew-coder/Fitness-plans-mvp.git
cd Fitness-plans-mvp/konsola
```

> **Skąd ta gałąź.** Cała aplikacja leży na gałęzi `claude/craftmyplan-training-app-hokugh`;
> na `main` jest na razie pusty pierwszy commit. Bez `-b` pobrałbyś katalog
> z jednym plikiem i nic by nie zadziałało. Gdy scalisz gałąź do `main`,
> to `-b` przestanie być potrzebne — i wtedy warto je stąd usunąć.

## Krok 5 — konfiguracja

Utwórz plik `.env` z dwiema linijkami:

```bash
cat > .env <<'KONIEC'
DOMENA=twojadomena.pl
EMAIL=twoj@email.pl
KONIEC
```

E-mail jest potrzebny do certyfikatu HTTPS — dostaniesz na niego
powiadomienie, gdyby coś było nie tak z odnowieniem.

**Opcjonalnie — asystent AI.** Jeśli chcesz, żeby konsola proponowała szkielet
planu i czytała analizę słowami, dopisz do `.env` trzecią linijkę:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Klucz zakładasz sam na `console.anthropic.com`; płacisz za zapytania, a konsola
pokazuje koszt pod każdą odpowiedzią (rząd wielkości: kilka centów). Bez tej
linijki wszystko inne działa tak samo — dwa przyciski są nieaktywne.

## Krok 6 — uruchomienie

```bash
docker compose up -d
```

Pierwszy raz trwa kilka minut. Potem konsola stoi pod
`https://twojadomena.pl` — z certyfikatem, o który nie musisz dbać.

## Krok 7 — hasło (obowiązkowe)

```bash
docker compose exec konsola npm run haslo
```

Podaj swój e-mail i hasło (minimum 10 znaków).

**Do tego momentu konsola nie wpuszcza nikogo z zewnątrz** — celowo. Bez hasła
przyjmuje połączenia tylko z samej maszyny, więc nie da się przypadkiem
wystawić planów klientów do internetu.

## Krok 8 — przeniesienie dotychczasowych planów

Jeśli masz plany na laptopie, skopiuj bazę na serwer. Najpierw **na laptopie**:

```bash
cd konsola
npm run kopia
```

Wypisze ścieżkę do pliku. Wyślij go na serwer:

```bash
scp dane/kopie/craftmyplan-*.db root@twojadomena.pl:/tmp/baza.db
```

Potem **na serwerze**:

> **Uwaga, ta kolejność bywa zawodna.** Podmiana samego pliku `.db` przy działającej konsoli może zostawić stare zapisy z pliku obok ([dlaczego](#codzienne-życie), ramka „Nie odtwarzaj bazy zwykłym skopiowaniem pliku”). Pewniejsza droga to `npm run przywroc` opisane w [`konsola/README.md`](konsola/README.md#kopia-na-twoim-komputerze-od-24122026).

```bash
docker compose cp /tmp/baza.db konsola:/app/konsola/dane/craftmyplan.db
docker compose restart konsola
```

Wejdź na `https://twojadomena.pl` i sprawdź, czy plany są.

---

## Zanim wdrożysz — jedno polecenie

Na swoim komputerze, z uruchomionym Dockerem:

```bash
cd konsola
npm run sprawdz-wdrozenie
```

Zbuduje obraz, postawi go na bazie w starym schemacie i sprawdzi dwadzieścia
rzeczy naraz: czy migracja podnosi bazę sama, czy nie ginie żaden plan, czy
link klienta dalej działa, czy eksport arkusza i kopia zapasowa chodzą
w kontenerze, czy bez hasła nikt z zewnątrz nie wejdzie, a po zalogowaniu widać
dane. Kończy się zdaniem „Ścieżka wdrożeniowa działa w całości" albo listą
rzeczy do naprawienia.

Trwa około dwóch minut i jest tańsze niż odkrywanie tego samego na serwerze.

## Aktualizacja działającej instalacji

Gdy pobierasz nowszą wersję aplikacji, baza może wymagać przebudowy — tak jest
przy wersji, która wprowadza kartotekę klienta. Aplikacja robi to sama przy
starcie i wypisuje w logu, co przenosi. **Najpierw jednak kopia:**

```bash
docker compose exec konsola npm run kopia
docker compose pull && docker compose up -d --build
docker compose logs konsola | head -20      # zobaczysz „Migracja bazy → wersja …"
```

Migracja niczego nie kasuje: przenosi dane i sprawdza, czy po przeniesieniu nic
nie zostało osierocone. Linki, które klienci mają już w telefonach, działają
dalej — po aktualizacji same pokazują aktualny cykl zamiast zamrożonego starego.

## Codzienne życie

**Sprawdzenie, czy działa**

```bash
docker compose ps          # ma pisać „running" i „healthy"
docker compose logs -f     # co się dzieje; Ctrl+C wychodzi
```

**Aktualizacja do nowszej wersji**

```bash
cd ~/Fitness-plans-mvp
git pull origin claude/craftmyplan-training-app-hokugh
cd konsola
docker compose up -d --build
```

Dane zostają — leżą na osobnym woluminie, nie w obrazie.

**Aktualizacje same, co minutę**

Powyższe trzeba pamiętać i wpisać. Poniższe ustawia się raz:

```bash
(crontab -l 2>/dev/null; echo "* * * * * $HOME/Fitness-plans-mvp/konsola/wdrozenie/aktualizuj-serwer.sh") | crontab -
```

Co minutę (od 17.10.2026; wcześniej co kwadrans — trener: „jest możliwe, żeby
zmiany były od razu, a nie po tych 15 minutach?”). Poprawka jest na serwerze
w kilka minut od wysłania: do minuty na zauważenie, chwila na testy (niżej),
reszta to kopia bazy i przebudowa. Sprawdzenie jest tanie: jedno zapytanie do GitHuba o numer
najnowszej wersji. Przebudowa — ta kosztowna — dzieje się wyłącznie wtedy, gdy
faktycznie coś przyszło. Dwa przebiegi naraz się nie zdarzą (blokada `flock`),
a stary wpis „co kwadrans” skrypt przestawia sam przy pierwszym przebiegu.

Skrypt sprawdza, czy jest nowa wersja; jeśli nie ma, kończy bez robienia
czegokolwiek. Jeśli jest — **najpierw robi kopię bazy**, i dopiero wtedy
pobiera kod i przebudowuje. Nieudana kopia przerywa całość: lepiej zostać na
starej wersji niż aktualizować bez możliwości cofnięcia.

**Nowa wersja wchodzi dopiero po zielonych testach (od 25.12.2026).** GitHub sam
uruchamia testy po każdym wysłaniu zmian (zakładka **Actions**), a skrypt pyta
o wynik dla dokładnie tej wersji:

| Testy na GitHubie | Co robi serwer |
| --- | --- |
| przeszły | wdraża (zwykle 2–5 minut od wysłania) |
| trwają | czeka; konsola chodzi na starej wersji |
| nie przeszły | zostaje na starej wersji i zapisuje w logu „UWAGA … NIE przeszła testów” z linkiem do szczegółów; pomaga poprawka albo „Re-run jobs” na GitHubie (zauważy w kwadrans) |
| nie wiadomo — GitHub nie odpowiada, wyniku nie ma | czeka godzinę, potem wdraża z wpisem „UWAGA”; awaria GitHuba nie może odciąć serwera od poprawek na zawsze, a kopia bazy i tak powstaje przed zmianą |

Wersja, której testy raz nie przeszły, nie wejdzie sama nigdy. Testy na Windowsie
(`testy-windows`) są tylko do wglądu i niczego nie blokują.

W nagłym wypadku — poprawka jest pilna, a testy są czerwone z innego powodu —
można wdrożyć mimo to. Zostaje po tym ślad w logu:

```bash
~/Fitness-plans-mvp/konsola/wdrozenie/aktualizuj-serwer.sh --bez-testow
```

Gdy historia gałęzi na GitHubie zostanie przepisana (23.10.2026: linki do
prywatnych filmów usunięte także ze starych wersji), zwykłe pobranie się nie
uda — skrypt przechodzi wtedy na nową historię (`git reset --hard`), bo kod na
serwerze ma tylko odzwierciedlać gałąź. Wyjątek: ktoś zmienił pliki na
serwerze ręcznie — wtedy nic nie rusza i zostawia w logu wpis „UWAGA”. Dane
klientów są na woluminie Dockera, poza gitem.

Przed przebudową skrypt zapisuje skrót commita do `konsola/wersja-commit.txt`
(poza gitem). Z niego bierze się wersja narzędzia w zapisach analizy ruchu,
np. `0.2.0+a1b2c3d` (24.10.2026, badanie trenera) — w obrazie Dockera gita nie
ma. Bez tego pliku wersja kończy się na „+lokalna”.

Każda aktualizacja dopisuje się do `~/Fitness-plans-mvp/aktualizacja.log`
razem z powodem, dla którego się skończyła; przebieg „bez zmian” (co minutę)
tylko nadpisuje jedną linijkę w `aktualizacja-ostatnio.txt` — widać, że
automat żyje i kiedy ostatnio sprawdzał:

```bash
tail -20 ~/Fitness-plans-mvp/aktualizacja.log
cat ~/Fitness-plans-mvp/aktualizacja-ostatnio.txt
```

Gdy przebudowa się nie uda (np. brak miejsca na dysku), zostaje poprzednia
wersja, a w obu plikach pojawia się wpis „UWAGA: przebudowa… się nie udała”.
Skrypt ponawia sam: po 15 minutach, potem coraz rzadziej, najwyżej co 6 godzin.
Ręczne uruchomienie z `--wymus` ponawia od razu.

Kopia bazy przed każdą aktualizacją ma własną pulę (`craftmyplan-przed-aktualizacja-…`,
30 ostatnich) — przy kilku aktualizacjach dziennie nie wypycha codziennych.

Żeby pobrać zmiany od razu, nie czekając na automat:

```bash
~/Fitness-plans-mvp/konsola/wdrozenie/aktualizuj-serwer.sh
```

To jest cała różnica między serwerem a konsolą na laptopie: tam każda poprawka
znaczy pobranie paczki i przeniesienie danych, tutaj — nic.

**Kopie zapasowe**

Robią się same, raz na dobę, i trzymają 30 ostatnich (najdłużej 90 dni, ale
pięć najnowszych zostaje zawsze). Ale kopia na tym samym
serwerze co baza nie chroni przed utratą serwera, więc raz na jakiś czas
ściągnij ją do siebie:

> **Prościej od 24.12.2026:** w konsoli, na liście klientów, są przyciski „Pobierz bazę” i „Pobierz nagrania” ([opis](konsola/README.md#kopia-na-twoim-komputerze-od-24122026)). Codzienne kopie obejmują samą bazę, **bez nagrań**.

```bash
# na swoim komputerze
scp root@twojadomena.pl:/var/lib/docker/volumes/konsola_dane/_data/kopie/craftmyplan-*.db ~/kopie-craftmyplan/
```

**Odtworzenie z kopii**

```bash
docker compose exec konsola npm run przywroc              # co masz do wyboru
docker compose exec konsola npm run przywroc -- <plik>    # co się stanie
docker compose stop konsola
docker compose run --rm konsola npm run przywroc -- <plik> --wykonaj
docker compose start konsola
```

Bez argumentu narzędzie wypisuje kopie **razem z ich zawartością** — ile
klientów, ile planów, kiedy ostatnia zmiana. Po nazwie pliku nie da się
wybrać; po „12 klientów, 41 planów, 19 sierpnia" — da się.

Ze wskazanym plikiem, ale bez `--wykonaj`, pokazuje tylko, co odtworzenie
zmieni, łącznie z tym, ile pracy zniknie. Nic nie rusza.

Obecna baza jest odkładana obok — jako `craftmyplan-przed-odtworzeniem-*.db`.
Gdyby to była nie ta kopia, wracasz z tego pliku tą samą komendą.

> **Nie odtwarzaj bazy zwykłym skopiowaniem pliku.** Ta instrukcja mówiła
> dotąd „skopiuj kopię na miejsce bazy" i **to po cichu nie działało**. Baza
> chodzi w trybie WAL: świeże zapisy siedzą w pliku `craftmyplan.db-wal` obok
> głównego. Nadpisanie samego `.db` zostawia ten plik na dysku, SQLite dokleja
> go przy pierwszym otwarciu — i w bazie ląduje z powrotem to, przed czym
> uciekałeś. Sprawdzone: po takim odtworzeniu w bazie stał dokładnie ten plan,
> który miał zniknąć. `npm run przywroc` kasuje pliki obok bazy, sprawdza kopię
> przed nadpisaniem czegokolwiek i odmawia, gdy konsola jeszcze chodzi.

---

## Bezpieczeństwo — co jest zrobione, a co zostaje na Tobie

**Zrobione:**

- HTTPS z automatycznym certyfikatem; bez niego token klienta leciałby
  otwartym tekstem.
- Hasło do konsoli wymagane; bez niego dostęp z zewnątrz jest zablokowany.
- Sesje w bazie — zmiana hasła wylogowuje wszystkie urządzenia, także
  zgubiony telefon.
- `Referrer-Policy: no-referrer`, żeby adres z tokenem klienta nie wyciekał
  do stron, na które klient klika z aplikacji.

**Zostaje na Tobie:**

- **Zapora.** Zamknij wszystko poza 22, 80 i 443:
  ```bash
  ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw enable
  ```
- **Aktualizacje systemu.** Raz na miesiąc: `apt update && apt upgrade`.
- **Hasło do serwera.** Lepiej klucz SSH niż hasło.
- **Regulamin i polityka prywatności**, jeśli aplikacja wychodzi poza krąg
  Twoich klientów. To robota prawnika, nie programisty. Wzór polityki jest
  w aplikacji klienta pod `/prywatnosc` (Więcej → Prywatność, także w okienku
  przed pierwszym nagraniem). Twoje dane jako administratora wpisz w pliku
  `.env` obok `docker-compose.yml` i uruchom `docker compose up -d`:
  ```
  DANE_ADMINISTRATORA="imię i nazwisko albo nazwa działalności, adres"
  KONTAKT_ADMINISTRATORA="adres e-mail do spraw danych"
  ```
  Bez nich strona pisze ogólnie „Twój trener”.

---

## Dane osobowe — przeczytaj, zanim dołożysz notatki

Aplikacja **celowo nie przechowuje danych zdrowotnych**. Trzyma ćwiczenia,
ciężary, wagę ciała i odczucia z treningu. Dlatego dostęp klienta przez link
bez hasła jest proporcjonalny do ryzyka.

> **Częściowo nieaktualne od 29.11.2026:** aplikacja przechowuje też **notatki i nagrania klientów** oraz filmy z analizy biegu. Pola na dane o zdrowiu nie ma, ale klient może coś takiego wpisać w notatce. Zasady przechowywania i usuwania są na stronie `/prywatnosc`.

Gdy dojdą kontuzje, historia leczenia albo notatki z Twojej praktyki
fizjoterapeutycznej, stają się to **dane szczególnej kategorii wg RODO**.
Wtedy trzeba: prawdziwych kont klientów z hasłem, szyfrowania danych,
umowy powierzenia z hostingodawcą i rejestru czynności przetwarzania.

Nie jest to zaporowe, ale musi być decyzją świadomą — nie skutkiem ubocznym
dodania pola „uwagi".

**Asystent AI a te same zasady.** Notatka, którą wpisujesz asystentowi przy
propozycji szkieletu, **nigdzie się nie zapisuje** — leci do API przy tym jednym
zapytaniu i znika razem z odpowiedzią. Nazwisko klienta w ogóle nie opuszcza
Twojego serwera: model dostaje cel, staż, sprzęt i listę ćwiczeń, nic więcej.
To była świadoma decyzja projektowa, ale ma jeden warunek po Twojej stronie:
**nie wpisuj w notatce nazwiska ani danych, których nie chcesz wysłać na
zewnątrz**. Gdy wpiszesz tam coś o zdrowiu, konsola pokaże ostrzeżenie i
przypomni, czyja to decyzja — ale wysłać już wysłała.

---

## Gdy coś nie działa

**Strona się nie otwiera**

```bash
docker compose ps        # czy oba kontenery stoją
docker compose logs caddy | tail -30
```

Najczęstsza przyczyna: domena jeszcze nie wskazuje na serwer. Sprawdź
`ping twojadomena.pl`.

**„Ta konsola nie ma ustawionego hasła"**

Wróć do kroku 7.

**Konsola nie wstaje po aktualizacji**

```bash
docker compose logs konsola | tail -50
```

> **Uwaga: przy włączonym automacie to nie wystarczy.** Automat co minutę porównuje serwer z gałęzią na GitHubie i sam wróci do najnowszej, czyli zepsutej wersji. Najpierw trzeba go wyłączyć (`crontab -e` i `#` na początku linii z `aktualizuj-serwer.sh`), a po poprawce włączyć z powrotem.

Jeśli nic z tego nie wynika, wróć do poprzedniej wersji:

```bash
git log --oneline -5      # znajdź poprzedni commit
git checkout <jego-numer>
docker compose up -d --build
```

Dane są nietknięte — leżą poza obrazem.
