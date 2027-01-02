import { changeAssignment } from '../../../kernel/fake/report-assignment';
import { SESSION_HEADER } from '@rezics/client';
import type { TriageChange } from '../../../moderation/triage-action';
import type { Triage, TriageCase } from '../../../moderation/triage-model';
import { ruleRef, rulesPath, rulesRevision } from '../../moderation/reports/rule';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000521';
const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
export const handoffNote = 'Compare the other links from this publication before closing the case.';
const headers = { [SESSION_HEADER]: 'story-casework-source', 'cache-control': 'private, no-store' };

/** One visit owns its own queue, assignments and case history. */
export function createModerationResponses(viewer: string, priorityChanged = false) {
  const reports = ['spam', 'off_topic', 'realm_rule', 'other', 'spam'].map((reason, index) => ({
    id: id(800 + index),
    target: { kind: index % 2 ? 'thread' : 'post', id: id(900 + index) },
    reason,
    ...(reason === 'realm_rule' ? { ruleRef: { ...ruleRef, blockId: 'disclosure' } } : {}),
    createdAt: `2026-12-19T0${8 - index}:20:00.000Z`,
    revisionId: null,
    reporterId: null,
    evidence:
      reason === 'realm_rule'
        ? 'The author recommends a book they edited without mentioning their role.'
        : 'Several posts in this discussion link to an unrelated store.',
    outcome: null as null | 'dismissed',
    resolvedAt: null as string | null,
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
    if (url.pathname === rulesPath) {
      const request = new Request(input, init);
      return request.method === 'GET' && request.headers.has('authorization')
        ? Response.json(rulesRevision, { headers })
        : new Response(null, { status: 403 });
    }
    if (url.pathname === '/v1/me/moderation-tasks') {
      const reportId = url.searchParams.get('reportId');
      if (!reportId && priorityChanged && !url.searchParams.has('cursor') && url.searchParams.get('limit') === '20')
        return Response.json({ entries: [], next: 'tasks-before-changed-case' }, { headers });
      const rows = reports.filter((row) => (reportId ? row.id === reportId : !row.outcome && mine(row)));
      const limit = Math.min(3, Number(url.searchParams.get('limit') ?? '20'));
      const offset = url.searchParams.get('cursor') === 'tasks-next' ? 3 : 0;
      const entries = rows.slice(offset, offset + limit).map(({ id, target, reason, createdAt, triage, outcome }) => ({
        reportId: id,
        targetKind: target.kind,
        targetId: target.id,
        placeId,
        publicationKind: 'discussion',
        pending: !outcome,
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
          (url.searchParams.get('status') === 'resolved') === !!row.outcome &&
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
    const match = /^\/v1\/reports\/([a-f0-9-]+)(:triage|:dismiss)?$/.exec(url.pathname);
    const report = reports.find((row) => row.id === match?.[1]);
    if (!report) return;
    const request = new Request(input, init);
    if (!request.headers.has('authorization')) return new Response(null, { status: 403 });
    if (match?.[2] && request.method === 'POST') {
      if (report.outcome) return new Response(null, { status: 409 });
      if (match[2] === ':dismiss') {
        report.outcome = 'dismissed';
        report.resolvedAt = new Date().toISOString();
        return Response.json({ reportId: report.id, outcome: report.outcome }, { headers });
      }
      return request.json().then((value) => {
        const change = value as TriageChange;
        if (priorityChanged) {
          priorityChanged = false;
          report.triage.urgent = true;
          report.triage.revision++;
        }
        if (!changeAssignment(report, change, viewer, notes)) return new Response(null, { status: 409 });
        const state = report.triage;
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
          viewer: { canDismiss: !report.outcome, canTakeDown: false },
          notes: notes.get(report.id) ?? [],
        },
      },
      { headers },
    );
  };
}
