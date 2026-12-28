import type { PageRead } from '@rezics/composition';
import { canonicalQuantityDecimal } from '@rezics/filter';
import type { Section } from './overview-context';
import { isRecord } from './reading-values';
import { listSummaryForId, nativeId, nativeLabels, nativeType } from './list-summary-admission';

function boundSummary(value: unknown, id: string): boolean {
  return value === undefined || value === null || listSummaryForId(value, id);
}

function nativeFact(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === 'item') return nativeId(value.id) && nativeLabels(value.labels);
  if (value.kind === 'time') return Number.isInteger(value.year);
  if (value.kind === 'quantity')
    return (
      typeof value.amount === 'string' &&
      canonicalQuantityDecimal(value.amount) === value.amount &&
      typeof value.unit === 'string'
    );
  if (value.kind === 'code') return typeof value.value === 'string';
  return false;
}

function nativeFacts(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  return Object.values(value).every((facts) => Array.isArray(facts) && facts.every(nativeFact));
}

function plannedLimit(read: PageRead): number | undefined {
  const limit = read.kind === 'search' ? read.body.limit : read.kind === 'members' ? read.limit : undefined;
  return typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 ? limit : undefined;
}

function nativeEnvelope(body: Record<string, unknown>, rows: unknown): boolean {
  return (
    Array.isArray(rows) &&
    (body.next === undefined || body.next === null || (typeof body.next === 'string' && body.next.length > 0))
  );
}

function nativeMemberRow(row: unknown): boolean {
  return (
    isRecord(row) &&
    nativeId(row.subjectId) &&
    (row.kind === undefined || row.kind === 'dynamic') &&
    boundSummary(row.subject, row.subjectId) &&
    boundSummary(row.summary, row.subjectId) &&
    nativeFacts(row.facts)
  );
}

function nativeSearchRow(row: unknown): boolean {
  return (
    isRecord(row) &&
    nativeId(row.id) &&
    nativeType(row.type) &&
    nativeLabels(row.labels) &&
    Object.hasOwn(row, 'summary') &&
    (row.summary === null || (listSummaryForId(row.summary, row.id) && row.summary.type === row.type)) &&
    nativeFacts(row.facts)
  );
}

/** Admit one native members/search page against its planned descriptor; never a sliced prefix. */
export function admitMemberPage(read: PageRead, body: Record<string, unknown>): Record<string, unknown> | undefined {
  const limit = plannedLimit(read);
  if (limit === undefined) return;
  const rows = read.kind === 'search' ? body.subjects : read.kind === 'members' ? body.members : undefined;
  if (!nativeEnvelope(body, rows) || !Array.isArray(rows) || rows.length > limit) return;
  const admit = read.kind === 'search' ? nativeSearchRow : nativeMemberRow;
  return rows.every(admit) ? body : undefined;
}

export function admitMemberSection(section: Section): Section {
  if (!section.ok) return section;
  return admitMemberPage(section.read, section.body) ? section : { ok: false, status: 422 };
}
