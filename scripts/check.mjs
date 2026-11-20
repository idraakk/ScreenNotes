import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const folder = 'extension';
const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'));
const paths = [
  manifest.background.service_worker, manifest.action.default_popup,
  ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap(script => script.js)
];
for (const path of paths) {
  if (!existsSync(join(folder, path))) throw new Error(`Missing manifest resource ${path}`);
}

for (const file of readdirSync(folder, { recursive: true })) {
  if (!file.endsWith('.js')) continue;
  const run = spawnSync(process.execPath, ['--check', join(folder, file)], { stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status || 1);
}
console.log('Manifest resources and extension JavaScript syntax passed.');
