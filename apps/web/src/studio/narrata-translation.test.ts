import { expect, test } from 'bun:test';
import { fromPlainText, type DocumentNode } from '@rezics/document';
import {
  choiceBlock,
  choiceMemoryKey,
  compileChapter,
  newChoiceId,
  newOptionId,
  newAlternativeId,
  newVariantId,
  readChoice,
  readVariant,
  storyMismatch,
  variantBlock,
  type Choice,
  type Variant,
} from '@rezics/narrata';
import { compareReleaseRules } from './gamebook-release-rules';
import { chapterRuleVocabulary, describeRule } from './narrata-rule-text';
import { applyTranslation, independentChoice, planTranslation } from './narrata-translation';

const chapter = (...content: DocumentNode[]) => {
  const base = fromPlainText('Opening', 'blocks');
  return { ...base, doc: { ...base.doc, content: [...base.doc.content!, ...content] } };
};

test('new rules and reordered options follow identities across languages without replacing ordinary prose', () => {
  const first = newOptionId(),
    second = newOptionId();
  const original: Choice = {
    choicePointId: newChoiceId(),
    options: [
      { id: first, label: 'Prêter', reply: 'Le passeur remercie.', outcome: { kind: 'continue' } },
      { id: second, label: 'Garder', disabledReason: 'La lampe est cassée.', outcome: { kind: 'end' } },
    ],
  };
  const revised: Choice = {
    ...original,
    options: [
      { id: second, label: 'Keep', outcome: { kind: 'end' }, enabledIf: [{ key: 'lamp', op: 'eq', value: 1 }] },
      { id: first, label: 'Lend', remember: true, outcome: { kind: 'continue' } },
    ],
  };
  const copy = independentChoice(original);
  expect(copy.choicePointId).not.toBe(original.choicePointId);
  expect(copy.options.every((o) => o.id !== first && o.id !== second)).toBe(true);
  const target = chapter(
    choiceBlock('original', original, 'Prêter / Garder'),
    ...fromPlainText('Le soleil se lève.', 'blocks').doc.content!,
  );
  const source = chapter(choiceBlock('source', revised, 'Keep / Lend'));
  const placement = '00000000-0000-7000-8000-000000000001';
  const other = '00000000-0000-7000-8000-000000000002';
  const vocabulary = chapterRuleVocabulary(source, placement);
  const remembered = (occurrence: string) =>
    describeRule('en', { key: choiceMemoryKey(occurrence, first), op: 'eq', value: 1 }, vocabulary);
  expect(remembered(placement)).toContain('Lend');
  expect(remembered(other)).not.toContain('Lend');
  expect(remembered(other)).not.toContain(first);

  const result = applyTranslation(planTranslation(source, target), new Map());
  expect(storyMismatch(compileChapter(source), compileChapter(result))).toBeNull();
  const [intro, block, ending] = result.doc.content;
  expect(intro).toBe(target.doc.content[0]);
  expect(ending).toBe(target.doc.content[2]);
  expect(block!.attrs?.id).toBe('original');
  expect(readChoice(block!)?.options).toEqual([
    { ...revised.options[0]!, label: 'Garder', disabledReason: 'La lampe est cassée.' },
    { ...revised.options[1]!, label: 'Prêter', reply: 'Le passeur remercie.' },
  ]);
});

test('publication identifies a missing condition and separates equally worded choices without exposing keys', async () => {
  const occurrence = '00000000-0000-7000-8000-000000000001';
  const options = [newOptionId(), newOptionId()].map((id) => ({
    id,
    label: 'Wait',
    remember: true,
    outcome: { kind: 'continue' as const },
  }));
  const body = chapter(choiceBlock('quay', { choicePointId: newChoiceId(), options }, 'Wait / Wait'));
  const read = async (id: string) => (id === occurrence ? { title: 'The quay', body } : undefined);
  const prior = (index: number) => ({
    key: choiceMemoryKey(occurrence, options[index]!.id),
    op: 'eq' as const,
    value: 1,
  });
  const missing = await compareReleaseRules('en', prior(0), undefined, read);
  expect(missing.before).toContain('The quay');
  expect(missing.before).toContain('Wait');
  expect(missing.after).toBe('Rule missing');
  const pair = await compareReleaseRules('en', prior(0), prior(1), read);
  expect(pair.before).toContain('Option 1');
  expect(pair.after).toContain('Option 2');
  const unknown = await compareReleaseRules('en', prior(0), prior(1), async () => undefined);
  expect(unknown.before).not.toBe(unknown.after);
  expect(unknown.before + unknown.after).not.toContain('picked:');
});

test('a new alternative needs its own text and removal of translated wording needs approval', () => {
  const kept = newAlternativeId(),
    added = newAlternativeId();
  const when = [{ key: 'light', op: 'eq' as const, value: 1 }];
  const previous: Variant = {
    variantId: newVariantId(),
    alternatives: [
      { id: kept, when, text: 'Sur le quai.\n\nIl fait nuit.' },
      { id: newAlternativeId(), when, text: 'Ligne supprimée.' },
    ],
  };
  const changed: Variant = {
    ...previous,
    alternatives: [
      { id: added, when, text: 'The lantern swings.' },
      { id: kept, when: [{ key: 'light', op: 'ge', value: 2 }], text: 'On the quay.' },
    ],
  };
  const source = chapter(variantBlock('en', changed, 'Clear skies.'));
  const target = chapter(variantBlock('fr', previous, '  Le ciel est clair.  '));
  const plan = planTranslation(source, target);
  expect(plan.removed).toEqual(['Ligne supprimée.']);
  const missing = plan.rows[0]!.fields.find((field) => !field.local)!;
  expect(missing.source).toBe('The lantern swings.');
  const edits = new Map([[missing.id, 'La lampe oscille.']]);
  expect(() => applyTranslation(plan, edits)).toThrow();
  expect(() => applyTranslation(plan, new Map(), true)).toThrow();
  const result = applyTranslation(plan, edits, true);
  expect(storyMismatch(compileChapter(source), compileChapter(result))).toBeNull();
  const block = result.doc.content[1]!;
  expect(readVariant(block)?.alternatives.map((alt) => alt.text)).toEqual([
    'La lampe oscille.',
    'Sur le quai.\n\nIl fait nuit.',
  ]);
  expect(block.attrs?.fallback).toBe('  Le ciel est clair.  ');
});
