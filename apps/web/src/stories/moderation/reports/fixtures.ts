import { SESSION_HEADER } from '@rezics/client';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import type { ReporterStatus } from '../../../moderation/reporter-status-model';
import type { ReporterHistoryEntry } from '../../../moderation/reporter-history/model';
import { rulesPath } from './rule';

export const submittedReport: ReporterStatus = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
  target: { kind: 'post', id: '0192f3a0-6c1e-7b2a-9d4e-000000000002' },
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
  reason: 'spam',
  evidence: 'Repeated advertising appeared in this discussion. I submitted this report from the post menu.',
  reporterId: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  createdAt: '2026-10-30T10:00:00.000Z',
  resolvedAt: null,
  outcome: null,
  targetAvailability: 'available',
};

export const postFiling = {
  reportId: '0192f3a0-6c1e-7b2a-9d4e-000000000813',
  targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000013',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000113',
  reporterId: submittedReport.reporterId,
} as const;

export const reporterStatusViewports = {
  phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
  desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
};

/** Each route prepares its own signed-in visit. Only the account pair accepts a withdrawal. */
export function prepareReportReads(
  read: (url: URL) => object | undefined,
  withdraw?: (id: string) => object | undefined,
) {
  return () => {
    const release = prepareStoryServerRequests();
    const previous = globalThis.fetch;
    async function fetcher(...[input, init]: Parameters<typeof fetch>) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin !== storyKernelOrigin || (!url.pathname.startsWith('/v1/reports/') && url.pathname !== rulesPath))
        return previous(input, init);
      const request = new Request(input, init);
      if (!request.headers.has('authorization')) return new Response(null, { status: 403 });
      let body: object | undefined;
      if (request.method === 'GET') body = read(url);
      else {
        const command = /^\/v1\/reports\/([\da-f-]+):withdraw$/.exec(url.pathname);
        if (!withdraw || request.method !== 'POST' || !command || !request.headers.has('idempotency-key'))
          return new Response(null, { status: 403 });
        body = withdraw(command[1]!);
      }
      return body
        ? Response.json(body, {
            headers: { [SESSION_HEADER]: 'story-casework-source', 'cache-control': 'private, no-store' },
          })
        : new Response(null, { status: 404 });
    }
    globalThis.fetch = Object.assign(fetcher, { preconnect: previous.preconnect });
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
      release();
    };
  };
}

// Both ID pairs collide when abbreviated without peers. Only the second profile disappears on refresh.
const accountReports = ['Mira', 'Ren'].map((name, index) => ({
  name,
  id: `01a17a3b-0884-721b-91e${index}-d7ffd7bb58f3`,
  target: { kind: 'account' as const, id: `0192f3a0-6c1e-7b2a-9d4${index}-000000000013` },
}));

export function prepareAccountReports() {
  const withdrawn = new Set<string>();
  let secondReads = 0;
  function receipt({ id, target, name }: (typeof accountReports)[number]) {
    const unavailable = id === accountReports[1]!.id && secondReads > 1;
    return {
      id,
      target,
      reporterId: submittedReport.reporterId,
      createdAt: submittedReport.createdAt,
      reason: 'spam',
      evidence: null,
      revisionId: null,
      targetAvailability: unavailable ? 'unavailable' : 'available',
      ...(!unavailable && { currentAccountHandle: name.toLowerCase() }),
      outcome: withdrawn.has(id) ? 'withdrawn' : null,
      resolvedAt: withdrawn.has(id) ? '2026-10-30T10:02:00.000Z' : null,
    } satisfies ReporterStatus;
  }
  return prepareReportReads(
    (url) => {
      if (url.pathname === '/v1/reports/me') {
        const entries = accountReports.map((account): ReporterHistoryEntry => {
          const { reporterId: _, targetAvailability, currentAccountHandle: _handle, ...report } = receipt(account);
          const open = { method: 'GET' as const, href: `/v1/reports/${report.id}` };
          const href = `/@${account.name.toLowerCase()}`;
          const available = targetAvailability === 'available';
          return {
            ...report,
            targetSummary: available ? { state: 'available', label: account.name, href } : { state: 'unavailable' },
            viewer: { ownsReport: true },
            actions: { open, follow: open, target: available ? { method: 'GET', href } : null },
          };
        });
        return {
          state: 'ready',
          entries,
          selectedReportId: null,
          nextCursor: null,
          retry: { cursor: null },
          viewer: { kind: 'reporter' },
        };
      }
      const entry = accountReports.find(({ id }) => url.pathname === `/v1/reports/${id}`);
      if (!entry || url.searchParams.get('view') !== 'reporter') return;
      if (entry === accountReports[1]) secondReads++;
      return { report: receipt(entry) };
    },
    (id) => {
      if (!accountReports.some((entry) => entry.id === id)) return;
      withdrawn.add(id);
      return { reportId: id, outcome: 'withdrawn' };
    },
  )();
}
