import type { FakeRoute } from '../fake-modules';
import { managedDiscussionFixture } from './managed-classification';
import { interfaceRealmId } from './realm-home-interface';

let changing: { refused: boolean } | undefined;

/** One author starts before the Realm adds a required Section. */
export function prepareChangedDiscussionForm() {
  const visit = { refused: false };
  changing = visit;
  return () => {
    if (changing === visit) changing = undefined;
  };
}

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
      if (realmId === interfaceRealmId && (!changing || changing.refused))
        return { status: 200, ...managedDiscussionFixture(realmId) };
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
  {
    method: 'POST',
    path: '/v1/threads',
    story: async ({ request }) => {
      const visit = changing;
      if (!visit || visit.refused) return;
      const body = (await request.json()) as {
        placeId: string;
        classification?: { policyRevision: number; choices: string[] };
      };
      if (changing !== visit || body.placeId !== interfaceRealmId || !request.headers.has('authorization')) return;
      if (body.classification?.policyRevision !== 0 || body.classification.choices.length) return { status: 400 };
      visit.refused = true;
      return {
        status: 409,
        __responseBody: {
          type: 'https://rezics.com/problems/conflict',
          title: 'Conflict',
          status: 409,
          code: 'conflict',
          retryable: false,
          effect_status: 'not_applied',
          request_id: 'form-changed',
        },
      };
    },
  },
];
