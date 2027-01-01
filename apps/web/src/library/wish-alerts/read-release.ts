import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { fetchGuideRelease } from '../../features/catalogue/definition-guide';
import { LANGUAGE_CODE } from '../../subject/language';
import { kernelClient } from '../../kernel/client';
import { SEARCH_CURSOR_LIMIT } from '../../search/visited-pages';
import { prepareExpectedReader, validExpectedReader } from '../../session/expected-reader';
import { releaseEvidence } from './evidence';
import type { Observation } from './rules';

const input = v.strictObject({
  expectedReader: v.string(),
  expectedCredential: v.string(),
  target: v.strictObject({
    id: v.pipe(v.string(), v.uuid()),
    type: v.picklist(['schema:VideoGame', 'wd:Q20631656']),
  }),
  condition: v.union([
    v.strictObject({ kind: v.picklist(['release', 'demo']) }),
    v.strictObject({
      kind: v.literal('language'),
      language: v.pipe(v.string(), v.maxLength(40), v.regex(LANGUAGE_CODE)),
    }),
  ]),
  cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(SEARCH_CURSOR_LIMIT))),
});

/** One bounded candidate window. Kernel owns both catalogue admission and exact disclosure. */
export const readReleaseAlert = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => {
    if (!validExpectedReader(raw)) throw new Error('Missing reader');
    return v.parse(input, raw);
  })
  .handler(async ({ data }): Promise<Observation> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const authorization = await prepareExpectedReader(request, env, data);
    const failed = { status: 'unavailable' } as const;
    if (!authorization) return failed;
    const { target, condition, cursor } = data;
    const client = kernelClient(undefined, authorization);
    const options = { fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' } } as const;
    const read = async (id: string) => {
      const response = await client.subjects({ id }).get({ ...options, query: { includeViewerActions: false } });
      const subject = response.data?.subject;
      return response.status === 200 && !response.error && subject?.id === id && subject.context === PAGE_GLOBAL_CONTEXT
        ? subject
        : undefined;
    };
    const original = await read(target.id);
    if (original?.type !== target.type) return failed;
    const definitions =
      condition.kind === 'language' ? undefined : await fetchGuideRelease(client, original.release, {}, request.signal);
    let next: string | null = null;
    let candidates = [original];
    if (condition.kind === 'language' || target.type !== 'wd:Q20631656') {
      const match = (property: string, value: string) => ({ statement: { property, in: [value] } });
      const and =
        condition.kind === 'language'
          ? [
              { type: { in: ['rezics:PackageRelease'] } },
              match('rezics:packageKind', 'language-pack'),
              match('schema:inLanguage', condition.language),
              { or: [match('rezics:compatibleWith', target.id), match('rezics:packagesWork', target.id)] },
            ]
          : [{ type: { in: ['wd:Q20631656'] } }, match('schema:exampleOfWork', target.id)];
      const result = await client.subjects.$search.post(
        { filter: { and }, limit: 3, ...(cursor && { cursor }) },
        options,
      );
      const page = result.data;
      if (
        result.status !== 200 ||
        result.error ||
        !page ||
        !('subjects' in page) ||
        page.subjects.length > 3 ||
        (page.next && (page.next === cursor || page.next.length > SEARCH_CURSOR_LIMIT))
      )
        return failed;
      next = page.next;
      const rows = await Promise.all(page.subjects.map((hit) => read(hit.id)));
      candidates = rows.filter((row) => row !== undefined);
      if (rows.length && !candidates.length) return failed;
    }
    const available = (row: NonNullable<typeof original>) =>
      row.release === original.release &&
      releaseEvidence(target, condition, row, new Date().toISOString().slice(0, 10), definitions);
    const current = candidates.find(available);
    if (current) {
      // The target or match can be withdrawn while the candidate window is being hydrated.
      const [source, match] = await Promise.all([
        read(target.id),
        current.id === target.id ? undefined : read(current.id),
      ]);
      if (source?.type !== target.type || source.release !== original.release) return failed;
      const latest = current.id === target.id ? source : match;
      if (!latest || !available(latest)) return failed;
    }
    if ((await prepareExpectedReader(request, env, data)) !== authorization) return failed;
    if (current) return { status: 'matched', subjectId: current.id };
    return { status: 'waiting', ...(next && { cursor: next }) };
  });
