// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import type { Static } from 'typebox/type';
import * as t from './schema-builders.ts';
import { mapDefinition, isSubjectMap, type SubjectMap } from './subject-maps.ts';
import type { DocumentNode } from './types.ts';

export const subjectDefinition = 'rezics.subject';
export const boardDefinition = 'rezics.board';
export const boardItemLimit = 200;

const closed = { additionalProperties: false };
const uuid = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const label = t.String({ maxLength: 120 });
const position = t.Optional(t.Integer({ minimum: 0, maximum: 100 }));
const previewStyle = t.Object(
  {
    mode: t.Optional(
      t.Union([
        t.Literal('text'),
        t.Literal('inline'),
        t.Literal('image'),
        t.Literal('tile'),
        t.Literal('row'),
        t.Literal('card'),
      ]),
    ),
    role: t.Optional(
      t.Union([
        t.Literal('avatar'),
        t.Literal('cover'),
        t.Literal('icon'),
        t.Literal('logo'),
        t.Literal('banner'),
        t.Literal('background'),
        t.Literal('gallery'),
      ]),
    ),
    ratio: t.Optional(
      t.Union([
        t.Literal('1:1'),
        t.Literal('5:7'),
        t.Literal('2:3'),
        t.Literal('4:3'),
        t.Literal('16:9'),
        t.Literal('3:1'),
      ]),
    ),
    size: t.Optional(t.Integer({ minimum: 24, maximum: 240 })),
    fit: t.Optional(t.Union([t.Literal('cover'), t.Literal('contain')])),
    x: position,
    y: position,
    zoom: t.Optional(t.Integer({ minimum: 100, maximum: 300 })),
    artworkStatement: t.Optional(uuid),
    upload: t.Optional(uuid),
  },
  closed,
);
const details = {
  label: t.Optional(label),
  note: t.Optional(t.String({ maxLength: 500 })),
  style: t.Optional(previewStyle),
};
const preview = t.Object({ subjectId: uuid, ...details }, closed);
const item = t.Object(
  {
    ...details,
    subjectId: t.Optional(uuid),
    key: t.String({ minLength: 1, maxLength: 64 }),
    cell: t.Integer({ minimum: -1, maximum: boardItemLimit - 1 }),
  },
  closed,
);
const board = t.Object(
  {
    kind: t.Union([t.Literal('tier'), t.Literal('ranking'), t.Literal('matrix'), t.Literal('grid')]),
    title: t.String({ maxLength: 160 }),
    rows: t.Array(label, { maxItems: 20 }),
    columns: t.Array(label, { maxItems: 10 }),
    slots: t.Array(label, { maxItems: boardItemLimit }),
    colors: t.Array(t.String({ pattern: '^#[a-fA-F0-9]{6}$' }), { maxItems: 20 }),
    items: t.Array(item, { maxItems: boardItemLimit }),
    style: previewStyle,
    gap: t.Integer({ minimum: 0, maximum: 24 }),
  },
  closed,
);

export { board as subjectBoardSchema, preview as subjectPreviewSchema };

export type PreviewStyle = Static<typeof previewStyle>;
export type SubjectPreview = Static<typeof preview>;
export type SubjectBoard = Static<typeof board>;
export type BoardItem = Static<typeof item>;
export type BoardLayoutKind = SubjectBoard['kind'];

function validSource(style?: PreviewStyle) {
  return !style?.upload || !style.artworkStatement;
}

export function isSubjectPreview(value: unknown): value is SubjectPreview {
  return Check(preview, value) && validSource((value as SubjectPreview).style);
}

export function isSubjectBoard(value: unknown): value is SubjectBoard {
  if (!Check(board, value)) return false;
  const b = value as SubjectBoard;
  if (b.style.artworkStatement || b.style.upload) return false;
  const count = b.kind === 'ranking' ? 1 : b.kind === 'tier' ? b.rows.length : b.rows.length * b.columns.length;
  if (!count || new Set(b.items.map((i) => i.key)).size !== b.items.length) return false;
  return b.items.every((i) => i.cell < count && validSource(i.style) && Boolean(i.subjectId || i.label?.trim()));
}

type NodeLike = { type: string; attrs?: Readonly<Record<string, unknown>> };
export function subjectExtension(node: NodeLike): SubjectBoard | SubjectPreview | SubjectMap | null {
  const a = node.attrs;
  if (a?.version !== '1') return null;
  if (a.definition === subjectDefinition && node.type === 'extensionInline' && isSubjectPreview(a.payload))
    return a.payload;
  if (a.definition === mapDefinition && node.type === 'extensionBlock' && isSubjectMap(a.payload)) return a.payload;
  if (a.definition === boardDefinition && node.type === 'extensionBlock' && isSubjectBoard(a.payload)) return a.payload;
  return null;
}

/** Only original Post attachments are local media. Catalogue art is resolved at read time. */
export function previewUploads(node: NodeLike): string[] {
  const data = subjectExtension(node);
  if (!data) return [];
  if ('markers' in data) return data.upload ? [data.upload] : [];
  return ('items' in data ? data.items : [data]).flatMap((i) => (i.style?.upload ? [i.style.upload] : []));
}

export function replacePreviewUploads(node: DocumentNode, replace: (id: string) => string | null): DocumentNode {
  const data = subjectExtension(node);
  if (!data) return node;
  if ('markers' in data) {
    const { upload, ...layout } = data;
    if (!upload) return node;
    const id = replace(upload);
    return { ...node, attrs: { ...node.attrs, payload: id ? { ...layout, upload: id } : layout } };
  }
  const transform = <T extends SubjectPreview | BoardItem>(entry: T) => {
    if (!entry.style?.upload) return entry;
    const { upload, ...style } = entry.style;
    const id = replace(upload);
    return { ...entry, style: id ? { ...style, upload: id } : style };
  };
  const payload = 'items' in data ? { ...data, items: data.items.map(transform) } : transform(data);
  return { ...node, attrs: { ...node.attrs, payload } };
}
