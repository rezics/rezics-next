// SPDX-License-Identifier: Apache-2.0
import * as Type from 'typebox/type';
import type { TSchema } from 'typebox/type';
import { choice, closed, documentAttributes, wireRules } from './schema.ts';
import { documentVersion, type DocumentProfile } from './types.ts';

/** Manufacture recursive profile definitions only for consumers of the published schemas. */
function wireSchema(profile: DocumentProfile): Type.TCyclic {
  const rules = wireRules(profile);
  const definition = (name: string) => `${profile}_${name}`;
  const array = ({ allowed, minItems }: { allowed: readonly string[]; minItems: number }) =>
    Type.Array(Type.Union(allowed.map((name) => Type.Ref(definition(name)))), { minItems });
  const defs: Record<string, TSchema> = {
    [definition('Mark')]: rules.mark,
    [definition('Document')]: Type.Object(
      {
        version: Type.Literal(documentVersion),
        profile: Type.Literal(profile),
        doc: Type.Ref(definition('Doc')),
      },
      closed,
    ),
    [definition('Doc')]: Type.Object(
      { type: Type.Literal('doc'), attrs: Type.Optional(documentAttributes), content: array(rules.content.doc!) },
      closed,
    ),
  };
  for (const name of rules.names) {
    const shell = rules.shells[name]!;
    const fields: Record<string, TSchema> = { type: shell.type! };
    if (shell.attrs) fields.attrs = shell.attrs;
    if (rules.content[name]) fields.content = Type.Optional(array(rules.content[name]));
    if (shell.text) fields.text = shell.text;
    if (shell.marks) fields.marks = Type.Optional(Type.Array(Type.Ref(definition('Mark'))));
    defs[definition(name)] = Type.Object(fields, closed);
  }
  return Type.Cyclic(defs, definition('Document'));
}

export const TextSnapshotSchema = wireSchema('text');
export const BlocksSnapshotSchema = wireSchema('blocks');
export const DocumentSnapshotSchema = Type.Union([TextSnapshotSchema, BlocksSnapshotSchema]);

/** Core only fixes the shared JSON shape; profiles define names, values and content expressions. */
export const CoreSnapshotSchema = Type.Cyclic(
  {
    CoreMark: Type.Object(
      {
        type: Type.String({ minLength: 1 }),
        attrs: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      },
      closed,
    ),
    CoreNode: Type.Object(
      {
        type: Type.String({ minLength: 1 }),
        attrs: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        content: Type.Optional(Type.Array(Type.Ref('CoreNode'))),
        text: Type.Optional(Type.String()),
        marks: Type.Optional(Type.Array(Type.Ref('CoreMark'))),
      },
      closed,
    ),
    CoreDocument: Type.Object(
      {
        version: Type.Literal(documentVersion),
        profile: choice(['text', 'blocks']),
        doc: Type.Object(
          {
            type: Type.Literal('doc'),
            attrs: Type.Optional(documentAttributes),
            content: Type.Array(Type.Ref('CoreNode')),
          },
          closed,
        ),
      },
      closed,
    ),
  },
  'CoreDocument',
);

/** Portable JSON Schema: local refs, with TypeBox metadata removed. */
export function documentJsonSchema(profile: DocumentProfile | 'core'): Record<string, unknown> {
  const source =
    profile === 'core' ? CoreSnapshotSchema : profile === 'text' ? TextSnapshotSchema : BlocksSnapshotSchema;
  const clean = (value: unknown, definition = false): unknown => {
    if (Array.isArray(value)) return value.map((item) => clean(item));
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !key.startsWith('~') && !(definition && key === '$id'))
        .map(([key, item]) => [
          key,
          key === '$ref'
            ? `#/$defs/${String(item)}`
            : key === '$defs'
              ? Object.fromEntries(
                  Object.entries(item as Record<string, unknown>).map(([name, schema]) => [name, clean(schema, true)]),
                )
              : clean(item),
        ]),
    );
  };
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `https://rezics.com/protocol/rezics-${profile === 'core' ? 'document-core' : profile}-v1.schema.json`,
    $comment:
      'Apache-2.0. Also enforce ProseMirror content expressions, one ID namespace and valid table spans; see README.',
    ...(clean(source) as Record<string, unknown>),
  };
}
