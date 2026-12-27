import type { DiscoveryFilterDocument } from '@rezics/filter';
import { routeOf } from '../route/route.ts';

/** Identify the one selected topic on an admitted public Book shelf. Preserve the original tree for evaluation. */
export function bookShelfFacet(
  filter: DiscoveryFilterDocument | undefined,
): { property: 'schema:keywords' | 'schema:genre'; value: string } | undefined {
  if (!filter || !('and' in filter) || filter.and.length !== 2) return;
  const type = filter.and.find((node) => 'type' in node)?.type;
  const relation = filter.and.find((node) => 'statement' in node)?.statement;
  if (
    type?.in.length !== 1 ||
    type.in[0] !== 'schema:Book' ||
    !relation ||
    (relation.property !== 'schema:keywords' && relation.property !== 'schema:genre') ||
    !('in' in relation) ||
    relation.in.length !== 1 ||
    Object.keys(relation).some((key) => key !== 'property' && key !== 'in')
  )
    return;
  const value = relation.in[0]!;
  if (routeOf(value) !== null) return { property: relation.property, value };
}

/** The scalar reader supplies word count. The relation owner resolves every positive tag. */
export function bookFilterPredicate(filter: DiscoveryFilterDocument): boolean {
  if ('and' in filter) return filter.and.every(bookFilterPredicate);
  if ('kind' in filter || 'type' in filter) return true;
  if (!('statement' in filter) || filter.statement.qualifiers?.length) return false;
  const statement = filter.statement;
  if (statement.property === 'schema:keywords') return 'in' in statement && !statement.inverse && !statement.concept;
  return (
    statement.property === 'schema:wordCount' &&
    'range' in statement &&
    statement.range.type === undefined &&
    statement.range.unit === '1'
  );
}
