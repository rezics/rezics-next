import { walkFilter } from '@rezics/filter';
import { routeOf } from '../route/route.ts';
import type { PublicCanonicalCaptureInput } from './public-filter-consumer-contract.ts';
import type { SearchHit } from './query.ts';
import type { SubjectSource } from './source.ts';

/** The published parent supplies the whole dependency cut. Only a positive, ordinary
 * catalogue conjunction can use the batched identity path for its raw owner rows. */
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
  let type: string | undefined;
  let keyword: string | undefined;
  let predicate = false;
  for (const node of walkFilter(plan.filterDocument)) {
    if ('and' in node) continue;
    if ('type' in node) {
      if (node.type.in.length !== 1 || (type && node.type.in[0] !== type)) return;
      type = node.type.in[0];
      continue;
    }
    if (!('statement' in node) || node.statement.qualifiers) return;
    predicate = true;
    const leaf = node.statement;
    if ('in' in leaf) {
      if (leaf.inverse || leaf.concept) return;
      if (leaf.property === 'schema:keywords' && leaf.in.length === 1 && routeOf(leaf.in[0]!) !== null)
        keyword ??= leaf.in[0];
    }
  }
  if (!type || !predicate) return;
  return { slots: plan.pageSize, keyword: type === 'schema:Book' ? keyword : undefined };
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
