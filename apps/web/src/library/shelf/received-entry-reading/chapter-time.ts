// Canonical UTC with the six fractional digits supplied by the native shelf and release reads.
export function chapterInstant(value: string) {
  const parts = /^(\d{4}-\d\d-\d\d)[T ]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d(?::\d\d)?)$/.exec(
    value,
  );
  if (!parts) return;
  const [, date, hour, minute, second, fraction = '', zone] = parts;
  const local = date + 'T' + hour + ':' + minute + ':' + second;
  const at = Date.parse(local + (zone!.length === 3 ? zone + ':00' : zone));
  if (!Number.isFinite(at) || new Date(local + 'Z').toISOString().slice(0, 10) !== date) return;
  return new Date(at).toISOString().slice(0, 20) + fraction.padEnd(6, '0') + 'Z';
}

// A point read can truncate the entry to ISO milliseconds. Never call a release
// in that same millisecond later. PostgreSQL text only trims trailing zeroes.
export function entryChapterTime(createdAt: string) {
  const instant = chapterInstant(createdAt);
  if (!instant) return;
  const through = /T.*\.\d{3}Z$/.test(createdAt) ? instant.slice(0, -4) + '999Z' : instant;
  return { instant, through };
}
