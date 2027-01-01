/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Web pages and pictures named like a document are held when they act like a phishing page, and only then.
   Run: node tools/test-fake-documents.js */
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadDownloadGuard } = require('./test-download-guard.js');

const read = (file) => fs.readFileSync(require('./lib/layout.js').layoutPath(path.resolve(__dirname, '..'), file), 'utf8');
const SOURCES = ['app-impostors.js', 'fake-documents.js', 'remote-control-apps.js'].map((file) => [file, read(file)]);

function load() {
  const box = loadDownloadGuard();
  const sandbox = box.sandbox || box;
  sandbox.activeAllowlist = (cfg) => cfg.allowlist || [];
  sandbox.hostMatchesSite = (host, site) => host === site || host.endsWith('.' + site);
  sandbox.tabsQuery = async () => sandbox.tabs || [];
  Object.assign(sandbox, { atob, Blob, TextDecoder, AbortSignal, Uint8Array });
  sandbox.fetches = [];
  sandbox.fetch = async (url, options) => {
    if (/^https?:/.test(url)) sandbox.fetches.push([String(url), options]);
    if (typeof sandbox.body !== 'string') throw new TypeError('Failed to fetch');
    return new Response(sandbox.body);
  };
  sandbox.chrome.scripting = { executeScript: async () => [{ result: typeof sandbox.blobBody === 'string' ? sandbox.blobBody : null }] };
  for (const [filename, source] of SOURCES) vm.runInContext(source, sandbox, { filename });
  return { sandbox, call: (code) => vm.runInContext(code, sandbox) };
}

const { call } = load();
let checks = 0;
const same = (got, want, why) => { checks++; assert.deepEqual(got === null ? null : JSON.parse(JSON.stringify(got)), want, why); };

/* Assembled here so no scanner takes this file for the real thing. */
const tag = (name, inner, attrs) => '<' + name + (attrs ? ' ' + attrs : '') + '>' + (inner || '') + '</' + name + '>';
const js = (code) => tag('scr' + 'ipt', code);
const box = '<inp' + 'ut type="pass' + 'word" name="p">';
const leave = 'window.loc' + 'ation.href = "https://files.example/next"';
const page = (body, head) => '<!doctype html>' + tag('html', tag('head', head || '') + tag('body', body));
const svg = (body) => tag('svg', body, 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" version="1.1"');
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const words = 'Invoice 2231 for office chairs, four units, delivered to the front desk and due in thirty days. '.repeat(8);

for (const [name, want] of [
  ['Invoice.html', 'invoice'], ['INV-2231.htm', 'invoice'], ['Invoice2231_Acme.html', 'invoice'], ['Rechnung_4471.html', 'invoice'], ['factura-enero.svg', 'invoice'],
  ['Voicemail.svg', 'voicemail'], ['VoiceMessage_0234.html', 'voicemail'], ['Missed_Call_02-11.svg', 'voicemail'], ['Payslip Dec.html', 'payslip'],
  ['Remittance Advice.html', 'payment document'], ['e-Statement.html', 'bank statement'], ['W-2 2026.html', 'tax form'], ['PO 88123.html', 'order'],
  ['DocuSign_Agreement.html', 'contract'], ['efax 12 pages.svg', 'fax'], ['Q4 plan.pdf.html', 'PDF'], ['Budget_xlsx.html', 'spreadsheet'], ['Secure_Message.html', 'private message'],
  ['index.html', ''], ['flamegraph.svg', ''], ['logo.svg', ''], ['wireframe.html', ''], ['invoicing-guide.html', ''], ['report.html', ''], ['coverage.html', ''],
  ['taxonomy.html', ''], ['scanner.html', ''], ['photo-booth.svg', ''],
]) same(call('documentNamedBy(' + JSON.stringify(name) + ')'), want, name);

const judge = (name, raw, mail) => {
  const found = call('judgeFakeDocument(' + JSON.stringify(name) + ',' + JSON.stringify(raw) + ',' + !!mail + ')');
  return found && found.trick;
};

for (const [why, name, raw, want, mail] of [
  ['a page asking for a password', 'Invoice.html', page(words + box), 'password'],
  ['the same, written as entities', 'Invoice.html', page('<inp' + 'ut type="p&#97;ss&#x77;ord">'), 'password'],
  ['the same, packed away', 'e-Statement.html', page(js('document.wri' + 'te(at' + 'ob("' + b64('<div class="card">' + box + '</div>') + '"))')), 'password'],
  ['a page that moves you on', 'Remittance.html', page('Loading', js(leave)), 'leaves'],
  ['a refresh that moves you on', 'Payslip.html', page('One moment', '<me' + 'ta http-equiv="refresh" content="0; url=https://files.example/">'), 'leaves'],
  ['an empty page run by a script elsewhere', 'Voicemail.html', page('', '<scr' + 'ipt src="https://files.example/a.js"></scr' + 'ipt>'), 'hides'],
  ['another site inside an empty page', 'Invoice.html', page('<ifr' + 'ame src="https://files.example/"></ifr' + 'ame>'), 'leaves'],
  ['a file hidden in the page', 'Invoice.html', page('Your file is ready', js('const b=new Bl' + 'ob([at' + 'ob(d)]);a.href=u;a.cli' + 'ck()')), 'drops'],
  ['a picture with a script', 'Voicemail.svg', svg(js('go()')), 'code'],
  ['a picture that moves you on', 'photo.svg', svg(js(leave)), 'leaves'],
  ['a picture asking for a password', 'photo.svg', svg(tag('foreignObject', box)), 'password'],
  ['a picture that links away', 'Invoice.svg', svg('<a href="https://files.example/x"><path d="M0 0"/></a>'), 'leaves'],
  ['a picture with a script, by email', 'image001.svg', svg(js('go()')), 'code', true],
  ['a page asking for a password, by email', 'open-me.html', page(words + box), 'password', true],
  ['a file that could not be read', 'Invoice.html', null, ''],
  ['a disguised picture that could not be read', 'Invoice.pdf.svg', null, ''],
]) same(judge(name, raw, mail), want, why);

for (const [why, name, raw, mail] of [
  ['a plain invoice page', 'Invoice.html', page(words)],
  ['an invoice with a print button', 'Invoice.html', page(words + tag('button', 'Print', 'onclick="window.print()"') + js('window.onload=function(){document.title="Invoice"}'))],
  ['an invoice with a chart library', 'Invoice.html', page(words + js('var location=1;if(a.location==b){}' + 'function f(){return decodeURIComponent(x)};e.innerHTML="";'.repeat(3)))],
  ['a big bundle that knows how to navigate', 'order-form.html', page(words + js('/*x*/' + 'function q(){}'.repeat(5000) + leave))],
  ['an invoice that jumps within itself', 'Invoice.html', page(words + js('location.href="#total"'))],
  ['an icon called invoice', 'invoice.svg', svg('<title>Invoice</title><path d="M4 2h16v20H4z"/>')],
  ['an icon called voicemail', 'voicemail.svg', svg('<circle cx="6" cy="12" r="4"/>')],
  ['a flame graph', 'flamegraph.svg', svg(js('var u=new URL(window.location);history.replaceState(null,null,u)') + '<g onmouseover="s(this)"/>')],
  ['an interactive chart', 'chart.svg', svg(js('init()'))],
  ['a diagram from draw.io', 'order-process.svg', svg(tag('foreignObject', 'Order') + '<a xlink:href="https://www.diagrams.net/doc/faq/svg-export-text-problems"><text>x</text></a>')],
  ['a page nobody named like a document', 'login-template.html', page(box)],
  ['an empty mail leftover', 'ATT00001.htm', page('<br>'), true],
  ['a newsletter saved from mail', 'newsletter.html', page(words), true],
  ['a loosely named file that could not be read', 'document.html', null],
  ['an icon that could not be read', 'invoice.svg', null],
  ['a real PDF', 'Invoice.pdf', page(box)],
  ['a web page in a script file', 'invoice.js', 'x'],
]) same(judge(name, raw, mail), null, why);

const padded = page(' '.repeat(3 * 1024 * 1024) + box);
const began = Date.now();
same(judge('Invoice.html', padded), 'password', 'padding does not push the trick out of sight');
judge('Invoice.html', page('<'.repeat(200000) + '<meta '.repeat(20000) + '<input '.repeat(20000)));
judge('Invoice.html', page('A'.repeat(2000000)));
judge('Invoice.html', page('<scr' + 'ipt '.repeat(100000) + '<!--'.repeat(200000) + ' on' + 'load="'.repeat(100000)));
judge('Invoice.svg', '<a href='.repeat(300000));
assert(Date.now() - began < 8000, 'awkward files stay cheap: ' + (Date.now() - began) + ' ms');

async function flow(change) {
  const env = load();
  const s = env.sandbox;
  const item = { id: 9, url: 'https://share.example/get?id=4', finalUrl: 'https://share.example/get?id=4', filename: 'C:\\Users\\me\\Downloads\\Invoice.html', referrer: 'https://share.example/',
    state: 'in_progress', startTime: new Date().toISOString(), mime: 'text/html', danger: 'safe', paused: false };
  s.body = page(words + box);
  if (change) change(s, item);
  s.downloadItems.push(item);
  await env.call('handleDownloadCreated')(item);
  const early = s.calls.some((entry) => entry[0] === 'pause');
  await env.call('runDownloadGuardScan')(9, item, 'created');
  return { s, early, review: await env.call('getPendingDownload')('9') };
}

(async () => {
  const caught = await flow();
  same(caught.early, true, 'the file is paused');
  same([caught.review.grade, caught.review.status, caught.review.trustAllowed, caught.review.blockRequired], ['D', 'Not a real document', false, false], 'it is held, not deleted');
  same(caught.review.reasons[0], 'It’s named like an invoice, but it’s a web page that asks for your password', 'the reason comes first');
  same(caught.s.fetches.length, 1, 'the file is read once');
  same([caught.s.fetches[0][0], caught.s.fetches[0][1].redirect], ['https://share.example/get?id=4', 'error'], 'from the same address, with no further hops');

  const shieldOff = await flow((s) => { s.store.wardenone_config.downloadReputation = false; });
  same(!!shieldOff.review, true, 'it works with Download Shield off');
  const blob = await flow((s, item) => {
    item.url = item.finalUrl = 'blob:https://share.example/1'; s.blobBody = s.body; s.body = null; s.tabs = [{ id: 1, url: 'https://share.example/x' }];
  });
  same(blob.review.fakeDocument.trick, 'password', 'a file the page made itself is read in that page');

  for (const [why, change, fetched] of [
    ['its switch off', (s) => { s.store.wardenone_config.fakeDocuments = false; }, 0],
    ['WardenOne off', (s) => { s.store.wardenone_config.enabled = false; }, 0],
    ['an allowlisted site', (s) => { s.store.wardenone_config.allowlist = ['share.example']; }, 0],
    ['a site it is switched off for', (s) => { s.store.wardenone_config.siteOverrides = { 'share.example': { fakeDocuments: false } }; }, 0],
    ['a site trusted for downloads', (s) => { s.store.wardenone_download_trusted_sites = ['share.example']; }, 0],
    ['your own network', (s, item) => { item.url = item.finalUrl = 'http://192.168.1.9/Invoice.html'; item.referrer = ''; }, 0],
    ['a page you saved yourself', (s, item) => { item.referrer = ''; s.tabs = [{ id: 1, url: item.url + '#top' }]; }, 0],
    ['an ordinary web page file', (s, item) => { item.filename = 'C:\\Downloads\\index.html'; }, 0],
    ['a harmless invoice', (s) => { s.body = page(words); }, 1],
  ]) {
    const left = await flow(change);
    same([!!(left.review && left.review.fakeDocument), left.s.fetches.length], [false, fetched], why);
  }
  console.log('  ok  ' + (checks + 1) + ' checks: fake documents are held, and ordinary pages, icons and invoices are not');
})().catch((error) => { console.error(error); process.exit(1); });
