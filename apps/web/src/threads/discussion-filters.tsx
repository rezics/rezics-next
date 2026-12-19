import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useNavigate } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { QuestionStatus } from './question-status';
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
  const active = value.query || value.questionsOnly || value.questionStatus;
  const form = (
    <form
      key={JSON.stringify([clear, value.query, value.questionsOnly, value.questionStatus])}
      role="search"
      aria-label={m.board_discussion_search_label({}, options)}
      method="get"
      action={listing.pathname}
      className="flex min-w-0 basis-full flex-wrap items-end gap-2 py-1"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const questionsOnly = data.getAll('questionsOnly');
        const next = discussionFilters({
          query: data.get('query'),
          questionsOnly: questionsOnly.length === 1 ? questionsOnly[0] : undefined,
          questionStatus: data.get('questionStatus'),
        });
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
        />
      </Field>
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
      {questionsEnabled ? (
        <Field className="min-w-0 flex-[1_1_14rem] gap-1.5">
          <FieldLabel htmlFor={`${id}-status`}>{m.board_question_filter({}, options)}</FieldLabel>
          <NativeSelect
            id={`${id}-status`}
            name="questionStatus"
            className="w-full max-w-full"
            defaultValue={value.questionStatus ?? ''}
          >
            <NativeSelectOption value="">{m.board_discussion_any_status({}, options)}</NativeSelectOption>
            <NativeSelectOption value="no-public-replies">{m.board_question_no_public_replies({}, options)}</NativeSelectOption>
            <NativeSelectOption value="unaccepted">{m.board_question_unaccepted({}, options)}</NativeSelectOption>
            <NativeSelectOption value="answered">{m.board_question_answered({}, options)}</NativeSelectOption>
          </NativeSelect>
        </Field>
      ) : value.questionStatus ? (
        <div className="flex min-h-9 min-w-0 items-center">
          <input type="hidden" name="questionStatus" value={value.questionStatus} />
          <QuestionStatus status={value.questionStatus} />
        </div>
      ) : null}
      <Button type="submit" className="ui-control">
        <SearchIcon aria-hidden="true" />
        {m.search_submit({}, options)}
      </Button>
      {active && (
        <a href={clear} className={buttonVariants({ variant: 'ghost', className: 'ui-control' })}>
          {m.board_discussion_reset({}, options)}
        </a>
      )}
    </form>
  );
  // A returned search always shows its scope and reset, even before hydration.
  if (active) return form;
  return <NativeDisclosure label={m.board_discussion_find({}, options)}>{form}</NativeDisclosure>;
}
