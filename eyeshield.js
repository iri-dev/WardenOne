/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* EyeShield remaps CSSOM, custom-property and inline colors by foreground/background/border role.
   Preserve hue and leave images, video and canvas alone. Brightness uses a separate dimming scrim. */
(function () {
  'use strict';

  const WO_GUARD_VERSION = '1.0.4';
  /* Dispose an older version before replacing it. Same-version reinjection still refreshes the current theme. */
  if (window.__wardenOneEyeShieldInstalled === WO_GUARD_VERSION) {
    try {
      if (typeof window.__wardenOneEyeShieldRefresh === 'function') window.__wardenOneEyeShieldRefresh();
    } catch (e) {}
    return;
  }
  if (window.__wardenOneEyeShieldInstalled) {
    try {
      if (typeof window.__wardenOneEyeShieldDispose === 'function') window.__wardenOneEyeShieldDispose();
    } catch (_) {}
  }
  window.__wardenOneEyeShieldInstalled = WO_GUARD_VERSION;


  const woAbort = new AbortController();
  const woKeep = [];
  const woPending = new Set();
  const woHold = (item) => { woKeep.push(item); return item; };
  const woOn = (target, type, fn, opts) => {
    const base = (opts && typeof opts === 'object')
      ? Object.assign({}, opts)
      : (opts === true ? { capture: true } : {});
    base.signal = woAbort.signal;
    try { target.addEventListener(type, fn, base); } catch (_) {}
  };
  const woObserver = (...a) => woHold(new MutationObserver(...a));
  const woInterval = (...a) => woHold(setInterval(...a));
  /* Preserve the native timer callback’s this binding. */
  const woTimeout = (fn, ms, ...rest) => {
    let id;
    id = setTimeout(function (...a) {
      woPending.delete(id);
      return typeof fn === 'function' ? fn.apply(this, a) : undefined;
    }, ms, ...rest);
    woPending.add(id);
    return id;
  };
  // Chrome events ignore AbortSignal; retain callback identities for removeListener during disposal.
  const woChromeListeners = [];
  const woOnMessage = (fn) => {
    try {
      chrome.runtime.onMessage.addListener(fn);
      woChromeListeners.push([chrome.runtime.onMessage, fn]);
    } catch (_) {}
    return fn;
  };

  window.__wardenOneEyeShieldDispose = () => {
    try { woAbort.abort(); } catch (_) {}
    woPending.forEach((id) => { try { clearTimeout(id); } catch (_) {} });
    woPending.clear();
    const held = woKeep.splice(0, woKeep.length);
    for (const item of held) {
      try {
        if (item && typeof item.disconnect === 'function') item.disconnect();
        else clearInterval(item);
      } catch (_) {}
    }
    const chromeHeld = woChromeListeners.splice(0, woChromeListeners.length);
    for (const [event, fn] of chromeHeld) {
      try { event.removeListener(fn); } catch (_) {}
    }
  };
  window.__wardenOneEyeShieldVersion = 'chroma+bgtent+selection+clipguard+varrole-darksite+semantic-controls+managed-chatgpt+twitch-managed+google-autocomplete-light+google-frame-light-native-nav+google-native-search+yt-native-subscribe-join-notifications+twitch-native-player-range+comments+popup-eye+force-cleanup+twitch-player-surface-guard+reddit-managed+reddit-inbox-search-fix+amazon-managed+amazon-polish+amazon-specificity-is-wrapper+amazon-dcl-navassistant+skip-ext-twitch-overlay+github-cta-green+github-floatlabel-placeholder+suppress-nonfocus-outlines+no-invented-surface-box+flatten-shell-app+discord-native-theme-all-elements+spotify-encore-vars-theme+spotify-light-shell-repair+spotify-light-polish+spotify-player-gap-fade-fix+spotify-blank-revert+spotify-player-shadow-rightwash+spotify-right-art-shadow+spotify-right-text-bg+spotify-right-title-overlay+spotify-light-home-filters+spotify-light-root-shell-gaps+common-site-contrast-fixes+yt-consent-x-auth-fixes+spotify-sidebar-legal-light+site-profile-lazy-eyeshield+skip-wardenone-owned-ui+readability-guard-v2+twitch-video-scoped-adjust+yt-native-player-controls+contrast-guard-skips-player-chrome+yt-player-keeps-own-pills+ytmusic-own-profile+github-native-theme+chatgpt-keeps-own-buttons+github-loads-theme-sheet+chatgpt-native-theme+ytmusic-native-light+chatgpt-flips-every-scope+chatgpt-pins-color-scheme+chatgpt-data-theme+chatgpt-dark-surfaces+native-theme-fallback';

  // Twitch extension frames (*.ext-twitch.tv) overlay the stream transparently. Skip them entirely; generic html/body
  // backgrounds would cover the video.
  if (/(^|\.)ext-twitch\.tv$/i.test(String(location.hostname || '').toLowerCase())) return;
  const compatibilityHost = String(location.hostname || '').toLowerCase();
  if ((window !== window.top && /(^|\.)hcaptcha\.com$/i.test(compatibilityHost))
      || /^(drive|docs|mail|calendar|classroom|meet|chat|myaccount)\.google\.com$/i.test(compatibilityHost)
      || /(^|\.)ucas\.com$/i.test(compatibilityHost)
      || /\.ac\.uk$|\.edu$|\.edu\.au$|\.ac\.nz$|\.ac\.za$|\.ac\.in$|\.edu\.sg$|\.edu\.hk$/i.test(compatibilityHost)) return;

  const THEME_ID = 'wardenone-eyeshield-theme';
  const SCRIM_ID = 'wardenone-eyeshield-scrim';
  const ADJUST_ID = 'wardenone-eyeshield-adjust';
  const PRELOAD_ID = 'wardenone-eyeshield-preload';
  const NO_TRANSITION_ID = 'wardenone-eyeshield-switching';
  /* The site-storage key earlier builds cached the mode under; only ever removed now (PRIV-12). */
  const LEGACY_MODE_CACHE_KEY = '__woEyeShieldMode';
  const DEFAULTS = {
    enabled: true,
    eyeShieldMode: 'off',
    eyeShieldBrightness: 100,
    eyeShieldBrightnessByHost: {},
    eyeShieldContrast: 100,
    eyeShieldContrastByHost: {},
    eyeShieldSaturation: 100,
    eyeShieldSaturationByHost: {},
    eyeShieldWarmth: 0,
    eyeShieldWarmthByHost: {},
    eyeShieldGrayscale: 0,
    eyeShieldGrayscaleByHost: {},
  };

  const BASE_BG = { dark: '#16181a', ultra: '#000000', light: '#f7f8fb' };
  const YOUTUBE_HOST_RE = /(^|\.)youtube(-nocookie)?\.com$|(^|\.)youtu\.be$/i;
  /* A different app on a YouTube host: ytmusic-* elements and --ytmusic-* variables, none of
     which the YouTube theme names. It is matched before YouTube so that theme never reaches it. */
  const YOUTUBE_MUSIC_HOST_RE = /^music\.youtube\.com$/i;
  const TWITCH_HOST_RE = /(^|\.)twitch\.tv$/i;
  const CHATGPT_HOST_RE = /(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/i;
  const GOOGLE_HOST_RE = /(^|\.)google\.[a-z.]+$/i;
  const GITHUB_HOST_RE = /(^|\.)github\.com$/i;
  const STACKOVERFLOW_HOST_RE = /(^|\.)stackoverflow\.com$|(^|\.)stackexchange\.com$|(^|\.)superuser\.com$|(^|\.)serverfault\.com$|(^|\.)askubuntu\.com$/i;
  const HACKERNEWS_HOST_RE = /^news\.ycombinator\.com$/i;
  const WIKIPEDIA_HOST_RE = /(^|\.)wikipedia\.org$/i;
  const REDDIT_HOST_RE = /(^|\.)reddit\.com$/i;
  const AMAZON_HOST_RE = /(^|\.)amazon\.[a-z.]+$/i;
  /* Only the themed site: html. and lite. have no themes and keep the generic path. */
  const DUCKDUCKGO_HOST_RE = /^(www\.)?duckduckgo\.com$/i;

  function isYouTubeHost() {
    return YOUTUBE_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isYouTubeMusicHost() {
    return YOUTUBE_MUSIC_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isTwitchHost() {
    return TWITCH_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isChatGPTHost() {
    return CHATGPT_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isGoogleHost() {
    const host = String(location.hostname || '').toLowerCase();
    if (/^(drive|docs|mail|calendar|classroom|meet|chat|myaccount)\.google\.com$/i.test(host)) return false;
    if (GOOGLE_HOST_RE.test(host)) return true;
    if (host) return false;
    try {
      const refHost = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
      if (/^(drive|docs|mail|calendar|classroom|meet|chat|myaccount)\.google\.com$/i.test(refHost)) return false;
      return GOOGLE_HOST_RE.test(refHost);
    } catch (e) {
      return false;
    }
  }

  function isGitHubHost() {
    return GITHUB_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  /* GitHub's own pages carry data-color-mode on <html> and are themed by switching it (see
     applyGitHubNativeTheme). A page on a GitHub host without it is not one of those pages, so it
     gets the generic remap like any other site rather than a profile written for pages it does
     not resemble. The attribute is parsed with the <html> tag, before this script can ask. */
  function isGitHubThemedPage() {
    try {
      return isGitHubHost() && !!document.documentElement
        && document.documentElement.hasAttribute('data-color-mode');
    } catch (_) { return false; }
  }

  function isStackOverflowHost() {
    return STACKOVERFLOW_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isDuckDuckGoHost() {
    return DUCKDUCKGO_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isHackerNewsHost() {
    return HACKERNEWS_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isWikipediaHost() {
    return WIKIPEDIA_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isRedditHost() {
    return REDDIT_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isAmazonHost() {
    return AMAZON_HOST_RE.test(String(location.hostname || '').toLowerCase());
  }

  function isWardenOneOwnedNode(node) {
    if (!node || node.nodeType !== 1) return false;
    const ownedSel = '#rg-toast-host,#rg-badge-host,#wo-sb-block,#rg-reload-loop,[data-wo-ui="1"]';
    if (node.id === THEME_ID || node.id === SCRIM_ID || node.id === PRELOAD_ID) return true;
    try {
      if (node.matches && node.matches(ownedSel)) return true;
      if (node.closest && node.closest(ownedSel)) return true;
      const root = node.getRootNode && node.getRootNode();
      if (root && root.host && root.host.id === 'rg-badge-host') return true;
    } catch (e) {}
    return false;
  }

  /* If a native site-theme switch fails visibly, use generic theming for this page. Retry the native theme on the next
     load. */
  let nativeThemeFallback = false;

  function managedThemeHostName() {
    if (nativeThemeFallback) return '';
    if (isYouTubeMusicHost()) return 'youtubemusic';
    if (isYouTubeHost()) return 'youtube';
    if (isTwitchHost()) return 'twitch';
    if (isGoogleHost()) return 'google';
    if (isGitHubThemedPage()) return 'github';
    if (isStackOverflowHost()) return 'stackoverflow';
    if (isHackerNewsHost()) return 'hackernews';
    if (isWikipediaHost()) return 'wikipedia';
    if (isChatGPTHost()) return 'chatgpt';
    if (isRedditHost()) return 'reddit';
    if (isAmazonHost()) return 'amazon';
    if (isDuckDuckGoHost()) return 'duckduckgo';
    return '';
  }

  function isManagedThemeHost() {
    return !!managedThemeHostName();
  }

  /* YouTube Music in light: its shared YouTube colors switch natively (the `dark` attribute),
     but its own stylesheets hard-code white text and icons for a dark app. Those -- and only
     those -- are rewritten from its own sheets, so it needs the var-role scan and the watch for
     late stylesheets that the generic remap has. */
  function managedRemapsOwnText(mode) {
    return mode === 'light' && managedThemeHostName() === 'youtubemusic';
  }

  function needsManagedObserverHost() {
    const host = managedThemeHostName();
    return host === 'youtube' || host === 'google' || managedRemapsOwnText(activeRemap);
  }

  /* Sites switched to their OWN light or dark theme paint their own page, so the core header
     leaves the page background to them instead of laying a flat color of its own under them. */
  function ownsPageBackground(remap) {
    const host = managedThemeHostName();
    if (host === 'chatgpt') return true;
    /* Twitch and new Reddit are switched to their own light or dark theme, canvas included. */
    if (remap === 'ultra') return false;
    return host === 'twitch' || (host === 'reddit' && redditNativePage());
  }

  function themeRootsForCurrentHost() {
    return isManagedThemeHost() && !needsManagedObserverHost() ? [document] : rootsList();
  }

  // Anti-flash: paint the isolated mode hint while waiting for the full settings.
  try {
    WOEyeShieldProfiles.paintPreload(document, location, window.__wardenOneEyeShieldPreloadMode);
  } catch (e) {}
  try { window.localStorage.removeItem(LEGACY_MODE_CACHE_KEY); } catch (e) {}
  function removePreload() { const p = document.getElementById(PRELOAD_ID); if (p) p.remove(); }
  /* Sites animate their own color changes (GitHub fades text over 0.2 s), so a theme switch showed
     the new background under the old text for a moment: pale text on white. Hold every transition
     off until the new colors have been drawn once. Animations are untouched. */
  let transitionHoldFrames = 0;
  function holdTransitionsForSwitch() {
    const root = document.head || document.documentElement;
    if (!root) return;
    let st = document.getElementById(NO_TRANSITION_ID);
    if (!st) {
      st = document.createElement('style');
      st.id = NO_TRANSITION_ID;
      st.setAttribute('data-wo-eyeshield', '1');
      st.textContent = '*,*::before,*::after{transition:none !important;}';
      try { root.appendChild(st); } catch (_) { return; }
    }
    const token = ++transitionHoldFrames;
    const release = () => {
      if (token !== transitionHoldFrames) return;
      const el = document.getElementById(NO_TRANSITION_ID);
      if (el) el.remove();
    };
    try {
      requestAnimationFrame(() => requestAnimationFrame(release));
    } catch (_) {}
    /* A tab in the background draws no frames; let go anyway. */
    woTimeout(release, 400);
  }
  /* The site theme switches answer a site's own write inside the same mutation callback, so the
     page never paints the theme it is leaving. A site that writes its theme back every time would
     then bounce with us without ever yielding, and the tab locks up blank. After a burst, answer
     on a short timer instead, which always yields. */
  function themeWriteGuard(apply) {
    let windowStart = 0;
    let writes = 0;
    let timer = 0;
    return function () {
      const now = Date.now();
      if (now - windowStart > 1000) { windowStart = now; writes = 0; }
      if (++writes <= 40) { apply(); return; }
      if (timer) return;
      timer = woTimeout(() => { timer = 0; windowStart = Date.now(); writes = 0; apply(); }, 250);
    };
  }

  // Color properties grouped by role.
  const FG = new Set(['color', '-webkit-text-fill-color', 'caret-color', 'text-decoration-color', 'fill', 'stroke', 'stop-color', 'flood-color']);
  const BG = new Set(['background', 'background-color', 'background-image']);
  const BORDER = new Set(['border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'column-rule-color']);
  const COLOR_PROPS = [].concat([...FG], [...BG], [...BORDER]);
  const SKIP_VAL = /^(transparent|currentcolor|inherit|initial|unset|revert|none|auto)$/i;

  const NAMED = {
    black: '#000', white: '#fff', red: '#f00', lime: '#0f0', blue: '#00f',
    yellow: '#ff0', cyan: '#0ff', aqua: '#0ff', magenta: '#f0f', fuchsia: '#f0f',
    silver: '#c0c0c0', gray: '#808080', grey: '#808080', maroon: '#800000',
    olive: '#808000', green: '#008000', purple: '#800080', teal: '#008080',
    navy: '#000080', orange: '#ffa500', pink: '#ffc0cb', brown: '#a52a2a',
    gold: '#ffd700', darkgray: '#a9a9a9', darkgrey: '#a9a9a9',
    lightgray: '#d3d3d3', lightgrey: '#d3d3d3', whitesmoke: '#f5f5f5',
    gainsboro: '#dcdcdc', ivory: '#fffff0', beige: '#f5f5dc', azure: '#f0ffff',
    snow: '#fffafa', linen: '#faf0e6',
  };

  // ---------- color math ----------
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    else if (h.length === 4) { const a = h[3] + h[3]; h = h.slice(0, 3).split('').map((c) => c + c).join('') + a; }
    if (h.length === 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
    if (h.length === 8) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), parseInt(h.slice(6, 8), 16) / 255];
    return null;
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h, s, l = (mx + mn) / 2;
    if (mx === mn) { h = s = 0; }
    else {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      switch (mx) { case r: h = (g - b) / d + (g < b ? 6 : 0); break; case g: h = (b - r) / d + 2; break; default: h = (r - g) / d + 4; }
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    let r, g, b;
    if (s === 0) { r = g = b = l; }
    else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
      r = f(h + 1 / 3); g = f(h); b = f(h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }
  function num(s, base) { s = String(s).trim(); return s.endsWith('%') ? parseFloat(s) / 100 * base : parseFloat(s); }
  function pctf(s) { s = String(s).trim(); return s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s); }
  function alphaF(s) { s = String(s).trim(); return s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s); }
  function parseFunc(str) {
    // `.*` (not `[^)]*`) so a nested function in the alpha slot is captured too —
    // Tailwind writes `rgb(255 255 255 / var(--tw-text-opacity))`. Modern
    // space + `/` syntax is handled by the separator split below.
    const m = str.match(/^(rgba?|hsla?)\((.*)\)$/i);
    if (!m) return null;
    const t = m[1].toLowerCase();
    const p = m[2].split(/[\s,\/]+/).filter(Boolean);
    let a = p[3] == null ? 1 : alphaF(p[3]);
    if (!Number.isFinite(a)) a = 1; // alpha given as var()/calc -> treat as opaque
    if (t[0] === 'r') return [num(p[0], 255), num(p[1], 255), num(p[2], 255), a];
    const rgb = hslToRgb((((parseFloat(p[0]) % 360) + 360) % 360) / 360, pctf(p[1]), pctf(p[2]));
    return [rgb[0], rgb[1], rgb[2], a];
  }
  function clean(rgba) { return rgba && rgba.length >= 3 && rgba.slice(0, 3).every((n) => !Number.isNaN(n)) ? rgba : null; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  /* The page base of each dark mode, as HSL: paletteFor(mode).bg, which must stay the same color. */
  const PAGE_BASE = { dark: '#111316', ultra: '#000000' };
  const baseHslMemo = Object.create(null);
  function baseSurfaceHsl(mode) {
    if (!baseHslMemo[mode]) {
      const c = hexToRgb(PAGE_BASE[mode] || PAGE_BASE.dark);
      baseHslMemo[mode] = rgbToHsl(c[0], c[1], c[2]);
    }
    return baseHslMemo[mode];
  }

  // role: fg | bg | border; mode: dark | ultra | light.
  // Map roles into absolute brightness bands while preserving ordering within each band.
  // Inversion would darken text that was already light.
  function transform(rgba, mode, role) {
    const hsl = rgbToHsl(rgba[0], rgba[1], rgba[2]);
    const l0 = hsl[2];
    let l;
    if (mode === 'light') {
      // Preserve colors already suitable for light mode; adjust on-dark text and dark surfaces without crushing link
      // colors.
      if (role === 'fg') l = l0 > 0.58 ? 0.10 + (1 - l0) * 0.18 : Math.min(l0, 0.36);
      else if (role === 'bg') l = l0 > 0.70 ? Math.max(l0, 0.94) : 0.965 - l0 * 0.10;
      else l = l0 > 0.60 ? Math.max(l0, 0.84) : 0.82 + l0 * 0.12; // subtle light borders
    } else { // dark or ultra: text always bright, surfaces always dark
      if (role === 'fg') {
        // Prominent text sits at either lightness extreme. This V-shaped mapping
        // keeps hierarchy on both light and dark source pages.
        const top = mode === 'ultra' ? 0.98 : 0.95; // ultra can go brighter: its background is true black
        const mid = mode === 'ultra' ? 0.78 : 0.76;
        const slope = (top - mid) * 2;
        l = l0 <= 0.5 ? top - l0 * slope : mid + (l0 - 0.5) * slope;
      }
      else if (role === 'bg') {
        // Use a tent curve to preserve dark surface hierarchy while the page base stays OLED-black.
        l = mode === 'ultra'
          ? (l0 <= 0.5 ? 0.012 + l0 * 0.30 : 0.162 - (l0 - 0.5) * 0.30)
          : (l0 <= 0.5 ? 0.035 + l0 * 0.34 : 0.205 - (l0 - 0.5) * 0.28);
      }
      else l = 0.18 + l0 * 0.12; // borders subtle
    }
    l = clamp01(l);
    let h = hsl[0];
    let s = hsl[1];
    if (role === 'bg' && mode !== 'light') {
      /* Near-neutral surfaces (white, and the faintly warm or cool grays design systems use for
         panels and rows) take the theme's own base tone. Kept as they were, a tint too faint to
         see on white came out as a visible brown or blue at this lightness, so neighboring panels
         ended up different colors: Fluent UI's #faf9f8 and #f3f2f1 rows striped brown on a
         blue-gray page. White is the page itself, so it becomes the page base exactly. */
      if (s * (1 - Math.abs(2 * l0 - 1)) < 0.05) {
        const base = baseSurfaceHsl(mode);
        h = base[0];
        s = base[1];
        if (l0 >= 0.97) l = base[2];
      }
    }
    // Preserve original chroma, not HSL saturation, when moving text lightness.
    // Near-white saturated tints must not become vivid colors; hue stays unchanged.
    if (role === 'fg') {
      const c0 = s * (1 - Math.abs(2 * l0 - 1));
      const den = 1 - Math.abs(2 * l - 1);
      if (den > 0.0001) s = clamp01(c0 / den);
    }
    if (mode === 'light' && role === 'bg' && s > 0.32) s = 0.32; // clean, low-tint surfaces
    else if (mode === 'light' && role === 'border' && s > 0.24) s = 0.24;
    else if (role === 'bg' && s > 0.5) s = 0.5; // tame loud backgrounds
    const rgb = hslToRgb(h, s, l);
    const a = rgba[3] == null ? 1 : rgba[3];
    return a >= 1 ? 'rgb(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ')'
      : 'rgba(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ', ' + (+a.toFixed(3)) + ')';
  }

  const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g;
  const FUNC = /(?:rgba?|hsla?)\((?:[^()]+|\([^()]*\))*\)/gi; // allows one nested ( ) e.g. var()
  const NAMEDRE = new RegExp('(?<![\\w-])(' + Object.keys(NAMED).join('|') + ')(?![\\w-])', 'gi');

  // Cache pure color transforms by value, mode and role. Bound the cache to avoid retaining unbounded stylesheet values.
  let colorMemo = new Map();
  function cssStringEnd(value, start) {
    const quote = value[start];
    let i = start + 1;
    while (i < value.length) {
      if (value[i] === '\\') { i += 2; continue; }
      if (value[i] === quote) return i + 1;
      i++;
    }
    return value.length;
  }
  function cssUrlOpenAt(value, start) {
    if (start > 0 && /[\w-]/.test(value[start - 1])) return -1;
    if (value.slice(start, start + 3).toLowerCase() !== 'url') return -1;
    let i = start + 3;
    while (i < value.length && /\s/.test(value[i])) i++;
    return value[i] === '(' ? i : -1;
  }
  function cssUrlEnd(value, open) {
    let depth = 1;
    let i = open + 1;
    while (i < value.length) {
      const c = value[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '"' || c === "'") { i = cssStringEnd(value, i); continue; }
      if (c === '(') depth++;
      else if (c === ')' && --depth === 0) return i + 1;
      i++;
    }
    return value.length;
  }
  /* role 'tint': a translucent white wash -- how a dark app lifts a chip or a hover off its
     page -- becomes the faint dark wash a light theme uses for the same job. Every other color
     is left exactly as written. */
  function tintToken(c) {
    const a = c[3] == null ? 1 : c[3];
    if (a >= 0.5 || c[0] < 235 || c[1] < 235 || c[2] < 235) return null;
    return 'rgba(0, 0, 0, ' + (+(a * 0.6).toFixed(3)) + ')';
  }
  function transformColorTokens(value, mode, role) {
    if (role === 'tint') {
      const out = value.replace(FUNC, (m) => { const c = clean(parseFunc(m)); return (c && tintToken(c)) || m; });
      return out.replace(HEX, (m) => { const c = clean(hexToRgb(m)); return (c && tintToken(c)) || m; });
    }
    let out = value.replace(FUNC, (m) => { const c = clean(parseFunc(m)); return c ? transform(c, mode, role) : m; });
    out = out.replace(HEX, (m) => { const c = clean(hexToRgb(m)); return c ? transform(c, mode, role) : m; });
    return out.replace(NAMEDRE, (m) => { const c = clean(hexToRgb(NAMED[m.toLowerCase()])); return c ? transform(c, mode, role) : m; });
  }
  function transformOutsideCssLiterals(value, mode, role) {
    let out = '';
    let plainStart = 0;
    let i = 0;
    while (i < value.length) {
      let protectedEnd = -1;
      const c = value[i];
      if (c === '"' || c === "'") protectedEnd = cssStringEnd(value, i);
      else if (c === 'u' || c === 'U') {
        const open = cssUrlOpenAt(value, i);
        if (open >= 0) protectedEnd = cssUrlEnd(value, open);
      }
      if (protectedEnd < 0) { i++; continue; }
      if (plainStart < i) out += transformColorTokens(value.slice(plainStart, i), mode, role);
      out += value.slice(i, protectedEnd);
      i = protectedEnd;
      plainStart = i;
    }
    if (plainStart < value.length) out += transformColorTokens(value.slice(plainStart), mode, role);
    return out;
  }
  function replaceColors(val, mode, role) {
    if (!val || SKIP_VAL.test(val)) return val;
    const key = mode + '|' + role + '|' + val;
    const hit = colorMemo.get(key);
    if (hit !== undefined) return hit;
    const out = transformOutsideCssLiterals(val, mode, role);
    if (colorMemo.size > 8000) colorMemo.clear();
    colorMemo.set(key, out);
    return out;
  }
  function roleForProp(p) { if (BG.has(p)) return 'bg'; if (BORDER.has(p)) return 'border'; return 'fg'; }
  // Infer custom-property roles from usage first. Names and value lightness are weak fallbacks;
  // a light value may be foreground text on an already-dark page.
  let varRoles = new Map(); // '--x' -> { fg, bg, border } usage counts
  let varDeps = [];         // [childVar, parentVar]: parentVar's value contains var(childVar)
  const VARRE = /var\(\s*(--[\w-]+)/g;
  function bumpVar(name, role) {
    let e = varRoles.get(name);
    if (!e) { e = { fg: 0, bg: 0, border: 0 }; varRoles.set(name, e); }
    e[role]++;
  }
  function scanVarUsage(rules) {
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      if (r.type === 1 && r.style) {
        const st = r.style;
        // role signal: which color property a var is plugged into
        for (let j = 0; j < COLOR_PROPS.length; j++) {
          const v = st.getPropertyValue(COLOR_PROPS[j]);
          if (!v || v.indexOf('var(') < 0) continue;
          const role = roleForProp(COLOR_PROPS[j]);
          let m; VARRE.lastIndex = 0;
          while ((m = VARRE.exec(v))) bumpVar(m[1], role);
        }
        // var-to-var dependencies (e.g. --text: var(--gray-900)) so the leaf
        // variable that actually holds the color inherits the role.
        for (let k = 0; k < st.length; k++) {
          const p = st[k];
          if (p.charCodeAt(0) === 45 && p.charCodeAt(1) === 45) {
            const v = st.getPropertyValue(p);
            if (v && v.indexOf('var(') >= 0) {
              let m; VARRE.lastIndex = 0;
              while ((m = VARRE.exec(v))) varDeps.push([m[1], p]);
            }
          }
        }
      } else if (r.cssRules && r.type !== 7) {
        try { scanVarUsage(r.cssRules); } catch (e) {}
      }
    }
  }
  function walkElements(root, limit, visit) {
    limit = Math.max(0, limit | 0);
    if (!root || !limit || typeof visit !== 'function') return 0;
    let count = 0;
    const run = (el) => {
      count++;
      return visit(el);
    };
    try {
      const start = root.nodeType === 9 ? root.documentElement : root;
      if (!start) return 0;
      if (start.nodeType === 1) {
        if (run(start) === false || count >= limit) return count;
      }
      const walker = document.createTreeWalker(start, 1);
      let node;
      while (count < limit && (node = walker.nextNode())) {
        if (run(node) === false) break;
      }
    } catch (_) {
      let q; try { q = root.querySelectorAll ? root.querySelectorAll('*') : []; } catch (__) { return count; }
      for (let i = 0; i < q.length && count < limit; i++) {
        if (run(q[i]) === false) break;
      }
    }
    return count;
  }

  // The document plus every open shadow root (recursively). Shadow-DOM apps
  // (YouTube, many web-component sites) keep their theme in shadow roots and in
  // adoptedStyleSheets, neither of which is in document.styleSheets.
  function rootsList() {
    if (isManagedThemeHost() && !needsManagedObserverHost()) return [document];
    const roots = [document];
    const stack = [document];
    let budget = 80000; // safety cap on elements visited, so a huge DOM can't freeze
    while (stack.length && budget > 0) {
      const root = stack.pop();
      budget -= walkElements(root, budget, (el) => {
        if (isWardenOneOwnedNode(el)) return;
        const sr = el.shadowRoot;
        if (sr) { roots.push(sr); stack.push(sr); }
      });
    }
    return roots;
  }
  function sheetsOfRoot(root) {
    const out = [];
    const ss = root.styleSheets;
    if (ss) for (let i = 0; i < ss.length; i++) out.push(ss[i]);
    const ad = root.adoptedStyleSheets; // constructable sheets (not in styleSheets)
    if (ad) for (let i = 0; i < ad.length; i++) out.push(ad[i]);
    return out;
  }
  function buildVarRoles(roots) {
    varRoles = new Map();
    varDeps = [];
    roots = roots || rootsList();
    for (let r = 0; r < roots.length; r++) {
      const sheets = sheetsOfRoot(roots[r]);
      for (let i = 0; i < sheets.length; i++) {
        const sheet = sheets[i];
        if (sheet.ownerNode && sheet.ownerNode.id === THEME_ID) continue;
        let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
        if (rules) try { scanVarUsage(rules); } catch (e) {}
      }
    }
    // Propagate roles down dependency chains to a fixpoint (bounded).
    const applied = new Set();
    for (let iter = 0; iter < 6; iter++) {
      let changed = false;
      for (let i = 0; i < varDeps.length; i++) {
        const child = varDeps[i][0], parent = varDeps[i][1];
        const pr = usageRole(parent);
        if (!pr) continue;
        const key = child + '|' + pr;
        if (applied.has(key)) continue;
        applied.add(key);
        bumpVar(child, pr);
        changed = true;
      }
      if (!changed) break;
    }
  }
  function usageRole(name) {
    const e = varRoles.get(name);
    if (!e) return null;
    if (e.fg >= e.bg && e.fg >= e.border && e.fg > 0) return 'fg';
    if (e.bg >= e.border && e.bg > 0) return 'bg';
    if (e.border > 0) return 'border';
    return null;
  }
  function roleForVar(name, value, mode) {
    const used = usageRole(name);
    if (used) return used;
    if (/(^|[-_])(bg|background|surface|fill|backdrop|paper|canvas|elevation|scrim|overlay|shadow)([0-9-_]|$)/i.test(name)) return 'bg';
    // NB: "color" is deliberately NOT a foreground signal. Design systems prefix
    // EVERY color token with it (Twitch & GitHub `--color-*`, Material
    // `--color-background-*`, etc.), so treating "color" as foreground routed whole
    // dark palettes — surfaces, black scrims, color ramps — down the bright path
    // and washed their surfaces out to light gray.
    if (/(^|[-_])(text|fg|foreground|ink|label|content|heading|title|link|icon|on)([0-9-_]|$)/i.test(name)) return 'fg';
    if (/(border|outline|divider|stroke|separator|rule)/i.test(name)) return 'border';
    const c = clean(parseFunc(value)) || clean(hexToRgb((value.match(HEX) || [])[0] || ''));
    if (c) {
      const lightVal = rgbToHsl(c[0], c[1], c[2])[2] > 0.5;
      // For orphan variables, infer foreground/background from lightness and the target mode; dark-native surfaces need the
      // opposite assumption from light mode.
      if (mode === 'light') return lightVal ? 'bg' : 'fg';
      return lightVal ? 'fg' : 'bg';
    }
    return 'fg';
  }

  /* A variable that only ever colors text or icons. The text-only remap (below) touches no
     variable that is also used as a surface or a border anywhere: sites use one token for both
     the text and an inverted chip behind it, and darkening that token would darken the chip. */
  function varIsTextOnly(name) {
    const e = varRoles.get(name);
    return !!(e && e.fg > 0 && e.bg === 0 && e.border === 0);
  }
  /* textOnly leaves surfaces to the native site theme, except translucent white washes remapped as tint. This covers
     hard-coded dark-page text/icons. */
  function transformDecl(style, mode, textOnly) {
    let css = '';
    const seen = new Set();
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      if (prop.charCodeAt(0) === 45 && prop.charCodeAt(1) === 45) { // --custom
        seen.add(prop);
        if (textOnly && !varIsTextOnly(prop)) continue;
        const v = style.getPropertyValue(prop);
        if (v) {
          const nv = replaceColors(v, mode, textOnly ? 'fg' : roleForVar(prop, v, mode));
          if (nv !== v) css += prop + ':' + nv + ' !important;';
        }
      }
    }
    // Treat background-clip:text as foreground only with transparent or unspecified text fill.
    // An opaque text color can leave a genuine background box that still needs surface treatment.
    const clip = style.getPropertyValue('-webkit-background-clip') || style.getPropertyValue('background-clip') || '';
    const fillVal = style.getPropertyValue('-webkit-text-fill-color');
    const colorVal = style.getPropertyValue('color');
    const textClip = /text/i.test(clip)
      && (/transparent/i.test(fillVal) || /transparent/i.test(colorVal) || (!fillVal && !colorVal));
    for (let i = 0; i < COLOR_PROPS.length; i++) {
      const prop = COLOR_PROPS[i];
      if (seen.has(prop) || (textOnly && !FG.has(prop) && prop !== 'background' && prop !== 'background-color')) continue;
      const v = style.getPropertyValue(prop);
      if (!v) continue;
      let role = roleForProp(prop);
      if (textOnly && role === 'bg') role = 'tint';
      if (textClip && (prop === 'background' || prop === 'background-image')) role = 'fg';
      const nv = mode === 'light' && prop === '-webkit-text-fill-color' && !/transparent/i.test(v)
        ? 'currentColor'
        : replaceColors(v, mode, role);
      if (nv !== v) css += prop + ':' + nv + ' !important;';
    }
    return css;
  }

  // Walk style rules, preserving each @media condition (incl. prefers-color-scheme)
  // so conditional colors stay conditional. We transform colors in place and keep
  // the wrapper — skipping prefers-color-scheme blocks would drop exactly the
  // colors a site serves to the OS theme that is currently active.
  function eachStyleRule(rules, cond, cb) {
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i], t = r.type;
      if (t === 1) { cb(r, cond); }
      else if (t === 4) {
        const c = (r.conditionText || (r.media && r.media.mediaText) || '');
        eachStyleRule(r.cssRules, cond ? cond + ' and ' + c : c, cb);
      } else if (t === 12) { eachStyleRule(r.cssRules, cond, cb); }
      else if (r.cssRules && t !== 7) { eachStyleRule(r.cssRules, cond, cb); }
    }
  }

  function themeRulesCSS(rules, mode, textOnly, out) {
    eachStyleRule(rules, '', (rule, cond) => {
      try {
        const d = transformDecl(rule.style, mode, textOnly);
        if (!d) return;
        const body = rule.selectorText + '{' + d + '}';
        out.push(cond ? '@media ' + cond + '{' + body + '}' : body);
      } catch (e) { /* skip pathological rule */ }
    });
    return out;
  }
  function buildThemeCSS(mode, sheets, textOnly) {
    const out = [];
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      if (sheet.ownerNode && sheet.ownerNode.id === THEME_ID) continue;
      let rules;
      try { rules = sheet.cssRules; } catch (e) { continue; } // cross-origin: unreadable
      if (!rules) continue;
      themeRulesCSS(rules, mode, textOnly, out);
    }
    return out.length ? out.join('\n') + '\n' : '';
  }

  /* CSS-in-JS libraries (Fluent UI, emotion, styled-components) add rules with insertRule as
     components mount. No style text changes and no style element arrives, so the observer never
     hears of them: the panels they paint stayed light, and the computed fallback boxed each one in.
     Rules the last full theme did not see are themed into a sheet of their own. */
  let seenPageRules = new WeakSet();
  let pageRuleCounts = new WeakMap();
  let lateThemeEl = null;
  function isPageStyleSheet(sheet) {
    try {
      const owner = sheet && sheet.ownerNode;
      return !!owner && owner.tagName === 'STYLE' && !/^wardenone-/.test(owner.id || '')
        && !owner.hasAttribute('data-wo-eyeshield') && !isWardenOneOwnedNode(owner);
    } catch (e) { return false; }
  }
  function markPageRulesSeen() {
    seenPageRules = new WeakSet();
    pageRuleCounts = new WeakMap();
    lateThemeEl = null;
    const sheets = document.styleSheets || [];
    for (let i = 0; i < sheets.length; i++) {
      if (!isPageStyleSheet(sheets[i])) continue;
      try {
        const rules = sheets[i].cssRules;
        for (let j = 0; j < rules.length; j++) seenPageRules.add(rules[j]);
        pageRuleCounts.set(sheets[i], rules.length);
      } catch (e) { /* cross-origin or not a real sheet */ }
    }
  }
  function themeLateRules(mode) {
    const fresh = [];
    const sheets = document.styleSheets || [];
    for (let i = 0; i < sheets.length; i++) {
      if (!isPageStyleSheet(sheets[i])) continue;
      try {
        const rules = sheets[i].cssRules;
        if (pageRuleCounts.get(sheets[i]) === rules.length) continue;
        pageRuleCounts.set(sheets[i], rules.length);
        for (let j = 0; j < rules.length; j++) {
          if (!seenPageRules.has(rules[j])) { seenPageRules.add(rules[j]); fresh.push(rules[j]); }
        }
      } catch (e) { /* cross-origin or not a real sheet */ }
    }
    if (!fresh.length) return false;
    const css = themeRulesCSS(fresh, mode, false, []);
    if (!css.length) return false;
    if (!lateThemeEl || !lateThemeEl.isConnected) {
      lateThemeEl = document.createElement('style');
      lateThemeEl.id = THEME_ID;
      lateThemeEl.setAttribute('data-wo-eyeshield', '1');
      lateThemeEl.setAttribute('data-wo-eyeshield-mode', mode);
      lateThemeEl.setAttribute('data-wo-late', '1');
      try { (document.head || document.documentElement).appendChild(lateThemeEl); } catch (e) { lateThemeEl = null; return false; }
      themeEls.push(lateThemeEl);
    }
    /* insertRule, not text: appending text would reparse every late rule each time. */
    const sheet = lateThemeEl.sheet;
    if (!sheet) return false;
    for (let i = 0; i < css.length; i++) { try { sheet.insertRule(css[i], sheet.cssRules.length); } catch (e) {} }
    return true;
  }

  // Apply the theme to the document AND into every shadow root (its own override
  // <style>, so :host/component rules and shadow adoptedStyleSheets are themed).
  let themeEls = [];
  // PERF (weak machines): true only after we've actually applied a theme. Lets the
  // common default (eyeShieldMode 'off') skip the full-document rootsList() walk in
  // removeThemeEls() — there is nothing to remove until a theme has been built.
  let themedOnce = false;
  function removeAllThemeStyleEls() {
    const sel = 'style#' + THEME_ID + ',style[data-wo-eyeshield="1"]';
    const roots = rootsList();
    for (let r = 0; r < roots.length; r++) {
      let nodes;
      try { nodes = roots[r].querySelectorAll(sel); } catch (e) { nodes = null; }
      if (!nodes) continue;
      for (let i = 0; i < nodes.length; i++) {
        try { nodes[i].remove(); } catch (e) {}
      }
    }
  }
  function removeThemeEls() {
    // Nothing has ever been themed (default 'off' path): skip the whole-document walk.
    if (!themedOnce && themeEls.length === 0 && foreignEls.length === 0) return;
    for (let i = 0; i < themeEls.length; i++) { try { themeEls[i].remove(); } catch (e) {} }
    themeEls = [];
    removeAllThemeStyleEls();
    removeForeignEls();
    clearContrastFixes(); // revert any forced high-contrast text colors from the contrast guard
  }
  /* Opera's video toolbar uses an open shadow root with a transparent host. */
  function isBrowserOverlayRoot(root) {
    for (let host = root && root.host; host; host = host.getRootNode().host) {
      if (host.id === 'detach-button-host' || host.id === 'qr-host') return true;
    }
    return false;
  }
  function themeShadowRoot(mode, sr) {
    if (isTwitchHost() || isBrowserOverlayRoot(sr)) return;
    observeRoot(sr); // watch this shadow root for its own lazily-added children
    if (sr.querySelector('style#' + THEME_ID)) return; // already themed (and not wiped)
    let body;
    try { body = isManagedThemeHost() ? '' : buildThemeCSS(mode, sheetsOfRoot(sr)); } catch (e) { body = ''; }
    const css = body + (isManagedThemeHost() ? managedShadowCSS(mode) : genericRepairCSS(mode, true)) + selectionCSS(mode);
    if (!css) return;
    const st = document.createElement('style');
    st.id = THEME_ID;
    st.setAttribute('data-wo-eyeshield', '1');
    st.setAttribute('data-wo-eyeshield-mode', mode);
    try { sr.appendChild(st); st.textContent = css; themeEls.push(st); } catch (e) {}
  }
  function applyTheme(mode, roots) {
    removeThemeEls();
    roots = roots || rootsList();
    for (let r = 0; r < roots.length; r++) {
      const root = roots[r];
      if (isBrowserOverlayRoot(root)) continue;
      if (root !== document) observeRoot(root); // watch shadow roots for new children
      let body;
      try {
        body = !isManagedThemeHost() ? buildThemeCSS(mode, sheetsOfRoot(root))
          : (root === document && managedRemapsOwnText(mode) ? buildThemeCSS(mode, sheetsOfRoot(root), true) : '');
      } catch (e) { body = ''; }
      const repair = isManagedThemeHost() ? (root !== document ? managedShadowCSS(mode) : '') : genericRepairCSS(mode, root !== document);
      const css = (root === document ? themeHeader(mode) : '') + body + repair + (root === document ? themeFooter(mode) : selectionCSS(mode));
      if (!css) continue;
      const st = document.createElement('style');
      st.id = THEME_ID;
      st.setAttribute('data-wo-eyeshield', '1');
      st.setAttribute('data-wo-eyeshield-mode', mode);
      try { (root === document ? (document.head || document.documentElement) : root).appendChild(st); } catch (e) { continue; }
      st.textContent = css;
      themeEls.push(st);
    }
    themeBuiltWithoutSites = isManagedThemeHost() && !eyeSites();
    scheduleContrastGuard(mode);
  }
  /* A profiled site themed before its per-site file was in the frame: rebuilt once the file is
     there, even when the mode has not changed (see apply). */
  let themeBuiltWithoutSites = false;

  // ---------- post-remap contrast guard ----------
  // Repair sampled low-contrast text after remapping. Keep original inline paint in a WeakMap
  // so removing or reevaluating the theme can restore it.
  function ewParseRgb(str) {
    const rgba = clean(parseFunc(String(str || '').trim()));
    if (!rgba) return null;
    return { r: rgba[0], g: rgba[1], b: rgba[2], a: rgba[3] == null ? 1 : rgba[3] };
  }
  function ewLum(c) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function ewContrast(a, b) { const hi = Math.max(ewLum(a), ewLum(b)); const lo = Math.min(ewLum(a), ewLum(b)); return (hi + 0.05) / (lo + 0.05); }
  const ewRgbCss = (c) => 'rgb(' + Math.round(c.r) + ', ' + Math.round(c.g) + ', ' + Math.round(c.b) + ')';
  // Preserve hue for meaningful colors such as Twitch usernames; change only lightness for contrast.
  // Near-grays can use the ordinary fallback.
  function ewReadableVariant(fg, bg, threshold) {
    let hsl;
    try { hsl = rgbToHsl(fg.r, fg.g, fg.b); } catch (_) { return null; }
    if (!hsl || hsl[1] < 0.15) return null;
    const lighten = ewLum(bg) <= 0.45;
    for (let i = 1; i <= 24; i++) {
      const l = lighten ? Math.min(1, hsl[2] + i * 0.035) : Math.max(0, hsl[2] - i * 0.035);
      let rgb;
      try { rgb = hslToRgb(hsl[0], hsl[1], l); } catch (_) { return null; }
      if (!rgb) return null;
      const cand = { r: rgb[0], g: rgb[1], b: rgb[2] };
      if (ewContrast(cand, bg) >= threshold) return cand;
      if (l <= 0 || l >= 1) break;
    }
    return null;
  }
  function ewTextPaint(cs) {
    let fill = '';
    try { fill = cs.getPropertyValue && cs.getPropertyValue('-webkit-text-fill-color'); } catch (_) {}
    fill = String(fill || '').trim();
    if (fill && !/^(currentcolor|transparent|inherit|initial|unset|revert)$/i.test(fill)) {
      const fillRgb = ewParseRgb(fill);
      if (fillRgb && fillRgb.a >= 0.4) return fillRgb;
    }
    return ewParseRgb(cs.color);
  }
  function ewContrastThreshold(cs) {
    const size = parseFloat(cs.fontSize) || 16;
    const rawWeight = String(cs.fontWeight || '');
    const weight = /bold/i.test(rawWeight) ? 700 : (parseInt(rawWeight, 10) || 400);
    const largeText = size >= 24 || (size >= 18.66 && weight >= 600);
    return largeText ? 3 : 4.5;
  }
  const EW_CONTRAST_SKIP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|META|LINK|BASE|HEAD|TITLE|BR|HR|IMG|PICTURE|VIDEO|AUDIO|CANVAS|IFRAME|EMBED|OBJECT|SVG|PATH|USE|CLIPPATH|MASK|SOURCE|TRACK)$/i;
  const EW_CONTRAST_FIELD_SEL = 'input:not([type="hidden"]):not([type="image"]):not([type="range"]):not([type="checkbox"]):not([type="radio"]),textarea,select,[contenteditable="true"],[role="textbox"]';
  function ewHasDirectText(el) {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) return true;
    }
    return false;
  }
  /* Do not contrast-remap player chrome. A bounded ancestor walk can miss its video background
     and incorrectly repaint white controls against the assumed page background. */
  const EW_PLAYER_CHROME = '#movie_player,.html5-video-player,.ytp-chrome-top,.ytp-chrome-bottom,'
    + '.video-player,.persistent-player,[data-a-target="video-player"],[data-a-target="player-controls"]';
  /* Resolved once per run rather than asked per element. `closest()` with this
     list cost 8.4ms of every guard run on a YouTube watch page -- 5401 elements
     interrogated to spare the 67 that are actually in the player. Against the
     handful of roots `contains()` is a native tree test, and on a page with no
     player at all the list is empty and the check costs nothing. */
  function ewPlayerRoots() {
    try { return Array.prototype.slice.call(document.querySelectorAll(EW_PLAYER_CHROME)); }
    catch (_) { return []; }
  }
  function ewInPlayer(roots, el) {
    for (let i = 0; i < roots.length; i++) {
      try { if (roots[i].contains(el)) return true; } catch (_) {}
    }
    return false;
  }
  function ewReadableTextCandidate(el) {
    if (!el || el.nodeType !== 1 || EW_CONTRAST_SKIP_TAGS.test(el.tagName || '')) return false;
    try { if (el.closest && el.closest('svg,canvas,video,audio,iframe,embed,object')) return false; } catch (_) {}
    try { if (el.matches && el.matches(EW_CONTRAST_FIELD_SEL)) return true; } catch (_) {}
    return ewHasDirectText(el);
  }
  function ewStyleSnapshot(el, prop) {
    let value = '', priority = '';
    try {
      value = el.style.getPropertyValue(prop) || '';
      priority = el.style.getPropertyPriority(prop) || '';
    } catch (_) {}
    return { value, priority };
  }
  function ewRestoreStyle(el, prop, snapshot) {
    try {
      if (snapshot && snapshot.value) el.style.setProperty(prop, snapshot.value, snapshot.priority || '');
      else el.style.removeProperty(prop);
    } catch (_) {}
  }
  /* A surface is not always a background-color. Mozilla's cards, Google's AI panels and plenty of
     marketing pages paint theirs with a gradient, which the color-only walk below reads straight
     through: it then assumes the theme's dark base, decides white text is fine, and leaves it sitting
     on a pale card. Take the most opaque stop, preferring the last, since that is where a fade ends. */
  function ewBgImageColor(cs) {
    const img = cs && cs.backgroundImage;
    if (!img || img === 'none' || img.indexOf('gradient') < 0) return null;
    let best = null;
    const stops = img.match(/rgba?\([^)]*\)/g);
    if (!stops) return null;
    for (let i = 0; i < stops.length; i++) {
      const c = ewParseRgb(stops[i]);
      if (c && c.a >= 0.5 && (!best || c.a >= best.a)) best = c;
    }
    return best;
  }
  function ewEffectiveBg(el) {
    let node = el;
    // Bounded ancestor walk: an opaque background is almost always within a few levels; if not
    // found we fall back to the theme's base bg. Keeps the (debounced, one-shot) getComputedStyle
    // count low on large pages.
    for (let i = 0; i < 8 && node && node.nodeType === 1; i++) {
      let cs; try { cs = getComputedStyle(node); } catch (_) { return null; }
      const bg = ewParseRgb(cs.backgroundColor);
      if (bg && bg.a >= 0.5) return bg;
      const painted = ewBgImageColor(cs);
      if (painted) return painted;
      node = node.parentElement;
    }
    return null;
  }
  let __ewContrastTimer = null;
  let __ewContrastOriginals = new WeakMap();
  function scheduleContrastGuard(mode) {
    if (!mode || mode === 'off' || hasOwnThemePath()) return;
    if (__ewContrastTimer) clearTimeout(__ewContrastTimer);
    __ewContrastTimer = woTimeout(() => { __ewContrastTimer = null; try { contrastGuard(mode); } catch (_) {} }, 600);
  }
  function ewClearContrastFixNode(el) {
    if (!el || el.nodeType !== 1) return;
    const original = __ewContrastOriginals.get(el);
    ewRestoreStyle(el, 'color', original && original.color);
    ewRestoreStyle(el, '-webkit-text-fill-color', original && original.textFill);
    ewRestoreStyle(el, 'text-shadow', original && original.textShadow);
    try { el.removeAttribute('data-wo-contrast'); } catch (_) {}
    try { __ewContrastOriginals.delete(el); } catch (_) {}
  }
  function clearContrastFixes() {
    let nodes; try { nodes = document.querySelectorAll('[data-wo-contrast]'); } catch (_) { return; }
    for (let i = 0; i < nodes.length; i++) {
      try { ewClearContrastFixNode(nodes[i]); } catch (_) {}
    }
  }
  function contrastGuard(mode) {
    const fallbackBg = /light/i.test(mode) ? { r: 255, g: 255, b: 255 } : { r: 20, g: 20, b: 22 };
    if (!document.body) return;
    const managed = isManagedThemeHost();
    const playerRoots = ewPlayerRoots();
    let budget = managed ? 450 : 900;
    walkElements(document.body, managed ? 8000 : 14000, (el) => {
      if (budget <= 0) return false;
      if (el === document.body) return;
      if (isWardenOneOwnedNode(el)) return;
      /* Cleared first, so a fix an older build left inside the player is undone
         rather than stranded there for the life of the page. */
      if (el.hasAttribute('data-wo-contrast')) ewClearContrastFixNode(el);
      if (playerRoots.length && ewInPlayer(playerRoots, el)) return;
      if (!ewReadableTextCandidate(el)) return;
      budget--;
      let cs; try { cs = getComputedStyle(el); } catch (_) { return; }
      if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) return;
      const fg = ewTextPaint(cs);
      if (!fg || fg.a < 0.4) return;
      const bg = ewEffectiveBg(el) || fallbackBg;
      const threshold = ewContrastThreshold(cs);
      if (ewContrast(fg, bg) >= threshold) return;
      // Try to keep the color first, and only flatten it when its hue cannot be made readable.
      const kept = ewReadableVariant(fg, bg, threshold);
      const safe = kept ? ewRgbCss(kept)
        : (ewLum(bg) > 0.45 ? '#121318' : (mode === 'ultra' ? '#f5f6f8' : '#eef0f4'));
      try {
        __ewContrastOriginals.set(el, {
          color: ewStyleSnapshot(el, 'color'),
          textFill: ewStyleSnapshot(el, '-webkit-text-fill-color'),
          textShadow: ewStyleSnapshot(el, 'text-shadow'),
        });
        el.style.setProperty('color', safe, 'important');
        el.style.setProperty('-webkit-text-fill-color', 'currentColor', 'important');
        if (cs.textShadow && cs.textShadow !== 'none') el.style.setProperty('text-shadow', 'none', 'important');
        el.setAttribute('data-wo-contrast', '1');
      } catch (_) {}
    });
  }
  // Incrementally theme shadow roots within a freshly-added subtree. YouTube and
  // other component apps mount shadow components AFTER first paint; without this
  // they'd keep their own theme -> the half-dark/half-light look.
  function themeShadowsIn(node, mode) {
    if (isManagedThemeHost() && !needsManagedObserverHost()) return;
    if (!node || node.nodeType !== 1) return;
    let budget = 15000;
    const stack = [node];
    while (stack.length && budget > 0) {
      const el = stack.pop();
      budget--;
      if (el.nodeType !== 1) continue;
      const sr = el.shadowRoot;
      if (sr) {
        themeShadowRoot(mode, sr);
        let k; try { k = sr.children; } catch (e) { k = null; }
        if (k) for (let i = 0; i < k.length && budget > 0; i++) { stack.push(k[i]); budget--; }
      }
      const c = el.children;
      if (c) for (let i = 0; i < c.length && budget > 0; i++) { stack.push(c[i]); budget--; }
    }
  }

  // ---------- inline style="" colors ----------
  let inlineChanges = [];
  function applyInline(mode, root) {
    let nodes;
    if (root) { // incremental: only this added subtree
      nodes = [];
      if (root.hasAttribute && root.hasAttribute('style')) nodes.push(root);
      if (root.querySelectorAll) { const q = root.querySelectorAll('[style]'); for (let i = 0; i < q.length; i++) nodes.push(q[i]); }
    } else {
      nodes = document.querySelectorAll('[style]');
    }
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.id === SCRIM_ID || el.id === THEME_ID || el.__woInline || isWardenOneOwnedNode(el)) continue;
      let touched = false;
      for (let j = 0; j < COLOR_PROPS.length; j++) {
        const prop = COLOR_PROPS[j];
        const v = el.style.getPropertyValue(prop);
        if (!v) continue;
        const nv = mode === 'light' && prop === '-webkit-text-fill-color' && !/transparent/i.test(v)
          ? 'currentColor'
          : replaceColors(v, mode, roleForProp(prop));
        if (nv === v) continue;
        inlineChanges.push({ el: el, prop: prop, prev: v, pri: el.style.getPropertyPriority(prop) });
        el.style.setProperty(prop, nv, 'important');
        touched = true;
      }
      if (touched) el.__woInline = true;
    }
  }
  function restoreInline() {
    for (let i = 0; i < inlineChanges.length; i++) {
      const c = inlineChanges[i];
      try {
        if (c.prev) c.el.style.setProperty(c.prop, c.prev, c.pri);
        else c.el.style.removeProperty(c.prop);
        c.el.__woInline = false;
        if (c.el.__woInlineProps) delete c.el.__woInlineProps[c.prop];
      } catch (e) { /* element gone */ }
    }
    inlineChanges = [];
  }

  function lightnessOfPaint(value) {
    if (!value || SKIP_VAL.test(value)) return null;
    const rgba = clean(parseFunc(value)) || clean(hexToRgb((String(value).match(HEX) || [])[0] || ''));
    if (!rgba || (rgba[3] != null && rgba[3] <= 0.02)) return null;
    return rgbToHsl(rgba[0], rgba[1], rgba[2])[2];
  }

  function setTrackedInline(el, prop, value) {
    if (!el || !el.style) return;
    if (!el.__woInlineProps) el.__woInlineProps = Object.create(null);
    if (el.__woInlineProps[prop] === value) return;
    const prev = el.style.getPropertyValue(prop);
    const pri = el.style.getPropertyPriority(prop);
    if (prev === value && pri === 'important') return;
    inlineChanges.push({ el: el, prop: prop, prev: prev, pri: pri });
    el.style.setProperty(prop, value, 'important');
    el.__woInline = true;
    el.__woInlineProps[prop] = value;
  }

  function applyGoogleLightInline(root) {
    if (!isGoogleHost() || activeRemap !== 'light') return;
    const scope = root && root.querySelectorAll ? root : document;
    const nodes = [];
    const sel = 'body,#main,#cnt,#rcnt,#center_col,#search,#rso,#rhs,[role="main"],[data-async-context],form[role="search"],#searchform,body *';
    try {
      if (scope.matches && scope.matches(sel)) nodes.push(scope);
      const q = scope.querySelectorAll(sel);
      for (let i = 0; i < q.length && nodes.length < 6500; i++) nodes.push(q[i]);
    } catch (e) { return; }
    const textSel = 'p,li,span,div,section,article,h1,h2,h3,h4,h5,h6,em,strong,small,cite,yt-formatted-string,[role="heading"]';
    const mediaSel = 'img,picture,video,canvas,svg,path,iframe,embed,object';
    const controlSel = 'button,[role="button"],[aria-expanded],[aria-controls],[aria-selected="true"],[aria-pressed="true"],a[role="button"]';
    const nativeGoogleSel = '#navcnt,#navcnt *,#foot,#foot *,#bres,#bres *,#swml,#swml *';
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!el || !el.isConnected || el.id === THEME_ID || el.id === SCRIM_ID || el.matches(mediaSel)) continue;
      if (el.matches(nativeGoogleSel)) continue;
      // Leave the search box + autocomplete dropdown entirely to googleSearchBoxCSS.
      // This JS pass writes inline styles with !important (setTrackedInline), which
      // beat the panel stylesheet and repaint the dropdown's layers gray/transparent
      // -> the "light dropdown looks wrong / dingy" bug. Skip the whole subtree.
      if (el.closest && el.closest('.UUbT9,form[role="search"],#searchform')) continue;
      let cs;
      try { cs = getComputedStyle(el); } catch (e) { continue; }
      const bgL = lightnessOfPaint(cs.backgroundColor);
      if (bgL != null && bgL < 0.45) {
        setTrackedInline(el, 'background-color', el.matches(controlSel) ? '#f1f3f4' : 'transparent');
      }
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && /gradient/i.test(cs.backgroundImage)) {
        setTrackedInline(el, 'background-image', 'none');
      }
      if (el.matches(textSel)) {
        const fgL = lightnessOfPaint(cs.color);
        if (fgL == null || fgL > 0.62) {
          setTrackedInline(el, 'color', '#202124');
          setTrackedInline(el, '-webkit-text-fill-color', 'currentColor');
        }
      }
    }
  }

  const BORDER_SIDES = [
    ['borderTopWidth', 'borderTopColor', 'border-top-color'],
    ['borderRightWidth', 'borderRightColor', 'border-right-color'],
    ['borderBottomWidth', 'borderBottomColor', 'border-bottom-color'],
    ['borderLeftWidth', 'borderLeftColor', 'border-left-color'],
  ];
  // Bounded computed-color fallback covers inaccessible CSS on unmanaged hosts. Set colors only, never background
  // images, so images and sprites survive.
  function applyComputedBgFix(mode, root) {
    if (isManagedThemeHost() || (mode !== 'dark' && mode !== 'ultra')) return;
    const pal = paletteFor(mode);
    const scope = root && root.querySelectorAll ? root : document.body;
    if (!scope) return;
    const nodes = [];
    try {
      if (scope.nodeType === 1 && scope !== document.body) nodes.push(scope);
      walkElements(scope, 6000 - nodes.length, (el) => {
        if (el === scope && scope.nodeType === 1) return;
        nodes.push(el);
        if (nodes.length >= 6000) return false;
      });
    } catch (e) { return; }
    const mediaSel = 'img,picture,video,canvas,svg,path,iframe,embed,object,input,textarea,select';
    const textSel = 'p,li,span,a,b,strong,em,small,cite,h1,h2,h3,h4,h5,h6,label,button,td,th,dt,dd,figcaption,[role="heading"]';
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!el || el.nodeType !== 1 || !el.isConnected || el.id === THEME_ID || el.id === SCRIM_ID || isWardenOneOwnedNode(el)) continue;
      let cs; try { cs = getComputedStyle(el); } catch (e) { continue; }
      let isMedia = false; try { isMedia = el.matches(mediaSel); } catch (e) {}
      if (!isMedia) {
        /* The same remap the stylesheet theme gives that color. One flat raised gray for every
           panel it reached drew a box around each of them, lighter than the themed page around. */
        const bgL = lightnessOfPaint(cs.backgroundColor);
        if (bgL != null && bgL > 0.6) setTrackedInline(el, 'background-color', replaceColors(cs.backgroundColor, mode, 'bg'));
        /* Borders from the same unreadable sheet stayed white and outlined every panel. */
        for (let b = 0; b < BORDER_SIDES.length; b++) {
          const side = BORDER_SIDES[b];
          if (!(parseFloat(cs[side[0]]) > 0)) continue;
          const bc = cs[side[1]];
          const bcL = lightnessOfPaint(bc);
          if (bcL != null && bcL > 0.6) setTrackedInline(el, side[2], replaceColors(bc, mode, 'border'));
        }
      }
      let isText = false; try { isText = el.matches(textSel); } catch (e) {}
      if (isText) {
        const fgL = lightnessOfPaint(cs.color);
        if (fgL != null && fgL < 0.5) { setTrackedInline(el, 'color', pal.text); setTrackedInline(el, '-webkit-text-fill-color', 'currentColor'); }
      }
    }
  }

  // ---------- scrim (brightness) ----------
  function ensureScrim(brightness) {
    const host = document.body || document.documentElement;
    if (!host) return;
    let s = document.getElementById(SCRIM_ID);
    if (!s) { s = document.createElement('div'); s.id = SCRIM_ID; }
    if (s.parentNode !== host) host.appendChild(s);
    const op = Math.min(0.9, Math.max(0, (100 - brightness) / 100 * 0.9));
    s.style.cssText = 'position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;'
      + 'z-index:2147483646!important;pointer-events:none!important;background:#000!important;'
      + 'opacity:' + op.toFixed(3) + '!important;mix-blend-mode:normal!important;transition:opacity .12s ease!important;margin:0!important;border:0!important;';
  }
  function removeScrim() { const s = document.getElementById(SCRIM_ID); if (s) s.remove(); }

  // ---------- config helpers ----------
  let cfg = DEFAULTS;
  function currentHost() { return String(location.hostname || '').replace(/^www\./, '').toLowerCase(); }
  function normalizeMode(m) { return m === 'light' || m === 'dark' || m === 'ultra' ? m : 'off'; }
  function clampBrightness(v) { const n = Math.round(Number(v)); if (!Number.isFinite(n)) return 100; return Math.max(0, Math.min(200, n)); }
  // Site profiles resolve into cfg before these getters. Legacy ByHost maps stay ignored;
  // they remain in the config shape for old saved data. `dflt` is neutral.
  function getBrightness() {
    return clampBrightness(cfg.eyeShieldBrightness == null ? 100 : cfg.eyeShieldBrightness);
  }
  function clampPct(v, lo, hi, dflt) { const n = Math.round(Number(v)); if (!Number.isFinite(n)) return dflt; return Math.max(lo, Math.min(hi, n)); }
  function getPct(globalKey, mapKey, lo, hi, dflt) {
    return clampPct(cfg[globalKey] == null ? dflt : cfg[globalKey], lo, hi, dflt);
  }
  function getContrast() { return getPct('eyeShieldContrast', 'eyeShieldContrastByHost', 0, 300, 100); }
  function getSaturation() { return getPct('eyeShieldSaturation', 'eyeShieldSaturationByHost', 0, 300, 100); }
  function getWarmth() { return getPct('eyeShieldWarmth', 'eyeShieldWarmthByHost', 0, 100, 0); }
  function getGrayscale() { return getPct('eyeShieldGrayscale', 'eyeShieldGrayscaleByHost', 0, 100, 0); }

  // ---------- adjustment filter (brightness / contrast / saturation / warmth / grayscale) ----------
  // Use one root filter independent of theme mode. On Twitch, scope it to video surfaces instead:
  // a viewport filter prevents efficient video-overlay compositing.
  function setAdjustStyle(css) {
    let st = document.getElementById(ADJUST_ID);
    if (!css) { if (st) st.remove(); return; }
    if (!st) { st = document.createElement('style'); st.id = ADJUST_ID; }
    if (!st.parentNode) (document.head || document.documentElement).appendChild(st);
    if (st.textContent !== css) st.textContent = css;
  }
  function applyAdjustFilter(brightness, contrast, saturation, warmth, grayscale) {
    const de = document.documentElement;
    if (!de) return;
    const bright = brightness > 100 ? brightness : 100;
    if (bright === 100 && contrast === 100 && saturation === 100 && warmth === 0 && grayscale === 0) {
      de.style.removeProperty('filter'); setAdjustStyle(''); return;
    }
    const filter = 'brightness(' + bright + '%) contrast(' + contrast + '%) saturate(' + saturation + '%) grayscale(' + grayscale + '%) sepia(' + warmth + '%)';
    if (isTwitchHost()) {
      de.style.removeProperty('filter');
      // Outrank Twitch's filter:none player rule with an html-prefixed player selector. Include marked replay surfaces
      // without filtering unrelated video.
      const sel = 'html :is(.persistent-player,.video-player,.video-player__container,'
        + '[data-a-target="video-player"],[data-a-target="video-ref"],.live-video-player,'
        + '.channel-root__player,.twilight-player-root) video, html video[data-wardenone-replay]';
      setAdjustStyle(sel + '{filter:' + filter + ' !important;}');
      return;
    }
    setAdjustStyle('');
    de.style.setProperty('filter', filter, 'important');
  }
  function removeAdjustFilter() { const de = document.documentElement; if (de) de.style.removeProperty('filter'); setAdjustStyle(''); }

  // ---------- observer (catch lazily added stylesheets / nodes) ----------
  let observer = null, rebuildTimer = 0, activeRemap = null;
  let pendingSheet = false, pendingNodes = [];
  let observedRoots = new WeakSet();
  // Throttle full DOM/shadow-root re-themes during hydration and infinite scroll. Incremental node theming retains its
  // normal cadence.
  let lastFullTheme = 0;
  const FULL_THEME_MIN_MS = 1500;
  // A document observer can't see mutations inside shadow roots, so we point the
  // same observer at each shadow root we theme — otherwise YouTube's lazily
  // mounted components (added inside shadow DOM) are never re-themed.
  function observeRoot(root) {
    if (!observer) return;
    const target = root === document ? document.documentElement : root;
    if (!target || observedRoots.has(target)) return;
    try {
      observer.observe(target, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['href', 'rel', 'media', 'disabled'],
      });
      observedRoots.add(target);
    } catch (e) {}
  }
  function isStylesheetNode(n) {
    const tag = n.tagName;
    if (tag === 'STYLE' || tag === 'LINK') return true;
    return !!(n.querySelector && n.querySelector('style,link[rel~="stylesheet"]'));
  }
  function connectObserver() {
    if (observer) return;
    observedRoots = new WeakSet();
    observer = woObserver((muts) => {
      let trigger = false;
      for (let i = 0; i < muts.length; i++) {
        if (muts[i].type === 'characterData') {
          const p = muts[i].target && muts[i].target.parentElement;
          if (p && p.id !== THEME_ID && p.tagName === 'STYLE') {
            pendingSheet = true;
            trigger = true;
          }
          continue;
        }
        if (muts[i].type === 'attributes') {
          const n = muts[i].target;
          if (n && n.nodeType === 1 && n.id !== THEME_ID && (n.tagName === 'STYLE' || n.tagName === 'LINK')) {
            pendingSheet = true;
            trigger = true;
          }
          continue;
        }
        const added = muts[i].addedNodes;
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          // Ignore text nodes (our own <style> textContent updates land here —
          // observing them is what caused an infinite 250ms rebuild loop) and our
          // own theme/scrim elements.
          if (n.nodeType !== 1 || n.id === THEME_ID || n.id === SCRIM_ID || isWardenOneOwnedNode(n)) continue;
          if (isStylesheetNode(n)) pendingSheet = true; else pendingNodes.push(n);
          trigger = true;
        }
      }
      if (trigger) scheduleRebuild();
    });
    observeRoot(document);
  }
  function disconnectObserver() { if (observer) { observer.disconnect(); observer = null; } observedRoots = new WeakSet(); pendingSheet = false; pendingNodes = []; }
  /* Sites themed through their own variables or classes. The general remap and its readability
     pass misread them: on Spotify a late rebuild stacked a second theme and wrote wrong inline
     colors onto the Log in and Create playlist buttons. */
  function hasOwnThemePath() {
    return isSpotifyHost() || isDiscordHost() || /(^|\.)tiktok\.com$/i.test(String(location.hostname || ''));
  }
  function scheduleRebuild() {
    if (rebuildTimer) return;
    rebuildTimer = woTimeout(() => {
      rebuildTimer = 0;
      if (!activeRemap || hasOwnThemePath()) return;
      if (pendingSheet) {
        // a new stylesheet appeared -> full re-theme across all roots, but
        // THROTTLED: if we did a full re-theme recently, defer (keep pendingSheet
        // set and re-arm) so lazy stylesheet bursts coalesce into one walk instead
        // of one-per-250ms. This is what stops Reddit (etc.) from spinning.
        if (Date.now() - lastFullTheme < FULL_THEME_MIN_MS) { scheduleRebuild(); return; }
        lastFullTheme = Date.now();
        pendingSheet = false; pendingNodes = [];
        const roots = themeRootsForCurrentHost();
        if (!isManagedThemeHost() || managedRemapsOwnText(activeRemap)) buildVarRoles(roots);
        applyTheme(activeRemap, roots);
        if (!isManagedThemeHost()) markPageRulesSeen();
        if (isGoogleHost() && activeRemap === 'light') applyGoogleLightInline();
        else if (!isManagedThemeHost()) { applyInline(activeRemap); applyComputedBgFix(activeRemap); }
        applyForeignCSS(activeRemap, roots);
      } else {
        // only DOM nodes added -> theme their inline colors AND any shadow
        // components they brought in (so lazily-mounted YouTube components don't
        // stay in YouTube's own theme -> the half-dark/half-light mix).
        const nodes = pendingNodes; pendingNodes = [];
        // Rules a script added for these nodes first, so the fallback below sees them themed.
        if (!isManagedThemeHost()) themeLateRules(activeRemap);
        for (let i = 0; i < nodes.length; i++) {
          if (!nodes[i].isConnected) continue;
          if (isGoogleHost() && activeRemap === 'light') applyGoogleLightInline(nodes[i]);
          else if (!isManagedThemeHost()) { applyInline(activeRemap, nodes[i]); applyComputedBgFix(activeRemap, nodes[i]); }
          themeShadowsIn(nodes[i], activeRemap);
        }
        scheduleContrastGuard(activeRemap);
      }
    }, 250);
  }

  // ---------- cross-origin (foreign) stylesheets ----------
  // Fetch unreadable sheet text in the page’s context and run the same color transform.
  // Emit only recolored declarations so relative asset URLs keep their original base.
  const FOREIGN_MAX_SHEETS = 64;
  const FOREIGN_CACHE_MAX_CHARS = 4 * 1024 * 1024;
  const FOREIGN_XFORM_MAX_CHARS = 2 * 1024 * 1024;
  const FOREIGN_RETRY_MS = 60000;
  let foreignCache = new Map();   // href -> css text ('' = fetch failed/none)
  let foreignXform = new Map();    // href + '|' + mode -> transformed css
  let foreignPending = new Set(); // href -> fetch in flight
  let foreignActiveHrefs = new Set();
  let foreignFailedAt = new Map();
  let foreignEls = [];
  let foreignToken = 0;           // bumped on mode change/disable to drop stale async work
  function removeForeignEls() {
    for (let i = 0; i < foreignEls.length; i++) { try { foreignEls[i].remove(); } catch (e) {} }
    foreignEls = [];
  }
  function collectForeignHrefs(roots) {
    const out = [], seen = new Set();
    for (let r = 0; r < roots.length; r++) {
      let ss; try { ss = roots[r].styleSheets; } catch (e) { continue; }
      if (!ss) continue;
      for (let i = 0; i < ss.length; i++) {
        const sheet = ss[i];
        let href = '';
        try { href = sheet.href || ''; } catch (e) { continue; }
        if (!href || !/^https?:/i.test(href) || seen.has(href)) continue;
        try { if (sheet.disabled) continue; } catch (e) {}
        try { if (sheet.ownerNode && sheet.ownerNode.id === THEME_ID) continue; } catch (e) {}
        let readable = true;
        try { readable = sheet.cssRules != null; } catch (e) { readable = false; }
        if (readable) continue; // same-origin -> already handled by buildThemeCSS
        seen.add(href);
        out.push(href);
        if (out.length >= FOREIGN_MAX_SHEETS) return out;
      }
    }
    return out;
  }
  // A foreign rule's color-bearing shorthand can carry a RELATIVE url()
  // (e.g. `background:#222 url(sprite.png)`). Emitted in our own <style> it would
  // resolve against the PAGE origin, not the CDN sheet -> broken image. Resolve any
  // relative url() against the sheet's own href so the image still loads.
  function absolutizeForeignUrls(css, base) {
    if (!css || css.indexOf('url(') < 0 || !base) return css;
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => {
      const s = String(u).trim();
      if (!s || /^(data:|blob:|https?:|\/\/|#)/i.test(s)) return m;
      try { return 'url(' + q + new URL(s, base).href + q + ')'; } catch (e) { return m; }
    });
  }
  function transformForeignText(text, mode, baseHref) {
    if (!text || typeof CSSStyleSheet === 'undefined') return '';
    let sheet;
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(text); } catch (e) { return ''; }
    let rules; try { rules = sheet.cssRules; } catch (e) { return ''; }
    if (!rules) return '';
    let css = '';
    try {
      eachStyleRule(rules, '', (rule, cond) => {
        try {
          const d = transformDecl(rule.style, mode);
          if (!d) return;
          const body = rule.selectorText + '{' + d + '}';
          css += cond ? '@media ' + cond + '{' + body + '}\n' : body + '\n';
        } catch (e) {}
      });
    } catch (e) {}
    return absolutizeForeignUrls(css, baseHref);
  }
  function injectForeignCSS(mode) {
    let css = '';
    foreignActiveHrefs.forEach((href) => {
      const text = foreignCache.get(href);
      if (!text) return;
      const key = href + '|' + mode;
      let t = foreignXform.get(key);
      if (t === undefined) {
        t = transformForeignText(text, mode, href);
        if (t.length > FOREIGN_XFORM_MAX_CHARS) t = '';
        foreignXform.set(key, t);
        while ([...foreignXform.values()].reduce((n, value) => n + value.length, 0) > FOREIGN_XFORM_MAX_CHARS) {
          foreignXform.delete(foreignXform.keys().next().value);
        }
      }
      if (css.length + t.length > FOREIGN_XFORM_MAX_CHARS) return;
      css += t;
    });
    removeForeignEls();
    if (!css) return;
    try {
      const st = document.createElement('style');
      st.id = THEME_ID; // so buildThemeCSS / collectForeignHrefs skip it
      st.setAttribute('data-wo-eyeshield', '1');
      st.setAttribute('data-wo-eyeshield-mode', mode);
      st.setAttribute('data-wo-foreign', '1');
      (document.head || document.documentElement).appendChild(st);
      st.textContent = css;
      foreignEls.push(st);
    } catch (e) {}
  }
  // Fetch foreign stylesheets in the page's context with CORS and no credentials.
  // Worker permissions could reach private networks on a page's behalf; page
  // fetch rules keep that privilege boundary intact.
  const FOREIGN_CSS_MAX_BYTES = 4000000;
  const FOREIGN_CSS_TIMEOUT_MS = 8000;
  function isStylesheetContentType(value) {
    const ct = String(value || '').split(';')[0].trim().toLowerCase();
    if (!ct) return false;
    return ct === 'text/css' || ct === 'application/x-css' || ct === 'text/x-css' || ct.endsWith('+css');
  }
  async function readBoundedText(res, maxBytes) {
    if (!res.body || typeof res.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
      const text = await res.text();
      return text.length > maxBytes ? '' : text;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = '';
    for (;;) {
      const chunk = await reader.read();
      if (!chunk || chunk.done) break;
      if (!chunk.value) continue;
      bytes += chunk.value.byteLength || 0;
      if (bytes > maxBytes) { try { reader.cancel(); } catch (e) {} return ''; }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  }
  function fetchForeignSheet(href, done) {
    let settled = false;
    const finish = (css) => {
      if (settled) return;
      settled = true;
      try { done(typeof css === 'string' ? css : ''); } catch (e) {}
    };
    let controller = null;
    try { controller = typeof AbortController === 'function' ? new AbortController() : null; } catch (e) { controller = null; }
    const timer = woTimeout(() => { try { if (controller) controller.abort(); } catch (e) {} finish(''); }, FOREIGN_CSS_TIMEOUT_MS);
    let request;
    try {
      request = fetch(href, { mode: 'cors', credentials: 'omit', cache: 'force-cache', redirect: 'follow', signal: controller ? controller.signal : undefined });
    } catch (e) { clearTimeout(timer); finish(''); return; }
    Promise.resolve(request).then((res) => {
      if (!res || !res.ok) return '';
      if (!isStylesheetContentType(res.headers && res.headers.get('content-type'))) return '';
      const declared = Number((res.headers && res.headers.get('content-length')) || 0);
      if (declared && declared > FOREIGN_CSS_MAX_BYTES) return '';
      return readBoundedText(res, FOREIGN_CSS_MAX_BYTES);
    }).then((css) => { clearTimeout(timer); finish(css); }, () => { clearTimeout(timer); finish(''); });
  }
  function applyForeignCSS(mode, roots) {
    try {
      if (isManagedThemeHost()) return; // managed hosts use bespoke CSS, not the generic remap
      if (typeof fetch !== 'function' || typeof CSSStyleSheet === 'undefined') return;
      const hrefs = collectForeignHrefs(roots || rootsList());
      foreignActiveHrefs = new Set(hrefs);
      for (const href of foreignCache.keys()) {
        if (foreignActiveHrefs.has(href)) continue;
        foreignCache.delete(href);
        foreignFailedAt.delete(href);
        for (const key of foreignXform.keys()) if (key.startsWith(href + '|')) foreignXform.delete(key);
      }
      for (const href of foreignFailedAt.keys()) if (!foreignActiveHrefs.has(href)) foreignFailedAt.delete(href);
      if (!hrefs.length) { foreignToken++; removeForeignEls(); return; }
      const token = ++foreignToken;
      let cachedAny = false;
      for (let i = 0; i < hrefs.length; i++) {
        const href = hrefs[i];
        if (foreignCache.has(href)) {
          if (foreignCache.get(href) || Date.now() - (foreignFailedAt.get(href) || 0) < FOREIGN_RETRY_MS) {
            cachedAny = true;
            continue;
          }
          foreignCache.delete(href);
          foreignFailedAt.delete(href);
        }
        if (foreignFailedAt.has(href)) {
          if (Date.now() - foreignFailedAt.get(href) < FOREIGN_RETRY_MS) continue;
          foreignFailedAt.delete(href);
        }
        if (foreignPending.has(href)) continue;
        foreignPending.add(href);
        try {
          fetchForeignSheet(href, (css) => {
            foreignPending.delete(href);
            if (!foreignActiveHrefs.has(href)) return;
            const text = css && css.length <= FOREIGN_CACHE_MAX_CHARS ? css : '';
            foreignCache.delete(href);
            foreignCache.set(href, text);
            if (!text) foreignFailedAt.set(href, Date.now());
            else foreignFailedAt.delete(href);
            let total = [...foreignCache.values()].reduce((n, value) => n + value.length, 0);
            while (total > FOREIGN_CACHE_MAX_CHARS || foreignCache.size > FOREIGN_MAX_SHEETS) {
              const oldest = foreignCache.keys().next().value;
              if (oldest === undefined) break;
              total -= (foreignCache.get(oldest) || '').length;
              foreignCache.delete(oldest);
              foreignFailedAt.set(oldest, Date.now());
              for (const key of foreignXform.keys()) if (key.startsWith(oldest + '|')) foreignXform.delete(key);
            }
            if (token === foreignToken && activeRemap === mode) injectForeignCSS(mode);
          });
        } catch (e) { foreignPending.delete(href); foreignCache.set(href, ''); foreignFailedAt.set(href, Date.now()); }
      }
      if (cachedAny) injectForeignCSS(mode); // reflect current mode immediately for already-fetched sheets
    } catch (e) {}
  }

  function paletteFor(mode) {
    if (mode === 'light') {
      return {
        scheme: 'light',
        bg: '#ffffff',
        surface: '#f7f8fb',
      raised: '#eef0f4',
      input: '#ffffff',
      control: '#eef0f4',
      controlHover: '#e3e7ef',
      selected: '#e7f0ff',
      selectedText: '#0b3d91',
      primary: '#1a73e8',
      primaryText: '#ffffff',
      danger: '#c5221f',
      dangerText: '#ffffff',
      border: '#d5d9e2',
      text: '#111318',
      muted: '#555c68',
      link: '#1558c0',
      // Which of these have you already opened? Every mode forces one color
      // onto every link, and a forced link color silently takes :visited with
      // it -- so a page of search results all looked equally unread. This is
      // the one piece of state the browser keeps FOR the reader, and it is the
      // difference between a results page and a list.
      visited: '#681da8',
      focus: '#4b7bec',
      selection: '#285fbd',
    };
  }
  if (mode === 'ultra') {
    return {
        scheme: 'dark',
        bg: '#000000',
        surface: '#08090c',
      raised: '#111319',
      input: '#0d0f14',
      control: '#151821',
      controlHover: '#1d2230',
      selected: '#182947',
      selectedText: '#d8e8ff',
      primary: '#3b82f6',
      primaryText: '#ffffff',
      danger: '#f87171',
      dangerText: '#1b0505',
      border: '#2a2f3a',

      text: '#ffffff',
      muted: '#a9b0bc',
      link: '#8ab4ff',
      // Keep visited links violet and sufficiently saturated to distinguish them from unread blue.
      visited: '#c07cf0',
      focus: '#6ea8ff',
      selection: '#2f5fb0',
    };
  }
  return {
      scheme: 'dark',
      bg: '#111316',
      surface: '#181b20',
    raised: '#22262d',
    input: '#1b1f26',
    control: '#252a32',
    controlHover: '#2e3440',
    selected: '#233555',
    selectedText: '#d8e8ff',
    primary: '#3b82f6',
    primaryText: '#ffffff',
    danger: '#f87171',
    dangerText: '#1b0505',
    border: '#343a46',
    text: '#f1f3f6',
    muted: '#a8afbb',
    link: '#8ab4ff',
    visited: '#c07cf0',
    focus: '#7ba7ff',
    selection: '#2f5fb0',
  };
}

  function genericRepairCSS(mode, inShadow) {
    const p = paletteFor(mode);
    const isGH = /(^|\.)github\.com$/i.test(String(location.hostname || '').toLowerCase());
    const isXSite = /(^|\.)(x|twitter)\.com$/i.test(String(location.hostname || '').toLowerCase());
    /* X is dark already and colors its own controls, so this repair only undid work the site had got
       right: dim composer icons turned white, the flat row under a post gained a pill behind every
       reply, repost and like, and its own text area became a filled box. Leave the site alone in the
       dark modes. Light has nothing native to fall back on, so it keeps the X block further down. */
    if (isXSite && mode !== 'light') return '';
    const root = inShadow ? ':host' : ':root,html,body';
    const app = inShadow
      ? ':host,:host > *'
      : 'html,body,#root,#__next,#app,#application,.app,.application,[data-reactroot],main,[role="main"]';
    const shell = ':where(header,nav,aside,footer,[role="banner"],[role="navigation"],[role="complementary"],[role="contentinfo"],[role="toolbar"],[role="menubar"],[class*="navbar" i],[class*="topbar" i],[class*="toolbar" i],[class*="sidebar" i],[class*="sidenav" i],[class*="header" i],[class*="footer" i])';
    const surface = ':where(section,article,table,thead,tbody,tfoot,tr,[role="region"],[role="tabpanel"],[role="tablist"],[role="status"],[role="alert"],[role="log"],[role="feed"],[class*="card" i],[class*="panel" i],[class*="pane" i],[class*="surface" i],[class*="paper" i],[class*="sheet" i],[class*="tile" i],[class*="badge" i],[class*="chip" i],[class*="tag" i],[class*="pill" i],[class*="chat" i],[class*="message" i],[class*="comment" i])';
    /* An overlay known only by its class name. The same names sit on the in-page pieces that open
       or hold one, and those are not raised: on the Marketplace, Fluent UI's ms-TooltipHost wrappers,
       the cellTooltip layer over every column header, a contextmenu-wrapper and a menu-item-icon
       each became a gray box. A tooltip is matched by its role alone, which every library that
       draws one sets, because "tooltip" in a class name nearly always marks the thing it explains.
       Wrapped in :where so the exclusions add no weight to the rule. */
    const raisedByClass = ':where(:where([class*="modal" i],[class*="dialog" i],[class*="drawer" i],[class*="popover" i],[class*="dropdown" i],[class*="menu" i],[class*="toast" i],[class*="flyout" i])'
      + ':not([class*="host" i],[class*="wrapper" i],[class*="container" i],[class*="trigger" i],[class*="toggle" i],[class*="icon" i],[class*="button" i],[class*="btn" i],[class*="item" i],[class*="menubar" i],[class*="menu-bar" i]))';
    const raised = ':where(dialog,[popover],[open][role="dialog"],[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="tooltip"]),' + raisedByClass;
    const text = ':where(h1,h2,h3,h4,h5,h6,p,li,dt,dd,label,small,strong,em,blockquote,figcaption,summary,legend,caption,th,td,button,[role="heading"],[class*="text" i],[class*="title" i],[class*="label" i],[class*="caption" i],[class*="description" i],[class*="subtitle" i],[class*="headline" i],[class*="message" i],[class*="comment" i])';
    const muted = ':where([class*="muted" i],[class*="secondary" i],[class*="subtle" i],[class*="meta" i],[class*="timestamp" i],[aria-disabled="true"],[disabled])';
    const field = ':where(input:not([type="image"]):not([type="range"]):not([type="checkbox"]):not([type="radio"]),textarea,select,[contenteditable="true"],[role="textbox"])';
    const button = ':where(button,input[type="button"],input[type="submit"],input[type="reset"],summary,[role="button"],a[class*="button" i],.btn,[class~="button" i],[class$="-button" i])';
    /* Not every role="button" is a button the page fills in. Tabs, the entries of a menu or command
       bar, a column header's title and its resize handle sit flat on the bar that holds them, and
       Fluent UI's action, command and icon buttons are transparent by design. Filled in, a table
       header became a row of mismatched boxes. Wrapped in :where so the exclusions add no weight. */
    const buttonFlat = ':not(:where([role="tab"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="columnheader"] *,[class*="sizer" i],[class*="resize" i],.ms-Button--action,.ms-Button--command,.ms-Button--icon))';
    const buttonSafe = button + ':not(.ytp-button):not([class*="player" i]):not([class*="video" i]):not([class*="media" i])' + buttonFlat;
    const selectedControl = ':where(button,[role="button"],.btn,[class~="button" i],[class$="-button" i],[role="tab"]):where([aria-pressed="true"],[aria-selected="true"],[aria-current="page"],.active,.selected,.is-active,[data-active="true"])';
    const primaryControl = ':where(button,input[type="submit"],[role="button"],.btn,[class~="button" i],[class$="-button" i]):where([type="submit"],[class*="primary" i],[class*="accent" i],[class*="brand" i],[data-variant*="primary" i],[data-primary="true"])';
    const dangerControl = ':where(button,[role="button"],.btn,[class~="button" i],[class$="-button" i]):where([class*="danger" i],[class*="destructive" i],[class*="delete" i],[class*="remove" i],[data-variant*="danger" i])';
    const mediaControl = ':where([class*="player" i],[class*="video" i],[class*="media" i],[class*="audio" i]) :where(button,[role="button"],svg,path)';
    const code = ':where(pre,code,kbd,samp,mark)';
    const vars = [
      '--bs-body-bg:' + p.bg,
      '--bs-body-color:' + p.text,
      '--bs-secondary-bg:' + p.surface,
      '--bs-tertiary-bg:' + p.raised,
      '--bs-border-color:' + p.border,
      '--bs-link-color:' + p.link,
      '--mui-palette-background-default:' + p.bg,
      '--mui-palette-background-paper:' + p.surface,
      '--mui-palette-text-primary:' + p.text,
      '--mui-palette-text-secondary:' + p.muted,
      '--mat-sys-background:' + p.bg,
      '--mat-sys-surface:' + p.surface,
      '--mat-sys-surface-container:' + p.raised,
      '--mat-sys-on-background:' + p.text,
      '--mat-sys-on-surface:' + p.text,
      '--mantine-color-body:' + p.bg,
      '--mantine-color-text:' + p.text,
      '--chakra-colors-bg:' + p.bg,
      '--chakra-colors-fg:' + p.text,
      '--ant-color-bg-base:' + p.bg,
      '--ant-color-bg-container:' + p.surface,
      '--ant-color-bg-elevated:' + p.raised,
      '--ant-color-text:' + p.text,
      '--ant-color-text-secondary:' + p.muted,
      '--ant-color-border:' + p.border,
      '--ant-color-primary:' + p.primary,
      '--color-canvas-default:' + p.bg,
      '--color-canvas-subtle:' + p.surface,
      '--color-canvas-inset:' + p.raised,
      '--color-fg-default:' + p.text,
      '--color-fg-muted:' + p.muted,
      '--color-border-default:' + p.border,
      '--color-accent-fg:' + p.link,
      '--bgColor-default:' + p.bg,
      '--bgColor-muted:' + p.surface,
      '--fgColor-default:' + p.text,
      '--fgColor-muted:' + p.muted,
      '--borderColor-default:' + p.border,
      '--button-default-bgColor-rest:' + p.control,
      '--button-default-fgColor-rest:' + p.text,
      '--button-primary-bgColor-rest:' + p.primary,
      '--button-primary-fgColor-rest:' + p.primaryText,
    ].join(' !important;') + ' !important;';
    return root + '{' + vars + 'color-scheme:' + p.scheme + ' !important;accent-color:' + p.link + ' !important;background-color:' + p.bg + ' !important;color:' + p.text + ' !important;}'
      + app + '{background-color:' + p.bg + ' !important;color:' + p.text + ' !important;}'
      // shell (header/nav/sidebar/footer): like surface, don't invent a bg/border box — the
      // remap darkens the nav's own background, so forcing p.surface just made a lighter bar
      // + a border line at the top. Recolor text only; real nav bg comes from the remap.
      + shell + '{color:' + p.text + ' !important;}'
      // Recolor text in generic content containers without inventing surfaces. Keep backgrounds for raised overlays and
      // navigation shells.
      + surface + '{color:' + p.text + ' !important;}'
      + raised + '{background-color:' + p.raised + ' !important;color:' + p.text + ' !important;border-color:' + p.border + ' !important;}'
      + text + '{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
      + muted + '{color:' + p.muted + ' !important;-webkit-text-fill-color:currentColor !important;}'
      + 'a[href],[role="link"]{color:' + p.link + ' !important;-webkit-text-fill-color:currentColor !important;}'
      // Restore :visited after forcing link colors. Repeat -webkit-text-fill-color:currentColor
      // because an explicit fill otherwise paints over the visited color.
      + 'a[href]:visited,[role="link"]:visited{color:' + p.visited + ' !important;-webkit-text-fill-color:currentColor !important;}'
      + field + '{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;caret-color:' + p.text + ' !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
      /* A real field owns its box, so it takes the input color. A contenteditable is usually an app's own
         inline editor sitting directly on a card -- X's composer -- where an input color paints a visible
         box inside the card. Text, caret, placeholder and border still apply to both. */
      + field + ':not([contenteditable="true"]){background-color:' + p.input + ' !important;}'
      + field + '::placeholder{color:' + p.muted + ' !important;-webkit-text-fill-color:' + p.muted + ' !important;opacity:1 !important;}'
      + 'input[type="checkbox"],input[type="radio"],input[type="range"]{accent-color:' + p.primary + ' !important;}'
      + buttonSafe + '{background-color:' + p.control + ' !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
      + buttonSafe + ':hover{background-color:' + p.controlHover + ' !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;}'
      + buttonSafe + ':focus-visible,' + field + ':focus-visible{outline:2px solid ' + p.focus + ' !important;outline-offset:2px !important;border-color:' + p.focus + ' !important;}'
      + buttonSafe + ' :where(svg,path,use),'+ buttonSafe + ':where(svg,path,use){color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;}'
      + selectedControl + '{background-color:' + p.selected + ' !important;color:' + p.selectedText + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.focus + ' !important;box-shadow:none !important;}'
      + selectedControl + ' *{color:inherit !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}'
      + primaryControl + '{background-color:' + p.primary + ' !important;color:' + p.primaryText + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.primary + ' !important;box-shadow:none !important;}'
      + primaryControl + ' *{color:inherit !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}'
      + dangerControl + '{background-color:' + p.danger + ' !important;color:' + p.dangerText + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.danger + ' !important;box-shadow:none !important;}'
      + dangerControl + ' *{color:inherit !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}'
      + buttonSafe + ':disabled,' + buttonSafe + '[disabled],' + buttonSafe + '[aria-disabled="true"]{background-color:' + p.surface + ' !important;color:' + p.muted + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;opacity:.72 !important;box-shadow:none !important;}'
      + mediaControl + '{background-color:transparent !important;background-image:none !important;color:inherit !important;-webkit-text-fill-color:currentColor !important;border-color:transparent !important;box-shadow:none !important;filter:none !important;}'
      + code + '{background-color:' + p.raised + ' !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;}'
      + 'hr{border-color:' + p.border + ' !important;}'
      // Suppress persistent layout outlines missed by color remapping. Preserve :focus and :focus-visible rings.
      + '*:not(:focus):not(:focus-visible){outline-color:transparent !important;}'
      + 'img,picture,video,canvas,svg,iframe,embed,object{filter:none !important;}'
      // GitHub fallback repairs: outrank buttonSafe to preserve branded primary controls.
      // Keep floating-label placeholders hidden until focus so forced placeholder visibility
      // does not overlap their labels.
      + (isGH
        ? buttonSafe + '[class*="primary" i]{background-color:#2da44e !important;border-color:#2da44e !important;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;}'
          + buttonSafe + '[class*="primary" i]:hover{background-color:#2c974b !important;border-color:#2c974b !important;}'
          + '[class*="CtaFormControl" i] input:not(:focus)::placeholder,[class*="FormControl" i]:has(label[class*="FormControl-label" i]) input:not(:focus)::placeholder{color:transparent !important;-webkit-text-fill-color:transparent !important;}'
        : '')
      + (isXSite && mode === 'light'
        ? 'html body :where(button,[role="button"],a[role="button"],div[role="button"]){background-color:' + p.control + ' !important;background-image:none !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
          + 'html body :where(button,[role="button"],a[role="button"],div[role="button"]) *{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}'
          + 'html body :where(div,section,aside):has([href*="privacy" i]),html body :where(div,section,aside):has([href*="cookies" i]),html body :where(div,section,aside):has(button):has(a[href*="privacy" i]){background-color:' + p.surface + ' !important;background-image:none !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
          + 'html body :where(div,section,aside):has([href*="privacy" i]) *,html body :where(div,section,aside):has([href*="cookies" i]) *,html body :where(div,section,aside):has(button):has(a[href*="privacy" i]) *{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + 'html body :where([class*="bg-black" i],[class*="bg-\\[black\\]" i],[class*="bg-\\[\\#000" i],[class*="bg-neutral-950" i],[class*="bg-zinc-950" i],[class*="bg-slate-950" i],[class*="bg-gray-950" i]){background-color:#111318 !important;background-image:none !important;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;border-color:#111318 !important;}'
          + 'html body :where([class*="bg-black" i],[class*="bg-\\[black\\]" i],[class*="bg-\\[\\#000" i],[class*="bg-neutral-950" i],[class*="bg-zinc-950" i],[class*="bg-slate-950" i],[class*="bg-gray-950" i]) *{color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}'
          + 'html body :where(div,section,aside,footer)[class*="two-col" i],html body :where(div,section,aside,footer)[class*="cookie" i],html body :where(div,section,aside,footer)[class*="privacy" i]{background-color:' + p.surface + ' !important;background-image:none !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
          + 'html body :where(div,section,aside,footer)[class*="two-col" i] *,html body :where(div,section,aside,footer)[class*="cookie" i] *,html body :where(div,section,aside,footer)[class*="privacy" i] *{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + 'html body :where(div,section,aside)[class*="end-[3vw]" i][class*="bottom-[3vw]" i],html body :where(div,section,aside)[class*="z-[1000]" i][class*="rounded" i][class*="fixed" i]{background-color:' + p.surface + ' !important;background-image:none !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;box-shadow:0 12px 28px rgba(15,23,42,.16) !important;}'
          + 'html body :where(div,section,aside)[class*="end-[3vw]" i][class*="bottom-[3vw]" i] *,html body :where(div,section,aside)[class*="z-[1000]" i][class*="rounded" i][class*="fixed" i] *{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
        : '');
  }

  /* Anything painted by the channel swatch keeps its own color. */
  const NOT_SWATCH = ':not(.ytp-swatch-background-color)';



  function managedShadowCSS(mode) {
    switch (managedThemeHostName()) {
      case 'youtube': return siteCSSOf('youtubeShadowCSS', mode);
      case 'reddit': return siteCSSOf('redditShadowCSS', mode);
      case 'chatgpt': return siteCSSOf('chatGPTCSS', mode, true);
      case 'google': return siteCSSOf('googleShadowCSS', mode);
      default: return '';
    }
  }

  function youtubePalette(remap) {
    if (remap === 'light') return {
      scheme: 'light', bg: '#ffffff', surface: '#ffffff', raised: '#f1f1f1',
      chip: '#f1f1f1', selected: '#ffffff', selectedText: '#0f0f0f',
      input: '#ffffff', button: '#f8f8f8', border: '#d3d3d3',
      text: '#0f0f0f', muted: '#606060', disabled: '#909090', link: '#065fd4',
    };
    const ultra = remap === 'ultra';
    return {
      scheme: 'dark', bg: ultra ? '#000000' : '#0f0f0f', surface: ultra ? '#050505' : '#0f0f0f',
      raised: ultra ? '#080808' : '#212121', chip: ultra ? '#151515' : '#272727',
      selected: ultra ? '#262626' : '#f1f1f1', selectedText: ultra ? '#f1f1f1' : '#0f0f0f',
      input: ultra ? '#050505' : '#121212', button: ultra ? '#111111' : '#272727',
      border: ultra ? '#242424' : '#303030', text: '#f1f1f1',
      muted: '#aaaaaa', disabled: '#717171', link: '#3ea6ff',
    };
  }









  function scopedSelectors(bases, suffixes) {
    const baseList = Array.isArray(bases) ? bases : String(bases || '').split(',');
    const suffixList = Array.isArray(suffixes) ? suffixes : [suffixes || ''];
    const out = [];
    for (let i = 0; i < baseList.length; i++) {
      const base = String(baseList[i] || '').trim();
      if (!base) continue;
      for (let j = 0; j < suffixList.length; j++) out.push(base + String(suffixList[j] || ''));
    }
    return out.join(',');
  }

  function youtubeTextVars(text) {
    return '--yt-spec-text-primary:' + text + ' !important;'
      + '--yt-spec-text-primary-inverse:' + text + ' !important;'
      + '--yt-spec-static-brand-black:' + text + ' !important;'
      + '--yt-spec-static-brand-white:' + text + ' !important;'
      + '--yt-spec-text-secondary:' + text + ' !important;';
  }

  /* Light keeps YouTube's own Subscribe: a black pill that turns into a soft gray one once you have
     subscribed. An outlined white button read as heavier than the page around it. */
  function youtubeSubscribePalette(p) {
    const light = p.scheme === 'light';
    return {
      bg: light ? '#0f0f0f' : p.chip,
      text: light ? '#ffffff' : p.text,
      border: light ? 'transparent' : p.border,
      subscribedBg: light ? 'rgba(0,0,0,0.05)' : p.chip,
      subscribedText: light ? '#0f0f0f' : p.text,
      subscribedBorder: light ? 'transparent' : p.border,
    };
  }


















  // Exclude Twitch usernames from every broad !important text rule. Their inline hues identify
  // participants, including within generated Text-class wrappers.
  const TWITCH_CHAT_NAME = '.chat-line__username,.chat-author__display-name';
  const TWITCH_NOT_CHAT_NAME = ':not(.chat-line__username):not(.chat-author__display-name)'
    + ':not(.chat-line__username *):not(.chat-author__display-name *)';








  function googlePaletteFor(mode) {
    const p = paletteFor(mode);
    if (mode === 'light') {
      return {
        scheme: 'light',
        bg: '#ffffff',
        surface: '#ffffff',
        raised: '#f8fafd',
        input: '#ffffff',
        chip: '#f1f3f4',
        row: '#f1f3f4',
        hover: '#f1f3f4',
        border: '#dadce0',
        text: '#202124',
        muted: '#5f6368',
        icon: '#3c4043',
        link: '#1a0dab',
        visited: '#681da8',
      };
    }
    return {
      scheme: p.scheme,
      bg: p.bg,
      surface: p.surface,
      raised: p.raised,
      input: p.input,
      chip: p.control,
      row: p.surface,
      hover: p.raised,
      border: p.border,
      text: p.text,
      muted: p.muted,
      icon: p.text,
      link: p.link,
      visited: p.visited,
    };
  }























  // Set readable selection colors in every mode; native selection remapping can produce low-contrast highlights.
  function selectionCSS(mode) {
    const bg = mode === 'light' ? '#285fbd' : '#2f5fb0';
    return '::selection,*::selection,#search ::selection,#search *::selection,#rso ::selection,#rso *::selection{background:' + bg + ' !important;background-color:' + bg + ' !important;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;text-shadow:none !important;}'
      + '::-moz-selection,*::-moz-selection,#search ::-moz-selection,#search *::-moz-selection,#rso ::-moz-selection,#rso *::-moz-selection{background:' + bg + ' !important;background-color:' + bg + ' !important;color:#ffffff !important;text-shadow:none !important;}';
  }
  function themeHeader(remap) {
    return 'html{color-scheme:' + (remap === 'light' ? 'light' : 'dark') + ' !important;}'
      + (ownsPageBackground(remap) ? ''
        : 'html,body{background-color:' + BASE_BG[remap] + ' !important;' + (remap === 'light' ? 'color:#202124 !important;' : '') + '}')
      + 'img,picture,video,canvas,svg,iframe,embed,object{filter:none !important;}'
      + '@media print{#' + SCRIM_ID + '{display:none !important;}}';
  }
  /* COST-03: top-frame-only site themes resolve lazily because registration order varies. Frames without them use generic
     theming. */
  var __eyeSitesResolved = false;
  var __eyeSites = null;
  /* Cache found builders only; a sites file loaded later must recover an earlier miss. */
  function eyeSites() {
    if (__eyeSitesResolved) return __eyeSites;
    try { if (!(globalThis.__woEyeSites && typeof globalThis.__woEyeSites.factory === 'function')) return null; } catch (_) { return null; }
    __eyeSitesResolved = true;
    try {
      var reg = globalThis.__woEyeSites;
      if (reg && typeof reg.factory === 'function') {
        __eyeSites = reg.factory({
          paletteFor: paletteFor,
          isYouTubeHost: isYouTubeHost,
          isYouTubeMusicHost: isYouTubeMusicHost,
          youtubePalette: youtubePalette,
          TWITCH_NOT_CHAT_NAME: TWITCH_NOT_CHAT_NAME,
          youtubeSubscribePalette: youtubeSubscribePalette,
          youtubeTextVars: youtubeTextVars,
          isTwitchHost: isTwitchHost,
          redditNativePage: redditNativePage,
          googlePaletteFor: googlePaletteFor,
          NOT_SWATCH: NOT_SWATCH,
          scopedSelectors: scopedSelectors,
          TWITCH_CHAT_NAME: TWITCH_CHAT_NAME,
          isChatGPTHost: isChatGPTHost,
          isGoogleHost: isGoogleHost,
          isGitHubHost: isGitHubHost,
          isStackOverflowHost: isStackOverflowHost,
          isHackerNewsHost: isHackerNewsHost,
          isWikipediaHost: isWikipediaHost,
          isRedditHost: isRedditHost,
          isAmazonHost: isAmazonHost,
          isDuckDuckGoHost: isDuckDuckGoHost,
        });
      }
    } catch (_) { __eyeSites = null; }
    return __eyeSites;
  }
  function siteCSSOf(name, a, b) {
    try {
      var set = eyeSites();
      var fn = set && set[name];
      return fn ? String(fn(a, b) || '') : '';
    } catch (_) { return ''; }
  }

  function themeFooter(remap) {
    let siteCSS = '';
    switch (managedThemeHostName()) {
      case 'google':
        siteCSS = remap === 'light' ? siteCSSOf('googleLightCSS') : siteCSSOf('googleDarkCSS', remap);
        break;
      case 'github':
        siteCSS = siteCSSOf('githubCSS', remap);
        break;
      case 'stackoverflow':
        siteCSS = siteCSSOf('stackOverflowCSS', remap);
        break;
      case 'hackernews':
        siteCSS = siteCSSOf('hackerNewsCSS', remap);
        break;
      case 'wikipedia':
        siteCSS = siteCSSOf('wikipediaCSS', remap);
        break;
      case 'youtube':
        siteCSS = remap === 'light' ? siteCSSOf('youtubeLightCSS') : siteCSSOf('youtubeDarkCSS', remap);
        break;
      case 'youtubemusic':
        siteCSS = siteCSSOf('youtubeMusicCSS', remap);
        break;
      case 'twitch':
        siteCSS = remap === 'light' ? siteCSSOf('twitchLightCSS') : siteCSSOf('twitchDarkCSS', remap);
        break;
      case 'chatgpt':
        siteCSS = siteCSSOf('chatGPTCSS', remap, false);
        break;
      case 'reddit':
        siteCSS = siteCSSOf('redditCSS', remap);
        break;
      case 'amazon':
        siteCSS = siteCSSOf('amazonCSS', remap);
        break;
      case 'duckduckgo':
        siteCSS = siteCSSOf('duckDuckGoCSS', remap);
        break;
      default:
        siteCSS = '';
    }
    return siteCSS + selectionCSS(remap); // dark / ultra: give them the same crisp selection
  }
  const X_HOST_RE = /(^|\.)(x|twitter)\.com$/i;
  function isXHost() { return X_HOST_RE.test(String(location.hostname || '').toLowerCase()); }
  // ---------- main ----------
  let lastAppliedMode = null;
  // ---------- Discord: drive its NATIVE theme (it ships polished light + dark themes via
  // <html> classes theme-dark/theme-darker/images-dark). Remapping a dark-built app to light
  // produced the broken half-dark/half-light look, so for Discord we just flip its own
  // theme classes per mode and skip the generic remap entirely.
  const DISCORD_HOST_RE = /(^|\.)discord\.com$/i;
  function isDiscordHost() { return DISCORD_HOST_RE.test(String(location.hostname || '').toLowerCase()); }
  // Spotify web is a DARK-NATIVE app. The generic remap strips its panel backgrounds and
  // blanks parts of the library/player UI, so Spotify gets a managed Encore-variable path
  // plus explicit shell repairs instead of the generic stylesheet remap.
  const SPOTIFY_HOST_RE = /(^|\.)spotify\.com$/i;
  function isSpotifyHost() { return SPOTIFY_HOST_RE.test(String(location.hostname || '').toLowerCase()); }
  // Spotify web themes itself entirely through its Encore CSS variables. Drive THOSE per mode
  // (instead of the generic remap, which strips its panel backgrounds and blanks the main view).
  // Brand/semantic colors (green/blue/red/orange) are left untouched. !important + the encore
  // class selectors override Spotify's own theme rule; our <style> is appended last so it wins.
  function spotifyThemeCSS(mode) {
    var p;
    if (mode === 'light') p = {
      bg: '#f4f5f7', hi: '#eef0f4', press: '#e2e5eb', elev: '#ffffff', elevHi: '#f1f3f6', elevPress: '#e4e8ef',
      text: '#121212', sub: '#5b6068', ess: '#121212', essSub: '#6a6f78', dec: '#121212', decSub: '#dadbe0',
      tinted: '#0000000d', tintedHi: '#00000017', tintedPress: '#00000024',
      control: '#f1f3f6', controlHi: '#e5e8ee', border: '#d8dbe2', input: '#ffffff',
    };
    else if (mode === 'ultra') p = {
      bg: '#000000', hi: '#0b0c0e', press: '#000000', elev: '#0d0e11', elevHi: '#16181c', elevPress: '#08090b',
      text: '#f3f5f8', sub: '#a9b0bc', ess: '#f3f5f8', essSub: '#8a909b', dec: '#f3f5f8', decSub: '#1a1c20',
      tinted: '#ffffff12', tintedHi: '#ffffff20', tintedPress: '#ffffff30',
      control: '#15171b', controlHi: '#20242a', border: '#252a31', input: '#0d0e11',
    };
    else p = { // dark
      bg: '#16181a', hi: '#1f2227', press: '#000000', elev: '#1f2227', elevHi: '#2a2e34', elevPress: '#191b1f',
      text: '#f3f5f8', sub: '#b3b6bd', ess: '#f3f5f8', essSub: '#8a8f97', dec: '#f3f5f8', decSub: '#2a2e34',
      tinted: '#ffffff1a', tintedHi: '#ffffff24', tintedPress: '#ffffff36',
      control: '#24282f', controlHi: '#2f343d', border: '#343a44', input: '#1f2227',
    };
    var sel = ':root,html,body,.encore-dark-theme,.encore-light-theme,[class*="encore-dark-theme" i],[class*="encore-light-theme" i]';
    var appShell = 'html body :is(#main,[data-testid="root"],.Root,.Root__top-container,.Root__main-view,.main-view-container,.main-view-container__scroll-node)';
    var chromeShell = 'html body :is([data-testid="global-nav-bar"],#global-nav-bar,[data-testid="now-playing-bar"],[data-testid="left-sidebar"],[data-testid="right-sidebar"],.Root__globalNav,.Root__top-bar,.Root__now-playing-bar,.Root__nav-bar,.Root__right-sidebar,.main-topBar-container,.main-nowPlayingBar-container)';
    var panelShell = 'html body :is(.main-yourLibraryX-library,.main-yourLibraryX-entryPoints,.main-card-card,.main-shelf-shelf,.main-trackList-trackList,[data-testid="playlist-tracklist"],[data-testid="tracklist-row"],[data-testid="artist-page"],[data-testid="album-page"],[data-testid="playlist-page"],[data-testid="home-page"],[data-testid="right-sidebar"])';
    /* entityTitle is the page's <h1> text, not a surface. Giving it a panel background painted an
       opaque box across the playlist header artwork, so it takes the panel color only. */
    var titleText = 'html body [data-testid="entityTitle"]';
    var controls = 'html :where(input:not([type="range"]),textarea,select,[role="textbox"],[contenteditable="true"],button,[role="button"],a[role="button"],[data-testid*="button" i])';
    var contrastSets = '.encore-inverted-light-set,.encore-inverted-dark-set,.encore-bright-accent-set,.encore-over-media-set';
    var contrastScopes = 'html.spotify__container--is-web body :is(' + contrastSets + ')';
    var contrastButton = 'html.spotify__container--is-web body :is(button,[role="button"],a[role="button"])';
    var contrastSurface = function (state) {
      return contrastButton + state + ':is(' + contrastSets + '),' + contrastButton + state + ' :is(' + contrastSets + ')';
    };
    var icons = 'html body :is([data-testid="global-nav-bar"],[data-testid="now-playing-bar"],[data-testid="left-sidebar"],[data-testid="right-sidebar"],.Root__globalNav,.Root__now-playing-bar,.Root__nav-bar,.Root__right-sidebar,.main-view-container) :where(svg,path,use)';
    var textScopes = 'html body :is(.main-view-container,.Root__nav-bar,.Root__right-sidebar,.Root__globalNav,.Root__now-playing-bar,[data-testid="global-nav-bar"],[data-testid="left-sidebar"],[data-testid="right-sidebar"],[data-testid="now-playing-bar"])';
    var lightBackdrop = 'html body :is(.Root,.Root__top-container,.Root__main-view,.Root__now-playing-bar,.Root__globalNav,[data-testid="root"],#main)';
    var lightGradientBits = 'html body :is(.main-home-homeHeader,.main-home-filterChipsContainer,.main-home-content,.main-topBar-background,.main-topBar-overlay,.main-actionBarBackground-background,.main-entityHeader-background,.main-entityHeader-overlay,.main-entityHeader-gradient,.main-view-container__mh-header,.main-view-container__mh-footer,[data-testid="home-page"] > div:first-child)';
    var lightHomeFilterBackdrop = 'html body .main-view-container__scroll-node main[aria-label] > div > div:has([aria-label="Home filters"]) > div:first-child';
    var bars = 'html body :is([data-testid="global-nav-bar"],[data-testid="now-playing-bar"],.Root__globalNav,.Root__now-playing-bar)';
    var barControls = bars + ' :is(button,[role="button"]):not(:has(.encore-inverted-light-set,.encore-bright-accent-set)):not([aria-checked="true"],[aria-pressed="true"])';
    var tertiary = 'html body :is(button,[role="button"],a)[class*="button-tertiary"]:not([aria-checked="true"],[aria-pressed="true"]):not(:hover,:focus-visible)';
    var topbarFill = 'html body header[data-testid="topbar"] > div:not(:has([data-testid="topbar-content-wrapper"]))';
    var entityHeader = 'html body [data-testid="entity-header"] > div[style*="--background-base"]';
    var npv = 'html body #Desktop_PanelContainer_Id';
    var nativeScopes = ':is(' + npv + ':has(video),' + npv + ' :is([data-testid="lyrics-npv-section"],[data-testid="npv-artist-bio-button"]))';
    var nativeDark = '--background-base:#121212 !important;--background-highlight:#1f1f1f !important;--background-press:#000000 !important;'
      + '--background-elevated-base:#1f1f1f !important;--background-elevated-highlight:#2a2a2a !important;--background-elevated-press:#191919 !important;'
      + '--background-tinted-base:#ffffff1a !important;--background-tinted-highlight:#ffffff24 !important;--background-tinted-press:#ffffff36 !important;'
      + '--text-base:#ffffff !important;--text-subdued:#b3b3b3 !important;--essential-base:#ffffff !important;--essential-subdued:#7c7c7c !important;'
      + '--decorative-base:#ffffff !important;--decorative-subdued:#292929 !important;color-scheme:dark !important;';
    var lightPlayerBar = 'html body :is(.Root__now-playing-bar,[data-testid="now-playing-bar"],.main-nowPlayingBar-container,.main-nowPlayingBar-nowPlayingBar,footer[role="contentinfo"])';
    var lightRootShell = 'html.spotify__container--is-web,html.spotify__container--is-web body,html.spotify__container--is-web body #main,html.spotify__container--is-web body #main > div,html.spotify__container--is-web body .Root,html.spotify__container--is-web body .Root > div,html.spotify__container--is-web body [data-testid="root"],html.spotify__container--is-web body [data-testid="root"] > div';
    var lightLayoutSurfaces = 'html.spotify__container--is-web body :is(#Desktop_LeftSidebar_Id,#Desktop_RightSidebar_Id,[id^="Desktop_LeftSidebar"],[id^="Desktop_RightSidebar"],[data-testid="global-nav-bar"],[data-testid="left-sidebar"],[data-testid="right-sidebar"],[data-testid="now-playing-bar"],[data-testid="LayoutResizer__resize-bar"],footer[role="contentinfo"],#main > div > div:last-child,#main div:has(> [data-testid="now-playing-bar"]),#main div:has([data-testid="signup-bar"]),.Root__globalNav,.Root__nav-bar,.Root__right-sidebar,.Root__now-playing-bar,.main-nowPlayingBar-container,.main-nowPlayingBar-nowPlayingBar,.YourLibraryX,[class*="YourLibrary" i])';
    var lightLegalLinks = 'html.spotify__container--is-web body :is(#Desktop_LeftSidebar_Id,[id^="Desktop_LeftSidebar"],.Root__nav-bar,[data-testid="left-sidebar"],[data-testid="left-sidebar-footer"],[data-testid="left-sidebar-legal-links"]) :where(footer,[class*="legal" i],[class*="privacy" i],a[href*="privacy" i],a[href*="cookie" i],a[href*="accessibility" i])';
    var lightSidebarLegalText = 'html.spotify__container--is-web body :is([data-testid="left-sidebar-footer"],[data-testid="left-sidebar-legal-links"]) :where(a,span,p,small,button,div)';
    var lightScrollFooter = 'html.spotify__container--is-web body :is(.main-view-container__scroll-node footer,.main-view-container__scroll-node [data-testid*="footer" i],.main-view-container__scroll-node [class*="links-group" i])';
    /* www.spotify.com (account, Premium, Support) has its own header, built dark with white links and
       logo. Light gave it half a theme: a light bar with the links still white on the account page, or
       a near-black "Premium plans" on the black bar elsewhere. Light makes the whole header light. */
    function spotifySiteHeaderCSS(mode, p) {
      if (mode !== 'light' || typeof location === 'undefined' || !/^www\.spotify\.com$/i.test(String(location.hostname || ''))) return '';
      const head = 'html body header[class*="mh-header"]';
      return head + ',' + head + ' :where(nav,div,ul,li,section){background-color:' + p.bg + ' !important;}'
        + head + ' :where(a,button,span,p,h2,h3,strong,small){color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;}'
        + head + ' :where(svg,svg path,svg use){fill:' + p.text + ' !important;color:' + p.text + ' !important;}'
        + head + ' :where([class*="dropdown" i],[class*="menu" i],[role="menu"],[aria-expanded="true"] + *){background-color:' + p.elev + ' !important;border-color:' + p.border + ' !important;}'
        + head + ' :where(a,button):hover{background-color:' + p.controlHi + ' !important;}';
    }
    return sel + '{'
      + '--background-base:' + p.bg + ' !important;--background-highlight:' + p.hi + ' !important;--background-press:' + p.press + ' !important;'
      + '--background-elevated-base:' + p.elev + ' !important;--background-elevated-highlight:' + p.elevHi + ' !important;--background-elevated-press:' + p.elevPress + ' !important;'
      + '--background-tinted-base:' + p.tinted + ' !important;--background-tinted-highlight:' + p.tintedHi + ' !important;--background-tinted-press:' + p.tintedPress + ' !important;'
      + '--text-base:' + p.text + ' !important;--text-subdued:' + p.sub + ' !important;'
      + '--essential-base:' + p.ess + ' !important;--essential-subdued:' + p.essSub + ' !important;'
      + '--decorative-base:' + p.dec + ' !important;--decorative-subdued:' + p.decSub + ' !important;color-scheme:' + (mode === 'light' ? 'light' : 'dark') + ' !important;}'
      // Force the root backdrop so no native dark shows through as black bars (esp. in light mode).
      + 'html,body,#main{background:' + p.bg + ' !important;}'
      + appShell + '{background:' + p.bg + ' !important;color:' + p.text + ' !important;}'
      + chromeShell + '{background:' + p.elev + ' !important;color:' + p.text + ' !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
      + 'html body :is(.skeleton-card,[class~="skeleton"],[class*="Skeleton"],[data-testid*="skeleton" i]){background-color:' + p.control + ' !important;background-image:none !important;}'
      + 'html body :is(.skeleton-card,[class~="skeleton"],[class*="Skeleton"],[data-testid*="skeleton" i]) :where(div,span){background-color:' + p.controlHi + ' !important;background-image:none !important;}'
      + panelShell + '{background-color:' + p.elev + ' !important;background-image:none !important;color:' + p.text + ' !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
      + titleText + '{background-color:transparent !important;background-image:none !important;color:' + p.text + ' !important;box-shadow:none !important;}'
      + controls + '{color:var(--text-base,' + p.text + ') !important;-webkit-text-fill-color:currentColor !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
      /* A tint, never an opaque fill: Spotify's list rows put a full-size role="button" overlay ON TOP of the
         row, so an opaque hover color paints out the playlist name and subtitle underneath it. */
      + controls + ':not(:where(' + contrastSets + ')):where(:hover,[aria-expanded="true"],[aria-pressed="true"],[aria-selected="true"]){background-color:' + p.tintedHi + ' !important;color:var(--text-base,' + p.text + ') !important;}'
      + 'html :where(input:not([type="range"]),textarea,select,[role="textbox"],[contenteditable="true"]){background-color:' + p.input + ' !important;color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;caret-color:' + p.text + ' !important;}'
      + icons + '{color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;}'
      + 'html :where(img,picture,video,canvas,iframe,embed,object){filter:none !important;background-color:transparent !important;}'
      + (mode === 'light'
        ? lightRootShell + '{background:' + p.bg + ' !important;background-image:none !important;color:' + p.text + ' !important;}'
          + lightRootShell + '::before,' + lightRootShell + '::after{background:transparent !important;background-image:none !important;box-shadow:none !important;}'
          + lightLayoutSurfaces + '{background:' + p.elev + ' !important;background-image:none !important;color:' + p.text + ' !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
          + lightLayoutSurfaces + '::before,' + lightLayoutSurfaces + '::after{background:transparent !important;background-image:none !important;border-color:transparent !important;box-shadow:none !important;}'
          + lightBackdrop + '{background:' + p.bg + ' !important;}'
          + lightGradientBits + '{background:' + p.elev + ' !important;background-image:none !important;color:' + p.text + ' !important;box-shadow:none !important;}'
          + lightHomeFilterBackdrop + ',' + lightHomeFilterBackdrop + '[class]{background-color:' + p.elev + ' !important;background-image:none !important;box-shadow:none !important;}'
          + lightHomeFilterBackdrop + '::before,' + lightHomeFilterBackdrop + '::after{background:transparent !important;background-color:transparent !important;background-image:none !important;box-shadow:none !important;}'
          /* The home and page headers take a color from the top item and lay 60% black over it, a dark
             band in Light. Keep a faint wash of that color instead. */
          + 'html body .main-view-container__scroll-node main > div > div[style*="background-color"]:first-child{background-image:linear-gradient(rgba(255,255,255,.92) 0%,' + p.elev + ' 100%) !important;}'
          /* The row scroll fades are dark (rgba(18,18,18,.7)) and smeared the covers at each edge. */
          + 'html body section[data-shelf] > div[style*="--scrollAnimationRange"]::before{background-image:linear-gradient(90deg,' + p.elev + 'd9 0%,transparent 100%) !important;}'
          + 'html body section[data-shelf] > div[style*="--scrollAnimationRange"]::after{background-image:linear-gradient(-90deg,' + p.elev + 'd9 0%,transparent 100%) !important;}'
          /* Spotify's white pills (Log in, Explore Premium, the chosen filter) vanished on the white page.
             A soft gray keeps their shape and their native black text. */
          + 'html.spotify__container--is-web body .encore-inverted-light-set{--background-base:#e3e6eb !important;--background-highlight:#d8dce3 !important;--background-press:#cbd0d9 !important;}'
          + lightGradientBits + '::before,' + lightGradientBits + '::after{background:' + p.elev + ' !important;background-image:none !important;box-shadow:none !important;}'
          + lightPlayerBar + '{background:' + p.elev + ' !important;background-image:none !important;border-top:0 !important;box-shadow:0 -8px 0 0 ' + p.elev + ' !important;outline-color:transparent !important;}'
          + lightPlayerBar + ' > :where(div,section,footer){background:' + p.elev + ' !important;background-image:none !important;border-top:0 !important;box-shadow:none !important;outline-color:transparent !important;}'
          + lightPlayerBar + '::before,' + lightPlayerBar + '::after{background:' + p.elev + ' !important;background-image:none !important;border-color:transparent !important;box-shadow:none !important;}'
          + lightLegalLinks + '{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + lightLegalLinks + ' :where(a,span,p,small,button,div){color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + lightSidebarLegalText + '{color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + lightScrollFooter + '{background:' + p.elev + ' !important;background-image:none !important;color:' + p.text + ' !important;border-color:' + p.border + ' !important;box-shadow:none !important;}'
          + lightScrollFooter + ' :where(h1,h2,h3,h4,p,span,a,li,button,small,strong,em){color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + 'html body [data-testid="home-page"] :is([class*="background" i],[class*="gradient" i]):not(img):not(picture):not(video):not(canvas):not(svg):not(path){background:' + p.elev + ' !important;background-image:none !important;}'
          + 'html body :is(.Root__nav-bar,[data-testid="left-sidebar"],.Root__right-sidebar,[data-testid="right-sidebar"],.Root__now-playing-bar,[data-testid="now-playing-bar"])::before,html body :is(.Root__nav-bar,[data-testid="left-sidebar"],.Root__right-sidebar,[data-testid="right-sidebar"],.Root__now-playing-bar,[data-testid="now-playing-bar"])::after{background:' + p.elev + ' !important;background-image:none !important;}'
        : '')
      // Spotify is dark-built: a lot of its text is HARDCODED white (rgba(255,255,255,.x)),
      // not driven by --text-base — so on a light background it's invisible (the "empty" center).
      // In LIGHT mode only, force content text dark. Encore wraps text in [data-encore-id="text"/"type"];
      // also cover raw text in the main view, sidebars, top nav, and player bar. Album art is untouched.
      + (mode === 'light'
        /* Text follows the color of the scope it is in: dark on the page, white in the parts left as
           Spotify draws them. Text Spotify marks as muted takes the scope's muted color. Both are set
           outright, because Spotify also hard-codes white on some of the same elements. */
        ? textScopes + ' :where(h1,h2,h3,h4,h5,h6,p,span,a,li,button,small,strong,em,[role="text"],[data-encore-id="text"],[data-encore-id="type"]):not([class*="encore-internal-color-text-subdued"]),' +
          'html :is([data-encore-id="text"],[data-encore-id="type"]):not([class*="encore-internal-color-text-subdued"]){background-color:transparent !important;color:var(--text-base,#121212) !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + 'html body [class*="encore-internal-color-text-subdued"]{color:var(--text-subdued,' + p.sub + ') !important;-webkit-text-fill-color:currentColor !important;text-shadow:none !important;}'
          + 'html body :is(a,button):hover [class*="encore-internal-color-text-subdued"],html body a[class*="encore-internal-color-text-subdued"]:hover{color:var(--text-base,' + p.text + ') !important;}'
          /* Header and player bar controls are a soft gray, like Spotify's own, and go dark under the
             pointer. A control that is switched on keeps Spotify's green. */
          + barControls + ',' + barControls + ' :where(svg,path,use){color:' + p.sub + ' !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;}'
          + barControls + ':is(:hover,:focus-visible),' + barControls + ':is(:hover,:focus-visible) :where(svg,path,use){color:' + p.text + ' !important;}'
          /* Spotify's quiet icon buttons (shuffle, download, more) are its muted color, not full black. */
          + tertiary + ',' + tertiary + ' :where(svg,path,use){color:var(--text-subdued,' + p.sub + ') !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;}'
          + bars + ' svg[class*="-logo"],' + bars + ' svg[class*="-logo"] :where(path,use){color:#1db954 !important;fill:#1db954 !important;}'
          /* Spotify draws these bars in white on its dark page. */
          + 'html body :is([data-testid="playback-progressbar"],[data-testid="volume-bar"]) :where(div){--bg-color:#0000002e !important;--fg-color:' + p.text + ' !important;}'
          + 'html body :is([data-testid="playback-progressbar"],[data-testid="volume-bar"]):hover :where(div){--fg-color:#1db954 !important;}'
          /* The bar that slides in over a playlist takes a dark color from the cover, with 60% black on it. */
          + topbarFill + '{background-color:' + p.elev + ' !important;box-shadow:0 1px 0 ' + p.border + ' !important;}'
          + topbarFill + ' > div{background-color:transparent !important;background-image:none !important;}'
          /* A playlist, album or artist header is a dark block in a color taken from the cover. Keep that
             color as a pale tint, and give the text inside it the page's own colors: Spotify sets
             near-white ones inline for the dark version. */
          + entityHeader + '{background-color:' + p.elev + ' !important;background-image:linear-gradient(color-mix(in srgb,var(--background-base) 24%,#ffffff),color-mix(in srgb,var(--background-base) 10%,#ffffff)) !important;}'
          + entityHeader + '::before,' + entityHeader + '::after{background:transparent !important;background-image:none !important;}'
          + 'html body section[data-testid] > div > div[style*="--background-base"]:first-child:empty{background-color:transparent !important;background-image:linear-gradient(color-mix(in srgb,var(--background-base) 10%,#ffffff),transparent) !important;}'
          + 'html body main [style*="--text-"]{--text-base:' + p.text + ' !important;--text-subdued:' + p.sub + ' !important;--essential-base:' + p.ess + ' !important;--essential-subdued:' + p.essSub + ' !important;--decorative-base:' + p.dec + ' !important;}'
          /* Controls Spotify draws for use over artwork are white on translucent black. On the page they
             become a light pill with dark text, which also reads over a cover. */
          + 'html.spotify__container--is-web body .encore-over-media-set{--background-base:#eef0f4e6 !important;--background-highlight:#e3e6ebf2 !important;--background-press:#d8dce3 !important;--text-base:' + p.text + ' !important;--text-subdued:' + p.sub + ' !important;--essential-base:' + p.ess + ' !important;}'
          /* The Now Playing view is built for white text on a video, a lyric card and an artist photo.
             Those keep Spotify's own dark palette; a panel with no video stays light around them. */
          + nativeScopes + '{' + nativeDark + 'color:#ffffff !important;}'
          + nativeScopes + ' .encore-inverted-light-set{--background-base:#ffffff !important;--background-highlight:#f0f0f0 !important;--background-press:#c7c7c7 !important;}'
          + nativeScopes + ' .encore-over-media-set{--background-base:#0000008a !important;--background-highlight:#000000a6 !important;--background-press:#000000b3 !important;--text-base:#ffffff !important;--text-subdued:#b3b3b3 !important;--essential-base:#ffffff !important;}'
        : 'html.spotify__container--is-web body :where(button,[role="button"],a[role="button"],[data-testid*="button" i]){color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;}'
          + 'html.spotify__container--is-web body :where(button,[role="button"],a[role="button"],[data-testid*="button" i]) :where(span,div,[data-encore-id="text"],[data-encore-id="type"],svg,path,use){color:' + p.text + ' !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}')
      /* Encore contrast sets pair their own foreground with white, dark or accent surfaces. */
      + contrastSurface('') + '{background-color:var(--background-base) !important;}'
      + contrastSurface(':hover') + '{background-color:var(--background-highlight,var(--background-base)) !important;}'
      + contrastSurface(':active') + '{background-color:var(--background-press,var(--background-base)) !important;}'
      + contrastScopes + '{color:var(--text-base,' + p.text + ') !important;-webkit-text-fill-color:currentColor !important;}'
      + contrastScopes + ' :where(span,div,a,button,strong,em,[data-encore-id="text"],[data-encore-id="type"],svg,path,use){color:var(--text-base,' + p.text + ') !important;-webkit-text-fill-color:currentColor !important;fill:currentColor !important;stroke:currentColor !important;text-shadow:none !important;}'
      /* Right-click and profile menus paint a fixed #282828 rather than the variables, so in Light
         they stayed dark with dark text on them. */
      + 'html body :is([data-tippy-root],#context-menu) [role="menu"]{background-color:' + p.elev + ' !important;color:' + p.text + ' !important;box-shadow:0 8px 24px rgba(0,0,0,' + (mode === 'light' ? '0.18' : '0.5') + ') !important;}'
      + 'html body :is([data-tippy-root],#context-menu) [role="menu"] :where(div:not([role]):empty,hr){background-color:' + p.border + ' !important;}'
      + 'html body :is([data-tippy-root],#context-menu) [role="menu"] :is([role="menuitem"],[role="menuitemcheckbox"],button):is(:hover,:focus-visible){background-color:' + p.controlHi + ' !important;}'
      + 'html body :is([data-tippy-root],#context-menu) [role="menu"] :where(span,a,button,svg,path){color:' + p.text + ' !important;fill:currentColor !important;}'
      + spotifySiteHeaderCSS(mode, p);
  }
  // Re-inject Spotify's theme <style> at the END of <head> so it beats Spotify's own
  // stylesheets (which load AFTER our early inject) in the source-order/!important tie.
  let __woSpotReapplyScheduled = false;
  function injectSpotifyTheme(mode) {
    if (!isSpotifyHost()) return;
    removeThemeEls(); activeRemap = mode; themedOnce = true;
    const sst = document.createElement('style');
    sst.id = THEME_ID; sst.setAttribute('data-wo-eyeshield', '1'); sst.setAttribute('data-wo-eyeshield-mode', mode);
    sst.textContent = spotifyThemeCSS(mode);
    try { (document.head || document.documentElement).appendChild(sst); themeEls.push(sst); } catch (e) {}
    keepSpotifyThemeLast();
  }
  /* Spotify can drop our style element while it hydrates, and the page stayed dark until a timer
     put it back. Put it back the moment it goes. The style is all !important, so where it sits does
     not matter, and moving it about to stay last only fought Spotify and pinned the page. Capped so
     a page that keeps removing it cannot keep us busy. */
  let spotifyHeadObserver = null;
  let spotifyThemeReturns = 0;
  function keepSpotifyThemeLast() {
    if (spotifyHeadObserver) return;
    try {
      spotifyHeadObserver = woObserver(function (muts) {
        if (spotifyThemeReturns >= 40 || !themeEls.length) return;
        const ours = themeEls[themeEls.length - 1];
        if (!ours || ours.isConnected || ours.id !== THEME_ID) return;
        for (var k = 0; k < muts.length; k++) {
          if (Array.prototype.indexOf.call(muts[k].removedNodes || [], ours) < 0) continue;
          spotifyThemeReturns++;
          try { (document.head || document.documentElement).appendChild(ours); } catch (e) {}
          watchSpotifyHead();
          return;
        }
      });
      watchSpotifyHead();
    } catch (e) { spotifyHeadObserver = null; }
  }
  /* Only <head> and <html> themselves: a whole-document watch would wake on every node Spotify adds. */
  function watchSpotifyHead() {
    if (!spotifyHeadObserver) return;
    try { spotifyHeadObserver.observe(document.documentElement, { childList: true }); } catch (e) {}
    try { if (document.head) spotifyHeadObserver.observe(document.head, { childList: true }); } catch (e) {}
  }
  const DISCORD_THEME_CLASSES = ['theme-light', 'theme-lighter', 'theme-dark', 'theme-darker'];
  const DISCORD_IMG_CLASSES = ['images-light', 'images-dark'];
  let discordOrigTheme = null; // Discord's own theme classes, captured once so 'off' can restore them
  let discordObserver = null;
  function discordDesired(mode) {
    if (mode === 'light') return { theme: ['theme-light', 'theme-lighter'], img: 'images-light' };
    if (mode === 'ultra') return { theme: ['theme-dark', 'theme-darker'], img: 'images-dark' };
    return { theme: ['theme-dark'], img: 'images-dark' }; // dark
  }
  // Discord re-scopes its theme on CHILD elements too (div/nav/section all carry
  // theme-dark/theme-darker/images-dark), so swapping only <html> left those subtrees dark.
  // We swap EVERY theme-scoped element and re-fix as Discord mounts new themed nodes (popouts/modals).
  const DISCORD_THEME_SEL = '[class*="theme-light"],[class*="theme-lighter"],[class*="theme-dark"],[class*="theme-darker"]';
  let discordWant = null, discordRescanT = 0;
  function discordHasTheme(el) {
    const cl = el.classList; if (!cl) return false;
    for (var i = 0; i < DISCORD_THEME_CLASSES.length; i++) if (cl.contains(DISCORD_THEME_CLASSES[i])) return true;
    return false;
  }
  function discordElOk(el, want) {
    const cl = el.classList; if (!cl) return true;
    for (var i = 0; i < want.theme.length; i++) if (!cl.contains(want.theme[i])) return false;
    if (!cl.contains(want.img)) return false;
    var all = DISCORD_THEME_CLASSES.concat(DISCORD_IMG_CLASSES);
    for (var j = 0; j < all.length; j++) {
      if (want.theme.indexOf(all[j]) < 0 && all[j] !== want.img && cl.contains(all[j])) return false;
    }
    return true;
  }
  function discordFixEl(el, want) {
    const cl = el.classList; if (!cl) return;
    DISCORD_THEME_CLASSES.concat(DISCORD_IMG_CLASSES).forEach(function (c) { cl.remove(c); });
    want.theme.forEach(function (c) { cl.add(c); });
    cl.add(want.img);
  }
  function discordAllThemeEls() {
    var out = [];
    try { var n = document.querySelectorAll(DISCORD_THEME_SEL); for (var i = 0; i < n.length; i++) out.push(n[i]); } catch (e) {}
    var h = document.documentElement; // ensure <html> is themed even if it currently lacks the class
    if (h && out.indexOf(h) < 0) out.push(h);
    return out;
  }
  function discordRescan() {
    if (!discordWant) return;
    var els = discordAllThemeEls();
    for (var i = 0; i < els.length; i++) if (!discordElOk(els[i], discordWant)) discordFixEl(els[i], discordWant);
  }
  function discordSchedule() {
    if (discordRescanT) return;
    discordRescanT = woTimeout(function () { discordRescanT = 0; discordRescan(); }, 50);
  }
  function applyDiscordTheme(mode) {
    discordWant = discordDesired(mode);
    if (discordOrigTheme === null) {
      var hcl = document.documentElement && document.documentElement.classList;
      discordOrigTheme = hcl ? DISCORD_THEME_CLASSES.concat(DISCORD_IMG_CLASSES).filter(function (c) { return hcl.contains(c); }) : [];
    }
    discordRescan(); // swap all currently themed elements now
    if (discordObserver) { try { discordObserver.disconnect(); } catch (e) {} }
    try {
      /* Fixed inside the callback, which runs before the next paint. A timer here let every panel
         Discord mounted show its dark theme for about 55 ms, which read as a flash. */
      var fixNow = function (el) { if (discordWant && discordHasTheme(el) && !discordElOk(el, discordWant)) discordFixEl(el, discordWant); };
      const discordGuarded = themeWriteGuard(() => { discordRescan(); });
      let discordBurst = 0, discordBurstStart = 0;
      discordObserver = woObserver(function (muts) {
        if (!discordWant) return;
        const now = Date.now();
        if (now - discordBurstStart > 1000) { discordBurstStart = now; discordBurst = 0; }
        if (++discordBurst > 40) { discordGuarded(); return; }
        for (var k = 0; k < muts.length; k++) {
          var m = muts[k];
          if (m.type === 'attributes') {
            if (m.target && m.target.nodeType === 1) fixNow(m.target);
          } else if (m.type === 'childList' && m.addedNodes) {
            for (var a = 0; a < m.addedNodes.length; a++) {
              var nd = m.addedNodes[a];
              if (!nd || nd.nodeType !== 1) continue;
              fixNow(nd);
              if (nd.firstElementChild && nd.querySelectorAll) {
                try { var inner = nd.querySelectorAll(DISCORD_THEME_SEL); for (var q = 0; q < inner.length; q++) fixNow(inner[q]); } catch (e) { discordSchedule(); }
              }
            }
          }
        }
      });
      discordObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) { discordObserver = null; }
  }
  /* The mode hint is here at document_start. Waiting for the worker let Discord paint its own dark
     shell first, which read as dark, then light. Discord's own default is dark, so that is what
     switching EyeShield off restores when nothing had been set yet. */
  function applyDiscordThemeEarly() {
    const hinted = window.__wardenOneEyeShieldPreloadMode;
    if (!isDiscordHost() || (hinted !== 'light' && hinted !== 'dark' && hinted !== 'ultra')) return;
    applyDiscordTheme(hinted);
    if (discordOrigTheme && !discordOrigTheme.length) discordOrigTheme = ['theme-dark', 'images-dark'];
  }
  function restoreDiscordTheme() {
    if (discordObserver) { try { discordObserver.disconnect(); } catch (e) {} discordObserver = null; }
    if (discordRescanT) { try { clearTimeout(discordRescanT); } catch (e) {} discordRescanT = 0; }
    discordWant = null;
    if (discordOrigTheme === null) return;
    var want = {
      theme: discordOrigTheme.filter(function (c) { return c.indexOf('theme-') === 0; }),
      img: (discordOrigTheme.filter(function (c) { return c.indexOf('images-') === 0; })[0] || 'images-dark')
    };
    var els = discordAllThemeEls();
    for (var i = 0; i < els.length; i++) discordFixEl(els[i], want);
  }

  /* Select GitHub’s native theme only after its stylesheet loads; activate data-href placeholders as needed.
     Prefer the user’s variant, then plain light/dark. Store original page values on the isolated window
     so replacement copies restore the page’s state rather than the previous copy’s overrides. */
  try { applyDiscordThemeEarly(); } catch (e) {}
  const GITHUB_THEME_ATTRS = ['data-color-mode', 'data-light-theme', 'data-dark-theme'];
  let githubWant = null;
  let githubVariant = null;
  let githubObserver = null;
  let githubToken = 0;
  /* A theme stylesheet still on its way: the switch has not had its chance yet. */
  let githubLoading = false;
  function githubSheetLoaded(name) {
    try {
      const links = document.querySelectorAll('link[href]');
      for (let i = 0; i < links.length; i++) {
        const href = links[i].getAttribute('href') || '';
        if (href.indexOf('/' + name + '-') < 0 || !/\.css(\?|#|$)/.test(href)) continue;
        if (links[i].sheet) return true;
        /* While the page is still parsing, a stylesheet GitHub put in its own head holds the
           first paint until it loads, so the switch can happen now instead of after a dark frame. */
        if (document.readyState === 'loading' && !links[i].hasAttribute('data-href')) return true;
      }
    } catch (_) {}
    return false;
  }
  function githubLoadSheet(name, done) {
    let ph = null;
    try { ph = document.querySelector('link[data-color-theme="' + CSS.escape(name) + '"][data-href]'); } catch (_) {}
    if (!ph) { done(false); return; }
    let settled = false;
    const finish = (ok) => { if (!settled) { settled = true; done(ok); } };
    woOn(ph, 'load', () => finish(true), { once: true });
    woOn(ph, 'error', () => finish(false), { once: true });
    woTimeout(() => finish(!!ph.sheet), 6000);
    if (ph.getAttribute('href')) { if (ph.sheet) finish(true); return false; }
    /* Asked for while the head is still arriving, the sheet holds the first paint like GitHub's
       own, so the page never shows in the theme it is leaving. The mark is dropped after a
       moment so a stalled download cannot keep the page blank. */
    const early = document.readyState === 'loading' && !document.body;
    if (early) {
      try { ph.setAttribute('blocking', 'render'); } catch (_) {}
      woTimeout(() => { try { ph.removeAttribute('blocking'); } catch (_) {} }, 3000);
    }
    ph.setAttribute('href', ph.getAttribute('data-href'));
    return early;
  }
  /* Put GitHub's attributes back without forgetting what the page had. */
  function githubRelease() {
    githubWant = null;
    githubVariant = null;
    const orig = window.__wardenOneGitHubThemeOrig;
    const h = document.documentElement;
    if (!orig || !h) return;
    GITHUB_THEME_ATTRS.forEach((a) => {
      try { if (orig[a] == null) h.removeAttribute(a); else h.setAttribute(a, orig[a]); } catch (_) {}
    });
  }
  function githubAssertTheme() {
    const h = document.documentElement;
    if (!h || !githubWant || !githubVariant) return;
    const variantAttr = githubWant === 'light' ? 'data-light-theme' : 'data-dark-theme';
    if (h.getAttribute('data-color-mode') === githubWant && h.getAttribute(variantAttr) === githubVariant) return;
    holdTransitionsForSwitch();
    if (h.getAttribute('data-color-mode') !== githubWant) h.setAttribute('data-color-mode', githubWant);
    if (h.getAttribute(variantAttr) !== githubVariant) h.setAttribute(variantAttr, githubVariant);
  }
  function applyGitHubNativeTheme(mode) {
    const h = document.documentElement;
    if (!h) return;
    if (!window.__wardenOneGitHubThemeOrig) {
      const orig = {};
      GITHUB_THEME_ATTRS.forEach((a) => { orig[a] = h.getAttribute(a); });
      window.__wardenOneGitHubThemeOrig = orig;
    }
    const want = mode === 'light' ? 'light' : 'dark';
    const chosen = window.__wardenOneGitHubThemeOrig[want === 'light' ? 'data-light-theme' : 'data-dark-theme'] || want;
    const candidates = chosen === want ? [want] : [chosen, want];
    const token = ++githubToken;
    const hold = (variant) => {
      if (token !== githubToken) return;
      githubWant = want;
      githubVariant = variant;
      githubAssertTheme();
      /* GitHub rewrites these when the reader changes theme or a page swaps in; hold the mode.
         The assert only writes on a difference, so its own writes settle after one callback. */
      try {
        if (!githubObserver) { const guarded = themeWriteGuard(githubAssertTheme); githubObserver = woObserver(() => { guarded(); }); }
        githubObserver.observe(h, { attributes: true, attributeFilter: GITHUB_THEME_ATTRS });
      } catch (_) {}
      /* Anything the readability guard judged against the old theme is judged again. */
      scheduleContrastGuard(mode);
    };
    for (let i = 0; i < candidates.length; i++) {
      if (githubSheetLoaded(candidates[i])) { githubLoading = false; hold(candidates[i]); return; }
    }
    githubLoading = true;
    (function tryLoad(i) {
      if (i >= candidates.length) { if (token === githubToken) githubLoading = false; return; }
      let early = false;
      early = githubLoadSheet(candidates[i], (ok) => {
        if (token !== githubToken) return;
        if (ok) { githubLoading = false; hold(candidates[i]); return; }
        if (early) githubRelease();
        tryLoad(i + 1);
      }) === true;
      /* Nothing paints until that sheet is in, so the switch can be made now. */
      if (early && token === githubToken) hold(candidates[i]);
    })(0);
  }
  function restoreGitHubNativeTheme() {
    githubToken++;
    githubWant = null;
    githubVariant = null;
    if (githubObserver) { try { githubObserver.disconnect(); } catch (_) {} }
    const orig = window.__wardenOneGitHubThemeOrig;
    if (!orig) return;
    window.__wardenOneGitHubThemeOrig = null;
    const h = document.documentElement;
    if (!h) return;
    GITHUB_THEME_ATTRS.forEach((a) => {
      try { if (orig[a] == null) h.removeAttribute(a); else h.setAttribute(a, orig[a]); } catch (_) {}
    });
  }
  /* Like Discord: start from the mode hint while GitHub's head is still arriving, so a fresh page
     does not paint in GitHub's own theme before the settings reach this frame. */
  function applyGitHubThemeEarly() {
    const hinted = window.__wardenOneEyeShieldPreloadMode;
    if (!isGitHubThemedPage() || (hinted !== 'light' && hinted !== 'dark' && hinted !== 'ultra')) return;
    if (document.readyState !== 'loading') return;
    let watch = null;
    const stop = () => { if (watch) { try { watch.disconnect(); } catch (_) {} watch = null; } };
    const want = hinted === 'light' ? 'light' : 'dark';
    const tryStart = () => {
      if (githubWant || cfg.enabled === false) { stop(); return; }
      /* Wait for the wanted theme's own link, or its placeholder, to be in the head. Starting on
         the first theme link to arrive gave up when that one was for the other theme. */
      const h = document.documentElement;
      const chosen = (h && h.getAttribute(want === 'light' ? 'data-light-theme' : 'data-dark-theme')) || want;
      const ready = [chosen, want].some((name) => {
        try {
          return githubSheetLoaded(name) || !!document.querySelector('link[data-color-theme="' + CSS.escape(name) + '"][data-href]');
        } catch (_) { return false; }
      });
      if (!ready) return;
      applyGitHubNativeTheme(hinted);
      if (githubWant) stop();
    };
    tryStart();
    if (githubWant || !document.documentElement) return;
    try {
      watch = woObserver(tryStart);
      watch.observe(document.documentElement, { childList: true, subtree: true });
      woOn(document, 'DOMContentLoaded', stop, { once: true });
    } catch (_) { stop(); }
  }
  try { applyGitHubThemeEarly(); } catch (e) {}

  /* Use ChatGPT’s native theme classes/attributes; the signed-out build also needs its stylesheet rule.
     Flip nested dark/light scopes as React adds them, not just html. Keep original values across
     replacement copies and restore each scope when disabled. */
  let chatgptWant = null;
  let chatgptObserver = null;
  let chatgptRescanTimer = 0;
  /* Switch both the theme class and data-theme attribute: signed-in builds can use the attribute to select all color
     tokens. */
  const chatgptFlipped = new Map(); // inner element -> { cls, attr }: what it had before
  function chatgptOther() { return chatgptWant === 'light' ? 'dark' : 'light'; }
  function chatgptScopeSelector(which) { return '.' + which + ',[data-theme="' + which + '"]'; }
  function chatgptAssertRoot() {
    const h = document.documentElement;
    if (!h || !chatgptWant) return;
    const other = chatgptOther();
    if (h.classList.contains(other)) h.classList.remove(other);
    if (!h.classList.contains(chatgptWant)) h.classList.add(chatgptWant);
    if (h.getAttribute('data-theme') !== chatgptWant) h.setAttribute('data-theme', chatgptWant);
    if (h.style.colorScheme !== chatgptWant) h.style.colorScheme = chatgptWant;
  }
  function chatgptRescan() {
    if (!chatgptWant) return;
    const h = document.documentElement;
    const other = chatgptOther();
    chatgptFlipped.forEach((_, el) => { if (!el.isConnected) chatgptFlipped.delete(el); });
    let nodes;
    try { nodes = document.querySelectorAll(chatgptScopeSelector(other)); } catch (_) { return; }
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el === h) continue;
      let had = chatgptFlipped.get(el);
      if (!had) { had = { cls: null, attr: null }; chatgptFlipped.set(el, had); }
      if (el.classList.contains(other)) {
        if (had.cls == null) had.cls = other;
        el.classList.remove(other);
        el.classList.add(chatgptWant);
      }
      if (el.getAttribute('data-theme') === other) {
        if (had.attr == null) had.attr = other;
        el.setAttribute('data-theme', chatgptWant);
      }
    }
  }
  function chatgptAssertTheme() {
    chatgptAssertRoot();
    chatgptRescan();
  }
  function chatgptScheduleRescan() {
    if (chatgptRescanTimer) return;
    chatgptRescanTimer = woTimeout(() => { chatgptRescanTimer = 0; chatgptRescan(); }, 50);
  }
  function applyChatGPTNativeTheme(mode) {
    const h = document.documentElement;
    if (!h) return;
    if (!window.__wardenOneChatGPTThemeOrig) {
      window.__wardenOneChatGPTThemeOrig = {
        dark: h.classList.contains('dark'), light: h.classList.contains('light'),
        theme: h.getAttribute('data-theme'), scheme: h.style.colorScheme || '',
      };
    }
    chatgptWant = mode === 'light' ? 'light' : 'dark';
    chatgptAssertTheme();
    /* ChatGPT re-applies its own choice when the system theme changes, and React restores a
       scope's class or theme when it re-renders it; hold ours. The root is held at once; inner
       scopes are collected into one rescan. Every write is on a difference only, so it settles. */
    try {
      if (!chatgptObserver) {
        chatgptObserver = woObserver((muts) => {
          if (!chatgptWant) return;
          const root = document.documentElement;
          const other = chatgptOther();
          const scoped = (n) => (n.classList && n.classList.contains(other))
            || (n.getAttribute && n.getAttribute('data-theme') === other);
          let rescan = false;
          for (let i = 0; i < muts.length; i++) {
            const m = muts[i];
            if (m.type === 'attributes') {
              if (m.target === root) chatgptAssertRoot();
              else if (m.target.nodeType === 1 && scoped(m.target)) rescan = true;
              continue;
            }
            const added = m.addedNodes;
            for (let j = 0; j < added.length && !rescan; j++) {
              const n = added[j];
              if (n.nodeType !== 1) continue;
              if (scoped(n) || (n.querySelector && n.querySelector(chatgptScopeSelector(other)))) rescan = true;
            }
          }
          if (rescan) chatgptScheduleRescan();
        });
      }
      chatgptObserver.observe(h, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    } catch (_) {}
  }
  function restoreChatGPTNativeTheme() {
    chatgptWant = null;
    if (chatgptObserver) { try { chatgptObserver.disconnect(); } catch (_) {} }
    if (chatgptRescanTimer) { try { clearTimeout(chatgptRescanTimer); } catch (_) {} chatgptRescanTimer = 0; }
    chatgptFlipped.forEach((had, el) => {
      try {
        if (had.cls) {
          el.classList.remove(had.cls === 'dark' ? 'light' : 'dark');
          el.classList.add(had.cls);
        }
        if (had.attr) el.setAttribute('data-theme', had.attr);
      } catch (_) {}
    });
    chatgptFlipped.clear();
    const orig = window.__wardenOneChatGPTThemeOrig;
    if (!orig) return;
    window.__wardenOneChatGPTThemeOrig = null;
    const h = document.documentElement;
    if (!h) return;
    try {
      h.classList.toggle('dark', !!orig.dark);
      h.classList.toggle('light', !!orig.light);
      if (orig.theme == null) h.removeAttribute('data-theme'); else h.setAttribute('data-theme', orig.theme);
      h.style.colorScheme = orig.scheme;
    } catch (_) {}
  }

  /* Remove YouTube Music's dark attribute in light mode to select native light tokens. textOnly remapping covers remaining
     hard-coded dark-page colors. */
  let ytmLight = false;
  let ytmObserver = null;
  function ytmAssertLight() {
    const h = document.documentElement;
    if (ytmLight && h && h.hasAttribute('dark')) h.removeAttribute('dark');
  }
  function restoreYouTubeMusicNativeTheme() {
    ytmLight = false;
    if (ytmObserver) { try { ytmObserver.disconnect(); } catch (_) {} }
    const orig = window.__wardenOneYouTubeMusicDarkOrig;
    if (!orig) return;
    window.__wardenOneYouTubeMusicDarkOrig = null;
    const h = document.documentElement;
    if (h && orig.value != null && !h.hasAttribute('dark')) {
      try { h.setAttribute('dark', orig.value); } catch (_) {}
    }
  }
  function applyYouTubeMusicNativeTheme(mode) {
    if (mode !== 'light') { restoreYouTubeMusicNativeTheme(); return; }
    const h = document.documentElement;
    if (!h) return;
    if (!window.__wardenOneYouTubeMusicDarkOrig) window.__wardenOneYouTubeMusicDarkOrig = { value: h.getAttribute('dark') };
    ytmLight = true;
    ytmAssertLight();
    try {
      if (!ytmObserver) ytmObserver = woObserver(() => { ytmAssertLight(); });
      ytmObserver.observe(h, { attributes: true, attributeFilter: ['dark'] });
    } catch (_) {}
  }

  /* YouTube declares its colors, hashed names included, for [light] and [dark] scopes. Marking
     <body> with the scope for the chosen mode hands every component YouTube's own palette for it,
     so parts this file has no rule for are no longer left in the other theme's colors. */
  let ytScope = null;
  let ytScopeObserver = null;
  let ytScopeBody = null;
  function ytScopeClear(b) {
    try {
      const set = b && b.getAttribute('data-wo-yt-scope');
      if (!set) return;
      b.removeAttribute(set);
      b.removeAttribute('data-wo-yt-scope');
    } catch (_) {}
  }
  function ytScopeAssert() {
    const h = document.documentElement;
    const b = document.body;
    if (!ytScope || !h || !b) return;
    if (b !== ytScopeBody) {
      ytScopeBody = b;
      try { ytScopeObserver.observe(b, { attributes: true, attributeFilter: ['light', 'dark'] }); } catch (_) {}
    }
    /* A page already in the wanted theme needs no scope: its root declares that palette. */
    if (h.hasAttribute('dark') === (ytScope === 'dark')) { ytScopeClear(b); return; }
    const other = ytScope === 'light' ? 'dark' : 'light';
    if (b.getAttribute('data-wo-yt-scope') === other) ytScopeClear(b);
    if (b.hasAttribute(other)) b.removeAttribute(other);
    if (!b.hasAttribute(ytScope)) b.setAttribute(ytScope, '');
    if (b.getAttribute('data-wo-yt-scope') !== ytScope) b.setAttribute('data-wo-yt-scope', ytScope);
  }
  function restoreYouTubeScope() {
    ytScope = null;
    ytScopeBody = null;
    if (ytScopeObserver) { try { ytScopeObserver.disconnect(); } catch (_) {} }
    ytScopeClear(document.body);
  }
  function applyYouTubeScope(mode) {
    const h = document.documentElement;
    if (!h) return;
    ytScope = mode === 'light' ? 'light' : 'dark';
    try {
      if (!ytScopeObserver) { const guarded = themeWriteGuard(ytScopeAssert); ytScopeObserver = woObserver(() => { guarded(); }); }
      /* <body> arrives after this runs at document_start, and YouTube sets its own dark mark late. */
      ytScopeObserver.observe(h, { childList: true, attributes: true, attributeFilter: ['dark'] });
    } catch (_) {}
    ytScopeBody = null;
    ytScopeAssert();
  }

  /* Twitch keys several hundred rules on its root theme class, next to the tokens the site profile
     sets. Swapping that class gives those rules Twitch's own light or dark values. Inner elements
     carrying the dark class are parts Twitch keeps dark, such as the player, and are left alone. */
  const TWITCH_ROOT_THEMES = ['tw-root--theme-dark', 'tw-root--theme-light'];
  const TWITCH_BODY_THEMES = ['dark-theme', 'light-theme'];
  let twitchWant = null;
  let twitchObserver = null;
  function twitchSwapClass(el, names, want, always) {
    if (!el || !el.classList) return;
    const other = names[want === 'dark' ? 1 : 0];
    const mine = names[want === 'dark' ? 0 : 1];
    if (!always && !el.classList.contains(other) && !el.classList.contains(mine)) return;
    if (el.classList.contains(other)) el.classList.remove(other);
    if (!el.classList.contains(mine)) el.classList.add(mine);
  }
  function twitchAssertTheme() {
    if (!twitchWant) return;
    twitchSwapClass(document.documentElement, TWITCH_ROOT_THEMES, twitchWant);
    twitchSwapClass(document.body, TWITCH_BODY_THEMES, twitchWant);
    try { if (twitchObserver && document.body) twitchObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
  }
  function twitchOwnTheme(el, names) {
    if (!el || !el.classList) return null;
    return el.classList.contains(names[0]) ? 'dark' : el.classList.contains(names[1]) ? 'light' : null;
  }
  function restoreTwitchNativeTheme() {
    twitchWant = null;
    if (twitchObserver) { try { twitchObserver.disconnect(); } catch (_) {} }
    const orig = window.__wardenOneTwitchThemeOrig;
    if (!orig) return;
    window.__wardenOneTwitchThemeOrig = null;
    if (orig.root) twitchSwapClass(document.documentElement, TWITCH_ROOT_THEMES, orig.root);
    if (orig.body) twitchSwapClass(document.body, TWITCH_BODY_THEMES, orig.body);
  }
  function applyTwitchNativeTheme(mode) {
    const h = document.documentElement;
    if (!h) return;
    const root = twitchOwnTheme(h, TWITCH_ROOT_THEMES);
    if (!window.__wardenOneTwitchThemeOrig && root) {
      window.__wardenOneTwitchThemeOrig = { root: root, body: twitchOwnTheme(document.body, TWITCH_BODY_THEMES) };
    }
    twitchWant = mode === 'light' ? 'light' : 'dark';
    try {
      const twitchGuarded = themeWriteGuard(() => { twitchAssertTheme(); });
      if (!twitchObserver) twitchObserver = woObserver(() => {
        /* Twitch writes its class after this first runs at document_start: note what it chose. */
        if (!window.__wardenOneTwitchThemeOrig) {
          const own = twitchOwnTheme(document.documentElement, TWITCH_ROOT_THEMES);
          if (own) window.__wardenOneTwitchThemeOrig = { root: own, body: twitchOwnTheme(document.body, TWITCH_BODY_THEMES) };
        }
        twitchGuarded();
      });
      twitchObserver.observe(h, { attributes: true, attributeFilter: ['class'], childList: true });
    } catch (_) {}
    twitchAssertTheme();
  }

  /* Reddit declares its light and dark palettes for theme-light and theme-dark on the root, and
     follows the system when neither is there. Naming the wanted one gives the page Reddit's own
     theme, wordmark and header included. Old Reddit has no such classes and is left to the remap. */
  const REDDIT_ROOT_THEMES = ['theme-dark', 'theme-light'];
  let redditWant = null;
  let redditObserver = null;
  function redditNativePage() {
    try {
      const cl = document.documentElement && document.documentElement.classList;
      return isRedditHost() && !!cl && (cl.contains('theme-beta') || cl.contains('theme-rpl') || cl.contains('theme-dark') || cl.contains('theme-light'));
    } catch (_) { return false; }
  }
  function redditAssertTheme() {
    if (redditWant && redditNativePage()) twitchSwapClass(document.documentElement, REDDIT_ROOT_THEMES, redditWant, true);
  }
  function restoreRedditNativeTheme() {
    redditWant = null;
    if (redditObserver) { try { redditObserver.disconnect(); } catch (_) {} }
    const orig = window.__wardenOneRedditThemeOrig;
    if (!orig) return;
    window.__wardenOneRedditThemeOrig = null;
    const cl = document.documentElement && document.documentElement.classList;
    if (!cl) return;
    try { REDDIT_ROOT_THEMES.forEach((name) => { cl.toggle(name, orig.root === (name === 'theme-dark' ? 'dark' : 'light')); }); } catch (_) {}
  }
  function applyRedditNativeTheme(mode) {
    const h = document.documentElement;
    if (!h || !redditNativePage()) return;
    if (!window.__wardenOneRedditThemeOrig) window.__wardenOneRedditThemeOrig = { root: twitchOwnTheme(h, REDDIT_ROOT_THEMES) };
    redditWant = mode === 'light' ? 'light' : 'dark';
    try {
      if (!redditObserver) { const guarded = themeWriteGuard(redditAssertTheme); redditObserver = woObserver(() => { guarded(); }); }
      redditObserver.observe(h, { attributes: true, attributeFilter: ['class'] });
    } catch (_) {}
    redditAssertTheme();
  }

  /* One entry for the sites whose own themes are switched, and one to put them all back. */
  function applyNativeTheme(mode) {
    switch (managedThemeHostName()) {
      case 'github': applyGitHubNativeTheme(mode); break;
      case 'chatgpt': applyChatGPTNativeTheme(mode); break;
      case 'youtubemusic': applyYouTubeMusicNativeTheme(mode); break;
      case 'youtube': applyYouTubeScope(mode); break;
      case 'twitch': applyTwitchNativeTheme(mode); break;
      case 'reddit': applyRedditNativeTheme(mode); break;
      default: break;
    }
  }
  function restoreNativeThemes() {
    githubLoading = false;
    restoreGitHubNativeTheme();
    restoreChatGPTNativeTheme();
    restoreYouTubeMusicNativeTheme();
    restoreYouTubeScope();
    restoreTwitchNativeTheme();
    restoreRedditNativeTheme();
  }

  /* If native theme switching clearly misses the requested background twice, fall back to generic theming.
     Wait for GitHub’s pending stylesheet; leave transparent and ambiguous backgrounds alone. */
  const NATIVE_THEME_HOSTS = ['github', 'chatgpt', 'youtubemusic'];
  let nativeCheckTimer = 0;
  function pageBackgroundLuminance() {
    const solid = (el) => {
      if (!el) return null;
      const c = ewParseRgb(getComputedStyle(el).backgroundColor);
      return c && c.a >= 0.5 ? c : null;
    };
    let c = solid(document.body) || solid(document.documentElement);
    if (!c && typeof document.elementFromPoint === 'function') {
      let el = document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight / 2));
      for (let i = 0; el && i < 25 && !c; i++, el = el.parentElement) {
        if (!isWardenOneOwnedNode(el)) c = solid(el);
      }
    }
    return c ? ewLum(c) : null;
  }
  function nativeThemeVerdict(mode) {
    let lum = null;
    try { lum = pageBackgroundLuminance(); } catch (_) { lum = null; }
    if (lum == null) return 'unknown';
    if (mode === 'light') return lum >= 0.5 ? 'ok' : (lum < 0.2 ? 'failed' : 'unknown');
    return lum <= 0.2 ? 'ok' : (lum > 0.45 ? 'failed' : 'unknown');
  }
  function fallBackFromNativeTheme() {
    nativeThemeFallback = true;
    restoreNativeThemes();
    removeThemeEls();
    lastAppliedMode = null;
    apply();
  }
  function scheduleNativeThemeCheck(mode) {
    if (nativeCheckTimer) { try { clearTimeout(nativeCheckTimer); } catch (_) {} nativeCheckTimer = 0; }
    const host = managedThemeHostName();
    if (nativeThemeFallback || NATIVE_THEME_HOSTS.indexOf(host) < 0) return;
    let misses = 0;
    const run = () => {
      nativeCheckTimer = 0;
      if (nativeThemeFallback || cfg.enabled === false || normalizeMode(cfg.eyeShieldMode) !== mode
          || managedThemeHostName() !== host) return;
      if (document.readyState === 'loading' || (host === 'github' && githubLoading)) {
        nativeCheckTimer = woTimeout(run, 1000);
        return;
      }
      if (nativeThemeVerdict(mode) !== 'failed') return;
      if (++misses < 2) { nativeCheckTimer = woTimeout(run, 2500); return; }
      fallBackFromNativeTheme();
    };
    nativeCheckTimer = woTimeout(run, 1500);
  }

  function applyTikTokTheme(mode) {
    let style = document.getElementById(THEME_ID);
    if (mode === 'off') { style?.remove(); return; }
    if (style?.getAttribute('data-wo-eyeshield-mode') === mode) return;
    const p = paletteFor(mode);
    if (!style) {
      const parent = document.head || document.documentElement;
      if (!parent) return;
      style = document.createElement('style');
      style.id = THEME_ID;
      style.setAttribute('data-wo-eyeshield', '1');
      parent.appendChild(style);
    }
    style.setAttribute('data-wo-eyeshield-mode', mode);
    /* Feed and TUX controls use different palettes. Leave media overlay tokens to the player. */
    style.textContent = `html:root{
      color-scheme:${p.scheme} !important;
      --ui-page-flat-1:${p.bg} !important;
      --ui-page-grouped-1:${p.bg} !important;
      --ui-page-flat-2:${p.surface} !important;
      --ui-page-grouped-2:${p.surface} !important;
      --ui-page-flat-3:${p.raised} !important;
      --ui-page-grouped-3:${p.raised} !important;
      --ui-sheet-flat-1:${p.surface} !important;
      --ui-sheet-grouped-1:${p.surface} !important;
      --ui-sheet-flat-2:${p.raised} !important;
      --ui-sheet-grouped-2:${p.raised} !important;
      --ui-sheet-flat-3:${p.control} !important;
      --ui-sheet-grouped-3:${p.control} !important;
      --ui-text-1:${p.text} !important;
      --ui-text-2:${p.text} !important;
      --ui-text-3:${p.muted} !important;
      --ui-text-placeholder:${p.muted} !important;
      --tux-colorBGPrimary:${p.bg} !important;
      --tux-colorBGSecondary:${p.surface} !important;
      --tux-colorBGTertiary:${p.raised} !important;
      --tux-colorBGQuaternary:${p.control} !important;
      --tux-colorBGInput:${p.input} !important;
      --tux-colorTextPrimary:${p.text} !important;
      --tux-colorTextSecondary:${p.muted} !important;
      --tux-colorTextTertiary:${p.muted} !important;
      --tux-colorLinePrimary2:${p.border} !important;
    }html body{background-color:var(--ui-page-flat-1) !important;}` + (mode === 'light' ? `
      :is([data-e2e="tiktok-logo"],[data-e2e="side-nav-utilities-get-coin"],[data-e2e="side-nav-utilities-get-app"]){
        --tux-v2-color-ui-text-1:${p.text} !important;color:${p.text} !important;
      }
      [data-e2e="tiktok-logo"] path:is([fill="#fff" i],[fill="#ffffff" i]){fill:${p.text} !important;}
    ` : '');
  }

  function apply() {
    const enabled = cfg.enabled !== false;
    const mode = normalizeMode(cfg.eyeShieldMode);
    const brightness = getBrightness();

    if (/(^|\.)tiktok\.com$/i.test(String(location.hostname || ''))) {
      removePreload();
      applyTikTokTheme(enabled ? mode : 'off');
      if (enabled && brightness < 100) ensureScrim(brightness); else removeScrim();
      if (enabled) applyAdjustFilter(); else removeAdjustFilter();
      return;
    }

    // Discord: native-theme path (no remap). Handles every case and returns.
    if (isDiscordHost()) {
      removeThemeEls(); restoreInline(); disconnectObserver(); activeRemap = null; removePreload();
      if (!enabled || mode === 'off') {
        restoreDiscordTheme(); removeScrim(); removeAdjustFilter(); lastAppliedMode = mode;
        return;
      }
      if (brightness < 100) ensureScrim(brightness); else removeScrim();
      applyAdjustFilter(brightness, getContrast(), getSaturation(), getWarmth(), getGrayscale());
      applyDiscordTheme(mode);
      lastAppliedMode = mode;
      return;
    }

    // Spotify: theme via its OWN Encore CSS variables (the generic remap blanks it). off/disabled
    // -> remove our var-style so it reverts to native. light/dark/ultra -> inject the var theme.
    if (isSpotifyHost()) {
      disconnectObserver();
      if (!enabled || mode === 'off') {
        removeThemeEls(); restoreInline(); removeScrim(); removeAdjustFilter(); activeRemap = null; lastAppliedMode = 'off'; removePreload();
        return;
      }
      if (brightness < 100) ensureScrim(brightness); else removeScrim();
      // NEVER put the Extras filter on Spotify: a `filter` on <html> creates a containing
      // block that collapses Spotify's absolutely-positioned center pane (black middle). The
      // Encore var theme recolors it without a filter; Extras (contrast/sat) are dropped here.
      removeAdjustFilter();
      if (mode !== lastAppliedMode || !themeEls.length) {
        injectSpotifyTheme(mode);
        lastAppliedMode = mode;
      }
      // Spotify hydrates + loads its CSS async; re-inject a few times after load so our style
      // ends up last and wins (this is what a manual Dark->Light swap was doing by hand).
      if (!__woSpotReapplyScheduled) {
        __woSpotReapplyScheduled = true;
        var reinj = function () { try { if (cfg.enabled !== false && normalizeMode(cfg.eyeShieldMode) !== 'off' && isSpotifyHost()) injectSpotifyTheme(normalizeMode(cfg.eyeShieldMode)); } catch (e) {} };
        [500, 1500, 3500, 6000].forEach(function (ms) { try { woTimeout(reinj, ms); } catch (e) {} });
        try { woOn(window, 'load', function () { woTimeout(reinj, 300); }, { once: true }); } catch (e) {}
      }
      removePreload();
      return;
    }

    if (!enabled) {
      restoreInline(); removeThemeEls(); activeRemap = null; lastAppliedMode = null;
      removeScrim(); removeAdjustFilter(); disconnectObserver(); removePreload();
      restoreNativeThemes();
      return;
    }

    // Cheap, flash-free adjustments — always refreshed, no theme rebuild needed.
    if (brightness < 100 && !(mode === 'light' && isYouTubeHost())) ensureScrim(brightness);
    else removeScrim();
    applyAdjustFilter(brightness, getContrast(), getSaturation(), getWarmth(), getGrayscale());

    if (mode === 'off') {
      restoreInline(); removeThemeEls(); activeRemap = null; lastAppliedMode = 'off';
      disconnectObserver(); removePreload();
      restoreNativeThemes();
      return;
    }

    // Only rebuild the color theme when the MODE actually changes (or it isn't
    // applied yet). Brightness / contrast / saturation slider tweaks keep the same
    // mode, so we skip the expensive remove+rebuild that was flashing the page on
    // every drag step. The remap is absolute by role, so re-running it is a no-op
    // for an unchanged mode anyway.
    if (lastAppliedMode && mode !== lastAppliedMode) holdTransitionsForSwitch();
    if (mode !== lastAppliedMode || !themeEls.length || (themeBuiltWithoutSites && eyeSites())) {
      restoreInline();
      removeThemeEls();
      activeRemap = mode;
      themedOnce = true;
      if (!isManagedThemeHost() || needsManagedObserverHost()) connectObserver(); // before applyTheme, so each shadow root gets observed as it's themed
      else disconnectObserver();
      const roots = themeRootsForCurrentHost();
      if (!isManagedThemeHost() || managedRemapsOwnText(mode)) buildVarRoles(roots);
      applyTheme(mode, roots);
      if (!isManagedThemeHost()) markPageRulesSeen();
      if (isGoogleHost() && mode === 'light') applyGoogleLightInline();
      else if (!isManagedThemeHost()) { applyInline(mode); applyComputedBgFix(mode); }
      applyForeignCSS(mode, roots); // recolor cross-origin (CDN) sheets we can't read directly
      lastAppliedMode = mode;
    }
    applyNativeTheme(mode);
    scheduleNativeThemeCheck(mode);
    removePreload(); // real theme is in place now
  }

  function eyeShieldProfileHost() {
    /* Chrome lists ancestor origins from parent to top, including cross-origin frames. */
    try {
      if (window !== window.top && location.ancestorOrigins?.length) {
        const host = new URL(location.ancestorOrigins[location.ancestorOrigins.length - 1]).hostname;
        if (host) return host;
      }
    } catch (_) {}
    return location.hostname;
  }
  function setConfig(raw) {
    const saved = Object.assign({}, DEFAULTS, raw || {});
    cfg = typeof WOEyeShieldProfiles === 'object'
      ? WOEyeShieldProfiles.resolve(saved, eyeShieldProfileHost()).config : saved;
    if (document.readyState === 'loading') {
      apply();
      woOn(document, 'DOMContentLoaded', apply, { once: true });
    } else {
      apply();
    }
  }
  function applyConfig(raw) {
    setConfig(raw);
    tellBadgeTheme();
  }

  /* The page badge is drawn by the bridge, in this same world. It takes its dark style while this
     page is dark, so it is told each time the settings land (the bridge reads the flag if it starts
     after this). Top frame only: the badge lives there. */
  function tellBadgeTheme() {
    if (window !== window.top) return;
    try {
      const mode = normalizeMode(cfg.eyeShieldMode);
      const dark = cfg.enabled !== false && (mode === 'dark' || mode === 'ultra');
      window.__wardenOneEyeShieldDark = dark;
      const tell = window.__wardenOneBadgePageDark;
      if (typeof tell === 'function') tell(dark);
    } catch (_) {}
  }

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

  /* Reject pulled snapshots older than the last pushed settings update; otherwise re-injection can restore the previous
     theme. */
  let lastPushAt = 0;
  function loadConfig() {
    askContentConfig(['overrides'], (res) => {
      void chrome.runtime.lastError;
      if (chrome.runtime.lastError || !res || !res.ok) return;
      const rev = Number(res.rev) || 0;
      if (lastPushAt && rev && rev < lastPushAt) return;
      applyConfig(res.overrides || {});
    });
  }

  window.__wardenOneEyeShieldApplyConfig = applyConfig;
  window.__wardenOneEyeShieldRefresh = function () {
    loadConfig();
  };

  // late-loading stylesheets (web fonts, async CSS) — re-theme after full load
  woOn(window, 'load', () => {
    if (!activeRemap || isTwitchHost() || hasOwnThemePath()) return;
    pendingSheet = true;
    scheduleRebuild();
  });

  loadConfig();

  try {
    woOnMessage((msg) => {
      if (!msg) return;
      if (msg.kind === 'config-update') { lastPushAt = Date.now(); applyConfig(msg.overrides || {}); }
      /* A tick later, so the bridge -- told the same thing in the same dispatch -- has started
         its own re-fetch first, and this request waits for that instead of taking the old one. */
      if (msg.kind === 'content-config-refresh') woTimeout(loadConfig, 0);
    });
  } catch (e) {}
}());
