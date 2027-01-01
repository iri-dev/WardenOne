'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const { loadBackground } = require('./test-message-rate-limits.js');
const exceptions = require('../extension/feed-exceptions.js');

const SCAM = 'https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json';
const FMHY = 'https://raw.githubusercontent.com/fmhy/FMHYFilterlist/main/filterlist-basic-domains.txt';
const OTHER = 'https://other.feed-fixture.net/domains.txt';

(async () => {
  const { ctx } = loadBackground();
  await new Promise((resolve) => setTimeout(resolve, 100));
  const allowed = (host, url) => ctx.remoteListBlockAllowed(host, '', 'security', url);

  for (const host of ['www.bing.com', 'metamask.com', 'link.trustwallet.com', 'tr.ee', 'www.polarpro.com']) {
    assert.equal(allowed(host, SCAM), false, host + ' is a real site');
    assert.equal(allowed(host, OTHER), true, host + ' can still be blocked by another list');
  }
  for (const host of ['utorrent.com', 'www.totalav.com']) {
    assert.equal(allowed(host, FMHY), false, host);
    assert.equal(allowed(host, SCAM), true, host + ' is excepted for FMHY only');
  }
  for (const host of ['metamaskextension.weebly.com', 'claim.tr.ee', 'metamask.com.claim-now.net', 'notbing.com', 'blockdag.works']) {
    assert.equal(allowed(host, SCAM), true, host + ' stays blocked');
  }
  assert.equal(allowed('steamunlocked.net', FMHY), true);
  assert.equal(allowed('fitgirl-repack.com', FMHY), true);
  assert.equal(exceptions.has(SCAM, ''), false);
  assert.equal(exceptions.has(SCAM, undefined), false);

  const background = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'background.js'), 'utf8');
  for (const url of [SCAM, FMHY]) assert(background.includes("'" + url + "'"), 'the exceptions follow the feed address: ' + url);

  /* A long JSON array gives the same names as before and never holds the worker in one piece. */
  const names = Array.from({ length: 9000 }, (_, i) => 'scam-' + i + '.example.net').concat('Bad Entry', 'scam-1.example.net');
  ctx.__json = JSON.stringify(names, null, 2);
  const whole = [...vm.runInContext('parseList(__json, {}, {})', ctx)];
  let pauses = 0;
  const pause = ctx.listParsePause;
  ctx.listParsePause = () => { pauses++; return pause(); };
  const sliced = [...await vm.runInContext('parseListInSlices(__json, {}, {})', ctx)];
  assert.deepEqual(sliced, whole);
  assert.equal(sliced.length, 9000);
  assert(pauses >= 2, 'the array is read in slices');
  ctx.__json = '["a.example.net", 5';
  assert.doesNotThrow(() => vm.runInContext('parseListInSlices(__json, {}, {})', ctx));

  console.log('[ok] feed exceptions leave real sites out and keep scam pages blocked');
  process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
