/** Search supplies the transaction for point, cohort and partition reads. The source opens its own snapshots. */
export {
  createPublicRatingSource,
  readBookIndexCohortPublicRatings,
  readNativeSearchPublicRating,
  readPublicRatingSnapshotInTransaction,
} from './public-rating-source.ts';
