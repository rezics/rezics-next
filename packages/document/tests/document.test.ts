// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { TableMap } from 'prosemirror-tables';
import {
  checkDocument,
  countDocumentText,
  documentPhotoAlts,
  documentParagraphs,
  documentText,
  documentTextOutsideSpoilers,
  documentVersion,
  fromMarkdown,
  fromPlainText,
  hasDocumentContent,
  normalizeDocument,
  parseDocument,
  parseCanonicalStoredDocument,
  parseStoredDocument,
  serializeDocument,
  schemaForProfile,
  withDocumentIds,
  type DocumentNode,
  type DocumentSnapshot,
} from '../src/index.ts';
import { DOCUMENT_TABLE_MAP_CELL_BUDGET, tableMapFitsBudget } from '../src/table-map-budget.ts';

const paragraph = (id: string, text: string): DocumentNode => ({
  type: 'paragraph',
  attrs: { id },
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});
const snapshot = (content: DocumentNode[], profile: 'text' | 'blocks' = 'blocks'): DocumentSnapshot => ({
  version: documentVersion,
  profile,
  doc: { type: 'doc', content },
});

function expectDOMBlockRoundTrip(value: DocumentSnapshot): void {
  const schema = schemaForProfile(value.profile);
  schema.nodeFromJSON(value.doc).descendants((node) => {
    if (!node.type.spec.parseDOM || !('id' in node.attrs)) return;
    const original = node.type.create({ ...node.attrs, lang: 'ar', dir: 'rtl' }, node.content, node.marks);
    const [tag, attrs] = node.type.spec.toDOM!(original) as [string, Record<string, unknown>];
    const rule = node.type.spec.parseDOM.find((rule) => rule.tag.split('[')[0] === tag)!;
    const restored = rule.getAttrs!({
      getAttribute: (name: string) => (attrs[name] == null ? null : String(attrs[name])),
    } as unknown as HTMLElement);
    expect(restored).not.toBe(false);
    expect(node.type.create(restored || null, node.content, node.marks).eq(original)).toBe(true);
  });
}

test('ordinary DOM tags retain identity, language and custom attributes in both profiles', () => {
  for (const profile of ['text', 'blocks'] as const) {
    expectDOMBlockRoundTrip(
      fromMarkdown(
        '# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six\n\n> Quoted\n\n3. Item\n   - Nested\n\n```\ncode\n```\n\n---',
        profile,
      ),
    );
    const schema = schemaForProfile(profile);
    expect(schema.nodes.codeBlock!.spec.parseDOM![0]).toMatchObject({ tag: 'pre', preserveWhitespace: 'full' });
    expect(
      schema.nodes.paragraph!.spec.parseDOM![0]!.getAttrs!({ getAttribute: () => null } as unknown as HTMLElement),
    ).toEqual({ id: null, lang: null, dir: null });
  }
});

test('image content attributes and author concealment round-trip', () => {
  const image = {
    type: 'image',
    attrs: { id: 'occurrence', src: '/media/image', alt: 'image', title: null, width: 20, height: 10, conceal: true },
  };
  const document = normalizeDocument(snapshot([image]));
  expect(document.doc.content![0]!.attrs).toMatchObject(image.attrs);
  expect(parseDocument(JSON.parse(serializeDocument(document)))).toEqual(document);
  expect(checkDocument(snapshot([{ ...image, attrs: { ...image.attrs, nsfw: true } }]))).toBe(false);
  expect(checkDocument(snapshot([{ ...image, attrs: { ...image.attrs, conceal: 'yes' } }]))).toBe(false);
});

test('footnote references resolve to editable definitions in both snapshot profiles', () => {
  for (const profile of ['text', 'blocks'] as const) {
    const value = snapshot(
      [
        {
          type: 'paragraph',
          attrs: { id: 'body' },
          content: [
            { type: 'text', text: 'Read ' },
            { type: 'footnoteReference', attrs: { label: 'Source-1' } },
          ],
        },
        {
          type: 'footnoteDefinition',
          attrs: { id: 'definition', label: 'Source-1' },
          content: [paragraph('note-body', 'Supplied source')],
        },
      ],
      profile,
    );
    expect(checkDocument(value)).toBe(true);
    const normalized = normalizeDocument(value);
    const definition = normalized.doc.content?.[1]!;
    const edited = normalizeDocument(snapshot([paragraph('body', 'Edited reading'), definition], profile));
    expect(edited.doc.content?.[1]?.attrs).toMatchObject({ id: 'definition', label: 'Source-1' });
    expect(parseDocument(JSON.parse(serializeDocument(edited)))).toEqual(edited);
  }

  expect(
    checkDocument(
      snapshot([
        {
          type: 'paragraph',
          attrs: { id: 'body' },
          content: [{ type: 'footnoteReference', attrs: { label: 'Missing' } }],
        },
      ]),
    ),
  ).toBe(false);

  const reference = {
    type: 'paragraph',
    attrs: { id: 'body' },
    content: [{ type: 'footnoteReference', attrs: { label: 'source' } }],
  } satisfies DocumentNode;
  const definition = {
    type: 'footnoteDefinition',
    attrs: { id: 'definition', label: 'source' },
    content: [paragraph('note', 'Source')],
  } satisfies DocumentNode;
  expect(
    checkDocument(snapshot([reference, definition, { ...definition, attrs: { id: 'duplicate', label: 'source' } }])),
  ).toBe(false);
  expect(
    checkDocument(
      snapshot([
        reference,
        {
          ...definition,
          content: [
            paragraph('note', ''),
            {
              type: 'paragraph',
              attrs: { id: 'nested-reference' },
              content: [{ type: 'footnoteReference', attrs: { label: 'source' } }],
            },
          ],
        },
      ]),
    ),
  ).toBe(false);
});

test('footnote definition DOM attributes and formatted body survive both schemas', () => {
  for (const profile of ['text', 'blocks'] as const) {
    const schema = schemaForProfile(profile);
    const domAttrs: Record<string, string> = {
      'data-block-id': 'definition',
      'data-footnote-definition': 'Source:1',
      lang: 'zh-Hant',
      dir: 'rtl',
    };
    const attrs = schema.nodes.footnoteDefinition!.spec.parseDOM![0]!.getAttrs!({
      getAttribute: (name: string) => domAttrs[name] ?? null,
    } as unknown as HTMLElement);
    const body = schema.nodes.paragraph!.create(
      { id: 'body' },
      schema.text('Formatted body', [schema.marks.bold!.create()]),
    );
    const definition = schema.nodes
      .footnoteDefinition!.create(attrs === false ? null : attrs, body)
      .toJSON() as DocumentNode;
    const document = normalizeDocument(snapshot([definition], profile));
    expectDOMBlockRoundTrip(document);
    const preserved = document.doc.content?.[0];

    expect(preserved?.attrs).toMatchObject({
      id: 'definition',
      label: 'Source:1',
      lang: 'zh-Hant',
      dir: 'rtl',
    });
    expect(preserved?.content?.[0]?.content?.[0]?.marks?.[0]?.type).toBe('bold');
    expect(parseDocument(JSON.parse(serializeDocument(document)))).toEqual(document);
  }
});

test('Text counts join only internal apostrophes and flag scripts requiring segmentation', () => {
  expect(countDocumentText("l’eau don't A''B '90s")).toEqual({ characters: 18, runs: 5, needsSegmentation: false });
  expect(countDocumentText('  \n ')).toEqual({ characters: 0, runs: 0, needsSegmentation: false });
  expect(countDocumentText('春 风\n又绿🌱！')).toMatchObject({ characters: 6, needsSegmentation: true });
  for (const sample of ['カナ', 'かな', 'ไทย', 'ລາວ', 'ខ្មែរ', 'မြန်မာ', 'བོད']) {
    expect(countDocumentText('A ' + sample).needsSegmentation).toBe(true);
  }
});

test('plain text import preserves paragraphs, trailing newline and empty draft', () => {
  const imported = fromPlainText('漢字😀\r\n\r\nlast\n');
  expect(documentText(imported)).toBe('漢字😀\n\nlast\n');
  expect(documentParagraphs(imported).map((p) => p.text)).toEqual(['漢字😀', '', 'last', '']);
  expect(new Set(documentParagraphs(imported).map((p) => p.id)).size).toBe(4);
  expect(hasDocumentContent(fromPlainText(' \n'))).toBe(false);
  expect(checkDocument(fromPlainText(''))).toBe(true);
});

test('rich markup, ruby, nested lists and table cells retain IDs and base text', () => {
  const value = snapshot([
    {
      type: 'heading',
      attrs: { id: 'heading', level: 2, lang: 'zh-Hant-TW', dir: 'ltr' },
      content: [
        {
          type: 'ruby',
          attrs: { rt: 'ㄏㄢˋ', position: 'inter-character', lang: 'zh-Hant' },
          content: [{ type: 'text', text: '漢', marks: [{ type: 'bold' }] }],
        },
        {
          type: 'text',
          text: '字😀',
          marks: [
            { type: 'link', attrs: { href: '/work' } },
            { type: 'textEmphasis', attrs: { shape: 'sesame', fill: 'filled', position: 'over' } },
          ],
        },
      ],
    },
    {
      type: 'bulletList',
      attrs: { id: 'list' },
      content: [
        {
          type: 'listItem',
          attrs: { id: 'item' },
          content: [
            paragraph('listed', '一'),
            { type: 'blockquote', attrs: { id: 'quote' }, content: [paragraph('quoted', '二')] },
          ],
        },
      ],
    },
    {
      type: 'table',
      attrs: { id: 'table' },
      content: [
        {
          type: 'tableRow',
          attrs: { id: 'row' },
          content: [
            {
              type: 'tableHeader',
              attrs: { id: 'cell-1', colspan: 2, colwidth: [120, 160] },
              content: [paragraph('cell-p-1', 'A')],
            },
            { type: 'tableCell', attrs: { id: 'cell-2' }, content: [paragraph('cell-p-2', 'B')] },
          ],
        },
      ],
    },
  ]);
  expect(parseDocument(value)).toBe(value);
  const normalized = normalizeDocument(value);
  expectDOMBlockRoundTrip(normalized);
  expect(documentText(normalized)).toBe('漢字😀\n一\n二\nA\nB');
  expect(documentParagraphs(normalized)[0]).toEqual({ id: 'heading', text: '漢字😀' });
  expect(parseStoredDocument(serializeDocument(normalized))).toEqual(normalized);
  expect(checkDocument({ ...value, profile: 'text' })).toBe(false);
});

test('canonical storage reuses only validated exact text and checks cold and changed inputs', () => {
  const text = serializeDocument(fromPlainText('作品 🎵'));
  for (let i = 0; i < 10; i++) serializeDocument(fromPlainText(String(i)));
  const cold = parseCanonicalStoredDocument(text);
  expect(cold).not.toBeNull();
  expect(Object.isFrozen(cold!.doc.content![0])).toBe(true);
  expect(parseCanonicalStoredDocument(text)).toBe(cold);
  expect(serializeDocument(cold!)).toBe(text);
  expect(parseCanonicalStoredDocument(' ' + text)).toBeNull();
  expect(parseCanonicalStoredDocument(text.replace('paragraph', 'unknownNode'))).toBeNull();
  expect(parseCanonicalStoredDocument('{')).toBeNull();
});

test('opaque components preserve arbitrary JSON and count as content without text', () => {
  const payload = {
    $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
    data: { values: [{ x: 2 }] },
    exact: ['  字\n  ', false, null],
    future: { nested: [3, 2, 1] },
  };
  const value = snapshot([
    {
      type: 'extensionBlock',
      attrs: {
        id: 'component',
        definition: 'https://example.test/vega-lite',
        version: '1',
        payload,
        fallback: '',
      },
    },
  ]);
  expect(hasDocumentContent(value)).toBe(true);
  expect(documentText(value)).toBe('');
  const result = parseStoredDocument(serializeDocument(value));
  expect(result?.doc.content?.[0]?.attrs?.payload).toEqual(payload);
  expect(checkDocument({ ...value, profile: 'text' })).toBe(false);
});

test('strict ingress rejects unknown attrs, duplicate IDs, invalid nesting and lossy JSON values', () => {
  const p = paragraph('same', 'x');
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  const extension = (payload: unknown) =>
    snapshot([
      {
        type: 'extensionBlock',
        attrs: {
          id: 'component',
          definition: 'example',
          version: '1',
          fallback: 'future',
          payload,
        },
      } as DocumentNode,
    ]);
  for (const invalid of [
    snapshot([p, p]),
    snapshot([{ ...p, attrs: { id: 'p', unknown: 'would be lost' } }]),
    snapshot([{ type: 'paragraph', content: [{ type: 'text', text: 'missing id' }] }]),
    snapshot([{ type: 'listItem', attrs: { id: 'item' }, content: [p] }]),
    snapshot([{ type: 'heading', attrs: { id: 'h', level: 7 } }]),
    snapshot([
      {
        ...p,
        content: [{ type: 'text', text: 'x', marks: [{ type: 'bold', attrs: { unknown: true } }] }],
      },
    ]),
    snapshot([{ type: 'unknown', attrs: { id: 'u' } }]),
    extension(undefined),
    extension(NaN),
    extension(cycle),
    extension(new Date()),
    extension([1, , 3]),
  ]) {
    expect(checkDocument(invalid)).toBe(false);
    expect(() => parseDocument(invalid)).toThrow(TypeError);
  }
});

test('invalid table spans are rejected and extension payload IDs are not document IDs', () => {
  const cell = (id: string, colspan = 1): DocumentNode => ({
    type: 'tableCell',
    attrs: { id, colspan },
    content: [paragraph(`${id}-p`, id)],
  });
  const row = (id: string, cells: DocumentNode[]): DocumentNode => ({
    type: 'tableRow',
    attrs: { id },
    content: cells,
  });
  expect(
    checkDocument(
      snapshot([
        {
          type: 'table',
          attrs: { id: 'table' },
          content: [row('r1', [cell('a', 2)]), row('r2', [cell('b')])],
        },
      ]),
    ),
  ).toBe(false);
  expect(
    checkDocument(
      snapshot([
        {
          type: 'table',
          attrs: { id: 'table' },
          content: [row('r1', [cell('a', 2)]), row('r2', [cell('b'), cell('c')])],
        },
      ]),
    ),
  ).toBe(true);
});

test('table map preflight bounds expanded grids and retains ordinary merged cells', () => {
  const cell = (id: string, colspan = 1, rowspan = 1): DocumentNode => ({
    type: 'tableCell',
    attrs: { id, colspan, rowspan },
    content: [paragraph(`${id}-p`, id)],
  });
  const row = (id: string, cells: DocumentNode[]): DocumentNode => ({
    type: 'tableRow',
    attrs: { id },
    content: cells,
  });
  const table = (rows: DocumentNode[]): DocumentNode => ({ type: 'table', attrs: { id: 'table' }, content: rows });

  const merged = table([row('r1', [cell('a', 1, 2), cell('b')]), row('r2', [cell('c')])]);
  expect(checkDocument(snapshot([merged]))).toBe(true);
  const normalizedMerged = normalizeDocument(snapshot([merged]));
  const storedMerged = parseStoredDocument(serializeDocument(normalizedMerged));
  expect(storedMerged).toEqual(normalizedMerged);
  expect(
    storedMerged?.doc.content?.[0]?.content?.map((row) =>
      row.content?.map((cell) => [cell.attrs?.id, cell.content?.[0]?.attrs?.id]),
    ),
  ).toEqual([
    [
      ['a', 'a-p'],
      ['b', 'b-p'],
    ],
    [['c', 'c-p']],
  ]);

  const small = table([row('r1', [cell('a', 2)]), row('r2', [cell('b')])]);
  expect(tableMapFitsBudget(small, 4)).toBe(true);
  expect(tableMapFitsBudget(small, 3)).toBe(false);

  const overflowingSum = table([row('r1', [cell('a', Number.MAX_SAFE_INTEGER), cell('b')])]);
  expect(tableMapFitsBudget(overflowingSum, Number.MAX_SAFE_INTEGER)).toBe(false);
  const halfSafeInteger = Math.floor(Number.MAX_SAFE_INTEGER / 2) + 1;
  const overflowingProduct = table([row('r1', [cell('a', halfSafeInteger)]), row('r2', [cell('b')])]);
  expect(tableMapFitsBudget(overflowingProduct, Number.MAX_SAFE_INTEGER)).toBe(false);

  const atCap = table(Array.from({ length: 256 }, (_, index) => row(`cap-row-${index}`, [cell(`cap-${index}`, 256)])));
  expect(tableMapFitsBudget(atCap, DOCUMENT_TABLE_MAP_CELL_BUDGET)).toBe(true);
  expect(tableMapFitsBudget(atCap, DOCUMENT_TABLE_MAP_CELL_BUDGET - 1)).toBe(false);

  const overlongRowspan = table([row('r1', [cell('a', 1, 2)])]);
  expect(tableMapFitsBudget(overlongRowspan, DOCUMENT_TABLE_MAP_CELL_BUDGET)).toBe(false);
  expect(checkDocument(snapshot([overlongRowspan]))).toBe(false);

  const beyondProfileBudget = table([row('r1', [cell('wide', DOCUMENT_TABLE_MAP_CELL_BUDGET + 1)])]);
  expect(checkDocument(snapshot([beyondProfileBudget]))).toBe(false);
});

test('a 200 by 2 authored table round-trips within the real map budget', () => {
  const rows = Array.from({ length: 200 }, (_, rowIndex) => ({
    type: 'tableRow',
    attrs: { id: `row-${rowIndex}` },
    content: Array.from({ length: 2 }, (_, columnIndex) => ({
      type: 'tableCell',
      attrs: { id: `cell-${rowIndex}-${columnIndex}` },
      content: [paragraph(`paragraph-${rowIndex}-${columnIndex}`, `row ${rowIndex}, column ${columnIndex}`)],
    })),
  })) satisfies DocumentNode[];
  const authored = snapshot([{ type: 'table', attrs: { id: 'wide-table' }, content: rows }]);
  expect(parseDocument(authored)).toBe(authored);

  const normalized = normalizeDocument(authored);
  const roundTrip = parseStoredDocument(serializeDocument(normalized));
  expect(roundTrip).toEqual(normalized);
  expect(roundTrip?.doc.content?.[0]?.content?.[199]?.content?.[1]?.attrs?.id).toBe('cell-199-1');

  const tableNode = schemaForProfile('blocks').nodeFromJSON(normalized.doc).firstChild!;
  const map = TableMap.get(tableNode);
  expect(map.width).toBe(2);
  expect(map.height).toBe(200);
  expect(map.map).toHaveLength(400);
  expect(map.problems).toBeNull();
});

test('normalization merges adjacent matching text and serialization is key-order independent', () => {
  const a = snapshot([
    {
      type: 'paragraph',
      attrs: { id: 'p', lang: null },
      content: [
        { type: 'text', text: 'A', marks: [{ type: 'bold' }] },
        { type: 'text', text: 'B', marks: [{ type: 'bold' }] },
      ],
    },
  ]);
  const b = snapshot([
    {
      type: 'paragraph',
      attrs: { lang: null, id: 'p' },
      content: [{ type: 'text', text: 'AB', marks: [{ type: 'bold' }] }],
    },
  ]);
  expect(serializeDocument(a)).toBe(serializeDocument(b));
  expect(normalizeDocument(a).doc.content?.[0]?.content).toHaveLength(1);
});

test('editor ID repair preserves existing unique units and does not mutate source', () => {
  const doc = {
    type: 'doc',
    content: [paragraph('old', 'A'), paragraph('old', 'B'), { type: 'paragraph' }],
  };
  let id = 0;
  const repaired = withDocumentIds(doc, () => `new-${++id}`);
  expect(repaired.content?.map((p) => p.attrs?.id)).toEqual(['old', 'new-1', 'new-2']);
  expect(doc.content[1]!.attrs?.id).toBe('old');
  expect(checkDocument({ version: documentVersion, profile: 'text', doc: repaired })).toBe(true);
  expect(parseStoredDocument('{"type":"paragraph","text":"authored JSON"}')).toBeNull();
});

test('moving existing document units retains their IDs while a copied unit gets a fresh ID', () => {
  const first = paragraph('first', 'First unit');
  const second = paragraph('second', 'Second unit');
  const copiedFirst = structuredClone(first);
  const moved = withDocumentIds({ type: 'doc', content: [second, first, copiedFirst] }, () => 'copied-first');

  expect(moved.content?.map((unit) => unit.attrs?.id)).toEqual(['second', 'first', 'copied-first']);
  expect(checkDocument({ version: documentVersion, profile: 'blocks', doc: moved })).toBe(true);
});

test('CommonMark import retains marks, ordered list starts and promotes images without losing surrounding text', () => {
  const result = fromMarkdown(
    '# Heading\n\n**strong** and [link](/work)\n\n3. third\n4. fourth\n\nBefore ![alt](/image.png) after\n\n```ts\nconst x = 1;\n```',
  );
  expect(documentText(result)).toBe('Heading\nstrong and link\nthird\nfourth\nBefore \nalt\n after\nconst x = 1;');
  const ordered = result.doc.content?.find((node) => node.type === 'orderedList');
  expect(ordered?.attrs?.start).toBe(3);
  const image = result.doc.content?.find((node) => node.type === 'image');
  expect(image?.attrs?.src).toBe('/image.png');
  expect(checkDocument(result)).toBe(true);
  expect(documentText(fromMarkdown('<script>literal</script>'))).toBe('<script>literal</script>');
  expect(() => fromMarkdown('![alt](/image.png)', 'text')).toThrow(TypeError);
});

test('Markdown footnotes keep formatted definitions in both profiles and leave fenced examples untouched', () => {
  const label = 'Source:Release-1';
  const markdown = [
    `Read this[^${label}]. See it again[^${label}].`,
    '',
    `[^${label}]: **Published findings**`,
    '    Continued detail.',
    '',
    '```md',
    '[^literal]: example',
    '```',
  ].join('\n');
  for (const profile of ['text', 'blocks'] as const) {
    const imported = fromMarkdown(markdown, profile);
    const definition = imported.doc.content?.find((node) => node.type === 'footnoteDefinition');
    const references = imported.doc.content
      ?.find((node) => node.type === 'paragraph')
      ?.content?.filter((node) => node.type === 'footnoteReference');
    const emphasized = definition?.content?.[0]?.content?.find((node) => node.text === 'Published findings');
    const example = imported.doc.content?.find((node) => node.type === 'codeBlock');

    expect(checkDocument(imported)).toBe(true);
    expect(references?.map((node) => node.attrs?.label)).toEqual([label, label]);
    expect(definition?.attrs?.label).toBe(label);
    expect(
      definition?.content?.[0]?.content
        ?.map((node) => node.text)
        .filter(Boolean)
        .join(''),
    ).toContain('Continued detail.');
    expect(emphasized?.marks?.map((mark) => mark.type)).toContain('bold');
    expect(example?.content?.[0]?.text).toContain('[^literal]: example');
    expect(parseDocument(JSON.parse(serializeDocument(imported)))).toEqual(imported);
  }
  expect(() => fromMarkdown('Read this[^missing].')).toThrow(TypeError);
});

test('legacy inline spoilers retain concealment and inner formatting without interpreting code markers', () => {
  const result = fromMarkdown('>!**ending**!<\n\nBefore >![secret](/work)!< after\n\n`>!literal!<`');
  expect(documentText(result)).toBe('ending\nBefore secret after\n>!literal!<');
  const headingText = result.doc.content?.[0]?.content?.[0];
  expect(headingText?.marks?.map((mark) => mark.type)).toEqual(['bold', 'spoiler']);
  expect(
    result.doc.content?.[1]?.content?.find((node) => node.text === 'secret')?.marks?.map((mark) => mark.type),
  ).toEqual(['spoiler', 'link']);
  expect(result.doc.content?.[2]?.content?.[0]?.marks).toEqual([{ type: 'code' }]);
});

test('document matching text omits spoilers and never joins across a concealed run', () => {
  const result = fromMarkdown('A **visible** phrase >!concealed!< remains visible\n\nA new paragraph');
  expect(documentTextOutsideSpoilers(result)).toEqual(['A visible phrase ', ' remains visible', 'A new paragraph']);
});

test('editing work is proportional to the edit: unchanged normalized blocks are reused, not rechecked', () => {
  const blocks = Array.from({ length: 50 }, (_, index) => paragraph(`p${index}`, `Line ${index}`));
  const first = normalizeDocument(snapshot(blocks));
  expect(Object.isFrozen(first)).toBe(true);
  expect(Object.isFrozen(first.doc.content![0])).toBe(true);
  expect(normalizeDocument(first)).toBe(first);
  expect(() => {
    (first.doc.content as DocumentNode[]).push(paragraph('late', 'mutation'));
  }).toThrow();

  // A keystroke changes one block; the other 49 keep their identity in the next snapshot.
  const edited = [...first.doc.content!];
  edited[7] = paragraph('p7', 'Line 7, edited');
  const second = normalizeDocument(snapshot(edited));
  expect(second.doc.content![6]).toBe(first.doc.content![6]);
  expect(second.doc.content![7]).not.toBe(first.doc.content![7]);
  expect(documentText(second).split('\n')[7]).toBe('Line 7, edited');

  // Reused blocks still take part in the checks that span the document.
  const duplicated = [...first.doc.content!, first.doc.content![0]!];
  expect(checkDocument(snapshot(duplicated))).toBe(false);
  const table = normalizeDocument(
    snapshot([
      {
        type: 'table',
        attrs: { id: 't' },
        content: [
          {
            type: 'tableRow',
            attrs: { id: 'r' },
            content: [{ type: 'tableCell', attrs: { id: 'c' }, content: [paragraph('cp', 'cell')] }],
          },
        ],
      },
    ]),
  );
  expect(checkDocument(snapshot([...table.doc.content!], 'text'))).toBe(false);
});

test('serialization is canonical JSON of the normalized snapshot, and its text reads back without parsing', async () => {
  const canonicalize = (await import('canonicalize')).default;
  const value = snapshot([paragraph('a', 'ä "quoted" \\ 😀'), { type: 'horizontalRule', attrs: { id: 'h' } }]);
  const text = serializeDocument(value);
  expect(text).toBe(canonicalize(normalizeDocument(value))!);
  expect(parseStoredDocument(text)).toBe(normalizeDocument(parseStoredDocument(text)!));
  expect(parseStoredDocument(JSON.stringify(JSON.parse(text)))).toEqual(normalizeDocument(value));
});

test('the runtime node checker accepts exactly what the published schema accepts', async () => {
  const { Compile } = await import('typebox/compile');
  const { DocumentSnapshotSchema, topLevelNodeNames, wireNodeChecker } = await import('../src/snapshot.ts');
  const compiledSchema = Compile(DocumentSnapshotSchema);
  const rich: DocumentNode[] = [
    {
      type: 'heading',
      attrs: { id: 'h', level: 2 },
      content: [{ type: 'text', text: 'Title', marks: [{ type: 'bold' }] }],
    },
    {
      type: 'paragraph',
      attrs: { id: 'p', lang: 'ja', dir: 'ltr' },
      content: [
        { type: 'ruby', attrs: { rt: 'かん', position: 'over' }, content: [{ type: 'text', text: '漢' }] },
        { type: 'text', text: 'link', marks: [{ type: 'link', attrs: { href: 'https://example.test/' } }] },
        { type: 'hardBreak' },
      ],
    },
    {
      type: 'bulletList',
      attrs: { id: 'l' },
      content: [{ type: 'listItem', attrs: { id: 'li' }, content: [paragraph('lp', 'item')] }],
    },
    { type: 'blockquote', attrs: { id: 'q' }, content: [paragraph('qp', 'quoted')] },
    { type: 'codeBlock', attrs: { id: 'c' }, content: [{ type: 'text', text: 'x = 1' }] },
    {
      type: 'table',
      attrs: { id: 't' },
      content: [
        {
          type: 'tableRow',
          attrs: { id: 'r' },
          content: [{ type: 'tableCell', attrs: { id: 'tc' }, content: [paragraph('tp', 'cell')] }],
        },
      ],
    },
    { type: 'horizontalRule', attrs: { id: 'hr' } },
  ];
  const mutations: ((node: Record<string, unknown>) => void)[] = [
    (node) => {
      delete node.attrs;
    },
    (node) => {
      node.attrs = { ...(node.attrs as object), unknown: true };
    },
    (node) => {
      node.extra = 1;
    },
    (node) => {
      node.type = 'unknownType';
    },
    (node) => {
      node.content = [];
    },
    (node) => {
      node.content = [{ type: 'text', text: '' }];
    },
    (node) => {
      node.content = [{ type: 'paragraph', attrs: { id: 'n' } }];
    },
    (node) => {
      node.marks = [{ type: 'bold' }];
    },
    (node) => {
      node.marks = [{ type: 'noSuchMark' }];
    },
    (node) => {
      node.text = 'loose text';
    },
    (node) => {
      node.attrs = { ...(node.attrs as object), level: 9 };
    },
  ];
  const walk = (node: DocumentNode, path: number[] = []): number[][] => [
    path,
    ...(node.content ?? []).flatMap((child, index) => walk(child, [...path, index])),
  ];
  let compared = 0;
  for (const profile of ['text', 'blocks'] as const) {
    const check = wireNodeChecker(profile);
    const top = topLevelNodeNames(profile);
    const runtime = (value: DocumentSnapshot) =>
      (value.doc.content ?? []).length > 0 && value.doc.content!.every((block) => top.has(block.type) && check(block));
    const doc = { type: 'doc', content: rich } as DocumentNode;
    for (const path of walk(doc).filter((path) => path.length)) {
      for (const mutate of mutations) {
        const copy = structuredClone(doc);
        let target = copy;
        for (const index of path) target = target.content![index]!;
        mutate(target as unknown as Record<string, unknown>);
        const value = snapshot(copy.content!, profile);
        const compiledResult = compiledSchema.Check(value);
        expect(runtime(value)).toBe(compiledResult);
        compared++;
      }
    }
    const unmutated = snapshot(rich, profile);
    const compiledResult = compiledSchema.Check(unmutated);
    expect(runtime(unmutated)).toBe(compiledResult);
  }
  expect(compared).toBeGreaterThan(300);
  // The reference is the published schema compiled once.
}, 15_000);

test('photo previews retain the first visible document occurrence and omit spoiler subtrees', () => {
  const image = (src: string, alt: string): DocumentNode => ({ type: 'image', attrs: { src, alt } });
  const doc: DocumentNode = {
    type: 'doc',
    content: [
      {
        type: 'blockquote',
        marks: [{ type: 'spoiler' }],
        content: [image('b', 'Hidden view'), image('a', 'Hidden detail')],
      },
      image('a', 'Visible detail'),
      image('c', 'Third view'),
      image('a', 'Duplicate'),
    ],
  };
  expect([...documentPhotoAlts(doc, false)]).toEqual([
    ['a', 'Visible detail'],
    ['c', 'Third view'],
  ]);
  expect([...documentPhotoAlts(doc, true)]).toEqual([
    ['b', 'Hidden view'],
    ['a', 'Hidden detail'],
    ['c', 'Third view'],
  ]);
});
