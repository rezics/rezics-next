import { UUID } from './price';

export type StatementSearch = { cursor?: string; cursorMalformed?: boolean };
export type StatementDetailSearch = StatementSearch & { from?: string; fromMalformed?: boolean };

function cursor(value: unknown): { value?: string; malformed: boolean } {
  if (value === undefined || value === '') return { malformed: false };
  if (typeof value !== 'string' || value.length > 4096) return { malformed: true };
  return { value, malformed: false };
}

export function statementSearch(search: Record<string, unknown>): StatementSearch {
  const position = cursor(search.cursor);
  if (position.malformed || (!position.value && search.cursorMalformed === true)) return { cursorMalformed: true };
  return position.value ? { cursor: position.value } : {};
}

export function statementDetailSearch(search: Record<string, unknown>): StatementDetailSearch {
  const result = statementSearch(search);
  const position = cursor(search.from);
  if (position.malformed || (!position.value && search.fromMalformed === true))
    return { ...result, fromMalformed: true };
  return { ...result, ...(position.value ? { from: position.value } : {}) };
}

export function hasStatementAddressIssue(search: StatementDetailSearch | StatementSearch): boolean {
  return search.cursorMalformed === true || ('fromMalformed' in search && search.fromMalformed === true);
}

export function isCreatorStatementId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
