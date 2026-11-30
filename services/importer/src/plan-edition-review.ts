import { BindingInspectionStore } from './binding-inspection-store.ts';
import { createBoundedPublicSubjectGet } from './import-fetch.ts';
import type { ReviewedCandidatePage, ReviewedSubjectRead } from './import-client.ts';
import { EDITION_PAGE_COUNT, editionPageCountObservations } from './plan-comparison-diff.ts';
import type { PlanComparison } from './plan-comparison.ts';
import { GLOBAL_CONTEXT } from './public-bulk-client.ts';

type CurrentPageCount =
  | { status: 'not-bound' | 'unavailable' | 'no-visible-selection' | 'ambiguous-selection' }
  | {
      status: 'observed';
      subject: string;
      release: string;
      revision: number;
      statement: string;
      pages: string;
      origin: 'editorial' | 'provider' | 'unknown';
    };

async function observeCurrentPageCount(input: {
  state: string;
  api: string;
  source: string;
  record: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}): Promise<CurrentPageCount> {
  const { api, source, record, fetch, signal } = input;
  try {
    const store = await BindingInspectionStore.open(input.state);
    let id: string | null;
    try {
      id = store.boundSubjectAt(source, record, api, signal);
    } finally {
      await store.close();
    }
    if (!id) return { status: 'not-bound' };

    const get = createBoundedPublicSubjectGet({ origin: api, ...(fetch ? { fetch } : {}) });
    const url = new URL(`/v1/subjects/${id}`, api);
    url.searchParams.set('context', GLOBAL_CONTEXT);
    const response = await get(url.href, signal);
    if (!response.ok) return { status: 'unavailable' };
    const { subject } = (await response.json()) as ReviewedSubjectRead;
    if (subject.id !== id || subject.context !== GLOBAL_CONTEXT || subject.type !== 'bf:Instance')
      return { status: 'unavailable' };
    const selected = (subject.statements[EDITION_PAGE_COUNT] ?? []).filter(
      (statement) => statement.rank === 'normal' || statement.rank === 'preferred',
    );
    if (selected.length === 0) return { status: 'no-visible-selection' };
    if (selected.length > 1) return { status: 'ambiguous-selection' };
    const statement = selected[0]!;
    if (statement.property.id !== EDITION_PAGE_COUNT || statement.value.type !== 'value')
      return { status: 'unavailable' };
    const value = statement.value.content as { amount?: unknown; unit?: unknown } | null;
    if (value?.unit !== '1' || typeof value.amount !== 'string' || !/^\+?[1-9][0-9]*$/u.test(value.amount))
      return { status: 'unavailable' };

    const candidatesUrl = new URL(url);
    candidatesUrl.pathname += '/candidates';
    candidatesUrl.searchParams.set('property', EDITION_PAGE_COUNT);
    const origin = await get(candidatesUrl.href, signal)
      .then(async (reply): Promise<'editorial' | 'provider' | 'unknown'> => {
        if (!reply.ok) return 'unknown';
        const { candidates } = (await reply.json()) as ReviewedCandidatePage;
        const candidate = candidates.find((entry) => entry.id === statement.id);
        if (!candidate || !('source' in candidate)) return 'unknown';
        if (candidate.source === null) return 'editorial';
        return 'source' in candidate.source ? 'provider' : 'unknown';
      })
      .catch(() => 'unknown' as const);
    signal?.throwIfAborted();
    return {
      status: 'observed',
      subject: id,
      release: subject.release,
      revision: subject.revision,
      statement: statement.id,
      pages: value.amount.replace(/^\+/u, ''),
      origin,
    };
  } catch {
    signal?.throwIfAborted();
    return { status: 'unavailable' };
  }
}

export async function reviewEditionPageCount(
  comparison: PlanComparison,
  input: { state: string; api: string; record: string; fetch?: typeof fetch; signal?: AbortSignal },
) {
  const { source } = comparison.plan;
  const detail = comparison.record(input.record);
  const observations = detail.found ? editionPageCountObservations(source, detail) : { previous: null, incoming: null };
  const current = detail.found
    ? await observeCurrentPageCount({ ...input, source })
    : ({ status: 'unavailable' } as const);
  const differs =
    current.status === 'observed' && observations.incoming?.pages != null
      ? current.pages !== observations.incoming.pages
      : null;
  return {
    property: EDITION_PAGE_COUNT,
    ...observations,
    current,
    differs,
    refreshEffect: 'proposal-only' as const,
  };
}
