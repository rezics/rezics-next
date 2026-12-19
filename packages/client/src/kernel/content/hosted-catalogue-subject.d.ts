import type { latestHostedChapter } from './hosted-chapter-releases.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { type HostedDependencies } from './hosted-chapters-model.ts';
import { type HostedSubjectCataloguePage, type HostedSubjectCatalogueQuery } from './hosted-catalogue-subject-model.ts';
export type { HostedSubjectCatalogueItem, HostedSubjectCataloguePage, HostedSubjectCatalogueQuery, HostedSubjectCatalogueRow, } from './hosted-catalogue-subject-model.ts';
export { hostedSubjectPageLimit } from './hosted-catalogue-subject-model.ts';
export { hostedSubjectCursorBinding } from './hosted-catalogue-subject-cursor.ts';
export declare function listHostedCataloguesForSubject(deps: HostedDependencies, subjectId: string, query: HostedSubjectCatalogueQuery, context: ReadContext, readChapter?: typeof latestHostedChapter): Promise<{
    value: HostedSubjectCataloguePage;
    anchors: AnchoredPosition[];
}>;
export { HOSTED_PAGE_LIMIT as HOSTED_SUBJECT_PAGE_LIMIT } from './hosted-chapters-limits.ts';
