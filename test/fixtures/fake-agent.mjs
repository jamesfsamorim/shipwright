#!/usr/bin/env node
// A stand-in for a real agent CLI, used by the end-to-end tests.
// Reads the prompt from stdin, does what the stage asks (or lies, if told to), and reports a cost.
// FAKE_MODE=ok|lie, FAKE_COST=<usd per call>, FAKE_REVIEW=approve|changes
import { appendFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

const prompt = await new Promise((resolve) => {
  let data = '';
  process.stdin.on('data', (d) => (data += d));
  process.stdin.on('end', () => resolve(data));
});
const stage = /You are in stage "(\w+)"/.exec(prompt)?.[1] ?? 'unknown';
const runDir = process.env.SHIPWRIGHT_RUN_DIR;
const worktree = process.env.SHIPWRIGHT_WORKTREE;
const files = (/write these files: (.+)\.$/m.exec(prompt)?.[1] ?? '').split(', ').filter(Boolean);

writeFileSync(join(runDir, `prompt-${stage}.txt`), prompt);
appendFileSync(join(runDir, 'agent-calls.log'), `${stage}\n`);

if (process.env.FAKE_MODE !== 'lie') {
  if (stage === 'implement') {
    writeFileSync(join(worktree, 'feature.txt'), 'hello from the agent\n');
    execSync('git add -A && git commit -q -m "Add feature"', { cwd: worktree });
  }
  const body = {
    plan: '# Plan\n\n1. Add feature.txt\n',
    implement: 'Added feature.txt\n',
    review: `verdict: ${process.env.FAKE_REVIEW ?? 'approve'}\n`,
    pr: '# Add feature file\n\nAdds feature.txt.\n',
    learn: '- verify runs `test -f feature.txt`; create the file before committing\n',
  }[stage] ?? 'ok\n';
  for (const f of files) writeFileSync(f, body);
}

process.stdout.write(JSON.stringify({ ok: true, output: `${stage} done`, costUsd: Number(process.env.FAKE_COST ?? 0) }));
