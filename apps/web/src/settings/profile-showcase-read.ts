import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { reviewedSeries, shelfName } from '../knowledge/series/address';
import { parseGuideAddress } from '../paths/guide-address';
import { checkProfilePublications } from './profile-series-read';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import { operationIsAdmitted, readAdmittedResult } from '../kernel/exposure';
import { pageHeadContext } from '../shell/head-context';
import {
  newProfileLinks,
  profileNote,
  showcaseId,
  showcaseTarget,
  targetPath,
  type ShowcaseResult,
  type ShowcaseTarget,
} from './profile-showcase';
import type { ProfileLink } from './profile-model';

/** Independent of the profile editor's credentials, even on managed writes. */
async function resolveTargets(targets: ShowcaseTarget[], caller?: AbortSignal): Promise<ShowcaseResult[]> {
  const distinct = [...new Map(targets.map((target) => [targetPath(target), target])).values()];
  const client = kernelClient();
  let checkGuide: ((address: string) => Promise<ShowcaseResult>) | undefined;
  const publications = checkProfilePublications(
    client,
    distinct.flatMap(({ kind, id }) => (kind === 'series' || kind === 'note' ? [id] : [])),
    caller,
  );
  const exposure = targets.some((target) => target.kind === 'collections') ? readAdmittedResult() : null;
  const results = await Promise.all(
    distinct.map(async ({ kind, id }): Promise<ShowcaseResult> => {
      if (kind === 'series' || kind === 'note') return (await publications).get(id) ?? { state: 'failed' };
      try {
        if (kind === 'guide') {
          const { guideDestinationLookup } = await import('../paths/guide-destination.server');
          checkGuide ??= guideDestinationLookup(client, caller);
          return await checkGuide(id);
        }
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
  return targets.map((target) => results[distinct.findIndex((item) => targetPath(item) === targetPath(target))]!);
}

const targets = v.pipe(
  v.array(
    v.variant('kind', [
      v.strictObject({
        kind: v.picklist(['collections', 'threads']),
        id: v.pipe(v.string(), v.regex(showcaseId)),
      }),
      v.strictObject({
        kind: v.literal('guide'),
        id: v.pipe(
          v.string(),
          v.maxLength(2048),
          v.check((id) => !!parseGuideAddress(id)),
        ),
      }),
      v.strictObject({
        kind: v.literal('note'),
        id: v.pipe(
          v.string(),
          v.maxLength(2048),
          v.check((id) => !!profileNote(id)),
        ),
      }),
      v.strictObject({
        kind: v.literal('series'),
        id: v.pipe(
          v.string(),
          v.maxLength(2048),
          v.check((id) => !!reviewedSeries(id)),
        ),
      }),
    ]),
  ),
  v.maxLength(5),
);

export const readProfileShowcase = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(targets, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return resolveTargets(data, getRequest().signal);
  });

// Resolve only a published, unambiguous recommendation. The notebook reader
// still has to check each publication before showing its contents.
export const readNamedNotebook = createServerFn({ method: 'POST' })
  .validator((value: string) => {
    const name = shelfName(value);
    if (!name) throw new Error('Invalid notebook name');
    return name;
  })
  .handler(async ({ data: { handle, label } }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const result = await readWithin(
      (signal) =>
        kernelClient().accounts.get({
          query: { handle },
          fetch: { signal, cache: 'no-store', redirect: 'manual', credentials: 'omit' },
        }),
      getRequest().signal,
      4000,
    );
    if (result.status !== 200 || result.error || result.data?.accounts.length !== 1) return null;
    const profile = result.data.accounts[0];
    if (
      !profile ||
      profile.state !== 'active' ||
      !('links' in profile) ||
      !Array.isArray(profile.links) ||
      profile.links.length > 5 ||
      !profile.handle ||
      !shelfName('@' + profile.handle + '/' + label)
    )
      return null;
    if (profile.movedTo === undefined ? profile.handle !== handle : profile.movedTo !== profile.handle) return null;
    const matches = profile.links.filter((link) => link.label === label);
    if (matches.length !== 1) return null;
    const target = showcaseTarget(matches[0]!.url, pageHeadContext('/').origin);
    return target && target !== 'invalid' && target.kind === 'series'
      ? { order: target.id, handle: profile.handle, account: profile.id }
      : null;
  });

/** Unchanged pairs are already public. Their withdrawal must not block edits to other rows. */
export async function admitProfileLinks(
  links: ProfileLink[] | undefined,
  current: ProfileLink[],
  signal?: AbortSignal,
) {
  if (!links) return true;
  if (links.length > 5) return false;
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
