import { downloadLocalBlob } from '../shell/local-download';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { WalletViewData } from './native';
import { walletStatementCsv } from './wallet-statement-csv';

export type ReadStatementForExport = (signal: AbortSignal) => Promise<WalletViewData | null>;

export function WalletStatementDownload({
  data,
  readForExport,
}: {
  data: WalletViewData;
  readForExport: ReadStatementForExport;
}) {
  const attempt = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<'changed' | 'failed' | null>(null);
  useLayoutEffect(() => () => attempt.current?.abort(), []);

  async function exportPage() {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    setPending(true);
    setNotice(null);
    try {
      const visible = walletStatementCsv(data);
      if (!visible) {
        setNotice('failed');
        return;
      }
      const current = await readForExport(controller.signal);
      if (controller.signal.aborted) return;
      if (!current) setNotice('failed');
      else if (walletStatementCsv(current) !== visible) setNotice('changed');
      else downloadLocalBlob(new Blob([visible], { type: 'text/csv;charset=utf-8' }), 'wallet-statement.csv');
    } catch {
      if (!controller.signal.aborted) setNotice('failed');
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button className="ui-control-sm" size="sm" variant="outline" type="button" disabled={pending} onClick={() => void exportPage()}>
        {pending ? m.economy_statement_csv_preparing() : m.economy_statement_csv_download()}
      </Button>
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice === 'changed' ? m.economy_statement_csv_changed() : m.economy_statement_csv_failed()}
        </p>
      )}
    </div>
  );
}
