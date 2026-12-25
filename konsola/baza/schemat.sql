-- Schemat bazy CraftMyPlan.
--
-- Dwie decyzje, które warto rozumieć przed czytaniem reszty:
--
-- 1. KAŻDY wiersz nosi `trener_id`, choć dziś trener jest jeden. To jedyna
--    rzecz, której nie da się dołożyć później bez przepisywania wszystkiego —
--    a jest darmowa, dopóki robi się ją od początku.
--
-- 2. Sam plan (60 slotów × 6 tygodni parametrów) leży jako JSON w jednej
--    kolumnie. Silnik konsumuje go w całości i nigdy nie pytamy „pokaż
--    wszystkie plany zawierające ćwiczenie X". Rozbicie na tabele kupiłoby
--    złożoność bez żadnego zapytania w zamian.
--
--    Wyjątek: wykonania, ukończone dni i waga MAJĄ własne tabele. One rosną
--    w czasie, dopisują się pojedynczo i to po nich liczymy postęp.
--
-- 3. KLIENT jest osobną encją, a plan do niego należy. Przez pierwsze fazy
--    klient był kolumną tekstową w planie i to wystarczało — dopóki nie
--    okazało się, że trzy rzeczy nie mają gdzie mieszkać: link dostępowy
--    (nowy cykl = nowy link do wysłania), waga ciała (wykres zerował się co
--    sześć tygodni) i historia dłuższa niż jeden cykl.

CREATE TABLE IF NOT EXISTS wersja_schematu (
  wersja  INTEGER NOT NULL,
  wgrana  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS trener (
  id         INTEGER PRIMARY KEY,
  email      TEXT    NOT NULL UNIQUE,
  nazwa      TEXT    NOT NULL,
  -- NULL znaczy „konto bez hasła" — tak wygląda instalacja lokalna u trenera
  -- na komputerze, gdzie logowanie byłoby tylko przeszkodą.
  hash_hasla TEXT,
  utworzony  TEXT    NOT NULL
);

-- Sesje trenera. W tabeli, nie w podpisanym ciasteczku, bo tak da się wylogować
-- z cudzego urządzenia: kasujemy wiersz i sesja przestaje istnieć natychmiast.
CREATE TABLE IF NOT EXISTS sesja (
  token      TEXT    PRIMARY KEY,
  trener_id  INTEGER NOT NULL REFERENCES trener(id) ON DELETE CASCADE,
  utworzona  TEXT    NOT NULL,
  wygasa     TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS sesja_trenera ON sesja (trener_id);

-- Klient trenera. Plany do niego należą; on sam trwa dłużej niż każdy z nich.
CREATE TABLE IF NOT EXISTS klient (
  trener_id INTEGER NOT NULL REFERENCES trener(id) ON DELETE CASCADE,
  -- Slug z nazwy: „Zofia K" → `zofia-k`. Ten sam sposób, co identyfikatory
  -- planów, więc `zofia-k-4` czyta się jako „czwarty cykl Zofii".
  id        TEXT    NOT NULL,
  nazwa     TEXT    NOT NULL,
  utworzony TEXT    NOT NULL,
  -- Stały klucz dostępu — jeden na klienta, nie na plan. Link raz wysłany
  -- działa przez kolejne cykle i sam pokazuje aktualny plan. Wcześniej token
  -- siedział przy planie, więc co sześć tygodni trzeba było wysyłać nowy.
  token     TEXT    UNIQUE,
  -- Kiedy trener ostatnio przejrzał notatki i nagrania klienta (od wersji 21) —
  -- nowsze notatki wołają w „Wymaga uwagi”.
  przejrzane_od_klienta TEXT,
  -- Nagrania od klienta (od wersji 16): 1 = może dodawać nagrania przy
  -- ćwiczeniach. Włącznik w profilu klienta; pusto/0 = jak dotąd.
  nagrania  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trener_id, id)
);

-- Notatki klienta przy ćwiczeniu (od wersji 16) — jedna na ćwiczenie
-- w tygodniu. Osobno od wykonań: notatka to nie trening (nie „zaczyna” dnia).
CREATE TABLE IF NOT EXISTS notatka_klienta (
  trener_id   INTEGER NOT NULL,
  plan_id     TEXT    NOT NULL,
  position_id TEXT    NOT NULL,
  tydzien     INTEGER NOT NULL,
  cwiczenie_id TEXT,
  tekst       TEXT    NOT NULL,
  data        TEXT    NOT NULL,
  -- Odpowiedź trenera na notatkę (od wersji 22) — klient widzi ją pod ćwiczeniem.
  odpowiedz   TEXT,
  odpowiedz_data TEXT,
  PRIMARY KEY (trener_id, plan_id, position_id, tydzien),
  FOREIGN KEY (trener_id, plan_id) REFERENCES plan(trener_id, id) ON DELETE CASCADE
);

-- Nagrania klienta przy ćwiczeniu (od wersji 16). Plik leży w dane/nagrania,
-- tu opis, komentarz i ocena trenera.
CREATE TABLE IF NOT EXISTS nagranie (
  trener_id   INTEGER NOT NULL,
  id          TEXT    NOT NULL,
  plan_id     TEXT    NOT NULL,
  position_id TEXT    NOT NULL,
  tydzien     INTEGER NOT NULL,
  cwiczenie_id TEXT,
  plik        TEXT    NOT NULL,
  typ         TEXT    NOT NULL,
  rozmiar     INTEGER NOT NULL,
  data        TEXT    NOT NULL,
  komentarz   TEXT,
  ocena       TEXT,
  komentarz_data TEXT,
  -- Format sprawdzony / przerobiony na H.264 (od wersji 19, `konwersja-nagran.ts`).
  sprawdzone  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trener_id, id),
  FOREIGN KEY (trener_id, plan_id) REFERENCES plan(trener_id, id) ON DELETE CASCADE
);

-- Odpowiedź trenera na nagranie (od wersji 17): zdjęcie z zaznaczeniami albo
-- film (np. z analizy ruchu, z głosem). Plik obok nagrań, tu opis.
CREATE TABLE IF NOT EXISTS odpowiedz_nagrania (
  trener_id   INTEGER NOT NULL,
  id          TEXT    NOT NULL,
  nagranie_id TEXT    NOT NULL,
  plik        TEXT    NOT NULL,
  typ         TEXT    NOT NULL,
  rozmiar     INTEGER NOT NULL,
  data        TEXT    NOT NULL,
  sprawdzone  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trener_id, id),
  FOREIGN KEY (trener_id, nagranie_id) REFERENCES nagranie(trener_id, id) ON DELETE CASCADE
);

-- Powiadomienia na telefon klienta (od wersji 18): klucz serwera (VAPID)
-- i adresy telefonów w usługach powiadomień.
CREATE TABLE IF NOT EXISTS klucz_vapid (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  prywatny_jwk TEXT    NOT NULL,
  utworzony    TEXT    NOT NULL
);
CREATE TABLE IF NOT EXISTS subskrypcja_push (
  trener_id  INTEGER NOT NULL,
  klient_id  TEXT    NOT NULL,
  endpoint   TEXT    NOT NULL,
  p256dh     TEXT    NOT NULL,
  auth       TEXT    NOT NULL,
  utworzona  TEXT    NOT NULL,
  PRIMARY KEY (trener_id, endpoint),
  FOREIGN KEY (trener_id, klient_id) REFERENCES klient(trener_id, id) ON DELETE CASCADE
);

-- Analiza ruchu (bieg od wersji 20; przysiad i inne ćwiczenia od wersji 24):
-- film i wyniki przy kliencie — także takim, który nie ma planu.
CREATE TABLE IF NOT EXISTS analiza_biegu (
  trener_id   INTEGER NOT NULL,
  id          TEXT    NOT NULL,
  klient_id   TEXT    NOT NULL,
  plik        TEXT    NOT NULL,
  typ         TEXT    NOT NULL,
  rozmiar     INTEGER NOT NULL,
  data        TEXT    NOT NULL,
  wyniki_json TEXT,
  notatka     TEXT,
  sprawdzone  INTEGER NOT NULL DEFAULT 0,
  cwiczenie   TEXT    NOT NULL DEFAULT 'bieg',
  PRIMARY KEY (trener_id, id),
  FOREIGN KEY (trener_id, klient_id) REFERENCES klient(trener_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS plan (
  trener_id    INTEGER NOT NULL REFERENCES trener(id) ON DELETE CASCADE,
  id           TEXT    NOT NULL,
  klient_id    TEXT    NOT NULL,
  wersja       INTEGER NOT NULL,
  status       TEXT    NOT NULL CHECK (status IN ('szkic', 'wysłany', 'zakończony')),
  data_startu  TEXT,
  utworzony    TEXT    NOT NULL,
  zmieniony    TEXT    NOT NULL,
  poprzedni_id TEXT,
  oddech_json  TEXT,
  bieg_json    TEXT,
  plan_json    TEXT    NOT NULL,
  -- Wersja robocza (od wersji 7): gdy zmiany trenera czekają na zatwierdzenie,
  -- klient widzi tę kopię; pusto = widzi plan_json. Mapa przestawień ▲▼ i od
  -- kiedy zmiany czekają. Szczegóły: wersja-robocza.ts.
  plan_klienta_json    TEXT,
  pozycje_klienta_json TEXT,
  zmiany_od            TEXT,
  -- Kiedy trener zresetował plan (od wersji 8) — telefon porzuca postęp sprzed.
  reset_od             TEXT,
  -- Kiedy klient sam zakończył cykl w aplikacji (23.11.2026). Pusto = nie on.
  zakonczony_przez_klienta TEXT,
  -- Plan po angielsku (od wersji 14): 'en' albo pusto (po polsku) i
  -- tłumaczenia tekstów trenera {polski: angielski}. Osobno od plan_json —
  -- zmiana języka nie jest zmianą planu.
  jezyk                TEXT,
  tlumaczenia_json     TEXT,
  PRIMARY KEY (trener_id, id),
  FOREIGN KEY (trener_id, klient_id) REFERENCES klient(trener_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS plan_zmieniony ON plan (trener_id, zmieniony DESC);
CREATE INDEX IF NOT EXISTS plan_klienta ON plan (trener_id, klient_id, wersja DESC);

CREATE TABLE IF NOT EXISTS wykonanie (
  trener_id            INTEGER NOT NULL,
  plan_id              TEXT    NOT NULL,
  position_id          TEXT    NOT NULL,
  tydzien              INTEGER NOT NULL,
  data                 TEXT    NOT NULL,
  -- Ćwiczenie, które klient FAKTYCZNIE robił. Slot trzyma jedno ćwiczenie na
  -- wszystkie sześć tygodni, więc podmiana w środku cyklu przepisywała także
  -- przeszłość: przerobione tygodnie pokazywały nową nazwę, a podniesione
  -- kilogramy szły do propozycji 1RM dla ćwiczenia, którego klient nie robił.
  -- `NULL` w starych wierszach znaczy „to, co stoi w slocie" — tak jak dotąd.
  cwiczenie_id         TEXT,
  -- Najcięższa seria — z niej liczy się 1RM. Wylicza ją serwer z `serie_json`.
  ciezar_wykonany      REAL,
  powtorzenia_wykonane INTEGER,
  -- Wszystkie serie z tego treningu, po kolei: [{"ciezar":90,"powtorzenia":6}, …].
  -- `NULL` w wierszach sprzed wersji 6: znana jest tylko najcięższa para.
  serie_json           TEXT,
  feedback             TEXT CHECK (feedback IN ('OK', 'za łatwe', 'za trudne')),
  PRIMARY KEY (trener_id, plan_id, position_id, tydzien),
  FOREIGN KEY (trener_id, plan_id) REFERENCES plan(trener_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ukonczony_dzien (
  trener_id INTEGER NOT NULL,
  plan_id   TEXT    NOT NULL,
  tydzien   INTEGER NOT NULL,
  dzien     INTEGER NOT NULL,
  data      TEXT    NOT NULL,
  PRIMARY KEY (trener_id, plan_id, tydzien, dzien),
  FOREIGN KEY (trener_id, plan_id) REFERENCES plan(trener_id, id) ON DELETE CASCADE
);

-- Waga ciała należy do klienta, nie do sześciotygodniowego planu — inaczej
-- wykres zerowałby się przy każdym nowym cyklu.
CREATE TABLE IF NOT EXISTS pomiar_wagi (
  trener_id INTEGER NOT NULL,
  klient_id TEXT    NOT NULL,
  -- `RRRR-MM-DD`. Jeden wpis na dzień; kolejny tego samego dnia nadpisuje.
  data      TEXT    NOT NULL,
  kg        REAL    NOT NULL,
  PRIMARY KEY (trener_id, klient_id, data),
  FOREIGN KEY (trener_id, klient_id) REFERENCES klient(trener_id, id) ON DELETE CASCADE
);

-- Przyjęte zapisy z telefonu (od wersji 23) — żeby ponowiony nie cofnął
-- poprawki zrobionej w międzyczasie na innym urządzeniu.
CREATE TABLE IF NOT EXISTS zapis_z_telefonu (
  trener_id INTEGER NOT NULL,
  klient_id TEXT    NOT NULL,
  id        TEXT    NOT NULL,
  data      TEXT    NOT NULL,
  PRIMARY KEY (trener_id, klient_id, id),
  FOREIGN KEY (trener_id, klient_id) REFERENCES klient(trener_id, id) ON DELETE CASCADE
);

-- Ćwiczenia dodane przez trenera w konsoli (od wersji 11, 17.10.2026). Plan
-- referuje je po `id` tak jak każde inne; silnik dostaje je przy starcie
-- serwera (`cwiczenia-wlasne.ts`). Opis ćwiczenia jako JSON — te same pola,
-- co w BAZIE (kategoria, part, coeff, skok, progresja, jednostronne, film).
CREATE TABLE IF NOT EXISTS cwiczenie_wlasne (
  id        TEXT    PRIMARY KEY,
  trener_id INTEGER NOT NULL REFERENCES trener(id) ON DELETE CASCADE,
  dane_json TEXT    NOT NULL,
  utworzone TEXT    NOT NULL,
  zmienione TEXT    NOT NULL
);

-- Poprawki trenera do ćwiczeń z BAZY i bibliotek (27.10.2026, ekran „Baza
-- ćwiczeń”) — tylko zmienione pola, jako JSON. Pliki BAZY zostają bez zmian;
-- usunięcie wiersza = „Przywróć oryginał” (`poprawki-cwiczen.ts`).
CREATE TABLE IF NOT EXISTS cwiczenie_poprawka (
  id        TEXT    PRIMARY KEY,
  trener_id INTEGER NOT NULL REFERENCES trener(id) ON DELETE CASCADE,
  dane_json TEXT    NOT NULL,
  zmienione TEXT    NOT NULL
);
