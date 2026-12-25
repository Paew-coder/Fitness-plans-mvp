/**
 * Powiadomienia na telefon klienta (29.11.2026) — szyfrowanie (RFC 8291),
 * podpis VAPID (RFC 8292), tylko znane usługi powiadomień i cała droga:
 * komentarz trenera → zaszyfrowana wiadomość pod adresem telefonu.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage } from "node:http";
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { usunKatalog, zatrzymaj } from "./pomoc.ts";

const hmac = (k: Buffer, d: Buffer) => createHmac("sha256", k).update(d).digest();

/** Telefon: para kluczy i sekret — jak `pushManager.subscribe`. */
function telefon() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    ecdh, auth,
    keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
    odszyfruj(body: Buffer): string {
      const sol = body.subarray(0, 16);
      const dl = body[20]!;
      const asPublic = body.subarray(21, 21 + dl);
      const szyfr = body.subarray(21 + dl);
      const wspolny = ecdh.computeSecret(asPublic);
      const ikm = hmac(hmac(auth, wspolny), Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), asPublic, Buffer.from([1])]));
      const prk = hmac(sol, ikm);
      const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
      const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
      const d = createDecipheriv("aes-128-gcm", cek, nonce);
      d.setAuthTag(szyfr.subarray(-16));
      const jawne = Buffer.concat([d.update(szyfr.subarray(0, -16)), d.final()]);
      assert.equal(jawne.at(-1), 2, "ogranicznik ostatniego rekordu");
      return jawne.subarray(0, -1).toString();
    },
  };
}

/** Podpis VAPID sprawdzony kluczem z nagłówka. */
function sprawdzVapid(naglowek: string, endpoint: string) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(naglowek);
  assert.ok(m, naglowek);
  const [h, p, podpis] = m[1]!.split(".");
  const k = Buffer.from(m[2]!, "base64url");
  const klucz = createPublicKey({ key: { kty: "EC", crv: "P-256", x: k.subarray(1, 33).toString("base64url"),
    y: k.subarray(33).toString("base64url") }, format: "jwk" });
  assert.ok(verify("sha256", Buffer.from(`${h}.${p}`), { key: klucz, dsaEncoding: "ieee-p1363" }, Buffer.from(podpis!, "base64url")));
  const tresc = JSON.parse(Buffer.from(p!, "base64url").toString());
  assert.equal(tresc.aud, new URL(endpoint).origin);
  assert.ok(tresc.exp > Date.now() / 1000 && tresc.exp <= Date.now() / 1000 + 24 * 3600);
  assert.ok(!/@/.test(String(tresc.sub)) || process.env.POWIADOMIENIA_KONTAKT, "bez e-maila, gdy nikt go nie wpisał");
  return m[2]!;
}

describe("powiadomienia — moduł", () => {
  const KATALOG = mkdtempSync(join(tmpdir(), "powiadomienia-modul-"));
  let p: typeof import("../powiadomienia.ts");
  before(async () => {
    process.env.BAZA_CRAFTMYPLAN = join(KATALOG, "craftmyplan.db");
    p = await import("../powiadomienia.ts");
  });
  after(async () => {
    (await import("../baza/polaczenie.ts")).zamknij();
    await usunKatalog(KATALOG);
  });

  test("szyfrowanie: telefon odczytuje wiadomość swoim kluczem", () => {
    const t = telefon();
    const body = p.zaszyfruj('{"tytul":"Cześć"}', t.keys.p256dh, t.keys.auth);
    assert.equal(body.readUInt32BE(16), 4096);
    assert.equal(t.odszyfruj(body), '{"tytul":"Cześć"}');
    assert.notDeepEqual(p.zaszyfruj("x", t.keys.p256dh, t.keys.auth), p.zaszyfruj("x", t.keys.p256dh, t.keys.auth), "za każdym razem inna sól");
  });

  test("VAPID: podpis się zgadza, klucz stały (z bazy)", () => {
    const e = "https://fcm.googleapis.com/fcm/send/abc";
    const k = sprawdzVapid(p.naglowekVapid(e), e);
    assert.equal(k, p.kluczeVapid().publiczny);
    assert.equal(Buffer.from(k, "base64url").length, 65);
  });

  test("tylko znane usługi powiadomień, po https", () => {
    for (const a of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/abc", "https://api.push.apple.com/x",
      "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-db5p.notify.windows.com/w/?token=x"]) {
      assert.ok(p.dozwolonyAdres(a), a);
    }
    for (const a of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://localhost/x", "https://fcm.googleapis.com.evil.pl/x",
      "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com.pl/x", "nie-adres", "file:///etc/passwd"]) {
      assert.ok(!p.dozwolonyAdres(a), a);
    }
  });
});

describe("powiadomienia — cała droga przez serwer", () => {
  const KONSOLA = join(dirname(fileURLToPath(import.meta.url)), "..");
  const KATALOG = mkdtempSync(join(tmpdir(), "powiadomienia-test-"));
  let konsola: ChildProcess;
  let usluga: ReturnType<typeof createServer>;
  let adres = "";
  let adresUslugi = "";
  let token = "";
  let planId = "";
  let klientId = "";
  let nagranieId = "";
  let odpowiedzUslugi = 201;
  const odebrane: { naglowki: IncomingMessage["headers"]; body: Buffer; sciezka: string }[] = [];
  const t = telefon();

  const zapytaj = async (sciezka: string, metoda = "GET", cialo?: unknown, naglowki: Record<string, string> = {}) => {
    const r = await fetch(`${adres}${sciezka}`, { method: metoda, headers: { "content-type": "application/json", ...naglowki },
      body: cialo instanceof Uint8Array ? cialo : cialo ? JSON.stringify(cialo) : undefined });
    return { kod: r.status, tresc: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
  };
  const czekaj = async (n: number) => {
    for (let i = 0; i < 100 && odebrane.length < n; i++) await new Promise((g) => setTimeout(g, 50));
  };

  before(async () => {
    usluga = createServer((req, res) => {
      const kawalki: Buffer[] = [];
      req.on("data", (k) => kawalki.push(k));
      req.on("end", () => {
        odebrane.push({ naglowki: req.headers, body: Buffer.concat(kawalki), sciezka: req.url ?? "" });
        res.writeHead(odpowiedzUslugi).end();
      });
    });
    await new Promise<void>((g) => usluga.listen(0, "127.0.0.1", g));
    adresUslugi = `127.0.0.1:${(usluga.address() as AddressInfo).port}`;
    const wolny = createServer();
    await new Promise<void>((g) => wolny.listen(0, "127.0.0.1", g));
    const port = (wolny.address() as AddressInfo).port;
    await new Promise<void>((g) => { wolny.close(() => g()); });
    adres = `http://127.0.0.1:${port}`;
    const { ANTHROPIC_API_KEY: _bez, POWIADOMIENIA_KONTAKT: _k, ...env } = process.env;
    konsola = spawn(process.execPath, ["--no-warnings", "serwer.ts"], {
      cwd: KONSOLA,
      env: { ...env, PORT: String(port), BAZA_CRAFTMYPLAN: join(KATALOG, "craftmyplan.db"), KOPIE_CRAFTMYPLAN: join(KATALOG, "kopie"),
        NAGRANIA_CRAFTMYPLAN: join(KATALOG, "nagrania"), POWIADOMIENIA_HOSTY: adresUslugi, POWIADOMIENIA_OPOZNIENIE_S: "0" },
      stdio: "ignore",
    });
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${adres}/zdrowie`)).ok) break; } catch { /* jeszcze nie */ }
      await new Promise((g) => setTimeout(g, 150));
    }
    const nowy = (await zapytaj("/api/plany", "POST", { klient: "Jan Przykładowy", wersja: 1 })).tresc;
    planId = nowy.zapisany.id;
    klientId = nowy.zapisany.klientId;
    const plan = nowy.zapisany.plan;
    plan.sloty[0].cwiczenieId = "EX-0010";
    plan.serieMaksymalne = [{ cwiczenieId: "EX-0010", ciezar: 100, powtorzenia: 1 }];
    await zapytaj(`/api/plany/${planId}`, "PUT", { plan, status: "wysłany" });
    token = (await zapytaj(`/api/plany/${planId}/link`, "POST")).tresc.token;
    await zapytaj(`/api/klienci/${klientId}/nagrania`, "PUT", { wlaczone: true });
    const w = await zapytaj(`/api/klient/${token}/nagranie?planId=${planId}&positionId=${plan.sloty[0].positionId}&tydzien=1`,
      "POST", new Uint8Array(500), { "content-type": "video/mp4" });
    nagranieId = w.tresc.tygodnie[0].dni[0].cwiczenia[0].nagrania[0].id;
  });

  after(async () => {
    await zatrzymaj(konsola);
    usluga?.close();
    await usunKatalog(KATALOG);
  });

  test("telefon dostaje klucz serwera; obcy adres subskrypcji — odmowa", async () => {
    const { tresc } = await zapytaj(`/api/klient/${token}/powiadomienia`);
    assert.equal(Buffer.from(tresc.klucz, "base64url").length, 65);
    const zly = await zapytaj(`/api/klient/${token}/powiadomienia`, "POST",
      { subskrypcja: { endpoint: "http://169.254.169.254/latest", keys: t.keys } });
    assert.equal(zly.kod, 400);
    assert.equal((await zapytaj(`/api/klienci/${klientId}`)).tresc.klient.powiadomienia, false);
  });

  test("komentarz trenera → jedno zaszyfrowane powiadomienie, bez imienia i bez treści komentarza", async () => {
    const endpoint = `http://${adresUslugi}/push/telefon-1`;
    assert.equal((await zapytaj(`/api/klient/${token}/powiadomienia`, "POST", { subskrypcja: { endpoint, keys: t.keys } })).kod, 200);
    assert.equal((await zapytaj(`/api/klienci/${klientId}`)).tresc.klient.powiadomienia, true, "konsola wie, że są włączone");
    await zapytaj(`/api/nagrania/${nagranieId}`, "PUT", { komentarz: "Kolana na zewnątrz, Jan.", ocena: "do poprawy" });
    await czekaj(1);
    assert.equal(odebrane.length, 1);
    const [o] = odebrane;
    assert.equal(o!.sciezka, "/push/telefon-1");
    assert.equal(o!.naglowki["content-encoding"], "aes128gcm");
    assert.ok(Number(o!.naglowki.ttl) > 0);
    sprawdzVapid(String(o!.naglowki.authorization), endpoint);
    const w = JSON.parse(t.odszyfruj(o!.body));
    assert.equal(w.tytul, "Trener odpowiedział na Twoje nagranie");
    assert.equal(w.tresc, "Barbell back squat · tydzień 1");
    assert.equal(w.url, `/k/${token}?nagranie=${nagranieId}`);
    assert.ok(!JSON.stringify(w).includes("Jan") && !JSON.stringify(w).includes("Kolana"));
    const c = (await zapytaj(`/api/klient/${token}`)).tresc.tygodnie[0].dni[0].cwiczenia[0].nagrania[0];
    assert.ok(c.odpowiedzData, "telefon wie, kiedy trener odpowiedział");
  });

  test("ten sam komentarz zapisany jeszcze raz — bez powiadomienia; zdjęcie — z powiadomieniem", async () => {
    await zapytaj(`/api/nagrania/${nagranieId}`, "PUT", { komentarz: "Kolana na zewnątrz, Jan.", ocena: "do poprawy" });
    await new Promise((g) => setTimeout(g, 300));
    assert.equal(odebrane.length, 1);
    await zapytaj(`/api/nagrania/${nagranieId}/odpowiedz`, "POST", new Uint8Array([0xff, 0xd8, 0xff]), { "content-type": "image/jpeg" });
    await czekaj(2);
    assert.equal(odebrane.length, 2);
  });

  test("usługa mówi „410 — tego telefonu już nie ma” → subskrypcja znika", async () => {
    odpowiedzUslugi = 410;
    await zapytaj(`/api/nagrania/${nagranieId}`, "PUT", { komentarz: "Lepiej!", ocena: "technika OK" });
    await czekaj(3);
    await new Promise((g) => setTimeout(g, 200));
    assert.equal((await zapytaj(`/api/klienci/${klientId}`)).tresc.klient.powiadomienia, false);
  });

  test("odpowiedź na notatkę → powiadomienie „Trener odpisał na Twoją notatkę”", async () => {
    odpowiedzUslugi = 201;
    const endpoint = `http://${adresUslugi}/push/telefon-3`;
    await zapytaj(`/api/klient/${token}/powiadomienia`, "POST", { subskrypcja: { endpoint, keys: t.keys } });
    const positionId = (await zapytaj(`/api/klient/${token}`)).tresc.tygodnie[0].dni[0].cwiczenia[0].positionId;
    await zapytaj(`/api/klient/${token}/notatka`, "POST", { planId, positionId, tydzien: 1, tekst: "Kolano ciągnęło." });
    const przed = odebrane.length;
    await zapytaj("/api/notatki", "PUT", { planId, positionId, tydzien: 1, odpowiedz: "Zmniejsz zakres na dwa treningi." });
    await czekaj(przed + 1);
    const o = odebrane.at(-1)!;
    assert.equal(o.sciezka, "/push/telefon-3");
    const w = JSON.parse(t.odszyfruj(o.body));
    assert.equal(w.tytul, "Trener odpisał na Twoją notatkę");
    assert.equal(w.url, `/k/${token}?nagranie=${encodeURIComponent(`notatka-${positionId}-1`)}`);
    assert.ok(!JSON.stringify(w).includes("zakres"), "bez treści odpowiedzi");
    await zapytaj(`/api/klient/${token}/powiadomienia`, "DELETE", { endpoint });
  });

  test("wyłączenie z telefonu", async () => {
    odpowiedzUslugi = 201;
    const endpoint = `http://${adresUslugi}/push/telefon-2`;
    await zapytaj(`/api/klient/${token}/powiadomienia`, "POST", { subskrypcja: { endpoint, keys: t.keys } });
    assert.equal((await zapytaj(`/api/klienci/${klientId}`)).tresc.klient.powiadomienia, true);
    assert.equal((await zapytaj(`/api/klient/${token}/powiadomienia`, "DELETE", { endpoint })).kod, 200);
    assert.equal((await zapytaj(`/api/klienci/${klientId}`)).tresc.klient.powiadomienia, false);
  });
});
