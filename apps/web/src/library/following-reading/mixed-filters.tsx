import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Menu } from '@rezics/ui/menu';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { FilterButton } from '@rezics/ui/filter-panel';
import { type ReactNode, useId, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { MixedDiscussion, MixedSource } from './mixed-reader';

type Rule = { exclude: string; hidePins: boolean };
export type MixedFilters = { include: string; rules: ReadonlyMap<string, Rule> };
type Source = Extract<MixedSource, { state: 'ready' | 'end' }>;
const emptyRule: Rule = { exclude: '', hidePins: false };
const control = 'ui-control';
const inputOptions = { type: 'search', autoComplete: 'off', maxLength: 128, dir: 'auto' } as const;

export function clearMixedFilters(): MixedFilters {
  return { include: '', rules: new Map() };
}

export function forgetMixedRules(value: MixedFilters, ids: readonly string[]): MixedFilters {
  if (!ids.some((id) => value.rules.has(id))) return value;
  const rules = new Map(value.rules);
  for (const id of ids) rules.delete(id);
  return { ...value, rules };
}

// Only match the two disclosed text fields. A title suffix and excerpt prefix cannot form a match.
export function mixedFilter(value: MixedFilters, locale: string) {
  const fold = (text: string) => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase(locale);
  const include = fold(value.include);
  const rules = new Map<string, Rule>();
  for (const [id, rule] of value.rules) rules.set(id, { ...rule, exclude: fold(rule.exclude) });
  return (source: string, row: MixedDiscussion) => {
    const rule = rules.get(source);
    if (row.pinned && rule?.hidePins) return false;
    if (!include && !rule?.exclude) return true;
    const title = fold(row.title ?? '');
    const preview = fold(row.excerpt);
    const matches = (text: string) => title.includes(text) || preview.includes(text);
    return (!include || matches(include)) && (!rule?.exclude || !matches(rule.exclude));
  };
}

function SourceFilter({ source, rule, change }: { source: Source; rule: Rule; change: (next: Rule) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const realm = source.title;
  return (
    <FieldSet className="min-w-0 gap-2 rounded-md border p-3">
      <FieldLegend className="max-w-full text-sm font-semibold wrap-anywhere" dir="auto">
        {m.following_mix_rule({ realm })}
      </FieldLegend>
      <Field className="gap-1">
        <FieldLabel htmlFor={id}>{m.following_mix_exclude()}</FieldLabel>
        <Input
          {...inputOptions}
          id={id}
          ref={input}
          value={rule.exclude}
          onChange={(event) => change({ ...rule, exclude: event.currentTarget.value })}
        />
      </Field>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 wrap-anywhere sm:min-h-9">
          <Checkbox
            checked={rule.hidePins}
            onCheckedChange={(checked) => change({ ...rule, hidePins: checked === true })}
          />
          {m.following_mix_hide_pins()}
        </label>
        {(rule.exclude || rule.hidePins) && (
          <Button
            type="button"
            variant="link"
            size="sm"
            aria-label={m.following_mix_clear_source({ realm })}
            className="ui-control-sm"
            onClick={() => {
              input.current?.focus();
              change(emptyRule);
            }}
          >
            {m.following_mix_clear()}
          </Button>
        )}
      </div>
    </FieldSet>
  );
}

export function MixedFilterPanel({
  value,
  orderControl,
  sources,
  change,
}: {
  value: MixedFilters;
  orderControl: ReactNode;
  sources: Source[];
  change: (next: MixedFilters) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const active = !!value.include || value.rules.size > 0;
  if (!sources.length && !active) return null;
  let count = value.include.trim() ? 1 : 0;
  for (const rule of value.rules.values()) {
    if (rule.exclude.trim()) count++;
    if (rule.hidePins) count++;
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-1">
      {orderControl}
      <Menu
        title={m.following_mix_filter()}
        closeOnNavigation
        trigger={
          <FilterButton
            ref={trigger}
            label={m.following_mix_filter()}
            count={count ? count.toLocaleString(getLocale()) : undefined}
          />
        }
        content={
          <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
            <p id={id + '-help'} className="max-w-prose text-sm text-muted-foreground">
              {m.following_mix_help()}
            </p>
            <Field className="gap-1">
              <FieldLabel htmlFor={id}>{m.following_mix_find()}</FieldLabel>
              <Input
                {...inputOptions}
                id={id}
                aria-describedby={id + '-help'}
                value={value.include}
                onChange={(event) => change({ ...value, include: event.currentTarget.value })}
              />
            </Field>
            <div className="grid min-w-0 gap-3 lg:grid-cols-2">
              {sources.map((source) => (
                <SourceFilter
                  key={source.id}
                  source={source}
                  rule={value.rules.get(source.id) ?? emptyRule}
                  change={(rule) => {
                    const rules = new Map(value.rules);
                    if (rule.exclude || rule.hidePins) rules.set(source.id, rule);
                    else rules.delete(source.id);
                    change({ ...value, rules });
                  }}
                />
              ))}
            </div>
          </div>
        }
      />
      {active && (
        <Button
          type="button"
          variant="link"
          className={control}
          onClick={() => {
            trigger.current?.focus();
            change(clearMixedFilters());
          }}
        >
          {m.following_mix_clear()}
        </Button>
      )}
    </div>
  );
}
