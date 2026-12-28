import type { BenchmarkReport, BenchmarkReportComparison } from '@rezics/document/benchmark-reports';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useAccountSync } from '../account-sync';
import { sheetPrivacy } from './decision-privacy';
import { m } from '../paraglide/messages.js';
import { capacity, evidenceStamp, pairKey, sheetLimit, type Sheet } from './decision-data';
import { useDecisionStore } from './decision-store';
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
  const { state, sheets, sheet: active, error, save, adapter, refresh, enabled } = useDecisionStore(accountId);
  useAccountSync(adapter, refresh);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sheet = pair ? sheets.find((item) => pairKey(item.pair) === pairKey(pair)) : active;
  const candidates = pair ?? active?.pair;
  if (!reports.every((r) => r.visibility === 'public') || (!active && !pair)) return null;
  const overlap = sheet?.rows.some((row) => reports.some((r) => row.id === r.id || row.against === r.id));
  const same = sheet?.rows.some((row) => row.id === reports[0]!.id && row.against === reports[1]?.id);
  const wrong =
    !pair && candidates && !reports.some((r) => r.results.some((item) => candidates.includes(item.releaseId)));
  const peers = sheets.flatMap((item) => item.pair);
  const full = !sheet && sheets.length >= sheetLimit;
  async function openSaved() {
    if (sheet && (await save(sheet)) && mounted.current) await router.navigate({ href: sheetAddress() });
  }
  async function add() {
    if (!candidates || pending || full) return;
    setPending(true);
    setFailed(false);
    try {
      const stamp = await evidenceStamp(reports, comparison, candidates);
      if (!mounted.current) return;
      const item = { id: reports[0]!.id, ...(reports[1] ? { against: reports[1].id } : {}), stamp, target: null };
      if (
        (await save({ ...sheet, pair: candidates, rows: [...(sheet?.rows ?? []), item], note: sheet?.note ?? '' })) &&
        mounted.current
      )
        await router.navigate({ href: sheetAddress() });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className={row}>
      {sheet && active !== sheet ? (
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={pending}
          onClick={() => void openSaved()}
        >
          {m.benchmark_sheets_open()}
        </Button>
      ) : (
        active && (
          <a className={link + ' underline'} href={sheetAddress()}>
            {m.benchmark_sheet()}
            {!pair && sheets.length > 1 && ' · ' + active.pair.map((id) => shortenIdentifier(id, peers)).join(' / ')}
            {sheet && ' · ' + m.benchmark_sheet_rows() + ' ' + active.rows.length + '/' + capacity}
          </a>
        )
      )}
      {full ? (
        <span className={help}>{m.benchmark_sheets_full()}</span>
      ) : wrong ? (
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
      {!sheet && !full && state && !state.invalid && (
        <span className={help}>
          {enabled ? sheetPrivacy(true) : active ? m.benchmark_sheets_keep() : m.study_transfer_local()}
        </span>
      )}
      {state?.invalid && (
        <a className={link + ' underline'} href={sheetAddress()}>
          {m.benchmark_sheet_invalid()}
        </a>
      )}
      {(failed || error) && <p role="alert">{error || m.benchmark_sheet_storage()}</p>}
    </div>
  );
}
