/* WeaponOCR — интерфейс. Распознавание и поиск идут в Rust (src-tauri), здесь только показ. */
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = window.__TAURI__;
const invoke = (cmd, args) => T.core.invoke(cmd, args);

const STRONG = 0.85;
const DEFAULT_EMBLEM = 'emblem.svg';

let S = null;                       // состояние из Rust: config, cache, …
const R = {                         // текущий поиск
  queries: [], hits: [], errors: [], total: 0, done: 0, cached: 0, ocr: 0,
  running: false, started: 0, finished: null, file: '',
};
const ui = { view: 'search', tab: 'files', selected: null, filter: null, emblem: null, picked: false, status: null };

// ───────────────────────── общее ─────────────────────────
function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = text;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'bad' ? 7000 : 4200);
}
function ask(text, okLabel, danger = false) {
  return new Promise(resolve => {
    const o = $('#confirmOverlay'), yes = $('#confirmYes'), no = $('#confirmNo');
    $('#confirmText').textContent = text;
    yes.textContent = okLabel;
    yes.className = 'btn ' + (danger ? 'danger' : 'primary');
    o.classList.remove('hidden');
    setTimeout(() => yes.focus(), 30);
    const done = v => { o.classList.add('hidden'); yes.onclick = no.onclick = o.onclick = null; resolve(v); };
    yes.onclick = () => done(true);
    no.onclick = () => done(false);
    o.onclick = e => { if (e.target === o) done(false); };
  });
}
const fileName = p => String(p).split(/[\\/]/).pop();
const dirName = p => String(p).split(/[\\/]/).slice(0, -1).join('\\');
const pct = s => `${Math.round(s * 100)}%`;
const scoreCls = s => s >= 0.999 ? 'exact' : s >= STRONG ? 'strong' : 'weak';
const cfg = () => S.config;
const threshold = () => cfg().show_fuzzy ? cfg().fuzzy_threshold : 0.999;

async function save(patch) {
  try { S = await invoke('save_settings', { patch }); } catch (e) { toast(String(e), 'bad'); }
}
let saveTm = {};
function saveLater(key, patch, ms = 400) {
  clearTimeout(saveTm[key]);
  saveTm[key] = setTimeout(() => save(patch), ms);
}

// ───────────────────────── темы ─────────────────────────
function themeVarsCss() {
  return THEMES.map(x => {
    const v = [`--bg:${x.bg}`, `--text:${x.text}`, `--base-rgb:${x.base}`, `--ink-rgb:${x.ink}`, `--bg-top:${x.top}`, `--bg-bottom:${x.bottom}`,
      ...x.blobs.map((b, i) => `--blob${i + 1}:${b}`), ...STATUS_KEYS.flatMap(k => [`--${k}:${x[k]}`, `--${k}-rgb:${hexRgb(x[k])}`])];
    if (x.shade) v.push(`--shade-rgb:${x.shade}`);
    if (x.art) v.push(`--art:${artUrl(x)}`);
    return `body[data-theme="${x.id}"]{${v.join(';')}}`;
  }).join('\n');
}
const darkMq = matchMedia('(prefers-color-scheme: light)');
function currentThemeId() {
  const c = cfg(), th = c.theme || 'dark';
  if (th === 'auto') {
    const id = darkMq.matches ? (c.theme_light || 'light') : (c.theme_dark || 'dark');
    return themeById(id) ? id : (darkMq.matches ? 'light' : 'dark');
  }
  return themeById(th) ? th : 'dark';
}
function applyTheme() {
  const th = themeById(currentThemeId()), b = document.body;
  if (b.dataset.theme && b.dataset.theme !== th.id) {
    b.classList.add('theme-fade');
    clearTimeout(applyTheme.tm);
    applyTheme.tm = setTimeout(() => b.classList.remove('theme-fade'), 450);
  }
  b.dataset.theme = th.id;
  b.classList.toggle('light', !th.dark);
  b.classList.toggle('has-art', !!th.art);
}
function themeCard(x, active) {
  const bg = `${x.art ? artUrl(x) + ' center / cover no-repeat, ' : ''}radial-gradient(90% 80% at 10% 0%, ${x.blobs[0]}, transparent 70%), radial-gradient(80% 80% at 100% 100%, ${x.blobs[2]}, transparent 70%), linear-gradient(180deg, ${x.top}, ${x.bottom})`;
  const glass = x.dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.7)';
  const name = x[LANG] || x.ru;
  return `<button class="theme-card${active ? ' active' : ''}" data-pick-theme="${x.id}" title="${esc(name)}" style="--tc-accent:${x.accent}">
    <span class="tc-prev" style="background:${bg}">
      <span class="tc-glass" style="background:${glass};border-color:rgba(${x.ink},.16)">
        <i class="tc-line" style="background:rgba(${x.ink},.75)"></i><i class="tc-line short" style="background:rgba(${x.ink},.35)"></i>
        <i class="tc-bar" style="background:${x.accent}"></i>
        <span class="tc-dots">${['done', 'p75', 'warn', 'late'].map(k => `<b style="background:${x[k]}"></b>`).join('')}</span>
      </span>
    </span>
    <span class="tc-name">${esc(name)}</span>
  </button>`;
}
function renderThemePicker() {
  const c = cfg(), auto = c.theme === 'auto', cur = currentThemeId();
  const isOn = x => auto ? x.id === (x.dark ? (c.theme_dark || 'dark') : (c.theme_light || 'light')) : x.id === cur;
  const row = (title, list) => `<div class="theme-row-t">${esc(title)}</div><div class="theme-grid">${list.map(x => themeCard(x, isOn(x))).join('')}</div>`;
  $('#themePick').innerHTML = row(t('themesDark'), THEMES.filter(x => x.dark && !x.group)) + row(t('themesLight'), THEMES.filter(x => !x.dark && !x.group))
    + THEME_GROUPS.map(g => row(t('themes_' + g), THEMES.filter(x => x.group === g))).join('');
  $('#themeAuto').checked = auto;
}
async function pickTheme(id) {
  const x = themeById(id); if (!x) return;
  const patch = { [x.dark ? 'theme_dark' : 'theme_light']: id };
  if (cfg().theme !== 'auto') patch.theme = id;
  await save(patch);
  applyTheme(); renderThemePicker();
}
async function toggleMode() {
  const c = cfg(), cur = themeById(currentThemeId());
  let id = cur.dark ? (c.theme_light || 'light') : (c.theme_dark || 'dark');
  if (!themeById(id) || themeById(id).dark === cur.dark) id = cur.dark ? 'light' : 'dark';
  await save({ theme: id });
  applyTheme(); renderThemePicker();
}

// ───────────────────────── эмблема и подписи ─────────────────────────
async function loadEmblem() {
  ui.emblem = await invoke('get_emblem').catch(() => null);
  const src = ui.emblem || DEFAULT_EMBLEM;
  $$('.emblem').forEach(el => { el.innerHTML = `<img src="${src}" alt="">`; });
  $('#btnEmblemDel').classList.toggle('hidden', !ui.emblem);
}
function renderBrand() {
  const unit = cfg().unit_name.trim();
  $('#brandSub').textContent = unit || t('brandSub');
  $('#tbUnit').textContent = unit ? '· ' + unit : '';
}

// ───────────────────────── левая панель ─────────────────────────
function renderFolder() {
  const f = cfg().last_folder;
  $('#folderName').textContent = f ? fileName(f) || f : t('noFolder');
  $('#folderPath').textContent = f ? '‎' + f : t('dropHint');
  $('#folderCard').title = f || '';
}
function renderMode() {
  const batch = cfg().batch_mode;
  $$('#modeSeg button').forEach(b => b.classList.toggle('active', (b.dataset.mode === 'batch') === batch));
  $('#singleInput').classList.toggle('hidden', batch);
  $('#batchInput').classList.toggle('hidden', !batch);
  $('#singleInput').placeholder = t('singlePh');
  $('#batchInput').placeholder = t('batchPh');
}
let chipsTm;
function updateChips() {
  clearTimeout(chipsTm);
  chipsTm = setTimeout(async () => {
    const batch = cfg().batch_mode, text = batch ? $('#batchInput').value : $('#singleInput').value;
    const box = $('#chips');
    if (!text.trim()) { box.innerHTML = ''; return; }
    const qs = await invoke('preview_queries', { text, batch }).catch(() => []);
    if (!qs.length) { box.innerHTML = `<span class="chips-hint bad">${esc(t('noNumbers'))}</span>`; return; }
    const shown = qs.slice(0, 24).map(q => `<span class="chip" title="${esc(q.source)}">${esc(q.number)}</span>`).join('');
    box.innerHTML = `<span class="chips-hint">${esc(t('numbersFound', qs.length))}</span>` + shown + (qs.length > 24 ? `<span class="chip more">${esc(t('more', qs.length - 24))}</span>` : '');
  }, 150);
}
function renderFuzzy() {
  const c = cfg();
  $('#fuzzyOn').checked = c.show_fuzzy;
  $('#fuzzyThr').value = Math.round(c.fuzzy_threshold * 100);
  $('#fuzzyVal').textContent = Math.round(c.fuzzy_threshold * 100) + '%';
  $('#fuzzyRow').classList.toggle('off', !c.show_fuzzy);
}
function renderStart() {
  const b = $('#btnStart');
  b.classList.toggle('stop', R.running);
  b.querySelector('.ico').textContent = R.running ? '■' : '⌕';
  $('#btnStartText').textContent = t(R.running ? 'stop' : 'start');
  b.querySelector('kbd').textContent = R.running ? 'Esc' : 'Ctrl+Enter';
}
function fmtSecs(s) { return t('secs', s); }
function renderProgress() {
  const p = $('#progress');
  p.classList.toggle('hidden', !R.running);
  if (!R.running) return;
  const frac = R.total ? R.done / R.total : 0;
  $('#pgFill').style.width = (frac * 100).toFixed(1) + '%';
  $('#pgCount').textContent = R.total ? t('progress', R.done, R.total) : '…';
  const work = R.done - R.cached, el = (performance.now() - R.started) / 1000;
  $('#pgEta').textContent = work > 2 && R.total > R.done ? t('eta', fmtSecs(el / work * (R.total - R.done))) : (R.cached ? t('fromCache', R.cached) : '');
  $('#pgFile').textContent = R.file;
}

// ───────────────────────── результаты ─────────────────────────
function bestFor(h, thr, q) {
  let best = null;
  for (const m of h.matches) if (m.score >= thr && (!q || m.query === q) && (best === null || m.score > best)) best = m.score;
  return best;
}
function visibleFiles() {
  const thr = threshold();
  return R.hits.map(h => ({ h, s: bestFor(h, thr, ui.filter) })).filter(x => x.s !== null)
    .sort((a, b) => b.s - a.s || a.h.path.localeCompare(b.h.path, 'ru', { numeric: true })).map(x => x.h);
}
function numberStats() {
  const thr = threshold();
  return R.queries.map(q => {
    let files = 0, exact = 0, best = 0;
    for (const h of R.hits) {
      const s = bestFor(h, thr, q.number);
      if (s !== null) { files++; if (s >= 0.999) exact++; best = Math.max(best, s); }
    }
    return { q, files, exact, best };
  }).sort((a, b) => (a.files > 0) - (b.files > 0) || b.best - a.best);
}
function renderTabs() {
  $$('#tabSeg button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  $('#cntFiles').textContent = visibleFiles().length;
  $('#cntNumbers').textContent = R.queries.length;
  $('#filterChip').classList.toggle('hidden', !ui.filter || ui.tab !== 'files');
  if (ui.filter) $('#filterText').textContent = t('filterBy', ui.filter);
}
function emptyHtml(ico, text) { return `<div class="res-empty"><span class="big-ico">${ico}</span>${text}</div>`; }
function renderList() {
  renderTabs();
  const list = $('#resList');
  if (ui.tab === 'numbers') {
    if (!R.queries.length) { list.innerHTML = emptyHtml('№', t('emptyStart')); return; }
    list.innerHTML = numberStats().map(({ q, files, exact, best }) => {
      const sc = files ? `<span class="score ${scoreCls(best)}">${pct(best)}</span>` : `<span class="score none">${esc(t('notFound'))}</span>`;
      const sub = files ? `${t('filesN', files)} · ${t('exactN', exact)}` : esc(q.source);
      return `<div class="row-item" data-num="${esc(q.number)}" title="${esc(q.source)}"><div class="row-main"><div class="num-title">${esc(q.number)}</div><div class="row-sub">${sub}</div></div>${sc}</div>`;
    }).join('');
    return;
  }
  const files = visibleFiles();
  if (!files.length) {
    const fuzzyOnly = !cfg().show_fuzzy && R.hits.length;
    list.innerHTML = R.running ? emptyHtml('⌛', t('emptyRunning'))
      : R.finished ? emptyHtml('∅', fuzzyOnly ? t('emptyNothingFuzzy') : t('emptyNothing')) : emptyHtml('⌕', t('emptyStart'));
    return;
  }
  const thr = threshold();
  list.innerHTML = files.slice(0, 1500).map(h => {
    const s = bestFor(h, thr, ui.filter);
    const nums = [...new Set(h.matches.filter(m => m.score >= thr && (!ui.filter || m.query === ui.filter)).map(m => m.query))];
    return `<div class="row-item${h.path === ui.selected ? ' sel' : ''}" data-path="${esc(h.path)}" title="${esc(h.path)}">
      <div class="row-main"><div class="row-title">${esc(fileName(h.path))}</div>
      <div class="row-sub"><span class="mono">${esc(nums.join(', '))}</span> · ${esc(fileName(dirName(h.path)))}</div></div>
      <span class="score ${scoreCls(s)}">${pct(s)}</span></div>`;
  }).join('');
}
function renderErrors() {
  const b = $('#errBadge');
  b.classList.toggle('hidden', !R.errors.length);
  b.textContent = t('errorsN', R.errors.length);
}
/** Строка итога в заголовке: хранится как функция, чтобы переводиться при смене языка. */
function renderStatus(fn) { if (fn !== undefined) ui.status = fn; $('#tbStatus').textContent = ui.status ? ui.status() : ''; }

function select(path, scroll = true) {
  ui.selected = path;
  $$('#resList .row-item').forEach(el => el.classList.toggle('sel', el.dataset.path === path));
  if (scroll) $(`#resList .row-item.sel`)?.scrollIntoView({ block: 'nearest' });
  showFile(path);
}

// ───────────────────────── просмотр ─────────────────────────
const V = { k: 1, x: 0, y: 0, w: 0, h: 0, path: null, focusIdx: -1, token: 0 };
const previews = new Map();
function stageRect() { return $('#stage').getBoundingClientRect(); }
function applyView() {
  $('#canvas').style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.k})`;
  $('#zoomBadge').textContent = V.w ? Math.round(V.k * 100) + '%' : '';
  $('#boxes').style.setProperty('--lf', Math.max(12, 13 / V.k) + 'px');
}
function fit() {
  if (!V.w) return;
  const r = stageRect();
  V.k = Math.min((r.width - 20) / V.w, (r.height - 20) / V.h);
  V.x = (r.width - V.w * V.k) / 2; V.y = (r.height - V.h * V.k) / 2;
  applyView();
}
function zoomAt(k, cx, cy) {
  k = Math.max(0.03, Math.min(8, k));
  V.x = cx - (cx - V.x) * (k / V.k); V.y = cy - (cy - V.y) * (k / V.k); V.k = k;
  applyView();
}
function currentBoxes(h) {
  const thr = threshold();
  return h ? h.matches.filter(m => m.score >= thr && (!ui.filter || m.query === ui.filter)).sort((a, b) => b.score - a.score) : [];
}
function renderBoxes() {
  const h = R.hits.find(x => x.path === V.path);
  $('#boxes').innerHTML = currentBoxes(h).map((m, i) => {
    const c = `var(--${m.score >= 0.999 ? 'done' : m.score >= STRONG ? 'p75' : 'warn'})`;
    const pad = 6;
    return `<div class="box${i === V.focusIdx ? ' cur' : ''}" style="--c:${c};left:${m.x - pad}px;top:${m.y - pad}px;width:${m.w + pad * 2}px;height:${m.h + pad * 2}px"><b>${esc(m.query)} · ${pct(m.score)}</b></div>`;
  }).join('');
}
function focusNext() {
  const h = R.hits.find(x => x.path === V.path), boxes = currentBoxes(h);
  if (!boxes.length || !V.w) return;
  V.focusIdx = (V.focusIdx + 1) % boxes.length;
  const m = boxes[V.focusIdx], r = stageRect();
  const k = Math.min(2.5, Math.max(0.6, r.width * 0.35 / Math.max(m.w, 40)));
  V.k = k; V.x = r.width / 2 - (m.x + m.w / 2) * k; V.y = r.height / 2 - (m.y + m.h / 2) * k;
  applyView(); renderBoxes();
}
async function showFile(path) {
  const h = R.hits.find(x => x.path === path);
  $('#vwName').textContent = path ? fileName(path) : '';
  $('#vwSub').textContent = path ? `${t('matchesN', currentBoxes(h).length)} · ${dirName(path)}` : '';
  $$('.vw-tools .btn').forEach(b => b.disabled = !path);
  if (!path) { V.path = null; V.w = 0; $('#canvas').classList.add('hidden'); $('#vwEmpty').innerHTML = t('pickFile'); applyView(); return; }
  if (V.path === path) { renderBoxes(); return; }
  V.path = path; V.focusIdx = -1;
  const token = ++V.token;
  $('#vwEmpty').textContent = t('loading');
  let p = previews.get(path);
  if (!p) {
    try { p = await invoke('preview_image', { path }); }
    catch (e) { if (token === V.token) { $('#canvas').classList.add('hidden'); $('#vwEmpty').textContent = `${t('previewFail')}: ${e}`; } return; }
    previews.set(path, p);
    if (previews.size > 12) previews.delete(previews.keys().next().value);
  }
  if (token !== V.token) return;
  const img = $('#vwImg');
  img.src = p.url;
  V.w = p.w; V.h = p.h;
  const cv = $('#canvas');
  cv.style.width = p.w + 'px'; cv.style.height = p.h + 'px';
  cv.classList.remove('hidden');
  $('#vwEmpty').textContent = '';
  renderBoxes();
  fit();
  // сразу к первому совпадению — ради него файл и открыли
  if (currentBoxes(h).length) focusNext();
}
function bindViewer() {
  const st = $('#stage');
  st.addEventListener('wheel', e => {
    if (!V.w) return;
    e.preventDefault();
    const r = stageRect();
    zoomAt(V.k * Math.pow(1.0015, -e.deltaY), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  let drag = null;
  st.addEventListener('pointerdown', e => { if (!V.w || e.button !== 0) return; drag = { x: e.clientX - V.x, y: e.clientY - V.y }; st.setPointerCapture(e.pointerId); st.classList.add('drag'); });
  st.addEventListener('pointermove', e => { if (!drag) return; V.x = e.clientX - drag.x; V.y = e.clientY - drag.y; applyView(); });
  const up = () => { drag = null; st.classList.remove('drag'); };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  st.addEventListener('dblclick', () => fit());
  new ResizeObserver(() => { if (V.w && V.focusIdx < 0) fit(); }).observe(st);
  $('#vwFit').onclick = fit;
  $('#vw11').onclick = () => { const r = stageRect(); zoomAt(1, r.width / 2, r.height / 2); };
  $('#vwFocus').onclick = focusNext;
  $('#vwOpen').onclick = () => V.path && invoke('open_path', { path: V.path });
  $('#vwReveal').onclick = () => V.path && invoke('reveal_path', { path: V.path });
}

// ───────────────────────── поиск ─────────────────────────
async function startSearch() {
  if (R.running) return stopSearch();
  // текст поля сохраняем сразу, не дожидаясь задержки
  Object.values(saveTm).forEach(clearTimeout);
  await save({ single_query: $('#singleInput').value, batch_text: $('#batchInput').value, batch_mode: cfg().batch_mode });
  let res;
  try { res = await invoke('start_search'); }
  catch (e) { toast(String(e), 'warn'); return; }
  Object.assign(R, { queries: res.queries, hits: [], errors: [], total: 0, done: 0, cached: 0, ocr: 0, running: true, started: performance.now(), finished: null, file: '' });
  ui.selected = null; ui.filter = null; ui.picked = false;
  ui.tab = 'files';
  showFile(null);
  renderStatus(null);
  renderAll();
}
function stopSearch() { invoke('stop_search'); }
function onSearchEvent(b) {
  if (b.total != null) R.total = b.total;
  if (b.progress) { R.done = b.progress.done; R.file = b.progress.name; }
  R.cached += b.cached;
  if (b.hits.length) R.hits.push(...b.hits);
  if (b.errors.length) R.errors.push(...b.errors);
  if (b.fatal) toast(b.fatal, 'bad');
  if (b.finished) {
    R.running = false; R.finished = b.finished;
    const f = b.finished, files = visibleFiles(), exact = R.hits.filter(h => bestFor(h, 0.999) !== null).length;
    const fuzzy = R.hits.filter(h => bestFor(h, 0.999) === null && bestFor(h, cfg().fuzzy_threshold) !== null).length;
    const msg = () => f.cancelled ? t('stopped') : t('doneStatus', files.length, exact, fuzzy, fmtSecs(f.secs));
    renderStatus(() => `${msg()} · ${t('ocrStats', f.ocr, f.cached)}`);
    if (!f.cancelled) toast(msg(), files.length ? 'good' : 'warn');
    invoke('get_state').then(s => { S = s; renderSettingsStats(); });
    // если пользователь сам ничего не выбрал — показать лучшее совпадение
    if (!ui.picked && files.length && ui.selected !== files[0].path) select(files[0].path);
  }
  renderStart(); renderProgress(); renderList(); renderErrors();
  if (!ui.selected && R.running) {
    const f = visibleFiles();
    if (f.length) select(f[0].path);
  }
}

// ───────────────────────── CSV ─────────────────────────
async function exportCsv() {
  if (!R.queries.length) return toast(t('noResults'), 'warn');
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  let out = '﻿' + t('csvHead').join(';') + '\r\n';
  const thr = threshold();
  for (const qq of R.queries) {
    const rows = R.hits.flatMap(h => h.matches.filter(m => m.query === qq.number && m.score >= thr).map(m => ({ s: m.score, p: h.path, x: m.text }))).sort((a, b) => b.s - a.s);
    if (!rows.length) out += `${q(qq.number)};${q(qq.source)};${t('csvMissing')};;;\r\n`;
    for (const r of rows) out += `${q(qq.number)};${q(qq.source)};${r.s >= 0.999 ? t('csvFound') : t('csvFuzzy')};${Math.round(r.s * 100)};${q(r.p)};${q(r.x)}\r\n`;
  }
  try {
    const p = await invoke('save_text', { name: 'WeaponOCR_report.csv', content: out });
    if (p) toast(t('csvSaved', p), 'good');
  } catch (e) { toast(String(e), 'bad'); }
}

// ───────────────────────── настройки ─────────────────────────
function renderSettingsStats() {
  $('#cacheEntries').textContent = S.cache.entries.toLocaleString(LANG);
  $('#cacheSize').textContent = (S.cache.bytes / 1048576).toFixed(1) + ' MB';
  $('#dataDir').textContent = S.dataDir;
}
function renderSettings() {
  const c = cfg();
  $$('#langSeg button, #langSeg2 button').forEach(b => b.classList.toggle('active', b.dataset.lang === LANG));
  $('#unitName').value = c.unit_name;
  $('#tessCmd').value = c.tesseract_cmd;
  $('#tessLangs').value = c.langs;
  $('#tessArgs').value = c.tess_args;
  $('#threads').value = c.threads;
  $('#threads').placeholder = S.cpus;
  const info = $('#tessInfo');
  info.className = S.tesseractFound ? '' : 'bad';
  info.textContent = S.tesseractFound ? '' : t('tessMissing');
  renderSettingsStats();
  renderThemePicker();
  $('#about').textContent = t('about', S.version);
}
function go(view) {
  ui.view = view;
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('#viewSearch').classList.toggle('hidden', view !== 'search');
  $('#viewSettings').classList.toggle('hidden', view !== 'settings');
  if (view === 'settings') renderSettings();
  else if (V.w) requestAnimationFrame(() => V.focusIdx < 0 && fit());
}
async function setLang(l) {
  LANG = l;
  await save({ lang: l });
  renderAll();
  if (ui.view === 'settings') renderSettings();
}
function renderAll() {
  applyI18n(); renderBrand(); renderFolder(); renderMode(); renderFuzzy(); renderStart(); renderProgress();
  renderList(); renderErrors(); updateChips(); renderStatus();
  if (V.path) $('#vwSub').textContent = `${t('matchesN', currentBoxes(R.hits.find(x => x.path === V.path)).length)} · ${dirName(V.path)}`;
  $$('#langSeg button, #langSeg2 button').forEach(b => b.classList.toggle('active', b.dataset.lang === LANG));
  if (!ui.selected) showFile(null);
}

// ───────────────────────── события ─────────────────────────
function bind() {
  const w = T.window.getCurrentWindow();
  $('#tbMin').onclick = () => w.minimize();
  $('#tbMax').onclick = () => w.toggleMaximize();
  $('#tbClose').onclick = () => w.close();
  const upd = async () => { $('#tbMax').innerHTML = (await w.isMaximized()) ? '&#xE923;' : '&#xE922;'; };
  w.onResized(upd); upd();
  $('#modeSw').onclick = toggleMode;

  $$('.nav-btn').forEach(b => b.onclick = () => go(b.dataset.view));
  $$('#langSeg button, #langSeg2 button').forEach(b => b.onclick = () => setLang(b.dataset.lang));

  $('#btnFolder').onclick = async () => { S = await invoke('pick_folder'); renderFolder(); };
  $$('#modeSeg button').forEach(b => b.onclick = async () => {
    await save({ batch_mode: b.dataset.mode === 'batch' });
    renderMode(); updateChips();
    (cfg().batch_mode ? $('#batchInput') : $('#singleInput')).focus();
  });
  $('#singleInput').oninput = e => { saveLater('q', { single_query: e.target.value }); updateChips(); };
  $('#batchInput').oninput = e => { saveLater('q', { batch_text: e.target.value }); updateChips(); };
  $('#singleInput').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); startSearch(); } };
  $('#btnStart').onclick = startSearch;

  $('#fuzzyOn').onchange = async e => { await save({ show_fuzzy: e.target.checked }); renderFuzzy(); renderList(); if (V.path) { renderBoxes(); } };
  $('#fuzzyThr').oninput = e => {
    S.config.fuzzy_threshold = e.target.value / 100;
    $('#fuzzyVal').textContent = e.target.value + '%';
    renderList(); if (V.path) renderBoxes();
    saveLater('thr', { fuzzy_threshold: S.config.fuzzy_threshold }, 300);
  };

  $$('#tabSeg button').forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; renderList(); });
  $('#resList').onclick = e => {
    const row = e.target.closest('.row-item'); if (!row) return;
    if (row.dataset.num) { ui.filter = row.dataset.num; ui.tab = 'files'; renderList(); const f = visibleFiles(); if (f.length) select(f[0].path); return; }
    ui.picked = true;
    select(row.dataset.path, false);
  };
  $('#resList').ondblclick = e => { const row = e.target.closest('.row-item[data-path]'); if (row) invoke('open_path', { path: row.dataset.path }); };
  $('#filterClear').onclick = () => { ui.filter = null; renderList(); if (V.path) renderBoxes(); };
  $('#btnCsv').onclick = exportCsv;
  $('#errBadge').onclick = () => {
    $('#errList').innerHTML = R.errors.map(x => `<div><b>${esc(x.path)}</b><span>${esc(x.err)}</span></div>`).join('');
    $('#errOverlay').classList.remove('hidden');
  };
  $('#errClose').onclick = () => $('#errOverlay').classList.add('hidden');

  // настройки
  $('#unitName').oninput = e => { S.config.unit_name = e.target.value; renderBrand(); saveLater('unit', { unit_name: e.target.value }); };
  $('#btnEmblem').onclick = async () => { S = await invoke('pick_emblem'); await loadEmblem(); };
  $('#btnEmblemDel').onclick = async () => { S = await invoke('clear_emblem'); await loadEmblem(); };
  $('#tessCmd').onchange = async e => { await save({ tesseract_cmd: e.target.value.trim() }); renderSettings(); };
  $('#btnTessPick').onclick = async () => {
    const p = await invoke('pick_tesseract');
    if (p) { await save({ tesseract_cmd: p }); renderSettings(); }
  };
  $('#btnTessCheck').onclick = async () => {
    const info = $('#tessInfo');
    try { const v = await invoke('tesseract_version', { cmd: $('#tessCmd').value.trim() }); info.className = 'good'; info.textContent = `✓ ${v}`; }
    catch (e) { info.className = 'bad'; info.textContent = String(e); }
  };
  $('#tessLangs').onchange = e => save({ langs: e.target.value.trim() });
  $('#tessArgs').onchange = e => save({ tess_args: e.target.value.trim() });
  $('#threads').onchange = e => save({ threads: Math.max(0, Math.min(64, parseInt(e.target.value) || 0)) });
  $('#dataDir').onclick = e => { e.preventDefault(); invoke('open_path', { path: S.dataDir }); };
  $('#btnImport').onclick = async () => {
    try { const m = await invoke('import_legacy'); if (m) toast(m, 'good'); S = await invoke('get_state'); renderSettingsStats(); }
    catch (e) { toast(String(e), 'bad'); }
  };
  $('#btnClearCache').onclick = async () => {
    if (!await ask(t('clearAsk'), t('clearCache'), true)) return;
    try { S = await invoke('clear_cache'); renderSettingsStats(); toast(t('cleared'), 'good'); } catch (e) { toast(String(e), 'warn'); }
  };
  $('#themeAuto').onchange = async e => {
    const c = cfg(), cur = currentThemeId(), x = themeById(cur);
    const patch = e.target.checked ? { theme: 'auto', [x.dark ? 'theme_dark' : 'theme_light']: cur } : { theme: cur };
    await save(patch); applyTheme(); renderThemePicker(); void c;
  };
  $('#themePick').onclick = e => { const b = e.target.closest('[data-pick-theme]'); if (b) pickTheme(b.dataset.pickTheme); };
  darkMq.addEventListener('change', () => { if (cfg().theme === 'auto') { applyTheme(); renderThemePicker(); } });

  // клавиатура
  document.addEventListener('keydown', e => {
    const inField = e.target.matches('input, textarea');
    if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); if (!R.running) startSearch(); return; }
    if (e.key === 'Escape') {
      if (!$('#confirmOverlay').classList.contains('hidden') || !$('#errOverlay').classList.contains('hidden')) {
        $('#confirmNo').click(); $('#errOverlay').classList.add('hidden'); return;
      }
      if (R.running) return stopSearch();
      if (ui.view === 'settings') return go('search');
      return;
    }
    if (inField || ui.view !== 'search') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const f = visibleFiles(); if (!f.length || ui.tab !== 'files') return;
      let i = f.findIndex(h => h.path === ui.selected);
      i = e.key === 'ArrowDown' ? Math.min(f.length - 1, i + 1) : Math.max(0, i - 1);
      ui.picked = true;
      select(f[i].path);
    } else if (e.key === 'Enter' && ui.selected) invoke('open_path', { path: ui.selected });
    else if (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'а') focusNext();
  });

  // папку можно перетащить в окно
  T.webview.getCurrentWebview().onDragDropEvent(async ev => {
    const p = ev.payload, card = $('#folderCard');
    if (p.type === 'enter' || p.type === 'over') card.classList.add('drop');
    else card.classList.remove('drop');
    if (p.type === 'drop' && p.paths?.length) {
      S = await invoke('set_folder', { path: p.paths[0] });
      renderFolder(); toast(t('folderSet') + ': ' + cfg().last_folder, 'good');
    }
  });
  T.event.listen('search', e => onSearchEvent(e.payload));
  T.event.listen('toast', e => { toast(e.payload.text, e.payload.kind); invoke('get_state').then(s => { S = s; }); });
}

async function init() {
  const st = document.createElement('style');
  st.textContent = themeVarsCss();
  document.head.appendChild(st);
  S = await invoke('get_state');
  LANG = I18N[S.config.lang] ? S.config.lang : 'ru';
  applyTheme();
  $('#singleInput').value = S.config.single_query;
  $('#batchInput').value = S.config.batch_text;
  bind();
  bindViewer();
  await loadEmblem();
  renderAll();
  R.running = S.running;
  await T.window.getCurrentWindow().show();
  (cfg().batch_mode ? $('#batchInput') : $('#singleInput')).focus();
  if (!S.tesseractFound) toast(t('tessMissing'), 'bad');
}
init().catch(e => { console.error(e); T?.window.getCurrentWindow().show(); toast(String(e), 'bad'); });
