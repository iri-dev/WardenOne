/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

function addListener() {}

// Everything the two M19 failures need to be observable: which tabs were discarded or closed, what
// the alarm was told, and a bridge whose reply can be made to fail in each of the ways a real one
// does. The old harness answered every live check with a clean reply, which is precisely the case
// where the bug was invisible.
function loadMemoryShield(options = {}) {
  const state = {
    tabs: Array.from(options.tabs || []),
    config: Object.assign({}, options.config || {}),
    discarded: [],
    queries: 0,
    gets: [],
    liveChecks: [],
    frameChecks: [],
    frameLists: [],
    throttled: [],
    removed: [],
    activated: [],
    alarmsCreated: [],
    alarmsCleared: [],
    // Chrome's alarm store, as far as this code can tell: a named create CANCELS the alarm of
    // that name and schedules a new one a full period out, get() reads what is held, and the
    // clock is the harness's so a sequence of worker starts can be replayed against it.
    clock: Date.now(),
    alarms: new Map((options.alarms || []).map((a) => [a.name, Object.assign({}, a)])),
    liveReply: options.liveReply || (() => ({ formDirty: false, mediaActive: false })),
    frames: options.frames || ((tabId) => [{ frameId: 0, documentId: 'document-' + tabId + '-0' }]),
    history: [],
    // Captured rather than discarded: what counts as "activity" is a listener decision, and a
    // harness that throws the listener away can only assert it from source.
    listeners: { onUpdated: [], onActivated: [], onCreated: [], onRemoved: [] },
  };
  const capture = (bucket) => ({ addListener(fn) { state.listeners[bucket].push(fn); } });
  const sandbox = {
    console,
    Date,
    URL,
    setTimeout,
    clearTimeout,
    Number,
    Math,
    Object,
    Array,
    Promise,
    String,
    __WARDENONE_TEST__: true,
    globalThis: null,
    chrome: {
      alarms: {
        create(name, info) {
          state.alarmsCreated.push({ name, info });
          const period = info && info.periodInMinutes;
          const delay = info && info.delayInMinutes != null ? info.delayInMinutes : period;
          state.alarms.set(name, { name, periodInMinutes: period, scheduledTime: state.clock + delay * 60000 });
        },
        async clear(name) { state.alarmsCleared.push(name); return state.alarms.delete(name); },
        async get(name) { return state.alarms.get(name); },
      },
      runtime: { lastError: null },
      webNavigation: {
        getAllFrames({ tabId }, callback) {
          state.frameLists.push(tabId);
          const frames = typeof state.frames === 'function' ? state.frames(tabId) : state.frames;
          if (frames === undefined) return;
          if (frames && frames.__throw) throw new Error('frame lookup failed');
          if (frames && frames.__lastError) {
            sandbox.chrome.runtime.lastError = { message: frames.__lastError };
            try { callback(undefined); } finally { sandbox.chrome.runtime.lastError = null; }
            return;
          }
          callback(frames);
        },
      },
      tabs: {
        onActivated: capture('onActivated'),
        onUpdated: capture('onUpdated'),
        onCreated: capture('onCreated'),
        onRemoved: capture('onRemoved'),
        query: async (q) => {
          state.queries++;
          const all = state.tabs.slice();
          if (q && q.windowId != null) return all.filter((t) => t.windowId === q.windowId);
          return all;
        },
        update: async (id, props) => {
          state.activated.push(id);
          if (props && props.active) state.tabs.forEach((t) => { t.active = (t.id === id); });
          return state.tabs.find((t) => t.id === id) || null;
        },
        // Modeled on what Chromium 150 actually does, measured against the shipped
        // extension: the discard succeeds even on the active on-screen tab, it returns
        // the discarded tab, and that tab has a NEW id -- the one we asked about is gone
        // from chrome.tabs.get by the time it resolves. Anything that confirms a sleep by
        // re-reading the old id therefore reports a failure on every success, which is
        // exactly the bug this stub exists to catch.
        discard: async (id) => {
          const tab = state.tabs.find((t) => t.id === id) || null;
          if (tab && tab.__undiscardable) return undefined;
          state.discarded.push(id);
          if (!tab) return { id: id + 1000, discarded: true };
          const reborn = Object.assign({}, tab, { id: id + 1000, discarded: true, status: 'unloaded' });
          state.tabs.splice(state.tabs.indexOf(tab), 1, reborn);
          return reborn;
        },
        remove: async (id) => { state.removed.push(id); },
        sendMessage(tabId, msg, target, callback) {
          if (typeof target === 'function') { callback = target; target = undefined; }
          if (msg && msg.kind === 'memory-throttle') {
            state.throttled.push(tabId);
            if (callback) callback({ ok: true });
            return;
          }
          state.liveChecks.push(tabId);
          state.frameChecks.push({ tabId, target });
          const reply = state.liveReply(tabId, target);
          // `undefined` models a bridge that never answers: the callback simply never runs and the
          // timeout is what resolves it, which is the shape a hung tab actually has.
          if (reply === undefined) return;
          if (reply && reply.__lastError) {
            sandbox.chrome.runtime.lastError = { message: reply.__lastError };
            try { if (callback) callback(undefined); } finally { sandbox.chrome.runtime.lastError = null; }
            return;
          }
          if (reply && reply.__throw) throw new Error('send failed');
          if (callback) callback(reply);
        },
      },
      windows: {
        WINDOW_ID_NONE: -1,
        onFocusChanged: { addListener },
        get: async () => ({ type: 'normal' }),
        getAll: async () => [],
      },
      notifications: { create() {} },
    },
    localGet: async () => ({ wardenone_config: state.config }),
    localSet: async (obj) => {
      const next = obj && obj.wardenone_config;
      if (next && typeof next === 'object') state.config = next;
    },
    normalizeAllowlistHost(value) {
      const raw = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(raw) ? raw.replace(/^www\./, '') : '';
    },
    normalizeAllowlistHosts(list) {
      return Array.isArray(list) ? list.map((h) => String(h).toLowerCase()) : [];
    },
    hostMatchesAllowlist(host, list) {
      const h = String(host || '').toLowerCase();
      return (list || []).some((item) => h === item || h.endsWith('.' + item));
    },
    isVideoPlatformHost(host) {
      const h = String(host || '').replace(/^www\./, '').toLowerCase();
      return h === 'youtube.com' || h.endsWith('.youtube.com') || h === 'twitch.tv' || h.endsWith('.twitch.tv');
    },
    queueHistory(entry) { state.history.push(entry); },
    tabsGet: async (id) => { state.gets.push(id); return state.tabs.find((t) => t.id === id) || null; },
    extensionUiAllowed: async () => true,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('extension/background-memory.js', 'utf8'), sandbox, { filename: 'background-memory.js' });
  // The worker's config write path, which the never-sleep toggle now goes through.
  vm.runInContext(require('./config-write-harness.js').WORKER_WRITE_WITH_MOCK_READ, sandbox, { filename: 'config-write-harness' });
  return { memory: sandbox.__woMemoryTest, sandbox, state };
}

async function main() {
  const { memory, sandbox } = loadMemoryShield();
  assert(memory, 'test hooks should be exposed');
  [
    'getMemoryConfig',
    'memorySweep',
    'runMemoryMaintenance',
    'freeRamNow',
    'findDuplicateTabs',
    'closeDuplicateTabs',
    'memoryScore',
    'listHeavyTabs',
    'listMemoryTabs',
    'listZombieTabs',
    'sleepIdleGroups',
    'throttleInactiveTabs',
    'memoryActOnTab',
    'memoryNeverSleepList',
    'memoryToggleNeverSleep',
    'memorySleepTabByHand',
    'memoryCloseTabByHand',
  ].forEach((name) => {
    assert.strictEqual(typeof sandbox[name], 'function', name + ' should be available to background.js');
  });

  const cfg = Object.assign({}, memory.MEMORY_DEFAULTS, {
    _allowlist: ['trusted.example'],
    _minutes: 30,
    _mode: 'balanced',
  });

  assert.strictEqual(memory.tabKeepReason({ id: 1, active: true, url: 'https://example.com' }, cfg), 'active tab');
  assert.strictEqual(memory.tabKeepReason({ id: 2, pinned: true, url: 'https://example.com' }, cfg), 'pinned');
  assert.strictEqual(memory.tabKeepReason({ id: 3, audible: true, url: 'https://example.com' }, cfg), 'playing audio');
  assert.strictEqual(memory.tabKeepReason({ id: 4, url: 'chrome://extensions' }, cfg), 'browser/internal page');
  assert.strictEqual(memory.tabKeepReason({ id: 5, url: 'https://bank.example/login' }, cfg), 'login/payment page');
  assert.strictEqual(memory.tabKeepReason({ id: 6, url: 'https://app.trusted.example/work' }, cfg), 'allowlisted');
  assert.strictEqual(memory.tabKeepReason({ id: 7, url: 'https://www.youtube.com/watch?v=abc' }, cfg), 'video/live playback site');
  assert.strictEqual(memory.tabKeepReason({ id: 8, url: 'https://ordinary.example/page' }, cfg), null);

  const now = Date.now();
  const pressure = memory.tabMemoryPressure({
    id: 9,
    windowId: 1,
    url: 'https://docs.google.com/document/d/123',
    title: 'Project doc',
    lastAccessed: now - 2 * 60 * 60 * 1000,
  }, cfg, now);
  assert.strictEqual(pressure.sleepable, true);
  assert.strictEqual(pressure.impact, 'High');
  assert(pressure.reasons.includes('known heavy site'));

  let active = 0;
  let maxActive = 0;
  const values = Array.from({ length: 12 }, (_, i) => i + 1);
  const doubled = await memory.mapLimited(values, 4, async (value) => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    return value * 2;
  });
  assert.deepStrictEqual(Array.from(doubled), values.map((value) => value * 2));
  assert(maxActive <= 4, 'mapLimited should cap active workers at 4');

  await testRecencySurvivesRestart();
  await testUnknownLiveStateKeepsTheTab();
  await testFrameLiveState();
  await testSharedMaintenancePass();
  await testDiscardRefusals();
  await testTabLimitCloseRechecksState();
  await testSleepPathsRecheckBeforeDiscard();
  await testDuplicateCloseSafety();
  await testSweepAlarmFollowsTheSetting();
  await testColdStartsKeepTheSweepDeadline();
  await testSafetySwitchParity();
  await testAudioExemptionFollowsSwitch();
  await testNeverSleepIsExactAndHonored();
  await testTabActionsByHand();

  console.log('[ok] memory shield tests passed');
}

// ---------------------------------------------------------------------------
// M19 failure 1 -- scheduled aging used to restart from "now".
//
// tabActivity is heap-only and MV3 restarts the worker constantly; the sweep alarm is itself what
// wakes a fresh one. Reading only that map meant a cold sweep saw nothing, assumed every tab had
// just been used, and never reached the threshold -- while returning {ok:true, slept:0}, so it
// looked like there was simply nothing to do.
// ---------------------------------------------------------------------------
const MINUTE = 60000;

function sleepableTab(id, ageMinutes, extra) {
  return Object.assign({
    id,
    url: 'https://ordinary.example/page' + id,
    windowId: 1,
    lastAccessed: Date.now() - ageMinutes * MINUTE,
  }, extra || {});
}

async function testRecencySurvivesRestart() {
  const enabled = { memoryShield: true, memoryMode: 'balanced' };

  // A cold worker: nothing in tabActivity at all, a tab last touched two hours ago.
  const cold = loadMemoryShield({ config: enabled, tabs: [sleepableTab(1, 120)] });
  assert.deepStrictEqual(Object.keys(cold.memory.tabActivity), [],
    'the harness should start with an empty in-memory activity map, like a fresh worker');
  const swept = await cold.sandbox.memorySweep('alarm');
  assert.strictEqual(swept.ok, true);
  assert.strictEqual(swept.slept, 1,
    'a cold sweep did not sleep a tab that Chrome says was last used two hours ago');
  assert.deepStrictEqual(Array.from(cold.state.discarded), [1]);

  // A recently used tab must still be left alone.
  const fresh = loadMemoryShield({ config: enabled, tabs: [sleepableTab(2, 3)] });
  assert.strictEqual((await fresh.sandbox.memorySweep('alarm')).slept, 0,
    'a tab used three minutes ago was slept under a thirty-minute threshold');

  // In-memory activity that is NEWER than Chrome's must win. Chrome does not count a background
  // navigation as an access, so preferring lastAccessed outright would sleep a tab being used.
  const busy = loadMemoryShield({ config: enabled, tabs: [sleepableTab(3, 120)] });
  busy.memory.tabActivity[3] = Date.now() - 2 * MINUTE;
  assert.strictEqual((await busy.sandbox.memorySweep('alarm')).slept, 0,
    'in-memory activity newer than tab.lastAccessed was ignored');

  // ...and the reverse: a stale in-memory stamp must not shield a tab Chrome knows is old.
  const stale = loadMemoryShield({ config: enabled, tabs: [sleepableTab(4, 120)] });
  stale.memory.tabActivity[4] = Date.now() - 200 * MINUTE;
  assert.strictEqual((await stale.sandbox.memorySweep('alarm')).slept, 1,
    'the newer of the two timestamps was not used');

  // The helper itself, stated directly.
  const now = Date.now();
  assert.strictEqual(cold.memory.tabLastUsedOrNull({ id: 999 }), null,
    'a tab with no timestamp anywhere should report unknown, not a number');
  assert.strictEqual(cold.memory.tabLastUsed({ id: 999 }, now), now,
    'unknown age should fall back to now, so an unknown tab is never slept for being old');
  assert.strictEqual(cold.memory.tabLastUsed({ id: 999, lastAccessed: now - 5000 }, now), now - 5000);

  // A tab that only changed its title must not have its age erased. Plenty of background tabs
  // retitle themselves on a timer, and the old seed fired once per service-worker restart -- and
  // because the seed is the newer of the two values, it beat Chrome's real answer.
  const seeded = loadMemoryShield({ config: enabled, tabs: [sleepableTab(5, 120)] });
  assert(seeded.state.listeners.onUpdated.length, 'no onUpdated listener was registered');
  seeded.state.listeners.onUpdated.forEach((fn) => fn(5, { title: 'New messages (3)' }));
  assert.strictEqual((await seeded.sandbox.memorySweep('alarm')).slept, 1,
    'a title change re-aged a tab that was never actually used');

  // A real navigation still counts as activity, or the fix would have removed the signal instead
  // of the noise.
  const navigated = loadMemoryShield({ config: enabled, tabs: [sleepableTab(6, 120)] });
  navigated.state.listeners.onUpdated.forEach((fn) => fn(6, { status: 'loading' }));
  assert.strictEqual((await navigated.sandbox.memorySweep('alarm')).slept, 0,
    'a navigation in a background tab was not treated as activity');
}

// ---------------------------------------------------------------------------
// M19 failure 2 -- an unavailable bridge used to be classified as a clean tab.
//
// Every way of failing resolved to {formDirty:false, mediaActive:false}, which every caller read as
// "checked it, and it is safe". Discarding reloads a tab, so that is how unsaved work is lost, and
// the popup promises without qualification that such tabs are never touched.
// ---------------------------------------------------------------------------
const UNREACHABLE = { __lastError: 'Could not establish connection. Receiving end does not exist.' };
const NEVER_ANSWERS = undefined;
const MALFORMED = 'not an object';
const THROWS = { __throw: true };

async function testUnknownLiveStateKeepsTheTab() {
  const enabled = { memoryShield: true, memoryMode: 'balanced' };
  const cases = [
    ['the receiving end does not exist', () => UNREACHABLE],
    ['the tab never answers', () => NEVER_ANSWERS],
    ['the reply is malformed', () => MALFORMED],
    ['sending throws', () => THROWS],
  ];

  for (const [label, liveReply] of cases) {
    const sweep = loadMemoryShield({ config: enabled, tabs: [sleepableTab(1, 120)], liveReply });
    assert.strictEqual((await sweep.sandbox.memorySweep('alarm')).slept, 0,
      'the scheduled sweep discarded a tab when ' + label);
    assert.deepStrictEqual(Array.from(sweep.state.discarded), [],
      'the scheduled sweep discarded a tab when ' + label);

    const free = loadMemoryShield({ config: enabled, tabs: [sleepableTab(1, 120)], liveReply });
    const freed = await free.sandbox.freeRamNow();
    assert.strictEqual(freed.slept, 0, 'Free RAM Now discarded a tab when ' + label);
    assert.strictEqual(freed.kept, 1, 'Free RAM Now did not report the tab it kept when ' + label);
    assert(Object.keys(freed.keptReasons).some((r) => /check/i.test(r)),
      'Free RAM Now kept the tab without saying it could not check it: ' + JSON.stringify(freed.keptReasons));

    const group = loadMemoryShield({
      config: enabled,
      tabs: [sleepableTab(1, 120, { groupId: 7 }), sleepableTab(2, 120, { groupId: 7 })],
      liveReply,
    });
    group.sandbox.chrome.tabGroups = {};
    assert.strictEqual((await group.sandbox.sleepIdleGroups()).sleptTabs, 0,
      'group sleeping discarded a tab when ' + label);

    const manual = loadMemoryShield({ config: enabled, tabs: [sleepableTab(1, 600)], liveReply });
    const acted = await manual.sandbox.memoryActOnTab(1, 'close');
    assert.strictEqual(acted.ok, false, 'a manual close went ahead when ' + label);
    assert(/check/i.test(acted.error || ''), 'the refusal did not say why: ' + acted.error);
    assert.deepStrictEqual(Array.from(manual.state.removed), [],
      'a manual close removed the tab when ' + label);
  }

  // The other half of the contract: a tab that answers cleanly must still be slept, or the fix
  // would have "worked" by disabling the feature.
  const clean = loadMemoryShield({
    config: enabled,
    tabs: [sleepableTab(1, 120)],
    liveReply: () => ({ formDirty: false, mediaActive: false }),
  });
  assert.strictEqual((await clean.sandbox.memorySweep('alarm')).slept, 1,
    'a verified-clean tab was not slept');

  // And the answers that mean "keep" still mean keep.
  for (const [why, reply] of [
    ['unsaved form input', { formDirty: true, mediaActive: false }],
    ['camera or mic in use', { formDirty: false, mediaActive: true }],
  ]) {
    const held = loadMemoryShield({ config: enabled, tabs: [sleepableTab(1, 120)], liveReply: () => reply });
    assert.strictEqual((await held.sandbox.memorySweep('alarm')).slept, 0, 'slept a tab with ' + why);
  }

  // The shape itself, so a caller cannot mistake "no answer" for "clean" again.
  const probe = loadMemoryShield({ config: enabled, liveReply: () => UNREACHABLE });
  const unknownState = await probe.memory.tabLiveState(1);
  assert.strictEqual(unknownState.ok, false, 'an unreachable bridge reported a successful check');
  const okState = await loadMemoryShield({ liveReply: () => ({ formDirty: true, mediaActive: false }) })
    .memory.tabLiveState(1);
  assert.strictEqual(okState.ok, true);
  assert.strictEqual(okState.formDirty, true);
}

async function testFrameLiveState() {
  const frames = [{ frameId: 0, documentId: 'main' }, { frameId: 4, documentId: 'editor' },
    { frameId: 9, documentId: 'nested' }];
  const clean = { formDirty: false, mediaActive: false };
  for (const flag of ['formDirty', 'mediaActive']) {
    const run = loadMemoryShield({ frames,
      liveReply: (_id, target) => target && target.frameId === 9 ? { ...clean, [flag]: true } : clean });
    const live = await run.memory.tabLiveState(1);
    assert.strictEqual(live.ok, true);
    assert.strictEqual(live[flag], true, 'a clean top frame must not hide ' + flag + ' in an iframe');
    assert.deepStrictEqual(run.state.frameChecks.map(({ target }) => ({ ...target })),
      frames.map(({ frameId, documentId }) => ({ frameId, documentId })), 'each document must be queried individually');
  }

  for (const badReply of [UNREACHABLE, MALFORMED, THROWS, {}, { formDirty: 'false', mediaActive: false }]) {
    const run = loadMemoryShield({ frames,
      liveReply: (_id, target) => target && target.frameId === 4 ? badReply : clean });
    assert.strictEqual((await run.memory.tabLiveState(1)).ok, false, 'an unverified iframe must keep the tab');
  }
  const hung = loadMemoryShield({ frames,
    liveReply: (_id, target) => target && target.frameId === 4 ? undefined : clean });
  assert.strictEqual((await hung.memory.tabLiveState(1)).ok, false, 'one unanswered iframe must time out safely');

  for (const frameResult of [UNREACHABLE, THROWS, [], null, {}, [{ frameId: 4, documentId: 'editor' }],
    [{ frameId: 0 }], [frames[0], frames[0]], [{ ...frames[0], errorOccurred: true }]]) {
    const run = loadMemoryShield({ frames: () => frameResult });
    assert.strictEqual((await run.memory.tabLiveState(1)).ok, false, 'unreliable frame enumeration must keep the tab');
    assert.strictEqual(run.state.frameChecks.length, 0);
  }
  /* A blocked or failed subframe shows an error page no script can enter; it cannot hold user work. */
  const withAd = [...frames, { frameId: 12, documentId: 'ad-error', errorOccurred: true }];
  const adFrame = (reply) => (_id, target) => target && target.frameId === 12 ? reply : clean;
  {
    const run = loadMemoryShield({ frames: withAd, liveReply: adFrame(UNREACHABLE) });
    const live = await run.memory.tabLiveState(1);
    assert.strictEqual(live.ok, true, 'an unreachable failed subframe must not keep the whole tab');
    assert(run.state.frameChecks.some(({ target }) => target.frameId === 12), 'the failed frame is still asked');
  }
  {
    const run = loadMemoryShield({ frames: withAd, liveReply: adFrame({ formDirty: true, mediaActive: false }) });
    const live = await run.memory.tabLiveState(1);
    assert.strictEqual(live.formDirty, true, 'an aborted load keeps the old document, and its draft still counts');
  }
  for (const bad of [MALFORMED, { formDirty: 'false', mediaActive: false }]) {
    const run = loadMemoryShield({ frames: withAd, liveReply: adFrame(bad) });
    assert.strictEqual((await run.memory.tabLiveState(1)).ok, false, 'only an unreachable failed frame counts as clean');
  }
  {
    let reads = 0;
    const failing = frames.map((frame) => frame.frameId === 4 ? { ...frame, errorOccurred: true } : frame);
    const run = loadMemoryShield({ frames: () => ++reads === 1 ? frames : failing });
    assert.strictEqual((await run.memory.tabLiveState(1)).ok, false, 'a frame that fails during the check has not answered');
  }
  for (const changed of [[...frames, { frameId: 10, documentId: 'new' }], frames.slice(0, 2),
    frames.map((frame) => frame.frameId === 4 ? { ...frame, documentId: 'replacement' } : frame), UNREACHABLE]) {
    let reads = 0;
    const run = loadMemoryShield({ frames: () => ++reads === 1 ? frames : changed });
    assert.strictEqual((await run.memory.tabLiveState(1)).ok, false, 'a changed or unknown frame snapshot must keep the tab');
  }

  const paths = [
    ['scheduled sweep', (run) => run.sandbox.memorySweep('alarm')],
    ['Free RAM Now', (run) => run.sandbox.freeRamNow()],
    ['Tab Limit close', (run) => run.sandbox.enforceTabLimit(1)],
    ['manual close', (run) => run.sandbox.memoryActOnTab(1, 'close')],
    ['group sleep', (run) => { run.sandbox.chrome.tabGroups = {}; return run.sandbox.sleepIdleGroups(); }],
  ];
  for (const [label, act] of paths) {
    for (const child of [{ ...clean, formDirty: true }, UNREACHABLE]) {
      const run = loadMemoryShield({ frames, config: { memoryShield: true, tabLimitGuard: true,
        tabLimitMax: 2, tabLimitClose: true, tabLimitWarn: false },
      tabs: [sleepableTab(1, 120, { groupId: 7 }), sleepableTab(2, 120, { active: true }),
        sleepableTab(3, 120, { pinned: true })],
      liveReply: (_id, target) => target && target.frameId === 4 ? child : clean });
      await act(run);
      assert.deepStrictEqual(run.state.discarded, [], label + ' must preserve an iframe draft or unverified frame');
      assert.deepStrictEqual(run.state.removed, [], label + ' must preserve an iframe draft or unverified frame');
    }
  }
  const safe = loadMemoryShield({ frames, config: { memoryShield: true }, tabs: [sleepableTab(1, 120)] });
  assert.strictEqual((await safe.sandbox.memorySweep('alarm')).slept, 1, 'all-clean frames must remain sleepable');
}

async function testSharedMaintenancePass() {
  const config = { memoryShield: true, memoryMode: 'balanced' };
  const tabs = [
    sleepableTab(1, 120, { groupId: 7 }),
    sleepableTab(2, 120, { groupId: 7 }),
    sleepableTab(3, 120),
    sleepableTab(4, 120, { pinned: true }),
    sleepableTab(5, 3),
    sleepableTab(6, 120),
    sleepableTab(7, 120, { active: true }),
  ];
  const run = loadMemoryShield({ config, tabs, liveReply: (id) => ({ formDirty: id === 6, mediaActive: false }) });
  const before = run.state.queries;
  const result = await run.sandbox.runMemoryMaintenance();
  assert.strictEqual(result.ok, true);
  assert.strictEqual(run.state.queries - before, 1, 'one alarm pass should read tabs once');
  assert.deepStrictEqual(run.state.liveChecks.slice().sort((a, b) => a - b), [1, 2, 3, 6], 'each eligible tab should get one live check');
  assert.deepStrictEqual(run.state.discarded.slice().sort((a, b) => a - b), [1, 2, 3], 'grouped tabs should not be discarded twice');
  assert.strictEqual(result.sweep.slept, 3);
  assert.strictEqual(result.groups.sleptTabs, 2);
  assert.strictEqual(result.groups.sleptGroups, 1);
  assert.strictEqual(run.state.history.filter((entry) => entry.type === 'memory_group_slept').length, 1);
  assert(run.state.throttled.includes(6), 'a dirty but idle tab should still receive the non-destructive throttle');

  const disabled = loadMemoryShield({ config: { memoryShield: false }, tabs });
  const disabledQueries = disabled.state.queries;
  assert.strictEqual((await disabled.sandbox.runMemoryMaintenance()).disabled, true);
  assert.strictEqual(disabled.state.queries, disabledQueries, 'disabled maintenance must not query tabs');

  const unknown = loadMemoryShield({ config, tabs: [sleepableTab(8, 120)], liveReply: () => UNREACHABLE });
  assert.strictEqual((await unknown.sandbox.runMemoryMaintenance()).sweep.slept, 0);
  assert.deepStrictEqual(unknown.state.discarded, [], 'an unreachable tab must stay awake');

  const refused = loadMemoryShield({ config, tabs: [sleepableTab(9, 120, { __undiscardable: true })] });
  assert.strictEqual((await refused.sandbox.runMemoryMaintenance()).sweep.slept, 0,
    'a refused discard must not be reported as a successful sleep');
}

async function testDiscardRefusals() {
  const config = { memoryShield: true, tabLimitGuard: true, tabLimitMax: 2,
    tabLimitMinIdleMinutes: 30, tabLimitClose: false };
  const refusedTab = (id, extra) => sleepableTab(id, 600, { __undiscardable: true, ...extra });

  const free = loadMemoryShield({ config, tabs: [refusedTab(1), sleepableTab(2, 600)] });
  const freed = await free.sandbox.freeRamNow();
  assert.strictEqual(freed.slept, 1);
  assert.strictEqual(freed.kept, 1);
  assert.strictEqual(freed.keptReasons['Chrome refused to sleep'], 1);
  assert.deepStrictEqual(free.state.discarded, [2]);
  assert.strictEqual(free.state.history.find((entry) => entry.type === 'memory_free_ram').detail.slept, 1);

  const limitTabs = [refusedTab(1), sleepableTab(2, 600, { active: true }),
    sleepableTab(3, 600, { pinned: true })];
  const limit = loadMemoryShield({ config, tabs: limitTabs });
  await limit.sandbox.enforceTabLimit(1);
  assert.deepStrictEqual(limit.state.discarded, []);
  assert.strictEqual(limit.state.history.filter((entry) => entry.type === 'tab_limit_slept').length, 0);
  const allowed = loadMemoryShield({ config, tabs: [sleepableTab(1, 600), ...limitTabs.slice(1)] });
  await allowed.sandbox.enforceTabLimit(1);
  assert.deepStrictEqual(allowed.state.discarded, [1]);
  assert.strictEqual(allowed.state.history.filter((entry) => entry.type === 'tab_limit_slept').length, 1);

  const manual = loadMemoryShield({ config, tabs: [refusedTab(1)] });
  const acted = await manual.sandbox.memoryActOnTab(1, 'sleep');
  assert.strictEqual(acted.ok, false);
  assert(/refused to sleep/.test(acted.error));
  assert.deepStrictEqual(manual.state.discarded, []);

  const group = loadMemoryShield({ config, tabs: [refusedTab(1, { groupId: 7 }),
    sleepableTab(2, 600, { groupId: 7 })] });
  const grouped = await group.sandbox.sleepIdleGroups();
  assert.strictEqual(grouped.sleptTabs, 1);
  assert.strictEqual(grouped.sleptGroups, 1);
  assert.deepStrictEqual(group.state.discarded, [2]);
  const groupHistory = group.state.history.filter((entry) => entry.type === 'memory_group_slept');
  assert.strictEqual(groupHistory.length, 1);
  assert.strictEqual(groupHistory[0].detail.tabs, 1);
  const none = loadMemoryShield({ config, tabs: [refusedTab(1, { groupId: 7 })] });
  assert.strictEqual((await none.sandbox.sleepIdleGroups()).sleptGroups, 0);
  assert.strictEqual(none.state.history.filter((entry) => entry.type === 'memory_group_slept').length, 0);
}

async function testTabLimitCloseRechecksState() {
  const config = { memoryShield: true, tabLimitGuard: true, tabLimitMax: 2,
    tabLimitClose: true, tabLimitWarn: false };
  const tabs = () => [sleepableTab(1, 600), sleepableTab(2, 600, { active: true }),
    sleepableTab(3, 600, { pinned: true })];
  async function run(mutate) {
    let harness;
    harness = loadMemoryShield({ config, tabs: tabs(), liveReply: () => {
      if (mutate) mutate(harness.state);
      return { formDirty: false, mediaActive: false };
    } });
    await harness.sandbox.enforceTabLimit(1);
    return harness.state;
  }

  for (const [label, mutate] of [
    ['selected tab became active', (state) => {
      state.tabs[0].active = true;
      state.tabs[1].active = false;
    }],
    ['selected tab was used and switched away from', (state) => {
      state.tabs[0].lastAccessed = Date.now();
    }],
    ['selected tab became pinned', (state) => { state.tabs[0].pinned = true; }],
    ['selected tab navigated', (state) => { state.tabs[0].url = 'https://ordinary.example/new'; }],
    ['the window fell below the limit', (state) => { state.tabs.pop(); }],
  ]) {
    const state = await run(mutate);
    assert.deepStrictEqual(state.removed, [], label);
    assert.strictEqual(state.history.filter((entry) => entry.type === 'tab_limit_closed').length, 0, label);
  }

  const safe = await run();
  assert(safe.gets.includes(1), 'Tab Limit must fetch the candidate again before closing it');
  assert.deepStrictEqual(safe.removed, [1]);
  assert.strictEqual(safe.history.filter((entry) => entry.type === 'tab_limit_closed').length, 1);
}

// The live check can take a second, and the tab can change inside it: the reader switches to it,
// uses it, navigates it, pins it, closes it. Chrome discards an active tab when asked, so nothing
// downstream would catch it. Every automatic sleep path must read the tab again before acting --
// the check Tab Limit already makes -- and leave a tab that changed.
async function testSleepPathsRecheckBeforeDiscard() {
  const config = { memoryShield: true, memoryMode: 'balanced' };
  const paths = [
    ['the timed sweep', (h) => h.sandbox.memorySweep('alarm'), () => [sleepableTab(1, 600), sleepableTab(2, 0, { active: true })]],
    ['the shared maintenance pass', (h) => h.sandbox.runMemoryMaintenance(), () => [sleepableTab(1, 600), sleepableTab(2, 0, { active: true })]],
    ['Free RAM Now', (h) => h.sandbox.freeRamNow(), () => [sleepableTab(1, 600), sleepableTab(2, 0, { active: true })]],
    ['group sleeping', (h) => h.sandbox.sleepIdleGroups(), () => [sleepableTab(1, 600, { groupId: 7 }), sleepableTab(2, 0, { active: true })]],
    ['the popup Sleep button', (h) => h.sandbox.memoryActOnTab(1, 'sleep'), () => [sleepableTab(1, 600), sleepableTab(2, 0, { active: true })]],
    ['the popup Close button', (h) => h.sandbox.memoryActOnTab(1, 'close'), () => [sleepableTab(1, 600), sleepableTab(2, 0, { active: true })]],
  ];
  const changes = [
    ['the reader switched to it', (state) => { state.tabs[0].active = true; state.tabs[1].active = false; }],
    ['the reader used it and switched away', (state) => { state.tabs[0].lastAccessed = Date.now(); }],
    ['it navigated', (state) => { state.tabs[0].url = 'https://ordinary.example/elsewhere'; }],
    ['it was pinned', (state) => { state.tabs[0].pinned = true; }],
    ['it started playing audio', (state) => { state.tabs[0].audible = true; }],
    ['it was closed', (state) => { state.tabs.splice(0, 1); }],
  ];
  for (const [pathLabel, act, tabs] of paths) {
    for (const [changeLabel, mutate] of changes) {
      let harness;
      harness = loadMemoryShield({ config, tabs: tabs(), liveReply: (tabId) => {
        if (tabId === 1) mutate(harness.state);
        return { formDirty: false, mediaActive: false };
      } });
      await act(harness);
      assert.deepStrictEqual(Array.from(harness.state.discarded), [], `${pathLabel} slept tab 1 after ${changeLabel} during its live check`);
      assert.deepStrictEqual(Array.from(harness.state.removed), [], `${pathLabel} closed tab 1 after ${changeLabel} during its live check`);
    }
    /* Unchanged, the same path still acts -- and it read the tab again to know that. */
    const clean = loadMemoryShield({ config, tabs: tabs() });
    await act(clean);
    const acted = clean.state.discarded.length + clean.state.removed.length;
    assert.strictEqual(acted, 1, `${pathLabel} no longer acts on an unchanged idle tab`);
    assert(clean.state.gets.includes(1), `${pathLabel} acted without reading the tab again`);
  }
  /* Free RAM Now says why it kept the tab, rather than counting it as refused by Chrome. */
  let harness;
  harness = loadMemoryShield({ config, tabs: [sleepableTab(1, 600), sleepableTab(2, 0, { active: true })], liveReply: () => {
    harness.state.tabs[0].active = true;
    return { formDirty: false, mediaActive: false };
  } });
  const freed = await harness.sandbox.freeRamNow();
  assert.strictEqual(freed.slept, 0);
  /* Two: tab 2 was the active tab all along, tab 1 became it during the check. */
  assert.strictEqual(freed.keptReasons['active tab'], 2, JSON.stringify(freed.keptReasons));
  assert(!freed.keptReasons['Chrome refused to sleep'], 'a tab kept for changing was reported as refused by Chrome');
}

async function testDuplicateCloseSafety() {
  const url = 'https://ordinary.example/editor';
  const tab = (id, age, extra) => sleepableTab(id, age, { url, ...extra });
  const routed = loadMemoryShield({ tabs: [
    tab(1, 60, { url: 'https://app.example/#/document/123' }),
    tab(2, 60, { url: 'https://app.example/#/document/999' }),
    tab(3, 60, { url: 'https://app.example/#/document/123' }),
  ] });
  const found = await routed.sandbox.findDuplicateTabs();
  assert.strictEqual(found.extraCount, 1);
  assert.strictEqual(found.groups[0].url, 'https://app.example/#/document/123');
  assert.deepStrictEqual(Array.from(found.groups[0].tabs, (entry) => entry.id), [1, 3]);

  const clean = loadMemoryShield({ tabs: [tab(1, 120), tab(2, 30), tab(3, 60)] });
  assert.strictEqual((await clean.sandbox.closeDuplicateTabs()).closed, 2);
  assert.deepStrictEqual(clean.state.removed.slice().sort((a, b) => a - b), [1, 3],
    'the most recently used clean copy should survive');

  for (const [label, first, config, reply] of [
    ['active', { active: true }, {}, () => ({ formDirty: false, mediaActive: false })],
    ['unsaved form', {}, { memoryNeverForms: false }, (id) => ({ formDirty: id === 1, mediaActive: false })],
    ['pinned', { pinned: true }, { memoryNeverPinned: false }, () => ({ formDirty: false, mediaActive: false })],
    ['audible', { audible: true }, {}, () => ({ formDirty: false, mediaActive: false })],
    ['camera or mic', {}, {}, (id) => ({ formDirty: false, mediaActive: id === 1 })],
    ['unverified', {}, {}, (id) => id === 1 ? UNREACHABLE : ({ formDirty: false, mediaActive: false })],
  ]) {
    const run = loadMemoryShield({ config, tabs: [tab(1, 120, first), tab(2, 30)], liveReply: reply });
    assert.strictEqual((await run.sandbox.closeDuplicateTabs()).closed, 1, label);
    assert.deepStrictEqual(run.state.removed, [2], label + ' copy should be kept');
  }

  for (const [label, config] of [
    ['allowlisted', { allowlist: ['ordinary.example'] }],
    ['never-sleep', { memoryNeverSleepHosts: ['ordinary.example'] }],
  ]) {
    const run = loadMemoryShield({ config, tabs: [tab(1, 120), tab(2, 30)] });
    assert.strictEqual((await run.sandbox.closeDuplicateTabs()).closed, 0, label);
    assert.deepStrictEqual(run.state.removed, [], label);
  }
  const unknown = loadMemoryShield({ tabs: [tab(1, 120), tab(2, 30)], liveReply: () => UNREACHABLE });
  assert.strictEqual((await unknown.sandbox.closeDuplicateTabs()).closed, 0);
  assert.deepStrictEqual(unknown.state.removed, []);

  for (const [label, change] of [
    ['becomes active', (state) => { state.tabs[0].active = true; }],
    ['gets new form input', () => ({ formDirty: true, mediaActive: false })],
    ['navigates', (state) => { state.tabs[0].url = 'https://ordinary.example/other'; }],
    ['is used again', (state) => { state.tabs[0].lastAccessed = Date.now(); }],
    ['loses its survivor', (state) => { state.tabs.splice(1, 1); }],
  ]) {
    let run;
    let checks = 0;
    run = loadMemoryShield({ tabs: [tab(1, 120), tab(2, 30)], liveReply: (id) => {
      if (id === 1 && ++checks === 2) {
        const response = change(run.state);
        if (response) return response;
      }
      return { formDirty: false, mediaActive: false };
    } });
    assert.strictEqual((await run.sandbox.closeDuplicateTabs()).closed, 0, label);
    assert.deepStrictEqual(run.state.removed, [], label);
    assert.strictEqual(run.state.history.filter((entry) => entry.type === 'memory_dupes_closed').length, 0, label);
  }
}

// ---------------------------------------------------------------------------
// The five-minute wake-up should exist only while the feature that needs it does.
// ---------------------------------------------------------------------------
async function testSweepAlarmFollowsTheSetting() {
  const on = loadMemoryShield({ config: { memoryShield: true } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert(on.state.alarms.has(on.memory.MEMORY_SWEEP_ALARM),
    'starting up with Memory Shield on did not install the sweep alarm');
  on.state.alarmsCreated.length = 0;
  assert.strictEqual(await on.memory.reconcileMemorySweepAlarm(), true);
  assert(on.state.alarms.has(on.memory.MEMORY_SWEEP_ALARM) && on.state.alarmsCreated.length === 0,
    'a reconcile over an installed sweep alarm created it again');

  const off = loadMemoryShield({ config: { memoryShield: false } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  // Loading is itself a reconcile, which is what clears an alarm left behind by a previous run.
  assert(off.state.alarmsCleared.includes(off.memory.MEMORY_SWEEP_ALARM),
    'starting up with Memory Shield off did not clear a leftover sweep alarm');
  off.state.alarmsCreated.length = 0;
  off.state.alarmsCleared.length = 0;
  assert.strictEqual(await off.memory.reconcileMemorySweepAlarm(), false);
  assert.deepStrictEqual(Array.from(off.state.alarmsCleared), [off.memory.MEMORY_SWEEP_ALARM],
    'turning Memory Shield off left the five-minute wake-up running');
  assert(!off.state.alarmsCreated.some((a) => a.name === off.memory.MEMORY_SWEEP_ALARM),
    'the sweep alarm was created even though Memory Shield is off');

  // An unreadable config must not quietly uninstall a feature the user turned on.
  const broken = loadMemoryShield({ config: { memoryShield: true } });
  broken.sandbox.localGet = async () => { throw new Error('storage unavailable'); };
  broken.state.alarmsCleared.length = 0;
  assert.strictEqual(await broken.memory.reconcileMemorySweepAlarm(), true);
  assert.deepStrictEqual(Array.from(broken.state.alarmsCleared), [],
    'a storage failure cleared the sweep alarm');

  // background.js must actually re-run this when the setting changes, or the reconcile only ever
  // happens at start-up and toggling the feature off does nothing until the next restart.
  const background = fs.readFileSync('extension/background.js', 'utf8');
  assert(/o\.memoryShield !== n\.memoryShield[\s\S]{0,160}reconcileMemorySweepAlarm\(\)/.test(background),
    'background.js does not reconcile the sweep alarm when the setting changes');
}

// ---------------------------------------------------------------------------
// A cold worker keeps the sweep deadline it finds.
//
// Chrome cancels and replaces a named alarm on create, with the first firing a full period
// away. Every worker start reconciles, and a busy session is what keeps starting workers, so an
// unconditional create moved the sweep five minutes forward each time and could postpone it for
// as long as the browsing lasted. The alarm Chrome holds is read first and kept.
// ---------------------------------------------------------------------------
async function testColdStartsKeepTheSweepDeadline() {
  const MINUTE_MS = 60000;
  const period = 5;
  const name = 'wardenone-memory-sweep';
  const t0 = Date.now();
  const deadline = t0 + 4 * MINUTE_MS;
  // Worker A scheduled the sweep four minutes from now and died. Worker B starts.
  const b = loadMemoryShield({ config: { memoryShield: true }, alarms: [{ name, periodInMinutes: period, scheduledTime: deadline }] });
  b.state.clock = t0;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(b.state.alarmsCreated.length, 0, 'a cold start replaced an existing sweep alarm');
  assert.strictEqual(b.state.alarms.get(name).scheduledTime, deadline, 'a cold start moved the sweep deadline');
  assert.strictEqual(b.state.alarms.get(name).periodInMinutes, period, 'the existing period was changed');

  // Ten more worker starts, one a minute: the deadline must not slide once.
  for (let i = 1; i <= 10; i++) {
    b.state.clock = t0 + i * MINUTE_MS;
    assert.strictEqual(await b.memory.reconcileMemorySweepAlarm(), true);
    assert.strictEqual(b.state.alarms.get(name).scheduledTime, deadline,
      'worker start ' + i + ' moved the sweep deadline to ' + (b.state.alarms.get(name).scheduledTime - t0) / MINUTE_MS + ' min');
  }
  assert.strictEqual(b.state.alarmsCreated.length, 0, 'repeated starts re-created the sweep alarm');

  // What the old shape did, replayed through the same store, so the store itself is known to
  // show the slide: a create at minute 10 lands the first firing at minute 15, not minute 4.
  b.sandbox.chrome.alarms.create(name, { periodInMinutes: period });
  assert.strictEqual(b.state.alarms.get(name).scheduledTime, t0 + 15 * MINUTE_MS, 'the store does not model replacement');

  // An alarm with a stale period is the one case a cold start does replace.
  const stale = loadMemoryShield({ config: { memoryShield: true }, alarms: [{ name, periodInMinutes: period + 1, scheduledTime: deadline }] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(stale.state.alarmsCreated.length, 1, 'a misconfigured sweep alarm was kept');
  assert.strictEqual(stale.state.alarms.get(name).periodInMinutes, period);

  // Absent is created; off is cleared at once even when one exists.
  const absent = loadMemoryShield({ config: { memoryShield: true } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(absent.state.alarmsCreated.length, 1, 'no sweep alarm was created for a fresh install');
  const off = loadMemoryShield({ config: { memoryShield: false }, alarms: [{ name, periodInMinutes: period, scheduledTime: deadline }] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert(!off.state.alarms.has(name), 'turning Memory Shield off left the sweep alarm scheduled');
  assert.strictEqual(off.state.alarmsCreated.length, 0);

  // A Chrome without alarms.get gets the create it always did rather than nothing.
  const old = loadMemoryShield({ config: { memoryShield: true } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  delete old.sandbox.chrome.alarms.get;
  old.state.alarmsCreated.length = 0;
  assert.strictEqual(await old.memory.reconcileMemorySweepAlarm(), true);
  assert.strictEqual(old.state.alarmsCreated.length, 1, 'without alarms.get the sweep alarm was not created');

  // The handler still re-reads the setting on every firing, which is what makes keeping an
  // existing alarm safe: a kept alarm never sweeps for a feature that has since been turned off.
  const background = fs.readFileSync('extension/background.js', 'utf8');
  assert(/alarm\.name === 'wardenone-memory-sweep'[\s\S]{0,400}if \(!cfg \|\| !cfg\.memoryShield\) return;/.test(background),
    'the sweep handler no longer re-checks the setting before sweeping');
}

// ---------------------------------------------------------------------------
// "Never sleep this site", from the right-click menu.
//
// The one host list in the extension that does NOT match subdomains, and the
// reason is the menu rather than the sweep: the entry has to be able to say what
// removing it does. With subdomain matching, a right-click on mail.example.test
// could read "Never sleep mail.example.test" while it was already being kept
// awake by an example.test entry, and taking that entry away would silently
// change every other tab on the domain too.
// ---------------------------------------------------------------------------
async function testAudioExemptionFollowsSwitch() {
  for (const [neverAudio, expected] of [[true, 0], [false, 1]]) {
    const run = loadMemoryShield({
      config: { memoryShield: true, memoryMode: 'balanced', memoryNeverAudio: neverAudio },
      tabs: [sleepableTab(1, 120, { audible: true })],
    });
    const config = await run.sandbox.getMemoryConfig();
    assert.strictEqual(run.memory.tabKeepReason(run.state.tabs[0], config), neverAudio ? 'playing audio' : null);
    const result = await run.sandbox.memorySweep('alarm');
    assert.strictEqual(result.slept, expected, 'the audio switch must govern the timed sweep');
    assert.deepStrictEqual(run.state.discarded, expected ? [1] : []);
  }
}

async function testSafetySwitchParity() {
  const cases = [
    ['pinned tabs', 'memoryNeverPinned', { pinned: true }, 'pinned', () => ({ formDirty: false, mediaActive: false })],
    ['audio tabs', 'memoryNeverAudio', { audible: true }, 'playing audio', () => ({ formDirty: false, mediaActive: false })],
    ['login/payment tabs', 'memoryNeverPayment', { url: 'https://ordinary.example/login' }, 'login/payment page', () => ({ formDirty: false, mediaActive: false })],
    ['unsaved-form tabs', 'memoryNeverForms', {}, null, () => ({ formDirty: true, mediaActive: false })],
  ];

  for (const [label, key, extra, reason, liveReply] of cases) {
    for (const on of [true, false]) {
      const run = loadMemoryShield({
        config: { memoryShield: true, memoryMode: 'balanced', [key]: on },
        tabs: [sleepableTab(1, 120, extra)],
        liveReply,
      });
      const config = await run.sandbox.getMemoryConfig();
      const tab = run.state.tabs[0];
      if (reason) {
        assert.strictEqual(run.memory.tabKeepReason(tab, config), on ? reason : null,
          label + ' keep reason did not follow its switch (' + (on ? 'on' : 'off') + ')');
      }
      const result = await run.sandbox.memorySweep('alarm');
      assert.strictEqual(result.slept, on ? 0 : 1,
        label + ' sweep did not follow its switch (' + (on ? 'on' : 'off') + ')');
      assert.deepStrictEqual(run.state.discarded, on ? [] : [1],
        label + ' discard result did not follow its switch (' + (on ? 'on' : 'off') + ')');
    }
  }
}

async function testNeverSleepIsExactAndHonored() {
  const { memory } = loadMemoryShield();
  const base = Object.assign({}, memory.MEMORY_DEFAULTS, {
    _allowlist: [], _minutes: 30, _mode: 'balanced', _neverSleep: ['ordinary.example'],
  });

  assert.strictEqual(memory.tabKeepReason({ id: 1, url: 'https://ordinary.example/page' }, base),
    'you set never sleep', 'a marked site was not kept');
  assert.strictEqual(
    memory.tabKeepReason({ id: 2, url: 'https://ordinary.example/page' },
      Object.assign({}, base, { _neverSleep: [] })), null,
    'the same tab must be sleepable with nothing on the list -- otherwise this proves nothing');
  assert.strictEqual(memory.tabKeepReason({ id: 3, url: 'https://app.ordinary.example/page' }, base), null,
    'a mark on one host spread to its subdomains, so removing it could not say what it undoes');
  assert.strictEqual(memory.memoryNeverSleepHas([], 'ordinary.example'), false);

  // Toggling round-trips through storage, both ways.
  const store = loadMemoryShield({ config: { memoryShield: true } });
  const on = await store.sandbox.memoryToggleNeverSleep('https://ordinary.example/some/page');
  assert.strictEqual(on.ok, true);
  assert.strictEqual(on.on, true);
  assert.strictEqual(on.host, 'ordinary.example', 'the mark is stored as a host, not a URL');
  assert.deepStrictEqual(Array.from(await store.sandbox.memoryNeverSleepList()), ['ordinary.example']);
  const off = await store.sandbox.memoryToggleNeverSleep('ordinary.example');
  assert.strictEqual(off.on, false, 'the same entry did not take the mark back off');
  assert.deepStrictEqual(Array.from(await store.sandbox.memoryNeverSleepList()), []);
  assert.strictEqual((await store.sandbox.memorySetNeverSleep('https://www.youtube.com/watch?v=abc', true)).host,
    'youtube.com', 'the manager reports the host it actually saved');
  assert.strictEqual((await store.sandbox.memorySetNeverSleep('youtube.com', true)).on, true);
  assert.deepStrictEqual(Array.from(await store.sandbox.memoryNeverSleepList()), ['youtube.com'],
    'adding an already saved site must not toggle it off');
  assert.strictEqual((await store.sandbox.memorySetNeverSleep('youtube.com', false)).on, false);
  assert.deepStrictEqual(Array.from(await store.sandbox.memoryNeverSleepList()), []);
  assert.strictEqual((await store.sandbox.memorySetNeverSleep('youtube.com', 'true')).ok, false,
    'the worker rejects a non-boolean change');

  // And the sweep -- the thing the mark exists to stop -- actually honors it.
  const marked = loadMemoryShield({
    config: { memoryShield: true, memoryMode: 'balanced', memoryNeverSleepHosts: ['ordinary.example'] },
    tabs: [sleepableTab(1, 120)],
  });
  const swept = await marked.sandbox.memorySweep('alarm');
  assert.strictEqual(swept.slept, 0, 'a two-hour-idle tab on a marked site was slept anyway');
  assert.deepStrictEqual(Array.from(marked.state.discarded), []);
}

// Explicit sleep/close bypasses sweep exemptions but preserves unsaved-input and active-media guards.
// Use discard’s result rather than assuming the selected tab ID survives.
function pageTab(id, extra) {
  return Object.assign({
    id, windowId: 1, index: id - 1, url: 'https://ordinary.example/page' + id, active: false,
  }, extra || {});
}

async function testTabActionsByHand() {
  // The active tab is slept, and focus moves to the neighbor first. Discard works on
  // an on-screen tab -- it just leaves the reader staring at a blank one that comes back
  // only when they click it, which is indistinguishable from having broken it.
  //
  // Reported as a success even though the discarded tab came back under a different id.
  // That is the whole point of the harness's discard stub: confirming the sleep by
  // re-reading the id we asked about would fail here, on a sleep that worked.
  const two = loadMemoryShield({
    config: { memoryShield: true },
    tabs: [pageTab(1, { active: true }), pageTab(2)],
  });
  const slept = await two.sandbox.memorySleepTabByHand({ id: 1 });
  assert.strictEqual(slept.ok, true, slept.error || '');
  assert.deepStrictEqual(Array.from(two.state.activated), [2],
    'focus was not moved off the tab before discarding it');
  assert.deepStrictEqual(Array.from(two.state.discarded), [1]);
  assert.strictEqual(await two.sandbox.tabsGet(1), null,
    'the harness should model the id changing, or this proves nothing');

  // With nowhere to move focus to it is still done: the browser is perfectly willing,
  // and refusing would make the entry look broken on a single-tab window.
  const alone = loadMemoryShield({ config: { memoryShield: true }, tabs: [pageTab(1, { active: true })] });
  const lonely = await alone.sandbox.memorySleepTabByHand({ id: 1 });
  assert.strictEqual(lonely.ok, true, lonely.error || '');
  assert.deepStrictEqual(Array.from(alone.state.activated), [],
    'there was no other tab to activate, so nothing should have been activated');
  assert.deepStrictEqual(Array.from(alone.state.discarded), [1]);

  // A definite "there is unsaved text here" stops both actions and names the reason.
  const dirty = {
    config: { memoryShield: true },
    tabs: [pageTab(1, { active: true }), pageTab(2)],
    liveReply: () => ({ formDirty: true, mediaActive: false }),
  };
  const dirtySleep = await loadMemoryShield(dirty).sandbox.memorySleepTabByHand({ id: 1 });
  assert.strictEqual(dirtySleep.ok, false);
  assert(/unsaved text/.test(dirtySleep.error), dirtySleep.error);
  const closing = loadMemoryShield(dirty);
  const dirtyClose = await closing.sandbox.memoryCloseTabByHand({ id: 1 });
  assert.strictEqual(dirtyClose.ok, false);
  assert(/Ctrl\+W still closes it/.test(dirtyClose.error),
    'refusing to close has to leave the reader a way to close it: ' + dirtyClose.error);
  assert.deepStrictEqual(Array.from(closing.state.removed), []);

  // The form guard follows the reader's own switch; the camera one never does. There is
  // no setting that means "close my video call for me".
  const relaxed = { memoryShield: true, memoryNeverForms: false };
  const typedOn = loadMemoryShield({
    config: relaxed,
    tabs: [pageTab(1, { active: true }), pageTab(2)],
    liveReply: () => ({ formDirty: true, mediaActive: false }),
  });
  assert.strictEqual((await typedOn.sandbox.memoryCloseTabByHand({ id: 1 })).ok, true,
    'the unsaved-form guard ignored the setting that governs it');
  const onCamera = loadMemoryShield({
    config: relaxed,
    tabs: [pageTab(1, { active: true }), pageTab(2)],
    liveReply: () => ({ formDirty: false, mediaActive: true }),
  });
  const filmed = await onCamera.sandbox.memoryCloseTabByHand({ id: 1 });
  assert.strictEqual(filmed.ok, false);
  assert(/camera or microphone/.test(filmed.error), filmed.error);

  // No answer is not the same as a bad answer -- the opposite of the sweep's rule, and
  // deliberately so. The bridge is unreachable on a paused site and on every page that
  // predates the install; refusing there would break the entry far more often than it
  // would save anything.
  const mute = loadMemoryShield({
    config: { memoryShield: true },
    tabs: [pageTab(1, { active: true }), pageTab(2)],
    liveReply: () => ({ __lastError: 'Receiving end does not exist.' }),
  });
  assert.strictEqual((await mute.sandbox.memorySleepTabByHand({ id: 1 })).ok, true,
    'an unreachable bridge blocked a sleep the reader asked for by name');

  for (const flag of ['formDirty', 'mediaActive']) {
    for (const action of ['memorySleepTabByHand', 'memoryCloseTabByHand']) {
      const partial = loadMemoryShield({
        config: { memoryShield: true }, tabs: [pageTab(1, { active: true }), pageTab(2)],
        frames: [{ frameId: 0, documentId: 'main' }, { frameId: 4, documentId: 'unreachable' }],
        liveReply: (_id, target) => target.frameId === 4 ? { __lastError: 'No receiver' }
          : { formDirty: flag === 'formDirty', mediaActive: flag === 'mediaActive' },
      });
      assert.equal((await partial.sandbox[action]({ id: 1 })).ok, false,
        action + ' must preserve confirmed ' + flag + ' when another frame is unreachable');
      assert.equal(partial.state.removed.length + partial.state.discarded.length, 0);
    }
  }

  // A tab already asleep says so rather than reporting a second success.
  const asleep = loadMemoryShield({
    config: { memoryShield: true },
    tabs: [pageTab(1, { discarded: true }), pageTab(2, { active: true })],
  });
  const again = await asleep.sandbox.memorySleepTabByHand({ id: 1 });
  assert.strictEqual(again.ok, false);
  assert(/already asleep/.test(again.error), again.error);

  // Chrome refusing the discard is reported, not swallowed.
  const stubborn = loadMemoryShield({
    config: { memoryShield: true },
    tabs: [pageTab(1, { active: true, __undiscardable: true }), pageTab(2)],
  });
  const refused = await stubborn.sandbox.memorySleepTabByHand({ id: 1 });
  assert.strictEqual(refused.ok, false);
  assert(/refused to sleep/.test(refused.error), refused.error);

  // And the ordinary close, with nothing in the way.
  const plain = loadMemoryShield({
    config: { memoryShield: true },
    tabs: [pageTab(1, { active: true }), pageTab(2)],
  });
  assert.strictEqual((await plain.sandbox.memoryCloseTabByHand({ id: 1 })).ok, true);
  assert.deepStrictEqual(Array.from(plain.state.removed), [1]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
