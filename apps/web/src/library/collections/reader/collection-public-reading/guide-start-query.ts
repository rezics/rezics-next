import { readingDay, readingTarget } from '@rezics/operations/resource';
import { isNotFound, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { acceptLanguage, configuredKernelOrigin, requestLocale } from '../../../../kernel/client';
import { recordPageReadCacheControl, recordPublicPageCachePolicy } from '../../../../security/page-cache';
import { memberTitle } from '../../collection-resource';
import { collectionMemberOf, type RawMember, type CollectionMember } from '../../../reads';
import { StaleCursorError, readLibraryResult } from '../../../read-result';

type SharedCollectionSummary = { id: string; title: string; revision: number };

export type SharedCollectionMember = {
  collection: SharedCollectionSummary;
  member: CollectionMember;
  readingWorkId?: string;
};

export type SharedCollectionContext = {
  collection: SharedCollectionSummary;
  anchorMemberId: string;
  members: CollectionMember[];
};

const operand = v.pipe(v.string(), v.uuid());
const address = v.strictObject({ collectionId: operand, memberId: operand });

function validateAddress(input: unknown) {
  const parsed = v.safeParse(address, input);
  if (!parsed.success) throw notFound();
  return parsed.output;
}

async function readAnonymousShare<T>(data: v.InferOutput<typeof address>, view: '' | '/context'): Promise<T> {
  return readPublicMembers<T>(data.collectionId, '/' + encodeURIComponent(data.memberId) + view);
}

async function readPublicMembers<T>(collectionId: string, suffix: string): Promise<T> {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  recordPublicPageCachePolicy(request, 'private');
  const origin = configuredKernelOrigin();
  if (!origin) throw new Error('Kernel origin is unavailable');
  const locale = requestLocale(request);
  const url = new URL(`/v1/collections/${encodeURIComponent(collectionId)}/members${suffix}`, origin);
  const response = await fetch(url, {
    headers: locale ? { 'accept-language': acceptLanguage(locale) } : {},
    signal: request.signal,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'manual',
  });
  recordPageReadCacheControl(request, response.headers.get('cache-control'));
  const body: unknown = await response.json().catch(() => null);
  if (response.status === 400 && body && typeof body === 'object' && 'code' in body && body.code === 'invalid_cursor') {
    throw new StaleCursorError();
  }
  return readLibraryResult<T>({
    status: response.status,
    ...(response.ok ? { data: body as T | null } : { error: body }),
  });
}

function sharedCollectionOf(collection: SharedCollectionSummary, id: string): SharedCollectionSummary {
  if (
    collection?.id !== id ||
    typeof collection.title !== 'string' ||
    !Number.isSafeInteger(collection.revision) ||
    collection.revision < 1
  )
    throw notFound();
  return { id, title: collection.title, revision: collection.revision };
}

function sharedMemberOf(member: RawMember): CollectionMember {
  if (
    !v.is(operand, member?.id) ||
    !v.is(operand, member.target?.id) ||
    typeof member.addedAt !== 'string' ||
    (member.note !== null && typeof member.note !== 'string')
  )
    throw notFound();
  const row = collectionMemberOf(member);
  if (!row.resource && !v.is(operand, row.subject?.id)) throw notFound();
  return row;
}

type SharedPoint = { collection: SharedCollectionSummary; member: RawMember; readingWorkId?: string };

function checkedPoint(
  { collection, member, readingWorkId }: SharedPoint,
  data: v.InferOutput<typeof address>,
): SharedCollectionMember {
  if (member?.id !== data.memberId) throw notFound();
  return {
    collection: sharedCollectionOf(collection, data.collectionId),
    member: sharedMemberOf(member),
    ...(v.is(operand, readingWorkId) ? { readingWorkId } : {}),
  };
}

export const readSharedCollectionMember = createServerFn({ method: 'GET' })
  .validator(validateAddress)
  .handler(async ({ data }) => checkedPoint(await readAnonymousShare<SharedPoint>(data, ''), data));

export const readSharedCollectionContext = createServerFn({ method: 'GET' })
  .validator(validateAddress)
  .handler(async ({ data }): Promise<SharedCollectionContext> => {
    const { collection, anchorMemberId, members } = await readAnonymousShare<{
      collection: SharedCollectionSummary;
      anchorMemberId: string;
      members: RawMember[];
    }>(data, '/context');
    if (anchorMemberId !== data.memberId || !Array.isArray(members)) throw notFound();
    const rows = members.map(sharedMemberOf);
    const memberIds = new Set(rows.map(({ id }) => id));
    if (memberIds.size !== rows.length || !memberIds.has(anchorMemberId)) throw notFound();
    return {
      collection: sharedCollectionOf(collection, data.collectionId),
      anchorMemberId,
      members: rows,
    };
  });

function deadline(member: CollectionMember) {
  const target = readingTarget(member.note);
  if (!target) return null;
  return { id: member.id, title: memberTitle(member), chapter: target.chapter, day: target.day };
}

// A reading can move before the selected range or beyond its continuation.
export const readGuideDeadline = createServerFn({ method: 'GET' })
  .validator(validateAddress)
  .handler(async ({ data }) => {
    const point = await readAnonymousShare<SharedPoint>(data, '').catch((error) => {
      if (isNotFound(error)) return null;
      throw error;
    });
    if (!point) return null;
    return deadline(checkedPoint(point, data).member);
  });

const calendarAddress = v.strictObject({
  collectionId: operand,
  readingFrom: v.pipe(v.string(), v.length(10), v.check(readingDay)),
  review: v.optional(v.boolean()),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});

export const readGuideCalendar = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(calendarAddress, input))
  .handler(async ({ data }) => {
    const limit = data.review ? 100 : 12;
    const query = new URLSearchParams({ view: 'FULL', readingFrom: data.readingFrom, limit: String(limit) });
    if (data.cursor) query.set('cursor', data.cursor);
    try {
      const page = await readPublicMembers<{ members: RawMember[]; next: string | null }>(
        data.collectionId,
        '?' + query,
      );
      if (
        !Array.isArray(page.members) ||
        page.members.length > limit ||
        (page.next !== null && (typeof page.next !== 'string' || !page.next || page.next === data.cursor))
      )
        throw new Error('Invalid reading page');
      // Do not pass prompt text or discussion addresses to the date finder.
      const rows = page.members.map((raw) => {
        const row = deadline(sharedMemberOf(raw));
        if (!row || row.day < data.readingFrom) throw new Error('Invalid reading');
        return row;
      });
      return { kind: 'ready', rows, next: page.next } as const;
    } catch (error) {
      if (error instanceof StaleCursorError) return { kind: 'stale' } as const;
      if (isNotFound(error)) return { kind: 'gone' } as const;
      throw error;
    }
  });
