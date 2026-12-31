import type { FakeRoute } from '../fake-modules';
import type { BulkOperation, BulkOutcomes } from '../../library/bulk-operation-recovery-native';

export function statusPreview(state: string, size: number, source: BulkOperation['selectionSource']): BulkOperation {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    route: 1,
    action: 'set_status',
    state,
    collectionId: null,
    selectionKind: source ? 'query' : 'explicit',
    phase: 'preview',
    selectionComplete: true,
    occurrencesComplete: true,
    cancelRequested: false,
    selectionSource: source,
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

type Entry = { subjectId: string; revision: number; state: string };

// Keep one exact preview in this shelf fixture. A retry of a completed confirmation returns its receipt.
export function shelfStatusFixture(find: (subjectId: string) => Entry | undefined) {
  let preview: { operation: BulkOperation; outcomes: BulkOutcomes['outcomes'] } | undefined;
  let loseReply = false;
  const routes: FakeRoute[] = [
    {
      method: 'POST',
      path: '/v1/libraryOperations',
      story: async ({ request }) => {
        const { action, state, selection } = (await request.clone().json()) as {
          action?: string;
          state?: string;
          selection?: { kind: string; targets?: { subjectId: string }[] };
        };
        if (action !== 'set_status' || !state || selection?.kind !== 'explicit' || !selection.targets?.length) return;
        if (selection.targets.some(({ subjectId }) => !find(subjectId))) return;
        preview = {
          operation: statusPreview(state, selection.targets.length, null),
          outcomes: selection.targets.map(({ subjectId }, index) => ({
            ordinal: String(index),
            target: { family: 'subject', id: subjectId },
            subjectId,
            memberId: null,
            resultingMemberId: null,
            state: 'pending',
            reason: null,
            deletion: null,
            memberDeletion: null,
          })),
        };
        return { status: 201, operation: preview.operation };
      },
    },
    {
      method: 'POST',
      path: /^\/v1\/libraryOperations\/([^/]+):confirm$/,
      story: ({ match }) => {
        if (!preview || preview.operation.id !== match?.[1]) return;
        const { operation } = preview;
        const state = operation.state;
        if (!state || operation.phase !== 'preview') return { status: 200, operation };
        let applied = 0;
        preview.outcomes = preview.outcomes.map((row) => {
          const entry = find(row.subjectId!)!;
          if (entry.state === state) return { ...row, state: 'no_effect' };
          entry.state = state;
          entry.revision++;
          applied++;
          return { ...row, state: 'applied' };
        });
        const unchanged = preview.outcomes.length - applied;
        preview.operation = {
          ...operation,
          phase: 'completed',
          finishedAt: new Date().toISOString(),
          counts: { ...operation.counts, pending: 0, applied, no_effect: unchanged },
          summary: { changed: applied, unchanged, failed: 0 },
        };
        if (loseReply) {
          loseReply = false;
          return { status: 503, code: 'unavailable', type: 'https://rezics.com/problems/unavailable' };
        }
        return { status: 200, operation: preview.operation };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/libraryOperations\/([^/]+)(\/outcomes)?$/,
      story: ({ match }) => {
        if (!preview || preview.operation.id !== match?.[1]) return;
        return match[2]
          ? { status: 200, outcomes: preview.outcomes, next: null }
          : { status: 200, operation: preview.operation };
      },
    },
  ];
  return {
    routes,
    loseConfirmationReply: () => {
      loseReply = true;
    },
    reset: () => {
      loseReply = false;
      preview = undefined;
    },
  };
}
