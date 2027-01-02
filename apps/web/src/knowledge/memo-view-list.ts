import { useLayoutEffect, useRef, useState } from 'react';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readWithin } from '../kernel/read-deadline';
import { useMemoViewsAccess, type MemoView, type MemoViews, type MemoViewsOutcome } from './memo-views-access';
import { reviewMemoViews } from './memo-view-review';

export { sameCriteria } from './memo-view-review';

type Attempt = { base: MemoViews; items: MemoView[]; retry?: () => Promise<MemoViewsOutcome> };
type Comparison = Attempt & {
  latest?: MemoViews;
  proposal?: MemoView[];
  failed?: boolean;
};
type State =
  | { state: 'reading' | 'unavailable' }
  | { state: 'ready' | 'saving' | 'failed' | 'checking'; value: MemoViews }
  | { state: 'matched'; value: MemoViews; observed: Comparison }
  | { state: 'review'; value: MemoViews; comparison: Comparison };

export function useMemoViewList(enabled: boolean) {
  const admission = useMemoViewsAccess();
  const access = enabled ? admission : undefined;
  const owner = access?.key;
  const [snapshot, setSnapshot] = useState<State & { owner: string | undefined }>({ owner, state: 'reading' });
  const [reload, startRead] = useState(0);
  const pending = useRef(false);
  const visit = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    pending.current = false;
    setSnapshot({ owner, state: 'reading' });
    if (!access) return;
    const controller = new AbortController();
    visit.current = controller;
    void access.load(controller.signal).then((result) => {
      if (controller.signal.aborted || !access.current() || result.state === 'retired') return;
      setSnapshot(
        result.state === 'ready' ? { owner, state: 'ready', value: result.value } : { owner, state: 'unavailable' },
      );
    });
    return () => {
      controller.abort();
      visit.current = null;
    };
  }, [owner, access, reload]);

  if (!access) return undefined;
  const state: State = snapshot.owner === owner ? snapshot : { state: 'reading' };
  const value = 'value' in state ? state.value : undefined;
  const comparison = state.state === 'review' ? state.comparison : undefined;
  const observed = state.state === 'matched' ? state.observed : undefined;
  const writable =
    access.canWrite && (state.state === 'ready' || state.state === 'failed' || state.state === 'matched');

  // Only the server receipt confirms the command. A matching observation can still complete the user's goal.
  async function check(attempt: Attempt, signal: AbortSignal) {
    if (signal.aborted || !access?.current()) return false;
    pending.current = true;
    setSnapshot({ owner, state: 'checking', value: attempt.base });
    const latest = await nextVisibleRead(signal)
      .then(() => (access.current() ? readWithin(access.load, signal, 15000) : undefined))
      .catch(() => undefined);
    if (signal.aborted || !access.current() || latest?.state === 'retired') return false;
    pending.current = false;
    if (latest?.state !== 'ready') {
      setSnapshot({ owner, state: 'review', value: attempt.base, comparison: attempt });
      return false;
    }
    const result = reviewMemoViews(attempt.base, attempt.items, latest.value);
    if (result.kind === 'present') {
      setSnapshot({ owner, state: 'matched', value: latest.value, observed: { ...attempt, latest: latest.value } });
      return true;
    }
    setSnapshot({
      owner,
      state: 'review',
      value: latest.value,
      comparison: {
        ...attempt,
        latest: latest.value,
        ...(!attempt.retry && result.kind === 'review' && { proposal: result.items }),
      },
    });
    return false;
  }

  function refresh() {
    const signal = visit.current?.signal;
    if (!signal || pending.current || !access?.current()) return;
    if (comparison && !comparison.latest) return check(comparison, signal);
    if (state.state === 'unavailable') startRead((n) => n + 1);
  }

  function acceptCurrent() {
    if (!comparison?.latest || pending.current || !access?.current()) return;
    setSnapshot({ owner, state: 'ready', value: comparison.latest });
  }

  async function save(views?: MemoView[]) {
    const signal = visit.current?.signal;
    if (!signal || pending.current || !value || !access?.canWrite || !access.current()) return false;
    const prior = comparison ?? (!views ? observed : undefined);
    const retry = prior?.retry && prior;
    const items = retry ? retry.items : (comparison?.proposal ?? (writable && views));
    if (!items) return false;
    pending.current = true;
    setSnapshot({ owner, state: 'saving', value });
    const result = retry?.retry ? await retry.retry() : await access.replace(value.versionId, items);
    if (signal.aborted || !access.current() || result.state === 'retired') return false;
    pending.current = false;
    const base = retry?.base ?? value;
    if (result.state === 'saved') {
      if (
        retry?.latest &&
        retry.latest.versionId !== base.versionId &&
        retry.latest.versionId !== result.value.versionId
      ) {
        // An exact replay can acknowledge an earlier write after another device has already moved on.
        return check({ base, items }, signal);
      }
      setSnapshot({ owner, state: 'ready', value: result.value });
      return true;
    }
    if (result.state === 'conflict' || result.state === 'uncertain') {
      return check({ base, items, ...(result.state === 'uncertain' && { retry: result.retry }) }, signal);
    }
    if (prior) setSnapshot({ owner, state: 'review', value, comparison: { ...prior, failed: true } });
    else setSnapshot({ owner, state: 'failed', value });
    return false;
  }

  return {
    access,
    views: value?.views ?? [],
    writable,
    status: state.state,
    comparison,
    canVerify: !!observed?.retry,
    acceptCurrent,
    save,
    refresh,
  };
}

export type MemoViewList = NonNullable<ReturnType<typeof useMemoViewList>>;
