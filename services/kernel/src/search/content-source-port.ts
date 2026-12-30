/** Search-owned Content and Community capabilities used by Realm scope, review discovery and Realm indexing. */

type AboutReader = typeof import('../content/index.ts').prepareAboutText;
type AboutParameters = Parameters<AboutReader>;
type ContentAboutApi = {
  prepareAboutText(deps: Omit<AboutParameters[0], 'contentAccess'>, input: AboutParameters[2]): ReturnType<AboutReader>;
};

type ContentKnowledgeApi = Pick<typeof import('../content/index.ts'), 'createKnowledgeDiscoverySource'>;

type ContentRealmApi = Pick<typeof import('../content/realm-subject-source.ts'), 'createRealmSubjectSource'>;
type ContentReviewApi = Pick<
  typeof import('../content/review-discovery.ts'),
  'createReviewDiscoverySource' | 'REVIEW_DISCOVERY_PAGE_LIMIT' | 'REVIEW_DISCOVERY_READ_LIMIT'
>;
type ContentReviewChangeApi = Pick<
  typeof import('../content/review-discovery-changes.ts'),
  'readReviewDiscoveryChanges' | 'readReviewDiscoveryJournalHeads' | 'refreshReviewDiscoveryChanges'
>;
type CommunityRealmApi = Pick<
  typeof import('../community/realm-discovery.ts'),
  'realmDiscoveryInvalidation' | 'REALM_DISCOVERY_NATIVE_EVENTS'
>;

export type SearchContentSourcePort = Readonly<
  ContentAboutApi &
    ContentKnowledgeApi &
    ContentRealmApi &
    ContentReviewApi &
    ContentReviewChangeApi &
    CommunityRealmApi
>;
