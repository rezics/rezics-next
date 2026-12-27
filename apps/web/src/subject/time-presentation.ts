import { m } from '../paraglide/messages.js';
import { describeTime, nativeTime, type TimePresentation, type UnsupportedReason } from './native-time';
export { GREGORIAN_CALENDAR, JULIAN_CALENDAR, readingDateText, type TimePresentation } from './native-time';

function unsupported(reason: UnsupportedReason, locale: string, value?: unknown): TimePresentation {
  const options = { locale: locale as never };
  if (reason === 'calendar')
    return {
      state: 'unsupported',
      reason,
      text: m.time_unsupported_calendar({ calendar: typeof value === 'string' ? value : '' }, options),
    };
  if (reason === 'precision')
    return {
      state: 'unsupported',
      reason,
      text: m.time_unsupported_precision({ precision: value === undefined ? '' : String(value) }, options),
    };
  if (reason === 'timezone') return { state: 'unsupported', reason, text: m.time_unsupported_timezone({}, options) };
  if (reason === 'uncertainty')
    return { state: 'unsupported', reason, text: m.time_unsupported_uncertainty({}, options) };
  return { state: 'unsupported', reason, text: m.time_unsupported_value({}, options) };
}

export function timePresentation(input: unknown, locale: string): TimePresentation {
  const time = nativeTime(input);
  const options = { locale: locale as never };
  if (time.state === 'unsupported') return unsupported(time.reason, locale, time.value);
  if (time.state !== 'supported')
    return {
      state: time.state,
      text: time.state === 'somevalue' ? m.time_value_unknown({}, options) : m.time_value_none({}, options),
    };
  return describeTime(time, {
    year: m.time_precision_year({}, options),
    month: m.time_precision_month({}, options),
    day: m.time_precision_day({}, options),
    gregorian: m.time_calendar_gregorian({}, options),
    julian: m.time_calendar_julian({}, options),
    missing: m.time_not_set({}, options),
    timezone: (minutes) => m.time_timezone({ minutes }, options),
    uncertainty: (before, after) => m.time_uncertainty({ before, after }, options),
    time: (parts) => m.time_value(parts, options),
  });
}
