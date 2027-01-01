/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('extension/background.js', 'utf8');
const popup = fs.readFileSync('extension/popup.html', 'utf8');
const start = source.indexOf('function paintToolbarIcon(on) {');
const end = source.indexOf('\n// Re-apply when the user changes settings', start);
assert(start > 0 && end > start, 'the toolbar icon code moved');
const listener = source.match(/const isOn = [\s\S]*?paintToolbarIcon\(isOn\([^\n]*\n\s*\}/);
assert(listener, 'the settings listener no longer repaints the icon');

async function boot(config) {
  const painted = [];
  const box = { painted, chrome: { action: { setIcon: ({ path }) => { painted.push(path[16]); } } },
    localGet: async () => config };
  vm.createContext(box);
  vm.runInContext(source.slice(start, end), box);
  await new Promise((resolve) => setTimeout(resolve, 0));
  box.change = (oldValue, newValue) => {
    box.changes = { wardenone_config: { oldValue, newValue } };
    vm.runInContext('{' + listener[0] + '}', box);
  };
  return box;
}

(async () => {
  assert.deepEqual((await boot({ wardenone_config: { enabled: false } })).painted, ['icons/icon-off16.png']);
  assert.deepEqual((await boot({ wardenone_config: { enabled: true } })).painted, [], 'on already matches the manifest');
  assert.deepEqual((await boot({})).painted, [], 'a fresh install is on');
  assert.deepEqual((await boot({ unreadable: true })).painted, [], 'a failed read is not off');

  const box = await boot({});
  box.change({ enabled: true }, { enabled: false });
  box.change({ enabled: false }, { enabled: false, showBadge: false });
  box.change({ enabled: false }, { enabled: true });
  box.change({ enabled: true }, { enabled: true, showBadge: true });
  box.change({ enabled: false }, undefined);
  assert.deepEqual(box.painted, ['icons/icon-off16.png', 'icons/icon16.png', 'icons/icon16.png'],
    'only a changed master switch, or a reset, repaints');

  const packed = JSON.parse(fs.readFileSync('tools/package-allowlist.json', 'utf8'));
  for (const file of ['icons/icon-off16.png', 'icons/icon-off48.png']) {
    assert(fs.existsSync(require('./lib/layout.js').fromHere(file)) && packed.includes(file), file + ' must ship');
  }
  assert(/\.shield\.is-off \.logo-on/.test(popup) && /class="logo-off"/.test(popup), 'the popup mark follows the switch');
  const popupJs = fs.readFileSync('extension/popup.js', 'utf8');
  const master = popupJs.slice(popupJs.indexOf('function updateMasterState()'), popupJs.indexOf('function reflectMasterDisable()'));
  assert(/popupConfigLoaded && toolbarIconOn !== on/.test(master) && /chrome\.action\.setIcon/.test(master),
    'the popup must swap the icon itself instead of waiting for a busy worker');
  console.log('toolbar icon: all checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
