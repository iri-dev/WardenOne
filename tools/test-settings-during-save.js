'use strict';
/* Chrome runs storage reads after a rule save. Pages opened meanwhile must still get their settings,
   because no warning shows without them. */
const assert = require('assert');
const { loadBackground } = require('./test-message-rate-limits.js');
const KEY = 'wardenone_hidden_elements';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const soon = (promise) => Promise.race([promise, wait(1000).then(() => { throw new Error('waited for the disk'); })]);

(async () => {
  const { ctx } = loadBackground();
  await wait(100);
  const { chrome } = ctx;
  const disk = { [KEY]: { 'a-site.com': ['.one'] }, wardenone_config: { enabled: true } };
  let blocked = null;
  let hiddenReads = 0;
  chrome.storage.local.get = (keys, cb) => {
    if (keys === KEY) hiddenReads++;
    const read = (async () => {
      if (blocked) await blocked;
      const out = {};
      for (const key of Array.isArray(keys) ? keys : [keys]) if (typeof key === 'string' && key in disk) out[key] = JSON.parse(JSON.stringify(disk[key]));
      return out;
    })();
    if (typeof cb === 'function') { read.then(cb); return undefined; }
    return read;
  };
  chrome.storage.local.set = (values, cb) => { Object.assign(disk, JSON.parse(JSON.stringify(values))); if (cb) cb(); return Promise.resolve(); };
  ctx.heldHiddenElements.read = null;
  ctx.invalidateContentConfigMemo();
  const hidden = async () => [...(await soon(ctx.buildContentConfigSnapshot('a-site.com', null, 'a-site.com'))).hidden];

  /* No page has asked yet, so the commit itself must load both before it saves. */
  let release;
  let started;
  const saving = new Promise((resolve) => { started = resolve; });
  chrome.declarativeNetRequest.updateDynamicRules = () => {
    blocked = new Promise((resolve) => { release = () => { blocked = null; resolve(); }; });
    started();
    return blocked;
  };
  const commit = ctx.commitRemoteListRules([], [], false);
  await soon(saving);
  assert.deepEqual(await hidden(), ['.one'], 'a page opened during the save gets its answer');
  release();
  await commit;

  const before = hiddenReads;
  await hidden();
  await hidden();
  assert.equal(hiddenReads, before, 'page loads share one read');

  /* Changing the answer must not change the held copy. */
  const all = await ctx.readHiddenElements(true);
  all['a-site.com'].push('.stray');
  assert.deepEqual(await hidden(), ['.one']);

  await ctx.addHiddenElement('a-site.com', '.two');
  assert.deepEqual(await hidden(), ['.one', '.two'], 'a new hidden element is served at once');

  /* Written elsewhere and not announced yet: an edit still starts from the disk. */
  disk[KEY] = { 'a-site.com': ['.one', '.two', '.elsewhere'] };
  await ctx.addHiddenElement('a-site.com', '.three');
  assert.deepEqual(disk[KEY]['a-site.com'], ['.one', '.two', '.elsewhere', '.three'], 'an edit never starts from the held copy');

  /* A failed read is tried again. */
  const get = chrome.storage.local.get;
  ctx.heldHiddenElements.read = null;
  chrome.storage.local.get = () => Promise.reject(new Error('no disk'));
  assert.deepEqual(Object.keys(await ctx.readHiddenElements(true)), []);
  chrome.storage.local.get = get;
  assert.deepEqual(await hidden(), ['.one', '.two', '.elsewhere', '.three']);

  const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'extension', 'background.js'), 'utf8');
  assert(source.includes("if (area === 'local' && changes.wardenone_hidden_elements) heldHiddenElements.read = null;"),
    'a change made by another page drops the held copy');

  console.log('[ok] pages get their settings while a rule save is running');
  process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
