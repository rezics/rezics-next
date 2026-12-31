import { gameWorkPair, isReviewedGameBinding, type ReviewedGameBinding } from '@rezics/definitions/bulk';

/** This is operator input. Source dumps, titles and outbound URLs cannot nominate a target.
 * Keep lookup constant-time for complete catalogues, even with many reviewed pairs. */
export function parseReviewedGameBindings(value: unknown): readonly ReviewedGameBinding[] {
  if (!Array.isArray(value) || !value.length || value.length > 1024)
    throw new TypeError('Expected 1 to 1024 reviewed game bindings');
  const subjects = new Set<string>();
  const bangumi = new Set<string>();
  const vndb = new Set<string>();
  return Object.freeze(
    value.map((item) => {
      if (!isReviewedGameBinding(item)) throw new TypeError('Invalid reviewed game binding');
      const { subjectId, bangumiId, vndbId } = item;
      if (subjects.has(subjectId) || bangumi.has(bangumiId) || vndb.has(vndbId))
        throw new TypeError('Ambiguous reviewed game binding');
      subjects.add(subjectId);
      bangumi.add(bangumiId);
      vndb.add(vndbId);
      return Object.freeze({ subjectId, bangumiId, vndbId });
    }),
  );
}

export function reviewedGameLookup(bindings?: readonly ReviewedGameBinding[]) {
  if (!bindings) return undefined;
  const rows = parseReviewedGameBindings(bindings);
  const bangumi = new Map(rows.map((row) => [row.bangumiId, row]));
  const vndb = new Map(rows.map((row) => [row.vndbId, row]));
  return (source: string, externalId: string) => {
    const pair = gameWorkPair(source);
    if (!pair) throw new TypeError('Unknown source for reviewed game binding');
    return (pair.key === 'bangumiId' ? bangumi : vndb).get(externalId);
  };
}
