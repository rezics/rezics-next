import type { BenchmarkReport, BenchmarkReportComparison } from '@rezics/document/benchmark-reports';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { capacity, evidenceStamp, useDecisionStore, type Sheet } from './decision-store';
import { help, href, link, row } from './shared';

export const sheetAddress = () => href({ view: 'reports', sheet: '1' });

export function DecisionEntry({
  accountId,
  reports,
  comparison,
  pair,
}: {
  accountId: string | null;
  reports: BenchmarkReport[];
  comparison: BenchmarkReportComparison | undefined;
  pair?: Sheet['pair'];
}) {
  const router = useRouter();
  const { state, error, save } = useDecisionStore(accountId);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sheet = state?.sheet;
  const candidates = sheet?.pair ?? pair;
  if (!reports.every((r) => r.visibility === 'public') || (!sheet && !pair)) return null;
  const overlap = sheet?.rows.some((row) => reports.some((r) => row.id === r.id || row.against === r.id));
  const same = sheet?.rows.some((row) => row.id === reports[0]!.id && row.against === reports[1]?.id);
  const wrong =
    candidates &&
    (pair
      ? pair.some((id, i) => id !== candidates[i])
      : !reports.some((r) => r.results.some((item) => candidates.includes(item.releaseId))));
  async function add() {
    if (!candidates || pending) return;
    setPending(true);
    setFailed(false);
    try {
      const stamp = await evidenceStamp(reports, comparison, candidates);
      if (!mounted.current) return;
      const item = { id: reports[0]!.id, ...(reports[1] ? { against: reports[1].id } : {}), stamp, target: null };
      if (save({ pair: candidates, rows: [...(sheet?.rows ?? []), item], note: sheet?.note ?? '' }))
        await router.navigate({ href: sheetAddress() });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className={row}>
      {sheet && (
        <a className={link + ' underline'} href={sheetAddress()}>
          {m.benchmark_sheet()} · {sheet.rows.length}/{capacity}
        </a>
      )}
      {wrong ? (
        <span className={help}>{m.benchmark_sheet_pair()}</span>
      ) : overlap ? (
        !same && <span className={help}>{m.benchmark_sheet_overlap()}</span>
      ) : (
        state &&
        !state.invalid &&
        (!sheet || sheet.rows.length < capacity) && (
          <Button variant="outline" className="ui-control" disabled={pending} onClick={add}>
            {sheet ? m.benchmark_sheet_add() : m.benchmark_sheet_start()}
          </Button>
        )
      )}
      {!sheet && state && !state.invalid && <span className={help}>{m.study_transfer_local()}</span>}
      {state?.invalid && (
        <a className={link + ' underline'} href={sheetAddress()}>
          {m.benchmark_sheet_invalid()}
        </a>
      )}
      {(failed || error) && <p role="alert">{error || m.benchmark_sheet_storage()}</p>}
    </div>
  );
}
