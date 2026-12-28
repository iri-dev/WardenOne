/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* The subscription reminder tool: the form, the saved list and the card shown when a charge is close. */

(() => {
  const at = (id) => document.getElementById(id);
  const date = at('sub-date');
  if (!date) return;
  let other = false;
  /* What the open page says about a charge, and which saved one the form is showing. */
  let page = null;
  let tabId = 0;
  let editing = '';
  let trial = true;
  let busy = false;
  let again = false;
  let fills = 0;
  let problem = '';
  let saving = '';
  let ready = false;
  const make = (tag, words, className) => { const el = document.createElement(tag); if (words) el.textContent = words; if (className) el.className = className; return el; };
  /* The sentences are English, so the day names in them are too. */
  const english = /^en\b/.test(navigator.language) ? navigator.language : 'en-GB';
  const pad = (n) => String(n).padStart(2, '0');
  const dayIn = (days) => { const day = new Date(); day.setDate(day.getDate() + days); return day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate()); };
  const noon = (text) => new Date(text + 'T12:00:00');
  const daysTo = (text) => Math.round((noon(text) - noon(dayIn(0))) / 86400000);
  const say = (text) => noon(text).toLocaleDateString(english, Object.assign({ weekday: 'long', day: 'numeric', month: 'long' }, daysTo(text) < 300 ? {} : { year: 'numeric' }));
  const soon = (text) => { const left = daysTo(text); return left === 0 ? 'today' : left === 1 ? 'tomorrow' : 'on ' + noon(text).toLocaleDateString(english, { weekday: 'long' }); };
  const nameOf = (item) => item.name || item.host.charAt(0).toUpperCase() + item.host.slice(1);
  const cost = (item) => (item.price ? item.price + { month: ' a month', year: ' a year', once: '' }[item.every] : '');
  /* A price in two parts: the number, and how its currency is written, with 0 where the number goes. */
  const splitPrice = (price) => {
    const parts = /^(\D*)(\d[\d.,' \u00a0\u202f]*?)(\D*)$/.exec(String(price || '').trim());
    const sign = parts && (parts[1] || parts[3]).trim();
    return sign && /^(?=.*[\p{L}\p{Sc}])[^\s\d/]{1,4}$/u.test(sign) ? { number: parts[2], sign, form: parts[1] + '0' + parts[3] } : null;
  };
  const joinPrice = (number, form) => (form && /^\d[\d.,' \u00a0\u202f]*$/.test(number.trim()) ? form.replace('0', () => number.trim()) : number.trim());
  const lastCurrency = (list) => list.slice().sort((a, b) => (b.at || 0) - (a.at || 0)).map((item) => splitPrice(item.price)).find(Boolean) || null;
  /* A currency typed by hand moves into the menu, and joins it if it was not there. */
  const showCurrency = (parts) => {
    const menu = at('sub-currency');
    let option = [...menu.options].find((one) => one.text === parts.sign);
    if (!option) { option = make('option', parts.sign); menu.append(option); }
    option.value = parts.form;
    option.selected = true;
  };
  let host = '';
  let site = '';
  let items = [];
  const unfolded = new Set();

  const ask = (msg) => new Promise((resolve) => {
    chrome.runtime.sendMessage(Object.assign({ kind: 'subscriptions' }, msg), (reply) => { void chrome.runtime.lastError; if (reply && Array.isArray(reply.items)) { items = reply.items; draw(); } resolve(reply || {}); });
  });
  const open = (item) => chrome.tabs.create({ url: 'https://' + item.host + '/' });
  const pill = (words, run, className) => { const el = make('button', words, 'sub-pill' + (className || '')); el.type = 'button'; el.addEventListener('click', () => run(el)); return el; };
  /* Removing takes a second press, so a slip does not lose a reminder. */
  const remove = (item) => pill('Remove', (el) => { if (el.dataset.sure) void ask({ action: 'cancelled', id: item.id }); else { el.dataset.sure = '1'; el.textContent = 'Press again to remove'; } });

  function describe(item) {
    const past = daysTo(item.date) < 0;
    if (item.trial) return (past ? 'Trial ended ' : 'Trial ends ') + say(item.date);
    if (item.every === 'once') return (past ? 'Was due ' : 'Charges you once, on ') + say(item.date);
    return item.every === 'month' ? 'Renews every month, next on ' + say(item.date) : 'Renews ' + say(item.date);
  }

  function listRow(item) {
    const row = make('div', '', 'sub-row');
    const top = make('div', '', 'sub-top');
    top.append(make('b', nameOf(item)), make('span', cost(item) || 'No price saved'));
    const pills = make('div', '', 'sub-pills');
    if (item.host) pills.append(pill('Open site', () => open(item)));
    pills.append(pill('Edit', () => { at('sub-list-found').hidden = true; at('sub-form').hidden = false; fill(item); at('sub-tool').open = true; at('sub-tool').scrollIntoView({ block: 'nearest' }); at('sub-name').focus(); }), remove(item));
    if (!item.remindAt && !item.due) pills.append(pill('Remind me next time', () => ask({ action: 'again', id: item.id })));
    row.append(top, make('div', describe(item), 'desc'), pills);
    return row;
  }

  /* After the site has been opened to cancel, the card asks how that went. */
  function dueCard(item) {
    const left = daysTo(item.date);
    const card = make('section', '', 'sub-due');
    const top = make('button', '', 'sub-due-open');
    top.type = 'button';
    const [mark, arrow] = at('sub-icon').content.cloneNode(true).children;
    const words = make('span', '', 'site-card-main');
    const pills = make('div', '', 'sub-pills');
    const keep = pill('Keep it', () => ask({ action: 'keep', id: item.id }));
    const later = left > 0 ? [pill(item.opened ? 'Not yet' : 'Tomorrow', () => ask({ action: 'later', id: item.id }))] : [];
    const paid = item.price ? ' ' + item.price : '';
    const detail = item.opened ? 'Did you cancel it? ' + (left < 0 ? 'It was due ' + say(item.date) : 'It charges you ' + soon(item.date)) : left < 0 ? 'Was due to charge you' + paid : 'Charges you' + paid + ' ' + soon(item.date);
    words.append(make('span', nameOf(item), 'site-card-host'), make('span', detail, 'site-card-detail'));
    if (item.opened || !item.host) {
      pills.append(pill('Yes, cancelled', () => ask({ action: 'cancelled', id: item.id }), ' is-main'), ...later, keep);
    } else {
      pills.append(pill('Open site', async () => { await ask({ action: 'opened', id: item.id }); open(item); }, ' is-main'), keep, ...later);
    }
    const fold = () => { pills.hidden = !unfolded.has(item.id); top.setAttribute('aria-expanded', String(!pills.hidden)); };
    top.addEventListener('click', () => { if (!unfolded.delete(item.id)) unfolded.add(item.id); fold(); });
    fold();
    pills.addEventListener('click', () => { pills.inert = true; });
    top.append(mark, words, arrow);
    card.append(top, pills);
    return card;
  }

  const soonOr = (text) => (daysTo(text) < 2 ? soon(text) : 'on ' + say(text));
  const mine = () => items.find((item) => item.id === editing);

  /* The form shows what is saved, so there is nothing to confirm. */
  function drawForm() {
    const saved = mine();
    const day = saving || (saved ? saved.date : '');
    const said = page && page.one && page.one.date || '';
    const found = !saved || saved.date === said ? said : '';
    const preset = found && found === day ? 0 : [7, 14, 30].find((days) => dayIn(days) === day);
    const custom = other || !!(day && !preset && found !== day);
    document.querySelectorAll('#sub-days button').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.days ? !other && Number(el.dataset.days) === preset : el === at('sub-other') ? custom : !other && day === found)));
    at('sub-found').hidden = !found;
    /* A date from the page takes the place of the usual guesses. */
    document.querySelectorAll('#sub-days [data-days]').forEach((el) => { el.hidden = !!found; });
    at('sub-other').textContent = found ? 'Another day' : 'Other';
    if (found) at('sub-found').textContent = noon(found).toLocaleDateString(english, { day: 'numeric', month: 'long' });
    at('sub-new').hidden = !saved;
    date.hidden = !custom;
    if (day && !other) date.value = day;
    const when = saved && saved.remindAt ? new Date(saved.remindAt) : null;
    const on = when && when.getFullYear() + '-' + pad(when.getMonth() + 1) + '-' + pad(when.getDate());
    at('sub-note').textContent = problem || (saving ? 'Saving' : !saved ? '' : when ? 'Saved. I\'ll remind you ' + (daysTo(on) < 1 ? 'later today.' : 'on ' + say(on) + '.') : 'Saved, with no reminder set.');
    if (saved) at('sub-desc').textContent = 'Change anything here and it saves by itself.';
  }

  /* Puts a saved one in the form, or empties it for a new one. */
  function fill(item) {
    fills++;
    again = false;
    saving = problem = '';
    editing = item ? item.id : '';
    trial = item ? item.trial : true;
    other = false;
    host = item ? item.host : site;
    const one = item ? null : page && page.one;
    const parts = splitPrice((item || one || {}).price);
    const currency = parts || lastCurrency(items);
    if (currency) showCurrency(currency);
    at('sub-price').value = parts ? parts.number : item ? item.price : '';
    at('sub-every').value = (item || one || { every: 'month' }).every;
    at('sub-name').value = item ? nameOf(item) : (one && one.name) || (page && page.site) || (host ? nameOf({ host }) : '');
    date.value = item ? item.date : '';
    const plan = one && one.price ? one.price + { month: ' a month', year: ' a year' }[one.every] : '';
    at('sub-desc').textContent = one && one.length ? 'This page mentions a free trial' + (plan ? ', then ' + plan : '') + '. If you started it today, it ends ' + soonOr(one.date) + '. Press the date to save it.'
      : one && one.date ? 'This page says ' + (plan ? plan + ', ' : '') + (one.trial ? 'and the trial ends ' : 'and it renews ') + soonOr(one.date) + '. Press the date to save it.'
      : plan ? 'This page says ' + plan + '. Pick when it charges you.'
      : host ? 'Started a free trial on ' + host + '? Pick when it ends.' : 'Name it, then pick when it charges you.';
    drawForm();
  }

  /* A page can list several, like an account page. Nothing is saved until you say so. */
  function drawFound() {
    const box = at('sub-list-found');
    const known = (one) => items.some((item) => item.host === site && item.date === one.date && nameOf(item).toLowerCase() === one.name.toLowerCase());
    const fresh = page ? page.list.filter((one) => !known(one)) : [];
    const byHand = () => { box.hidden = true; at('sub-form').hidden = false; fill(null); at('sub-name').value = ''; at('sub-name').focus(); };
    if (!page || !page.list.length) return;
    box.hidden = false;
    at('sub-form').hidden = true;
    const pills = make('div', '', 'sub-pills');
    const rows = fresh.map((one) => {
      const row = make('label', '', 'sub-tick');
      const tick = make('input');
      tick.type = 'checkbox';
      tick.checked = true;
      const words = make('span', one.name);
      words.append(make('span', (one.price ? cost(one) + ', ' : '') + (one.trial ? 'trial ends ' : 'renews ') + say(one.date), 'desc'));
      row.append(tick, words);
      return row;
    });
    const picked = () => fresh.filter((one, i) => rows[i].firstChild.checked);
    const add = pill('', async () => {
      pills.inert = true;
      const used = new Map();
      const wanted = picked().map((one) => { const times = (used.get(one.name) || 0) + 1; used.set(one.name, times); return times > 1 ? Object.assign({}, one, { name: one.name + ' ' + times }) : one; });
      const reply = await ask({ action: 'save', items: wanted.map((one) => Object.assign({ host: site }, one)) });
      at('sub-desc').textContent = reply.ok ? 'Added ' + wanted.length + '. I\'ll remind you two days before each one.' : 'Not all of them could be saved. My subscriptions shows the ones that were.';
      box.replaceChildren(pill('Add one by hand', byHand));
    }, ' is-main');
    const count = () => { add.textContent = 'Add ' + picked().length; add.disabled = !picked().length; };
    rows.forEach((row) => row.addEventListener('change', count));
    count();
    if (fresh.length) pills.append(add);
    pills.append(pill(fresh.length ? 'Add one by hand' : 'Add another', byHand));
    at('sub-desc').textContent = fresh.length ? 'I found ' + (fresh.length === 1 ? 'one' : fresh.length) + ' on this page. Untick any you don\'t want.' : 'Everything listed on this page is already saved.';
    box.replaceChildren(...rows, pills);
  }

  /* The page is read once, when the tool is opened, and only its answer comes back. */
  function readPage() {
    if (!host || !tabId) return;
    chrome.scripting.executeScript({ target: { tabId }, files: ['subscription-reader.js'] }, (found) => {
      void chrome.runtime.lastError;
      page = found && found[0] && found[0].result || null;
      if (!page) return;
      if (page.list.length) drawFound();
      else if (!editing && !saving && !at('sub-form').contains(document.activeElement)) fill(null);
    });
  }

  /* One save at a time: the first one gives a new entry its id, and the rest change that entry. */
  async function save() {
    const left = date.value ? daysTo(date.value) : 0;
    if (at('sub-form').hidden || left < 1 || left > 1100) return;
    if (!ready) { saving = date.value; drawForm(); return; }
    const name = at('sub-name').value.trim();
    const others = items.filter((item) => item.id !== editing && item.host === host);
    const taken = name && others.some((item) => nameOf(item).toLowerCase() === name.toLowerCase());
    problem = taken ? 'You already have one called ' + name + '. Give this one another name.' : !name && (!host || others.length) ? 'Give it a name first.' : '';
    if (problem) { drawForm(); return; }
    other = false;
    saving = date.value;
    drawForm();
    again = true;
    if (busy) return;
    busy = true;
    let reply = {};
    while (again) {
      again = false;
      const filled = fills;
      reply = await ask({ action: 'save', id: editing, host, name: at('sub-name').value, trial, date: date.value, price: joinPrice(at('sub-price').value, at('sub-currency').value), every: at('sub-every').value });
      if (reply.id && filled === fills) editing = reply.id;
    }
    busy = false;
    saving = '';
    if (!reply.ok) problem = 'That could not be saved. Please try again.';
    drawForm();
  }

  function draw() {
    at('sub-due').replaceChildren(...items.filter((item) => item.due).map(dueCard));
    at('sub-list').replaceChildren(...items.map(listRow));
    at('sub-saved').hidden = !items.length;
    at('sub-count').textContent = 'My subscriptions (' + items.length + ')';
    drawForm();
  }

  document.querySelectorAll('#sub-days button:not(#sub-found)').forEach((el) => el.addEventListener('click', () => {
    if (!editing || el.dataset.days) trial = !!el.dataset.days;
    other = !el.dataset.days;
    if (other) { drawForm(); date.focus(); } else { date.value = dayIn(Number(el.dataset.days)); void save(); }
  }));
  at('sub-found').addEventListener('click', () => { other = false; trial = page.one.trial; date.value = page.one.date; void save(); });
  at('sub-new').addEventListener('click', () => { fill(null); at('sub-name').value = ''; at('sub-name').focus(); });
  for (const id of ['sub-name', 'sub-date', 'sub-currency', 'sub-price', 'sub-every']) at(id).addEventListener('input', save);
  at('sub-price').addEventListener('change', (event) => {
    const parts = splitPrice(event.target.value);
    if (parts) { showCurrency(parts); event.target.value = parts.number; }
  });
  /* Picking a symbol with the mouse leads on to the number. Arrow keys stay in the menu. */
  let pressed = false;
  at('sub-currency').addEventListener('pointerdown', () => { pressed = true; });
  at('sub-currency').addEventListener('keydown', () => { pressed = false; });
  at('sub-currency').addEventListener('change', () => { if (pressed) at('sub-price').focus(); });

  date.min = dayIn(1);
  date.max = dayIn(1100);
  chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
    const tab = tabs && tabs[0];
    try { const url = new URL(tab.url); if (/^https?:$/.test(url.protocol) && url.hostname.includes('.')) host = url.hostname.replace(/^www\./, ''); } catch (_) {}
    if (tab && tab.incognito) host = '';
    await ask({ action: 'list' });
    tabId = tab && tab.id;
    site = host;
    at('sub-form').hidden = !!(tab && tab.incognito);
    /* A day picked before the saved list arrived is kept, and saved now. */
    const early = saving && [at('sub-name').value, at('sub-price').value, date.value, trial];
    ready = true;
    fill(items.find((item) => host && item.host === host) || null);
    if (early) {
      if (early[0]) at('sub-name').value = early[0];
      if (early[1]) at('sub-price').value = early[1];
      [date.value, trial] = early.slice(2);
      void save();
    }
    if (at('sub-form').hidden) at('sub-desc').textContent = 'Reminders aren\'t saved from private windows.';
    else if (at('sub-tool').open) readPage();
    else at('sub-tool').addEventListener('toggle', readPage, { once: true });
  });
})();
