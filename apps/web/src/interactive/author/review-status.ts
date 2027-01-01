import type { InteractiveCall, InteractiveSummary } from '@rezics/operations/interactive-post';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useLayoutEffect, useRef, useState } from 'react';
import type { EditorProps } from './editor';

export async function readSubmission(call: InteractiveCall, prior: InteractiveSummary, signal: AbortSignal) {
  const next = await call('inspect', { role: 'author', approvalId: prior.approvalId }, { signal });
  signal.throwIfAborted();
  if (
    next.approvalId !== prior.approvalId ||
    next.authorId !== prior.authorId ||
    next.packageVersionId !== prior.packageVersionId ||
    next.version < prior.version ||
    (next.version === prior.version && next.state !== prior.state)
  )
    throw new Error('Unexpected submission');
  return next;
}

// Human review can take longer than this visit. Observe one submitted pair while it remains current.
const delays = [1500, 5000, 15000, 30000, 60000, 120000];
type Checks = { id: string; count: number; failed?: boolean };

export function usePendingReview(props: EditorProps, call: InteractiveCall, paused: boolean) {
  const { selection, signal, current, update, fingerprint } = props;
  const review = selection.review;
  const id = review?.summary.approvalId;
  const [checks, set] = useState<Checks>();
  const prior = checks?.id === id ? checks : undefined;
  const count = prior?.count ?? 0;
  const pending =
    review?.summary.state === 'pending' &&
    review.fingerprint === fingerprint &&
    review.summary.packageVersionId === selection.sealed?.packageVersionId;
  const active = pending && !paused && !prior?.failed && count < delays.length;
  const running = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [active, call, id, signal, review?.summary.version],
  );
  useVisibleRead(id + '-' + count, active ? delays[count]! : null, async () => {
    if (!id || !review || signal.aborted || !current() || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    const request = AbortSignal.any([signal, controller.signal]);
    try {
      const summary = await readSubmission(call, review.summary, request);
      if (request.aborted || !current()) return;
      set({ id, count: count + 1 });
      if (summary.version !== review.summary.version) update({ ...selection, review: { ...review, summary } });
    } catch {
      if (!request.aborted && current()) set({ id, count: count + 1, failed: true });
    } finally {
      if (running.current === controller) running.current = null;
    }
  });
  return { active, failed: pending && !!prior?.failed, restart: () => set(undefined) };
}
