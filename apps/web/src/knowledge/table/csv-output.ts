import type { TableCopy } from './copy';
import type { Destination } from './csv';
import type { Property, Study } from './records';

// Use the importer's stable field codes across locales. Only these columns can reach a file.
export function exportColumns(copy: TableCopy, properties: Property[]) {
  const fixed = ['title', 'year', 'source', 'finding', 'status'] as const;
  return [
    ...fixed.map((key) => ({ key, header: key, label: copy[key], checked: key === 'title' || key === 'year' })),
    ...properties.map(({ key, name }) => ({
      key,
      header: name,
      label: `${copy.properties} · ${name}`,
      checked: false,
    })),
  ];
}

export function cell(row: Study, key: Destination) {
  switch (key) {
    case 'title':
    case 'source':
    case 'finding':
    case 'status':
    case 'year':
      return String(row[key] ?? '');
    default:
      return String(row.answers?.[key] ?? '');
  }
}

export function csvLine(cells: string[]) {
  return cells.map((value) => `"${value.replaceAll('"', '""')}"`).join(',') + '\r\n';
}

// Check the entire projection, including property names. Quoting preserves structure only.
export function project(rows: Study[], columns: ReturnType<typeof exportColumns>) {
  const header = columns.map((column) => column.header);
  const values = rows.map((row) => columns.map(({ key }) => cell(row, key)));
  let invalid: string | undefined;
  let flagged = 0;
  let example = '';
  for (const [index, record] of [header, ...values].entries()) {
    for (const [position, value] of record.entries()) {
      const location = `${index ? `#${rows[index - 1]!.id} · ` : ''}${columns[position]!.label}`;
      if (value.includes('\0') || !value.isWellFormed()) invalid ??= location;
      if (/^[\s\p{Cc}\p{Cf}]*[=+@＝＋＠－-]/u.test(value) || /^[\t\n]/.test(value)) {
        flagged++;
        if (!example) example = `${location} · ${JSON.stringify(value).slice(0, 96)}`;
      }
    }
  }
  return { header, values, invalid, flagged, example };
}
