import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const output = resolve(root, '.temp/browser-packages');
mkdirSync(output, { recursive: true });
for (const [workspace, name] of [
  ['browser-extension', 'connect'],
  ['browser-scripts', 'scripts'],
] as const) {
  const cwd = resolve(root, 'apps', workspace);
  const result = Bun.spawnSync([process.execPath, 'run', 'build'], { cwd, stdout: 'inherit', stderr: 'inherit' });
  if (!result.success) throw new Error('Could not package ' + workspace);
  const dist = resolve(cwd, 'dist');
  const files: Record<string, Uint8Array> = {};
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = resolve(file.parentPath, file.name);
    const relative = path.slice(dist.length + 1).replaceAll('\\', '/');
    files[relative] = readFileSync(path);
  }
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  for (const path of ['index.html', manifest.background.service_worker, manifest.icons[48]]) {
    if (!files[path]?.length) throw new Error('Missing package asset ' + path);
  }
  const target = resolve(output, 'rezics-' + name + '-' + manifest.version + '.zip');
  writeFileSync(target, zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }));
  console.log(target);
}
