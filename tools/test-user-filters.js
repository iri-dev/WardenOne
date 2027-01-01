/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* Parse the supported user-rule subset and report unsupported or unenforced input.
   Run: node tools/test-user-filters.js */
'use strict';

const fs = require('fs');
const vm = require('vm');

const BG = fs.readFileSync('extension/background.js', 'utf8');
const POPUP_HTML = fs.readFileSync('extension/popup.html', 'utf8');
const POPUP_JS = fs.readFileSync('extension/popup.js', 'utf8');
let failed = 0;

function check(what, ok, why) {
  if (ok) return;
  failed++;
  console.error('[fail] ' + what + (why ? ' -- ' + why : ''));
}

/* ---- lift the real parser ---------------------------------------------- */
const NL = String.fromCharCode(10);
function region(startMarker, endMarker) {
  const a = BG.indexOf(startMarker);
  const b = BG.indexOf(endMarker, a);
  return a >= 0 && b > a ? BG.slice(a, b) : '';
}
const consts = region('const USER_RULE_BASE = 750000;', 'function parseUserFilterLine(raw) {');
const lineFn = region('function parseUserFilterLine(raw) {', 'async function readUserRulesText');
check('the constants and both parsers are where the slice expects them',
  !!consts && !!lineFn && lineFn.includes('function parseUserFilterText('));
if (!consts || !lineFn) { console.error('user filters: cannot continue'); process.exit(2); }

/* The real normalizeAllowlistHost, not a stub: the parser's idea of what counts
   as a domain IS that function, and a lenient stand-in would let this suite pass
   on input the shipped code rejects. */
const hostFn = region('function normalizeAllowlistHost(value) {', 'function normalizeAllowlistHosts(');
check('normalizeAllowlistHost is liftable', !!hostFn);
const box = {
  String, Object, Number, Array, RegExp, Math, console, URL,
  normalizeIpLiteral: (h) => h,
  isLocalOrPrivateHost: (h) => /^(localhost|127\.|10\.|192\.168\.)/.test(h),
  /* USER_RULE_MAX now takes its value from the budget band, which is declared
     up with the other bands because TOTAL_DYNAMIC_BUDGET is evaluated before
     this point in the file. Read it from source rather than pinning a number
     here, so the two cannot drift apart. */
  USER_RULES_BUDGET: Number((BG.match(/const USER_RULES_BUDGET = (\d+)/) || [])[1] || 0),
};

vm.createContext(box);
vm.runInContext(fs.readFileSync('extension/domain-utils.js', 'utf8') + NL + fs.readFileSync('extension/psl-private.js', 'utf8') + NL + consts + NL + hostFn + NL + lineFn
  + ';globalThis.line=parseUserFilterLine;globalThis.parse=parseUserFilterText;'
  + 'globalThis.allocate=userFilterAllocation;'
  + 'globalThis.BASE=USER_RULE_BASE;globalThis.MAX=USER_RULE_MAX;', box,
  { filename: 'background.js:user-filters' });
const line = box.line;
const parse = box.parse;

vm.runInContext(region('function userFilterBundleFor(', 'async function userFilterBundle()')
  + '\nthis.bundleFor=userFilterBundleFor;this.selectCosmetics=userCosmeticSelectors;', box);
{
  const makeList = (id, text) => ({ id, text, url: 'https://' + id + '.example/list' });
  const huge = Array.from({ length: 6000 }, (_, i) => '##.large' + i).join(NL);
  const first = makeList('first', huge);
  const second = makeList('second', '##.second' + NL + 'shop.example##.shop');
  for (const lists of [[first, second], [second, first]]) {
    const bundle = box.bundleFor('##.own', lists);
    const selected = box.selectCosmetics(bundle, 'shop.example');
    check('a large subscription cannot crowd out another list or the current site rules',
      selected.length === 5000 && selected[0] === '.own' && selected.includes('.second') && selected.includes('.shop'));
    check('site rules stay on their matching hosts', !box.selectCosmetics(bundle, 'other.example').includes('.shop'));
  }
  const duplicate = box.bundleFor('', [makeList('dupes', Array(6000).fill('##.shared').join(NL)),
    makeList('unique', '##.shared' + NL + '##.unique')]);
  check('duplicates do not consume the shared hiding allowance',
    JSON.stringify(box.selectCosmetics(duplicate, 'shop.example')) === JSON.stringify(['.shared', '.unique']));
  const disabled = box.bundleFor('', [{ ...second, enabled: false }, { ...first, url: 'http://first.example/list' }]);
  check('disabled and insecure subscriptions contribute no hiding rules', box.selectCosmetics(disabled, 'shop.example').length === 0);
  const manyGeneric = Array.from({ length: 10 }, (_, idx) => makeList('gen' + idx,
    Array.from({ length: 1000 }, (_, i) => '##.g' + idx + '_' + i).join(NL)));
  const heavySite = makeList('site', Array.from({ length: 800 }, (_, i) => 'shop.example##.s' + i).join(NL));
  const siteFirst = box.selectCosmetics(box.bundleFor('', [...manyGeneric, heavySite]), 'shop.example');
  check('site-specific rules from any subscription take priority over generic rules from other subscriptions',
    siteFirst.length === 5000 && siteFirst.slice(0, 800).every((s) => s.startsWith('.s')));
}

{
  const unsupported = Array.from({ length: 125 }, (_, i) => '||unsupported' + i + '.example^$script');
  const body = ['||supported.example^', ...unsupported].join(NL);
  const lists = [{ id: 'on', url: 'https://on.example/list.txt', text: body },
    { id: 'off', url: 'https://off.example/list.txt', text: body, enabled: false }];
  const parsed = parse(body, box.BASE);
  const allocation = box.allocate('', lists);
  check('the full skip count is independent of the diagnostic sample',
    parsed.skipped === 125 && parsed.errors.length === 100 && parsed.network.length === 1 && parsed.overflow === 0);
  check('the custom list summaries count skips on enabled and disabled lists',
    allocation.lists.on.skipped === 125 && allocation.lists.off.skipped === 125 && allocation.lists.on.applied === 1);
}

{
  const phone = require('./build-crx.js').phoneBackground(BG);
  const readBudget = (name) => Number(phone.match(new RegExp('^const ' + name + ' = (\\d+);', 'm'))[1]);
  const totalBudget = phone.match(/^const TOTAL_DYNAMIC_BUDGET = ([\s\S]*?);/m)[1]
    .split('+').map((name) => readBudget(name.trim())).reduce((total, count) => total + count, 0);
  const hosts = (prefix, count) => Array.from({ length: count }, (_, i) => '||' + prefix + i + '.example^').join(NL);
  const makeLists = (counts) => counts.map(([id, count]) => ({
    id, url: 'https://' + id + '.example/list.txt', text: hosts(id, count),
  }));
  const lists = makeLists([['fanboy', 2584], ['cookies', 13], ['annoyances', 99]]);
  const fiveLists = makeLists([['cookies', 13], ['annoyances', 99], ['yokoffing', 85], ['click2load', 60], ['fanboy', 2584]]);
  const stockReserve = totalBudget - readBudget('OPTION_RULES_BUDGET') - readBudget('USER_RULES_BUDGET')
    + readBudget('DNR_MIN_RULE_HEADROOM');
  for (const [quota, limit, expected, fanboyShare] of [
    [30000, 2875, [2584, 13, 99], 2584],
    [stockReserve + 2875, 2875, [2584, 13, 99], 2584],
    [stockReserve + 2750, 2750, [2584, 13, 99], 2492],
    [stockReserve + 1500, 1500, [1499, 0, 0], 1242],
    [5000, 500, [499, 0, 0], 242],
    [undefined, 500, [499, 0, 0], 242],
  ]) {
    const context = {
      URL, USER_RULES_BUDGET: readBudget('USER_RULES_BUDGET'), TOTAL_DYNAMIC_BUDGET: totalBudget,
      OPTION_RULES_BUDGET: readBudget('OPTION_RULES_BUDGET'),
      DNR_MIN_RULE_HEADROOM: readBudget('DNR_MIN_RULE_HEADROOM'),
      chrome: { declarativeNetRequest: { MAX_NUMBER_OF_DYNAMIC_RULES: quota } },
    };
    vm.runInNewContext(consts + NL + lineFn + NL + 'globalThis.allocate = userFilterAllocation;', context);
    const allocation = context.allocate(hosts('own', 1), lists);
    check('phone allocation matches available browser quota ' + quota,
      JSON.stringify(lists.map((list) => allocation.lists[list.id].applied)) === JSON.stringify(expected)
      && allocation.own.applied === 1 && allocation.limit === limit);
    const five = context.allocate(hosts('own', 1), fiveLists);
    check('the five reported subscriptions admit their expected shares at quota ' + quota,
      JSON.stringify(fiveLists.map((list) => five.lists[list.id].applied)) === JSON.stringify([13, 99, 85, 60, fanboyShare])
      && five.own.applied === 1 && five.used === 258 + fanboyShare);
  }
}

for (const pattern of ['|http', '.com', '||com^', 'https', '://', '||co.uk^', '||k12.ca.us^',
  '||github.io^', '||foo.ck^', '||*.example.com^', '||example.com*', '|https://example.com@evil.test/']) {
  check('broad exception is refused: @@' + pattern, line('@@' + pattern).kind === 'error');
}
for (const pattern of ['||example.com^', '||sub.example.co.uk/path*', '|https://example.com/path',
  '||alice.github.io^', '||www.ck^', '||bar.foo.ck^', '||xn--bcher-kva.de^']) {
  const out = parse('@@' + pattern, box.BASE);
  check('domain-bound exception is accepted: ' + pattern, out.network.length === 1 && out.network[0].condition.requestDomains.length === 1);
}

/* ---- the four forms a person actually writes ---------------------------- */
{
  const a = line('||ads.example.com^');
  check('a host block parses', a.kind === 'network' && a.exception === false && a.pattern === '||ads.example.com^');

  const b = line('@@||example.com^');
  check('an exception parses', b.kind === 'network' && b.exception === true && b.pattern === '||example.com^');

  const c = line('example.com##.newsletter-popup');
  check('a site-scoped hide parses',
    c.kind === 'cosmetic' && c.selector === '.newsletter-popup'
      && c.domains.length === 1 && c.domains[0] === 'example.com');

  const d = line('##.promo');
  check('a global hide parses', d.kind === 'cosmetic' && d.selector === '.promo' && d.domains.length === 0);

  const e = line('a.com,b.com##.x');
  check('a multi-domain hide keeps both domains',
    e.kind === 'cosmetic' && e.domains.join(',') === 'a.com,b.com');

  check('www. is stripped the way every other host list strips it',
    line('www.example.com##.x').domains[0] === 'example.com');
}

/* ---- comments and blanks are not rules ---------------------------------- */
{
  check('a bang comment is a comment', line('! my notes').kind === 'comment');
  check('a section header is a comment', line('[Adblock Plus 2.0]').kind === 'comment');
  check('an empty line is blank', line('   ').kind === 'blank');
}

/* ---- and everything refused says why ------------------------------------ *
 * This is the half that matters. Each of these used to be a plausible thing to
 * type, and every one of them would do nothing. */
{
  const cases = [
    ['a', 'too general'],
    ['||a^', 'too general'],
    ['/ads?/', 'regular-expression'],
    ['||exämple.com^', 'non-ASCII'],
    ['||a|b^', 'only meaningful at the ends'],
    ['||ads.example.com^$script', 'options'],
    ['example.com##', 'no selector'],
    ['##+js(aopr, x)', 'procedural and scriptlet'],
    ['example.com##.a:has-text(promo)', 'procedural and scriptlet'],
    ['example.com##a:-abp-contains(x)', 'procedural and scriptlet'],
    ['example.com##div:-abp-has(.promo)', 'procedural and scriptlet'],
    ['example.com##div:contains(promo)', 'procedural and scriptlet'],
    ['example.com##div:matches-css-before(content:promo)', 'procedural and scriptlet'],
    ['example.com##div:matches-attr(title)', 'procedural and scriptlet'],
    ['example.com##div:min-text-length(5)', 'procedural and scriptlet'],
    ['example.com##div:remove()', 'procedural and scriptlet'],
    ['example.com#@#.a', 'not supported'],
    ['example.com#?#div:has-text(Ad)', 'not supported'],
    ['#?#div:has-text(Ad)', 'not supported'],
    ['example.com,other.example#?#div:has(.ad)', 'not supported'],
    ['example.com#@?#div:has-text(Ad)', 'not supported'],
    ['example.com#?#div[data-label="##"]', 'not supported'],
    ['example.com#@?#div[data-label="##"]', 'not supported'],
    ['not a domain!!##.x', 'not a domain'],
    /* Chrome's own constraints, checked here so they are named by line rather than
       failing the whole atomic update and, with it, every other rule (H19). */
    ['||*abc', 'cannot start with ||*'],
    ['|||ads.example.com^', 'too many |'],
    ['ads.example.com||', 'only belongs at the start'],
  ];
  for (const [text, expect] of cases) {
    const r = line(text);
    check('refused with a reason: ' + text,
      r.kind === 'error' && String(r.why).includes(expect),
      'got ' + r.kind + (r.why ? ' / ' + r.why : ''));
  }
  const consecutiveRegex = parse(['/first[0-9]+/', '/second.+/', '||valid.example^'].join(NL), box.BASE);
  check('consecutive unsupported regexes leave the following custom rule and its ID intact',
    consecutiveRegex.network.length === 1 && consecutiveRegex.network[0].id === box.BASE
      && consecutiveRegex.errors.map((error) => error.line).join(',') === '1,2');
}

for (const selector of ['article:has(.promo)', '[data-label=":-abp-contains(x)"]', '[data-label="#?#"]', '[data-label="#@?#"]',
  '[data-label="#@#"]', '[data-label="#$#"]', '[data-label="#%#"]',
  "[data-label=':contains(promo)']", '.escaped\\:contains\\(x\\)', 'div/* :contains(x) */']) {
  check('native CSS is not mistaken for procedural syntax: ' + selector, line('##' + selector).kind === 'cosmetic');
}

{
  const procedural = 'example.com#?#div:has-text(Ad)';
  const exception = 'example.com#@?#div:has-text(Ad)';
  const mixed = parse(['||first.example^', procedural, '##.valid', exception, '||last.example^'].join(NL), box.BASE);
  check('unsupported cosmetic forms do not inflate counts or allocate rule IDs', mixed.count === 3
    && mixed.cosmetic === 1 && mixed.network.length === 2 && mixed.nextId === box.BASE + 2
    && mixed.network[1].id === box.BASE + 1 && mixed.errors.map((e) => e.line).join(',') === '2,4');
  const own = Array.from({ length: box.MAX - 1 }, (_, i) => '||host' + i + '.example^').concat(procedural).join(NL);
  const allocation = box.allocate(own, [{ id: 'procedural-fixture', enabled: true, url: 'https://lists.example/filters',
    text: exception + NL + '||last.example^' }]);
  check('skipped procedural rules leave budget for a subscribed network rule', allocation.own.applied === box.MAX - 1
    && allocation.own.skipped === 1 && allocation.lists['procedural-fixture'].applied === 1
    && allocation.lists['procedural-fixture'].skipped === 1 && allocation.lists['procedural-fixture'].overflow === 0
    && allocation.used === box.MAX);
}
{
  const mixed = parse('##.first\n##a:-abp-contains(x)\n##.last', box.BASE);
  check('an unsupported cosmetic line is named without discarding its neighbors', mixed.errors.length === 1
    && mixed.errors[0].line === 2 && mixed.genericCosmetic.join(',') === '.first,.last');
}

/* ---- a whole list, the way the engine consumes it ----------------------- */
{
  const text = [
    '! my rules',
    '',
    '||ads.example.com^',
    '@@||good.example^',
    'example.com##.promo',
    '##.everywhere',
    'a',                       // refused
  ].join(NL);
  const out = parse(text, box.BASE);

  check('counts only the rules it understood', out.count === 4, 'got ' + out.count);
  check('network rules become DNR rules', out.network.length === 2);
  check('ids start at the reserved base', out.network[0].id === box.BASE);
  check('ids do not collide with each other', out.network[0].id !== out.network[1].id);
  check('a block is a block', out.network[0].action.type === 'block');
  check('an exception is an allow', out.network[1].action.type === 'allow');
  /* An exception the reader wrote must beat an automatic block (2000) and the
     hand-block (99000 is the user allowlist's neighbor), but must never beat
     "this site is allowlisted". */
  check('an exception outranks a block', out.network[1].priority > out.network[0].priority);
  check('both sit above the learned/auto range', out.network[0].priority > 2000);

  check('site-scoped hides are grouped by domain',
    (out.cosmeticByDomain['example.com'] || []).join() === '.promo');
  check('global hides are kept apart from site ones',
    out.genericCosmetic.join() === '.everywhere');

  check('the refusal names its line number', out.errors.length === 1 && out.errors[0].line === 7,
    JSON.stringify(out.errors));
  check('and quotes the text back', out.errors[0].text === 'a');
}

/* The dynamic-rule budget is shared with every other feed, so the cap has to
   hold even if someone pastes a hundred thousand lines. */
{
  const many = [];
  for (let i = 0; i < box.MAX + 500; i++) many.push('||host' + i + '.example^');
  const out = parse(many.join(NL), box.BASE);
  check('the network rule cap holds', out.network.length === box.MAX, 'got ' + out.network.length);
  check('ids stay inside the reserved range',
    out.network[out.network.length - 1].id < box.BASE + box.MAX);
}

/* ---- wiring ------------------------------------------------------------- */
check('rules are applied through the serialized applier list',
  /'applyUserFilterRules',/.test(BG),
  'an unserialized applier can settle out of order against the other rule feeds');
check('the reserved id range is cleared before reapplying',
  /x\.id >= USER_RULE_BASE && x\.id < USER_RULE_BASE \+ USER_RULE_MAX/.test(BG),
  'stale rules would accumulate on every save');
/* updateDynamicRules is all-or-nothing, and when it rejects every OLD rule is still live.
   The applier used to assume the opposite and add the new rules one at a time -- onto ids
   the old rules still held, so every add collided too -- and then report ok:true while
   the editor text had already been stored (H19). A refusal is a refusal now: old rules
   stay, old text stays, the reason reaches the reader. */
check('a refused batch is not retried as colliding single adds',
  !/for \(const rule of bundle\.network\)/.test(BG) && /kept: oldIds\.length/.test(BG),
  'the fallback assumed a failed atomic update had removed the old rules; Chrome guarantees it did not');
check('every write applies to Chrome before it stores',
  (BG.match(/await commitUserFilters\(/g) || []).length >= 5
    && !/await localSet\(\{ \[USER_RULES_KEY\]: \{ text, updatedAt/.test(BG),
  'storing first is how the stored text and the live rules came apart');
check('editing rules invalidates the cosmetic host cache',
  /function invalidateUserFilters\(\)[\s\S]{0,200}__cosmeticHostCache\.clear\(\)/.test(BG),
  'a hide rule would not take effect until the cache aged out');
check('user cosmetics ride the channel that survives allowlisting',
  /out\.userSelectors = userCosmeticSelectors\(bundle, host\);/.test(BG),
  'allowlisting a site\'s ads must not silently un-hide what the reader hid');
check('and they match host-or-parent like the shipped rules',
  /host === domain \|\| host\.endsWith\('\.' \+ domain\)/.test(BG));

/* Subscriptions are fetched over the network, so they take the same URL guard
   as every other fetch: public https only, no odd ports, no redirect onto a
   private address, and a byte cap. */
check('a list URL goes through the public-URL guard',
  /let url = normalizePublicHttpUrl\(rawUrl\);/.test(BG)
    && /!isDefaultPortHttpUrl\(url\)/.test(BG));
check('a redirect is re-checked rather than followed blindly',
  /const next = normalizePublicHttpUrl\(res\.headers && res\.headers\.get\('location'\), url\);/.test(BG));
check('the body is size-capped', /readResponseTextWithByteLimit\(res, CUSTOM_LIST_BYTES\)/.test(BG));
check('a failed refresh keeps the copy it already had',
  /Keep the last good copy/.test(BG));
/* Every list response is built by customListRowsFor, which strips the text and attaches
   each list's share of the rule band (M46); no handler ships a raw list any more. */
check('list text is never sent to the page',
  (BG.match(/lists: customListRowsFor\(/g) || []).length >= 6
    && /return \(lists \|\| \[\]\)\.map\(\(l\) => Object\.assign\(\{\}, l, \{ text: undefined \}, allocation\.lists\[l && l\.id\] \|\| \{\}\)\);/.test(BG)
    && !/lists: lists\.map\(\(l\) => Object\.assign\(\{\}, l, \{ text: undefined \}\)\)/.test(BG),
  'the text can be megabytes and nothing renders it');

/* ---- these are not protections, and must not be counted as any ---------- */
check('no shield toggle was added for either',
  !/data-key="userRules"/.test(POPUP_HTML) && !/data-key="customLists"/.test(POPUP_HTML),
  'they would inflate the protection count with things that protect nobody until used');
/* Presented as a collapsed dropdown section, the same shape Twitch local rewind
   uses, rather than a bespoke widget. Closed by default because nobody needs
   filter syntax for WardenOne to work -- an open section full of empty fields
   reads as something left unfinished. */
check('the section is a rewind-drop like the rest of the popup',
  /<details class="rewind-drop" id="my-filters-drop">/.test(POPUP_HTML));
check('its summary reads as a section header and says it is advanced',
  /<summary>My filters \(advanced\)<span class="rewind-caret"/.test(POPUP_HTML));
check('and it is collapsed by default',
  !/<details class="rewind-drop" id="my-filters-drop" open>/.test(POPUP_HTML));
check('no bespoke collapsible styling was left behind',
  !/\.adv-block/.test(POPUP_HTML) && !/adv-tag/.test(POPUP_HTML),
  'the house pattern already does this');
check('both panes load when the one section opens',
  /const drop = \$\('my-filters-drop'\);/.test(POPUP_JS)
    && /loadUserRules\(\);\s*loadCustomLists\(\);/.test(POPUP_JS));

/* ---- the UI has to report, not just store ------------------------------- */
check('the editor shows what was skipped', /function renderUserRuleErrors\(/.test(POPUP_JS));
check('saving reports the counts back', /describeRuleCounts/.test(POPUP_JS));
check('import appends rather than replacing',
  /Append rather than replace/.test(POPUP_JS),
  'an import that wiped hand-written rules would be unrecoverable');
check('each list row offers update, toggle and remove',
  /custom-list-toggle/.test(POPUP_JS) && /custom-list-update/.test(POPUP_JS)
    && /custom-list-remove/.test(POPUP_JS));
check('a stale list says so in its row', /Last check failed: /.test(POPUP_JS));

if (failed) {
  console.error('user filters: ' + failed + ' failed');
  process.exit(1);
}
console.log('user filters: all checks passed');
