/**
 * Przechowywanie planów — SQLite.
 *
 * Wcześniej były to pliki JSON i przez całą fazę 1 wystarczały. Baza weszła
 * w momencie, w którym konsola miała stanąć na serwerze: pliki nie znoszą
 * dwóch zapisów naraz (trener zmienia plan, klient odhacza trening).
 *
 * Od wersji 2 schematu **klient jest osobną encją**, a plan do niego należy.
 * Wcześniej klient był kolumną tekstową i to wystarczało dokładnie do chwili,
 * w której okazało się, że trzy rzeczy nie mają gdzie mieszkać: link dostępowy
 * (nowy cykl = nowy link do wysłania), waga ciała (wykres zerował się co sześć
 * tygodni) i historia dłuższa niż jeden cykl.
 */
import { randomBytes } from "node:crypto";
import { TYDZIEN_MAKSOW, type Plan } from "../silnik/src/plan.ts";
import { POWT_MAX, type SeriaMaksymalna } from "../silnik/src/rpe.ts";
import type { DaneBiegowe } from "../silnik/src/bieg.ts";
import { baza } from "./baza/polaczenie.ts";
import { idKlienta, idPlanu } from "./nazwy.ts";
import type { SeriaWykonana } from "./serie-wykonane.ts";
import { zWynikamiWidelek } from "./widelki-wyniki.ts";
import { katalog } from "../silnik/src/katalog.ts";
import { nastepnyCiezarWidelek, widelkiOdPoczatku } from "../silnik/src/widelki.ts";
import {
  bezPrzestawien, bezWpisowKlienta, naKlienta, odwrocMape, przeniesWpisyKlienta, przestaw, tenSamPlan,
  type MapaPozycji,
} from "./wersja-robocza.ts";

export { trenerDomyslny } from "./baza/polaczenie.ts";
export { idKlienta, idPlanu } from "./nazwy.ts";
/** Układ pustego planu mieszka w `uklad-planu.ts` — dzieli go z asystentem AI. */
export { LP_SLOTU, SLOTOW_W_DNIU, DNI_W_PLANIE, pustyPlan } from "./uklad-planu.ts";

/** Statusy planu — lista, bo serwer sprawdza je w locie na wejściu z sieci. */
export const STATUSY_PLANU = ["szkic", "wysłany", "zakończony"] as const;
export type StatusPlanu = (typeof STATUSY_PLANU)[number];

/** Co klient faktycznie zrobił — tego arkusz nie przechowuje w ogóle. */
export type Wykonanie = {
  positionId: string;
  tydzien: number;
  /** ISO — kiedy klient to odhaczył. */
  data: string;
  /**
   * Ćwiczenie, które klient wtedy faktycznie robił. Slot trzyma jedno
   * ćwiczenie na cały cykl, więc bez tego podmiana w środku przepisywała
   * przeszłość. `undefined` w starych wpisach znaczy „to, co stoi w slocie".
   */
  cwiczenieId?: string;
  /** Najcięższa z `serie` — z niej liczy się 1RM. */
  ciezarWykonany?: number;
  powtorzeniaWykonane?: number;
  /**
   * Wszystkie serie z tego treningu, po kolei. `undefined` we wpisach sprzed
   * wersji 6 bazy — znana jest wtedy tylko najcięższa para.
   */
  serie?: SeriaWykonana[];
  feedback?: "OK" | "za łatwe" | "za trudne";
};

/** Dzień oznaczony przez klienta jako zrobiony. */
export type UkonczonyDzien = {
  dzien: number;
  tydzien: number;
  data: string;
};

/** Wpis wagi ciała. Jeden na dzień — kolejny tego samego dnia nadpisuje poprzedni. */
export type PomiarWagi = {
  /** `RRRR-MM-DD`, nie ISO z godziną — waży się raz dziennie, nie co godzinę. */
  data: string;
  kg: number;
};

/**
 * Klient trenera. Trwa dłużej niż każdy z jego planów i to on jest właścicielem
 * linku dostępowego oraz wagi ciała.
 */
export type Klient = {
  trenerId: number;
  id: string;
  nazwa: string;
  utworzony: string;
  /**
   * Stały klucz dostępu. Kto ma link, ten widzi aktualny plan — bez hasła.
   * Przy kilkunastu klientach to proporcjonalne; przy setkach trzeba by kont.
   * Token da się unieważnić, gdy link wycieknie.
   */
  token?: string;
  /** Może dodawać nagrania przy ćwiczeniach (29.11.2026, włącznik w profilu). */
  nagrania?: boolean;
};

/** Plan razem z tym, czego silnik nie potrzebuje, a trener tak. */
export type ZapisanyPlan = {
  id: string;
  /** Właściciel. Dopisywany przy odczycie, żeby zapis wiedział, gdzie wrócić. */
  trenerId: number;
  klientId: string;
  /** Nazwa klienta — dołączana przy odczycie, wyłącznie do wyświetlania. */
  klient: string;
  wersja: number;
  status: StatusPlanu;
  dataStartu: string | null;
  utworzony: string;
  zmieniony: string;
  /** Plan z poprzedniego cyklu — do ostrzegania o powtórkach ćwiczeń. */
  poprzedniId?: string;
  wykonania?: Wykonanie[];
  ukonczoneDni?: UkonczonyDzien[];
  /**
   * Waga ciała klienta — **cała jego historia**, nie tylko z tego cyklu.
   * Tylko do odczytu: zapisuje się ją przez `zapiszWage`, bo należy do klienta,
   * a nie do sześciotygodniowego dokumentu planu.
   */
  waga?: PomiarWagi[];
  /** Moduł oddechowy — wynik testu TWOT i flaga przeciwwskazań. */
  oddech?: { twot: number | null; przeciwwskazania: boolean };
  /** Moduł biegowy — pięć pól z zakładki BIEG. */
  bieg?: DaneBiegowe;
  plan: Plan;
  /**
   * Wersja robocza (10.10.2026, `wersja-robocza.ts`): gdy zmiany trenera czekają
   * na zatwierdzenie — plan, który widzi klient, mapa przestawień ▲▼ i od kiedy
   * zmiany czekają. Tylko w odczycie dla trenera; zapis bierze ten stan z bazy.
   */
  wersjaKlienta?: { plan: Plan; pozycje: MapaPozycji; od: string };
  /**
   * Kiedy trener zresetował plan („↺ Resetuj plan”). Telefon porzuca lokalny
   * postęp treningu sprzed tej chwili, serwer — zaległe zapisy sprzed niej.
   */
  resetOd?: string;
  /** Kiedy klient sam zakończył cykl w aplikacji (23.11.2026). Pusto = nie on. */
  zakonczonyPrzezKlienta?: string;
  /**
   * Plan po angielsku (27.10.2026, schemat v14) — telefon klienta pokazuje
   * cały plan po angielsku. Brak = po polsku. Ustawia się przy linku dla
   * klienta (`ustawJezyk`), nie zapisem planu — zmiana języka nie jest
   * zmianą planu i nie czeka na zatwierdzenie. Nowy cykl przejmuje język.
   */
  jezyk?: "en";
  /** Tłumaczenia tekstów trenera, które widzi klient (rozgrzewka, polskie nazwy): polski → angielski. */
  tlumaczenia?: Record<string, string>;
  /**
   * Odczyt dla telefonu klienta: `plan` to wersja, którą klient widzi, a
   * pozycje wykonań — jego. Zapis takiego obiektu idzie jako zapis klienta.
   */
  widok?: "klient";
};

/** Kto czyta plan: trener (domyślnie) albo telefon klienta. */
export type Widok = "trener" | "klient";

/** Nowy klucz dostępu. 192 bity losowości — nie do zgadnięcia. */
export function nowyToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Zachowane pod starą nazwą — identyfikator planu to klient plus numer cyklu. */
export function nowyId(klient: string, wersja: number): string {
  return idPlanu(klient, wersja);
}

// ── klienci ──────────────────────────────────────────────────────────

type WierszKlienta = {
  trener_id: number; id: string; nazwa: string; utworzony: string; token: string | null;
  nagrania?: number | null;
};

function klientZWiersza(w: WierszKlienta): Klient {
  return {
    trenerId: w.trener_id,
    id: w.id,
    nazwa: w.nazwa,
    utworzony: w.utworzony,
    token: w.token ?? undefined,
    ...(w.nagrania ? { nagrania: true } : {}),
  };
}

/** Włącznik nagrań od klienta (29.11.2026) — osobno od zapisu klienta. */
export function ustawNagrania(trenerId: number, id: string, wlaczone: boolean): void {
  baza().prepare("UPDATE klient SET nagrania = ? WHERE trener_id = ? AND id = ?").run(wlaczone ? 1 : 0, trenerId, id);
}

export function listaKlientow(trenerId: number): Klient[] {
  const wiersze = baza().prepare(
    "SELECT * FROM klient WHERE trener_id = ? ORDER BY nazwa COLLATE NOCASE",
  ).all(trenerId) as WierszKlienta[];
  return wiersze.map(klientZWiersza);
}

export function wczytajKlienta(trenerId: number, id: string): Klient | null {
  const w = baza().prepare(
    "SELECT * FROM klient WHERE trener_id = ? AND id = ?",
  ).get(trenerId, id) as WierszKlienta | undefined;
  return w ? klientZWiersza(w) : null;
}

/**
 * Klient o tej nazwie albo nowy klient.
 *
 * Dopasowanie idzie po slugu, więc „Zofia K" i „zofia k." to ta sama osoba —
 * inaczej literówka przy zakładaniu planu rozdzielałaby historię na dwie.
 */
export function zapewnijKlienta(trenerId: number, nazwa: string): Klient {
  const id = idKlienta(nazwa);
  const istniejacy = wczytajKlienta(trenerId, id);
  if (istniejacy) return istniejacy;

  const utworzony = new Date().toISOString();
  baza().prepare(
    "INSERT INTO klient (trener_id, id, nazwa, utworzony, token) VALUES (?, ?, ?, ?, NULL)",
  ).run(trenerId, id, nazwa.trim(), utworzony);
  return { trenerId, id, nazwa: nazwa.trim(), utworzony };
}

export function zapiszKlienta(klient: Klient): Klient {
  baza().prepare(`
    INSERT INTO klient (trener_id, id, nazwa, utworzony, token)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (trener_id, id) DO UPDATE SET
      nazwa = excluded.nazwa, token = excluded.token
  `).run(
    klient.trenerId, klient.id, klient.nazwa,
    klient.utworzony || new Date().toISOString(), klient.token ?? null,
  );
  return klient;
}

/** Usuwa klienta razem ze wszystkimi jego planami — kaskada robi resztę. */
export function usunKlienta(trenerId: number, id: string): void {
  baza().prepare("DELETE FROM klient WHERE trener_id = ? AND id = ?").run(trenerId, id);
}

/**
 * Przenosi wszystko z jednego klienta na drugiego i kasuje źródłowego.
 *
 * Po co: literówka w nazwisku zakłada drugą osobę, a orientuje się to zwykle
 * po cyklu pracy — wtedy „usuń i wpisz od nowa" znaczy stratę wykonań, wagi
 * i historii. Scalenie zachowuje jedno i drugie.
 *
 * Token: jeśli cel nie ma linku, przejmuje link źródła — dzięki temu adres,
 * który klient ma w telefonie, działa dalej. Jeśli cel ma własny, zostaje jego,
 * a link źródła przestaje działać (i tak prowadziłby do usuniętego klienta).
 */
export function scalKlientow(trenerId: number, zrodloId: string, celId: string): {
  przeniesionePlany: number;
  przeniesionePomiary: number;
} {
  if (zrodloId === celId) throw new Error("Nie da się scalić klienta z samym sobą");

  const d = baza();
  const zrodlo = wczytajKlienta(trenerId, zrodloId);
  const cel = wczytajKlienta(trenerId, celId);
  if (!zrodlo) throw new Error("Nie ma takiego klienta do scalenia");
  if (!cel) throw new Error("Nie ma klienta docelowego");

  d.exec("BEGIN");
  try {
    // Token źródła przejmujemy tylko wtedy, gdy cel go nie ma — inaczej
    // unikalność w bazie odrzuciłaby zapis, a klient docelowy straciłby
    // link, którym już się posługuje.
    if (zrodlo.token && !cel.token) {
      d.prepare("UPDATE klient SET token = NULL WHERE trener_id = ? AND id = ?")
        .run(trenerId, zrodloId);
      d.prepare("UPDATE klient SET token = ? WHERE trener_id = ? AND id = ?")
        .run(zrodlo.token, trenerId, celId);
    }

    // Numery cykli przenoszonych planów idą dalej za tym, co cel już ma —
    // inaczej w kartotece stanęłyby obok siebie dwa „1.0" i nie dałoby się
    // powiedzieć, który był pierwszy. Identyfikatory zostają nietknięte,
    // więc łańcuch `poprzedni_id` się nie rozpada.
    const { najwyzsza } = d.prepare(
      "SELECT COALESCE(MAX(wersja), 0) AS najwyzsza FROM plan WHERE trener_id = ? AND klient_id = ?",
    ).get(trenerId, celId) as { najwyzsza: number };

    const doPrzeniesienia = d.prepare(
      "SELECT id FROM plan WHERE trener_id = ? AND klient_id = ? ORDER BY wersja, utworzony",
    ).all(trenerId, zrodloId) as { id: string }[];

    const przenies = d.prepare(
      "UPDATE plan SET klient_id = ?, wersja = ? WHERE trener_id = ? AND id = ?",
    );
    for (const [i, plan] of doPrzeniesienia.entries()) {
      przenies.run(celId, najwyzsza + i + 1, trenerId, plan.id);
    }
    const plany = { changes: doPrzeniesienia.length };

    // Pomiar z tego samego dnia u obu klientów: zostaje ten, który cel ma już
    // u siebie. Waga to jedna liczba na dzień i nie da się jej scalić inaczej.
    const pomiary = d.prepare(`
      INSERT OR IGNORE INTO pomiar_wagi (trener_id, klient_id, data, kg)
      SELECT trener_id, ?, data, kg FROM pomiar_wagi WHERE trener_id = ? AND klient_id = ?
    `).run(celId, trenerId, zrodloId);

    // Analizy biegu (05.12.2026) idą za klientem — inaczej kaskada skasowałaby je razem ze źródłem.
    d.prepare("UPDATE analiza_biegu SET klient_id = ? WHERE trener_id = ? AND klient_id = ?").run(celId, trenerId, zrodloId);

    d.prepare("DELETE FROM klient WHERE trener_id = ? AND id = ?").run(trenerId, zrodloId);
    d.exec("COMMIT");

    return {
      przeniesionePlany: Number(plany.changes),
      przeniesionePomiary: Number(pomiary.changes),
    };
  } catch (blad) {
    d.exec("ROLLBACK");
    throw blad;
  }
}

/**
 * Klient po kluczu dostępu. `null`, gdy token nieznany.
 * Szuka po wszystkich trenerach — klient nie wie, czyim jest klientem.
 */
export function klientPoTokenie(token: string): Klient | null {
  if (!token || token.length < 16) return null;
  const w = baza().prepare("SELECT * FROM klient WHERE token = ?").get(token) as WierszKlienta | undefined;
  return w ? klientZWiersza(w) : null;
}

// ── odczyt planów ────────────────────────────────────────────────────

type WierszPlanu = {
  trener_id: number;
  id: string;
  klient_id: string;
  klient: string;
  wersja: number;
  status: StatusPlanu;
  data_startu: string | null;
  utworzony: string;
  zmieniony: string;
  poprzedni_id: string | null;
  oddech_json: string | null;
  bieg_json: string | null;
  plan_json: string;
  plan_klienta_json: string | null;
  pozycje_klienta_json: string | null;
  zmiany_od: string | null;
  reset_od: string | null;
  zakonczony_przez_klienta: string | null;
  jezyk: string | null;
  tlumaczenia_json: string | null;
};

/** Plany zawsze czytamy razem z nazwą klienta — bez niej nie ma czego pokazać. */
const WYBOR_PLANU = `
  SELECT p.*, k.nazwa AS klient
    FROM plan p
    JOIN klient k ON k.trener_id = p.trener_id AND k.id = p.klient_id
`;

/**
 * Serie z kolumny `serie_json`. Uszkodzony wpis to `undefined`, nie wyjątek:
 * jedna zepsuta komórka nie może zabrać trenerowi całego planu — zostaje
 * wtedy najcięższa para, jak we wpisach sprzed wersji 6.
 */
function odczytajSerie(json: string | null): SeriaWykonana[] | undefined {
  if (!json) return undefined;
  try {
    const serie = JSON.parse(json);
    return Array.isArray(serie) ? serie : undefined;
  } catch {
    return undefined;
  }
}

/** Wiersz z bazy → obiekt, którego oczekuje reszta aplikacji. */
function zWiersza(w: WierszPlanu, widok: Widok = "trener"): ZapisanyPlan {
  const d = baza();
  const mapa: MapaPozycji = w.pozycje_klienta_json ? JSON.parse(w.pozycje_klienta_json) : {};
  const wersjaKlienta = w.plan_klienta_json
    ? { plan: JSON.parse(w.plan_klienta_json) as Plan, pozycje: mapa, od: w.zmiany_od ?? w.zmieniony }
    : undefined;
  const dlaKlienta = widok === "klient";
  const wykonania = d.prepare(
    `SELECT position_id, tydzien, data, cwiczenie_id, ciezar_wykonany,
            powtorzenia_wykonane, serie_json, feedback
       FROM wykonanie WHERE trener_id = ? AND plan_id = ? ORDER BY data`,
  ).all(w.trener_id, w.id) as {
    position_id: string; tydzien: number; data: string; cwiczenie_id: string | null;
    ciezar_wykonany: number | null; powtorzenia_wykonane: number | null;
    serie_json: string | null; feedback: Wykonanie["feedback"] | null;
  }[];

  // Wiersze z `node:sqlite` mają pusty prototyp — przepisujemy je na zwykłe
  // obiekty, żeby `JSON.stringify` i porównania w testach zachowywały się
  // tak samo jak dla danych z pamięci.
  const ukonczoneDni = (d.prepare(
    `SELECT dzien, tydzien, data FROM ukonczony_dzien
      WHERE trener_id = ? AND plan_id = ? ORDER BY tydzien, dzien`,
  ).all(w.trener_id, w.id) as UkonczonyDzien[])
    .map((x) => ({ dzien: x.dzien, tydzien: x.tydzien, data: x.data }));

  return {
    id: w.id,
    trenerId: w.trener_id,
    klientId: w.klient_id,
    klient: w.klient,
    wersja: w.wersja,
    status: w.status,
    dataStartu: w.data_startu,
    utworzony: w.utworzony,
    zmieniony: w.zmieniony,
    poprzedniId: w.poprzedni_id ?? undefined,
    wykonania: wykonania.map((x) => ({
      // W bazie pozycje planu trenera; klient przy czekających zmianach widzi swoje.
      positionId: dlaKlienta ? naKlienta(mapa, x.position_id) : x.position_id,
      tydzien: x.tydzien,
      data: x.data,
      cwiczenieId: x.cwiczenie_id ?? undefined,
      ciezarWykonany: x.ciezar_wykonany ?? undefined,
      powtorzeniaWykonane: x.powtorzenia_wykonane ?? undefined,
      // Klucz tylko wtedy, gdy serie są — wpis sprzed wersji 6 ma wrócić
      // dokładnie taki, jaki był, a nie z doklejonym pustym polem.
      ...(x.serie_json ? { serie: odczytajSerie(x.serie_json) } : {}),
      feedback: x.feedback ?? undefined,
    })),
    ukonczoneDni,
    // Cała historia klienta, nie wycinek z tego cyklu.
    waga: wagaKlienta(w.trener_id, w.klient_id),
    oddech: w.oddech_json ? JSON.parse(w.oddech_json) : undefined,
    bieg: w.bieg_json ? JSON.parse(w.bieg_json) : undefined,
    plan: dlaKlienta && wersjaKlienta ? wersjaKlienta.plan : JSON.parse(w.plan_json) as Plan,
    ...(w.reset_od ? { resetOd: w.reset_od } : {}),
    ...(w.zakonczony_przez_klienta ? { zakonczonyPrzezKlienta: w.zakonczony_przez_klienta } : {}),
    ...(w.jezyk === "en" ? { jezyk: "en" as const } : {}),
    ...(w.tlumaczenia_json ? { tlumaczenia: JSON.parse(w.tlumaczenia_json) as Record<string, string> } : {}),
    ...(dlaKlienta ? { widok: "klient" as const } : wersjaKlienta ? { wersjaKlienta } : {}),
  };
}

export function lista(trenerId: number): ZapisanyPlan[] {
  const wiersze = baza().prepare(
    `${WYBOR_PLANU} WHERE p.trener_id = ? ORDER BY p.zmieniony DESC`,
  ).all(trenerId) as WierszPlanu[];
  return wiersze.map(zWiersza);
}

export function wczytaj(trenerId: number, id: string, widok: Widok = "trener"): ZapisanyPlan | null {
  const w = baza().prepare(
    `${WYBOR_PLANU} WHERE p.trener_id = ? AND p.id = ?`,
  ).get(trenerId, id) as WierszPlanu | undefined;
  return w ? zWiersza(w, widok) : null;
}

/** Wszystkie cykle klienta, od najstarszego. To jest jego historia. */
export function planyKlienta(trenerId: number, klientId: string, widok: Widok = "trener"): ZapisanyPlan[] {
  const wiersze = baza().prepare(
    `${WYBOR_PLANU} WHERE p.trener_id = ? AND p.klient_id = ? ORDER BY p.wersja`,
  ).all(trenerId, klientId) as WierszPlanu[];
  return wiersze.map((w) => zWiersza(w, widok));
}

/**
 * Plan, który klient widzi po otwarciu swojego linku.
 *
 * Najnowszy wysłany; gdy takiego nie ma — najnowszy zakończony. Szkiców klient
 * nie widzi nigdy: plan w trakcie układania to nie jest coś, po czym można
 * trenować, a link jest stały i działa cały czas.
 */
export function aktywnyPlan(trenerId: number, klientId: string, widok: Widok = "trener"): ZapisanyPlan | null {
  // Cykl, w którym klient **już pracuje**, a który wrócił do szkicu — bo trener
  // otworzył go, żeby poprawić. Wtedy nie wolno cofnąć telefonu do poprzedniego
  // cyklu: klient zobaczyłby stary plan ze starymi ciężarami i wziąłby go za
  // dzisiejszy trening. Lepiej powiedzieć „plan w przygotowaniu" — aplikacja
  // pokazuje przy tym ostatnią wersję, którą ma u siebie.
  //
  // Szkic bez ani jednego wpisu klienta to co innego: zwykły następny cykl,
  // szykowany, gdy klient kończy poprzedni. Ten ma się nie liczyć.
  const wPrzygotowaniu = baza().prepare(`
    SELECT 1
      FROM plan p
     WHERE p.trener_id = ? AND p.klient_id = ? AND p.status = 'szkic'
       AND p.wersja > COALESCE((SELECT MAX(w.wersja) FROM plan w
                                 WHERE w.trener_id = p.trener_id
                                   AND w.klient_id = p.klient_id
                                   AND w.status IN ('wysłany', 'zakończony')), 0)
       AND (EXISTS (SELECT 1 FROM wykonanie x
                     WHERE x.trener_id = p.trener_id AND x.plan_id = p.id)
         OR EXISTS (SELECT 1 FROM ukonczony_dzien u
                     WHERE u.trener_id = p.trener_id AND u.plan_id = p.id))
     LIMIT 1
  `).get(trenerId, klientId);
  if (wPrzygotowaniu) return null;

  const w = baza().prepare(`
    ${WYBOR_PLANU}
     WHERE p.trener_id = ? AND p.klient_id = ? AND p.status IN ('wysłany', 'zakończony')
     ORDER BY CASE p.status WHEN 'wysłany' THEN 0 ELSE 1 END, p.wersja DESC
     LIMIT 1
  `).get(trenerId, klientId) as WierszPlanu | undefined;
  return w ? zWiersza(w, widok) : null;
}

// ── zapis ────────────────────────────────────────────────────────────

/**
 * Zapisuje plan w całości: nagłówek, dokument planu i wpisy klienta.
 *
 * Wszystko w jednej transakcji. Bez tego przerwany zapis mógłby zostawić plan
 * z nowymi ćwiczeniami, ale ze starymi odczuciami — a to są liczby, które
 * potem lecą na sztangę.
 *
 * Wagi nie dotyka: należy do klienta, nie do planu. Od niej jest `zapiszWage`.
 */
export type OpcjeZapisu = {
  /** ▲▼: pozycje, których treść trener właśnie zamienił — do mapy wersji klienta. */
  przestawienie?: [string, string];
  /** Koniec czekania: „zatwierdz” — klient widzi plan trenera, „odrzuc” — plan wraca do wersji klienta. */
  wersjaKlienta?: "zatwierdz" | "odrzuc";
  /** „Resetuj plan”: widełki włączone albo wyłączone w trakcie cyklu obejmują go od T1 (26.12.2026). */
  reset?: boolean;
};

export function zapisz(zapisany: ZapisanyPlan, opcje: OpcjeZapisu = {}): ZapisanyPlan {
  const d = baza();
  const teraz = new Date().toISOString();

  // Do kogo należy ten plan.
  //
  // Pierwszeństwo ma `klientId`, jeśli taki klient istnieje — dzięki temu
  // zmiana nazwy („Zofia K" → „Zofia Kowal") nie rozszczepia historii
  // na dwóch klientów przy najbliższym zapisie. Gdy identyfikatora nie ma
  // albo nie wskazuje na nikogo, decyduje nazwa i klient powstaje.
  const klient = (zapisany.klientId ? wczytajKlienta(zapisany.trenerId, zapisany.klientId) : null)
    ?? zapewnijKlienta(zapisany.trenerId, zapisany.klient || zapisany.klientId);

  const pelny: ZapisanyPlan = {
    ...zapisany,
    // Wyniki przy widełkach zawsze z historii treningów (`widelki-wyniki.ts`).
    plan: zWynikamiWidelek(zapisany.plan, zapisany.wykonania ?? []),
    klientId: klient.id,
    klient: klient.nazwa,
    utworzony: zapisany.utworzony || teraz,
    zmieniony: teraz,
  };

  d.exec("BEGIN");
  try {
    // ── wersja robocza (`wersja-robocza.ts`) ──────────────────────────
    const byl = d.prepare(`
      SELECT status, plan_json, plan_klienta_json, pozycje_klienta_json, zmiany_od
        FROM plan WHERE trener_id = ? AND id = ?
    `).get(pelny.trenerId, pelny.id) as Pick<WierszPlanu,
      "status" | "plan_json" | "plan_klienta_json" | "pozycje_klienta_json" | "zmiany_od"> | undefined;
    let planTrenera = pelny.plan;
    let planKlienta: Plan | null = byl?.plan_klienta_json ? JSON.parse(byl.plan_klienta_json) : null;
    let mapa: MapaPozycji = byl?.pozycje_klienta_json ? JSON.parse(byl.pozycje_klienta_json) : {};
    let zmianyOd = byl?.zmiany_od ?? null;
    let wykonania = pelny.wykonania ?? [];

    if (zapisany.widok === "klient") {
      // Zapis z telefonu: do wersji, którą klient widzi — i to samo do planu
      // trenera, żeby trener widział oceny przy pracy, a zatwierdzenie ich nie zgubiło.
      if (planKlienta && byl) {
        const naTrenera = odwrocMape(mapa);
        planTrenera = przeniesWpisyKlienta(planKlienta, pelny.plan, JSON.parse(byl.plan_json),
          (pozycja) => naTrenera[pozycja] ?? pozycja);
        planKlienta = pelny.plan;
        wykonania = wykonania.map((w) => ({ ...w, positionId: naTrenera[w.positionId] ?? w.positionId }));
      }
    } else if (opcje.wersjaKlienta) {
      planKlienta = null;
    } else {
      // Zapis trenera. Plan, który klient już ma (wysłany albo zakończony),
      // zmienia się dopiero po zatwierdzeniu — pierwsza zmiana odkłada kopię.
      const uKlienta = byl && byl.status !== "szkic";
      if (!planKlienta && uKlienta && !tenSamPlan(pelny.plan, JSON.parse(byl.plan_json))) {
        planKlienta = JSON.parse(byl.plan_json);
        mapa = {};
        zmianyOd = teraz;
      }
      if (planKlienta && opcje.przestawienie) mapa = przestaw(mapa, ...opcje.przestawienie);
      // Szkic klient i tak nie widzi — cofnięcie do szkicu kończy czekanie
      // (jak dotąd: poprawki w szkicu, potem „wysłany” pokazuje wszystko).
      // A gdy trener cofnął wszystkie zmiany, nie ma na co czekać.
      if (planKlienta && (pelny.status === "szkic"
        || (bezPrzestawien(mapa) && tenSamPlan(planKlienta, planTrenera)))) {
        planKlienta = null;
      }
    }
    if (!planKlienta) { mapa = {}; zmianyOd = null; }
    if (opcje.reset) {
      const odT1 = (p: Plan): Plan => ({ ...p, sloty: p.sloty.map((s) => widelkiOdPoczatku(s, p)) });
      planTrenera = odT1(planTrenera);
      if (planKlienta) planKlienta = odT1(planKlienta);
      // Wyłączone widełki znikają przy resecie z obu wersji — mogły być jedyną różnicą.
      if (planKlienta && bezPrzestawien(mapa) && tenSamPlan(planKlienta, planTrenera)) { planKlienta = null; mapa = {}; zmianyOd = null; }
    }
    // Obie wersje widzą te same treningi; wykonania mają pozycje trenera.
    planTrenera = zWynikamiWidelek(planTrenera, wykonania);
    if (planKlienta) {
      planKlienta = zWynikamiWidelek(planKlienta,
        wykonania.map((w) => ({ ...w, positionId: naKlienta(mapa, w.positionId) })));
    }

    d.prepare(`
      INSERT INTO plan (trener_id, id, klient_id, wersja, status, data_startu,
                        utworzony, zmieniony, poprzedni_id,
                        oddech_json, bieg_json, plan_json,
                        plan_klienta_json, pozycje_klienta_json, zmiany_od, reset_od,
                        jezyk, tlumaczenia_json, zakonczony_przez_klienta)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (trener_id, id) DO UPDATE SET
        klient_id = excluded.klient_id, wersja = excluded.wersja, status = excluded.status,
        data_startu = excluded.data_startu, zmieniony = excluded.zmieniony,
        poprzedni_id = excluded.poprzedni_id,
        oddech_json = excluded.oddech_json, bieg_json = excluded.bieg_json,
        plan_json = excluded.plan_json,
        plan_klienta_json = excluded.plan_klienta_json,
        pozycje_klienta_json = excluded.pozycje_klienta_json,
        zmiany_od = excluded.zmiany_od,
        -- Obiekt bez znacznika (zbudowany od nowa) nie gasi resetu z bazy.
        reset_od = COALESCE(excluded.reset_od, plan.reset_od),
        -- Tylko przy zakończonym: powrót do „wysłany” albo „szkic” gasi znacznik.
        zakonczony_przez_klienta = CASE WHEN excluded.status = 'zakończony'
          THEN COALESCE(excluded.zakonczony_przez_klienta, plan.zakonczony_przez_klienta) ELSE NULL END
        -- Język i tłumaczenia tylko przy nowym planie (np. kopia na nowy cykl);
        -- potem zmienia je wyłącznie ustawJezyk.
    `).run(
      pelny.trenerId, pelny.id, pelny.klientId, pelny.wersja, pelny.status,
      pelny.dataStartu, pelny.utworzony, pelny.zmieniony,
      pelny.poprzedniId ?? null,
      pelny.oddech ? JSON.stringify(pelny.oddech) : null,
      pelny.bieg ? JSON.stringify(pelny.bieg) : null,
      JSON.stringify(planTrenera),
      planKlienta ? JSON.stringify(planKlienta) : null,
      planKlienta && !bezPrzestawien(mapa) ? JSON.stringify(mapa) : null,
      planKlienta ? zmianyOd : null,
      pelny.resetOd ?? null,
      pelny.jezyk ?? null,
      pelny.tlumaczenia ? JSON.stringify(pelny.tlumaczenia) : null,
      pelny.status === "zakończony" ? pelny.zakonczonyPrzezKlienta ?? null : null,
    );

    // Wpisy klienta podmieniamy w całości — lista w obiekcie jest źródłem prawdy.
    d.prepare("DELETE FROM wykonanie WHERE trener_id = ? AND plan_id = ?").run(pelny.trenerId, pelny.id);
    const wstawWykonanie = d.prepare(`
      INSERT INTO wykonanie (trener_id, plan_id, position_id, tydzien, data,
                             cwiczenie_id, ciezar_wykonany, powtorzenia_wykonane,
                             serie_json, feedback)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const w of wykonania) {
      wstawWykonanie.run(
        pelny.trenerId, pelny.id, w.positionId, w.tydzien, w.data,
        w.cwiczenieId ?? null,
        w.ciezarWykonany ?? null, w.powtorzeniaWykonane ?? null,
        w.serie ? JSON.stringify(w.serie) : null,
        w.feedback ?? null,
      );
    }

    d.prepare("DELETE FROM ukonczony_dzien WHERE trener_id = ? AND plan_id = ?").run(pelny.trenerId, pelny.id);
    const wstawDzien = d.prepare(
      "INSERT INTO ukonczony_dzien (trener_id, plan_id, tydzien, dzien, data) VALUES (?, ?, ?, ?, ?)",
    );
    for (const u of pelny.ukonczoneDni ?? []) {
      wstawDzien.run(pelny.trenerId, pelny.id, u.tydzien, u.dzien, u.data);
    }

    d.exec("COMMIT");
  } catch (blad) {
    d.exec("ROLLBACK");
    throw blad;
  }

  // Świeży odczyt w tym samym widoku, w którym przyszedł zapis — z wersją
  // klienta i mapą pozycji takimi, jakie właśnie trafiły do bazy.
  return wczytaj(pelny.trenerId, pelny.id, zapisany.widok === "klient" ? "klient" : "trener")
    ?? { ...pelny, waga: wagaKlienta(pelny.trenerId, pelny.klientId) };
}

/**
 * „Resetuj plan” (10.10.2026): klient zaczyna ten cykl od pierwszego treningu.
 *
 * Znikają wpisy klienta z tego cyklu — wykonania, ukończone dni, oceny, jego
 * ciężary i TOP SETY, 1RM wyliczone z jego treningu — w obu wersjach planu,
 * jeśli zmiany trenera czekają na zatwierdzenie (te zmiany dalej czekają).
 * Zapis idzie jako zapis klienta: to jego dane, a `przeniesWpisyKlienta`
 * przepisze ich usunięcie na plan trenera. Waga klienta zostaje — należy do
 * niego, nie do cyklu. `dataStartu` — nowa data startu, gdy trener ją podał.
 */
export function resetujPostep(
  trenerId: number, id: string, dataStartu?: string | null,
): ZapisanyPlan | null {
  const uKlienta = wczytaj(trenerId, id, "klient");
  if (!uKlienta) return null;
  zapisz({
    ...uKlienta,
    plan: bezWpisowKlienta(uKlienta.plan),
    wykonania: [],
    ukonczoneDni: [],
    // Telefon trzyma postęp treningu u siebie — ten znacznik każe go porzucić.
    resetOd: new Date().toISOString(),
    ...(dataStartu !== undefined ? { dataStartu } : {}),
  }, { reset: true });
  return wczytaj(trenerId, id);
}

/** Zatwierdzenie zmian trenera: klient widzi odtąd plan trenera. */
export function zatwierdzZmiany(zapisany: ZapisanyPlan): ZapisanyPlan {
  return zapisz({ ...zapisany, widok: undefined }, { wersjaKlienta: "zatwierdz" });
}

/**
 * Odrzucenie zmian trenera: plan wraca do wersji, którą widzi klient — razem
 * z tym, co klient w międzyczasie wpisał. Wykonania wracają na pozycje klienta.
 */
export function odrzucZmiany(zapisany: ZapisanyPlan): ZapisanyPlan {
  const w = zapisany.wersjaKlienta;
  if (!w) return zapisany;
  return zapisz({
    ...zapisany,
    widok: undefined,
    plan: w.plan,
    wykonania: (zapisany.wykonania ?? []).map((x) => ({ ...x, positionId: naKlienta(w.pozycje, x.positionId) })),
  }, { wersjaKlienta: "odrzuc" });
}

export function usun(trenerId: number, id: string): void {
  baza().prepare("DELETE FROM plan WHERE trener_id = ? AND id = ?").run(trenerId, id);
}

// ── waga ciała ───────────────────────────────────────────────────────

export function wagaKlienta(trenerId: number, klientId: string): PomiarWagi[] {
  return (baza().prepare(
    "SELECT data, kg FROM pomiar_wagi WHERE trener_id = ? AND klient_id = ? ORDER BY data",
  ).all(trenerId, klientId) as PomiarWagi[])
    .map((x) => ({ data: x.data, kg: x.kg }));
}

/**
 * Język planu i tłumaczenia tekstów trenera (27.10.2026). Osobno od `zapisz`:
 * zmiana języka nie zmienia planu, więc nie odkłada wersji roboczej ani nie
 * rusza znacznika zmiany. `false` — nie ma takiego planu.
 */
export function ustawJezyk(
  trenerId: number, id: string, jezyk: "pl" | "en", tlumaczenia: Record<string, string>,
): boolean {
  const wynik = baza().prepare("UPDATE plan SET jezyk = ?, tlumaczenia_json = ? WHERE trener_id = ? AND id = ?")
    .run(jezyk === "en" ? "en" : null, Object.keys(tlumaczenia).length ? JSON.stringify(tlumaczenia) : null, trenerId, id);
  return Number(wynik.changes) > 0;
}

/**
 * Nazwa planu (06.11.2026, trener: „dodasz mi możliwość edytowania nazwy
 * planu?”). Pole `tytul` w planie trenera i w wersji, którą widzi klient —
 * naraz, bez wersji roboczej: nazwa to opis dla trenera, nie zmiana treningu,
 * więc nie czeka na „Zatwierdź”.
 */
export function ustawNazwePlanu(trenerId: number, id: string, nazwa: string): boolean {
  // Pusta nazwa — pole znika (`json_remove`), plan wygląda jak przed nazwą.
  const wynik = baza().prepare(nazwa ? `
    UPDATE plan SET plan_json = json_set(plan_json, '$.tytul', ?1),
      plan_klienta_json = CASE WHEN plan_klienta_json IS NULL THEN NULL
        ELSE json_set(plan_klienta_json, '$.tytul', ?1) END
     WHERE trener_id = ?2 AND id = ?3
  ` : `
    UPDATE plan SET plan_json = json_remove(plan_json, '$.tytul'),
      plan_klienta_json = CASE WHEN plan_klienta_json IS NULL THEN NULL
        ELSE json_remove(plan_klienta_json, '$.tytul') END
     WHERE trener_id = ?2 AND id = ?3
  `).run(nazwa || null, trenerId, id);
  return Number(wynik.changes) > 0;
}

/**
 * Jeden pomiar. `kg <= 0` kasuje wpis z tego dnia — tak klient poprawia pomyłkę.
 * Wpis dopisuje się pojedynczo, nie przez podmianę całej listy: historia wagi
 * bywa dłuższa niż rok i nie ma powodu przepisywać jej przy każdym ważeniu.
 */
export function zapiszWage(trenerId: number, klientId: string, data: string, kg: number): void {
  const d = baza();
  if (!(kg > 0)) {
    d.prepare("DELETE FROM pomiar_wagi WHERE trener_id = ? AND klient_id = ? AND data = ?")
      .run(trenerId, klientId, data);
    return;
  }
  d.prepare(`
    INSERT INTO pomiar_wagi (trener_id, klient_id, data, kg) VALUES (?, ?, ?, ?)
    ON CONFLICT (trener_id, klient_id, data) DO UPDATE SET kg = excluded.kg
  `).run(trenerId, klientId, data, kg);
}

/** Dłużej telefon nie trzyma zapisów, które kiedyś dotarły. */
const DNI_PAMIECI_ZAPISOW = 90;

/** Czy zapis z telefonu o tym numerze już przyjęliśmy (`serwer.ts`, `idZapisu`). */
export function zapisJuzPrzyjety(trenerId: number, klientId: string, id: string): boolean {
  return baza().prepare("SELECT 1 FROM zapis_z_telefonu WHERE trener_id = ? AND klient_id = ? AND id = ?")
    .get(trenerId, klientId, id) !== undefined;
}

export function zapamietajZapis(trenerId: number, klientId: string, id: string): void {
  const d = baza();
  d.prepare("INSERT OR IGNORE INTO zapis_z_telefonu (trener_id, klient_id, id, data) VALUES (?, ?, ?, ?)")
    .run(trenerId, klientId, id, new Date().toISOString());
  d.prepare("DELETE FROM zapis_z_telefonu WHERE trener_id = ? AND klient_id = ? AND data < ?")
    .run(trenerId, klientId, new Date(Date.now() - DNI_PAMIECI_ZAPISOW * 86_400_000).toISOString());
}

// ── pomocnicze dla konsoli ───────────────────────────────────────────

/**
 * Ćwiczenia z poprzedniego cyklu klienta — wejście dla walidatora powtórek.
 * Tego arkusz nie potrafi: wymagałoby otwierania starych plików ręcznie.
 */
export function cwiczeniaZPoprzedniegoCyklu(zapisany: ZapisanyPlan): string[] {
  if (!zapisany.poprzedniId) return [];
  const poprzedni = wczytaj(zapisany.trenerId, zapisany.poprzedniId);
  if (!poprzedni) return [];
  return poprzedni.plan.sloty
    .map((s) => s.cwiczenieId)
    .filter((id): id is string => id !== null);
}

/**
 * Kopia planu jako nowa wersja dla tego samego klienta.
 *
 * Dobór ćwiczeń, serie, powtórzenia i RPE zostają — to punkt wyjścia, nie kopia
 * pod klucz. Znikają odczucia klienta: należą do wykonanego cyklu, a nowy
 * zaczyna się od mnożnika 1.
 *
 * Nowy plan wskazuje poprzedni, więc od razu działa ostrzeżenie o powtórkach.
 */
/**
 * Wyniki z tygodnia maksów jako serie maksymalne nowego cyklu.
 *
 * Jedno powtórzenie na RPE 10 **jest** serią maksymalną — najczystszą, jaką
 * klient może zrobić. Dlatego wchodzi wprost, a nie jako propozycja do
 * przyjęcia: szacunek z serii roboczych nie ma z nią czego porównywać.
 * Seria ponad tabelę (więcej niż 15 powtórzeń) nic by nie policzyła.
 */
export function serieZTygodniaMaksow(zrodlo: ZapisanyPlan): SeriaMaksymalna[] {
  if (!zrodlo.plan.tydzienMaksow) return [];
  return (zrodlo.wykonania ?? [])
    .filter((w) => w.tydzien === TYDZIEN_MAKSOW && w.cwiczenieId
      && w.ciezarWykonany && w.powtorzeniaWykonane && w.powtorzeniaWykonane <= POWT_MAX)
    .map((w) => ({
      cwiczenieId: w.cwiczenieId!,
      ciezar: w.ciezarWykonany!,
      powtorzenia: w.powtorzeniaWykonane!,
      zTygodniaMaksow: zrodlo.wersja,
    }));
}

/** Widełki w nowym cyklu: od T1, z ciężarem, który wyszedł po ostatnim tygodniu (26.12.2026). */
function widelkiNaNowyCykl(slot: Plan["sloty"][number], plan: Plan): Plan["sloty"][number] {
  const cwiczenie = slot.widelki && slot.cwiczenieId ? katalog.poId(slot.cwiczenieId) : null;
  return cwiczenie ? widelkiOdPoczatku(slot, plan, nastepnyCiezarWidelek(slot, cwiczenie, plan) ?? undefined) : slot;
}

export function kopiaJakoNowaWersja(zrodlo: ZapisanyPlan, wersja: number): ZapisanyPlan {
  const zMaksow = serieZTygodniaMaksow(zrodlo);
  return {
    id: idPlanu(zrodlo.klient, wersja),
    trenerId: zrodlo.trenerId,
    klientId: zrodlo.klientId,
    klient: zrodlo.klient,
    wersja,
    status: "szkic",
    dataStartu: null,
    utworzony: "",
    zmieniony: "",
    poprzedniId: zrodlo.id,
    // Klient po angielsku zostaje po angielsku — z tłumaczeniami rozgrzewki.
    ...(zrodlo.jezyk ? { jezyk: zrodlo.jezyk } : {}),
    ...(zrodlo.tlumaczenia ? { tlumaczenia: zrodlo.tlumaczenia } : {}),
    plan: {
      ...zrodlo.plan,
      serieMaksymalne: [
        ...zrodlo.plan.serieMaksymalne
          .filter((s) => !zMaksow.some((m) => m.cwiczenieId === s.cwiczenieId))
          // 1RM z serii roboczej (17.10.2026) wchodzi do nowego cyklu jako
          // zwykłe 1RM: bez tygodni sprzed zmiany i bez opisu treningu, który
          // należał do starego cyklu — inaczej seria z T1 nowego cyklu w tym
          // samym miejscu poprawiałaby wpis tamtego.
          .map(({ wczesniej, kalibracja, zastapionaKalibracja, ...s }) => s),
        ...zMaksow,
      ],
      sloty: zrodlo.plan.sloty.map((slot) => ({
        ...widelkiNaNowyCykl(slot, zrodlo.plan),
        tygodnie: Object.fromEntries(
          Object.entries(widelkiNaNowyCykl(slot, zrodlo.plan).tygodnie ?? {}).map(([tydzien, parametry]) => {
            const { feedback, ciezarOverride, ciezarKlienta, topSetKlienta, sygnalCiezaru, wliczoneW1RM, wynikWidelek, ...reszta } = parametry ?? {};
            return [tydzien, reszta];
          }),
        ),
      })),
    },
  };
}
