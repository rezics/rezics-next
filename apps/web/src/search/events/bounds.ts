import { calendarRangeBounds, readCalendarDate, type CalendarRange } from '@rezics/filter';

export type PeriodDraft = { mode: 'all' | 'year' | 'century' | 'range'; from: string; to: string };
export type PeriodInput = { range?: CalendarRange; error?: never } | { error: 'invalid' | 'reversed'; range?: never };

function historical(astronomical: number) {
  return astronomical < 1 ? astronomical - 1 : astronomical;
}

function endpoint(year: number) {
  const value = year < 0 ? year + 1 : year;
  return (value < 0 ? '-' : '') + String(Math.abs(value)).padStart(4, '0');
}

function display(value: string | undefined) {
  if (!value) return '';
  const date = readCalendarDate(value);
  if (!date) return value;
  return String(historical(date.year)) + value.replace(/^[+-]?[0-9]+/, '');
}

export function periodDraft(range?: CalendarRange): PeriodDraft {
  const from = display(range?.gte);
  const to = display(range?.lte);
  if (!range) return { mode: 'all', from: '', to: '' };
  if (/^-?[0-9]+$/.test(from) && /^-?[0-9]+$/.test(to)) {
    if (from === to) return { mode: 'year', from, to: '' };
    const first = Number(from);
    const last = Number(to);
    if (last - first === 99 && (first < 0 ? first : last) % 100 === 0)
      return { mode: 'century', from: String((first < 0 ? first : last) / 100), to: '' };
  }
  return { mode: 'range', from, to };
}

function fromHistorical(value: string, yearOnly: boolean) {
  const parts = /^([+-]?[0-9]{1,16})((?:-[0-9]{2}){0,2})$/.exec(value);
  const year = Number(parts?.[1]);
  if (!parts || !year || !Number.isSafeInteger(year) || (yearOnly && parts[2])) return;
  const raw = endpoint(year) + parts[2]!;
  return readCalendarDate(raw) && raw;
}

/** Convert human BCE labels exactly once. No calendar endpoint goes through browser-local time. */
export function readPeriod(draft: PeriodDraft): PeriodInput {
  if (draft.mode === 'all') return {};
  const a = draft.from.trim().replace(/^−/, '-');
  const b = draft.mode === 'range' ? draft.to.trim().replace(/^−/, '-') : '';
  const gte = fromHistorical(a, draft.mode !== 'range');
  const lte = fromHistorical(b, false);
  if ((!a && !b) || (a && !gte) || (b && !lte)) return { error: 'invalid' };
  if (draft.mode === 'century') {
    const century = Number(a);
    const edge = century * 100;
    if (!Number.isSafeInteger(edge)) return { error: 'invalid' };
    return { range: { gte: endpoint(edge < 0 ? edge : edge - 99), lte: endpoint(edge < 0 ? edge + 99 : edge) } };
  }
  if (draft.mode === 'year' && gte) return { range: { gte, lte: gte } };
  const range = { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
  return calendarRangeBounds(range) ? { range } : { error: 'reversed' };
}
