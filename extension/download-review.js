/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
/* WardenOne Download Guard review window */

const params = new URLSearchParams(location.search);
const reviewId = params.get('id') || '';
let currentReview = null;
let busy = false;
let advancedTimer = null;

function byId(id) {
  return document.getElementById(id);
}

function setResult(text, color) {
  const el = byId('result');
  el.textContent = text || '';
  el.style.color = color || 'var(--soft)';
}

function setBusy(on) {
  busy = on;
  ['real-site', 'cancel', 'continue', 'trust-continue', 'advanced', 'continue-anyway'].forEach((id) => {
    const btn = byId(id);
    if (btn && !btn.dataset.counting) btn.disabled = on;
  });
}

function renderReasons(reasons) {
  const list = byId('reasons');
  list.textContent = '';
  const items = Array.isArray(reasons) && reasons.length ? reasons : ['No specific warning reason was provided.'];
  items.forEach((reason) => {
    const li = document.createElement('li');
    li.textContent = reason;
    list.appendChild(li);
  });
}

function formatAge(days) {
  if (typeof days !== 'number') return '';
  if (days >= 365) return Math.floor(days / 365) + 'y ' + (days % 365) + 'd';
  return days + ' day' + (days === 1 ? '' : 's');
}

const PROVIDER_RENDERERS = new Map([
  ['VirusTotal', (item) => {
    if (item.ok === false) return item.status === 429 ? 'VirusTotal: rate limited' : 'VirusTotal: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.stats) return 'VirusTotal: ' + (item.stats.malicious || 0) + ' malicious, ' + (item.stats.suspicious || 0) + ' suspicious';
    if (item.notFound) return 'VirusTotal: no URL report yet';
  }],
  ['VirusTotal file hash', (item) => {
    if (item.stats) return 'VirusTotal URL-content hash: ' + (item.stats.malicious || 0) + ' malicious, ' + (item.stats.suspicious || 0) + ' suspicious';
  }],
  ['Google Safe Browsing', (item) => {
    if (item.ok === false) return 'Google Safe Browsing: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.threats && item.threats.length) return 'Google Safe Browsing: ' + item.threats.join(', ');
    if (item.ok) return 'Google Safe Browsing: clear';
  }],
  ['PhishTank', (item) => {
    if (item.ok === false) return item.rateLimited ? 'PhishTank: rate limited' : 'PhishTank: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.hit) return 'PhishTank: verified phishing' + (item.phishId ? ' #' + item.phishId : '');
    if (item.ok) return item.inDatabase ? 'PhishTank: listed, not current/verified' : 'PhishTank: clear';
  }],
  ['OpenPhish', (item) => {
    if (item.ok === false) return 'OpenPhish: feed lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.hit) return 'OpenPhish: phishing feed match';
    if (item.ok) return item.stale ? 'OpenPhish: clear (stale feed)' : 'OpenPhish: clear';
  }],
  ['AbuseIPDB', (item) => {
    if (item.ok === false) return item.rateLimited ? 'AbuseIPDB: rate limited' : 'AbuseIPDB: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.hit || item.warning) return 'AbuseIPDB: ' + (item.score || 0) + '% abuse confidence' + (item.totalReports ? ', ' + item.totalReports + ' reports' : '');
    if (item.ok) return 'AbuseIPDB: clear';
  }],
  ['URLhaus', (item) => {
    if (item.ok === false) return item.rateLimited ? 'URLhaus: rate limited' : 'URLhaus: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.hit) {
      const scope = item.hostOnly ? 'malware host' : 'malware URL';
      const payloads = item.payloadCount ? ', ' + item.payloadCount + ' payload' + (item.payloadCount === 1 ? '' : 's') : '';
      return 'URLhaus: ' + scope + (item.threat ? ' - ' + item.threat : '') + (item.signatures && item.signatures.length ? ' / ' + item.signatures.join(', ') : '') + payloads;
    }
    if (item.ok) return 'URLhaus: clear';
  }],
  ['WhoisXML Domain Reputation', (item) => {
    if (item.ok === false) return item.rateLimited ? 'WhoisXML reputation: rate limited' : 'WhoisXML reputation: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.hit || item.warning) return 'WhoisXML reputation: ' + (item.reputationScore != null ? Math.round(Number(item.reputationScore)) + '/100' : 'warning');
    if (item.ok) return 'WhoisXML reputation: clear';
  }],
  ['WhoisXML Threat Intelligence', (item) => {
    if (item.ok === false) return item.rateLimited ? 'WhoisXML threat intel: rate limited' : 'WhoisXML threat intel: lookup failed' + (item.status ? ' (HTTP ' + item.status + ')' : '');
    if (item.hit || item.warning) return 'WhoisXML threat intel: ' + (item.total || 0) + ' IoC match' + ((item.total || 0) === 1 ? '' : 'es') + (item.threatTypes && item.threatTypes.length ? ' / ' + item.threatTypes.join(', ') : '');
    if (item.ok) return 'WhoisXML threat intel: clear';
  }],
  ['WhoisXML API', (item) => {
    if (item.warning) return 'WhoisXML domain age: ' + (item.ageDays != null ? item.ageDays + ' days' : 'warning');
    if (item.ok) return 'WhoisXML domain age: clear';
  }],
]);

function formatExternalReputation(items) {
  if (!Array.isArray(items) || !items.length) return '';
  return items.map((item) => {
    const provider = item && typeof item.provider === 'string' ? item.provider : '';
    const render = PROVIDER_RENDERERS.get(provider);
    return (render && render(item)) || provider || 'External reputation';
  }).join(' · ');
}

function formatBytes(n) {
  const size = Number(n || 0);
  if (!size) return '';
  if (size >= 1024 * 1024) return Math.round(size / 1024 / 1024) + ' MB';
  if (size >= 1024) return Math.round(size / 1024) + ' KB';
  return size + ' B';
}

function shortHash(hash) {
  const h = String(hash || '');
  if (h.length <= 24) return h;
  return h.slice(0, 12) + '...' + h.slice(-8);
}

function hashIsExactFile(review) {
  const fileHash = review && review.fileHash;
  const hashRep = review && review.hashReputation;
  return !!((fileHash && fileHash.exactFile === true) || (hashRep && hashRep.exactFile === true));
}

function hashSourceFromReview(review) {
  const fileHash = review && review.fileHash;
  const hashRep = review && review.hashReputation;
  return (fileHash && (fileHash.hashSource || fileHash.source))
    || (hashRep && hashRep.source)
    || null;
}

function hashSourceLabel(source, exactFile) {
  if (source && typeof source === 'object' && source.label) return String(source.label);
  const kind = String((source && (source.kind || source.method)) || source || '').toLowerCase();
  if (kind === 'native-file-hash') return 'Native file hash';
  if (kind === 'server-header') return 'Server-provided hash';
  if (kind === 'not-available') return 'Hash not available';
  if (kind === 'url-refetch') return 'URL re-fetch';
  return exactFile ? 'File hash' : 'URL re-fetch';
}

function formatHashReputation(review) {
  const fileHash = review && review.fileHash;
  const hashRep = review && review.hashReputation;
  const parts = [];
  const exactFile = hashIsExactFile(review);
  const source = hashSourceFromReview(review);
  if (fileHash && fileHash.sha256) {
    parts.push(hashSourceLabel(source, exactFile) + ' SHA-256 ' + shortHash(fileHash.sha256));
    if (fileHash.bytes) parts.push(formatBytes(fileHash.bytes));
    if (source && typeof source === 'object' && source.caveat) parts.push(source.caveat);
    else if (!exactFile) parts.push('not guaranteed to match the saved file');
  }
  if (hashRep) {
    if (hashRep.local && hashRep.diagnostic && hashRep.hit) {
      parts.push('Local SHA-256 list: EICAR diagnostic match');
    } else if (hashRep.local && hashRep.checked && hashRep.ok && hashRep.hit) {
      parts.push(hashRep.matchedList === 'feed'
        ? 'Malware hash feed: URL-content hash matches a known sample'
        : 'Local malware URL-content database: known-malicious match');
    } else if (hashRep.local && hashRep.checked && hashRep.ok) {
      parts.push('Local malware URL-content database: no match');
    } else if (hashRep.skipped) {
      parts.push(hashRep.reason || 'Hash check skipped');
    } else if (hashRep.checked && hashRep.ok && hashRep.hit && hashRep.stats) {
      parts.push('VirusTotal URL-content hash: ' + (hashRep.stats.malicious || 0) + ' malicious, ' + (hashRep.stats.suspicious || 0) + ' suspicious');
    } else if (hashRep.checked && hashRep.ok && hashRep.notFound) {
      parts.push('VirusTotal has no file report for this URL-content hash');
    } else if (hashRep.checked && hashRep.ok && hashRep.stats) {
      parts.push('VirusTotal URL-content hash: 0 malicious, 0 suspicious');
    } else if (hashRep.checked === false) {
      parts.push(hashRep.reason || 'Hash check could not run');
    } else if (hashRep.ok === false) {
      parts.push(hashRep.status ? ('VirusTotal hash lookup failed (HTTP ' + hashRep.status + ')') : 'VirusTotal hash lookup failed');
    }
  }
  return parts.filter(Boolean).join(' - ');
}

function formatChromeDanger(value) {
  const danger = String(value || '').toLowerCase();
  const labels = {
    file: 'Chrome: suspicious filename',
    url: 'Chrome: known malicious URL',
    content: 'Chrome: known malicious file',
    uncommon: 'Chrome: uncommon download',
    host: 'Chrome: malicious download host',
    unwanted: 'Chrome: potentially unwanted or unsafe',
    passwordprotected: 'Chrome: password-protected file',
    blockedtoolarge: 'Chrome: too large for full scanning',
    sensitivecontentwarning: 'Chrome: sensitive-content warning',
    sensitivecontentblock: 'Chrome: sensitive-content block',
    deepscannedfailed: 'Chrome: deep scan failed',
    deepscannedopeneddangerous: 'Chrome: dangerous after deep scan',
    blockedscanfailed: 'Chrome: scan failed',
    accountcompromise: 'Chrome: account-compromise risk',
    asyncscanning: 'Chrome: safety scan pending',
    asynclocalpasswordscanning: 'Chrome: local password scan pending',
    promptforscanning: 'Chrome: scan prompt pending',
    promptforlocalpasswordscanning: 'Chrome: local password scan prompt pending',
  };
  return labels[danger] || '';
}

function startCriticalCountdown() {
  const advanced = byId('advanced');
  const panel = byId('advanced-panel');
  const continueAnyway = byId('continue-anyway');
  let remaining = 5;
  advanced.hidden = false;
  advanced.disabled = true;
  advanced.dataset.counting = '1';
  advanced.textContent = 'Advanced available in ' + remaining;
  continueAnyway.hidden = false;
  continueAnyway.disabled = true;

  advancedTimer = setInterval(() => {
    remaining -= 1;
    if (remaining > 0) {
      advanced.textContent = 'Advanced available in ' + remaining;
      return;
    }
    clearInterval(advancedTimer);
    advancedTimer = null;
    delete advanced.dataset.counting;
    advanced.disabled = busy;
    advanced.textContent = 'Advanced';
  }, 1000);

  advanced.onclick = () => {
    if (advanced.disabled) return;
    panel.classList.toggle('show');
    if (panel.classList.contains('show')) continueAnyway.disabled = busy;
  };
}

function render(review) {
  currentReview = review;
  setResult('');
  const grade = String(review.grade || '?').toUpperCase();
  /* A file that finished before WardenOne acted was identified, not stopped; say which. */
  const finished = !!review.finishedBeforeStop;
  const heldAside = !!review.heldAside;
  const deleted = !!review.removed && review.removed.removedFile === true;
  const canceled = !!review.removed && review.removed.canceled === true;
  const interventionFailed = !deleted && (!!review.removed || !!review.interventionFailed);
  document.body.className = 'grade-' + grade.toLowerCase() + (grade === 'C' ? ' compact' : '');
  const beforeSaved = heldAside && !!(review.removed && review.removed.beforeSaved);
  const madeInPage = beforeSaved && !!review.removed.madeInPage;
  byId('title').textContent = beforeSaved ? 'Stopped before it was saved' : heldAside ? 'Moved out of the way for review' : review.autoBlocked && deleted
    ? (!finished ? 'Download blocked before it finished' : 'Dangerous file deleted')
    : (interventionFailed ? (canceled ? 'Download stopped; file cleanup unconfirmed' : 'Download removal could not be confirmed')
      : review.trustSaveFailed ? 'Download continued; trust was not saved'
      : finished ? 'Downloaded before it could be paused'
      : (grade === 'C' ? 'Review recommended' : 'Download paused for review'));
  byId('grade').textContent = grade;
  byId('status').textContent = grade + ' - ' + (review.status || 'Review');
  byId('score').textContent = typeof review.score === 'number'
    ? 'Local risk score ' + review.score + ' of 10 - review starts at 2, danger at 6'
    : '';
  byId('file').textContent = review.file || '(unknown file)';
  byId('source').textContent = review.source || '(unknown source)';
  byId('mime').textContent = review.mime || 'Unknown';
  byId('mime-row').style.display = review.mime ? 'grid' : 'none';
  const scannerRow = byId('scanner-row');
  const scannerValue = byId('scanner');
  const scannerText = formatChromeDanger(review.chromeDanger);
  if (scannerText) {
    scannerRow.style.display = 'grid';
    scannerValue.textContent = scannerText;
  } else {
    scannerRow.style.display = 'none';
  }
  const ageRow = byId('domain-age-row');
  const ageValue = byId('domain-age');
  if (review.domainAge && typeof review.domainAge.ageDays === 'number') {
    ageRow.style.display = 'grid';
    ageValue.textContent = formatAge(review.domainAge.ageDays) + ' old'
      + (review.domainAge.domain ? ' · ' + review.domainAge.domain : '')
      + (review.domainAge.risk ? ' · ' + review.domainAge.risk + ' age risk' : '');
  } else {
    ageRow.style.display = 'none';
  }
  if (review.domainAge && typeof review.domainAge.ageDays === 'number') {
    const ageClues = [
      review.domainAge.provider || '',
      review.domainAge.registrar ? 'Registrar: ' + review.domainAge.registrar : '',
      review.domainAge.registrantOrg && !review.domainAge.privacy ? 'Org: ' + review.domainAge.registrantOrg : '',
      review.domainAge.registrantCountry ? 'Country: ' + review.domainAge.registrantCountry : '',
      review.domainAge.privacy ? 'Ownership privacy/redaction detected' : '',
    ].filter(Boolean);
    if (ageClues.length) ageValue.textContent += ' - ' + ageClues.join(' - ');
  }
  const externalRow = byId('external-row');
  const externalValue = byId('external');
  const externalText = formatExternalReputation(review.externalReputation);
  if (externalText) {
    externalRow.style.display = 'grid';
    externalValue.textContent = externalText;
  } else {
    externalRow.style.display = 'none';
  }
  const hashRow = byId('file-hash-row');
  const hashValue = byId('file-hash');
  const hashText = formatHashReputation(review);
  if (hashText) {
    hashRow.style.display = 'grid';
    const hashLabel = hashRow.querySelector('.label');
    if (hashLabel) hashLabel.textContent = hashSourceLabel(hashSourceFromReview(review), hashIsExactFile(review));
    hashValue.textContent = hashText;
  } else {
    hashRow.style.display = 'none';
  }
  renderReasons(review.reasons);
  byId('recommendation').textContent = review.recommendation || 'Review this download before continuing.';
  const impostor = review.appImpostor;
  byId('real-site').hidden = !impostor;
  const fake = review.fakeDocument;
  byId('keys-nudge').style.display = impostor || fake ? 'none' : '';
  byId('continue').className = impostor || fake ? 'quiet' : 'primary';
  if (fake) {
    byId('score').textContent = fake.trick ? 'Based on what’s inside the file' : 'Based on its name, because the file couldn’t be read';
    const what = fake.named || (fake.kind === 'page' ? 'attachment' : 'picture');
    byId('mime-row').style.display = 'none';
    if (review.hashReputation && review.hashReputation.skipped) hashRow.style.display = 'none';
    byId('recommendation').textContent = (fake.kind === 'page' ? 'Don’t open it, and never type a password into a page that came as a file.' : 'Don’t open it. An ordinary picture has no code in it.')
      + ' If you were expecting it, check with the sender first.' + (fake.kind === 'page' ? ' Some banks do send locked messages this way.' : '');
    if (!heldAside && !interventionFailed && !review.trustSaveFailed) byId('title').textContent = 'This ' + what + (fake.kind === 'page' ? ' is really a web page' : ' isn’t what it says');
  }
  if (impostor) {
    byId('score').textContent = 'Based on the site it came from';
    /* Keeps the way out on screen. */
    byId('mime-row').style.display = 'none';
    if (review.hashReputation && review.hashReputation.skipped) hashRow.style.display = 'none';
    byId('real-site').textContent = 'Go to ' + impostor.real;
    byId('recommendation').textContent = 'Get ' + impostor.app + ' from ' + impostor.real + ' instead. Sites that pose as a well known app often hand out a copy with something nasty inside.';
    if (!finished && !heldAside && !interventionFailed && !review.trustSaveFailed) byId('title').textContent = 'This isn’t the real ' + impostor.app + ' site';
  }

  const pauseNote = byId('pause-note');
  if (heldAside) {
    pauseNote.textContent = madeInPage
      ? 'I stopped this file before it reached your Downloads folder. The page made it itself rather than linking to it, so there is no address to fetch it from again.'
      : beforeSaved
      ? 'I stopped this file before it reached your Downloads folder. Download Again fetches it once more from the same address if you want it.'
      : 'This file finished before WardenOne could pause it, so I removed it until you decide. Download Again fetches it once more from the same address.';
  } else if (interventionFailed) {
    pauseNote.textContent = canceled
      ? 'WardenOne stopped this download, but could not confirm its file data was deleted. Retry deletion, or check Chrome Downloads and delete any remaining file data without opening it.'
      : (finished ? 'This file is already downloaded. '
      : (review.paused ? 'This download is still paused. ' : 'This download may still be running. '))
      + 'WardenOne could not confirm it was stopped or deleted. Retry removal, or check Chrome Downloads and delete the file without opening it.';
  } else if (review.trustSaveFailed) {
    pauseNote.textContent = 'Chrome resumed this download, but WardenOne could not save the trust decision. You can retry trusting the site or cancel the download.';
  } else if (review.autoBlocked && deleted && !finished) {
    pauseNote.textContent = 'WardenOne canceled this critical download before it finished and deleted its file data.';
  } else if (review.autoBlocked && deleted) {
    pauseNote.textContent = 'This file finished downloading before WardenOne could stop it. WardenOne deleted it afterwards. If you opened it in the meantime, run a full antivirus scan.';
  } else if (finished) {
    pauseNote.textContent = 'This file finished downloading before WardenOne could pause it, so it is already saved on your computer. Delete File removes it.';
  } else if (review.paused) {
    pauseNote.textContent = 'This download is paused until you choose Continue or Cancel.';
  } else {
    pauseNote.textContent = 'Chrome could not pause this download. Cancel may still stop it if it has not finished.';
  }

  /* The app is real, so this is a question. A C or D keeps its grade and reasons on show, and a worse one keeps the ordinary warning. */
  const remote = !impostor && !fake && /^[A-D]$/.test(grade) && review.remoteApp;
  byId('grade-band').style.display = remote && /[AB]/.test(grade) ? 'none' : '';
  byId('reasons-panel').style.display = remote && /[AB]/.test(grade) ? 'none' : '';
  byId('stop-asking-row').hidden = !remote;
  byId('advice-title').textContent = remote ? 'Before you open it' : 'Recommendation';
  if (remote) {
    byId('keys-nudge').style.display = 'none';
    byId('mime-row').style.display = 'none';
    if (review.hashReputation && review.hashReputation.skipped) hashRow.style.display = 'none';
    if (!interventionFailed) byId('title').textContent = 'Did someone tell you to get ' + remote.app + '?';
    byId('recommendation').textContent = remote.app + ' lets another person see your screen and control your computer. If someone called or messaged you, or a popup gave you a number to call, it’s very likely a scam, even if they say they’re Microsoft, your bank or the police. Go ahead if you picked it yourself or asked someone you know for help.';
    if (/[CD]/.test(grade)) renderReasons((review.reasons || []).filter((reason) => !reason.startsWith(remote.app + ' lets ')));
    if (review.paused && !finished && !heldAside && !interventionFailed) pauseNote.textContent = 'The download is paused until you choose.';
    else if (finished && !heldAside && !interventionFailed) pauseNote.textContent = 'It finished downloading before I could pause it, so it’s already on your computer. Yes deletes it.';
    byId('stop-asking-text').textContent = 'Don’t ask me about ' + remote.app + ' again';
  }

  const continueBtn = byId('continue');
  const cancelBtn = byId('cancel');
  const trustBtn = byId('trust-continue');
  const advancedBtn = byId('advanced');
  const continueAnyway = byId('continue-anyway');
  if (advancedTimer) {
    clearInterval(advancedTimer);
    advancedTimer = null;
  }
  continueBtn.hidden = false;
  advancedBtn.hidden = true;
  advancedBtn.disabled = false;
  advancedBtn.textContent = 'Advanced';
  advancedBtn.onclick = null;
  delete advancedBtn.dataset.counting;
  continueAnyway.hidden = true;
  continueAnyway.disabled = false;
  continueAnyway.textContent = heldAside ? 'Download Again Anyway' : finished ? 'Keep Anyway' : 'Continue Anyway';
  byId('advanced-panel').classList.remove('show');

  cancelBtn.textContent = heldAside ? 'Leave It Removed' : finished ? 'Delete File' : 'Cancel Download';
  if (interventionFailed && !heldAside) cancelBtn.textContent = finished || canceled ? 'Retry Delete File' : 'Retry Cancel Download';
  if (grade === 'C') {
    cancelBtn.className = 'quiet';
    continueBtn.textContent = heldAside ? 'Download Again' : finished ? 'Keep File' : 'Continue';
  } else {
    cancelBtn.className = 'danger';
    continueBtn.textContent = heldAside ? 'Download Again' : finished ? 'Keep File' : 'Continue Download';
  }

  if (remote && !interventionFailed) {
    cancelBtn.className = 'danger';
    cancelBtn.textContent = heldAside ? 'Yes, leave it removed' : finished ? 'Yes, delete it' : 'Yes, cancel it';
    continueBtn.className = 'quiet';
    continueBtn.textContent = heldAside ? 'No, download it again' : 'No, keep it';
  }

  const blockRequired = madeInPage || review.blockRequired === true || (review.blockRequired !== false && grade === 'F');
  if (blockRequired) {
    continueBtn.hidden = true;
    trustBtn.hidden = true;
    advancedBtn.hidden = true;
    continueAnyway.hidden = true;
    if ((review.autoBlocked && deleted) || madeInPage) {
      /* Confirmed removal leaves only the notice to dismiss. */
      cancelBtn.textContent = 'Close';
      cancelBtn.className = 'quiet';
    }
  } else if (grade === 'E' || grade === 'F') {
    continueBtn.hidden = true;
    trustBtn.hidden = true;
    startCriticalCountdown();
  } else {
    // C and D. D is where the recurring work file lands -- the weekly .xlsm, the intranet
    // installer -- and offering no way to remember the decision meant clicking through a warning
    // every time, which is the habit that gets people hurt. Only reachable now that trustHost is an
    // exact host on shared CDNs and raw IPs rather than the whole platform.
    trustBtn.hidden = remote || !((grade === 'C' || grade === 'D') && review.trustAllowed && !review.trusted && review.trustHost);
    if (!trustBtn.hidden) trustBtn.textContent = 'Trust ' + review.trustHost + (heldAside ? ' & Download Again' : finished ? ' & Keep' : ' & Continue');
  }
}

function loadReview() {
  if (!reviewId) {
    setResult('No download review id was provided.', 'var(--red-text)');
    setTimeout(() => window.close(), 1200);
    return;
  }
  chrome.runtime.sendMessage({ kind: 'download-review-get', id: reviewId }, (res) => {
    const err = chrome.runtime.lastError && chrome.runtime.lastError.message;
    if (err || !res || !res.ok) {
      setResult(((res && res.error) || err || 'Could not load this download review.') + ' Closing...', 'var(--red-text)');
      byId('cancel').disabled = true;
      byId('continue').disabled = true;
      byId('trust-continue').disabled = true;
      setTimeout(() => window.close(), 1400);
      return;
    }
    render(res.review);
  });
}

function decide(decision) {
  if (busy || !currentReview) return;
  const finished = !!currentReview.finishedBeforeStop;
  const heldAside = !!currentReview.heldAside;
  const deleting = finished || !!(currentReview.removed && currentReview.removed.canceled);
  setBusy(true);
  setResult(decision === 'cancel'
    ? (heldAside ? 'Leaving it removed...' : deleting ? 'Deleting file...' : 'Canceling download...')
    : decision === 'trust-continue'
      ? 'Trusting this site...'
      : (heldAside ? 'Downloading again...' : finished ? 'Keeping file...' : 'Continuing download...'));
  chrome.runtime.sendMessage({ kind: 'download-review-decision', id: reviewId, decision }, (res) => {
    const err = chrome.runtime.lastError && chrome.runtime.lastError.message;
    if (err || !res || !res.ok) {
      if (res && res.review) render(res.review);
      setBusy(false);
      setResult((res && res.error) || err || 'Could not apply that decision.', 'var(--red-text)');
      return;
    }
    if (decision === 'cancel' && finished && !res.deleted) {
      /* Stays open: the background leaves this window up so the instruction can be read. */
      setResult('WardenOne could not confirm the file was deleted. Check your Downloads folder and delete it without opening it.', 'var(--red-text)');
      return;
    }
    const outcome = decision === 'cancel' ? (heldAside ? 'The file stays removed.' : res.deleted ? 'File deleted.' : 'Download canceled.')
      : (heldAside ? 'Downloading again.' : finished ? 'File kept.' : 'Download continued.');
    setResult((decision === 'trust-continue' ? 'Site trusted. ' : '') + outcome,
      decision === 'cancel' ? 'var(--red-text)' : 'var(--green-text)');
    setTimeout(() => window.close(), 900);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  byId('cancel').addEventListener('click', () => decide('cancel'));
  byId('real-site').addEventListener('click', () => {
    if (busy || !currentReview || !currentReview.appImpostor) return;
    chrome.tabs.create({ url: 'https://' + currentReview.appImpostor.real + '/' });
    decide('cancel');
  });
  byId('continue').addEventListener('click', () => decide(!byId('stop-asking-row').hidden && byId('stop-asking').checked ? 'continue-quiet' : 'continue'));
  byId('trust-continue').addEventListener('click', () => decide('trust-continue'));
  byId('continue-anyway').addEventListener('click', () => decide('continue'));
  loadReview();
});

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.kind === 'download-review-updated' && String(msg.id || '') === reviewId) {
      if (msg.review) render(msg.review);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });
} catch (_) {}
