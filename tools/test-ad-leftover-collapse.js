/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Ad leftover collapse hides empty ad slots, not a publisher's own sections that carry an ad slot attribute.
   nba.com marks every homepage block data-ad-slot="false", and the whole homepage vanished.
   Run: node tools/test-ad-leftover-collapse.js */
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), 'src', 'content.js'), 'utf8');
const start = SRC.indexOf('adSlotAttributeOnly=el=>{');
const end = SRC.indexOf('PROC_BUDGET=400', start);
assert(start > 0 && end > start, 'the collapse helpers are missing from src/content.js');
const BODY = SRC.slice(start, end).replace(/,\s*$/, '');
const SHIPPED = fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), 'content.min.js'), 'utf8');
assert(SHIPPED.includes('adSlotHoldsPage(el)'), 'content.min.js was not rebuilt');

function el(tag, attrs, kids, text) {
  const node = { tag, attrs: attrs || {}, kids: kids || [], ownText: text || '', hidden: false };
  node.getAttribute = (k) => (k in node.attrs ? node.attrs[k] : null);
  node.all = () => node.kids.flatMap((k) => [k, ...k.all()]);
  node.is = (sel) => sel.split(',').map((x) => x.trim()).some((one) => {
    const m = /^([a-z0-9]+)?(?:\.([a-z0-9_-]+))?(?:\[([a-z-]+)(?:\^?=?"?[^\]]*)?\])?$/i.exec(one);
    if (!m) return false;
    if (m[1] && m[1].toLowerCase() !== tag) return false;
    if (m[2] && !String(node.attrs.class || '').split(/\s+/).includes(m[2])) return false;
    if (m[3] && !(m[3] in node.attrs)) return false;
    return true;
  });
  node.querySelector = (sel) => node.all().find((k) => k.is(sel)) || null;
  node.querySelectorAll = (sel) => node.all().filter((k) => k.is(sel));
  Object.defineProperty(node, 'textContent', { get: () => node.ownText + ' ' + node.kids.map((k) => k.textContent).join(' ') });
  node.style = { setProperty: (k, v, pr) => { if (k === 'display' && v === 'none' && pr === 'important') node.hidden = true; } };
  return node;
}

const sheets = [];
function collapse(root, videoPlatform, times = 1) {
  const head = { appendChild: (n) => { sheets.push(n); n.isConnected = true; } };
  const doc = {
    head, documentElement: head,
    createElement: (tag) => ({ tag, textContent: '', isConnected: false }),
    querySelectorAll: (sel) => root.querySelectorAll(sel),
  };
  const sandbox = {
    allowGoogleSearchCosmetics: () => true, youtubeAdUiPaused: () => false, adShieldVideoPlatform: !!videoPlatform,
    SAFE_VIDEO_AD_SELECTORS: ['ytd-ad-slot-renderer'], __woNativeMatches: { call: (node, sel) => node.is(sel) },
    String, document: doc,
  };
  vm.createContext(sandbox);
  vm.runInContext('const ' + BODY + ';this.collapseLeftovers=collapseLeftovers;', sandbox);
  for (let i = 0; i < times; i++) sandbox.collapseLeftovers(root);
}

let checks = 0;
const ok = (v, m) => { assert(v, m); checks++; };
const links = (n) => Array.from({ length: n }, (_, i) => el('a', { href: '/story/' + i }, [], 'Story ' + i));

const nbaHero = el('div', { class: 'MaxWidthContainer_mwc', 'data-ad-slot': 'false' }, [el('section', {}, [el('h2', {}, [], 'Top Stories'), ...links(12)])]);
const nbaWatch = el('div', { class: 'MaxWidthContainer_mwc', 'data-ad-slot': 'false' }, [el('section', {}, [], 'Watch live')]);
const nbaAd = el('div', { class: 'MaxWidthContainer_mwc', 'data-ad-slot': 'true' }, [el('div', { class: 'DisplayAd_adTransitioner' })]);
const story = el('div', { 'data-ad-slot': 'sidebar-1' }, [el('article', {}, [], 'A long read')]);
const longText = el('div', { 'data-ad-client': 'pub-1' }, [], 'word '.repeat(80));
const emptySlot = el('div', { 'data-ad-slot': '1234567890' }, [el('div', {}, [], 'Advertisement')]);
const clientSlot = el('div', { 'data-ad-client': 'ca-pub-123' }, []);
const adsense = el('ins', { class: 'adsbygoogle', 'data-ad-slot': 'false', 'data-ad-client': 'ca-pub-1' }, [el('h2', {}, [], 'not really')]);
const adFrame = el('iframe', { id: 'google_ads_iframe_1', src: 'https://googleads.g.doubleclick.net/x' });
const page = el('body', {}, [nbaHero, nbaWatch, nbaAd, story, longText, emptySlot, clientSlot, adsense, adFrame]);

collapse(page);
ok(!nbaHero.hidden, 'a section marked data-ad-slot="false" with headlines stays');
ok(!nbaWatch.hidden, 'a section that says it is not an ad slot stays even without headlines');
ok(!story.hidden && !longText.hidden, 'an attribute on a block holding an article or real text is not enough to hide it');
ok(nbaAd.hidden, 'the empty ad wrapper beside them still collapses');
ok(emptySlot.hidden && clientSlot.hidden, 'empty ad slots still collapse, an Advertisement label included');
ok(adsense.hidden, 'an AdSense ins collapses whatever its attributes say');
ok(adFrame.hidden, 'a Google ad frame still collapses');

/* Reserved holders (Yahoo's Taboola slots, ESPN's banner) go through a sheet: Yahoo rewrites the style attribute. */
sheets.length = 0;
collapse(el('body', {}, []), false, 2);
const holderSheet = sheets.find((n) => /:empty/.test(n.textContent));
ok(holderSheet && /display:none!important/.test(holderSheet.textContent), 'the empty holder sheet is added');
const rules = [];
for (let depth = 0, cur = '', i = 0, body = holderSheet.textContent.split('{')[0]; i <= body.length; i++) {
  const c = body[i];
  if (c === undefined || (c === ',' && !depth)) { rules.push(cur.trim()); cur = ''; continue; }
  if (c === '(') depth++; if (c === ')') depth--; cur += c;
}
ok(rules.length > 0 && rules.every((r) => /:empty$/.test(r) || /:has\([^)]*:empty\):not\(:has\(iframe,img,video[,)]/.test(r)),
  'every holder rule only matches an empty holder, or a container with no frame, image or video');
ok(sheets.length === 1, 'the sheet is added once');
sheets.length = 0;
collapse(el('body', {}, []), true);
ok(!sheets.length, 'video platforms keep only the reviewed player selectors');
ok(SRC.includes('EMPTY_AD_HOLDERS.sheet?.remove()'), 'allowlisting a site takes the holder sheet away');
ok(!/wo-empty-ad-holders/.test(SHIPPED), 'the holder sheet carries no id a page could look for');

const videoSlot = el('div', { 'data-ad-slot': 'false' }, [el('h2', {}, [], 'x')]);
collapse(el('body', {}, [videoSlot]), true);
ok(!videoSlot.hidden, 'on YouTube and Twitch only the reviewed player selectors apply');

console.log('[ok] ad leftover collapse checks passed (' + checks + ' checks)');
