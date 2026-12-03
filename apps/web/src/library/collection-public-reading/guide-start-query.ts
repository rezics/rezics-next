import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { acceptLanguage, configuredKernelOrigin, requestLocale } from '../../kernel/client';
import { recordPageReadCacheControl, recordPublicPageCachePolicy } from '../../security/page-cache';
import { readLibraryResult, subjectOf, type CollectionMember } from '../reads';

type SharedCollectionSummary = { id: string; title: string; revision: number };

export type SharedCollectionMember = {
  collection: SharedCollectionSummary;
  member: CollectionMember;
};

export type SharedCollectionContext = {
  collection: SharedCollectionSummary;
  anchorMemberId: string;
  members: CollectionMember[];
};

type NativeSharedMember = Omit<CollectionMember, 'subject' | 'subjectId'> & {
  subjectId: string;
  subject: NonNullable<Parameters<typeof subjectOf>[0]>;
};

const operand = v.pipe(v.string(), v.uuid());
const address = v.strictObject({ collectionId: operand, memberId: operand });

function validateAddress(input: unknown) {
  const parsed = v.safeParse(address, input);
  if (!parsed.success) throw notFound();
  return parsed.output;
}

async function readAnonymousShare<T>(data: v.InferOutput<typeof address>, view: '' | '/context'): Promise<T> {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  recordPublicPageCachePolicy(request, 'private');
  const origin = configuredKernelOrigin();
  if (!origin) throw new Error('Kernel origin is unavailable');
  const locale = requestLocale(request);
  const url = new URL(
    `/v1/collections/${encodeURIComponent(data.collectionId)}/members/${encodeURIComponent(data.memberId)}${view}`,
    origin,
  );
  const response = await fetch(url, {
    headers: locale ? { 'accept-language': acceptLanguage(locale) } : {},
    signal: request.signal,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'manual',
  });
  recordPageReadCacheControl(request, response.headers.get('cache-control'));
  const body: unknown = await response.json().catch(() => null);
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

function sharedMemberOf(member: NativeSharedMember): CollectionMember {
  if (
    !v.is(operand, member?.id) ||
    !v.is(operand, member.subjectId) ||
    !v.is(operand, member.subject?.id) ||
    typeof member.addedAt !== 'string' ||
    (member.note !== null && typeof member.note !== 'string')
  )
    throw notFound();
  const subject = subjectOf(member.subject);
  if (!subject) throw notFound();
  return {
    id: member.id,
    note: member.note,
    addedAt: member.addedAt,
    subjectId: member.subjectId,
    ...(member.facts === undefined ? {} : { facts: member.facts }),
    subject,
  };
}

export const readSharedCollectionMember = createServerFn({ method: 'GET' })
  .validator(validateAddress)
  .handler(async ({ data }): Promise<SharedCollectionMember> => {
    const { collection, member } = await readAnonymousShare<{
      collection: SharedCollectionSummary;
      member: NativeSharedMember;
    }>(data, '');
    if (member?.id !== data.memberId) throw notFound();
    return {
      collection: sharedCollectionOf(collection, data.collectionId),
      member: sharedMemberOf(member),
    };
  });

export const readSharedCollectionContext = createServerFn({ method: 'GET' })
  .validator(validateAddress)
  .handler(async ({ data }): Promise<SharedCollectionContext> => {
    const { collection, anchorMemberId, members } = await readAnonymousShare<{
      collection: SharedCollectionSummary;
      anchorMemberId: string;
      members: NativeSharedMember[];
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
