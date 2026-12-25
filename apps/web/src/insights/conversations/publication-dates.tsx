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
import type { PageChoice, ReplyFilter, DateChoice } from './frontier';
type ReturnChoice = PageChoice & { owner: string; key: string; id: string };

const choices = new WeakMap<AnyRouter, ReturnChoice>();
const unfiltered = { query: '', date: 'all', reply: 'all', recent: false } as const;

export function status(activity: Activity): Exclude<ReplyFilter, 'all'> {
  if (activity.state === 'withheld') return 'unknown';
  if (activity.count.value > 0) return 'with';
  return activity.count.kind === 'exact' ? 'zero' : 'unknown';
}

export function useConversationFilters(
  page: Observation,
  owner: string,
  current: () => boolean,
  results: string,
  retained: PageChoice | undefined,
) {
  const router = useRouter({ warn: false });
  const label = useId();
  const { locale } = page.selection;
  const o = { locale };
  const week = periods(page.observedAt, '7');
  const month = periods(page.observedAt, '28');
  const until = week.current.until;
  const ranges = {
    today: { from: until, until: Date.parse(page.observedAt) + 1 },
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

  // Only a validated page move can supply retained filters. When coming back from a thread,
  // retire just the choices that would hide that exact opening.
  const [filters, choose] = useState<PageChoice>(() => {
    const prior = router && choices.get(router);
    if (!prior || prior.owner !== owner || prior.key !== router.history.location.state.__TSR_key)
      return retained ?? { ...unfiltered, until };
    const item = page.items.find((row) => row.id === prior.id);
    if (!item) return { ...unfiltered, until };
    return {
      query: matchesTitle(item, prior.query) ? prior.query : '',
      date: matches(item, prior.date) ? prior.date : 'all',
      recent: prior.recent,
      reply: status(item.activity) === prior.reply ? prior.reply : 'all',
      until: prior.until,
    };
  });
  if (filters.until !== until) choose({ ...filters, date: filters.date === 'undated' ? 'undated' : 'all', until });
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
          if (current()) choose((previous) => ({ ...previous, query: query.trim() }));
        },
      },
    }),
    [locale, current, filters.query],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const dated = page.items.some((row) => !!row.publishedAt);
  const undated = page.items.some((row) => !row.publishedAt);
  const { date } = filters;

  function remember(id: string) {
    if (!router || !current()) return;
    const key = router.history.location.state.__TSR_key;
    if (key && key === router.state.resolvedLocation?.state.__TSR_key)
      choices.set(router, { owner, key, id, ...filters });
  }

  const range: Period | null = date === 'all' || date === 'undated' ? null : ranges[date];
  const options: [DateChoice, string][] = [
    ['all', m.rwcreatedate_all({}, o)],
    ['today', m.rwcreatorreply_today({}, o)],
    ['current7', m.rw_activity_recent({}, o) + ' · ' + dayLabel(7)],
    ['previous7', m.rw_insights_previous({}, o) + ' · ' + dayLabel(7)],
    ['current28', m.rw_activity_recent({}, o) + ' · ' + dayLabel(28)],
    ['previous28', m.rw_insights_previous({}, o) + ' · ' + dayLabel(28)],
  ];
  if (undated || date === 'undated') options.push(['undated', m.rwcreatedate_unknown({}, o)]);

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
    filters,
    toggleRecent: () => choose({ ...filters, recent: !filters.recent }),
    remember,
    includes: (row: Conversation) => matches(row, date) && matchesTitle(row, filters.query),
    reset: () => choose({ ...unfiltered, until }),
    select: (reply: ReplyFilter) => choose({ ...filters, date, reply }),
    control: (dated || date !== 'all') && (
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
        {range && date !== 'today' && (
          <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 text-sm" role="status">
            <span className="font-medium tabular-nums">{dates(range, locale)} UTC</span>
            <span className="text-muted-foreground">{m.rwcreatedate_scope({}, o)}</span>
          </div>
        )}
      </div>
    ),
  };
}
