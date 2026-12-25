import { createContext, useContext, useLayoutEffect } from 'react';
import { Clock3 } from 'lucide-react';

export type EditorKind = 'item' | 'login' | 'site';
export const EditorActivity = createContext<((kind?: EditorKind) => void) | null>(null);
export const LockSoon = createContext(false);

export function useEditorActivity(kind?: EditorKind) {
  const notify = useContext(EditorActivity);
  useLayoutEffect(() => {
    if (!kind) return;
    notify?.(kind);
    return () => notify?.();
  }, [kind, notify]);
}

export function IdleWarning() {
  const soon = useContext(LockSoon);
  if (!soon) return null;
  return (
    <div
      role="alert"
      className="sticky top-0 z-10 flex items-start gap-2 rounded-lg border bg-background p-3 text-sm shadow-sm"
    >
      <Clock3 aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        <strong>Vault locks in under a minute.</strong> Keep editing to avoid losing unsaved changes.
      </span>
    </div>
  );
}
