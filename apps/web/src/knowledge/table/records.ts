import {
  missingFields,
  presenceFields,
  stages,
  type Answers,
  type PresenceField,
  type Property,
  type PropertyKey,
  type ResearchTable,
  type Study,
  type View,
} from '@rezics/definitions/research-table';

export {
  capacity,
  defaultView,
  distinct,
  emptyTable,
  fileLimit,
  keys,
  lengths,
  maxOptions,
  maxViews,
  missingFields,
  portableBlock,
  readDeviceView,
  readTable,
  stages,
  writeTable,
  type Answers,
  type Presence,
  type PresenceField,
  type Property,
  type PropertyKey,
  type ResearchTable,
  type RowReference,
  type Stage,
  type Study,
  type View,
} from '@rezics/definitions/research-table';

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
