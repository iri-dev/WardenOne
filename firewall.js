/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Per-site request decisions, populated from the network logger’s observed requests.
   Keep undo available because blocking a site’s own CDN can break the page. */
'use strict';

const $ = (id) => document.getElementById(id);

const COLUMNS = [
  ['script', 'Script'],
  ['xhr', 'XHR'],
  ['beacon', 'Beacon'],
  ['frame', 'Frame'],
  ['media', 'Media'],
  ['cookie', 'Cookie'],
  ['all', 'All'],
];
/* Which column a captured request type belongs to, so the matrix can show what
   each domain has actually been doing. */
const TYPE_COLUMN = {
  script: 'script',
  xmlhttprequest: 'xhr', websocket: 'xhr', webtransport: 'xhr',
  ping: 'beacon',
  sub_frame: 'frame', main_frame: 'frame',
  media: 'media', image: 'media', font: 'media',
};

const params = new URLSearchParams(location.search);
const rawTab = params.get('tab');
const TAB_ID = rawTab !== null && rawTab !== '' ? Number(rawTab) : NaN;
let SITE = String(params.get('site') || '').toLowerCase().replace(/^www\./, '');

/* domain -> { seen: Set(column), blocked: Set(column), sources: Set(string), requests: n } */
const OBSERVED = new Map();
let RULES = {};
/* Decisions beyond the shared saved-state limit are drawn as not in effect.
   The worker identifies them after compiling the matrix. */
let OMITTED = new Set();
const omittedFrom = (res) => new Set(((res && res.omitted) || []).map((o) => String(o.domain || '') + '|' + String(o.column || '')));
let renderTimer = 0;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function registrable(host) {
  const parts = String(host || '').split('.');
  if (parts.length <= 2) return String(host || '');
  const tail = parts.slice(-2).join('.');
  /* Good enough to group by for display; the rules themselves always use the
     exact host the reader clicked, never a guessed parent. */
  if (/^(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(tail) && parts.length >= 3) return parts.slice(-3).join('.');
  return tail;
}

/* ---- the live capture --------------------------------------------------- */
const port = chrome.runtime.connect({ name: 'wardenone-logger' });
port.onMessage.addListener((msg) => {
  if (!msg) return;
  if (msg.kind === 'hello' || msg.kind === 'entries') ingest(msg.entries || []);
  if (msg.kind === 'cleared') { OBSERVED.clear(); scheduleRender(); }
});
port.onDisconnect.addListener(() => {
  $('capture-state').textContent = 'Capture stopped. Reload this page to start again.';
});

function ingest(list) {
  for (const e of list) {
    if (!e || !e.host) continue;
    if (Number.isFinite(TAB_ID) && e.tabId !== TAB_ID) continue;
    const row = OBSERVED.get(e.host) || { seen: new Set(), blocked: new Set(), sources: new Set(), requests: 0 };
    const column = TYPE_COLUMN[e.type] || 'all';
    row.seen.add(column);
    row.requests++;
    if (e.action === 'blocked') {
      row.blocked.add(column);
      if (e.source) row.sources.add(e.source);
    }
    OBSERVED.set(e.host, row);
  }
  scheduleRender();
}

function scheduleRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => { renderTimer = 0; render(); }, 120);
}

/* ---- decisions ---------------------------------------------------------- */
function decisionOf(domain, column) {
  const forDomain = RULES[domain];
  const value = forDomain && forDomain[column];
  if (column === 'cookie') return value === 'strip' ? value : 'default';
  return value === 'allow' || value === 'block' || (column !== 'all' && value === 'noop') ? value : 'default';
}

function cycle(column, current) {
  /* The cookie column is not a block, so it has its own two states. */
  if (column === 'cookie') return current === 'strip' ? 'default' : 'strip';
  if (current === 'default') return 'allow';
  if (current === 'allow') return 'block';
  return 'default';
}

function setCell(domain, column, verdict, cell) {
  cell.disabled = true;
  chrome.runtime.sendMessage({ kind: 'firewall-set', site: SITE, domain, column, verdict }, (res) => {
    void chrome.runtime.lastError;
    cell.disabled = false;
    if (!res || !res.ok) {
      /* The worker answers a refusal with the rules that ARE in effect, so the cell
         goes back to the truth instead of staying on the click (H18). */
      if (res && res.rules) RULES = res.rules;
      if (res && res.omitted) OMITTED = omittedFrom(res);
      $('status').textContent = (res && res.error) || 'That could not be saved.';
      render();
      return;
    }
    RULES = res.rules || {};
    OMITTED = omittedFrom(res);
    $('status').textContent = 'Saved. Reload ' + SITE + ' for it to take effect.';
    render();
  });
}

/* Session allowances active for this site, by domain -- reported by the worker
   from the live session rules, so a reload of this page shows what is really
   in effect rather than what was clicked. */
let ONCE = new Set();
function allowOnce(domain, button) {
  button.disabled = true;
  chrome.runtime.sendMessage({ kind: 'firewall-allow-once', site: SITE, domain, column: 'all' }, (res) => {
    void chrome.runtime.lastError;
    button.disabled = false;
    if (!res || !res.ok) {
      $('status').textContent = (res && res.error) || 'That allowance could not be made.';
      return;
    }
    ONCE.add(domain);
    $('status').textContent = (res.refreshed ? 'Renewed: ' : 'Allowed once: ') + domain + ' loads freely on ' + SITE
      + ' until the browser closes. Nothing was stored. Reload the site.';
    render();
  });
}

/* ---- rendering ---------------------------------------------------------- */
function render() {
  $('site-name').textContent = SITE || '(no site)';
  const domains = [...new Set([...OBSERVED.keys(), ...Object.keys(RULES), ...MANUAL, ...ONCE])];
  /* First-party last: the rows worth acting on are the third parties, and a
     site's own domain at the top is the one people mis-click. */
  const base = registrable(SITE);
  domains.sort((a, b) => {
    const fa = registrable(a) === base ? 1 : 0;
    const fb = registrable(b) === base ? 1 : 0;
    if (fa !== fb) return fa - fb;
    const ra = OBSERVED.get(a);
    const rb = OBSERVED.get(b);
    return ((rb && rb.requests) || 0) - ((ra && ra.requests) || 0);
  });

  const body = $('rows');
  body.textContent = '';
  let decided = 0;
  let omitted = 0;
  for (const domain of domains) {
    const row = OBSERVED.get(domain) || { seen: new Set(), blocked: new Set(), sources: new Set(), requests: 0 };
    const tr = el('tr', registrable(domain) === base ? 'is-first-party' : '');

    const name = el('td', 'fw-domain');
    name.appendChild(el('div', null, domain));
    const note = el('div', 'fw-note-sm');
    if (registrable(domain) === base) note.textContent = 'this site';
    else if (row.sources.size) note.textContent = 'blocked by ' + [...row.sources].join(', ');
    else if (row.requests) note.textContent = row.requests + ' request' + (row.requests === 1 ? '' : 's');
    else note.textContent = MANUAL.has(domain) ? 'added by you — not seen this visit' : 'no requests seen this visit';
    name.appendChild(note);
    /* The temporary allowance (PI-02). Every cell decision is a stored rule; this one
       is a session rule, gone when the browser closes, so an experiment cannot become
       configuration. It reads differently from a stored decision on purpose. */
    if (registrable(domain) !== base) {
      const onceRow = el('div', 'fw-once-row');
      if (ONCE.has(domain)) {
        const tag = el('span', 'fw-once-tag', 'allowed until the browser closes');
        tag.title = 'A temporary allowance: this domain loads freely on ' + SITE + ' for this browser session only.';
        onceRow.appendChild(tag);
      }
      const onceBtn = el('button', 'fw-once', ONCE.has(domain) ? 'renew' : 'allow once');
      onceBtn.type = 'button';
      onceBtn.title = 'Let ' + domain + ' load freely on ' + SITE + ' until the browser closes. Nothing is stored.';
      onceBtn.addEventListener('click', () => allowOnce(domain, onceBtn));
      onceRow.appendChild(onceBtn);
      name.appendChild(onceRow);
    }
    tr.appendChild(name);

    for (const [column, label] of COLUMNS) {
      const td = el('td', 'fw-cell');
      const verdict = decisionOf(domain, column);
      const inert = verdict !== 'default' && OMITTED.has(domain + '|' + column);
      if (verdict !== 'default') decided++;
      if (inert) omitted++;
      const direct = $('noop-mode').checked && column !== 'all' && column !== 'cookie';
      const control = el(direct ? 'select' : 'button', 'fw-btn is-' + verdict + (inert ? ' is-inert' : ''));
      if (direct) {
        for (const choice of ['default', 'noop', 'allow', 'block']) {
          const option = el('option', null, choice);
          option.value = choice;
          control.appendChild(option);
        }
        control.value = verdict;
        control.addEventListener('change', () => setCell(domain, column, control.value, control));
      } else {
        control.type = 'button';
        control.textContent = verdict === 'allow' ? 'allow'
          : verdict === 'block' ? 'block'
            : verdict === 'strip' ? 'strip'
              : verdict === 'noop' ? 'noop'
                : (column !== 'cookie' && row.blocked.has(column)) ? '· blocked'
                  : (column !== 'cookie' && row.seen.has(column)) ? '· loaded'
                    : '—';
        control.addEventListener('click', () => setCell(domain, column, cycle(column, verdict), control));
      }
      control.title = inert
        ? label + ': ' + verdict + ' is stored but NOT in effect -- the firewall is over its decision limit. Set it back to Default, or reset a site you no longer need, to make room.'
        : verdict === 'noop'
          ? label + ': skips this row\'s All decision. Blocklists, other rows, cookie stripping and temporary allowances still apply.'
        : verdict === 'default'
          ? label + ': no separate choice. This row\'s All decision and other rules still apply. Click to set your own rule.'
          : verdict === 'allow'
            ? label + ': explicit override of blocklists, including malware and phishing blocks, within this rule\'s scope.'
          : label + ': ' + verdict + ', because you said so here.';
      control.setAttribute('aria-label', domain + ', ' + label + ': ' + verdict);
      td.appendChild(control);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }

  $('empty').hidden = domains.length > 0;
  $('count').textContent = domains.length + ' domain' + (domains.length === 1 ? '' : 's')
    + (decided ? ', ' + decided + ' decision' + (decided === 1 ? '' : 's') + ' of yours' : ', none of your rules yet')
    + (omitted ? ' — ' + omitted + ' of them stored but not in effect (over the decision limit)' : '');
  /* A temporary allowance is undone by the same button, so it alone keeps it enabled. */
  $('reset-site').disabled = decided === 0 && ONCE.size === 0;
}

/* ---- controls ----------------------------------------------------------- */
$('reload').addEventListener('click', () => {
  if (!Number.isFinite(TAB_ID)) return;
  OBSERVED.clear();
  render();
  $('capture-state').textContent = 'Reloading ' + SITE + ' and watching what it loads…';
  try { chrome.tabs.reload(TAB_ID, { bypassCache: true }); } catch (_) {}
});

/* A domain typed in by hand. It joins the matrix as a row with no decisions, so
   nothing changes until a cell is clicked -- adding is not itself a rule. */
const MANUAL = new Set();
$('add').addEventListener('click', addTyped);
$('add-domain').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') addTyped(); });
function addTyped() {
  const field = $('add-domain');
  let host = String(field.value || '').trim().toLowerCase();
  /* Paste a URL and mean the host. */
  try { if (host.includes('://')) host = new URL(host).hostname.toLowerCase(); } catch (_) {}
  host = host.replace(/^www\./, '').split('/')[0];
  if (!host || !host.includes('.') || !/^[a-z0-9.-]+$/.test(host)) {
    $('status').textContent = 'That does not look like a domain.';
    return;
  }
  MANUAL.add(host);
  field.value = '';
  $('status').textContent = host + ' added. It has no rules until you click a cell.';
  render();
}
function reset(all) {
  chrome.runtime.sendMessage({ kind: 'firewall-reset', site: SITE, all: all === true }, (res) => {
    void chrome.runtime.lastError;
    if (res && res.partial) {
      /* Part of the undo took: draw what is actually left, not what was asked for. */
      if (res.rulesRemoved) RULES = {};
      ONCE = new Set((res.once || []).map((o) => String(o.domain || '')).filter(Boolean));
      $('status').textContent = res.error;
      render();
      return;
    }
    if (!res || !res.ok) { $('status').textContent = (res && res.error) || 'Nothing was reset.'; return; }
    RULES = {};
    ONCE = new Set();
    $('status').textContent = all
      ? 'Every firewall rule on every site has been removed.'
      : 'Your rules and temporary allowances for ' + SITE + ' have been removed. Other sites keep theirs. Reload the site.';
    render();
  });
}
$('reset-site').addEventListener('click', () => reset(false));
$('reset-all').addEventListener('click', () => reset(true));
$('noop-mode').addEventListener('change', render);

/* ---- start -------------------------------------------------------------- */
function load() {
  chrome.runtime.sendMessage({ kind: 'firewall-get', site: SITE }, (res) => {
    ONCE = new Set(((res && res.once) || []).map((o) => String(o.domain || '')).filter(Boolean));
    void chrome.runtime.lastError;
    if (res && res.ok) {
      SITE = res.site || SITE;
      RULES = res.rules || {};
      OMITTED = omittedFrom(res);
      $('noop-mode').checked = Object.values(RULES).some(cells => cells && Object.values(cells).includes('noop'));
      $('all-sites').textContent = res.sites
        ? 'You have rules on ' + res.sites + ' site' + (res.sites === 1 ? '' : 's') + '.'
        : 'No firewall rules anywhere yet.';
    }
    $('capture-state').textContent = 'Watching. Reload the site to see everything it loads.';
    render();
  });
}
load();
