import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { studioOfflineAssets } from './studio-offline-assets';

test('the Website keeps one client entry while Studio publishes a scoped offline asset graph', async () => {
  const scratch = resolve(import.meta.dir, '../../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'studio-offline-'));
  const offline = join(root, 'src/studio');
  await mkdir(offline, { recursive: true });
  try {
    const fixture = {
      'src/main.js': 'globalThis.websiteStarted = true;',
      'src/studio/device-draft-offline-app.tsx': `
        import './shell.css';
        import icon from './shell.svg';
        globalThis.offlineIcon = icon;
        globalThis.openOfflineChapter = () => import('./chapter');
      `,
      'src/studio/chapter.ts': 'export const title = "Offline chapter";',
      'src/studio/shell.css': 'main { color: blue; background-image: url("./shell.svg"); }',
      'src/studio/shell.svg': '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z"/></svg>',
    };
    await Promise.all(Object.entries(fixture).map(([path, content]) => writeFile(join(root, path), content)));
    async function packageWebsite() {
      const result = await build({
        root,
        configFile: false,
        publicDir: false,
        logLevel: 'error',
        plugins: [studioOfflineAssets(root)],
        build: { write: false, rolldownOptions: { input: join(root, 'src/main.js') } },
      });
      if (!('output' in result)) throw new Error('Expected one Website build output');
      return result.output;
    }

    const output = await packageWebsite();
    const files = new Map(output.map((file) => [file.fileName, file]));
    const entry = output.filter((file) => file.type === 'chunk' && file.isEntry);
    expect(entry).toHaveLength(1);
    const [website] = entry;
    if (website?.type !== 'chunk') throw new Error('Missing Website client entry');
    expect(website.code).toContain('websiteStarted');
    const offlineFiles = output.filter(({ fileName }) => fileName.startsWith('studio-offline/assets/'));
    expect(offlineFiles.every((file) => file.type === 'asset')).toBe(true);
    expect(offlineFiles.filter(({ fileName }) => fileName.endsWith('.js'))).toHaveLength(2);
    expect(offlineFiles.filter(({ fileName }) => fileName.endsWith('.css'))).toHaveLength(1);
    expect(offlineFiles.filter(({ fileName }) => fileName.endsWith('.svg'))).toHaveLength(1);

    const html = files.get('studio-offline/index.html');
    const worker = files.get('studio-offline/worker.js');
    if (html?.type !== 'asset' || worker?.type !== 'asset') throw new Error('Missing Studio offline shell');
    const document = String(html.source);
    const script = String(worker.source);
    const main = document.match(/<script type="module" src="([^"]+)"/)?.[1];
    const style = document.match(/<link rel="stylesheet" href="([^"]+)"/)?.[1];
    expect(main).toStartWith('/studio-offline/assets/');
    expect(style).toStartWith('/studio-offline/assets/');
    const javascript = files.get(main?.slice(1) ?? '');
    const stylesheet = files.get(style?.slice(1) ?? '');
    const icon = offlineFiles.find(({ fileName }) => fileName.endsWith('.svg'));
    if (javascript?.type !== 'asset' || stylesheet?.type !== 'asset' || !icon)
      throw new Error('Missing Studio offline script, stylesheet or image');
    expect(String(javascript.source)).toContain('/' + icon.fileName);
    expect(String(stylesheet.source)).toContain('/' + icon.fileName);
    expect(document).toContain("default-src 'none'; script-src 'self'; style-src 'self';");
    expect(document).toContain("img-src data: blob:; font-src 'self'; form-action 'none'; base-uri 'none'");
    expect(script).toContain("credentials: 'omit'");
    const allowed = JSON.parse(script.match(/const assets = new Set\((.*)\);/)?.[1] ?? 'null');
    expect(allowed).toEqual(['/studio-offline/', ...offlineFiles.map(({ fileName }) => '/' + fileName).sort()]);
    expect(allowed).not.toContain('/' + website.fileName);
    const generation = createHash('sha256')
      .update(JSON.stringify([document, allowed]))
      .digest('hex');
    expect(script).toContain(`const cacheName = "rezics-studio-offline-${generation}";`);

    await writeFile(join(offline, 'shell.css'), 'main { color: green; background-image: url("./shell.svg"); }');
    const changed = (await packageWebsite()).find(({ fileName }) => fileName === 'studio-offline/worker.js');
    if (changed?.type !== 'asset') throw new Error('Missing rebuilt Studio offline worker');
    expect(String(changed.source).match(/const cacheName = .*;/)?.[0]).not.toBe(
      script.match(/const cacheName = .*;/)?.[0],
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
