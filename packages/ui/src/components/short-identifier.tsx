'use client';

import { Check, ChevronDown, Copy } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from '../shadcn/button';
import { cn } from '../utils';

/** Keep readable slugs intact. Never hide the only difference between two adjacent IDs. */
export function shortenIdentifier(value: string, peers: readonly string[] = []): string {
  if (value.length <= 16 || !/^[\w.:-]+$/.test(value)) return value;
  if (value.length <= 32 && /[-_.:]/.test(value) && !/^[a-f\d-]+$/i.test(value)) return value;

  const start = value.slice(0, 4);
  const end = value.slice(-6);
  const short = start + '…' + end;
  return peers.some((peer) => peer !== value && (peer === short || (peer.startsWith(start) && peer.endsWith(end))))
    ? value
    : short;
}

export type ShortIdentifierProps = {
  value: string;
  /** The other disclosed identifiers a reader is comparing. */
  peers?: readonly string[];
  className?: string;
  labels: { copy: string; copied: string; failed: string; inspect: string; collapse: string };
};

/** shadcn has no compact identifier with separate inspection and exact copy. */
export function ShortIdentifier(props: ShortIdentifierProps) {
  return <Identifier key={props.value} {...props} />;
}

function Identifier({ value, peers, labels, className }: ShortIdentifierProps) {
  const short = shortenIdentifier(value, peers);
  const compact = short !== value;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<'pending' | 'copied' | 'failed' | null>(null);

  useEffect(() => {
    if (result !== 'copied') return;
    const timeout = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(timeout);
  }, [result]);

  async function copy() {
    if (result === 'pending') return;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(value);
      setResult('copied');
    } catch {
      setResult('failed');
      setOpen(true);
    }
  }

  const inspection = open ? labels.collapse : labels.inspect;
  return (
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 flex-col items-start align-middle text-start text-sm text-foreground',
        className,
      )}
    >
      <span className="flex max-w-full items-center gap-1">
        {compact ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm min-w-0 shrink px-1.5"
            aria-label={inspection + ' · ' + short}
            aria-expanded={open}
            aria-controls={id}
            title={inspection}
            onClick={() => {
              setOpen(!open);
              if (result === 'failed') setResult(null);
            }}
          >
            <code dir="ltr" className="min-w-0 text-[13px]">
              {short}
            </code>
            <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
          </Button>
        ) : (
          <code dir="ltr" className="min-w-0 text-[13px] whitespace-pre-wrap wrap-anywhere select-all">
            {value}
          </code>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ui-touch-target text-muted-foreground"
          title={labels.copy}
          aria-label={labels.copy + ' · ' + short}
          onClick={copy}
        >
          {result === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </span>
      {compact && (
        <code
          id={id}
          dir="ltr"
          hidden={!open}
          className="mt-1 max-w-full text-[13px] whitespace-pre-wrap wrap-anywhere select-all"
        >
          {value}
        </code>
      )}
      <span role="status" className={result === 'failed' ? 'mt-1 text-xs text-destructive wrap-anywhere' : 'sr-only'}>
        {result === 'failed' ? labels.failed : result === 'copied' ? labels.copied : ''}
      </span>
    </span>
  );
}
