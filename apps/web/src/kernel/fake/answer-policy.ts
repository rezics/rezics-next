import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isAnswerMode } from '../../community/realm-community/answer-policy';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { interfaceRealmId } from './realm-home-interface';
import { realmSettingsOwnerId } from './realm-home-interface-settings';

import { answerSettings as settings } from './answer-policy-state';
export { globalAnswersEnabled } from './answer-policy-state';

export const globalAnswerModerator = '01a1a800-0000-7000-8000-000000000132';
let conflict = false;

export function answerPolicyFixture(stale = false, globalMode: 'questions' | 'off' = 'questions') {
  settings.set(interfaceRealmId, { mode: 'off', revision: 0 });
  settings.set(PAGE_GLOBAL_CONTEXT, { mode: globalMode, revision: globalMode === 'off' ? 0 : 2 });
  conflict = stale;
  return () => {
    settings.clear();
    conflict = false;
  };
}

function controls(placeId: string, viewerId: string): FakeRoute[] {
  const path = `/v1/publication-places/${placeId}/answer-policy`;
  const owner = (request: Request) =>
    storyAccountId() === viewerId && request.headers.get('authorization') === 'Bearer recorded-story-token';
  return [
    {
      method: 'GET',
      path,
      story: ({ request }) => ({
        status: 200,
        __responseBody: {
          placeId,
          ...(settings.get(placeId) ?? { mode: 'off', revision: 0 }),
          canManage: owner(request),
        },
      }),
    },
    {
      method: 'PUT',
      path,
      story: async ({ request }) => {
        if (!owner(request)) return { status: 403 };
        const body = (await request.json()) as { mode?: unknown; expectedRevision?: unknown };
        if (!request.headers.has('idempotency-key') || !isAnswerMode(body.mode)) return { status: 400 };
        const revision = settings.get(placeId)?.revision ?? 0;
        if (conflict) {
          conflict = false;
          settings.set(placeId, { mode: 'discussions', revision: revision + 1 });
          return { status: 412, code: 'precondition_failed' };
        }
        if (body.expectedRevision !== revision) return { status: 412, code: 'precondition_failed' };
        settings.set(placeId, { revision: revision + 1, mode: body.mode });
        return { status: 204 };
      },
    },
  ];
}

export const routes = [
  ...controls(interfaceRealmId, realmSettingsOwnerId),
  ...controls(PAGE_GLOBAL_CONTEXT, globalAnswerModerator),
];
