import { subjectRevisionSummary } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareReaderSession } from '../../session/request';
import { originalLanguage } from '../../subject/language';
import { subjectHref } from '../../subject/subject-href';
import { pageText } from '../pages/reading-values';
import { originalReaderInput } from './editor-reader-input';
import type { ChangesFailure, ChangesPage, RevisionRow } from './subject-changes';
import { changesFailure } from './subject-changes-detail';
import { subjectRevisionHref } from './subject-changes-navigation';
import { revisionLabel } from './subject-revision-label';
import { readRevisionWindow } from './subject-revision-window';

const limit = 3;
const entry = v.strictObject({ id: v.pipe(v.string(), v.uuid()), locale: v.pipe(v.string(), v.maxLength(35)) });

type Revision = Pick<RevisionRow, 'revision' | 'kind'>;
type Failure = Pick<ChangesFailure, 'kind'>;
type RecentPage = Pick<ChangesPage, 'id' | 'title' | 'href'> & { revisions: Revision[] };
export type RecentChanges = Failure | { kind: 'ready'; page: RecentPage };

type RecordPage = Pick<ChangesPage, 'id' | 'title' | 'href' | 'revisions' | 'next'> & { head: number };
export type RecordChanges = Failure | { kind: 'ready'; page: RecordPage };

const address = v.strictObject({
  ...entry.entries,
  cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});

async function readPage({
  id,
  locale,
  expectedReader,
  cursor,
}: v.InferOutput<typeof address> & {
  expectedReader: string;
}): Promise<RecordChanges> {
  setResponseHeader('cache-control', 'private, no-store');
  const reader = await prepareReaderSession(getRequest(), env as Partial<SessionEnv>, expectedReader);
  if (reader.kind !== 'ready') return { kind: reader.kind };
  const { authorization } = reader;
  try {
    const window = await readRevisionWindow(kernelClient(locale), id, { authorization }, limit, cursor);
    if (window.kind !== 'ready')
      return { kind: window.scope === 'subject' && window.kind === 'unavailable' ? 'conflict' : window.kind };
    const { current, revisions } = window;
    if (!revisions) return { kind: 'unavailable' };
    if (revisions.status !== 200 || !revisions.data)
      return { kind: changesFailure(revisions.status, revisions.error?.value).kind };
    const rows = revisions.data.revisions;
    if (!Array.isArray(rows) || rows.length > limit) return { kind: 'invalid' };
    const title = pageText(current.subject.labels, locale, originalLanguage(current.subject));
    return {
      kind: 'ready',
      page: {
        id,
        title,
        href: subjectHref({ id, label: title.text }, locale).href,
        head: current.subject.revision,
        revisions: rows.map(subjectRevisionSummary),
        next: revisions.data.next,
      },
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** Following only receives the first three revision labels and their current public destination. */
export const loadRecentSubjectChanges = createServerFn({ method: 'POST', strict: false })
  .validator(originalReaderInput((input: v.InferInput<typeof entry>) => v.parse(entry, input)))
  .handler(async ({ data }): Promise<RecentChanges> => {
    const result = await readPage(data);
    if (result.kind !== 'ready') return result;
    const { id, title, href, revisions } = result.page;
    return {
      kind: 'ready',
      page: { id, title, href, revisions: revisions.map(({ revision, kind }) => ({ revision, kind })) },
    };
  });

/** The shelf keeps the reader's lower bound local. Only the native continuation crosses the BFF. */
export const loadRecordChanges = createServerFn({ method: 'POST', strict: false })
  .validator(originalReaderInput((input: v.InferInput<typeof address>) => v.parse(address, input)))
  .handler(({ data }) => readPage(data));

export function recordRevisionLinks(page: RecordPage, id: string, locale: string) {
  return recentRevisionLinks(page, id, locale)?.map(({ revision, href }, index) => ({
    revision,
    href,
    label: revisionLabel(page.revisions[index]!, locale),
  }));
}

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
