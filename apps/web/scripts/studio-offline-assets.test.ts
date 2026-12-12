import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import { studioOfflineAssets } from './studio-offline-assets';

test('the Website keeps one client entry while Studio publishes a scoped offline asset graph', async () => {
  const scratch = resolve(import.meta.dir, '../../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'studio-offline-'));
  const offline = join(root, 'src/studio');
  await mkdir(offline, { recursive: true });
  try {
    const pickerData = resolve(import.meta.dir, '../../../packages/ui/src/components/emoji-picker-data.ts');
    const fixture = {
      'src/main.js': 'globalThis.websiteStarted = true;',
      'src/studio/device-draft-offline-app.tsx': `
        import './shell.css';
        import icon from './shell.svg';
        import { loadPickerEmoji } from ${JSON.stringify(pickerData)};
        globalThis.offlineIcon = icon;
        globalThis.openOfflineChapter = () => import('./chapter');
        globalThis.openEmojiPicker = loadPickerEmoji;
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
    expect(offlineFiles.filter(({ fileName }) => fileName.endsWith('.js'))).toHaveLength(4);
    expect(offlineFiles.filter(({ fileName }) => /\/(?:data|messages)-/.test(fileName))).toHaveLength(2);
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
      .update(JSON.stringify([document, script.replace(/^const cacheName = .*;$/m, 'const cacheName = "";')]))
      .digest('hex');
    expect(script).toContain(`const cacheName = "rezics-studio-offline-${generation}";`);

    const held = Promise.withResolvers<void>();
    const requested: string[] = [];
    const writes: string[] = [];
    const deletions: string[] = [];
    let installed: Promise<unknown> | undefined;
    let skipped = false;
    runInNewContext(script, {
      self: {
        location: { origin: 'https://studio.test' },
        skipWaiting: () => {
          skipped = true;
        },
        addEventListener: (type: string, handler: (event: { waitUntil(pending: Promise<unknown>): void }) => void) => {
          if (type === 'install')
            handler({
              waitUntil: (pending) => {
                installed = pending;
              },
            });
        },
      },
      caches: {
        open: async () => ({
          put: async (path: string) => {
            writes.push(path);
          },
        }),
        delete: async (name: string) => {
          deletions.push(name);
        },
      },
      fetch: async (path: string) => {
        requested.push(path);
        if (path === allowed[1]) throw new Error('asset unavailable');
        await held.promise;
        const type = path.endsWith('/') ? 'text/html' : path.endsWith('.js') ? 'text/javascript' : 'text/css';
        return { ok: true, url: 'https://studio.test' + path, headers: new Headers({ 'content-type': type }) };
      },
      URL,
    });
    if (!installed) throw new Error('Missing Studio install hook');
    const failed = expect(installed).rejects.toThrow('asset unavailable');
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(requested).toEqual(allowed.slice(0, 3));
    expect(deletions).toEqual([]);
    held.resolve();
    await failed;
    expect(writes).toEqual([allowed[0], allowed[2]]);
    expect(deletions).toEqual([`rezics-studio-offline-${generation}`]);
    expect(skipped).toBe(false);

    await writeFile(join(offline, 'shell.css'), 'main { color: green; background-image: url("./shell.svg"); }');
    const changed = (await packageWebsite()).find(({ fileName }) => fileName === 'studio-offline/worker.js');
    if (changed?.type !== 'asset') throw new Error('Missing rebuilt Studio offline worker');
    expect(String(changed.source).match(/const cacheName = .*;/)?.[0]).not.toBe(
      script.match(/const cacheName = .*;/)?.[0],
    );

    const otherLocale = createRequire(pickerData).resolve('emojibase-data/ja/data.json');
    await writeFile(join(offline, 'chapter.ts'), `export { default } from ${JSON.stringify(otherLocale)};`);
    await expect(packageWebsite()).rejects.toThrow('Unexpected Studio offline emoji locale: ja');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
