/** Semantic binds the holder and checks its observation. Only the Access evaluator consumes permission times. */
export {
  bindBookDetailCheck,
  bindSubjectDetailPermissionClock,
  bookDetailObservation,
  captureSubjectDetailPermissionClock,
  createSubjectDetailPermissionClock,
  takeBookDetailCheck,
  withSubjectDetailPermissionClock,
  type SubjectDetailPermissionClock,
} from './subject-detail-permission-clock.ts';
