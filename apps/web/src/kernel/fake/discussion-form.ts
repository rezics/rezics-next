import type { FakeRoute } from '../fake-modules';
import { managedDiscussionFixture } from './managed-classification';
import { clubAccessDenied, interfaceRealmId } from './realm-home-interface';

let changing: { refused: boolean } | undefined;

/** One author starts before the Realm adds a required Section. */
export function prepareChangedDiscussionForm() {
  const visit = { refused: false };
  changing = visit;
  return () => {
    if (changing === visit) changing = undefined;
  };
}

let missingSection: { keepManagerOption: boolean } | undefined;

export function prepareMissingSection(keepManagerOption: boolean) {
  const visit = { keepManagerOption };
  missingSection = visit;
  return () => {
    if (missingSection === visit) missingSection = undefined;
  };
}

// Writers read the Realm's publication form without a directory grant.
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/realms\/[0-9a-f-]{36}\/discussionForm$/,
    story: ({ request }) => {
      if (!request.headers.has('authorization')) return { status: 401 };
      const url = new URL(request.url);
      const realmId = url.pathname.split('/')[3]!;
      if (realmId === interfaceRealmId && clubAccessDenied(request)) return { status: 404 };
      if (url.search) return { status: 400 };
      if (realmId === interfaceRealmId && (!changing || changing.refused)) {
        const page = managedDiscussionFixture(realmId);
        if (missingSection) {
          // Both local children depend on the now unavailable Subject. Only the last branch may remain.
          const section = page.fields[0]!;
          section.options[0] = { id: section.options[0]!.id, managerOnly: false };
          if (missingSection.keepManagerOption) {
            const parent = '01a1a800-0000-7000-8000-000000003020';
            section.options.push(
              { id: parent, label: 'Announcements', managerOnly: true },
              {
                id: '01a1a800-0000-7000-8000-000000003021',
                label: 'Editorial updates',
                managerOnly: false,
                parentId: parent,
              },
            );
          }
        }
        return { status: 200, ...page };
      }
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
