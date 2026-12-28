/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
'use strict';

const FIND_FROM = 8;
const $ = (id) => document.getElementById(id);
const isObj = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
let sites = [];
let blocked = [];
let downloads = [];
let masterOff = false;

function sitesIn(config, now) {
  const always = (Array.isArray(config.allowlist) ? config.allowlist : []).filter((host) => typeof host === 'string' && host);
  const timed = Object.entries(isObj(config.allowlistUntil) ? config.allowlistUntil : {})
    .filter(([host, until]) => Number(until) > now && !always.includes(host));
  return timed.map(([host, until]) => ({ host, until: Number(until) }))
    .concat(always.reverse().map((host) => ({ host, until: 0 })));
}

function timeLeft(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return minutes + (minutes === 1 ? ' minute' : ' minutes');
  const hours = Math.round(minutes / 60);
  return hours + (hours === 1 ? ' hour' : ' hours');
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function say(text, undo) {
  const box = $('said');
  box.textContent = '';
  box.hidden = !text;
  if (!text) return;
  box.appendChild(el('span', '', text));
  if (!undo) return;
  const button = el('button', 'btn', 'Undo');
  button.type = 'button';
  button.addEventListener('click', () => { button.disabled = true; undo(); });
  box.appendChild(button);
}

function drawList(box, items, empty) {
  box.textContent = '';
  if (!items.length) { box.appendChild(el('div', 'al-empty', empty)); return; }
  for (const item of items) {
    const row = el('div', 'row');
    const text = el('div', 'al-site');
    text.append(el('div', 'al-host', item.host), el('div', 'al-when', item.line));
    const button = el('button', 'btn', item.button);
    button.type = 'button';
    button.setAttribute('aria-label', item.button + ': ' + item.host);
    button.addEventListener('click', () => { button.disabled = true; item.act(); });
    row.append(text, button);
    box.appendChild(row);
  }
}

function render() {
  const wanted = $('find').value.trim().toLowerCase();
  const match = (item) => item.host.toLowerCase().includes(wanted);
  $('count').textContent = String(sites.length);
  $('count-blocked').textContent = String(blocked.length);
  $('others').textContent = masterOff ? 'The master switch is off, so WardenOne is off everywhere right now and nothing is blocked.' : 'WardenOne is on everywhere you haven’t allowed.';
  $('find').hidden = sites.length + blocked.length <= FIND_FROM && !wanted;
  drawList($('sites'), sites.filter(match).map((site) => ({
    host: site.host,
    line: site.until ? 'Off for another ' + timeLeft(site.until - Date.now()) + ', then it comes back by itself' : 'Off until you turn it back on',
    button: 'Turn back on', act: () => turnBackOn(site),
  })), sites.length ? 'No allowed site matches that.' : 'You haven’t allowed any sites.');
  drawList($('blocked-sites'), blocked.filter(match).map((item) => ({
    host: item.host, line: item.line, button: 'Unblock', act: () => unblock(item),
  })), blocked.length ? 'No blocked site matches that.' : 'You haven’t blocked any sites.');
  $('unblock-all').hidden = blocked.length < 2 || !!wanted;
  $('downloads').hidden = !downloads.length;
  drawList($('download-sites'), downloads.map((host) => ({
    host, line: 'Ordinary downloads are checked more gently', button: 'Stop trusting', act: () => stopTrusting(host),
  })), '');
}

const ask = (message) => new Promise((resolve, reject) => chrome.runtime.sendMessage(message, (reply) => {
  const error = chrome.runtime.lastError;
  if (error || !reply || !reply.ok) reject(new Error((error && error.message) || (reply && reply.error) || 'WardenOne did not answer.'));
  else resolve(reply);
}));

/* Typed blocks and right click blocks are saved separately; here they are one list. */
function blockedIn(typed, learned) {
  const mine = (typed || []).map((entry) => ({
    host: entry.pattern || entry.value, id: entry.id, scope: entry.scope,
    line: 'You blocked this' + (entry.scope === 'session' ? ' until you close the browser' : entry.scope === 'tomorrow' ? ' until tomorrow' : ''),
  }));
  const rest = (learned || []).map((entry) => ({
    host: entry.domain, scope: 'forever', caught: !entry.userBlocked,
    line: entry.userBlocked ? 'You blocked this' : 'WardenOne caught this one: ' + (entry.reason || 'suspicious behavior'),
  }));
  return mine.concat(rest.filter((entry) => !entry.caught), rest.filter((entry) => entry.caught));
}

function read(keys) {
  return new Promise((resolve, reject) => chrome.storage.local.get(keys, (stored) => {
    const error = chrome.runtime.lastError;
    if (error) reject(new Error(error.message)); else resolve(stored || {});
  }));
}

/* `change` gets the stored lists, so a site allowed elsewhere a moment ago is kept. */
async function save(change, triesLeft, operationOrder) {
  let stamp = null;
  const keys = ['allowlist', 'allowlistUntil'];
  await withConfigLock(async () => {
    const stored = await read(['wardenone_config', WO_CONFIG_WRITES_KEY]);
    const before = isObj(stored.wardenone_config) ? stored.wardenone_config : {};
    const patch = change(Array.isArray(before.allowlist) ? before.allowlist.slice() : [],
      Object.assign({}, isObj(before.allowlistUntil) ? before.allowlistUntil : {}));
    stamp = stampConfigWrite(stored[WO_CONFIG_WRITES_KEY], keys, operationOrder);
    await new Promise((resolve, reject) => chrome.storage.local.set({
      wardenone_config: Object.assign({}, before, patch), [WO_CONFIG_WRITES_KEY]: stamp.record,
    }, () => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message)); else resolve();
    }));
  });
  confirmConfigWrite(stamp.id, (left) => { save(change, left, stamp.order).catch(() => {}); }, triesLeft, keys, stamp.order);
}

async function turnBackOn(site) {
  try {
    await save((allowlist, allowlistUntil) => {
      delete allowlistUntil[site.host];
      return { allowlist: allowlist.filter((host) => host !== site.host), allowlistUntil };
    });
    await load();
    say('WardenOne is back on for ' + site.host + '. Reload the site if it’s open.', () => allowAgain(site));
  } catch (error) {
    await load().catch(() => {});
    say('That didn’t save, so ' + site.host + ' is still allowed. ' + error.message);
  }
}

async function allowAgain(site) {
  try {
    await save((allowlist, allowlistUntil) => {
      if (site.until) allowlistUntil[site.host] = site.until;
      else if (!allowlist.includes(site.host)) allowlist.push(site.host);
      return { allowlist, allowlistUntil };
    });
    await load();
    say(site.host + ' is allowed again.');
  } catch (error) { say('That didn’t save. ' + error.message); }
}

async function unblock(item) {
  try {
    await ask(item.id ? { kind: 'blocklist-remove', id: item.id } : { kind: 'remove-learned', domain: item.host });
    await load();
    say(item.host + ' is unblocked.', () => block(item.host, item.scope));
  } catch (error) {
    await load().catch(() => {});
    say('That didn’t save. ' + error.message);
  }
}

async function block(pattern, scope) {
  try {
    const reply = await ask({ kind: 'blocklist-add', pattern, scope });
    await load();
    const host = String((reply.entry && reply.entry.host) || '');
    const wins = sites.find((site) => host === site.host || host.endsWith('.' + site.host));
    say(wins ? pattern + ' is on your blocked list, but you also allowed ' + wins.host + ', and that wins. Turn WardenOne back on there to block it.' : pattern + ' is blocked.');
    return '';
  } catch (error) {
    await load().catch(() => {});
    return error.message;
  }
}

async function stopTrusting(host) {
  try { await ask({ kind: 'download-trust-remove', host }); await load(); say('Downloads from ' + host + ' get the full check again.'); }
  catch (error) { render(); say('That didn’t save. ' + error.message); }
}

async function load() {
  const [stored, typed, learned, trusted] = await Promise.all([read(['wardenone_config']),
    ask({ kind: 'blocklist-get' }), ask({ kind: 'list-learned' }), ask({ kind: 'download-trust-list' })]);
  const config = isObj(stored.wardenone_config) ? stored.wardenone_config : {};
  masterOff = config.enabled === false;
  sites = sitesIn(config, Date.now());
  blocked = blockedIn(typed.items, learned.items);
  downloads = (trusted.items || []).filter((host) => typeof host === 'string');
  render();
}

async function submitBlock() {
  const input = $('block-input');
  const error = $('block-error');
  const pattern = input.value.trim();
  error.hidden = !!pattern;
  if (!pattern) { error.textContent = 'Type a site to block, like example.com.'; return; }
  $('block-add').disabled = true;
  const failed = await block(pattern, $('block-scope').value);
  $('block-add').disabled = false;
  error.textContent = failed;
  error.hidden = !failed;
  if (!failed) input.value = '';
}
$('block-add').addEventListener('click', submitBlock);
$('block-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') submitBlock(); });
$('unblock-all').addEventListener('click', async () => {
  if (!confirm('Unblock every site, including the ones you blocked yourself? They will all load normally again.')) return;
  try { await ask({ kind: 'clear-learned' }); await ask({ kind: 'blocklist-clear' }); say('Every site is unblocked.'); }
  catch (error) { say('That didn’t save. ' + error.message); }
  load().catch(() => {});
});
$('find').addEventListener('input', render);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.wardenone_config || changes.wardenone_learned || changes.wardenone_blocklist || changes.wardenone_download_trusted_sites)) load().catch(() => {});
});
load().catch((error) => {
  for (const id of ['count', 'count-blocked']) $(id).textContent = '?';
  for (const id of ['sites', 'blocked-sites']) drawList($(id), [], 'Your sites could not be read. ' + error.message);
});
