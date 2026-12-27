import type { KernelClient, SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { CAST_PROPERTIES } from '../../../subject/cast';
import { readWithin } from '../../../kernel/read-deadline';
import { pageContext, type SubjectPageData } from '../page-model';
import { admitRelationPage } from '../relation-page-admission';
import { relationItemRows } from '../relation-item-identity';
import { isRecord } from '../shared';
import { subjectBody } from '../subject-read';
import { characterTarget, characterType, characterPerformances, characterProperty } from './model';
import { characterProfileExcerpt, type CharacterProfileExcerpt } from './profile';

/** One admitted Characters window owns these independent Global or Realm profile excerpts. */
export async function enrichWorkCharacters(
  client: KernelClient,
  page: SubjectPageData,
  locale: string,
  authorization: string | undefined,
  signal?: AbortSignal,
  overview?: SubjectPageData,
): Promise<SubjectPageData> {
  if (page.requestedView !== 'characters' || !page.subject) return page;
  const context = page.context?.id ?? PAGE_GLOBAL_CONTEXT;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  const selected = Object.entries(plan.reads).find(
    ([, read]) =>
      read.kind === 'relations' &&
      read.id === page.subject &&
      (read.context ?? PAGE_GLOBAL_CONTEXT) === context &&
      read.property === characterProperty,
  );
  if (!selected) return page;
  const [key, read] = selected;
  const result = page.reads[key];
  if (result?.status !== 200 || !isRecord(result.body)) return page;
  const body = result.body;
  if (!admitRelationPage({ ok: true, read, body }).ok) return page;
  const targets = relationItemRows(body.relations, 'relations')!.flatMap((row) => {
    const id = characterTarget(row);
    return id ? [id] : [];
  });
  const ids = [...new Set(targets)].slice(0, 24);
  if (!ids.length) return page;

  const deadline = AbortSignal.timeout(2_400);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const getSubject = (id: string, profile: boolean) =>
    readWithin(
      (currentSignal) =>
        client.subjects({ id }).get({
          query: { context, language: locale, ...(profile ? { includeDocuments: true } : {}) },
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { signal: currentSignal },
        }),
      requestSignal,
      profile ? 1_200 : 900,
    );

  let work: Pick<SubjectRead, 'subject' | 'related'> | undefined = subjectBody(overview ?? page);
  if (work && (work.subject.id !== page.subject || work.subject.context !== context)) return page;
  const profiles: Record<string, CharacterProfileExcerpt> = {};
  // A selected continuation omits the work. Its one cast read shares the six slots
  // and the same deadline as the profiles. A slow target never stalls a whole batch.
  const pending = ids.values();
  async function loadSlot(workId?: string) {
    if (workId) {
      try {
        const { data, error } = await getSubject(workId, false);
        if (!error && data?.subject.id === workId && data.subject.context === context) work = data;
      } catch {
        // Appearance and profile reads do not depend on the cast projection.
      }
    }
    while (!requestSignal.aborted) {
      const next = pending.next();
      if (next.done) return;
      const id = next.value;
      try {
        const { data, error } = await getSubject(id, true);
        if (
          !error &&
          data?.subject.id === id &&
          data.subject.type === characterType &&
          data.subject.context === context
        )
          profiles[id] = characterProfileExcerpt(data, locale);
      } catch {
        // Keep the appearance, the cast, and every other profile.
      }
    }
  }
  const workId = !work && !overview ? page.subject : undefined;
  const slots = Math.min(6, ids.length + (workId ? 1 : 0));
  await Promise.all(Array.from({ length: slots }, (_, index) => loadSlot(index === 0 ? workId : undefined)));
  signal?.throwIfAborted();
  const source = work?.subject;
  const castProperty =
    source &&
    CAST_PROPERTIES.find(
      (property) =>
        (source.relationCounts?.[property] ?? 0) > 0 ||
        source.statements[property]?.some((statement) => statement.rank !== 'deprecated'),
    );
  return {
    ...page,
    reads: {
      ...page.reads,
      [key]: {
        ...result,
        body: {
          ...body,
          characterProfiles: profiles,
          ...(castProperty ? { characterCastProperty: castProperty } : {}),
          ...(work ? { characterPerformances: characterPerformances(work, new Set(ids), locale) } : {}),
        },
      },
    },
  };
}
