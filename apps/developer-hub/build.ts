import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pageTheme, readPageFont, readPageFontLicense } from '../../packages/brand-tools/native-page.mjs';
import { developmentSites } from '../../scripts/development-sites.ts';
import { landscape } from './landscape.ts';

const source = (file: string) => resolve(import.meta.dir, 'src', file);
const output = resolve(import.meta.dir, 'dist');
const write = (name: string, data: Parameters<typeof Bun.write>[1]) => Bun.write(resolve(output, name), data);
const read = (name: string) => Bun.file(source(name)).text();
const tokens = new Map(Object.entries({ ...developmentSites, landscape: landscape() }));
function render(template: string) {
  return template.replace(/{{(\w+)}}/g, (_, name: string) => {
    const value = tokens.get(name);
    if (!value) throw new Error('Unknown Developer Hub token ' + name);
    return value;
  });
}

const client = await Bun.build({ entrypoints: [source('hub.ts')], target: 'browser', minify: true });
if (!client.success) throw new AggregateError(client.logs, 'Could not build Developer Hub search');
rmSync(output, { recursive: true, force: true });
mkdirSync(output);
const root = resolve(import.meta.dir, '../..');
await Promise.all([
  write('manrope.woff2', readPageFont()),
  write('rezics.svg', Bun.file(resolve(root, 'packages/ui/brand/rezics.svg'))),
  write('hub.css', '/* ' + readPageFontLicense() + ' */\n' + pageTheme('attribute') + '\n' + (await read('hub.css'))),
  write('hub.js', client.outputs[0]!),
  write('404.html', await read('404.html')),
  write('_headers', render(await read('_headers'))),
  write('index.html', render(await read('index.html'))),
]);
