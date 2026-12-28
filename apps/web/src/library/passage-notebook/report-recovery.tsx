import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { reportLimit } from './report';

type Props = {
  ordinal: number;
  comment: string;
  busy: boolean;
  full: boolean;
  restore: () => void;
  discard: () => void;
};

export function ReportRecovery({ ordinal, comment, busy, full, restore, discard }: Props) {
  const [confirm, setConfirm] = useState(false);
  const suffix = <span className="sr-only"> · {ordinal}</span>;
  return (
    <>
      <p dir="auto" className="whitespace-pre-wrap">
        {comment}
      </p>
      {confirm ? (
        <p role="alert">{m.library_report_discard_prompt()}</p>
      ) : full ? (
        <p>{m.library_report_limit({ count: reportLimit })}</p>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {confirm && (
          <Button variant="destructive" size="sm" className="ui-control-sm" disabled={busy} onClick={discard}>
            {m.library_copy_draft_navigation_discard()}
            {suffix}
          </Button>
        )}
        {!confirm && (
          <Button variant="outline" size="sm" className="ui-control-sm" disabled={busy || full} onClick={restore}>
            {m.library_report_restore()}
            {suffix}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="ui-control-sm"
          disabled={busy}
          onClick={() => setConfirm(!confirm)}
        >
          {confirm ? m.action_cancel() : m.library_copy_draft_navigation_discard() + '…'}
          {suffix}
        </Button>
      </div>
    </>
  );
}
