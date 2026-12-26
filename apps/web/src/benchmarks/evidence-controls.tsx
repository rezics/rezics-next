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
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { help, link, Text, type Send } from './shared';

type RemoveProps = { id: string; send: Send; locked: boolean; entryId?: string; report?: boolean };
export function Remove({ id, send, locked, entryId, report }: RemoveProps) {
  const [open, setOpen] = useState(false);
  const title = report ? m.benchmark_withdraw_report() : entryId ? m.benchmark_retract() : m.benchmark_withdraw();
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" disabled={locked} />}>{title}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {report
              ? m.benchmark_withdraw_report_help()
              : entryId
                ? m.benchmark_retract_help()
                : m.benchmark_withdraw_help()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.action_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={locked}
            onClick={() => {
              setOpen(false);
              send(
                report
                  ? { kind: 'withdrawReport', id }
                  : entryId
                    ? { kind: 'retract', id, entryId }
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
      {m.candidate_source()} ·{' '}
      <bdi className="min-w-0 wrap-anywhere" dir="ltr">
        {source.href}
      </bdi>{' '}
      ↗
    </a>
  ) : null;
}

export function CopyBenchmarkLink({ address }: { address: string }) {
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
        {m.thread_content_copy_link()}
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
