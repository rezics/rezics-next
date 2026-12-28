import type { SubjectSummary } from '../../media/summary';
import { isCastProperty } from '../../subject/cast';
import { qualifiedNotes } from '../../subject/qualified-relations';
import type { Related, Subject, Summary } from '../../subject/read-contract';
import { creditAssertion } from '../catalogue/credit-inspection/model';
import { countFromLinks, hasMore, type Count } from '../count';
import { characterProperty, characterTarget } from './character-directory/model';
import { spoilerLevel as appearanceSpoilerLevel } from './character-directory/profile';
import type { Item, OverviewValue, Section } from './overview-context';
import { bestRank, isRecord, pageText, spoilerLevel, type Stmt } from './reading-values';
import { selectedRelationEvidence } from './relation-evidence';
import { relationItemRows } from './relation-item-identity';
import { relationPreviewCount } from './subject-relations-preview';

export type SubjectRead = { subject: Subject; related: Related; documents?: unknown; summary?: Summary | null };

export function subjectRead(section: Section | undefined): SubjectRead | undefined {
  if (!section?.ok || section.read.kind !== 'subject') return;
  const { body } = section;
  return isRecord(body.subject) && body.subject.id === section.read.id && isRecord(body.related)
    ? (body as unknown as SubjectRead)
    : undefined;
}

/** The statements the page subject holds for one property, shown as items with their qualifiers. */
export function statementItems(
  section: Section | undefined,
  property: unknown,
  limit: number,
  value: OverviewValue,
): { items: Item[]; count: Count | undefined; more?: boolean } | undefined {
  if (section?.ok && section.read.kind === 'relations') {
    const appearances = property === characterProperty;
    if (appearances && section.read.property !== property) return;
    const rows = relationItemRows(section.body.relations, 'relations');
    if (!rows || (appearances && rows.length > section.read.limit)) return;
    const items = rows.slice(0, limit).flatMap((row): Item[] => {
      if (typeof row.target !== 'string' || !isRecord(row.statement) || !isRecord(row.summary)) return [];
      if (appearances && !characterTarget(row)) return [];
      const statement = row.statement;
      const level = (appearances ? appearanceSpoilerLevel : spoilerLevel)(statement as unknown as Stmt);
      if (level > 2) return [];
      const evidenceProperty = typeof property === 'string' ? property : undefined;
      const evidenceSlot = selectedRelationEvidence(
        evidenceProperty,
        row.target,
        evidenceProperty === undefined ? undefined : value.relations[evidenceProperty]?.slotKey,
        statement,
      );
      const originalCredit =
        value.subject && isCastProperty(property)
          ? creditAssertion({
              subject: value.subject,
              property,
              statement: statement.id,
              assertion: statement,
              related: row.related,
            })
          : undefined;

      return [
        {
          id: row.target,
          label: { text: typeof row.label === 'string' ? row.label : '', lang: undefined },
          ...(typeof row.type === 'string' ? { type: row.type } : {}),
          ...(typeof row.date === 'string' ? { date: row.date } : {}),
          statement: typeof statement.id === 'string' ? statement.id : undefined,
          ...(isRecord(row.summary) ? { summary: row.summary as unknown as SubjectSummary } : {}),
          notes: [],
          ...(originalCredit ? { credit: originalCredit } : {}),
          ...(evidenceSlot ? { evidenceSlot } : {}),
          qualified: qualifiedNotes(statement as unknown as Stmt, row.related, value.locale),
          gated: level > value.reader.spoilerLevel,
        },
      ];
    });
    const count =
      isRecord(section.body.count) && typeof section.body.count.value === 'number'
        ? countFromLinks({ value: section.body.count.value, exact: section.body.count.exact === true }, items.length)
        : undefined;
    return {
      items,
      count,
      more: hasMore(count, items.length) || typeof section.body.next === 'string' || rows.length > limit,
    };
  }
  const read = subjectRead(section);
  if (!read || typeof property !== 'string') return;
  const held = Object.hasOwn(read.subject.statements, property) ? read.subject.statements[property] : undefined;
  const candidates = (held ?? []) as unknown as Stmt[];
  const statements = (read.subject.relationCounts ? candidates : bestRank(candidates)).filter(
    (statement) =>
      statement.rank !== 'deprecated' &&
      statement.value.type === 'value' &&
      statement.property.data_type === 'wikibase-item' &&
      typeof statement.value.content === 'string',
  );
  const qualifierRelated = Object.fromEntries(
    Object.entries(read.related).map(([id, related]) => {
      const label = pageText(related.labels, value.locale);
      return [
        id,
        {
          id: related.redirect ?? id,
          ...(related.type ? { type: related.type } : {}),
          ...(related.types ? { types: related.types } : {}),
          label: { value: label.text, language: label.lang ?? value.locale },
          ...(related.cover !== undefined ? { cover: related.cover } : {}),
        },
      ];
    }),
  );
  const items = statements.slice(0, limit).flatMap((statement): Item[] => {
    const target = statement.value.content as string;
    const entry = Object.hasOwn(read.related, target) ? read.related[target] : undefined;
    if (!entry) return [];
    return [
      {
        id: entry.redirect ?? target,
        label: pageText(entry.labels, value.locale),
        statement: statement.id,
        ...(entry.type ? { type: entry.type } : {}),
        ...(entry.type
          ? {
              summary: {
                id: entry.redirect ?? target,
                type: entry.type,
                ...(entry.types ? { types: entry.types } : {}),
                label: { value: pageText(entry.labels, value.locale).text, language: value.locale },
                ...(entry.cover ? { cover: entry.cover } : {}),
              },
            }
          : {}),
        notes: [],
        ...(isCastProperty(property) && value.subject
          ? {
              credit: creditAssertion({
                subject: value.subject,
                property,
                statement: statement.id,
                assertion: statement,
                related: qualifierRelated,
              }),
            }
          : {}),
        qualified: qualifiedNotes(statement, qualifierRelated, value.locale),
        gated: spoilerLevel(statement) > value.reader.spoilerLevel,
      },
    ];
  });
  const count = relationPreviewCount(read.subject as unknown as Record<string, unknown>, property);
  return { items, count, more: count ? hasMore(count, items.length) : statements.length > 0 };
}
