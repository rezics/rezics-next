import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { locales } from '../paraglide/runtime.js';
import type { ConditionConceptChoice } from './condition-concept-model';

type PendingTag = {
  choice: ConditionConceptChoice;
  name: string;
  scheme: string;
  includeChildren: boolean;
};

/** Only a picked Concept needs a decision. Text and lookup responses stay with the picker. */
export function useBookTagDraft(owner: string) {
  const [selection, setSelection] = useState<{ owner: string; tag: PendingTag }>();
  if (selection && selection.owner !== owner) setSelection(undefined);
  const group = useRef<HTMLFieldSetElement>(null);
  return {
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
