import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { checkChanges, rezicsAgent } from '@rezics/client/agent';
import { parseKnowledgeReview, reviewKnowledgeChange } from '@rezics/client/knowledge-review';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { writeReference, type ReferenceDraft } from '../src/knowledge/reference-model';
import { readReferenceReview, retainReferenceDecisions, type ReviewOwner } from '../src/knowledge/reference-review';
import { agentAccount } from '../../../packages/client/tests/agent-token.ts';

const id = () => Bun.randomUUIDv7();
const target = { notebookId: id(), documentId: id() };
const note = { notebookId: id(), documentId: id() };
const expected = { viewer: id(), csrfToken: 'test-only' };
function save(address: typeof target, draft: ReferenceDraft) {
  const bytes = Buffer.from(serializeDocument(draft.body));
  const head = {
    ...address,
    ...draft,
    accountId: expected.viewer,
    revisionId: id(),
    title: 'Same title',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    language: null,
    subjectIds: [],
    licence: 'CC0-1.0',
    placement: { notebookSubjectId: id(), notebookTitle: 'Lab', placementId: id(), structureRevisionId: id() },
    publicationId: null,
  };
  const { body, accountId, ...data } = head;
  return { head, wire: { ...data, canonicalBytes: bytes.toString('base64') } };
}

function fixture() {
  const before = save(target, { body: fromPlainText('12%', 'blocks', () => 'figure'), references: [] });
  const after = save(target, { body: fromPlainText('2%', 'blocks', () => 'figure'), references: [] });
  const pin = {
    kind: 'revision' as const,
    documentId: target.documentId,
    revisionId: before.head.revisionId,
    sha256: before.head.sha256,
    blockId: 'figure',
  };
  const link = { kind: 'document' as const, documentId: target.documentId };
  const targets = [
    pin,
    link,
    null,
    { ...pin, blockId: 'removed' },
    { ...pin, sha256: after.head.sha256 },
    { ...link, documentId: id() },
  ];
  const draft = targets.reduce<ReferenceDraft>(
    (draft, target, i) =>
      writeReference(
        draft,
        {
          id: 'local-' + i,
          role: 'cites',
          sourceBlockId: 'claim',
          target,
        },
        'Source',
      ),
    { body: fromPlainText('What rate did we use?', 'blocks', () => 'claim'), references: [] },
  );
  const source = save(note, draft);
  const selection = {
    target: { ...target, revisionId: after.head.revisionId, sha256: after.head.sha256 },
    previous: { revisionId: before.head.revisionId, sha256: before.head.sha256 },
    source: { ...note, revisionId: source.head.revisionId, sha256: source.head.sha256 },
  };
  const owner: ReviewOwner = {
    address: target,
    binding: expected,
    workingRevisionId: after.head.revisionId,
    locale: 'en',
    isCurrent: () => true,
    onRetire: () => {},
    operations: {
      admission: 'available',
      ownedAdmission: 'available',
      returnToDocument: () => {},
      read: async () => {
        throw Error('No backlink traversal');
      },
      readNotebooks: async () => {
        throw Error('No notebook scan');
      },
      source: {
        read: async () => ({ ...expected, state: 'ready', credential: 'fixture', head: source.head }),
        revise: async () => {
          throw Error('No implicit save');
        },
        inspectReference: async (request) => {
          expect(request.notebookId).toBe(target.notebookId);
          const { documentId, revisionId, body, title, sha256 } =
            request.target.kind === 'document' ? after.head : before.head;
          return {
            state: 'ready',
            documentId,
            revisionId,
            body,
            title,
            sha256,
            mediaSelection: {
              representation: 'authoring',
              documentId,
              revisionId,
              sourceSha256: sha256,
            },
          };
        },
      },
    },
  };
  return { before, after, source, selection, owner };
}

test('an unchanged outgoing manifest can affect incoming pins and live links in a selected note', async () => {
  const { before, after, source, selection, owner } = fixture();
  const scope = { kind: 'knowledge' as const, ...target };
  const requests: Request[] = [];
  const history = (headRevisionId: string) => ({
    documentId: target.documentId,
    headRevisionId,
    revisions: [],
    next: null,
  });
  const replies = [
    history(before.head.revisionId),
    history(after.head.revisionId),
    { documentId: target.documentId, left: before.wire, right: after.wire },
    { document: after.wire },
    { document: source.wire },
    { document: before.wire },
    { document: { ...after.wire, revisionId: id() } },
  ];
  const host = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['knowledge', 'changes'],
    ...agentAccount(expected.viewer),
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(replies.shift());
    }) as typeof fetch,
  });
  const baseline = await checkChanges(host, { scope });
  const review = await checkChanges(host, { scope, checkpoint: baseline.checkpoint });
  const change = review.items[0];
  if (!change || change.kind !== 'knowledge') throw Error('Expected a saved Knowledge change');
  expect(change).toMatchObject({ added: [], removed: [], changed: [] });
  await expect(reviewKnowledgeChange(host, baseline, selection.source)).rejects.toThrow('head change');
  const result = await reviewKnowledgeChange(host, review, selection.source);
  expect(result.selection).toEqual(selection);
  expect(result.items.map((item) => item.state)).toEqual(['frozen', 'live', 'unresolved', 'unresolved']);
  expect(result.items[0]).toMatchObject({
    number: 1,
    sourceText: 'What rate did we use?',
    previousText: '12%',
    currentText: '2%',
  });
  expect(result.withheld).toBe(1);
  expect(JSON.stringify(result)).not.toContain('local-2');
  const pasted = parseKnowledgeReview(JSON.stringify(result.selection));
  if (!pasted) throw Error('Expected an admitted private selection');
  expect(await readReferenceReview(owner, pasted)).toEqual({ state: 'ready', evidence: result, destination: null });
  await expect(reviewKnowledgeChange(host, review, selection.source)).rejects.toThrow('newer save');
  expect(requests).toHaveLength(7);
  expect(requests.every((request) => request.method === 'GET')).toBeTrue();
});

test('an untrusted paste cannot supply a decision or bind a new save to a prior occurrence', async () => {
  const { owner, selection, source } = fixture();
  expect(parseKnowledgeReview(JSON.stringify({ ...selection, keep: ['local-1'] }))).toBeNull();
  expect(parseKnowledgeReview('{"target":null,' + JSON.stringify(selection).slice(1))).toBeNull();
  const original = await readReferenceReview(owner, selection);
  if (original.state !== 'ready') throw Error('Expected reviewed references');
  const next = {
    ...source.head,
    revisionId: id(),
    references: source.head.references.map((entry) =>
      entry.id === 'local-0' ? { ...entry, role: 'uses' as const } : entry,
    ),
  };
  owner.operations = {
    ...owner.operations,
    source: {
      ...owner.operations.source,
      read: async () => ({ ...expected, state: 'ready', credential: 'fixture', head: next }),
    },
  };
  expect((await readReferenceReview(owner, selection)).state).toBe('stale');
  const saved = await readReferenceReview(owner, {
    ...selection,
    source: { ...selection.source, revisionId: next.revisionId },
  });
  if (saved.state !== 'ready') throw Error('Expected the acknowledged save');
  const decisions = new Map([
    ['local-0', 'keep'],
    ['local-1', 'dismiss'],
  ] as const);
  expect([...retainReferenceDecisions(original.evidence, saved.evidence, decisions)]).toEqual([['local-1', 'dismiss']]);
  let current = true;
  owner.operations = {
    ...owner.operations,
    source: {
      ...owner.operations.source,
      inspectReference: async () => {
        current = false;
        return { state: 'unavailable' };
      },
      read: async () => {
        throw Error('Retired visits cannot open another note');
      },
    },
  };
  expect((await readReferenceReview({ ...owner, isCurrent: () => current }, selection)).state).toBe('retired');
});
