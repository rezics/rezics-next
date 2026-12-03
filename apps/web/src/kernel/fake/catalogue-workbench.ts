import type { CatalogueReport } from '../../moderation/catalogue-reports-read';
import type { FakeRoute } from '../fake-modules';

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

const reports = [earlierCatalogueReport, selectedCatalogueReport];
let active: object | undefined;

export function prepareCatalogueWorkbenchFixture(): () => void {
  const fixture = {};
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

const headers = { 'cache-control': 'private, no-store' };
const notFound = { status: 404, code: 'not_found', headers };
function admitted(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token';
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/catalogue/reports',
    story: ({ request }) => {
      if (!active) return;
      if (!admitted(request)) return notFound;
      const query = new URL(request.url).searchParams;
      if (query.get('cursor') === null)
        return { status: 200, reports: [earlierCatalogueReport], next: catalogueWorkbenchCursor, headers };
      if (
        query.get('cursor') === catalogueWorkbenchCursor &&
        query.get('status') === 'pending' &&
        query.get('order') === 'oldest' &&
        query.get('targetKind') === 'subject'
      )
        return { status: 200, reports, next: null, headers };
      return { status: 400, code: 'invalid_cursor', headers };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/reports/(${reports.map(({ id }) => id).join('|')})$`),
    story: ({ request, match }) => {
      if (!active) return;
      const report = reports.find(({ id }) => id === match?.[1]);
      if (!report || !admitted(request)) return notFound;
      return {
        status: 200,
        report,
        inspection: {
          currentTarget: { state: 'available' },
          reportedRevision: { state: 'unavailable' },
          viewer: { canDismiss: true, canTakeDown: true },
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
      if (!admitted(request)) return notFound;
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
      return { status: 200, reports, next: null, headers };
    },
  },
];
