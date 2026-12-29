import {
  VIDEO_MAX_BYTES,
  VIDEO_MAX_PARTS,
  type VideoAction,
  type VideoQueue,
  type VideoSubmissionState,
} from '@rezics/definitions/video';
import { Type as t } from 'typebox';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import type { VideoMediaSchemas } from './media-schema.ts';

export function buildSubmissionSchemas(media: VideoMediaSchemas) {
  const { closed, counts, credit, cursor, digest, id, instant, language, nextCursor, plan, revision, territories } =
    media;

  const actions = [
    'create',
    'edit',
    'start',
    'upload',
    'seal',
    'cancel',
    'review',
    'preview',
    'publish',
    'withdraw',
    'appeal',
    'erase',
    'moderate',
    'master',
  ] as const satisfies readonly VideoAction[];
  const queues = ['mine', 'review', 'managed'] as const satisfies readonly VideoQueue[];
  const choices = t.Array(t.Enum(actions), { uniqueItems: true, maxItems: actions.length });
  const queue = t.Enum(queues);
  const reason = t.String({ minLength: 1, maxLength: 2000 });
  const dates = { startsAt: t.Optional(instant), endsAt: t.Optional(instant) };
  const rights = t.Object(
    {
      evidence: t.String({ minLength: 1, maxLength: 4096 }),
      credit: t.Optional(credit),
      territories,
      languages: t.Array(language, { uniqueItems: true, maxItems: 64 }),
      allowEmbed: t.Boolean(),
      retainMaster: t.Boolean(),
      ...dates,
    },
    closed,
  );
  const draft = t.Object(
    {
      title: t.String({ minLength: 1, maxLength: 240 }),
      context: id,
      subjectId: t.Optional(id),
      timelineId: t.Optional(id),
      rights,
    },
    closed,
  );
  const change = t.Object({ id, revision }, closed);
  // Erasure has a receipt only. No queue or status response can disclose the erased draft.
  const erasure = t.Object({ ...change.properties, state: t.Literal('erased') }, closed);
  const visibleStates: readonly VideoSubmissionState[] = [
    'draft',
    'uploading',
    'verifying',
    'failed',
    'ready',
    'cancelled',
  ];
  const workTarget = { subjectId: id, context: id, realmId: t.Optional(id) };
  const moderation = { reason, suspended: t.Boolean() };
  const workRevision = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
  const scope = { ...workTarget, audience: t.Enum(['public', 'members']) };
  const scoped = {
    ...closed,
    if: t.Object({ audience: t.Literal('public'), context: t.Literal(GLOBAL_CONTEXT) }),
    else: t.Object({ realmId: id }),
  };
  const policy = t.Object({ subjectId: id, workRevision, workSuspended: t.Boolean() }, closed);
  const publication = t.Object(
    {
      ...scope,
      ...change.properties,
      packageRevisionId: id,
      timelineId: id,
      state: t.Enum(['scheduled', 'active', 'withdrawn', 'expired']),
      featured: t.Boolean(),
      startsAt: instant,
      endsAt: t.Optional(instant),
    },
    scoped,
  );
  const total = t.Integer({ minimum: 0, maximum: VIDEO_MAX_PARTS });
  const submission = t.Object(
    {
      ...draft.properties,
      ...change.properties,
      packageRevisionId: id,
      timelineId: id,
      state: t.Enum(visibleStates),
      review: t.Enum(['pending', 'approved', 'rejected', 'appealed']),
      plan: t.Optional(plan),
      counts: t.Optional(counts),
      createdAt: instant,
      updatedAt: instant,
      expiresAt: t.Optional(instant),
      reservedParts: total,
      confirmedParts: total,
      confirmedBytes: t.Integer({ minimum: 0, maximum: VIDEO_MAX_BYTES }),
      verifiedParts: total,
      digest: t.Optional(digest),
      failure: t.Optional(reason),
      reason: t.Optional(reason),
      appeal: t.Optional(reason),
      reviewedBy: t.Optional(id),
      reviewedAt: t.Optional(instant),
      suspended: t.Boolean(),
      workSuspended: t.Boolean(),
      workRevision,
      actions: choices,
      publications: t.Array(publication, { maxItems: 64 }),
    },
    closed,
  );

  const submissionRequests = {
    // TypeBox represents an empty shape as object. The closed schema accepts no keys.
    capabilities: t.Unsafe<Record<string, never>>(t.Object({}, closed)),
    list: t.Object({ queue, subjectId: t.Optional(id), cursor: t.Optional(cursor) }, closed),
    read: t.Object({ id }, closed),
    create: draft,
    edit: t.Object({ ...change.properties, draft }, closed),
    start: t.Object({ ...change.properties, plan }, closed),
    seal: t.Object({ ...change.properties, counts }, closed),
    cancel: change,
    review: t.Object({ ...change.properties, digest, decision: t.Enum(['approved', 'rejected']), reason }, closed),
    publish: t.Object(
      { ...change.properties, ...scope, digest, featured: t.Boolean(), ...dates, replace: t.Optional(change) },
      scoped,
    ),
    withdraw: t.Object(
      { ...change.properties, subjectId: id, publicationId: id, publicationRevision: revision, reason },
      closed,
    ),
    appeal: t.Object({ ...change.properties, reason }, closed),
    erase: change,
    policy: t.Object(workTarget, closed),
    restrict: t.Object({ ...moderation, ...workTarget, workRevision }, closed),
    moderate: t.Object({ ...moderation, ...change.properties, subjectId: id }, closed),
  };

  const capabilities = t.Object(
    { accountId: id, actions: choices, queues: t.Array(queue, { uniqueItems: true, maxItems: queues.length }) },
    closed,
  );
  const submissionPage = t.Object({ items: t.Array(submission, { maxItems: 12 }), nextCursor }, closed);
  return { erasure, policy, submission, submissionRequests, capabilities, submissionPage };
}
