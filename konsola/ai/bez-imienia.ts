/**
 * Imię klienta nie wychodzi do AI (25.12.2026).
 *
 * Zasada była od początku, ale pilnowała jej tylko konstrukcja zapytań: do
 * wiadomości nikt nie dopisywał nazwiska z kartoteki. Trener za to wpisuje je
 * sam — „Jan, pilnuj kolana” w uwadze do ćwiczenia szło do tłumaczenia słowo
 * w słowo. Dlatego przed wysłaniem imię i nazwisko zamieniają się w znacznik,
 * a w odpowiedzi, którą widzi trener, imię wraca.
 *
 * Odmiana jest przybliżona (Janowi, Zofii, Markiem, Kowalskiego) i dotyczy
 * tylko tego, co da się rozpoznać po pisowni. Zdrobnień („Zosia” u Zofii) nie
 * zna. Człony krótsze niż trzy litery („Zofia K”) zostają: pojedyncza litera
 * nikogo nie wskazuje, a w planie znaczy co innego.
 */
export const ZNACZNIK = "[KLIENT]";

const NAJKROTSZY = 3;
/** Trener pisze też bez ogonków: „Lukasz” to Łukasz. */
const BEZ_OGONKA: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
const wzor = (tekst: string) => [...tekst.toLowerCase()]
  .map((z) => (BEZ_OGONKA[z] ? `[${z}${BEZ_OGONKA[z]}]` : z.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");

/** Miękka końcówka: Marta → Marcie, Magda → Magdzie, Piotr → Piotrze, Michał → Michale. */
const ZMIEKCZENIA: [string, string][] = [["ch", "sz"], ["st", "ści"], ["t", "ci"], ["d", "dzi"], ["r", "rz"], ["ł", "l"], ["k", "c"], ["g", "dz"]];
function zmiekczone(temat: string): string[] {
  const z = ZMIEKCZENIA.find(([koniec]) => temat.endsWith(koniec));
  return z ? [wzor(`${temat.slice(0, -z[0].length)}${z[1]}e`)] : [];
}

/** Formy, w których człon nazwiska stoi w zdaniu — jako wzorce, razem z mianownikiem. */
function odmiany(czlon: string): string[] {
  const c = czlon.toLowerCase();
  const bez = (ile: number) => c.slice(0, -ile);
  if (/[sc]ki$/.test(c)) return [`${wzor(bez(1))}(?:i|iego|iemu|im|a|iej|[ąa]|ich|imi)`];
  if (/[^aeiouyąęó]y$/.test(c)) return [`${wzor(bez(1))}(?:y|ego|emu|ym|a|ej|[ąa]|ych|ymi)`];
  if (c.endsWith("a")) return [`${wzor(bez(1))}(?:a|y|i|[ęe]|[ąa]|o|u|ie|iej)`, ...zmiekczone(bez(1))];
  if (c.endsWith("ek")) return [wzor(c), `${wzor(bez(2))}k(?:a|owi|iem|u)`];
  if (c.endsWith("eł")) return [wzor(c), `${wzor(bez(2))}(?:[łl](?:a|owi|em)|le)`];
  if (/[aeiouyąęó]$/.test(c)) return [wzor(c)];
  return [`${wzor(c)}(?:a|owi|em|iem|ie|u|e)?`, ...zmiekczone(c)];
}

const PRZED = "(?<![\\p{L}\\p{N}])";
const PO = "(?![\\p{L}\\p{N}])";
const wielka = (s: string) => s[0] !== s[0]!.toLowerCase();

export type Imie = {
  /** Imię i nazwisko → znacznik. */
  ukryj: (tekst: string) => string;
  /** Znacznik → imię, w każdym napisie w środku `dane`. */
  przywroc: <T>(dane: T) => T;
};

export function imieKlienta(klient: string): Imie {
  const czlony = klient.split(/[^\p{L}\p{N}]+/u).filter((c) => [...c].length >= NAJKROTSZY);
  const imie = czlony[0];
  if (!imie) return { ukryj: (t) => t, przywroc: (d) => d };

  const formy = (c: string) => `(?:${odmiany(c).join("|")})`;
  const kazdy = `(?:${czlony.map(formy).join("|")})`;
  // „jan kowalski” — kilka członów obok siebie to na pewno człowiek, także małą literą.
  const razem = new RegExp(`${PRZED}${kazdy}(?:[ \\u00a0-]+${kazdy})+${PO}`, "giu");
  // Samo imię w mianowniku — dowolną literą. Odmiana i nazwisko tylko wielką:
  // „lewa noga” u Marka Nogi ma zostać nogą, a „idę” u Idy — czasownikiem.
  const samoImie = new RegExp(`${PRZED}${wzor(imie)}${PO}`, "giu");
  const pojedynczy = new RegExp(`${PRZED}${kazdy}${PO}`, "giu");

  const ukryj = (tekst: string) => tekst
    .replace(razem, ZNACZNIK)
    .replace(samoImie, ZNACZNIK)
    .replace(pojedynczy, (s) => (wielka(s) ? ZNACZNIK : s));
  const przywroc = <T>(dane: T): T => {
    if (typeof dane === "string") return dane.replace(/\[\s*[KC]LIENT\s*\]/gi, () => imie) as T;
    if (Array.isArray(dane)) return dane.map(przywroc) as T;
    if (dane && typeof dane === "object") {
      return Object.fromEntries(Object.entries(dane).map(([k, v]) => [k, przywroc(v)])) as T;
    }
    return dane;
  };
  return { ukryj, przywroc };
}

/** Wiadomość do modelu bez imienia; gdy coś ukryto, z prośbą o zostawienie znacznika. */
export function bezImienia(wiadomosc: string, imie: Imie): string {
  const ukryta = imie.ukryj(wiadomosc);
  if (!ukryta.includes(ZNACZNIK)) return ukryta;
  return `Znacznik ${ZNACZNIK} stoi w miejscu imienia. Jeśli powtarzasz zdanie, w którym jest, `
    + `przepisz znacznik dokładnie, razem z nawiasami.\n\n${ukryta}`;
}
