import type { KernelClient, SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { readWithin } from '../../../kernel/read-deadline';
import { pageContext, type SubjectPageData } from '../page-model';
import { admitRelationPage } from '../relation-page-admission';
import { relationItemRows } from '../relation-item-identity';
import { isRecord } from '../shared';
import { subjectBody, subjectRead } from '../subject-read';
import {
  characterVoices,
  characterProfileExcerpt,
  characterProperty,
  visualNovelType,
  type CharacterProfileExcerpt,
} from './model';

/** One admitted Characters window owns these independent Global or Realm profile excerpts. */
export async function enrichVisualNovelCharacters(
  client: KernelClient,
  page: SubjectPageData,
  locale: string,
  authorization: string | undefined,
  signal?: AbortSignal,
  overviewType?: string,
  overview?: SubjectPageData,
): Promise<SubjectPageData> {
  if (page.requestedView !== 'characters' || !page.subject) return page;
  const type = overviewType ?? subjectRead(page)?.subject.type;
  if (type !== undefined && type !== visualNovelType) return page;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  const selected = Object.entries(plan.reads).find(
    ([, read]) => read.kind === 'relations' && read.property === characterProperty,
  );
  if (!selected) return page;
  const [key, read] = selected;
  const result = page.reads[key];
  if (result?.status !== 200 || !isRecord(result.body)) return page;
  const body = result.body;
  if (!admitRelationPage({ ok: true, read, body }).ok) return page;
  const targets = relationItemRows(body.relations, 'relations')!.flatMap((row) =>
    typeof row.target === 'string' &&
    isRecord(row.summary) &&
    (row.summary.type === 'wd:Q95074' || row.type === 'wd:Q95074')
      ? [row.target]
      : [],
  );
  const context = page.context?.id ?? PAGE_GLOBAL_CONTEXT;
  let work: Pick<SubjectRead, 'subject' | 'related'> | undefined = subjectBody(overview ?? page);
  if (!type) {
    // Selected continuation documents load only their relation window. Recheck the work in that same Context.
    try {
      const identity = await readWithin(
        (currentSignal) =>
          client.subjects({ id: page.subject! }).get({
            query: { context, language: locale },
            ...(authorization ? { headers: { authorization } } : {}),
            fetch: { signal: currentSignal },
          }),
        signal,
        900,
      );
      if (
        identity.error ||
        identity.data?.subject.id !== page.subject ||
        identity.data.subject.type !== visualNovelType ||
        identity.data.subject.context !== context
      )
        return page;
      work = identity.data;
    } catch {
      signal?.throwIfAborted();
      return page;
    }
  }
  const profiles: Record<string, CharacterProfileExcerpt> = {};
  const ids = [...new Set(targets)].slice(0, 24);
  const voices =
    work?.subject.id === page.subject && work.subject.type === visualNovelType && work.subject.context === context
      ? characterVoices(work, new Set(ids), locale)
      : undefined;
  const deadline = AbortSignal.timeout(2400);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  for (let start = 0; start < ids.length && !requestSignal.aborted; start += 6) {
    await Promise.all(
      ids.slice(start, start + 6).map(async (id) => {
        try {
          const result = await readWithin(
            (innerSignal) =>
              client.subjects({ id }).get({
                query: { context, language: locale, includeDocuments: true },
                ...(authorization ? { headers: { authorization } } : {}),
                fetch: { signal: innerSignal },
              }),
            requestSignal,
            1_200,
          );
          const data = result.error ? null : result.data;
          if (data?.subject.id === id && data.subject.type === 'wd:Q95074' && data.subject.context === context)
            profiles[id] = characterProfileExcerpt(data, locale);
        } catch {
          // The appearance remains visible when its independent character profile is unavailable.
        }
      }),
    );
  }
  signal?.throwIfAborted();
  return {
    ...page,
    reads: {
      ...page.reads,
      [key]: {
        ...result,
        body: {
          ...body,
          visualNovelCharacterProfiles: profiles,
          ...(voices ? { visualNovelCharacterVoices: voices } : {}),
        },
      },
    },
  };
}
