import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { AppealReceiptSelection, OwnAppealStatus } from './own-appeal-status-read';
import { moderationControl } from './presentation';
import { privateReaderHeaders, samePrivateReader, type PrivateReaderOrigin } from './private-reader-origin';

export function OwnAppealStatusControl({
  selection,
  readerOrigin,
  isCurrent,
  knownOutcome,
  onResolved,
  onDenied,
}: {
  selection: AppealReceiptSelection;
  readerOrigin: PrivateReaderOrigin;
  isCurrent: () => boolean;
  knownOutcome: Exclude<OwnAppealStatus, 'pending'> | null;
  onResolved: (outcome: Exclude<OwnAppealStatus, 'pending'>) => void;
  onDenied: () => void;
}) {
  const [result, setResult] = useState<OwnAppealStatus | 'idle' | 'loading' | 'unavailable'>('idle');
  const pending = useRef(false);
  const serial = useRef(0);
  useEffect(
    () => () => {
      serial.current++;
    },
    [],
  );

  async function check() {
    if (!isCurrent() || pending.current) return;
    const attempt = ++serial.current;
    const current = () => attempt === serial.current && isCurrent();
    pending.current = true;
    setResult('loading');
    try {
      const receipt = await readWithin(
        async (signal) => {
          const { readOwnAppealReceipt } = await import('./own-appeal-status-read');
          const headers = await privateReaderHeaders(readerOrigin, `appeal:${selection.decisionId}:${selection.id}`);
          signal.throwIfAborted();
          if (!current()) return;
          return readOwnAppealReceipt({ data: selection, headers, signal });
        },
        undefined,
        10_000,
      );
      if (!current() || !receipt) return;
      if (!samePrivateReader(readerOrigin, receipt.readerOrigin)) return onDenied();
      const { status } = receipt;
      if (!status || (knownOutcome && status !== knownOutcome)) {
        setResult('unavailable');
        return;
      }
      setResult(status);
      if (status !== 'pending') onResolved(status);
    } catch {
      if (current()) setResult('unavailable');
    } finally {
      if (attempt === serial.current) pending.current = false;
    }
  }

  const status = {
    pending: m.decision_status_pending,
    upheld: m.decision_appeal_upheld,
    reversed: m.decision_appeal_reversed,
    unavailable: m.decision_readback_unavailable,
  };
  return (
    <div aria-busy={result === 'loading'} className="space-y-2">
      <Button
        type="button"
        className={moderationControl}
        variant="outline"
        disabled={result === 'loading'}
        onClick={() => void check()}
      >
        {result === 'loading' ? m.decision_refreshing() : m.decision_current_readback()}
      </Button>
      <div role="status" className="text-sm">
        {result === 'idle' || result === 'loading' ? null : status[result]()}
      </div>
    </div>
  );
}
