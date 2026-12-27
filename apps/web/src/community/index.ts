/** Public visit composition: applications consume capabilities; route/session hosts bind their real producers. */
export { DiscussionViews } from './realm-community/discussion-views';
export { RealmPage, RealmShelf } from './realm-page';
export type {
  CommunityVisitApplication,
  CommunitySession,
  CommunityRealmReading,
  RealmShelfTransport,
} from './contract/visit';
export { createCommunityReading } from './adapters/visit-reading';
export type { NativeRealmHomeOperations } from './realm-home-native';
export type { RealmPageData, RealmHome, PublishedSubject } from './realm-page-model';
export type { RealmPublicationCompletion } from './realm-community/completion';
export { AuthoringDepartureBoundary } from '../threads/authoring-departure';
export { addressedRealmQuery, realmPageQuery } from './realm-queries';
export { realmPageHead } from './realm-head';
export {
  awaitRealmPageRead,
  bindHydratedRealmPage,
  captureRealmPageAdmission,
  isObsoleteRealmPageRead,
  ObsoleteRealmPageReadError,
  releaseRealmPageRead,
  realmPageAdmissionFor,
  realmPageQueryResultIsCurrent,
  realmPageReadWasCancelled,
  realmPageReadResultWasReplaced,
  realmPageSessionSource,
  RealmPageLifetimeHost,
} from './realm-page-lifetime';
export type { RealmPageAdmission, RealmPageTarget } from './realm-page-lifetime';
export { CommunityResourceAccess } from './adapters/resource-access';
