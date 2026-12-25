/**
 * Nagrania przerabiane na H.264 (29.11.2026). Trener: nagranie z Androida —
 * „widzę czarny obraz” (HEVC). Serwer sprawdza format i przerabia; H.264
 * zostaje, jak było. Bez ffmpeg na komputerze — test pominięty.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, zatrzymaj } from "./pomoc.ts";

const maFfmpeg = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0
  && spawnSync("ffprobe", ["-version"], { stdio: "ignore" }).status === 0;

/** Krótki film testowy z ffmpeg: `lavfi` — kolorowe pasy i ton. */
function film(sciezka: string, wideo: string[]): void {
  const r = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=25:duration=1",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=1", ...wideo, "-c:a", "aac", "-shortest", sciezka]);
  assert.equal(r.status, 0, String(r.stderr));
}
const obraz = (sciezka: string) => JSON.parse(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
  "-show_entries", "stream=codec_name,pix_fmt,width,height", "-of", "json", sciezka]).stdout.toString()).streams[0];
const dzwiek = (sciezka: string) => JSON.parse(spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0",
  "-show_entries", "stream=codec_name", "-of", "json", sciezka]).stdout.toString()).streams[0]?.codec_name;

describe("nagrania przerabiane na H.264", { skip: !maFfmpeg && "brak ffmpeg na tym komputerze" }, () => {
  const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
  const KATALOG = mkdtempSync(join(tmpdir(), "konwersja-test-"));
  const NAGRANIA = join(KATALOG, "nagrania");
  let konsola: ChildProcess;
  let adres = "";
  let token = "";
  let planId = "";
  let positionId = "";

  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown, naglowki: Record<string, string> = {}) => {
    const r = await fetch(`${adres}${sciezka}`, { method: metoda, headers: { "content-type": "application/json", ...naglowki },
      body: cialo instanceof Uint8Array ? cialo : cialo ? JSON.stringify(cialo) : undefined });
    return { kod: r.status, tresc: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
  };
  const nagraniaKonsoli = async () => (await zapytaj(`/api/plany/${planId}`)).tresc.odKlienta.nagrania;
  const poPrzerobce = async () => {
    for (let i = 0; i < 300; i++) {
      if (!(await nagraniaKonsoli()).some((n: any) => n.przygotowywane)) return;
      await new Promise((g) => setTimeout(g, 100));
    }
    assert.fail("przeróbka trwa za długo");
  };

  before(async () => {
    const wolny = createServer();
    await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
    const port = (wolny.address() as AddressInfo).port;
    await new Promise<void>((g) => { wolny.close(() => g()); });
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _bez, NAGRANIA_BEZ_KONWERSJI: _k, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA,
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie"),
        NAGRANIA_CRAFTMYPLAN: NAGRANIA },
      stdio: "ignore",
    });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 150));
    }
    const nowy = (await zapytaj("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).tresc;
    planId = nowy.zapisany.id;
    const plan = nowy.zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0010";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
    positionId = plan.sloty[0].positionId;
    await zapytaj(`/api/plany/${planId}`, "PUT", { plan, status: "wysłany" });
    token = (await zapytaj(`/api/plany/${planId}/link`, "POST")).tresc.token;
    await zapytaj(`/api/klienci/${nowy.zapisany.klientId}/nagrania`, "PUT", { wlaczone: true });
  });

  after(async () => {
    await zatrzymaj(konsola);
    await usunKatalog(KATALOG);
  });

  test("HEVC 10-bit 1920×1080 z Androida → H.264 8-bit 1280×720 z dźwiękiem; konsola i telefon dostają nowy plik", async () => {
    const hevc = join(KATALOG, "android.mp4");
    film(hevc, ["-c:v", "libx265", "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1", "-x265-params", "log-level=error"]);
    assert.equal(obraz(hevc).codec_name, "hevc");
    const w = await zapytaj(`/api/klient/${token}/nagranie?planId=${planId}&positionId=${positionId}&tydzien=1`, "POST",
      new Uint8Array(readFileSync(hevc)), { "content-type": "video/mp4" });
    assert.equal(w.kod, 200);
    await poPrzerobce();
    const [n] = await nagraniaKonsoli();
    const pliki = readdirSync(join(NAGRANIA, "1"));
    assert.equal(pliki.length, 1, `zostaje jeden plik, bez oryginału i bez śmieci: ${pliki}`);
    const sciezka = join(NAGRANIA, "1", pliki[0]!);
    assert.deepEqual(obraz(sciezka), { codec_name: "h264", pix_fmt: "yuv420p", width: 1280, height: 720 });
    assert.equal(dzwiek(sciezka), "aac");
    assert.equal(n.typ, "video/mp4");
    assert.equal(n.rozmiar, readFileSync(sciezka).length);
    const r = await fetch(`${adres}/api/klient/${token}/nagranie?id=${n.id}`);
    assert.equal(r.status, 200);
    assert.equal(Number(r.headers.get("content-length")), n.rozmiar, "telefon odtwarza przerobione");
  });

  test("H.264 z iPhone'a / „najbardziej zgodny” — zostaje bez zmian", async () => {
    const h264 = join(KATALOG, "zgodny.mp4");
    spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=1",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", h264]);
    const bajty = readFileSync(h264);
    await zapytaj(`/api/klient/${token}/nagranie?planId=${planId}&positionId=${positionId}&tydzien=2`, "POST",
      new Uint8Array(bajty), { "content-type": "video/mp4" });
    await poPrzerobce();
    const n = (await nagraniaKonsoli()).find((x: any) => x.tydzien === 2);
    assert.equal(n.rozmiar, bajty.length, "ten sam plik");
  });

  test("film trenera w VP9 (Chrome, analiza ruchu) → H.264 dla iPhone'a", async () => {
    const vp9 = join(KATALOG, "analiza.webm");
    spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=1",
      "-c:v", "libvpx-vp9", "-deadline", "realtime", vp9]);
    const id = (await nagraniaKonsoli())[0].id;
    const o = await zapytaj(`/api/nagrania/${id}/odpowiedz`, "POST", new Uint8Array(readFileSync(vp9)), { "content-type": "video/webm" });
    assert.equal(o.kod, 200);
    for (let i = 0; i < 300; i++) {
      const odp = (await nagraniaKonsoli()).find((x: any) => x.id === id).odpowiedzi[0];
      if (odp.typ === "video/mp4") return;
      await new Promise((g) => setTimeout(g, 100));
    }
    assert.fail("odpowiedź nie została przerobiona");
  });

  test("plik, który udaje film i wskazuje na inny plik — odrzucony; prawdziwe filmy przechodzą", async () => {
    const { obrazPliku, przerob } = await import("../konwersja-nagran.ts");
    const cudzy = join(KATALOG, "cudzy.mp4");
    film(cudzy, ["-c:v", "libx264", "-pix_fmt", "yuv420p"]);
    const udawany = join(KATALOG, "udawany.mp4");
    writeFileSync(udawany, "ffconcat version 1.0\nfile cudzy.mp4\n");
    assert.equal(await obrazPliku(udawany), null);
    assert.equal(await przerob(udawany, join(KATALOG, "wynik.mp4")), false);
    // Formaty, które przyjmuje serwer (`TYPY_NAGRAN`) — kopia ścieżek, bez przeróbki.
    for (const nazwa of ["film.mov", "film.3gp", "film.mp4"]) {
      const plik = join(KATALOG, nazwa);
      const r = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", cudzy, "-c", "copy", plik]);
      assert.equal(r.status, 0, String(r.stderr));
      assert.equal((await obrazPliku(plik))?.kodek, "h264", nazwa);
    }
  });
});
