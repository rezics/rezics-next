import { SESSION_HEADER } from '@rezics/client';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import type { ReporterStatus } from '../../../moderation/reporter-status-model';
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

/** Supply only the selected private report reads. Every route still prepares its own signed-in visit. */
export function prepareReportReads(read: (url: URL) => object | undefined) {
  return () => {
    const release = prepareStoryServerRequests();
    const previous = globalThis.fetch;
    async function fetcher(...[input, init]: Parameters<typeof fetch>) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin !== storyKernelOrigin || (!url.pathname.startsWith('/v1/reports/') && url.pathname !== rulesPath))
        return previous(input, init);
      const request = new Request(input, init);
      if (request.method !== 'GET' || !request.headers.has('authorization')) return new Response(null, { status: 403 });
      const body = read(url);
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
