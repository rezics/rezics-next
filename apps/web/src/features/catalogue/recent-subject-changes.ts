import { createServerFn } from '@tanstack/react-start';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { candidateAuthorization } from '../../subject/candidate-admission';
import { originalLanguage } from '../../subject/language';
import { subjectHref } from '../../subject/subject-href';
import { pageText } from '../pages/reading-values';
import { originalReaderInput } from './editor-reader-input';
import type { ChangesFailure, ChangesPage, RevisionRow } from './subject-changes';
import { changesFailure } from './subject-changes-detail';
import { subjectRevisionHref } from './subject-changes-navigation';
import { readRevisionWindow } from './subject-revision-window';

const limit = 3;
const entry = v.strictObject({ id: v.pipe(v.string(), v.uuid()), locale: v.pipe(v.string(), v.maxLength(35)) });

type Revision = Pick<RevisionRow, 'revision' | 'kind'>;
type Failure = Pick<ChangesFailure, 'kind'>;
type RecentPage = Pick<ChangesPage, 'id' | 'title' | 'href'> & { revisions: Revision[] };
export type RecentChanges = Failure | { kind: 'ready'; page: RecentPage };

/** Only return the first three revision labels and their current public destination. */
export const loadRecentSubjectChanges = createServerFn({ method: 'POST', strict: false })
  .validator(originalReaderInput((input: v.InferInput<typeof entry>) => v.parse(entry, input)))
  .handler(async ({ data: { id, locale, expectedReader } }): Promise<RecentChanges> => {
    const authorization = await candidateAuthorization(expectedReader);
    if (!authorization) return { kind: 'denied' };
    try {
      const window = await readRevisionWindow(kernelClient(locale), id, { authorization }, limit);
      if (window.kind !== 'ready') return { kind: window.kind };
      const { current, revisions } = window;
      if (!revisions) return { kind: 'unavailable' };
      if (revisions.status !== 200 || !revisions.data)
        return { kind: changesFailure(revisions.status, revisions.error?.value).kind };
      const rows = revisions.data.revisions;
      if (rows.length > limit) return { kind: 'unavailable' };
      const title = pageText(current.subject.labels, locale, originalLanguage(current.subject));
      return {
        kind: 'ready',
        page: {
          id,
          title,
          href: subjectHref({ id, label: title.text }, locale).href,
          revisions: rows.map(({ revision, kind }) => ({ revision, kind })),
        },
      };
    } catch {
      return { kind: 'unavailable' };
    }
  });

/** Reconstruct each exact link before crossing from the current visit into history. */
export function recentRevisionLinks(page: RecentPage, id: string, locale: string) {
  if (page.id !== id || !Array.isArray(page.revisions) || page.revisions.length > limit) return;
  const links: (Revision & { href: string })[] = [];
  for (const { revision, kind } of page.revisions) {
    const href = subjectRevisionHref(page, locale, { id, revision });
    const last = links.at(-1);
    if (!href || !Number.isSafeInteger(revision) || typeof kind !== 'string' || (last && last.revision <= revision))
      return;
    links.push({ revision, kind, href });
  }
  return links;
}
