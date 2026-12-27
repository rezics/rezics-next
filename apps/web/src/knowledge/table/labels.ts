import { m } from '../../paraglide/messages.js';
import type { TableCopy } from './copy';
import type { Property } from './records';
import type { Choice } from './totals';

export function propertyLabel(name: string, copy: TableCopy) {
  return name.startsWith(`${copy.properties} · `) ||
    [copy.status, copy.title, copy.source, copy.year, copy.finding, copy.records, copy.order].includes(name)
    ? `${copy.properties} · ${name}`
    : name;
}

// Generated empty/all labels never stand in for a literal option with the same name.
export function optionLabel(field: Choice, value: string, reserved: string[] = []) {
  const labels = [m.subject_value_none(), m.library_copy_filter_any(), m.library_publication_current(), ...reserved];
  return field.options.some((option) => labels.includes(option))
    ? `#${field.options.indexOf(value) + 1} · ${value}`
    : value;
}

export function answerLabel(field: Property, answer: string | number | undefined) {
  if (answer === undefined) return m.subject_value_none();
  return field.type === 'choice' ? optionLabel(field, String(answer)) : answer;
}
