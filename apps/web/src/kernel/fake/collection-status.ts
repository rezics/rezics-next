import destinations from '../recorded/library-collections.json';
import { statusPreview } from './shelf-status';
import type { FakeRoute } from '../fake-modules';
import type { BulkOperation, BulkOutcomes } from '../../library/bulk-operation-recovery-native';
import { collectionStoryMembers, collectionStoryPaths } from './collection-stories';

// A recipient already tracks three of the four books. Previewing never creates a personal entry.
const path = '/v1/libraryOperations';
const subjects = collectionStoryMembers.map(({ subjectId }) => subjectId).sort();
const size = subjects.length;
let operation: BulkOperation | undefined;
let preparing: string | null = null;
let observations = 0;

export function resetCollectionStatus() {
  operation = undefined;
  preparing = null;
  observations = 0;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path,
    story: async ({ request }) => {
      const body = (await request.clone().json()) as {
        action?: string;
        state?: string;
        collectionId?: string;
        selection?: { sourceId?: string; filter?: string };
      };
      if (body.selection?.sourceId !== collectionStoryPaths.readerPublicMany) return;
      const add = body.action === 'add_to_collection';
      if (!add && (body.action !== 'set_status' || !body.state)) return;
      if (body.selection.filter) return { status: 422 };
      const destination = destinations.collections.find((row) => row.id === body.collectionId);
      if (add) {
        if (!destination) return { status: 404 };
        const key = request.headers.get('idempotency-key');
        if (!key) return { status: 400 };
        if (preparing !== key) {
          preparing = key;
          return { status: 202, preparing: true };
        }
      }
      observations = 0;
      operation = statusPreview(body.state ?? 'planned', size, {
        id: collectionStoryPaths.readerPublicMany,
        revision: 1,
        membershipKind: 'curated',
        exposure: 'public',
        sourceDigest: 'a'.repeat(64),
        filter: null,
        sort: 'id',
        scannedCandidates: size,
        selectedSubjects: size,
      });
      if (add && destination)
        operation = {
          ...operation,
          action: 'add_to_collection',
          state: null,
          collectionId: destination.id,
          destinationVisibility: destination.visibility === 'private' ? 'private' : 'public',
        };
      return { status: 201, operation };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/libraryOperations\/([^/]+):confirm$/,
    story: ({ match }) => {
      if (!operation || operation.id !== match?.[1]) return;
      if (operation.phase !== 'preview') return { status: 200, operation };
      if (operation.action === 'add_to_collection') {
        operation = { ...operation, phase: 'queued', finishedAt: null };
        return { status: 200, operation };
      }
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
      const add = operation.action === 'add_to_collection';
      if (!match[2]) {
        if (add && operation.phase === 'queued') operation = { ...operation, phase: 'applying' };
        if (add && operation.phase === 'applying' && ++observations >= 2)
          operation = {
            ...operation,
            phase: 'completed_with_errors',
            finishedAt: new Date().toISOString(),
            counts: { ...operation.counts, pending: 0, applied: size - 2, no_effect: 1, failed: 1 },
          };
        return { status: 200, operation };
      }
      const pending = operation.phase !== 'completed_with_errors';
      const outcomes = subjects.map((subjectId, i): BulkOutcomes['outcomes'][number] => ({
        ordinal: String(i),
        target: { family: 'subject' as const, id: subjectId },
        subjectId,
        memberId: null,
        resultingMemberId: null,
        state: pending ? 'pending' : i === 1 ? 'no_effect' : i === 2 ? (add ? 'failed' : 'conflict') : 'applied',
        reason: !pending && i === 2 ? (add ? 'collection_full' : 'missing_target') : null,
        deletion: null,
        memberDeletion: null,
      }));
      return { status: 200, outcomes, next: null };
    },
  },
];
