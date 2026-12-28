import { managedReadTimeout } from '../settings/managed-read-deadline';

export {
  reviewPageTimeout as verificationPageTimeout,
  withReviewDeadline as withVerificationDeadline,
} from '../settings/managed-read-deadline';

// A command includes session preparation and dispatch. Cancellation leaves its outcome uncertain.
export const verificationCommandTimeout = 2 * managedReadTimeout + 5_000;
