import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { inPeriod, periods, type Period } from '../activity';
import { dates, dayLabel } from '../format';
import type { Activity, Conversation, Observation } from './contract';

export type ReplyFilter = 'all' | 'with' | 'zero' | 'unknown';
type DateChoice = 'all' | 'current7' | 'previous7' | 'current28' | 'previous28' | 'undated';
type Filters = { query: string; date: DateChoice; reply: ReplyFilter };
type ReturnChoice = Filters & { owner: string; key: string; id: string; until: number };

const choices = new WeakMap<AnyRouter, ReturnChoice>();
const unfiltered: Filters = { query: '', date: 'all', reply: 'all' };

export function status(activity: Activity): Exclude<ReplyFilter, 'all'> {
  if (activity.state === 'withheld') return 'unknown';
  if (activity.count.value > 0) return 'with';
  return activity.count.kind === 'exact' ? 'zero' : 'unknown';
}

export function useConversationFilters(page: Observation, owner: string, current: () => boolean, results: string) {
  const router = useRouter({ warn: false });
  const label = useId();
  const { locale } = page.selection;
  const o = { locale };
  const week = periods(page.observedAt, '7');
  const month = periods(page.observedAt, '28');
  const ranges = {
    current7: week.current,
    previous7: week.previous,
    current28: month.current,
    previous28: month.previous,
  };
  function matches(item: Conversation, date: DateChoice) {
    if (date === 'all') return true;
    if (date === 'undated') return !item.publishedAt;
    return !!item.publishedAt && inPeriod(item.publishedAt, ranges[date]);
  }

  function matchesTitle(item: Conversation, query: string) {
    return (
      !query ||
      (item.title?.trim() || m.threads_untitled({}, o))
        .toLocaleLowerCase(locale)
        .includes(query.toLocaleLowerCase(locale))
    );
  }

  // Restore only when the freshly admitted row is still visible under the original filters.
  const [filters, choose] = useState<Filters>(() => {
    const prior = router && choices.get(router);
    if (!prior || prior.owner !== owner || prior.key !== router.history.location.state.__TSR_key) return unfiltered;
    const item = page.items.find((row) => row.id === prior.id);
    if (!item || (prior.date !== 'all' && prior.until !== week.current.until) || !matches(item, prior.date))
      return unfiltered;
    return {
      query: matchesTitle(item, prior.query) ? prior.query : '',
      date: prior.date,
      reply: status(item.activity) === prior.reply ? prior.reply : 'all',
    };
  });
  useLayoutEffect(() => {
    if (router) choices.delete(router);
  }, [router]);
  const preset = useMemo(
    () => ({
      isCurrent: current,
      list: {
        label: m.rwcreatorreply_find({}, { locale }),
        scopeLabel: m.sort_page({}, { locale }),
        placeholder: m.thread_title_label({}, { locale }),
        query: filters.query,
        maxLength: 1024,
        onSubmit(query: string) {
          if (current()) choose((previous) => ({ ...previous, query }));
        },
      },
    }),
    [locale, current, filters.query],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const dated = page.items.some((row) => !!row.publishedAt);
  const undated = page.items.some((row) => !row.publishedAt);
  const date = !dated || (filters.date === 'undated' && !undated) ? 'all' : filters.date;
  if (date !== filters.date) choose({ ...filters, date });

  function remember(id: string) {
    if (!router || !current()) return;
    const key = router.history.location.state.__TSR_key;
    if (key && key === router.state.resolvedLocation?.state.__TSR_key)
      choices.set(router, { owner, key, id, ...filters, until: week.current.until });
  }

  const range: Period | null = date === 'all' || date === 'undated' ? null : ranges[date];
  const options: [DateChoice, string][] = [
    ['all', m.rwcreatedate_all({}, o)],
    ['current7', m.rw_activity_recent({}, o) + ' · ' + dayLabel(7)],
    ['previous7', m.rw_insights_previous({}, o) + ' · ' + dayLabel(7)],
    ['current28', m.rw_activity_recent({}, o) + ' · ' + dayLabel(28)],
    ['previous28', m.rw_insights_previous({}, o) + ' · ' + dayLabel(28)],
  ];
  if (undated) options.push(['undated', m.rwcreatedate_unknown({}, o)]);

  return {
    find: !inHeader && (
      <form
        className="mb-3 flex items-center gap-2"
        role="search"
        aria-label={preset.list.label}
        onSubmit={(event) => {
          event.preventDefault();
          preset.list.onSubmit(String(new FormData(event.currentTarget).get('title') ?? '').trim());
        }}
      >
        <Input
          key={filters.query}
          type="search"
          name="title"
          defaultValue={filters.query}
          autoComplete="off"
          aria-label={preset.list.label}
          placeholder={preset.list.label}
          maxLength={preset.list.maxLength}
        />
        <Button type="submit">{m.search_submit({}, o)}</Button>
      </form>
    ),
    filter: filters.reply,
    remember,
    includes: (row: Conversation) => matches(row, date) && matchesTitle(row, filters.query),
    reset: () => choose(unfiltered),
    select: (reply: ReplyFilter) => choose({ ...filters, date, reply }),
    control: dated && (
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <FieldLabel htmlFor={label}>{m.rwcreatedate_filter({}, o)}</FieldLabel>
        <NativeSelect
          id={label}
          aria-controls={results}
          value={date}
          className="w-fit max-w-full"
          onChange={(event) => {
            const option = options.find(([value]) => value === event.currentTarget.value);
            if (current() && option) choose({ ...filters, date: option[0] });
          }}
        >
          {options.map(([value, name]) => (
            <NativeSelectOption key={value} value={value}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {range && (
          <div className="grid min-w-0 basis-full gap-0.5 text-sm" role="status">
            <span className="font-medium tabular-nums">{dates(range, locale)} UTC</span>
            <span className="text-muted-foreground">{m.rwcreatedate_scope({}, o)}</span>
          </div>
        )}
      </div>
    ),
  };
}
