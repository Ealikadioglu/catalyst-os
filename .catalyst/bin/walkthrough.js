#!/usr/bin/env node
/**
 * walkthrough.js — the mechanical half of a PR walkthrough.
 *
 *   node .catalyst/bin/walkthrough.js map    --base origin/development
 *   node .catalyst/bin/walkthrough.js render draft.md --base origin/development --out body.md
 *
 * `map` lists the changed files by kind, so the writer reads the few that matter.
 * `render` turns `[[path:10-40]]` lines into permalinks GitHub shows as code, and
 * appends every changed file the text never mentions. A model gets SHAs, line
 * numbers and "nothing is missing" wrong; git does not.
 *
 * Runs on the repo in the current directory. The writing rules are in the
 * `pr-walkthrough` skill. Exit 1 with every problem listed when the draft is wrong.
 */

'use strict';

const fs = require('fs');
const { execFileSync } = require('child_process');

const KINDS = ['source', 'config', 'tests', 'docs', 'generated'];
const MAX_SNIPPET = 40;
const MAX_LISTED = 150;
const GLOB_LIMIT = 50; // a source file with more changed lines must be named itself
const MAX_BODY = 65536; // GitHub rejects a longer PR body
const TAIL = '<!-- walkthrough:coverage -->';

function kindOf(file) {
  const name = file.split('/').pop();
  if (/(^|\/)(dist|build|vendor|__generated__|__snapshots__)\//.test(file)) return 'generated';
  if (/\.(snap|lock|map)$|\.min\.(js|css)$|\.(generated|gen|g|freezed)\.\w+$|^(package-lock\.json|pnpm-lock\.yaml|go\.sum)$/.test(name)) return 'generated';
  if (/(^|\/)(tests?|__tests__|e2e|fixtures|integration_test)\//.test(file)) return 'tests';
  if (/^test_.*\.py$|^conftest\.py$|[._-](test|spec)\.\w+$/.test(name)) return 'tests';
  if (/\.(md|mdx|rst|txt)$/.test(name)) return 'docs';
  if (/\.(json|ya?ml|toml|ini|cfg|conf)$|^\.|^Dockerfile|\.config\.\w+$/.test(name)) return 'config';
  return 'source';
}

/** `git diff --numstat -z`: a rename puts old and new path in their own fields. */
function parseNumstat(out) {
  const fields = out.split('\0');
  const files = [];
  for (let i = 0; i < fields.length; i++) {
    const m = fields[i].match(/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/);
    if (!m) continue;
    let file = m[3];
    if (file === '') {
      file = fields[i + 2];
      i += 2;
    }
    files.push({ file, added: Number(m[1]) || 0, deleted: Number(m[2]) || 0, kind: kindOf(file) });
  }
  return files;
}

/** `git diff -U0` → { path: Set(added line numbers in the new file) }. */
function parseAddedLines(out) {
  const added = {};
  const lines = out.split('\n');
  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const hunk = lines[i].match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (hunk) {
      const removed = hunk[1] === undefined ? 1 : Number(hunk[1]);
      const count = hunk[3] === undefined ? 1 : Number(hunk[3]);
      for (let n = 0; current && n < count; n++) current.add(Number(hunk[2]) + n);
      i += removed + count; // skip the content: it may look like a header
    } else if (lines[i].startsWith('+++ b/')) {
      current = added[lines[i].slice(6).replace(/\t$/, '')] = new Set();
    } else if (lines[i].startsWith('diff --git ')) {
      current = null;
    }
  }
  return added;
}

/** Web root of a GitHub remote, or null for any other host. */
function githubUrl(remote) {
  const m = remote.trim().match(/^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)([^:/]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/);
  return m && /github/i.test(m[1]) ? `https://${m[1]}/${m[2]}` : null;
}

function permalink(repoUrl, sha, file, from, to) {
  const encoded = file.split('/').map(s =>
    encodeURIComponent(s).replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))).join('/');
  const plain = /\.mdx?$/.test(file) ? '?plain=1' : '';
  return `${repoUrl}/blob/${sha}/${encoded}${plain}#L${from}-L${to}`;
}

function mentions(text, { file, kind, added, deleted }) {
  if (text.includes(`\`${file}\``)) return true;
  if (kind === 'source' && added + deleted > GLOB_LIMIT) return false;
  return [...text.matchAll(/`([^`\s]+)\/\*\*`/g)].some(m => file.startsWith(`${m[1]}/`));
}

/**
 * Pure: everything git knows comes in through `ctx`.
 * ctx = { repoUrl, sha, files, added, lineCount(file) → n|null, changedSince(sha, file) → bool }
 */
function render(draft, ctx) {
  const errors = [];
  const shown = {};
  const show = (file, from, to) => {
    const set = (shown[file] = shown[file] || new Set());
    for (let n = from; n <= to; n++) set.add(n);
  };

  let text = draft.split(TAIL)[0].trimEnd();

  // An updated body still carries permalinks from the previous push.
  if (ctx.repoUrl) {
    const root = ctx.repoUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const old = new RegExp(`${root}/blob/([0-9a-f]{40})/([^\\s?#]+)(?:\\?plain=1)?#L(\\d+)(?:-L(\\d+))?`, 'g');
    for (const [, sha, encoded, from, to] of text.matchAll(old)) {
      const file = decodeURIComponent(encoded);
      if (sha !== ctx.sha && ctx.changedSince(sha, file)) {
        errors.push(`${file}:${from}-${to || from} was pinned to ${sha.slice(0, 7)} and the file changed since: re-read it and replace the link with [[path:from-to]]`);
      }
      show(file, Number(from), Number(to || from));
    }
  }

  text = text.split('\n').map(line => {
    const m = line.match(/^\s*\[\[(\S.*?):(\d+)(?:-(\d+))?\]\]\s*$/);
    if (!m) {
      if (/\[\[\S[^`]*?:\d+(-\d+)?\]\]/.test(line)) errors.push(`a [[path:from-to]] must be alone on its line: ${line.trim()}`);
      return line;
    }
    const [file, from, to] = [m[1], Number(m[2]), Number(m[3] || m[2])];
    const total = ctx.lineCount(file);
    if (total === null) errors.push(`${file} is not in the head commit (for deleted code, quote a short \`\`\`diff block)`);
    else if (from < 1 || to < from || to > total) errors.push(`${file}:${from}-${to} is out of range (the file has ${total} lines)`);
    else if (to - from + 1 > MAX_SNIPPET) errors.push(`${file}:${from}-${to} is ${to - from + 1} lines; show at most ${MAX_SNIPPET}`);
    show(file, from, to);
    // GitHub embeds a permalink only when it is its own paragraph.
    return ctx.repoUrl ? `\n${permalink(ctx.repoUrl, ctx.sha, file, from, to)}\n` : `\`${file}\` lines ${from}-${to}`;
  }).join('\n').replace(/\n{3,}/g, '\n\n');

  const missing = ctx.files.filter(f => !shown[f.file] && !mentions(text, f));
  const source = ctx.files.filter(f => f.kind === 'source');
  const total = source.reduce((n, f) => n + f.added, 0);
  const seen = source.reduce((n, f) =>
    n + [...(shown[f.file] || [])].filter(l => ctx.added[f.file] && ctx.added[f.file].has(l)).length, 0);

  const num = n => n.toLocaleString('en-US');
  const tail = [TAIL, '---',
    `This walkthrough shows ${num(seen)} of ${num(total)} added source lines. ` +
    (missing.length ? `${num(missing.length)} of ${num(ctx.files.length)} changed files are not mentioned:` : `It mentions all ${num(ctx.files.length)} changed files.`)];
  if (missing.length) {
    tail.push('', '<details>', '<summary>Changed files no section mentions</summary>', '');
    let room = MAX_LISTED;
    for (const kind of KINDS) {
      const list = missing.filter(f => f.kind === kind).sort((a, b) => b.added + b.deleted - a.added - a.deleted);
      if (!list.length) continue;
      tail.push(`**${kind}** (${list.length})`, '');
      for (const f of list.slice(0, room)) tail.push(`- \`${f.file}\` +${f.added} −${f.deleted}`);
      if (list.length > room) tail.push(`- and ${list.length - room} more`);
      room = Math.max(0, room - list.length);
      tail.push('');
    }
    tail.push('</details>');
  }

  const body = `${text.trim()}\n\n${tail.join('\n')}\n`;
  if (body.length > MAX_BODY) errors.push(`the body is ${body.length} characters; GitHub takes ${MAX_BODY}`);
  return { body, errors, missing };
}

function formatMap(files) {
  const sum = (list, key) => list.reduce((n, f) => n + f[key], 0);
  const out = [`${files.length} files, +${sum(files, 'added')} −${sum(files, 'deleted')}`];
  for (const kind of KINDS) {
    const list = files.filter(f => f.kind === kind).sort((a, b) => b.added + b.deleted - a.added - a.deleted);
    if (!list.length) continue;
    out.push('', `${kind}: ${list.length} files, +${sum(list, 'added')} −${sum(list, 'deleted')}`);
    // Only source decides the reading order; the rest is named in groups.
    const cap = kind === 'source' ? 80 : 15;
    for (const f of list.slice(0, cap)) out.push(`  +${f.added} −${f.deleted}\t${f.file}`);
    if (list.length > cap) out.push(`  … ${list.length - cap} more`);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function git(...args) {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args],
    { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
}

function tryGit(...args) {
  try {
    return git(...args);
  } catch {
    return null;
  }
}

function fail(lines) {
  console.error([].concat(lines).map(l => `✗ ${l}`).join('\n'));
  process.exit(1);
}

function main(argv) {
  const opt = { head: 'HEAD' };
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (/^--(base|head|out)$/.test(argv[i])) opt[argv[i].slice(2)] = argv[++i];
    else args.push(argv[i]);
  }
  const [command, draftPath] = args;
  if (!opt.base || !(command === 'map' || (command === 'render' && draftPath))) {
    fail('usage: walkthrough.js map --base <ref> | render <draft.md> --base <ref> [--head <ref>] [--out <file>]');
  }

  const sha = (tryGit('rev-parse', '--verify', `${opt.head}^{commit}`) || '').trim();
  if (!sha) fail(`unknown head: ${opt.head}`);
  const diff = ['diff', '-M', '--no-ext-diff', '--no-color', '--src-prefix=a/', '--dst-prefix=b/'];
  const range = `${opt.base}...${sha}`;
  const numstat = tryGit(...diff, '--numstat', '-z', range);
  if (numstat === null) fail(`cannot diff ${range}: fetch the base first`);
  const files = parseNumstat(numstat);
  if (!files.length) fail(`no changes in ${range}`);

  if (command === 'map') return console.log(formatMap(files));

  if (!(tryGit('branch', '-r', '--contains', sha) || '').trim()) {
    fail(`${sha.slice(0, 7)} is not on the remote: push first, or every code link is a 404`);
  }
  const { body, errors, missing } = render(fs.readFileSync(draftPath, 'utf8'), {
    repoUrl: githubUrl(tryGit('remote', 'get-url', 'origin') || ''),
    sha,
    files,
    added: parseAddedLines(git(...diff, '-U0', range)),
    lineCount(file) {
      const content = tryGit('show', `${sha}:${file}`);
      return content === null ? null : content.replace(/\n$/, '').split('\n').length;
    },
    changedSince: (old, file) => tryGit('diff', '--quiet', old, sha, '--', `:(top,literal)${file}`) === null,
  });
  if (errors.length) fail(errors);
  if (opt.out) {
    fs.writeFileSync(opt.out, body);
    console.log(`Wrote ${opt.out}: ${body.length} characters, ${missing.length} of ${files.length} files unmentioned`);
  } else {
    process.stdout.write(body);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { kindOf, parseNumstat, parseAddedLines, githubUrl, permalink, render, formatMap };
