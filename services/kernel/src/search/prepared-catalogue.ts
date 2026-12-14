import type { FilterDocument } from '@rezics/filter';
import { routeOf } from '../route/route.ts';
import type { PublicCanonicalCaptureInput } from './public-filter-consumer-contract.ts';
import type { SearchHit } from './query.ts';
import type { SubjectSource } from './source.ts';

/** A published parent supplies the dependency cut. Batch raw identities only when
 * every alternative has a type bound and a positive literal tag is mandatory. */
export function preparedCataloguePlan(plan: PublicCanonicalCaptureInput) {
  if (
    'purpose' in plan ||
    'representation' in plan ||
    plan.sort !== 'id' ||
    plan.pageSize === undefined ||
    plan.text ||
    !plan.filterDocument
  )
    return;
  let keyword: string | undefined;
  let supported = true;
  let onlyBooks = true;
  let branching = false;
  function typed(node: FilterDocument, mandatory: boolean): boolean {
    // Inspect every branch, including negatives. Only an uninterrupted AND path
    // can nominate a tag for pruning. A NOT cannot supply a positive type bound.
    if ('and' in node) return node.and.map((child) => typed(child, mandatory)).some(Boolean);
    if ('or' in node) {
      branching = true;
      return node.or.map((child) => typed(child, false)).every(Boolean);
    }
    if ('not' in node) {
      branching = true;
      typed(node.not, false);
      return false;
    }
    if ('type' in node) {
      if (node.type.in.some((type) => type !== 'schema:Book')) onlyBooks = false;
      return node.type.in.length > 0;
    }
    if (!('statement' in node) || node.statement.qualifiers) {
      supported = false;
      return false;
    }
    const leaf = node.statement;
    if ('in' in leaf) {
      if (leaf.inverse || leaf.concept) supported = false;
      if (mandatory && leaf.property === 'schema:keywords' && leaf.in.length === 1 && routeOf(leaf.in[0]!) !== null)
        keyword ??= leaf.in[0];
    }
    return false;
  }
  if (!typed(plan.filterDocument, true) || !supported || !keyword) return;
  return { slots: plan.pageSize, keyword: onlyBooks ? keyword : undefined, branching };
}

/** A positive tag is necessary even when the filter contains a second tag or a range.
 * Keep the original raw ordinals and every uncertain witness for normal disclosure. */
export async function preparedBookPositions(
  hits: readonly Pick<SearchHit, 'id'>[],
  accepted: readonly number[],
  keyword: string,
  read: NonNullable<SubjectSource['prepareBookKeywords']>,
  deadline: number,
): Promise<readonly number[]> {
  const subjects = accepted.map((index) => hits[index]!.id);
  const page = await read(subjects, [keyword], deadline);
  if (
    page.matches.length !== subjects.length ||
    subjects.some((_, i) => ![true, false, 'not_proven'].includes(page.matches[i]!)) ||
    !(await page.revalidate())
  )
    return accepted;
  return accepted.filter((_, i) => page.matches[i] !== false);
}
