import { expect, test } from 'bun:test';
import {
  currentPageChoices,
  matchesPageFilter,
  pageClassificationLimits,
  pageFilterGroups,
  validatePageClassification,
  validatePageFiling,
  type PageClassification,
  type PageFilingChange,
} from '../src/classification.ts';

const journal = crypto.randomUUID();
const staff = crypto.randomUUID();
const dispatch = crypto.randomUUID();
const travel = crypto.randomUUID();
const retired = crypto.randomUUID();
const category = {
  id: crypto.randomUUID(),
  name: 'Category',
  maximum: 1,
  required: true,
  options: [
    { id: dispatch, label: 'Dispatch', parentId: staff, managerOnly: false },
    { id: staff, label: 'Staff', managerOnly: true },
    { id: journal, label: 'Journal', managerOnly: false },
  ],
};
const tags = {
  id: crypto.randomUUID(),
  name: 'Tags',
  maximum: 4,
  required: false,
  options: [{ id: travel, label: 'Travel', managerOnly: false }],
};
const classification: PageClassification = { revision: 2, fields: [category, tags] };

test('required categories need an ordinary path and all parents must belong to the same acyclic field', () => {
  expect(validatePageClassification(classification)).toBeNull();
  const restrict = (parentId: string, required = false) =>
    validatePageClassification({
      ...classification,
      fields: [
        {
          ...category,
          required,
          options: category.options.map((item) => (item.id === journal ? { ...item, parentId } : item)),
        },
        tags,
      ],
    });
  expect(restrict(dispatch)).toBeNull();
  expect(restrict(dispatch, true)).toBe('invalid');
  expect(restrict(travel)).toBe('invalid');
  expect(restrict(journal)).toBe('invalid');
});

test('the option budget applies across fields even when each field fits independently', () => {
  const options = Array.from({ length: pageClassificationLimits.options - category.options.length }, (_, i) => ({
    id: crypto.randomUUID(),
    label: 'Tag ' + i,
    managerOnly: false,
  }));
  const policy = { revision: 0, fields: [category, { ...tags, options }] };
  expect(validatePageClassification(policy)).toBeNull();
  options.push(...tags.options);
  expect(validatePageClassification(policy)).toBe('invalid');
});

test('an editor can update ordinary tags without entering or leaving a manager-only branch', () => {
  const change: PageFilingChange = {
    classification,
    filing: { choices: [dispatch, travel], policyRevision: 2 },
    previous: [dispatch],
    manager: false,
    required: true,
  };
  expect(validatePageFiling(change)).toBeNull();
  expect(validatePageFiling({ ...change, previous: [journal] })).toBe('protected');
  const move = { ...change, filing: { choices: [journal], policyRevision: 2 } };
  expect(validatePageFiling(move)).toBe('protected');
  expect(validatePageFiling({ ...move, manager: true })).toBeNull();
  expect(
    validatePageFiling({ ...change, manager: true, filing: { choices: [journal, dispatch], policyRevision: 2 } }),
  ).toBe('invalid');
});

test('drafts may omit required choices but cannot assign stale, retired or duplicate options', () => {
  const draft: PageFilingChange = {
    classification,
    filing: { choices: [travel], policyRevision: 2 },
    previous: [],
    manager: false,
    required: false,
  };
  expect(validatePageFiling(draft)).toBeNull();
  expect(validatePageFiling({ ...draft, required: true })).toBe('invalid');
  expect(validatePageFiling({ ...draft, filing: { choices: [journal], policyRevision: 1 } })).toBe('stale');
  for (const choices of [[retired], [travel, travel]]) {
    expect(validatePageFiling({ ...draft, filing: { choices, policyRevision: 2 } })).toBe('invalid');
  }
  expect(currentPageChoices(classification, [journal, retired])).toEqual([journal]);
});

test('overlapping category filters use live descendants and a retired filter never broadens a union', () => {
  const filters = [staff, dispatch, travel].join(',');
  const direct = pageFilterGroups(classification, { filters })!;
  const inherited = pageFilterGroups(classification, { filters, descendants: 'yes' })!;
  const any = pageFilterGroups(classification, { filters, descendants: 'yes', match: 'any' })!;
  expect(matchesPageFilter([dispatch, travel], direct)).toBe(false);
  expect(matchesPageFilter([dispatch, travel], inherited)).toBe(true);
  expect(matchesPageFilter([staff, travel], inherited)).toBe(false);
  expect(matchesPageFilter([dispatch], inherited)).toBe(false);
  expect(matchesPageFilter([staff], any)).toBe(true);
  expect(matchesPageFilter([dispatch], any)).toBe(true);
  expect(pageFilterGroups(classification, { filters: [travel, retired].join(','), match: 'any' })).toBeNull();
});
