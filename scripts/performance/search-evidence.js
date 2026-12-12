/** Report bounded failure details even when the optional feed lane returned HTTP 200. */
export function homeReadOutcome(page) {
  const state = page?.sources?.discovery;
  if (state === 'preparing') return 'home_preparing';
  if (state === 'unavailable') return 'home_unavailable';
  if (state !== 'ready') return 'home_source_invalid';
  if (!Array.isArray(page.feedItems) || page.feedItems.length !== 20) return 'home_width';
  const ids = page.feedItems.map((item) => item?.id);
  if (!ids.every(Boolean)) return 'home_missing_id';
  return new Set(ids).size === 20 || 'home_duplicate_id';
}

/** Compare the complete ordered public page, including hits from other owners. */
export function matchesPublicSearchOrder(hits, order) {
  return (
    Array.isArray(hits) &&
    Array.isArray(order) &&
    hits.length === order.length &&
    hits.every((hit, i) => {
      const [owner, kind, id] = order[i];
      return hit?.key?.owner === owner && hit.key.kind === kind && hit.key.id === id;
    })
  );
}

/** An independently exhausted reference also requires an explicit end of pagination. */
export function matchesPublicSearchPage(page, order, requireExhausted) {
  return (!requireExhausted || page?.next === null) && matchesPublicSearchOrder(page?.hits, order);
}

/** Confirm that the original Subject has a usable explanation in the public Search response. */
export function hasCurrentSubjectEvidence(hit, id) {
  const evidence = hit?.matchEvidence;
  if (
    evidence?.state !== 'current' ||
    evidence.source?.id !== id ||
    !Number.isSafeInteger(evidence.source.revision) ||
    evidence.source.revision < 0 ||
    typeof evidence.query !== 'string' ||
    !/^[0-9a-f]{64}$/.test(evidence.query) ||
    !Array.isArray(evidence.reasons) ||
    !evidence.reasons.length ||
    evidence.reasons.length > 3
  )
    return false;
  return evidence.reasons.every((reason) => {
    if (
      !['title', 'alias', 'description'].includes(reason?.field) ||
      typeof reason.language !== 'string' ||
      !/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(reason.language) ||
      typeof reason.text !== 'string' ||
      !Array.isArray(reason.spans) ||
      !reason.spans.length ||
      reason.spans.length > 8
    )
      return false;
    return reason.spans.every(
      (span) =>
        Number.isInteger(span?.start) &&
        Number.isInteger(span.end) &&
        span.start >= 0 &&
        span.start < span.end &&
        span.end <= reason.text.length &&
        !/[\uD800-\uDBFF]/.test(reason.text.charAt(span.start - 1)) &&
        !/[\uDC00-\uDFFF]/.test(reason.text.charAt(span.end)),
    );
  });
}

/** Count current WorkContext terms that matched the released dictionary for this language order. */
export function checkPublicTypeLabels(hits, languages, byLanguage) {
  const expected = byLanguage[languages.join(',')];
  if (!expected || !Array.isArray(hits)) return { valid: false, checked: 0 };
  let checked = 0;
  for (const hit of hits) {
    const context = hit?.workContext;
    if (context?.state !== 'current') continue;
    const kind = hit.key?.kind;
    const actual = context.type?.labels;
    if (
      hit.key?.owner !== 'semantic' ||
      kind !== context.type?.id ||
      !Object.hasOwn(expected, kind) ||
      !actual ||
      typeof actual !== 'object' ||
      Array.isArray(actual)
    )
      return { valid: false, checked };
    const labels = expected[kind];
    const keys = Object.keys(labels);
    if (
      Object.keys(actual).length !== keys.length ||
      keys.some((key) => !Object.hasOwn(actual, key) || actual[key] !== labels[key])
    )
      return { valid: false, checked };
    checked++;
  }
  return { valid: true, checked };
}
