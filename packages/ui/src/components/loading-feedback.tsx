import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

type FeedbackKind = 'activity' | 'cover';
type RegisterFeedback = (kind: FeedbackKind) => () => void;
const LoadingFeedback = createContext<RegisterFeedback | null>(null);

/** Publish visible foreground work or its covering loading UI for the lifetime of the owning view. */
export function useLoadingFeedback(active: boolean, kind: FeedbackKind = 'activity') {
  const register = useContext(LoadingFeedback);
  useLayoutEffect(() => {
    if (active) return register?.(kind);
  }, [active, kind, register]);
}

export function LoadingFeedbackProvider({ label, children }: { label: string; children: ReactNode }) {
  const [counts, setCounts] = useState({ activity: 0, cover: 0 });
  const register = useCallback<RegisterFeedback>((kind) => {
    setCounts((current) => ({ ...current, [kind]: current[kind] + 1 }));
    return () => setCounts((current) => ({ ...current, [kind]: current[kind] - 1 }));
  }, []);
  return (
    <LoadingFeedback value={register}>
      {counts.cover === 0 && counts.activity > 0 && (
        <div data-slot="loading-feedback" role="progressbar" aria-label={label}>
          <span aria-hidden="true" />
        </div>
      )}
      {children}
    </LoadingFeedback>
  );
}
