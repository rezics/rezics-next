// SPDX-License-Identifier: Apache-2.0
import * as Type from './schema-builders.ts';

import {
  CURIE_PATTERN,
  HREF_PATTERN,
  LOCALE_KEY_PATTERN,
  MAX_LOCALIZED_ENTRIES,
  PLAIN_TEXT_PATTERN,
} from './string-patterns.ts';

export * from './string-patterns.ts';
export { localeChain, pickLanguage, pickText } from './language.ts';

const SAFETY = '~safety';

export type SafetyKind = 'plainText' | 'href' | 'curie' | 'subjectId' | 'localizedText';

/** Marker TypeBox leaves on the schema object. JSON Schema export drops every `~` key. */
export function safetyKind(schema: object): SafetyKind | undefined {
  const kind = (schema as Record<string, unknown>)[SAFETY];
  if (kind === 'plainText' || kind === 'href' || kind === 'curie' || kind === 'subjectId' || kind === 'localizedText')
    return kind;
  return undefined;
}

export function plainText(options: { maxLength: number }) {
  return Type.String({ maxLength: options.maxLength, pattern: PLAIN_TEXT_PATTERN, [SAFETY]: 'plainText' });
}

export function href() {
  return Type.String({ maxLength: 2_048, pattern: HREF_PATTERN, [SAFETY]: 'href' });
}

export function curie() {
  return Type.String({ maxLength: 128, pattern: CURIE_PATTERN, [SAFETY]: 'curie' });
}

export const SUBJECT_ID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\\s\\S])';

/** A canonical UUID that identifies a subject in a component read descriptor. */
export function subjectId() {
  return Type.String({
    minLength: 36,
    maxLength: 36,
    format: 'uuid',
    pattern: SUBJECT_ID_PATTERN,
    [SAFETY]: 'subjectId',
  });
}

/** Plain text, or 1–16 locale keys mapped to plain text of the same maximum length. */
export function localizedText(options: { maxLength: number }) {
  const text = plainText(options);
  return Type.Union(
    [
      text,
      Type.Object(
        {},
        {
          additionalProperties: text,
          propertyNames: Type.String({ pattern: LOCALE_KEY_PATTERN }),
          minProperties: 1,
          maxProperties: MAX_LOCALIZED_ENTRIES,
        },
      ),
    ],
    { [SAFETY]: 'localizedText' },
  );
}
