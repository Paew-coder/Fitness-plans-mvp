#!/bin/bash
#
# Automatyczna aktualizacja konsoli na serwerze.
#
#   ./aktualizuj-serwer.sh            # pobierz i wdroż, jeśli jest co
#   ./aktualizuj-serwer.sh --wymus    # przebuduj nawet bez zmian
#   ./aktualizuj-serwer.sh --bez-testow   # NAGŁY WYPADEK: wdroż, nie patrząc na testy
#
# Uruchamiany z crona co minutę (do 17.10.2026 — co kwadrans; trener: „jest
# możliwe, żeby zmiany były od razu, a nie po tych 15 minutach?”). Bez tego
# każda poprawka znaczy dla trenera komendy w terminalu — czyli dokładnie to,
# od czego serwer miał uwolnić. Sprawdzenie to jedno zapytanie do GitHuba;
# przebudowa tylko wtedy, gdy faktycznie coś przyszło.
#
# Kolejność jest tu treścią, nie stylem:
#   1. wynik testów nowej wersji na GitHubie (25.12.2026),
#   2. kopia bazy — ZANIM cokolwiek ruszy,
#   3. pobranie zmian,
#   4. przebudowa tylko wtedy, gdy faktycznie coś przyszło.
#
# Testy: nowa wersja wchodzi dopiero, gdy na GitHubie przeszło zadanie
# `testy-linux` (`.github/workflows/testy.yml`) dla dokładnie tego commita.
#   - przeszły      → wdrażamy;
#   - trwają        → czekamy, konsola chodzi na starej wersji;
#   - nie przeszły  → zostajemy na starej, wpis UWAGA w logu. Pomaga poprawka
#                     (nowy commit) albo „Re-run jobs” na GitHubie;
#   - nie wiadomo (GitHub nie odpowiada, brak wyniku) → czekamy godzinę i dopiero
#     wtedy wdrażamy z wpisem UWAGA. Awaria GitHuba nie może odciąć serwera od
#     poprawek na zawsze, a kopia bazy i tak powstaje przed każdą zmianą. Wersja,
#     o której raz wiadomo, że testy NIE przeszły, nigdy tak nie wejdzie.
#
# Nieudana przebudowa (brak miejsca, przerwane pobieranie obrazu) jest ponawiana
# sama: po kwadransie, potem coraz rzadziej, najwyżej co 6 godzin. Do 25.12.2026
# kod był już wtedy „nowy”, więc następny przebieg widział „bez zmian”, a serwer
# zostawał na starej wersji bez słowa.
#
# Nic nie robi po cichu: każdy przebieg dopisuje się do logu razem z powodem,
# dla którego się skończył.
set -euo pipefail

KATALOG="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
GALAZ="${GALAZ_CRAFTMYPLAN:-claude/craftmyplan-training-app-hokugh}"
LOG="${LOG_CRAFTMYPLAN:-$KATALOG/aktualizacja.log}"
COMPOSE=(docker compose)

powiedz() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG"; }

wymus=0
bez_testow=0
for argument in "$@"; do
  case "$argument" in
    --wymus) wymus=1 ;;
    --bez-testow) bez_testow=1 ;;
    *) echo "Nie znam opcji „${argument}”. Są dwie: --wymus i --bez-testow." >&2; exit 2 ;;
  esac
done
# Uruchomienie przez człowieka: odpowiada na ekranie i pyta GitHuba od razu.
recznie=0
if [ -t 1 ] || [ $# -gt 0 ]; then recznie=1; fi

cd "$KATALOG/konsola"

# Jeden przebieg naraz. Przebudowa trwa dłużej niż minuta, a drugi przebieg
# w tym czasie zobaczyłby „nową wersję” i zaczął drugą przebudowę obok.
if command -v flock > /dev/null 2>&1; then
  exec 9> "$KATALOG/.aktualizacja.lock"
  if ! flock -n 9; then
    if [ "$recznie" -eq 1 ]; then echo "Inny przebieg aktualizacji właśnie trwa — spróbuj za chwilę."; fi
    exit 0
  fi
fi

# Cron ustawiony dawniej „co kwadrans” przechodzi sam na „co minutę”
# (17.10.2026) — bez logowania się na serwer. Tylko wpis tego skryptu.
if command -v crontab > /dev/null 2>&1; then
  stary="$(crontab -l 2>/dev/null || true)"
  nowy="$(printf '%s\n' "$stary" | sed -E 's#^\*/15 (\* \* \* \* .*aktualizuj-serwer\.sh)#* \1#')"
  if [ -n "$stary" ] && [ "$stary" != "$nowy" ]; then
    printf '%s\n' "$nowy" | crontab - && powiedz "automat: sprawdzanie nowej wersji co minutę zamiast co kwadrans"
  fi
fi

# Miejsce na dysku (21.12.2026, trener: „konsola nie działa — link się nie
# otwiera”). Każda przebudowa zostawiała stary obraz Dockera (~20 MB) i cache
# budowania; przy ~150 aktualizacjach dysk małego serwera się zapełnia, a wtedy
# nie wstaje ani baza, ani nowy obraz. Sprzątamy tylko nieużywane obrazy
# i cache — nigdy woluminów (tam są dane klientów).
sprzataj() {
  docker image prune -f >> "$LOG" 2>&1 || true
  docker builder prune -f --filter until=72h >> "$LOG" 2>&1 || true
}
wolne_mb() { df -Pm "$KATALOG" | awk 'NR==2 {print $4}'; }
if [ "$(wolne_mb)" -lt 1500 ]; then
  powiedz "UWAGA: mało miejsca na dysku ($(wolne_mb) MB) — usuwam nieużywane obrazy Dockera"
  sprzataj
  powiedz "po sprzątaniu: $(wolne_mb) MB wolne"
fi

# Strażnik: konsola nie działa (padła, serwer się zrestartował, zabrakło
# miejsca) — podnosimy ją, także gdy nie ma nowej wersji. Dotąd stała, aż ktoś
# zalogował się na serwer, a kolejne aktualizacje przerywał brak kopii bazy.
if [ -z "$("${COMPOSE[@]}" ps --status running -q konsola 2>/dev/null)" ]; then
  powiedz "UWAGA: konsola nie działa — uruchamiam ją"
  "${COMPOSE[@]}" up -d >> "$LOG" 2>&1 || powiedz "UWAGA: nie udało się uruchomić konsoli (szczegóły wyżej w logu)"
fi

# Czy w ogóle jest co pobierać. `git fetch` nic nie zmienia w katalogu roboczym.
git -C "$KATALOG" fetch origin "$GALAZ" --quiet
przed="$(git -C "$KATALOG" rev-parse HEAD)"
po="$(git -C "$KATALOG" rev-parse FETCH_HEAD)"

# ── Wynik testów nowej wersji ────────────────────────────────────────────────
STAN_TESTOW="$KATALOG/aktualizacja-testy.txt"
API="${API_GITHUB_CRAFTMYPLAN:-https://api.github.com}"
ZADANIE="testy-linux"          # nazwa zadania z .github/workflows/testy.yml
LIMIT_CZEKANIA=3600            # tyle sekund czekamy, gdy wyniku nie ma skąd wziąć
# GitHub daje 60 zapytań na godzinę bez logowania, a cron chodzi co minutę.
# Pytamy więc co drugi przebieg (30/h), a po czerwonych testach co kwadrans.
# Zapas kilku sekund, bo cron nie startuje co do sekundy.
CO_ILE=110
CO_ILE_PO_BLEDZIE=890

skrot() { printf '%s' "$1" | cut -c1-7; }
ostatnio() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" > "$KATALOG/aktualizacja-ostatnio.txt"
  if [ "$recznie" -eq 1 ]; then echo "$*"; fi
}

# Ustawia `werdykt` (przeszly / nie-przeszly / trwaja / brak) i `powod`.
# Nigdy nie kończy skryptu błędem — brak odpowiedzi to też odpowiedź: „brak”.
zapytaj_github() {
  local odp kod
  werdykt=brak
  if [ -z "$repo" ]; then powod="adres repozytorium nie prowadzi do GitHuba"; return 0; fi
  if ! odp="$(curl -sS -m 20 -H 'Accept: application/vnd.github+json' -w '\n%{http_code}' \
      "$API/repos/$repo/commits/$po/check-runs?check_name=$ZADANIE&per_page=100" 2>&1)"; then
    powod="GitHub nie odpowiada"; return 0
  fi
  kod="${odp##*$'\n'}"
  case "$kod" in
    200) ;;
    403|429) powod="GitHub chwilowo ogranicza liczbę zapytań"; return 0 ;;
    *) powod="GitHub odpowiedział błędem $kod"; return 0 ;;
  esac
  # Ten sam commit bywa testowany dwa razy (dwie gałęzie, ponowienie) — jeden
  # zielony przebieg wystarcza, bo sprawdzał dokładnie ten kod.
  if grep -qE '"conclusion": *"success"' <<< "$odp"; then
    werdykt=przeszly; powod="testy przeszły"
  elif grep -qE '"status": *"(queued|in_progress|waiting|requested|pending)"' <<< "$odp"; then
    werdykt=trwaja; powod="testy jeszcze trwają"
  elif grep -qE '"conclusion": *"' <<< "$odp"; then
    werdykt=nie-przeszly; powod="testy nie przeszły"
  else
    powod="GitHub nie ma jeszcze wyniku testów"
  fi
}

# ── Niedokończona przebudowa ─────────────────────────────────────────────────
# Jedna linijka: commit, która to próba, kiedy następna. Plik powstaje, zanim
# cokolwiek ruszy, i znika dopiero po udanej przebudowie — przeżywa więc także
# restart serwera w połowie.
PRZEBUDOWA="$KATALOG/aktualizacja-przebudowa.txt"
proba=0
ponow=0
czeka=""        # opis dla `ostatnio`, gdy na ponowienie jeszcze za wcześnie
if [ -f "$PRZEBUDOWA" ]; then
  p_commit="" p_proba="" p_nastepna=""
  read -r p_commit p_proba p_nastepna < "$PRZEBUDOWA" || true
  if [ "$p_commit" = "$przed" ] && [[ "$p_proba $p_nastepna" =~ ^[0-9]+\ [0-9]+$ ]]; then
    proba="$p_proba"
    if [ "$(date +%s)" -ge "$p_nastepna" ] || [ "$recznie" -eq 1 ]; then
      ponow=1
    else
      czeka="UWAGA: przebudowa wersji $(skrot "$przed") się nie udała (prób: $proba), ponowię za $(( (p_nastepna - $(date +%s) + 59) / 60 )) min"
    fi
  elif [ "$przed" = "$po" ]; then
    rm -f "$PRZEBUDOWA"   # wpis o wersji, której tu już nie ma
  fi
fi
zapisz_probe() {
  local minut=360
  if [ "$proba" -le 5 ]; then minut=$((15 * 2 ** (proba - 1))); fi   # 15, 30, 60, 120, 240, potem 360
  za_ile="$minut min"
  # Przez drugi plik: na pełnym dysku zostaje poprzedni wpis, a nie pusty.
  echo "$po $proba $(($(date +%s) + minut * 60))" > "$PRZEBUDOWA.nowa" && mv -f "$PRZEBUDOWA.nowa" "$PRZEBUDOWA"
}

if [ "$przed" = "$po" ]; then
  rm -f "$STAN_TESTOW"
elif [ "$bez_testow" -eq 1 ]; then
  powiedz "UWAGA: wersja $(skrot "$po") wdrażana ręcznie, bez patrzenia na wynik testów (--bez-testow)"
else
  # Właściciel i nazwa repozytorium z adresu, z którego serwer pobiera kod.
  repo="$(git -C "$KATALOG" config --get remote.origin.url || true)"
  repo="$(sed -nE 's#^.*github\.com[:/]+([^/]+/[^/]+)/?$#\1#p' <<< "$repo")"
  repo="${repo%.git}"

  # Stan między przebiegami, jedna linijka: commit, kiedy go zauważyliśmy, kiedy
  # pytać ponownie, ostatni wynik, czy testy były już czerwone, powód.
  teraz="$(date +%s)"
  commit="" od="" nastepne="" werdykt="" czerwone="" powod=""
  if [ -f "$STAN_TESTOW" ]; then
    read -r commit od nastepne werdykt czerwone powod < "$STAN_TESTOW" || true
  fi
  if [ "$commit" != "$po" ] || ! [[ "$od $nastepne $czerwone" =~ ^[0-9]+\ [0-9]+\ [01]$ ]]; then
    od="$teraz" nastepne=0 werdykt=nowa czerwone=0 powod=""
  fi

  if [ "$werdykt" != "przeszly" ] && { [ "$teraz" -ge "$nastepne" ] || [ "$recznie" -eq 1 ]; }; then
    poprzednio="$werdykt"
    zapytaj_github
    nastepne=$((teraz + CO_ILE))
    if [ "$werdykt" = "nie-przeszly" ]; then
      czerwone=1
      nastepne=$((teraz + CO_ILE_PO_BLEDZIE))
    fi
    echo "$po $od $nastepne $werdykt $czerwone $powod" > "$STAN_TESTOW"
    # Do logu tylko zmiana, nie każda minuta czekania.
    if [ "$werdykt" != "$poprzednio" ]; then
      case "$werdykt" in
        przeszly) powiedz "wersja $(skrot "$po"): testy na GitHubie przeszły" ;;
        nie-przeszly)
          powiedz "UWAGA: wersja $(skrot "$po") NIE przeszła testów — nie wdrażam jej, zostaje $(skrot "$przed"). Szczegóły: https://github.com/$repo/commit/$po/checks" ;;
        *) powiedz "wersja $(skrot "$po") czeka na wynik testów ($powod)" ;;
      esac
    fi
  fi

  if [ "$werdykt" != "przeszly" ]; then
    if [ "$werdykt" != "nie-przeszly" ] && [ "$czerwone" -eq 0 ] && [ $((teraz - od)) -ge "$LIMIT_CZEKANIA" ]; then
      powiedz "UWAGA: od godziny nie ma wyniku testów wersji $(skrot "$po") ($powod) — wdrażam bez niego, żeby nie blokować poprawek"
    else
      ostatnio "zostaje $(skrot "$przed"); wersja $(skrot "$po") niewdrożona: $powod${czeka:+. $czeka}"
      if [ "$wymus" -eq 0 ] && [ "$ponow" -eq 0 ]; then
        if [ "$recznie" -eq 1 ]; then echo "W nagłym wypadku można ją wdrożyć mimo to: $0 --bez-testow"; fi
        exit 0
      fi
      po="$przed"   # --wymus i ponowienie przebudowują, ale tylko to, co już tu jest
    fi
  fi
fi

if [ "$przed" = "$po" ] && [ "$wymus" -eq 0 ] && [ "$ponow" -eq 0 ]; then
  # Co minutę — więc nie do logu (1440 linijek na dobę), tylko do jednego
  # pliku, nadpisywanego: widać, że automat żyje i kiedy ostatnio sprawdzał.
  ostatnio "${czeka:-bez zmian ($(skrot "$przed"))}"
  exit 0
fi

if [ "$przed" != "$po" ]; then
  proba=0   # nowa wersja — próby poprzedniej jej nie dotyczą
  powiedz "nowa wersja: $(skrot "$przed") → $(skrot "$po")"
elif [ "$ponow" -eq 1 ]; then
  powiedz "ponawiam przebudowę wersji $(skrot "$po") (próba $((proba + 1)))"
else
  powiedz "przebudowa wersji $(skrot "$po") na żądanie (--wymus)"
fi
proba=$((proba + 1))
zapisz_probe

# Kopia PRZED czymkolwiek. Aplikacja da się odtworzyć z repozytorium, plany nie.
# Osobna pula kopii „przed aktualizacją” — przy częstych aktualizacjach
# nie wypychają codziennych (te zostają na miesiąc).
if "${COMPOSE[@]}" exec -T -e KOPIA_ETYKIETA=przed-aktualizacja konsola node --no-warnings narzedzia/kopia.ts >> "$LOG" 2>&1; then
  powiedz "kopia bazy zrobiona"
# Konsola nie działa — kopia z osobnego, jednorazowego kontenera na tym samym
# woluminie (bez tego padnięta konsola blokowała każdą poprawkę).
elif "${COMPOSE[@]}" run --rm --no-deps -T -e KOPIA_ETYKIETA=przed-aktualizacja konsola node --no-warnings narzedzia/kopia.ts >> "$LOG" 2>&1; then
  powiedz "kopia bazy zrobiona (z osobnego kontenera — konsola nie działała)"
else
  powiedz "UWAGA: nie udało się zrobić kopii — przerywam, nic nie zmieniam"
  exit 1
fi

# Wdrażamy dokładnie sprawdzony commit (`$po`), nie „to, co teraz na gałęzi”.
if git -C "$KATALOG" merge-base --is-ancestor HEAD "$po"; then
  git -C "$KATALOG" merge --ff-only "$po" >> "$LOG" 2>&1
else
  # Historia gałęzi na GitHubie przepisana (23.10.2026: linki do prywatnych
  # filmów trenera usunięte także ze starych wersji). Kod na serwerze ma tylko
  # odzwierciedlać gałąź, więc idzie za nią — chyba że ktoś zmienił tu pliki
  # ręcznie: wtedy stop, nic nie ginie po cichu. Dane klientów leżą na
  # woluminie Dockera, poza gitem — tego `reset` nie dotyka.
  if [ -n "$(git -C "$KATALOG" status --porcelain --untracked-files=no)" ]; then
    powiedz "UWAGA: historia gałęzi na GitHubie przepisana, a na serwerze są ręczne zmiany w plikach — nic nie ruszam"
    git -C "$KATALOG" status --short --untracked-files=no >> "$LOG" 2>&1
    exit 1
  fi
  powiedz "historia gałęzi na GitHubie przepisana — serwer przechodzi na nową"
  git -C "$KATALOG" reset --hard "$po" >> "$LOG" 2>&1
fi
powiedz "kod pobrany"

# Skrót commita do obrazu (w obrazie nie ma gita) — analiza ruchu zapisuje
# go w każdym pliku jako wersję narzędzia (24.10.2026, badanie trenera).
git -C "$KATALOG" rev-parse --short=7 HEAD > "$KATALOG/konsola/wersja-commit.txt"
if ! "${COMPOSE[@]}" up -d --build >> "$LOG" 2>&1; then
  zapisz_probe || true
  powiedz "UWAGA: przebudowa wersji $(skrot "$po") się nie udała (próba $proba) — zostaje poprzednia. Ponowię za $za_ile; szczegóły wyżej w logu"
  ostatnio "UWAGA: przebudowa wersji $(skrot "$po") się nie udała (prób: $proba), ponowię za $za_ile"
  exit 1
fi
rm -f "$PRZEBUDOWA"
powiedz "konsola przebudowana i uruchomiona"
# Stare obrazy po przebudowie — inaczej każda aktualizacja zostawia ~20 MB.
sprzataj

# Migracja bazy dzieje się przy starcie i wypisuje, co przenosi — warto mieć
# to w logu obok reszty, a nie w osobnym miejscu.
sleep 5
"${COMPOSE[@]}" logs --tail 20 konsola >> "$LOG" 2>&1 || true
powiedz "gotowe"
ostatnio "wdrożone $(skrot "$po")"
