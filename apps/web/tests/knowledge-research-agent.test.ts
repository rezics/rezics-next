import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { rezicsAgent } from '@rezics/client/agent';
import { fromPlainText, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { researchDraft } from '../src/knowledge/research/draft';
import { agentAccount } from '../../../packages/client/tests/agent-token.ts';

test('a host saves two judgments on different passages of one publication without losing anchors or audience protection', async () => {
  const notebookId = Bun.randomUUIDv7();
  const subjectId = Bun.randomUUIDv7();
  const documentId = Bun.randomUUIDv7();
  const revisionId = Bun.randomUUIDv7();
  const publicationId = Bun.randomUUIDv7();
  const blocks = ['estimate', 'correction'];
  const bytes = Buffer.from(serializeDocument(fromPlainText('12%\n2%', 'blocks', () => blocks.shift()!)));
  const publication = {
    documentId,
    revisionId,
    publicationId,
    subjectId,
    sourceSha256: 'f'.repeat(64),
    projectionSha256: 'a'.repeat(64),
    canonicalBytes: bytes.toString('base64'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    references: [],
  };
  const requests: Request[] = [];
  const receipt = {
    notebookId,
    documentId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
    placementId: Bun.randomUUIDv7(),
    structureRevisionId: Bun.randomUUIDv7(),
  };
  const host = rezicsAgent({
    topics: ['knowledge'],
    origin: 'https://kernel.test',
    ...agentAccount(Bun.randomUUIDv7()),
    access: 'draft',
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return request.method === 'GET'
        ? Response.json({ document: publication })
        : Response.json(receipt, { status: 201 });
    }) as typeof fetch,
  });
  const citation = { publicationId, sha256: publication.sourceSha256 };
  const selected = { documentId, revisionId, ...citation, projectionSha256: publication.projectionSha256 };
  const { document } = (await host.call('knowledge_get', selected)) as {
    document: Omit<typeof publication, 'canonicalBytes'> & { body: DocumentSnapshot };
  };
  const prepared = researchDraft(
    {
      claim: 'What was the growth rate?',
      conclusion: 'Use the correction.',
      sources: [
        {
          document,
          request: { documentId, revisionId, citation: { ...citation, blockId: 'estimate' } },
          finding: 'challenges',
          comment: 'Earlier estimate\nCheck the denominator.',
        },
        {
          document,
          request: { documentId, revisionId, citation: { ...citation, blockId: 'correction' } },
          finding: 'supports',
          comment: 'Updated estimate',
        },
      ],
    },
    { supports: 'Supports', challenges: 'Challenges', unclear: 'Unclear', passage: 'Passage', whole: 'Document' },
  );
  if (!prepared) throw new Error('Expected the two reviewed passages to be admitted');
  const content = { ...prepared.draft, subjectIds: [prepared.subjectId], language: 'en', licence: 'CC-BY-4.0' };
  const save = {
    key: crypto.randomUUID(),
    notebookId,
    expectedStructureRevisionId: Bun.randomUUIDv7(),
    parentPlacementId: null,
    content,
    requireUnshared: prepared.requireUnshared,
  };
  await expect(host.call('knowledge_create', { ...save, requireUnshared: false })).rejects.toThrow();
  const detached = content.references.map((entry) => ({ ...entry, sourceBlockId: 'missing' }));
  await expect(
    host.call('knowledge_create', { ...save, content: { ...content, references: detached } }),
  ).rejects.toThrow();
  expect(requests).toHaveLength(1);
  expect(await host.call('knowledge_create', save)).toEqual(receipt);
  const command = (await requests[1]!.json()) as { references: unknown[] };
  expect(command).toMatchObject({
    ...content,
    requireUnshared: true,
    expectedStructureRevisionId: save.expectedStructureRevisionId,
  });
  const paragraphs = content.body.doc.content!;
  expect(command.references).toMatchObject([
    { sourceBlockId: paragraphs[0]!.attrs!.id, target: { blockId: 'estimate', sha256: publication.sourceSha256 } },
    { sourceBlockId: paragraphs[3]!.attrs!.id, target: { blockId: 'correction', sha256: publication.sourceSha256 } },
  ]);
  expect(JSON.stringify(command)).not.toContain(publicationId);
});
