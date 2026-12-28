/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Capture runs only while this page holds its worker port. Filtering actions write to My Rules so they remain visible and
   editable in one place. */
'use strict';

const $ = (id) => document.getElementById(id);

let ENTRIES = [];                 // newest last, keyed by id
const BY_ID = new Map();
let actionFilter = 'all';
let typeFilter = 'all';
let query = '';
let paused = false;
let openId = null;
let renderTimer = 0;
/* Pause holds the table still; it does not throw away what arrives meanwhile,
   because the label promises capture continues. Bounded so that walking away
   with the page paused cannot grow this without limit. */
let held = [];
let heldDropped = 0;
const HELD_MAX = 1000;

const TYPE_LABEL = {
  main_frame: 'page', sub_frame: 'frame', stylesheet: 'css', script: 'script',
  image: 'image', font: 'font', object: 'object', xmlhttprequest: 'xhr',
  ping: 'ping', csp_report: 'csp', media: 'media', websocket: 'socket', other: 'other',
};
/* The chips group the long tail rather than listing thirteen types nobody
   filters by. "Other" means everything not given its own chip. */
const NAMED_TYPES = new Set(['script', 'xmlhttprequest', 'sub_frame', 'image', 'media', 'websocket']);

/* Exact attribution joins a request ID; near attribution needs a unique tab/time candidate.
   Otherwise show no attribution rather than assign a guessed rule. */
let exactRules = false;
let nearRules = false;
let matchedLists = [];

function paintExactNote() {
  if (exactRules) {
    $('exact-note').textContent =
      'Rule attribution is exact: Chrome reports the matched rule id for this build.';
    return;
  }
  if (!nearRules) {
    $('exact-note').textContent =
      'Chrome only reports the matched rule for an unpacked build, so rules are shown as '
      + '"blocked by a network rule" here. Load WardenOne unpacked to see exactly which rule and list matched.';
    return;
  }
  let note = 'A packaged build gets matched rules by tab and time rather than per request, '
    + 'so a rule is named on a row only where it is the one match that fits it.';
  if (matchedLists.length) {
    note += ' Also matched while this window has been open, with no single request to pin them to: '
      + matchedLists.map((l) => l.name + ' ×' + l.count).join(', ') + '.';
  }
  $('exact-note').textContent = note;
}

/* Idle MV3 workers can terminate despite an open port; only port messages reset the idle timer.
   This page owns reconnection so capture resumes after suspension, without a keepalive loop (MV3-05). */
let port = null;
let reconnectTimer = 0;
let reconnectAttempts = 0;
let awaitingVisible = false;
let pageClosing = false;
let everConnected = false;
let captureGaps = 0;
let gapSince = 0;

const RECONNECT_BASE_MS = 400;
const RECONNECT_MAX_MS = 15000;
/* Enough to ride out a browser busy enough to refuse connections, few enough that a
   genuinely unloaded extension stops asking rather than spinning forever. */
const RECONNECT_MAX_ATTEMPTS = 12;

function captureStateText() {
  if (paused) return null;                    /* hold() owns the label while paused */
  if (!port) {
    if (reconnectAttempts >= RECONNECT_MAX_ATTEMPTS) {
      /* Never having connected and having lost a connection are different problems,
         and they need different advice. */
      return everConnected
        ? 'Capture stopped and could not restart. Reload this page to try again.'
        : 'Could not start capture. WardenOne may have been reloaded, so reload this page.';
    }
    return everConnected
      ? 'Reconnecting to capture… requests during this gap are not recorded.'
      : 'Starting capture…';
  }
  if (captureGaps) {
    return 'Recording. Capture restarted ' + captureGaps + ' time'
      + (captureGaps === 1 ? '' : 's') + ' after the background worker restarted'
      + '. Requests during those gaps were not recorded. Capture stops when you close this tab.';
  }
  return 'Recording. Capture stops when you close this tab.';
}

function paintCaptureState() {
  const text = captureStateText();
  if (text !== null) $('capture-state').textContent = text;
}

function onPortMessage(msg) {
  if (!msg) return;
  if (msg.kind === 'hello') {
    $('cap').textContent = String(msg.max || 1000);
    /* A reconnect means a cold worker, so its ring is empty and this hello carries
       nothing. Rows already on the page are kept -- ingest only merges and appends --
       because throwing away what was captured before the gap would lose exactly the
       history someone opened this window to read. */
    if (gapSince) { captureGaps++; gapSince = 0; }
    everConnected = true;
    reconnectAttempts = 0;
    exactRules = !!msg.exactRules;
    nearRules = !!msg.nearRules;
    paintExactNote();
    paintCaptureState();
    ingest(msg.entries || []);
    return;
  }
  if (msg.kind === 'entries') {
    if (paused) { hold(msg.entries || []); return; }
    ingest(msg.entries || []);
    return;
  }
  if (msg.kind === 'matched-lists') { matchedLists = msg.lists || []; paintExactNote(); return; }
  if (msg.kind === 'cleared') { ENTRIES = []; BY_ID.clear(); held = []; heldDropped = 0; openId = null; scheduleRender(); }
}

function scheduleReconnect() {
  if (pageClosing || reconnectTimer || port) return;
  if (reconnectAttempts >= RECONNECT_MAX_ATTEMPTS) { paintCaptureState(); return; }
  /* A hidden tab waits for attention rather than spending its attempts in the
     background -- and comes back immediately when the reader does. */
  if (document.visibilityState === 'hidden') { awaitingVisible = true; paintCaptureState(); return; }
  const step = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.pow(2, reconnectAttempts));
  reconnectAttempts++;
  /* Jitter, so several Logger tabs reopened together do not retry in lockstep. */
  const delay = (step / 2) + Math.random() * (step / 2);
  reconnectTimer = setTimeout(() => { reconnectTimer = 0; connectPort(); }, delay);
  paintCaptureState();
}

function connectPort() {
  if (pageClosing || port) return;
  let next;
  try {
    next = chrome.runtime.connect({ name: 'wardenone-logger' });
  } catch (_) {
    /* Extension reloaded or disabled under us. */
    scheduleReconnect();
    return;
  }
  port = next;
  next.onMessage.addListener(onPortMessage);
  next.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    /* A superseded port losing its connection says nothing about the live one. */
    if (next !== port) return;
    port = null;
    if (pageClosing) return;
    if (!gapSince) gapSince = Date.now();
    paintCaptureState();
    scheduleReconnect();
  });
  paintCaptureState();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !awaitingVisible) return;
  awaitingVisible = false;
  /* Back in front of the reader: try at once rather than serving a stale table. */
  reconnectAttempts = 0;
  connectPort();
});

/* Closing the page must not leave a timer trying to reconnect to a port nobody will
   read, and must not fight the unload. */
window.addEventListener('pagehide', () => {
  pageClosing = true;
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = 0; }
});

connectPort();

/* Entries arrive twice -- once when the request starts, once when it settles --
   so merging by id in place is what stops a request appearing as two rows. */
function ingest(list) {
  for (const e of list) {
    const seen = BY_ID.get(e.id);
    if (seen) Object.assign(seen, e);
    else { BY_ID.set(e.id, e); ENTRIES.push(e); }
  }
  scheduleRender();
}

function hold(list) {
  for (const e of list) held.push(e);
  if (held.length > HELD_MAX) {
    heldDropped += held.length - HELD_MAX;
    held = held.slice(-HELD_MAX);
  }
  $('capture-state').textContent = 'Paused. ' + held.length + ' request'
    + (held.length === 1 ? '' : 's') + ' waiting'
    + (heldDropped ? ', ' + heldDropped + ' older ones dropped' : '') + '.';
}

function scheduleRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => { renderTimer = 0; render(); }, 90);
}

const trackerCatalogLoader = typeof WOTrackerAttribution !== 'undefined'
  ? WOTrackerAttribution.createLoader((...args) => fetch(...args), chrome.runtime.getURL('tracker-catalog.json')) : null;
let trackerCatalogState = { catalog: null, status: 'unavailable' };
function trackerIdentity(entry) {
  if (!trackerCatalogLoader) return null;
  const requestedHost = WOTrackerAttribution.host(entry.url) || entry.host;
  return WOTrackerAttribution.describe(trackerCatalogState.catalog, requestedHost, { blocked: entry.action === 'blocked' });
}
function refreshTrackerNames() {
  if (!trackerCatalogLoader) return;
  trackerCatalogLoader.refresh().then(state => {
    trackerCatalogState = state;
    const status = $('tracker-catalog-status');
    if (status) status.textContent = state.catalog ? 'Local tracker names · ' + state.catalog.updatedAt.slice(0,10)
      + (state.status === 'cached' ? ' · refresh unavailable; keeping previous names' : '') : 'Tracker names unavailable; request outcomes are unchanged.';
    render();
  });
}
document.getElementById('refresh-tracker-names')?.addEventListener('click', refreshTrackerNames);
refreshTrackerNames();

function matches(e) {
  if (actionFilter !== 'all' && e.action !== actionFilter) return false;
  if (typeFilter !== 'all') {
    if (typeFilter === 'other') { if (NAMED_TYPES.has(e.type)) return false; }
    else if (e.type !== typeFilter) return false;
  }
  if (query) {
    const hay = (e.url + ' ' + e.host + ' ' + (e.page || '') + ' ' + (e.source || '') + ' ' + (e.rule || '') + ' ' + (trackerIdentity(e)?.label || '')).toLowerCase();
    if (!hay.includes(query)) return false;
  }
  return true;
}

function badge(e) {
  const span = document.createElement('span');
  span.className = 'log-badge log-' + (e.action === 'pending' ? 'pending' : e.action);
  span.textContent = e.action === 'pending' ? '…' : e.action;
  return span;
}

function render() {
  const body = $('rows');
  const shown = ENTRIES.filter(matches);
  /* Newest first, and capped: the buffer holds a thousand and painting them all
     on every batch would make the logger the slowest thing on the machine. */
  const visible = shown.slice(-400).reverse();

  body.textContent = '';
  for (const e of visible) {
    const tr = document.createElement('tr');
    tr.className = 'log-row' + (e.id === openId ? ' is-open' : '');
    tr.tabIndex = 0;

    const c1 = document.createElement('td'); c1.appendChild(badge(e));
    const c2 = document.createElement('td'); c2.className = 'log-dim'; c2.textContent = TYPE_LABEL[e.type] || e.type;
    const c3 = document.createElement('td'); c3.className = 'log-dim';
    c3.textContent = e.party === 'third' ? '3rd' : e.party === 'first' ? '1st' : 'Unknown';
    const c4 = document.createElement('td');
    const host = document.createElement('div'); host.textContent = e.host || '(no host)';
    const url = document.createElement('div'); url.className = 'log-url log-dim';
    url.textContent = e.url.length > 120 ? e.url.slice(0, 120) + '…' : e.url;
    c4.appendChild(host); c4.appendChild(url);
    if (trackerCatalogLoader) WOTrackerAttribution.renderIdentity(c4, trackerIdentity(e), 'log-dim');
    const c5 = document.createElement('td'); c5.className = 'log-dim';
    c5.textContent = e.source || (e.action === 'blocked' ? 'a network rule' : '');

    tr.append(c1, c2, c3, c4, c5);
    const toggle = () => { openId = openId === e.id ? null : e.id; render(); };
    tr.addEventListener('click', toggle);
    tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
    body.appendChild(tr);

    if (e.id === openId) body.appendChild(detailRow(e));
  }

  $('empty').style.display = visible.length ? 'none' : '';
  $('count').textContent = shown.length === ENTRIES.length
    ? ENTRIES.length + ' requests'
    : shown.length + ' of ' + ENTRIES.length;
  $('m-total').textContent = String(ENTRIES.length);
  $('m-blocked').textContent = String(ENTRIES.filter((x) => x.action === 'blocked').length);
  $('m-allowed').textContent = String(ENTRIES.filter((x) => x.action === 'allowed').length);
}

function detailRow(e) {
  const tr = document.createElement('tr');
  tr.className = 'log-detail';
  const td = document.createElement('td');
  td.colSpan = 5;

  const dl = document.createElement('dl');
  const add = (k, v) => {
    if (!v && v !== 0) return;
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = String(v);
    dl.append(dt, dd);
  };
  add('Outcome', e.action === 'blocked' ? 'Blocked by WardenOne'
    : e.action === 'allowed' ? 'Allowed through' + (e.status ? ' (HTTP ' + e.status + ')' : '')
    : e.action === 'failed' ? 'Failed: ' + (e.error || 'the network refused it')
    : 'Still in flight');
  add('Method', e.method);
  add('Type', TYPE_LABEL[e.type] || e.type);
  add('Party', e.party === 'third' ? 'Third-party' : e.party === 'first' ? 'First-party' : 'Unknown');
  add('Page', e.page);
  const identity = trackerIdentity(e);
  if (identity?.id) {
    add('Service', identity.name);
    add('Organization', identity.organization);
    add('Category', identity.category);
    add('Identity evidence', 'Catalog hostname match: ' + identity.matchedDomain + '; request outcome shown separately');
    add('Catalog version', identity.datasetRevision + ' · ' + identity.datasetUpdatedAt);
    add('Catalog source', identity.sourceUrl);
  }
  if (e.cname) {
    add('CNAME target', e.cname.canonicalTarget);
    add('CNAME evidence', 'Curated local mapping; request outcome shown separately');
    add('CNAME source', e.cname.source);
  }
  /* Most rows carry the mark now: anything not plainly harmless is withheld, not only what
     was recognized as a secret, so the label says what happened rather than what was found. */
  add('URL', e.url + (e.redacted ? '   (parts withheld)' : ''));
  if (e.action === 'blocked') {
    add('Rule', e.rule
      ? '#' + e.rule + (e.near ? '   (matched by tab and time, not by request)' : '')
      : 'not reported by Chrome for this request');
    add('From', e.source || 'a network rule');
  }
  add('At', new Date(e.at).toLocaleTimeString());
  td.appendChild(dl);

  /* Every action writes into My Rules. One place, visible and reversible --
     rather than three hidden stores the reader would have to go hunting in. */
  const actions = document.createElement('div');
  actions.className = 'log-actions';
  const domain = e.host || '';
  const mk = (label, rule, title) => {
    if (!rule) return;
    const b = document.createElement('button');
    b.className = 'btn'; b.type = 'button'; b.textContent = label; b.title = title || '';
    b.addEventListener('click', (ev) => { ev.stopPropagation(); addRule(rule, b); });
    actions.appendChild(b);
  };
  /* ||host^ matches that host and anything under it -- but not its siblings and
     not its parent. So "block this host" and "block the whole domain" are two
     different blast radii, and offering only one of them under a name that reads
     like the other is how someone blocks less than they think they have. */
  mk('Block this host', domain && '||' + domain + '^', 'Adds ||' + domain + '^ to My rules');
  if (e.base && e.base !== domain) {
    mk('Block all of ' + e.base, '||' + e.base + '^',
      'Adds ||' + e.base + '^ to My rules, covering every host under it');
  }
  mk('Allow this host', domain && '@@||' + domain + '^', 'Adds @@||' + domain + '^ to My rules');
  let pathRule = '';
  try {
    const u = new URL(e.url);
    if (u.pathname && u.pathname !== '/') pathRule = '||' + u.hostname.replace(/^www\./, '') + u.pathname;
  } catch (_) {}
  /* A path with a redacted part is a wildcard rule: it blocks that route family, not one file. */
  mk('Block this path', pathRule, 'Adds ' + pathRule + ' to My rules'
    + (pathRule.indexOf('*') >= 0 ? '; a redacted part of the path is a wildcard, so this covers the whole route' : ''));

  const copy = document.createElement('button');
  copy.className = 'btn'; copy.type = 'button'; copy.textContent = 'Copy URL';
  copy.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    try { await navigator.clipboard.writeText(e.url); copy.textContent = 'Copied'; }
    catch (_) { copy.textContent = 'Could not copy'; }
    setTimeout(() => { copy.textContent = 'Copy URL'; }, 1400);
  });
  actions.appendChild(copy);

  const status = document.createElement('div');
  status.className = 'log-note';
  status.style.marginTop = '8px';
  status.id = 'rule-status';
  td.appendChild(actions);
  td.appendChild(status);
  tr.appendChild(td);
  return tr;
}

function addRule(rule, button) {
  const status = $('rule-status');
  button.disabled = true;
  chrome.runtime.sendMessage({ kind: 'user-rules-get' }, (res) => {
    void chrome.runtime.lastError;
    const text = (res && res.ok && res.text) || '';
    if (text.split(/\r?\n/).some((l) => l.trim() === rule)) {
      if (status) status.textContent = 'That rule is already in My rules.';
      button.disabled = false;
      return;
    }
    const next = text.replace(/\s*$/, '') + (text.trim() ? '\n' : '') + rule + '\n';
    chrome.runtime.sendMessage({ kind: 'user-rules-set', text: next }, (r) => {
      void chrome.runtime.lastError;
      button.disabled = false;
      if (!r || !r.ok) { if (status) status.textContent = 'Could not save: ' + ((r && r.error) || 'unknown error'); return; }
      if (status) status.textContent = 'Added ' + rule + ' to My rules. Reload the page for it to take effect.';
    });
  });
}

/* ---- controls ---- */
$('action-filters').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-action]');
  if (!b) return;
  actionFilter = b.dataset.action;
  [...$('action-filters').children].forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
  render();
});
$('type-filters').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-type]');
  if (!b) return;
  typeFilter = b.dataset.type;
  [...$('type-filters').children].forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
  render();
});
$('search').addEventListener('input', (ev) => { query = ev.target.value.trim().toLowerCase(); scheduleRender(); });
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  if (paused) {
    $('capture-state').textContent = 'Paused. Requests are still being captured, just not shown.';
    return;
  }
  /* Everything that arrived during the pause lands now, in order, rather than
     being quietly lost -- which is what the paused label said would happen. */
  if (held.length) { ingest(held); held = []; }
  heldDropped = 0;
  /* Ask for the live text rather than restating it: while paused the capture may have
     stopped and restarted, and resuming to a flat "Recording." would hide the gap. */
  paintCaptureState();
});
$('clear').addEventListener('click', () => {
  ENTRIES = []; BY_ID.clear(); held = []; heldDropped = 0; openId = null;
  /* The worker keeps its own ring. If the port is down the page half still clears,
     and the reconnect brings back an empty ring anyway. */
  try { if (port) port.postMessage({ kind: 'clear' }); } catch (_) {}
  render();
});
$('export').addEventListener('click', () => {
  /* The one moment anything reaches disk, and only because it was asked for.
     Already-redacted values are what get written. */
  const rows = ENTRIES.filter(matches).map((e) => ({
    at: new Date(e.at).toISOString(), action: e.action, method: e.method, type: e.type,
    party: e.party, page: e.page, url: e.url, rule: e.rule || '', source: e.source || '',
    ...(e.cname ? { cname: e.cname } : {}),
    /* An export that drops this reads every rule as an exact match on that request. */
    ruleMatch: e.rule ? (e.near ? 'tab-and-time' : 'exact') : 'none',
  }));
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'wardenone-network-log.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

render();
