import * as v from 'valibot';

export const id = v.pipe(v.string(), v.uuid());
export const discussionOpening = {
  authorId: id,
  publishedByDelegate: v.exactOptional(v.literal(true)),
  publishedAt: v.nullable(
    v.pipe(
      v.string(),
      v.isoTimestamp(),
      v.check((value) => Number.isFinite(Date.parse(value))),
    ),
  ),
  question: v.boolean(),
};
const name = v.pipe(v.string(), v.minLength(1), v.maxLength(80));
export const revision = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2147483647));
const option = v.strictObject({
  id,
  label: v.exactOptional(name),
  subjectId: v.exactOptional(id),
  parentId: v.exactOptional(id),
  managerOnly: v.boolean(),
  restrictedWith: v.exactOptional(v.pipe(v.array(id), v.minLength(1), v.maxLength(4))),
});
export const fields = v.pipe(
  v.array(
    v.strictObject({
      id,
      name,
      source: v.picklist(['assignment', 'approval']),
      required: v.boolean(),
      maximum: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)),
      options: v.pipe(v.array(option), v.minLength(1), v.maxLength(64)),
    }),
  ),
  v.maxLength(8),
  v.check((items) => items.reduce((total, item) => total + item.options.length, 0) <= 64),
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
