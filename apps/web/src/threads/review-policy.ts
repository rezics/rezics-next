export type ReviewBoardPurpose = 'discussion' | 'reviews';

/** A review needs one subject; an ordinary discussion has no subject requirement. */
export function canSubmitThread(purpose: ReviewBoardPurpose, subjectId: string | null | undefined): boolean {
  return purpose !== 'reviews' || Boolean(subjectId);
}
