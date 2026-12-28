/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* Reminders to cancel a trial or a subscription before it charges. Saved by hand from the popup, on this device only. */

const SUBSCRIPTIONS_KEY = 'wardenone_subscriptions';
const SUBSCRIPTION_ALARM = 'wardenone-subscriptions';
const SUBSCRIPTION_NOTICE = 'wo-subscription';
const SUBSCRIPTION_MAX = 60;
let subscriptionTurn = Promise.resolve();

const subscriptionDayText = (day) => day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');

/* Ten in the morning on that day, by this computer's clock. */
function subscriptionDay(text) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
  if (!parts) return null;
  const day = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 10);
  return subscriptionDayText(day) === text ? day : null;
}

function subscriptionMorning(days) {
  const now = new Date(Date.now());
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 10);
}

const subscriptionDaysLeft = (text) => Math.round((subscriptionDay(text) - subscriptionMorning(0)) / 86400000);

/* Two days before, or as early as a closer date allows. */
function subscriptionRemindAt(text) {
  const left = subscriptionDaysLeft(text);
  return left < 2 ? Date.now() + 3600000 : subscriptionMorning(left - Math.min(2, left - 1)).getTime();
}

/* The first charge after today. A charge on the 31st falls on the last day of a shorter month. */
function subscriptionNextCharge(item) {
  const from = subscriptionDay(item.date);
  const step = item.every === 'year' ? 12 : 1;
  for (let count = step; count < 2400; count += step) {
    const last = new Date(from.getFullYear(), from.getMonth() + count + 1, 0).getDate();
    const text = subscriptionDayText(new Date(from.getFullYear(), from.getMonth() + count, Math.min(item.day, last)));
    if (subscriptionDaysLeft(text) > 0) return text;
  }
  return item.date;
}

function subscriptionChange(item, action) {
  if (action === 'again') return Object.assign(item, { remindAt: subscriptionRemindAt(item.date) });
  /* The rest answer a reminder that is showing, so a second press does nothing. */
  if (!item.due) return item;
  if (action === 'later') return Object.assign(item, { due: false, opened: false, remindAt: subscriptionMorning(1).getTime() });
  if (action === 'opened') return Object.assign(item, { opened: true });
  if (action !== 'keep') return item;
  if (item.every === 'once') return null;
  item.date = subscriptionNextCharge(item);
  /* A yearly charge is easy to forget. A monthly one would only nag. */
  return Object.assign(item, { trial: false, due: false, opened: false, remindAt: item.every === 'year' ? subscriptionRemindAt(item.date) : 0 });
}

const subscriptionWords = (value, max) => String(value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);

/* It needs a site or a name. A site can have several, told apart by name. */
function subscriptionSaved(msg, items) {
  const host = String(msg.host || '').toLowerCase().replace(/^www\./, '');
  const name = subscriptionWords(msg.name, 40);
  const date = String(msg.date || '');
  if ((host ? !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) || host.length > 253 : !name) || !subscriptionDay(date)) return null;
  const left = subscriptionDaysLeft(date);
  if (left < 1 || left > 1100) return null;
  const same = (item) => item.host === host && String(item.name || '').toLowerCase() === name.toLowerCase();
  const old = items.find((item) => item.id === msg.id) || items.find(same);
  let id = old ? old.id : name ? host + '|' + name.toLowerCase() : host;
  while (!old && items.some((item) => item.id === id)) id += '~';
  return { id, host, name, date, day: subscriptionDay(date).getDate(), price: subscriptionWords(msg.price, 24),
    every: ['month', 'year', 'once'].includes(msg.every) ? msg.every : 'month', trial: msg.trial !== false, due: false, remindAt: subscriptionRemindAt(date), at: Date.now() };
}

/* Applies one change, then sets off whatever is due and books the next wake up. */
async function subscriptionStep(msg) {
  const stored = (await localGet(SUBSCRIPTIONS_KEY))[SUBSCRIPTIONS_KEY];
  let items = (Array.isArray(stored) ? stored : []).filter((item) => item && subscriptionDay(item.date));
  const before = JSON.stringify(stored || []);
  let ok = true;
  let id = '';
  if (msg.action === 'save') {
    const wanted = Array.isArray(msg.items) ? msg.items.slice(0, SUBSCRIPTION_MAX) : [msg];
    for (const one of wanted) {
      const saved = subscriptionSaved(one || {}, items);
      const fits = !!saved && (items.length < SUBSCRIPTION_MAX || items.some((item) => item.id === saved.id));
      if (!fits) { ok = false; continue; }
      const old = items.find((item) => item.id === saved.id && item.date === saved.date);
      /* A new price does not restart a reminder that was already answered. */
      if (old) for (const key of ['trial', 'due', 'opened', 'remindAt', 'day']) saved[key] = old[key];
      items = items.filter((item) => item.id !== saved.id).concat(saved);
      id = saved.id;
    }
  } else if (msg.action === 'cancelled') items = items.filter((item) => item.id !== msg.id);
  else items = items.map((item) => (item.id === msg.id ? subscriptionChange(item, msg.action) : item)).filter(Boolean);
  let ring = false;
  for (const item of items) {
    if (item.remindAt && item.remindAt <= Date.now()) {
      ring = item.due = true;
      item.remindAt = subscriptionDaysLeft(item.date) > 0 ? subscriptionMorning(1).getTime() : 0;
    } else if (!item.due && !item.remindAt && item.every !== 'once' && subscriptionDaysLeft(item.date) < 0) item.date = subscriptionNextCharge(item);
  }
  items.sort((a, b) => a.date.localeCompare(b.date));
  if (JSON.stringify(items) !== before) await localSet({ [SUBSCRIPTIONS_KEY]: items });
  const next = items.map((item) => item.remindAt).filter(Boolean).sort((a, b) => a - b)[0];
  if (next) chrome.alarms.create(SUBSCRIPTION_ALARM, { when: Math.max(next, Date.now() + 30000) });
  else chrome.alarms.clear(SUBSCRIPTION_ALARM);
  /* The notice can show on a lock screen, so it names nothing. The popup has the details. */
  if (ring) await showWardenSystemNotification(SUBSCRIPTION_NOTICE, { priority: 1 }, 'subscription_reminder').catch(() => {});
  return { ok, id, items };
}

function handleSubscriptions(msg) {
  const run = subscriptionTurn.then(() => subscriptionStep(msg || {}));
  subscriptionTurn = run.catch(() => {});
  return run;
}

async function openSubscriptionReminder() {
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    await chrome.windows.update(win.id, { focused: true });
    await chrome.action.openPopup({ windowId: win.id });
  } catch (_) { chrome.tabs.create({ url: chrome.runtime.getURL('popup.html') }); }
}

const wakeSubscriptions = () => { handleSubscriptions().catch(() => {}); };
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === SUBSCRIPTION_ALARM) wakeSubscriptions(); });
chrome.runtime.onStartup.addListener(wakeSubscriptions);
chrome.runtime.onInstalled.addListener(wakeSubscriptions);
chrome.notifications.onClicked.addListener((id) => {
  if (id !== SUBSCRIPTION_NOTICE) return;
  chrome.notifications.clear(id);
  void openSubscriptionReminder();
});
