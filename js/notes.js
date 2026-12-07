// Onglet « Notes » : ouvre la note quotidienne d'Obsidian (sur OneDrive) et l'enregistre au fil de la frappe.
// Module piloté par app.js : il partage la connexion, les réglages, les dialogues et l'assistant IA.

import * as auth from './auth.js';
import * as graph from './graph.js';
import * as daily from './daily.js';
import { renderMarkdown, toggleTask, headingElement } from './markdown.js';
import { createEditor } from './editor.js';

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn(e); } },
};
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const todayStr = () => ymd(new Date());
const SAVE_DELAY = 1200;
const KEEP_CACHE = 40; // notes gardées sur le téléphone (ouverture hors ligne, jours récents)

let ctx = null; // fourni par app.js : settings(), patchSettings(), toast(), banner(), handleError(), openDlg(), closeDlg(), setTitle(), onSelection()
const S = () => ctx.settings();
const cfg = () => ({ ...daily.DEFAULT_DAILY, ...(S().daily || {}) });

// cache : chemin -> { id, eTag, text, at } ; drafts : chemin -> { text, baseText, baseETag, at }
let cache = LS.get('nq.cache', {});
let drafts = LS.get('nq.drafts', {});
const saveCache = () => {
  const keys = Object.keys(cache).sort((a, b) => (cache[b].at || 0) - (cache[a].at || 0));
  for (const k of keys.slice(KEEP_CACHE)) delete cache[k];
  LS.set('nq.cache', cache);
};
const saveDrafts = () => LS.set('nq.drafts', drafts);

// Note affichée
const cur = {
  date: todayStr(), follow: true, // follow : suit « aujourd'hui » (passage à minuit)
  rel: '', full: '', // chemin relatif au coffre sans .md / chemin OneDrive complet avec .md
  exists: null, id: null, eTag: null,
  base: '', // dernier texte connu sur OneDrive (ou modèle si la note n'existe pas encore)
  fm: '', // frontmatter brut, conservé à l'identique
  loaded: false,
};
let active = false, ready = null;
let ed = null; // éditeur avec mise en forme en direct (editor.js)
let saveTimer = null, saving = null;
let mode = LS.get('nq.mode', null) ?? LS.get('nq.settings', {}).mode ?? 'edit';

const isNetErr = e => !navigator.onLine || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message));
function fail(e, { quiet = false } = {}) {
  if (isNetErr(e)) { console.warn(e); if (!quiet) ctx.toast('Pas de réseau'); return; }
  if (quiet && !(e instanceof auth.NeedLogin)) { console.warn(e); return; }
  ctx.handleError(e);
}
function setState(kind, text) {
  const s = $('#ntState');
  s.className = kind || '';
  s.textContent = text || '';
}

// ---------- Note quotidienne ----------
const vaultName = () => (S().vaultPath || '').split('/').filter(Boolean).pop() || '';
export const configured = () => !!(S().clientId && S().vaultPath);

function pathsFor(dateStr) {
  const rel = daily.dailyPath(fromYmd(dateStr), cfg());
  return { rel, full: graph.joinPath(S().vaultPath, rel + '.md') };
}

async function readTemplate() {
  const file = daily.templateFile(cfg().template);
  if (!file) return '';
  const k = 'nq.tpl';
  const c = LS.get(k, null);
  if (c && c.file === file && Date.now() - c.at < 864e5) return c.text;
  try {
    const text = await graph.readPath(graph.joinPath(S().vaultPath, file));
    LS.set(k, { file, text, at: Date.now() });
    return text;
  } catch (e) {
    if (c && c.file === file) return c.text; // hors ligne : dernière version connue
    if (e.status === 404) { ctx.toast(`Modèle introuvable : ${file}`, { error: true }); return ''; }
    throw e;
  }
}

async function initialText(dateStr) {
  const tpl = await readTemplate().catch(() => '');
  const title = cur.rel.split('/').pop();
  return daily.applyTemplate(tpl, fromYmd(dateStr), { ...cfg(), title });
}

/** Texte complet tel qu'il doit être enregistré. */
const fullText = () => cur.fm + ed.value;

function showText(text, { keepCursor = false } = {}) {
  const { fm, body } = daily.splitRaw(text);
  cur.fm = fm;
  ed.setValue(body, { keepCursor });
  if (mode === 'read') renderPreview();
}

export function renderHeader() {
  if (!active) return;
  const t = cur.date === todayStr() ? "Aujourd'hui"
    : new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(fromYmd(cur.date));
  ctx.setTitle(t);
  $('#ntDatePick').value = cur.date;
  $('#ntPath').textContent = cur.rel ? cur.rel + '.md' : '';
  $('#ntPath').href = cur.rel ? `obsidian://open?vault=${encodeURIComponent(vaultName())}&file=${encodeURIComponent(cur.rel)}` : '#';
}

/** Ouvre la note d'un jour : affichage immédiat (brouillon ou cache), puis OneDrive. */
export async function openDay(dateStr, { follow = dateStr === todayStr() } = {}) {
  if (cur.loaded && dateStr !== cur.date) await flush();
  Object.assign(cur, { date: dateStr, follow, ...pathsFor(dateStr), exists: null, id: null, eTag: null, base: '', fm: '', loaded: false });
  renderHeader();
  const dr = drafts[cur.full], c = cache[cur.full];
  if (c) Object.assign(cur, { exists: true, id: c.id, eTag: c.eTag, base: c.text });
  showText(dr ? dr.text : (c ? c.text : ''));
  if (dr) setState('dirty', 'Pas encore envoyé'); else setState('', c ? '' : '…');
  cur.loaded = true;
  renderRecent();
  await refresh();
  renderRecent();
}

/** Relit la note sur OneDrive (sauf si tu as des modifications pas encore enregistrées). */
export async function refresh({ quiet = false } = {}) {
  if (!cur.loaded) return;
  if (!configured() || !auth.isLoggedIn()) {
    if (!drafts[cur.full] && !cache[cur.full]) { showText(''); setState('', ''); }
    return;
  }
  const path = cur.full, date = cur.date;
  try {
    const item = await graph.getItem(path);
    if (path !== cur.full) return; // on a changé de jour entre-temps
    if (!item) {
      const tpl = await initialText(date);
      if (path !== cur.full) return;
      Object.assign(cur, { exists: false, id: null, eTag: null, base: tpl });
      delete cache[path]; saveCache();
      if (!drafts[path]) { showText(tpl); setState('', 'Nouvelle note'); }
      else scheduleSave(0);
      return;
    }
    const c = cache[path];
    const text = c && c.eTag === item.eTag ? c.text : await graph.readItem(item);
    if (path !== cur.full) return;
    Object.assign(cur, { exists: true, id: item.id, eTag: item.eTag, base: text });
    cache[path] = { id: item.id, eTag: item.eTag, text, at: Date.now() }; saveCache();
    if (drafts[path]) { scheduleSave(0); return; } // le brouillon part, avec contrôle de conflit
    showText(text, { keepCursor: true });
    setState('', 'Enregistré');
  } catch (e) {
    if (isNetErr(e)) setState('offline', drafts[path] ? 'Hors ligne · gardé sur le téléphone' : 'Hors ligne');
    fail(e, { quiet: quiet || isNetErr(e) });
  }
}

// ---------- Enregistrement ----------
function onInput() {
  const text = fullText();
  if (text === cur.base && !drafts[cur.full]) { setState('', 'Enregistré'); return; }
  drafts[cur.full] = { text, baseText: drafts[cur.full]?.baseText ?? cur.base, baseETag: drafts[cur.full]?.baseETag ?? cur.eTag, at: Date.now() };
  if (text === cur.base) delete drafts[cur.full];
  saveDrafts();
  setState('dirty', 'Modifié');
  scheduleSave();
  clearTimeout(rcTimer); rcTimer = setTimeout(renderRecent, 600);
}
function scheduleSave(ms = SAVE_DELAY) { clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveNow(); }, ms); }
export async function flush() { clearTimeout(saveTimer); if (drafts[cur.full]) await saveNow(); else if (saving) await saving; }

function saveNow() {
  if (saving) { return saving.then(() => (drafts[cur.full] ? saveNow() : null)); }
  saving = doSave().finally(() => { saving = null; });
  return saving;
}

async function doSave() {
  const path = cur.full;
  const dr = drafts[path];
  if (!dr || !configured() || !auth.isLoggedIn()) return;
  if (cur.exists === null) { if (navigator.onLine) refresh({ quiet: true }); return; } // état OneDrive inconnu : on relit d'abord
  const text = dr.text;
  setState('saving', 'Enregistrement…');
  try {
    let item;
    if (!cur.exists) {
      const slash = path.lastIndexOf('/');
      try {
        item = await graph.createFile(path.slice(0, slash), path.slice(slash + 1), text, 'fail');
      } catch (e) {
        if (e.status !== 409) throw e;
        item = await mergeCreated(path, text); // créée entre-temps (Obsidian l'a ouverte ailleurs)
        if (!item) return;
      }
    } else {
      try {
        item = await graph.writeFile(cur.id, text, cur.eTag);
      } catch (e) {
        if (e.status !== 412) throw e;
        item = await resolveConflict(path, text, dr);
        if (!item) return;
      }
    }
    const saved = item.__text ?? text;
    if (path === cur.full) Object.assign(cur, { exists: true, id: item.id, eTag: item.eTag, base: saved });
    cache[path] = { id: item.id, eTag: item.eTag, text: saved, at: Date.now() }; saveCache();
    if (drafts[path] && drafts[path].text === text) delete drafts[path];
    else if (drafts[path]) Object.assign(drafts[path], { baseText: saved, baseETag: item.eTag });
    saveDrafts();
    if (path === cur.full) {
      if (item.__text !== undefined) showText(saved, { keepCursor: true });
      setState(drafts[path] ? 'dirty' : '', drafts[path] ? 'Modifié' : 'Enregistré');
    }
  } catch (e) {
    if (isNetErr(e)) { setState('offline', 'Hors ligne · gardé sur le téléphone'); return; }
    setState('error', 'Non enregistré');
    fail(e);
  }
}

/** Brouillons d'autres jours restés sur le téléphone (écrits hors ligne) : envoyés s'il n'y a aucun conflit. */
async function flushOtherDrafts() {
  if (!configured() || !auth.isLoggedIn()) return;
  for (const [path, dr] of Object.entries(drafts)) {
    if (path === cur.full) continue;
    try {
      const item = await graph.getItem(path);
      let out;
      if (!item) {
        const i = path.lastIndexOf('/');
        out = await graph.createFile(path.slice(0, i), path.slice(i + 1), dr.text, 'fail');
      } else if (item.eTag === dr.baseETag) {
        out = await graph.writeFile(item.id, dr.text, item.eTag);
      } else continue; // modifiée ailleurs : on laisse le brouillon, il sera proposé à l'ouverture du jour
      cache[path] = { id: out.id, eTag: out.eTag, text: dr.text, at: Date.now() };
      delete drafts[path];
    } catch (e) { if (isNetErr(e)) return; console.warn(path, e); }
  }
  saveCache(); saveDrafts();
}

/** La note a été créée ailleurs juste avant nous : on ajoute ce que tu as écrit à la fin. */
async function mergeCreated(path, mine) {
  const item = await graph.getItem(path);
  const theirs = await graph.readItem(item);
  const tpl = cur.base;
  let merged;
  if (!theirs.trim() || theirs.trim() === tpl.trim()) merged = mine;
  else {
    const typed = mine.startsWith(tpl) ? mine.slice(tpl.length) : mine;
    merged = typed.trim() ? theirs.replace(/\s*$/, '') + '\n\n' + typed.trim() + '\n' : theirs;
    ctx.toast('La note existait déjà : ton texte a été ajouté à la fin.');
  }
  const out = await graph.writeFile(item.id, merged, item.eTag);
  out.__text = merged;
  return out;
}

/** La note a changé sur OneDrive depuis ta dernière lecture. */
async function resolveConflict(path, mine, dr) {
  const item = await graph.getItem(path);
  if (!item) { cur.exists = false; return graph.createFile(path.slice(0, path.lastIndexOf('/')), path.slice(path.lastIndexOf('/') + 1), mine, 'fail'); }
  const theirs = await graph.readItem(item);
  const base = dr.baseText ?? cur.base;
  const write = async t => { const o = await graph.writeFile(item.id, t, item.eTag); o.__text = t; return o; };
  // Contenu identique (seules les métadonnées ont bougé) ou modification déjà présente
  if (theirs === base || theirs === mine) return write(mine);
  // Chacun n'a fait qu'ajouter à la fin : on garde les deux ajouts
  if (theirs.startsWith(base) && mine.startsWith(base)) {
    const a = theirs.slice(base.length), b = mine.slice(base.length);
    ctx.toast('Note complétée ailleurs entre-temps : les deux ajouts sont gardés.');
    return write(base + a.replace(/\s*$/, '') + (b.trim() ? '\n' + b.replace(/^\s+/, '') : ''));
  }
  // Sinon : tu choisis
  const choice = await askConflict();
  if (choice === 'mine') return write(mine);
  try { await navigator.clipboard.writeText(daily.splitRaw(mine).body); ctx.toast('Ta version est copiée dans le presse-papier.'); } catch { /* ignore */ }
  delete drafts[path]; saveDrafts();
  cache[path] = { id: item.id, eTag: item.eTag, text: theirs, at: Date.now() }; saveCache();
  if (path === cur.full) { Object.assign(cur, { id: item.id, eTag: item.eTag, base: theirs }); showText(theirs); setState('', 'Enregistré'); }
  return null;
}

function askConflict() {
  return new Promise(res => {
    const d = $('#dlgConflict');
    let choice = 'mine'; // fermée sans choisir : on garde la tienne (l'autre reste dans l'historique OneDrive)
    $('#ntMine').onclick = () => { choice = 'mine'; ctx.closeDlg(d); };
    $('#ntTheirs').onclick = () => { choice = 'theirs'; ctx.closeDlg(d); };
    d.addEventListener('close', () => res(choice), { once: true });
    ctx.openDlg(d);
  });
}

// ---------- Lecture / écriture ----------
const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
/** ![[image]] ou ![[note#Titre]] dans un aperçu : image, ou texte de la note / section citée. */
function fillEmbeds(box, relOf) {
  for (const el of box.querySelectorAll('.embed')) {
    const t = el.dataset.embed, w = parseInt(el.dataset.w, 10), rel = relOf(el);
    const bad = () => { el.textContent = `⚠ ${t}`; };
    if (!IMG.test(t.split('#')[0].trim())) {
      el.classList.add('embed-note');
      Promise.resolve(ctx.embedNote(t, rel + '.md')).then(h => { if (h) el.innerHTML = h; else bad(); }).catch(bad);
      continue;
    }
    el.innerHTML = `<img alt=""${w ? ` style="width:${w}px"` : ''}>`;
    Promise.resolve(ctx.loadImage(t, rel)).then(u => { if (u) el.querySelector('img').src = u; else bad(); }).catch(bad);
  }
}
function renderPreview() {
  const body = ed.value;
  const off = cur.fm ? cur.fm.split('\n').length - 1 : 0;
  $('#preview').innerHTML = body.trim() ? renderMarkdown(body, off, { embeds: true }) : '<p class="hint">Note vide.</p>';
  fillEmbeds($('#preview'), () => cur.rel);
}
/** [[#Titre]] : va au titre dans la note du jour (lecture ou modification). */
function goToSection(section) {
  if (mode === 'read') {
    const h = headingElement($('#preview'), ed.value, section);
    if (h) { h.scrollIntoView({ block: 'start', behavior: 'smooth' }); h.classList.remove('flash'); void h.offsetWidth; h.classList.add('flash'); return; }
  } else if (ed.scrollToHeading(section)) return;
  ctx.toast(`Section « ${section} » introuvable`);
}
/** Lien cliqué dans la note du jour : titre de cette note, sinon ouverture dans le Coffre. */
function followLink(target) {
  const t = target.split('|')[0];
  if (t.startsWith('#')) { goToSection(t.slice(1).replace(/^\^/, '')); return; }
  ctx.openLink(target);
}
function setMode(m, { focus = true } = {}) {
  mode = m; LS.set('nq.mode', m);
  const read = m === 'read';
  ed.hidden = read;
  $('#preview').hidden = !read;
  const b = $('#btnMode');
  b.setAttribute('aria-pressed', String(read));
  b.setAttribute('aria-label', read ? 'Modifier' : 'Lecture');
  b.innerHTML = `<svg><use href="#${read ? 'i-edit' : 'i-eye'}"/></svg>`;
  if (read) renderPreview(); else if (focus && active) focusEnd();
  ctx.onSelection();
}
export const toggleMode = () => setMode(mode === 'read' ? 'edit' : 'read');

/** Curseur à la fin de la note, prêt à écrire. */
function focusEnd() {
  ed.focusEnd();
}

/** Texte sélectionné dans la note (pour « Envoyer à l'IA »). */
export function selection() {
  if (!active) return '';
  if (mode === 'read') {
    const s = getSelection();
    return s && $('#preview').contains(s.anchorNode) ? String(s).trim() : '';
  }
  return ed.hasFocus ? ed.selectionText().trim() : '';
}

/** Note affichée : chemin relatif au coffre (sans .md), pour un lien [[…]]. */
export const current = () => ({ rel: cur.rel, date: cur.date, label: cur.rel.split('/').pop() });

// ---------- Config Obsidian ----------
export async function readObsidianConfig(vaultPath = S().vaultPath) {
  const tryRead = async p => { try { return await graph.readPath(graph.joinPath(vaultPath, p)); } catch (e) { if (e.status === 404) return null; throw e; } };
  for (const dir of ['.obsidian', '.obsidian-mobile']) {
    const files = {
      'daily-notes.json': await tryRead(`${dir}/daily-notes.json`),
      'periodic-notes': await tryRead(`${dir}/plugins/periodic-notes/data.json`),
      'templates.json': await tryRead(`${dir}/templates.json`),
    };
    if (files['daily-notes.json'] || files['periodic-notes']) return daily.configFromObsidian(files);
  }
  return daily.configFromObsidian({});
}
export const previewPath = c => daily.dailyPath(new Date(), { ...daily.DEFAULT_DAILY, ...c }) + '.md';

/** Première ouverture : reprend les réglages de note quotidienne d'Obsidian. */
function ensureReady() {
  if (!ready) {
    ready = (async () => {
      if (!S().dailyImported && configured() && auth.isLoggedIn()) {
        try {
          const c = await readObsidianConfig();
          ctx.patchSettings({ daily: { ...c, locale: cfg().locale || 'fr' }, dailyImported: true });
        } catch (e) { fail(e, { quiet: true }); }
      }
    })();
  }
  return ready;
}

// ---------- Jours récents (panneau latéral) et « Tout relire » ----------
// Période : 7 à 31 jours (notes relues une à une sur OneDrive), ou 0 = tout (notes du jour trouvées dans l'index du coffre).
const RC_DAYS = [7, 14, 21, 31, 0];
const RC_STEP = 60; // jours affichés à la fois dans le panneau (« Voir plus » pour la suite)
const RV_STEP = 15; // notes rendues à la fois dans « Tout relire » (la suite en défilant)
const RC_YEARS = 40; // « Tout » : jusqu'où remonter au plus
const rc = {
  days: RC_DAYS.includes(LS.get('nq.recentDays', 21)) ? LS.get('nq.recentDays', 21) : 21,
  pinned: LS.get('nq.recentOpen', true), // grand écran : panneau affiché à côté de la note
  drawer: false, // petit écran : panneau ouvert par-dessus la note
  q: '', loading: false, at: 0, failed: false, limit: RC_STEP,
  newestFirst: LS.get('nq.reviewNewest', true),
  vault: null, // index du coffre : chemin en minuscules -> { eTag, text }
  allDates: null, allKey: '', // « Tout » : jours qui ont une note, mémorisés
};
const memo = new Map(); // date -> { text, d } : aperçus déjà calculés
const rv = { list: [], shown: 0, obs: null };
let rcTimer = null;
const all = () => rc.days === 0;
const wide = () => matchMedia('(min-width: 900px)').matches;
const rcVisible = () => active && configured() && (wide() ? rc.pinned : rc.drawer);
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
const fmtDay = (d, o) => new Intl.DateTimeFormat('fr-FR', o).format(fromYmd(d));
const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const periodLabel = () => (all() ? 'tout' : `${rc.days} derniers jours`);

/** « Tout » : jours (du plus récent au plus ancien) dont la note existe dans l'index du coffre. */
function allDailyDates() {
  const v = rc.vault;
  const key = v ? `${v.size}|${JSON.stringify(cfg())}|${todayStr()}` : '';
  if (rc.allDates && key === rc.allKey) return rc.allDates;
  const out = [todayStr()];
  if (v) {
    const folder = (cfg().folder || '').toLowerCase().replace(/^\/+|\/+$/g, '');
    let total = 0;
    for (const p of v.keys()) if (!folder || p.startsWith(folder + '/')) total++;
    let found = v.has(pathsFor(todayStr()).rel.toLowerCase() + '.md') ? 1 : 0;
    const d = fromYmd(todayStr());
    for (let i = 1; i < RC_YEARS * 366 && found < total; i++) {
      d.setDate(d.getDate() - 1);
      const date = ymd(d);
      if (v.has(daily.dailyPath(d, cfg()).toLowerCase() + '.md')) { out.push(date); found++; }
    }
  }
  // notes gardées sur le téléphone mais pas encore dans l'index
  const known = new Set(out);
  for (const full of [...Object.keys(cache), ...Object.keys(drafts)]) {
    const m = recentByFull(full);
    if (m && !known.has(m)) { out.push(m); known.add(m); }
  }
  out.sort((a, b) => b.localeCompare(a));
  rc.allDates = out; rc.allKey = key;
  return out;
}
/** Jour d'une note du cache (31 derniers jours seulement : le reste vient de l'index). */
function recentByFull(full) {
  const d = fromYmd(todayStr());
  for (let i = 0; i < 31; i++) { if (pathsFor(ymd(d)).full === full) return ymd(d); d.setDate(d.getDate() - 1); }
  return null;
}

function recentDates() {
  if (all()) return allDailyDates();
  const out = [], d = fromYmd(todayStr());
  for (let i = 0; i < rc.days; i++) { out.push(ymd(d)); d.setDate(d.getDate() - 1); }
  return out;
}

/** Modèle appliqué à un jour (ses lignes ne comptent pas comme du contenu). */
function templateFor(date, rel) {
  const file = daily.templateFile(cfg().template);
  const c = file ? LS.get('nq.tpl', null) : null;
  if (!c || c.file !== file) return '';
  return daily.applyTemplate(c.text, fromYmd(date), { ...cfg(), title: rel.split('/').pop() });
}

/** Texte connu d'un jour : note ouverte, brouillon, puis cache ou index du coffre (le plus frais d'abord). */
function textOf(full, rel) {
  if (full === cur.full && cur.loaded) return fullText();
  if (drafts[full]) return drafts[full].text;
  const v = rc.vault?.get(rel.toLowerCase() + '.md'), c = cache[full];
  if (all()) return v?.text ?? c?.text ?? null; // l'index vient d'être synchronisé
  return c?.text ?? v?.text ?? null; // le cache vient d'être relu jour par jour
}

/** Jours de la période, avec leur texte et leur aperçu. */
function recentEntries() {
  return recentDates().map(date => {
    const { rel, full } = pathsFor(date);
    const text = textOf(full, rel);
    if (text == null) return { date, rel, full, known: false, empty: true };
    let m = memo.get(date);
    if (!m || m.text !== text) { m = { text, d: daily.digest(text, templateFor(date, rel)) }; memo.set(date, m); }
    return { date, rel, full, known: true, text, ...m.d };
  });
}

/** Met à jour les notes de la période : jour par jour sur OneDrive, ou index du coffre pour « Tout ». */
export async function loadRecent({ force = false } = {}) {
  if (!configured() || rc.loading) return;
  if (!rc.vault) { rc.vault = await ctx.noteTexts().catch(() => null); scheduleRecent(); }
  if (!auth.isLoggedIn()) return;
  if (!force && Date.now() - rc.at < 120e3) return;
  rc.loading = true; rc.failed = false; renderRecent();
  await readTemplate().catch(() => '');
  let stop = false, changed = false;
  if (all()) {
    try { await ctx.syncIndex(); } catch (e) { stop = true; rc.failed = true; }
    rc.vault = await ctx.noteTexts().catch(() => rc.vault);
    if (!navigator.onLine) { stop = true; rc.failed = true; }
  } else {
    const todo = recentDates().map(d => pathsFor(d).full).filter(f => f !== cur.full);
    const worker = async () => {
      while (todo.length && !stop) {
        const full = todo.shift();
        try {
          const item = await graph.getItem(full);
          if (!item) { if (cache[full]) { delete cache[full]; changed = true; } continue; }
          const c = cache[full];
          const text = c && c.eTag === item.eTag ? c.text : await graph.readItem(item);
          cache[full] = { id: item.id, eTag: item.eTag, text, at: Date.now() };
          if (!c || c.text !== text) { changed = true; scheduleRecent(); }
        } catch (e) {
          if (isNetErr(e) || e instanceof auth.NeedLogin) { stop = true; rc.failed = true; } else console.warn(full, e);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (changed) saveCache();
  }
  rc.loading = false;
  if (!stop) rc.at = Date.now();
  renderRecent();
  if ($('#dlgReview').open) renderReview({ keep: true });
}

const scheduleRecent = () => { clearTimeout(rcTimer); rcTimer = setTimeout(() => { renderRecent(); if ($('#dlgReview').open) renderReview({ keep: true }); }, 150); };

/** Semaine (lundi) d'un jour, pour regrouper. */
const mondayOf = date => { const d = fromYmd(date); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
function weekLabel(monday) {
  const diff = Math.round((fromYmd(mondayOf(todayStr())) - fromYmd(monday)) / 6048e5);
  if (diff === 0) return 'Cette semaine';
  if (diff === 1) return 'Semaine dernière';
  const sameYear = fromYmd(monday).getFullYear() === new Date().getFullYear();
  return 'Semaine du ' + fmtDay(monday, sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}
function relDay(date) {
  const n = Math.round((fromYmd(todayStr()) - fromYmd(date)) / 864e5);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Hier';
  if (n < 60) return `Il y a ${n} jours`;
  if (n < 730) return `Il y a ${Math.round(n / 30.4)} mois`;
  return `Il y a ${Math.floor(n / 365.25)} ans`;
}
const longDate = date => capFirst(fmtDay(date, fromYmd(date).getFullYear() === new Date().getFullYear()
  ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));

/** Lignes à montrer : les premières, ou celles qui contiennent le filtre (surligné). */
function snippetLines(e, max) {
  const q = daily.fold(rc.q.trim());
  let lines = e.lines;
  if (q) lines = lines.filter(l => daily.fold(l.text).includes(q));
  return lines.slice(0, max).map(l => {
    let h = escH(l.text);
    if (q) {
      const f = daily.fold(l.text), i = f.indexOf(q);
      if (i >= 0 && f.length === l.text.length) h = escH(l.text.slice(0, i)) + '<mark>' + escH(l.text.slice(i, i + q.length)) + '</mark>' + escH(l.text.slice(i + q.length));
    }
    return `<span class="${l.heading ? 'h' : ''}">${h}</span>`;
  }).join('');
}
const matches = e => !rc.q.trim() || daily.fold(e.text).includes(daily.fold(rc.q.trim()));

export function renderRecent() {
  const view = $('#notesView');
  if (!view) return;
  const on = rcVisible();
  view.classList.toggle('rc-on', on);
  view.classList.toggle('rc-drawer', on && !wide());
  $('#btnRecent').setAttribute('aria-pressed', String(on));
  if (!on) return;
  $('#rcDays').value = String(rc.days);
  const entries = recentEntries();
  const shown = entries.filter(e => !e.empty && matches(e));
  const written = entries.filter(e => !e.empty);
  let html = '', week = '';
  for (const e of shown.slice(0, rc.limit)) {
    const w = mondayOf(e.date);
    if (w !== week) { week = w; html += `<div class="rc-week">${weekLabel(w)}</div>`; }
    const t = e.tasks.total ? `<span class="rc-tasks${e.tasks.done === e.tasks.total ? ' done' : ''}">☑ ${e.tasks.done}/${e.tasks.total}</span>` : '';
    html += `<button type="button" class="rc-item${e.date === cur.date ? ' on' : ''}${e.date === todayStr() ? ' today' : ''}" data-date="${e.date}" title="${escH(longDate(e.date))}">
      <span class="rc-date"><small>${escH(fmtDay(e.date, { weekday: 'short' }).replace('.', ''))}</small><b>${fromYmd(e.date).getDate()}</b></span>
      <span class="rc-body"><span class="rc-snip">${snippetLines(e, 3)}</span>${t}</span></button>`;
  }
  if (shown.length > rc.limit) html += `<button type="button" class="rc-more" id="rcMore">Voir plus (${shown.length - rc.limit} jours de plus)</button>`;
  if (!html) {
    const q = rc.q.trim();
    html = `<p class="rc-empty">${q ? `Aucun jour ${all() ? '' : `sur ${rc.days} `}ne contient « ${escH(q)} ».`
      : rc.loading ? (all() ? 'Lecture du coffre…' : 'Chargement des notes…') : all() ? 'Aucune note du jour trouvée dans le coffre.' : `Aucune note écrite ces ${rc.days} derniers jours.`}</p>`;
  }
  $('#rcList').innerHTML = html;
  const n = written.length, s = n > 1 ? 's' : '';
  const oldest = written.length ? written[written.length - 1].date : null;
  $('#rcState').textContent = rc.loading ? (all() && !rc.vault?.size ? 'Lecture du coffre (la première fois, ça peut prendre un moment)…' : 'Mise à jour…')
    : rc.failed ? 'Hors ligne : notes gardées sur le téléphone.'
    : all() ? (oldest ? `${n} jour${s} écrit${s} depuis le ${fmtDay(oldest, { day: 'numeric', month: 'long', year: 'numeric' })}` : '')
    : `${n} jour${s} écrit${s} sur ${rc.days}`;
}

function setRecentOpen(open) {
  if (wide()) { rc.pinned = open; LS.set('nq.recentOpen', open); }
  else if (open !== rc.drawer) {
    rc.drawer = open;
    if (open) history.pushState({ rc: 1 }, '');
    else if (history.state?.rc) history.back();
  }
  renderRecent();
  if (open) loadRecent();
}
export const toggleRecent = () => setRecentOpen(!rcVisible());

/** Toutes les notes de la période, à la suite, en lecture (rendues par paquets en défilant). */
function renderReview({ keep = false } = {}) {
  const list = recentEntries().filter(e => !e.empty && matches(e));
  if (!rc.newestFirst) list.reverse();
  const q = rc.q.trim();
  $('#rvTitle').textContent = `Relire · ${periodLabel()}`;
  $('#rvState').textContent = (rc.loading ? 'Mise à jour… · ' : '') + `${list.length} note${list.length > 1 ? 's' : ''}` + (q ? ` contenant « ${q} »` : '');
  $('#rvOrder').title = rc.newestFirst ? "Plus récent d'abord (toucher pour inverser)" : "Plus ancien d'abord (toucher pour inverser)";
  $('#rvOrder').setAttribute('aria-label', $('#rvOrder').title);
  const box = $('#rvList');
  const top = box.scrollTop, upTo = keep ? Math.max(rv.shown, RV_STEP) : RV_STEP;
  rv.list = list; rv.shown = 0;
  rv.obs?.disconnect();
  if (!list.length) { box.innerHTML = `<p class="rc-empty">${rc.loading ? 'Chargement des notes…' : 'Aucune note sur cette période.'}</p>`; return; }
  box.innerHTML = '<div class="rv-end" aria-hidden="true"></div>';
  appendReview(upTo);
  if (keep) box.scrollTop = top;
  rv.obs = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) appendReview(RV_STEP); }, { root: box, rootMargin: '1200px 0px' });
  rv.obs.observe(box.querySelector('.rv-end'));
}
function appendReview(n) {
  const box = $('#rvList'), end = box.querySelector('.rv-end');
  if (!end || rv.shown >= rv.list.length) return;
  const part = rv.list.slice(rv.shown, rv.shown + n);
  rv.shown += part.length;
  const tmp = document.createElement('div');
  tmp.innerHTML = part.map(e => {
    const { fm, body } = daily.splitRaw(e.text);
    const off = fm ? fm.split('\n').length - 1 : 0;
    return `<article class="rv-day" data-rel="${escH(e.rel)}">
      <header class="rv-head"><button type="button" class="rv-date" data-date="${e.date}" title="Ouvrir ce jour">${escH(longDate(e.date))}</button>
      <span class="hint">${relDay(e.date)}</span></header>
      <div class="md rv-md">${renderMarkdown(body, off, { embeds: true })}</div></article>`;
  }).join('');
  for (const cb of tmp.querySelectorAll('input[type=checkbox]')) cb.disabled = true;
  fillEmbeds(tmp, el => el.closest('.rv-day').dataset.rel);
  end.before(...tmp.children);
  end.textContent = rv.shown < rv.list.length ? '…' : '';
}
export function openReview() {
  if (!configured()) return;
  if (!wide() && rc.drawer) { rc.drawer = false; renderRecent(); history.replaceState(null, ''); } // le dialogue prend la place du panneau dans l'historique
  ctx.openDlg($('#dlgReview'));
  $('#rvList').scrollTop = 0;
  renderReview();
  loadRecent();
}

function initRecent() {
  $('#btnRecent').onclick = toggleRecent;
  $('#rcClose').onclick = () => setRecentOpen(false);
  $('#rcBackdrop').onclick = () => setRecentOpen(false);
  $('#rcReview').onclick = openReview;
  $('#rcDays').onchange = e => { rc.days = +e.target.value; rc.limit = RC_STEP; LS.set('nq.recentDays', rc.days); renderRecent(); $('#rcList').scrollTop = 0; loadRecent({ force: true }); };
  $('#rcFilter').addEventListener('input', e => { rc.q = e.target.value; rc.limit = RC_STEP; renderRecent(); });
  $('#rcList').addEventListener('click', e => {
    if (e.target.closest('#rcMore')) { rc.limit += RC_STEP * 2; renderRecent(); return; }
    const it = e.target.closest('.rc-item');
    if (!it) return;
    if (!wide()) setRecentOpen(false);
    openDay(it.dataset.date);
  });
  $('#rvOrder').onclick = () => { rc.newestFirst = !rc.newestFirst; LS.set('nq.reviewNewest', rc.newestFirst); $('#rvList').scrollTop = 0; renderReview(); };
  $('#rvList').addEventListener('click', e => {
    const d = e.target.closest('.rv-date');
    const a = e.target.closest('a.wikilink');
    if (!d && !a) return;
    e.preventDefault();
    ctx.closeDlg($('#dlgReview'));
    if (d) { openDay(d.dataset.date); return; }
    if (a.dataset.link.startsWith('#')) { // titre de la note du jour où se trouve le lien
      const day = a.closest('.rv-day')?.querySelector('.rv-date')?.dataset.date;
      if (day) openDay(day).then(() => requestAnimationFrame(() => followLink(a.dataset.link)));
      return;
    }
    ctx.openLink(a.dataset.link);
  });
  $('#dlgReview').addEventListener('close', () => { rv.obs?.disconnect(); $('#rvList').innerHTML = ''; });
  window.addEventListener('popstate', () => { if (rc.drawer && !history.state?.rc) { rc.drawer = false; renderRecent(); } });
  matchMedia('(min-width: 900px)').addEventListener('change', () => {
    if (rc.drawer) { rc.drawer = false; if (history.state?.rc) history.back(); }
    renderRecent();
  });
}

// ---------- Navigation ----------
function shiftDay(n) {
  const d = fromYmd(cur.date);
  d.setDate(d.getDate() + n);
  openDay(ymd(d));
}
export const nav = {
  prev: () => shiftDay(-1),
  next: () => shiftDay(1),
  today: () => openDay(todayStr()),
  pick: () => {
    const i = $('#ntDatePick');
    i.value = cur.date;
    try { i.showPicker(); } catch { i.focus(); i.click(); }
  },
};

/** Affiche l'onglet. */
export async function show() {
  active = true;
  document.body.classList.add('view-notes');
  $('#notesView').hidden = false;
  $('#ntSetup').hidden = configured();
  $('#ntBody').hidden = !configured();
  $('.nt-sub').hidden = !configured();
  renderRecent();
  if (!configured()) { ctx.setTitle('Notes'); return; }
  renderHeader();
  Promise.resolve(ctx.ensureIndex()).then(() => ed.refresh()); // liens existants / absents
  await ensureReady();
  if (!active) return;
  const want = cur.follow ? todayStr() : cur.date;
  if (!cur.loaded || want !== cur.date || pathsFor(want).full !== cur.full) await openDay(want, { follow: cur.follow });
  else { renderHeader(); if (!drafts[cur.full]) refresh({ quiet: true }); }
  if (active && mode !== 'read' && document.activeElement?.tagName !== 'INPUT' && !rc.drawer) focusEnd();
  flushOtherDrafts();
  if (rcVisible()) loadRecent();
}

/** Quitte l'onglet : la note part tout de suite. */
export function hide() {
  if (!active) return;
  active = false;
  document.body.classList.remove('view-notes');
  $('#notesView').hidden = true;
  if (rc.drawer) { rc.drawer = false; if (history.state?.rc) history.back(); }
  ed.view.contentDOM.blur();
  if (drafts[cur.full]) saveNow();
  ctx.onSelection();
}

/** Après un changement de réglages (dossier, format, coffre…). */
export async function reload() {
  await flush();
  cur.loaded = false;
  ready = null;
  if (active) await show();
}

export function init(c) {
  ctx = c;
  ed = createEditor($('#editor'), {
    onChange: () => onInput(),
    suggest: q => ctx.suggest(q),
    linkExists: t => ctx.linkExists(t),
    onLink: t => followLink(t),
    headings: t => ctx.headings(t, cur.rel + '.md'),
    loadEmbed: t => ctx.embedNote(t, cur.rel + '.md'),
    loadImage: t => ctx.loadImage(t, cur.rel),
    onFiles: files => ctx.attachFiles(files, cur.rel + '.md'),
  });
  ed.view.contentDOM.addEventListener('blur', () => { if (drafts[cur.full]) scheduleSave(0); });
  $('#ntImage').onclick = () => $('#ntFile').click();
  $('#ntFile').onchange = async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length || !configured()) return;
    if (mode === 'read') setMode('edit', { focus: false });
    const md = await ctx.attachFiles(files, cur.rel + '.md');
    if (md) { ed.focusEnd(); ed.insert(md); }
  };
  $('#preview').addEventListener('click', e => {
    const a = e.target.closest('a.wikilink');
    if (!a) return;
    e.preventDefault();
    followLink(a.dataset.link);
  });
  $('#preview').addEventListener('change', e => {
    const cb = e.target.closest('input[type=checkbox][data-line]');
    if (!cb) return;
    showText(toggleTask(fullText(), +cb.dataset.line));
    onInput();
  });
  $('#ntDatePick').addEventListener('change', e => { if (e.target.value) openDay(e.target.value); });
  setMode(mode === 'read' ? 'read' : 'edit', { focus: false });
  initRecent();

  window.addEventListener('online', () => { if (active) refresh({ quiet: true }); flushOtherDrafts(); });
  window.addEventListener('offline', () => { if (active) setState('offline', drafts[cur.full] ? 'Hors ligne · gardé sur le téléphone' : 'Hors ligne'); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (drafts[cur.full]) saveNow(); return; }
    if (!active || !cur.loaded) return;
    // Passage à minuit : on suit la nouvelle journée si tu étais sur « aujourd'hui »
    if (cur.follow && cur.date !== todayStr() && !drafts[cur.full]) { openDay(todayStr()); return; }
    renderHeader();
    if (!drafts[cur.full]) refresh({ quiet: true });
    if (rcVisible()) loadRecent();
  });
  window.addEventListener('pagehide', () => { if (drafts[cur.full]) saveNow(); });
}
