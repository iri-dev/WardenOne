/* Full scroll is the default popup layout; Compact is a saved choice shared by setup, the popup and Settings. */
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const tiles = read('popup-tiles.js');
const popup = read('popup.html');
const setup = read('onboarding.js');
const setupPage = read('onboarding.html');
const settings = read('settings.js');
const KEY = 'wardenone_popup_layout';

for (const [name, source] of [['popup', tiles], ['setup', setup]]) {
  assert.equal(/const POPUP_LAYOUT_KEY = '([^']+)'/.exec(source)?.[1], KEY, `${name} uses the shared key`);
}
assert(settings.includes(`localWrite({ ${KEY}: value === 'Compact' ? 'compact' : 'scroll' })`), 'Settings saves the same values');
assert(read('background.js').includes(`'${KEY}'`), 'the storage registry knows the key');

for (const [name, page] of [['popup', popup], ['setup', setupPage]]) {
  assert(/data-popup-layout="scroll" aria-pressed="true"/.test(page), `${name} starts on Full scroll`);
  assert(/data-popup-layout="compact" aria-pressed="false"/.test(page), `${name} offers Compact`);
}
const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
assert(/>Full scroll<\/button>/.test(popup) && setupPage.includes('<strong>Full scroll</strong>') && settings.includes("['Full scroll', 'Compact']"), 'every place uses the same name');
assert(between(popup, '<h2>Interface</h2>', '<h2>Settings backup').includes('data-popup-layout="compact"'), 'the swap is under Interface');

/* One tile size: a wide tile read as a mistake, so long titles are shortened instead. */
const tileCss = read('popup-tiles.css');
assert(/grid-auto-rows: 1fr/.test(tileCss), 'every row is as tall as the tallest');
assert(!/grid-column/.test(tileCss) && !/is-wide/.test(tiles + tileCss), 'no tile spans both columns');
assert(/\.tile-rest \{ display: none; \}/.test(tileCss) && /search\(\/:\|\\s\\\(\/\)/.test(tiles), 'the tail of a long title is hidden in Compact only');
for (const [, title] of popup.matchAll(/<h2(?: data-[^>]*| id="eyeshield[^>]*)?>([^<]+)<\/h2>/g)) {
  const shown = title.replace(/&amp;/g, '&').split(/:|\s\(/)[0];
  assert(shown.length <= 24, `tile title fits: ${shown}`);
}
const order = ['Script Shield', 'Tools for this site', 'AdShield', 'Redirects & popups', 'IP protection', 'Download Shield', 'SessionShield: login &amp; session protection', 'Accounts and passwords', 'Privacy', 'Blocklist (auto updating)', 'Privacy cleaner', 'Interface', 'Security Center', 'What WardenOne watches', 'Settings backup', 'Browser health'].map((title) => popup.indexOf(`<h2>${title}</h2>`));
assert(order.every((at, i) => at > 0 && (!i || at > order[i - 1])), 'housekeeping sections stay in the order iri chose');
assert(/<\/details>\s*<h2>Privacy cleaner<\/h2>/.test(popup) && popup.indexOf('<h2>Privacy cleaner') < popup.indexOf('id="eyeshield-title"'), 'Privacy cleaner sits right below My filters');

/* Blocking scripts everywhere breaks most sites, so both switches ask first and Cancel changes nothing. */
{
  const popupCode = read('popup.js').replace(/\r\n/g, '\n');
  const start = popupCode.indexOf("$('js-global')?.addEventListener('change'");
  const handler = popupCode.slice(start, popupCode.indexOf('\n});', start) + 4);
  for (const [checked, answer, mode, asked] of [[true, false, null, 1], [true, true, 'lockdown', 1], [false, false, 'normal', 0]]) {
    let set = null, prompts = 0, run; const target = { checked };
    const nodes = { enabled: { checked: true }, 'js-smart': { checked: false }, 'js-global': { addEventListener: (_, fn) => { run = fn; } } };
    new Function('$', 'confirm', 'setScriptShieldMode', handler)((id) => nodes[id], (text) => { prompts++; assert(/every site/.test(text) && /one site only/.test(text)); return answer; }, (value) => { set = value; });
    run({ target });
    assert.deepEqual([set, prompts, target.checked], [mode, asked, checked && answer]);
  }
  assert(/if \(key === 'js-global' && on && !confirm\(/.test(settings), 'Settings asks too');
  assert(/<strong class="desc-warning">Most sites will stop working properly<\/strong>/.test(popup), 'the warning is visible before the press');
}

/* Skipping setup must leave the choice unsaved, so the popup falls back to Full scroll. */
assert(!between(setup, 'async function finishSetup()', '\n  }').includes('POPUP_LAYOUT_KEY'));
const paint = between(setup, 'function paintPopupLayout(value) {', '\n  }') + '\n  }';
const buttons = ['scroll', 'compact'].map((popupLayout) => ({ dataset: { popupLayout }, setAttribute(_, value) { this.pressed = value; } }));
const context = vm.createContext({ popupLayoutButtons: buttons, String });
vm.runInContext(paint, context);
for (const [saved, expected] of [[undefined, ['true', 'false']], ['compact', ['false', 'true']], ['other', ['true', 'false']]]) {
  context.saved = saved;
  vm.runInContext('paintPopupLayout(saved)', context);
  assert.deepEqual(buttons.map((button) => button.pressed), expected, `saved ${saved}`);
}
assert(/const compact = value === 'compact';/.test(tiles) && !/useLayout\('compact'\)/.test(tiles), 'only a saved choice turns Compact on');

/* Side effects stay readable without pressing More. */
const caution = vm.runInNewContext(/const CAUTION = (\/.+\/i);/.exec(tiles)[1]);
for (const warning of ['Some sites may need an exception.', 'so with this on a sign in can be refused or an order declined',
  'Turn this off if it breaks a local tool', 'This one can break a site outright', 'it uses noticeably more RAM and CPU',
  'will lose that until you visit again', 'No warning means nothing is known about a site, not that it is safe.']) {
  assert(popup.includes(warning), `popup still says: ${warning}`);
  assert(caution.test(warning), `kept in view: ${warning}`);
}
assert(!caution.test('Your Images, Videos and News tabs still work normally.'));

console.log('[ok] popup layout choice');
