import type { BenchmarkReport, BenchmarkReportComparison } from '@rezics/document/benchmark-reports';
import { useEffect, useState } from 'react';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';

export const capacity = 5;
const id = v.pipe(v.string(), v.uuid());
const requirement = v.strictObject({
  id,
  against: v.exactOptional(id),
  stamp: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  target: v.nullable(v.pipe(v.number(), v.finite())),
});
const snapshot = v.strictObject({
  pair: v.tuple([id, id]),
  rows: v.pipe(v.array(requirement), v.minLength(1), v.maxLength(capacity)),
  note: v.pipe(v.string(), v.maxLength(1200)),
});
export type Sheet = v.InferOutput<typeof snapshot>;
export type Requirement = v.InferOutput<typeof requirement>;

function decode(raw: string): Sheet {
  if (raw.length > 16000) throw new Error();
  const sheet = v.parse(snapshot, JSON.parse(raw));
  const ids = sheet.rows.flatMap((row) => (row.against ? [row.id, row.against] : [row.id]));
  if (sheet.pair[0] === sheet.pair[1] || new Set(ids).size !== ids.length) throw new Error();
  return sheet;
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
  const [state, setState] = useState<{ raw: string | null; sheet?: Sheet; invalid?: boolean }>();
  const [error, setError] = useState('');
  function load() {
    setError('');
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) setState({ raw });
      else {
        try {
          setState({ raw, sheet: decode(raw) });
        } catch {
          setState({ raw, invalid: true });
        }
      }
    } catch {
      setError(m.benchmark_sheet_storage());
    }
  }
  // The workspace is keyed by the session and address.
  useEffect(load, [key]);
  function save(sheet: Sheet | null) {
    if (!state) return false;
    try {
      if (localStorage.getItem(key) !== state.raw) {
        setError(m.benchmark_sheet_stale());
        return false;
      }
      if (sheet) {
        const raw = JSON.stringify(sheet);
        decode(raw);
        localStorage.setItem(key, raw);
        setState({ raw, sheet });
      } else {
        localStorage.removeItem(key);
        setState({ raw: null });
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
  return { state, error, save, load, current };
}
