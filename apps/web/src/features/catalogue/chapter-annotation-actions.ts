import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { chapterWindow } from '../../books/reader/catalogue-chapters';
import { kernelClient, requestLocale } from '../../kernel/client';
import { candidateAuthorization } from '../../subject/candidate-admission';
import { candidateContext, readCandidateAuthority } from '../../subject/candidates';
import { relationDraft } from '../../subject/relation-candidates';
import type { ChapterEntry } from './chapter-changes';
import { originalReaderInput } from './editor-reader-input';

export const readChapterKinds = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('cache-control', 'private, no-store');
  const result = await kernelClient().subjects['chapter-kinds'].get({ query: {}, fetch: { cache: 'no-store' } });
  return result.status === 200 && result.data ? result.data.items : null;
});

const chapterPage = v.strictObject({
  id: v.pipe(v.string(), v.uuid()),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
  position: v.optional(v.pipe(v.string(), v.regex(/^-?\d{1,128}(?:\.\d{1,128})?$/u), v.maxLength(128))),
});

export const readChapterEntries = createServerFn({ method: 'POST', strict: false })
  .validator(originalReaderInput((input: v.InferInput<typeof chapterPage>) => v.parse(chapterPage, input)))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const authorization = await candidateAuthorization(data.expectedReader);
    if (!authorization) return 'denied' as const;
    const locale = requestLocale() ?? 'en';
    const client = kernelClient(locale, authorization);
    const rights = await readCandidateAuthority(client, authorization, candidateContext, [data.id]);
    if (rights.actions.state !== 'available' || rights.disclosure === 'unavailable') return null;
    if (!rights.actions.operations.includes('subject.propose') || rights.disclosure !== 'available')
      return 'denied' as const;
    const rows: ChapterEntry[] = [];
    const page = await chapterWindow(
      client,
      {
        id: data.id,
        context: candidateContext,
        locale,
        inverse: false,
        cursor: data.cursor,
        seek: data.position ? { position: data.position } : undefined,
        spoiler: 0,
      },
      getRequest().signal,
      (row, assertion) => rows.push({ ...row, draft: relationDraft(assertion) }),
    );
    return page && { rows, next: page.next };
  });
