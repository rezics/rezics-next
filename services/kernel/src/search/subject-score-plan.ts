import { readBookCharacterSearch, type BookCharacterBand } from '@rezics/filter';
import type { PublicCanonicalCaptureInput } from './public-filter-consumer-contract.ts';
import { hasPublicBookSearchShape, isBasicSearchText } from './request.ts';
import { compileText, conjunctiveSeparators, type TextNode } from './text.ts';

export type SubjectScoreOperand = Readonly<{
  types: readonly string[];
  bands?: readonly BookCharacterBand[];
  text: TextNode;
  boost: string;
  // Only a single term can use the native three-clause scorer. Otherwise
  // one required term or the type union nominates IDs for the complete query.
  mode: 'score' | 'term' | 'types';
  literal: string;
}>;

function requiredTerm(node: TextNode): string | undefined {
  if (node.kind === 'term') return node.value;
  if (node.kind !== 'and') return;
  const optional = conjunctiveSeparators(node.children, false)?.neutral;
  for (const child of node.children) {
    if (optional?.has(child)) continue;
    const value = requiredTerm(child);
    if (value) return value;
  }
}

/** The same closed decision selects build, recovery, delivery and current identity scope.
 * The full tree stays in the definition even when a single posting covers every possible hit. */
export function subjectScoreOperand(plan: PublicCanonicalCaptureInput): SubjectScoreOperand | undefined {
  if ('purpose' in plan || 'representation' in plan) return;
  const { filterDocument: filter, text, boost } = plan;
  if (
    plan.sort !== 'relevance' ||
    !text ||
    !isBasicSearchText(text) ||
    !boost?.trim() ||
    boost !==
      compileText(text, { field: 'search_text', prefix: 't' })
        .leaves.map((leaf) => leaf.value)
        .join(' ') ||
    !plan.pageSize ||
    !plan.generation ||
    plan.after ||
    plan.rating ||
    plan.ratingPhase ||
    plan.facetPopulation !== undefined ||
    plan.typeFacet ||
    plan.catalogueCoverage ||
    plan.catalogueProperties ||
    plan.catalogueNameSort ||
    plan.bookTypeList ||
    !filter
  )
    return;
  const term = requiredTerm(text);
  const mode = text.kind === 'term' ? 'score' : term ? 'term' : 'types';
  const literal = term ?? boost;
  if (plan.bookCharacterIndex) {
    if (plan.overflowProperties?.length !== 1 || plan.overflowProperties[0] !== 'rezics:characterCount') return;
    const bands = readBookCharacterSearch(filter);
    if (bands) return { types: ['schema:Book'], bands, text, boost, mode, literal };
    return;
  }
  if (plan.overflowProperties?.length || !('type' in filter) || !hasPublicBookSearchShape({ filter })) return;
  return { types: filter.type.in, text, boost, mode, literal };
}
