/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Popup layout: Full scroll shows every section in one list (the default); Compact shows each section title
   as a tile that opens it. Both use the same elements, so search and section order work in either. */
(() => {
  const POPUP_LAYOUT_KEY = 'wardenone_popup_layout';
  const box = document.getElementById('groups');
  if (!box) return;
  const ICONS = {
    'script-shield': 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
    redirects: 'M4 7h10a5 5 0 010 10H8M11 14l-3 3 3 3',
    'ip-protection': 'M12 21c4-5 6-8 6-11a6 6 0 10-12 0c0 3 2 6 6 11zM10 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    downloads: 'M12 4v11M7 11l5 5 5-5M4 20h16',
    privacy: 'M3 3l18 18M10 6a10 10 0 0111 6 14 14 0 01-3 4M6 8a14 14 0 00-3 4c2 4 5 6 9 6a9 9 0 003-.5',
    adshield: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M6 6l12 12',
    memory: 'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',
    'forget-me': 'M3 14a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 11l8-8M16 7l3 3',
    media: 'M5 7h8a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2zM15 11l6-3v8l-6-3',
    adult: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M8 12h8',
    'advanced-detection': 'M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M16 16l5 5M11 8v6M8 11h6',
    sessionshield: 'M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-5a2 2 0 0 1 2 -2zM8 11V8a4 4 0 018 0v3',
    blocklist: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
    eyeshield: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
    watches: 'M3 12h4l3 7 4-14 3 7h4',
    interface: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    backup: 'M4 8h16v12H4zM4 8l2-4h12l2 4M12 11v6M9 14l3 3 3-3',
    cleaner: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    'security-center': 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
    'site-tools': 'M4 5h16v14H4zM4 9h16M8 14l3 3 5-5',
    accounts: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M4 20c1-4 4-6 8-6s7 2 8 6',
    'browser-health': 'M12 20C5 15 3 12 3 8.500a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3.500-2 6.500-9 11.500z',
  };
  function icon(shape, width) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    Object.entries({ viewBox: '0 0 24 24', width, height: width, fill: 'none', stroke: 'currentColor', 'stroke-width': 2,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }).forEach(([name, value]) => svg.setAttribute(name, String(value)));
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', shape);
    svg.append(line);
    return svg;
  }
  const tiled = () => document.body.classList.contains('wo-tiles');
  let opened = null;
  let homeScroll = 0;

  const back = document.createElement('button');
  back.type = 'button';
  back.id = 'section-back';
  back.className = 'section-back';
  back.append(icon('M15 5l-7 7 7 7', 16), 'All sections');
  box.before(back);

  function countOn() {
    popupSectionRuns().forEach((run) => {
      const label = run.heading.querySelector('.section-tile span');
      if (!label) return;
      const switches = run.nodes.filter((node) => node.nodeType === 1 && !node.hidden)
        .flatMap((node) => Array.from(node.querySelectorAll('input[type="checkbox"][data-key]')));
      const on = switches.filter((input) => input.checked).length;
      if (switches.length) label.dataset.on = on ? on + ' on' : 'All off';
      else delete label.dataset.on;
    });
  }

  function openSection(heading) {
    const run = popupSectionRuns().find((item) => item.heading === heading);
    if (!run) return;
    opened = run;
    homeScroll = window.scrollY || 0;
    run.nodes.forEach((node) => { if (node.classList) node.classList.add('wo-in-section'); });
    document.body.classList.add('wo-section-view');
    window.scrollTo(0, 0);
    back.focus({ preventScroll: true });
  }
  function closeSection() {
    if (!opened) return;
    const { heading, nodes } = opened;
    opened = null;
    nodes.forEach((node) => { if (node.classList) node.classList.remove('wo-in-section'); });
    document.body.classList.remove('wo-section-view');
    countOn();
    window.scrollTo(0, homeScroll);
    const tile = heading.querySelector('.section-tile');
    if (tile) tile.focus({ preventScroll: true });
  }
  back.addEventListener('click', closeSection);

  popupSectionRuns().forEach((run) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'section-tile';
    tile.append(icon(ICONS[run.id] || ICONS['security-center'], 32));
    const label = document.createElement('span');
    label.append(...run.heading.childNodes);
    /* Every tile is one size, so the part after a colon or bracket only shows in the full list. */
    const last = label.lastChild;
    const cut = last && last.nodeType === 3 ? last.data.search(/:|\s\(/) : -1;
    if (cut > 0) {
      const rest = document.createElement('span');
      rest.className = 'tile-rest';
      rest.textContent = last.data.slice(cut);
      last.data = last.data.slice(0, cut);
      label.append(rest);
    }
    tile.append(label);
    tile.addEventListener('click', () => {
      if (tiled() && !opened && !document.querySelector('#wo-search-count.has-results')) openSection(run.heading);
    });
    run.heading.append(tile);
  });

  /* Compact keeps the first few sentences of a long paragraph, plus any that warn about a side effect. */
  const CAUTION = /declined|exception|confuse|lose that|\bbreaks?\b|noticeably more|more bandwidth|rely on|not that it is safe|still need|be wrong|cannot|can't|step back/i;
  document.querySelectorAll('#groups .desc, #site-controls-group .desc').forEach((desc) => {
    if (desc.id && !desc.id.startsWith('wo-desc-')) return;
    if (desc.childNodes.length !== 1 || desc.firstChild.nodeType !== 3 || desc.closest('summary')) return;
    const parts = desc.textContent.trim().split(/(?<=[.?!])\s+(?=[A-Z"“])/);
    let take = 0;
    let length = 0;
    while (take < parts.length && (take < 2 || length < 130)) length += parts[take++].length + 1;
    const extra = parts.map((part, i) => i >= take && !CAUTION.test(part));
    if (parts.filter((_, i) => extra[i]).join(' ').length < 50) return;
    desc.textContent = '';
    parts.forEach((part, i) => {
      const text = (i ? ' ' : '') + part;
      if (!extra[i]) { desc.append(text); return; }
      const rest = document.createElement('span');
      rest.className = 'desc-rest';
      rest.textContent = text;
      desc.append(rest);
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'desc-more';
    const paint = (open) => {
      desc.classList.toggle('is-open', open);
      button.dataset.label = open ? 'Less' : 'More';
      button.setAttribute('aria-label', open ? 'Show less' : 'Show more');
      button.setAttribute('aria-expanded', String(open));
    };
    button.addEventListener('click', () => paint(!desc.classList.contains('is-open')));
    paint(false);
    desc.append(button);
  });

  const choices = Array.from(document.querySelectorAll('[data-popup-layout]'));
  let chosen = false;
  function useLayout(value) {
    const compact = value === 'compact';
    if (!compact) closeSection();
    document.body.classList.toggle('wo-tiles', compact);
    choices.forEach((button) => button.setAttribute('aria-pressed', String((button.dataset.popupLayout === 'compact') === compact)));
    countOn();
  }
  choices.forEach((button) => button.addEventListener('click', () => {
    const layout = button.dataset.popupLayout === 'compact' ? 'compact' : 'scroll';
    if ((layout === 'compact') === tiled()) return;
    chosen = true;
    useLayout(layout);
    /* Show the change: the tiles themselves, or the same buttons in the full list. */
    if (layout === 'compact') box.scrollIntoView({ block: 'start' });
    else button.scrollIntoView({ block: 'center' });
    writePopupMemoryMirror(POPUP_LAYOUT_KEY, layout);
    try { chrome.storage.local.set({ [POPUP_LAYOUT_KEY]: layout }, () => { void chrome.runtime.lastError; }); } catch (_) {}
  }));

  /* The mirror paints the saved layout at once; storage then settles it. */
  useLayout(readPopupMemoryMirror(POPUP_LAYOUT_KEY));
  try {
    chrome.storage.local.get([POPUP_LAYOUT_KEY, 'wardenone_config'], (stored) => {
      if (chrome.runtime.lastError || chosen) return;
      const layout = stored && stored[POPUP_LAYOUT_KEY] === 'compact' ? 'compact' : 'scroll';
      useLayout(layout);
      writePopupMemoryMirror(POPUP_LAYOUT_KEY, layout);
      setTimeout(countOn, 400);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[POPUP_LAYOUT_KEY]) {
        const layout = changes[POPUP_LAYOUT_KEY].newValue === 'compact' ? 'compact' : 'scroll';
        writePopupMemoryMirror(POPUP_LAYOUT_KEY, layout);
        if ((layout === 'compact') !== tiled()) useLayout(layout);
      }
      if (changes.wardenone_config || changes.wardenone_popup_section_order) setTimeout(countOn, 100);
    });
  } catch (_) {}
})();
