import { expect, expectTypeOf, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';

test('typed label consolidation calls preserve review evidence and retry the selected item', async () => {
  const sourceLabelId = '019a1b2c-3d4e-7f00-8a00-000000000001';
  const targetLabelId = '019a1b2c-3d4e-7f00-8a00-000000000002';
  const subjectId = '019a1b2c-3d4e-7f00-8a00-000000000003';
  const assignmentId = '019a1b2c-3d4e-7f00-8a00-000000000004';
  const confirmationId = '019a1b2c-3d4e-7f00-8a00-000000000005';
  const selected = { subjectId, assignmentId, revision: 7 };
  const reviewed = {
    selection: 'a'.repeat(64),
    sourceLabel: { id: sourceLabelId, revision: 2, name: 'source' },
    targetLabel: { id: targetLabelId, revision: 3, name: 'target' },
    items: [
      {
        selected,
        source: { id: assignmentId, revision: 7, effective: true },
        target: null,
        outcome: 'movable' as const,
        subjectBinding: 'b'.repeat(66),
      },
    ],
    next: null,
  };
  const reviewEvidence = {
    selection: reviewed.selection,
    sourceLabel: reviewed.sourceLabel,
    targetLabel: reviewed.targetLabel,
    items: reviewed.items,
  };
  const expiresAt = '2026-11-05T12:00:00.000Z';
  const result = {
    confirmationId,
    sourceLabelId,
    targetLabelId,
    status: 'active' as const,
    expiresAt,
    items: [{ item: 0, selected, status: 'processing' as const }],
  };
  const replies: unknown[] = [
    reviewed,
    { confirmationId, expiresAt, status: 'active', itemCount: 1 },
    result,
    result,
    result,
    result,
  ];
  const { client, sent } = recordingClient(replies.map((reply) => Response.json(reply)));
  const options = { headers: { 'idempotency-key': 'label-consolidation' } };

  const label = client.libraryLabels({ id: sourceLabelId });
  const review = await label.$reviewConsolidation.post({
    targetLabelId,
    items: [selected],
    limit: 4,
  });
  if (review.data === null) throw new Error('review failed');
  expectTypeOf(review.data.selection).toEqualTypeOf<string>();
  expectTypeOf(review.data.next).toEqualTypeOf<string | null>();
  const evidence = {
    selection: review.data.selection,
    sourceLabel: review.data.sourceLabel,
    targetLabel: review.data.targetLabel,
    items: review.data.items.flatMap((item) =>
      item.outcome === 'movable' && item.source !== null && item.subjectBinding !== null
        ? [{ ...item, outcome: item.outcome, source: item.source, subjectBinding: item.subjectBinding }]
        : [],
    ),
  };
  const confirmation = await label.$confirmConsolidation.post(evidence, options);
  if (confirmation.data === null) throw new Error('confirmation failed');
  expectTypeOf(confirmation.data.confirmationId).toEqualTypeOf<string>();
  expectTypeOf(confirmation.data.expiresAt).toEqualTypeOf<string>();
  expectTypeOf(confirmation.data.status).toEqualTypeOf<'active'>();
  expectTypeOf(confirmation.data.itemCount).toEqualTypeOf<number>();

  const body = { confirmationId: confirmation.data.confirmationId };
  const apply = await label.$applyConsolidation.post({ ...body, item: 0 }, options);
  const selectedResult = apply.data?.items[0];
  if (selectedResult?.selected === undefined) throw new Error('selected item missing');
  const retry = await label.$retryConsolidation.post({ ...body, item: selectedResult.item }, options);
  const cancel = await label.$cancelConsolidation.post(body, options);
  const finalResult = await label.consolidations(body).get();
  const results = [apply, retry, cancel, finalResult];
  for (const result of results) {
    if (result.error) throw result.error;
    expectTypeOf(result.data.status).toEqualTypeOf<'active' | 'completed' | 'cancelled'>();
    expectTypeOf(result.data.items[0]?.item).toEqualTypeOf<number | undefined>();
    expectTypeOf(result.data.items[0]?.selected?.revision).toEqualTypeOf<number | undefined>();
  }

  expect(sent.map(({ method, url }) => [method, new URL(url).pathname])).toEqual([
    ['POST', `/v1/libraryLabels/${sourceLabelId}:reviewConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:confirmConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:applyConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:retryConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:cancelConsolidation`],
    ['GET', `/v1/libraryLabels/${sourceLabelId}/consolidations/${confirmationId}`],
  ]);
  expect(await sent[1]!.json()).toEqual(reviewEvidence);
  expect(await sent[2]!.json()).toEqual({ confirmationId, item: 0 });
  expect(await sent[3]!.json()).toEqual({ confirmationId, item: 0 });
  expect(finalResult.data).toEqual(result);
});
