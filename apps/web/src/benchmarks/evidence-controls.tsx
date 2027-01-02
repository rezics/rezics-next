import { catalogueWebUrl } from '@rezics/definitions/contract';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { BenchmarkDetail } from '@rezics/document/benchmark-tasks';
import type { BenchmarkReport, BenchmarkReportReceipt } from '@rezics/document/benchmark-reports';
import { useRef, useState, type ReactNode } from 'react';
import type { Labels } from '../subject/public-labels';
import { PublicationSummary } from './publication-summary';
import { m } from '../paraglide/messages.js';
import { date, help, link, taskName, Text, type Send } from './shared';

type RemoveProps = { send: Send; locked: boolean } & (
  | { receipt: BenchmarkReportReceipt }
  | { report: BenchmarkReport; labels: Labels }
  | { detail: BenchmarkDetail }
  | { detail: BenchmarkDetail; entry: { id: string; task: number }; children: ReactNode }
);
export function Remove(props: RemoveProps) {
  const { send, locked } = props;
  const report = 'report' in props || 'receipt' in props;
  const item = 'receipt' in props ? props.receipt : 'report' in props ? props.report : props.detail;
  const id = item.id;
  const entry = 'entry' in props ? props.entry : undefined;
  const [open, setOpen] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = report ? m.benchmark_withdraw_report() : entry ? m.benchmark_retract() : m.benchmark_withdraw();
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant="outline" size="sm" className="ui-control-sm text-destructive" disabled={locked} />}
      >
        {title}
      </AlertDialogTrigger>
      <AlertDialogContent
        initialFocus={cancel}
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 overflow-y-auto wrap-anywhere"
      >
        <AlertDialogHeader className="min-w-0">
          <AlertDialogTitle>{title}</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] gap-3">
          <span className="grid min-w-0 gap-3 overflow-y-auto overscroll-contain">
            {'receipt' in props ? (
              <ReceiptSummary receipt={props.receipt} />
            ) : (
              <PublicationSummary
                item={'report' in props ? props.report : props.detail}
                labels={'report' in props ? props.labels : undefined}
              />
            )}
            {'entry' in props && (
              <span className="grid min-w-0 gap-1 border-t pt-3">
                <strong className="text-foreground">{taskName(props.entry.task)}</strong>
                {props.children}
              </span>
            )}
          </span>
          <span>
            {report
              ? m.benchmark_withdraw_report_help()
              : entry
                ? m.benchmark_retract_help()
                : m.benchmark_withdraw_help()}
          </span>
        </AlertDialogDescription>
        <AlertDialogFooter className="min-w-0 sm:flex-wrap">
          <AlertDialogCancel ref={cancel} className="ui-control">
            {m.action_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            className="ui-control"
            variant="destructive"
            disabled={locked}
            onClick={() => {
              setOpen(false);
              send(
                report
                  ? { kind: 'withdrawReport', id }
                  : entry
                    ? { kind: 'retract', id, entryId: entry.id }
                    : { kind: 'withdraw', id },
              );
            }}
          >
            {title}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ReceiptSummary({ receipt }: { receipt: BenchmarkReportReceipt }) {
  return (
    <span className="grid min-w-0 gap-1 text-foreground">
      <time dateTime={receipt.createdAt}>{date(receipt.createdAt)}</time>
      <bdi dir="ltr" className="font-mono text-xs text-muted-foreground wrap-anywhere">
        {receipt.id}
      </bdi>
      {!receipt.available && <span className={help}>{m.benchmark_receipt_hidden()}</span>}
    </span>
  );
}

export function originName(origin: 'platform' | 'external' | 'declared') {
  return origin === 'platform'
    ? m.benchmark_platform()
    : origin === 'external'
      ? m.benchmark_external()
      : m.benchmark_declared();
}

export function SourceLink({ url }: { url: string | undefined }) {
  const source = catalogueWebUrl(url);
  return source?.protocol === 'https:' ? (
    <a className={link + ' min-w-0 justify-self-start'} target="_blank" rel="noopener noreferrer" href={source.href}>
      <span className="max-w-[40%] shrink-0">{m.candidate_source()} ·</span>
      <bdi className="min-w-0 wrap-anywhere" dir="ltr">
        {source.href}
      </bdi>{' '}
      ↗
    </a>
  ) : null;
}

export function CopyBenchmarkLink({
  address,
  label = m.thread_content_copy_link(),
}: {
  address: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState('');
  async function copy() {
    const url = new URL(address, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFallback('');
    } catch {
      setFallback(url);
      setCopied(false);
    }
  }
  return (
    <div className="grid gap-2 justify-items-start">
      <Button variant="outline" size="sm" onClick={copy}>
        {label}
      </Button>
      {copied && (
        <span role="status" className={help}>
          {m.board_feed_link_copied()}
        </span>
      )}
      {fallback && (
        <div className="w-full">
          <Text
            label={m.following_reading_copy_failed()}
            value={fallback}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
      )}
    </div>
  );
}
