/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */

/* Reset site permissions when you leave.
   An extension can only set allow, ask or block; it cannot hand a site back to the browser. Its
   "ask" also outranks an Allow given in the browser's prompt, so that Allow would last one press.
   When a prompt is allowed, "ask" becomes "allow" until the site is left. */
const PERMISSION_RESET_KEY = 'wardenone_permission_resets';
const PERMISSION_VISIT_KEY = 'wardenone_permission_visits';
const PERMISSION_REPORT_SCRIPT_ID = 'wo-permission-report';
const PERMISSION_RESET_MAX = 1000;
const PERMISSION_VISIT_MAX = 300;
const PERMISSION_RESET_TYPES = { camera: 'Camera', microphone: 'Microphone', location: 'Location', clipboard: 'Clipboard' };
const PERMISSION_RESET_SIGNALS = { camera: 'camera', microphone: 'microphone', location: 'location', 'clipboard-read': 'clipboard' };

let permissionResetQueue = Promise.resolve();
function permissionResetTask(task) {
  const run = permissionResetQueue.then(task);
  permissionResetQueue = run.catch(() => {});
  return run;
}

function permissionResetOrigin(url) {
  try {
    const u = new URL(String(url || ''));
    return /^https?:$/.test(u.protocol) ? u.origin : '';
  } catch (_) { return ''; }
}

function permissionResetSite(origin) {
  try { return siteIdentityBg(new URL(origin).hostname) || ''; } catch (_) { return ''; }
}

function permissionReportEntry() {
  return chrome.runtime.getManifest().content_scripts
    .find((entry) => entry.js.includes('permission-chain.js') && entry.matches.includes('<all_urls>'));
}

/* Normally only the top page reports. A call window embedded in a page needs it too, so frames get
   the same script while the switch is on or a site is still set to ask. */
async function reconcilePermissionReports() {
  const [current] = await chrome.scripting.getRegisteredContentScripts({ ids: [PERMISSION_REPORT_SCRIPT_ID] });
  const want = permissionResetOn(await permissionResetConfig()) || Object.keys(await permissionResetRecords()).length > 0;
  if (current && !want) await chrome.scripting.unregisterContentScripts({ ids: [PERMISSION_REPORT_SCRIPT_ID] });
  if (current || !want) return;
  await chrome.scripting.registerContentScripts([{
    id: PERMISSION_REPORT_SCRIPT_ID, matches: ['<all_urls>'], excludeMatches: permissionReportEntry().exclude_matches || [],
    js: ['permission-chain.js'], runAt: 'document_start', allFrames: true, world: 'MAIN', persistAcrossSessions: true,
  }]);
}

function permissionResetGet(key, origin) {
  return new Promise((resolve) => {
    try {
      chrome.contentSettings[key].get(contentSettingGetDetails(origin + '/'), (details) => {
        resolve(chrome.runtime.lastError ? '' : String((details && details.setting) || ''));
      });
    } catch (_) { resolve(''); }
  });
}

function permissionResetSet(key, origin, setting) {
  return new Promise((resolve) => {
    try {
      chrome.contentSettings[key].set(contentSettingSetDetails(origin + '/*', setting), () => resolve(!chrome.runtime.lastError));
    } catch (_) { resolve(false); }
  });
}

async function permissionResetConfig() {
  const store = await localGet('wardenone_config');
  return Object.assign({}, DEFAULT_CONFIG, (store && store.wardenone_config) || {});
}

function permissionResetOn(cfg, origin) {
  return cfg.enabled !== false && cfg.resetPermissionsOnLeave === true
    && (!origin || !hostMatchesAllowlist(new URL(origin).hostname, activeAllowlist(cfg)));
}

/* { origin: { at, types: { microphone: 'ask' | 'visit' } } }. "ask" is written only for a rule
   WardenOne set itself; nothing else may be lifted, so a page cannot gain what you never gave it. */
async function permissionResetRecords() {
  const store = await localGet(PERMISSION_RESET_KEY);
  const value = store && store[PERMISSION_RESET_KEY];
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function permissionResetSave(records) {
  const kept = Object.entries(records)
    .filter(([, record]) => record && record.types && Object.keys(record.types).length)
    .sort((a, b) => Number(b[1].at) - Number(a[1].at))
    .slice(0, PERMISSION_RESET_MAX);
  return localSet({ [PERMISSION_RESET_KEY]: Object.fromEntries(kept) });
}

function permissionResetMark(records, origin, key, state) {
  const record = records[origin] || { types: {} };
  record.at = Date.now();
  record.types = Object.assign({}, record.types, { [key]: state });
  records[origin] = record;
}

/* Which addresses were open this session. Settings belong to one address, and a visit can span
   several of them on the same site. */
async function permissionVisits() {
  const store = await chrome.storage.session.get(PERMISSION_VISIT_KEY);
  const value = store && store[PERMISSION_VISIT_KEY];
  if (value && typeof value === 'object') return value;
  const visits = {};
  for (const tab of await chrome.tabs.query({})) {
    const origin = permissionResetOrigin(tab.url);
    if (origin) visits[origin] = Date.now();
  }
  return visits;
}

function permissionVisitsSave(visits) {
  const kept = Object.entries(visits).sort((a, b) => b[1] - a[1]).slice(0, PERMISSION_VISIT_MAX);
  return chrome.storage.session.set({ [PERMISSION_VISIT_KEY]: Object.fromEntries(kept) });
}

function notePermissionVisit(url) {
  const origin = permissionResetOrigin(url);
  if (!origin || INCOGNITO_CONTEXT) return;
  permissionResetTask(async () => {
    if (!permissionResetOn(await permissionResetConfig())) return;
    const visits = await permissionVisits();
    visits[origin] = Date.now();
    await permissionVisitsSave(visits);
  }).catch(() => {});
}

async function resetPermissionsForSite(site, origins) {
  const records = await permissionResetRecords();
  const found = [];
  for (const origin of origins) {
    /* Google Meet and the other apps WardenOne stays out of: no Allow is ever reported there, so a
       reset would ask on every press. */
    if (engineExcludedByManifest(origin + '/')) continue;
    for (const key of Object.keys(PERMISSION_RESET_TYPES)) {
      if (await permissionResetGet(key, origin) === 'allow') found.push([origin, key]);
    }
  }
  if (!found.length || await domainStillOpen(site)) return;
  // Saved first: a rule nothing remembers would ask on every press from then on.
  found.forEach(([origin, key]) => permissionResetMark(records, origin, key, 'ask'));
  await permissionResetSave(records);
  const labels = new Set();
  for (const [origin, key] of found) {
    if (await permissionResetSet(key, origin, 'ask')) labels.add(PERMISSION_RESET_TYPES[key]);
  }
  if (!labels.size) return;
  queueHistory({
    type: 'cleaned_site_permissions',
    detail: { matched: site, why: Array.from(labels).join(', ') + ' set back to ask when you left ' + site + '.' },
    url: 'https://' + site + '/',
    at: Date.now(),
  });
}

function resetPermissionsOnLeave(site) {
  if (!site || INCOGNITO_CONTEXT) return;
  permissionResetTask(async () => {
    const cfg = await permissionResetConfig();
    if (!permissionResetOn(cfg) || await domainStillOpen(site)) return;
    const visits = await permissionVisits();
    const origins = new Set(Object.keys(visits).filter((origin) => permissionResetSite(origin) === site));
    origins.forEach((origin) => { delete visits[origin]; });
    Object.keys(await permissionResetRecords()).forEach((origin) => {
      if (permissionResetSite(origin) === site) origins.add(origin);
    });
    await resetPermissionsForSite(site, Array.from(origins).filter((origin) => permissionResetOn(cfg, origin)));
    await permissionVisitsSave(visits);
  }).catch(() => {});
}

/* A signed report that the browser granted a request. It runs with the switch off or the site
   allowed too, so a rule left over from earlier steps aside for good at the next Allow. */
function notePermissionGranted(sender, permission) {
  const key = PERMISSION_RESET_SIGNALS[permission];
  const tab = sender && sender.tab;
  const origin = permissionResetOrigin(tab && tab.url);
  if (!key || !origin || INCOGNITO_CONTEXT || tab.incognito) return Promise.resolve();
  return permissionResetTask(async () => {
    const now = await chrome.tabs.get(tab.id);
    if (permissionResetOrigin(now && now.url) !== origin) return;
    const on = permissionResetOn(await permissionResetConfig(), origin);
    const records = await permissionResetRecords();
    const state = records[origin] && records[origin].types && records[origin].types[key];
    if (!on && !state) return;
    const setting = await permissionResetGet(key, origin);
    if (setting === 'ask' && state === 'ask') {
      if (!await permissionResetSet(key, origin, 'allow')) return;
    } else if (setting !== 'allow' || (on && state === 'visit')) return;
    if (on) permissionResetMark(records, origin, key, 'visit');
    else delete records[origin].types[key];
    await permissionResetSave(records);
  }).catch(() => {});
}

/* The browser can quit in the middle of a visit, before any tab reports being closed. */
function resetLeftoverPermissions() {
  if (INCOGNITO_CONTEXT) return;
  permissionResetTask(async () => {
    await reconcilePermissionReports();
    const cfg = await permissionResetConfig();
    if (!permissionResetOn(cfg)) return;
    const bySite = new Map();
    for (const origin of Object.keys(await permissionResetRecords())) {
      const site = permissionResetSite(origin);
      if (site && permissionResetOn(cfg, origin)) bySite.set(site, (bySite.get(site) || new Set()).add(origin));
    }
    for (const [site, origins] of bySite) {
      await resetPermissionsForSite(site, origins);
    }
  }).catch(() => {});
}

/* Pages already open when the switch goes on count as visits too. */
chrome.storage.onChanged.addListener((changes, area) => {
  const change = area === 'local' && changes.wardenone_config;
  if (!change || INCOGNITO_CONTEXT) return;
  const was = !!change.oldValue && change.oldValue.resetPermissionsOnLeave === true;
  const is = !!change.newValue && change.newValue.resetPermissionsOnLeave === true;
  if (was === is) return;
  permissionResetTask(async () => {
    await reconcilePermissionReports();
    if (!is) return;
    await chrome.storage.session.remove(PERMISSION_VISIT_KEY);
    await permissionVisitsSave(await permissionVisits());
  }).catch(() => {});
});

/* An update clears registered scripts. */
chrome.runtime.onInstalled.addListener(() => {
  if (!INCOGNITO_CONTEXT) permissionResetTask(reconcilePermissionReports).catch(() => {});
});
