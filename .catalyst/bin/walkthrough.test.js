#!/usr/bin/env node
/**
 * Tests for walkthrough.js.
 * Run: node .catalyst/bin/walkthrough.test.js   (or: npm test)
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const w = require('./walkthrough.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
}

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const URL = 'https://github.com/o/r';

function ctx(over = {}) {
  return {
    repoUrl: URL,
    sha: SHA,
    files: [
      { file: 'src/a.ts', added: 10, deleted: 0, kind: 'source' },
      { file: 'src/b.ts', added: 5, deleted: 2, kind: 'source' },
      { file: 'tests/a.test.ts', added: 7, deleted: 0, kind: 'tests' },
    ],
    added: { 'src/a.ts': new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'src/b.ts': new Set([1, 2, 3, 4, 5]) },
    lineCount: f => (f === 'gone.ts' ? null : 100),
    changedSince: () => false,
    ...over,
  };
}

console.log('\nwalkthrough.js\n');

test('kinds: source, config, tests, docs, generated', () => {
  assert.strictEqual(w.kindOf('app/services/people.py'), 'source');
  assert.strictEqual(w.kindOf('supabase/migrations/2026_x.sql'), 'source');
  assert.strictEqual(w.kindOf('next.config.js'), 'config');
  assert.strictEqual(w.kindOf('tests/unit/test_people.py'), 'tests');
  assert.strictEqual(w.kindOf('src/people.spec.tsx'), 'tests');
  assert.strictEqual(w.kindOf('README.md'), 'docs');
  assert.strictEqual(w.kindOf('package-lock.json'), 'generated');
  assert.strictEqual(w.kindOf('lib/user.g.dart'), 'generated');
});

test('numstat: renames use the new path, binaries count as zero', () => {
  const files = w.parseNumstat('3\t1\tsrc/a b.ts\0' + '2\t0\t\0old.ts\0new.ts\0' + '-\t-\tlogo.png\0');
  assert.deepStrictEqual(files.map(f => [f.file, f.added, f.deleted]),
    [['src/a b.ts', 3, 1], ['new.ts', 2, 0], ['logo.png', 0, 0]]);
});

test('added lines: content that looks like a header is not one', () => {
  const diff = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1 +1,2 @@', '-old', '+++ b/fake', '+two', '@@ -9,0 +11 @@', '+z'].join('\n');
  const added = w.parseAddedLines(diff);
  assert.deepStrictEqual(Object.keys(added), ['x']);
  assert.deepStrictEqual([...added.x], [1, 2, 11]);
});

test('remotes: ssh and https GitHub resolve, GitLab does not', () => {
  assert.strictEqual(w.githubUrl('git@github.com:o/r.git\n'), URL);
  assert.strictEqual(w.githubUrl('https://github.com/o/r.git'), URL);
  assert.strictEqual(w.githubUrl('https://token@github.com/o/r'), URL);
  assert.strictEqual(w.githubUrl('git@gitlab.com:o/r.git'), null);
});

test('a reference becomes a permalink in its own paragraph', () => {
  const { body, errors } = w.render('Text\n[[src/a.ts:2-4]]\nMore', ctx());
  assert.deepStrictEqual(errors, []);
  assert.ok(body.includes(`Text\n\n${URL}/blob/${SHA}/src/a.ts#L2-L4\n\nMore`));
});

test('route segments and markdown files get a working URL', () => {
  assert.strictEqual(w.permalink(URL, SHA, 'app/(x)/[id]/p.tsx', 1, 2), `${URL}/blob/${SHA}/app/%28x%29/%5Bid%5D/p.tsx#L1-L2`);
  assert.ok(w.permalink(URL, SHA, 'a.md', 1, 2).endsWith('a.md?plain=1#L1-L2'));
  assert.ok(w.render('[[app/[id]/p.tsx:1-2]]', ctx()).body.includes('app/%5Bid%5D/p.tsx#L1-L2'));
});

test('bad references are all reported', () => {
  const { errors } = w.render('[[gone.ts:1-2]]\n[[src/a.ts:90-101]]\n[[src/a.ts:1-41]]\nsee [[src/a.ts:1-2]] here', ctx());
  assert.strictEqual(errors.length, 4);
});

test('unmentioned files are listed; a path or a folder glob mentions', () => {
  const r = w.render('[[src/a.ts:1-2]]\nCovered by `tests/**`.', ctx());
  assert.deepStrictEqual(r.missing.map(f => f.file), ['src/b.ts']);
  assert.ok(r.body.includes('1 of 3 changed files are not mentioned'));
  assert.ok(r.body.includes('- `src/b.ts` +5 −2'));
  assert.deepStrictEqual(w.render('`src/**` and `tests/a.test.ts`', ctx()).missing, []);
});

test('a folder glob does not cover a large source file', () => {
  const files = [{ file: 'src/big.ts', added: 300, deleted: 0, kind: 'source' }, { file: 'tests/big.test.ts', added: 900, deleted: 0, kind: 'tests' }];
  assert.deepStrictEqual(w.render('`src/**` and `tests/**`', ctx({ files })).missing.map(f => f.file), ['src/big.ts']);
  assert.deepStrictEqual(w.render('`src/big.ts` and `tests/**`', ctx({ files })).missing, []);
});

test('only added source lines count as shown', () => {
  assert.ok(w.render('[[src/a.ts:9-20]]', ctx()).body.includes('shows 2 of 15 added source lines'));
});

test('rendering a rendered body changes nothing', () => {
  const once = w.render('Text\n[[src/a.ts:1-2]]', ctx()).body;
  assert.strictEqual(w.render(once, ctx()).body, once);
});

test('an old permalink fails only when its file changed since', () => {
  const body = `${URL}/blob/${OLD}/src/a.ts#L1-L2`;
  assert.deepStrictEqual(w.render(body, ctx()).errors, []);
  assert.strictEqual(w.render(body, ctx({ changedSince: () => true })).errors.length, 1);
});

test('a non-GitHub remote names the lines instead of linking', () => {
  assert.ok(w.render('[[src/a.ts:1-2]]', ctx({ repoUrl: null })).body.includes('`src/a.ts` lines 1-2'));
});

test('CLI: maps and renders a real repo, and refuses an unpushed head', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalyst-walk-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, stdio: 'pipe' });
  const run = (...a) => spawnSync('node', [path.join(__dirname, 'walkthrough.js'), ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  git('checkout', '-q', '-b', 'feat');
  fs.writeFileSync(path.join(dir, 'a.ts'), 'one\ntwo\nthree\n');
  fs.writeFileSync(path.join(dir, 'b.ts'), 'x\n');
  git('add', 'a.ts', 'b.ts');
  git('commit', '-q', '-m', 'feat');
  git('remote', 'add', 'origin', 'git@github.com:o/r.git');
  fs.writeFileSync(path.join(dir, 'draft.md'), 'Hi\n[[a.ts:1-3]]\n');

  assert.ok(run('map', '--base', 'main').stdout.startsWith('2 files, +4 −0'));
  const unpushed = run('render', 'draft.md', '--base', 'main');
  assert.strictEqual(unpushed.status, 1);
  assert.ok(unpushed.stderr.includes('push first'));

  git('update-ref', 'refs/remotes/origin/feat', 'HEAD');
  const ok = run('render', 'draft.md', '--base', 'main');
  assert.strictEqual(ok.status, 0, ok.stderr);
  assert.ok(/blob\/[0-9a-f]{40}\/a\.ts#L1-L3/.test(ok.stdout));
  assert.ok(ok.stdout.includes('shows 3 of 4 added source lines'));
  fs.rmSync(dir, { recursive: true, force: true });
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
