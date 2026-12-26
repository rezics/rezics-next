// SPDX-License-Identifier: Apache-2.0
import { blockParagraphsWithoutSpoilers, checkDocument, serializeDocument, type DocumentSnapshot } from './snapshot.ts';

export type RealmRuleSection = Readonly<{ blockId: string; title: string; description: string }>;

export const realmRulesDocumentByteLimit = 65_536;

export function isRealmRulesDocument(value: unknown): value is DocumentSnapshot {
  return (
    checkDocument(value) &&
    value.profile === 'text' &&
    new TextEncoder().encode(serializeDocument(value)).byteLength <= realmRulesDocumentByteLimit
  );
}

export function isRealmRuleBlockId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 512 &&
    value.trim().length > 0 &&
    value.isWellFormed() &&
    !value.includes('\0') &&
    [...value].length <= 256
  );
}

/** One selectable clause per named, top-level H2. Even an unnamed H2 ends the preceding clause. */
export function realmRuleSections(body: DocumentSnapshot): readonly RealmRuleSection[] {
  if (!isRealmRulesDocument(body)) return [];
  const sections: RealmRuleSection[] = [];
  let current: { blockId: string; title: string; paragraphs: string[] } | undefined;

  function finish() {
    if (!current) return;
    const { blockId, title, paragraphs } = current;
    sections.push({ blockId, title, description: paragraphs.join('\n').trim() });
    current = undefined;
  }

  for (const block of body.doc.content ?? []) {
    const level = block.type === 'heading' ? (block.attrs?.level ?? 1) : undefined;
    if (level === 1 || level === 2) {
      finish();
      const blockId = block.attrs?.id;
      if (level !== 2 || !isRealmRuleBlockId(blockId)) continue;
      const title = blockParagraphsWithoutSpoilers(block).join(' ').trim();
      if (title) current = { blockId, title, paragraphs: [] };
    } else if (current && block.type !== 'footnoteDefinition') {
      current.paragraphs.push(...blockParagraphsWithoutSpoilers(block));
    }
  }
  finish();
  return sections;
}
