import { catalogueCommands, admitted, headers, unavailable as notFound } from './catalogue-commands';
import type { CatalogueReport } from '../../moderation/catalogue-reports-read';
import type { Triage, TriageCase } from '../../moderation/triage-model';
import { changeAssignment } from './report-assignment';
import type { FakeRoute } from '../fake-modules';

export const catalogueReviewer = '0192f3a0-6c1e-7b2a-9d4e-000000000411';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000831';
export const catalogueWorkbenchCursor = 'catalogue-report-window-two';
export const catalogueWorkbenchSubject = 'A railway atlas of the coast';
export const earlierCatalogueReport = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000832',
  target: { kind: 'subject', id: subjectId },
  revisionId: null,
  reason: 'other',
  evidence: 'The publication date on this entry differs from the printed edition.',
  createdAt: '2026-11-02T10:00:00.000Z',
  outcome: null,
  resolvedAt: null,
} satisfies CatalogueReport;
export const selectedCatalogueReport = {
  ...earlierCatalogueReport,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000833',
  evidence: 'The edition description links to an unrelated storefront.',
  createdAt: '2026-11-02T11:00:00.000Z',
} satisfies CatalogueReport;

const reports = [
  {
    ...earlierCatalogueReport,
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000830',
    createdAt: '2026-11-02T09:00:00.000Z',
    evidence: 'The map credits omit the surveyor named on the title page.',
  },
  earlierCatalogueReport,
  selectedCatalogueReport,
];
function createFixture() {
  return {
    hidden: new Set<string>(),
    rows: reports.map((report): CatalogueReport & { triage: Triage } => ({
      ...report,
      triage: {
        revision: 1,
        urgent: report === selectedCatalogueReport,
        assigneeId: report === selectedCatalogueReport ? catalogueReviewer : null,
        offeredTo: null,
      } as Triage,
    })),
    notes: new Map<string, NonNullable<TriageCase['notes']>>(),
  };
}
let active: ReturnType<typeof createFixture> | undefined;

export function prepareCatalogueWorkbenchFixture(): () => void {
  const fixture = createFixture();
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

export const routes: FakeRoute[] = [
  ...catalogueCommands(() => active),
  {
    method: 'GET',
    path: '/v1/catalogue/reports',
    story: ({ request }) => {
      if (!active) return;
      if (!admitted(request)) return notFound;
      const query = new URL(request.url).searchParams;
      const filter = query.get('triage');
      const cursor = query.get('cursor');
      if (cursor && cursor !== catalogueWorkbenchCursor) return { status: 400, code: 'invalid_cursor', headers };
      const ordered = query.get('order') === 'oldest' ? active.rows : [...active.rows].reverse();
      const more = !cursor && !filter && query.get('status') === 'pending';
      const window = cursor ? ordered.slice(1) : more ? ordered.slice(0, 1) : ordered;
      const rows = window.filter(
        ({ triage, outcome }) =>
          (query.get('status') === 'resolved') === !!outcome &&
          (!filter ||
            (filter === 'urgent' && triage.urgent) ||
            (filter === 'mine' &&
              (triage.assigneeId === catalogueReviewer || triage.offeredTo === catalogueReviewer)) ||
            (filter === 'unassigned' && !triage.assigneeId)),
      );
      return {
        status: 200,
        reports: rows,
        next: more ? catalogueWorkbenchCursor : null,
        headers,
      };
    },
  },
  {
    method: 'POST',
    path: new RegExp(`^/v1/reports/(${reports.map(({ id }) => id).join('|')}):triage$`),
    story: async ({ request, match }) => {
      const fixture = active;
      const report = fixture?.rows.find((row) => row.id === match?.[1]);
      if (!fixture || !report) return;
      if (!admitted(request)) return notFound;
      if (!changeAssignment(report, await request.json(), catalogueReviewer, fixture.notes))
        return { status: 409, code: 'conflict', headers };
      return { status: 200, reportId: report.id, revision: report.triage.revision, headers };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/reports/(${reports.map(({ id }) => id).join('|')})$`),
    story: ({ request, match }) => {
      if (!active) return;
      const report = active.rows.find(({ id }) => id === match?.[1]);
      if (!report || !admitted(request)) return notFound;
      return {
        status: 200,
        report,
        inspection: {
          currentTarget: { state: active.hidden.has(subjectId) ? 'unavailable' : 'available' },
          reportedRevision: { state: 'unavailable' },
          viewer: { canDismiss: !report.outcome, canTakeDown: false },
          notes: active.notes.get(report.id) ?? [],
        },
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/subjects/${subjectId}`,
    story: ({ request }) => {
      if (!active) return;
      if (!admitted(request) || active.hidden.has(subjectId)) return notFound;
      return {
        status: 200,
        subject: {
          id: subjectId,
          labels: { en: catalogueWorkbenchSubject },
          descriptions: {},
          type: 'schema:Book',
        },
        headers,
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/subjects/${subjectId}/reports`,
    story: ({ request }) => {
      if (!active) return;
      if (!admitted(request)) return notFound;
      return { status: 200, reports: active.rows, next: null, headers };
    },
  },
];
