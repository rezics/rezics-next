import { Type } from 'typebox';

/** Search producers declare their event schemas; the process catalogue collects them. */
export const RECENT_CHANGED = 'com.rezics.search.recent-changed.v1';
export const RECENT_SEARCH_EVENTS = {
  [RECENT_CHANGED]: Type.Object({ accountId: Type.String({ format: 'uuid' }) }, { additionalProperties: false }),
};

export const TRENDING_CHANGED = 'com.rezics.search.trending.changed.v1';
export const TRENDING_SEARCH_EVENTS = {
  [TRENDING_CHANGED]: Type.Object({}, { additionalProperties: false }),
};

export const SEARCH_ERASURE_PROGRESS = 'com.rezics.search.erasure.progress.v1';
export const SEARCH_ERASURE_EVENTS = {
  [SEARCH_ERASURE_PROGRESS]: Type.Object({}, { additionalProperties: false }),
};

/** A home advanced its external version. This carries no Subject change or completion receipt. */
export const DISCOVERY_CREDIT_POSITION_ADVANCED = 'com.rezics.search.discovery.credit-position-advanced.v1';
// Only the holder travels. Its own home re-reads the entire current public document.
export const CREDIT_HOLDER_REFRESH = 'com.rezics.search.credit-holder-refresh.v1';
export const DISCOVERY_CREDIT_EVENTS = {
  [CREDIT_HOLDER_REFRESH]: Type.Object({}, { additionalProperties: false }),
  [DISCOVERY_CREDIT_POSITION_ADVANCED]: Type.Object({}, { additionalProperties: false }),
};
