import {
  CATALOGUE_CREATE_PARENT_ID,
  CATALOGUE_CREATE_PARENT_TYPE,
  allowedCreateAuthority,
} from '../../features/catalogue/identity-intake';
import { candidateContext, type CandidateSlot } from '../../subject/candidates';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';

export const catalogueContributor = '01939240-28a1-7c61-870c-f64ca28d03f1';

type Resource = { type: string; id: string };

/** Compare a candidate query or adoption body with the address derived from a statement. */
export function fixtureSlot(property: string, slot?: CandidateSlot | URLSearchParams) {
  const part = (key: keyof CandidateSlot) => (slot instanceof URLSearchParams ? slot.get(key) : slot?.[key]);
  return JSON.stringify([property, part('target'), part('key'), part('sameAs')]);
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (
        storyAccountId() !== catalogueContributor ||
        request.headers.get('authorization') !== 'Bearer recorded-story-token'
      )
        return;
      const { resources } = (await request.json()) as { resources: Resource[] };
      const parent = resources[0];
      if (
        resources.length !== 1 ||
        parent?.type !== CATALOGUE_CREATE_PARENT_TYPE ||
        parent.id !== CATALOGUE_CREATE_PARENT_ID
      )
        return;
      const { action, operations } = allowedCreateAuthority;
      return { status: 200, resources: [{ ...parent, viewerActions: [{ action, operations }] }] };
    },
  },
];

/** A contributor can propose on the recorded Global works. Selection remains a separate decision. */
export function relationActions(request: Request, body: unknown, subjects: readonly string[], canPropose: boolean) {
  if (request.method !== 'POST' || !request.headers.has('authorization')) return new Response(null, { status: 403 });
  const { resources } = body as { resources: Resource[] };
  return Response.json({
    resources: resources.map(({ type, id }) => {
      if (type === 'semantic.context' && id === candidateContext) {
        return {
          type,
          id,
          viewerActions: canPropose ? [{ action: 'statement:propose', operations: ['subject.propose'] }] : [],
        };
      }
      if (type === 'semantic.subject' && subjects.includes(id)) {
        return { type, id, viewerActions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }] };
      }
      return { type, id, error: 'not_found' };
    }),
  });
}
