import { purchaseSubjectId } from './purchase-subject';
import type { EditionRevision } from '../../content-editions/contract';
import { fixedEditionTerms } from './entitlements';
import { storyAccountId, storyViewerId } from './identities';
import type { FakeRoute } from '../fake-modules';

let published: EditionRevision | undefined;
export function showPurchasedEdition(revision: EditionRevision) {
  const { resource, version } = fixedEditionTerms.benefit;
  if (
    revision.editionId !== resource.id ||
    revision.revisionId !== version.revisionId ||
    revision.sha256 !== version.sha256 ||
    revision.licence !== fixedEditionTerms.source.licence
  )
    throw new Error('The reader fixture must match the purchased edition capture');
  published = revision;
  return () => {
    published = undefined;
  };
}

let unavailableEditionId: string | null = null;

export function setEntitlementReaderUnavailableEditionId(id: string): void {
  unavailableEditionId = id;
}

export function resetEntitlementReaderUnavailable(): void {
  unavailableEditionId = null;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/contentEditions\/([^/]+)(?:\/revision)?$/,
    story: ({ match, request }) => {
      if (unavailableEditionId && match?.[1] === unavailableEditionId)
        return { status: 503, code: 'dependency_unavailable' };
      if (!published || match?.[1] !== published.editionId) return;
      if (!request.headers.has('authorization') || storyAccountId() !== storyViewerId)
        return { status: 404, code: 'not_found' };
      const { editionId, revisionId, sha256, licence } = published;
      return {
        status: 200,
        __responseBody: new URL(request.url).pathname.endsWith('/revision')
          ? published
          : {
              editionId,
              revisionId,
              sha256,
              licence,
              editionRevision: '1',
              state: 'published',
              creatorAccountId: fixedEditionTerms.creatorAccountId,
              targetSubjectId: purchaseSubjectId,
            },
      };
    },
  },
];
