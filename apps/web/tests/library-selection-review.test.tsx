import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  groupSelectionResults,
  selectionResultStates,
  selectionReviewSignature,
  type SelectionResultItem,
} from '../src/library/selection-review';
import { SelectionResultView } from '../src/library/selection-result-view';

test('review identity changes with current entry state and command identity', () => {
  const entry = {
    subjectId: 'subject-1',
    revision: 1,
    incarnationId: 'incarnation-1',
    changeKey: 'change-1',
    removeKey: 'remove-1',
    state: 'planned',
  };
  const signature = selectionReviewSignature([entry]);
  expect(selectionReviewSignature([{ ...entry, revision: 2 }])).not.toBe(signature);
  expect(selectionReviewSignature([{ ...entry, incarnationId: 'incarnation-2' }])).not.toBe(signature);
  expect(selectionReviewSignature([{ ...entry, removeKey: 'remove-2' }])).not.toBe(signature);
  expect(selectionReviewSignature([{ ...entry, state: 'finished' }])).not.toBe(signature);
});

test('result inspectors keep every supplied outcome in its own bounded group', () => {
  const results: SelectionResultItem[] = selectionResultStates.map((state) => ({
    key: state,
    subjectId: `subject-${state}`,
    title: `Work ${state}`,
    state,
  }));
  const groups = groupSelectionResults(results);
  expect(Object.values(groups).map((items) => items.length)).toEqual(selectionResultStates.map(() => 1));
  const html = renderToStaticMarkup(createElement(SelectionResultView, { results }));
  for (const state of selectionResultStates) expect(html).toContain(`data-selection-result-group="${state}"`);
});
