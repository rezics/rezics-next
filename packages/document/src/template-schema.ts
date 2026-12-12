// SPDX-License-Identifier: Apache-2.0
import type { Static } from 'typebox/type';
import { documentJsonSchema } from './published-schema.ts';
import * as t from './schema-builders.ts';
import {
  boardDefinition,
  boardItemLimit,
  subjectBoardSchema,
  subjectDefinition,
  subjectPreviewSchema,
} from './subject-boards.ts';
import type { DocumentSnapshot } from './types.ts';

const closed = { additionalProperties: false };
export const templateFieldLimit = 32;
export const templateKeyPattern = '[a-zA-Z][a-zA-Z0-9_]{0,47}';
const key = t.String({ pattern: '^' + templateKeyPattern + '$' });
const label = t.String({ minLength: 1, maxLength: 120 });
export const textLimit = 2_000;
export const subjectPattern = '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
export const text = t.String({ maxLength: textLimit });
export const subject = t.String({ pattern: subjectPattern });
export const subjects = t.Array(subject, { maxItems: boardItemLimit });
const common = { key, label, required: t.Boolean() };
export const templateFieldSchema = t.Union([
  t.Object({ ...common, type: t.Literal('text'), default: t.Optional(text) }, closed),
  t.Object(
    {
      ...common,
      type: t.Literal('choice'),
      options: t.Array(label, { minItems: 2, maxItems: 50, uniqueItems: true }),
      default: t.Optional(label),
    },
    closed,
  ),
  t.Object({ ...common, type: t.Literal('subject'), default: t.Optional(subject) }, closed),
  t.Object(
    {
      ...common,
      type: t.Literal('subjects'),
      boardId: t.String({ minLength: 1, maxLength: 256 }),
      default: t.Optional(subjects),
    },
    closed,
  ),
]);

export type TemplateField = Static<typeof templateFieldSchema>;
export type TemplateDefinition = { format: 1; body: DocumentSnapshot; fields: TemplateField[] };

/** Include the real Blocks grammar and the two supported payloads, with no dependency on a remote registry. */
function schema() {
  const blocks = documentJsonSchema('blocks');
  const defs = blocks.$defs as Record<string, unknown>;
  for (const name of ['blocks_mention', 'blocks_image', 'blocks_media']) defs[name] = false;
  function bind(name: string, definition: string, payload: unknown) {
    const node = defs[name] as { properties: { attrs: { properties: Record<string, unknown> } } };
    Object.assign(node.properties.attrs.properties, {
      definition: { const: definition },
      version: { const: '1' },
      payload,
    });
  }
  bind('blocks_extensionBlock', boardDefinition, subjectBoardSchema);
  bind('blocks_extensionInline', subjectDefinition, subjectPreviewSchema);
  const json = {
    $schema: blocks.$schema,
    $id: 'https://rezics.com/protocol/rezics-template-v1.schema.json',
    title: 'REZICS creation template',
    description:
      'A Blocks snapshot with up to 32 named fields. Write {{key}} in one text run. Prefix with a backslash for literal text. ' +
      'Text and choice also work in board titles, rows, columns, slots, item labels and notes. A subject inserts an inline reference. ' +
      'A subjects field names one board by its block ID and appends unplaced candidates. No code runs. ' +
      'Use unique node IDs and field keys. Bind every field. Validate the definition and the completed document natively.',
    type: 'object',
    required: ['format', 'body', 'fields'],
    ...closed,
    properties: {
      format: { const: 1 },
      body: { $ref: blocks.$ref },
      fields: { type: 'array', maxItems: templateFieldLimit, items: templateFieldSchema },
    },
    $defs: defs,
  };
  // TypeBox's internal metadata and Post-local attachment IDs have no place in a portable definition.
  return JSON.parse(
    JSON.stringify(json, (name, value) => (name.startsWith('~') || name === 'upload' ? undefined : value)),
  ) as Record<string, unknown>;
}

export const templateSchema = schema();
