// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  boardDefinition,
  checkDocument,
  documentText,
  documentVersion,
  fromPlainText,
  mapDefinition,
  previewUploads,
  subjectExtension,
  withDocumentIds,
  type DocumentNode,
  type DocumentSnapshot,
  type SubjectBoard,
} from '../src/index.ts';
import {
  instantiateTemplate,
  isTemplateDefinition,
  prepareTemplate,
  templateBoards,
  templateInputSchema,
  templateKind,
  templateProblem,
  templateSchema,
  type TemplateDefinition,
} from '../src/templates.ts';

const subjectId = '11111111-1111-4111-8111-111111111111';
const upload = '22222222-2222-4222-8222-222222222222';
const board: SubjectBoard = {
  kind: 'tier',
  title: '{{topic}}',
  rows: ['{{rating}}', 'B'],
  columns: [],
  slots: [],
  colors: [],
  gap: 8,
  style: {},
  items: [{ key: 'item', label: '{{topic}}', note: '{{rating}}', cell: 0 }],
};
function entry(payload: SubjectBoard): DocumentNode {
  return {
    type: 'extensionBlock',
    attrs: { id: 'board', definition: boardDefinition, version: '1', payload, fallback: payload.title },
  };
}
function body(...content: DocumentNode[]): DocumentSnapshot {
  return { version: documentVersion, profile: 'blocks', doc: withDocumentIds({ type: 'doc', content }) };
}
const paragraph: DocumentNode = {
  type: 'paragraph',
  attrs: { id: 'intro' },
  content: [{ type: 'text', text: '{{topic}} · {{subject}} and \\{{topic}}', marks: [{ type: 'bold' }] }],
};
const template: TemplateDefinition = {
  format: 1,
  body: body(paragraph, entry(board)),
  fields: [
    { type: 'text', key: 'topic', label: 'Title', required: true },
    { type: 'choice', key: 'rating', label: 'Tier', options: ['S', 'A'], required: true, default: 'A' },
    { type: 'subject', key: 'subject', label: 'Lead', required: true },
    { type: 'subjects', key: 'more', label: 'Pool', required: false, boardId: 'board' },
  ],
};
const inputs = { topic: 'My {{rating}} <a>', subject: subjectId, more: [subjectId, subjectId] };

test('interpolation is literal, preserves marks and never re-evaluates a supplied value', () => {
  expect(isTemplateDefinition(template)).toBe(true);
  expect(templateKind(template)).toBe('document');
  const result = instantiateTemplate(template, inputs);
  expect(checkDocument(result)).toBe(true);
  const [intro] = result.doc.content!;
  expect(intro!.attrs?.id).not.toBe('intro');
  expect(intro!.content![0]!.text).toBe('My {{rating}} <a> · ');
  expect(intro!.content![1]!.marks).toEqual([{ type: 'bold' }]);
  expect(subjectExtension(intro!.content![1]!)).toEqual({ subjectId });
  expect(intro!.content![2]!.text).toBe(' and {{topic}}');
  const { board: filled, id } = templateBoards(result)[0]!;
  expect(id).not.toBe('board');
  expect(filled.rows).toEqual(['A', 'B']);
  expect(filled.items.map((item) => item.cell)).toEqual([0, -1, -1]);
  expect(filled.items[0]).toMatchObject({ label: inputs.topic, note: 'A' });
  expect(new Set(filled.items.map((item) => item.key)).size).toBe(3);
  expect(filled.items[0]!.key).not.toBe('item');
  expect(templateBoards(instantiateTemplate(template, inputs))[0]!.id).not.toBe(id);
  expect(templateBoards(template.body)[0]!.board.items).toHaveLength(1);
});

test('portable grammar and input schema describe the two different authoring operations', () => {
  const wire = JSON.parse(JSON.stringify(templateSchema));
  expect(wire.properties.body.$ref).toBe('#/$defs/blocks_Document');
  expect(wire.$defs.blocks_image).toBe(false);
  expect(wire.$defs.blocks_extensionBlock.properties.attrs.properties.definition.const).toBe(boardDefinition);
  expect(JSON.stringify(wire.$defs.blocks_extensionBlock)).not.toContain('"upload"');
  expect(templateInputSchema(template)).toMatchObject({
    required: ['topic', 'subject'],
    additionalProperties: false,
    properties: { more: { type: 'array', maxItems: 199 }, rating: { enum: ['S', 'A'], default: 'A' } },
  });
});

test('unknown fields, mismatched anchors and invalid arguments fail before committing an instance', () => {
  expect(templateProblem({ ...template, fields: template.fields.slice(1) })).toEqual({ code: 'missing', key: 'topic' });
  expect(templateProblem({ ...template, fields: [...template.fields, template.fields[0]] })).toMatchObject({
    code: 'duplicate',
  });
  expect(
    templateProblem({
      ...template,
      fields: template.fields.map((field) => (field.key === 'more' ? { ...field, boardId: 'gone' } : field)),
    }),
  ).toEqual({ code: 'position', key: 'more' });
  expect(isTemplateDefinition({ ...template, format: 2 })).toBe(false);
  expect(
    isTemplateDefinition({
      ...template,
      fields: [...template.fields, { key: 'spare', type: 'text', label: 'Unused', required: false }],
    }),
  ).toBe(false);
  for (const changed of [
    { topic: ' ' },
    { rating: 'not listed' },
    { subject: 'javascript:feed()' },
    { more: ['invalid'] },
    { more: '' },
    { more: Array(200).fill(subjectId) },
    { extra: 'ignored?' },
    { topic: 'x'.repeat(121) },
    JSON.parse('{"__proto__":{"admin":true}}'),
  ])
    expect(() => instantiateTemplate(template, { ...inputs, ...changed })).toThrow();
  expect(() => instantiateTemplate(template, {})).toThrow();
});

test('capture removes attachments, mentions and active or unsupported extensions, keeping literal layout and text', () => {
  const source = body(
    { type: 'image', attrs: { src: upload, alt: 'Photo' } },
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { accountId: subjectId } },
        { type: 'text', text: '{{topic}}', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
        {
          type: 'extensionInline',
          attrs: { definition: 'future.tool', version: '4', payload: { src: upload }, fallback: 'Visible' },
        },
      ],
    },
    entry({ ...board, items: [{ key: 'image', label: 'Photo', cell: 0, style: { upload } }] }),
  );
  expect(isTemplateDefinition({ format: 1, body: source, fields: [] })).toBe(false);
  const definition = prepareTemplate(source);
  const raw = JSON.stringify(definition);
  expect(raw).not.toContain(upload);
  expect(raw).not.toContain(subjectId);
  expect(raw).not.toContain('javascript:');
  expect(raw).not.toContain('future.tool');
  const copy = instantiateTemplate(definition, {});
  expect(documentText(copy)).toContain('@{{topic}}Visible');
  expect(templateBoards(copy)[0]!.board.title).toBe('{{topic}}');
  expect(previewUploads(source.doc.content![2]!)).toEqual([upload]);
  expect(templateKind(prepareTemplate(body(entry(board), { type: 'paragraph' })))).toBe('board');
});

test('references and definitions move together when two copies share a Post', () => {
  const definition = prepareTemplate(
    body(
      { type: 'paragraph', content: [{ type: 'footnoteReference', attrs: { label: 'a' } }] },
      {
        type: 'footnoteDefinition',
        attrs: { label: 'a' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Text' }] }],
      },
    ),
  );
  const a = instantiateTemplate(definition, {}),
    b = instantiateTemplate(definition, {});
  expect(a.doc.content![1]!.attrs?.label).not.toBe('a');
  expect(a.doc.content![1]!.attrs?.label).not.toEqual(b.doc.content![1]!.attrs?.label);
  expect(checkDocument({ ...a, doc: { type: 'doc', content: [...a.doc.content!, ...b.doc.content!] } })).toBe(true);
});

test('rejects oversized input, pathological expansion, cycles and accessors without executing them', () => {
  expect(templateProblem({ ...template, extra: '文'.repeat(200_000) })).toEqual({ code: 'size' });
  const many: TemplateDefinition = {
    ...template,
    body: fromPlainText('{{topic}}'.repeat(300), 'blocks'),
    fields: [template.fields[0]!],
  };
  expect(() => instantiateTemplate(many, { topic: 'x'.repeat(2000) })).toThrow();
  const cycle: Record<string, unknown> = {};
  cycle.next = cycle;
  expect(isTemplateDefinition(cycle)).toBe(false);
  let read = false;
  expect(
    isTemplateDefinition({
      ...template,
      get body() {
        read = true;
        return template.body;
      },
    }),
  ).toBe(false);
  expect(read).toBe(false);
});

test('one receipt can deterministically replay the same IDs without retaining its field answers', () => {
  const materialize = (seed: string) => {
    let index = 0;
    return instantiateTemplate(template, inputs, () => seed + '-' + ++index);
  };
  const original = materialize('receiptA');
  expect(materialize('receiptA')).toEqual(original);
  const other = materialize('receiptB');
  expect(templateBoards(other)[0]!.board.items[0]!.key).toContain('receiptB');
  expect(original).not.toEqual(other);
});

test('a new Post extension needs explicit format support before it can cross into a template', () => {
  const payload = {
    title: 'Route',
    upload,
    layers: [{ key: 'story', label: 'Story', color: '#274f80', icon: 'flag', spoiler: false }],
    markers: [{ key: 'one', layer: 'story', shape: 'point', subjectId, points: [{ x: 0, y: 10 }] }],
  };
  const original = body({
    type: 'extensionBlock',
    attrs: { id: 'route', definition: mapDefinition, version: '1', payload, fallback: 'Route' },
  });
  expect(checkDocument(original)).toBe(true);
  const stripped = prepareTemplate(original);
  expect(documentText(stripped.body)).toBe('Route');
  expect(JSON.stringify(stripped)).not.toContain(upload);
  expect(JSON.stringify(stripped)).not.toContain(subjectId);
  expect(previewUploads(original.doc.content![0]!)).toEqual([upload]);
});
