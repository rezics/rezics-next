import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import { useId, useRef, useState } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { followCountsSearch, type FollowCountTarget } from './private-follow-counts';

const uuidPattern = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}';
const recoveryLinkClass = cn(
  buttonVariants({ variant: 'link' }),
  'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring px-0',
);
const wrapAction =
  'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function FollowCountContextRecovery() {
  const destination = `/${getLocale()}/library/follow-counts`;
  const id = useId();
  const typeTrigger = useRef<HTMLButtonElement>(null);
  const resourceId = useRef<HTMLInputElement>(null);
  const [issue, setIssue] = useState<'type' | 'id' | null>(null);
  const contextTypeOptions = [
    { value: null, label: m.library_follow_count_context_select_type(), disabled: true },
    { value: 'subject', label: m.library_follow_count_context_subject() },
    { value: 'collection', label: m.library_follow_count_context_collection() },
    { value: 'realm', label: m.library_following_kind_realm() },
  ] satisfies { value: FollowCountTarget['targetType'] | null; label: string; disabled?: boolean }[];

  function validate(form: HTMLFormElement) {
    const fields = new FormData(form);
    const targetType = fields.get('targetType');
    if (!targetType || !contextTypeOptions.some(({ value }) => value === targetType)) {
      setIssue('type');
      typeTrigger.current?.focus();
      return false;
    }
    if (followCountsSearch(Object.fromEntries(fields)).invalidContext) {
      setIssue('id');
      resourceId.current?.focus();
      return false;
    }
    return true;
  }

  return (
    <form
      action={destination}
      method="get"
      autoComplete="off"
      className="min-w-0 max-w-xl space-y-4"
      onInvalidCapture={(event) => {
        // The Select's required form input is hidden. Direct correction to its visible trigger first.
        event.preventDefault();
        validate(event.currentTarget);
      }}
      onSubmit={(event) => {
        if (!validate(event.currentTarget)) event.preventDefault();
      }}
    >
      <div>
        <p role="status">{m.library_follow_counts_invalid_context()}</p>
        <a href={destination} className={recoveryLinkClass}>
          {m.library_follow_count_context_clear()}
        </a>
      </div>
      <h3 className="text-base font-semibold">{m.library_follow_count_context_heading()}</h3>
      <Field className="gap-2">
        <FieldLabel id={`${id}-type-label`} htmlFor={`${id}-type`}>
          {m.library_follow_count_context_type_label()}
        </FieldLabel>
        <Select<string, false>
          items={contextTypeOptions}
          name="targetType"
          required
          defaultValue={null}
          onValueChange={() => {
            if (issue === 'type') setIssue(null);
          }}
        >
          <SelectTrigger
            ref={typeTrigger}
            id={`${id}-type`}
            aria-labelledby={`${id}-type-label`}
            aria-invalid={issue === 'type'}
            aria-describedby={issue === 'type' ? `${id}-type-error` : undefined}
            className={cn(wrapAction, 'w-full data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {contextTypeOptions.map(({ value, label, ...itemProps }) => (
                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {issue === 'type' ? (
          <p role="alert" id={`${id}-type-error`} className="text-sm text-destructive">
            {m.rwcountfix_type()}
          </p>
        ) : null}
      </Field>
      <Field className="gap-2">
        <FieldLabel htmlFor={`${id}-resource`}>{m.library_follow_count_context_id_label()}</FieldLabel>
        <Input
          ref={resourceId}
          id={`${id}-resource`}
          name="targetId"
          className="min-h-11 font-mono sm:text-sm"
          type="text"
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          pattern={uuidPattern}
          aria-invalid={issue === 'id'}
          aria-describedby={issue === 'id' ? `${id}-error ${id}-help` : `${id}-help`}
          onInput={() => {
            if (issue === 'id') setIssue(null);
          }}
        />
        {issue === 'id' ? (
          <p role="alert" id={`${id}-error`} className="text-sm text-destructive">
            {m.rwcountfix_id()}
          </p>
        ) : null}
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          {m.library_follow_count_context_id_help()}
        </p>
      </Field>
      <Button type="submit" className={wrapAction}>
        {m.library_follow_count_context_submit()}
      </Button>
    </form>
  );
}
