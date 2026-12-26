import { chapterMembership, type ChapterPlacement } from '../../books/reader/catalogue-chapters';
import type { RelationDraft, RelationProposal, RelationProposalResult } from '../../subject/relation-candidates';
import { partSlot } from './work-parts';

export const chapterKind = 'rezics:chapterKind';
export const chapterTag = 'schema:keywords';
export const chapterAppearance = 'schema:character';
export type ChapterEntry = ChapterPlacement & { draft: RelationDraft };
export type ChapterChange =
  | { property: typeof chapterKind; id: string }
  | { property: typeof chapterTag | typeof chapterAppearance; id: string; spoiler: string; role?: string | undefined };
export type ChapterReview = {
  key: string;
  entry: ChapterEntry;
  included: boolean;
  skipped?: 'duplicate' | 'unchanged' | 'invalid';
  command?: RelationProposal;
  result?: RelationProposalResult;
};

type Part = RelationDraft['qualifiers'][number];
const item = (id: string, content: string): Part => ({
  property: { id, data_type: 'wikibase-item' },
  value: { type: 'value', content },
});

export function currentKind(statement: RelationDraft) {
  const value = statement.qualifiers.find((part) => part.property.id === chapterKind)?.value;
  return value?.type === 'value' && typeof value.content === 'string' ? value.content : '';
}

export function replaceKind(statement: RelationDraft, id: string): RelationDraft {
  const qualifiers = statement.qualifiers.filter((part) => part.property.id !== chapterKind);
  if (id) qualifiers.push(item(chapterKind, id));
  return { ...statement, qualifiers };
}

/** Placement corrections keep the full evidence and discriminator. Shared facts get one command per Chapter. */
export function stageChapterChanges(holder: string, entries: ChapterEntry[], change: ChapterChange): ChapterReview[] {
  const seen = new Set<string>();
  return entries.map((entry): ChapterReview => {
    const row = { entry, key: entry.statement, included: false };
    const locator = [entry.position, entry.label].filter(Boolean).join(' · ') || entry.statement;
    const reference: RelationDraft['references'][number] = {
      parts: [
        item('schema:citation', holder),
        { property: { id: 'rezics:chapterLocator', data_type: 'string' }, value: { type: 'value', content: locator } },
      ],
    };
    let command: Omit<RelationProposal, 'key'>;
    if (change.property === chapterKind) {
      if (currentKind(entry.draft) === change.id) return { ...row, skipped: 'unchanged' };
      const statement = replaceKind(entry.draft, change.id);
      const slot = partSlot({ property: chapterMembership, slotKey: 'wdt:P642' }, statement);
      if (!slot || slot.target !== entry.id) return { ...row, skipped: 'invalid' };
      const cited = statement.references.some(({ parts }) =>
        parts.some(
          (part) =>
            part.property.id === 'schema:citation' && part.value.type === 'value' && part.value.content === holder,
        ),
      );
      if (!cited) {
        if (statement.references.length >= 16) return { ...row, skipped: 'invalid' };
        statement.references = [...statement.references, reference];
      }
      command = { id: holder, slot, statement, basis: entry.statement };
    } else {
      if (seen.has(entry.id)) return { ...row, skipped: 'duplicate' };
      seen.add(entry.id);
      const qualifiers: Part[] = [
        {
          property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
          value: { type: 'value', content: { amount: change.spoiler, unit: '1' } },
        },
      ];
      if (change.property === chapterAppearance && change.role) qualifiers.push(item('wdt:P3831', change.role));
      command = {
        id: entry.id,
        slot: { property: change.property, target: change.id },
        statement: { ...item(change.property, change.id), qualifiers, references: [reference] },
        basis: null,
      };
    }
    return { ...row, included: true, command: { ...command, key: crypto.randomUUID() } };
  });
}
