import { expect, test } from 'bun:test';
import type { InteractiveCall, InteractiveSummary } from '@rezics/operations/interactive-post';
import { actions, confirmedChange, inspectable } from '../src/interactive/review/management';
import { interactiveCandidate, interactiveId } from '../src/stories/content/studio/studio-interactive-fixture';

test('switching queues cannot let an author review their own work or withdraw another author’s submission', () => {
  const mine = interactiveCandidate();
  const colleague = interactiveId(62);
  for (const state of ['pending', 'published', 'suspended'] as const) {
    expect(actions('reviewer', mine.authorId, { ...mine, state })).toEqual([]);
  }
  expect(inspectable('reviewer', colleague, { ...mine, state: 'withdrawn' })).toBe(false);
  expect(inspectable('author', mine.authorId, { ...mine, state: 'withdrawn' })).toBe(true);
  expect(actions('author', colleague, mine)).toEqual([]);
  expect(actions('author', mine.authorId, { ...mine, state: 'published' })).toEqual([]);
  expect(actions('reviewer', colleague, { ...mine, state: 'approved' })).toEqual([]);
  expect(actions('reviewer', colleague, mine)).toEqual(['approve', 'reject']);
});

test('a confirmation cannot be acknowledged by a different package, version, action or submission', async () => {
  const selected = interactiveCandidate();
  const saved = interactiveCandidate('approved');
  const signal = new AbortController().signal;
  let response: InteractiveSummary = saved;
  const change = confirmedChange((async () => response) as InteractiveCall, selected, 'approve', 'Verified.');
  for (const mismatch of [
    { packageVersionId: interactiveId(399) },
    { approvalId: interactiveId(49) },
    { version: selected.version },
    { state: 'rejected' as const },
  ]) {
    response = { ...saved, ...mismatch };
    await expect(change(signal)).rejects.toThrow();
  }
  response = saved;
  await expect(change(signal)).resolves.toMatchObject({ approvalId: selected.approvalId, state: 'approved' });
});
