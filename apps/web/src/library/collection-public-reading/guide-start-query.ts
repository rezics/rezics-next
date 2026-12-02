import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { acceptLanguage, configuredKernelOrigin, requestLocale } from '../../kernel/client';
import { recordPageReadCacheControl, recordPublicPageCachePolicy } from '../../security/page-cache';
import { readLibraryResult, subjectOf, type CollectionMember } from '../reads';

export type SharedCollectionMember = {
  collection: { id: string; title: string; revision: number };
  member: CollectionMember;
};

type NativeSharedMember = {
  collection: SharedCollectionMember['collection'];
  member: Omit<CollectionMember, 'subject' | 'subjectId'> & {
    subjectId: string;
    subject: NonNullable<Parameters<typeof subjectOf>[0]>;
  };
};

const operand = v.pipe(v.string(), v.uuid());
const address = v.strictObject({ collectionId: operand, memberId: operand });

export const readSharedCollectionMember = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const parsed = v.safeParse(address, input);
    if (!parsed.success) throw notFound();
    return parsed.output;
  })
  .handler(async ({ data }): Promise<SharedCollectionMember> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    recordPublicPageCachePolicy(request, 'private');
    const origin = configuredKernelOrigin();
    if (!origin) throw new Error('Kernel origin is unavailable');
    const locale = requestLocale(request);
    // This native point read is installed before the coordinated SDK publication.
    const url = new URL(
      `/v1/collections/${encodeURIComponent(data.collectionId)}/members/${encodeURIComponent(data.memberId)}`,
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
    const { collection, member } = readLibraryResult<NativeSharedMember>({
      status: response.status,
      ...(response.ok ? { data: body as NativeSharedMember | null } : { error: body }),
    });
    if (
      collection?.id !== data.collectionId ||
      member?.id !== data.memberId ||
      typeof collection.title !== 'string' ||
      !Number.isSafeInteger(collection.revision) ||
      collection.revision < 1 ||
      !v.is(operand, member.subjectId) ||
      !v.is(operand, member.subject?.id) ||
      typeof member.addedAt !== 'string' ||
      (member.note !== null && typeof member.note !== 'string')
    )
      throw notFound();
    const subject = subjectOf(member.subject);
    if (!subject) throw notFound();
    return {
      collection: { id: collection.id, title: collection.title, revision: collection.revision },
      member: {
        id: member.id,
        note: member.note,
        addedAt: member.addedAt,
        subjectId: member.subjectId,
        ...(member.facts === undefined ? {} : { facts: member.facts }),
        subject,
      },
    };
  });
