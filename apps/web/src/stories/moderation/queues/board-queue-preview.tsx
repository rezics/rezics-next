import type { Appeal } from '../../../moderation/appeals-read';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { PageStory } from '../../page';
import { moderationQueueFixture } from './fixtures';

export const boardQueuePath = '/audiences/community/moderation';

// Native-shaped capture of a pending appeal. The post is withheld by the current source.
export const pendingAppeal = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
  decisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  appellantId: '0192f3a0-6c1e-7b2a-9d4e-000000000005',
  statement: 'I did not intend to share identifying information. Please review the decision independently.',
  createdAt: '2026-10-30T01:00:00.000Z',
  decision: {
    statement: 'The reply is withheld while its personal information is reviewed.',
    target: { kind: 'post', id: '0192f3a0-6c1e-7b2a-9d4e-000000000050' },
  },
  canResolve: true,
} satisfies Appeal;

type QueueFixture = 'moderator' | 'empty-appeals' | 'denied';

function prepareQueue(fixture: QueueFixture) {
  return () => {
    const previous = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const isReports = url.pathname === '/v1/audiences/community/reports';
      const isAppeals = url.pathname === '/v1/audiences/community/appeals';
      if (url.origin !== storyKernelOrigin || (!isReports && !isAppeals)) return previous(input, init);
      const request = new Request(input, init);
      if (request.method !== 'GET') return Response.json({ code: 'method_not_allowed' }, { status: 405 });
      if (!request.headers.has('authorization') || fixture === 'denied')
        return Response.json({ code: 'denied' }, { status: 403 });
      if (isAppeals) return Response.json({ appeals: fixture === 'empty-appeals' ? [] : [pendingAppeal], next: null });
      const kind = url.searchParams.get('targetKind');
      const status = url.searchParams.get('status');
      const reports =
        status === 'resolved'
          ? []
          : moderationQueueFixture.reports.filter(({ target }) => !kind || kind === 'all' || kind === target.kind);
      return Response.json({ reports, next: null });
    }) as typeof fetch;
    globalThis.fetch = fetcher;
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    };
  };
}

const fixtures = {
  moderator: prepareQueue('moderator'),
  'empty-appeals': prepareQueue('empty-appeals'),
  denied: prepareQueue('denied'),
};

export function BoardQueuePreview({ search = '', fixture = 'moderator' }: { search?: string; fixture?: QueueFixture }) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={boardQueuePath + search}
      prepareFixture={fixtures[fixture]}
    />
  );
}
