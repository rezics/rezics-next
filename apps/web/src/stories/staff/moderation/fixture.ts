import { SESSION_HEADER } from '@rezics/client';
import type { TriageChange } from '../../../moderation/triage-action';
import type { Triage, TriageCase } from '../../../moderation/triage-model';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000521';
const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
export const handoffNote = 'Compare the other links from this publication before closing the case.';
const headers = { [SESSION_HEADER]: 'story-casework-source', 'cache-control': 'private, no-store' };

/** One visit owns its own queue, assignments and case history. */
export function createModerationResponses(viewer: string) {
  const reports = ['spam', 'off_topic', 'inappropriate', 'other', 'spam'].map((reason, index) => ({
    id: id(800 + index),
    target: { kind: index % 2 ? 'thread' : 'post', id: id(900 + index) },
    reason,
    createdAt: `2026-12-19T0${8 - index}:20:00.000Z`,
    revisionId: null,
    reporterId: null,
    evidence: 'Several posts in this discussion link to an unrelated store.',
    outcome: null,
    resolvedAt: null,
    triage: {
      revision: 2,
      urgent: index === 0 || index === 3,
      assigneeId: index === 1 ? other : viewer,
      offeredTo: index === 1 ? viewer : null,
    } as Triage,
  }));
  const notes = new Map<string, NonNullable<TriageCase['notes']>>([
    [id(801), [{ revision: 1, actorId: other, writtenAt: '2026-12-19T08:32:00.000Z', text: handoffNote }]],
  ]);
  const mine = ({ triage }: (typeof reports)[number]) => triage.assigneeId === viewer || triage.offeredTo === viewer;

  return (url: URL, input: RequestInfo | URL, init?: RequestInit) => {
    if (url.pathname === '/v1/me/moderation-tasks') {
      const reportId = url.searchParams.get('reportId');
      const rows = reports.filter((row) => (reportId ? row.id === reportId : mine(row)));
      const limit = Math.min(3, Number(url.searchParams.get('limit') ?? '20'));
      const offset = url.searchParams.get('cursor') === 'tasks-next' ? 3 : 0;
      const entries = rows.slice(offset, offset + limit).map(({ id, target, reason, createdAt, triage }) => ({
        reportId: id,
        targetKind: target.kind,
        targetId: target.id,
        placeId,
        publicationKind: 'discussion',
        pending: true,
        reason,
        createdAt,
        triage,
      }));
      return Response.json({ entries, next: rows.length > offset + limit ? 'tasks-next' : null }, { headers });
    }
    if (url.pathname === `/v1/publication-places/${placeId}/reports`) {
      const filter = url.searchParams.get('triage');
      const filtered = reports.filter(
        (row) =>
          (!filter ||
            (filter === 'mine' && mine(row)) ||
            (filter === 'urgent' && row.triage.urgent) ||
            (filter === 'unassigned' && !row.triage.assigneeId)) &&
          url.searchParams.get('status') !== 'resolved' &&
          ['all', row.target.kind, null].includes(url.searchParams.get('targetKind')),
      );
      return Response.json({ reports: filtered, next: null }, { headers });
    }
    if (url.pathname === `/v1/publication-places/${placeId}/appeals`) {
      return Response.json(
        {
          appeals: [
            {
              id: id(700),
              decisionId: id(701),
              createdAt: '2026-12-19T07:45:00.000Z',
              appellantId: other,
              statement: 'The linked archive is the source for this discussion.',
              decision: { statement: 'Off topic', target: { kind: 'thread', id: id(910) } },
            },
          ],
          next: null,
        },
        { headers },
      );
    }
    const match = /^\/v1\/reports\/([a-f0-9-]+)(:triage)?$/.exec(url.pathname);
    const report = reports.find((row) => row.id === match?.[1]);
    if (!report) return;
    const request = new Request(input, init);
    if (!request.headers.has('authorization')) return new Response(null, { status: 403 });
    if (match?.[2] && request.method === 'POST') {
      return request.json().then((value) => {
        const change = value as TriageChange;
        const state = report.triage;
        const conflict = () => new Response(null, { status: 409 });
        if (state.revision !== change.revision) return conflict();
        switch (change.action) {
          case 'claim':
            if (state.assigneeId && state.offeredTo !== viewer) return conflict();
            state.assigneeId = viewer;
            state.offeredTo = null;
            break;
          case 'release':
          case 'cancel':
            if (state.assigneeId !== viewer) return conflict();
            if (change.action === 'release') state.assigneeId = null;
            state.offeredTo = null;
            break;
          case 'offer':
            if (state.assigneeId !== viewer || change.accountId === viewer) return conflict();
            state.offeredTo = change.accountId;
            break;
          case 'priority':
            state.urgent = change.urgent;
            break;
          case 'note':
            notes.set(report.id, [
              { revision: state.revision + 1, actorId: viewer, text: change.text, writtenAt: new Date().toISOString() },
              ...(notes.get(report.id) ?? []).slice(0, 9),
            ]);
            break;
          default:
            return conflict();
        }
        state.revision++;
        return Response.json({ reportId: report.id, revision: state.revision }, { headers });
      });
    }
    if (request.method !== 'GET' || match?.[2] || url.searchParams.has('view')) return;
    return Response.json(
      {
        report,
        inspection: {
          reportedRevision: { state: 'unavailable', value: null, destination: null },
          currentTarget: { state: 'withheld', value: null, destination: null },
          viewer: { canDismiss: true, canTakeDown: false },
          notes: notes.get(report.id) ?? [],
        },
      },
      { headers },
    );
  };
}
