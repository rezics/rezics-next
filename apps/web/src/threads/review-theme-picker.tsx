import { REVIEW_TAG_LIMIT } from '@rezics/composition';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, X } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import { mapPicker } from '../search/picker-suggestions';
import { contentSubjectSearch } from './content-subject-search';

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
  const search = mapPicker(contentSubjectSearch('skos:Concept'), (items) =>
    items.filter((hit) => !value.some((item) => item.id === hit.id)),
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
      className="min-w-0 max-w-md space-y-2 text-sm [&_[role=combobox]]:scroll-mb-32"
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
        src={null}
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
    <Menu
      title={m.review_themes()}
      trigger={
        <Button
          type="button"
          variant="ghost"
          data-slot="review-theme-edit"
          className="ui-control h-auto min-h-11 min-w-0 max-w-full flex-wrap gap-x-2 gap-y-1 px-1 whitespace-normal"
          disabled={disabled}
        >
          {m.review_themes()}
          <ChevronDown aria-hidden className="size-4" />
          {!!value.length && (
            <span className="min-w-0 truncate font-normal text-muted-foreground">
              {value.map((item) => item.name).join(' · ')}
            </span>
          )}
          {!!automatic?.length && (
            <span className="min-w-0 truncate font-normal text-muted-foreground">
              {m.review_theme_automatic()} · {automatic.map((item) => item.name).join(' · ')}
            </span>
          )}
        </Button>
      }
      content={controls}
    />
  );
}
