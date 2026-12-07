/* WardenOne — Copyright (C) 2026 iri; GPL-3.0-or-later. See LICENSE. */
/* Small scripts and disguised names that finish before Download Guard can pause them are moved out of the way
   until the review is answered; Download Again fetches them once more, and ordinary programs stay reviewed as saved.
   Run: node tools/test-download-guard-hold.js */
'use strict';

const assert = require('assert/strict');
const { world, download, loadReviewPage } = require('./test-download-early-pause.js');

const pending = (sandbox, id) => sandbox.store.wardenone_pending_downloads && sandbox.store.wardenone_pending_downloads[String(id)];
const called = (sandbox, method, id) => sandbox.calls.some((c) => c[0] === method && c[1] === id);

function holdWorld() {
  const w = world();
  const { sandbox } = w;
  sandbox.chrome.runtime.id = 'wardenone';
  sandbox.started = [];
  let nextId = 900;
  sandbox.chrome.downloads.download = (options, cb) => {
    const id = nextId++;
    sandbox.started.push(options);
    sandbox.downloadItems.push(download(id, options.url, { byExtensionId: 'wardenone' }));
    cb(id);
  };
  return w;
}

function finished(id, url, extra) {
  return download(id, url, Object.assign({ state: 'complete', endTime: new Date().toISOString(), danger: 'file' }, extra || {}));
}

async function main() {
  let checks = 0;
  const ok = (v, m) => { assert(v, m); checks++; };

  for (const [id, url] of [
    [11, 'https://cdn.example.net/files/update.hta'],
    [12, 'https://cdn.example.net/files/invoice.pdf.lnk'],
    [13, 'https://cdn.example.net/files/run.ps1'],
    [14, 'https://cdn.example.net/files/statement.pdf.exe'],
  ]) {
    const { guard, sandbox } = holdWorld();
    const item = finished(id, url);
    sandbox.downloadItems.push(item);
    await guard.runDownloadGuardScan(id, item, 'created');
    const review = pending(sandbox, id);
    ok(review && review.heldAside, url + ': a finished script or disguise is held aside');
    ok(called(sandbox, 'removeFile', id), url + ': its file is removed');
    ok(!called(sandbox, 'erase', id), url + ': Chrome keeps the entry so it can be fetched again');
  }

  {
    const { guard, sandbox } = holdWorld();
    const item = finished(21, 'https://smallvendor.example/tool.exe');
    sandbox.downloadItems.push(item);
    await guard.runDownloadGuardScan(21, item, 'created');
    ok(!called(sandbox, 'removeFile', 21), 'an ordinary finished program is not removed');
    ok(!(pending(sandbox, 21) || {}).heldAside, 'and is not marked held aside');

    const blob = finished(22, 'blob:https://cdn.example.net/0d1f', { filename: 'C:\\Downloads\\update.hta' });
    sandbox.downloadItems.push(blob);
    await guard.runDownloadGuardScan(22, blob, 'created');
    ok(!called(sandbox, 'removeFile', 22), 'a blob download cannot be fetched again, so it stays as saved');
  }

  {
    const { guard, sandbox } = holdWorld();
    const url = 'https://cdn.example.net/files/update.hta';
    const item = finished(31, url);
    sandbox.downloadItems.push(item);
    await guard.runDownloadGuardScan(31, item, 'created');

    const page = loadReviewPage();
    page.show(pending(sandbox, 31));
    ok(page.text('title') === 'Moved out of the way for review', 'the review says the file was moved');
    ok(page.text('continue') === 'Download Again', 'its main button downloads again');
    ok(/removed it until you decide/.test(page.text('pause-note')), 'the note explains what happened');
    ok(!/\u2014/.test(page.text('pause-note') + page.text('title')), 'no em dashes in the copy');

    const res = await guard.handleDownloadDecision(31, 'continue', {});
    ok(res.ok && sandbox.started.length === 1 && sandbox.started[0].url === url, 'Download Again starts the same address once');
    ok(/update\.hta$/.test(sandbox.started[0].filename), 'with the same file name');
    ok(sandbox.decisions.includes('downloaded again'), 'the decision is logged');

    const again = sandbox.downloadItems.find((d) => d.id === 900);
    await guard.handleDownloadCreated(again);
    again.state = 'complete';
    again.endTime = new Date().toISOString();
    await guard.runDownloadGuardScan(900, again, 'created');
    ok(!called(sandbox, 'removeFile', 900), 'the copy you asked for is not held a second time');

    const pageCopy = finished(32, url);
    sandbox.downloadItems.push(pageCopy);
    await guard.runDownloadGuardScan(32, pageCopy, 'created');
    ok(called(sandbox, 'removeFile', 32), 'the same address started by a page is still held');
  }

  {
    const { guard, sandbox } = holdWorld();
    const item = finished(41, 'https://cdn.example.net/files/run.ps1');
    sandbox.downloadItems.push(item);
    await guard.runDownloadGuardScan(41, item, 'created');
    const res = await guard.handleDownloadDecision(41, 'cancel', {});
    ok(res.ok, 'Leave It Removed answers the review');
    ok(called(sandbox, 'erase', 41), 'and clears the entry from Chrome');
    ok(sandbox.started.length === 0, 'nothing is fetched');
    ok(!pending(sandbox, 41), 'the review is closed');
  }

  /* Chrome's filename step: nothing is saved under its name until it is answered. */
  const vm = require('vm');
  const arriving = (id, url, extra) => download(id, url, Object.assign({ totalBytes: 45, bytesReceived: 45 }, extra || {}));
  for (const [id, url, extra, label] of [
    [51, 'https://cdn.example.net/files/invoice.pdf.exe', null, 'a double extension'],
    [52, 'https://cdn.example.net/files/statement.pdf', { filename: 'C:\\Downloads\\statement.pdf', mime: 'application/x-msdownload' }, 'a program sent as a PDF'],
    [53, 'https://cdn.example.net/files/auto_run.bat', null, 'a script'],
  ]) {
    const { guard, sandbox } = holdWorld();
    const item = arriving(id, url, extra);
    sandbox.downloadItems.push(item);
    await vm.runInContext('holdRiskyBeforeName', sandbox)(item);
    ok(called(sandbox, 'cancel', id) && item.state === 'interrupted', label + ' that has fully arrived is canceled before it is saved');
    await guard.runDownloadGuardScan(id, item, 'created');
    const review = pending(sandbox, id);
    ok(review && review.heldAside && review.removed.beforeSaved, label + ': its review offers Download Again');
    ok(!called(sandbox, 'removeFile', id), label + ': there was no file to remove');
    ok(sandbox.decisions.includes('stopped before it was saved'), label + ': logged as stopped before it was saved');
    const page = loadReviewPage();
    page.show(review);
    ok(page.text('title') === 'Stopped before it was saved' && /before it reached your Downloads folder/.test(page.text('pause-note')), label + ': the review says so');
    const res = await guard.handleDownloadDecision(id, 'continue', {});
    ok(res.ok && sandbox.started.length === 1 && sandbox.started[0].url === url, label + ': Download Again fetches the same address');
  }

  {
    const { guard, sandbox } = holdWorld();
    const big = arriving(61, 'https://cdn.example.net/files/invoice.pdf.exe', { totalBytes: 9000000, bytesReceived: 4096 });
    sandbox.downloadItems.push(big);
    await vm.runInContext('holdRiskyBeforeName', sandbox)(big);
    ok(called(sandbox, 'pause', 61) && !called(sandbox, 'cancel', 61), 'a large file still arriving is paused, which holds the rest back');

    const script = arriving(62, 'blob:https://cdn.example.net/1f2e', { filename: 'C:\\Downloads\\export.ps1' });
    sandbox.downloadItems.push(script);
    await vm.runInContext('holdRiskyBeforeName', sandbox)(script);
    ok(called(sandbox, 'pause', 62) && !called(sandbox, 'cancel', 62), 'a script a page builds itself cannot be fetched again, so it is only paused');

    for (const [id, name] of [[71, 'project-v2.zip'], [72, 'manual-2026.pdf'], [73, 'source-code.tar.gz'], [74, 'demo-clip.mp4'], [75, 'release-notes.txt'], [76, 'setup-installer-bundle.zip']]) {
      const item = arriving(id, 'https://benign-releases.example/dl/' + name);
      sandbox.downloadItems.push(item);
      await vm.runInContext('holdRiskyBeforeName', sandbox)(item);
      ok(!called(sandbox, 'pause', id) && !called(sandbox, 'cancel', id), name + ' is released untouched');
    }
  }

  /* HTML smuggling: the page builds the program itself and clicks a hidden link to it. */
  for (const [id, url, name] of [
    [63, 'blob:https://invoice-viewer.example/7a1c', 'Invoice_98421.pdf.exe'],
    [64, 'data:application/octet-stream;base64,TVo=', 'scan_2026.docx.scr'],
  ]) {
    const { guard, sandbox } = holdWorld();
    const item = arriving(id, url, { filename: 'C:\\Downloads\\' + name, totalBytes: 2, bytesReceived: 2 });
    sandbox.downloadItems.push(item);
    await vm.runInContext('holdRiskyBeforeName', sandbox)(item);
    ok(called(sandbox, 'cancel', id), name + ' built by the page is stopped before it is saved');
    await guard.runDownloadGuardScan(id, item, 'created');
    const review = pending(sandbox, id);
    ok(review && review.removed.beforeSaved && review.removed.madeInPage, name + ': the review knows the page made it');
    const page = loadReviewPage();
    page.show(review);
    ok(page.text('title') === 'Stopped before it was saved' && /no address to fetch it from again/.test(page.text('pause-note')), name + ': the review says why it cannot come back');
    ok(page.byId('continue').hidden && page.byId('continue-anyway').hidden && page.text('cancel') === 'Close', name + ': and offers no Download Again');
    ok(!/\u2014/.test(page.text('pause-note') + review.recommendation), name + ': no em dashes');
  }

  {
    const { guard, sandbox } = holdWorld();
    const record =(url, type) => vm.runInContext('observeForcedDownloadRequest', sandbox)({ tabId: 3, frameId: 7, url, type, initiator: 'https://host.example' });
    record('https://host.example/dl/tool.exe', 'sub_frame');
    const framed = arriving(81, 'https://host.example/dl/tool.exe');
    ok(vm.runInContext('frameDeliveredProgram', sandbox)(framed), 'a program loaded as a frame counts as frame delivered');
    sandbox.downloadItems.push(framed);
    await vm.runInContext('holdRiskyBeforeName', sandbox)(framed);
    ok(called(sandbox, 'cancel', 81), 'and is stopped before it is saved, with Forced Download Protection off');
    await guard.runDownloadGuardScan(81, framed, 'created');
    ok((pending(sandbox, 81).reasons || []).includes('A hidden frame on the page started this program without a click'), 'the review says why');

    record('https://host.example/dl/photo.jpg', 'sub_frame');
    ok(!vm.runInContext('frameDeliveredProgram', sandbox)(arriving(82, 'https://host.example/dl/photo.jpg')), 'a picture in a frame is not');
    record('https://host.example/dl/setup.exe', 'main_frame');
    ok(!vm.runInContext('frameDeliveredProgram', sandbox)(arriving(83, 'https://host.example/dl/setup.exe')), 'a program opened by the page itself is not');
  }

  console.log('[ok] download guard hold checks passed (' + checks + ' checks)');
}

main().catch((error) => { console.error(error); process.exit(1); });
