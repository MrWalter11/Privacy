// Regole del catalogo condivise dal pannello (browser) e dai test (Node).
// Rispecchiano catalog/tools/catalogo.py: il controllo finale resta quello su GitHub.
(function (radice) {
  "use strict";

  const PRIORITA = {
    1: "01 · Tradizioni autentiche",
    2: "02 · Manifestazioni culturali",
    3: "03 · Feste e rievocazioni",
    4: "04 · Sagre e altri eventi",
  };
  const TEMI = {
    riti_usanze: "Riti e usanze",
    antichi_mestieri: "Antichi mestieri",
    rievocazioni: "Rievocazioni",
    costumi_folklore: "Costumi e folklore",
  };
  const TIPOLOGIE = { fixed: "Ricorrente a data fissa", variable: "Ricorrente a data variabile", occasional: "Occasionale" };
  const STATI = {
    confirmed: "Confermato", to_confirm: "Da confermare", cancelled: "Annullato", postponed: "Rinviato",
    conflict: "In conflitto", expired: "Scaduto", archived: "Archiviato",
  };
  const PRECISIONI = {
    verified_date: "Data verificata", traditional_day: "Data tradizionale",
    approximate_period: "Periodo indicativo", unknown: "Data ignota",
  };
  const STATI_REDAZIONE = { draft: "Bozza", published: "Pubblicata", archived: "Archiviata" };
  const TIPI_FONTE = { primary: "Primaria (ente, organizzatore)", secondary: "Secondaria (stampa, portali)", documentary: "Documentaria (archivi, cataloghi)" };
  const BBOX = [41.6, 43.0, 12.9, 14.9];

  // ------------------------------------------------------------ date civili
  function dataIso(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [a, m, g] = s.split("-").map(Number);
    if (m < 1 || m > 12 || g < 1 || g > giorniNelMese(a, m)) return null;
    return { a, m, g };
  }
  const bisestile = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  function giorniNelMese(a, m) {
    return [31, bisestile(a) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] || 0;
  }
  const due = (n) => (n < 10 ? "0" + n : "" + n);
  const iso = (d) => `${d.a}-${due(d.m)}-${due(d.g)}`;
  function numeroGiorno(d) { // giorni dal 1970-01-01, come DataCivile in Swift
    const a = d.m <= 2 ? d.a - 1 : d.a;
    const era = Math.floor((a >= 0 ? a : a - 399) / 400);
    const yoe = a - era * 400;
    const mp = (d.m + 9) % 12;
    const doy = Math.floor((153 * mp + 2) / 5) + d.g - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
  }
  function daNumero(n) {
    const z = n + 719468;
    const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
    const doe = z - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const g = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const m = mp < 10 ? mp + 3 : mp - 9;
    return { a: yoe + era * 400 + (m <= 2 ? 1 : 0), m, g };
  }
  const piu = (d, n) => daNumero(numeroGiorno(d) + n);
  const giornoSettimana = (d) => ((((numeroGiorno(d) + 3) % 7) + 7) % 7) + 1; // 1 lun … 7 dom
  function pasqua(anno) {
    const a = anno % 19, b = Math.floor(anno / 100), c = anno % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return { a: anno, m: Math.floor((h + l - 7 * m + 114) / 31), g: ((h + l - 7 * m + 114) % 31) + 1 };
  }
  function oggiLocale() {
    // Data civile a Roma, indipendente dal fuso del dispositivo.
    const parti = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
    return parti; // YYYY-MM-DD
  }

  /** Intervallo {inizio, fine} (stringhe ISO) del riferimento tradizionale nell'anno, o null. */
  function proiezione(regola, anno) {
    if (!regola) return null;
    const valida = (m, g) => (m >= 1 && m <= 12 && g >= 1 && g <= giorniNelMese(anno, m));
    switch (regola.type) {
      case "fixedDay":
        if (!valida(regola.month, regola.day)) return null;
        return { inizio: iso({ a: anno, m: regola.month, g: regola.day }), fine: iso({ a: anno, m: regola.month, g: regola.day }) };
      case "fixedRange":
      case "period": {
        if (!valida(regola.startMonth, regola.startDay)) return null;
        const aFine = regola.endMonth < regola.startMonth ||
          (regola.endMonth === regola.startMonth && regola.endDay < regola.startDay) ? anno + 1 : anno;
        if (!(regola.endMonth >= 1 && regola.endMonth <= 12 && regola.endDay >= 1 && regola.endDay <= giorniNelMese(aFine, regola.endMonth))) return null;
        return { inizio: iso({ a: anno, m: regola.startMonth, g: regola.startDay }), fine: iso({ a: aFine, m: regola.endMonth, g: regola.endDay }) };
      }
      case "nthWeekday": {
        const { month: m, weekday: gs, n } = regola;
        if (!(m >= 1 && m <= 12 && gs >= 1 && gs <= 7 && n && n >= -5 && n <= 5)) return null;
        let d;
        if (n > 0) {
          const primo = { a: anno, m, g: 1 };
          d = piu(primo, ((gs - giornoSettimana(primo) + 7) % 7) + (n - 1) * 7);
        } else {
          const ultimo = { a: anno, m, g: giorniNelMese(anno, m) };
          d = piu(ultimo, -((giornoSettimana(ultimo) - gs + 7) % 7) + (n + 1) * 7);
        }
        if (d.m !== m) return null;
        return { inizio: iso(d), fine: iso(d) };
      }
      case "easterOffset": {
        const d = piu(pasqua(anno), regola.offsetDays || 0);
        return { inizio: iso(d), fine: iso(d) };
      }
      default:
        return null;
    }
  }

  // ------------------------------------------------------------ validazione
  function normalizza(t) {
    const vuote = new Set(["la", "il", "lo", "le", "i", "gli", "di", "del", "della", "dei", "delle", "e", "a", "in", "san", "santa", "s"]);
    return (t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !vuote.has(w)).join(" ");
  }
  const httpsOk = (u) => typeof u === "string" && /^https:\/\/\S+$/.test(u);

  function controllaPunto(p, dove, esito) {
    if (!p) return;
    if (typeof p.lat !== "number" || typeof p.lon !== "number" || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) {
      esito.errori.push(`${dove}: coordinate non valide`);
      return;
    }
    if (!(p.lat >= BBOX[0] && p.lat <= BBOX[1] && p.lon >= BBOX[2] && p.lon <= BBOX[3])) {
      esito.avvisi.push(`${dove}: coordinate fuori dall'Abruzzo (latitudine e longitudine invertite?)`);
    }
  }

  function controllaEvidenze(lista, fonti, dove, oggi, esito) {
    for (const v of lista || []) {
      if (!fonti[v.sourceId]) esito.errori.push(`${dove}: fonte ${v.sourceId || "(vuota)"} inesistente nel registro`);
      if (!httpsOk(v.url)) esito.errori.push(`${dove}: indirizzo della fonte non valido (deve iniziare con https://)`);
      if (!dataIso(v.checkedAt)) esito.errori.push(`${dove}: data di controllo della fonte mancante o non valida`);
      else if (v.checkedAt > oggi) esito.errori.push(`${dove}: data di controllo della fonte nel futuro`);
    }
  }

  /** Valida una manifestazione nel contesto del catalogo. Restituisce {errori, avvisi}. */
  function validaManifestazione(m, ctx) {
    const { fonti, localita, altre = [], oggi = oggiLocale() } = ctx;
    const esito = { errori: [], avvisi: [] };
    const E = (s) => esito.errori.push(s), A = (s) => esito.avvisi.push(s);
    const tipo = m.recurrenceType, regola = m.recurrenceRule, pubblicata = m.editorialStatus === "published";

    if (!/^man_[a-z0-9_]+$/.test(m.id || "")) E("identificativo non valido");
    if (!m.title || m.title.trim().length < 2) E("titolo mancante");
    if (!localita[m.localityId]) E("località mancante o inesistente");
    if (![1, 2, 3, 4].includes(m.priority)) E("priorità culturale mancante");
    if (!TIPOLOGIE[tipo]) E("tipologia temporale mancante");
    if (!STATI_REDAZIONE[m.editorialStatus]) E("stato redazionale mancante");
    if (tipo === "occasional" && regola) E("un evento occasionale non può avere una regola di ricorrenza");
    if (tipo === "fixed" && !(regola && ["fixedDay", "fixedRange"].includes(regola.type)))
      E("una ricorrenza fissa richiede una regola a data fissa (giorno o intervallo)");
    if (tipo === "variable") {
      if (!regola && !m.periodText) E("una ricorrenza variabile senza regola richiede almeno il periodo documentato");
      if (regola && ["fixedDay", "fixedRange"].includes(regola.type)) E("una ricorrenza variabile non può usare una regola a data fissa");
    }
    if (regola) {
      for (const [a, b] of [["month", "day"], ["startMonth", "startDay"], ["endMonth", "endDay"]]) {
        if (a in regola && b in regola && !(regola[a] >= 1 && regola[a] <= 12 && regola[b] >= 1 && regola[b] <= giorniNelMese(2000, regola[a])))
          E(`regola: il giorno ${regola[b]}/${regola[a]} non esiste`);
      }
      if (regola.type === "nthWeekday" && !proiezione(regola, 2027) && !proiezione(regola, 2028))
        E("regola: combinazione di settimana e giorno inesistente");
    }
    controllaPunto(m.point, "coordinate", esito);
    controllaEvidenze(m.evidence, fonti, "fonti della manifestazione", oggi, esito);
    if (pubblicata && !(m.evidence || []).length) E("una manifestazione pubblicata richiede almeno una fonte");
    if (pubblicata && !m.point && !(localita[m.localityId] || {}).point)
      A("senza coordinate: resterà fuori da ricerca geografica e mappa");
    if (m.needsCheck !== undefined && typeof m.needsCheck !== "boolean") E("segnalazione 'da verificare' non valida");
    if (pubblicata && !haFontePrimaria(m.evidence, fonti))
      A("nessuna fonte primaria: l'app mostrerà l'avviso 'informazioni da verificare'");

    const chiavi = [m.title, ...(m.aliases || [])].map(normalizza).filter(Boolean);
    for (const o of altre) {
      if (o.id === m.id || o.localityId !== m.localityId) continue;
      const k2 = [o.title, ...(o.aliases || [])].map(normalizza);
      if (chiavi.some((k) => k2.includes(k))) A(`possibile duplicato di "${o.title}" (stessa località, titolo simile)`);
    }

    const ids = new Set();
    const anniAttivi = {};
    (m.editions || []).forEach((e, i) => {
      const dove = `edizione ${e.year || i + 1}`;
      if (!/^edi_[a-z0-9_]+$/.test(e.id || "")) E(`${dove}: identificativo non valido`);
      if (ids.has(e.id)) E(`${dove}: identificativo duplicato`);
      ids.add(e.id);
      if (!Number.isInteger(e.year) || e.year < 1900 || e.year > 2200) E(`${dove}: anno non valido`);
      const inizio = e.startDate ? dataIso(e.startDate) : null, fine = e.endDate ? dataIso(e.endDate) : null;
      if (e.startDate && !inizio) E(`${dove}: data di inizio non valida`);
      if (e.endDate && !fine) E(`${dove}: data di fine non valida`);
      if (fine && !inizio) E(`${dove}: data di fine senza data di inizio`);
      if (inizio && fine && e.endDate < e.startDate) E(`${dove}: la data di fine precede quella di inizio`);
      if (inizio && inizio.a !== e.year) E(`${dove}: l'anno non corrisponde alla data di inizio`);
      if (!STATI[e.status]) E(`${dove}: stato mancante`);
      if (!PRECISIONI[e.datePrecision]) E(`${dove}: precisione della data mancante`);
      if (!STATI_REDAZIONE[e.publicationState]) E(`${dove}: stato di pubblicazione mancante`);
      if (e.status === "confirmed") {
        if (!inizio) E(`${dove}: Confermato richiede la data effettiva`);
        if (e.datePrecision !== "verified_date") E(`${dove}: Confermato richiede "Data verificata"`);
        if (!dataIso(e.verifiedAt)) E(`${dove}: Confermato richiede la data di verifica`);
        else if (e.verifiedAt > oggi) E(`${dove}: data di verifica nel futuro`);
        if (!(e.evidence || []).some((v) => (fonti[v.sourceId] || {}).kind === "primary"))
          E(`${dove}: Confermato richiede almeno una fonte primaria`);
      } else if (e.datePrecision === "verified_date") {
        E(`${dove}: "Data verificata" è ammessa solo per un'edizione confermata`);
      }
      if (tipo === "occasional" && !inizio && e.publicationState === "published" && ["confirmed", "to_confirm"].includes(e.status))
        E(`${dove}: un'edizione occasionale pubblicata richiede la data`);
      for (const u of ["bookingUrl", "officialUrl"]) if (e[u] && !httpsOk(e[u])) E(`${dove}: indirizzo non valido (${u})`);
      controllaPunto(e.point, dove, esito);
      controllaEvidenze(e.evidence, fonti, `${dove}, fonti`, oggi, esito);
      if (e.publicationState === "published" && ["confirmed", "to_confirm"].includes(e.status))
        (anniAttivi[e.year] = anniAttivi[e.year] || []).push(e.id);
      if (m.needsCheck === true && e.status === "confirmed" && e.publicationState === "published")
        A(`${dove}: confermata ma la manifestazione è segnalata come da verificare: l'avviso resterà visibile`);
      if (e.publicationState === "published" && !pubblicata)
        A(`${dove}: pubblicata ma la manifestazione non lo è, quindi non comparirà`);
    });
    for (const [anno, l] of Object.entries(anniAttivi))
      if (l.length > 1) A(`${l.length} edizioni attive nel ${anno}: verificare che siano davvero distinte`);
    return esito;
  }

  function haFontePrimaria(evidenze, fonti) {
    return (evidenze || []).some((v) => (fonti[v.sourceId] || {}).kind === "primary");
  }

  /**
   * Motivo per cui l'app mostrerà l'avviso "informazioni da verificare" sulla scheda (null se nessuno).
   * Stessa regola dell'app: segnalazione manuale, oppure nessuna fonte primaria sulla scheda
   * (le edizioni con fonte primaria propria non mostrano l'avviso, le date proiettate sì).
   */
  function motivoAvviso(m, fonti) {
    if (m.needsCheck === true) return "segnalata a mano";
    if (!haFontePrimaria(m.evidence, fonti)) return "senza fonte primaria";
    return null;
  }

  function validaFonte(f, oggi = oggiLocale()) {
    const esito = { errori: [], avvisi: [] };
    if (!/^src_[a-z0-9_]+$/.test(f.id || "")) esito.errori.push("identificativo non valido");
    if (!f.publisher || f.publisher.trim().length < 2) esito.errori.push("nome dell'ente mancante");
    if (!TIPI_FONTE[f.kind]) esito.errori.push("tipo di fonte mancante");
    for (const u of ["baseUrl", "termsUrl"]) if (f[u] && !httpsOk(f[u])) esito.errori.push(`indirizzo non valido (${u})`);
    if (f.checkedAt && (!dataIso(f.checkedAt) || f.checkedAt > oggi)) esito.errori.push("data di controllo non valida");
    return esito;
  }

  /** Slug per gli identificativi: minuscole, senza accenti, parole separate da _. */
  function slug(t, max = 40) {
    const base = (t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    return base.slice(0, max).replace(/_+$/, "") || "senza_titolo";
  }

  const api = {
    PRIORITA, TEMI, TIPOLOGIE, STATI, PRECISIONI, STATI_REDAZIONE, TIPI_FONTE,
    dataIso, iso, piu, numeroGiorno, daNumero, giornoSettimana, pasqua, proiezione, oggiLocale,
    normalizza, slug, validaManifestazione, validaFonte, haFontePrimaria, motivoAvviso,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  radice.Regole = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
