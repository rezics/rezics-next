import { focusManager, onlineManager } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

// Match the list reader's focus and reconnect checks for local drafts and scoped watches.
export function useClassificationRefresh(enabled: boolean, refresh: () => void) {
  const recheck = useEffectEvent(refresh);
  useEffect(() => {
    if (!enabled) return;
    const resume = () => {
      if (focusManager.isFocused() && onlineManager.isOnline()) recheck();
    };
    const focus = focusManager.subscribe(resume);
    const online = onlineManager.subscribe(resume);
    return () => {
      focus();
      online();
    };
  }, [enabled]);
}
