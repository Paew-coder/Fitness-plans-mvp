/**
 * Analiza ruchu → klient (29.11.2026).
 *
 * Trener: „czy działałoby to, że wziąłbym nagranie klienta, zrobił analizę
 * w aplikacji, pobrał i wysłał mu w odpowiedzi? … spróbuj dodać możliwość
 * podłożenia głosu pod analizę … możliwość zwykłego pobrania całego filmu
 * z zaznaczonymi kątami — nie sama analiza, tylko całe nagranie”.
 *
 * - Zrzut klatki: film + nakładka (kąty, linie, środek) → rysownik z czerwonymi
 *   i zielonymi liniami → pobierz albo wyślij klientowi.
 * - Film z kątami: na żywo z płótna, na którym co klatkę rysuje się film
 *   i nakładka (`captureStream` + `MediaRecorder`), opcjonalnie z mikrofonem.
 *   „Cały film” — od początku do końca sam; „sam steruję” — trener odtwarza,
 *   zatrzymuje i przewija, a nagranie leci, aż kliknie „Zakończ”.
 * - Nagranie klienta z konsoli: `/ruch/?nagranie=<id>` pobiera je z serwera
 *   (przycisk „🔬 Otwórz w analizie ruchu”), a wysyłka idzie jako odpowiedź na nie.
 *
 * Wszystko liczy i nagrywa przeglądarka trenera; na serwer trafia tylko to,
 * co trener sam wyśle klientowi.
 */
import { otworzRysownik, wyslijOdpowiedz } from "/rysownik.js";

const $ = (s) => document.querySelector(s);
const liczba = (n, miejsc = 0) => Number(n).toFixed(miejsc).replace(".", ",");

/** Typ nagrania z dźwiękiem albo bez — pierwszy, który ta przeglądarka umie. */
export function typFilmu(zGlosem) {
  const kandydaci = zGlosem
    ? ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1,opus", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    : ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return kandydaci.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) ?? "";
}

/** Rozmiar filmu wynikowego: proporcje źródła, dłuższy bok najwyżej `maks`, parzyste wymiary (kodeki). */
export function rozmiarFilmu(szerokosc, wysokosc, maks = 1280) {
  const skala = Math.min(1, maks / Math.max(szerokosc, wysokosc));
  const parz = (n) => Math.max(2, Math.round((n * skala) / 2) * 2);
  return { szerokosc: parz(szerokosc), wysokosc: parz(wysokosc) };
}

/**
 * @param {object} e — ekran analizy: `wideo`, `plotno` (nakładka), `maWideo()`,
 *   `maSesje()`, `zatrzymaj()`, `odtworz()`, `pokazKlatke(i)`, `komunikat(t, o)`,
 *   `nazwa(rodzaj, rozszerzenie)`, `otworzPlik(plik)`.
 */
export function ustawDlaKlienta(e) {
  /** Komunikat pod przyciskami filmu — tam, gdzie trener patrzy. */
  const powiedz = (tekst, { informacja = false } = {}) => {
    const k = $("#komunikat-filmu");
    k.textContent = tekst ?? "";
    k.classList.toggle("ukryty", !tekst);
    k.classList.toggle("informacja", informacja);
  };
  const stan = {
    nagranieKlienta: new URLSearchParams(location.search).get("nagranie"),
    plikKlienta: null,
    rekorder: null, kawalki: [], mikrofon: null, petla: null, zegar: null, start: 0, auto: false, anulowane: false,
    wynik: null,
  };

  /** Film i nakładka na jednym płótnie — tak, jak trener widzi je na ekranie. */
  const zloz = (ctx, w, h) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    if (e.maWideo() && e.wideo.videoWidth) ctx.drawImage(e.wideo, 0, 0, w, h);
    ctx.drawImage(e.plotno, 0, 0, w, h);
  };
  const wymiaryZrodla = () => (e.maWideo() && e.wideo.videoWidth
    ? { szerokosc: e.wideo.videoWidth, wysokosc: e.wideo.videoHeight }
    : { szerokosc: e.plotno.width, wysokosc: e.plotno.height });

  const wyslijDoKlienta = stan.nagranieKlienta
    ? async (blob) => {
      await wyslijOdpowiedz(stan.nagranieKlienta, blob);
      powiedz("Wysłano klientowi — zobaczy to w aplikacji pod ćwiczeniem.", { informacja: true });
    }
    : null;

  /* ── nagranie klienta z konsoli ─────────────────────────────── */
  if (stan.nagranieKlienta) {
    const baner = $("#baner-klienta");
    const przycisk = $("#analizuj-klienta");
    baner.classList.remove("ukryty");
    fetch(`/api/nagrania/${encodeURIComponent(stan.nagranieKlienta)}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).blad ?? "Nie udało się pobrać nagrania.");
        const blob = await r.blob();
        const rozszerzenie = (blob.type.split("/")[1] || "mp4").replace("quicktime", "mov");
        stan.plikKlienta = new File([blob], `nagranie-klienta.${rozszerzenie}`, { type: blob.type });
        przycisk.disabled = false;
        przycisk.textContent = "Analizuj nagranie klienta";
      })
      .catch((b) => {
        przycisk.textContent = "Nagrania nie ma";
        e.komunikat(`${b.message} Wróć do konsoli i otwórz je jeszcze raz.`);
      });
    przycisk.addEventListener("click", () => { if (stan.plikKlienta) e.otworzPlik(stan.plikKlienta); });
  }
  $("#wyslij-film").classList.toggle("ukryty", !wyslijDoKlienta);

  /* ── zrzut klatki ───────────────────────────────────────────── */
  /*
   * „✏️ Rysuj” przy sterowaniu filmem (12.12.2026). Trener: „w analizie biegu
   * chciałem takie narzędzia jak przy odpowiedzi na nagrania klientów —
   * rysowanie kresek, strzałek”. Ten sam rysownik co „📷 Zrzut klatki”, tylko
   * pod ręką; na powiększonym odtwarzaczu otwiera się w nim (pełny ekran).
   */
  const otworzZrzut = () => {
    if (!e.maSesje()) return;
    e.zatrzymaj();
    const { szerokosc, wysokosc } = rozmiarFilmu(wymiaryZrodla().szerokosc, wymiaryZrodla().wysokosc, 1920);
    const c = document.createElement("canvas");
    c.width = szerokosc;
    c.height = wysokosc;
    zloz(c.getContext("2d"), szerokosc, wysokosc);
    const odtwarzacz = document.querySelector("#odtwarzacz");
    otworzRysownik(c, {
      tytul: "Zaznacz, co źle (czerwony), a co dobrze (zielony)",
      wyslij: wyslijDoKlienta,
      nazwaPliku: e.nazwa("klatka", "jpg"),
      kontener: odtwarzacz?.classList.contains("powiekszony") ? odtwarzacz : document.body,
    });
  };
  $("#zrzut-klatki").addEventListener("click", otworzZrzut);
  $("#rysuj-na-klatce").addEventListener("click", otworzZrzut);

  /* ── film z kątami ──────────────────────────────────────────── */
  const pokazStan = (nagrywa) => {
    $("#stan-filmu").classList.toggle("ukryty", !nagrywa);
    for (const id of ["#nagraj-caly-film", "#nagraj-sterujac", "#zrzut-klatki", "#rysuj-na-klatce", "#z-glosem"]) $(id).disabled = nagrywa;
  };
  const sprzatnij = () => {
    if (stan.petla) cancelAnimationFrame(stan.petla);
    clearInterval(stan.zegar);
    stan.petla = null;
    stan.mikrofon?.getTracks().forEach((t) => t.stop());
    stan.mikrofon = null;
    e.wideo.removeEventListener("ended", koniecAuto);
    e.wideo.removeEventListener("pause", koniecAuto);
    pokazStan(false);
  };
  function koniecAuto() {
    if (stan.auto && stan.rekorder?.state === "recording") {
      // Chwila na ostatnią klatkę, zanim nagrywanie stanie.
      setTimeout(() => { if (stan.rekorder?.state === "recording") stan.rekorder.stop(); }, 250);
    }
  }

  async function nagrywaj({ auto }) {
    if (!e.maSesje() || stan.rekorder?.state === "recording") return;
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      powiedz("Ta przeglądarka nie umie nagrać filmu z ekranu analizy. Użyj Chrome, Edge albo Safari (nowszy).");
      return;
    }
    powiedz("");
    if (auto && !e.maWideo()) {
      powiedz("„Cały film” potrzebuje filmu — dołącz go w „Zapis”. Sam szkielet nagrasz przyciskiem „sam steruję”.");
      return;
    }
    const zGlosem = $("#z-glosem").checked;
    if (zGlosem) {
      try {
        stan.mikrofon = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (b) {
        powiedz(b.name === "NotAllowedError"
          ? "Przeglądarka nie dostała zgody na mikrofon. Zezwól w ustawieniach strony albo nagraj bez głosu."
          : `Nie udało się włączyć mikrofonu: ${b.message}`);
        return;
      }
    }
    const { szerokosc, wysokosc } = rozmiarFilmu(wymiaryZrodla().szerokosc, wymiaryZrodla().wysokosc);
    const c = document.createElement("canvas");
    c.width = szerokosc;
    c.height = wysokosc;
    const ctx = c.getContext("2d");
    const klatka = () => { zloz(ctx, szerokosc, wysokosc); stan.petla = requestAnimationFrame(klatka); };
    klatka();
    const strumien = c.captureStream(30);
    for (const t of stan.mikrofon?.getAudioTracks() ?? []) strumien.addTrack(t);
    const typ = typFilmu(zGlosem);
    try {
      stan.rekorder = new MediaRecorder(strumien, { ...(typ ? { mimeType: typ } : {}), videoBitsPerSecond: 4_000_000 });
    } catch {
      stan.rekorder = new MediaRecorder(strumien);
    }
    stan.kawalki = [];
    stan.auto = auto;
    stan.anulowane = false;
    stan.rekorder.ondataavailable = (ev) => { if (ev.data.size) stan.kawalki.push(ev.data); };
    stan.rekorder.onstop = () => {
      strumien.getTracks().forEach((t) => t.stop());
      sprzatnij();
      if (stan.anulowane) return;
      const typPliku = (stan.rekorder.mimeType || typ || "video/webm").split(";")[0];
      pokazWynik(new Blob(stan.kawalki, { type: typPliku }), zGlosem);
    };
    // Poprzedni wynik znika — nowy pojawi się po „Zakończ”.
    $("#odrzuc-film").click();
    stan.rekorder.start(500);
    stan.start = performance.now();
    $("#czas-filmu").textContent = "● 0,0 s";
    stan.zegar = setInterval(() => {
      $("#czas-filmu").textContent = `● ${liczba((performance.now() - stan.start) / 1000, 1)} s${zGlosem ? " · 🎙" : ""}`;
    }, 200);
    pokazStan(true);
    if (auto) {
      e.zatrzymaj();
      await e.pokazKlatke(0);
      e.odtworz();
      // Koniec filmu albo pauza kończy „cały film”.
      setTimeout(() => {
        e.wideo.addEventListener("ended", koniecAuto);
        e.wideo.addEventListener("pause", koniecAuto);
      }, 300);
    }
  }

  function pokazWynik(blob, zGlosem) {
    if (stan.wynik) URL.revokeObjectURL(stan.wynik.url);
    const rozszerzenie = blob.type.includes("mp4") ? "mp4" : "webm";
    stan.wynik = { blob, url: URL.createObjectURL(blob), rozszerzenie };
    $("#podglad-filmu").src = stan.wynik.url;
    $("#wynik-filmu").classList.remove("ukryty");
    const rozmiar = blob.size < 1048576 ? `${Math.max(1, Math.round(blob.size / 1024))} KB` : `${liczba(blob.size / 1048576, 1)} MB`;
    $("#opis-filmu").textContent = `${rozmiar} · ${rozszerzenie.toUpperCase()}${zGlosem ? " · z głosem" : ""}`;
    $("#wyslij-film").disabled = false;
    $("#wyslij-film").textContent = "Wyślij klientowi";
  }

  $("#nagraj-caly-film").addEventListener("click", () => nagrywaj({ auto: true }));
  $("#nagraj-sterujac").addEventListener("click", () => nagrywaj({ auto: false }));
  $("#zakoncz-film").addEventListener("click", () => {
    if (stan.rekorder?.state === "recording") { e.zatrzymaj(); stan.rekorder.stop(); }
  });
  $("#anuluj-film").addEventListener("click", () => {
    if (stan.rekorder?.state !== "recording") return;
    stan.anulowane = true;
    e.zatrzymaj();
    stan.rekorder.stop();
  });
  $("#pobierz-film").addEventListener("click", () => {
    if (!stan.wynik) return;
    const a = document.createElement("a");
    a.href = stan.wynik.url;
    a.download = e.nazwa("film", stan.wynik.rozszerzenie);
    document.body.append(a);
    a.click();
    a.remove();
  });
  $("#wyslij-film").addEventListener("click", async () => {
    if (!stan.wynik || !wyslijDoKlienta) return;
    const b = $("#wyslij-film");
    b.disabled = true;
    b.textContent = "Wysyłam…";
    try {
      await wyslijDoKlienta(stan.wynik.blob);
      b.textContent = "✓ Wysłano";
    } catch (err) {
      powiedz(err.message);
      b.disabled = false;
      b.textContent = "Wyślij klientowi";
    }
  });
  $("#odrzuc-film").addEventListener("click", () => {
    if (stan.wynik) URL.revokeObjectURL(stan.wynik.url);
    stan.wynik = null;
    $("#podglad-filmu").removeAttribute("src");
    $("#wynik-filmu").classList.add("ukryty");
  });

  return { nagranieKlienta: stan.nagranieKlienta, nagrywa: () => stan.rekorder?.state === "recording" };
}
