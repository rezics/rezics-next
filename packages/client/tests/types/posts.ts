import { expectTypeOf } from 'bun:test';
import type { DocumentSnapshot } from '@rezics/document';
import type { KernelClient } from '../../src/index.ts';
import type { Static } from 'typebox';
import type { CONTENT_EVENTS } from '../../src/kernel/content/events.ts';
import type { PostInput, RevisionInput } from '../../src/kernel/content/model.ts';

export async function posting(client: KernelClient, snapshot: DocumentSnapshot, id: string, revisionId: string) {
  const body = { body: snapshot, licence: 'CC0-1.0' };
  const options = { headers: { 'idempotency-key': 'authoring' } };
  await client.threads({ id }).posts.post({ ...body, visibility: 'protected' }, options);
  // @ts-expect-error revisions cannot enter protected visibility
  await client.posts({ id }).revisions.post({ ...body, visibility: 'protected' }, options);
  // @ts-expect-error visibility may be omitted but cannot be null
  await client.threads({ id }).posts.post({ ...body, visibility: null }, options);
  // @ts-expect-error visibility may be omitted but cannot be null
  await client.posts({ id }).revisions.post({ ...body, visibility: null }, options);
  const revision = client.posts({ id }).revisions({ revisionId });
  // @ts-expect-error Only the edition identity compatibility value is supported.
  await revision.get({ query: { editionIdentity: 'false' } });
}

expectTypeOf<Pick<PostInput, 'visibility'>>().toEqualTypeOf<{
  readonly visibility?: 'published' | 'draft' | 'protected';
}>();
expectTypeOf<Pick<RevisionInput, 'visibility'>>().toEqualTypeOf<{ readonly visibility?: 'published' | 'draft' }>();

type Published = Static<ReturnType<typeof CONTENT_EVENTS>['com.rezics.content.post.published.v1']>;
expectTypeOf<Published>().toEqualTypeOf<{
  threadId: string;
  itemId: string;
  revisionId: string;
  actorId: string;
  placeId: string;
  kind: 'discussion' | 'review';
  threadPublishedAt?: string;
  question?: true;
  subjectIds: string[];
  activityAt: string;
}>();
expectTypeOf<
  Static<ReturnType<typeof CONTENT_EVENTS>['com.rezics.content.post.created.v1']>
>().toEqualTypeOf<Published>();
type RevisionCreated = Static<ReturnType<typeof CONTENT_EVENTS>['com.rezics.content.revision.created.v1']>;
expectTypeOf<Omit<RevisionCreated, 'previousSubjectIds'>>().toEqualTypeOf<Published>();
expectTypeOf<RevisionCreated['previousSubjectIds']>().toEqualTypeOf<string[] | undefined>();
