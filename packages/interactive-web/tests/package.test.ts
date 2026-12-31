import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import {
  buildInteractiveWeb,
  InteractiveWebError,
  unpackInteractiveWeb,
  type InteractiveWebFile,
} from '../src/index.ts';

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const text = (path: string, value: string) => ({ path, bytes: strToU8(value) });
const digest = (value: string | Uint8Array, format: 'base64' | 'hex' = 'hex') =>
  createHash('sha256').update(value).digest(format);
const gif = 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

test('Rebuild a folder or ZIP for review, including nested CSS and the exact executable hashes', async () => {
  const files: InteractiveWebFile[] = [
    text(
      'index.html',
      '<!doctype html><link href="css/main.css" rel="stylesheet"><script defer src="start.js"></script>' +
        '<main style="color: red">春天</main><script type="application/json" src="notes.json"></script>',
    ),
    text('notes.json', '{"tag":"</script>"}'),
    text('start.js', 'const label = "</script>";\r\ndocument.querySelector("main").title = label;'),
    text('css/main.css', '@import "./theme.css";\nmain{display:grid}'),
    text('css/theme.css', 'main{background:url("../map%20art.gif")}'),
    { path: 'map art.gif', bytes: Uint8Array.from(atob(gif), (c) => c.charCodeAt(0)) },
  ];
  const folder = await buildInteractiveWeb({ files });
  const archive = zipSync(Object.fromEntries(files.toReversed().map((f) => ['Timeline/' + f.path, f.bytes])));
  const uploaded = await buildInteractiveWeb({ zip: archive });
  expect(uploaded).toEqual(folder);
  expect(await buildInteractiveWeb({ zip: folder.source })).toEqual(folder);

  const { output, source, manifest } = folder;
  expect(manifest.source.sha256).toBe(digest(source));
  expect(manifest.output.sha256).toBe(digest(output));
  const html = decode(output);
  expect(html).toContain('url("data:image/gif;base64,' + gif + '")');
  expect(html).toContain('{"tag":"\\u003c/script>"}');
  expect(html).not.toContain('src=');
  expect(html.indexOf('document.querySelector')).toBeGreaterThan(html.indexOf('春天'));
  const scripts = [...html.matchAll(/<script>(.*?)<\/script>/gs)].map((m) => m[1]!);
  expect(scripts).toHaveLength(2);
  expect(scripts[0]).toContain('rezics.interactive.ready');
  expect(scripts[1]).toContain('const label = "<\\/script>";\n');
  expect(manifest.scriptHashes).toEqual(scripts.map((script) => digest(script, 'base64')));
  const style = html.match(/<style>(.*?)<\/style>/s)![1]!;
  expect(manifest.styleHashes).toEqual([digest(style, 'base64'), digest('color: red', 'base64')]);
});

test('Editing one recovered source changes only that input and the approved output', async () => {
  const original = await buildInteractiveWeb({
    html: '<p id="mark">Δ</p>',
    css: 'p {font-size: 1em}',
    js: 'document.title="A"',
  });
  const files = unpackInteractiveWeb(original.source);
  expect(decode(files.find((f) => f.path === 'index.html')!.bytes)).toBe('<p id="mark">Δ</p>');
  const changed = await buildInteractiveWeb({
    files: files.map((f) => (f.path === 'editor.js' ? text(f.path, 'document.title="B"') : f)),
  });
  expect(changed.manifest.output).not.toEqual(original.manifest.output);
  expect(changed.manifest.styleHashes).toEqual(original.manifest.styleHashes);
  expect(decode(changed.output)).toContain('document.title="B"');
  expect(decode(original.output)).toContain('document.title="A"');
});

test('Static references stay inside the project, including CSS escapes, and missing files name their caller', async () => {
  const html = '<style>/*url(other.png)*/ p::before{content:"url(other.png)"}</style><p>OK</p>';
  expect(decode((await buildInteractiveWeb({ html })).output)).toContain('content:"url(other.png)"');
  for (const input of [
    '<img src="../x.gif">',
    '<a href="https://example.test/">Open</a>',
    '<style>p{background:u\\72l(https://example.test/p.png)}</style>',
    '<script type="module">import "./code.js"</script>',
    '<button onclick="run()">run</button>',
  ])
    await expect(buildInteractiveWeb({ html: input })).rejects.toMatchObject({ code: 'unsupported_reference' });
  await expect(
    buildInteractiveWeb({
      files: [
        text('index.html', '<link rel="stylesheet" href="main.css">'),
        text('main.css', 'p{color:red}\np {background:url(missing.gif)}'),
      ],
    }),
  ).rejects.toMatchObject({ code: 'missing_asset', path: 'main.css', line: 2 });
});

test('Reject aliases, link records and understated deflated entries before returning editable sources', () => {
  const zip = (more: Record<string, Uint8Array> = {}) => zipSync({ 'index.html': strToU8('<p>Hello</p>'), ...more });
  expect(() => unpackInteractiveWeb(zip({ 'Index.html': strToU8('Second') }))).toThrow(InteractiveWebError);
  expect(() => unpackInteractiveWeb(zip({ '../hidden.js': strToU8('First') }))).toThrow(InteractiveWebError);
  const link = zip();
  const mode = new DataView(link.buffer);
  mode.setUint32(mode.getUint32(link.length - 6, true) + 38, 0xa1ff0000, true);
  expect(() => unpackInteractiveWeb(link)).toThrow(InteractiveWebError);
  const data = zipSync({ 'index.html': strToU8('<p>Hello</p>' + ' '.repeat(500000)) });
  const view = new DataView(data.buffer);
  const central = view.getUint32(data.length - 6, true);
  const prefix = strToU8('<p>Hello</p>');
  const correctHeader = new DataView(zip().buffer);
  for (const [offset, checksum] of [
    [22, 14],
    [central + 24, central + 16],
  ] as const) {
    view.setUint32(offset, prefix.length, true);
    view.setUint32(checksum, correctHeader.getUint32(14, true), true);
  }
  expect(() => unpackInteractiveWeb(data)).toThrow(InteractiveWebError);
});

test('Count repeated media in the actual output and bound the number of policy hashes', async () => {
  const image = new Uint8Array(128 * 1024);
  image.set(Uint8Array.from(atob(gif), (c) => c.charCodeAt(0)));
  const repeated = text('index.html', '<img src="a.gif">'.repeat(97));
  await expect(buildInteractiveWeb({ files: [repeated, { path: 'a.gif', bytes: image }] })).rejects.toMatchObject({
    code: 'limit_exceeded',
  });
  const html = Array.from({ length: 47 }, (_, i) => '<style>.s' + i + '{display:block}</style>').join('');
  expect((await buildInteractiveWeb({ html })).manifest.styleHashes).toHaveLength(47);
  await expect(buildInteractiveWeb({ html: html + '<script>1</script>' })).rejects.toMatchObject({
    code: 'limit_exceeded',
  });
});
