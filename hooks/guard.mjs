#!/usr/bin/env node
// PreToolUse guard for Shipwright agent sessions.
// Reads the tool call from stdin; exit 2 blocks it and the stderr message goes back to the agent.
// Fails CLOSED: if the input can't be parsed, the call is blocked.
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const deny = (msg) => {
  process.stderr.write(`shipwright guard: ${msg}\n`);
  process.exit(2);
};

let call;
try {
  call = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  deny('could not read the tool call, blocking to be safe');
}

const worktree = process.env.SHIPWRIGHT_WORKTREE;
const runDir = process.env.SHIPWRIGHT_RUN_DIR;
const tool = call.tool_name ?? '';
const input = call.tool_input ?? {};

const inside = (p, root) => {
  if (!root) return false;
  const abs = resolve(worktree ?? process.cwd(), p);
  const r = resolve(root);
  return abs === r || abs.startsWith(r + sep);
};

if (['Write', 'Edit', 'MultiEdit'].includes(tool)) {
  const target = input.file_path ?? '';
  if (!inside(target, worktree) && !inside(target, runDir)) {
    deny(`writes are limited to the worktree and the run folder, not ${target}`);
  }
}

if (tool === 'Bash') {
  const cmd = String(input.command ?? '');
  const rules = [
    [/\bgit\s+push\b/, 'pushing is the pr stage\'s job, run by Shipwright, not by the agent'],
    [/\bgit\s+(checkout|switch)\s+(main|master|develop)\b/, 'stay on the run branch'],
    [/\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f)/, 'destructive git commands are not allowed'],
    [/\bgit\s+worktree\b/, 'worktrees are managed by Shipwright'],
    [/\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)/, 'recursive delete outside the worktree'],
    [/\bgh\s+pr\s+(merge|close)\b/, 'merging and closing PRs is a human decision'],
    [/(curl|wget)[^|]*\|\s*(sh|bash)\b/, 'piping downloads into a shell is not allowed'],
  ];
  for (const [re, why] of rules) if (re.test(cmd)) deny(why);
}

process.exit(0);
