// Pannello privato del catalogo App Abruzzo.
// Legge e scrive i file JSON del catalogo nel repository GitHub; ogni salvataggio è un commit.
(function () {
  "use strict";
  const R = globalThis.Regole, G = globalThis.GitHub;
  const RADICE = "catalog/records/";
  const S = { localita: {}, listaLocalita: [], fonti: {}, manif: {}, caricato: false, bozza: null, tipoBozza: null, modificata: false };
  const $ = (sel, el = document) => el.querySelector(sel);
  const main = () => $("#main");

  // ---------------------------------------------------------------- utilità
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const opzioni = (mappa, scelto, vuota) =>
    (vuota !== undefined ? `<option value="">${esc(vuota)}</option>` : "") +
    Object.entries(mappa).map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(scelto ?? "") ? " selected" : ""}>${esc(v)}</option>`).join("");
  const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const GIORNI = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
  const dataLeggibile = (s) => { const d = R.dataIso(s); return d ? `${d.g} ${MESI[d.m - 1]} ${d.a}` : "—"; };
  const nomeLocalita = (id) => { const l = S.localita[id]; return l ? `${l.name} (${l.province})` : id || "—"; };
  const etichettaLocalita = (l) => `${l.name} (${l.province}) · ${l.id}`;
  const copia = (o) => JSON.parse(JSON.stringify(o));
  function avviso(testo, tipo = "info") {
    const el = $("#avviso");
    el.textContent = testo;
    el.className = "avviso " + tipo;
    el.hidden = false;
    clearTimeout(avviso.t);
    avviso.t = setTimeout(() => (el.hidden = true), tipo === "errore" ? 12000 : 5000);
  }

  // ---------------------------------------------------------------- accesso
  function schermataAccesso(messaggio) {
    $("#nav").hidden = true;
    main().innerHTML = `
      <section class="scheda stretta">
        <h1>Pannello del catalogo</h1>
        <p>Accesso riservato. Inserisci il token GitHub personale creato per questo pannello.</p>
        ${messaggio ? `<p class="errore">${esc(messaggio)}</p>` : ""}
        <label>Token<input id="token" type="text" class="segreto" name="pannello-token-${Date.now()}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
        <label class="riga"><input id="ricorda" type="checkbox" checked> Ricorda su questo dispositivo</label>
        <button id="entra" class="primario">Entra</button>
        <p class="nota">Il token resta solo in questo browser e serve per leggere e salvare il catalogo su GitHub.</p>
      </section>`;
    $("#entra").onclick = async () => {
      const t = $("#token").value.replace(/\s+/g, "");
      if (!t) return;
      // Diagnosi senza mostrare nulla di quanto incollato: potrebbe essere una password.
      if (!/^(github_pat_|ghp_)[A-Za-z0-9_]+$/.test(t)) {
        return schermataAccesso(`Il testo inserito (${t.length} caratteri) non è un token GitHub: deve iniziare con "github_pat_". ` +
          `Forse hai copiato altro, oppure il browser ha inserito una password salvata.`);
      }
      G.salvaToken(t, $("#ricorda").checked);
      await avvia();
    };
  }

  async function avvia() {
    if (!G.leggiToken()) return schermataAccesso();
    main().innerHTML = `<p class="caricamento">Caricamento del catalogo…</p>`;
    try {
      await G.verificaAccesso();
      await caricaTutto();
    } catch (e) {
      if (e.stato === 401 || e.stato === 403 || e.stato === 404) {
        const t = G.leggiToken() || "";
        const dettaglio = e.stato === 401
          ? `GitHub non riconosce il token (lungo ${t.length} caratteri): è incompleto, scaduto, revocato o sostituito da uno più nuovo.`
          : "il token è valido ma non vede abruzzo-app: in \"Repository access\" deve esserci abruzzo-app, con Contents in lettura e scrittura.";
        G.esci();
        return schermataAccesso("Accesso non riuscito: " + dettaglio + " (" + e.message + ")");
      }
      main().innerHTML = `<section class="scheda"><p class="errore">Impossibile caricare il catalogo: ${esc(e.message)}</p><button id="riprova">Riprova</button></section>`;
      $("#riprova").onclick = () => location.reload();
      return;
    }
    $("#nav").hidden = false;
    instrada();
  }

  async function caricaTutto() {
    const file = await G.elencaFile(RADICE);
    const loc = await G.leggiJson(RADICE + "localities.json");
    S.listaLocalita = loc.dati.localities;
    S.localita = Object.fromEntries(S.listaLocalita.map((l) => [l.id, l]));
    S.fonti = {}; S.manif = {};
    const daLeggere = file.filter((f) => /^(sources|manifestations)\/[^/]+\.json$/.test(f.path.slice(RADICE.length)));
    let i = 0;
    async function lavoratore() {
      while (i < daLeggere.length) {
        const f = daLeggere[i++];
        const { dati, sha } = await G.leggiJson(f.path);
        const voce = { dati, sha, path: f.path };
        if (f.path.includes("/sources/")) S.fonti[dati.id] = voce; else S.manif[dati.id] = voce;
      }
    }
    await Promise.all(Array.from({ length: 6 }, lavoratore));
    S.caricato = true;
    const dl = $("#elenco-localita");
    dl.innerHTML = S.listaLocalita.map((l) => `<option value="${esc(etichettaLocalita(l))}">`).join("");
  }

  const fontiDati = () => Object.fromEntries(Object.values(S.fonti).map((v) => [v.dati.id, v.dati]));
  const manifDati = () => Object.values(S.manif).map((v) => v.dati);

  // ---------------------------------------------------------------- navigazione
  window.addEventListener("hashchange", () => {
    if (S.modificata && !confirm("Ci sono modifiche non salvate. Uscire comunque?")) {
      history.pushState(null, "", S.hashCorrente);
      return;
    }
    instrada();
  });
  window.addEventListener("beforeunload", (e) => { if (S.modificata) { e.preventDefault(); e.returnValue = ""; } });

  function instrada() {
    if (!S.caricato) return;
    S.modificata = false;
    S.hashCorrente = location.hash || "#/cruscotto";
    const [, vista, id] = S.hashCorrente.split("/");
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("attivo", a.getAttribute("href") === `#/${vista}` || (vista === "manifestazione" && a.getAttribute("href") === "#/manifestazioni") || (vista === "fonte" && a.getAttribute("href") === "#/fonti")));
    window.scrollTo(0, 0);
    switch (vista) {
      case "manifestazioni": return vistaManifestazioni();
      case "manifestazione": return apriManifestazione(decodeURIComponent(id || ""));
      case "fonti": return vistaFonti();
      case "fonte": return apriFonte(decodeURIComponent(id || ""));
      case "localita": return vistaLocalita();
      default: return vistaCruscotto();
    }
  }

  // ---------------------------------------------------------------- cruscotto
  function vistaCruscotto() {
    const oggi = R.oggiLocale(), oggiD = R.dataIso(oggi);
    const limite = R.iso(R.piu(oggiD, 90));
    const daConfermare = [], revisioni = [], problemi = [], conAvviso = [];
    const tutte = manifDati(), fonti = fontiDati();
    for (const m of tutte) {
      const esito = R.validaManifestazione(m, { fonti, localita: S.localita, altre: tutte, oggi });
      if (esito.errori.length || esito.avvisi.length) problemi.push({ m, esito });
      if (m.editorialStatus !== "published") continue;
      const mot = R.motivoAvviso(m, fonti);
      if (mot) conAvviso.push({ m, mot });
      const anniConEdizione = new Set((m.editions || []).map((e) => e.year));
      for (const e of m.editions || []) {
        if (e.status === "to_confirm" && e.startDate && e.startDate >= oggi && e.startDate <= limite)
          daConfermare.push({ m, quando: e.startDate, testo: `Edizione ${e.year} da confermare` });
        if (e.nextReviewAt && e.nextReviewAt <= oggi) revisioni.push({ m, quando: e.nextReviewAt, testo: `Revisione edizione ${e.year}` });
      }
      if (m.recurrenceType !== "occasional" && m.recurrenceRule) {
        for (const anno of [oggiD.a, oggiD.a + 1]) {
          const p = R.proiezione(m.recurrenceRule, anno);
          if (p && !anniConEdizione.has(anno) && p.inizio >= oggi && p.inizio <= limite)
            daConfermare.push({ m, quando: p.inizio, testo: `Ricorrenza ${anno}: nessuna edizione inserita` });
        }
      }
    }
    daConfermare.sort((a, b) => a.quando.localeCompare(b.quando));
    const conta = (s) => tutte.filter((m) => m.editorialStatus === s).length;
    const riga = (x) => `<li><a href="#/manifestazione/${encodeURIComponent(x.m.id)}">${esc(x.m.title)}</a> · ${esc(nomeLocalita(x.m.localityId))}<br><span class="nota">${esc(dataLeggibile(x.quando))} · ${esc(x.testo)}</span></li>`;
    main().innerHTML = `
      <h1>Cruscotto</h1>
      <div class="numeri">
        <div><b>${conta("published")}</b><span>pubblicate</span></div>
        <div><b>${conta("draft")}</b><span>bozze</span></div>
        <div><b>${Object.keys(S.fonti).length}</b><span>fonti</span></div>
        <div><b>${S.listaLocalita.length}</b><span>comuni</span></div>
      </div>
      <div class="azioni"><a class="bottone primario" href="#/manifestazione/nuova">+ Nuova manifestazione</a><a class="bottone" href="#/fonte/nuova">+ Nuova fonte</a></div>
      <section class="scheda"><h2>Da confermare nei prossimi 90 giorni</h2>
        ${daConfermare.length ? `<ul class="elenco">${daConfermare.map(riga).join("")}</ul>` : `<p class="nota">Nulla in scadenza.</p>`}</section>
      <section class="scheda"><h2>Pubblicate con avviso "da verificare" (${conAvviso.length})</h2>
        <p class="nota">Restano visibili nell'app con l'avviso. Aggiungi una fonte primaria per toglierlo, salvo segnalazione manuale.</p>
        ${conAvviso.length ? `<ul class="elenco">${conAvviso.map(({ m, mot }) => `<li><a href="#/manifestazione/${encodeURIComponent(m.id)}">${esc(m.title)}</a> · ${esc(nomeLocalita(m.localityId))}<br><span class="nota">${esc(mot)}</span></li>`).join("")}</ul>` : `<p class="nota">Nessuna.</p>`}</section>
      <section class="scheda"><h2>Revisioni scadute</h2>
        ${revisioni.length ? `<ul class="elenco">${revisioni.map(riga).join("")}</ul>` : `<p class="nota">Nessuna.</p>`}</section>
      <section class="scheda"><h2>Record da sistemare</h2>
        ${problemi.length ? `<ul class="elenco">${problemi.map(({ m, esito }) => `<li><a href="#/manifestazione/${encodeURIComponent(m.id)}">${esc(m.title)}</a>
          ${esito.errori.map((t) => `<br><span class="errore">${esc(t)}</span>`).join("")}${esito.avvisi.map((t) => `<br><span class="nota">${esc(t)}</span>`).join("")}</li>`).join("")}</ul>` : `<p class="nota">Nessun problema rilevato.</p>`}</section>
      <section class="scheda"><h2>Pubblicazione per l'app</h2>
        <p class="nota">La copia firmata che l'app scarica si aggiorna da sola circa un minuto dopo ogni salvataggio: solo le ${conta("published")} schede pubblicate, senza note interne. Le bozze restano private. Il pulsante serve solo a ripubblicare a mano.</p>
        <p id="stato-pubblicazione" class="nota">Verifica in corso…</p>
        <div class="azioni"><button type="button" id="pubblica">Ripubblica ora</button></div></section>
      <section class="scheda"><h2>Controllo su GitHub</h2><p id="ci" class="nota">Verifica in corso…</p></section>`;
    $("#pubblica").addEventListener("click", () => pubblicaCatalogo(conta("published")));
    G.ultimiControlli("pubblica-catalogo.yml").then((r) => {
      const el = $("#stato-pubblicazione");
      if (!el) return;
      if (!r) { el.textContent = "Nessuna pubblicazione ancora eseguita."; return; }
      const esito = r.status !== "completed" ? "in corso" : r.conclusion === "success" ? "riuscita" : "NON riuscita (apri GitHub, Actions, \"Pubblica catalogo\")";
      el.innerHTML = `Ultima pubblicazione: <b>${esc(esito)}</b> (${esc(new Date(r.created_at).toLocaleString("it-IT"))}).`;
    }).catch(() => { const el = $("#stato-pubblicazione"); if (el) el.textContent = "Stato della pubblicazione non disponibile."; });
    G.ultimiControlli().then((r) => {
      const el = $("#ci");
      if (!el) return;
      if (!r) { el.textContent = "Nessun controllo ancora eseguito."; return; }
      const esito = r.status !== "completed" ? "in corso" : r.conclusion === "success" ? "superato" : "NON superato";
      el.innerHTML = `Ultimo controllo del catalogo: <b>${esc(esito)}</b> (${esc(new Date(r.created_at).toLocaleString("it-IT"))}).`;
    }).catch(() => { const el = $("#ci"); if (el) el.textContent = "Stato del controllo non disponibile."; });
  }

  function avvisoEtichetta(m) {
    const mot = R.motivoAvviso(m, fontiDati());
    return mot ? `<span class="etichetta avviso" title="${esc(mot)}">da verificare</span>` : "";
  }

  const RICHIESTA_PUBBLICAZIONE = "catalog/pubblicazione/richiesta.json";

  async function pubblicaCatalogo(pubblicate) {
    if (S.modificata) { avviso("Salva prima le modifiche in corso.", "errore"); return; }
    const testo = pubblicate === 0
      ? "Nessuna scheda è pubblicata: l'app riceverà un catalogo vuoto. Pubblicare comunque?"
      : `Pubblicare per l'app ${pubblicate} schede? La pubblicazione richiede circa un minuto.`;
    if (!confirm(testo)) return;
    const bottone = $("#pubblica");
    if (bottone) bottone.disabled = true;
    try {
      let sha = null;
      try { sha = (await G.leggiJson(RICHIESTA_PUBBLICAZIONE)).sha; } catch (_) { sha = null; }
      await G.scriviJson(RICHIESTA_PUBBLICAZIONE, { richiestaIl: new Date().toISOString(), schedePubblicate: pubblicate }, sha,
        `Catalogo: richiesta di pubblicazione (${pubblicate} schede)`);
      avviso("Pubblicazione avviata. Ricarica il cruscotto tra un minuto per vedere l'esito.");
      const el = $("#stato-pubblicazione");
      if (el) el.innerHTML = "Ultima pubblicazione: <b>in corso</b>.";
    } catch (e) {
      avviso("Pubblicazione non avviata: " + (e.message || e), "errore");
    } finally {
      if (bottone) bottone.disabled = false;
    }
  }

  // ---------------------------------------------------------------- elenco manifestazioni
  function vistaManifestazioni() {
    main().innerHTML = `
      <h1>Manifestazioni</h1>
      <div class="filtri">
        <input id="cerca" type="search" placeholder="Cerca per titolo, alias o comune">
        <select id="f-priorita">${opzioni(R.PRIORITA, "", "Tutte le priorità")}</select>
        <select id="f-tipo">${opzioni(R.TIPOLOGIE, "", "Tutte le tipologie")}</select>
        <select id="f-stato">${opzioni(R.STATI_REDAZIONE, "", "Tutti gli stati")}</select>
      </div>
      <div class="azioni"><a class="bottone primario" href="#/manifestazione/nuova">+ Nuova manifestazione</a></div>
      <ul id="lista" class="elenco"></ul>`;
    const disegna = () => {
      const q = R.normalizza($("#cerca").value), p = $("#f-priorita").value, t = $("#f-tipo").value, s = $("#f-stato").value;
      const righe = manifDati()
        .filter((m) => (!p || String(m.priority) === p) && (!t || m.recurrenceType === t) && (!s || m.editorialStatus === s))
        .filter((m) => !q || R.normalizza([m.title, ...(m.aliases || []), nomeLocalita(m.localityId)].join(" ")).includes(q))
        .sort((a, b) => a.title.localeCompare(b.title, "it"));
      $("#lista").innerHTML = righe.length ? righe.map((m) => `<li><a href="#/manifestazione/${encodeURIComponent(m.id)}">${esc(m.title)}</a>
        <span class="etichetta s-${esc(m.editorialStatus)}">${esc(R.STATI_REDAZIONE[m.editorialStatus])}</span>${avvisoEtichetta(m)}<br>
        <span class="nota">${esc(nomeLocalita(m.localityId))} · ${esc(R.PRIORITA[m.priority])} · ${esc(R.TIPOLOGIE[m.recurrenceType])} · ${(m.editions || []).length} edizioni</span></li>`).join("")
        : `<li class="nota">Nessuna manifestazione.</li>`;
    };
    ["#cerca", "#f-priorita", "#f-tipo", "#f-stato"].forEach((s) => $(s).addEventListener("input", disegna));
    disegna();
  }

  // ---------------------------------------------------------------- legame campi ↔ bozza
  function imposta(obj, percorso, valore) {
    const parti = percorso.split(".");
    let o = obj;
    for (let i = 0; i < parti.length - 1; i++) {
      const k = parti[i];
      if (o[k] === undefined || o[k] === null) o[k] = /^\d+$/.test(parti[i + 1]) ? [] : {};
      o = o[k];
    }
    const ultima = parti[parti.length - 1];
    if (valore === undefined) delete o[ultima]; else o[ultima] = valore;
  }
  const NULLABILI = new Set(["startDate", "endDate", "verifiedAt"]);

  function valoreCampo(el) {
    const tipo = el.dataset.tipo || "testo";
    const ultimo = el.name.split(".").pop();
    if (el.type === "checkbox") return el.checked;
    const v = el.value.trim();
    if (v === "") return NULLABILI.has(ultimo) ? null : undefined;
    switch (tipo) {
      case "int": return Number.isInteger(Number(v)) ? Number(v) : NaN;
      case "num": return Number(v.replace(",", "."));
      case "lista": return v.split(",").map((x) => x.trim()).filter(Boolean);
      case "localita": {
        const id = (v.match(/· ([0-9A-Z_]+)$/) || [])[1] || (S.localita[v] ? v : null);
        return id || "?" + v;
      }
      default: return el.value;
    }
  }

  function collegaForm(form, ridisegna) {
    const aggiorna = (e) => {
      const el = e.target;
      if (!el.name) return;
      if (el.dataset.tema) {
        const temi = new Set(S.bozza.themes || []);
        el.checked ? temi.add(el.dataset.tema) : temi.delete(el.dataset.tema);
        S.bozza.themes = [...temi];
      } else {
        imposta(S.bozza, el.name, valoreCampo(el));
      }
      pulisciPunti(S.bozza);
      S.modificata = true;
      if (el.dataset.ridisegna !== undefined) { regoleAutomatiche(el.name); ridisegna(); } else aggiornaControlli();
    };
    form.addEventListener("change", aggiorna);
    form.addEventListener("input", (e) => { if (e.target.tagName !== "SELECT" && e.target.type !== "checkbox") aggiorna(e); });
  }

  function pulisciPunti(o) {
    const pulisci = (x) => { if (x && x.point && x.point.lat === undefined && x.point.lon === undefined) delete x.point; };
    pulisci(o);
    (o.editions || []).forEach(pulisci);
  }

  // Coerenza automatica fra stato e precisione della data di un'edizione.
  function regoleAutomatiche(nome) {
    const m = nome.match(/^editions\.(\d+)\.status$/);
    if (!m) return;
    const e = S.bozza.editions[Number(m[1])];
    if (e.status === "confirmed") e.datePrecision = "verified_date";
    else if (e.datePrecision === "verified_date") e.datePrecision = e.startDate ? "traditional_day" : "unknown";
  }

  // ---------------------------------------------------------------- editor manifestazione
  function apriManifestazione(id) {
    if (id === "nuova") {
      S.bozza = { id: "", title: "", aliases: [], localityId: "", priority: 1, themes: [], recurrenceType: "fixed",
        recurrenceRule: { type: "fixedDay", month: 1, day: 1 }, geoPrecision: "municipality", evidence: [],
        editorialStatus: "draft", revision: 1, editions: [] };
      S.voce = null;
    } else {
      const v = S.manif[id];
      if (!v) { main().innerHTML = `<p class="errore">Manifestazione non trovata.</p>`; return; }
      S.voce = v;
      S.bozza = copia(v.dati);
    }
    main().innerHTML = "";
    disegnaManifestazione();
  }

  function campoTesto(nome, etichetta, valore, extra = "") {
    return `<label>${esc(etichetta)}<input name="${nome}" value="${esc(valore ?? "")}" ${extra}></label>`;
  }
  function campoData(nome, etichetta, valore, conOggi) {
    return `<label>${esc(etichetta)}<span class="riga"><input type="date" name="${nome}" value="${esc(valore ?? "")}">${conOggi ? `<button type="button" class="piccolo" data-oggi="${nome}">Oggi</button>` : ""}</span></label>`;
  }
  function campiPunto(prefisso, p, precisione) {
    return `<fieldset class="griglia3"><legend>Coordinate (facoltative, gradi decimali)</legend>
      ${campoTesto(prefisso + "point.lat", "Latitudine", p && p.lat, 'data-tipo="num" inputmode="decimal" placeholder="42.12345"')}
      ${campoTesto(prefisso + "point.lon", "Longitudine", p && p.lon, 'data-tipo="num" inputmode="decimal" placeholder="13.12345"')}
      <label>Precisione<select name="${prefisso}geoPrecision">${opzioni({ exact: "Punto esatto", venue: "Luogo dell'evento", municipality: "Solo comune", unknown: "Ignota" }, precisione, prefisso ? "—" : undefined)}</select></label>
    </fieldset>`;
  }
  function campiEvidenze(prefisso, lista) {
    const fonti = Object.values(S.fonti).map((v) => v.dati).sort((a, b) => a.publisher.localeCompare(b.publisher, "it"));
    const mappaFonti = Object.fromEntries(fonti.map((f) => [f.id, `${f.publisher} · ${R.TIPI_FONTE[f.kind].split(" ")[0]}`]));
    return `<fieldset><legend>Fonti</legend>
      ${(lista || []).map((v, i) => `<div class="evidenza">
        <label>Fonte<select name="${prefisso}evidence.${i}.sourceId">${opzioni(mappaFonti, v.sourceId, "Scegli…")}</select></label>
        ${campoTesto(`${prefisso}evidence.${i}.url`, "Indirizzo della pagina (https://…)", v.url, 'inputmode="url"')}
        ${campoData(`${prefisso}evidence.${i}.checkedAt`, "Controllata il", v.checkedAt, true)}
        <button type="button" class="piccolo rimuovi" data-rimuovi="${prefisso}evidence.${i}">Rimuovi fonte</button>
      </div>`).join("")}
      <button type="button" class="piccolo" data-aggiungi-evidenza="${prefisso}">+ Aggiungi fonte</button>
      ${fonti.length ? "" : `<p class="nota">Prima registra almeno una fonte nella sezione Fonti.</p>`}
    </fieldset>`;
  }

  function editorRegola(r) {
    const tipo = r ? r.type : "";
    const TIPI = { fixedDay: "Giorno fisso", fixedRange: "Intervallo fisso", nthWeekday: "N-esimo giorno della settimana",
      easterOffset: "Giorni dalla Pasqua", period: "Solo periodo indicativo" };
    const mese = (n, v) => `<label>Mese<select name="recurrenceRule.${n}" data-tipo="int">${opzioni(Object.fromEntries(MESI.map((m, i) => [i + 1, m])), v)}</select></label>`;
    const giorno = (n, v) => campoTesto(`recurrenceRule.${n}`, "Giorno", v, 'data-tipo="int" inputmode="numeric"');
    let campi = "";
    if (tipo === "fixedDay") campi = mese("month", r.month) + giorno("day", r.day);
    if (tipo === "fixedRange" || tipo === "period")
      campi = `<div class="griglia2">${mese("startMonth", r.startMonth)}${giorno("startDay", r.startDay)}</div><div class="griglia2">${mese("endMonth", r.endMonth)}${giorno("endDay", r.endDay)}</div>`;
    if (tipo === "nthWeekday")
      campi = mese("month", r.month) +
        `<label>Quale<select name="recurrenceRule.n" data-tipo="int">${opzioni({ 1: "primo", 2: "secondo", 3: "terzo", 4: "quarto", 5: "quinto", "-1": "ultimo" }, r.n)}</select></label>` +
        `<label>Giorno<select name="recurrenceRule.weekday" data-tipo="int">${opzioni(Object.fromEntries(GIORNI.map((g, i) => [i + 1, g])), r.weekday)}</select></label>`;
    if (tipo === "easterOffset")
      campi = campoTesto("recurrenceRule.offsetDays", "Giorni rispetto alla domenica di Pasqua (es. -2 = Venerdì santo, 49 = Pentecoste)", r.offsetDays, 'data-tipo="int" inputmode="numeric"');
    return `<label>Regola della ricorrenza<select id="tipo-regola">${opzioni(TIPI, tipo, "Nessuna regola")}</select></label>
      <div class="griglia3">${campi}</div><p id="anteprima-regola" class="nota"></p>`;
  }

  function disegnaManifestazione() {
    // conserva edizioni aperte e posizione della pagina fra un ridisegno e l'altro
    const aperte = [...document.querySelectorAll("details.edizione")].map((d) => d.open);
    const scorrimento = window.scrollY;
    const m = S.bozza, nuova = !S.voce;
    const loc = S.localita[m.localityId];
    main().innerHTML = `
      <p><a href="#/manifestazioni">← Manifestazioni</a></p>
      <h1>${nuova ? "Nuova manifestazione" : esc(m.title)}</h1>
      <form id="form" autocomplete="off">
        <section class="scheda">
          <h2>Scheda permanente</h2>
          ${campoTesto("title", "Titolo", m.title, 'required maxlength="200"')}
          ${campoTesto("aliases", "Altri nomi (separati da virgola)", (m.aliases || []).join(", "), 'data-tipo="lista"')}
          <label>Comune<input name="localityId" data-tipo="localita" list="elenco-localita" value="${esc(loc ? etichettaLocalita(loc) : "")}" placeholder="Scrivi il nome del comune"></label>
          <label>Priorità culturale<select name="priority" data-tipo="int">${opzioni(R.PRIORITA, m.priority)}</select></label>
          <fieldset><legend>Temi (sezione Cultura)</legend>${Object.entries(R.TEMI).map(([k, v]) =>
            `<label class="riga"><input type="checkbox" name="tema" data-tema="${k}"${(m.themes || []).includes(k) ? " checked" : ""}> ${esc(v)}</label>`).join("")}</fieldset>
          <label>Tipologia temporale<select name="recurrenceType" data-ridisegna>${opzioni(R.TIPOLOGIE, m.recurrenceType)}</select></label>
          ${m.recurrenceType === "occasional" ? `<p class="nota">Gli eventi occasionali non hanno regola: compaiono solo con le edizioni inserite.</p>` : editorRegola(m.recurrenceRule)}
          ${campoTesto("periodText", "Periodo documentato, a parole (es. \"seconda metà di agosto\")", m.periodText)}
          <label>Sintesi<textarea name="summary" rows="3" maxlength="2000">${esc(m.summary)}</textarea></label>
          <label>Origine e significato<textarea name="originSignificance" rows="5" maxlength="6000">${esc(m.originSignificance)}</textarea></label>
          ${campoTesto("typicalVenue", "Luogo abituale", m.typicalVenue)}
          ${campiPunto("", m.point, m.geoPrecision)}
          ${campiEvidenze("", m.evidence)}
          <label class="riga"><input type="checkbox" name="needsCheck" data-ridisegna${m.needsCheck ? " checked" : ""}> Segnala come "da verificare" (l'app mostra l'avviso anche con fonte primaria)</label>
          ${(() => { const mot = R.motivoAvviso(m, fontiDati()); return mot ? `<p class="nota avviso-app">L'app mostrerà l'avviso "informazioni da verificare" (${esc(mot)}).</p>` : ""; })()}
          <label>Stato redazionale<select name="editorialStatus">${opzioni(R.STATI_REDAZIONE, m.editorialStatus)}</select></label>
          ${campoData("lastReviewedAt", "Ultima revisione della scheda", m.lastReviewedAt, true)}
          <label>Note interne (non pubblicate)<textarea name="internal.note" rows="2">${esc((m.internal || {}).note)}</textarea></label>
        </section>
        <section class="scheda">
          <h2>Edizioni</h2>
          <p class="nota">Ogni anno o occasione è un'edizione. "Confermato" solo con data effettiva e fonte primaria verificata.</p>
          ${(m.editions || []).map((e, i) => editorEdizione(e, i)).join("") || `<p class="nota">Nessuna edizione.</p>`}
          <div class="azioni">
            <button type="button" id="nuova-edizione">+ Nuova edizione</button>
            ${m.recurrenceType !== "occasional" && m.recurrenceRule ? `<button type="button" id="da-ricorrenza">+ Edizione dalla ricorrenza</button>` : ""}
          </div>
        </section>
        <section class="scheda" id="controlli"></section>
        <section class="scheda barra-salva">
          ${campoTesto("_motivo", "Motivo della modifica (facoltativo, finisce nello storico)", "", 'id="motivo" data-ignora')}
          <button type="button" id="salva" class="primario">Salva su GitHub</button>
          ${nuova ? "" : `<button type="button" id="storico">Storico modifiche</button>`}
          <div id="elenco-storico"></div>
        </section>
      </form>`;

    const form = $("#form");
    form.addEventListener("submit", (e) => e.preventDefault());
    $("#motivo").removeAttribute("name");
    collegaForm(form, disegnaManifestazione);
    const tr = $("#tipo-regola");
    if (tr) tr.addEventListener("change", () => {
      const T = { fixedDay: { type: "fixedDay", month: 1, day: 1 }, fixedRange: { type: "fixedRange", startMonth: 1, startDay: 1, endMonth: 1, endDay: 2 },
        nthWeekday: { type: "nthWeekday", month: 1, weekday: 7, n: 1 }, easterOffset: { type: "easterOffset", offsetDays: 0 },
        period: { type: "period", startMonth: 1, startDay: 1, endMonth: 1, endDay: 31 } };
      S.bozza.recurrenceRule = tr.value ? T[tr.value] : null;
      S.modificata = true;
      disegnaManifestazione();
    });
    form.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.oggi) {
        const input = form.querySelector(`[name="${b.dataset.oggi}"]`);
        input.value = R.oggiLocale();
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (b.dataset.rimuovi) {
        const parti = b.dataset.rimuovi.split(".");
        const indice = Number(parti.pop());
        let o = S.bozza;
        for (const p of parti) o = o[p];
        if (b.dataset.rimuovi.startsWith("editions.") && parti.length === 1 && !confirm("Eliminare questa edizione? Per lo storico è meglio impostarla come annullata o archiviata.")) return;
        o.splice(indice, 1);
        S.modificata = true;
        disegnaManifestazione();
      } else if (b.dataset.aggiungiEvidenza !== undefined) {
        const pre = b.dataset.aggiungiEvidenza;
        const dest = pre ? S.bozza.editions[Number(pre.split(".")[1])] : S.bozza;
        (dest.evidence = dest.evidence || []).push({ sourceId: "", url: "", checkedAt: R.oggiLocale() });
        S.modificata = true;
        disegnaManifestazione();
      }
    });
    $("#nuova-edizione").onclick = () => aggiungiEdizione(false);
    if ($("#da-ricorrenza")) $("#da-ricorrenza").onclick = () => aggiungiEdizione(true);
    $("#salva").onclick = salvaManifestazione;
    if ($("#storico")) $("#storico").onclick = mostraStorico;
    document.querySelectorAll("details.edizione").forEach((d, i) => { if (aperte[i]) d.open = true; });
    window.scrollTo(0, scorrimento);
    aggiornaControlli();
  }

  function editorEdizione(e, i) {
    const p = `editions.${i}.`;
    return `<details class="edizione"${e._aperta || !e.id ? " open" : ""}>
      <summary><b>${esc(e.year || "Nuova")}</b> · ${esc(R.STATI[e.status] || "")} · ${esc(e.startDate ? dataLeggibile(e.startDate) : R.PRECISIONI[e.datePrecision] || "")}
        <span class="etichetta s-${esc(e.publicationState)}">${esc(R.STATI_REDAZIONE[e.publicationState] || "")}</span></summary>
      <div class="griglia3">
        ${campoTesto(p + "year", "Anno", e.year, 'data-tipo="int" inputmode="numeric"')}
        <label>Stato<select name="${p}status" data-ridisegna>${opzioni(R.STATI, e.status)}</select></label>
        <label>Precisione della data<select name="${p}datePrecision">${opzioni(R.PRECISIONI, e.datePrecision)}</select></label>
      </div>
      <div class="griglia2">${campoData(p + "startDate", "Inizio", e.startDate)}${campoData(p + "endDate", "Fine (vuota = un solo giorno)", e.endDate)}</div>
      ${campoData(p + "verifiedAt", "Verificata il (solo dopo controllo sulla fonte)", e.verifiedAt, true)}
      ${campoTesto(p + "title", "Titolo dell'edizione (se diverso)", e.title)}
      ${campoTesto(p + "timeText", "Orario (solo se noto)", e.timeText)}
      ${campoTesto(p + "venue", "Luogo", e.venue)}
      ${campiPunto(p, e.point, e.geoPrecision)}
      <div class="griglia3">
        ${campoTesto(p + "priceText", "Prezzo (solo se noto)", e.priceText)}
        ${campoTesto(p + "bookingUrl", "Prenotazione (https://…)", e.bookingUrl, 'inputmode="url"')}
        ${campoTesto(p + "officialUrl", "Pagina ufficiale (https://…)", e.officialUrl, 'inputmode="url"')}
      </div>
      ${campiEvidenze(p, e.evidence)}
      <div class="griglia2">
        <label>Pubblicazione<select name="${p}publicationState">${opzioni(R.STATI_REDAZIONE, e.publicationState)}</select></label>
        ${campoData(p + "nextReviewAt", "Prossimo controllo", e.nextReviewAt)}
      </div>
      <label>Note interne (non pubblicate)<textarea name="${p}internal.note" rows="2">${esc((e.internal || {}).note)}</textarea></label>
      <button type="button" class="piccolo rimuovi" data-rimuovi="editions.${i}">Elimina edizione</button>
    </details>`;
  }

  function aggiungiEdizione(daRicorrenza) {
    const m = S.bozza;
    const anno = Number(prompt("Anno dell'edizione:", String(R.dataIso(R.oggiLocale()).a + (daRicorrenza ? 1 : 0))));
    if (!Number.isInteger(anno) || anno < 1900 || anno > 2200) return;
    const base = "edi_" + R.slug(m.title || "edizione", 30) + "_" + anno;
    const esistenti = new Set(Object.values(S.manif).flatMap((v) => (v.dati.editions || []).map((e) => e.id)).concat((m.editions || []).map((e) => e.id)));
    let id = base, n = 2;
    while (esistenti.has(id)) id = `${base}_${n++}`;
    const e = { id, year: anno, startDate: null, endDate: null, datePrecision: "unknown", status: "to_confirm", publicationState: "draft", verifiedAt: null, evidence: [], _aperta: true };
    if (daRicorrenza) {
      const p = R.proiezione(m.recurrenceRule, anno);
      if (!p) { alert("La regola non produce una data per quell'anno."); return; }
      e.startDate = p.inizio;
      e.endDate = p.fine !== p.inizio ? p.fine : null;
      e.datePrecision = m.recurrenceRule.type === "period" ? "approximate_period" : "traditional_day";
    }
    (m.editions = m.editions || []).push(e);
    m.editions.sort((a, b) => a.year - b.year);
    S.modificata = true;
    disegnaManifestazione();
  }

  function aggiornaControlli() {
    const el = $("#controlli");
    if (!el) return;
    const m = S.bozza;
    const anteprima = $("#anteprima-regola");
    if (anteprima) {
      const a = R.dataIso(R.oggiLocale()).a;
      const righe = [a, a + 1, a + 2].map((y) => { const p = R.proiezione(m.recurrenceRule, y); return p ? `${y}: ${dataLeggibile(p.inizio)}${p.fine !== p.inizio ? " – " + dataLeggibile(p.fine) : ""}` : `${y}: nessuna data`; });
      anteprima.textContent = m.recurrenceRule ? "Anteprima (sempre \"da confermare\" nell'app): " + righe.join(" · ") : "";
    }
    const bozzaPulita = pulisciBozza(m);
    if (!bozzaPulita.id) bozzaPulita.id = "man_" + R.slug(bozzaPulita.title || "nuova", 40); // ID provvisorio fino al salvataggio
    const esito = R.validaManifestazione(bozzaPulita, { fonti: fontiDati(), localita: S.localita, altre: manifDati() });
    if (String(m.localityId || "").startsWith("?")) esito.errori.unshift("comune non riconosciuto: sceglilo dall'elenco");
    el.innerHTML = `<h2>Controlli</h2>` + (esito.errori.length || esito.avvisi.length
      ? esito.errori.map((t) => `<p class="errore">✕ ${esc(t)}</p>`).join("") + esito.avvisi.map((t) => `<p class="nota">⚠ ${esc(t)}</p>`).join("")
      : `<p class="ok">✓ Nessun problema.</p>`);
    $("#salva").disabled = esito.errori.length > 0;
    return esito;
  }

  /** Copia pronta per il salvataggio: niente campi tecnici del pannello, niente note interne vuote. */
  function pulisciBozza(m) {
    const c = copia(m);
    const pulisciInterni = (x) => { if (x.internal && !x.internal.note) delete x.internal; delete x._aperta; };
    pulisciInterni(c);
    (c.editions || []).forEach(pulisciInterni);
    if (!c.aliases) c.aliases = [];
    if (!c.themes) c.themes = [];
    if (c.recurrenceType === "occasional") c.recurrenceRule = null;
    if (c.needsCheck !== true) delete c.needsCheck;
    return c;
  }

  async function salvaManifestazione() {
    const esito = aggiornaControlli();
    if (esito.errori.length) { avviso("Correggi gli errori indicati prima di salvare.", "errore"); return; }
    const m = pulisciBozza(S.bozza);
    const nuova = !S.voce;
    if (nuova) {
      let id = "man_" + R.slug(m.title, 40), n = 2;
      while (S.manif[id]) id = `man_${R.slug(m.title, 40)}_${n++}`;
      m.id = id;
      m.revision = 1;
    } else {
      m.revision = (S.voce.dati.revision || 1) + 1;
    }
    const motivo = $("#motivo").value.trim();
    const percorso = nuova ? `${RADICE}manifestations/${m.id}.json` : S.voce.path;
    const messaggio = `Catalogo: ${nuova ? "nuova" : "modifica"} ${m.title}${motivo ? " — " + motivo : ""}`;
    $("#salva").disabled = true;
    try {
      const sha = await G.scriviJson(percorso, m, nuova ? null : S.voce.sha, messaggio);
      S.manif[m.id] = { dati: m, sha, path: percorso };
      S.modificata = false;
      avviso("Salvato su GitHub. Il controllo automatico parte tra pochi secondi.", "ok");
      if (nuova) location.hash = `#/manifestazione/${encodeURIComponent(m.id)}`; else apriManifestazione(m.id);
    } catch (e) {
      $("#salva").disabled = false;
      if (e.stato === 409 || e.stato === 422)
        avviso("Il file è stato modificato altrove dopo l'apertura. Ricarica la pagina e ripeti la modifica.", "errore");
      else avviso("Salvataggio non riuscito: " + e.message, "errore");
    }
  }

  async function mostraStorico() {
    const el = $("#elenco-storico");
    el.innerHTML = `<p class="nota">Caricamento…</p>`;
    try {
      const c = await G.cronologia(S.voce.path);
      el.innerHTML = `<ul class="elenco">${c.map((x) => `<li>${esc(new Date(x.commit.author.date).toLocaleString("it-IT"))} · ${esc(x.commit.message)}</li>`).join("")}</ul>`;
    } catch (e) { el.innerHTML = `<p class="errore">${esc(e.message)}</p>`; }
  }

  // ---------------------------------------------------------------- fonti
  function vistaFonti() {
    const righe = Object.values(S.fonti).map((v) => v.dati).sort((a, b) => a.publisher.localeCompare(b.publisher, "it"));
    main().innerHTML = `<h1>Fonti</h1>
      <div class="azioni"><a class="bottone primario" href="#/fonte/nuova">+ Nuova fonte</a></div>
      <ul class="elenco">${righe.map((f) => `<li><a href="#/fonte/${encodeURIComponent(f.id)}">${esc(f.publisher)}</a><br><span class="nota">${esc(R.TIPI_FONTE[f.kind])}${f.baseUrl ? " · " + esc(f.baseUrl) : ""}</span></li>`).join("") || `<li class="nota">Nessuna fonte registrata.</li>`}</ul>`;
  }

  function apriFonte(id) {
    if (id === "nuova") { S.voce = null; S.bozza = { id: "", publisher: "", kind: "primary" }; }
    else {
      const v = S.fonti[id];
      if (!v) { main().innerHTML = `<p class="errore">Fonte non trovata.</p>`; return; }
      S.voce = v; S.bozza = copia(v.dati);
    }
    disegnaFonte();
  }

  function disegnaFonte() {
    const f = S.bozza, nuova = !S.voce;
    main().innerHTML = `<p><a href="#/fonti">← Fonti</a></p><h1>${nuova ? "Nuova fonte" : esc(f.publisher)}</h1>
      <form id="form" autocomplete="off"><section class="scheda">
        ${campoTesto("publisher", "Ente o pubblicazione (es. Comune di …, Pro Loco di …)", f.publisher)}
        <label>Tipo<select name="kind">${opzioni(R.TIPI_FONTE, f.kind)}</select></label>
        ${campoTesto("baseUrl", "Sito (https://…)", f.baseUrl, 'inputmode="url"')}
        ${campoTesto("licence", "Licenza o condizioni d'uso dei contenuti", f.licence)}
        ${campoTesto("termsUrl", "Pagina delle condizioni (https://…)", f.termsUrl, 'inputmode="url"')}
        ${campoData("checkedAt", "Controllata il", f.checkedAt, true)}
        <label>Note interne (non pubblicate)<textarea name="internal.note" rows="2">${esc((f.internal || {}).note)}</textarea></label>
      </section><section class="scheda" id="controlli"></section>
      <section class="scheda barra-salva"><button type="button" id="salva" class="primario">Salva su GitHub</button></section></form>`;
    const form = $("#form");
    form.addEventListener("submit", (e) => e.preventDefault());
    const controlla = () => {
      const c = copia(S.bozza);
      if (!c.id) c.id = "src_" + R.slug(c.publisher || "fonte", 40);
      const e = R.validaFonte(c);
      $("#controlli").innerHTML = `<h2>Controlli</h2>` + (e.errori.map((t) => `<p class="errore">✕ ${esc(t)}</p>`).join("") || `<p class="ok">✓ Nessun problema.</p>`);
      $("#salva").disabled = e.errori.length > 0;
      return e;
    };
    form.addEventListener("input", (ev) => { if (ev.target.name) { imposta(S.bozza, ev.target.name, valoreCampo(ev.target)); S.modificata = true; controlla(); } });
    form.addEventListener("change", (ev) => { if (ev.target.name) { imposta(S.bozza, ev.target.name, valoreCampo(ev.target)); S.modificata = true; controlla(); } });
    form.addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-oggi]");
      if (b) { const i = form.querySelector(`[name="${b.dataset.oggi}"]`); i.value = R.oggiLocale(); i.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    $("#salva").onclick = async () => {
      if (controlla().errori.length) return;
      const f2 = copia(S.bozza);
      if (f2.internal && !f2.internal.note) delete f2.internal;
      if (nuova) { let id = "src_" + R.slug(f2.publisher, 40), n = 2; while (S.fonti[id]) id = `src_${R.slug(f2.publisher, 40)}_${n++}`; f2.id = id; }
      const percorso = nuova ? `${RADICE}sources/${f2.id}.json` : S.voce.path;
      $("#salva").disabled = true;
      try {
        const sha = await G.scriviJson(percorso, f2, nuova ? null : S.voce.sha, `Catalogo: ${nuova ? "nuova fonte" : "modifica fonte"} ${f2.publisher}`);
        S.fonti[f2.id] = { dati: f2, sha, path: percorso };
        S.modificata = false;
        avviso("Fonte salvata su GitHub.", "ok");
        location.hash = "#/fonti";
      } catch (e) { $("#salva").disabled = false; avviso("Salvataggio non riuscito: " + e.message, "errore"); }
    };
    controlla();
  }

  // ---------------------------------------------------------------- località
  function vistaLocalita() {
    main().innerHTML = `<h1>Comuni</h1><p class="nota">Elenco Istat dei comuni abruzzesi (sola lettura). Il punto indicato è interno al territorio comunale, non il centro del paese: per un evento è meglio inserire le coordinate del luogo.</p>
      <input id="cerca" type="search" placeholder="Cerca un comune"><ul id="lista" class="elenco"></ul>`;
    const disegna = () => {
      const q = R.normalizza($("#cerca").value);
      const r = S.listaLocalita.filter((l) => !q || R.normalizza(l.name).includes(q)).slice(0, 80);
      $("#lista").innerHTML = r.map((l) => `<li>${esc(l.name)} (${esc(l.province)}) <span class="nota">· ${esc(l.id)}${l.point ? ` · ${l.point.lat}, ${l.point.lon}` : ""}</span></li>`).join("");
    };
    $("#cerca").addEventListener("input", disegna);
    disegna();
  }

  // ---------------------------------------------------------------- avvio
  document.addEventListener("DOMContentLoaded", () => {
    $("#esci").onclick = () => { if (confirm("Uscire e dimenticare il token su questo dispositivo?")) { G.esci(); location.hash = ""; location.reload(); } };
    $("#ricarica").onclick = async () => { if (S.modificata && !confirm("Ci sono modifiche non salvate. Ricaricare?")) return; S.caricato = false; await avvia(); };
    avvia();
  });
})();
