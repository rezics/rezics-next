import type { Access, Actor } from '../request/access.ts';
import { ordinaryGuestCatalogue } from './anonymous-subject-read.ts';

/** Semantic supplies current visibility on its own snapshot. Only Access installs the policy and binds readers. */
export {
  ANONYMOUS_SUBJECT_OBSERVATION_LIMIT,
  anonymousSubjectRead,
  preparePublicSubjectObservation,
  type AnonymousSubjectDecision,
  type AnonymousSubjectRead,
  type AnonymousSubjectReadObservation,
} from './anonymous-subject-read.ts';

/** Select the shared opening only. Each Subject still needs current disclosure. */
export function hasOrdinaryGuestSubjectReader(access: Access, actor: Actor): boolean {
  return Boolean(ordinaryGuestCatalogue(access, actor));
}
