import { nativeBodyTarget } from '@rezics/reader/languages';
import { releaseStoryChapter } from './hosted-book-release-story';
import { harborBook } from '../fixtures/book-catalogue-stress';
import type { FakeRoute } from '../fake-modules';
import detailRecording from '../recorded/library-progress-session.json';
import listRecording from '../recorded/library-progress-sessions.json';

const stored = detailRecording.progressSession;
const complete = {
  state: 'completed',
  completedAt: '2026-10-26T18:25:00.000Z',
  subjectId: harborBook.id,
  subject: { ...stored.subject, ...harborBook },
} as const;
const actions = {
  open: { allowed: true, reason: null },
  edit: { allowed: true, reason: null },
  complete: { allowed: false, reason: 'session_not_active' },
  abandon: { allowed: false, reason: 'session_not_active' },
};

let active: object | undefined;

export function prepareHostedBookProgressReturn() {
  const fixture = {};
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function admitted(request: Request) {
  return !!active && request.headers.get('authorization') === 'Bearer recorded-story-token';
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/progressSessionDiscovery',
    story: ({ request }) => {
      if (!admitted(request)) return;
      const row = listRecording.progressSessions.find(({ id }) => id === stored.id)!;
      const query = new URL(request.url).searchParams;
      const state = query.get('state');
      const subject = query.get('subjectId');
      const selected = (!state || state === 'completed') && (!subject || subject === complete.subjectId);
      return {
        status: 200,
        viewerState: 'signed_in',
        progressSessions: selected ? [{ ...row, ...complete, allowedActions: actions }] : [],
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/progressSessions/${stored.id}`,
    story: async ({ request }) => {
      if (!admitted(request)) return;
      const { address } = await releaseStoryChapter('earlier');
      const { publication, selection } = address;
      return {
        status: 200,
        progressSession: {
          ...stored,
          ...complete,
          hostedSource: {
            catalogueId: publication.id,
            publicationRevisionId: publication.releaseRevisionId,
            occurrenceId: selection.occurrenceId,
            bodyLanguage: selection.bodyLanguage,
            ...nativeBodyTarget(selection.body),
          },
        },
      };
    },
  },
];
