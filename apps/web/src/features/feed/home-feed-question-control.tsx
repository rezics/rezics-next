import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { CircleAlert } from 'lucide-react';
import { useContext, useDeferredValue, useId, useMemo, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { HomeFilterDialogContext } from './home-feed-controls';
import type { createHomeQuestionChoices } from '../pages/home-feed-questions';

type Choices = ReturnType<typeof createHomeQuestionChoices>;
export function HomeFeedQuestionControl({
  choices,
  snapshot,
  locale,
  selectedId,
  selectionMessage,
  onRefresh,
}: {
  choices: Choices;
  snapshot: ReturnType<Choices['snapshot']>;
  locale: string;
  selectedId?: string | undefined;
  selectionMessage: string | undefined;
  onRefresh: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLButtonElement>(null);
  const messageId = selectionMessage ? `${id}-status` : undefined;
  const dialog = useContext(HomeFilterDialogContext);
  const options = { locale: locale as Locale };
  const values = snapshot.page?.ratingQuestions ?? [];
  const selected = snapshot.selected;
  const unavailableLabel = m.home_filter_metadata_unavailable({}, options);
  const selection = useMemo(() => {
    if (selected) return { id: selected.id, label: selected.label, question: selected };
    if (selectedId) return { id: selectedId, label: unavailableLabel, question: undefined };
  }, [selected, selectedId, unavailableLabel]);
  // Let Select receive the new value before removing a retained option from its registry.
  const deferredSelection = useDeferredValue(selection);
  const retained = [selection, deferredSelection].find(
    (choice) => choice && !values.some((question) => question.id === choice.id),
  );
  const visibleQuestions = [
    ...(retained ? [retained] : []),
    ...values.map((question) =>
      selection?.id === question.id ? selection : { id: question.id, label: question.label, question },
    ),
  ];
  const messages = {
    loading: m.home_questions_loading,
    unavailable: m.home_questions_unavailable,
    auth: m.home_feed_auth,
    denied: m.home_questions_denied,
    closed: m.home_feed_closed,
    restart: m.home_questions_restart,
    invalid: m.home_questions_restart,
    lost: m.home_questions_unavailable,
  };
  const failure = snapshot.status !== 'idle' && snapshot.status !== 'ready' && snapshot.status !== 'loading';
  const checking = snapshot.selection === 'loading';
  const selectedFailure = !!selectionMessage && !checking;
  const grains = {
    work: m.home_question_work,
    release: m.home_question_release,
    episode: m.home_question_episode,
    character: m.home_question_character,
  };
  const number = new Intl.NumberFormat(locale);
  async function load(button: HTMLButtonElement, cursor?: string) {
    const focused = button.matches(':focus');
    await choices.load(cursor);
    // A page change can remove the activated button. Keep focus unless the reader moved on.
    const { page } = choices.snapshot();
    const active = button.ownerDocument.activeElement;
    if (focused && page && (!cursor || !page.next) && (active === button || active === button.ownerDocument.body))
      field.current?.focus();
  }
  return (
    <section
      className="space-y-2"
      aria-label={m.home_question_label({}, options)}
      aria-busy={snapshot.status === 'loading' || snapshot.selection === 'loading'}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Label className="me-auto" htmlFor={id}>
          {m.home_question_label({}, options)}
        </Label>
        <SharedSelect.Select
          value={selection?.id ?? null}
          onOpenChange={(open) => {
            if (open && choices.snapshot().status === 'idle') void choices.load();
          }}
          items={[
            { value: null, label: m.home_question_all({}, options) },
            ...visibleQuestions.map((choice) => ({ value: choice.id, label: choice.label })),
          ]}
          onValueChange={(value) => {
            if (value === null) {
              void choices.select(undefined);
              return;
            }
            const question = visibleQuestions.find((choice) => choice.id === value)?.question;
            if (question) void choices.select(question);
          }}
        >
          <SharedSelect.SelectTrigger
            ref={field}
            id={id}
            aria-describedby={messageId}
            className="min-w-0 max-w-full sm:max-w-[75%]"
          >
            <SharedSelect.SelectValue />
          </SharedSelect.SelectTrigger>
          <SharedSelect.SelectContent
            portalContainer={dialog}
            className="[&_[data-slot=select-item]>span:first-child]:min-w-0 [&_[data-slot=select-item]>span:first-child]:whitespace-normal [&_[data-slot=select-item]>span:first-child]:wrap-anywhere"
          >
            {snapshot.status === 'loading' && (
              <p className="px-3 py-2 text-sm text-muted-foreground">{m.home_questions_loading({}, options)}</p>
            )}
            <SharedSelect.SelectGroup>
              <SharedSelect.SelectItem value={null}>{m.home_question_all({}, options)}</SharedSelect.SelectItem>
              {visibleQuestions.map((choice) => (
                <SharedSelect.SelectItem key={choice.id} value={choice.id}>
                  {choice.label}
                </SharedSelect.SelectItem>
              ))}
            </SharedSelect.SelectGroup>
          </SharedSelect.SelectContent>
        </SharedSelect.Select>
        {selectionMessage && (
          <p
            id={messageId}
            role={checking ? 'status' : 'alert'}
            className="flex basis-full items-start gap-2 text-sm font-medium"
          >
            {selectedFailure && <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />}
            {selectionMessage}
          </p>
        )}
        {selection && (
          <>
            <Button
              className="ui-control aria-disabled:opacity-50"
              variant={selectedFailure ? 'default' : 'outline'}
              aria-disabled={checking}
              aria-describedby={messageId}
              onClick={onRefresh}
            >
              {m.home_question_refresh({}, options)}
            </Button>
            <Button
              className="ui-control"
              variant="outline"
              onClick={() => {
                field.current?.focus();
                void choices.select(undefined);
              }}
            >
              {m.home_question_clear({}, options)}
            </Button>
          </>
        )}
        {snapshot.laterPage && (
          <Button
            className="ui-control"
            variant="outline"
            focusableWhenDisabled={snapshot.status === 'loading'}
            disabled={snapshot.status === 'loading'}
            onClick={(event) => void load(event.currentTarget)}
          >
            {m.library_collections_first_page({}, options)}
          </Button>
        )}
        {(failure || snapshot.page?.next) && (
          <Button
            className="ui-control"
            variant={selection ? 'ghost' : 'outline'}
            aria-describedby={failure ? id + '-directory' : undefined}
            focusableWhenDisabled={snapshot.status === 'loading'}
            disabled={snapshot.status === 'loading'}
            onClick={(event) =>
              void load(event.currentTarget, failure ? choices.retryCursor() : (snapshot.page?.next ?? undefined))
            }
          >
            {snapshot.status === 'restart' || snapshot.status === 'invalid'
              ? m.home_questions_restart_action({}, options)
              : failure
                ? m.home_questions_retry({}, options)
                : m.home_questions_next({}, options)}
          </Button>
        )}
      </div>
      {snapshot.status !== 'idle' && snapshot.status !== 'ready' ? (
        <p id={`${id}-directory`} role={failure ? 'alert' : 'status'} className="text-sm text-muted-foreground">
          {messages[snapshot.status]({}, options)}
        </p>
      ) : null}
      {snapshot.status === 'ready' && values.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.home_questions_empty({}, options)}
        </p>
      ) : null}
      <p className="text-xs leading-relaxed text-muted-foreground">{m.home_question_help({}, options)}</p>
      {selected ? (
        <details className="text-sm text-muted-foreground">
          <DisclosureSummary className="cursor-pointer">
            {m.home_presentation_question_information({}, options)}
          </DisclosureSummary>
          <p className="pb-2">
            {m.home_question_metadata(
              {
                label: selected.label,
                revision: number.format(selected.revision),
                grain: grains[selected.grain]({}, options),
                min: number.format(selected.scale.min),
                max: number.format(selected.scale.max),
                step: number.format(selected.scale.displayStep),
              },
              options,
            )}
          </p>
        </details>
      ) : null}
    </section>
  );
}
