/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* The question on pages where a typed code signs another device in to your account. */
'use strict';

const SIGN_IN_CODE_HOSTS = {
  Microsoft: /(?:^|\.)(?:microsoftonline\.(?:com|us)|live\.com)$/,
  Google: /^accounts\.google\.com$/,
  GitHub: /^github\.com$/,
  GitLab: /^gitlab\.com$/,
  Salesforce: /(?:^|\.)salesforce\.com$/,
  AWS: /(?:^|\.)(?:awsapps|amazonaws)\.com$/,
  Amazon: /(?:^|\.)amazon\.(?:com|co\.uk|ca|de|fr|es|it|com\.au)$/,
  Facebook: /(?:^|\.)facebook\.com$/,
};
const SIGN_IN_CODE_VISIT_MS = 10 * 60 * 1000;
const SIGN_IN_CODE_ANSWERS = new Map();
/* A search result is how people look these pages up, so it is not a site sending them. */
const SIGN_IN_CODE_SEARCH = /^(?:www\.)?(?:google\.[a-z.]+|bing\.com|duckduckgo\.com|ecosia\.org|search\.brave\.com|startpage\.com)$/;
const signInCodeMuteKey = (service) => 'sign_in_code|' + service;

function signInCodeSource(raw, service) {
  const from = urlHost(raw);
  if (!from || SIGN_IN_CODE_HOSTS[service].test(from) || SIGN_IN_CODE_SEARCH.test(from) || isLocalOrPrivateHost(from)) return '';
  if (/^(?:www\.)?(?:microsoft|youtube)\.com$|^aka\.ms$/.test(from)) return '';
  return from.replace(/^www\./, '').slice(0, 100);
}

async function handleSignInCode(sender, msg) {
  const tab = sender.tab;
  const service = String(msg.service || '');
  const host = urlHost(sender.url || tab.url);
  if (!Object.prototype.hasOwnProperty.call(SIGN_IN_CODE_HOSTS, service) || !SIGN_IN_CODE_HOSTS[service].test(host)) return { ok: false };
  const key = tab.id + '|' + service;
  const now = Date.now();
  for (const [old, at] of SIGN_IN_CODE_ANSWERS) if (now - at > SIGN_IN_CODE_VISIT_MS) SIGN_IN_CODE_ANSWERS.delete(old);

  if (msg.step === 'leave') {
    if ((await tabsQuery({})).length > 1) await chrome.tabs.remove(tab.id);
    else await chrome.tabs.update(tab.id, { url: 'about:blank' });
    return { ok: true };
  }
  if (msg.step === 'mine') {
    SIGN_IN_CODE_ANSWERS.set(key, now);
    if (msg.forever === true) await updateStoredConfig((cfg) => { cfg.toastMutes = Object.assign({}, cfg.toastMutes, { [signInCodeMuteKey(service)]: 0 }); });
    return { ok: true };
  }
  const stored = await localGet('wardenone_config');
  const cfg = Object.assign({}, DEFAULT_CONFIG, (stored && stored.wardenone_config) || {});
  /* A page can hide itself from the next one, so ask which page opened this tab as well. */
  const opened = OPENED_FROM[tab.id];
  const from = signInCodeSource(msg.from, service)
    || (opened && now - (opened.at || opened.clickAt || 0) < SIGN_IN_CODE_VISIT_MS / 2 ? signInCodeSource(opened.url, service) : '');
  if (cfg.signInCodeGuard === false || !fakeFileSwitchOn(cfg, 'signInCodeGuard', [host]) || SIGN_IN_CODE_ANSWERS.has(key)) return { ok: true, ask: false };
  if (!from && Object.prototype.hasOwnProperty.call(cfg.toastMutes || {}, signInCodeMuteKey(service))) return { ok: true, ask: false };
  queueHistory({ type: 'warned_sign_in_code', detail: { service, from }, url: 'https://' + host, at: now });
  return { ok: true, ask: cfg.silentMode !== true, from };
}
