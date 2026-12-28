import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { knowledgeIdPattern, sha256Pattern } from '../public-address';
import * as v from 'valibot';

export const stages = ['queue', 'reading', 'cited'] as const;
export type Stage = (typeof stages)[number];
export const capacity = 200;
export const fileLimit = 3 * 1024 * 1024;
export const lengths = { title: 160, source: 320, finding: 1800, name: 48, answer: 48, option: 32 };
const serial = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const singleLine = (size: number) =>
  v.pipe(
    v.string(),
    v.maxLength(size),
    v.check((text) => !/[\r\n]/.test(text)),
  );
export const keys = ['p1', 'p2', 'p3', 'p4'] as const;
export type PropertyKey = (typeof keys)[number];
export const maxViews = 8;
export const maxOptions = 6;
const key = v.picklist(keys);
const label = (size: number) =>
  v.pipe(
    singleLine(size),
    v.nonEmpty(),
    v.check((text) => text === text.trim()),
  );
const name = label(lengths.name);
const property = v.variant('type', [
  v.strictObject({ key, name, type: v.literal('text') }),
  v.strictObject({ key, name, type: v.literal('count') }),
  v.strictObject({
    key,
    name,
    type: v.literal('choice'),
    options: v.pipe(v.array(label(lengths.option)), v.minLength(2), v.maxLength(maxOptions)),
  }),
]);
const answer = v.optional(
  v.union([
    v.pipe(
      singleLine(lengths.answer),
      v.check((text) => !!text.trim()),
    ),
    v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(999999999)),
  ]),
);
// A strict object with only optional fields would also accept an empty JSON array.
const answers = v.pipe(
  v.unknown(),
  v.check((value) => !Array.isArray(value)),
  v.strictObject({ p1: answer, p2: answer, p3: answer, p4: answer }),
);
const presenceRule = v.exactOptional(v.picklist(['missing', 'answered']));
const presence = v.pipe(
  v.unknown(),
  v.check((value) => !Array.isArray(value)),
  v.strictObject({
    source: presenceRule,
    year: presenceRule,
    finding: presenceRule,
    p1: presenceRule,
    p2: presenceRule,
    p3: presenceRule,
    p4: presenceRule,
  }),
  v.check((rules) => Object.keys(rules).length > 0),
);
export type Presence = v.InferOutput<typeof presence>;
export type PresenceField = keyof Presence;
const view = v.strictObject({
  text: singleLine(lengths.title),
  status: v.picklist(['', ...stages]),
  year: v.pipe(v.string(), v.regex(/^(?:[1-9][0-9]{0,3})?$/)),
  where: answers,
  presence: v.exactOptional(presence),
  anyMissing: v.exactOptional(v.literal(true)),
  sort: v.picklist(['', 'title', 'year', 'status', ...keys]),
  descending: v.boolean(),
  board: v.boolean(),
  group: v.picklist(['status', ...keys]),
});
const saved = v.strictObject({ name, view });
export type Property = v.InferOutput<typeof property>;
export type Answers = v.InferOutput<typeof answers>;
export type View = v.InferOutput<typeof view>;
export const defaultView: View = {
  text: '',
  status: '',
  year: '',
  where: {},
  sort: '',
  descending: false,
  board: false,
  group: 'status',
};

const uuid = v.pipe(v.string(), v.regex(knowledgeIdPattern));
// Reserve space even when every row holds an exact reference and every text field needs escaping.
export function portableBlock(id: string) {
  return !!id && new TextEncoder().encode(JSON.stringify(id)).length <= 258;
}
const reference = v.strictObject({
  notebookId: uuid,
  target: v.variant('kind', [
    v.strictObject({ kind: v.literal('document'), documentId: uuid }),
    v.strictObject({
      kind: v.literal('revision'),
      documentId: uuid,
      revisionId: uuid,
      sha256: v.pipe(v.string(), v.regex(sha256Pattern)),
      blockId: v.exactOptional(v.pipe(v.string(), v.maxLength(256), v.check(portableBlock))),
    }),
  ]),
});
export type RowReference = v.InferOutput<typeof reference>;

const record = v.strictObject({
  id: serial,
  title: v.pipe(
    singleLine(lengths.title),
    v.nonEmpty(),
    v.check((text) => !!text.trim()),
  ),
  source: singleLine(lengths.source),
  finding: v.pipe(
    v.string(),
    v.maxLength(lengths.finding),
    v.check((text) => !text.includes('\r')),
  ),
  year: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(9999))),
  status: v.picklist(stages),
  answers: v.optional(answers),
  reference: v.optional(reference),
});
const format = 'rezics.research-table.v1';
const file = v.strictObject({
  format: v.literal(format),
  nextId: serial,
  properties: v.optional(v.pipe(v.array(property), v.maxLength(keys.length))),
  views: v.optional(v.pipe(v.array(saved), v.maxLength(maxViews))),
  rows: v.pipe(v.array(record), v.maxLength(capacity)),
});
export type Study = v.InferOutput<typeof record>;
export type ResearchTable = v.InferOutput<typeof file>;
export const emptyTable: ResearchTable = { format, nextId: 1, rows: [] };

export function distinct(names: string[]) {
  return new Set(names.map((name) => name.normalize().toLowerCase())).size === names.length;
}

function checkAnswers(values: Answers, properties: Property[]) {
  for (const key of keys) {
    const value = values[key];
    if (value === undefined) continue;
    const field = properties.find((p) => p.key === key);
    if (
      !field ||
      (field.type === 'count'
        ? typeof value !== 'number'
        : typeof value !== 'string' || (field.type === 'choice' && !field.options.includes(value)))
    )
      throw new Error('Invalid property value');
  }
}

function checkView(view: View, properties: Property[]) {
  checkAnswers(view.where, properties);
  if (
    (view.presence?.year && view.year) ||
    (view.anyMissing && missingFields(view).length < 2) ||
    keys.some(
      (key) => view.presence?.[key] && (view.where[key] !== undefined || !properties.some((p) => p.key === key)),
    )
  )
    throw new Error('Invalid presence condition');
  if (view.group !== 'status' && !properties.some((p) => p.key === view.group && p.type === 'choice'))
    throw new Error('Invalid group');
  if (
    view.sort &&
    view.sort !== 'title' &&
    view.sort !== 'year' &&
    view.sort !== 'status' &&
    !properties.some((p) => p.key === view.sort)
  )
    throw new Error('Invalid sort');
}

export function readDeviceView(input: unknown, table: ResearchTable): View {
  if (typeof input === 'string') {
    const saved = table.views?.find((item) => item.name === input);
    if (!saved) throw new Error('Unknown saved view');
    return saved.view;
  }
  const active = v.parse(view, input, { abortEarly: true });
  checkView(active, table.properties ?? []);
  return active;
}

// IDs are local to one file. A replacement never reconciles records by title or ordinal.
export function readTable(bytes: Uint8Array): ResearchTable {
  const input = parseCatalogueJson(bytes, fileLimit);
  const table = v.parse(file, input, { abortEarly: true });
  const { properties = [], views = [] } = table;
  if (
    !distinct(properties.map((p) => p.key)) ||
    !distinct(properties.map((p) => p.name)) ||
    !distinct(views.map((v) => v.name)) ||
    properties.some((p) => p.type === 'choice' && !distinct(p.options))
  )
    throw new Error('Duplicate property, choice or view');
  for (const { view } of views) checkView(view, properties);
  const ids = new Set<number>();
  for (const { id, answers } of table.rows) {
    if (answers) checkAnswers(answers, properties);
    if (ids.has(id) || id >= table.nextId) throw new Error('Invalid record ID');
    ids.add(id);
  }
  return table;
}

export function writeTable(table: ResearchTable, includeReferences: boolean) {
  const rows = includeReferences ? table.rows : table.rows.map(({ reference: _, ...row }) => row);
  const json = JSON.stringify({ ...table, rows });
  readTable(new TextEncoder().encode(json));
  return json;
}

export function updateStudy(table: ResearchTable, study: Study): ResearchTable {
  if (study.id === table.nextId) return { ...table, nextId: table.nextId + 1, rows: [study, ...table.rows] };
  return { ...table, rows: table.rows.map((row) => (row.id === study.id ? study : row)) };
}

export function withAnswer(values: Answers | undefined, key: PropertyKey, value: string | number | undefined): Answers {
  const next = { ...values };
  if (value === undefined || value === '') delete next[key];
  else next[key] = value;
  return next;
}

export function removeProperty(table: ResearchTable, key: PropertyKey) {
  return {
    ...table,
    properties: table.properties?.filter((p) => p.key !== key),
    rows: table.rows.map((row) =>
      row.answers?.[key] === undefined ? row : { ...row, answers: withAnswer(row.answers, key, undefined) },
    ),
  };
}

function presenceFields(view: View) {
  return Object.keys(view.presence ?? {}) as PresenceField[];
}

export function missingFields(view: View) {
  return presenceFields(view).filter((key) => view.presence?.[key] === 'missing');
}

// Replacing a condition must also clear its old operand, even when it was zero.
export function withPresence(view: View, field: PresenceField, rule: 'missing' | 'answered' | ''): View {
  const next = { ...view };
  const rules = { ...view.presence };
  if (rule) rules[field] = rule;
  else delete rules[field];
  if (Object.keys(rules).length) next.presence = rules;
  else delete next.presence;
  if (missingFields(next).length < 2) delete next.anyMissing;
  if (field === 'year') next.year = '';
  else if (field !== 'source' && field !== 'finding') next.where = withAnswer(view.where, field, undefined);
  return next;
}

function answered(row: Study, field: PresenceField) {
  if (field === 'year') return row.year !== null;
  if (field === 'source' || field === 'finding') return !!row[field].trim();
  return row.answers?.[field] !== undefined;
}

function sortValue(row: Study, sort: View['sort'], property: Property | undefined) {
  if (!sort) return null;
  if (sort === 'year') return row.year;
  if (sort === 'title') return row.title.toLowerCase();
  if (sort === 'status') return stages.indexOf(row.status);
  const value = row.answers?.[sort];
  if (typeof value !== 'string') return value ?? null;
  return property?.type === 'choice' ? property.options.indexOf(value) : value.toLowerCase();
}

// Compare the entire file before taking a page. Stable ties keep file order in both directions.
export function matchingRows(table: ResearchTable, view: View) {
  const text = view.text.trim().toLowerCase();
  const properties = table.properties ?? [];
  const missing = missingFields(view);
  const required = presenceFields(view).filter((key) => view.presence?.[key] === 'answered');
  const matches = table.rows.filter((row) => {
    if ((view.status && view.status !== row.status) || (view.year && row.year !== Number(view.year))) return false;
    if (required.some((field) => !answered(row, field))) return false;
    if (
      view.anyMissing ? missing.every((field) => answered(row, field)) : missing.some((field) => answered(row, field))
    )
      return false;
    for (const { key, type } of properties) {
      const condition = view.where[key];
      if (condition === undefined) continue;
      const value = row.answers?.[key];
      if (typeof condition === 'number') {
        if (typeof value !== 'number' || value < condition) return false;
      } else if (
        typeof value !== 'string' ||
        (type === 'choice' ? value !== condition : !value.toLowerCase().includes(condition.toLowerCase()))
      )
        return false;
    }
    return (
      !text ||
      [row.title, row.source, row.finding, ...Object.values(row.answers ?? {})].some((field) =>
        String(field).toLowerCase().includes(text),
      )
    );
  });
  if (!view.sort) return matches;
  const property = properties.find((p) => p.key === view.sort);
  return matches
    .map((row) => ({ row, value: sortValue(row, view.sort, property) }))
    .sort(({ value: a }, { value: b }) => {
      if (a === b) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return (a < b ? -1 : 1) * (view.descending ? -1 : 1);
    })
    .map(({ row }) => row);
}
