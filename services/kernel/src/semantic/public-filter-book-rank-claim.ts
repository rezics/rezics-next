/** Bounds one call to Search's native managed Book cut reader. */
export const DISCOVERY_BOOK_RANK_CUT_KEYS = 9;
/** The indexed three-row candidate prefix and its immutable query definition. */
export const DISCOVERY_BOOK_RANK_SCOPED_KEYS = 4;
/** Native claim keys, including one strict Book cut. */
export const DISCOVERY_BOOK_RANK_CLAIM_KEYS = 13 + DISCOVERY_BOOK_RANK_CUT_KEYS;

/** Lock the exact unissued claim before classifying its current Book rank proof. */
const bookRankClaimPoints = 6 + DISCOVERY_BOOK_RANK_CUT_KEYS;
export const scopedBookRankClaimPoints = bookRankClaimPoints + DISCOVERY_BOOK_RANK_SCOPED_KEYS;
export const scopedBookRankClaimKeys = DISCOVERY_BOOK_RANK_CLAIM_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS;

function rankedBookPitClaim(scoped: boolean, analyzed = false) {
  return {
    name: analyzed
      ? 'semantic_open_analyzed_book_pit_claim_v1'
      : scoped
        ? 'semantic_open_scoped_book_pit_claim_v3'
        : 'semantic_open_ranked_book_pit_claim_v2',
    text: `/* semantic.native-keyed:${scoped ? scopedBookRankClaimPoints : bookRankClaimPoints}:${scoped ? scopedBookRankClaimKeys : DISCOVERY_BOOK_RANK_CLAIM_KEYS}:1 */
      SELECT * FROM search.open_ranked_book_pit_claim($1,$2,$3,$4,$5,$6,$7,${scoped}${analyzed ? ',$8::jsonb' : ''})`,
  };
}
export const openRankedBookPitClaim = rankedBookPitClaim(false);
export const openScopedBookPitClaim = rankedBookPitClaim(true);
export const analyzedBookPitClaim = rankedBookPitClaim(true, true);
