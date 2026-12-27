import { expect, test } from 'bun:test';
import {
  discussionChoices,
  initialDiscussionChoices,
  validDiscussionChoices,
} from '../src/community/realm-community/discussion-choices';
import { managedHref } from '../src/community/realm-community/managed-address';
import { openingClassification } from '../src/threads/opening-classification';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { discussionForm, optionId, realmWithForm } from './helpers/discussion-form';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const option = (n: number) => ({ id: id(n), label: String(n), managerOnly: false });
const thread = (choices: string[]) => ({
  id: id(71),
  boardId: id(72),
  title: 'The new edition',
  openingRevisionId: id(73),
  revision: 2,
  canClassify: true,
  approvable: [] as string[],
  choices,
});

test('two lowered maxima permit stepwise repair but never a partially repaired submission', () => {
  const page = discussionForm(realmWithForm);
  page.canManage = true;
  page.fields = [1, 2].map((index) => ({
    id: id(50 + index),
    name: String(index),
    source: 'assignment',
    maximum: 1,
    required: true,
    options: [0, 1, 2].map((n) => option(index * 10 + n)),
  }));
  const initial = page.fields.flatMap((field) => field.options.map((item) => item.id));
  page.thread = thread(initial);
  let choices = initial;
  const rules = discussionChoices(page);
  for (const field of page.fields) {
    for (const item of field.options.slice(0, 2)) {
      expect(validDiscussionChoices(page, choices)).toBe(false);
      const next = rules.toggle(choices, field, item.id);
      expect(rules.blocked(next, choices)).toBeUndefined();
      choices = next;
    }
  }
  expect(choices).toEqual([id(12), id(22)]);
  expect(validDiscussionChoices(page, choices)).toBe(true);
});

test('inherited manager rules and the complete restricted combination protect both sides of a change', () => {
  const page = discussionForm(realmWithForm);
  const section = page.fields[0]!;
  section.options.push(
    { ...option(2), parentId: optionId },
    option(3),
    { ...option(4), managerOnly: true },
    { ...option(5), parentId: id(4) },
  );
  page.fields.push(
    {
      ...section,
      id: id(21),
      name: 'Status',
      required: false,
      options: [{ ...option(6), restrictedWith: [optionId, id(7)] }],
    },
    {
      ...section,
      id: id(22),
      name: 'Region',
      required: false,
      options: [option(7), { ...option(8), parentId: id(7) }],
    },
  );
  const pair = [id(2), id(6)];
  const complete = [...pair, id(8)];
  expect(validDiscussionChoices(page, pair)).toBe(true);
  expect(validDiscussionChoices(page, complete)).toBe(false);
  expect(validDiscussionChoices(page, [id(5)])).toBe(false);
  page.canManage = true;
  const prefill = (ids: string[]) =>
    initialDiscussionChoices(page, managedHref('/en/realms/' + realmWithForm, { filters: ids.join(',') }), 'en');
  expect(validDiscussionChoices(page, complete)).toBe(true);
  expect(prefill(pair)).toEqual(pair);
  expect(prefill(complete)).toEqual([]);
  expect(prefill([id(5)])).toEqual([]);
  page.canManage = false;
  page.thread = thread(complete);
  expect(validDiscussionChoices(page, [optionId, id(6), id(7)])).toBe(true);
  expect(validDiscussionChoices(page, pair)).toBe(false);
  expect(validDiscussionChoices(page, [id(3), id(6), id(8)])).toBe(false);
  expect(validDiscussionChoices(page, [id(2), id(8)])).toBe(false);
  page.canManage = true;
  expect(validDiscussionChoices(page, pair)).toBe(true);
});

test('only an unambiguous current direct selection can prefill, and approvals require an exact published reference', () => {
  const page = discussionForm(realmWithForm);
  const subjectId = id(12);
  page.fields.push({
    ...page.fields[0]!,
    id: id(20),
    name: 'Model',
    required: false,
    source: 'approval',
    options: [{ id: id(14), subjectId, managerOnly: true }],
  });
  page.subjects.push({ id: subjectId, type: 'rezics:AIModel', name: 'Model' });
  const path = '/en/realms/' + realmWithForm;
  const prefill = (suffix = '') =>
    initialDiscussionChoices(page, managedHref(path, { filters: optionId }) + suffix, 'en');
  expect(prefill()).toEqual([optionId]);
  for (const suffix of ['&match=any', '&descendants=yes', '&emptyFieldId=' + id(20), ',' + id(80)])
    expect(prefill(suffix)).toEqual([]);
  expect(initialDiscussionChoices(page, managedHref('/en/realms/' + id(81), { filters: optionId }), 'en')).toEqual([]);
  page.coverage = 'incomplete';
  expect(prefill()).toEqual([]);
  page.coverage = 'current';
  page.canManage = true;
  const approved = [optionId, id(14)];
  expect(validDiscussionChoices(page, approved)).toBe(false);
  page.thread = thread([optionId]);
  expect(validDiscussionChoices(page, approved)).toBe(false);
  page.thread.approvable = [id(14)];
  expect(validDiscussionChoices(page, approved)).toBe(true);
  page.subjects = [];
  expect(validDiscussionChoices(page, approved)).toBe(false);
});

test('opening commands preserve ordered choice IDs and exclude non-publication and Global', () => {
  const classification = { policyRevision: 2, choices: [optionId, id(2)] };
  const data = { classification };
  expect(openingClassification(data, true)).toEqual(data);
  expect(() => openingClassification(data, false)).toThrow();
  expect(() => openingClassification({ ...data, placeId: PAGE_GLOBAL_CONTEXT }, true)).toThrow();
  for (const choices of [
    [optionId, optionId],
    [id(1), 'plain label'],
    Array.from({ length: 33 }, (_, index) => id(index)),
  ])
    expect(() => openingClassification({ classification: { ...classification, choices } }, true)).toThrow();
});
