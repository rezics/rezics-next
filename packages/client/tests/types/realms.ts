import type {
  KernelClient,
  PublicationCommand,
  RealmPublicationPreparation,
  RealmClaimReviewInspection,
  RealmClaimReviewPage,
  RealmClaimReviewQuery,
} from '../../src/index.ts';

const requestId = '019a1b2c-3d4e-7f00-8a00-000000000001';
export const query = { inspectRequestId: requestId, limit: 20 } satisfies RealmClaimReviewQuery;
export const pending: RealmClaimReviewPage = {
  claimRequests: [
    {
      realmId: '019a1b2c-3d4e-7f00-8a00-000000000002',
      requestId,
      claimantAccountId: '019a1b2c-3d4e-7f00-8a00-000000000003',
      state: 'pending',
      orphanedAt: '2026-11-04T00:00:00.000Z',
      claimEligibleAt: '2026-12-04T00:00:00.000Z',
      requestedAt: '2026-12-04T00:00:01.000Z',
      claimant: { label: '@alice', href: '/@alice' },
      approvalAdvice: {
        method: 'POST',
        destination: `/v1/realms/019a1b2c-3d4e-7f00-8a00-000000000002/claimRequests/${requestId}:approve`,
        requiredAction: 'realm:approve_claim',
        requiredHeader: 'Idempotency-Key',
      },
    },
  ],
  next: null,
  selectedRequest: null,
  realmPresentation: { state: 'unavailable' },
};
export const approved: RealmClaimReviewInspection = {
  requestId,
  state: 'approved',
  orphanedAt: '2026-11-04T00:00:00.000Z',
  requestedAt: '2026-12-04T00:00:01.000Z',
  approvedAt: '2026-12-04T00:01:00.000Z',
  currentEpisode: false,
};

type RealmPath = ReturnType<KernelClient['realms']>;
type PublicationPath = ReturnType<RealmPath['publications']>;
type PreparationRead = Awaited<ReturnType<PublicationPath['preparation']['get']>>;

const preparation: RealmPublicationPreparation = {
  realm: {
    realmId: 'realm-1',
    contextId: 'context-1',
    title: { state: 'available', value: 'Realm' },
  },
  subject: {
    originalId: 'subject-1',
    currentId: 'subject-2',
    presentation: {
      original: { label: { state: 'unavailable' }, cover: { state: 'unavailable' } },
      terminal: { label: { state: 'unavailable' }, cover: { state: 'unavailable' } },
    },
  },
  current: { publicationId: 'publication-1', verdict: 'withdraw', decidedAt: '2026-11-04T00:00:00Z' },
  commands: {
    publish: {
      method: 'POST',
      href: '/v1/realms/realm-1/publications',
      subjectId: 'subject-1',
      expectedHead: 'publication-1',
      ifMatch: JSON.stringify('publication-1'),
    },
    withdraw: {
      method: 'POST',
      href: '/v1/realms/realm-1/publications/subject-1:withdraw',
      subjectId: 'subject-1',
      expectedHead: 'publication-1',
      ifMatch: JSON.stringify('publication-1'),
    } satisfies PublicationCommand,
    reject: null,
  },
  viewer: { accountId: 'account-1', clientId: 'client-1', authnEpoch: 3 },
  recovery: { requestIdentity: 'unknown', replay: 'original-command' },
};

export const clientResponse: NonNullable<PreparationRead['data']> = { preparation };
