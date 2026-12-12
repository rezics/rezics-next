import type { ChangesFailure, ChangesRead, RevisionRow } from '../../features/catalogue/subject-changes';
import { subjectRevisionHref } from '../../features/catalogue/subject-changes-navigation';

export const subjectLimit = 4;
const revisionLimit = 3;

type Revision = RevisionRow & { href: string; reviewed: boolean };
export type SubjectHistory =
  | { state: 'reading' }
  | { state: 'failed'; reason: ChangesFailure['kind'] }
  | { state: 'ready'; revisions: Revision[] };

/** Retain only the first few native revision summaries. The page's advice and continuation stay out of the desk. */
export function recentSubjectHistory(
  result: ChangesRead,
  id: string,
  locale: string,
  previous: SubjectHistory | undefined,
): SubjectHistory {
  if (result.kind !== 'ready') return { state: 'failed', reason: result.kind };
  const { page } = result;
  const unavailable = { state: 'failed', reason: 'unavailable' } as const;
  if (page.id !== id || !Array.isArray(page.revisions) || page.revisions.length > 20) return unavailable;
  const revisions: Revision[] = [];
  for (const { revision, kind } of page.revisions.slice(0, revisionLimit)) {
    const href = subjectRevisionHref(page, locale, { id, revision });
    const last = revisions.at(-1);
    if (!href || !Number.isSafeInteger(revision) || typeof kind !== 'string' || (last && last.revision <= revision))
      return unavailable;
    const reviewed =
      previous?.state === 'ready' &&
      previous.revisions.some((row) => row.revision === revision && row.kind === kind && row.reviewed);
    revisions.push({ revision, kind, href, reviewed });
  }
  return { state: 'ready', revisions };
}
