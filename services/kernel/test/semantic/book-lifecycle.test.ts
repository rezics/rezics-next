import { expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { checkBatchWrite } from '@rezics/definitions/bulk';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { newId } from '../../src/route/route.ts';
import {
  bookPublicationStatements,
  earlierBookListing,
  resolveBookPublicationScheme,
  selectBookLifecycle,
  type BookEffectiveDate,
  type BookPublicationScheme,
  type BookPublicationState,
  type FirstBookListing,
} from '../../src/semantic/book-lifecycle.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { identityEpochChangeTerminal } from '../../src/semantic/identity-core/transforms.ts';
import { factDataTypes, itemFacts, resolveItem } from '../../src/semantic/item.ts';

const work = newId(30);
const bindings: BookPublicationScheme = {
  scheme: newId(31),
  serialized: newId(32),
  ongoing: newId(33),
  paused: newId(34),
  cancelled: newId(35),
  completed: newId(36),
  reopened: newId(37),
};
const source = 'https://example.test/serial';
const status = 'schema:creativeWorkStatus';
const day: BookEffectiveDate = {
  time: '+2024-02-29T00:00:00Z',
  precision: 11,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
};
function item(id: string, type: string, statements: Record<string, unknown[]> = {}) {
  const facts = itemFacts(id, { type, labels: { en: 'Same name' }, statements }, type, bundledRelease);
  return resolveItem(id, facts, type, factDataTypes(bundledRelease, facts), {
    revision: 1,
    release: bundledDigest,
    context: GLOBAL_SUBJECT_CONTEXT,
  });
}
const vocabulary = new Map(
  Object.values(bindings).map((id) => [
    id,
    id === bindings.scheme
      ? item(id, 'skos:ConceptScheme')
      : item(id, 'skos:Concept', {
          'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: bindings.scheme } }],
        }),
  ]),
);
function assertion(state: BookPublicationState, effectiveDate?: BookEffectiveDate) {
  return bookPublicationStatements(bindings, { state, source, ...(effectiveDate && { effectiveDate }) });
}
const select = (statements: Record<string, unknown[]>) =>
  selectBookLifecycle(item(work, 'schema:Book', statements), bindings, vocabulary);

test('only a complete, distinct native publication scheme can be bound by the server', () => {
  const resolve = (value: unknown) =>
    resolveBookPublicationScheme({ KERNEL_BOOK_PUBLICATION_SCHEME: JSON.stringify(value) });
  expect(resolve(bindings)).toEqual(bindings);
  expect(resolveBookPublicationScheme({})).toBeUndefined();
  expect(resolveBookPublicationScheme({ KERNEL_BOOK_PUBLICATION_SCHEME: '{' })).toBeUndefined();
  for (const bad of [
    { ...bindings, scheme: null },
    { ...bindings, ongoing: bindings.paused },
    { ...bindings, completed: 'Completed' },
    { ...bindings, serialized: undefined },
    { ...bindings, extra: work },
  ]) {
    expect(resolve(bad)).toBeUndefined();
  }
});

test('editors and importers submit the same cited serialization and dated status statements', () => {
  const statements = assertion('completed', day);
  expect(
    checkSubjectInput({ type: 'schema:Book', labels: { en: 'Serial' }, statements }, bundledRelease).violations,
  ).toEqual([]);
  const commands = Object.values(statements)
    .flat()
    .map((statement, index) => ({
      op: 'propose',
      key: String(index),
      subject: work,
      statement,
      source: {
        source: 'catalogue',
        external_id: 'serial',
        record_revision: '1',
        converter_revision: '1',
        digest: 'a'.repeat(64),
        field_group: 'facts',
      },
    }));
  expect(checkBatchWrite({ commands }, bundledRelease)).toEqual([]);
  const result = select(statements);
  expect(result).toMatchObject({
    serialized: true,
    status: 'completed',
    effectiveDate: day,
    completionDay: { year: 2024, month: 2, day: 29 },
  });
  expect(result?.statusStatement?.references[0]?.parts[0]?.value).toEqual({ type: 'value', content: source });
  expect(result?.serialization?.id).not.toBe(result?.statusStatement?.id);
});

test('undated, uncertain and lower precision completions retain evidence without a comparable day', () => {
  for (const date of [
    undefined,
    { ...day, time: '+2024-00-00T00:00:00Z', precision: 9 as const },
    { ...day, time: '+2024-02-00T00:00:00Z', precision: 10 as const },
    { ...day, before: 1 },
    { ...day, calendarmodel: 'http://www.wikidata.org/entity/Q1985786' },
  ]) {
    expect(select(assertion('completed', date))).toMatchObject({
      status: 'completed',
      effectiveDate: date ?? null,
      completionDay: null,
    });
  }
  const duplicate = assertion('completed', day);
  duplicate[status][0]!.qualifiers.push(...duplicate[status][0]!.qualifiers);
  expect(select(duplicate)).toMatchObject({ status: 'completed', effectiveDate: null, completionDay: null });
});

test('only one selected evidenced Work status establishes completion, even after a bonus release or reopening', () => {
  const completed = assertion('completed', day);
  const old = completed[status][0]!;
  const paused = assertion('paused')[status][0]!;
  expect(select({ ...completed, [status]: [old, paused] })?.status).toBeNull();
  expect(select({ ...completed, [status]: [{ ...old, references: [] }] })?.status).toBeNull();
  expect(select({ ...completed, [status]: [{ ...old, rank: 'deprecated' }] })?.status).toBeNull();
  expect(select({ [status]: [old] })?.serialized).toBe(false);
  for (const state of ['ongoing', 'paused', 'cancelled', 'reopened'] as const) {
    const next = assertion(state)[status][0]!;
    expect(select({ ...completed, [status]: [old, { ...next, rank: 'preferred' }] })).toMatchObject({
      status: state === 'reopened' ? 'ongoing' : state,
      reopened: state === 'reopened',
      effectiveDate: null,
      completionDay: null,
    });
  }
  const bonus = {
    property: { id: 'schema:datePublished' },
    value: { type: 'value', content: { ...day, time: '+2025-03-01T00:00:00Z' } },
  };
  expect(select({ ...completed, 'schema:datePublished': [bonus] })?.effectiveDate).toEqual(day);
  const book = item(work, 'schema:Book', completed);
  expect(
    selectBookLifecycle({ ...book, resolution: { [status]: 'unresolved' } }, bindings, vocabulary)?.status,
  ).toBeNull();
  for (const type of ['bf:Instance', 'schema:BookSeries']) {
    expect(selectBookLifecycle({ ...book, type }, bindings, vocabulary)).toBeNull();
  }
  const missing = new Map(vocabulary);
  missing.set(bindings.completed, item(bindings.completed, 'skos:Concept'));
  expect(selectBookLifecycle(book, bindings, missing)?.status).toBeNull();
  missing.delete(bindings.scheme);
  expect(selectBookLifecycle(book, bindings, missing)?.serialized).toBe(false);
});

test('a merge retains the earlier original admission and a split restores both originals', () => {
  const other = newId(100);
  const first = { work, original: work, transactionId: Bun.randomUUIDv7(), listedAt: '2021-01-01T00:00:00.000Z' };
  const second = {
    work: other,
    original: other,
    transactionId: Bun.randomUUIDv7(),
    listedAt: '2025-01-01T00:00:00.000Z',
  };
  const merge = { kind: 'merge', survivor: other } as const;
  const originals = [second, first].map((row) => ({
    ...row,
    work: identityEpochChangeTerminal(merge, null, row.original, row.work),
  }));
  expect(originals.reduce<FirstBookListing | null>(earlierBookListing, null)).toEqual({ ...first, work: other });
  const split = { kind: 'unmerge', original: work } as const;
  expect(
    originals.map((row) => ({ ...row, work: identityEpochChangeTerminal(split, null, row.original, row.work) })),
  ).toEqual([second, first]);
  expect(() => earlierBookListing(first, second)).toThrow();
});
