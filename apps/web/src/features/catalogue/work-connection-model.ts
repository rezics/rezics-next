import { relationItemRows } from '../pages/relation-item-identity';
import { isRecord, type Stmt } from '../pages/reading-values';
import type { ConnectionSection } from '../pages/subject-connections-window';

export type WorkOccurrence = {
  id: string;
  holder: string;
  title: string;
  type?: string;
  language?: string;
  statement: Stmt;
  related: Record<string, unknown>;
};
function validPart(part: unknown) {
  return (
    isRecord(part) &&
    isRecord(part.property) &&
    typeof part.property.id === 'string' &&
    typeof part.property.data_type === 'string' &&
    isRecord(part.value) &&
    ['value', 'somevalue', 'novalue'].includes(String(part.value.type))
  );
}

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
      (inbound && row.property !== current.stream.property) ||
      !isRecord(stmt.property) ||
      stmt.property.id !== current.stream.property ||
      stmt.property.data_type !== 'wikibase-item' ||
      !isRecord(stmt.value) ||
      stmt.value.type !== 'value' ||
      stmt.value.content !== (inbound ? id : target) ||
      typeof stmt.id !== 'string' ||
      !Array.isArray(stmt.qualifiers) ||
      !stmt.qualifiers.every(validPart) ||
      !Array.isArray(stmt.references) ||
      !stmt.references.every(
        (group) => isRecord(group) && Array.isArray(group.parts) && group.parts.every(validPart),
      ) ||
      !['normal', 'preferred'].includes(String(stmt.rank))
    )
      continue;
    const summary = row.summary;
    const label = isRecord(summary.label) ? summary.label.value : summary.label;
    const language = isRecord(summary.label) ? summary.label.language : undefined;
    result.push({
      id: target,
      holder: inbound ? target : id,
      ...(typeof summary.type === 'string' && { type: summary.type }),
      statement: stmt as unknown as Stmt,
      title: typeof label === 'string' ? label : '',
      ...(typeof language === 'string' ? { language } : {}),
      related: isRecord(row.related) ? row.related : {},
    });
  }
  return result;
}
