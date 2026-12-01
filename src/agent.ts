import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { AgentInput, AgentResult, AgentRunner, CommandRunner } from './types.js';

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const GUARD_HOOK = join(PKG_ROOT, 'hooks', 'guard.mjs');

/** Settings handed to every agent session: the guard runs before each tool call. */
export function guardSettings(): string {
  return JSON.stringify({
    hooks: {
      PreToolUse: [{ matcher: 'Bash|Write|Edit|MultiEdit', hooks: [{ type: 'command', command: `node ${GUARD_HOOK}` }] }],
    },
  });
}

/** Runs one headless Claude Code turn inside the run's worktree. */
export class ClaudeCodeRunner implements AgentRunner {
  async run({ prompt, cwd, runDir, model }: AgentInput): Promise<AgentResult> {
    const args = ['-p', prompt, '--output-format', 'json', '--permission-mode', 'acceptEdits', '--settings', guardSettings(), '--add-dir', runDir];
    if (model) args.push('--model', model);
    const { code, output } = await exec('claude', args, cwd, { SHIPWRIGHT_WORKTREE: cwd, SHIPWRIGHT_RUN_DIR: runDir });
    if (code !== 0) return { ok: false, output };
    try {
      const parsed = JSON.parse(output) as { result?: string; is_error?: boolean; total_cost_usd?: number };
      return { ok: !parsed.is_error, output: parsed.result ?? '', costUsd: parsed.total_cost_usd };
    } catch {
      return { ok: false, output: `unparseable agent output: ${output.slice(0, 500)}` };
    }
  }
}

export class ShellRunner implements CommandRunner {
  run(cmd: string, cwd: string) {
    return exec('sh', ['-c', cmd], cwd);
  }
}

function exec(bin: string, args: string[], cwd: string, extraEnv: Record<string, string> = {}): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd, env: { ...process.env, ...extraEnv } });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
    child.on('error', (err) => resolve({ code: 1, output: String(err) }));
  });
}
