import * as v from 'valibot';
import { routedIdSchema } from '../../kernel/routed-id';

const id = routedIdSchema();
const intake = {
  subjectId: v.exactOptional(id),
  galleryId: v.exactOptional(id),
  statementId: v.exactOptional(id),
};

function paired({
  subjectId,
  galleryId,
  statementId,
}: {
  subjectId?: string;
  galleryId?: string;
  statementId?: string;
}) {
  return (!galleryId && !statementId) || !!(subjectId && galleryId && statementId && subjectId !== galleryId);
}

export const videoIntake = v.pipe(v.strictObject(intake), v.check(paired));
export const videoAddress = v.pipe(
  v.strictObject({
    ...intake,
    queue: v.exactOptional(v.picklist(['mine', 'review', 'managed'])),
    submissionId: v.exactOptional(id),
    create: v.exactOptional(v.literal('1')),
  }),
  v.check((value) => paired(value) && (!value.submissionId || (!value.subjectId && !value.create))),
);

export type VideoAddress = v.InferOutput<typeof videoAddress>;
