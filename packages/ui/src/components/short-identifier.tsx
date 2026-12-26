'use client';

import { useEffect, useState } from 'react';
import { Button } from '../shadcn/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../shadcn/tooltip';
import { cn } from '../utils';

/** Compare only what a person can see together. Hidden IDs, revisions and private facts cannot break a tie. */
export function identityPeers<T>(
  items: readonly T[],
  id: (item: T) => string,
  visible: (item: T, index: number) => readonly (string | number | boolean | null | undefined)[],
) {
  const groups = new Map<string, Set<string>>();
  const peers = new Map<string, readonly string[]>();
  for (const [index, item] of items.entries()) {
    const key = JSON.stringify(
      visible(item, index).map((value) =>
        typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase() : value,
      ),
    );
    const group = groups.get(key);
    if (group) group.add(id(item));
    else groups.set(key, new Set([id(item)]));
  }
  for (const group of groups.values()) {
    if (group.size < 2) continue;
    const ids = [...group];
    for (const value of ids) {
      const earlier = peers.get(value);
      peers.set(value, earlier ? [...new Set([...earlier, ...ids])] : ids);
    }
  }
  return peers;
}

function characters(value: string) {
  if (/^\p{ASCII}+$/u.test(value) || typeof Intl.Segmenter !== 'function') return Array.from(value);
  return Array.from(new Intl.Segmenter().segment(value), (part) => part.segment);
}

const taggedDigest = /^sha256:[a-f0-9]{64}$/i;

/** Keep readable slugs intact. Only compare identities already disclosed together. */
export function shortenIdentifier(value: string, peers: readonly string[] = [], prefixLength?: number): string {
  // Prefix lookups need a contiguous, searchable value in the choice and its confirmation.
  if (prefixLength && prefixLength > 0 && Number.isInteger(prefixLength)) {
    let length = prefixLength;
    for (const peer of peers) {
      if (peer === value || !peer.startsWith(value.slice(0, length))) continue;
      while (length < value.length && peer[length] === value[length]) length++;
      if (length < value.length) length++;
    }
    return value.slice(0, length);
  }
  if (value.length <= 16) return value;
  // In an all-digest comparison the scheme consumes the entire prefix and identifies no release.
  if (
    taggedDigest.test(value) &&
    peers.every((peer) => taggedDigest.test(peer) && peer.startsWith(value.slice(0, 7)))
  ) {
    return shortenIdentifier(
      value.slice(7),
      peers.map((peer) => peer.slice(7)),
    );
  }
  const units = characters(value);
  if (units.length <= 16 || (units.length <= 32 && /[-_.:]/.test(value) && !/^[a-f\d-]+$/i.test(value))) return value;

  const start = units.slice(0, 4).join('');
  const end = units.slice(-6).join('');
  const limit = units.length - 6;
  const differences = new Set<number>();
  let countOmitted = false;
  // Each pair sharing both ends needs only its first differing character. Two
  // such differences can be hundreds of characters apart on imported keys.
  for (const peer of peers) {
    if (peer === value || !peer.startsWith(start) || !peer.endsWith(end)) continue;
    const other = characters(peer);
    const stop = Math.min(limit, other.length - 6);
    let index = 4;
    while (index < stop && other[index] === units[index]) index++;
    if (index < stop) differences.add(index);
    else if (units.length !== other.length) countOmitted = true;
  }
  // A run of repeated characters can differ only in length. Keep its omission explicit.
  const gap = (size: number) => (size === 0 ? '' : countOmitted ? `…(+${size})…` : '…');
  let next = 4;
  let text = start;
  for (const index of [...differences].sort((a, b) => a - b)) {
    text += gap(index - next) + units[index];
    next = index + 1;
  }
  text += gap(limit - next) + end;
  return text.length >= value.length || peers.includes(text) ? value : text;
}

/** Keep a selected abbreviation after the other rows leave the reader's observation. */
export function identifierPreview(value: string, peers: readonly string[]) {
  return { value, text: shortenIdentifier(value, peers) } as const;
}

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
