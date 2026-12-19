// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { packageTextEpub, prepareTextEpub, UnsupportedEpubContent } from '../src/epub-publication.ts';
import { fromPlainText } from '../src/snapshot.ts';

const publication = {
  identifier: 'urn:rezics:book',
  title: 'Night Train',
  rights: 'CC0-1.0',
  language: 'en',
  contents: [
    { kind: 'chapter', title: 'Arrival', language: 'en', document: fromPlainText('Night & day. '.repeat(120)) },
  ],
} as const;

test('directory budget matches direct delivery and browser compression keeps the OCF header and chapter bytes', () => {
  const prepared = prepareTextEpub(publication);
  const direct = packageTextEpub(prepared);
  const local = packageTextEpub(prepared, true);
  expect(direct.byteLength).toBe(prepared.storedBytes);
  expect(local.byteLength).toBeLessThan(direct.byteLength);
  const header = new DataView(local.buffer, local.byteOffset);
  expect(header.getUint16(8, true)).toBe(0);
  expect(header.getUint16(28, true)).toBe(0);
  expect(strFromU8(local.subarray(30, 58))).toBe('mimetypeapplication/epub+zip');
  expect(unzipSync(local)).toEqual(unzipSync(direct));
});

test('directory refuses an oversized publication even when the chapter alone fits and compresses well', () => {
  const chapter = publication.contents[0];
  const book = (length: number) => ({
    ...publication,
    contents: [{ ...chapter, document: fromPlainText('x'.repeat(length)) }],
  });
  const spare = 4 * 1024 * 1024 - prepareTextEpub(book(1)).storedBytes;
  expect(() => prepareTextEpub(book(spare + 2))).toThrow(UnsupportedEpubContent);
});
