/** Semantic supplies current visibility on its own snapshot. Only Access installs the policy and binds readers. */
export {
  ANONYMOUS_SUBJECT_OBSERVATION_LIMIT,
  anonymousSubjectRead,
  preparePublicSubjectObservation,
  type AnonymousSubjectDecision,
  type AnonymousSubjectRead,
  type AnonymousSubjectReadObservation,
} from './anonymous-subject-read.ts';
