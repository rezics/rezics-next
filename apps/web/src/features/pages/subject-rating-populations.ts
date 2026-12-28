import { readRatingRealmLabels, POPULATION_LIMIT, type RealmLabel } from './rating-realm-labels';
import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import {
  GLOBAL,
  preparedRatingReader,
  ratingFailure,
  ratingResponseHeaders,
  type Figure,
  type RatingOutcome,
} from './subject-ratings';
import { admitRatingAggregate, admitRatingPopulationPage } from './rating-population-value';

export type PopulationInput = {
  id: string;
  question: string;
  expectedReader: string | null;
  locale: string;
  cursor?: string | undefined;
  selected?: string[] | undefined;
};
export type PopulationItem = RealmLabel & { figure: RatingOutcome<Figure> };
export type PopulationResult = {
  items: PopulationItem[];
  next: string | null;
  /** Refused identities and their counts are omitted, even if the aggregate returned a masked zero. */
  incomplete: boolean;
  retryAfter?: string;
  retryAt?: number;
};
export type PopulationEnvelope = {
  reader: string | null;
  subject: string;
  question: string;
  result: RatingOutcome<PopulationResult>;
};

/** Share only the native candidates and their continuation. The consumer still
 * needs a current Realm read before it can present any community identity. */
export async function readRatingPopulationWindow(
  client: KernelClient,
  input: Pick<PopulationInput, 'id' | 'question' | 'cursor'>,
  authorization: string | null,
  signal: AbortSignal,
): Promise<RatingOutcome<{ ids: string[]; next: string | null }>> {
  signal.throwIfAborted();
  const headers: Record<string, string> = authorization ? { authorization } : {};
  const result = await client.subjects({ id: input.id }).ratings.populations.get({
    query: { question: input.question, ...(input.cursor !== undefined ? { cursor: input.cursor } : {}) },
    headers,
    fetch: { signal, cache: 'no-store', redirect: 'manual' },
  });
  signal.throwIfAborted();
  if (result.status !== 200) return ratingFailure(result.status, ratingResponseHeaders(result));
  const page = admitRatingPopulationPage(result.data);
  if (!page) return { kind: 'failed' };
  const ids = page.populations.map((item) => item.population).filter((id) => id !== GLOBAL);
  return { kind: 'ready', value: { ids, next: page.next } };
}

/** Expected reader is a comparison operand, never an authentication or freshness assertion. */
export async function readRatingPopulations(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: PopulationInput,
): Promise<PopulationEnvelope> {
  const signal = request.signal;
  let reader: string | null = null;
  try {
    signal.throwIfAborted();
    await prepareSession(request, env);
    signal.throwIfAborted();
    const authorization = viewerCredential(request);
    reader = await preparedRatingReader(request, authorization);
    return await readPreparedRatingPopulations(client, request, input, reader, authorization);
  } catch {
    signal.throwIfAborted();
    return { reader, subject: input.id, question: input.question, result: { kind: 'failed' } };
  }
}

/** Read several questions in one work-page visit using the same prepared request credential. */
export async function readPreparedRatingPopulations(
  client: KernelClient,
  request: Request,
  input: PopulationInput,
  reader: string | null,
  authorization: string | null,
): Promise<PopulationEnvelope> {
  const signal = request.signal;
  const fetch = { signal };
  const envelope = (result: RatingOutcome<PopulationResult>): PopulationEnvelope => ({
    reader,
    subject: input.id,
    question: input.question,
    result,
  });
  try {
    signal.throwIfAborted();
    if (reader !== input.expectedReader) return envelope({ kind: 'unavailable' });
    const headers: Record<string, string> = authorization ? { authorization } : {};
    const selected = input.selected;
    if (
      selected &&
      (selected.length > POPULATION_LIMIT || new Set(selected).size !== selected.length || selected.includes(GLOBAL))
    )
      return envelope({ kind: 'failed' });

    if (selected !== undefined) {
      if (selected.length === 0)
        return envelope({ kind: 'ready', value: { items: [], next: null, incomplete: false } });
      const [currentLabels, aggregate] = await Promise.all([
        readRatingRealmLabels(client, selected, authorization, signal),
        client
          .subjects({ id: input.id })
          .ratings.get({ query: { question: input.question, population: selected }, headers, fetch })
          .then((response) => ({ response }))
          .catch(() => {
            signal.throwIfAborted();
            return { response: undefined };
          }),
      ]);
      signal.throwIfAborted();
      const response = aggregate.response;
      const body =
        response?.status === 200
          ? admitRatingAggregate(response.data, {
              subject: input.id,
              question: input.question,
              populations: selected,
            })
          : null;
      if (response?.status === 200 && !body) return envelope({ kind: 'failed' });
      const wait = response
        ? response.status === 200
          ? undefined
          : ratingFailure(response.status, ratingResponseHeaders(response))
        : { kind: 'failed' as const };
      const items: PopulationItem[] = [];
      for (const label of currentLabels) {
        if (!label) continue;
        const value = body?.figures.find((figure) => figure.population === label.id);
        items.push({
          ...label,
          figure: value ? { kind: 'ready', value } : wait && wait.kind !== 'failed' ? wait : { kind: 'failed' },
        });
      }
      return envelope({
        kind: 'ready',
        value: {
          items,
          next: null,
          incomplete: currentLabels.some((label) => label === null),
          ...(wait?.kind === 'failed' && wait.retryAfter !== undefined
            ? { retryAfter: wait.retryAfter, retryAt: wait.retryAt }
            : {}),
        },
      });
    }

    // No hidden refill: sparse/empty pages retain the exact opaque continuation from this one native page.
    const result = await readRatingPopulationWindow(client, input, authorization, signal);
    if (result.kind !== 'ready') return envelope(result);
    const { ids, next } = result.value;
    const currentLabels = await readRatingRealmLabels(client, ids, authorization, signal);
    signal.throwIfAborted();
    return envelope({
      kind: 'ready',
      value: {
        items: currentLabels.flatMap((label) => (label ? [{ ...label, figure: { kind: 'idle' as const } }] : [])),
        next,
        incomplete: currentLabels.some((label) => label === null),
      },
    });
  } catch {
    // An interrupted read is not a failed comparison, even when native fetch ignored abort.
    signal.throwIfAborted();
    return envelope({ kind: 'failed' });
  }
}
