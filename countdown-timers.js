/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Remembers when a sale timer said it would end. A page that later names a later end, before the first one came, has a
   timer that is not a real deadline. Kept in memory only and gone when the browser closes. */

const COUNTDOWN_KEY = 'wardenone_countdowns';
const COUNTDOWN_MOVED_MS = 45 * 1000;
const COUNTDOWN_LOG_MS = 12 * 60 * 60 * 1000;
let countdownTurn = Promise.resolve();

/* One page at a time, so two tabs cannot write over each other's notes. */
function handleCountdowns(sender, msg) {
  const run = countdownTurn.then(() => checkCountdowns(sender, msg));
  countdownTurn = run.catch(() => {});
  return run;
}

async function checkCountdowns(sender, msg) {
  const url = String(sender.url || sender.tab.url || '').split('#')[0];
  const host = urlHost(url);
  const stored = await localGet('wardenone_config');
  const cfg = Object.assign({}, DEFAULT_CONFIG, (stored && stored.wardenone_config) || {});
  if (cfg.fakeCountdowns !== true || !host || !fakeFileSwitchOn(cfg, 'fakeCountdowns', [host])) return { ok: false };
  const now = Date.now();
  const notes = Object.assign({}, (await chrome.storage.session.get(COUNTDOWN_KEY))[COUNTDOWN_KEY]);
  const moved = [];
  for (const timer of (Array.isArray(msg.timers) ? msg.timers : []).slice(0, 5)) {
    const left = Number(timer && timer.left);
    const words = String((timer && timer.words) || '').slice(0, 160);
    if (!(left >= 5000 && left <= 30 * 86400000) || !words) continue;
    const key = (sender.tab.incognito ? 'private ' : '') + url.slice(0, 600) + ' ' + words;
    const ends = now + left;
    const before = notes[key];
    if (!before || before.ends <= now) { notes[key] = { ends, at: now }; continue; }
    /* A ticket or basket that is truly held gets a new end when it is filled again, so only a reload proves those. */
    if (ends - before.ends < COUNTDOWN_MOVED_MS || (timer.held === true && msg.reloaded !== true)) continue;
    moved.push({ words, was: before.ends, ends });
    if (!sender.tab.incognito && now - (before.logged || 0) > COUNTDOWN_LOG_MS) {
      before.logged = now;
      queueHistory({ type: 'blocked_countdown', detail: { was: before.ends, ends }, url: 'https://' + host, at: now });
    }
  }
  const kept = Object.entries(notes).filter(([, note]) => note.ends > now).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
  await chrome.storage.session.set({ [COUNTDOWN_KEY]: Object.fromEntries(kept) });
  return { ok: true, moved };
}
