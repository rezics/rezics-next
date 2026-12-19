import type { StaffAuditPage } from '@rezics/client';

const viewerId = '0192f3a0-6c1e-7b2a-9d4e-000000000411';
const mira = '0192f3a0-6c1e-7b2a-9d4e-000000000412';
const report = '0192f3a0-6c1e-7b2a-9d4e-000000000501';
type Entry = StaffAuditPage['items'][number];

const decisions: (Partial<Entry> & Pick<Entry, 'action' | 'targetId'>)[] = [
  { action: 'access.grant.create', targetId: mira, permissions: ['context:accept', 'staff:read_audit'] },
  { action: 'access.exposure.open', targetId: 'collections' },
  {
    action: 'access.agent-verification.approve',
    targetId: mira,
    result: 'accepted',
    reason: 'The official contributor directory confirms this account.',
  },
  { action: 'content.report.triage', targetId: report, revision: '3' },
  { action: 'access.exposure.close', targetId: 'personal_library', result: 'unchanged' },
  { action: 'access.account.reinstate', targetId: mira },
  { action: 'definitions.publish', targetId: 'sha256:' + '1a4c2de8'.repeat(8) },
  { action: 'access.account.suspend', targetId: mira },
];

export function auditFixture(request: Request | URL): Response {
  const query = (request instanceof URL ? request : new URL(request.url)).searchParams;
  const actorId = query.get('actorId');
  const targetId = query.get('targetId');
  const action = query.get('action');
  const limit = Math.min(6, Number(query.get('limit') || 20));
  const offset = query.get('cursor') === 'older' ? 6 : 0;
  const entries = decisions
    .map((entry, index): Entry => ({
      actorId: viewerId,
      actorHandle: 'river_editor',
      targetHandle: entry.targetId === mira ? 'mira_atlas' : null,
      at: new Date(Date.UTC(2026, 11, 18, 15 - index, 23 - index)).toISOString(),
      reason: null,
      result: 'recorded',
      permissions: [],
      omitted: 0,
      role: null,
      subjectRole: null,
      tier: null,
      revision: null,
      ...entry,
    }))
    .filter(
      (entry) =>
        (!actorId || actorId === entry.actorId) &&
        (!targetId || targetId === entry.targetId) &&
        (!action || action === entry.action) &&
        (!query.has('from') || Date.parse(entry.at) >= Date.parse(query.get('from')!)) &&
        (!query.has('until') || Date.parse(entry.at) < Date.parse(query.get('until')!)),
    );
  return Response.json({
    viewerId,
    items: entries.slice(offset, offset + limit),
    next: offset + limit < entries.length ? 'older' : null,
  } satisfies StaffAuditPage);
}
