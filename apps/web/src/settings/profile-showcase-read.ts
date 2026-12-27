import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import { operationIsAdmitted, readAdmittedResult } from '../kernel/exposure';
import { pageHeadContext } from '../shell/head-context';
import {
  newProfileLinks,
  showcaseId,
  showcaseTarget,
  type ShowcaseResult,
  type ShowcaseTarget,
} from './profile-showcase';
import type { ProfileLink } from './profile-model';

/** Independent of the profile editor's credentials, even on managed writes. */
async function resolveTargets(targets: ShowcaseTarget[], caller?: AbortSignal): Promise<ShowcaseResult[]> {
  const client = kernelClient();
  const exposure = targets.some((target) => target.kind === 'collections') ? readAdmittedResult() : null;
  return Promise.all(
    targets.map(async ({ kind, id }): Promise<ShowcaseResult> => {
      try {
        return await readWithin<ShowcaseResult>(
          async (signal) => {
            const fetch = { signal, cache: 'no-store', redirect: 'manual', credentials: 'omit' } as const;
            if (kind === 'collections') {
              const access = await exposure;
              if (!access || access.state === 'unavailable') return { state: 'failed' };
              if (!operationIsAdmitted('collection.get', access.admitted)) return { state: 'hidden' };
              const result = await client.collections({ collectionId: id }).get({ query: { view: 'FULL' }, fetch });
              if (result.status >= 500 || result.status === 429) return { state: 'failed' };
              const list = result.status === 200 && !result.error ? result.data?.collection : null;
              return list?.id === id && list.visibility === 'public' && typeof list.title === 'string'
                ? { state: 'public', title: list.title }
                : { state: 'hidden' };
            }
            const result = await client.threads({ id }).get({ fetch });
            if (result.status >= 500 || result.status === 429) return { state: 'failed' };
            const thread = result.status === 200 && !result.error ? result.data?.thread : null;
            const opening = thread?.firstPost;
            return thread?.id === id &&
              thread.visibility === 'published' &&
              thread.availability === 'available' &&
              opening?.threadId === id &&
              opening.visibility === 'published' &&
              opening.availability === 'available' &&
              typeof thread.title === 'string' &&
              !!thread.title.trim()
              ? { state: 'public', title: thread.title }
              : { state: 'hidden' };
          },
          caller,
          4000,
        );
      } catch {
        return { state: 'failed' };
      }
    }),
  );
}

const targets = v.pipe(
  v.array(
    v.strictObject({
      kind: v.picklist(['collections', 'threads']),
      id: v.pipe(v.string(), v.regex(showcaseId)),
    }),
  ),
  v.maxLength(5),
);

export const readProfileShowcase = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(targets, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return resolveTargets(data, getRequest().signal);
  });

/** Unchanged pairs are already public. Their withdrawal must not block edits to other rows. */
export async function admitProfileLinks(
  links: ProfileLink[] | undefined,
  current: ProfileLink[],
  signal?: AbortSignal,
) {
  if (!links) return true;
  const added = newProfileLinks(links, current);
  if (!added.length) return true;
  const origin = pageHeadContext('/').origin;
  const selections: ShowcaseTarget[] = [];
  for (const link of added) {
    const target = showcaseTarget(link.url, origin);
    if (target === 'invalid') return false;
    if (target) selections.push(target);
  }
  return !selections.length || (await resolveTargets(selections, signal)).every((result) => result.state === 'public');
}
