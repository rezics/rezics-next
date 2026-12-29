import { bookEnrollmentTiming } from './book-preparation-timing.ts';

export { bookAckAdvanced, bookRepairStepRefusal } from './book-preparation-timing.ts';

/** Sample only the first ranges. Return the matching end mark for the caller's finally block. */
export function beginBookEnrollmentSample(start: number) {
  const timing = start < 40 ? bookEnrollmentTiming : undefined;
  timing?.start(start);
  return timing?.end;
}
