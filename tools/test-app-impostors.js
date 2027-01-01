/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* A site posing as a well known app has its installer paused; real sites, mirrors and download portals do not.
   Run: node tools/test-app-impostors.js */
'use strict';

const { layoutPath } = require('./lib/layout.js');
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadDownloadGuard } = require('./test-download-guard.js');

const SRC = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'app-impostors.js'), 'utf8');

function load() {
  const box = loadDownloadGuard();
  const sandbox = box.sandbox || box;
  sandbox.activeAllowlist = (cfg) => cfg.allowlist || [];
  sandbox.hostMatchesSite = (host, site) => host === site || host.endsWith('.' + site);
  sandbox.tabsQuery = async () => sandbox.tabs || [];
  sandbox.chrome.scripting = { executeScript: async ({ target }) => {
    sandbox.probes = (sandbox.probes || 0) + 1;
    const tab = (sandbox.tabs || []).find((item) => item.id === target.tabId);
    return tab && tab.page ? [{ result: Object.assign({ url: tab.url, links: [] }, tab.page) }] : [];
  } };
  vm.runInContext(SRC, sandbox, { filename: 'app-impostors.js' });
  vm.runInContext(fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'fake-documents.js'), 'utf8'), sandbox, { filename: 'fake-documents.js' });
  vm.runInContext(fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'remote-control-apps.js'), 'utf8'), sandbox, { filename: 'remote-control-apps.js' });
  return { sandbox, call: (code) => vm.runInContext(code, sandbox) };
}

const { sandbox, call } = load();
let checks = 0;
const same = (got, want, why) => { checks++; assert.deepEqual(got, want, why); };

const appOf = (name) => { sandbox.__n = name; const app = call('appFromFile(__n)'); return app ? app.name : ''; };
for (const [file, app] of [
  ['vlc-setup.exe', 'VLC'], ['vlc-3.0.21-win64.exe', 'VLC'], ['VLC media player (1).exe', 'VLC'], ['getvlc.msi', 'VLC'],
  ['7z2408-x64.exe', '7-Zip'], ['7-zip-installer.exe', '7-Zip'], ['winrar-x64-701.exe', 'WinRAR'],
  ['OBS-Studio-30.2.3-Windows-Installer.exe', 'OBS Studio'], ['npp.8.6.9.Installer.x64.exe', 'Notepad++'],
  ['Firefox Setup 131.0.exe', 'Firefox'], ['ChromeSetup.exe', 'Google Chrome'], ['SpotifySetup.exe', 'Spotify'],
  ['python-3.12.6-amd64.exe', 'Python'], ['KeePassXC-2.7.9-Win64.msi', 'KeePassXC'], ['KeePass-2.57-Setup.exe', 'KeePass'],
  ['paint.net.5.0.13.install.anycpu.web.zip', ''], ['AnyDesk.exe', 'AnyDesk'], ['1Password-latest.msi', '1Password'],
  ['obs-ndi-plugin-setup.exe', ''], ['vlc-skins-pack.zip', ''], ['chrome-extension-helper.zip', ''], ['setup.exe', ''],
  ['firecracker.exe', ''], ['invoice.exe', ''], ['gitlab-runner.exe', ''], ['steamroller.exe', ''], ['zoomit.exe', ''],
]) same(appOf(file), app, file);

const page = (url, title, extra) => Object.assign({ url, title, heading: '', site: '', links: [] }, extra);
const judge = (url, file, seen, more) => {
  sandbox.__i = Object.assign({ id: 1, url, finalUrl: url, filename: file, referrer: seen ? seen.url : '' }, more);
  sandbox.__p = seen || null;
  const found = call('judgeAppImpostor(__i, __p)');
  return found ? found.app + ' > ' + found.real : '';
};

for (const [why, url, file, seen, want] of [
  ['a fake VLC site', 'https://vlc-media-player.pro/vlc-setup.exe', 'vlc-setup.exe', page('https://vlc-media-player.pro/', 'VLC media player'), 'VLC > videolan.org'],
  ['the file on another server', 'https://cdn-files.net/a/vlc-setup.exe', 'vlc-setup.exe', page('https://getvlc.net/', 'Get VLC'), 'VLC > videolan.org'],
  ['a page that could not be read', 'https://getvlc.net/vlc-setup.exe', 'vlc-setup.exe', null, 'VLC > videolan.org'],
  ['the real name on another ending', 'https://7zip.com/7z2408-x64.exe', '7z2408-x64.exe', null, '7-Zip > 7-zip.org'],
  ['a close misspelling', 'https://notepad-plus-pluss.org/npp.8.6.Installer.exe', 'npp.8.6.Installer.exe', null, 'Notepad++ > notepad-plus-plus.org'],
  ['a digit in place of a letter', 'https://anyd3sk-app.com/AnyDesk.exe', 'AnyDesk.exe', page('https://anyd3sk-app.com/', 'AnyDesk | Remote Desktop'), 'AnyDesk > anydesk.com'],
  ['an unrelated address dressed as the app', 'https://softdl-hub.top/obs-studio.zip', 'obs-studio.zip', page('https://softdl-hub.top/', 'OBS Studio | Free download'), 'OBS Studio > obsproject.com'],
  ['a plain setup.exe from a posing page', 'https://keepass-app.com/setup.exe', 'setup.exe', page('https://keepass-app.com/', 'KeePass Password Safe', { heading: 'KeePass' }), 'KeePass > keepass.info'],
  ['a free subdomain', 'https://winrar-download.netlify.app/winrar.exe', 'winrar.exe', null, 'WinRAR > win-rar.com'],
  ['someone else’s GitHub', 'https://github.com/obs-pro/obs/releases/download/1/obs-studio.exe', 'obs-studio.exe', page('https://obs-studio-app.com/', 'OBS Studio'), 'OBS Studio > obsproject.com'],
]) same(judge(url, file, seen), want, why);

for (const [why, url, file, seen, more] of [
  ['the real site', 'https://get.videolan.org/vlc/3.0.21/win64/vlc-3.0.21-win64.exe', 'vlc-3.0.21-win64.exe', page('https://www.videolan.org/vlc/', 'Official download of VLC media player')],
  ['a mirror the real site chose', 'https://mirror.uni-kiel.de/videolan/vlc-3.0.21-win64.exe', 'vlc-3.0.21-win64.exe', page('https://www.videolan.org/vlc/', 'VLC')],
  ['a mirror opened directly', 'https://ftp.halifax.rwth-aachen.de/videolan/vlc-3.0.21-win64.exe', 'vlc-3.0.21-win64.exe', page('https://ftp.halifax.rwth-aachen.de/videolan/', 'Index of /videolan/')],
  ['Softonic', 'https://gsf-fl.softonic.com/vlc-setup.exe', 'vlc-setup.exe', page('https://vlc-media-player.en.softonic.com/', 'VLC media player - Download')],
  ['Uptodown', 'https://dw.uptodown.com/vlc.exe', 'vlc.exe', page('https://vlc-media-player.en.uptodown.com/windows', 'VLC media player for Windows - Download')],
  ['a portal nobody listed', 'https://dl.bestfreeware.net/vlc.exe', 'vlc.exe', page('https://bestfreeware.net/', 'VLC media player | BestFreeware', { site: 'BestFreeware' })],
  ['a page offering several apps', 'https://it.college.edu/files/vlc.exe', 'vlc.exe', page('https://it.college.edu/', 'VLC', { links: ['VLC', 'Firefox', '7-Zip', 'Audacity'] })],
  ['an article about the app', 'https://howtoblog.com/files/vlc.exe', 'vlc.exe', page('https://howtoblog.com/2026/install-vlc', 'VLC')],
  ['the project’s own GitHub', 'https://github.com/obsproject/obs-studio/releases/download/30/OBS-Studio-30-Windows.exe', 'OBS-Studio-30-Windows.exe', page('https://github.com/obsproject/obs-studio/releases', 'Releases')],
  ['a plugin site', 'https://obs-plugins.net/obs-ndi-plugin.exe', 'obs-ndi-plugin.exe', page('https://obs-plugins.net/', 'OBS plugins')],
  ['another app with a similar name', 'https://keepassxc.org/KeePassXC-2.7.9-Win64.msi', 'KeePassXC-2.7.9-Win64.msi', page('https://keepassxc.org/', 'KeePassXC')],
  ['a course that shares a word', 'https://python-course.eu/python.zip', 'python.zip', page('https://python-course.eu/', 'Python Course')],
  ['a document', 'https://getvlc.net/vlc-guide.pdf', 'vlc-guide.pdf', page('https://getvlc.net/', 'VLC')],
  ['a page script', 'https://docker-tips.dev/docker.js', 'docker.js', page('https://docker-tips.dev/', 'Docker')],
  ['your own network', 'http://192.168.1.4/vlc.exe', 'vlc.exe', page('http://192.168.1.4/', 'VLC')],
  ['an ordinary vendor', 'https://irisapp.io/setup.exe', 'setup.exe', page('https://irisapp.io/', 'Iris App')],
  ['a WinRAR reseller', 'https://www.winrar.de/winrar-x64-701d.exe', 'winrar-x64-701d.exe', page('https://www.winrar.de/', 'WinRAR')],
]) same(judge(url, file, seen, more), '', why);

/* Through the real download flow. */
async function flow(change) {
  const env = load();
  const box = env.sandbox;
  const item = { id: 7, url: 'https://getvlc.net/dl/vlc-setup.exe', finalUrl: 'https://getvlc.net/dl/vlc-setup.exe', filename: '', referrer: 'https://getvlc.net/',
    state: 'in_progress', startTime: new Date().toISOString(), mime: 'application/octet-stream', danger: 'safe', paused: false };
  box.tabs = [{ id: 3, active: true, url: 'https://getvlc.net/', page: { title: 'VLC media player', heading: 'VLC', site: '' } }];
  if (change) change(box, item);
  box.downloadItems.push(item);
  await env.call('handleDownloadCreated')(item);
  const early = box.calls.some((call2) => call2[0] === 'pause');
  await env.call('runDownloadGuardScan')(7, item, 'created');
  return { box, env, early, review: await env.call('getPendingDownload')('7') };
}

(async () => {
  const caught = await flow();
  same(caught.early, true, 'the download is paused before the scan');
  same([caught.review.appImpostor.app, caught.review.appImpostor.real, caught.review.appImpostor.host], ['VLC', 'videolan.org', 'getvlc.net'], 'the review knows the real site');
  same([caught.review.grade, caught.review.status, caught.review.trustAllowed, caught.review.blockRequired], ['D', 'Not from the real site', false, false], 'it is held, not deleted, and a fake site cannot be trusted from its own warning');
  same(caught.review.reasons[0], 'This says it’s VLC, but VLC comes from videolan.org, not getvlc.net', 'the reason comes first');
  same(caught.box.calls.some((c) => c[0] === 'removeFile' || c[0] === 'cancel'), false, 'nothing is thrown away before you choose');

  const alone = await flow((box) => { box.store.wardenone_config.downloadReputation = false; });
  same(!!alone.review && alone.review.appImpostor.app, 'VLC', 'it works with Download Shield off');
  for (const [why, change] of [
    ['its switch off', (box) => { box.store.wardenone_config.fakeDownloadSites = false; }],
    ['WardenOne off', (box) => { box.store.wardenone_config.enabled = false; }],
    ['an allowlisted site', (box) => { box.store.wardenone_config.allowlist = ['getvlc.net']; }],
    ['a site it is switched off for', (box) => { box.store.wardenone_config.siteOverrides = { 'getvlc.net': { fakeDownloadSites: false } }; }],
    ['a site trusted for downloads', (box) => { box.store.wardenone_download_trusted_sites = ['getvlc.net']; }],
  ]) {
    const left = await flow(change);
    same(!!(left.review && left.review.appImpostor), false, why);
  }
  const late = await flow((box, item) => { item.url = item.finalUrl = 'https://getvlc.net/get?id=1'; });
  same(late.review, null, 'nothing is known before the server names the file');
  Object.assign(late.box.downloadItems[0], { filename: 'C:\\Users\\me\\Downloads\\vlc-setup.exe' });
  await late.env.call('runDownloadGuardScan')(7, late.box.downloadItems[0], 'changed');
  same((await late.env.call('getPendingDownload')('7')).appImpostor.app, 'VLC', 'a name that arrives late is checked too');
  same(late.box.probes, 1, 'and the page is read once');
  const plain = await flow((box, item) => {
    item.url = item.finalUrl = 'https://irisapp.io/notes.pdf'; item.referrer = 'https://irisapp.io/';
  });
  same([plain.early, plain.review, plain.box.probes || 0], [false, null, 0], 'an ordinary file is not paused and its page is never read');

  const review = fs.readFileSync(layoutPath(path.resolve(__dirname, '..'), 'download-review.js'), 'utf8');
  assert(/chrome\.tabs\.create\(\{ url: 'https:\/\/' \+ currentReview\.appImpostor\.real \+ '\/' \}\);\s*decide\('cancel'\)/.test(review), 'the button opens the real site and cancels the fake');
  console.log('  ok  ' + (checks + 1) + ' checks: installers from sites posing as an app are held, and ordinary downloads are not');
})().catch((error) => { console.error(error); process.exit(1); });
