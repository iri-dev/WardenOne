/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Fake file pages that change domain and brand on every visit are known by the campaign tag in their address. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (name) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), name), 'utf8');
const WORKER = read('background.js'), GUARD = read('anti-redirect.js');
const cut = (text, start, end) => { const at = text.indexOf(start); assert(at > 0, start); return text.slice(at, text.indexOf(end, at) + end.length); };
const load = (code) => vm.runInNewContext(code + '\nfakeFileLander;', { URL, location: { href: 'https://games.example/post' } });
const copies = { worker: load(cut(WORKER, 'function fakeFileLander(', '\n}\n')), page: load(cut(GUARD, '  function fakeFileLander(', '\n  }\n')) };

const data = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const tagged = 'AB1CDEF2:C3:' + data({ file: 'Some Game - Site', tag: 'AB1CDEF2:C3' }) + '.af985f1a';
const fake = [
  'https://new-file-ab1cd.x1y2z3.example/?9490e9d=e7931ae5&tag=ab1cdEF2:C3&file=Some%20Game_files.zip',
  'https://verify-ab1c.x1y2z3.example/?904743b=4e2b58ed&data=R3siaWQiOiJhYjFjZCJ9',
  'https://file-link-ab1cd.q9w8e7.example/' + encodeURIComponent(tagged) + '/k7ln0i', 'https://file-link-ab1cd.q9w8e7.example/' + tagged,
  'https://a1b2c3.example/?qfFxJHi10unX3kWN5e7gtyC4rZQU2MhB=311&8bA0uf1NnyepJkdGKqxDg5rL63HUIQsB=Some%20Game',
];
const known = ['https://media1a2b.s9m1u1.site/', 'https://s5486y.store/a?b=c', 'https://whuw8g.site./'];
const real = [
  'https://shop.example/?session0123456789abcdefghij=5&page=2', 'https://shop.example/?utm_source=a1b2c3d4e5f6a1b2c3d4e5f6a1b2&id=4', 'https://shop.example/?904743b=4e2b58ed', 'https://shop.example/?904743b=4e2b58ed&page=2', 'https://shop.example/find?904743b=4e2b58ed&data=1', 'https://nots9m1u1.site/',
  'https://s9m1u1.site.shop.example/', 'https://shop.example/?next=https://media.s9m1u1.site/',
  'https://files.example/?file=Some%20Game.zip', 'https://shop.example/?tag=ab1cdEF2:C3', 'https://docs.example/?tag=release:C3&file=notes.txt',
  'https://www.amazon.com/dp/B000000000?tag=sitename-20', 'https://github.com/owner/repo/releases/download/v1.0/app.zip', 'https://gofile.io/d/AbCdEf',
  'https://en.wikipedia.org/wiki/File:C3_carbon.svg', 'https://cdn.example/AB1CDEF2:C3:notes', 'https://drive.google.com/file/d/1a2b3c4d5e6f/view',
  'https://files.example/%zz?file=a', 'mailto:someone@example.com', 'not an address', '',
];
const recipes = JSON.parse(read('rules/rules-download-landings.json')).map((r) => r.condition).filter((c) => c.regexFilter && c.resourceTypes.includes('main_frame'));
assert(recipes.length === 1 && recipes.every((c) => c.isUrlFilterCaseSensitive === false));
const native = { test: (url) => recipes.some((c) => new RegExp(c.regexFilter, 'i').test(url)) };
/* The second recipe is too large for a browser rule, so the page and the worker know that one. */
for (const url of fake.slice(0, 4)) assert(native.test(url), 'stopped before it opens: ' + url);
for (const url of real) assert(!native.test(url), 'not stopped: ' + url);
for (const [name, test] of Object.entries(copies)) {
  for (const url of [...fake, ...known]) assert.strictEqual(test(url), true, name + ' knows ' + url);
  for (const url of real) assert.strictEqual(test(url), false, name + ' leaves ' + url);
}
assert(/if \(!targetHost\) return false;\s*if \(fakeFileLander\(rawTarget\)\) return true;/.test(GUARD), 'the page refuses the popup');
assert(/const fakeFile = fakeFileLander\(details\.url\);[\s\S]{0,700}if \(!fakeFile && !topAuction\) \{/.test(WORKER), 'and the worker closes one that opened anyway');

/* Ad machines met on real pages: the rule stops their files, the page and the worker know their tabs. */
const machines = JSON.parse(read('rules/rules-download-landings.json')).find((r) => r.id === 4).condition.requestDomains;
assert(machines.length >= 7 && machines.every((h) => /^[a-z0-9.-]+$/.test(h)));
for (const [name, text] of [['worker', WORKER], ['page', GUARD]]) {
  const list = new RegExp(/\/(\(\^\|\\\.\)\(\?:analyytics[^\n]*?\)\$)\/i/.exec(text)[1], 'i');
  for (const host of machines) assert(list.test(host) && list.test('cdn.' + host) && !list.test('not' + host) && !list.test(host + '.example'), name + ' ' + host);
}
assert(![...machines].some((h) => /(^|\.)analytics\.com$/.test(h)), 'the real analytics.com is not one of them');

/* A popup loader that moves to a new domain on every page is known by its shape: two letters, random letters, a customer number. */
const loader = JSON.parse(read('rules/rules-download-landings.json')).find((r) => r.id === 5);
assert(loader.action.type === 'block' && loader.condition.domainType === 'thirdParty' && loader.condition.isUrlFilterCaseSensitive === true);
assert.deepStrictEqual(loader.condition.resourceTypes, ['script'], 'only scripts, never a page or a picture');
const shape = new RegExp(loader.condition.regexFilter);
for (const url of ['https://ab.madeupname.example/rAb7RcClKPuz/127775', 'https://zz.othername.example/sWAYvMYTqrq2tH/132493', 'http://qx.thirdname.example/aB3dE6gH9jK2mN/12345']) assert(shape.test(url), 'stopped: ' + url);
for (const url of ['https://js.example.com/v3/', 'https://js.example.com/1234567.js', 'https://cdn.example.com/rAb7RcClKPuz/127775', 'https://js.example.com/rAb7RcClKPuz/127775.js', 'https://js.example.com/rAb7RcClKPuz/127775/main.js',
  'https://js.example.com/rAb7RcClKPuz/127775?v=2', 'https://js.example.com/account/127775', 'https://js.example.com/npm/rAb7RcClKPuz/127775', 'https://js.example.com/rAb7RcClKPuz/latest', 'https://js.example-cdn.com/rAb7RcClKPuz/127775', 'https://example.com/rAb7RcClKPuz/127775']) assert(!shape.test(url), 'not stopped: ' + url);

/* A page the tab was thrown at does not keep a service worker, unless the reader uses that site. */
(async () => {
  const code = cut(WORKER, 'function clearThrownAtWorker(', '\n}\n');
  assert(/clearThrownAtWorker\(details\.url\);/.test(cut(WORKER, 'async function maybeBlockForcedTopRedirect(', 'function forgetNavSignals(')), 'runs after a forced redirect');
  for (const [label, open, notify, expected] of [['a page nobody chose', [], 'ask', 1], ['a page asked to stay quiet', [], 'block', 1], ['a site that may notify', [], 'allow', 0], ['a site still open', [{}], 'ask', 0]]) {
    const removed = []; let run;
    vm.runInNewContext(code + 'clearThrownAtWorker("https://thrown.example/x/?a=1");', { URL, setTimeout: (fn) => { run = fn; }, chrome: { tabs: { query: async () => open },
      contentSettings: { notifications: { get: async () => ({ setting: notify }) } }, browsingData: { remove: async (where, what) => removed.push([where, what]) } } });
    await run();
    assert.strictEqual(removed.length, expected, label);
    if (expected) assert.strictEqual(JSON.stringify(removed[0]), '[{"origins":["https://thrown.example"]},{"serviceWorkers":true,"cacheStorage":true}]', 'only that site, only what it left running');
  }
  console.log(`fake file pages: ${fake.length + known.length} fake addresses, ${real.length} ordinary ones left alone, 4 leftover cases`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
