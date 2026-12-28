import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../session/reading-policy';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { collectionMemberOf } from '../reads';
import { subjectOf } from '../subject-summary';
import { libraryFullQuery, libraryListQuery } from '../read-query';
import type { RailSelection, RailState } from './rail-model';

export const railSize = 8;

const address = v.strictObject({
  collectionId: v.pipe(v.string(), v.maxLength(128), v.regex(/^[A-Za-z0-9_-]+$/)),
  viewerId: v.pipe(v.string(), v.nonEmpty(), v.maxLength(128)),
  locale: v.picklist(locales),
  cursor: v.optional(v.pipe(v.string(), v.nonEmpty(), v.maxLength(4096))),
});

export type RailAddress = v.InferOutput<typeof address>;
type Failure = Exclude<RailState, 'idle' | 'loading' | 'loaded'>;
type Result = { status?: number; error?: { status?: number; value?: unknown } | null };
export type RailPage =
  | { state: Failure }
  | {
      state: 'loaded';
      address: RailAddress;
      kind: RailSelection['kind'];
      members: Array<RailSelection['member'] | null>;
      next: string | null;
    };

function failure(result: Result): Failure | undefined {
  const status = result.status ?? result.error?.status;
  if (status === 200 && !result.error) return;
  if (isPlatformClosedProblem(status, result.error?.value)) return 'closed';
  if (status === 401 || status === 403) return 'denied';
  if (status === 404) return 'missing';
  if (status === 202) return 'preparing';
  if (status === 400 || status === 409) return 'stale';
  return 'unavailable';
}

/** Read the same population and cursor as the ordinary reader, without editor actions or personal facts. */
export const readRailMembers = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(address, input))
  .handler(async ({ data }): Promise<RailPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      if (request.headers.has('authorization') || (await prepareSession(request, env as Partial<SessionEnv>)))
        return { state: 'denied' };
      const authorization = viewerCredential(request);
      const current = () => sessionSubject(request) === data.viewerId && viewerCredential(request) === authorization;
      if (!authorization || !current()) return { state: 'denied' };

      const resource = kernelClient(data.locale).collections({ collectionId: data.collectionId });
      const headers = { authorization };
      const fetch = { cache: 'no-store', redirect: 'manual', signal: request.signal } as const;
      const header = await resource.get({ query: libraryFullQuery(), headers, fetch });
      if (!current()) return { state: 'denied' };
      const refused = failure(header);
      if (refused) return { state: refused };
      const collection = header.data?.collection;
      if (!collection || collection.id !== data.collectionId) return { state: 'unavailable' };
      const kind = collection.membershipKind;
      if (kind === 'curated' && 'builtinKind' in collection) return { state: 'missing' };

      // Public and unlisted membership uses anonymous disclosure, after signed-in Collection admission.
      // Dynamic cursors bind the viewer and page size. Keep the canonical reader's native limit.
      const query = libraryListQuery(data.cursor, kind === 'curated' ? railSize : undefined);
      const result = await resource.members.get({
        query,
        ...(collection.visibility === 'private' ? { headers } : {}),
        fetch,
      });
      if (!current()) return { state: 'denied' };
      const rejected = failure(result);
      if (rejected) return { state: rejected };
      const page = result.data;
      if (!page || !('members' in page) || !Array.isArray(page.members) || page.members.length > query.limit)
        return { state: 'unavailable' };
      const { next } = page;
      if (next !== null && (typeof next !== 'string' || !next || next.length > 4096 || next === data.cursor))
        return { state: 'unavailable' };

      const members: Array<RailSelection['member'] | null> = [];
      const seen = new Set<string>();
      for (const row of page.members) {
        const dynamic = 'kind' in row;
        if (dynamic !== (kind === 'dynamic')) return { state: 'unavailable' };
        const id = dynamic ? row.subjectId : row.id;
        if (!id || seen.has(id)) return { state: 'unavailable' };
        seen.add(id);
        if (dynamic) {
          // Keep the original placement key for Find. Only the disclosed canonical Subject can supply a preview.
          const subject = subjectOf(row.subject);
          members.push(subject ? { subjectId: id, subject, ...(row.facts ? { facts: row.facts } : {}) } : null);
        } else {
          const member = collectionMemberOf(row);
          members.push(member.subject || member.resource ? member : null);
        }
      }
      return { state: 'loaded', address: data, kind, members, next };
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
    }
  });
