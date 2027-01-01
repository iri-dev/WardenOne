/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Reset site permissions when you leave, run against a small model of the browser's settings:
   an extension rule outranks the person's own choice, and only allow, ask and block can be set.
   Run: node tools/test-permission-reset.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, f), 'utf8');
const SRC = read('permission-reset.js');
const BG = read('background.js');
const MANIFEST = JSON.parse(read('manifest.json'));
function grabFn(name) {
  const at = BG.search(new RegExp('^function ' + name + '\\(', 'm'));
  if (at < 0) throw new Error(name + ' moved');
  return BG.slice(at, BG.indexOf('\n}\n', at) + 2);
}
const EXCLUDED = grabFn('urlMatchesManifestPattern') + '\n' + grabFn('engineExcludedByManifest');
let failures = 0;
function check(label, condition, extra) {
  if (condition) { console.log('  ok  ' + label); return; }
  failures++;
  console.log('  FAIL ' + label + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra)));
}
const KEYS = ['camera', 'microphone', 'location', 'clipboard'];
const MEET = 'https://meet.demo.com';
const clone = (v) => JSON.parse(JSON.stringify(v));

/* `disk` outlives the browser, `session` outlives the worker. */
function worker(o) {
  const disk = o.disk || { local: { wardenone_config: { enabled: true, resetPermissionsOnLeave: true, allowlist: [] } }, own: {}, rules: {} };
  const session = o.session || {};
  disk.scripts = disk.scripts || [];
  const state = { disk, session, tabs: o.tabs || [], history: [], onChanged: null, sets: [] };
  const site = (h) => String(h || '').split('.').slice(-2).join('.');
  const effective = (key, origin) => disk.rules[key + ' ' + origin] || disk.own[key + ' ' + origin] || 'ask';
  const contentSettings = {};
  KEYS.forEach((key) => {
    contentSettings[key] = {
      get(d, cb) { setTimeout(() => cb({ setting: effective(key, new URL(d.primaryUrl).origin) }), 0); },
      set(d, cb) {
        if (d.scope !== 'regular') throw new Error('wrong scope');
        state.sets.push([key, d.primaryPattern, d.setting]);
        disk.rules[key + ' ' + d.primaryPattern.replace(/\/\*$/, '')] = d.setting;
        setTimeout(cb, 0);
      },
    };
  });
  const sandbox = {
    Object, Array, String, Number, Set, Map, JSON, Promise, URL, Date, setTimeout,
    INCOGNITO_CONTEXT: !!o.incognito,
    DEFAULT_CONFIG: { enabled: true, resetPermissionsOnLeave: false, allowlist: [] },
    contentSettingGetDetails: (primaryUrl) => ({ primaryUrl, incognito: false }),
    contentSettingSetDetails: (primaryPattern, setting) => ({ primaryPattern, setting, scope: 'regular' }),
    localGet: async (key) => clone({ [key]: disk.local[key] === undefined ? null : disk.local[key] }),
    localSet: async (v) => { Object.assign(disk.local, clone(v)); },
    siteIdentityBg: site,
    activeAllowlist: (cfg) => cfg.allowlist || [],
    hostMatchesAllowlist: (host, list) => list.some((d) => host === d || host.endsWith('.' + d)),
    domainStillOpen: async (domain) => state.tabs.some((t) => site(new URL(t.url).hostname) === domain),
    queueHistory: (e) => state.history.push(e),
    chrome: {
      runtime: { lastError: null, getManifest: () => MANIFEST, onInstalled: { addListener: (fn) => { state.onInstalled = fn; } } }, contentSettings,
      scripting: {
        getRegisteredContentScripts: async ({ ids }) => disk.scripts.filter((s) => ids.includes(s.id)),
        registerContentScripts: async (list) => { disk.scripts.push(...clone(list)); },
        unregisterContentScripts: async ({ ids }) => { disk.scripts = disk.scripts.filter((s) => !ids.includes(s.id)); },
      },
      tabs: { query: async () => clone(state.tabs), get: async (id) => clone(state.tabs.find((t) => t.id === id) || null) },
      storage: {
        session: {
          get: async (key) => (key in session ? { [key]: clone(session[key]) } : {}),
          set: async (v) => { Object.assign(session, clone(v)); },
          remove: async (key) => { delete session[key]; },
        },
        onChanged: { addListener: (fn) => { state.onChanged = fn; } },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(EXCLUDED + '\n' + SRC + '\nthis.api = { notePermissionVisit, resetPermissionsOnLeave, notePermissionGranted, resetLeftoverPermissions, idle: () => permissionResetQueue };', sandbox);
  const api = sandbox.api;
  return {
    state, effective,
    record: (origin) => ((disk.local.wardenone_permission_resets || {})[origin] || { types: {} }).types,
    async open(id, url) {
      state.tabs = state.tabs.filter((t) => t.id !== id).concat({ id, url });
      api.notePermissionVisit(url); await api.idle();
    },
    async close(id) {
      const tab = state.tabs.find((t) => t.id === id);
      state.tabs = state.tabs.filter((t) => t.id !== id);
      api.resetPermissionsOnLeave(site(new URL(tab.url).hostname)); await api.idle();
    },
    async granted(id, permission) { await api.notePermissionGranted({ tab: clone(state.tabs.find((t) => t.id === id)) }, permission); },
    async start() { api.resetLeftoverPermissions(); await api.idle(); },
    async config(next) {
      const old = disk.local.wardenone_config;
      disk.local.wardenone_config = Object.assign({}, old, next);
      state.onChanged({ wardenone_config: { oldValue: old, newValue: disk.local.wardenone_config } }, 'local');
      await api.idle();
    },
  };
}
const mic = 'microphone ' + MEET;

(async () => {
  {
    console.log('one visit after another');
    const w = worker({});
    w.state.disk.own[mic] = 'allow';
    w.state.disk.own['camera ' + MEET] = 'block';
    await w.open(1, MEET + '/a');
    check('nothing changes during the visit', w.effective('microphone', MEET) === 'allow' && !w.state.sets.length);
    await w.close(1);
    check('leaving puts the microphone back to ask', w.effective('microphone', MEET) === 'ask');
    check('something you blocked stays blocked', w.effective('camera', MEET) === 'block' && w.state.sets.every((s) => s[0] !== 'camera'));
    check('only that address was changed', w.state.sets.every((s) => s[1] === MEET + '/*'), w.state.sets);
    check('Activity says what was reset', w.state.history.length === 1 && w.state.history[0].type === 'cleaned_site_permissions' && /^Microphone set back/.test(w.state.history[0].detail.why), w.state.history);
    await w.open(2, MEET + '/b');
    check('coming back does not allow it by itself', w.effective('microphone', MEET) === 'ask');
    await w.granted(2, 'microphone');
    check('one Allow lasts for the visit', w.effective('microphone', MEET) === 'allow');
    await w.close(2);
    check('and is gone after it', w.effective('microphone', MEET) === 'ask');
    await w.open(3, MEET + '/c'); await w.close(3);
    check('a visit with nothing to reset writes nothing to Activity', w.state.history.length === 2);
  }
  {
    console.log('what counts as leaving');
    const w = worker({});
    w.state.disk.own[mic] = 'allow'; w.state.disk.own['location https://maps.demo.com'] = 'allow';
    await w.open(1, MEET + '/a'); await w.open(2, 'https://maps.demo.com/');
    await w.close(1);
    check('another tab on the same site keeps it', w.effective('microphone', MEET) === 'allow');
    await w.close(2);
    check('the last tab resets every address you used there', w.effective('microphone', MEET) === 'ask' && w.effective('location', 'https://maps.demo.com') === 'ask');
  }
  {
    console.log('a page cannot give itself anything');
    const w = worker({});
    await w.open(1, MEET + '/a');
    for (const p of ['microphone', 'camera', 'location', 'clipboard-read', 'notifications', 'constructor']) await w.granted(1, p);
    check('a report for a permission never reset changes nothing', !w.state.sets.length && !Object.keys(w.record(MEET)).length, w.state.sets);
    w.state.disk.own[mic] = 'allow'; await w.close(1); await w.open(2, MEET + '/b');
    w.state.disk.rules[mic] = 'block';
    await w.granted(2, 'microphone');
    check('a later Block is never lifted', w.effective('microphone', MEET) === 'block');
    w.state.disk.rules[mic] = 'ask';
    await w.open(3, 'https://other.net/');
    await w.granted(3, 'microphone');
    check('another site cannot lift it', w.effective('microphone', MEET) === 'ask' && w.effective('microphone', 'https://other.net') === 'ask');
  }
  {
    console.log('worker sleep and browser quit');
    const w = worker({});
    w.state.disk.own[mic] = 'allow';
    await w.open(1, MEET + '/a');
    const woken = worker({ disk: w.state.disk, session: w.state.session, tabs: w.state.tabs });
    await woken.close(1);
    check('a worker that slept through the visit still resets it', woken.effective('microphone', MEET) === 'ask');
    await woken.open(2, MEET + '/b'); await woken.granted(2, 'microphone');
    const restored = worker({ disk: clone(woken.state.disk), tabs: [{ id: 9, url: MEET + '/b' }] });
    await restored.start();
    check('a tab the browser brings back keeps its Allow', restored.effective('microphone', MEET) === 'allow');
    const fresh = worker({ disk: woken.state.disk });
    await fresh.start();
    check('quitting mid visit is made up for at the next start', fresh.effective('microphone', MEET) === 'ask');
    const first = worker({});
    await first.open(1, MEET + '/a'); first.state.disk.own[mic] = 'allow'; await first.granted(1, 'microphone');
    const after = worker({ disk: first.state.disk }); await after.start();
    check('...also for an Allow given on the first visit', after.effective('microphone', MEET) === 'ask');
  }
  {
    console.log('switching it off, allowed sites and private windows');
    const off = worker({ disk: { local: { wardenone_config: {} }, own: { [mic]: 'allow' }, rules: {} } });
    await off.open(1, MEET + '/a'); await off.granted(1, 'microphone'); await off.close(1); await off.start();
    check('off by default: nothing changed and nothing remembered', !off.state.sets.length && !Object.keys(off.state.session).length && Object.keys(off.state.disk.local).length === 1);
    await off.open(1, MEET + '/a'); await off.config({ resetPermissionsOnLeave: true }); await off.close(1);
    check('a page already open when it goes on is covered', off.effective('microphone', MEET) === 'ask');
    await off.config({ resetPermissionsOnLeave: false });
    await off.open(2, MEET + '/b'); await off.granted(2, 'microphone'); await off.close(2);
    check('after it goes off the next Allow stays for good', off.effective('microphone', MEET) === 'allow' && !Object.keys(off.record(MEET)).length);
    const allowed = worker({});
    allowed.state.disk.own[mic] = 'allow'; allowed.state.disk.local.wardenone_config.allowlist = ['meet.demo.com'];
    await allowed.open(1, MEET + '/a'); await allowed.close(1);
    check('a site you allowed is left alone', !allowed.state.sets.length);
    const master = worker({});
    master.state.disk.own[mic] = 'allow'; master.state.disk.local.wardenone_config.enabled = false;
    await master.open(1, MEET + '/a'); await master.close(1);
    check('the master switch turns it off', !master.state.sets.length);
    const priv = worker({ incognito: true });
    priv.state.disk.own[mic] = 'allow';
    await priv.open(1, MEET + '/a'); await priv.close(1);
    check('private windows are never noted', !priv.state.sets.length && !Object.keys(priv.state.session).length);
  }
  {
    console.log('where an Allow can be reported');
    const w = worker({});
    w.state.disk.own['microphone https://meet.google.com'] = 'allow';
    await w.open(1, 'https://meet.google.com/abc'); await w.close(1);
    check('an app WardenOne stays out of is not reset, since it could never keep an Allow', !w.state.sets.length);
    const f = worker({ disk: { local: { wardenone_config: {} }, own: { [mic]: 'allow' }, rules: {} } });
    f.state.onInstalled(); await f.start();
    check('frames get no extra script while it is off', !f.state.disk.scripts.length);
    await f.config({ resetPermissionsOnLeave: true });
    const added = f.state.disk.scripts[0] || {};
    check('turning it on adds the reporter to frames', added.allFrames === true && added.js.join() === 'permission-chain.js' && added.runAt === 'document_start', added);
    check('...but not in the apps WardenOne stays out of', added.excludeMatches.includes('https://meet.google.com/*'));
    f.state.disk.scripts = []; f.state.onInstalled(); await f.start();
    check('an update puts it back', f.state.disk.scripts.length === 1);
    await f.open(1, MEET + '/a'); await f.close(1); await f.config({ resetPermissionsOnLeave: false });
    check('it stays while a site still has to ask', f.state.disk.scripts.length === 1);
    await f.open(2, MEET + '/b'); await f.granted(2, 'microphone'); await f.start();
    check('and goes once none does', f.state.disk.scripts.length === 0);
  }
  {
    console.log('wiring');
    check('sign ins, images, scripts, sound and notifications are not on its list', /PERMISSION_RESET_TYPES = \{ camera: 'Camera', microphone: 'Microphone', location: 'Location', clipboard: 'Clipboard' \}/.test(SRC));
    check('both ways of leaving reach it', (BG.match(/\bresetPermissionsOnLeave\((?:left|site)\)/g) || []).length === 2);
    check('it is off by default', /\n  resetPermissionsOnLeave: false,\n/.test(BG));
    const bridge = read('bridge.js');
    check('every grant report is checked for its signature', (bridge.match(/woOn\(document, 'wo-permission-signal'/g) || []).length === 2
      && (bridge.match(/!permissionSignalSigned\(d\)\) return;/g) || []).length === 2);
  }
  console.log(failures ? failures + ' check(s) failed' : 'all permission reset checks passed');
  process.exit(failures ? 1 : 0);
})();
