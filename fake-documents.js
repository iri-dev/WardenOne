/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Web page and picture files that are named like a document but behave like a phishing page. */

const FAKE_DOC_MAX_BYTES = 4 * 1024 * 1024;
const FAKE_DOC_READ_MS = 2500;

/* First match wins, so the plain words come last. Matched against " words of the name ". */
const FAKE_DOC_NAMES = [
  ['voicemail', /\b(voice ?mails?|voice ?(message|msg|note|memo)s?|v ?mail|missed calls?|audio ?(message|msg)s?|buzon de voz|sprachnachricht)\b/],
  ['invoice', /\b(e ?invoices?|invoices?|inv|facturas?|rechnung(en)?|factures?|fatturas?|faturas?|faktura|nota fiscal|boleto)\b/],
  ['payslip', /\b(pay ?slips?|pay ?stubs?|payroll|salary|salaries|bonus|gehaltsabrechnung|nomina)\b/],
  ['receipt', /\b(receipts?|quittung|recibo)\b/],
  ['bank statement', /\b(e ?statements?|statements?|kontoauszug)\b/],
  ['payment document', /\b(remit|remittances?|payments?|wire transfer|swift|ach|eft|deposit|zahlung|paiement|pagos?|refund)\b/],
  ['tax form', /\b(tax|taxes|1099|w ?2|w ?9|irs|hmrc)\b/],
  ['order', /\b(purchase orders?|po|quotations?|quote|rfq|orders?)\b/],
  ['contract', /\b(contracts?|agreements?|nda|docu ?sign|adobe ?sign|e ?sign|signature|signed)\b/],
  ['delivery note', /\b(shipping|shipments?|delivery|parcel|awb|bill of lading|waybill)\b/],
  ['fax', /\b(e ?fax|fax)\b/],
  ['scanned document', /\b(scan|scans|scanned)\b/],
  ['PDF', /\bpdf $/],
  ['Word file', /\b(docx?|rtf) $/],
  ['spreadsheet', /\bxlsx? $/],
  ['private message', /\b(secure|secured|encrypted|confidential|protected|private) ?(message|msg|mail|email|doc|document|file)\b/],
  ['document', /\b(documents?|attachments?|shared file)\b/],
];
/* Named loosely enough that the file has to give itself away. */
const FAKE_DOC_VAGUE = new Set(['order', 'contract', 'delivery note', 'document', 'scanned document']);

const WEBMAIL_HOSTS = `mail.google.com mail-attachment.googleusercontent.com outlook.live.com outlook.office.com outlook.office365.com
  outlook.cloud.microsoft attachments.office.net mail.yahoo.com mail.aol.com mail.proton.me app.fastmail.com fastmailusercontent.com
  mail.zoho.com www.icloud.com gmx.net gmx.com web.de mail.com`.trim().split(/\s+/);

function fakeDocumentKind(name) {
  const text = String(name || '');
  if (/\.(?:x?html?|xht|shtml)$/i.test(text)) return 'page';
  return /\.svg$/i.test(text) ? 'picture' : '';
}

function documentNamedBy(name) {
  const bare = String(name || '').split(/[\\/]/).pop().replace(/\.[a-z]+$/i, '').replace(/\s*\(\d+\)$/, '');
  const words = ' ' + bare.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-z])(\d)/gi, '$1 $2').replace(/(\d)([a-z])/gi, '$1 $2')
    .toLowerCase().replace(/[^a-z0-9\u00e0-\u024f]+/g, ' ').trim() + ' ';
  const found = FAKE_DOC_NAMES.find(([, pattern]) => pattern.test(words));
  return found ? found[0] : '';
}

/* Entities and encoded strings opened up. Every pattern here is bounded, because the file picks its own length. */
function openedDocumentText(raw) {
  let text = String(raw || '').slice(0, FAKE_DOC_MAX_BYTES)
    .replace(/&#(x[0-9a-f]{1,6}|\d{1,7});?/gi, (all, code) => {
      const n = /^x/i.test(code) ? parseInt(code.slice(1), 16) : Number(code);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    });
  const extra = [];
  const open = (part, depth) => {
    let budget = 40;
    for (const [run] of part.matchAll(/[A-Za-z0-9+/]{40,}={0,2}/g)) {
      if (!budget--) break;
      let plain = '';
      try { plain = atob(run.slice(0, Math.floor(Math.min(run.length, 400000) / 4) * 4)); } catch (_) { continue; }
      if (!/[<(=]/.test(plain) || /[\x00-\x08\x0e-\x1f]/.test(plain.slice(0, 200))) continue;
      extra.push(plain);
      if (depth) open(plain, depth - 1);
    }
  };
  open(text, 1);
  if (/%3c|\\x3c|\\u003c/i.test(text)) {
    extra.push(text.slice(0, 400000).replace(/%([0-9a-f]{2})|\\x([0-9a-f]{2})|\\u00([0-9a-f]{2})/gi, (all, a, b, c) => String.fromCharCode(parseInt(a || b || c, 16))));
  }
  text += '\n' + extra.join('\n');
  return text;
}

const PASSWORD_BOX = /<input\b[^>]{0,300}?\btype\s*=\s*\\?["']?\s*password\b|\.type\s*=\s*["']password["']|setAttribute\(\s*["']type["']\s*,\s*["']password["']/i;
const PAGE_LEAVES = /(?:^|[;{}()\s,])(?:(?:window|self|top|parent|document)\.)?location(?:\.href)?\s*=(?!=)\s*(?!["'`]#)|\blocation\.(?:assign|replace)\s*\(|\[\s*["']location["']\s*\]/;
const LOCAL_NAMED_LOCATION = /\b(?:var|let|const)\s+location\b/g;
const META_REFRESH = /<meta\b[^>]{0,200}?http-equiv\s*=\s*["']?refresh[^>]{0,200}?url\s*=\s*["']?\s*(?:https?:)?\/\//i;
const UNPACKS = /\batob\s*\(|\bunescape\s*\(|\bfromCharCode\b|\bdecodeURIComponent\s*\(/;
const REWRITES = /\beval\s*\(|\bnew\s+Function\s*\(|\bdocument\.write(?:ln)?\s*\(|\.innerHTML\s*=|\binsertAdjacentHTML\s*\(/;
const DIAGRAM_LINKS = /(^|\.)(diagrams\.net|drawio\.com|draw\.io|w3\.org|inkscape\.org|creativecommons\.org)$/;

/* What the file does that a document never would, or ''. */
function documentTrick(kind, named, raw) {
  const text = openedDocumentText(raw);
  const scripts = Array.from(text.matchAll(/<script\b([^>]{0,2000})>([\s\S]*?)(?:<\/script\s*>|$)/gi));
  const code = scripts.map((m) => m[2]).join('\n').replace(LOCAL_NAMED_LOCATION, '');
  const handlers = Array.from(text.matchAll(/\son[a-z]{3,20}\s*=\s*(?:"([^"]{0,5000})"|'([^']{0,5000})')/gi)).map((m) => m[1] || m[2] || '').join('\n');
  const visible = String(raw || '').replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|head|title)\b[\s\S]*?(?:<\/\1\s*>|$)|<[^<>]*>/gi, ' ').replace(/\s+/g, ' ').trim().length;
  const leaving = META_REFRESH.test(text) || PAGE_LEAVES.test(handlers) || ((kind === 'picture' || code.length < 60000) && PAGE_LEAVES.test(code));

  if (PASSWORD_BOX.test(text)) return 'password';
  if (named && /\bnew\s+Blob\s*\(/.test(code) && /\batob\s*\(/.test(code) && /\.click\s*\(|\bsaveAs\s*\(/.test(code) && visible < 1500) return 'drops';
  if (leaving) return 'leaves';
  if (UNPACKS.test(code) && REWRITES.test(code) && visible < 600) return 'hides';
  if (kind === 'picture') {
    if (scripts.length || handlers || /\bjavascript:/i.test(text) || /<(?:iframe|embed|form|input)\b/i.test(text)) return named ? 'code' : 'code-only';
    const link = named && Array.from(text.matchAll(/<a\b[^>]{0,500}?\bhref\s*=\s*["']\s*(https?:\/\/[^"'\s]{1,300})/gi)).find((m) => !DIAGRAM_LINKS.test(urlHost(m[1])));
    return link ? 'leaves' : '';
  }
  if (!named || visible >= 200) return '';
  if (/<iframe\b[^>]{0,500}?\bsrc\s*=\s*["']?\s*(?:https?:)?\/\//i.test(text)) return 'leaves';
  return scripts.length ? 'hides' : '';
}

function judgeFakeDocument(name, raw, fromMail) {
  const kind = fakeDocumentKind(name);
  if (!kind) return null;
  const named = documentNamedBy(name);
  if (raw === null) {
    const disguised = /\.(?:pdf|docx?|xlsx?)\.[a-z]+$/i.test(name);
    return named && (disguised || (kind === 'page' && !FAKE_DOC_VAGUE.has(named))) ? { kind, named, trick: '' } : null;
  }
  const trick = documentTrick(kind, named, raw);
  if (!trick) return null;
  /* Without a document's name, a web page is only a surprise in the mail. A picture that acts is one anywhere. */
  if (!named && !fromMail && (kind === 'page' || trick === 'code-only')) return null;
  return { kind, named, trick: trick === 'code-only' ? 'code' : trick };
}

/* Runs in the page that made the file. */
async function readGeneratedFile(url, limit) {
  try { return await (await (await fetch(url)).blob()).slice(0, limit).text(); } catch (_) { return null; }
}

async function readDocumentFile(item) {
  const url = item.finalUrl || item.url || '';
  const signal = AbortSignal.timeout(FAKE_DOC_READ_MS);
  try {
    if (/^blob:/i.test(url)) {
      const host = urlHost(url);
      const owner = FORCED_DOWNLOAD_REQUESTS.get(item.url);
      const tabs = (await tabsQuery({})).filter((tab) => (owner && owner.tabId === tab.id) || urlHost(tab.url) === host || (item.referrer && urlHost(tab.url) === urlHost(item.referrer)));
      for (const tab of tabs.sort((a, b) => Number(b.active) - Number(a.active)).slice(0, 4)) {
        const read = chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: readGeneratedFile, args: [url, FAKE_DOC_MAX_BYTES], injectImmediately: true });
        const found = await Promise.race([read.catch(() => []), new Promise((resolve) => setTimeout(() => resolve([]), 900))]);
        const hit = (found || []).find((frame) => frame && typeof frame.result === 'string');
        if (hit) return hit.result;
      }
      return null;
    }
    if (!/^(?:https?|data):/i.test(url)) return null;
    /* The same request the download just made, with nothing added and no further hops. */
    const response = await fetch(url, { credentials: 'include', redirect: 'error', cache: 'force-cache', signal });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const parts = [];
    for (let size = 0; size < FAKE_DOC_MAX_BYTES;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.byteLength;
    }
    reader.cancel().catch(() => {});
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    return new TextDecoder(wide).decode(bytes);
  } catch (_) { return null; }
}

/* "Save page as" lists the page you are on as the source, with no request of its own at that moment. */
async function savedFromOpenPage(item) {
  const bare = (url) => String(url || '').split('#')[0];
  const url = bare(item.finalUrl || item.url);
  if (!/^https?:/i.test(url)) return false;
  const request = FORCED_DOWNLOAD_REQUESTS.get(item.url) || FORCED_DOWNLOAD_REQUESTS.get(item.finalUrl);
  if (request && Math.abs((Date.parse(item.startTime) || Date.now()) - request.at) < 2000) return false;
  return (await tabsQuery({})).some((tab) => bare(tab.url) === url);
}

const FAKE_DOCUMENTS = new Map();
const FAKE_DOCUMENT_CHECKS = new Map();
function checkFakeDocument(item) {
  const key = String(item && item.id);
  if (!item || item.id == null || item.byExtensionId || FAKE_DOCUMENTS.has(key) || downloadAgainPassed(item)) return Promise.resolve();
  const name = downloadNameFromItemish(item.filename || item.finalUrl || item.url);
  const kind = fakeDocumentKind(name);
  if (!kind) return Promise.resolve();
  const earlier = FAKE_DOCUMENT_CHECKS.get(key);
  if (earlier && earlier.fileName === name) return earlier;
  const work = (async () => {
    const stored = await downloadStateGet(['wardenone_config', DOWNLOAD_TRUSTED_KEY]);
    const cfg = (stored && stored.wardenone_config) || {};
    const hosts = [item.finalUrl || item.url, item.referrer].map(urlHost).filter(Boolean);
    if (!fakeFileSwitchOn(cfg, 'fakeDocuments', hosts) || hosts.some((host) => isLocalOrPrivateHost(host))) return;
    const trusted = (stored && stored[DOWNLOAD_TRUSTED_KEY]) || [];
    if (hosts.some((host) => trustedDownloadMatch(host, trusted))) return;
    const fromMail = hosts.some((host) => WEBMAIL_HOSTS.some((mail) => host === mail || host.endsWith('.' + mail)));
    if (kind === 'page' && !fromMail && !documentNamedBy(name)) return;
    if (await savedFromOpenPage(item)) return;
    const found = judgeFakeDocument(name, await readDocumentFile(item), fromMail);
    if (!found) return;
    found.host = hosts[0] || '';
    FAKE_DOCUMENTS.set(key, found);
    while (FAKE_DOCUMENTS.size > 64) FAKE_DOCUMENTS.delete(FAKE_DOCUMENTS.keys().next().value);
    if (item.state !== 'complete' && item.state !== 'interrupted' && !EARLY_PAUSED.has(key)) await earlyPauseDownload(item.id);
  })().catch(() => {});
  work.fileName = name;
  FAKE_DOCUMENT_CHECKS.set(key, work);
  while (FAKE_DOCUMENT_CHECKS.size > 64) FAKE_DOCUMENT_CHECKS.delete(FAKE_DOCUMENT_CHECKS.keys().next().value);
  return work;
}

const FAKE_DOC_TRICKS = {
  password: 'that asks for your password',
  leaves: 'that takes you to another site',
  drops: 'that puts another file on your computer',
  hides: 'that hides what it does',
  code: 'with hidden code inside',
};
function fakeDocumentReason(found) {
  const really = 'it’s ' + (found.kind === 'page' ? 'a web page' : 'a picture') + (found.trick ? ' ' + FAKE_DOC_TRICKS[found.trick] : '');
  if (!found.named) return 'This isn’t an ordinary file, ' + really;
  return 'It’s named like ' + (/^[aeiou]/i.test(found.named) ? 'an ' : 'a ') + found.named + ', but ' + (found.trick ? really : 'it’s really ' + (found.kind === 'page' ? 'a web page' : 'a picture'));
}

/* The download flow asks here once for all three checks. A fake outranks the remote control question. */
function checkFakeFile(item) {
  return Promise.all([checkAppImpostor(item), checkFakeDocument(item), checkRemoteApp(item)]);
}
async function fakeFileFor(item, cfg, pending) {
  const app = await appImpostorFor(item, cfg, pending);
  if (app) return { app };
  if (!pending) await checkFakeDocument(item);
  const doc = FAKE_DOCUMENTS.get(String(item.id)) || (pending && pending.fakeDocument) || null;
  if (doc && fakeFileSwitchOn(cfg, 'fakeDocuments', [doc.host].filter(Boolean))) return { doc };
  const remote = await remoteAppFor(item, cfg, pending);
  return remote && { remote };
}
function applyFakeFileEvidence(rep, found) {
  if (!found || !rep) return rep;
  if (found.app) return applyAppImpostorEvidence(rep, found.app);
  if (found.remote) return applyRemoteAppEvidence(rep, found.remote);
  rep.fakeDocument = found.doc;
  return holdAsFake(rep, fakeDocumentReason(found.doc), 'Not a real document');
}
