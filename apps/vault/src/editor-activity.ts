import { createContext, useContext, useLayoutEffect } from 'react';

export const EditorActivity = createContext<((open: boolean) => void) | null>(null);

export function useEditorActivity() {
  const notify = useContext(EditorActivity);
  useLayoutEffect(() => {
    notify?.(true);
    return () => notify?.(false);
  }, [notify]);
}
