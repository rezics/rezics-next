const header = '{"format":"rezics-launcher-footprints","version":1}';
export const targetPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const origin = /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d\d\dZ$/;
export type Run = { originId: string; targetId: string; startedAt: string; endedAt: string; durationSeconds: number };
export type Omission = 'invalid' | 'identity' | 'time' | 'duplicate' | 'conflict';
export type Row = { line: number; run: Run };
export type Review = { groups: Map<string, Row[]>; skipped: { line: number; reason: Omission }[] };

export function runCount(review: Review) {
  let count = 0;
  for (const group of review.groups.values()) count += group.length;
  return count;
}

function validTime(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    instant.test(value) &&
    !value.startsWith('0000') &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

export function parseRun(item: unknown): Run | Omission {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return 'invalid';
  const { originId, targetId, startedAt, endedAt, durationSeconds } = item as Record<string, unknown>;
  if (
    typeof originId !== 'string' ||
    !origin.test(originId) ||
    typeof targetId !== 'string' ||
    !targetPattern.test(targetId)
  )
    return 'identity';
  if (Object.keys(item).length !== 5) return 'invalid';
  if (!validTime(startedAt) || !validTime(endedAt)) return 'time';
  const elapsed = Date.parse(endedAt) - Date.parse(startedAt);
  if (
    elapsed <= 0 ||
    elapsed > 31 * 86400000 ||
    typeof durationSeconds !== 'number' ||
    durationSeconds !== Math.floor(elapsed / 1000)
  )
    return 'time';
  return { originId, targetId, startedAt, endedAt, durationSeconds };
}

// Split bytes before decoding. A broken UTF-8 sequence cannot consume a later physical line.
export async function readLauncherFile(file: File, signal: AbortSignal): Promise<Review | 'header' | 'limit'> {
  if (file.size > 16 * 1024 * 1024) return 'limit';
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const buffer = new Uint8Array(4096);
  const runs = new Map<string, Row | null>();
  const skipped: Review['skipped'] = [];
  let size = 0,
    line = 0;
  function consume() {
    if (++line > 50001) return 'limit';
    let text: string;
    try {
      text = size > buffer.length ? ' ' : decoder.decode(buffer.subarray(0, size)).replace(/\r$/, '');
    } catch {
      text = ' ';
    }
    size = 0;
    if (line === 1) return text.replace(/^\uFEFF/, '') === header ? undefined : 'header';
    if (!text) return;
    let value: Run | Omission = 'invalid';
    try {
      if (text.length <= 1024) {
        value = parseRun(JSON.parse(text));
        // JSON.parse alone would silently accept a repeated property.
        if (typeof value !== 'string' && text.match(/"(?:[^"\\]|\\.)*"\s*:/g)?.length !== 5) value = 'invalid';
      }
    } catch {
      /* This line alone is damaged. */
    }
    if (typeof value === 'string') {
      skipped.push({ line, reason: value });
      return;
    }
    const old = runs.get(value.originId);
    if (old === undefined) runs.set(value.originId, { line, run: value });
    else if (old && JSON.stringify(old.run) === JSON.stringify(value)) skipped.push({ line, reason: 'duplicate' });
    else {
      if (old) skipped.push({ line: old.line, reason: 'conflict' });
      runs.set(value.originId, null);
      skipped.push({ line, reason: 'conflict' });
    }
  }
  for (let offset = 0; offset < file.size; offset += 65536) {
    const bytes = new Uint8Array(await file.slice(offset, offset + 65536).arrayBuffer());
    signal.throwIfAborted();
    for (const byte of bytes) {
      if (byte === 10) {
        const problem = consume();
        if (problem) return problem;
      } else if (size <= buffer.length) buffer[size++] = byte;
    }
  }
  if (size) {
    const problem = consume();
    if (problem) return problem;
  }
  if (!line) return 'header';
  const groups: Review['groups'] = new Map();
  for (const row of runs.values())
    if (row) {
      const group = groups.get(row.run.targetId);
      if (group) group.push(row);
      else groups.set(row.run.targetId, [row]);
    }
  return { groups, skipped: skipped.sort((a, b) => a.line - b.line) };
}
