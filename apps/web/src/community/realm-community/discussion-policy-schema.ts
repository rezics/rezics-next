import * as v from 'valibot';

export const id = v.pipe(v.string(), v.uuid());
export const discussionOpening = {
  authorId: id,
  publishedByDelegate: v.exactOptional(v.literal(true)),
  publishedAt: v.pipe(
    v.string(),
    v.isoTimestamp(),
    v.check((value) => Number.isFinite(Date.parse(value))),
  ),
  question: v.boolean(),
  hasAcceptedAnswer: v.exactOptional(v.literal(true)),
  acceptedAnswer: v.exactOptional(v.strictObject({ postId: id, revisionId: id })),
  activity: v.pipe(
    v.strictObject({
      replyStatus: v.picklist(['no-replies', 'unaccepted', 'answered', 'unknown']),
      latestReply: v.exactOptional(
        v.strictObject({
          postId: id,
          at: v.pipe(
            v.string(),
            v.isoTimestamp(),
            v.check((value) => Number.isFinite(Date.parse(value))),
          ),
        }),
      ),
    }),
    v.check((row) => row.replyStatus === 'answered' || !!row.latestReply === (row.replyStatus === 'unaccepted')),
  ),
};
// The Kernel counts Unicode code points after normalization. A supplementary character
// uses two UTF-16 units in a browser, but still occupies one place in the policy.
export function validPolicyText(value: string, maximum: number): boolean {
  return (
    value.length > 0 &&
    value.length <= 2 * maximum &&
    value.isWellFormed() &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value) &&
    value === value.trim() &&
    value === value.normalize('NFC') &&
    [...value].length <= maximum
  );
}

export const policyName = v.pipe(
  v.string(),
  v.check((value) => validPolicyText(value, 80)),
);
export const policyDescription = v.pipe(
  v.string(),
  v.check((value) => validPolicyText(value, 64)),
);
export const revision = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2147483647));
const option = v.strictObject({
  id,
  label: v.exactOptional(policyName),
  description: v.exactOptional(policyDescription),
  subjectId: v.exactOptional(id),
  parentId: v.exactOptional(id),
  managerOnly: v.boolean(),
  restrictedWith: v.exactOptional(v.pipe(v.array(id), v.minLength(1), v.maxLength(4))),
});
const field = v.strictObject({
  id,
  name: policyName,
  source: v.picklist(['assignment', 'approval']),
  status: v.exactOptional(v.literal(true)),
  required: v.boolean(),
  maximum: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)),
  options: v.pipe(v.array(option), v.minLength(1), v.maxLength(64)),
});

export function canTrackStatus(item: v.InferOutput<typeof field>) {
  return (
    item.source === 'assignment' &&
    !item.required &&
    item.maximum === 1 &&
    item.options.every((value) => value.managerOnly && !!value.label && !value.subjectId)
  );
}

export const fields = v.pipe(
  v.array(field),
  v.maxLength(8),
  v.check((items) => items.reduce((total, item) => total + item.options.length, 0) <= 64),
  v.check((items) => {
    const designated = items.filter((item) => item.status);
    return designated.length <= 1 && designated.every(canTrackStatus);
  }),
);
export const subjects = v.pipe(
  v.array(
    v.strictObject({
      id,
      type: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
      name: v.pipe(v.string(), v.minLength(1), v.maxLength(512)),
    }),
  ),
  v.maxLength(65),
);

export const target = v.strictObject({ realmId: id, subject: id });
