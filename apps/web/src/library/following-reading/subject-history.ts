import { recentRevisionLinks, type RecentChanges } from '../../features/catalogue/recent-subject-changes';

export const subjectLimit = 4;

type Revision = NonNullable<ReturnType<typeof recentRevisionLinks>>[number] & { reviewed: boolean };
export type SubjectHistory =
  | { state: 'reading' }
  | { state: 'failed'; reason: Exclude<RecentChanges['kind'], 'ready'> }
  | { state: 'ready'; revisions: Revision[] };

/** Retain only the first few native revision summaries. The page's advice and continuation stay out of the desk. */
export function recentSubjectHistory(
  result: RecentChanges,
  id: string,
  locale: string,
  previous: SubjectHistory | undefined,
): SubjectHistory {
  if (result.kind !== 'ready') return { state: 'failed', reason: result.kind };
  const links = recentRevisionLinks(result.page, id, locale);
  if (!links) return { state: 'failed', reason: 'unavailable' };
  const revisions = links.map(({ revision, kind, href }) => {
    const reviewed =
      previous?.state === 'ready' &&
      previous.revisions.some((row) => row.revision === revision && row.kind === kind && row.reviewed);
    return { revision, kind, href, reviewed };
  });
  return { state: 'ready', revisions };
}
