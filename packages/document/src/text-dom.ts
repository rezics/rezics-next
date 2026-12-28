// SPDX-License-Identifier: Apache-2.0
import { DOMParser, type TagParseRule } from 'prosemirror-model';
import { withDocumentIds } from './input.ts';
import {
  documentVersion,
  normalizeDocument,
  textDocumentSchema,
  type DocumentNode,
  type DocumentSnapshot,
} from './snapshot.ts';

const language = (element: HTMLElement) => ({ lang: element.getAttribute('lang'), dir: element.getAttribute('dir') });
const rules: TagParseRule[] = [
  { tag: 'span[lang]', mark: 'language', getAttrs: language },
  { tag: 'span[dir]', mark: 'language', getAttrs: language },
  {
    tag: 'ruby[data-ruby-reading]',
    node: 'ruby',
    getAttrs: (element) => ({
      rt: element.getAttribute('data-ruby-reading') ?? '',
      lang: element.getAttribute('lang'),
    }),
  },
];
// ProseMirror updates matched rules in place. Keep the cached parser's rules independent.
const schemaRules = DOMParser.fromSchema(textDocumentSchema).rules.map((rule) => ({ ...rule }));
const parser = new DOMParser(textDocumentSchema, [...rules, ...schemaRules]);

/** Convert caller-built, inert text markup into the same snapshot used by the editor. */
export function textSnapshotFromDom(root: Element): DocumentSnapshot {
  const parsed = parser.parse(root).toJSON() as DocumentNode;
  return normalizeDocument({ version: documentVersion, profile: 'text', doc: withDocumentIds(parsed) });
}
