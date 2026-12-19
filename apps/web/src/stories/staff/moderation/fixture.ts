const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000521';
const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;

/** Shared, synthetic examples for the installed Staff overview and assignment routes. */
export function staffModerationResponse(url: URL, viewer: string): Response | undefined {
  const tasks = ['spam', 'off_topic', 'inappropriate', 'other', 'spam'].map((reason, index) => ({
    reportId: id(800 + index),
    targetKind: index % 2 ? 'thread' : 'post',
    targetId: id(900 + index),
    placeId,
    publicationKind: 'discussion',
    pending: true,
    reason,
    createdAt: `2026-12-19T0${8 - index}:20:00.000Z`,
    triage: {
      revision: 2,
      urgent: index === 0 || index === 3,
      assigneeId: index === 1 ? other : viewer,
      offeredTo: index === 1 ? viewer : null,
    },
  }));
  if (url.pathname === '/v1/me/moderation-tasks') {
    const reportId = url.searchParams.get('reportId');
    const rows = reportId ? tasks.filter((entry) => entry.reportId === reportId) : tasks;
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return Response.json({ entries: rows.slice(0, limit), next: rows.length > limit ? 'tasks-next' : null });
  }
  if (url.pathname === `/v1/publication-places/${placeId}/reports`) {
    const reports = tasks.map((task) => ({
      id: task.reportId,
      target: { kind: task.targetKind, id: task.targetId },
      triage: task.triage,
      reason: task.reason,
      createdAt: task.createdAt,
      revisionId: null,
      reporterId: null,
      evidence: null,
      outcome: null,
      resolvedAt: null,
    }));
    const triage = url.searchParams.get('triage');
    const filtered = reports.filter(
      (report) =>
        (!triage || triage === 'mine' || (triage === 'urgent' && report.triage.urgent)) &&
        url.searchParams.get('status') !== 'resolved' &&
        ['all', report.target.kind, null].includes(url.searchParams.get('targetKind')),
    );
    return Response.json({ reports: filtered, next: null });
  }
  if (url.pathname === `/v1/publication-places/${placeId}/appeals`) {
    return Response.json({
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
    });
  }
}
