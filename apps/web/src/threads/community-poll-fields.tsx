import { EntityPicker } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useId, useRef } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pollSubjectLookup } from './community-poll-subject';
import {
  communityPollLabelLimit,
  communityPollMaxOptions,
  communityPollMinOptions,
  communityPollQuestionLimit,
  pollInputFromDraft,
  type CommunityPollDraft,
} from './community-poll-draft';
import { searchContentSubjects } from './content-subject-search';
import { useThreadCreationVisit } from './thread-creation-lifetime';

type DraftOption = CommunityPollDraft['options'][number];

export function CommunityPollFields({
  value,
  onChange,
  disabled,
  isEditable,
}: {
  value: CommunityPollDraft | null;
  onChange: (value: CommunityPollDraft | null) => void;
  disabled: boolean;
  isEditable: () => boolean;
}) {
  const field = useId();
  const viewerId = useThreadCreationVisit().lifetime?.accountId;
  const nextKey = useRef(0);
  const emptyChoice = (): DraftOption => ({ key: ++nextKey.current, kind: 'text', label: '' });
  const update = (next: CommunityPollDraft | null) => {
    if (!disabled && isEditable()) onChange(next);
  };
  if (value === null) {
    return (
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => update({ question: '', options: [emptyChoice(), emptyChoice()], closesAt: '' })}
      >
        {m.thread_poll_add()}
      </Button>
    );
  }
  const updateOption = (option: DraftOption) => {
    update({ ...value, options: value.options.map((row) => (row.key === option.key ? option : row)) });
  };
  return (
    <fieldset className="min-w-0 space-y-4 rounded-xl border border-border/70 bg-card p-5" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold">{m.thread_poll_heading()}</legend>
      <div className="space-y-1.5">
        <Label htmlFor={`${field}-question`}>{m.thread_poll_question()}</Label>
        <Input
          id={`${field}-question`}
          value={value.question}
          maxLength={communityPollQuestionLimit}
          onChange={(event) => update({ ...value, question: event.currentTarget.value })}
        />
      </div>
      <ol className="space-y-4">
        {value.options.map((option, index) => {
          const optionField = `${field}-option-${option.key}`;
          const number = index + 1;
          return (
            <li key={option.key} className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor={`${optionField}-kind`}>{m.thread_poll_option({ number })}</Label>
                <select
                  id={`${optionField}-kind`}
                  className="rounded-md border border-input bg-background px-2 py-1 text-sm"
                  value={option.kind}
                  onChange={(event) =>
                    updateOption(
                      event.currentTarget.value === 'text'
                        ? { key: option.key, kind: 'text', label: '' }
                        : { key: option.key, kind: 'subject', subject: null },
                    )
                  }
                >
                  <option value="text">{m.thread_poll_option_text()}</option>
                  <option value="subject">{m.thread_poll_option_subject()}</option>
                </select>
                {value.options.length > communityPollMinOptions ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={m.thread_poll_remove_option_named({ number })}
                    onClick={() => update({ ...value, options: value.options.filter((row) => row.key !== option.key) })}
                  >
                    {m.thread_poll_remove_option()}
                  </Button>
                ) : null}
              </div>
              {option.kind === 'text' ? (
                <Input
                  aria-label={m.thread_poll_option_label({ number })}
                  value={option.label}
                  maxLength={communityPollLabelLimit}
                  onChange={(event) => updateOption({ ...option, label: event.currentTarget.value })}
                />
              ) : (
                <EntityPicker
                  label={m.thread_poll_option_lookup({ number })}
                  search={async (text, signal) => {
                    if (!isEditable()) return [];
                    const lookup = pollSubjectLookup(text, window.location.origin);
                    if (lookup.kind === 'invalid') return [];
                    if (lookup.kind === 'name') {
                      const subjects = await searchContentSubjects(text, signal);
                      return isEditable() ? subjects : [];
                    }
                    const { readCommunityPollSubject } = await import('./community-poll-transport');
                    signal.throwIfAborted();
                    if (!viewerId || !isEditable()) return [];
                    const subject = await readCommunityPollSubject({
                      data: { subjectId: lookup.subjectId, viewerId, locale: getLocale() },
                      signal,
                    });
                    return isEditable() && subject ? [subject] : [];
                  }}
                  src={coverSrc}
                  value={option.subject ? [option.subject] : []}
                  disabled={disabled}
                  onValueChange={([subject]) => updateOption({ ...option, subject: subject ?? null })}
                />
              )}
            </li>
          );
        })}
      </ol>
      <div className="space-y-1.5">
        <Label htmlFor={`${field}-close-time`}>{m.thread_poll_deadline()}</Label>
        <Input
          id={`${field}-close-time`}
          type="datetime-local"
          value={value.closesAt}
          onChange={(event) => update({ ...value, closesAt: event.currentTarget.value })}
        />
      </div>
      {pollInputFromDraft(value) === null ? (
        <p className="text-sm text-muted-foreground">{m.thread_poll_complete_fields()}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={value.options.length === communityPollMaxOptions}
          onClick={() => update({ ...value, options: [...value.options, emptyChoice()] })}
        >
          {m.thread_poll_add_option()}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => update(null)}>
          {m.thread_poll_remove()}
        </Button>
      </div>
    </fieldset>
  );
}
