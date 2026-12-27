import { expectTypeOf } from 'bun:test';
import type { Static } from 'typebox';
import type { CONTENT_EVENTS } from '../../src/content/events.ts';
import type { PostInput, RevisionInput } from '../../src/content/model.ts';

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
type PostCreated = Static<ReturnType<typeof CONTENT_EVENTS>['com.rezics.content.post.created.v1']>;
expectTypeOf<Omit<PostCreated, 'draftReply'>>().toEqualTypeOf<Published>();
expectTypeOf<PostCreated['draftReply']>().toEqualTypeOf<true | undefined>();
type RevisionCreated = Static<ReturnType<typeof CONTENT_EVENTS>['com.rezics.content.revision.created.v1']>;
expectTypeOf<Omit<RevisionCreated, 'previousSubjectIds' | 'draftReply'>>().toEqualTypeOf<Published>();
expectTypeOf<RevisionCreated['draftReply']>().toEqualTypeOf<true | undefined>();
expectTypeOf<RevisionCreated['previousSubjectIds']>().toEqualTypeOf<string[] | undefined>();
