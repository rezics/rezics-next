// Run from the repository root with bun apps/local-editor/scripts/headless-journey.ts.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { editorOperations, openMarkdownSession } from '../src/headless.ts';

await mkdir('.temp', { recursive: true });
const directory = await mkdtemp(join(await realpath('.temp'), 'manuscript-'));
const original = join(directory, 'book.md');
const copy = join(directory, 'copy.md');
try {
  const chapters = Array.from({ length: 25 }, (_, i) => '## Chapter ' + (i + 1) + '\nHarbour ' + (i + 1) + '\n');
  const source = '\uFEFF# Log\r\n' + chapters.join('\n');
  await writeFile(original, source);
  const opened = await openMarkdownSession({ original, copy });
  assert(opened.ok);
  const { run } = opened;
  let version = opened.state.version;
  async function call(id: keyof typeof editorOperations, params: object = {}) {
    const result = await run({ id, version, ...params });
    if (!result.ok) throw new Error(id + ' failed: ' + result.error);
    version = result.state.version;
    return result;
  }

  const draft = (await call('read')).data;
  assert(draft && 'text' in draft && draft.text.startsWith('\uFEFF# Log\n'));
  const from = draft.text.indexOf('Log');
  const edit = await call('edit', { from, to: from + 3, insert: 'Harbour log' });
  assert(edit.state.dirty);
  const stale = await run({ id: 'saveCopy', version: opened.state.version });
  assert(!stale.ok && stale.error === 'stale-version');
  const first = (await call('find', { query: 'harbour' })).data;
  assert(first && 'matches' in first && first.total === 26 && first.nextOffset === 20);
  const second = (await call('find', { query: 'harbour', offset: first.nextOffset })).data;
  assert(second && 'matches' in second && second.nextOffset === null);
  const match = second.matches[0]!;
  assert.equal(match.after, ' 20');
  const jump = await call('jump', { from: match.from, to: match.to });
  assert.equal(jump.state.selection.line, match.line);
  assert.equal(jump.state.selection.from, match.from);
  assert.deepEqual((await call('back')).state.selection, edit.state.selection);
  console.log('Unsaved match 1, page 2 match 21 at line', match.line, 'and Back');

  const rival = await openMarkdownSession({ original, copy });
  assert(rival.ok);
  const external = source.replace('Harbour 25', 'Low tide');
  await writeFile(original, external);
  const unseen = await rival.run({ id: 'saveCopy', version: rival.state.version });
  assert(!unseen.ok && unseen.error === 'original-changed');
  const checked = await call('check');
  assert.equal(checked.state.original, 'changed');
  const firstChange = (await call('compare')).data;
  assert(firstChange && 'mode' in firstChange && firstChange.mode === 'change' && firstChange.nextOffset === 1);
  const lastChange = (await call('compare', { offset: firstChange.nextOffset })).data;
  assert(lastChange && 'mode' in lastChange && lastChange.mode === 'change');
  assert.equal(lastChange.external.text, 'Low tide\n');
  console.log('External change at line', lastChange.external.line, 'after', firstChange.edits.text.trim());

  const redirected = await run({ id: 'saveCopy', version, path: original });
  assert(!redirected.ok && redirected.error === 'invalid-request');
  const saved = await call('saveCopy');
  assert(saved.state.closed);
  assert.deepEqual(saved.data, { saved: true, verification: { original: 'match', copy: 'match' } });
  console.log('SDK read-back', JSON.stringify(saved.data));
  const late = await rival.run({ id: 'saveCopy', version: unseen.state.version });
  assert(!late.ok && late.error === 'destination-exists');
  assert(rival.dispose());
  console.log('Refused stale version, injected path, unseen change and competing copy.');
  assert.deepEqual(await readFile(original), Buffer.from(external));
  assert.deepEqual(await readFile(copy), Buffer.from(source.replace('Log', 'Harbour log')));
  console.log('Original and copy match their expected bytes, including BOM and mixed line endings.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
