import { ChevronDown } from 'lucide-react';
import { FilterButton } from '@rezics/ui/filter-panel';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Menu } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useRouter } from '@tanstack/react-router';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { QuestionStatus } from './question-status';
import {
  canSearchBoardReplies,
  discussionFilters,
  discussionQueryLimit,
  type DiscussionFiltersValue,
} from './discussion-filter-values';

type Props = {
  value: DiscussionFiltersValue;
  answersEnabled: boolean;
  href: (next: DiscussionFiltersValue) => string;
  locale: string;
  origin: { key: string; isCurrent(): boolean } | undefined;
};

export function DiscussionFilters({ value, answersEnabled, href, locale, origin }: Props) {
  const id = useId();
  const router = useRouter();
  const options = { locale: locale as Locale };
  const label = m.board_discussion_search_label({}, options);
  const scopeLabel = useIsMobile()
    ? m.board_discussion_search_compact({}, options)
    : m.board_discussion_search_scope({}, options);
  const hint = canSearchBoardReplies(value) ? m.board_discussion_search_hint({}, options) : m.rcm_search({}, options);
  const visit = origin?.key;
  // The route supplies fresh callbacks on each render. Register once per admitted window.
  const latest = useRef({ origin, href, value });
  useLayoutEffect(() => {
    latest.current = { origin, href, value };
  });
  const preset = useMemo(() => {
    if (!visit) return null;
    const isCurrent = () => latest.current.origin?.key === visit && latest.current.origin.isCurrent();
    return {
      isCurrent,
      list: {
        label,
        scopeLabel,
        placeholder: label,
        matchControl: (
          <span className="min-w-0 flex-1 basis-40 px-2 text-sm text-muted-foreground wrap-anywhere">{hint}</span>
        ),
        query: value.query ?? '',
        maxLength: discussionQueryLimit,
        onSubmit(query: string) {
          if (!isCurrent()) return;
          const { href, value } = latest.current;
          void router.navigate({ href: href(discussionFilters({ ...value, query })), resetScroll: false });
        },
      },
    };
  }, [visit, router, label, scopeLabel, hint, value.query]);
  const mounted = useRegisterHeaderSearchPreset(preset);
  const clear = href(mounted ? discussionFilters({ query: value.query }) : {});
  const listing = new URL(clear, 'https://rezics.invalid');
  const sort = listing.searchParams.get('sort');
  const count = [value.questionsOnly, value.replyStatus].filter(Boolean).length;
  const active = (!mounted && value.query) || count > 0;
  const form = (close?: () => void) => (
    <form
      key={JSON.stringify([clear, value.query, value.questionsOnly, value.replyStatus, answersEnabled])}
      role={mounted ? 'group' : 'search'}
      aria-label={mounted ? m.search_filters({}, options) : label}
      method="get"
      action={listing.pathname}
      className="flex min-w-0 max-w-sm flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const questionsOnly = data.getAll('questionsOnly');
        const next = discussionFilters({
          query: data.get('query'),
          questionsOnly: questionsOnly.length === 1 ? questionsOnly[0] : undefined,
          replyStatus: data.get('replyStatus'),
        });
        close?.();
        void router.navigate({ href: href(next), resetScroll: false });
      }}
    >
      {sort && <input type="hidden" name="sort" value={sort} />}
      {mounted ? (
        <input type="hidden" name="query" value={value.query ?? ''} />
      ) : (
        <Field className="min-w-0 flex-[2_1_16rem] gap-1.5">
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input type="search" name="query" id={id} defaultValue={value.query ?? ''} maxLength={discussionQueryLimit} />
        </Field>
      )}
      <ReplyFilters id={id} value={value} answersEnabled={answersEnabled} locale={locale} />
      <Button type="submit" className="ui-control">
        {mounted ? m.search_apply({}, options) : m.search_submit({}, options)}
      </Button>
      {active && (
        <a
          href={clear}
          onClick={(event) => {
            if (
              event.defaultPrevented ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            void router.navigate({ href: clear, resetScroll: false });
          }}
          className={buttonVariants({ variant: 'ghost', className: 'ui-control' })}
        >
          {m.board_discussion_reset({}, options)}
        </a>
      )}
    </form>
  );
  return (
    <>
      {mounted && value.query && (
        <p className="order-last line-clamp-2 min-w-0 basis-full wrap-anywhere text-sm text-muted-foreground sm:hidden">
          {label} · <bdi className="font-medium text-foreground">{value.query}</bdi>
        </p>
      )}
      {active && !mounted ? (
        form()
      ) : (
        <Menu
          key={JSON.stringify([clear, value.questionsOnly, value.replyStatus])}
          title={mounted ? m.search_filters({}, options) : m.board_discussion_find({}, options)}
          closeOnNavigation
          trigger={
            mounted ? (
              <FilterButton
                label={m.search_filters({}, options)}
                count={count ? count.toLocaleString(locale) : undefined}
              />
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="ui-control h-auto max-w-full flex-wrap gap-x-2 px-0 whitespace-normal"
              >
                {m.board_discussion_find({}, options)}
                <ChevronDown aria-hidden className="size-4" />
              </Button>
            )
          }
          content={form}
        />
      )}
      {mounted && count > 0 && (
        <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
          {value.questionsOnly && <span>{m.board_discussion_questions_only({}, options)}</span>}
          {value.replyStatus && <QuestionStatus status={value.replyStatus} answersEnabled={answersEnabled} />}
        </span>
      )}
    </>
  );
}

function ReplyFilters({
  id,
  value,
  answersEnabled,
  locale,
}: Pick<Props, 'value' | 'answersEnabled' | 'locale'> & { id: string }) {
  const options = { locale: locale as Locale };
  return (
    <>
      <Field orientation="horizontal" className="w-auto max-w-full gap-2 px-1">
        <Checkbox
          id={`${id}-questions`}
          name="questionsOnly"
          value="yes"
          defaultChecked={value.questionsOnly === 'yes'}
        />
        <FieldLabel htmlFor={`${id}-questions`} className="min-h-9 cursor-pointer items-center pointer-coarse:min-h-11">
          {m.board_discussion_questions_only({}, options)}
        </FieldLabel>
      </Field>
      <Field className="min-w-0 flex-[1_1_14rem] gap-1.5">
        <FieldLabel htmlFor={`${id}-status`}>{m.board_question_filter({}, options)}</FieldLabel>
        <ChoiceField
          id={`${id}-status`}
          name="replyStatus"
          defaultValue={value.replyStatus ?? ''}
          items={[
            { value: '', label: m.board_discussion_any_status({}, options) },
            { value: 'no-replies', label: m.discussion_no_replies({}, options) },
            {
              value: 'unaccepted',
              label: answersEnabled ? m.discussion_with_replies({}, options) : m.board_visible_replies({}, options),
            },
            ...(answersEnabled || value.replyStatus === 'answered'
              ? [{ value: 'answered', label: m.board_question_answered({}, options) }]
              : []),
          ]}
        />
      </Field>
    </>
  );
}
