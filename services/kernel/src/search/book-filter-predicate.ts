import type { DiscoveryFilterDocument } from '@rezics/filter';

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
