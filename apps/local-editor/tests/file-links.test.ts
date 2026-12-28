import { expect, test } from 'bun:test';
import { fromMarkdown } from '@rezics/document';
import { fileLinks } from '../src/file-links.ts';

test('same-name file links retain their separate folders and decode the heading once', () => {
  const source = [
    '[East](../East%20Bay/Index.md#Night%20watch)',
    '[West](../West%2520Bay/Index.md#Night%20watch)',
    '[Network](//example.invalid/Index.md) [Encoded](%2FIndex.md) [Malformed](Bad%ZZ.md)',
    '![Image](Index.md) `[Code](Index.md)`',
  ].join('\n\n');
  expect(fileLinks(fromMarkdown(source).doc).items).toEqual([
    { label: 'East', name: 'Index.md', path: '../East Bay/Index.md', fragment: 'Night watch' },
    { label: 'West', name: 'Index.md', path: '../West%20Bay/Index.md', fragment: 'Night watch' },
  ]);
});
