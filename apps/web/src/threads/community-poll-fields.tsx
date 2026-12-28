import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker } from '@rezics/ui/entity-picker';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useId, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { classifySubjectInput } from '../subject/pasted-reference';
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

function hasChoice(option: DraftOption) {
  return option.kind === 'text' ? option.label.trim() !== '' : option.subject !== null;
}

type DiscardRequest = {
  draft: CommunityPollDraft;
  visit: ReturnType<typeof useThreadCreationVisit>;
  next: CommunityPollDraft | null;
  action: string;
  description: string;
};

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
  const visit = useThreadCreationVisit();
  const viewerId = visit.lifetime?.accountId;
  const cancel = useRef<HTMLButtonElement>(null);
  const [discard, setDiscard] = useState<DiscardRequest | null>(null);
  if (
    discard &&
    (disabled ||
      discard.draft !== value ||
      discard.visit.lifetime !== visit.lifetime ||
      discard.visit.ticket !== visit.ticket)
  ) {
    setDiscard(null);
  }
  const nextKey = useRef(0);
  const emptyChoice = (): DraftOption => {
    // A reconnected editor can already have keyed options.
    nextKey.current = Math.max(nextKey.current, ...(value?.options.map((row) => row.key) ?? [])) + 1;
    return { key: nextKey.current, kind: 'text', label: '' };
  };
  const update = (next: CommunityPollDraft | null) => {
    if (!disabled && isEditable()) onChange(next);
  };
  if (value === null) {
    return (
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => update({ question: '', options: [emptyChoice(), emptyChoice()], closesAt: '' })}
      >
        {m.thread_poll_add()}
      </Button>
    );
  }
  const withOption = (option: DraftOption): CommunityPollDraft => ({
    ...value,
    options: value.options.map((row) => (row.key === option.key ? option : row)),
  });
  const requestChange = (next: CommunityPollDraft | null, populated: boolean, action: string, description: string) => {
    if (disabled || !isEditable()) return;
    if (populated) setDiscard({ draft: value, visit, next, action, description });
    else update(next);
  };
  return (
    <fieldset className="min-w-0 space-y-4" disabled={disabled}>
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
                <ChoiceField
                  id={`${optionField}-kind`}
                  className="w-fit"
                  disabled={disabled}
                  value={option.kind}
                  onValueChange={(kind) => {
                    if (kind === option.kind) return;
                    const replacement: DraftOption =
                      kind === 'text'
                        ? { key: option.key, kind: 'text', label: '' }
                        : { key: option.key, kind: 'subject', subject: null };
                    requestChange(
                      withOption(replacement),
                      hasChoice(option),
                      m.thread_poll_change_kind({ number }),
                      m.thread_poll_change_kind_warning({
                        kind: kind === 'text' ? m.thread_poll_option_text() : m.thread_poll_option_subject(),
                      }),
                    );
                  }}
                  items={[
                    { value: 'text', label: m.thread_poll_option_text() },
                    { value: 'subject', label: m.thread_poll_option_subject() },
                  ]}
                />
                {value.options.length > communityPollMinOptions ? (
                  <Button
                    className="ui-control-sm"
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={m.thread_poll_remove_option_named({ number })}
                    onClick={() =>
                      requestChange(
                        { ...value, options: value.options.filter((row) => row.key !== option.key) },
                        hasChoice(option),
                        m.thread_poll_remove_option_named({ number }),
                        m.thread_poll_discard_option_warning(),
                      )
                    }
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
                  onChange={(event) => update(withOption({ ...option, label: event.currentTarget.value }))}
                />
              ) : (
                <EntityPicker
                  label={m.thread_poll_option_lookup({ number })}
                  canSearchAll={searchContentSubjects.canSearchAll}
                  searchPage={(text, signal, cursor) =>
                    searchContentSubjects.page(text, signal, cursor, undefined, isEditable)
                  }
                  search={async (text, signal) => {
                    if (!isEditable()) return [];
                    const lookup = classifySubjectInput(text, window.location.origin);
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
                  onValueChange={([subject]) => update(withOption({ ...option, subject: subject ?? null }))}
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
          className="ui-control-sm"
          type="button"
          size="sm"
          variant="outline"
          disabled={value.options.length === communityPollMaxOptions}
          onClick={() => update({ ...value, options: [...value.options, emptyChoice()] })}
        >
          {m.thread_poll_add_option()}
        </Button>
        <Button
          className="ui-control-sm"
          type="button"
          size="sm"
          variant="ghost"
          onClick={() =>
            requestChange(
              null,
              Boolean(value.question.trim() || value.closesAt || value.options.some(hasChoice)),
              m.thread_poll_remove(),
              m.thread_poll_discard_warning(),
            )
          }
        >
          {m.thread_poll_remove()}
        </Button>
      </div>
      <AlertDialog open={discard !== null} onOpenChange={(open) => !open && setDiscard(null)}>
        <AlertDialogContent initialFocus={cancel}>
          <AlertDialogHeader>
            <AlertDialogTitle>{discard?.action}</AlertDialogTitle>
            <AlertDialogDescription>{discard?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={cancel} type="button">
              {m.action_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              className="ui-control"
              disabled={disabled || !discard}
              onClick={() => {
                setDiscard(null);
                if (discard?.draft === value && discard.visit.isEditable()) update(discard.next);
              }}
            >
              {discard?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </fieldset>
  );
}
