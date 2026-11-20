import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const executable = process.argv[2];
if (!executable) throw new Error('Pass the path to Chrome for Testing or Microsoft Edge.');
const output = resolve('test-output');
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(output, 'chromium-'));
const extension = resolve('extension');
const fixtureUrl = 'https://www.youtube.com/watch?v=physics0011&list=PL-physics&index=2';
