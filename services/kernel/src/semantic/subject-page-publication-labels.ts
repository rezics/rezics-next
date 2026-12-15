import { Value } from 'typebox/value';
import { SourceSchema, type Source } from '@rezics/definitions/bulk';
import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { fencedIds } from './fences.ts';
import type { SubjectKey } from './subject-page-publication-store.ts';
import label from './subject-page-publication-phase-label.sql';

type ActiveLabel = { language: string; value: string; source: Source | null };

function importedSource(value: unknown): Source | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== 'object') return;
  if ('kind' in value) {
    if (
      value.kind === 'agent' &&
      Object.keys(value).length === 2 &&
      'subject' in value &&
      typeof value.subject === 'string' &&
      routeOf(value.subject) !== null
    )
      return null;
    return;
  }
  if (
    Value.Check(SourceSchema, value) &&
    value.field_group === 'facts' &&
    value.external_id.isWellFormed() &&
    !/[\u0000-\u001f\u007f-\u009f]/u.test(value.external_id)
  )
    return value;
}

/** The original term support, current fact and exact fence share the caller's snapshot. */
export async function readSubjectPageLabels(
  tx: CommandTransaction,
  subject: SubjectKey,
  routeKey: Uint8Array,
  languages: string[] = [],
) {
  if (languages.length > 512) throw new RangeError('Public label input exceeds descriptive cap');
  const found = await label.run(tx, { route: subject.route, subject_id: subject.id, languages });
  const rows = found === null ? [] : Array.isArray(found) ? found : [found];
  const labels: ActiveLabel[] = [];
  for (const row of rows) {
    if (!row.language || typeof row.body !== 'string') continue;
    const source = importedSource(row.source);
    if (source !== undefined) labels.push({ language: row.language, value: row.body, source });
  }
  const hidden = await fencedIds(
    tx,
    routeKey,
    labels.map(({ language, source }) => ({ id: language, source })),
    'in-fence-read',
  );
  return { labels, hidden };
}
