/**
 * Powiadomienia na telefon klienta (29.11.2026).
 *
 * Trener: „klient powinien dostawać powiadomienie o tym, że trener dodał
 * komentarz do filmu itp.”. Web Push: telefon (Android w przeglądarce,
 * iPhone/iPad — aplikacja dodana do ekranu początkowego, iOS 16.4+) daje
 * adres w usłudze powiadomień producenta, serwer wysyła tam zaszyfrowaną
 * wiadomość. Bez bibliotek — szyfrowanie (RFC 8291) i podpis VAPID (RFC 8292)
 * na `node:crypto`.
 *
 * Bezpieczeństwo: adres subskrypcji podaje telefon, a serwer potem na niego
 * wysyła — więc tylko `https` i tylko znane usługi powiadomień (inaczej link
 * klienta pozwalałby kazać serwerowi pukać pod dowolny adres, także
 * wewnętrzny). Dodatkowe hosty tylko z `.env` (`POWIADOMIENIA_HOSTY`, testy).
 *
 * Treść powiadomienia nie ma imienia klienta ani komentarza trenera — tylko
 * „Trener odpowiedział na Twoje nagranie: <ćwiczenie>”. Szczegóły są
 * w aplikacji (ekran blokady widzi każdy, kto weźmie telefon).
 */
import { createECDH, createHmac, createCipheriv, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { baza } from "./baza/polaczenie.ts";

const b64u = (b: Buffer) => b.toString("base64url");
const zB64u = (s: string) => Buffer.from(s, "base64url");

/** Usługi powiadomień przeglądarek: Google/Android, Apple, Mozilla, Microsoft. */
const ZNANE_HOSTY = [/^fcm\.googleapis\.com$/, /^(web\.push|[a-z0-9.-]+\.push)\.apple\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];

export function dozwolonyAdres(endpoint: string): boolean {
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  const dodatkowe = (process.env.POWIADOMIENIA_HOSTY ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  if (dodatkowe.includes(u.host)) return true;
  return u.protocol === "https:" && !u.port && ZNANE_HOSTY.some((w) => w.test(u.hostname));
}

// ── klucze VAPID ───────────────────────────────────────────────────

type Klucze = { publiczny: string; prywatny: ReturnType<typeof createPrivateKey> };
let klucze: Klucze | null = null;

/** Para kluczy serwera — tworzona raz, trzymana w bazie (kopia zapasowa jej nie gubi). */
export function kluczeVapid(): Klucze {
  if (klucze) return klucze;
  const d = baza();
  let w = d.prepare("SELECT prywatny_jwk FROM klucz_vapid WHERE id = 1").get() as { prywatny_jwk: string } | undefined;
  if (!w) {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    d.prepare("INSERT OR IGNORE INTO klucz_vapid (id, prywatny_jwk, utworzony) VALUES (1, ?, ?)")
      .run(JSON.stringify(privateKey.export({ format: "jwk" })), new Date().toISOString());
    w = d.prepare("SELECT prywatny_jwk FROM klucz_vapid WHERE id = 1").get() as { prywatny_jwk: string };
  }
  const jwk = JSON.parse(w.prywatny_jwk);
  const prywatny = createPrivateKey({ key: jwk, format: "jwk" });
  const pub = createPublicKey(prywatny).export({ format: "jwk" }) as { x: string; y: string };
  klucze = { publiczny: b64u(Buffer.concat([Buffer.from([4]), zB64u(pub.x), zB64u(pub.y)])), prywatny };
  return klucze;
}

/** Nagłówek `Authorization` dla usługi powiadomień (VAPID, ważny 12 h). */
export function naglowekVapid(endpoint: string, teraz = Date.now()): string {
  const { publiczny, prywatny } = kluczeVapid();
  const tresc = `${b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })))}.${b64u(Buffer.from(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(teraz / 1000) + 12 * 3600,
    // Kontakt dla usługi powiadomień — tylko gdy administrator sam go wpisze
    // w `.env`; bez tego adres projektu (żadnych danych osobowych).
    sub: process.env.POWIADOMIENIA_KONTAKT || "https://github.com/paew-coder/fitness-plans-mvp",
  })))}`;
  const podpis = sign("sha256", Buffer.from(tresc), { key: prywatny, dsaEncoding: "ieee-p1363" });
  return `vapid t=${tresc}.${b64u(podpis)}, k=${publiczny}`;
}

// ── szyfrowanie wiadomości (RFC 8291, aes128gcm) ───────────────────

const hmac = (klucz: Buffer, dane: Buffer) => createHmac("sha256", klucz).update(dane).digest();

export function zaszyfruj(tresc: string, p256dh: string, auth: string): Buffer {
  const uaPublic = zB64u(p256dh);
  const sekretAuth = zB64u(auth);
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const wspolny = ecdh.computeSecret(uaPublic);
  const sol = randomBytes(16);
  const prkKlucza = hmac(sekretAuth, wspolny);
  const ikm = hmac(prkKlucza, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(sol, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const szyfr = createCipheriv("aes-128-gcm", cek, nonce);
  const zaszyfrowane = Buffer.concat([szyfr.update(Buffer.concat([Buffer.from(tresc), Buffer.from([2])])), szyfr.final(), szyfr.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([sol, rs, Buffer.from([asPublic.length]), asPublic, zaszyfrowane]);
}

// ── subskrypcje klienta ────────────────────────────────────────────

export type Subskrypcja = { endpoint: string; keys: { p256dh: string; auth: string } };

export function poprawnaSubskrypcja(s: any): s is Subskrypcja {
  return s && typeof s.endpoint === "string" && s.endpoint.length < 2000 && dozwolonyAdres(s.endpoint)
    && typeof s.keys?.p256dh === "string" && zB64u(s.keys.p256dh).length === 65
    && typeof s.keys?.auth === "string" && zB64u(s.keys.auth).length === 16;
}

export function zapiszSubskrypcje(trenerId: number, klientId: string, s: Subskrypcja): void {
  baza().prepare(`
    INSERT INTO subskrypcja_push (trener_id, klient_id, endpoint, p256dh, auth, utworzona) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (trener_id, endpoint) DO UPDATE SET klient_id = excluded.klient_id, p256dh = excluded.p256dh, auth = excluded.auth
  `).run(trenerId, klientId, s.endpoint, s.keys.p256dh, s.keys.auth, new Date().toISOString());
}

export function usunSubskrypcje(trenerId: number, klientId: string, endpoint: string): void {
  baza().prepare("DELETE FROM subskrypcja_push WHERE trener_id = ? AND klient_id = ? AND endpoint = ?").run(trenerId, klientId, endpoint);
}

export function maPowiadomienia(trenerId: number, klientId: string): boolean {
  return !!baza().prepare("SELECT 1 FROM subskrypcja_push WHERE trener_id = ? AND klient_id = ? LIMIT 1").get(trenerId, klientId);
}

// ── wysyłka ────────────────────────────────────────────────────────

export type Wiadomosc = { tytul: string; tresc: string; url: string; tag: string };

/** Do wszystkich telefonów klienta. Nieaktualne subskrypcje (404/410) znikają. Nigdy nie rzuca. */
export async function wyslij(trenerId: number, klientId: string, w: Wiadomosc): Promise<number> {
  const subskrypcje = baza().prepare("SELECT endpoint, p256dh, auth FROM subskrypcja_push WHERE trener_id = ? AND klient_id = ?")
    .all(trenerId, klientId) as { endpoint: string; p256dh: string; auth: string }[];
  let wyslane = 0;
  for (const s of subskrypcje) {
    if (!dozwolonyAdres(s.endpoint)) { usunSubskrypcje(trenerId, klientId, s.endpoint); continue; }
    try {
      const odp = await fetch(s.endpoint, {
        method: "POST",
        headers: {
          authorization: naglowekVapid(s.endpoint), ttl: String(3 * 86400), urgency: "normal",
          "content-encoding": "aes128gcm", "content-type": "application/octet-stream", topic: w.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
        },
        body: zaszyfruj(JSON.stringify(w), s.p256dh, s.auth),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
      if (odp.status === 404 || odp.status === 410) usunSubskrypcje(trenerId, klientId, s.endpoint);
      else if (odp.ok) wyslane++;
      else console.error(`  Powiadomienie: usługa odpowiedziała ${odp.status}`);
    } catch (e) {
      console.error("  Powiadomienie:", (e as Error).message);
    }
  }
  return wyslane;
}

/**
 * Z opóźnieniem i łączeniem: trener często zapisuje komentarz, a chwilę potem
 * dodaje zdjęcie — klient dostaje jedno powiadomienie, nie trzy. Opóźnienie:
 * `POWIADOMIENIA_OPOZNIENIE_S` (domyślnie 30 s).
 */
const czekajace = new Map<string, ReturnType<typeof setTimeout>>();
export function zaplanuj(trenerId: number, klientId: string, w: Wiadomosc): void {
  const klucz = `${trenerId}/${klientId}/${w.tag}`;
  clearTimeout(czekajace.get(klucz));
  const s = Number(process.env.POWIADOMIENIA_OPOZNIENIE_S ?? 30);
  const zegar = setTimeout(() => {
    czekajace.delete(klucz);
    void wyslij(trenerId, klientId, w);
  }, (Number.isFinite(s) && s >= 0 ? s : 30) * 1000);
  zegar.unref?.();
  czekajace.set(klucz, zegar);
}
