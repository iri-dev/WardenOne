/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Keep the badge usable while yielding to anchored controls, stacked widgets and media players.
   Run: node tools/test-badge-yield.js */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(require('./lib/layout.js').layoutPath(ROOT, 'src', 'content.js'), 'utf8');
const discordHostPattern = (source.match(/discordAppHost=(\/\^.+?\/i)\.test\(location\.hostname\)/) || [])[1];
assert(discordHostPattern, 'the Discord app host matcher is present');
const isDiscordAppHost = vm.runInNewContext(discordHostPattern);

const start = source.indexOf('badgeYieldState={at:0');
const end = source.indexOf('alignBadge=()=>{', start);
assert(start >= 0, 'the badge yield block is present in src/content.js');
assert(end > start, 'the badge yield block ends at alignBadge');
/* The slice is a fragment of a comma-separated declarator list and ends on a
   comma, so it becomes a valid declaration by closing it with one more binding. */
const block = '"use strict"; const ' + source.slice(start, end) + '__end=0;';

/* Viewport 1920x1080. The badge's home corner: bottom 1064 (16px up), 120x40. */
const VIEW = { w: 1920, h: 1080 };
const BADGE_RECT = { left: 1784, top: 1024, right: 1904, bottom: 1064, width: 120, height: 40 };
const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });

/* A small element model. `closest`/`matches` understand the selector tokens the shipped
   code uses: a tag name, [attr], [attr="v"], [attr="v" i], [attr^=...] etc. reduced to
   presence, and :not([tabindex="-1"]). Ancestry carries position/overflow for the
   anchoring walk, and a rect for hit-testing. */
let seq = 0;
function el(tag, opts) {
  const o = opts || {};
  const node = {
    id: ++seq,
    nodeType: 1,
    tag: String(tag).toLowerCase(),
    attrs: Object.assign({}, o.attrs || {}),
    textContent: o.text || '',
    style: Object.assign({ position: 'static', overflowY: 'visible' }, o.style || {}),
    scrollHeight: o.scrollHeight || 0,
    clientHeight: o.clientHeight || 0,
    rect: o.rect || rect(0, 0, 0, 0),
    parentElement: null,
    insideHost: !!o.insideHost,
    children: [],
    getBoundingClientRect() { return this.rect; },
    get localName() { return this.tag; },
    matches(selector) {
      return String(selector || '').split(',').some((part) => {
        const t = part.trim();
        if (!t) return false;
        const m = /^([a-z-]*)((?:\[[^\]]+\])*)(:not\(\[tabindex="-1"\]\))?$/i.exec(t);
        if (!m) return false;
        if (m[1] && m[1].toLowerCase() !== this.tag) return false;
        const attrs = m[2].match(/\[[^\]]+\]/g) || [];
        for (const a of attrs) {
          const am = /^\[([a-z-]+)(?:[\^$*~]?=\s*"([^"]*)"(?:\s+i)?)?\]$/i.exec(a);
          if (!am) return false;
          const have = this.attrs[am[1]];
          if (have === undefined) return false;
          if (am[2] !== undefined && String(have).toLowerCase() !== am[2].toLowerCase()) return false;
        }
        if (m[3] && this.attrs.tabindex === '-1') return false;
        return true;
      });
    },
    closest(selector) {
      for (let n = this; n; n = n.parentElement) if (n.matches && n.matches(selector)) return n;
      return null;
    },
  };
  return node;
}
function under(child, parent) { child.parentElement = parent; parent.children.push(child); return child; }

function run(options) {
  const opts = options || {};
  const html = el('html', { style: { overflowY: opts.htmlOverflow || 'visible' } });
  const body = under(el('body', { style: { overflowY: opts.bodyOverflow || 'visible' } }), html);
  const badgeHost = { contains: (node) => !!(node && node.insideHost), style: { setProperty(k, v) { lifts.push([k, v]); } } };
  const lifts = [];
  const toggled = {};
  let isAway = false;
  const calls = { hit: 0, query: 0, style: 0 };
  /* The real badge moves up by the lift (its `bottom` rides --rg-lift), so the fake's box
     does too -- home is then recovered by adding the lift back, as the engine does. */
  let sandbox = null;
  const badgeButton = {
    getBoundingClientRect: () => {
      const base = opts.rect === undefined ? BADGE_RECT : opts.rect;
      const up = sandbox ? (sandbox.badgeLift || 0) : 0;
      return rect(base.left, base.top - up, base.right, base.bottom - up);
    },
    classList: { toggle(name, on) { toggled[name] = !!on; if (name === 'away') isAway = !!on; } },
  };
  /* The panel the badge opens; a class set that remembers whether it is open. */
  const panelClasses = new Set(opts.panelOpen ? ['open'] : []);
  const badgePanel = { classList: { remove: (c) => panelClasses.delete(c), add: (c) => panelClasses.add(c), contains: (c) => panelClasses.has(c) } };
  /* Everything the page has in it, topmost first. Hit-testing returns the ones containing
     the point; the near-check returns the ones matching the slider/shell query. */
  const elements = (opts.build ? opts.build(body) : []) || [];
  const now = { t: 1e6 };
  sandbox = {
    Math, String, Object, Array, Number, isFinite,
    Date: { now: () => now.t },
    window: { innerWidth: opts.viewport || VIEW.w, innerHeight: VIEW.h },
    location: { hostname: opts.host || 'example.test', pathname: opts.path || '/' },
    discordAppHost: isDiscordAppHost.test(opts.host || 'example.test'),
    getComputedStyle: (node) => { calls.style++; return node.style || {}; },
    PLAYER_SHELL_SELECTOR: '[data-player],[data-video],[id="player" i],[class~="player" i]',
    badgeHost,
    badgeButton,
    badgePanel,
    closeBadgeMenu() {},
    /* Declared in the engine's `let` chain, outside the slice: the current lift in px. */
    badgeLift: 0,
    document: {
      documentElement: html,
      body,
      scrollingElement: { scrollHeight: opts.docHeight === undefined ? 5000 : opts.docHeight },
      fullscreenElement: opts.fullscreen || null,
      elementsFromPoint: opts.noApi ? undefined : ((x, y) => {
        calls.hit++;
        return elements.filter((n) => n.rect.left <= x && x <= n.rect.right && n.rect.top <= y && y <= n.rect.bottom);
      }),
      querySelectorAll: (sel) => { calls.query++; return elements.filter((n) => n.matches(sel)); },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(block, sandbox, { filename: 'src/content.js:badge-yield' });
  const api = {
    sandbox, toggled, calls, lifts, now, elements, body,
    panelOpen: () => panelClasses.has('open'),
    kind: () => vm.runInContext('badgeCoversPageControl()', sandbox),
    anchor: (node) => { sandbox.__n = node; return vm.runInContext('badgeAnchorOf(__n)', sandbox); },
    update: (force) => vm.runInContext('updateBadgeYield(' + (force ? 'true' : '') + ')', sandbox),
    routeChanged: () => vm.runInContext('badgeRouteChanged()', sandbox),
    lift: () => { const last = lifts.filter((l) => l[0] === '--rg-lift').pop(); return last ? parseInt(last[1], 10) : null; },
    fs: () => vm.runInContext('badgeInFullscreen()', sandbox),
  };
  api.update(true);
  return api;
}

{
  const r = run();
  const initialWrites = r.lifts.length;
  r.update(true);
  assert.strictEqual(r.lifts.length, initialWrites, 'an unchanged badge lift does not invalidate style again');
}

/* Discord's member pane occupies the chip's corner on guild routes. Switching between
   guild channels and DMs is an SPA navigation, so the same mounted badge must change
   without a reload. Profiles and lookalike hosts must keep the ordinary behavior. */
{
  const r = run({ host: 'discord.com', path: '/channels/@me/123', panelOpen: true });
  assert.strictEqual(r.toggled.away, false, 'Discord DMs keep the badge');
  r.sandbox.location.pathname = '/channels/123456789/987654321';
  r.routeChanged();
  assert.strictEqual(r.toggled.away, true, 'a server channel hides the badge');
  assert.strictEqual(r.toggled.inert, true, 'a hidden badge does not intercept member clicks');
  assert.strictEqual(r.panelOpen(), false, 'the badge panel closes when entering a server');
  r.sandbox.location.pathname = '/channels/@me/123';
  r.routeChanged();
  assert.strictEqual(r.toggled.away, false, 'returning to a DM restores it');
  r.sandbox.location.pathname = '/users/123456789';
  r.routeChanged();
  assert.strictEqual(r.toggled.away, false, 'a profile route keeps it visible');
  const spoof = run({ host: 'discord.com.evil.test', path: '/channels/123456789/987654321' });
  assert.strictEqual(spoof.toggled.away, false, 'a lookalike host does not get the Discord exception');
  const canary = run({ host: 'canary.discord.com', path: '/channels/123456789' });
  assert.strictEqual(canary.toggled.away, true, 'the canary app also hides on servers');
  const popout = under(el('div', { rect: rect(1600, 400, 1920, 1080) }), canary.body);
  const profileButton = under(el('button', { text: 'View Full Profile', rect: rect(1620, 1070, 1900, 1078) }), popout);
  canary.elements.push(profileButton, popout);
  canary.routeChanged();
  assert.strictEqual(canary.toggled.away, false, 'a profile popout at the badge corner restores it on a server');
  canary.elements.splice(canary.elements.indexOf(profileButton), 1);
  canary.elements.splice(canary.elements.indexOf(popout), 1);
  canary.routeChanged();
  assert.strictEqual(canary.toggled.away, true, 'closing the profile popout hides it again');
  const elsewhere = run({
    host: 'discord.com', path: '/channels/123456789',
    build: (body) => {
      const left = under(el('div', { rect: rect(0, 400, 320, 1080) }), body);
      return [under(el('button', { text: 'View Full Profile', rect: rect(20, 1070, 300, 1078) }), left), left];
    },
  });
  assert.strictEqual(elsewhere.toggled.away, true, 'a profile elsewhere does not expose the chip over members');
}

/* Twitch's chat column fills the corner from the Chat button up, so every spot the climb can
   reach is chat someone is reading -- reported as a chip sitting over the messages, in a
   different place each time banners came and went. The column, not any one control in it,
   decides: hidden while it holds the corner, on Twitch only, and back when it is gone. */
{
  const chatPage = (opts) => (body) => {
    const o = opts || {};
    const column = under(el('div', { attrs: { class: o.column || 'chat-shell' }, rect: o.rect || rect(1500, 60, 1920, 1080) }), body);
    const send = under(el('button', { text: 'Chat', rect: rect(1820, 1020, 1910, 1070), style: { position: 'fixed' } }), column);
    const field = under(el('div', { attrs: { tabindex: '0' }, rect: rect(1510, 960, 1910, 1010), style: { position: 'fixed' } }), column);
    return [send, field, column];
  };
  const twitch = run({ host: 'www.twitch.tv', path: '/somechannel', docHeight: 1080, build: chatPage(), panelOpen: true });
  assert.strictEqual(twitch.toggled.away, true, 'the chip is hidden while Twitch chat holds its corner');
  assert.strictEqual(twitch.toggled.inert, true, 'and takes no clicks meant for the chat');
  assert.strictEqual(twitch.lift(), 0, 'and does not climb into the messages');
  assert.strictEqual(twitch.panelOpen(), false, 'and its panel closes');
  const signedOut = run({ host: 'www.twitch.tv', path: '/somechannel', docHeight: 1080, build: chatPage({ rect: rect(1500, 60, 1920, 940) }) });
  assert.strictEqual(signedOut.toggled.away, true, 'a sign-up bar between the chat and the corner does not bring the chip back over the chat');
  const room = run({ host: 'www.twitch.tv', path: '/popout/somechannel/chat', docHeight: 1080, build: chatPage({ column: 'stream-chat' }) });
  assert.strictEqual(room.toggled.away, true, 'the popout chat is chat too');
  const farAbove = run({ host: 'www.twitch.tv', path: '/somechannel', docHeight: 1080, build: chatPage({ rect: rect(1500, 60, 1920, 600) }) });
  assert.notStrictEqual(farAbove.toggled.away, true, 'a chat column ending far above the corner does not hold it');
  const leftSide = run({ host: 'www.twitch.tv', path: '/somechannel', docHeight: 1080, build: chatPage({ rect: rect(0, 60, 400, 1080) }) });
  assert.notStrictEqual(leftSide.toggled.away, true, 'a chat column away from the corner leaves the chip alone');
  const directory = run({ host: 'www.twitch.tv', path: '/directory' });
  assert.strictEqual(directory.toggled.away, false, 'a Twitch page with no chat keeps the chip');
  const elsewhere = run({ host: 'example.test', docHeight: 1080, build: chatPage() });
  assert.notStrictEqual(elsewhere.toggled.away, true, 'the same layout on another site keeps the ordinary yield');
  const lookalike = run({ host: 'twitch.tv.evil.test', docHeight: 1080, build: chatPage() });
  assert.notStrictEqual(lookalike.toggled.away, true, 'a lookalike host does not get the Twitch exception');
  /* Collapsing the chat on the same channel: Twitch keeps the column in the page at zero
     size and the route does not change. The next forced check must bring the chip back, and
     expanding it again must hide it. (What triggers that check is the wiring, below.) */
  const same = run({ host: 'www.twitch.tv', path: '/somechannel', docHeight: 1080, build: chatPage() });
  assert.strictEqual(same.toggled.away, true, 'chat open on the channel: hidden');
  const columnBox = same.elements[2].rect;
  for (const n of same.elements) n.rect = rect(0, 0, 0, 0);
  same.update(true);
  assert.strictEqual(same.toggled.away, false, 'chat collapsed on the same route brings the chip back');
  same.elements[2].rect = columnBox;
  same.update(true);
  assert.strictEqual(same.toggled.away, true, 'chat expanded again hides it');
  /* Leaving the channel without a reload: the chat unmounts and the route changes. */
  twitch.elements.length = 0;
  twitch.sandbox.location.pathname = '/directory';
  twitch.routeChanged();
  assert.strictEqual(twitch.toggled.away, false, 'leaving the chat behind brings the chip back');
}

/* ---- the reported case: a player's own control under the badge --------------------------- */
{
  const r = run({ build: (body) => [under(el('div', { attrs: { 'data-player': '' }, rect: rect(1500, 900, 1920, 1080) }), body)] });
  assert.strictEqual(r.kind(), 'player', 'a player shell under the badge is a player');
  assert.strictEqual(r.toggled.away, false, 'an inline player does not hide the badge');
  assert.strictEqual(r.toggled.inert, false, 'the badge is usable above the player');
  assert(r.lift() >= 244, 'the lifted badge clears the player and its control margin');
}

/* ---- THE SECOND REPORT: ordinary content must not disable the badge ------------------------ */
{
  /* A long page; a link in its flow has scrolled under the badge. */
  const r = run({ build: (body) => [under(el('a', { attrs: { href: '/x' }, rect: rect(1700, 1000, 1920, 1080) }), body)] });
  assert.strictEqual(r.kind(), '', 'a link that scrolls away is not something the badge yields to');
  assert.strictEqual(r.toggled.inert, false, 'so the badge keeps taking input');
  assert.strictEqual(r.toggled.away, false, 'and stays where it is');
  assert.strictEqual(r.lift(), 0, 'and does not move');
}
{
  const r = run({ build: (body) => [under(el('button', { rect: rect(1700, 1000, 1920, 1080) }), body)] });
  assert.strictEqual(r.kind(), '', 'a button in the page flow likewise');
  assert.strictEqual(r.toggled.inert, false);
}
{
  /* An app shell: the document does not scroll, but the link sits in a pane that does. */
  const r = run({
    docHeight: 1080, htmlOverflow: 'hidden',
    build: (body) => {
      const shell = under(el('div', { rect: rect(0, 0, 1920, 1080) }), body);
      const pane = under(el('div', { style: { overflowY: 'auto' }, scrollHeight: 9000, clientHeight: 900, rect: rect(300, 100, 1920, 1080) }), shell);
      const message = under(el('div', { rect: rect(1600, 1000, 1920, 1080) }), pane);
      return [under(el('a', { attrs: { href: '/m' }, rect: rect(1700, 1010, 1900, 1070) }), message)];
    },
  });
  assert.strictEqual(r.kind(), '', 'a link inside a scrolling pane of a fixed-height app is scrolling content');
  assert.strictEqual(r.toggled.inert, false, 'the badge stays usable over a chat pane');
}

/* ---- anchored controls: the badge moves up instead of going dead --------------------------- */
{
  /* A consent bar: fixed, 200px tall along the bottom, with a link and a button under the badge. */
  const r = run({
    build: (body) => {
      const bar = under(el('div', { style: { position: 'fixed' }, rect: rect(0, 880, 1920, 1080) }), body);
      const text = under(el('p', { rect: rect(40, 900, 1500, 1060) }), bar);
      const accept = under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), bar);
      return [accept, text, bar];
    },
  });
  assert.strictEqual(r.kind(), 'control', 'a button in a fixed bar is an anchored control');
  assert.strictEqual(r.toggled.inert, false, 'the badge is NOT made inert for it');
  assert.strictEqual(r.toggled.away, false, 'nor hidden');
  const lift = r.lift();
  /* clear of the button: 1064 - 1030 + 8 = 42 */
  assert.strictEqual(lift, 42, 'it moves up just clear of the control (' + lift + ')');
}
{
  /* A chat bubble: a fixed 60x60 button in the corner. */
  const r = run({
    build: (body) => [under(el('button', { style: { position: 'fixed' }, rect: rect(1840, 1000, 1900, 1060) }), body)],
  });
  assert.strictEqual(r.toggled.inert, false);
  assert.strictEqual(r.lift(), 1064 - 1000 + 8, 'it clears a chat bubble by the gap');
}
{
  /* A fixed chat iframe counts as a control too: the reader needs to click into it. */
  const r = run({
    build: (body) => [under(el('iframe', { style: { position: 'fixed' }, rect: rect(1800, 980, 1904, 1064) }), body)],
  });
  assert.strictEqual(r.kind(), 'control', 'a fixed iframe in the corner is a control');
  assert.strictEqual(r.toggled.inert, false);
  assert(r.lift() > 0, 'and the badge moves above it');
}
{
  /* When the spot above the control is itself occupied by another anchored control, the
     badge clears the whole block instead. */
  const r = run({
    build: (body) => {
      const bar = under(el('div', { style: { position: 'fixed' }, rect: rect(0, 900, 1920, 1080) }), body);
      const accept = under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), bar);
      const policy = under(el('a', { attrs: { href: '/p' }, rect: rect(1700, 950, 1904, 1025) }), bar);
      return [accept, policy, bar];
    },
  });
  assert.strictEqual(r.toggled.inert, false, 'still not inert');
  assert.strictEqual(r.lift(), 1064 - 900 + 8, 'it clears the bar (' + r.lift() + ')');
}
{
  /* Twitch's non-scrolling shell anchors chat controls above the badge. Exercise successive avoidance candidates and the
     movement cap when playback forces a recheck. */
  const twitch = (opts) => run({
    docHeight: 1080, htmlOverflow: 'hidden',
    build: (body) => {
      const column = under(el('section', { rect: rect(1580, 0, 1920, 1080) }), body);
      const list = under(el('div', { style: { overflowY: 'auto' }, scrollHeight: opts && opts.shortList ? 800 : 9000, clientHeight: 940, rect: rect(1580, 0, 1920, 950) }), column);
      const message = under(el('a', { attrs: { href: '/u/someone' }, rect: rect(1600, 900, 1900, 940) }), list);
      const input = under(el('div', { attrs: { tabindex: '0', role: 'textbox' }, rect: rect(1600, 958, 1910, 1010) }), column);
      const row = under(el('div', { rect: rect(1580, 1014, 1920, 1080) }), column);
      const gear = under(el('button', { rect: rect(1790, 1020, 1830, 1060) }), row);
      const send = under(el('button', { rect: rect(1838, 1020, 1904, 1060) }), row);
      return [send, gear, row, input, message, list, column];
    },
  });
  const r = twitch();
  assert.strictEqual(r.kind(), 'control', 'the Chat button under the badge is an anchored control on a page that does not scroll');
  assert.strictEqual(r.toggled.inert, false, 'the badge is NOT inert: it has somewhere to go');
  assert.strictEqual(r.toggled.away, false, 'and is not hidden');
  /* clear of the input, which is the second anchored control it met on the way up: 1064 - 958 + 8 */
  assert.strictEqual(r.lift(), 1064 - 958 + 8, 'it climbs past the Chat button AND the chat input, to the message list (' + r.lift() + ')');
  /* The forced re-check a play event triggers gives the same answer, not a dead badge. */
  r.update(true);
  assert.strictEqual(r.toggled.inert, false, 'a forced re-check (the play event) keeps it usable');
  assert.strictEqual(r.lift(), 1064 - 958 + 8);
  /* A short chat: the list does not scroll, so its last message is anchored too; the badge
     climbs past that as well, one hop further. */
  const quiet = twitch({ shortList: true });
  assert.strictEqual(quiet.toggled.inert, false, 'a short chat list is one more hop, not a dead badge');
  assert.strictEqual(quiet.lift(), 1064 - 900 + 8, 'clear of the last message (' + quiet.lift() + ')');
}
{
  /* A fixed sidebar the full height of the window, with a link the full height of the
     sidebar: a control the badge could never clear is a region, not something the reader is
     aiming at with the one corner the badge covers -- so the badge stays usable. (It used to
     go inert here: visible and dead, which is what the fourth report was.) */
  const r = run({
    build: (body) => {
      const side = under(el('nav', { style: { position: 'fixed' }, rect: rect(1600, 0, 1920, 1080) }), body);
      return [under(el('a', { attrs: { href: '/n' }, rect: rect(1620, 0, 1900, 1080) }), side), side];
    },
  });
  assert.strictEqual(r.kind(), '', 'a control taller than the lift cap is a region, not a control');
  assert.strictEqual(r.toggled.inert, false, 'the badge keeps taking input');
  assert.strictEqual(r.toggled.away, false, 'and stays visible');
  assert.strictEqual(r.lift(), 0);
}
{
  /* But a page-tall IFRAME is still a control: what is inside it cannot be seen from here,
     and a chat embed puts its own send button in exactly this corner. Nothing fits, so this
     is the one shape left that ends inert. */
  const r = run({
    build: (body) => [under(el('iframe', { style: { position: 'fixed' }, rect: rect(1560, 0, 1920, 1080) }), body)],
  });
  assert.strictEqual(r.kind(), 'control', 'a fixed page-tall iframe is still a control');
  assert.strictEqual(r.toggled.inert, true, 'with nowhere to go it stays put and stops taking input');
  assert.strictEqual(r.toggled.away, false, 'but stays visible');
}
{
  /* THE FOURTH REPORT, from the real Twitch DOM on a quiet channel (two messages): under the
     home corner the chat-settings button; 40px up the message field ([tabindex="0"]); and
     every band above that the empty chat scroller, whose closest() focusable ancestor is a
     [tabindex="0"] Layout wrapper the height of the whole column. The document is pinned, so
     that wrapper was an anchored control 700px tall, no candidate could clear it, and the
     badge went inert -- with its panel stuck open, since an inert badge cannot be pressed
     to close it. The wrapper is a region now; the badge lifts clear of the message field
     onto the empty list, and a panel left open when the badge stops taking input is closed. */
  const quiet = (opts) => run(Object.assign({
    docHeight: 1080, htmlOverflow: 'visible', bodyOverflow: 'hidden',
    build: (body) => {
      const column = under(el('section', { rect: rect(1580, 50, 1920, 1080) }), body);
      const wrapper = under(el('div', { attrs: { tabindex: '0' }, rect: rect(1580, 50, 1920, 950) }), column);
      const scroller = under(el('div', { attrs: { 'data-a-target': 'chat-scroller' }, style: { overflowY: 'auto' }, scrollHeight: 637, clientHeight: 637, rect: rect(1580, 60, 1920, 950) }), wrapper);
      const input = under(el('div', { attrs: { tabindex: '0', role: 'textbox', 'data-a-target': 'chat-input' }, rect: rect(1600, 958, 1910, 1010) }), column);
      const row = under(el('div', { rect: rect(1580, 1014, 1920, 1080) }), column);
      const gear = under(el('button', { attrs: { 'data-a-target': 'chat-settings' }, rect: rect(1780, 1020, 1820, 1060) }), row);
      const send = under(el('button', { rect: rect(1830, 1020, 1904, 1060) }), row);
      return [send, gear, row, input, scroller, wrapper, column];
    },
  }, opts || {}));
  const r = quiet();
  assert.strictEqual(r.toggled.inert, false, 'the badge is usable on a quiet Twitch chat');
  assert.strictEqual(r.toggled.away, false);
  assert.strictEqual(r.lift(), 1064 - 958 + 8, 'it sits just clear of the message field, on the empty list (' + r.lift() + ')');
  /* The panel: open when a forced re-check finds nothing fits, it is closed rather than stranded. */
  const stuck = run({
    panelOpen: true,
    build: (body) => [under(el('iframe', { style: { position: 'fixed' }, rect: rect(1560, 0, 1920, 1080) }), body)],
  });
  assert.strictEqual(stuck.toggled.inert, true);
  assert.strictEqual(stuck.panelOpen(), false, 'a panel left open when the badge stops taking input is closed, not stranded');
  const fine = quiet({ panelOpen: true });
  assert.strictEqual(fine.panelOpen(), true, 'and a panel stays open while the badge can still be pressed');
  /* No hopping about. A forced re-check (the stream's play events force one every few
     minutes) used to climb again from scratch, so as chat rows came and went the badge landed
     a little higher or lower each time -- while the reader was aiming at it. The spot it holds
     is tried first: while it is still clear it stays; it comes home when home is clear. */
  const held = quiet();
  assert.strictEqual(held.lift(), 1064 - 958 + 8);
  const input = held.elements.find((n) => n.attrs['data-a-target'] === 'chat-input');
  input.rect = rect(1600, 980, 1910, 1010);   /* the field shrank: a fresh climb would now say 92 */
  held.update(true);
  assert.strictEqual(held.lift(), 1064 - 958 + 8, 'a forced re-check keeps the spot the badge already holds while it is still clear');
  for (const b of held.elements.filter((n) => n.tag === 'button')) b.rect = rect(1600, 1020, 1700, 1060);   /* the buttons moved away from the corner */
  held.update(true);
  assert.strictEqual(held.lift(), 0, 'and it comes home when home is clear again');
}
{
  /* The climb is bounded: a stack of anchored controls taller than the cap still ends inert
     rather than looping, and never costs more than a handful of hit tests. */
  const r = run({
    docHeight: 1080, htmlOverflow: 'hidden',
    build: (body) => {
      const out = [];
      for (let i = 0; i < 30; i++) out.push(under(el('button', { rect: rect(1700, 1064 - (i + 1) * 36, 1910, 1064 - i * 36) }), body));
      return out;
    },
  });
  assert.strictEqual(r.toggled.inert, true, 'a column of buttons taller than the cap: inert, not a runaway climb');
  assert(r.calls.hit <= 3 * 16, 'the climb is bounded (' + r.calls.hit + ' hit tests)');
}
{
  /* The cap: a block that would push the badge past 45% of the screen is not cleared. A fixed
     panel 580px tall, filled with a column of ordinary buttons: the climb reaches the cap
     before it reaches a free spot, and the badge stops rather than floating mid-screen. */
  const r = run({
    build: (body) => {
      const panel = under(el('div', { style: { position: 'fixed' }, rect: rect(1500, 500, 1920, 1080) }), body);
      const out = [];
      for (let y = 1030; y >= 520; y -= 40) out.push(under(el('button', { rect: rect(1520, y, 1900, y + 38) }), panel));
      out.push(panel);
      return out;
    },
  });
  assert.strictEqual(r.toggled.inert, true, 'a tall fixed panel full of controls is not cleared -- the badge would float mid-screen');
  assert.strictEqual(r.lift(), 0);
}
{
  /* Sticky counts as anchored. */
  const r = run({
    build: (body) => {
      const bar = under(el('footer', { style: { position: 'sticky' }, rect: rect(0, 1000, 1920, 1080) }), body);
      return [under(el('button', { rect: rect(1780, 1020, 1900, 1070) }), bar), bar];
    },
  });
  assert.strictEqual(r.kind(), 'control', 'a sticky bar is anchored');
  assert(r.lift() > 0);
}
{
  /* A document that cannot scroll: a short page's footer button stays where it is too. */
  const r = run({
    docHeight: 1080,
    build: (body) => [under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), body)],
  });
  assert.strictEqual(r.kind(), 'control', 'in a document that does not scroll, a control in flow is anchored');
  assert.strictEqual(r.lift(), 42, 'and the badge clears it');
  assert.strictEqual(r.toggled.inert, false);
}
{
  /* The same button on a long page is scrolling content. */
  const r = run({ docHeight: 6000, build: (body) => [under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), body)] });
  assert.strictEqual(r.kind(), '', 'on a page that scrolls, the same button is left to the wheel');
}
{
  /* html{overflow:hidden} pins the document even when its content is tall. */
  const r = run({ docHeight: 6000, htmlOverflow: 'hidden', build: (body) => [under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), body)] });
  assert.strictEqual(r.kind(), 'control', 'overflow:hidden on the root means the page never scrolls');
}
{
  /* Inside the fullscreen element everything is anchored (and fullscreen hides anyway). */
  const r = run({ build: () => [] });
  const fsEl = el('div', { rect: rect(0, 0, 1920, 1080) });
  under(fsEl, r.body);
  const btn = under(el('button', { rect: rect(1800, 1000, 1900, 1060) }), fsEl);
  r.sandbox.document.fullscreenElement = fsEl;
  assert(r.anchor(btn) && r.anchor(btn).top === 0, 'a control inside the fullscreen element is anchored to it');
}

/* ---- only the topmost element decides; the badge\'s own host is skipped ------------------------ */
{
  const r = run({
    build: (body) => {
      const bar = under(el('div', { style: { position: 'fixed' }, rect: rect(0, 900, 1920, 1080) }), body);
      const btn = under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), bar);
      const cover = under(el('div', { rect: rect(1500, 900, 1920, 1080) }), body);
      return [cover, btn, bar];
    },
  });
  assert.strictEqual(r.kind(), '', 'a control behind an opaque element is not the thing the reader is aiming at');
}
{
  const r = run({
    build: (body) => {
      const own = el('span', { insideHost: true, rect: rect(1784, 1024, 1904, 1064) });
      const btn = under(el('button', { style: { position: 'fixed' }, rect: rect(1760, 1030, 1900, 1070) }), body);
      return [own, btn];
    },
  });
  assert.strictEqual(r.kind(), 'control', "the badge's own element must not mask the control underneath it");
}

/* ---- fullscreen, no API, collapsed ------------------------------------------------------------ */
{
  const r = run({ fullscreen: {}, build: (body) => [under(el('div', { rect: rect(0, 0, 1920, 1080) }), body)] });
  assert.strictEqual(r.fs(), true, 'fullscreen is detected');
  assert.strictEqual(r.toggled.away, true, 'and the badge is hidden outright');
  assert.strictEqual(r.toggled.inert, true, 'and inert, so nothing is intercepted either');
}
{
  const r = run({ noApi: true, build: (body) => [under(el('button', { style: { position: 'fixed' }, rect: rect(1760, 1030, 1900, 1070) }), body)] });
  assert.strictEqual(r.kind(), '', 'no elementsFromPoint means no opinion');
  assert.strictEqual(r.toggled.inert, false);
}
{
  const r = run({ rect: rect(0, 0, 0, 0), build: () => [] });
  assert.strictEqual(r.kind(), '', 'a collapsed badge tests nothing');
}

/* ---- nearby sliders keep clearance; inline players allow a bounded lift ------------------- */
{
  /* Spotify: the app does not scroll; the volume slider sits beside the badge's band. */
  const r = run({
    docHeight: 1080, htmlOverflow: 'hidden',
    build: (body) => {
      const bar = under(el('footer', { rect: rect(0, 990, 1920, 1080) }), body);
      return [under(el('input', { attrs: { type: 'range' }, rect: rect(1650, 1030, 1760, 1046) }), bar)];
    },
  });
  assert.strictEqual(r.toggled.away, true, 'a volume slider beside the badge in a pinned app hides it');
  assert.strictEqual(r.toggled.inert, true, 'and stops it taking the pointer');
  /* A scheduled forced recheck runs after the badge has hidden and must not bring it back. */
  r.update(true);
  assert.strictEqual(r.toggled.away, true, 'a hidden badge stays hidden while the slider remains');
}
{
  /* A range input in a form that has scrolled into the corner is not a volume control. */
  const r = run({ docHeight: 6000, build: (body) => [under(el('input', { attrs: { type: 'range' }, rect: rect(1650, 1030, 1760, 1046) }), body)] });
  assert.strictEqual(r.toggled.away, false, 'a slider in scrolling content does not banish the badge');
  assert.strictEqual(r.toggled.inert, false);
}
{
  /* An inline player also needs clearance when it sits beside the badge. */
  const r = run({ docHeight: 6000, build: (body) => [under(el('div', { attrs: { 'data-player': '' }, rect: rect(1300, 700, 1760, 1010) }), body)] });
  assert.strictEqual(r.toggled.away, false, 'a player beside the badge does not hide it');
  assert.strictEqual(r.toggled.inert, false, 'the badge remains usable beside an inline player');
  assert(r.lift() > 0, 'the badge moves clear of the nearby player');
}
{
  /* The reach is asymmetric on purpose: 72px vertically, 32px horizontally. */
  const below = run({ docHeight: 1080, build: (body) => [under(el('input', { attrs: { type: 'range' }, rect: rect(1800, 1070, 1850, 1078) }), body)] });
  assert.strictEqual(below.toggled.away, true, 'a slider just below the badge is inside the same bar');
  const sideways = run({ docHeight: 1080, build: (body) => [under(el('input', { attrs: { type: 'range' }, rect: rect(1700, 1030, 1740, 1046) }), body)] });
  assert.strictEqual(sideways.toggled.away, false, 'a slider 44px to the side is a different part of the page');
}
{
  const r = run({ docHeight: 1080, build: (body) => [under(el('input', { attrs: { type: 'range' }, rect: rect(1800, 1030, 1800, 1030) }), body)] });
  assert.strictEqual(r.toggled.away, false, 'a zero-sized element must not banish the badge');
}
{
  /* A lift candidate that lands beside a slider is refused. */
  const r = run({
    build: (body) => {
      const bar = under(el('div', { style: { position: 'fixed' }, rect: rect(0, 700, 1920, 1080) }), body);
      const btn = under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), bar);
      const slider = under(el('input', { attrs: { type: 'range' }, rect: rect(1650, 1000, 1760, 1016) }), bar);
      return [btn, slider, bar];
    },
  });
  assert.strictEqual(r.toggled.away, true, 'a slider beside the home corner hides the badge before any lift is considered');
}

/* ---- the hover path never drops a lifted badge onto the pointer ---------------------------- */
{
  const bar = { node: null, btn: null };
  const r = run({
    build: (body) => {
      bar.node = under(el('div', { style: { position: 'fixed' }, rect: rect(0, 880, 1920, 1080) }), body);
      bar.btn = under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), bar.node);
      return [bar.btn, bar.node];
    },
  });
  assert.strictEqual(r.lift(), 42, 'lifted above the bar');
  /* The bar is dismissed; the pointer then arrives at the (lifted) badge. */
  r.elements.length = 0;
  r.now.t += 10000;
  r.update(false);
  assert.strictEqual(r.lift(), 42, 'the hover re-check leaves the badge where the pointer is heading');
  assert.strictEqual(r.toggled.inert, false);
  /* A forced check -- resize, fullscreen, a player -- brings it home. */
  r.update(true);
  assert.strictEqual(r.lift(), 0, 'a forced check brings it home');
}
{
  /* Hover path, home still blocked, current spot still free: keep the spot, stay usable. */
  const r = run({
    build: (body) => {
      const bar = under(el('div', { style: { position: 'fixed' }, rect: rect(0, 880, 1920, 1080) }), body);
      return [under(el('button', { rect: rect(1760, 1030, 1900, 1070) }), bar), bar];
    },
  });
  assert.strictEqual(r.lift(), 42);
  r.now.t += 10000;
  r.update(false);
  assert.strictEqual(r.lift(), 42);
  assert.strictEqual(r.toggled.inert, false);
}

/* ---- THE ACCUMULATION BUG: the hover path is cached ------------------------------------------ */
{
  const r = run({ docHeight: 6000, build: (body) => [under(el('input', { attrs: { type: 'range' }, rect: rect(100, 100, 200, 120) }), body)] });
  const afterFirst = r.calls.hit + r.calls.query;
  assert(afterFirst > 0, 'the first check actually measures something');
  for (let i = 0; i < 5; i++) r.update(false);
  assert.strictEqual(r.calls.hit + r.calls.query, afterFirst,
    'repeated hovers must reuse the answer -- this is the accumulation that made crossing the badge repeatedly degrade');
  r.update(true);
  assert(r.calls.hit + r.calls.query > afterFirst, 'a forced check must always recompute');
  const after = r.calls.hit + r.calls.query;
  r.sandbox.window.innerWidth = 1280;
  r.update(false);
  assert(r.calls.hit + r.calls.query > after, 'a changed viewport must invalidate the cached answer');
}

/* ---- the CSS the classes and the lift rely on ------------------------------------------------- */
assert(/\.b\.inert\{pointer-events:none\}/.test(source), 'the inert class must actually remove pointer events');
assert(/\.b\.away\{visibility:hidden;opacity:0;pointer-events:none\}/.test(source),
  'the away class must hide without collapsing the geometry needed by the next check');
assert(/\.b\.away\+\.panel\{display:none\}/.test(source), 'an open badge panel must leave with the badge');
assert(/\.b\{[^}]*pointer-events:auto/.test(source), 'the base rule still takes input when nothing is underneath');
assert(/\.b\{position:fixed;bottom:calc\(16px \+ var\(--rg-lift,0px\)\)/.test(source), 'the badge rides the lift');
assert(/\.panel\{position:fixed;bottom:calc\(52px \+ var\(--rg-lift,0px\)\)/.test(source), 'and so does its panel');
{
  /* The lift changes `bottom`, which is not transitioned: an instant move at a discrete
     event, not a repaint-driving animation in a player's corner. */
  const badgeCss = (source.match(/\.b\{[^}]*\}/) || [''])[0];
  const transition = (badgeCss.match(/transition:[^;}]*/) || [''])[0];
  assert(!/bottom|all/.test(transition), 'the lift must not be animated');
}

/* ---- YouTube: hover previews, and recovering after the player moves -------------------------- */
{
  const preview = (body) => {
    const box = under(el('ytd-video-preview', { attrs: { id: 'video-preview' }, rect: rect(1300, 700, 1920, 1080) }), body);
    return [under(el('div', { attrs: { id: 'player', class: 'player' }, rect: rect(1300, 700, 1920, 1080) }), box), box];
  };
  const tube = run({ host: 'www.youtube.com', build: preview });
  assert.strictEqual(tube.lift(), 0, 'a thumbnail hover preview does not move the badge');
  assert.strictEqual(tube.toggled.inert, false, 'nor stop it taking clicks');
  assert(run({ build: preview }).lift() > 0, 'the preview exception is YouTube only');

  /* The player ends just above the badge and leaves no clear spot within reach. */
  const beside = run({ host: 'www.youtube.com', build: (body) => [under(el('div', { attrs: { 'data-player': '' }, rect: rect(0, 0, 1920, 1000) }), body)] });
  assert.strictEqual(beside.toggled.inert, false, 'a badge beside a player it does not cover stays usable');

  const covered = run({ host: 'www.youtube.com', build: (body) => [under(el('div', { attrs: { 'data-player': '' }, rect: rect(0, 0, 1920, 1080) }), body)] });
  assert.strictEqual(covered.toggled.inert, true, 'a badge over a player that fills the window takes no clicks');
  covered.elements.length = 0;
  covered.update(true);
  assert.strictEqual(covered.toggled.inert, false, 'and takes them again once the player is out of the way');
}

/* ---- THE PERFORMANCE REGRESSION, guarded ------------------------------------------------------- */
const wiringStart = source.indexOf('!badgeEventsBound){');
const wiringEnd = source.indexOf('const NO_BADGE_TYPES=', wiringStart);
assert(wiringStart > 0 && wiringEnd > wiringStart, 'the badge event wiring moved');
const wiring = source.slice(wiringStart, wiringEnd).replace(/\/\*[\s\S]*?\*\//g, '');
for (const forbidden of ['pointermove', 'mousemove', 'pointerover', 'scroll', 'setInterval']) {
  assert(!wiring.includes('"' + forbidden + '"'), 'the badge must not hit-test from ' + forbidden + ' -- it forces layout on every call');
}
assert(wiring.includes('fullscreenchange'), 'entering fullscreen must still re-check');
assert(/"play"/.test(wiring), 'a player starting must still re-check');
assert(/"currententrychange"/.test(wiring) && /"popstate"/.test(wiring),
  'Discord SPA navigation must re-check the chip');
assert(/"click"/.test(wiring) && /"keyup"/.test(wiring),
  'Discord profile popouts must re-check without a route change');
/* Twitch collapses and expands chat without a route change or a resize: the chat column's own
   size is watched, a change forces a re-check, and columns that mount later are picked up by the
   load and route follow-ups. Size, not mutations -- chat mutates on every message. */
assert(/new ResizeObserver\(\(\)=>\{\s*clearTimeout\(twitchChatT\),\s*twitchChatT=setTimeout\(\(\)=>updateBadgeYield\(!0\)/.test(wiring),
  'a change in the Twitch chat column\'s size must force a badge re-check');
assert(/__woHold\(new ResizeObserver/.test(wiring),
  'the Twitch chat observer must be registered with engine teardown');
assert(/twitchChatRo&&__woHold\(twitchChatCleanup\)/.test(wiring),
  'the Twitch chat debounce must be canceled during engine teardown');
assert(/querySelectorAll\(BADGE_TWITCH_CHAT_SELECTOR\)[\s\S]{0,120}twitchChatRo\.observe\(n\)/.test(wiring),
  'the observer must watch the chat columns the yield decision reads');
assert(/setTimeout\(recheckBadge,\s*1500\)/.test(wiring) && /setTimeout\(recheckBadge,1500\),setTimeout\(recheckBadge,4000\)/.test(wiring),
  'load and route follow-ups must pick up a chat column that mounted after them');
assert(/badgeInFullscreen\(\)\|\|\(setTimeout\(recheckBadge,400\)/.test(wiring), 'leaving fullscreen looks again once the page has resized');
assert(/\["scrollend","pause","ended","emptied"\]/.test(wiring) && /recoverBadge=\(\)=>\{[\s\S]{0,200}badgeLift>0\|\|badgeButton\.classList\.contains\("inert"\)/.test(wiring),
  'a displaced badge recovers without a hover, and a badge at home does no work');
assert(/isTrusted!==!0\|\|badgeInFullscreen\(\)\)return/.test(source) && /:host-context\(:fullscreen\) \.b/.test(source),
  'the badge cannot be seen or pressed in fullscreen');
assert(!/MutationObserver/.test(wiring), 'no mutation observer: Twitch chat mutates on every message');
/* The yield block itself adds no observer or timer of its own. */
const yieldCode = source.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, '');
assert(!/MutationObserver|setInterval|setTimeout|requestAnimationFrame|addEventListener|woOn\(/.test(yieldCode),
  'the yield logic is driven only by the discrete events already wired');

/* An SPA fires its route event while the old layout is still mounted, so the forced check measures the
   page being left. An unforced check never lowers the badge (lift<badgeLift is clamped), so without a
   delayed second pass the badge keeps that position on the new page: a lift taken on a Discord server or
   profile followed the badge onto Quests and parked it mid-screen. */
assert(/badgeYieldState\.route!==before&&\(setTimeout\(recheckBadge,\s*\d+\),\s*setTimeout\(recheckBadge,\s*\d+\)\)/.test(source),
  'a route change schedules delayed rechecks once the new layout has mounted');

/* A player needs real clearance and keeps the ratio. Ordinary anchored furniture does not: X stacks
   floating buttons over a sticky rail of links, and every position up to the bound is occupied, so the
   badge climbed ~286px and parked mid-page beside a button. Past the bound the corner belongs to the
   site and the badge stays home, inert. */
assert(/BADGE_CONTROL_LIFT_MAX_PX=\d+/.test(source), 'a pixel bound for non-player lifts is declared');
assert(/limit=player\?\(window\.innerHeight\|\|0\)\*BADGE_LIFT_MAX_RATIO:Math\.min\(\(window\.innerHeight\|\|0\)\*BADGE_LIFT_MAX_RATIO,BADGE_CONTROL_LIFT_MAX_PX\)/.test(source),
  'the climb limit is the ratio for a player and the tighter pixel bound for anything else');
assert(Number(/BADGE_CONTROL_LIFT_MAX_PX=(\d+)/.exec(source)[1]) >= 172,
  'the bound still clears the tallest stacked control this suite exercises');

/* X stacks Grok and Chat in the corner over a sticky rail of links, so every hit test says occupied and
   the climb walks up the page. There it sits above that column instead, still inside the bound. */
assert(/badgeXHost=BADGE_X_HOST_RE\.test/.test(source), 'the X placement is host-gated');
assert(/if\(xUp>0&&xUp<=limit\)\{lift=xUp,inert=!1\}\s*else for\(/.test(source),
  'the X placement is tried first and still respects the lift bound, with the general climb as the fallback');
assert(/b\.width<40\|\|b\.width>96\|\|b\.height<40\|\|b\.height>96/.test(source),
  'only floating-button sized elements count, so a full-width bar is not mistaken for the column');
assert(!/badgeTwitchHost&&badgeYieldState\.route!==before/.test(source),
  'the delayed route recheck is not limited to Twitch; every app host swaps layout after the route event');

{
  /* A long timeline must not push the floating column out of the search. */
  const build = (count) => (body) => {
    const fixed = under(el('div', { style: { position: 'fixed' } }), body);
    const rail = under(el('div', { style: { position: 'sticky' } }), body);
    const column = [rect(1811, 890, 1876, 955), rect(1811, 970, 1876, 1035)].map((box) => under(el('button', { rect: box }), fixed));
    const links = Array.from({ length: 16 }, (_, i) => under(el('a', { attrs: { href: '/t' }, rect: rect(1400, i * 68, 1910, i * 68 + 67) }), rail));
    const feed = Array.from({ length: count }, () => under(el('button', { rect: rect(600, 100, 630, 120) }), body));
    return [...feed, ...column, ...links];
  };
  for (const host of ['x.com', 'twitter.com']) for (const count of [20, 1200]) {
    const r = run({ host, path: '/home', build: build(count) });
    assert.strictEqual(r.toggled.inert, false, host + ' badge is usable with ' + count + ' timeline buttons');
    assert.strictEqual(BADGE_RECT.bottom - r.lift(), 882, host + ' badge sits above the column with ' + count + ' timeline buttons');
  }
}

{
  /* X on 2026-12-25: a 52px button starting just right of the badge's middle, with nothing else behind the badge. */
  const mid = (BADGE_RECT.left + BADGE_RECT.right) / 2, left = mid + 1.5;
  for (const host of ['x.com', 'example.com']) {
    const r = run({ host, path: '/home', build: (body) => {
      const fixed = under(el('div', { style: { position: 'fixed' } }), body);
      return [118, 54].map((up) => under(el('button', { rect: rect(left, BADGE_RECT.bottom - up, left + 52, BADGE_RECT.bottom - up + 48) }), fixed));
    } });
    assert.strictEqual(r.toggled.inert, false, host + ': the badge stays usable beside a small floating button');
    assert(r.lift() > 0, host + ': a round button between the middle and the corner still moves the badge');
  }
}

console.log('badge yield tests passed');
