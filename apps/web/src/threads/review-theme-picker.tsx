import { REVIEW_TAG_LIMIT } from '@rezics/composition';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, X } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { searchContentSubjects } from './content-subject-search';

export type ThemeChoice = { id: string; name: string };

/** Only the author's set is submitted. Automatic attribution belongs to the saved opening. */
export function ReviewThemePicker({
  value,
  automatic,
  disabled,
  onChange,
}: {
  value: ThemeChoice[];
  automatic?: ThemeChoice[];
  disabled: boolean;
  onChange: (items: ThemeChoice[]) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  // Keep the focused field and the first inline choice together when the phone keyboard opens.
  const revealSearch = useCallback(() => {
    root.current?.querySelector('input:focus')?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', revealSearch);
    return () => viewport?.removeEventListener('resize', revealSearch);
  }, [revealSearch]);
  const search = useCallback(
    async (text: string, signal: AbortSignal) => {
      const results = await searchContentSubjects(text, signal, 'skos:Concept');
      return results.filter((hit) => !value.some((item) => item.id === hit.id));
    },
    [value],
  );
  const update = (items: ThemeChoice[]) => {
    if (disabled) return;
    onChange(items);
    requestAnimationFrame(() => {
      const group = root.current;
      if (!group || (document.activeElement !== document.body && !group.contains(document.activeElement))) return;
      const next =
        group.querySelector<HTMLElement>('[role="combobox"]:not(:disabled)') ??
        group.querySelector<HTMLElement>('button:not(:disabled)');
      next?.focus({ preventScroll: true });
    });
  };
  const label = m.review_theme_choose({ limit: REVIEW_TAG_LIMIT });
  const controls = (
    <div
      ref={root}
      data-slot="review-theme-picker"
      role="group"
      aria-label={label}
      className="min-w-0 space-y-2 py-3 text-sm [&_[role=combobox]]:scroll-mt-24 [&_[role=combobox]]:scroll-mb-[calc(var(--bottom-nav-height,0px)+15rem)]"
      onFocus={revealSearch}
    >
      {(automatic || !!value.length) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <span className="font-medium">{m.review_theme_mine()}</span>
          {!!value.length && (
            <Button
              type="button"
              variant="link"
              size="sm"
              disabled={disabled}
              className="px-0 ui-touch-target"
              onClick={() => update([])}
            >
              {m.review_theme_clear_mine()}
            </Button>
          )}
        </div>
      )}
      <EntityPicker
        key={JSON.stringify(value.map((item) => item.id))}
        label={label}
        inlineResults
        multiple
        value={[]}
        search={search}
        placeholder={m.review_themes()}
        src={coverSrc}
        disabled={disabled || value.length >= REVIEW_TAG_LIMIT}
        onValueChange={(items) => {
          const choice = items[0];
          if (!choice || value.length >= REVIEW_TAG_LIMIT || value.some((item) => item.id === choice.id)) return;
          update([...value, { id: choice.id, name: choice.title }]);
        }}
      />
      <div aria-live="polite" className="flex flex-wrap items-center gap-2 empty:hidden">
        {value.map(({ id, name }) => (
          <Button
            type="button"
            key={id}
            disabled={disabled}
            variant="secondary"
            size="sm"
            className="ui-touch-target h-auto max-w-full whitespace-normal py-1.5"
            aria-label={m.review_theme_remove_mine({ name })}
            onClick={() => update(value.filter((item) => item.id !== id))}
          >
            <bdi className="wrap-anywhere">{name}</bdi>
            <X aria-hidden="true" />
          </Button>
        ))}
      </div>
      {!!automatic?.length && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-muted-foreground">{m.review_theme_automatic()}</span>
          {automatic.map(({ id, name }) => (
            <bdi key={id} className="wrap-anywhere">
              {name}
            </bdi>
          ))}
        </p>
      )}
      <p className="text-muted-foreground">{m.review_theme_from_text()}</p>
    </div>
  );
  return (
    <details
      className="group min-w-0 max-w-full text-sm open:basis-full"
      data-slot="review-theme-edit"
      inert={disabled}
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.open
        )
          return;
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary className="flex min-h-11 min-w-0 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
        <span className="font-medium group-open:hidden">{m.review_themes()}</span>
        <span className="hidden font-medium group-open:inline">{label}</span>
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
        {!!value.length && (
          <span className="min-w-0 truncate text-muted-foreground group-open:hidden">
            {value.map((item) => item.name).join(' · ')}
          </span>
        )}
        {!!automatic?.length && (
          <span className="min-w-0 truncate text-muted-foreground group-open:hidden">
            {m.review_theme_automatic()} · {automatic.map((item) => item.name).join(' · ')}
          </span>
        )}
      </summary>
      {controls}
    </details>
  );
}
