import { relationItemRows } from '../pages/relation-item-identity';
import { isRecord, type Stmt } from '../pages/shared';
import type { ConnectionSection } from '../pages/subject-connections';

export type WorkOccurrence = {
  id: string;
  holder: string;
  title: string;
  language?: string;
  statement: Stmt;
  related: Record<string, unknown>;
};
export function workOccurrences(id: string, current: ConnectionSection): WorkOccurrence[] | undefined {
  if (!current.section.ok) return;
  const inbound = current.stream.direction === 'in';
  const key = inbound ? 'links' : 'relations';
  const rows = relationItemRows(current.section.body[key], key);
  if (!rows) return;
  const result: WorkOccurrence[] = [];
  for (const row of rows) {
    const target = inbound ? row.subject : row.target;
    const stmt = inbound ? row.assertion : row.statement;
    if (!isRecord(row.summary) || !isRecord(stmt) || typeof target !== 'string') continue;
    if (
      !isRecord(stmt.property) ||
      stmt.property.id !== current.stream.property ||
      stmt.property.data_type !== 'wikibase-item' ||
      !isRecord(stmt.value) ||
      stmt.value.type !== 'value' ||
      stmt.value.content !== (inbound ? id : target) ||
      typeof stmt.id !== 'string' ||
      !Array.isArray(stmt.qualifiers) ||
      !Array.isArray(stmt.references) ||
      !['normal', 'preferred'].includes(String(stmt.rank))
    )
      continue;
    const summary = row.summary;
    const label = isRecord(summary.label) ? summary.label.value : summary.label;
    const language = isRecord(summary.label) ? summary.label.language : undefined;
    result.push({
      id: target,
      holder: inbound ? target : id,
      statement: stmt as unknown as Stmt,
      title: typeof label === 'string' ? label : '',
      ...(typeof language === 'string' ? { language } : {}),
      related: isRecord(row.related) ? row.related : {},
    });
  }
  return result;
}
