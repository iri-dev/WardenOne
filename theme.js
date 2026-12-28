/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE. */
'use strict';

(() => {
  const STORAGE_KEY = 'wardenone_theme';
  const FONT_STORAGE_KEY = 'wardenone_font';
  const CONTRAST_STORAGE_KEY = 'wardenone_contrast';
  const SCALE_STORAGE_KEY = 'wardenone_text_scale';
  const SPACING_STORAGE_KEY = 'wardenone_spacing';
  /* Resolve System through prefers-color-scheme and follow changes; explicit Light/Dark wins.
     Default to Light when no choice exists. */
  const THEMES = new Set(['light', 'dark', 'system']);
  const DEFAULT_THEME = 'light';
  const FONTS = new Set(['default', 'security', 'geometric', 'rounded', 'dyslexic', 'hyperlegible']);
  const DEFAULT_FONT = 'default';
  const CONTRASTS = new Set(['default', 'colorblind', 'high']);
  const SCALES = new Set(['default', 'large', 'xlarge']);
  const SPACINGS = new Set(['standard', 'relaxed']);
  const root = document.documentElement;
  let selected = DEFAULT_THEME;
  let resolved = 'light';
  let selectedFont = DEFAULT_FONT;

  function normalize(value) {
    return THEMES.has(value) ? value : DEFAULT_THEME;
  }

  function normalizeFont(value) {
    return FONTS.has(value) ? value : DEFAULT_FONT;
  }

  function applyFont(value) {
    selectedFont = normalizeFont(value);
    root.setAttribute('data-wardenone-font', selectedFont);
  }

  function applyA11y(attr, allowed, fallback, value) {
    const clean = allowed.has(value) ? value : fallback;
    root.setAttribute(attr, clean);
    return clean;
  }

  function readKeyMirror(key) {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch (_) { return null; }
  }
  function writeKeyMirror(key, value) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); } catch (_) {}
  }

  function applyAllA11yFromMirror() {
    applyFont(readKeyMirror(FONT_STORAGE_KEY));
    applyA11y('data-wardenone-contrast', CONTRASTS, 'default', readKeyMirror(CONTRAST_STORAGE_KEY));
    applyA11y('data-wardenone-text-scale', SCALES, 'default', readKeyMirror(SCALE_STORAGE_KEY));
    applyA11y('data-wardenone-spacing', SPACINGS, 'standard', readKeyMirror(SPACING_STORAGE_KEY));
  }

  const darkQuery = (() => {
    try { return typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null; } catch (_) { return null; }
  })();

  function resolve(value) {
    if (value === 'light' || value === 'dark') return value;
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }

  function label() {
    if (selected === 'system') return 'System theme (' + resolved + ' right now)';
    return selected.charAt(0).toUpperCase() + selected.slice(1) + ' theme';
  }

  /* The root carries data-wardenone-theme too (applyTheme writes the choice there), so a bare
     attribute selector would take <html> for a control: it got aria-pressed="true" and a click
     listener, and every click anywhere on the page re-saved the current theme -- which, with
     nothing stored, turned "no choice yet" into an explicit one on the first click. */
  function controls() {
    return Array.from(document.querySelectorAll('[data-wardenone-theme]')).filter((el) => el !== root);
  }

  function syncControls() {
    controls().forEach((control) => {
      const active = control.getAttribute('data-wardenone-theme') === selected;
      control.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-wardenone-theme-status]').forEach((status) => {
      status.textContent = label();
    });
  }

  /* The choice is the attribute the controls read; what it resolves to is the one the CSS
     reads (data-wardenone-theme-resolved), so the palette rules never have to know about
     "system". color-scheme follows the resolved value in theme.css, so form controls and
     scrollbars follow too. */
  function applyTheme(value) {
    selected = normalize(value);
    resolved = resolve(selected);
    root.setAttribute('data-wardenone-theme', selected);
    root.setAttribute('data-wardenone-theme-resolved', resolved);
    syncControls();
  }

  /* Mirror the stored theme synchronously for first paint; chrome.storage.local remains authoritative.
     Missing or blocked mirror storage falls back to Light. */
  function readMirror() {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null; } catch (_) { return null; }
  }
  function writeMirror(value) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, value); } catch (_) {}
  }

  function saveTheme(value) {
    applyTheme(value);
    writeMirror(selected);
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    chrome.storage.local.set({ [STORAGE_KEY]: selected });
  }

  function bindControls() {
    controls().forEach((control) => {
      control.addEventListener('click', () => saveTheme(control.getAttribute('data-wardenone-theme')));
    });
    syncControls();
  }

  applyTheme(readMirror());
  applyAllA11yFromMirror();

  /* An open page follows the operating system while the choice is "system". */
  try {
    if (darkQuery && typeof darkQuery.addEventListener === 'function') {
      darkQuery.addEventListener('change', () => { if (selected === 'system') applyTheme(selected); });
    } else if (darkQuery && typeof darkQuery.addListener === 'function') {
      darkQuery.addListener(() => { if (selected === 'system') applyTheme(selected); });
    }
  } catch (_) {}

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(STORAGE_KEY, (stored) => {
        if (chrome.runtime && chrome.runtime.lastError) return;
        const storedTheme = stored && stored[STORAGE_KEY];
        applyTheme(storedTheme);
        writeMirror(selected);
        if (storedTheme && !THEMES.has(storedTheme)) chrome.storage.local.set({ [STORAGE_KEY]: selected });
      });
      try {
        chrome.storage.local.get([FONT_STORAGE_KEY, CONTRAST_STORAGE_KEY, SCALE_STORAGE_KEY, SPACING_STORAGE_KEY], (stored) => {
          if (chrome.runtime && chrome.runtime.lastError) return;
          const storedFont = stored && stored[FONT_STORAGE_KEY];
          applyFont(storedFont);
          writeKeyMirror(FONT_STORAGE_KEY, selectedFont);
          if (storedFont && !FONTS.has(storedFont)) chrome.storage.local.set({ [FONT_STORAGE_KEY]: selectedFont });
          writeKeyMirror(CONTRAST_STORAGE_KEY, applyA11y('data-wardenone-contrast', CONTRASTS, 'default', stored && stored[CONTRAST_STORAGE_KEY]));
          writeKeyMirror(SCALE_STORAGE_KEY, applyA11y('data-wardenone-text-scale', SCALES, 'default', stored && stored[SCALE_STORAGE_KEY]));
          writeKeyMirror(SPACING_STORAGE_KEY, applyA11y('data-wardenone-spacing', SPACINGS, 'standard', stored && stored[SPACING_STORAGE_KEY]));
        });
      } catch (_) {}
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.wardenone_config && changes.wardenone_config.newValue === undefined) {
          try { localStorage.clear(); } catch (_) {}
          try { sessionStorage.clear(); } catch (_) {}
          applyTheme(null);
          applyAllA11yFromMirror();
          return;
        }
        if (area === 'local' && changes[STORAGE_KEY]) {
          applyTheme(changes[STORAGE_KEY].newValue);
          writeMirror(selected);
        }
        if (area === 'local' && changes[FONT_STORAGE_KEY]) {
          applyFont(changes[FONT_STORAGE_KEY].newValue);
          writeKeyMirror(FONT_STORAGE_KEY, selectedFont);
        }
        if (area === 'local' && changes[CONTRAST_STORAGE_KEY]) {
          writeKeyMirror(CONTRAST_STORAGE_KEY, applyA11y('data-wardenone-contrast', CONTRASTS, 'default', changes[CONTRAST_STORAGE_KEY].newValue));
        }
        if (area === 'local' && changes[SCALE_STORAGE_KEY]) {
          writeKeyMirror(SCALE_STORAGE_KEY, applyA11y('data-wardenone-text-scale', SCALES, 'default', changes[SCALE_STORAGE_KEY].newValue));
        }
        if (area === 'local' && changes[SPACING_STORAGE_KEY]) {
          writeKeyMirror(SPACING_STORAGE_KEY, applyA11y('data-wardenone-spacing', SPACINGS, 'standard', changes[SPACING_STORAGE_KEY].newValue));
        }
      });
    }
  } catch (_) {}

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindControls, { once: true });
  else bindControls();
})();
