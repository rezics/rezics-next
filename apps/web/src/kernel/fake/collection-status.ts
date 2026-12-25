import type { FakeRoute } from '../fake-modules';
import type { BulkOperation, BulkOutcomes } from '../../library/bulk-operation-recovery-native';
import { collectionStoryMembers, collectionStoryPaths } from './collection-stories';

// A recipient already tracks three of the four books. Previewing never creates a personal entry.
const path = '/v1/libraryOperations';
const subjects = collectionStoryMembers.map(({ subjectId }) => subjectId).sort();
const size = subjects.length;
let operation: BulkOperation | undefined;

export function resetCollectionStatus() {
  operation = undefined;
}

function preview(state: string): BulkOperation {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    route: 1,
    action: 'set_status',
    state,
    collectionId: null,
    selectionKind: 'query',
    phase: 'preview',
    selectionComplete: true,
    occurrencesComplete: true,
    cancelRequested: false,
    selectionSource: {
      id: collectionStoryPaths.readerPublicMany,
      revision: 1,
      membershipKind: 'curated',
      exposure: 'public',
      sourceDigest: 'reading-shelf',
      filter: null,
      sort: 'id',
      scannedCandidates: size,
      selectedSubjects: size,
    },
    counts: {
      scannedCandidates: size,
      selectedSubjects: size,
      scannedOccurrences: 0,
      capturedOccurrences: 0,
      targets: size,
      pending: size,
      reconciling: 0,
      applied: 0,
      no_effect: 0,
      conflict: 0,
      denied: 0,
      failed: 0,
      cancelled: 0,
    },
    summary: null,
    admittedAt: new Date(now).toISOString(),
    targetBoundAt: null,
    expiresAt: new Date(now + 3600000).toISOString(),
    resultsExpireAt: new Date(now + 86400000).toISOString(),
    finishedAt: null,
    reason: null,
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path,
    story: async ({ request }) => {
      const body = (await request.clone().json()) as {
        action?: string;
        state?: string;
        selection?: { sourceId?: string; filter?: string };
      };
      if (
        body.action !== 'set_status' ||
        body.selection?.sourceId !== collectionStoryPaths.readerPublicMany ||
        !body.state
      )
        return;
      if (body.selection.filter) return { status: 422 };
      operation = preview(body.state);
      return { status: 201, operation };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/libraryOperations\/([^/]+):confirm$/,
    story: ({ match }) => {
      if (!operation || operation.id !== match?.[1]) return;
      operation = {
        ...operation,
        phase: 'completed_with_errors',
        finishedAt: new Date().toISOString(),
        counts: { ...operation.counts, pending: 0, applied: size - 2, no_effect: 1, conflict: 1 },
      };
      return { status: 200, operation };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/libraryOperations\/([^/]+)(\/outcomes)?$/,
    story: ({ match }) => {
      if (!operation || operation.id !== match?.[1]) return;
      if (!match[2]) return { status: 200, operation };
      const pending = operation.phase === 'preview';
      const outcomes = subjects.map((subjectId, i): BulkOutcomes['outcomes'][number] => ({
        ordinal: String(i),
        target: { family: 'subject' as const, id: subjectId },
        subjectId,
        memberId: null,
        resultingMemberId: null,
        state: pending ? 'pending' : i === 1 ? 'no_effect' : i === 2 ? 'conflict' : 'applied',
        reason: !pending && i === 2 ? 'missing_target' : null,
        deletion: null,
        memberDeletion: null,
      }));
      return { status: 200, outcomes, next: null };
    },
  },
];
