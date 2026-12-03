#!/usr/bin/env node
// Stand-in for `gh`: records the call and prints a PR URL like the real CLI does.
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.FAKE_GH_LOG, process.argv.slice(2).join(' ') + '\n');
console.log('https://github.test/acme/app/pull/1');
