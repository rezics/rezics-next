import { expect, test } from 'bun:test';
import { fromMarkdownWithTasks, normalizeDocument, type DocumentSnapshot } from '@rezics/document';
import { reconcileMemo } from '../src/knowledge/memo-reconcile';

function survey() {
  const { body } = fromMarkdownWithTasks('- [ ] Call Robin\n- [ ] Call Robin', 'text');
  return { body, pinned: false, tags: ['Estuary'] };
}

function check(source: DocumentSnapshot, index: number, rename = false) {
  const copy = structuredClone(source);
  const task = copy.doc.content![0]!.content![index]!;
  task.attrs!.checked = true;
  if (rename) task.content![0]!.content![0]!.text = 'Call Morgan';
  return normalizeDocument(copy);
}

test('identical calls keep independent changes and a second interruption uses the latest baseline', () => {
  const base = survey();
  const mine = { ...base, body: check(base.body, 0), tags: ['Estuary', 'North'] };
  const saved = { body: check(base.body, 1), pinned: true, tags: ['Estuary', 'South'] };
  const combined = { body: check(saved.body, 0), pinned: true, tags: ['Estuary', 'South', 'North'] };
  expect(reconcileMemo(base, mine, saved)).toEqual(combined);
  const reopened = { ...saved, body: base.body, tags: [...saved.tags, 'Follow-up'] };
  expect(reconcileMemo(saved, combined, reopened)).toEqual({
    ...combined,
    body: mine.body,
    tags: ['Estuary', 'South', 'Follow-up', 'North'],
  });
  expect(reconcileMemo(base, mine, combined).body).toBe(combined.body);
});

test('a renamed task or incompatible label needs a decision, even when the task ID survives', () => {
  const base = survey();
  const mine = { ...base, body: check(base.body, 0), tags: [] };
  const saved = { ...base, body: check(base.body, 0, true), tags: ['ESTUARY'] };
  const review = reconcileMemo(base, mine, saved);
  expect(review.body).toBeUndefined();
  expect(review.tags).toBeUndefined();
  const full = { ...base, tags: Array.from({ length: 12 }, (_, i) => String(i)) };
  const labels = reconcileMemo(base, full, { ...base, tags: ['Estuary', 'South'] });
  expect(labels.tags).toBeUndefined();
  expect(labels.body).toBe(base.body);
});
