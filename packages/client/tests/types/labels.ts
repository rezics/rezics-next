import type { KernelClient } from '../../src/index.ts';

export async function labelRequirements(client: KernelClient) {
  const id = '019a1b2c-3d4e-7f00-8a00-000000000001';
  const label = client.libraryLabels({ id });
  const selected = { subjectId: id, assignmentId: id, revision: 1 };
  const options = { headers: { 'idempotency-key': '"consolidate"' } };
  const body = { confirmationId: id };
  const confirmationInput: Parameters<typeof label.$confirmConsolidation.post>[0] = {
    selection: 'a'.repeat(64),
    sourceLabel: { id, name: 'source', revision: 1 },
    targetLabel: { id, name: 'target', revision: 1 },
    items: [{ selected, source: { id, revision: 1, effective: true }, target: null, outcome: 'movable' }],
  };
  // @ts-expect-error confirmation requires evidence from the review
  await label.$confirmConsolidation.post({ targetLabelId: id, items: [selected] }, options);
  // @ts-expect-error confirmation requires an idempotency key
  await label.$confirmConsolidation.post(confirmationInput);
  // @ts-expect-error retry requires the selected item index
  await label.$retryConsolidation.post(body, options);
  // @ts-expect-error apply requires the reviewed item as well as its confirmation
  await label.$applyConsolidation.post(body, options);
  // @ts-expect-error apply requires an idempotency key
  await label.$applyConsolidation.post({ ...body, item: 0 });
  // @ts-expect-error retry requires an idempotency key
  await label.$retryConsolidation.post({ ...body, item: 0 });
  // @ts-expect-error cancel requires an idempotency key
  await label.$cancelConsolidation.post(body);
  // @ts-expect-error review requires a numeric assignment revision
  await label.$reviewConsolidation.post({ targetLabelId: id, items: [{ ...selected, revision: '1' }] });
}
