import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { recordPublicPageCachePolicy } from '../../security/page-cache';
import { readLibraryResult, subjectOf, type CollectionMember } from '../reads';

export type SharedCollectionMember = {
  collection: { id: string; title: string; revision: number };
  member: CollectionMember;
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
    const { collection, member } = readLibraryResult(
      await kernelClient()
        .collections({ collectionId: data.collectionId })
        .members({ memberId: data.memberId })
        .get({ fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' } }),
    );
    const subject = subjectOf(member.subject);
    if (collection.id !== data.collectionId || member.id !== data.memberId || !subject) throw notFound();
    return { collection, member: { ...member, subject } };
  });
