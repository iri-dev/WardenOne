/* WardenOne — Copyright (C) 2026 iri
   Licensed under the GNU General Public License v3 or later. See LICENSE.
   Official source: https://github.com/iri-dev/WardenOne
   Upstream filter-list attribution: CREDITS.md
   Redistributing a modified copy? GPLv3 section 5(a) requires you to mark it as changed,
   with the date, and to keep these notices intact. */
const { layoutPath } = require('./lib/layout.js');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = layoutPath(ROOT, 'src', 'content.js');
const OUT = layoutPath(ROOT, 'content.min.js');
// The frame module (SEC-05): a hand-written bootstrap plus two regions copied out of
// src/content.js, so the noise a child frame installs is byte for byte the engine's own.
const REALM_SRC = layoutPath(ROOT, 'src', 'fingerprint-realm.js');
const REALM_OUT = layoutPath(ROOT, 'fingerprint-realm.js');
const DEFERRED_SRC = layoutPath(ROOT, 'src', 'content-deferred.js');
const DEFERRED_OUT = layoutPath(ROOT, 'content-deferred.min.js');
/* Separate world assets share one source; the isolated bridge must get its own load. */
const DOMAIN_SRC = layoutPath(ROOT, 'domain-utils.js');
const DOMAIN_ISOLATED_OUT = layoutPath(ROOT, 'domain-utils-isolated.js');
// Each region is delimited in src/content.js by a block comment opening with NAME-BEGIN and one
// reading exactly NAME-END; the bootstrap names it in an @wardenone-include line.
const REALM_REGIONS = ['AUTH', 'WEBGL-SAVER', 'CLIENT-HINTS', 'FINGERPRINT-NOISE'];
const DEFERRED_REGIONS = ['DEFERRED-SOCIAL', 'DEFERRED-BITB', 'DEFERRED-EXTRAS', 'DEFERRED-CODES', 'DEFERRED-UI'];
const AUTH_OUTPUTS = ['bridge.js', 'anti-redirect.js', 'cookie-access.js', 'permission-chain.js', 'cryptominer-detect.js', 'spotify-adblock.js', 'yt-adblock.js', 'twitch-adblock.js'];

function read(file) {
  return fs.readFileSync(require('./lib/layout.js').fromHere(file), 'utf8');
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

// The runtime is src/content.js without its line breaks, indentation and block comments, so the
// explanations stay in the source and are not shipped to every page (about 65 KB, 2026-11-20).
function buildFromSource(source) {
  return stripBlockComments(String(source || '')).replace(/\r?\n[ \t]*/g, '');
}

/* Kept in the runtime: the license header, the region markers the realm build and its tests find, and directives. */
const KEPT_COMMENT_RE = /^\/\*\s*(?:WardenOne\b[^\n]*Copyright|[A-Z][A-Z0-9-]*-(?:BEGIN|END)\b|@wardenone-)/;

/* What touches a removed comment once the build has joined the lines: a space or tab that survives the join is a
   separator; a line break and the indentation after it are removed. */
function joinedNeighbor(chars, index, step) {
  for (let i = index; i >= 0 && i < chars.length; i += step) {
    const ch = chars[i];
    if (ch === '\r' || ch === '\n') continue;
    if (ch === ' ' || ch === '\t') {
      let j = i;
      while (j >= 0 && j < chars.length && (chars[j] === ' ' || chars[j] === '\t')) j += step;
      const edge = chars[step < 0 ? j : i - 1];
      if (step < 0 ? chars[j] === '\n' : edge === '\n' || edge === '\r') { i = j - step; continue; }
      return ' ';
    }
    return String(ch).slice(step < 0 ? -1 : 0, step < 0 ? undefined : 1);
  }
  return '';
}

// Same states as findLineComments. In the joined runtime a comment is whitespace (it holds no line
// break any more), so a removed one becomes one space unless a separator or punctuation already
// stands beside it: `return/* c */value` must not become `returnvalue`.
// tools/test-build-content-comments.js checks every removed comment really was a comment.
function stripBlockComments(source, removed) {
  const input = String(source || '');
  const out = [];
  let state = 'code';
  let quote = '';
  let escaped = false;
  let regexClass = false;
  let prevSig = '';
  /* The last word read in code, so `return /* note *\/ /re/` still sees the keyword before the regex. */
  let word = '', lastWord = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1] || '';
    if (state !== 'code') {
      out.push(ch);
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (state === 'string' && ch === quote) state = 'code';
      else if (state === 'template' && ch === '`') state = 'code';
      else if (state === 'regex') {
        if (ch === '[') regexClass = true;
        else if (ch === ']') regexClass = false;
        else if (ch === '/' && !regexClass) state = 'code';
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = input.indexOf('*/', i + 2);
      if (end < 0) throw new Error('src/content.js has an unterminated block comment at offset ' + i);
      const comment = input.slice(i, end + 2);
      if (KEPT_COMMENT_RE.test(comment)) out.push(comment);
      else {
        const before = joinedNeighbor(out, out.length - 1, -1);
        const after = joinedNeighbor(input, end + 2, 1);
        if (before && after && before !== ' ' && after !== ' ' && !/[;,{}()[\]]/.test(before + after)) {
          /* Only a line break and indentation can trail here, and the join would remove them and this space too. */
          while (out.length && /^[ \t\r\n]$/.test(out[out.length - 1])) out.pop();
          out.push(' ');
        }
        if (removed) removed.push([i, end + 2]);
      }
      i = end + 1;
      continue;
    }
    out.push(ch);
    const regexStart = ch === '/' && (isRegexStart(prevSig) || REGEX_KEYWORD_RE.test(lastWord) || regexKeywordBefore(input, i));
    if (/[\w$]/.test(ch)) { word += ch; lastWord = word; } else { word = ''; if (!/\s/.test(ch)) lastWord = ''; }
    if (ch === '"' || ch === "'") { state = 'string'; quote = ch; escaped = false; prevSig = ch; continue; }
    if (ch === '`') { state = 'template'; escaped = false; prevSig = ch; continue; }
    if (regexStart) {
      state = 'regex'; regexClass = false; escaped = false; prevSig = ch; continue;
    }
    if (!/\s/.test(ch)) prevSig = ch;
  }
  return out.join('');
}
const REGEX_KEYWORD_RE = /^(?:return|throw|case|delete|void|typeof|new|in|of|yield|await)$/;

function isRegexStart(prev) {
  if (!prev) return true;
  return /[({[=,:;!&|?+\-*~^<>]/.test(prev);
}

function regexKeywordBefore(input, index) {
  const before = String(input || '').slice(0, index);
  const match = before.match(/[A-Za-z_$][\w$]*$/);
  return !!(match && /^(return|throw|case|delete|void|typeof|new|in|of|yield|await)$/.test(match[0]));
}

// The build removes newlines, so reject // comments before they can swallow following code.
// Use tokenizer states to avoid treating URL strings and regex literals as comments.
function findLineComments(source) {
  const input = String(source || '');
  const hits = [];
  const templateNewlines = [];
  let state = 'code';
  let quote = '';
  let escaped = false;
  let regexClass = false;
  let prevSig = '';
  let line = 1;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1] || '';
    if (ch === '\n') line++;

    if (state === 'string') {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) state = 'code';
      continue;
    }
    if (state === 'template') {
      // Reject multiline template values too: newline stripping would silently change their contents.
      if (ch === '\n') templateNewlines.push(line - 1);
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '`') state = 'code';
      continue;
    }
    if (state === 'regex') {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '[') regexClass = true;
      else if (ch === ']') regexClass = false;
      else if (ch === '/' && !regexClass) state = 'code';
      continue;
    }
    if (state === 'block-comment') {
      if (ch === '*' && next === '/') { i++; state = 'code'; }
      continue;
    }

    if (ch === '"' || ch === "'") { state = 'string'; quote = ch; escaped = false; prevSig = ch; continue; }
    if (ch === '`') { state = 'template'; escaped = false; prevSig = ch; continue; }
    if (ch === '/' && next === '/') {
      hits.push(line);
      while (i + 1 < input.length && input[i + 1] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') { state = 'block-comment'; i++; continue; }
    if (ch === '/' && (isRegexStart(prevSig) || regexKeywordBefore(input, i))) {
      state = 'regex';
      regexClass = false;
      escaped = false;
      prevSig = ch;
      continue;
    }
    if (!/\s/.test(ch)) prevSig = ch;
  }

  return { comments: hits, templateNewlines };
}

function assertNoLineComments(source) {
  const { comments: hits, templateNewlines } = findLineComments(source);
  if (templateNewlines.length) {
    const where = templateNewlines.slice(0, 20).join(', ') + (templateNewlines.length > 20 ? ', ...' : '');
    console.error('[fail] src/content.js contains a template literal spanning ' + templateNewlines.length + ' newline(s), at line(s): ' + where);
    console.error('[info] the build strips newlines, so those would vanish from the string VALUE -- silently, since the source still parses and the rebuild check still passes. Use \\n escapes or string concatenation instead.');
    process.exit(1);
  }
  if (!hits.length) return;
  const shown = hits.slice(0, 20).join(', ') + (hits.length > 20 ? ', ...' : '');
  console.error('[fail] src/content.js contains ' + hits.length + ' // line comment(s), at line(s): ' + shown);
  console.error('[info] the build strips newlines, so a // comment deletes the rest of the runtime silently. Use /* */ instead.');
  process.exit(1);
}

function formatRuntime(source) {
  const input = String(source || '').replace(/\r?\n/g, '');
  const out = [];
  let indent = 0;
  let state = 'code';
  let quote = '';
  let escaped = false;
  let regexClass = false;
  let prevSig = '';

  function newline(nextIndent) {
    while (out.length && out[out.length - 1] === ' ') out.pop();
    if (out[out.length - 1] !== '\n') out.push('\n');
    out.push('  '.repeat(Math.max(0, nextIndent == null ? indent : nextIndent)));
  }

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1] || '';

    if (state === 'string') {
      out.push(ch);
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) state = 'code';
      continue;
    }

    if (state === 'template') {
      out.push(ch);
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '`') state = 'code';
      continue;
    }

    if (state === 'regex') {
      out.push(ch);
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '[') regexClass = true;
      else if (ch === ']') regexClass = false;
      else if (ch === '/' && !regexClass) state = 'code';
      continue;
    }

    if (state === 'line-comment') {
      out.push(ch);
      if (ch === '\n') state = 'code';
      continue;
    }

    if (state === 'block-comment') {
      out.push(ch);
      if (ch === '*' && next === '/') {
        out.push(next);
        i++;
        state = 'code';
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      state = 'string';
      quote = ch;
      escaped = false;
      out.push(ch);
      prevSig = ch;
      continue;
    }
    if (ch === '`') {
      state = 'template';
      escaped = false;
      out.push(ch);
      prevSig = ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      state = 'line-comment';
      out.push(ch, next);
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      state = 'block-comment';
      out.push(ch, next);
      i++;
      continue;
    }
    if (ch === '/' && (isRegexStart(prevSig) || regexKeywordBefore(input, i))) {
      state = 'regex';
      regexClass = false;
      escaped = false;
      out.push(ch);
      prevSig = ch;
      continue;
    }

    if (ch === '{') {
      out.push(ch);
      prevSig = ch;
      indent++;
      newline();
      continue;
    }
    if (ch === '}') {
      indent = Math.max(0, indent - 1);
      newline();
      out.push(ch);
      prevSig = ch;
      if (next && next !== ';' && next !== ',' && next !== ')' && next !== ']') newline();
      continue;
    }
    if (ch === ';') {
      out.push(ch);
      prevSig = ch;
      newline();
      continue;
    }
    if (ch === ',') {
      out.push(ch);
      prevSig = ch;
      newline();
      continue;
    }

    out.push(ch);
    if (!/\s/.test(ch)) prevSig = ch;
  }

  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trimStart() + '\n';
}

// Marked regions must have exactly one BEGIN and END, in order; missing or repeated regions would silently omit or
// duplicate frame patches.
function region(source, name) {
  const begin = '/* ' + name + '-BEGIN';
  const end = '/* ' + name + '-END */';
  const input = String(source || '');
  const a = input.indexOf(begin);
  const b = input.indexOf(end);
  if (a < 0 || input.indexOf(begin, a + 1) >= 0) throw new Error('src/content.js must contain exactly one ' + begin + ' marker');
  if (b < 0 || input.indexOf(end, b + 1) >= 0) throw new Error('src/content.js must contain exactly one ' + end + ' marker');
  if (b < a) throw new Error(name + '-END comes before ' + name + '-BEGIN in src/content.js');
  return input.slice(a, b + end.length);
}

// fingerprint-realm.js: the bootstrap with each include line replaced by the region it names,
// built the same way content.min.js is (newlines and indentation stripped), so the spliced text is
// a substring of content.min.js and a byte-for-byte comparison between the two is meaningful.
function buildRealm(contentSource, realmSource) {
  let out = String(realmSource || '');
  for (const name of REALM_REGIONS) {
    const placeholder = new RegExp('^[ \\t]*/\\* @wardenone-include ' + name + ' \\*/[ \\t]*$', 'm');
    const hits = out.match(new RegExp(placeholder.source, 'mg')) || [];
    if (hits.length !== 1) throw new Error('src/fingerprint-realm.js must include ' + name + ' exactly once (found ' + hits.length + ')');
    out = out.replace(placeholder, () => '  ' + buildFromSource(region(contentSource, name)));
  }
  const left = out.match(/@wardenone-include [A-Z-]+/);
  if (left) throw new Error('src/fingerprint-realm.js names a region the build does not know: ' + left[0]);
  return out;
}

function stripDeferredRegions(source) {
  let out = String(source || '');
  for (const name of DEFERRED_REGIONS) {
    const seg = region(out, name);
    out = out.replace(seg, '');
  }
  return out;
}

function buildMainFromSource(source) {
  return buildFromSource(stripDeferredRegions(source));
}

function buildDeferred(contentSource, deferredSource) {
  let out = String(deferredSource || '');
  for (const name of ['AUTH'].concat(DEFERRED_REGIONS)) {
    const placeholder = new RegExp('^[ \\t]*/\\* @wardenone-include ' + name + ' \\*/[ \\t]*$', 'm');
    const hits = out.match(new RegExp(placeholder.source, 'mg')) || [];
    if (hits.length !== 1) throw new Error('src/content-deferred.js must include ' + name + ' exactly once (found ' + hits.length + ')');
    out = out.replace(placeholder, () => region(contentSource, name));
  }
  const left = out.match(/@wardenone-include [A-Z-]+/);
  if (left) throw new Error('src/content-deferred.js names a region the build does not know: ' + left[0]);
  return buildFromSource(out);
}

function buildAuth(contentSource, targetSource) {
  const previous = region(targetSource, 'AUTH');
  return targetSource.replace(previous, () => region(contentSource, 'AUTH'));
}

function check() {
  const source = read(SRC);
  assertNoLineComments(source);
  const built = buildMainFromSource(source);
  const runtime = read(OUT);
  if (built !== runtime) {
    console.error('[fail] src/content.js does not rebuild to content.min.js');
    console.error('[info] built bytes=' + Buffer.byteLength(built) + ' runtime bytes=' + Buffer.byteLength(runtime));
    process.exit(1);
  }
  console.log('[ok] src/content.js rebuilds content.min.js exactly');
  const deferredSrc = read(DEFERRED_SRC);
  assertNoLineComments(deferredSrc);
  let deferred;
  try {
    deferred = buildDeferred(source, deferredSrc);
  } catch (e) {
    console.error('[fail] ' + e.message);
    process.exit(1);
  }
  const shippedDeferred = fs.existsSync(DEFERRED_OUT) ? read(DEFERRED_OUT) : '';
  if (deferred !== shippedDeferred) {
    console.error('[fail] src/content-deferred.js + src/content.js do not rebuild to content-deferred.min.js');
    console.error('[info] built bytes=' + Buffer.byteLength(deferred) + ' shipped bytes=' + Buffer.byteLength(shippedDeferred));
    process.exit(1);
  }
  console.log('[ok] content-deferred.min.js rebuilds exactly from its bootstrap and the deferred regions');
  let realm;
  try {
    realm = buildRealm(source, read(REALM_SRC));
  } catch (e) {
    console.error('[fail] ' + e.message);
    process.exit(1);
  }
  const shipped = fs.existsSync(REALM_OUT) ? read(REALM_OUT) : '';
  if (realm !== shipped) {
    console.error('[fail] src/fingerprint-realm.js + src/content.js do not rebuild to fingerprint-realm.js');
    console.error('[info] built bytes=' + Buffer.byteLength(realm) + ' shipped bytes=' + Buffer.byteLength(shipped));
    process.exit(1);
  }
  console.log('[ok] fingerprint-realm.js rebuilds exactly from its bootstrap and the engine regions');
  if (!fs.existsSync(DOMAIN_ISOLATED_OUT) || read(DOMAIN_ISOLATED_OUT) !== read(DOMAIN_SRC)) {
    console.error('[fail] domain-utils-isolated.js differs from canonical domain-utils.js');
    process.exit(1);
  }
  console.log('[ok] isolated domain helpers match the canonical source exactly');
  for (const file of AUTH_OUTPUTS) {
    const target = read(layoutPath(ROOT, file));
    if (buildAuth(source, target) !== target) {
      console.error('[fail] ' + file + ' authentication differs from src/content.js');
      process.exit(1);
    }
  }
  console.log('[ok] page authentication receivers share the canonical implementation');
}

module.exports = { buildFromSource, buildMainFromSource, stripDeferredRegions, stripBlockComments, KEPT_COMMENT_RE };
const arg = require.main === module ? process.argv[2] || '--build' : null;
if (arg === null) {
  /* Loaded by a test: build nothing. */
} else if (arg === '--format-from-runtime') {
  write(SRC, formatRuntime(read(OUT)));
  console.log('[ok] wrote src/content.js from content.min.js');
} else if (arg === '--check') {
  check();
} else if (arg === '--build') {
  const source = read(SRC);
  assertNoLineComments(source);
  write(OUT, buildMainFromSource(source));
  console.log('[ok] rebuilt content.min.js from src/content.js');
  const deferredSrc = read(DEFERRED_SRC);
  assertNoLineComments(deferredSrc);
  try {
    write(DEFERRED_OUT, buildDeferred(source, deferredSrc));
  } catch (e) {
    console.error('[fail] ' + e.message);
    process.exit(1);
  }
  console.log('[ok] rebuilt content-deferred.min.js from src/content-deferred.js and the deferred regions');
  try {
    write(REALM_OUT, buildRealm(source, read(REALM_SRC)));
  } catch (e) {
    console.error('[fail] ' + e.message);
    process.exit(1);
  }
  console.log('[ok] rebuilt fingerprint-realm.js from src/fingerprint-realm.js and the engine regions');
  write(DOMAIN_ISOLATED_OUT, read(DOMAIN_SRC));
  console.log('[ok] rebuilt domain-utils-isolated.js from domain-utils.js');
  for (const file of AUTH_OUTPUTS) {
    const target = layoutPath(ROOT, file);
    write(target, buildAuth(source, read(target)));
  }
  console.log('[ok] rebuilt shared authentication in page modules and bridge');
} else {
  console.error('usage: node tools/build-content.js [--build|--check|--format-from-runtime]');
  process.exit(2);
}
