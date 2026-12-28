import type { BenchmarkReport, BenchmarkReportComparison } from '@rezics/document/benchmark-reports';
import { useEffect, useState } from 'react';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';

export const capacity = 5;
export const sheetLimit = 4;
export const titleLimit = 60;
const id = v.pipe(v.string(), v.uuid());
const requirement = v.strictObject({
  id,
  against: v.exactOptional(id),
  stamp: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  target: v.nullable(v.pipe(v.number(), v.finite())),
});
const fields = {
  title: v.exactOptional(v.pipe(v.string(), v.maxLength(titleLimit), v.regex(/^[^\p{Cc}\p{Bidi_Control}]*$/u))),
  pair: v.strictTuple([id, id]),
  rows: v.pipe(v.array(requirement), v.minLength(1), v.maxLength(capacity)),
  note: v.pipe(v.string(), v.maxLength(1200)),
};
const snapshot = v.strictObject(fields);
const collection = v.strictObject({
  ...fields,
  others: v.exactOptional(v.pipe(v.array(snapshot), v.maxLength(sheetLimit - 1))),
});
export type Sheet = v.InferOutput<typeof snapshot>;
export type Requirement = v.InferOutput<typeof requirement>;

export function pairKey(pair: Sheet['pair']) {
  return pair.join('/').toLowerCase();
}

function checkIds(sheet: Sheet) {
  const ids = sheet.rows.flatMap((row) => (row.against ? [row.id, row.against] : [row.id]));
  if (
    sheet.pair[0].toLowerCase() === sheet.pair[1].toLowerCase() ||
    new Set(ids.map((id) => id.toLowerCase())).size !== ids.length
  )
    throw new Error();
}

// This format never serializes a browser record or the reports returned for review.
const format = 'rezics.benchmark-sheet.v1';
const fileSchema = v.strictObject({
  format: v.literal(format),
  pair: fields.pair,
  rows: fields.rows,
  note: v.exactOptional(fields.note),
});

export async function readSheetFile(file: File): Promise<Sheet> {
  if (file.size > 16 * 1024) throw new Error();
  const json = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const { pair, rows, note = '' } = v.parse(fileSchema, JSON.parse(json));
  const sheet = { pair, rows, note };
  checkIds(sheet);
  return sheet;
}

export function sheetFile({ pair, rows, note }: Sheet) {
  const data = { format, pair, rows, ...(note ? { note } : {}) };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

// One bounded write keeps the selected comparison and the other saved pairs together.
function decode(raw: string): Sheet[] {
  if (raw.length > 48000) throw new Error();
  const { others = [], ...active } = v.parse(collection, JSON.parse(raw));
  const sheets = [active, ...others];
  if (new Set(sheets.map((s) => pairKey(s.pair))).size !== sheets.length) throw new Error();
  sheets.forEach(checkIds);
  return sheets;
}

// Only fingerprint the requested observations and their basis. Never persist the public response.
export async function evidenceStamp(
  reports: BenchmarkReport[],
  comparison: BenchmarkReportComparison | undefined,
  pair: Sheet['pair'],
) {
  const facts = reports.map((r) => [
    r.id,
    r.subjectId,
    r.method,
    r.metric,
    r.unit,
    r.lowerIsBetter,
    r.conditions,
    r.publisher,
    r.origin,
    r.createdAt,
    r.source,
    r.citation,
    ...pair.map((id) => {
      const result = r.results.find((item) => item.releaseId === id);
      return [id, result?.score, result?.samples];
    }),
  ]);
  const basis = [
    facts,
    comparison?.sameSource,
    comparison?.mismatches,
    ...pair.map((id) => comparison?.rows.find((row) => row.releaseId === id)?.repeated),
  ];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(basis)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function useDecisionStore(accountId: string | null) {
  const key = 'rezics.benchmarks.sheet.v1:' + (accountId ?? 'guest');
  const [state, setState] = useState<{ raw: string | null; sheets: Sheet[]; invalid?: boolean }>();
  const [error, setError] = useState('');
  function load() {
    setError('');
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) setState({ raw, sheets: [] });
      else {
        try {
          setState({ raw, sheets: decode(raw) });
        } catch {
          setState({ raw, sheets: [], invalid: true });
        }
      }
    } catch {
      setError(m.benchmark_sheet_storage());
    }
  }
  // The workspace is keyed by the session and address.
  useEffect(load, [key]);
  const sheets = state?.sheets ?? [];
  const sheet = sheets[0];
  function write(next: Sheet[]) {
    if (!state) return false;
    try {
      if (localStorage.getItem(key) !== state.raw) {
        setError(m.benchmark_sheet_stale());
        return false;
      }
      const [active, ...others] = next;
      if (active) {
        const raw = JSON.stringify({ ...active, others });
        const checked = decode(raw);
        localStorage.setItem(key, raw);
        setState({ raw, sheets: checked });
      } else {
        localStorage.removeItem(key);
        setState({ raw: null, sheets: [] });
      }
      setError('');
      return true;
    } catch {
      setError(m.benchmark_sheet_storage());
      return false;
    }
  }
  function current() {
    try {
      return !!state && localStorage.getItem(key) === state.raw;
    } catch {
      return false;
    }
  }
  function save(active: Sheet) {
    return write([active, ...sheets.filter((s) => pairKey(s.pair) !== pairKey(active.pair))]);
  }
  function remove() {
    return write(sheets.slice(1));
  }
  return { state, sheets, sheet, error, save, remove, load, current };
}

export type DecisionStore = ReturnType<typeof useDecisionStore>;
