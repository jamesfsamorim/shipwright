/**
 * End-to-end: the real CLI, a real git repo with a remote, real worktrees and the real verify step.
 * Only the model and `gh` are replaced (test/fixtures/fake-agent.mjs and fake-gh.mjs).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunState } from '../src/types.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli.ts');
const FAKE_AGENT = join(ROOT, 'test', 'fixtures', 'fake-agent.mjs');
const FAKE_GH = join(ROOT, 'test', 'fixtures', 'fake-gh.mjs');

interface Box { repo: string; remote: string; ghLog: string }

function sandbox(config: Record<string, unknown> = {}): Box {
  const base = mkdtempSync(join(tmpdir(), 'sw-e2e-'));
  const repo = join(base, 'repo');
  const remote = join(base, 'remote.git');
  const sh = (cmd: string, cwd: string) => execSync(cmd, { cwd, stdio: 'pipe' });
  sh('git init -q --bare remote.git', base);
  mkdirSync(repo);
  sh('git init -q -b main && git config user.email e2e@test && git config user.name e2e && git config commit.gpgsign false', repo);
  writeFileSync(join(repo, 'README.md'), '# app\n');
  sh(`git add -A && git commit -q -m init && git remote add origin ${JSON.stringify(remote)} && git push -q origin main`, repo);
  writeFileSync(
    join(repo, 'shipwright.config.json'),
    JSON.stringify({ baseBranch: 'main', verify: ['test -f feature.txt'], worktreeDir: '../worktrees', ...config }),
  );
  return { repo, remote, ghLog: join(base, 'gh.log') };
}

function env(box: Box, extra: Record<string, string>) {
  return { ...process.env, SHIPWRIGHT_AGENT: `node ${FAKE_AGENT}`, SHIPWRIGHT_GH: `node ${FAKE_GH}`, FAKE_GH_LOG: box.ghLog, ...extra };
}

function sw(box: Box, args: string[], extra: Record<string, string> = {}): string {
  const r = spawnSync(TSX, [CLI, ...args], { cwd: box.repo, encoding: 'utf8', env: env(box, extra) });
  assert.equal(r.status, 0, `shipwright ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

function swAsync(box: Box, args: string[]): Promise<string> {
  return new Promise((done) => {
    const child = spawn(TSX, [CLI, ...args], { cwd: box.repo, env: env(box, {}) });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('close', () => done(out));
  });
}

const runId = (out: string) => /run (\S+): /.exec(out)?.[1] ?? assert.fail(`no run id in:\n${out}`);
const runPath = (box: Box, id: string, file = '') => join(box.repo, '.shipwright', 'runs', id, file);
const state = (box: Box, id: string) => JSON.parse(readFileSync(runPath(box, id, 'state.json'), 'utf8')) as RunState;
const runs = (box: Box) => (existsSync(join(box.repo, '.shipwright', 'runs')) ? readdirSync(join(box.repo, '.shipwright', 'runs')) : []);
const events = (s: RunState) => s.history.map((h) => h.event).join('\n');

test('a task goes from intake to an opened draft PR, with a human gate after plan and after the PR draft', () => {
  const box = sandbox();
  const id = runId(sw(box, ['run', 'Add a feature file']));

  let s = state(box, id);
  assert.equal(s.status, 'awaiting-approval');
  assert.equal(s.stage, 'implement', 'paused after plan, before any code');
  assert.ok(existsSync(runPath(box, id, 'plan.md')));
  assert.ok(!existsSync(join(s.worktree, 'feature.txt')), 'no code is written before the plan is approved');

  sw(box, ['approve', id]);
  s = state(box, id);
  assert.equal(s.status, 'awaiting-approval');
  assert.equal(s.stage, 'pr', 'paused again on the PR draft');
  assert.match(readFileSync(runPath(box, id, 'verify.log'), 'utf8'), /test -f feature\.txt[\s\S]*\(exit 0\)/, 'verify ran the real command');
  assert.equal(execSync('git ls-remote --heads origin', { cwd: box.repo }).toString().includes(s.branch), false, 'nothing pushed before approval');

  sw(box, ['approve', id]);
  s = state(box, id);
  assert.equal(s.status, 'done');
  assert.match(events(s), /opened draft PR https:\/\/github\.test\/acme\/app\/pull\/1/);
  const gh = readFileSync(box.ghLog, 'utf8');
  assert.match(gh, /pr create --draft --base main/);
  assert.match(gh, /--title Add feature file --body-file/, 'title comes from the first line of pr.md');
  assert.ok(execSync(`git ls-remote --heads ${box.remote} ${s.branch}`).toString().trim(), 'Shipwright pushed the run branch');
  assert.ok(!existsSync(join(box.repo, 'feature.txt')), 'the main checkout was never touched');
});

test('lessons from a finished run are saved by code and reach the next run\'s planner', () => {
  const box = sandbox();
  const first = runId(sw(box, ['run', 'Add a feature file']));
  sw(box, ['approve', first]);
  sw(box, ['approve', first]);
  assert.equal(state(box, first).learned, true);
  assert.ok(existsSync(join(box.repo, '.shipwright', 'memory', `${first}.md`)));

  const second = runId(sw(box, ['run', 'Add another feature']));
  const planPrompt = readFileSync(runPath(box, second, 'prompt-plan.txt'), 'utf8');
  assert.match(planPrompt, /# Lessons from earlier runs/);
  assert.match(planPrompt, /verify runs `test -f feature\.txt`/);
});

test('watch claims each inbox task once: duplicates by content and repeated polls never start a second run', () => {
  const box = sandbox({ maxParallel: 1, memory: false });
  const inbox = join(box.repo, '.shipwright', 'inbox');
  mkdirSync(inbox, { recursive: true });
  writeFileSync(join(inbox, 'a.md'), 'Add a logout button\n');
  writeFileSync(join(inbox, 'b.md'), 'Add a logout button\n');
  writeFileSync(join(inbox, 'c.md'), 'Add dark mode\n');

  sw(box, ['watch', '--once']);
  assert.equal(runs(box).length, 1, 'maxParallel caps how many tasks one poll starts');
  sw(box, ['watch', '--once']);
  assert.equal(runs(box).length, 2);
  assert.match(sw(box, ['watch', '--once']), /no new tasks/);
  assert.equal(runs(box).length, 2, 'b.md has the same content as a.md, so it never runs');

  const sources = runs(box).map((id) => state(box, id).source).sort();
  assert.deepEqual(sources, ['a.md', 'c.md']);
});

test('two watchers racing for the same task start exactly one run', async () => {
  const box = sandbox({ memory: false });
  const inbox = join(box.repo, '.shipwright', 'inbox');
  mkdirSync(inbox, { recursive: true });
  writeFileSync(join(inbox, 'task.md'), 'Add a feature file\n');

  await Promise.all([swAsync(box, ['watch', '--once']), swAsync(box, ['watch', '--once'])]);
  assert.equal(runs(box).length, 1);
});

test('an agent that claims success without writing its artifacts is blocked, and resume picks up after the fix', () => {
  const box = sandbox();
  const id = runId(sw(box, ['run', 'Add a feature file'], { FAKE_MODE: 'lie' }));
  let s = state(box, id);
  assert.equal(s.status, 'blocked');
  assert.match(events(s), /claimed success but missing artifacts: plan\.md/);
  assert.match(events(s), /no lessons saved/, 'lessons are verified on disk too, not trusted');

  sw(box, ['resume', id]);
  s = state(box, id);
  assert.equal(s.status, 'awaiting-approval');
  assert.equal(s.stage, 'implement');
});

test('the cost budget stops a run before the call that would go over it', () => {
  const box = sandbox({ budgets: { costUsdTotal: 1 }, memory: false });
  const id = runId(sw(box, ['run', 'Add a feature file'], { FAKE_COST: '0.6' }));
  sw(box, ['approve', id], { FAKE_COST: '0.6' });

  const s = state(box, id);
  assert.equal(s.status, 'blocked');
  assert.equal(s.stage, 'review');
  assert.equal(s.agentCalls, 2, 'plan and implement ran; review never started');
  assert.match(events(s), /spent \$1\.20, its cost budget is \$1\.00/);
});
