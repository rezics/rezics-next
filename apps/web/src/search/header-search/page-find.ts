import { useLayoutEffect, useMemo, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from './preset';

type PageFind = {
  label: string;
  query: string;
  onSubmit: (text: string) => void;
  maxLength?: number;
  enabled?: boolean;
  isCurrent?: () => boolean;
};

/** Find in one admitted page of rows. Leave the inline field in place until the shell takes ownership. */
export function usePageFind({ label, query, maxLength, enabled = true, isCurrent, onSubmit }: PageFind) {
  const handlers = useRef({ isCurrent, onSubmit });
  useLayoutEffect(() => {
    handlers.current = { isCurrent, onSubmit };
  }, [isCurrent, onSubmit]);
  const scopeLabel = m.sort_page();
  const preset = useMemo(() => {
    if (!enabled) return null;
    const current = () => handlers.current.isCurrent?.() !== false;
    return {
      isCurrent: current,
      list: {
        label,
        scopeLabel,
        placeholder: label,
        query,
        ...(maxLength !== undefined && { maxLength }),
        onSubmit(text: string) {
          if (current()) handlers.current.onSubmit(text);
        },
      },
    };
  }, [enabled, label, scopeLabel, query, maxLength]);
  return useRegisterHeaderSearchPreset(preset);
}
