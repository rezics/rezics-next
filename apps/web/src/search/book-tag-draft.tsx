import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import type { ConditionConceptChoice } from './condition-concept-model';

type PendingTag = {
  choice: ConditionConceptChoice;
  name: string;
  hint?: string;
  scheme: string;
  includeChildren: boolean;
};

/** The host can give the open picker the whole panel. Only a picked Concept survives dismissal. */
export function useBookTagDraft(owner: string) {
  const [selection, setSelection] = useState<{ owner: string; tag?: PendingTag }>();
  if (selection && selection.owner !== owner) setSelection(undefined);
  const group = useRef<HTMLFieldSetElement>(null);
  const dismissSearch = useCallback(() => setSelection((current) => (current?.tag ? current : undefined)), []);
  return {
    active: selection?.owner === owner,
    begin() {
      setSelection({ owner });
    },
    dismissSearch,
    pending: selection?.owner === owner ? selection.tag : undefined,
    setPending(tag: PendingTag | undefined) {
      setSelection(tag ? { owner, tag } : undefined);
    },
    group,
    review() {
      group.current?.focus({ preventScroll: true });
      group.current?.scrollIntoView?.({ block: 'center' });
    },
  };
}

export type BookTagDraft = ReturnType<typeof useBookTagDraft>;

/** An incompatible type or unfinished advanced condition can hide the picker. Keep a local exit. */
export function PendingBookTag({ draft, locale }: { draft: BookTagDraft; locale: (typeof locales)[number] }) {
  if (!draft.pending) return null;
  return (
    <fieldset ref={draft.group} tabIndex={-1} className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere">
      <bdi>{draft.pending.name}</bdi>
      <Button type="button" variant="outline" className="ui-touch-target" onClick={() => draft.setPending(undefined)}>
        {m.search_book_cancel_tag({}, { locale })}
      </Button>
    </fieldset>
  );
}
