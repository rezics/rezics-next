import { expect, test } from 'bun:test';
import {
  chapterAppearance,
  chapterKind,
  currentKind,
  stageChapterChanges,
  type ChapterEntry,
} from '../src/features/catalogue/chapter-changes';
import { sendOrdering } from '../src/features/catalogue/work-parts-ordering';
import { chapterKinds } from '../src/kernel/fixtures/chapter-kinds';
import { classicChapterRows, longSerial, prepareLongSerial } from '../src/kernel/fixtures/classic-books';
import { relationDraft, type RelationProposal } from '../src/subject/relation-candidates';

test('a repeated Chapter keeps its two placement identities but receives one shared appearance', async () => {
  prepareLongSerial();
  const chapter = longSerial.chapter(1600);
  const entries = classicChapterRows(longSerial.id, false)
    .filter((item) => item.chapter.id === chapter)
    .map(({ row, position, chapter }): ChapterEntry => ({
      id: chapter.id,
      label: chapter.labels.en!,
      lang: 'en',
      position: String(position),
      statement: row.id,
      draft: relationDraft(row),
    }));
  expect(entries.map((entry) => entry.position)).toEqual(['16', '1600']);
  const extra = chapterKinds.find((kind) => kind.member === 'extra')!.id;
  const [early, late] = stageChapterChanges(longSerial.id, entries, { property: chapterKind, id: extra });
  expect(late?.skipped).toBe('unchanged');
  const command = early!.command!;
  expect(command.id).toBe(longSerial.id);
  expect(command.basis).toBe(longSerial.membership(16));
  expect(command.slot).toEqual({
    property: 'rezics:chapter',
    target: chapter,
    key: '0193d120-0000-7000-8000-000000000003',
  });
  expect(currentKind(command.statement)).toBe(extra);
  expect(currentKind(entries[0]!.draft)).not.toBe(extra);
  expect(command.statement.references[0]).toEqual(entries[0]!.draft.references[0]);
  expect(command.statement.qualifiers.filter((part) => part.property.id !== chapterKind)).toEqual(
    entries[0]!.draft.qualifiers.filter((part) => part.property.id !== chapterKind),
  );

  const [shared, duplicate] = stageChapterChanges(longSerial.id, entries, {
    property: chapterAppearance,
    id: longSerial.keeper,
    spoiler: '+1',
  });
  expect(duplicate?.skipped).toBe('duplicate');
  expect(shared?.command).toMatchObject({
    id: chapter,
    basis: null,
    slot: { property: chapterAppearance, target: longSerial.keeper },
  });
  expect(shared?.command?.statement.qualifiers[0]?.value).toEqual({
    type: 'value',
    content: { amount: '+1', unit: '1' },
  });

  // An unavailable preflight must still check the selected statement on retry.
  const calls: RelationProposal[] = [];
  await sendOrdering(
    [{ ...early!, result: { ok: false, reason: 'unavailable' } }],
    async (input) => {
      calls.push(input);
      return { ok: false, reason: 'stale' };
    },
    () => {},
  );
  expect(calls).toEqual([command]);
});
