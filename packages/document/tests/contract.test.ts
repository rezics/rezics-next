// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import canonicalize from 'canonicalize';
import { Value } from 'typebox/value';
import { join } from 'node:path';
import * as exported from '../src/index.ts';
import {
  checkDocument,
  documentJsonSchema,
  documentText,
  documentVersion,
  fromMarkdown,
  fromPlainText,
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '../src/index.ts';

const root = join(import.meta.dir, '..');
const snapshot = (content: DocumentNode[], profile: 'text' | 'blocks' = 'blocks'): DocumentSnapshot => ({
  version: documentVersion,
  profile,
  doc: { type: 'doc', content },
});

test('stored text is the RFC 8785 canonical form of the normalized snapshot', () => {
  const value = snapshot([
    { type: 'paragraph', attrs: { lang: 'ja', id: 'p1' }, content: [{ type: 'text', text: 'é😀 ' }] },
    {
      type: 'extensionBlock',
      attrs: {
        payload: { '€': 1e21, '😀': 0.000001, דּ: 'x', z: [1.5, 'a'], A: { b: null, a: true } },
        fallback: 'fallback',
        version: '1',
        definition: 'https://example.org/block',
        id: 'x1',
      },
    },
  ]);
  const stored = serializeDocument(value);
  expect(stored).toBe(canonicalize(normalizeDocument(value))!);
  expect(parseDocument(JSON.parse(stored))).toEqual(normalizeDocument(value));
});

test('a Blocks image keeps its content attributes and no longer carries legacy media identities', () => {
  const image = {
    type: 'image',
    attrs: {
      id: 'i1',
      src: 'https://example.org/a.png',
      alt: 'A',
      title: null,
      width: 640,
      height: 480,
      conceal: true,
    },
  };
  expect(checkDocument(snapshot([image]))).toBe(true);
  expect(
    checkDocument(
      snapshot([{ ...image, attrs: { ...image.attrs, representationId: '11111111-1111-4111-8111-111111111111' } }]),
    ),
  ).toBe(false);
  expect(
    checkDocument(
      snapshot([{ ...image, attrs: { ...image.attrs, mediaUseId: '22222222-2222-4222-8222-222222222222' } }]),
    ),
  ).toBe(false);
});

test('blocks from the retired legacy vocabulary are ordinary opaque extensions', () => {
  expect(Object.keys(exported).filter((name) => name.includes('WorkReference'))).toEqual([]);
  const block = {
    type: 'extensionBlock',
    attrs: {
      id: 'w1',
      definition: 'https://rezics.com/definition/work-reference-block-v1',
      version: '1',
      fallback: 'A work',
      payload: { anything: ['kept', 1] },
    },
  };
  expect(normalizeDocument(snapshot([block])).doc.content![0]!.attrs!.payload).toEqual({ anything: ['kept', 1] });
});

test('plain text and CommonMark import produce valid snapshots', () => {
  const text = fromPlainText('漢字\nSecond paragraph');
  expect(text.profile).toBe('text');
  expect(documentText(text)).toBe('漢字\nSecond paragraph');
  const markdown = fromMarkdown('# Title\n\nSome *emphasis* and **strength**.');
  expect(checkDocument(markdown)).toBe(true);
  expect(documentText(markdown)).toContain('Some emphasis and strength.');
});

test('both public profiles publish the footnote nodes and accept their linked snapshot shape', () => {
  for (const profile of ['text', 'blocks'] as const) {
    const schema = documentJsonSchema(profile) as { $defs: Record<string, unknown> };
    const value = snapshot(
      [
        {
          type: 'paragraph',
          attrs: { id: 'body' },
          content: [{ type: 'footnoteReference', attrs: { label: 'source' } }],
        },
        {
          type: 'footnoteDefinition',
          attrs: { id: 'definition', label: 'source' },
          content: [{ type: 'paragraph', attrs: { id: 'note' }, content: [{ type: 'text', text: 'A source' }] }],
        },
      ],
      profile,
    );

    expect(schema.$defs[`${profile}_footnoteReference`]).toBeDefined();
    expect(schema.$defs[`${profile}_footnoteDefinition`]).toBeDefined();
    expect(checkDocument(value)).toBe(true);
  }
});

test('document schemas omit retired media and work attributes', () => {
  for (const profile of ['core', 'text', 'blocks'] as const) {
    const text = JSON.stringify(documentJsonSchema(profile));
    for (const retired of ['representationId', 'mediaUseId', 'rv:work']) expect(text).not.toContain(retired);
  }
});

test('the package is an Apache-2.0 workspace with exact dependency versions', async () => {
  const manifest = (await Bun.file(join(root, 'package.json')).json()) as {
    name: string;
    license: string;
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  expect(manifest.name).toBe('@rezics/document');
  expect(manifest.license).toBe('Apache-2.0');
  expect(typeof manifest.scripts?.check).toBe('string');
  for (const version of Object.values({ ...manifest.dependencies, ...manifest.devDependencies }))
    expect(version).toMatch(/^(?:\d+\.\d+\.\d+(?:-[\w.]+)?|workspace:\*)$/);
});

test('node admission and published profiles still agree on closed multilingual shells', () => {
  const line = {
    type: 'paragraph',
    attrs: { id: 'p', lang: 'zh-Hant', dir: 'ltr' },
    content: [{ type: 'text', text: '閱讀', marks: [{ type: 'bold' }] }],
  } satisfies DocumentNode;
  for (const profile of ['text', 'blocks'] as const) {
    const schema = profile === 'text' ? exported.TextSnapshotSchema : exported.BlocksSnapshotSchema;
    const cases: [DocumentNode, boolean][] = [
      [line, true],
      [{ ...line, attrs: { ...line.attrs, lang: 'zh_Hant' } }, false],
      [{ ...line, attrs: { ...line.attrs, unexpected: true } }, false],
      [{ ...line, content: [{ type: 'text', text: '' }] }, false],
      [{ type: 'image', attrs: { id: 'photo', src: 'cover.png' } }, profile === 'blocks'],
    ];
    for (const [node, expected] of cases) {
      const document = snapshot([node], profile);
      expect(Value.Check(schema, document)).toBe(expected);
      expect(checkDocument(document)).toBe(expected);
    }
  }
  expect(Value.Check(exported.CoreSnapshotSchema, snapshot([line]))).toBe(true);
  for (const key of ['choice', 'closed', 'wireRules']) expect(Object.hasOwn(exported, key)).toBe(false);
});

test('both profiles preserve the declared document language without changing untagged bytes', () => {
  for (const profile of ['text', 'blocks'] as const) {
    const plain = fromPlainText('Original', profile);
    const before = serializeDocument(plain);
    const schema = exported.schemaForProfile(profile);
    const root = schema.nodeFromJSON(plain.doc);
    expect(serializeDocument({ ...plain, doc: root.toJSON() })).toBe(before);
    const attrs = { lang: 'zh-Hant' };
    const tagged = { ...plain, doc: { ...plain.doc, attrs } };
    const edited = schema.nodeFromJSON(tagged.doc).toJSON();
    expect(edited.attrs).toEqual(attrs);
    const normalized = normalizeDocument({ ...plain, doc: edited });
    const stored = serializeDocument(tagged);
    expect(stored).toBe(canonicalize(normalized)!);
    expect(stored).not.toBe(before);
    expect(Object.isFrozen(normalized.doc.attrs)).toBe(true);
    expect(parseDocument(JSON.parse(stored)).doc.attrs).toEqual(attrs);
    expect(serializeDocument({ ...plain, doc: { ...plain.doc, attrs: { lang: null } } })).toBe(before);
    const published = profile === 'text' ? exported.TextSnapshotSchema : exported.BlocksSnapshotSchema;
    expect(Value.Check(published, tagged)).toBe(true);
    expect(Value.Check(exported.CoreSnapshotSchema, tagged)).toBe(true);
    for (const attrs of [{ lang: 'en us' }, { lang: '' }, { lang: 42 }, { lang: 'de', unexpected: true }, {}, null]) {
      const invalid = { ...tagged, doc: { ...tagged.doc, attrs } };
      expect(checkDocument(invalid)).toBe(false);
      expect(Value.Check(published, invalid)).toBe(false);
    }
  }
});
