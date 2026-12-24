// Accesso al repository del catalogo tramite l'API REST di GitHub, con il token personale di Walter.
// Il token resta solo su questo dispositivo; il codice del pannello non contiene segreti.
(function (radice) {
  "use strict";
  const REPO = { owner: "MrWalter11", repo: "abruzzo-app", branch: "main" };
  const API = "https://api.github.com";
  const CHIAVE_TOKEN = "abruzzo-admin-token";

  const leggiToken = () => localStorage.getItem(CHIAVE_TOKEN) || sessionStorage.getItem(CHIAVE_TOKEN);
  function salvaToken(t, ricorda) {
    esci();
    (ricorda ? localStorage : sessionStorage).setItem(CHIAVE_TOKEN, t.trim());
  }
  function esci() {
    localStorage.removeItem(CHIAVE_TOKEN);
    sessionStorage.removeItem(CHIAVE_TOKEN);
  }

  async function chiama(metodo, percorso, corpo) {
    const r = await fetch(API + percorso, {
      method: metodo,
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + leggiToken(),
        "X-GitHub-Api-Version": "2022-11-28",
        ...(corpo ? { "Content-Type": "application/json" } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (!r.ok) {
      let msg = "";
      try { msg = (await r.json()).message || ""; } catch (_) { /* nessun corpo */ }
      const err = new Error(`GitHub ${r.status}: ${msg}`);
      err.stato = r.status;
      throw err;
    }
    return r.status === 204 ? null : r.json();
  }

  // UTF-8 <-> base64 senza perdere accenti
  function b64DaTesto(t) {
    const byte = new TextEncoder().encode(t);
    let s = "";
    for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode.apply(null, byte.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function testoDaB64(b) {
    const bin = atob(b.replace(/\n/g, ""));
    const byte = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) byte[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(byte);
  }

  const base = `/repos/${REPO.owner}/${REPO.repo}`;

  async function verificaAccesso() {
    const r = await chiama("GET", base);
    if (!r.permissions || !r.permissions.push) throw new Error("Il token non ha il permesso di scrittura sul repository.");
    return r;
  }

  /** Elenco dei file sotto una cartella, con lo sha di ciascuno. */
  async function elencaFile(prefisso) {
    const t = await chiama("GET", `${base}/git/trees/${REPO.branch}?recursive=1`);
    return t.tree.filter((x) => x.type === "blob" && x.path.startsWith(prefisso));
  }

  async function leggiJson(percorso) {
    const r = await chiama("GET", `${base}/contents/${encodeURI(percorso)}?ref=${REPO.branch}`);
    const testo = r.content ? testoDaB64(r.content) : testoDaB64((await chiama("GET", `${base}/git/blobs/${r.sha}`)).content);
    return { dati: JSON.parse(testo), sha: r.sha };
  }

  /** Scrive un file JSON con un commit. sha = versione letta (null per un file nuovo). */
  async function scriviJson(percorso, dati, sha, messaggio) {
    const corpo = {
      message: messaggio,
      content: b64DaTesto(JSON.stringify(dati, null, 2) + "\n"),
      branch: REPO.branch,
      ...(sha ? { sha } : {}),
    };
    const r = await chiama("PUT", `${base}/contents/${encodeURI(percorso)}`, corpo);
    return r.content.sha;
  }

  async function ultimiControlli(workflow = "test-catalogo.yml") {
    const r = await chiama("GET", `${base}/actions/workflows/${workflow}/runs?per_page=1&branch=${REPO.branch}`);
    return r.workflow_runs[0] || null;
  }

  async function cronologia(percorso) {
    return chiama("GET", `${base}/commits?path=${encodeURIComponent(percorso)}&per_page=20`);
  }

  radice.GitHub = { REPO, leggiToken, salvaToken, esci, verificaAccesso, elencaFile, leggiJson, scriviJson, ultimiControlli, cronologia };
})(globalThis);
