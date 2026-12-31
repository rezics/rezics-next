import { savedLinkExample } from './saved-link-example';
import { fromPlainText } from '@rezics/document';
import { KNOWLEDGE_BACKLINKS_LIMIT } from '../../../knowledge/backlinks-read';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import type { KnowledgePrivateOperations } from '../../../knowledge/private-page';
import { writeReference } from '../../../knowledge/reference-model';
import { knowledgeBody, knowledgePublicationId } from './knowledge-document-fixtures';

/** A later page fails once. The first source save succeeds but loses its response. */
export function backlinkExample(
  operations: KnowledgePrivateOperations,
  heads: Map<string, KnowledgePrivateHead>,
  previous: KnowledgePrivateHead,
  current: KnowledgePrivateHead,
  scenes: { documentId: string; placementId: string }[],
  notebookTitle: string,
  structureRevisionId: string,
): KnowledgePrivateOperations {
  const metadataRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000061';
  const saved = new Map([
    [previous.revisionId, previous],
    [current.revisionId, current],
  ]);
  const old = previous.body.doc.content![0]!.attrs!.id as string;
  const kept = previous.body.doc.content![1]!.attrs!.id as string;
  const cited = {
    kind: 'revision',
    documentId: previous.documentId,
    revisionId: previous.revisionId,
    sha256: 'a'.repeat(64),
  } as const;
  // A public representation is supplied separately. Only the older revision is published.
  let line = 0;
  const published = fromPlainText(
    'The last ferry leaves in a minute. Mara has no choice but to run.\nOne lamp means the keeper is home.',
    'text',
    () => (line++ === 0 ? old : kept),
  );
  for (const [index, { documentId, placementId }] of scenes.entries()) {
    const source = heads.get(documentId)!;
    const body =
      index === 20
        ? knowledgeBody(
            'The two flashes recall her promise to keep watch.\nMara has time to turn back. The real cost is leaving her sister on the quay.',
          )
        : source.body;
    const first = writeReference(
      { body, references: [] },
      {
        id: 'signal',
        role: 'explains',
        ...(index === 22 ? {} : { sourceBlockId: body.doc.content![0]!.attrs!.id as string }),
        target: index === 22 ? cited : { ...cited, blockId: kept },
      },
      'A promise at the lighthouse',
    );
    const draft =
      index === 20
        ? writeReference(
            first,
            {
              id: 'departure',
              role: 'cites',
              sourceBlockId: body.doc.content![1]!.attrs!.id as string,
              target: { ...cited, blockId: old },
            },
            'Why Mara leaves',
          )
        : index === 21
          ? writeReference(
              writeReference(
                first,
                { id: 'outline', role: 'uses', target: { kind: 'document', documentId: previous.documentId } },
                'Current outline',
              ),
              { id: 'lost', role: 'cites', target: null },
              'Missing notes',
            )
          : first;
    const live = { kind: 'document', documentId: current.documentId } as const;
    const linked =
      index === 20
        ? writeReference(
            writeReference(
              draft,
              {
                id: 'watch',
                role: 'uses',
                target: live,
                sourceBlockId: body.doc.content![0]!.attrs!.id as string,
              },
              'Current signal',
            ),
            {
              id: 'decision',
              role: 'explains',
              target: live,
              sourceBlockId: body.doc.content![1]!.attrs!.id as string,
            },
            'Current ending',
          )
        : index > 21
          ? writeReference(draft, { id: 'watch', role: 'uses', target: live }, 'Current signal')
          : draft;
    const writing =
      index === 20
        ? writeReference(
            writeReference(
              linked,
              {
                id: 'another-save',
                role: 'cites',
                target: {
                  ...cited,
                  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000062',
                  sha256: 'f'.repeat(64),
                },
              },
              'An earlier account',
            ),
            { id: 'concealed', role: 'uses', target: null },
            'Unavailable',
          )
        : linked;
    heads.set(documentId, {
      ...source,
      ...writing,
      sha256: 'c'.repeat(64),
      placement: { notebookTitle, notebookSubjectId: current.subjectIds[0]!, placementId, structureRevisionId },
    });
  }
  let moved = false;
  let liveInterrupted = false;
  let currentChecks = 0;
  let liveRevision = current.revisionId;
  let publicInterrupted = false;
  let interrupted = false;
  let receipt: { key: string; documentId: string; revisionId: string } | undefined;
  const later = 'more-scenes';
  return {
    ...operations,
    readNotebook: async (notebookId) =>
      notebookId !== current.notebookId
        ? { state: 'not-found' }
        : {
            state: 'ready',
            metadata: {
              notebookId,
              subjectId: current.subjectIds[0]!,
              title: notebookTitle,
              unshared: true,
              metadataRevisionId,
            },
          },
    read: async (address, expected) => {
      if (!heads.has(address.documentId)) return { state: 'not-found', status: 404 };
      // The last scene advances between browsing the list and opening its source.
      if (!moved && address.documentId === scenes.at(-1)?.documentId) {
        moved = true;
        const head = heads.get(address.documentId)!;
        heads.set(address.documentId, {
          ...head,
          revisionId: crypto.randomUUID(),
          title: 'Winter lights after the storm',
        });
      }
      return operations.read(address, expected);
    },
    backlinks: {
      readNotebooks: async () => ({ state: 'ready', page: { kind: 'owned', notebooks: [], next: null } }),
      read: async (address, request) => {
        if (request.scope === 'live') {
          const head = heads.get(address.documentId)!;
          const page = { ...head, sha256: head.sha256 ?? 'b'.repeat(64) };
          if (!request.cursor) {
            liveRevision = page.revisionId;
            return savedLinkExample(page, request, [], 'later-live');
          }
          if (liveRevision !== page.revisionId) return { state: 'stale', status: 409 };
          if (!liveInterrupted) {
            liveInterrupted = true;
            return { state: 'unavailable' };
          }
          return savedLinkExample(
            page,
            request,
            scenes.slice(20).map(({ documentId }) => heads.get(documentId)!),
          );
        }
        if (request.cursor === later && !interrupted) {
          interrupted = true;
          return { state: 'unavailable' };
        }
        const start = request.cursor ? KNOWLEDGE_BACKLINKS_LIMIT : 0;
        const end = start + KNOWLEDGE_BACKLINKS_LIMIT;
        return savedLinkExample(
          heads.get(address.documentId)!,
          request,
          scenes.slice(start, end).map(({ documentId }) => heads.get(documentId)!),
          end < scenes.length ? later : null,
        );
      },
    },
    inspectReference: async (input, expected) => {
      const { target } = input;
      if (
        input.notebookId === null &&
        target.kind === 'revision' &&
        target.documentId === previous.documentId &&
        target.revisionId === previous.revisionId &&
        target.sha256 === cited.sha256
      ) {
        if (!publicInterrupted) {
          publicInterrupted = true;
          return { state: 'unavailable' };
        }
        return {
          state: 'ready',
          documentId: target.documentId,
          revisionId: target.revisionId,
          title: previous.title,
          body: published,
          sha256: cited.sha256,
          publicBodyDigest: 'd'.repeat(64),
          mediaSelection: {
            representation: 'public',
            publicationId: knowledgePublicationId,
            documentId: target.documentId,
            revisionId: target.revisionId,
            sourceSha256: cited.sha256,
          },
        };
      }
      if (
        !('documentId' in target) ||
        target.documentId !== current.documentId ||
        input.notebookId !== current.notebookId
      )
        return operations.inspectReference!(input, expected);
      if (target.kind === 'document' && liveInterrupted && ++currentChecks === 2) {
        const newer = {
          ...current,
          revisionId: crypto.randomUUID(),
          sha256: 'e'.repeat(64),
          title: 'The revised promise',
          body: knowledgeBody('Three flashes now mark the last departure.'),
        };
        heads.set(current.documentId, newer);
        saved.set(newer.revisionId, newer);
      }
      const head = target.kind === 'revision' ? saved.get(target.revisionId) : heads.get(target.documentId);
      if (!head) return { state: 'not-found' };
      const { documentId, revisionId, title, body } = head;
      const sha256 = head.sha256 ?? (revisionId === previous.revisionId ? 'a'.repeat(64) : 'b'.repeat(64));
      if (target.kind === 'revision' && target.sha256 !== sha256) return { state: 'not-found' };
      return {
        state: 'ready',
        documentId,
        revisionId,
        title,
        body,
        sha256,
        mediaSelection: { representation: 'authoring', documentId, revisionId, sourceSha256: sha256 },
      };
    },
    revise: async (intent) => {
      if (receipt?.key === intent.idempotencyKey) return { state: 'acknowledged', receipt };
      const guard = intent.unsharedDestination;
      if (
        guard &&
        (guard.notebookId !== current.notebookId ||
          guard.metadataRevisionId !== metadataRevisionId ||
          guard.structureRevisionId !== structureRevisionId ||
          guard.placementId !== heads.get(intent.documentId)?.placement?.placementId)
      )
        return { state: 'conflict', status: 412 };
      const result = await operations.revise(intent);
      if (result.state !== 'acknowledged') return result;
      const head = heads.get(intent.documentId)!;
      if (head.documentId === current.documentId) saved.set(head.revisionId, head);
      else if (!receipt) {
        receipt = { key: intent.idempotencyKey, ...result.receipt };
        return { state: 'uncertain' };
      }
      return result;
    },
  };
}
