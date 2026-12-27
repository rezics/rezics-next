'use client';

import { useEffect, useState } from 'react';
import { Button } from '../shadcn/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../shadcn/tooltip';
import { cn } from '../utils';
import { identifierPreview, shortenIdentifier } from './identifier-text';

export { identityPeers, identifierPreview, shortenIdentifier } from './identifier-text';

export type ShortIdentifierProps = {
  value: string;
  peers?: readonly string[] | undefined;
  preview?: ReturnType<typeof identifierPreview> | undefined;
  /** Name the reference when there is more than one kind of ID in reach. */
  label?: string | undefined;
  /** Show the exact value for explicit inspection or verification. */
  full?: boolean | undefined;
  /** Minimum shared search convention for surfaces that accept an ID prefix. */
  prefixLength?: number | undefined;
  className?: string | undefined;
  labels: { copy: string; copied: string; failed: string };
};

export function ShortIdentifier(props: ShortIdentifierProps) {
  return <Identifier key={props.value} {...props} />;
}

function Identifier({ value, peers, preview, label, full, prefixLength, labels, className }: ShortIdentifierProps) {
  const displayed = full
    ? value
    : preview?.value === value
      ? preview.text
      : shortenIdentifier(value, peers, prefixLength);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<'pending' | 'copied' | 'failed' | null>(null);
  const action = label ? labels.copy + ' · ' + label : labels.copy;

  useEffect(() => {
    if (result !== 'copied') return;
    const timeout = setTimeout(() => {
      setOpen(false);
      setResult(null);
    }, 2000);
    return () => clearTimeout(timeout);
  }, [result]);

  async function copy() {
    if (result === 'pending') return;
    setResult('pending');
    try {
      await navigator.clipboard.writeText(value);
      setResult('copied');
      setOpen(true);
    } catch {
      setOpen(false);
      setResult('failed');
    }
  }

  return (
    <span className={cn('inline-flex max-w-full min-w-0 flex-col items-start align-baseline text-start', className)}>
      <Tooltip disabled={result === 'failed'} open={open} onOpenChange={setOpen}>
        <TooltipTrigger
          render={<Button variant="link" size="xs" />}
          type="button"
          className="ui-touch-target h-auto min-h-6 min-w-0 max-w-full cursor-copy rounded-sm border-0 px-0 text-identifier underline decoration-dotted underline-offset-4 hover:decoration-solid"
          aria-label={action + ' · ' + displayed}
          delay={350}
          closeOnClick={false}
          onClick={copy}
        >
          <code
            dir="ltr"
            className="min-w-0 text-start font-mono text-xs leading-snug font-normal whitespace-pre-wrap wrap-anywhere"
          >
            {displayed}
          </code>
        </TooltipTrigger>
        <TooltipContent
          role="tooltip"
          className="max-w-[min(24rem,calc(100vw-2rem))] flex-col items-start rounded-lg py-2 wrap-anywhere motion-reduce:animate-none"
        >
          <span>{result === 'copied' ? labels.copied : action}</span>
          {result !== 'copied' && displayed !== value && (
            <code dir="ltr" className="max-h-[35vh] max-w-full overflow-auto whitespace-pre-wrap select-all">
              {value}
            </code>
          )}
        </TooltipContent>
      </Tooltip>
      <span
        aria-live="polite"
        aria-atomic="true"
        className={result === 'failed' ? 'text-xs text-destructive wrap-anywhere' : 'sr-only'}
      >
        {result === 'failed' ? labels.failed : result === 'copied' ? labels.copied : ''}
      </span>
      {result === 'failed' && (
        <code dir="ltr" className="max-w-full text-xs text-foreground whitespace-pre-wrap wrap-anywhere select-all">
          {value}
        </code>
      )}
    </span>
  );
}
