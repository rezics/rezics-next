import { resolve } from 'node:path';
import { serveStorybook } from '../scripts/screenshots.ts';

const app = resolve(import.meta.dir, '..');
const output = resolve(app, '../../.temp/board-photo-visual-site');
const build = Bun.spawn(
  [
    'bun',
    'x',
    '--no-install',
    'storybook',
    'build',
    '--test',
    '--config-dir',
    'visual-tests/storybook',
    '--output-dir',
    output,
  ],
  { cwd: app, stdout: 'inherit', stderr: 'inherit' },
);
const code = await build.exited;
if (code !== 0) process.exit(code);
serveStorybook(output, 6022);
