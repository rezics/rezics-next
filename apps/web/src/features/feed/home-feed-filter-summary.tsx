import { useId, useLayoutEffect, useRef, type RefObject } from 'react';
import { X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

/** Presentation and actions supplied by the selection owner; labels are never parsed as state. */
export type HomeFeedFilterSummary = {
  key: 'kind' | 'realm' | 'question';
  label: string;
  value: string;
  lang?: string | undefined;
  description?: string | undefined;
  descriptionLang?: string | undefined;
  state?: string | undefined;
  recovery?: { label: string; busy: boolean; run: () => void } | undefined;
  onRemove: () => void;
};

export function HomeFeedFilterSummary({
  selections,
  locale,
  onClear,
  fallback,
  editing = false,
}: {
  selections: readonly HomeFeedFilterSummary[];
  locale: string;
  onClear?: (() => void) | undefined;
  fallback: RefObject<HTMLButtonElement | null>;
  editing?: boolean;
}) {
  const options = { locale: locale as Locale };
  const summaryId = useId();
  const container = useRef<HTMLDivElement>(null);
  const removing = useRef<number | null>(null);
  // Removing a focused chip keeps keyboard focus in this summary, or on its surface control.
  useLayoutEffect(() => {
    if (removing.current === null) return;
    const buttons = container.current?.querySelectorAll<HTMLButtonElement>('[data-home-filter-remove]');
    const next = buttons?.[Math.min(removing.current, (buttons?.length ?? 0) - 1)];
    removing.current = null;
    (next ?? fallback.current)?.focus();
  }, [selections, fallback]);
  return (
    <div ref={container} className="flex min-w-0 flex-wrap items-center gap-2" data-home-filter-summary>
      <ul aria-label={m.refinement_selected({}, options)} className="flex min-w-0 flex-wrap gap-2">
        {selections.map((selection, index) => (
          <li
            key={selection.key}
            className={`relative min-h-8 max-w-full min-w-0 rounded-lg bg-muted ${selection.recovery ? '' : 'hover:bg-accent'}`}
          >
            <div className="min-w-0 px-3 py-1.5 pe-9 text-sm font-medium [overflow-wrap:anywhere]">
              <span className="text-muted-foreground">{selection.label}: </span>
              <bdi lang={selection.lang}>{selection.value}</bdi>
              {selection.description || selection.state ? (
                <div
                  id={`${summaryId}-${selection.key}`}
                  className="space-y-1 text-xs font-normal text-muted-foreground"
                >
                  {selection.description ? (
                    <p className="sr-only" lang={selection.descriptionLang}>
                      {selection.description}
                    </p>
                  ) : null}
                  {selection.state ? (
                    <p className={editing && selection.recovery ? 'sr-only' : undefined}>{selection.state}</p>
                  ) : null}
                </div>
              ) : null}
              {!editing && selection.recovery && (
                <Button
                  type="button"
                  className="mt-2 ui-control aria-disabled:opacity-50"
                  size="sm"
                  variant="outline"
                  aria-disabled={selection.recovery.busy}
                  aria-describedby={`${summaryId}-${selection.key}`}
                  onClick={() => {
                    if (!selection.recovery || selection.recovery.busy) return;
                    fallback.current?.focus({ preventScroll: true });
                    selection.recovery.run();
                  }}
                >
                  {selection.recovery.label}
                </Button>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              className={
                selection.recovery
                  ? 'ui-control absolute end-0 top-0 rounded-lg px-2'
                  : 'ui-control absolute inset-0 h-full w-full items-center justify-end rounded-lg px-2 hover:bg-transparent'
              }
              aria-label={m.refinement_remove({ value: selection.value }, options)}
              aria-describedby={selection.description || selection.state ? `${summaryId}-${selection.key}` : undefined}
              data-home-filter-remove={selection.key}
              onClick={(event) => {
                if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
                  if (selections.length === 1) fallback.current?.focus();
                  else removing.current = index;
                }
                selection.onRemove();
              }}
            >
              <X aria-hidden className="size-4 shrink-0" />
            </Button>
          </li>
        ))}
      </ul>
      {onClear ? (
        <Button
          type="button"
          variant="ghost"
          className="ui-control"
          onClick={() => {
            fallback.current?.focus();
            onClear();
          }}
        >
          {m.refinement_clear({}, options)}
        </Button>
      ) : null}
    </div>
  );
}
