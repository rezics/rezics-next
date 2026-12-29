import { useLayoutEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useRegisterHeaderSearchPreset } from './preset';

/** The page keeps its GET form, validation and other criteria. The shell owns only the text field. */
export function useCriteriaQuery({
  query,
  label,
  scopeLabel,
  compactPlaceholder,
  maxLength,
  onChange,
}: {
  query: string;
  label: string;
  scopeLabel: string;
  compactPlaceholder?: string;
  maxLength?: number;
  onChange(query: string): void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const headerInput = useRef<HTMLInputElement | null>(null);
  const update = useRef(onChange);
  useLayoutEffect(() => {
    update.current = onChange;
  }, [onChange]);
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        list: {
          label,
          scopeLabel,
          placeholder: label,
          ...(compactPlaceholder && { compactPlaceholder }),
          query,
          ...(maxLength !== undefined && { maxLength }),
          onDraftChange(value: string, input: HTMLInputElement | null) {
            headerInput.current = input;
            update.current(value);
          },
          onSubmit(value: string) {
            // Clear and Enter can replace the draft and submit in the same event.
            flushSync(() => update.current(value));
            form.current?.requestSubmit();
          },
        },
      }),
      [query, label, scopeLabel, compactPlaceholder, maxLength],
    ),
  );
  return { form, headerInput, inHeader };
}
