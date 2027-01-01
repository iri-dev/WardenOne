/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* The Settings page in Edge: the popup's section order (shared with the popup), saved sites,
   the recent-site card, and the Help and About pages.
   Run: node tools/browser-settings-arrange.js
   Like tools/browser-settings-data.js it drives Edge, so it runs in CI's real-settings-regression
   job rather than the local gate. */
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const profile = require('./perf-profile.js');

const root = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  const port = await profile.freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wo-settings-arrange-'));
  let cdp;
  try {
    const browser = await profile.launch(process.env.WARDENONE_BROWSER_PATH || profile.edgePath(), 'on', root, port, dir);
    cdp = new profile.Cdp(browser.webSocketDebuggerUrl);
    await cdp.connect();
    const send = (method, params, sessionId) => {
      let timer;
      const label = method + (params && params.expression ? ' ' + params.expression.slice(0, 100) : '');
      const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('No answer in 30s: ' + label)), 30000); });
      return Promise.race([cdp.send(method, params, sessionId), late]).finally(() => clearTimeout(timer));
    };
    const version = JSON.parse(fs.readFileSync(require('./lib/layout.js').layoutPath(root, 'manifest.json'), 'utf8')).version;
    const extension = await profile.extensionReady(cdp, port, version);
    await profile.closeExtensionTabs?.(cdp, port, extension.id);
    async function open(file) {
      const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${extension.id}/${file}` });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Page.enable', {}, sessionId);
      await send('Runtime.enable', {}, sessionId);
      return { targetId, sessionId };
    }
    async function value(page, expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, page.sessionId);
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    }
    async function until(page, expression, label) {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        /* A question asked while a reload swaps the page is cut off, so ask again. A page that stays gone still times out. */
        const answer = await value(page, expression).catch((error) => { if (/navigated or closed/.test(String(error))) return false; throw error; });
        if (answer) return;
        await sleep(80);
      }
      throw new Error(`Timed out waiting for ${label}`);
    }
    let settings = await open('settings.html');
    await until(settings, "document.readyState === 'complete' && !!document.querySelector('#nav [data-go=arrange]')", 'Settings sidebar');
    assert(await value(settings, "document.querySelector('#nav [data-go=arrange]').textContent.includes('Arrange sections')"));
    await value(settings, "document.querySelector('#nav [data-go=arrange]').click()");
    await until(settings, "!!document.querySelector('#pane #ord-list')", 'Arrange page');
    if (process.env.WARDENONE_SETTINGS_ARRANGE_SCREENSHOT) {
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false }, settings.sessionId);
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, settings.sessionId);
      fs.writeFileSync(process.env.WARDENONE_SETTINGS_ARRANGE_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    assert(await value(settings, "document.querySelector('#nav [data-go=arrange]').getAttribute('aria-current') === 'page'"));
    const defaults = await value(settings, "[...document.querySelectorAll('#ord-list .ord-item')].map(el => el.dataset.id)");
    let popup = await open('popup.html');
    await until(popup, "document.readyState === 'complete' && !!document.getElementById('arrange-open')", 'popup');
    const popupDefaults = await value(popup, 'POPUP_SECTION_DEFAULT');
    assert.deepEqual(defaults, popupDefaults, 'Settings lists the popup sections in the same default order');
    await value(settings, "document.querySelector('#ord-list .ord-item .ord-move[data-dir=\"1\"]').click()");
    const swapped = [defaults[1], defaults[0], ...defaults.slice(2)];
    assert.deepEqual(await value(settings, "[...document.querySelectorAll('#ord-list .ord-item')].map(el => el.dataset.id)"), swapped);
    await until(settings, `new Promise(resolve => chrome.storage.local.get('wardenone_popup_section_order', data => resolve(data.wardenone_popup_section_order?.[0] === ${JSON.stringify(defaults[1])})))`, 'saved arrow move');
    const popupEpoch = await value(popup, 'performance.timeOrigin');
    await send('Page.reload', {}, popup.sessionId);
    /* The popup lays out its default order first and applies the saved one when storage answers;
       on a slow runner the list was opened before it had. */
    await until(popup, `performance.timeOrigin > ${popupEpoch} && document.readyState === 'complete' && !!document.getElementById('arrange-open')`
      + ` && popupSectionRuns()[0] && popupSectionRuns()[0].id === ${JSON.stringify(defaults[1])}`, 'reopened popup in the saved order');
    await value(popup, "document.getElementById('arrange-open').click()");
    assert.equal(await value(popup, "document.querySelector('#arrange-list .arrange-item').dataset.id"), defaults[1], 'popup follows Settings order');
    const settingsEpoch = await value(settings, 'performance.timeOrigin');
    await send('Page.reload', {}, settings.sessionId);
    await until(settings, `performance.timeOrigin > ${settingsEpoch} && document.readyState === 'complete' && !!document.querySelector('#nav [data-go=arrange]')`, 'reopened Settings');
    assert.equal(await value(settings, "document.querySelector('#nav [aria-current=page]')?.dataset.go"), 'arrange', 'reload keeps the selected Settings page');
    await value(settings, "document.querySelector('#nav [data-go=arrange]').click()");
    await until(settings, `document.querySelector('#ord-list .ord-item')?.dataset.id === ${JSON.stringify(defaults[1])}`, 'restored Settings order');
    await value(settings, "moveSection('browser-health', 0, 'grip')");
    const fromSettings = ['browser-health', ...swapped.filter(id => id !== 'browser-health')];
    await until(settings, "chrome.storage.local.get('wardenone_popup_section_order').then(data => data.wardenone_popup_section_order?.[0] === 'browser-health')", 'saved new section position');
    await send('Page.reload', {}, popup.sessionId);
    await until(popup, "document.readyState === 'complete' && typeof popupSectionRuns === 'function' && popupSectionRuns()[0]?.id === 'browser-health'", 'new section survives popup reload');
    assert.deepEqual(await value(popup, 'popupSectionRuns().map(section => section.id)'), fromSettings);
    await value(popup, "moveArrangeSection('cleaner', -popupSectionRuns().findIndex(section => section.id === 'cleaner'), 'grip')");
    const fromPopup = ['cleaner', ...fromSettings.filter(id => id !== 'cleaner')];
    await until(settings, "chrome.storage.local.get('wardenone_popup_section_order').then(data => data.wardenone_popup_section_order?.[0] === 'cleaner')", 'saved popup order');
    await value(popup, 'setTimeout(() => chrome.runtime.reload(), 50); true');
    await sleep(700);
    await profile.extensionReady(cdp, port, version);
    settings = await open('settings.html'); popup = await open('popup.html');
    await until(settings, "document.readyState === 'complete' && document.querySelector('#ord-list .ord-item')?.dataset.id === 'cleaner'", 'Settings order after extension update/reload');
    await until(popup, "document.readyState === 'complete' && typeof popupSectionRuns === 'function' && popupSectionRuns()[0]?.id === 'cleaner'", 'popup order after extension update/reload');
    assert.deepEqual(await value(settings, "[...document.querySelectorAll('#ord-list .ord-item')].map(element => element.dataset.id)"), fromPopup);
    assert.deepEqual(await value(popup, 'popupSectionRuns().map(section => section.id)'), fromPopup);
    await value(settings, "document.getElementById('ord-reset').click()");
    const points = await value(settings, `(() => {
      const rows = [...document.querySelectorAll('#ord-list .ord-item')];
      const name = rows[0].querySelector('.ord-name').getBoundingClientRect();
      const next = rows[1].getBoundingClientRect();
      return { x: Math.round(name.left + name.width / 2), from: Math.round(name.top + name.height / 2), to: Math.round(next.bottom - 3) };
    })()`);
    await send('Page.bringToFront', {}, settings.sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: points.x, y: points.from, button: 'left', buttons: 1, clickCount: 1 }, settings.sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: points.x, y: points.to, button: 'left', buttons: 1 }, settings.sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: points.x, y: points.to, button: 'left', buttons: 0, clickCount: 1 }, settings.sessionId);
    await until(settings, `document.querySelector('#ord-list .ord-item').dataset.id === ${JSON.stringify(defaults[1])}`, 'mouse row drag');
    await value(settings, "document.getElementById('ord-reset').click()");
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 }, settings.sessionId);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: points.x, y: points.from, id: 1 }] }, settings.sessionId);
    await sleep(140);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: points.x, y: points.to, id: 1 }] }, settings.sessionId);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, settings.sessionId);
    await until(settings, `document.querySelector('#ord-list .ord-item').dataset.id === ${JSON.stringify(defaults[1])}`, 'touch row drag');
    await send('Emulation.setTouchEmulationEnabled', { enabled: false }, settings.sessionId);
    await value(settings, "document.getElementById('ord-reset').click()");
    await until(settings, "new Promise(resolve => chrome.storage.local.get('wardenone_popup_section_order', data => resolve(!data.wardenone_popup_section_order)))", 'reset order');
    await value(settings, "document.querySelector('#nav [data-go=help]').click()");
    assert(await value(settings, "document.querySelector('#nav [data-go=help]').getAttribute('aria-current') === 'page'"));
    assert(await value(settings, "document.querySelector('#pane h2').textContent === 'Help & feedback'"));
    assert(await value(settings, "document.querySelector('#pane h3').textContent === 'How can I help?'"));
    const helpEpoch = await value(settings, 'performance.timeOrigin');
    await send('Page.reload', {}, settings.sessionId);
    await until(settings, `performance.timeOrigin > ${helpEpoch} && document.readyState === 'complete' && document.querySelector('#nav [aria-current=page]')?.dataset.go === 'help'`, 'Help page reload');
    assert(await value(settings, "document.querySelector('#pane h3').textContent === 'How can I help?'"));
    assert.equal(await value(settings, "[...document.querySelectorAll('#pane a.info-link')].filter(a => a.href.includes('issues/new?template=')).length"), 2,
      'bug and feature actions open their own guided forms');
    assert(await value(settings, "[...document.querySelectorAll('#pane a.info-link:not([href^=\"mailto:\"])')].every(a => a.target === '_blank' && a.rel.includes('noopener'))"));
    assert.equal(await value(settings, "document.querySelector('#pane a[href^=\"mailto:\"]').href"), 'mailto:iri.devsupport@gmail.com');
    assert.equal(await value(settings, "document.querySelector('[data-copy-discord]').dataset.copyDiscord"), 'iri.dev');
    assert.deepEqual(await value(settings, "[...document.querySelectorAll('#pane h3 a')].map(a => [a.textContent, a.href])"),
      [['iri-dev', 'https://github.com/iri-dev']]);
    if (process.env.WARDENONE_SETTINGS_INFO_DIR) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, settings.sessionId);
      fs.writeFileSync(path.join(process.env.WARDENONE_SETTINGS_INFO_DIR, 'help-preview.png'), Buffer.from(shot.data, 'base64'));
    }
    await value(settings, "document.querySelector('#nav [data-go=about]').click()");
    assert(await value(settings, "document.querySelector('#nav [data-go=about]').getAttribute('aria-current') === 'page'"));
    const aboutEpoch = await value(settings, 'performance.timeOrigin');
    await send('Page.reload', {}, settings.sessionId);
    await until(settings, `performance.timeOrigin > ${aboutEpoch} && document.readyState === 'complete' && document.querySelector('#nav [aria-current=page]')?.dataset.go === 'about'`, 'About page reload');
    const reopened = await open('settings.html');
    await until(reopened, "document.readyState === 'complete' && document.querySelector('#nav [aria-current=page]')?.dataset.go === 'about'", 'new Settings tab restores About');
    await send('Target.closeTarget', { targetId: reopened.targetId });
    assert.equal(await value(settings, "document.querySelector('.about-version').textContent"), `Version ${version}`);
    assert.equal(await value(settings, "document.querySelector('.about-maker a').textContent"), 'iri-dev');
    const aboutLinks = await value(settings, "[...document.querySelectorAll('#pane .info-link')].map(a => a.href)");
    for (const file of ['PRIVACY.md', 'LICENSE', 'THIRD_PARTY_NOTICES.html']) assert(aboutLinks.some((href) => href.endsWith('/' + file)), file + ' link');
    assert(aboutLinks.includes(`chrome-extension://${extension.id}/THIRD_PARTY_NOTICES.html`), 'credits open from the installed package');
    const notices = await open('THIRD_PARTY_NOTICES.html');
    await until(notices, "document.readyState === 'complete' && document.querySelector('h1')?.textContent === 'Third-party protection sources'", 'offline source notices');
    assert(await value(notices, "document.body.textContent.includes('Phishing Army')"));
    assert(await value(notices, "document.querySelectorAll('script,img,link[rel=stylesheet]').length === 0 && performance.getEntriesByType('resource').length === 0"), 'displaying notices loads no remote or runtime resources');
    const licenses = await value(notices, "Promise.all([...document.querySelectorAll('a[href^=\"licenses/\"]')].map((a) => fetch(a.href).then((r) => r.text()))).then((all) => all.map((text) => text.length))");
    assert(licenses.length >= 8 && licenses.every((size) => size > 500), 'every full license opens from the installed package');
    const licenseText = await value(notices, "Promise.all(['MIT-NOTICES', 'MPL-2.0'].map((name) => fetch('licenses/' + name + '.txt').then((r) => r.text()))).then((all) => all.join('\\n'))");
    assert(licenseText.includes('MIT License') && licenseText.includes('Mozilla Public License'));
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false }, notices.sessionId);
    assert(await value(notices, 'document.documentElement.scrollWidth <= innerWidth + 1'), 'notices fit a narrow window');
    if (process.env.WARDENONE_SETTINGS_INFO_DIR) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, notices.sessionId);
      fs.writeFileSync(path.join(process.env.WARDENONE_SETTINGS_INFO_DIR, 'notices-preview.png'), Buffer.from(shot.data, 'base64'));
    }
    await send('Target.closeTarget', { targetId: notices.targetId });
    assert.equal(await value(settings, "document.querySelector('.about-maker a').href"), 'https://github.com/iri-dev');
    assert(await value(settings, "document.querySelector('.about-page').textContent.includes('phishing and scams')"));
    await until(settings, "document.querySelector('#wo-build-status')?.dataset.state === 'local'", 'local source build status');
    assert.equal(await value(settings, "document.querySelector('#wo-build-status').textContent"), 'Local source copy');
    /* A local copy has no build ID to compare, so it asks nothing until the button is pressed. */
    assert(!await value(settings, "document.querySelector('#wo-build-check').disabled"));
    assert.equal(await value(settings, "document.querySelector('#wo-build-check').textContent"), 'Check official release');
    assert.equal(await value(settings, "document.querySelector('.about-build-actions a').href"), 'https://github.com/iri-dev/WardenOne/releases/latest');
    assert.equal(await value(settings, "document.querySelectorAll('.about-build-steps li').length"), 4);
    if (process.env.WARDENONE_SETTINGS_INFO_DIR) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, settings.sessionId);
      fs.writeFileSync(path.join(process.env.WARDENONE_SETTINGS_INFO_DIR, 'about-preview.png'), Buffer.from(shot.data, 'base64'));
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false }, settings.sessionId);
    const narrow = await value(settings, "({ width: innerWidth, scroll: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).position !== 'absolute').slice(0, 8).map(el => ({ tag: el.tagName, className: el.getAttribute('class'), right: Math.round(el.getBoundingClientRect().right) })) })");
    assert(narrow.scroll <= narrow.width + 1, 'About page fits a narrow window: ' + JSON.stringify(narrow));
    await send('Emulation.clearDeviceMetricsOverride', {}, settings.sessionId);
    await value(settings, "document.querySelector('#nav [data-go=sites]').click()");
    await until(settings, "!siteState.loading", 'saved site lists');
    if (process.env.WARDENONE_SETTINGS_FIX_DIR) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, settings.sessionId);
      fs.writeFileSync(path.join(process.env.WARDENONE_SETTINGS_FIX_DIR, 'sites-current.png'), Buffer.from(shot.data, 'base64'));
    }
    assert(await value(settings, "document.querySelector('#pane').textContent.includes('No sites blocked by you.')"));
    assert(await value(settings, "!document.querySelector('#pane').textContent.includes('example-casino.net')"));
    assert(await value(settings, "!document.querySelector('#pane').textContent.includes('bank.co.uk')"));
    await value(settings, "backgroundCall({ kind: 'blocklist-add', pattern: 'tiktok.com', scope: 'forever' })");
    await value(settings, "loadSites()");
    assert(await value(settings, "document.querySelector('#pane').textContent.includes('tiktok.com')"));
    await value(settings, "document.querySelector('#pane [data-site-source=blocked][data-site-action=remove]').click()");
    await until(settings, "!document.querySelector('#pane').textContent.includes('tiktok.com')", 'blocked site removal');
    await value(settings, "backgroundCall({ kind: 'script-trust-add', host: 'example.com' })");
    await value(settings, "loadSites()");
    assert(await value(settings, "document.querySelector('#pane').textContent.includes('example.com')"));
    await value(settings, "document.querySelector('#pane [data-site-source=trusted][data-site-action=remove]').click()");
    await until(settings, "document.querySelector('#pane').textContent.includes('No trusted script sites saved.')", 'trusted site removal');
    await value(settings, "(async () => { const stored = await localRead('wardenone_config'); await localWrite({ wardenone_config: { ...(stored.wardenone_config || {}), allowlist: ['example.com'] } }); await loadSites(); })()");
    await until(settings, "document.querySelector('#pane [data-site-source=paused]')?.dataset.siteId === 'example.com'", 'paused site row');
    await value(settings, "document.querySelector('#pane [data-site-source=paused][data-site-action=remove]').click()");
    await until(settings, "document.querySelector('#pane').textContent.includes('No sites paused.')", 'paused site removal');
    for (const [host, duration] of [['co.uk', '0'], ['com.au', '15'], ['github.io', '0'], ['foo.ck', '15'], ['kawasaki.jp', '0'], ['compute.amazonaws.com', '0'], ['eu-west-1.compute.amazonaws.com', '0']]) {
      await value(settings, `(() => {
        document.querySelector('[data-add-input=paused]').value = ${JSON.stringify(host)};
        document.querySelector('[data-add-choice=paused]').value = ${JSON.stringify(duration)};
        document.querySelector('[data-add=paused]').click();
      })()`);
      await until(settings, "!document.querySelector('[data-add=paused]').disabled && results['add-paused']?.text.includes('public suffix')", 'public-suffix rejection: ' + host);
      assert(await value(settings, `localRead('wardenone_config').then(s => !(s.wardenone_config.allowlist || []).includes(${JSON.stringify(host)}) && !s.wardenone_config.allowlistUntil?.[${JSON.stringify(host)}])`));
    }
    for (const host of ['alice.github.io', 'www.ck']) {
      await value(settings, `(() => {
        document.querySelector('[data-add-input=paused]').value = ${JSON.stringify(host)};
        document.querySelector('[data-add-choice=paused]').value = '0';
        document.querySelector('[data-add=paused]').click();
      })()`);
      await until(settings, `localRead('wardenone_config').then(s => (s.wardenone_config.allowlist || []).includes(${JSON.stringify(host)}))`, 'valid tenant pause: ' + host);
      await until(settings, `!!document.querySelector('[data-site-source=paused][data-site-id="${host}"][data-site-action=remove]')`, 'valid tenant row');
      await value(settings, `document.querySelector('[data-site-source=paused][data-site-id="${host}"][data-site-action=remove]').click()`);
      await until(settings, `localRead('wardenone_config').then(s => !(s.wardenone_config.allowlist || []).includes(${JSON.stringify(host)}))`, 'valid tenant removal');
    }
    const pauseBase = Number(fs.readFileSync(require('./lib/layout.js').layoutPath(root, 'background.js'), 'utf8').match(/const ALLOWLIST_RULE_BASE = (\d+);/)[1]);
    const beforeLegacy = await value(settings, `(async () => {
      const stored = await localRead('wardenone_config');
      await localWrite({wardenone_config: {...stored.wardenone_config, allowlist: ['co.uk', 'github.io', 'example.com'], allowlistUntil: {'com.au': Date.now() + 60000}}});
      return stored.wardenone_config;
    })()`);
    await until(settings, `chrome.declarativeNetRequest.getSessionRules().then(rules => {
      const pauses = rules.filter(r => r.id >= ${pauseBase} && r.id < ${pauseBase + 1000});
      return pauses.length === 1 && pauses[0].condition.requestDomains.join(',') === 'example.com';
    })`, 'native DNR filters legacy public-suffix pauses');
    const relayed = await value(popup, "publicConfig({allowlist:['co.uk','webflow.io','alice.webflow.io'],allowlistUntil:{'github.io':Date.now()+60000}},'https://example.com')");
    assert.deepEqual(relayed.allowlist, ['alice.webflow.io']);
    assert.deepEqual(Object.keys(relayed.allowlistUntil), []);
    await value(settings, `localWrite({wardenone_config:${JSON.stringify(beforeLegacy)}})`);
    const website = await send('Target.createTarget', { url: 'https://www.twitch.tv/' });
    await until(settings, "chrome.tabs.query({}).then(tabs => tabs.some(tab => String(tab.url).includes('twitch.tv')))", 'Twitch tab URL');
    await send('Page.bringToFront', {}, settings.sessionId);
    await value(settings, "loadPreview()");
    await until(settings, "previewState.status === 'ready' && previewState.host.includes('twitch.tv')", 'Twitch preview');
    assert(await value(settings, "document.querySelector('#rail').textContent.includes('twitch.tv')"));
    assert(await value(settings, "!document.querySelector('#rail').textContent.includes('youtube.com')"));
    assert(await value(settings, "[...document.querySelectorAll('#rail .stat b')].every((el, i) => Number(el.textContent) === [previewState.activity.trackers, previewState.activity.ads, previewState.activity.other][i])"));
    if (process.env.WARDENONE_SETTINGS_FIX_DIR) {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, settings.sessionId);
      fs.writeFileSync(path.join(process.env.WARDENONE_SETTINGS_FIX_DIR, 'preview-current.png'), Buffer.from(shot.data, 'base64'));
    }
    await send('Target.closeTarget', { targetId: website.targetId });
    console.log('[ok] Settings uses saved sites and recent website activity; Help and About work in ' + browser.Browser);
  } finally {
    if (cdp) { await profile.killBrowser(cdp, port).catch(() => {}); cdp.close(); }
    const resolved = path.resolve(dir);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && path.basename(resolved).startsWith('wo-settings-arrange-')) {
      try { fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) {}
    }
  }
}
profile.mustFinish(run, 'browser-settings-arrange').catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
