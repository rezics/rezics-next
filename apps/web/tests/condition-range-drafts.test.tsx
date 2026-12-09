import { expect, test } from 'bun:test';
import { applyConditionRangeDraft, parseConditionRangeDraft } from '../src/search/condition-range-input';
import { rangeFromDraft } from '../src/search/refinement/range-draft';

test('incomplete and overflowing quantity drafts stay correctable and fail native form validity', () => {
  let committed: string | number | undefined = '12';
  for (const raw of ['-', '1e+', '1e309']) {
    let validity = '';
    const result = applyConditionRangeDraft(
      raw,
      'quantity',
      (value) => (committed = value),
      (message) => (validity = message),
      'Enter a finite bound',
    );
    expect(result).toEqual({ valid: false });
    expect(validity).toBe('Enter a finite bound');
    expect(committed).toBe('12');
  }
});

test('quantity exponents, safe integer years and explicit clearing follow their grammars', () => {
  expect(parseConditionRangeDraft('-1.25e2', 'quantity')).toEqual({ valid: true, value: '-125' });
  expect(parseConditionRangeDraft('1.00000000000000001', 'quantity')).toEqual({
    valid: true,
    value: '1.00000000000000001',
  });
  expect(parseConditionRangeDraft('9007199254740992', 'time')).toEqual({ valid: false });
  expect(parseConditionRangeDraft('-44', 'time')).toEqual({ valid: true, value: -44 });
  let committed: string | number | undefined = '12';
  const result = applyConditionRangeDraft(
    '',
    'quantity',
    (value) => (committed = value),
    () => {},
    'Invalid',
  );
  expect(result).toEqual({ valid: true, value: undefined });
  expect(committed).toBeUndefined();
});

test('refinement preserves exact bounds and retains the Book integer wire path', () => {
  const draft = { lower: '0.99999999999999999', upper: '1.00000000000000001', unit: '1', invalid: false };
  const property = { property: 'fixture:amount', datatype: 'quantity', units: ['1'] };
  expect(rangeFromDraft(draft, property)).toEqual({
    type: 'quantity',
    unit: '1',
    gte: '0.99999999999999999',
    lte: '1.00000000000000001',
  });
  expect(rangeFromDraft({ ...draft, lower: draft.upper, upper: draft.lower }, property)).toBeUndefined();
  expect(rangeFromDraft({ ...draft, lower: '1e6', upper: '' }, { ...property, property: 'schema:wordCount' })).toEqual({
    unit: '1',
    gte: 1_000_000,
  });
});
