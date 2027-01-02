/**
 * Zaglądanie do pliku .xlsx samym Node'em — bez `unzip` i bez Pythona.
 *
 * Arkusz to archiwum zip z plikami XML. Wcześniej testy wołały do tego programy
 * z systemu, których na Windowsie nie ma, więc padały na braku narzędzia, a nie
 * na zawartości arkusza. Czytamy tylko tyle, ile potrzebują testy: jeden wpis
 * po nazwie i teksty komórek jednej zakładki.
 */
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

/** Treść jednego pliku z archiwum zip; błąd, gdy go nie ma. */
export function plikZArchiwum(archiwum: string, nazwa: string): string {
  const b = readFileSync(archiwum);
  // Spis treści leży na końcu pliku; prowadzi do niego rekord „PK\5\6”.
  const koniec = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (koniec < 0) throw new Error(`${archiwum}: to nie jest archiwum zip`);
  let p = b.readUInt32LE(koniec + 16);
  for (let i = b.readUInt16LE(koniec + 10); i > 0; i--) {
    const dlNazwy = b.readUInt16LE(p + 28);
    if (b.toString("utf-8", p + 46, p + 46 + dlNazwy) === nazwa) {
      const metoda = b.readUInt16LE(p + 10);
      const naglowek = b.readUInt32LE(p + 42);
      const start = naglowek + 30 + b.readUInt16LE(naglowek + 26) + b.readUInt16LE(naglowek + 28);
      const dane = b.subarray(start, start + b.readUInt32LE(p + 20));
      if (metoda !== 0 && metoda !== 8) throw new Error(`${nazwa}: nieznana kompresja ${metoda}`);
      return (metoda === 8 ? inflateRawSync(dane) : dane).toString("utf-8");
    }
    p += 46 + dlNazwy + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  throw new Error(`${archiwum}: brak „${nazwa}” w archiwum`);
}

const bezEncji = (t: string) => t
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&");

const teksty = (xml: string) => bezEncji(
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

/** Wiersze zakładki: litera kolumny → tekst komórki (puste pominięte). */
export function wierszeZakladki(archiwum: string, zakladka: string): Record<string, string>[] {
  const id = plikZArchiwum(archiwum, "xl/workbook.xml").match(/<sheet\b[^>]*>/g)
    ?.find((s) => s.includes(`name="${zakladka}"`))?.match(/r:id="([^"]+)"/)?.[1];
  const cel = plikZArchiwum(archiwum, "xl/_rels/workbook.xml.rels").match(/<Relationship\b[^>]*>/g)
    ?.find((r) => r.includes(`Id="${id}"`))?.match(/Target="([^"]+)"/)?.[1];
  if (!id || !cel) throw new Error(`${archiwum}: brak zakładki „${zakladka}”`);

  // Teksty bywają w osobnej, wspólnej tabeli albo wprost w komórkach — zależnie
  // od wersji openpyxl. Tabeli szukamy dopiero, gdy komórka na nią wskazuje.
  let wspolne: string[] | null = null;
  const wspolny = (nr: number) => (wspolne ??= [...plikZArchiwum(archiwum, "xl/sharedStrings.xml")
    .matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => teksty(m[1]!)))[nr];
  const xml = plikZArchiwum(archiwum, cel.startsWith("/") ? cel.slice(1) : `xl/${cel}`);

  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((w) => {
    const wiersz: Record<string, string> = {};
    for (const [, atrybuty, tresc] of w[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const kolumna = atrybuty!.match(/\br="([A-Z]+)/)?.[1];
      if (!kolumna || !tresc) continue;
      const wartosc = tresc.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const tekst = /\bt="s"/.test(atrybuty!) ? wspolny(Number(wartosc)) : (wartosc ?? teksty(tresc));
      if (tekst) wiersz[kolumna] = tekst;
    }
    return wiersz;
  });
}
