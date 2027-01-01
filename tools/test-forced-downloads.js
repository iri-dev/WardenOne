/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE. */
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const vm = require('vm');
const { loadDownloadGuard } = require('./test-download-guard.js');

function page() {
  const events = new Map();
  const offers = [];
  let query;
  const box = {
    Date, URL, WeakSet, decodeURIComponent,
    AbortController,
    window: {}, location: new URL('https://shop.example/download/game'),
    bridgeConfigReady: true, bridgeConfig: { enabled: true, forcedDownloadProtection: true },
    bridgeHostAllowedByUser: () => false,
    bridgeOwnHost: () => 'shop.example', bridgeTopHost: () => 'shop.example',
    bridgeSiteOverridesFor: (cfg, host) => cfg.siteOverrides && cfg.siteOverrides[host] || {},
    getComputedStyle: control => ({ display: control.hidden ? 'none' : 'block', visibility: 'visible', opacity: '1' }),
    WO_MODAL: { panel: () => '', button: () => '' },
    document: {
      querySelector: () => ({ textContent: box.heading || 'Download' }),
      createElement: tag => ({ tag, children: [], setAttribute() {}, append(...children) { this.children.push(...children); },
        appendChild(child) { this.children.push(child); }, click() { box.allowedHref = this.href; box.allowedName = this.download; }, remove() {} }),
      body: { appendChild() {} },
    },
    chrome: { runtime: { id: 'wardenone', sendMessage: message => { box.sent.push(message); } } },
    sent: [],
    woOn: (target, type, fn) => {
      if (target === box.window) events.set(type, fn);
      else target[type] = fn;
    },
    woOnMessage: fn => { query = fn; },
    woOwnedOverlay: () => {
      const root = { appendChild: child => offers.push(child) };
      return { root: () => root, mount() {}, dialog() {}, destroy() {} };
    },
  };
  vm.createContext(box);
  const source = fs.readFileSync('extension/bridge.js', 'utf8');
  vm.runInContext(source.slice(source.indexOf('  /* Download intent stays'), source.indexOf('  const FRAME_CONFIG_FIELDS')), box);
  const control = (label, href, extra = {}) => Object.assign({
    innerText: label, href, isConnected: true, hidden: false,
    closest() { return this; }, getBoundingClientRect: () => ({ width: 100, height: 40 }),
    getAttribute(name) { return name === 'download' ? this.claimed || '' : ''; },
    hasAttribute(name) { return name === 'download' && this.claimed !== undefined; },
  }, extra);
  const click = (element, trusted = true, type = 'click') => {
    const event = { target: element, composedPath: () => [element], isTrusted: trusted, type,
      preventDefault() { this.stopped = true; }, stopImmediatePropagation() {} };
    events.get(type)(event);
    return event;
  };
  const ask = (message, sender = { id: 'wardenone' }) => {
    let response;
    query(message, sender, value => { response = value; });
    return response;
  };
  const snapshot = (sender = { id: 'wardenone' }) => ask({ kind: 'download-intent-query', filename: 'setup.exe' }, sender);
  return { box, offers, control, click, snapshot, ask, events };
}

async function run() {
  for (const [label, href, trusted, extra, blocked] of [
    ['Download', 'https://cdn.example/setup.exe', true, {}, false],
    ['Windows', 'https://cdn.example/setup.exe', true, {}, false],
    ['Export report', 'https://shop.example/report.csv', true, {}, false],
    ['Play video', 'https://cdn.example/setup.exe?token=1', true, {}, true],
    ['Play video', 'https://cdn.example/setup.exe', true, { claimed: 'setup.exe' }, true],
    ['Download', 'https://cdn.example/setup.exe', false, {}, true],
    ['', 'https://cdn.example/file.pdf', false, { claimed: 'file.pdf', hidden: true }, true],
    ['Read more', 'https://shop.example/article', true, {}, false],
    ['Download', 'https://cdn.example/setup.exe', true, { hidden: true }, true],
  ]) {
    const p = page();
    assert.equal(!!p.click(p.control(label, href, extra), trusted).stopped, blocked, label + ' ' + href);
  }
  {
    const p = page();
    p.box.heading = 'GTA VI Grand Theft Auto 6';
    assert(p.click(p.control('Download for Windows', 'https://cdn.example/avast_secure_browser_setup.exe')).stopped);
    const offer = p.offers[0];
    assert(offer.children[1].textContent.includes('does not match'));
    const allow = offer.children[2];
    allow.click({ isTrusted: false }); assert.equal(p.box.allowedHref, undefined);
    allow.click({ isTrusted: true }); assert.equal(p.box.allowedHref, 'https://cdn.example/avast_secure_browser_setup.exe');
    assert.equal(p.snapshot().gesture.label, 'Download once');
  }
  {
    const p = page();
    assert(p.click(p.control('', 'https://shop.example/file', { claimed: '' }), false).stopped);
    await p.offers[0].children[2].click({ isTrusted: true });
    assert.equal(p.box.allowedName, '', 'approval preserves an empty download attribute');
  }
  {
    const p = page();
    const blobUrl = 'blob:https://shop.example/original';
    let release;
    let signal;
    let reads = 0;
    p.box.fetch = (url, options) => {
      assert.equal(url, blobUrl);
      signal = options.signal;
      return new Promise(resolve => { release = resolve; });
    };
    const blobLink = p.control('', blobUrl, { claimed: 'report.txt' });
    assert(p.click(blobLink, false).stopped);
    const [, , allow, cancel] = p.offers[0].children;
    await allow.click({ isTrusted: false });
    assert.equal(allow.disabled, undefined, 'a scripted approval cannot claim the file');
    const approval = allow.click({ isTrusted: true });
    cancel.click({ isTrusted: true });
    assert(signal.aborted, 'dismissing the review releases the retained blob');
    release({ ok: true, blob: async () => { reads++; return {}; } });
    await approval;
    assert.equal(reads, 0, 'an approval that is canceled never reads the file');
    assert.equal(p.box.allowedHref, undefined);
  }
  {
    const p = page();
    p.click(p.control('Export report', ''));
    assert(!p.click(p.control('', 'blob:https://shop.example/data', { claimed: 'report.csv', hidden: true }), false).stopped,
      'a real export may use a detached or hidden synthetic link');
    assert.equal(p.snapshot({ id: 'foreign' }), undefined);
    assert.equal(p.snapshot({ id: 'wardenone', tab: { id: 1 } }), undefined);
    assert.equal(p.snapshot().gesture.requested, true);
  }
  for (const config of [ { enabled: true }, { enabled: false }, { forcedDownloadProtection: false },
    { forcedDownloadProtection: 'true' },
    { siteOverrides: { 'shop.example': { forcedDownloadProtection: false } } } ]) {
    const p = page(); p.box.bridgeConfig = config;
    assert(!p.click(p.control('Play', 'https://cdn.example/setup.exe')).stopped);
    assert.equal(p.snapshot().enabled, false);
  }
  {
    const p = page(); p.box.bridgeConfigReady = false;
    assert(!p.click(p.control('', 'https://cdn.example/setup.exe'), false).stopped);
    p.click(p.control('Download', 'https://cdn.example/setup.exe'), true, 'contextmenu');
    assert.equal(p.snapshot().gesture.requested, true);
  }
  {
    const p = page();
    const oversized = 'data:application/octet-stream,' + 'a'.repeat(9000);
    assert(!p.click(p.control('', oversized, { claimed: 'export.bin' }), false).stopped,
      'an oversized destination is left intact rather than replayed as a truncated file');
  }
  {
    /* Clicking a visible image/media link with no text label (e.g. <a download><img/></a>) must still allow a
       page script to re-dispatch the click for that exact same non-active file URL, while rejecting other URLs,
       hidden links, and active executables. */
    const p = page();
    const imgHref = 'https://n1.pawchive.pw/data/224/30/abc.png?f=Taeru-Je%20%282%29.png';
    assert(!p.click(p.control('', imgHref, { claimed: 'Taeru-Je (2).png' }), true).stopped,
      'trusted click on a visible image link is allowed');
    assert(!p.click(p.control('', imgHref, { claimed: 'Taeru-Je (2).png' }), false).stopped,
      'synthetic re-click on the same non-active image URL after a trusted click is allowed');
    assert(p.click(p.control('', 'https://evil.example/other.png', { claimed: 'other.png' }), false).stopped,
      'synthetic click on a different image URL is still stopped');
    assert(p.click(p.control('', 'https://evil.example/payload.exe'), false).stopped,
      'synthetic click on an active executable is still stopped');
    const pHidden = page();
    assert(pHidden.click(pHidden.control('', imgHref, { hidden: true }), true).stopped,
      'trusted click on a hidden image link is still stopped');
    assert(pHidden.click(pHidden.control('', imgHref), false).stopped,
      'synthetic click after a blocked hidden link is still stopped');
    const pActiveClaim = page();
    assert(pActiveClaim.click(pActiveClaim.control('', 'https://cdn.example/file', { claimed: 'payload.exe' }), true).stopped,
      'trusted click on an unlabeled link claiming an active executable is still stopped');
    assert(pActiveClaim.click(pActiveClaim.control('', 'https://cdn.example/file', { claimed: 'payload.exe' }), false).stopped,
      'synthetic click on a link claiming an active executable is still stopped');
  }
  const now = Date.now();
  const item = { id: 501, url: 'https://cdn.example/get', finalUrl: 'https://cdn.example/get',
    filename: 'C:\\Downloads\\setup.exe', referrer: 'https://shop.example/page', state: 'in_progress',
    startTime: new Date(now).toISOString(), mime: 'application/octet-stream', danger: '' };
  const context = { ok: true, enabled: true, url: item.referrer, startedAt: now - 10000, hadGesture: false, gesture: null };
  function worker() {
    const h = loadDownloadGuard();
    h.sandbox.store.wardenone_config.forcedDownloadProtection = true;
    h.sandbox.messageSenderIsTab = () => false;
    h.sandbox.tabsQuery = async () => [{ id: 7, url: item.referrer }];
    h.sandbox.chrome.tabs.sendMessage = (_id, _message, _options, callback) => callback(context);
    return h;
  }
  for (const [sourceUrl, targetUrl, fileUrl] of [
    ['https://www.opera.com/gx', 'https://www.opera.com/computer/thanks?ni=eapgx&os=windows', 'https://download.opera.com/OperaGXSetup.exe'],
    ['https://www.curseforge.com/minecraft/modpacks/ciscos-adventure-rpg-ultimate/files/8178142',
      'https://www.curseforge.com/minecraft/modpacks/ciscos-adventure-rpg-ultimate/download/8178142', 'https://mediafilez.forgecdn.net/files/8178/142/modpack.zip'],
  ]) {
    const h = worker();
    const remember = vm.runInContext('rememberDownloadNavigationIntent', h.sandbox);
    const inherit = vm.runInContext('downloadNavigationIntentFor', h.sandbox);
    const sender = { tab: { id: 7 }, frameId: 0, documentId: 'source', url: sourceUrl };
    const p = page(); p.box.location = new URL(sourceUrl);
    p.click(p.control('Download', targetUrl));
    assert.equal(p.box.sent[0].kind, 'download-navigation-intent');
    assert.equal(remember(sender, p.box.sent[0].href).ok, true);
    const receiver = { ...sender, documentId: 'landing', url: targetUrl };
    const intent = inherit(receiver, h.sandbox.store.wardenone_config);
    assert.equal(intent.requested, true);
    const landing = page(); landing.box.location = new URL(targetUrl);
    vm.runInContext('adoptDownloadNavigationIntent', landing.box)(intent);
    assert(!landing.click(landing.control('', fileUrl, { hidden: true }), false).stopped, 'a requested download survives the new document');
    const query = id => landing.ask({ kind: 'download-intent-query', downloadId: id, urls: [fileUrl] });
    assert.equal(query('1').spent, false);
    vm.runInContext('adoptDownloadNavigationIntent', landing.box)(intent);
    assert.equal(query('2').spent, true, 'a config refresh cannot renew a spent request');
    assert(landing.click(landing.control('', 'https://evil.example/second.exe', { hidden: true }), false).stopped);
    assert.equal(inherit({ ...receiver, documentId: 'reload' }, h.sandbox.store.wardenone_config), null, 'a reload cannot replay the request');
  }
  {
    const h = worker();
    const remember = vm.runInContext('rememberDownloadNavigationIntent', h.sandbox);
    const inherit = vm.runInContext('downloadNavigationIntentFor', h.sandbox);
    const sender = { tab: { id: 7 }, frameId: 0, documentId: 'source', url: 'https://shop.example/product' };
    const target = 'https://shop.example/download';
    for (const href of ['https://evil.example/download', 'https://shop.example.evil.test/download', 'javascript:alert(1)',
      'https://user:pass@shop.example/download', 'https://shop.example/product', 'https://shop.example/' + 'a'.repeat(8192)]) {
      assert.equal(remember(sender, href).ok, false, href.slice(0, 80));
    }
    for (const invalid of [{ ...sender, tab: undefined }, { ...sender, frameId: -1 }, { ...sender, documentId: '' },
      { ...sender, url: 'chrome-extension://wardenone/popup.html' }]) assert.equal(remember(invalid, target).ok, false);
    assert.equal(remember(sender, target).ok, true);
    const receiver = { ...sender, documentId: 'landing', url: target };
    for (const wrong of [{ ...receiver, tab: { id: 8 } }, { ...receiver, frameId: 1 },
      { ...receiver, url: target + '?other=1' }, { ...receiver, documentId: 'source' }]) {
      assert.equal(inherit(wrong, h.sandbox.store.wardenone_config), null);
    }
    for (const cfg of [{ enabled: true }, { forcedDownloadProtection: false }, { forcedDownloadProtection: 'true' },
      { enabled: false, forcedDownloadProtection: true }, { forcedDownloadProtection: true, siteOverrides: { 'shop.example': { forcedDownloadProtection: false } } }]) {
      assert.equal(inherit(receiver, cfg), null, 'an unselected or paused protection grants no handoff');
    }
    remember(sender, '');
    assert.equal(inherit(receiver, h.sandbox.store.wardenone_config), null, 'the sending document can revoke its request');
    remember(sender, target);
    h.sandbox.Date = { now: () => Date.now() + 31000 };
    assert.equal(inherit(receiver, h.sandbox.store.wardenone_config), null, 'handoffs expire');
  }
  {
    const h = worker();
    const remember = vm.runInContext('rememberDownloadNavigationIntent', h.sandbox);
    const forward = vm.runInContext('forwardDownloadNavigationIntent', h.sandbox);
    const inherit = vm.runInContext('downloadNavigationIntentFor', h.sandbox);
    const sourceUrl = 'https://shop.example/product', target = 'https://shop.example/download';
    const sender = { tab: { id: 7 }, frameId: 0, documentId: 'source', url: sourceUrl };
    const receiver = { tab: { id: 8 }, frameId: 0, documentId: 'landing', url: target };
    remember(sender, target);
    forward({ sourceTabId: 7, sourceFrameId: 1, tabId: 8, url: target });
    forward({ sourceTabId: 7, sourceFrameId: 0, tabId: 8, url: target + '?different' });
    assert.equal(inherit(receiver, h.sandbox.store.wardenone_config), null);
    forward({ sourceTabId: 7, sourceFrameId: 0, tabId: 8, url: target });
    assert.equal(inherit(receiver, h.sandbox.store.wardenone_config).requested, true);
    forward({ sourceTabId: 7, sourceFrameId: 0, tabId: 9, url: target });
    assert.equal(inherit({ ...receiver, tab: { id: 9 } }, h.sandbox.store.wardenone_config), null, 'one request cannot be copied to several new tabs');
    h.sandbox.tabsQuery = async () => [{ id: 7, url: sourceUrl }, { id: 8, url: target }];
    h.sandbox.chrome.tabs.sendMessage = (tabId, _msg, _opts, callback) => callback({ ...context,
      url: tabId === 8 ? target : sourceUrl, gesture: { at: now, requested: true } });
    const fromLanding = { ...item, id: 601, referrer: target };
    const landing = await vm.runInContext('forcedDownloadContext', h.sandbox)(fromLanding);
    assert.equal(landing.spent, false);
    const source = await vm.runInContext('forcedDownloadContext', h.sandbox)({ ...item, id: 602, referrer: sourceUrl });
    assert.equal(source.spent, true, 'the original tab cannot reuse a request forwarded to its child');
    const second = await vm.runInContext('forcedDownloadContext', h.sandbox)({ ...fromLanding, id: 603 });
    assert.equal(second.spent, true, 'the worker also enforces a single file in the child');
    assert.equal(inherit(receiver, h.sandbox.store.wardenone_config), null, 'a spent worker grant is not reissued');
  }
  {
    const h = worker();
    const remember = vm.runInContext('rememberDownloadNavigationIntent', h.sandbox);
    const inherit = vm.runInContext('downloadNavigationIntentFor', h.sandbox);
    remember({ tab: { id: 7 }, frameId: 0, documentId: 'source', url: item.referrer }, 'https://shop.example/download');
    h.sandbox.chrome.tabs.sendMessage = (_tab, _msg, _opts, callback) => callback({ ...context, gesture: { at: now, requested: true } });
    await vm.runInContext('forcedDownloadContext', h.sandbox)(item);
    assert.equal(inherit({ tab: { id: 7 }, frameId: 0, documentId: 'landing', url: 'https://shop.example/download' },
      h.sandbox.store.wardenone_config), null, 'a completed request in the source document cannot also authorize a landing page');
  }
  {
    const h = worker();
    const remember = vm.runInContext('rememberDownloadNavigationIntent', h.sandbox);
    for (let id = 0; id < 180; id++) remember({ tab: { id }, frameId: 0, documentId: 'source', url: 'https://shop.example/' }, 'https://shop.example/download');
    assert.equal(vm.runInContext('FORCED_DOWNLOAD_NAVIGATIONS.size', h.sandbox), 128);
    for (const [label, trusted, hidden] of [['Download', false, false], ['Play', true, false], ['Download', true, true]]) {
      const p = page(); p.click(p.control(label, 'https://shop.example/landing', { hidden }), trusted);
      assert.equal(p.box.sent.length, 0, 'untrusted, unrelated and hidden controls cannot authorize a handoff');
    }
    const p = page(); p.click(p.control('Download', 'https://shop.example/landing'));
    p.click(p.control('Read more', 'https://shop.example/article'));
    assert.equal(p.box.sent[1].href, '', 'a later unrelated click revokes the unspent navigation request');
  }
  {
    const { guard, sandbox } = worker();
    sandbox.store.wardenone_config.downloadReputation = false;
    sandbox.downloadItems.push({ ...item });
    await guard.handleDownloadCreated(item);
    assert(sandbox.calls.some(call => call[0] === 'pause'), 'automatic installer pauses with Download Shield off');
    await guard.runDownloadGuardScan(item.id, item, 'created');
    const review = sandbox.store.wardenone_pending_downloads['501'];
    assert.equal(review.status, 'Unexpected download');
    assert.equal(review.reviewEvidence.unexpectedDownload, true);
    assert.equal(review.blockRequired, false, 'unrequested does not mean malware');
    assert.equal(review.trustAllowed, false);
    vm.runInContext('FORCED_DOWNLOAD_CONTEXT.clear(); FORCED_DOWNLOAD_REASONS.clear();', sandbox);
    await guard.runDownloadGuardScan(item.id, item, 'worker-recovery');
    assert.equal(sandbox.store.wardenone_pending_downloads['501'].reviewEvidence.unexpectedDownload, true,
      'persisted intent evidence survives losing worker memory');
    const result = await guard.handleDownloadDecision('501', 'continue', {});
    assert.equal(result.ok, true);
    assert(sandbox.calls.some(call => call[0] === 'resume'));
  }
  {
    const { guard, sandbox } = worker();
    sandbox.chrome.tabs.sendMessage = (_a, _b, _c, callback) => callback({ ...context, hadGesture: true,
      gesture: { at: now, requested: false, label: 'Play video' } });
    sandbox.store.wardenone_config.downloadReputation = false;
    const unnamed = { ...item, filename: '' };
    sandbox.downloadItems.push(unnamed);
    await guard.handleDownloadCreated(unnamed);
    await guard.runDownloadGuardScan(item.id, unnamed, 'created');
    assert(!sandbox.calls.some(call => call[0] === 'pause'), 'the generic endpoint alone is inconclusive');
    unnamed.filename = 'C:\\Downloads\\file.exe';
    guard.handleDownloadChanged({ id: item.id, filename: { current: unnamed.filename } });
    for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve));
    assert(sandbox.calls.some(call => call[0] === 'pause'), 'the later active filename is checked after the first scan');
    await guard.runDownloadGuardScan(item.id, unnamed, 'filename');
    assert(sandbox.store.wardenone_pending_downloads['501'].reviewEvidence.unexpectedDownload);
  }
  for (const [name, change] of [
    ['no opt-in', h => { delete h.sandbox.store.wardenone_config.forcedDownloadProtection; }],
    ['invalid opt-in', h => { h.sandbox.store.wardenone_config.forcedDownloadProtection = 'true'; }],
    ['toggle off', h => { h.sandbox.store.wardenone_config.forcedDownloadProtection = false; }],
    ['master off', h => { h.sandbox.store.wardenone_config.enabled = false; }],
    ['another extension', h => { h.sandbox.chrome.tabs.sendMessage = () => { throw new Error('must not query'); }; }],
    ['ambiguous tabs', h => { h.sandbox.tabsQuery = async () => [{ url: item.referrer }, { url: item.referrer }]; }],
    ['replaced document', h => { h.sandbox.chrome.tabs.sendMessage = (_a, _b, _c, cb) => cb({ ...context, url: 'https://elsewhere.example/' }); }],
  ]) {
    const h = worker(); change(h);
    await h.guard.handleDownloadCreated({ ...item, ...(name === 'another extension' ? { byExtensionId: 'other' } : {}) });
    assert(!h.sandbox.calls.some(call => call[0] === 'pause'), name);
  }
  {
    const { sandbox } = worker();
    const reason = vm.runInContext('unexpectedDownloadReason', sandbox);
    for (const [label, patch, filename, expected] of [
      ['explicit CDN download', { gesture: { at: now, requested: true } }, 'setup.exe', false],
      ['ordinary document after a button', { gesture: { at: now, requested: false } }, 'report.pdf', false],
      ['active file from Play', { gesture: { at: now, requested: false } }, 'setup.exe', true],
      ['mislabeled document', { gesture: { at: now, requested: true, claimed: 'report.pdf' } }, 'setup.exe', true],
      ['bound one-time choice', { gesture: { at: now, requested: true, label: 'Download once', href: item.url } }, 'setup.exe', false],
      ['unrelated one-time choice', { gesture: { at: now, requested: true, label: 'Download once', href: 'https://other.example/file.exe' } }, 'setup.exe', true],
      ['delayed export', { hadGesture: true }, 'setup.exe', false],
    ]) assert.equal(!!reason({ ...item, filename }, { ...context, ...patch }), expected, label);
    const observe = vm.runInContext('observeForcedDownloadRequest', sandbox);
    for (let i = 0; i < 180; i++) observe({ url: 'https://cdn.example/' + i, tabId: 7, frameId: 0 });
    assert.equal(vm.runInContext('FORCED_DOWNLOAD_REQUESTS.size', sandbox), 128);
    assert.equal(await vm.runInContext('forcedDownloadContext', sandbox)({ ...item, referrer: '' }), null,
      'address-bar downloads have no page authority');
    observe({ url: item.url, tabId: 7, frameId: 0, initiator: 'https://shop.example' });
    observe({ url: item.url, tabId: 8, frameId: 0, initiator: 'https://shop.example' });
    assert.equal(await vm.runInContext('forcedDownloadContext', sandbox)(item), null, 'concurrent sources cannot borrow another tab’s click');
  }
  /* Adversarial: one legitimate click must not cover a second, unrelated file. */
  {
    const p = page();
    p.click(p.control('Download', 'https://cdn.example/setup.exe'));
    assert(p.click(p.control('', 'https://evil.example/other.exe', { hidden: true }), false).stopped,
      'a request that named setup.exe does not cover a different file the page clicks');
    assert(!p.click(p.control('', 'https://cdn.example/setup.exe#again', { hidden: true }), false).stopped,
      'the named file itself may still be started by the page');
  }
  {
    const p = page();
    p.click(p.control('Export report', ''));
    assert(!p.click(p.control('', 'blob:https://shop.example/one', { hidden: true, claimed: 'report.csv' }), false).stopped, 'the first file after a button is covered');
    assert(!p.click(p.control('', 'blob:https://shop.example/one', { hidden: true, claimed: 'report.csv' }), false).stopped, 'and so are retries of it');
    assert(p.click(p.control('', 'https://evil.example/second.exe', { hidden: true }), false).stopped,
      'a second, different file cannot reuse the same button press');
  }
  {
    const p = page();
    p.click(p.control('Export report', ''));
    const query = (downloadId, urls) => p.ask({ kind: 'download-intent-query', filename: 'setup.exe', downloadId, urls });
    assert.equal(query('1', ['https://cdn.example/a.exe']).spent, false, 'the first download claims a request that named no file');
    assert.equal(query('1', ['https://cdn.example/a.exe']).spent, false, 'and asking again for the same download is not reuse');
    assert.equal(query('2', ['https://cdn.example/b.exe']).spent, true, 'a second download finds the request spent');
  }
  {
    const p = page();
    p.click(p.control('Download', 'https://cdn.example/setup.exe'));
    const query = (downloadId, urls) => p.ask({ kind: 'download-intent-query', filename: 'setup.exe', downloadId, urls });
    assert.equal(query('9', ['https://evil.example/other.exe']).spent, false, 'an unrelated file cannot claim a request that named another');
    assert.equal(query('10', ['https://cdn.example/setup.exe', 'https://mirror.example/setup.exe']).spent, false, 'the named file claims it');
    assert.equal(query('9', ['https://evil.example/other.exe']).spent, true, 'and the unrelated file then finds it spent');
  }
  {
    const { sandbox } = worker();
    const reason = vm.runInContext('unexpectedDownloadReason', sandbox);
    const named = { gesture: { at: now, requested: true, label: 'Download', href: 'https://cdn.example/setup.exe' } };
    for (const [label, patch, itemPatch, expected] of [
      ['a second file after the request was used', { spent: true, gesture: { at: now, requested: true } }, { filename: 'setup.exe' }, true],
      ['a second harmless file after the request was used', { spent: true, gesture: { at: now, requested: true } }, { filename: 'report.pdf' }, false],
      ['an unrelated active file after a named request', named, { url: 'https://evil.example/get', finalUrl: 'https://evil.example/get', filename: 'other.exe' }, true],
      ['the named file through a verified server redirect', named, { url: 'https://cdn.example/setup.exe', finalUrl: 'https://mirror.example/x/setup.exe', filename: 'setup.exe' }, false],
      ['a spent request expired too', { spent: true, hadGesture: true }, { filename: 'setup.exe' }, true],
    ]) assert.equal(!!reason({ ...item, ...itemPatch }, { ...context, ...patch }), expected, label);
    let sent;
    sandbox.chrome.tabs.sendMessage = (_id, message, _options, callback) => { sent = message; callback(context); };
    vm.runInContext('FORCED_DOWNLOAD_REQUESTS.clear()', sandbox);
    await vm.runInContext('forcedDownloadContext', sandbox)(item);
    assert(sent && sent.downloadId === '501' && sent.urls.includes(item.url), 'the worker names the download and its addresses when it asks');
  }
  /* ChatGPT draws its file links as <span role="link"> with no address, then saves a blob it builds. */
  {
    const roleLink = (p, label) => p.control(label, undefined, { closest(sel) { return /\[role="link"\]/.test(sel) ? this : null; } });
    const p = page();
    p.click(roleLink(p, 'Download iri theme v3 — Black Cherry (.vsix)'));
    assert.equal(p.snapshot().gesture.requested, true, 'a role="link" download press is a download request');
    assert(!p.click(p.control('', 'blob:https://shop.example/theme', { claimed: 'iri-theme.vsix' }), false).stopped,
      'and it covers the file the app then saves');
    const plain = page();
    plain.box.fetch = () => new Promise(() => {});
    plain.click(roleLink(plain, 'Read more'));
    assert(plain.click(plain.control('', 'blob:https://shop.example/theme', { claimed: 'iri-theme.vsix' }), false).stopped,
      'a role="link" that never asked for a file still covers nothing');
  }
  /* The browser's PDF viewer saves the document it shows from a button no page script can see or press. */
  {
    const p = page();
    assert.equal(p.snapshot().pdfViewer, false);
    p.box.document.contentType = 'application/pdf';
    assert.equal(p.snapshot().pdfViewer, true);
    const { sandbox } = worker();
    const reason = vm.runInContext('unexpectedDownloadReason', sandbox);
    const pdf = 'https://moodle.example.ac.uk/pluginfile.php/11913985/mod_resource/content/6/Lab_8.pdf';
    const save = { ...item, url: pdf, finalUrl: pdf, referrer: pdf, filename: 'C:\\Downloads\\Lab_8.pdf' };
    assert.equal(reason(save, { ...context, url: pdf + '#page=2', pdfViewer: true }), '', 'Save in the PDF viewer is the reader\'s');
    assert.notEqual(reason(save, { ...context, url: pdf }), '', 'an ordinary page saving itself with no request is still reviewed');
    assert.notEqual(reason({ ...save, url: 'https://moodle.example.ac.uk/other.exe', finalUrl: 'https://moodle.example.ac.uk/other.exe', filename: 'other.exe' },
      { ...context, url: pdf, pdfViewer: true }), '', 'a PDF document cannot cover a different file');
  }
  /* Cross-origin downloads carry an origin-only referrer under strict-origin-when-cross-origin,
     and same-origin pages with #hash strip the fragment from the referrer. */
  {
    const h = worker();
    const getCtx = vm.runInContext('forcedDownloadContext', h.sandbox);
    h.sandbox.tabsQuery = async () => [{ id: 7, url: 'https://shop.example/viewer#step2' }];
    h.sandbox.chrome.tabs.sendMessage = (_id, _message, _options, callback) => callback({
      ...context, url: 'https://shop.example/viewer#step2',
    });
    const crossOrigin = await getCtx({ ...item, id: 701, referrer: 'https://shop.example/' });
    assert(crossOrigin && crossOrigin.host === 'shop.example', 'origin-only referrer still resolves forced download context');
    const hashed = await getCtx({ ...item, id: 702, referrer: 'https://shop.example/viewer' });
    assert(hashed && hashed.host === 'shop.example', 'fragment-stripped referrer still resolves forced download context');
    const otherPath = await getCtx({ ...item, id: 703, referrer: 'https://shop.example/other' });
    assert.equal(otherPath, null, 'a different path on the same origin does not match');
    h.sandbox.tabsQuery = async () => [
      { id: 7, url: 'https://shop.example/viewer#step2' },
      { id: 8, url: 'https://shop.example/checkout' },
    ];
    const ambiguous = await getCtx({ ...item, id: 704, referrer: 'https://shop.example/' });
    assert.equal(ambiguous, null, 'multiple same-origin tabs reject ambiguous origin-only fallback');
    const requests = vm.runInContext('FORCED_DOWNLOAD_REQUESTS', h.sandbox);
    requests.set(item.url, { tabId: 7, frameId: 0, initiator: 'https://shop.example', at: Date.now() });
    const owned = await getCtx({ ...item, id: 705, referrer: 'https://shop.example/' });
    assert(owned && owned.host === 'shop.example', 'recorded request tabId resolves unambiguously with multiple same-origin tabs');
  }
  console.log('[ok] forced download intent, page interception, independent switches, review continuation and source boundaries');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
