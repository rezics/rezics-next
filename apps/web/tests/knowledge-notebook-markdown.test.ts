import { documentText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { folderLimits, folderZipEntries } from '../src/knowledge/folder-source';
import { readPageFiles, reviewNotebookPage } from '../src/knowledge/notebook-markdown';

test('a repacked notebook keeps its relative paths while Mac metadata stays counted at its own path', () => {
  const books = ['Books/A.md', 'Books/B.md'];
  const metadata = '__MACOSX/._Books';
  const pages = [
    { name: 'Books/A.md', path: 'A.md' },
    { name: 'Books/B.md', path: 'B.md' },
  ];
  const skipped = { name: metadata, path: metadata };
  expect(folderZipEntries(books)).toEqual(pages);
  expect(folderZipEntries([...books, metadata])).toEqual([...pages, skipped]);
  expect(folderZipEntries([metadata, ...books])).toEqual([skipped, ...pages]);
  for (const sibling of ['Other/A.md', 'Other/cover.png']) {
    const names = [...books, metadata, sibling];
    expect(folderZipEntries(names)).toEqual(names.map((name) => ({ name, path: name })));
  }
  const full = Array.from({ length: folderLimits.entries }, (_, i) => 'Books/' + i + '.md');
  expect(() => folderZipEntries([...full, metadata])).toThrow(RangeError);
});

test('formatted notebook pages keep ordinary formatting but no external or export-folder targets', () => {
  const source = [
    '# Crossing',
    'A **ferry** to the [quay](../plans.md) or [pier](https://example.org/route).',
    '![A map](images/private.png)',
    '![](https://example.org/photo.jpg)',
  ].join('\n\n');
  const file = { name: 'chapter.markdown', number: 2, source };
  const page = reviewNotebookPage(file)!;
  expect(page.title).toBe('Crossing');
  expect(page.removed).toBe(true);
  expect(documentText(page.literal)).toBe(source);
  expect(documentText(page.formatted!)).toContain('A ferry to the quay or pier.');
  expect(documentText(page.formatted!)).toContain('A map');
  expect(documentText(page.formatted!)).not.toContain('Crossing');
  const formatted = JSON.stringify(page.formatted);
  expect(formatted).toContain('"type":"bold"');
  expect(formatted).not.toMatch(/"type":"(?:link|image)"|example\.org|plans\.md|private\.png/u);
  const retained = reviewNotebookPage(file, 'My own title')!;
  expect(retained.title).toBe('My own title');
  expect(documentText(retained.formatted!)).toStartWith('Crossing\n');
});

test('a reference definition past the opening excerpt stays in the complete literal page', () => {
  const source = '# Notes\n\n' + 'A longer observation. '.repeat(40) + '\n\n[label]: ../local.md\n';
  const page = reviewNotebookPage({ source, name: 'backup.MD', number: 1 })!;
  expect(page.title).toBe('backup');
  expect(page.formatted).toBeUndefined();
  expect(documentText(page.literal)).toBe(source);
});

test('closing a page review during a file read retires the selection before opening its next file', async () => {
  const controller = new AbortController();
  const first = new File(['a'], 'chapter.md');
  const next = new File(['b'], 'chapter.md');
  let opened = false;
  const read = next.arrayBuffer.bind(next);
  next.arrayBuffer = () => {
    opened = true;
    return read();
  };
  const pending = readPageFiles([first, next], controller.signal);
  controller.abort();
  await expect(pending).rejects.toThrow();
  expect(opened).toBe(false);
});
