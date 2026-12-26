import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { searchSubjectChoices } from '../../subject/choice-search';

export type ChosenPlace = Pick<EntityPickerSubject, 'id' | 'title'>;

/** An incomplete search must not silently remove an optional parent or transfer. */
export function ReviewPlace({
  name,
  label,
  initial,
  disabled = false,
  onChange,
}: {
  name: string;
  label: string;
  initial?: string | undefined;
  disabled?: boolean;
  onChange?: (place: ChosenPlace | undefined) => void;
}) {
  const [selected, select] = useState<ChosenPlace | undefined>(() =>
    initial ? { id: initial, title: '' } : undefined,
  );
  const [draft, edit] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  function choose(place?: ChosenPlace) {
    edit(false);
    select(place);
    onChange?.(place);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(place ? 'button[data-change]' : 'input[role=combobox]')?.focus(),
    );
  }
  return (
    <div role="group" ref={root} aria-labelledby={id} className="min-w-0 space-y-1 text-sm">
      <span className="font-medium" id={id}>
        {label}
      </span>
      <input name={name} type="hidden" value={selected?.id ?? (draft ? 'incomplete' : '')} />
      {selected ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {selected.title ? (
            <bdi className="wrap-anywhere">{selected.title}</bdi>
          ) : (
            <ResourceIdentifier value={selected.id} label={label} />
          )}
          <Button
            type="button"
            data-change=""
            className="ui-control px-0"
            variant="link"
            disabled={disabled}
            onClick={() => choose()}
          >
            {m.geography_review_replace()}
          </Button>
        </div>
      ) : (
        <div
          onInput={(event) => {
            if (event.target instanceof HTMLInputElement) edit(Boolean(event.target.value.trim()));
          }}
        >
          <EntityPicker
            label={label}
            placeholder={m.geography_review_search()}
            search={searchSubjectChoices}
            src={coverSrc}
            disabled={disabled}
            onValueChange={([place]) => {
              if (place) choose(place);
            }}
          />
        </div>
      )}
    </div>
  );
}
