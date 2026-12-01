import { expect } from 'bun:test';

export type KnowledgePublicationSelection = Readonly<{
  expectedHeadRevisionId: string;
  expectedPublicationId: string | null;
  revisionId: string | null;
}>;

export async function reviewKnowledgeSelection(
  read: (path: string) => Promise<{ status: number; value: unknown }>,
  address: Readonly<{ accountId: string; notebookId: string; documentId: string }>,
  input: KnowledgePublicationSelection,
) {
  if (input.revisionId === null) return input;
  const { accountId, notebookId, documentId } = address;
  const query = new URLSearchParams({
    expectedHeadRevisionId: input.expectedHeadRevisionId,
    revisionId: input.revisionId,
  });
  if (input.expectedPublicationId !== null) query.set('expectedPublicationId', input.expectedPublicationId);
  const path = `/v1/accounts/${accountId}/knowledge/notebooks/${notebookId}/documents/${documentId}/publication-preview`;
  const result = await read(`${path}?${query}`);
  expect(result.status, JSON.stringify(result.value)).toBe(200);
  const { previewSha256 } = result.value as { previewSha256: string };
  expect(previewSha256).toMatch(/^[0-9a-f]{64}$/);
  return { ...input, previewSha256 };
}
