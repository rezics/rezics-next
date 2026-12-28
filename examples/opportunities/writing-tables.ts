import {
  capacity,
  lengths,
  writeTable,
  type ResearchTable,
  type Study,
} from '../../packages/definitions/src/research-table.ts';
import { compareRetainedCopies, type retainedCopy } from '../../apps/web/src/studio/manuscript-review-text.ts';

function checkColumns(table: ResearchTable, names: string[]) {
  if (
    names.some(
      (name, i) =>
        !table.properties?.some(
          (p) =>
            p.key === 'p' + (i + 1) &&
            p.name === name &&
            p.type === (['Kind', 'Decision', 'Concern'].includes(name) ? 'choice' : 'text'),
        ),
    )
  )
    throw new Error('Expected columns in order: ' + names.join(', '));
}

export function terminology(table: ResearchTable, language: string) {
  checkColumns(table, ['Language', 'Preferred wording', 'Kind', 'Decision']);
  const records = table.rows
    .filter((row) => row.answers?.p1 === language)
    .map(({ id, title, source, answers }) => ({
      id,
      original: title,
      source,
      preferred: answers?.p2,
      decision: answers?.p4,
    }));
  if (!records.length) throw new Error('No terms for that language');
  const queries = [
    ...new Set(
      records.flatMap(({ original, preferred }) =>
        typeof preferred === 'string' ? [original, preferred] : [original],
      ),
    ),
  ];
  const rows = new Map(
    queries.map((term) => [
      term,
      records.filter((row) => term === row.original || term === row.preferred).map((row) => row.id),
    ]),
  );
  return { records, queries, rows };
}

function label(value: string) {
  if (!value.trim() || value.length > lengths.answer || /[\r\n]/.test(value))
    throw new Error('Use a single-line label up to 48 characters');
  return value;
}

function excerpt(text: string) {
  return text.length > 420 ? text.slice(0, 419).replace(/[\uD800-\uDBFF]$/, '') + '…' : text;
}

type Copy = ReturnType<typeof retainedCopy>;

export async function betaNotes(
  template: ResearchTable,
  current: Copy,
  args: string[],
  page: number,
  read: (name: string) => Promise<Copy>,
) {
  if (!Number.isSafeInteger(page) || page < 1 || !args.length || args.length % 4 || args.length > 64)
    throw new Error('Choose a positive page and 1–16 reader, version, handout and return groups');
  const rows: Study[] = [];
  const seen = new Set<string>();
  let count = 0;
  const start = (page - 1) * capacity;
  for (let i = 0; i < args.length; i += 4) {
    const reader = label(args[i]!);
    const version = label(args[i + 1]!);
    const sent = await read(args[i + 2]!);
    const returned = await read(args[i + 3]!);
    const key = JSON.stringify([reader, sent.header]);
    if (seen.has(key)) throw new Error('Duplicate reader and handout');
    seen.add(key);
    const { same, changes } = compareRetainedCopies(sent, returned, current);
    for (const { original, before, after, match, line, previous } of changes) {
      if (count++ < start || rows.length === capacity) continue;
      const title = line ? 'Current [' + line + ']' : 'Unplaced · ' + version + ' [' + original + ']';
      const finding = [
        (same ? 'Same handout' : 'Different handout') + ' · ' + match,
        'Check against ' + current.header,
        ...(previous ? ['After: ' + excerpt(previous)] : []),
        'Original: ' + excerpt(before),
        'Suggestion: ' + excerpt(after),
      ].join('\n');
      rows.push({
        id: rows.length + 1,
        title,
        source: sent.header + ' [' + original + ']',
        finding,
        answers: { p1: version, p2: reader, p4: same && line ? 'Review' : 'Recheck' },
        status: 'queue',
        year: null,
      });
    }
  }
  if (page > 1 && !rows.length) throw new Error('No such page');
  const text = writeTable({ ...template, rows, nextId: rows.length + 1 }, false);
  return { text, count, page, nextPage: count > start + rows.length ? page + 1 : null };
}

export function freshRound(template: ResearchTable, previous: ResearchTable, from: string, to: string) {
  checkColumns(previous, ['Manuscript version', 'Reader code', 'Concern', 'Decision']);
  if (label(from) === label(to) || previous.rows.some((row) => row.answers?.p1 === to))
    throw new Error('Choose a new version');
  const rows = previous.rows
    .filter((row) => row.answers?.p1 === from)
    .map(({ title, answers }, i): Study => ({
      id: i + 1,
      title,
      source: '',
      finding: '',
      year: null,
      status: 'queue',
      answers: { p1: to, p3: answers?.p3 },
    }));
  if (!rows.length || new Set(rows.map((row) => row.title)).size !== rows.length)
    throw new Error('Use one distinct question code per Title in the selected round');
  return writeTable({ ...template, rows, nextId: rows.length + 1 }, false);
}

function byTitle(table: ResearchTable) {
  const rows = new Map(table.rows.map((row) => [row.title, row]));
  if (!rows.size || rows.size !== table.rows.length) throw new Error('Expected distinct titles');
  return rows;
}

// A destination can depend on a copy whose immediate version still matches.
export function copyRoutes(table: ResearchTable, versions = new Map<string, string>()) {
  checkColumns(table, ['Current version', 'Copied version']);
  const rows = byTitle(table);
  for (const title of versions.keys()) if (!rows.has(title)) throw new Error('Unknown copy title');
  type Report = {
    id: number;
    title: string;
    from: string;
    current?: string | number;
    sourceVersion?: string | number;
    state: string;
    blockedBy?: string;
  };
  const reports = new Map<string, Report>();
  function check(row: Study, path: Set<string>): Report {
    const { id, title, source: from, answers } = row;
    if (path.has(title)) throw new Error('Circular copy route');
    const saved = reports.get(title);
    if (saved) return saved;
    path.add(title);
    const parent = rows.get(from);
    const upstream = parent && check(parent, path);
    const blockedBy = upstream?.blockedBy ?? (upstream && upstream.state !== 'matches' ? upstream.title : undefined);
    const current = versions.get(title) ?? answers?.p1;
    const state =
      !current || (!from && answers?.p2) || (from && (!parent || !answers?.p2))
        ? 'incomplete'
        : blockedBy
          ? 'wait'
          : parent && upstream?.current !== answers?.p2
            ? 'recopy'
            : 'matches';
    const report = { id, title, from, current, sourceVersion: upstream?.current, state, blockedBy };
    reports.set(title, report);
    return report;
  }
  for (const row of rows.values()) check(row, new Set());
  return [...reports.values()];
}

export function changedClaims(
  before: ResearchTable,
  after: ResearchTable,
  translations: ResearchTable,
  locales: string[],
) {
  checkColumns(translations, ['Locale']);
  const previous = byTitle(before);
  const current = byTitle(after);
  const returned = new Map<string, Study>();
  const requested = new Set(locales.map(label));
  if (requested.size !== locales.length) throw new Error('Repeated locale');
  for (const row of translations.rows) {
    const locale = row.answers?.p1;
    const key = JSON.stringify([row.title, locale]);
    if (typeof locale !== 'string' || !requested.has(locale) || returned.has(key))
      throw new Error('Check every phrase ID and locale pair');
    returned.set(key, row);
  }
  const review = [];
  const ids = new Set([...previous.keys(), ...current.keys(), ...translations.rows.map((row) => row.title)]);
  for (const title of ids) {
    const old = previous.get(title);
    const next = current.get(title);
    for (const locale of requested) {
      const row = returned.get(JSON.stringify([title, locale]));
      const change = !next
        ? old
          ? 'removed'
          : 'unknown'
        : !old
          ? 'added'
          : !old.finding.trim() || !next.finding.trim()
            ? 'incomplete'
            : old.finding !== next.finding
              ? 'changed'
              : 'same';
      const missing = !row?.finding.trim();
      if (change !== 'same' || missing) review.push({ title, locale, change, missing, returnId: row?.id });
    }
  }
  return { review };
}
