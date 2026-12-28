import { useEffect, useRef, useState } from 'react';
import { useMemoViewsAccess, type MemoView, type MemoViews, type MemoViewsOutcome } from './memo-views-access';
import type { MemoCriteria } from './memo-return';

// A view is a recipe for a new read. Cursor trails and stored result identities never belong to it.
export function sameCriteria(a: MemoCriteria, b: MemoCriteria) {
  return (
    a.q === b.q &&
    a.tag === b.tag &&
    a.alsoTag === b.alsoTag &&
    a.pinned === b.pinned &&
    a.tasks === b.tasks &&
    a.from === b.from &&
    a.until === b.until &&
    (a.order ?? 'newest') === (b.order ?? 'newest')
  );
}

type OwnerState = { owner: string | undefined };
type State =
  | { state: 'reading' | 'unavailable' }
  | { state: 'ready' | 'saving' | 'failed' | 'conflict'; value: MemoViews }
  | { state: 'uncertain'; value: MemoViews; retry: () => Promise<MemoViewsOutcome> };

export function useMemoViewList(enabled: boolean) {
  const admission = useMemoViewsAccess();
  const access = enabled ? admission : undefined;
  const owner = access?.key;
  const [snapshot, setSnapshot] = useState<State & OwnerState>({ owner, state: 'reading' });
  const [reload, startRead] = useState(0);
  const pending = useRef<string | undefined>(undefined);
  const visit = useRef(0);

  useEffect(() => {
    const token = ++visit.current;
    pending.current = undefined;
    setSnapshot({ owner, state: 'reading' });
    if (!access) return;
    const controller = new AbortController();
    void access.load(controller.signal).then((result) => {
      if (controller.signal.aborted || !access.current() || result.state === 'retired') return;
      setSnapshot(
        result.state === 'ready' ? { owner, state: 'ready', value: result.value } : { owner, state: 'unavailable' },
      );
    });
    return () => {
      if (visit.current === token) visit.current++;
      controller.abort();
    };
  }, [owner, access, reload]);

  if (!access) return undefined;
  const state: State = snapshot.owner === owner ? snapshot : { state: 'reading' };
  const value = 'value' in state ? state.value : undefined;

  function refresh() {
    if (!access?.current() || pending.current) return;
    setSnapshot({ owner, state: 'reading' });
    startRead((n) => n + 1);
  }

  async function save(views?: MemoView[]) {
    if (!value || !access?.canWrite || !access.current() || pending.current) return false;
    if (state.state === 'saving' || state.state === 'conflict') return false;
    const token = visit.current;
    const submit = state.state === 'uncertain' ? state.retry : views && (() => access.replace(value.versionId, views));
    if (!submit) return false;
    pending.current = access.key;
    setSnapshot({ owner, state: 'saving', value });
    const result = await submit();
    if (visit.current !== token || !access.current() || result.state === 'retired') return false;
    pending.current = undefined;
    if (result.state === 'saved') {
      setSnapshot({ owner, state: 'ready', value: result.value });
      return true;
    }
    if (result.state === 'uncertain') setSnapshot({ owner, state: 'uncertain', value, retry: result.retry });
    else setSnapshot({ owner, state: result.state === 'conflict' ? 'conflict' : 'failed', value });
    return false;
  }

  return {
    access,
    views: value?.views ?? [],
    writable: access.canWrite && (state.state === 'ready' || state.state === 'failed'),
    status: state.state,
    save,
    refresh,
  };
}

export type MemoViewList = NonNullable<ReturnType<typeof useMemoViewList>>;
