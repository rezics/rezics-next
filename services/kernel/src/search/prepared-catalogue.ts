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
  // Keep the submitted predicate intact. Carry only necessary positive facts
  // up its tree, without distributing AND over OR or enumerating combinations.
  function inspect(node: FilterDocument, direct: boolean): { typed: boolean; tags: Set<string> } {
    const tags = new Set<string>();
    if ('and' in node) {
      const children = node.and.map((child) => inspect(child, direct));
      for (const child of children) for (const tag of child.tags) tags.add(tag);
      return { typed: children.some((child) => child.typed), tags };
    }
    if ('or' in node) {
      branching = true;
      const children = node.or.map((child) => inspect(child, false));
      for (const tag of children[0]?.tags ?? []) if (children.every((child) => child.tags.has(tag))) tags.add(tag);
      return { typed: children.length > 0 && children.every((child) => child.typed), tags };
    }
    if ('not' in node) {
      branching = true;
      inspect(node.not, false);
      return { typed: false, tags };
    }
    if ('type' in node) {
      if (node.type.in.some((type) => type !== 'schema:Book')) onlyBooks = false;
      return { typed: node.type.in.length > 0, tags };
    }
    if (!('statement' in node) || node.statement.qualifiers) {
      supported = false;
      return { typed: false, tags };
    }
    const leaf = node.statement;
    if ('in' in leaf) {
      if (leaf.inverse || leaf.concept) supported = false;
      if (leaf.property === 'schema:keywords' && leaf.in.length === 1 && routeOf(leaf.in[0]!) !== null) {
        tags.add(leaf.in[0]!);
        if (direct) keyword ??= leaf.in[0];
      }
    }
    return { typed: false, tags };
  }
  const proof = inspect(plan.filterDocument, true);
  // Prefer the same literal as an existing top-level conjunction.
  keyword ??= proof.tags.values().next().value;
  if (!proof.typed || !supported || !keyword) return;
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
