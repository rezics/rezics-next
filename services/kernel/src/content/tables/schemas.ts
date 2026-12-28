import {
  capacity,
  format,
  keys,
  lengths,
  maxOptions,
  maxViews,
  stages,
  tableNameLimit,
  type ResearchTable,
} from '@rezics/definitions/research-table';
import { Type as t } from 'typebox';
import { memoizedValue } from '../../memoized.ts';
import { KnowledgeIdSchema as uuid } from '../knowledge-schemas.ts';

export function tableSchemas() {
  return memoizedValue(tableSchemas, buildTableSchemas);
}

function buildTableSchemas() {
  // Closed OpenAPI projection. Records, definitions, answers and views are bound together by
  // the shared v1 reader before storage. Nothing in this projection admits a linked notebook.
  const closed = { additionalProperties: false };
  const serial = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
  const label = t.String({ minLength: 1, maxLength: lengths.name });
  const field = { name: label, key: t.Enum(keys) };
  const property = t.Union([
    t.Object({ ...field, type: t.Literal('text') }, closed),
    t.Object({ ...field, type: t.Literal('count') }, closed),
    t.Object(
      {
        ...field,
        type: t.Literal('choice'),
        options: t.Array(t.String({ minLength: 1, maxLength: lengths.option }), { minItems: 2, maxItems: maxOptions }),
      },
      closed,
    ),
  ]);
  const answer = t.Optional(
    t.Union([t.Integer({ minimum: 0, maximum: 999999999 }), t.String({ minLength: 1, maxLength: lengths.answer })]),
  );
  const answers = t.Object({ p1: answer, p2: answer, p3: answer, p4: answer }, closed);
  const rule = t.Optional(t.Enum(['missing', 'answered']));
  const presence = t.Object(
    { source: rule, year: rule, finding: rule, p1: rule, p2: rule, p3: rule, p4: rule },
    { ...closed, minProperties: 1 },
  );
  const view = t.Object(
    {
      text: t.String({ maxLength: lengths.title }),
      status: t.Enum(['', ...stages]),
      year: t.String({ pattern: '^(?:[1-9][0-9]{0,3})?$' }),
      where: answers,
      presence: t.Optional(presence),
      anyMissing: t.Optional(t.Literal(true)),
      sort: t.Enum(['', 'title', 'year', 'status', ...keys]),
      descending: t.Boolean(),
      board: t.Boolean(),
      group: t.Enum(['status', ...keys]),
    },
    closed,
  );
  const reference = t.Object(
    {
      notebookId: uuid,
      target: t.Union([
        t.Object({ kind: t.Literal('document'), documentId: uuid }, closed),
        t.Object(
          {
            kind: t.Literal('revision'),
            documentId: uuid,
            revisionId: uuid,
            sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
            blockId: t.Optional(t.String({ minLength: 1, maxLength: 256 })),
          },
          closed,
        ),
      ]),
    },
    closed,
  );
  const row = t.Object(
    {
      id: serial,
      title: t.String({ minLength: 1, maxLength: lengths.title }),
      source: t.String({ maxLength: lengths.source }),
      finding: t.String({ maxLength: lengths.finding }),
      year: t.Union([t.Integer({ minimum: 1, maximum: 9999 }), t.Null()]),
      status: t.Enum(stages),
      answers: t.Optional(answers),
      reference: t.Optional(reference),
    },
    closed,
  );

  const tableSchema = t.Unsafe<ResearchTable>(
    t.Object(
      {
        format: t.Literal(format),
        nextId: serial,
        properties: t.Optional(t.Array(property, { maxItems: keys.length })),
        views: t.Optional(t.Array(t.Object({ name: label, view }, closed), { maxItems: maxViews })),
        rows: t.Array(row, { maxItems: capacity }),
      },
      closed,
    ),
  );
  const tableName = t.String({ minLength: 1, maxLength: tableNameLimit });
  const receipt = t.Object({ tableId: uuid, versionId: uuid }, closed);
  const summary = t.Object(
    {
      ...receipt.properties,
      name: tableName,
      rowCount: t.Integer({ minimum: 0, maximum: capacity }),
      createdAt: t.String(),
      savedAt: t.String(),
    },
    closed,
  );

  return { summary, receipt, tableName, tableSchema };
}
