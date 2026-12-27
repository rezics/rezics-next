import { expect, test } from 'bun:test';
import { admittedExportFilename } from '../src/export-download';

const webOrigin = 'https://rezics.com';
const blobId = '83577696-99a3-4c37-b7ea-65669a58478c';
const exportId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const blob = `blob:${webOrigin}/${blobId}`;
const collection = {
  initiatorOrigin: webOrigin,
  urlChain: [blob],
  mediaType: 'application/ld+json',
  filename: 'collection-A_19-20.jsonld',
};
const library = {
  ...collection,
  mediaType: 'application/json',
  filename: `rezics-library-export-${exportId}.json`,
};

test('admits existing Collection and private Library export names', () => {
  expect(admittedExportFilename(webOrigin, collection)).toBe(collection.filename);
  expect(admittedExportFilename(webOrigin, library)).toBe(library.filename);
  const filename = `collection-${'a'.repeat(80)}.jsonld`;
  expect(admittedExportFilename(webOrigin, { ...collection, filename })).toBe(filename);
});

test('offers reviewed JSON files without accepting arbitrary names or a different media type', () => {
  for (const filename of [
    'rezics-study-cards.json',
    'rezics-passage-notebook.json',
    'rezics-reading-status.json',
    'rezics-personal-notes.json',
    'playtest.json',
    'unsent-writing.rezics.json',
    'unsent-writing.raw-recovery.json',
    'research-table-2026-08-17T01-02-03-004Z.json',
    'note-20260817-010203Z.rezics.json',
    'memo-20260817-010203Z.json',
    'memos-20260817-010203Z-10.json',
    `knowledge-authoring-${exportId}-${blobId}.json`,
    `knowledge-public-${exportId}-${blobId}.json`,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...library, filename })).toBe(filename);
  }
  expect(admittedExportFilename(webOrigin, { ...collection, filename: 'rezics-study-cards.json' })).toBeUndefined();
  for (const filename of [
    'rezics-study-cards-2.json',
    'rezics-study-cards.json.exe',
    '../playtest.json',
    'research-table-private.json',
    'memos-20260817-010203Z-11.json',
    `knowledge-private-${exportId}-${blobId}.json`,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...library, filename })).toBeUndefined();
  }
});

test('keeps the baked loopback origin and port exact', () => {
  const origin = 'http://127.0.0.1:20010';
  const download = { ...collection, initiatorOrigin: origin, urlChain: [`blob:${origin}/${blobId}`] };
  expect(admittedExportFilename(origin, download)).toBe(collection.filename);
  expect(admittedExportFilename(origin, { ...download, initiatorOrigin: 'http://127.0.0.1:20011' })).toBeUndefined();
  expect(
    admittedExportFilename(origin, { ...download, urlChain: [`blob:http://127.0.0.1:20011/${blobId}`] }),
  ).toBeUndefined();
});

test('rejects a missing, opaque, or out-of-origin initiator', () => {
  for (const initiatorOrigin of ['', 'null', 'https://auth.rezics.com', 'https://rezics.com.example.test']) {
    expect(admittedExportFilename(webOrigin, { ...collection, initiatorOrigin })).toBeUndefined();
  }
  expect(admittedExportFilename('file://', collection)).toBeUndefined();
  expect(admittedExportFilename(`${webOrigin}/`, collection)).toBeUndefined();
});

test('requires exactly one canonical Web object URL and no redirects', () => {
  for (const urlChain of [
    [],
    [blob, blob],
    [`${webOrigin}/export`, blob],
    [`${webOrigin}/${blobId}`],
    [`blob:https://other.example/${blobId}`],
    [`blob:https://rezics.com:443/${blobId}`],
    [`blob:https://user@rezics.com/${blobId}`],
    [`blob:${webOrigin}/unknown`],
    [`${blob}?download`],
    [`${blob}#download`],
  ]) {
    expect(admittedExportFilename(webOrigin, { ...collection, urlChain })).toBeUndefined();
  }
});

test('rejects mismatched MIME types and filenames outside the owned export patterns', () => {
  for (const filename of [
    'collection-.jsonld',
    `collection-${'a'.repeat(81)}.jsonld`,
    '../collection-example.jsonld',
    'collection-nested/example.jsonld',
    'collection-nested\\example.jsonld',
    'collection-example.jsonld.exe',
    'collection-example.JSONLD',
    'collection-example.jsonld\n',
    'collection-K.jsonld',
    library.filename,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...collection, filename })).toBeUndefined();
  }
  for (const filename of [
    collection.filename,
    'library-export.json',
    'rezics-library-export-00000000-0000-0000-0000-000000000000.json',
    `${library.filename}.exe`,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...library, filename })).toBeUndefined();
  }
  for (const mediaType of ['application/octet-stream', 'application/json', 'application/ld+json; charset=utf-8']) {
    expect(admittedExportFilename(webOrigin, { ...collection, mediaType })).toBeUndefined();
  }
});
