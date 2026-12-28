/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
'use strict';

/* What the open page says about a charge. It runs inside the page, only when the reminder tool is opened or a trial is
   started, and sends nothing anywhere. It leaves out whatever the page does not make plain. */
(() => {
  const DUE = /renew|next (?:payment|billing|charge|bill|invoice)|billing date|bills? on|trial (?:ends|expires|until|period ends)|verl\u00e4nger|n\u00e4chste \p{L}*(?:zahlung|abbuchung|rechnung)|od[nm]aw|odnow|nast\u0119pn\p{L}* (?:p\u0142atno|op\u0142at)|renouvel|prochain\p{L}* (?:paiement|factur|pr\u00e9l)|renuev|pr\u00f3xim\p{L}* (?:pago|cobro|pagamento)|diperpanjang|(?:pembayaran|penagihan) berikutnya|rinnov|prossimo pagamento|verleng|volgende betaling/iu;
  const LAST = /last (?:payment|charge|billed)|letzte zahlung|ostatnia p\u0142atno/i;
  const TRIAL = /trial|testphase|probe(?:zeit|abo)|pr\u00f3bn|essai|prueba|uji coba|prova|proef/i;
  const OVER = /^(?:status:? ?)?(?:cancell?ed|inactive|expired|ended|gek\u00fcndigt|anulowan|r\u00e9sili|cancelad)/i;
  const PLAIN = /^(?:manage|cancel|view|edit|see|change|update|details|active|monthly|yearly|annual|subscriptions?|memberships?|plan|status|price|total|auto.?renew|pay|more|resume|pause|your|my)(?!\p{L})/iu;
  const MONTH = '(?:months?|mo|monthly|monat|monatlich|mies(?:i\u0105c|i\u0119cznie|\\.)?|mois|mes|m\u00eas|bulan|mese|maand)(?!\\p{L})';
  const YEAR = '(?:years?|yr|yearly|annually|annual|jahr|j\u00e4hrlich|rok|rocznie|an|a\u00f1o|ano|tahun|anno|jaar)(?!\\p{L})';
  const SIGN = '(?:US\\$|CA\\$|A\\$|R\\$|\\p{Sc}|CHF|Rp|RM|USD|EUR|GBP|PLN|IDR|CAD|AUD|INR|z\u0142|kr|K\u010d|Ft|lei)';
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const text = (day) => day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate());
  const linesOf = (el) => String(el.innerText || '').slice(0, 200000).split(/[\n\t]+|(?<!\d)[.!?]\s+(?=\p{Lu})/u).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);

  const months = new Map();
  for (const lang of ['en', document.documentElement.lang]) {
    for (let m = 0; m < 12; m++) {
      for (const style of [{ month: 'long' }, { month: 'short' }, { day: 'numeric', month: 'long' }, { day: 'numeric', month: 'short' }]) {
        try {
          const part = new Intl.DateTimeFormat(lang || 'en', style).formatToParts(new Date(2027, m, 9)).find((one) => one.type === 'month');
          const word = part.value.toLowerCase().replace(/\.$/, '');
          if (/^\p{L}+$/u.test(word)) months.set(word, m);
        } catch (_) {}
      }
    }
  }
  months.set('sept', 8);
  /* 03/04 could be March or April, so a date like that is left alone. */
  const dayIn = (line) => {
    const real = (y, m, d) => { const day = new Date(y, m, d); return day.getMonth() === m && day.getDate() === d ? day : null; };
    const near = (y, m, d) => (y ? real(Number(y), m, d) : real(today.getFullYear(), m, d) >= today ? real(today.getFullYear(), m, d) : real(today.getFullYear() + 1, m, d));
    let hit = /(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/.exec(line);
    if (hit) return real(Number(hit[1]), hit[2] - 1, Number(hit[3]));
    hit = /(?<!\d)(\d{1,2})([./])(\d{1,2})\2(20\d\d)(?!\d)/.exec(line);
    if (hit) {
      const [a, b] = [Number(hit[1]), Number(hit[3])];
      if (hit[2] === '.' || a > 12 || a === b) return real(Number(hit[4]), b - 1, a);
      return b > 12 ? real(Number(hit[4]), a - 1, b) : null;
    }
    const low = line.toLowerCase();
    for (const one of low.matchAll(/(?<![\d.,])(\d{1,2})(?:st|nd|rd|th|\.)? (?:de |of )?(\p{L}+)\.?,?(?: de)?(?: (20\d\d))?(?!\d)/gu)) if (months.has(one[2])) return near(one[3], months.get(one[2]), Number(one[1]));
    for (const one of low.matchAll(/(\p{L}+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (20\d\d))?(?!\d)/gu)) if (months.has(one[1])) return near(one[3], months.get(one[1]), Number(one[2]));
    return null;
  };
  const periodOf = (words) => {
    const [month, year] = [MONTH, YEAR].map((one) => new RegExp('(?<!\\p{L})' + one, 'iu').test(words));
    return month === year ? '' : month ? 'month' : 'year';
  };
  /* Every price, with how often it is paid when the page says so right after it. */
  const pricesIn = (lines) => {
    const all = lines.join(' \n ');
    const found = new Map();
    for (const one of all.matchAll(new RegExp('(?<![\\p{L}\\d])(?:' + SIGN + ' ?\\d[\\d.,]*|\\d[\\d.,]* ?' + SIGN + '(?!\\p{L}))', 'giu'))) {
      const price = one[0].replace(/[.,]+$/, '').trim();
      if (!/[1-9]/.test(price) || price.length > 24) continue;
      const after = all.slice(one.index + one[0].length, one.index + one[0].length + 30).replace(/\s+/g, ' ');
      const every = new RegExp('^ ?(?:/|per|each|every|a|pro|im|za|par|al|por|al|o)? ?' + MONTH, 'iu').test(after) ? 'month' : new RegExp('^ ?(?:/|per|each|every|a|pro|im|za|par|al|por|o)? ?' + YEAR, 'iu').test(after) ? 'year' : '';
      if (!found.get(price)) found.set(price, every);
    }
    const list = [...found].map(([price, every]) => ({ price, every }));
    const regular = list.filter((one) => one.every);
    return regular.length ? regular : list;
  };
  /* The day it charges next: on the line that says so, or alone on the line below. */
  const dueIn = (lines) => {
    for (const [word, past] of [[DUE, false], [LAST, true]]) {
      for (let i = 0; i < lines.length; i++) {
        if (!word.test(lines[i])) continue;
        let day = dayIn(lines[i]);
        if (!day && lines[i + 1] && lines[i + 1].length < 32 && !LAST.test(lines[i + 1])) day = dayIn(lines[i + 1]);
        if (!day) continue;
        const step = { month: 1, year: 12 }[past ? periodOf(lines.join(' ')) : ''];
        if (past && !step) continue;
        for (let count = step; past && day <= today && count < 60; count += step) {
          const first = new Date(day.getFullYear(), day.getMonth() + count, 1);
          const next = new Date(first.getFullYear(), first.getMonth(), Math.min(day.getDate(), new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()));
          if (next > today) { day = next; break; }
        }
        if (day > today && day - today < 1100 * 86400000) return { date: text(day), trial: TRIAL.test(lines[i]) };
      }
    }
    return null;
  };
  const nameIn = (lines) => (lines.find((line) => line.length > 1 && line.length <= 60 && /\p{L}{2}/u.test(line) && !DUE.test(line) && !LAST.test(line) && !OVER.test(line) && !PLAIN.test(line) && !TRIAL.test(line) && !dayIn(line) && !pricesIn([line]).length) || '').slice(0, 40);
  const itemIn = (el) => {
    const lines = linesOf(el);
    const due = dueIn(lines);
    const prices = pricesIn(lines);
    const paid = prices.length === 1 ? prices[0] : { price: '', every: '' };
    return Object.assign({ name: nameIn(lines), price: paid.price, every: paid.every || periodOf(lines.join(' ')) || 'month', clear: !!paid.every, over: lines.some((line) => line.length < 41 && OVER.test(line)) }, due);
  };
  const dated = (el) => !!dueIn(linesOf(el));
  /* The biggest parts of the page that each hold one renewal with its own name. */
  const split = (el, depth) => {
    const kids = depth > 60 ? [] : [...el.children].filter(dated);
    const parts = kids.flatMap((kid) => split(kid, depth + 1)).filter((part) => nameIn(linesOf(part)));
    return parts.length > 1 ? parts : [el];
  };

  const site = document.querySelector('meta[property="og:site_name"]');
  const result = { site: String(site && site.content || '').split(/\s*[:|\u2013\u2014]\s*|\s+-\s+/)[0].trim().slice(0, 40), list: [], one: null };
  const parts = dated(document.body) ? split(document.body, 0) : [];
  if (parts.length > 1) {
    result.list = parts.slice(0, 60).map(itemIn).filter((item) => item.date && !item.over).map(({ name, price, every, date, trial }) => ({ name, price, every, date, trial }));
    return result;
  }
  /* One renewal: the price nearest to it. None: a price or a trial length the whole page agrees on. */
  let region = document.body;
  for (let el = region; el;) {
    if (pricesIn(linesOf(el)).length) region = el;
    const kids = [...el.children].filter(dated);
    el = kids.length === 1 ? kids[0] : null;
  }
  /* A page can sell several plans, so a pressed button is read with the prices around it. */
  const pressed = globalThis.__woTrialPress;
  delete globalThis.__woTrialPress;
  for (let el = pressed && pressed.isConnected ? pressed : null; el; el = el.parentElement) {
    if (pricesIn(linesOf(el)).length) { region = el; break; }
  }
  const one = itemIn(region);
  for (const scope of one.date ? [] : [region, document.body]) {
    const lengths = new Set();
    for (const hit of linesOf(scope).join(' \n ').matchAll(/(?<!\d)(\d{1,3}|one|first)[- ]?(days?|weeks?|months?|tage|dni|jours|d\u00edas|hari)[- ](?:long )?(?:free|trial|kostenlos|za darmo|gratuits?|gratis)(?!\p{L}| (?:returns?|delivery|shipping))|free for (\d{1,3}|one) (days?|weeks?|months?)/giu)) {
      const count = Number(hit[1] || hit[3]) || 1;
      const unit = (hit[2] || hit[4]).toLowerCase();
      const day = /^month/.test(unit) ? new Date(today.getFullYear(), today.getMonth() + count, today.getDate()) : new Date(today.getFullYear(), today.getMonth(), today.getDate() + count * (/^week/.test(unit) ? 7 : 1));
      if (day - today < 400 * 86400000) lengths.add(text(day));
    }
    if (lengths.size === 1) Object.assign(one, { date: [...lengths][0], trial: true, length: true });
    if (lengths.size) break;
  }
  if (one.price && !one.date && !pricesIn(linesOf(document.body))[0].every) one.price = '';
  /* On these the site is not the thing being paid for. */
  one.name = /(?:^|\.)(?:paypal|google|apple|amazon|microsoft)\.[a-z.]+$/.test(location.hostname) && one.date && !one.length ? one.name : '';
  if ((one.date || one.price) && !one.over) result.one = one;
  return result;
})();
