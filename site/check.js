const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dist = path.join(__dirname, 'dist');
const routes = ['', 'features/', 'how-it-works/', 'privacy/', 'download/', 'faq/', 'about/'].map(route => route + 'index.html').concat('stolen.html');
const siteScript = fs.readFileSync(path.join(dist, 'assets', 'site.js'), 'utf8');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'src', 'data', 'catalog.json'), 'utf8'));
let checkedLinks = 0;
let checkedFileLinks = 0;
let checkedImages = 0;

/* Reads the pixel size of the WebP and PNG files the site ships, so width/height attributes cannot drift. */
function imageSize(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.toString('ascii', 1, 4) === 'PNG') return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `Unsupported image format: ${file}`);
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  throw new Error(`Unknown WebP chunk ${chunk} in ${file}`);
}

/* Runs the real site.js as if the page were opened from disk and returns the rewritten links. */
function hrefsOpenedFromDisk(html) {
  const anchors = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(([, href]) => ({
    href, getAttribute() { return this.href; }, setAttribute(name, value) { this.href = value; }
  }));
  const inert = { addEventListener() {} };
  const context = {
    location: { protocol: 'file:' },
    document: {
      documentElement: { classList: { add() {} }, dataset: {} },
      querySelector: () => null,
      querySelectorAll: selector => selector === 'a[href]' ? anchors : [],
      addEventListener() {}
    },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, ...inert }),
    addEventListener() {},
    scrollY: 0
  };
  context.window = context;
  vm.runInNewContext(siteScript, context);
  return anchors.map(anchor => anchor.href);
}

function fileTargetFor(file, url) {
  if (/^https:\/\/github\.com\/iri-dev\/WardenOne\/blob\/main\/(PRIVACY|CREDITS|SUPPORT)\.md$/.test(url)) {
    checkedFileLinks++;
    return;
  }
  if (/^(https?:|mailto:|tel:|#)/.test(url)) return;
  const target = path.resolve(path.dirname(file), url.split('#')[0]);
  assert(fs.existsSync(target) && fs.statSync(target).isFile(), `Opened from disk, ${url} in ${file} is not a file`);
  checkedFileLinks++;
}

function targetFor(file, url) {
  const [relative, fragment] = url.split('#');
  if (/^(https?:|mailto:|tel:)/.test(relative)) return null;
  const route = path.relative(dist, path.dirname(file)).replaceAll(path.sep, '/');
  const deployed = new URL(url, `https://preview.invalid/WardenOne/${route ? route + '/' : ''}`);
  assert(deployed.pathname.startsWith('/WardenOne/'), `Link breaks the Pages base path: ${url}`);
  let target = relative ? path.resolve(path.dirname(file), relative) : file;
  assert(target === dist || target.startsWith(dist + path.sep), `Link escapes build: ${url}`);
  if (relative && relative.endsWith('/')) target = path.join(target, 'index.html');
  if (!path.extname(target) && !fs.existsSync(target)) {
    if (fs.existsSync(target + '.md')) target += '.md';
    else if (fs.existsSync(target + '.html')) target += '.html';
  }
  assert(fs.existsSync(target), `Missing target: ${url} from ${file}`);
  if (fragment && target.endsWith('.html')) {
    const html = fs.readFileSync(target, 'utf8');
    assert(html.includes(`id="${fragment}"`), `Missing #${fragment} in ${target}`);
  }
  checkedLinks++;
}

for (const route of routes) {
  const file = path.join(dist, route);
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]+">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/iri-dev\.github\.io\/WardenOne\//);
  assert.match(html, /<meta property="og:image" content="https:\/\/iri-dev\.github\.io\/WardenOne\/images\/og-card\.png">/, `${route} needs the social card`);
  assert(!/\{\{[^}]*\}\}/.test(html), `Unfilled build placeholder in ${route}`);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, `${route} needs one h1`);
  assert.equal((html.match(/<main\b/g) || []).length, 1, `${route} needs one main`);
  assert.match(html, /<html lang="en"/, `${route} needs a language`);
  assert.match(html, /class="skip-link" href="#main"/, `${route} needs a skip link`);
  assert.match(html, /<nav\b[^>]*aria-label="Main navigation"/, `${route} needs a named navigation`);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size, `Duplicate ID in ${route}`);
  for (const [, reference] of html.matchAll(/\baria-(?:labelledby|controls)="([^"]+)"/g)) {
    for (const id of reference.split(/\s+/)) assert(ids.includes(id), `Missing accessibility reference #${id} in ${route}`);
  }
  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) targetFor(file, match[1]);
  for (const href of hrefsOpenedFromDisk(html)) fileTargetFor(file, href);
  for (const match of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(match[0], /\balt="[^"]*"/, `Missing image alt in ${route}`);
    const width = Number(/\bwidth="(\d+)"/.exec(match[0])?.[1]);
    const height = Number(/\bheight="(\d+)"/.exec(match[0])?.[1]);
    assert(width && height, `Missing image width or height in ${route}`);
    const source = /\bsrc="([^"]+)"/.exec(match[0])[1];
    const [realWidth, realHeight] = imageSize(path.resolve(path.dirname(file), source));
    assert(Math.abs(width / height - realWidth / realHeight) < 0.015, `${source} is ${realWidth}x${realHeight} but marked ${width}x${height} in ${route}`);
    checkedImages++;
  }
  assert.equal((html.match(/<figure\b/g) || []).length, (html.match(/<figcaption\b/g) || []).length, `Figure caption mismatch in ${route}`);
  for (const [, tag, content] of html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/g)) {
    assert(/\baria-label="[^"]+"/.test(tag) || content.replace(/<[^>]*>/g, '').trim(), `Unnamed button in ${route}`);
  }
  for (const [, tag] of html.matchAll(/(<input\b[^>]*>)/g)) {
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    assert(/\baria-label="[^"]+"/.test(tag) || (id && html.includes(`for="${id}"`)), `Unlabeled input in ${route}`);
  }
}
for (const asset of ['assets/site.css', 'assets/site.js', 'icons/icon128.png', 'images/og-card.png', 'PRIVACY.md', 'CREDITS.md', 'SUPPORT.md', 'THIRD_PARTY_NOTICES.html', 'LICENSE', 'permissions.html', 'sitemap.xml', 'robots.txt', 'stolen.html']) {
  assert(fs.existsSync(path.join(dist, asset)), `Missing ${asset}`);
}
const layout = fs.readFileSync(path.join(dist, '_layouts', 'default.html'), 'utf8');
for (const name of ['THIRD_PARTY_NOTICES.html', 'permissions.html']) {
  const file = path.join(dist, name);
  const html = fs.readFileSync(file, 'utf8');
  for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    targetFor(file, match[1]);
    fileTargetFor(file, match[1]);
  }
  assert(!/not yet verified|terms under review|blank license/.test(html), name + ' has obsolete rights labels');
}
assert(layout.includes('{{ content }}') && layout.includes('data-doc') && layout.includes('aria-label="Main navigation"'), 'Document layout lost its content slot or site shell');
assert(fs.statSync(path.join(dist, 'assets/site.css')).size < 60_000, 'CSS bundle exceeds 60 KB');
assert(fs.statSync(path.join(dist, 'assets/site.js')).size < 12_000, 'JavaScript bundle exceeds 12 KB');
assert(fs.statSync(path.join(dist, 'images/14-clickfix-warning.webp')).size < 100_000, 'Hero image exceeds 100 KB');
assert(fs.statSync(path.join(dist, 'images/hero-popup.webp')).size < 60_000, 'Hero popup crop exceeds 60 KB');
assert.deepEqual(imageSize(path.join(dist, 'images/og-card.png')), [1200, 630], 'Social card must be 1200x630');
const features = fs.readFileSync(path.join(dist, 'features', 'index.html'), 'utf8');
assert.equal((features.match(/\bdata-item\b/g) || []).length, data.stats.catalogEntries, 'Feature catalog does not list every synced entry');
assert.equal(data.categories.reduce((total, category) => total + category.count, 0), data.stats.catalogEntries, 'Catalog category counts disagree');
assert.match(fs.readFileSync(path.join(dist, 'download', 'index.html'), 'utf8'), /https:\/\/github\.com\/iri-dev\/WardenOne\/releases\/latest\/download\/WardenOne-latest\.zip/, 'Official download link changed');
const homeHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const homeLd = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(homeHtml)[1]);
assert.equal(homeLd['@type'], 'SoftwareApplication', 'Home structured data must be SoftwareApplication');
assert(typeof homeLd.description === 'string' && homeLd.description.length > 80, 'Home structured data needs a concrete description');
assert(Array.isArray(homeLd.featureList) && homeLd.featureList.length >= 6, 'Home structured data needs a featureList');
/* Visible text the way a reader gets it: tags dropped, entities decoded, white space collapsed. */
const textOf = html => String(html).replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

/* Every inline JSON script: it parses, and nothing in it can end the element or open an HTML comment. */
let jsonScripts = 0;
for (const route of routes) {
  const html = fs.readFileSync(path.join(dist, route), 'utf8');
  for (const [, type, body] of html.matchAll(/<script type="(application\/ld\+json|speculationrules)">([\s\S]*?)<\/script>/g)) {
    assert(!/[<>&]/.test(body), `${route}: ${type} must escape <, > and & so its text cannot close the script element`);
    assert(![...body].some(c => c.charCodeAt(0) === 0x2028 || c.charCodeAt(0) === 0x2029), `${route}: ${type} must escape line separators`);
    JSON.parse(body);
    jsonScripts++;
  }
}
assert(jsonScripts >= 4, 'expected the home, FAQ and article structured data plus speculation rules');

/* The serializer itself, on strings written to break out: they must survive inside the element and round-trip. */
{
  const build = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
  const from = build.indexOf('const LINE_SEPARATORS =');
  const to = build.indexOf('\nfunction jsonLdScript(', from);
  assert(from >= 0 && to > from, 'build.js must define serializeJsonLd');
  const serialize = vm.runInNewContext(build.slice(from, to) + '\nserializeJsonLd', {});
  const sep = String.fromCharCode(0x2028) + String.fromCharCode(0x2029);
  const hostile = {
    name: 'Why does </script><script>alert(1)</script> appear?',
    text: '<!-- not a comment --> & </SCRIPT > <\/script>',
    nested: ['a' + sep + 'b', { x: '</script' }]
  };
  const out = serialize(hostile);
  assert(!/[<>&]/.test(out) && ![...out].some(c => sep.includes(c)), 'serializeJsonLd must leave no <, >, & or line separator in its output');
  assert.deepEqual(JSON.parse(out), hostile, 'serializeJsonLd output must parse back to the same value');
  const page = `<script type="application/ld+json">${out}</script>`;
  assert.equal(page.toLowerCase().split('</script').length, 2, 'only the real closing tag may end the element');
}

/* The FAQ page and its FAQPage data come from site/src/content/faq.json: every question and answer, in order, must
   agree across the data, the visible page and the structured data, not just their count. */
const faq = JSON.parse(fs.readFileSync(path.join(__dirname, 'src', 'content', 'faq.json'), 'utf8'));
const faqData = faq.groups.flatMap(group => group.items);
const faqHtml = fs.readFileSync(path.join(dist, 'faq', 'index.html'), 'utf8');
const faqLdBlocks = [...faqHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
assert.equal(faqLdBlocks.length, 1, 'the FAQ page carries exactly one structured data block');
const faqLd = JSON.parse(faqLdBlocks[0][1]);
assert.equal(faqLd['@type'], 'FAQPage', 'FAQ structured data must be FAQPage');
const visibleFaq = [...faqHtml.matchAll(/<details\b[^>]*\bdata-item\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>\s*<div class="answer"[^>]*>([\s\S]*?)<\/div>\s*<\/details>/g)]
  .map(([, question, answer]) => ({ question: textOf(question), answer: textOf(answer) }));
assert.equal(visibleFaq.length, faqData.length, 'the FAQ page shows every entry in faq.json');
assert.equal(faqLd.mainEntity.length, faqData.length, 'FAQPage JSON-LD covers every entry in faq.json');
faqData.forEach((item, i) => {
  const visible = visibleFaq[i];
  const ld = faqLd.mainEntity[i];
  assert.equal(visible.question, item.question, `FAQ ${i + 1}: the page shows the question from faq.json`);
  assert.equal(ld['@type'], 'Question', `FAQ ${i + 1}: structured entry is a Question`);
  assert.equal(ld.name, item.question, `FAQ ${i + 1}: structured question matches faq.json`);
  assert.equal(ld.acceptedAnswer && ld.acceptedAnswer['@type'], 'Answer', `FAQ ${i + 1}: structured answer is an Answer`);
  assert.equal(ld.acceptedAnswer.text, visible.answer, `FAQ ${i + 1} (${item.question}): structured answer text matches what the page shows`);
  assert(!/\{\{|\}\}/.test(ld.acceptedAnswer.text + visible.answer), `FAQ ${i + 1}: no unfilled template token reaches the page or the data`);
});
for (const group of faq.groups) {
  assert(new RegExp(`<h2 id="${group.id}">`).test(faqHtml) && faqHtml.includes(`<a href="#${group.id}">`), `FAQ topic ${group.id} has its heading and its topic link`);
}
assert(faqHtml.includes(`data-faq-status role="status" aria-live="polite">${faqData.length} questions</p>`), 'the FAQ question count is generated from faq.json');
assert(!/\{\{faq-/.test(faqHtml), 'no FAQ placeholder is left unfilled');
console.log(`Checked ${routes.length} pages, ${checkedLinks} local links/assets, ${checkedFileLinks} links opened from disk, ${checkedImages} image sizes, ${data.stats.catalogEntries} catalog entries, ${faqData.length} FAQ entries across page and structured data, ${jsonScripts} inline JSON scripts, accessible markup, Pages paths and asset budgets`);
