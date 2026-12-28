import { listHostedChapterReleases, readHostedBookSerialStarts } from '../content/index.ts';
import {
  createReviewDiscoverySource,
  REVIEW_DISCOVERY_BOUNDS,
  ReviewDiscoverySourceError,
} from '../content/review-discovery.ts';
import type { ZoneBookContentPort } from '../zones/index.ts';

/** The page supplies the current reader for releases and an anonymous context for reviews. */
export const zoneBookContent: ZoneBookContentPort = {
  get starts() {
    return readHostedBookSerialStarts;
  },
  get releases() {
    return listHostedChapterReleases;
  },
  get reviewBounds() {
    return REVIEW_DISCOVERY_BOUNDS;
  },
  get reviews() {
    return createReviewDiscoverySource;
  },
  isReviewSourceError: (error) => error instanceof ReviewDiscoverySourceError,
};
