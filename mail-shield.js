/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */

/* Mail Shield checks webmail pixels before loading. Gmail proxy URLs can preserve
   the original tracker URL in a fragment that network rules never see. Replace
   declared 1x1 pixels and lazy sources with transparent images; an in-flight
   request may show ERR_ABORTED rather than be prevented. Provider-side proxy
   fetches remain outside the browser's control. */
(() => {
  'use strict';
  const MAIL_SHIELD_VERSION = '1.0.4';
  if (window.__wardenOneMailShieldReadyVersion === MAIL_SHIELD_VERSION) return;
  if (window.__wardenOneMailShieldReadyVersion) {
    try { window.__wardenOneMailShieldDispose?.(); } catch (_) {}
  }
  window.__wardenOneMailShieldVersion = MAIL_SHIELD_VERSION;

  const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const MARK = 'data-wo-mail-shield';

  /* Hosts that proxy remote email images, and how to get back to the original.
     Gmail appends the source after a '#'; the others are matched on shape alone
     because they keep nothing recoverable. */
  const PROXY_HOSTS = /(^|\.)(googleusercontent\.com|mail\.protonmail\.com|proton\.me)$/i;

  /* Senders of open-tracking pixels, by the host that serves them. Deliberately
     short and specific: a long list of "marketing" domains would start eating
     the images people actually want to see. */
  const TRACKER_HOSTS = new RegExp('(^|\\.)(' + [
    'list-manage\\.com', 'mailchimp\\.com', 'mcusercontent\\.com',
    'sendgrid\\.net', 'sendgrid\\.com', 'sparkpostmail\\.com', 'mailgun\\.org',
    'hubspotemail\\.net', 'hs-sites\\.com', 'hubspotlinks\\.com',
    'klaviyomail\\.com', 'iterable\\.com', 'braze\\.com', 'customeriomail\\.com',
    'exct\\.net', 'exacttarget\\.com', 'mailjet\\.com', 'sailthru\\.com',
    'omnisend\\.com', 'convertkit-mail\\.com', 'substackcdn\\.com',
    'mailtrack\\.io', 'bananatag\\.com', 'yesware\\.com', 'streak\\.com',
    'hubspot\\.com', 'getnotify\\.com', 'didtheyreadit\\.com',
    'emltrk\\.com', 'openrateapp\\.com', 'pixel\\.app',
  ].join('|') + ')$', 'i');

  /* Paths that only an open-beacon has. Each needs a query string as well: a
     bare /open on a CDN is a page, not a pixel. */
  const TRACKER_PATH = /(^|\/)(open|o|op|pixel|px|beacon|track|trk|wf\/open|imp|impression|read|seen)(\.(gif|png|jpg|jpeg|webp|aspx|php|ashx))?$/i;
  /* A per-recipient token: this is what makes the pixel identify YOU rather than
     just count opens. */
  const RECIPIENT_TOKEN = /[A-Za-z0-9+/=_-]{24,}/;

  const seen = new WeakSet();
  let removed = 0;
  let proxied = 0;
  let reportTimer = 0;
  let active = false;
  let enabled = false;
  let disposed = false;
  let configGeneration = 0;

  function attrNum(el, name) {
    const raw = el.getAttribute(name);
    if (raw == null) return NaN;
    const n = parseInt(String(raw).replace(/px$/i, ''), 10);
    return Number.isFinite(n) ? n : NaN;
  }

  /* The declared size, not the rendered one. */
  function declaredTiny(img) {
    const w = attrNum(img, 'width');
    const h = attrNum(img, 'height');
    if (Number.isFinite(w) && Number.isFinite(h) && w <= 3 && h <= 3) return true;
    const style = String(img.getAttribute('style') || '');
    const sw = style.match(/(?:^|;)\s*width\s*:\s*(\d+(?:\.\d+)?)px/i);
    const sh = style.match(/(?:^|;)\s*height\s*:\s*(\d+(?:\.\d+)?)px/i);
    if (sw && sh && parseFloat(sw[1]) <= 3 && parseFloat(sh[1]) <= 3) return true;
    return false;
  }

  function declaredHidden(img) {
    const style = String(img.getAttribute('style') || '').toLowerCase();
    return /display\s*:\s*none/.test(style)
      || /visibility\s*:\s*hidden/.test(style)
      || /opacity\s*:\s*0(\s*;|\s*$|\.0)/.test(style);
  }

  /* Gmail keeps the source after a '#'. Everything before it is Google's. */
  function originalUrl(raw) {
    const url = String(raw || '');
    const hash = url.indexOf('#');
    if (hash > 0) {
      const tail = url.slice(hash + 1);
      if (/^https?:\/\/\S+$/i.test(tail)) return tail;
    }
    return url;
  }

  function parse(raw) {
    try { return new URL(String(raw), location.href); } catch (_) { return null; }
  }

  function classify(img) {
    /* Lazy attributes first: the real URL often lives there until the client
       decides to load it, and cleaning only src would be undone a moment later. */
    const currentSrc = img.getAttribute('src') || '';
    const raw = (currentSrc !== PIXEL ? currentSrc : '')
      || img.getAttribute('data-src')
      || img.getAttribute('data-original-src')
      || img.getAttribute('data-lazy-src')
      || currentSrc;
    if (!raw) return null;
    /* Never touch what the page made itself, an attachment, or an inline image:
       none of those reach a third party. Strictly this is already covered by the
       http(s)-only check below -- it is kept because it states the intent at the
       point someone would look for it, and because widening that check later
       should not silently start rewriting attachments. */
    if (/^(data:|blob:|cid:|about:)/i.test(raw)) return null;

    const source = originalUrl(raw);
    const u = parse(source);
    if (!u || !/^https?:$/i.test(u.protocol)) return null;
    const wasProxied = source !== raw;

    if (declaredTiny(img)) return { why: 'a 1x1 image, which no one can see', u, wasProxied };
    if (declaredHidden(img)) return { why: 'an image deliberately hidden from view', u, wasProxied };
    if (TRACKER_HOSTS.test(u.hostname)) return { why: 'served by a known open-tracking service', u, wasProxied };

    const path = u.pathname.replace(/\.[a-z0-9]+$/i, '');
    if (TRACKER_PATH.test(u.pathname) && u.search && RECIPIENT_TOKEN.test(u.search + path)) {
      return { why: 'an open-beacon carrying an identifier for you', u, wasProxied };
    }
    return null;
  }

  function neutralize(img, verdict) {
    if (img.getAttribute(MARK) && img.getAttribute('src') === PIXEL
      && ['data-src', 'data-original-src', 'data-lazy-src'].every((attr) =>
        !img.hasAttribute(attr) || img.getAttribute(attr) === PIXEL)) return false;
    try {
      img.setAttribute(MARK, verdict.wasProxied ? 'proxied' : 'direct');
      /* Order matters: clear the lazy attributes first, or the client swaps the
         real URL back in after we have cleaned src. */
      for (const attr of ['srcset', 'data-src', 'data-original-src', 'data-lazy-src', 'data-srcset']) {
        if (img.hasAttribute(attr)) img.setAttribute(attr, PIXEL);
      }
      img.setAttribute('src', PIXEL);
      /* Same declared size, so a spacer GIF keeps spacing exactly as before. */
      img.setAttribute('alt', img.getAttribute('alt') || '');
      img.title = 'Tracking pixel neutralized by WardenOne — ' + verdict.why;
    } catch (_) { return false; }
    removed++;
    if (verdict.wasProxied) proxied++;
    scheduleReport(verdict);
    return true;
  }

  let lastWhy = '';
  function scheduleReport(verdict) {
    lastWhy = verdict.why;
    if (reportTimer) return;
    reportTimer = setTimeout(() => {
      reportTimer = 0;
      try {
        chrome.runtime.sendMessage({
          kind: 'rg-block',
          type: 'blocked_beacon',
          detail: {
            matched: removed + ' email tracking pixel' + (removed === 1 ? '' : 's'),
            why: 'stopped ' + removed + ' tracking pixel' + (removed === 1 ? '' : 's')
              + ' in webmail — ' + lastWhy
              + (proxied ? ' (' + proxied + ' recovered from behind the provider proxy)' : ''),
          },
        }, () => { void chrome.runtime.lastError; });
      } catch (_) {}
    }, 900);
  }

  function sweep(root) {
    let node = root;
    if (!node || node.nodeType !== 1) return;
    const images = node.tagName === 'IMG' ? [node] : node.querySelectorAll('img');
    for (const img of images) {
      if (seen.has(img) && img.getAttribute('src') === PIXEL
        && ['data-src', 'data-original-src', 'data-lazy-src'].every((attr) =>
          !img.hasAttribute(attr) || img.getAttribute(attr) === PIXEL)) continue;
      seen.add(img);
      const verdict = classify(img);
      if (verdict) neutralize(img, verdict);
    }
  }

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes' && r.target && r.target.tagName === 'IMG') {
        /* The client swapping a lazy URL into src. seen-ness does not apply:
           this is a new URL on an element already looked at. */
        const verdict = classify(r.target);
        if (verdict) neutralize(r.target, verdict);
        continue;
      }
      for (const added of (r.addedNodes || [])) sweep(added);
    }
  });

  function start() {
    if (disposed || !enabled || active) return;
    if (document.documentElement) {
      active = true;
      sweep(document.documentElement);
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'data-src', 'data-original-src', 'data-lazy-src', 'srcset'],
      });
    }
  }

  function setEnabled(wantEnabled) {
    if (disposed) return;
    enabled = wantEnabled === true;
    if (!enabled) {
      active = false;
      observer.disconnect();
      if (reportTimer) { clearTimeout(reportTimer); reportTimer = 0; }
      return;
    }
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  }

  function mailShieldAllowed(cfg) {
    if (!cfg || !(cfg.enabled !== false && cfg.mailTrackingShield !== false)) return false;
    const host = String(location.hostname || '').replace(/^www\./, '').toLowerCase();
    const allow = Array.isArray(cfg.allowlist) ? cfg.allowlist : [];
    for (const entry of allow) {
      const a = String(entry || '').replace(/^www\./, '').toLowerCase();
      if (a && (host === a || host.endsWith('.' + a))) return false;
    }
    const overrides = cfg.siteOverrides && typeof cfg.siteOverrides === 'object' ? cfg.siteOverrides : null;
    if (overrides && host) {
      for (const [pattern, flags] of Object.entries(overrides)) {
        const p = String(pattern || '').replace(/^www\./, '').toLowerCase();
        if (p && (host === p || host.endsWith('.' + p)) && flags && flags.mailTrackingShield === false) return false;
      }
    }
    return true;
  }

  let hasValidConfig = false;
  let configRetryTimer = 0;
  let configRetries = 0;
  function clearConfigRetry() {
    if (configRetryTimer) { clearTimeout(configRetryTimer); configRetryTimer = 0; }
  }
  function scheduleConfigRetry() {
    if (disposed || configRetries >= 3) return;
    clearConfigRetry();
    const delay = [400, 1200, 3000][configRetries++];
    configRetryTimer = setTimeout(() => { configRetryTimer = 0; refreshConfig(true); }, delay);
  }

  function refreshConfig(isRetry) {
    if (!isRetry) { clearConfigRetry(); configRetries = 0; }
    const generation = ++configGeneration;
    askContentConfig(['overrides'], (res) => {
      const err = chrome.runtime.lastError;
      if (disposed || generation !== configGeneration) return;
      if (err || !res || res.ok === false || !res.overrides) {
        if (!hasValidConfig) setEnabled(false);
        scheduleConfigRetry();
        return;
      }
      hasValidConfig = true;
      clearConfigRetry();
      configRetries = 0;
      const cfg = (res && res.overrides) || {};
      setEnabled(mailShieldAllowed(cfg));
    });
  }

  const onMessage = (msg) => {
    if (!msg || disposed) return;
    if (msg.kind === 'mail-shield-state') {
      configGeneration++;
      hasValidConfig = true;
      clearConfigRetry();
      configRetries = 0;
      setEnabled(msg.enabled === true);
    } else if (msg.kind === 'config-update' && msg.overrides) {
      configGeneration++;
      hasValidConfig = true;
      clearConfigRetry();
      configRetries = 0;
      setEnabled(mailShieldAllowed(msg.overrides));
    } else if (msg.kind === 'content-config-refresh') {
      setTimeout(refreshConfig, 0);
    }
  };
  try { chrome.runtime.onMessage.addListener(onMessage); } catch (_) {}
  window.__wardenOneMailShieldDispose = () => {
    if (disposed) return;
    disposed = true;
    active = false;
    configGeneration++;
    clearConfigRetry();
    observer.disconnect();
    if (reportTimer) { clearTimeout(reportTimer); reportTimer = 0; }
    try { chrome.runtime.onMessage.removeListener(onMessage); } catch (_) {}
    window.__wardenOneMailShieldReadyVersion = '';
  };

  /* The settings snapshot, asked for through the bridge when it has run here (MV3-04). The
     isolated bridge owns acquisition: it retries when the worker dies mid-reply and answers from
     the snapshot it already holds when only the switches are needed, so this makes a one-shot
     request of its own only when no bridge is present in this frame. */
  function askContentConfig(need, cb) {
    try {
      const viaBridge = window.__wardenOneContentConfigRequest;
      if (typeof viaBridge === 'function') { viaBridge(need, cb); return; }
    } catch (_) {}
    try { chrome.runtime.sendMessage({ kind: 'content-config-get', need: need }, cb); } catch (_) { try { cb(null); } catch (__) {} }
  }

  /* Off unless the toggle says otherwise, asked until answered (MV3-04). A mail client is the
     last place to act on a stale assumption about what the reader wanted. */
  refreshConfig();

  /* For the tests, and for anyone reading the page in a console. */
  window.__wardenOneMailShieldApi = { classify, originalUrl, declaredTiny, declaredHidden,
    count: () => removed, active: () => active };
  window.__wardenOneMailShieldReadyVersion = MAIL_SHIELD_VERSION;
})();
