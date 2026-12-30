import type { KernelClient } from './index.ts';
import { decodeKernelFailure, type KernelFailure } from './problem.ts';

type SearchAbout = KernelClient['subjects']['$searchAbout']['post'];
export type AboutSearchInput = Omit<NonNullable<Parameters<SearchAbout>[0]>, 'filter' | 'alternativeFilter'> & {
  filter?: unknown;
  alternativeFilter?: unknown;
};
export type AboutSearchPage = NonNullable<Awaited<ReturnType<SearchAbout>>['data']>;
export type AboutSearchHit = AboutSearchPage['hits'][number];

export class AboutSearchError extends Error {
  constructor(
    readonly status: number,
    readonly failure: KernelFailure,
  ) {
    super(failure.kind === 'problem' ? failure.problem.code : 'About search unavailable');
    this.name = 'AboutSearchError';
  }
}

export function subjectAboutRequest(client: KernelClient, input: AboutSearchInput, signal?: AbortSignal) {
  return client.subjects.$searchAbout.post(input, {
    fetch: { cache: 'no-store', redirect: 'manual', ...(signal && { signal }) },
  });
}

/** Repeat all operands and pass nextCursor as cursor, including after a sparse or empty window. */
export async function searchSubjectAbout(
  client: KernelClient,
  input: AboutSearchInput,
  signal?: AbortSignal,
): Promise<AboutSearchPage> {
  const response = await subjectAboutRequest(client, input, signal);
  if (!response.data) throw new AboutSearchError(response.status, decodeKernelFailure(response));
  return response.data;
}
