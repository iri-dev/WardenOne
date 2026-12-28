/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Says what a free trial will cost when someone presses to start it, and offers to save a reminder to cancel. The page
   only says that a button was pressed. What is shown and saved is read by WardenOne and waits here for an answer. */

const TRIAL_KEY = 'wardenone_free_trials';
const TRIAL_ANSWER_MS = 30 * 60 * 1000;
/* Starting a trial often opens another page. The card follows it there for this long. */
const TRIAL_FOLLOW_MS = 30 * 1000;
const TRIAL_PRESSED = new Map();
let trialTurn = Promise.resolve();

const trialDay = (day, long) => day.toLocaleDateString(/^en\b/.test(navigator.language) ? navigator.language : 'en-GB', Object.assign({ day: 'numeric', month: 'long' }, long ? { weekday: 'long' } : {}));

async function trialNotes() {
  const notes = Object.assign({}, (await chrome.storage.session.get(TRIAL_KEY))[TRIAL_KEY]);
  for (const id of Object.keys(notes)) if (Date.now() - notes[id].at > TRIAL_ANSWER_MS) delete notes[id];
  return notes;
}

/* One at a time, so two tabs cannot write over each other's notes. */
function handleFreeTrial(sender, msg) {
  const run = trialTurn.then(() => (msg.answer ? answerFreeTrial(sender, msg.answer) : startFreeTrial(sender)));
  trialTurn = run.catch(() => {});
  return run;
}

async function startFreeTrial(sender) {
  const host = urlHost(sender.url || sender.tab.url).replace(/^www\./, '');
  const stored = await localGet('wardenone_config');
  const cfg = Object.assign({}, DEFAULT_CONFIG, (stored && stored.wardenone_config) || {});
  if (cfg.freeTrialWarning !== true || sender.frameId !== 0 || !host || !fakeFileSwitchOn(cfg, 'freeTrialWarning', [host])) return { ok: false };
  const [read] = await chrome.scripting.executeScript({ target: { tabId: sender.tab.id, frameIds: [0] }, files: ['subscription-reader.js'] });
  const page = read && read.result;
  const one = page && page.one;
  const ends = one && one.trial && one.clear && one.price && subscriptionDay(one.date);
  if (!ends) return { ok: true };
  const { items } = await handleSubscriptions({ action: 'list' });
  if (items.some((item) => item.host === host && item.trial && subscriptionDaysLeft(item.date) >= 0)) return { ok: true };
  const why = 'This looks free, but it\'s ' + one.price + (one.every === 'year' ? ' a year' : ' a month') + ' from ' + trialDay(ends) + '.';
  const id = String(sender.tab.id);
  const notes = await trialNotes();
  if (notes[id] && notes[id].no && notes[id].why === why) return { ok: true };
  const save = sender.tab.incognito !== true;
  notes[id] = { at: Date.now(), why, save, item: { host, name: one.name || page.site, price: one.price, every: one.every, date: one.date, trial: true } };
  await chrome.storage.session.set({ [TRIAL_KEY]: notes });
  if (save) queueHistory({ type: 'warned_free_trial', detail: { price: one.price, every: one.every }, url: 'https://' + host, at: Date.now() });
  TRIAL_PRESSED.set(sender.tab.id, Date.now());
  await showFreeTrial(sender.tab.id, notes[id]);
  return { ok: true };
}

async function showFreeTrial(tabId, note) {
  const detail = note.save ? { why: note.why, save: true } : { why: note.why, action: 'This is a private window, so I won\'t save it.' };
  for (const wait of [0, 700, 1500]) {
    if (wait) await new Promise((done) => setTimeout(done, wait));
    try { if ((await chrome.tabs.sendMessage(tabId, { kind: 'wo-blocked-action', type: 'warned_free_trial', detail }, { frameId: 0 })).ok) return; } catch (_) {}
  }
}

async function answerFreeTrial(sender, answer) {
  const id = String(sender.tab.id);
  const notes = await trialNotes();
  const note = notes[id];
  TRIAL_PRESSED.delete(sender.tab.id);
  if (!note || !note.save || note.no) return { ok: false, said: 'That one has gone. You can add it from WardenOne\'s popup.' };
  if (answer === 'save') delete notes[id];
  else note.no = true;
  await chrome.storage.session.set({ [TRIAL_KEY]: notes });
  if (answer !== 'save') return { ok: true, said: 'OK, I won\'t save it.' };
  const reply = await handleSubscriptions(Object.assign({ action: 'save' }, note.item));
  const saved = reply.ok && reply.items.find((item) => item.id === reply.id);
  return saved ? { ok: true, said: 'Saved. I\'ll remind you on ' + trialDay(new Date(saved.remindAt), true) + ', so you can cancel in time.' }
    : { ok: false, said: 'That didn\'t save. You can add it from WardenOne\'s popup.' };
}

/* Called when a tab finishes loading. */
function followFreeTrial(tabId) {
  if (!TRIAL_PRESSED.has(tabId)) return;
  if (Date.now() - TRIAL_PRESSED.get(tabId) > TRIAL_FOLLOW_MS) { TRIAL_PRESSED.delete(tabId); return; }
  trialNotes().then((notes) => { const note = notes[String(tabId)]; if (note && !note.no) return showFreeTrial(tabId, note); }).catch(() => {});
}
chrome.tabs.onRemoved.addListener((tabId) => { TRIAL_PRESSED.delete(tabId); });
