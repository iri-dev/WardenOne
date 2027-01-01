/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* One question before a remote control app, on its real site too, and nothing else is held.
   Run: node tools/test-remote-control-apps.js */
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
  sandbox.tabsQuery = async () => [];
  sandbox.messageSenderIsTab = () => false;
  sandbox.updateStoredConfig = async (change) => { change(sandbox.store.wardenone_config); };
  sandbox.chrome.scripting = { executeScript: async () => [] };
  for (const [filename, source] of SOURCES) vm.runInContext(source, sandbox, { filename });
  return { sandbox, call: (code) => vm.runInContext(code, sandbox) };
}

const { call } = load();
let checks = 0;
const same = (got, want, why) => { checks++; assert.deepEqual(got === undefined ? undefined : JSON.parse(JSON.stringify(got)), want, why); };
const appIn = (name, url) => call('remoteAppIn(' + JSON.stringify(name) + ',' + JSON.stringify(url || 'https://files.example/x') + ')');

for (const [name, want, url] of [
  ['AnyDesk.exe', 'AnyDesk'], ['anydesk (1).dmg', 'AnyDesk'], ['TeamViewer_Setup_x64.exe', 'TeamViewer'], ['TeamViewerQS.exe', 'TeamViewer'],
  ['rustdesk-1.3.2-x86_64.exe', 'RustDesk'], ['UltraViewer_setup_6.6_en.exe', 'UltraViewer'], ['ScreenConnect.ClientSetup.exe', 'ScreenConnect'],
  ['SocialSecurityStatement.ClientSetup.exe', 'ScreenConnect'], ['Invoice.exe', 'ScreenConnect', 'https://acme.screenconnect.com/Bin/Invoice.exe'],
  ['Support-LogMeInRescue.exe', 'LogMeIn'], ['GoToAssist_Remote_Support_Customer.exe', 'LogMeIn'], ['Splashtop_Streamer_Windows_v3.7.exe', 'Splashtop'],
  ['ZA_Connect.exe', 'Zoho Assist'], ['Supremo.exe', 'Supremo'], ['AeroAdmin.exe', 'AeroAdmin'], ['AA_v3.exe', 'Ammyy Admin'], ['HopToDesk.exe', 'HopToDesk'],
  ['getscreen.me.exe', 'Getscreen'], ['dwagent.exe', 'DWService'], ['RemotePC.exe', 'RemotePC'], ['bomgar-scc-w0eec30.exe', 'BeyondTrust'],
  ['chromeremotedesktophost.msi', 'Chrome Remote Desktop'], ['VNC-Server-7.12.0-Windows.exe', 'VNC'], ['tightvnc-2.8.85-gpl-setup-64bit.msi', 'VNC'],
  ['AnyDesk.zip', 'AnyDesk'], ['anydesk_6.3.2-1_amd64.deb', 'AnyDesk'],
  ['Radmin_VPN_1.4.exe', ''], ['VNC-Viewer-7.12.0-Windows.exe', ''], ['rustdesk-master.zip', ''], ['FortiClientSetup.exe', ''], ['AnyDesk-guide.pdf', ''],
  ['anydesk.png', ''], ['vlc-3.0.21-win64.exe', ''], ['setup.exe', ''], ['supremotion.exe', ''], ['deskins.zip', ''], ['Zoom_installer.exe', ''],
  ['DiscordSetup.exe', ''], ['getscreenshot.exe', ''], ['Invoice.exe', '', 'https://notscreenconnect.com/Invoice.exe'], ['notes.zip', '', 'https://anydesk.com/notes.zip'],
]) same(appIn(name, url), want, name);

async function flow(change) {
  const env = load();
  const s = env.sandbox;
  const item = { id: 5, url: 'https://download.anydesk.com/AnyDesk.exe', finalUrl: 'https://download.anydesk.com/AnyDesk.exe', filename: 'C:\\Users\\me\\Downloads\\AnyDesk.exe', referrer: 'https://anydesk.com/',
    state: 'in_progress', startTime: new Date().toISOString(), mime: 'application/octet-stream', danger: 'safe', paused: false };
  if (change) change(s, item);
  s.downloadItems.push(item);
  await env.call('handleDownloadCreated')(item);
  const early = s.calls.some((entry) => entry[0] === 'pause');
  await env.call('runDownloadGuardScan')(5, item, 'created');
  return { env, s, early, review: await env.call('getPendingDownload')('5') };
}

(async () => {
  const asked = await flow();
  same(asked.early, true, 'the download waits for the answer');
  same([asked.review.remoteApp, asked.review.blockRequired], [{ app: 'AnyDesk' }, false], 'the real app on its real site gets the question');
  same(/^[AB]$/.test(asked.review.grade), true, 'a real app keeps its good grade: ' + asked.review.grade);
  same(asked.review.reasons[0], 'AnyDesk lets another person see and control this computer', 'the reason is there');

  const kept = await asked.env.call('handleDownloadDecision')('5', 'continue', {});
  same([kept.ok, asked.s.store.wardenone_config.toastMutes || {}], [true, {}], 'carrying on once keeps the question for next time');
  const quiet = await flow();
  const done = await quiet.env.call('handleDownloadDecision')('5', 'continue-quiet', {});
  same([done.ok, quiet.s.store.wardenone_config.toastMutes], [true, { 'remote_app|AnyDesk': 0 }], 'the tick is remembered for that app');
  const other = await flow((s, item) => {
    s.store.wardenone_config.toastMutes = { 'remote_app|AnyDesk': 0 };
    item.url = item.finalUrl = 'https://download.teamviewer.com/TeamViewer_Setup_x64.exe'; item.referrer = 'https://www.teamviewer.com/'; item.filename = 'C:\\d\\TeamViewer_Setup_x64.exe';
  });
  same(other.review.remoteApp, { app: 'TeamViewer' }, 'and only for that app');

  const shieldOff = await flow((s) => { s.store.wardenone_config.downloadReputation = false; });
  same(!!shieldOff.review, true, 'it works with Download Shield off');
  const plain = await flow((s, item) => { item.url = item.finalUrl = 'https://files.example/notes.exe'; item.filename = 'C:\\d\\notes.exe'; item.referrer = 'https://files.example/'; });
  const plainQuiet = plain.review ? await plain.env.call('handleDownloadDecision')('5', 'continue-quiet', {}) : { ok: false };
  same(plainQuiet.ok, false, 'the quiet answer only exists for this question');

  for (const [why, change] of [
    ['its switch off', (s) => { s.store.wardenone_config.remoteControlApps = false; }],
    ['WardenOne off', (s) => { s.store.wardenone_config.enabled = false; }],
    ['an allowlisted site', (s) => { s.store.wardenone_config.allowlist = ['anydesk.com']; }],
    ['a site it is switched off for', (s) => { s.store.wardenone_config.siteOverrides = { 'anydesk.com': { remoteControlApps: false } }; }],
    ['a site trusted for downloads', (s) => { s.store.wardenone_download_trusted_sites = ['anydesk.com', 'download.anydesk.com']; }],
    ['an app you ticked before', (s) => { s.store.wardenone_config.toastMutes = { 'remote_app|AnyDesk': 0 }; }],
    ['your own network', (s, item) => { item.url = item.finalUrl = 'http://192.168.1.9/AnyDesk.exe'; item.referrer = ''; }],
  ]) {
    const left = await flow(change);
    same(!!(left.review && left.review.remoteApp), false, why);
  }
  console.log('  ok  ' + checks + ' checks: remote control apps get one question, and other downloads are left alone');
})().catch((error) => { console.error(error); process.exit(1); });
