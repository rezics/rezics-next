import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLayoutEffect, useRef, useState } from 'react';

const settlementDelays = [3_000, 5_000, 10_000, 20_000, 30_000];

/** A fresh page owns a new series. Keep the last verified status on failed or mismatched reads. */
export function useReceiptStatus<T>(
  source: T,
  readAt: number | undefined,
  pending: (value: NonNullable<T>) => boolean,
  observe: ((value: NonNullable<T>, signal: AbortSignal) => Promise<NonNullable<T> | null>) | undefined,
  delays: readonly number[] = settlementDelays,
): T {
  const [progress, setProgress] = useState(() => ({ source, readAt, value: source, attempt: 0 }));
  const changed = progress.source !== source || progress.readAt !== readAt;
  if (changed) setProgress({ source, readAt, value: source, attempt: 0 });
  const value = changed ? source : progress.value;
  const enabled = !!observe && !!value && pending(value);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), [source, readAt, enabled]);
  useVisibleRead(progress, enabled ? (delays[progress.attempt] ?? null) : null, () => void check());
  async function check() {
    if (!value || !observe || !enabled) return;
    const request = new AbortController();
    active.current = request;
    let next: NonNullable<T> | null = null;
    try {
      next = await observe(value, AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]));
    } catch {
      // The explicit market refresh stays available.
    }
    if (request.signal.aborted) return;
    const advanced = next;
    setProgress((current) =>
      current !== progress
        ? current
        : {
            ...current,
            value: advanced ?? value,
            attempt: advanced ? current.attempt + 1 : delays.length,
          },
    );
  }
  return value;
}
