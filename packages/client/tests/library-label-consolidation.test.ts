import { expect, expectTypeOf, test } from 'bun:test';
import { createKernelClient } from '../src/index.ts';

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
    items: [{ item: 9, selected, status: 'pending' as const }],
  };
  const replies: unknown[] = [
    reviewed,
    { confirmationId, expiresAt, status: 'active', itemCount: 1 },
    result,
    result,
    result,
    result,
  ];
  const requests: { method: string; path: string; body: unknown }[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: request.body === null ? null : await request.json(),
      });
      return Response.json(replies.shift());
    }) as typeof fetch,
  });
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
  const apply = await label.$applyConsolidation.post(body, options);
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

  expect(requests.map(({ method, path }) => [method, path])).toEqual([
    ['POST', `/v1/libraryLabels/${sourceLabelId}:reviewConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:confirmConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:applyConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:retryConsolidation`],
    ['POST', `/v1/libraryLabels/${sourceLabelId}:cancelConsolidation`],
    ['GET', `/v1/libraryLabels/${sourceLabelId}/consolidations/${confirmationId}`],
  ]);
  expect(requests[1]!.body).toEqual(reviewEvidence);
  expect(requests[3]!.body).toEqual({ confirmationId, item: 9 });
  expect(finalResult.data).toEqual(result);
});
