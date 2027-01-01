import { catalogueCommands, admitted, headers, unavailable } from './catalogue-commands';
import type { CatalogueReport } from '../../moderation/catalogue-reports-read';
import type { FakeRoute } from '../fake-modules';

export const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000301';
export const otherSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000302';
export const reports: CatalogueReport[] = [
  {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000401',
    target: { kind: 'subject', id: subjectId },
    revisionId: null,
    reason: 'other',
    evidence: 'The catalogue entry exposes a personal address.',
    createdAt: '2026-10-28T10:00:00.000Z',
    outcome: null,
    resolvedAt: null,
  },
  {
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000402',
    target: { kind: 'subject', id: otherSubjectId },
    revisionId: null,
    reason: 'spam',
    evidence: 'Repeated promotional content.',
    createdAt: '2026-10-27T09:30:00.000Z',
    outcome: 'actioned',
    resolvedAt: '2026-10-28T09:00:00.000Z',
  },
];

const accountReport: CatalogueReport = {
  ...reports[0]!,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000404',
  target: { kind: 'account', id: '0192f3a0-6c1e-7b2a-9d4e-000000000304' },
  reason: 'spam',
  evidence: 'This profile sent the same map auction invitation to several members of our reading group.',
};
const older = {
  ...reports[0]!,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000403',
  evidence: 'The catalogue description includes a private street address after the map credits.',
  createdAt: '2026-10-25T12:45:00.000Z',
};
const books = new Map([
  [
    subjectId,
    {
      title: 'Night Train — illustrated edition',
      description: 'The first illustrated printing of the railway stories, with a foreword by the translator.',
    },
  ],
  [otherSubjectId, { title: 'The bridges of the north coast', description: '' }],
]);
const cursor = 'earlier-catalogue-reports';
export type ReviewScenario = 'loaded' | 'empty' | 'denied' | 'retry' | 'lost';
let active: { rows: CatalogueReport[]; hidden: Set<string>; scenario: ReviewScenario; lostKey?: string } | undefined;

export function prepareCatalogueReview(scenario: ReviewScenario) {
  const visit = { scenario, rows: structuredClone([...reports, older, accountReport]), hidden: new Set<string>() };
  if (scenario === 'lost') {
    visit.rows[1]!.outcome = null;
    visit.rows[1]!.resolvedAt = null;
  }
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: new RegExp(`^/v1/reports/(${[...reports, older].map((report) => report.id).join('|')})$`),
    story: ({ request, match }) => {
      const report = active?.rows.find((row) => row.id === match?.[1]);
      if (!report) return;
      if (!admitted(request)) return unavailable;
      return {
        status: 200,
        report,
        headers,
        inspection: {
          currentTarget: { state: 'withheld', value: null, destination: null },
          reportedRevision: { state: 'unavailable', value: null, destination: null },
          viewer: { canDismiss: report.outcome === null, canTakeDown: false },
        },
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/reports/${accountReport.id}`,
    story: ({ request }) => {
      const report = active?.rows.find((row) => row.id === accountReport.id);
      if (!report) return;
      if (!admitted(request)) return unavailable;
      return {
        status: 200,
        report,
        headers,
        inspection: {
          currentTarget: {
            state: 'available',
            value: { id: report.target.id, handle: 'coastal-atlas', displayName: 'Coastal Atlas Club' },
            destination: null,
          },
          reportedRevision: { state: 'unavailable', value: null, destination: null },
          viewer: { canDismiss: report.outcome === null, canTakeDown: false },
        },
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/catalogue/reports',
    story: ({ request }) => {
      if (!active) return;
      if (!admitted(request)) return unavailable;
      if (active.scenario === 'denied') return unavailable;
      if (active.scenario === 'empty') return { status: 200, reports: [], next: null, headers };
      if (active.scenario === 'retry') {
        active.scenario = 'loaded';
        return { status: 503, code: 'unavailable', headers };
      }
      const query = new URL(request.url).searchParams;
      if (query.has('targetKind'))
        return {
          status: 200,
          reports: active.rows.filter((row) => row.target.kind === query.get('targetKind')),
          next: null,
          headers,
        };
      return query.get('cursor') === cursor
        ? { status: 200, reports: active.rows.slice(2, 3), next: null, headers }
        : { status: 200, reports: active.rows.slice(0, 2), next: cursor, headers };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/subjects/(${subjectId}|${otherSubjectId})(/reports)?$`),
    story: ({ request, match }) => {
      if (!active || !match) return;
      const id = match[1]!;
      if (!admitted(request)) return unavailable;
      if (match[2])
        return { status: 200, reports: active.rows.filter((row) => row.target.id === id), next: null, headers };
      if (active.hidden.has(id)) return unavailable;
      const book = books.get(id)!;
      return {
        status: 200,
        subject: { id, labels: { en: book.title }, descriptions: { en: book.description }, type: 'schema:Book' },
        headers,
      };
    },
  },
  {
    method: 'POST',
    path: `/v1/subjects/${subjectId}:hide`,
    story: ({ request }) => {
      if (active?.scenario !== 'lost') return;
      const key = request.headers.get('idempotency-key');
      if (!admitted(request) || !key) return unavailable;
      if (!active.lostKey) {
        active.lostKey = key;
        return { status: 503, code: 'unavailable', headers };
      }
      if (active.lostKey !== key) return { status: 409, code: 'conflict', headers };
      active.scenario = 'loaded';
      // Only the retry of this exact intent reaches the normal fixture handler.
    },
  },
  ...catalogueCommands(() => active),
];
