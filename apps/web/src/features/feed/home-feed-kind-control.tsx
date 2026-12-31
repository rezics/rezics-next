import * as SharedSelect from '@rezics/ui/shadcn/select';
import { useContext, useDeferredValue, useId, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { DefinitionMeaning } from '../catalogue/definition-meaning';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { HomeFilterDialogContext } from './home-feed-controls';
import { homeKindChoice, type createHomeKindChoices, type HomeKindChoice } from '../pages/home-feed-kinds';

type Choices = ReturnType<typeof createHomeKindChoices>;
export function HomeFeedKindControl({
  choices,
  snapshot,
  locale,
  onSelect,
}: {
  choices: Choices;
  snapshot: ReturnType<Choices['snapshot']>;
  locale: string;
  onSelect: (choice: HomeKindChoice | undefined) => void;
}) {
  const id = useId();
  const field = useRef<HTMLButtonElement>(null);
  const dialog = useContext(HomeFilterDialogContext);
  const options = { locale: locale as Locale };
  const values = snapshot.kinds?.values.map((kind) => homeKindChoice(kind, locale)) ?? [];
  const selected = snapshot.selected;
  // Let Select receive the new value before removing a retained option from its registry.
  const deferredSelection = useDeferredValue(selected);
  const retained = [selected, deferredSelection].find(
    (choice) => choice && !values.some((kind) => kind.id === choice.id),
  );
  const visibleKinds = retained ? [retained, ...values] : values;
  const messages = {
    loading: m.home_kinds_loading,
    unavailable: m.home_kinds_unavailable,
    'not-ready': m.discovery_not_ready,
    preparing: m.discovery_preparing,
    closed: m.discovery_closed,
    restart: m.discovery_restart,
    invalid: m.discovery_invalid,
    unsupported: m.discovery_unsupported,
    denied: m.discovery_denied,
  };
  const failure = snapshot.status !== 'idle' && snapshot.status !== 'ready' && snapshot.status !== 'loading';
  async function load(button: HTMLButtonElement, cursor?: string) {
    const focused = button.matches(':focus');
    await choices.load(cursor);
    const { status, kinds } = choices.snapshot();
    const active = button.ownerDocument.activeElement;
    if (
      focused &&
      status === 'ready' &&
      (!cursor || !kinds?.next) &&
      (active === button || active === button.ownerDocument.body)
    )
      field.current?.focus();
  }
  return (
    <section
      className="space-y-2"
      aria-label={m.home_kind_label({}, options)}
      aria-busy={snapshot.status === 'loading'}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Label className="me-auto" htmlFor={id}>
          {m.home_kind_label({}, options)}
        </Label>
        <SharedSelect.Select
          value={selected?.id ?? null}
          onOpenChange={(open) => {
            if (open && choices.snapshot().status === 'idle') void choices.load();
          }}
          items={[
            { value: null, label: m.home_kind_all({}, options) },
            ...visibleKinds.map((kind) => ({
              value: kind.id,
              label: kind.text || m.home_kind_unnamed({}, options),
            })),
          ]}
          onValueChange={(value) => {
            if (value === null) onSelect(undefined);
            else {
              const choice = visibleKinds.find((kind) => kind.id === value);
              if (choice) onSelect(choice);
            }
          }}
        >
          <SharedSelect.SelectTrigger
            ref={field}
            id={id}
            aria-describedby={selected?.description ? `${id}-meaning` : undefined}
            className="min-w-0 max-w-full sm:max-w-[75%]"
          >
            <SharedSelect.SelectValue />
          </SharedSelect.SelectTrigger>
          <SharedSelect.SelectContent
            portalContainer={dialog}
            className="[&_[data-slot=select-item]>span:first-child]:min-w-0 [&_[data-slot=select-item]>span:first-child]:whitespace-normal [&_[data-slot=select-item]>span:first-child]:wrap-anywhere"
          >
            {snapshot.status === 'loading' && (
              <p className="px-3 py-2 text-sm text-muted-foreground">{m.home_kinds_loading({}, options)}</p>
            )}
            <SharedSelect.SelectGroup>
              <SharedSelect.SelectItem value={null}>{m.home_kind_all({}, options)}</SharedSelect.SelectItem>
              {visibleKinds.map((kind) => (
                <SharedSelect.SelectItem key={kind.id} value={kind.id} lang={kind.lang}>
                  {kind.text || m.home_kind_unnamed({}, options)}
                </SharedSelect.SelectItem>
              ))}
            </SharedSelect.SelectGroup>
          </SharedSelect.SelectContent>
        </SharedSelect.Select>
        {snapshot.laterPage && snapshot.status !== 'restart' && (
          <Button
            className="ui-control"
            variant="outline"
            focusableWhenDisabled={snapshot.status === 'loading'}
            disabled={snapshot.status === 'loading'}
            onClick={(event) => void load(event.currentTarget)}
          >
            {m.library_collections_first_page({}, options)}
          </Button>
        )}
        {(failure || snapshot.kinds?.next) && (
          <Button
            className="ui-control"
            variant="outline"
            focusableWhenDisabled={snapshot.status === 'loading'}
            disabled={snapshot.status === 'loading'}
            onClick={(event) =>
              void load(event.currentTarget, failure ? choices.retryCursor() : (snapshot.kinds?.next ?? undefined))
            }
          >
            {snapshot.status === 'restart'
              ? m.library_collections_first_page({}, options)
              : failure
                ? m.home_kinds_retry({}, options)
                : m.home_kinds_next({}, options)}
          </Button>
        )}
      </div>
      {selected?.description && (
        <p id={`${id}-meaning`} className="max-w-prose text-sm text-muted-foreground">
          <DefinitionMeaning text={selected.description} language={selected.descriptionLang} locale={locale} />
        </p>
      )}
      {snapshot.status !== 'idle' && snapshot.status !== 'ready' ? (
        <p role={failure ? 'alert' : 'status'} className="text-sm text-muted-foreground">
          {messages[snapshot.status]({}, options)}
        </p>
      ) : null}
      {snapshot.status === 'ready' && snapshot.kinds?.values.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.home_kinds_empty({}, options)}
        </p>
      ) : null}
    </section>
  );
}
