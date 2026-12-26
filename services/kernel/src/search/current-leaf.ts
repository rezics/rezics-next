import type { FactClause } from './disclosure/check.ts';
import type { FacetValue, IndexedStatement, RelationFacetMatch } from './source.ts';
import {
  calendarRangeMatches,
  compareDecimals,
  type DecimalFilterRange,
  type NumericFilterRange,
} from '@rezics/filter';

/** Internal leaf evidence only. An unrecorded count is a stable non-hit in either polarity. */
export type CurrentLeafMatch = RelationFacetMatch | 'absent_count';

export function isHolderCountRange(clause: FactClause): boolean {
  return (
    clause.facet === 'statement' &&
    'range' in clause &&
    clause.range.unit === '1' &&
    (clause.property === 'schema:wordCount' ||
      clause.property === 'rezics:chapterCount' ||
      clause.property === 'rezics:characterCount')
  );
}

/** The caller has admitted the property and read the holder's current public projection.
 * A missing point cannot prove the holder is outside the requested interval.
 */
export function currentStatementEvidence(
  statements: readonly IndexedStatement[],
  clause: Extract<FactClause, { facet: 'statement' }>,
): CurrentLeafMatch {
  const match = holdsCurrentStatements(statements, clause);
  if (match !== false || !isHolderCountRange(clause)) return match;
  return statements.some(
    ({ property, facet }) => property === clause.property && facet?.kind === 'quantity' && facet.unit === '1',
  )
    ? false
    : 'absent_count';
}

/** Match the current type by exact membership in the clause's values. */
export function holdsCurrentType(type: string, clause: Extract<FactClause, { facet: 'type' }>): boolean {
  return clause.values.includes(type);
}

function quantityMatch(
  facet: FacetValue | undefined,
  range: DecimalFilterRange | NumericFilterRange,
): RelationFacetMatch {
  if ((facet?.kind !== 'quantity' && facet?.kind !== 'quantity-unproven') || facet.unit !== range.unit) return false;
  if (facet.kind === 'quantity-unproven') return 'not_proven';
  if (range.type !== 'quantity') {
    const amount = facet.indexedAmount;
    if (amount === undefined) return 'not_proven';
    return (
      Number.isFinite(amount) &&
      (range.gte === undefined || amount >= range.gte) &&
      (range.lte === undefined || amount <= range.lte)
    );
  }
  const { gte, lte } = range;
  const lower = gte === undefined ? 0 : compareDecimals(facet.amount, gte);
  const upper = lte === undefined ? 0 : compareDecimals(facet.amount, lte);
  if (lower === undefined || upper === undefined) return 'not_proven';
  return lower >= 0 && upper <= 0;
}

/**
 * Match one current statement, including ALL qualifiers on that SAME statement.
 * This pure matcher consumes selected evidence, without subject identity or Access checks.
 * A false result on a PARTIAL native evidence window is not definitive absence. The caller
 * needs the owner's current complete-absence proof; otherwise it passes not_proven to the
 * one Boolean planner. Native evidence supplies data/provenance, never another interpreter.
 */
export function holdsCurrentStatements(
  statements: readonly IndexedStatement[],
  clause: Extract<FactClause, { facet: 'statement' }>,
): RelationFacetMatch {
  let uncertain = false;
  for (const statement of statements) {
    if (statement.property !== clause.property) continue;
    let statementUncertain = false;
    if ('values' in clause) {
      if (!clause.values.includes(statement.value)) continue;
    } else if (clause.range.type === 'time') {
      const facet = statement.facet;
      if (facet?.kind === 'time-unproven') statementUncertain = true;
      else if (facet?.kind !== 'time' || !calendarRangeMatches(facet, clause.range)) continue;
    } else if (clause.range.unit !== undefined) {
      const matches = quantityMatch(statement.facet, clause.range);
      if (matches === false) continue;
      statementUncertain = matches === 'not_proven';
    } else {
      const { gte, lte } = clause.range;
      const facet = statement.facet;
      if (facet?.kind === 'time-unproven') statementUncertain = true;
      else if (
        facet?.kind !== 'time' ||
        !Number.isFinite(facet.year) ||
        (gte !== undefined && facet.year < gte) ||
        (lte !== undefined && facet.year > lte)
      )
        continue;
    }
    let matches = true;
    for (const qualifier of clause.qualifiers ?? []) {
      const evidence = statement.qualifiers?.filter((value) => value.property === qualifier.property) ?? [];
      if ('range' in qualifier) {
        const results = evidence.map(({ facet }) => quantityMatch(facet, qualifier.range));
        if (results.includes(true)) continue;
        if (results.includes('not_proven')) {
          statementUncertain = true;
          continue;
        }
        matches = false;
        break;
      }
      if (qualifier.property === 'rezics:spoilerLevel') {
        const levels = new Set(evidence.map((value) => value.value));
        if (levels.size > 1) {
          uncertain = true;
          matches = false;
          break;
        }
        if (levels.size === 1 && !['0', '1', '2'].includes(evidence[0]!.value)) {
          matches = false;
          break;
        }
      }
      if (!evidence.some((value) => qualifier.in.includes(value.value))) {
        matches = false;
        break;
      }
    }
    if (matches) {
      if (!statementUncertain) return true;
      uncertain = true;
    }
  }
  return uncertain ? 'not_proven' : false;
}
