import type { FakeRoute } from '../fake-modules';
import { managedDiscussionFixture } from './managed-classification';
import { interfaceRealmId } from './realm-home-interface';

// Writers read the public Realm's publication form without a directory grant.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/realms\/[0-9a-f-]{36}\/discussionForm$/,
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 401 };
      const url = new URL(request.url);
      const realmId = url.pathname.split('/')[3]!;
      if (url.search) return { status: 400 };
      if (realmId === interfaceRealmId) return { status: 200, ...managedDiscussionFixture(realmId) };
      return {
        status: 200,
        realmId,
        canManage: false,
        supportsAnswerStatus: false,
        coverage: 'current',
        policyRevision: 0,
        fields: [],
        subjects: [],
        thread: null,
        discussions: [],
        nextCursor: null,
      };
    },
  },
];
