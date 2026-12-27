export {
  characterAppearanceOrigin,
  connectionReturnGroup,
  connectionReturnHref,
  connectionReturnWindow,
  connectionWindowFragment,
  organizationHistoryVisitReturn,
  organizationHistoryVisitReturnFragment,
  personBiographyReturn,
  personBiographyReturnFragment,
  subjectCommunityVisitReturn,
  subjectDiscussionReturn,
  subjectGraphVisitReturn,
  crossSubjectLink,
  subjectReadingOrigin,
  subjectRouteSearchLimit,
  subjectVisitReturn,
  subjectVisitReturnHref,
  summaryReadingFragment,
  summaryReadingReturn,
  withSubjectVisitReturn,
  workCastVisitReturn,
  workCastVisitReturnFragment,
  workFranchiseRestartHref,
  workFranchiseReturnHref,
  workTagOriginatingReturn,
  workTagReturn,
  workTagReturnFragment,
  workTagReturnHref,
  zoneVisitReturn,
} from './subject-visit-return';
export type {
  ConnectionReturnWindow,
  OrganizationHistoryVisitReturn,
  PersonBiographyReturn,
  SummaryReadingReturn,
  WorkCastVisitReturn,
  WorkTagReturn,
} from './subject-visit-return';

import { subjectViewHref } from '../../subject/subject-href';
import { withSubjectVisitReturn } from './subject-visit-return';

/** Public handoff for a disclosed publication; the Realm operand and return address grant no authority. */
export function communityPublicationVisitHref(
  subject: { id: string; label: string },
  realmId: string,
  returnTo: string,
  locale: string,
  view: 'overview' | 'discussion' = 'overview',
): string {
  return withSubjectVisitReturn(
    subjectViewHref(subject, locale, view, `realm=${encodeURIComponent(realmId)}`),
    returnTo,
    locale,
  );
}
