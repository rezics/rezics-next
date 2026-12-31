import { expect, test } from 'bun:test';
import { buildInteractiveWeb } from '@rezics/interactive-web';
import { buildInput, importWorkspace, restoreWorkspace, sourceText, writeSource } from './source';

test('an author can re-open a source archive, change CSS alone and retain the original HTML and script', async () => {
  const original = { html: '<main>Ferry</main>', css: 'main { color: red }', js: 'document.title = "Ferry";' };
  const { source, manifest } = await buildInteractiveWeb(original);
  const edit = restoreWorkspace(source);
  expect((await buildInteractiveWeb(buildInput(edit))).manifest).toEqual(manifest);
  const next = writeSource(edit, 'editor.css', 'main { color: navy }');
  const result = await buildInteractiveWeb(buildInput(next));
  expect(result.manifest.output.sha256).not.toBe(manifest.output.sha256);
  const reopened = restoreWorkspace(result.source);
  expect(sourceText(reopened, 'index.html')).toBe(original.html);
  expect(sourceText(reopened, 'editor.js')).toBe(original.js);
  expect(sourceText(reopened, 'editor.css')).toBe('main { color: navy }');
});

test('a folder strips only the selected root, and a ZIP round trip keeps nested relative paths', async () => {
  const named = (name: string, value: string) =>
    Object.defineProperty(new File([value], name.split('/').at(-1)!), 'webkitRelativePath', { value: name });
  const selected = await importWorkspace(
    [
      named('prepared/index.html', '<main>Route</main><script src="dist/route.js"></script>'),
      named('prepared/dist/route.js', 'document.title = "Route";'),
    ],
    true,
    new AbortController().signal,
  );
  const built = await buildInteractiveWeb(buildInput(selected));
  const zip = await importWorkspace([new File([built.source], 'route.zip')], false, new AbortController().signal);
  expect(sourceText(zip, 'dist/route.js')).toBe('document.title = "Route";');
  expect((await buildInteractiveWeb(buildInput(zip))).manifest).toEqual(built.manifest);
});
