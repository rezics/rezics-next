import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useNavigate } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { discussionFilters, discussionQueryLimit, type DiscussionFiltersValue } from './discussion-filter-values';

type Props = {
  value: DiscussionFiltersValue;
  questionsEnabled: boolean;
  href: (next: DiscussionFiltersValue) => string;
  locale: string;
};

export function DiscussionFilters({ value, questionsEnabled, href, locale }: Props) {
  const id = useId();
  const navigate = useNavigate();
  const options = { locale: locale as Locale };
  const clear = href({});
  const listing = new URL(clear, 'https://rezics.invalid');
  const sort = listing.searchParams.get('sort');
  return (
    <form
      key={JSON.stringify([clear, value.query, value.questionStatus])}
      role="search"
      aria-label={m.board_discussion_search_label({}, options)}
      method="get"
      action={listing.pathname}
      className="flex min-w-0 flex-wrap items-end gap-2 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const next = discussionFilters({ query: data.get('query'), questionStatus: data.get('questionStatus') });
        void navigate({ href: href(next), resetScroll: false });
      }}
    >
      {sort && <input type="hidden" name="sort" value={sort} />}
      <Field className="min-w-0 flex-[2_1_16rem] gap-1.5">
        <FieldLabel htmlFor={id}>{m.board_discussion_search_label({}, options)}</FieldLabel>
        <Input
          type="search"
          name="query"
          id={id}
          defaultValue={value.query ?? ''}
          maxLength={discussionQueryLimit}
          className="pointer-coarse:min-h-11"
        />
      </Field>
      {questionsEnabled && (
        <Field className="min-w-0 flex-[1_1_14rem] gap-1.5">
          <FieldLabel htmlFor={`${id}-status`}>{m.board_question_filter({}, options)}</FieldLabel>
          <NativeSelect
            id={`${id}-status`}
            name="questionStatus"
            className="w-full max-w-full pointer-coarse:[&_select]:min-h-11"
            defaultValue={value.questionStatus ?? ''}
          >
            <NativeSelectOption value="">{m.board_discussion_all({}, options)}</NativeSelectOption>
            <NativeSelectOption value="no-public-replies">{m.board_question_no_public_replies({}, options)}</NativeSelectOption>
            <NativeSelectOption value="unaccepted">{m.board_question_unaccepted({}, options)}</NativeSelectOption>
            <NativeSelectOption value="answered">{m.board_question_answered({}, options)}</NativeSelectOption>
          </NativeSelect>
        </Field>
      )}
      <Button type="submit" className="pointer-coarse:min-h-11">
        <SearchIcon aria-hidden="true" />
        {m.search_submit({}, options)}
      </Button>
      {(value.query || value.questionStatus) && (
        <a href={clear} className={buttonVariants({ variant: 'ghost', className: 'pointer-coarse:min-h-11' })}>
          {m.board_discussion_reset({}, options)}
        </a>
      )}
    </form>
  );
}
