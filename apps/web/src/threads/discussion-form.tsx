import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useClassificationRefresh } from '../community/realm-community/classification-refresh';
import { classificationLabels } from '../community/realm-community/classification-labels';
import {
  DiscussionChoiceLabel,
  DiscussionChoicePicker,
  type DiscussionChoiceDisplay,
  validDiscussionChoices,
} from '../community/realm-community/discussion-choice-picker';
import { initialDiscussionChoices, discussionChoices } from '../community/realm-community/discussion-choices';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readDiscussionForm, type FormResult } from './discussion-form-transport';

type Review = 'changed' | 'verify' | null;
type State = {
  scope: string;
  key: string;
  result: FormResult;
  choices: string[];
  changed: boolean;
  review: Review;
  confirmed: boolean;
};
type Options = {
  realmId: string | null | undefined;
  accountId: string;
  current: () => boolean;
  returnTo?: string | undefined;
  promotion?: boolean;
  protectedRealm?: boolean;
  // Studio already requires consent bound to the exact form observation.
  externalConsent?: boolean;
  disabled?: boolean;
};

async function readForm(
  data: { realmId: string; accountId: string; locale: string },
  signal: AbortSignal,
): Promise<FormResult> {
  try {
    return await readDiscussionForm({ data, signal });
  } catch {
    return { kind: 'unavailable' };
  }
}

function retainedChoices(result: FormResult, choices: string[]) {
  if (result.kind !== 'ready') return [];
  // Never convert a prohibited combination into a different assignment by guessing which part to remove.
  return discussionChoices(result.page).blocked(choices, choices) ? [] : choices;
}

/** A resumed form, new Realm Home observation or refusal can reveal a changed policy. */
function reviewAfterRead(previous: State | undefined, result: FormResult): Review {
  if (!previous) return null;
  const original = previous.result;
  if (original.kind === 'ready') {
    if (result.kind !== 'ready') return 'verify';
    if (result.page.policyRevision !== original.page.policyRevision) return 'changed';
    if (discussionChoices(result.page).blocked(previous.choices, previous.choices)) return 'verify';
  }
  return previous.review;
}

export function useDiscussionForm({
  realmId,
  accountId,
  current,
  returnTo,
  promotion,
  protectedRealm = false,
  externalConsent,
  disabled,
}: Options) {
  const locale = getLocale();
  const scope =
    realmId && realmId !== PAGE_GLOBAL_CONTEXT ? JSON.stringify([realmId, accountId, locale, returnTo]) : null;
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<State>();
  const key = JSON.stringify([scope, attempt, protectedRealm]);
  // Protected labels disappear during a recheck. Restore the disclosure only
  // from the new result and only within the same writing destination.
  const disclosure = useRef<HTMLDetailsElement>(null);
  const position = useRef<{ scope: string; choice?: string | undefined } | null>(null);
  const focus = usePageResultFocus(scope);
  useClassificationRefresh(!!scope, () => {
    if (!scope || !current()) return;
    const details = disclosure.current;
    if (details) {
      position.current = details.open ? { scope } : null;
      const source = details.ownerDocument.activeElement;
      if (position.current && source instanceof HTMLElement && details.contains(source)) {
        position.current.choice = source.dataset.discussionChoice;
        focus.capture(source);
      }
    }
    retry((previous) => previous + 1);
  });
  const active = useRef({ key, disabled });
  active.current = { key, disabled };
  const visit = useRef<AbortSignal | null>(null);
  const admitted = () => active.current.key === key && getLocale() === locale && current();
  useEffect(() => {
    if (!scope || !realmId || !admitted()) {
      setState(undefined);
      return;
    }
    const controller = new AbortController();
    visit.current = controller.signal;
    void readForm({ realmId, accountId, locale }, controller.signal).then((result) => {
      if (controller.signal.aborted || !admitted()) return;
      setState((previous) => {
        const prior = previous?.scope === scope ? previous : undefined;
        const review = reviewAfterRead(prior, result);
        const choices =
          prior && (prior.changed || review || prior.result.kind === 'ready')
            ? prior.choices
            : result.kind === 'ready'
              ? initialDiscussionChoices(result.page, returnTo, locale)
              : [];
        return {
          scope,
          key,
          result,
          choices: result.kind === 'unavailable' ? choices : retainedChoices(result, choices),
          changed: !!prior?.changed,
          review,
          confirmed: false,
        };
      });
    });
    return () => controller.abort();
  }, [key]);

  const view = state?.key === key ? state : undefined;
  useLayoutEffect(() => {
    if (!view) return;
    const destination = position.current;
    position.current = null;
    const details = disclosure.current;
    if (!details || !destination || destination.scope !== scope) {
      focus.settle(null);
      return;
    }
    details.open = true;
    const choice = Array.from(details.querySelectorAll<HTMLElement>('[data-discussion-choice]')).find(
      (element) => element.dataset.discussionChoice === destination.choice,
    );
    focus.settle(choice ?? details.querySelector<HTMLElement>('summary'));
  }, [view, scope]);
  const page = view?.result.kind === 'ready' ? view.result.page : undefined;
  const choices = view?.choices ?? [];
  const valid = !scope || (!!page && validDiscussionChoices(page, choices));
  const ready = valid && (!view?.review || !!externalConsent || view.confirmed);
  const classification = page && ready ? { policyRevision: page.policyRevision, choices: [...choices] } : undefined;

  // The sender retains this closure with its exact command, including the original empty form.
  // This is a read after a confirmed refusal, never a replay or a replacement write.
  const recheck = async () => {
    const signal = visit.current;
    if (!realmId || !view || !classification || !signal || signal.aborted || !admitted()) return false;
    const result = await readForm({ realmId, accountId, locale }, signal);
    if (signal.aborted || !admitted()) return false;
    if (
      result.kind === 'ready' &&
      result.page.policyRevision === classification.policyRevision &&
      validDiscussionChoices(result.page, classification.choices)
    )
      return false;
    setState((previous) =>
      previous === view
        ? {
            ...view,
            result,
            choices: retainedChoices(result, classification.choices),
            review: reviewAfterRead(view, result) ?? 'verify',
            confirmed: false,
          }
        : previous,
    );
    return true;
  };
  const change = (next: string[]) => {
    if (!active.current.disabled && admitted() && view && page && !discussionChoices(page).blocked(next, choices))
      setState((previous) =>
        previous === view ? { ...view, choices: next, changed: true, confirmed: false } : previous,
      );
  };
  const confirm = (confirmed: boolean) => {
    if (!active.current.disabled && admitted() && view?.review && valid)
      setState((previous) => (previous === view ? { ...view, confirmed } : previous));
  };
  const refresh = () => {
    if (!active.current.disabled && admitted()) retry(attempt + 1);
  };
  const control =
    !scope || (!view?.review && page?.fields.length === 0) ? null : !view ? (
      <p role="status" className="text-sm text-muted-foreground">
        {m.rfc_loading()}
      </p>
    ) : (
      <DiscussionForm
        disclosure={disclosure}
        result={view.result}
        choices={choices}
        onChange={change}
        refresh={refresh}
        disabled={!!disabled}
        promotion={!!promotion}
        review={view.review}
        confirmation={view.review && !externalConsent && page ? { confirmed: view.confirmed, valid, confirm } : null}
      />
    );
  return {
    ready,
    classification,
    control,
    recheck,
    changed: state?.scope === scope && state.changed,
    observation: view,
  };
}

function ChoiceSummary({ page, labels, choices }: DiscussionChoiceDisplay) {
  const fields = page.fields.map((field) => ({
    field,
    selected: field.options.filter((option) => choices.includes(option.id)),
  }));
  const preview = [...labels.values()].filter((label) => choices.includes(label.id)).slice(0, 2);
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-0.5 py-1">
      <span>{m.rfm_title()}</span>
      {fields.map(({ field, selected }) => {
        const count = selected.length;
        if (count <= field.maximum && (count || !field.required)) return null;
        return (
          <span key={field.id} className="inline-flex min-w-0 max-w-full items-baseline gap-1">
            <bdi className="truncate">{field.name}</bdi>
            <span className="shrink-0">
              · {count ? m.rfc_count({ count, maximum: field.maximum }) : m.rfc_missing()}
            </span>
          </span>
        );
      })}
      {preview.map((label) => (
        <span key={label.id} className="line-clamp-2 min-w-0 font-normal">
          <bdi className="text-muted-foreground">{label.field.name}</bdi> · <DiscussionChoiceLabel label={label} />
        </span>
      ))}
      {choices.length > preview.length ? (
        <span className="tabular-nums">+{choices.length - preview.length}</span>
      ) : null}
    </span>
  );
}

function DiscussionForm({
  disclosure,
  result,
  choices,
  onChange,
  refresh,
  review,
  confirmation,
  disabled,
  promotion,
}: {
  disclosure: RefObject<HTMLDetailsElement | null>;
  result: FormResult;
  choices: string[];
  onChange: (next: string[]) => void;
  refresh: () => void;
  review: Review;
  confirmation: { confirmed: boolean; valid: boolean; confirm: (checked: boolean) => void } | null;
  disabled: boolean;
  promotion: boolean;
}) {
  const confirmId = useId();
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (review && !disabled && document.activeElement === document.body) notice.current?.focus();
  }, [review, result, disabled]);
  const refreshButton = result.kind !== 'ready' && (
    <Button className="ui-control-sm" variant="outline" size="sm" type="button" onClick={refresh} disabled={disabled}>
      {m.rfc_refresh()}
    </Button>
  );
  const display =
    result.kind === 'ready'
      ? { page: result.page, choices, labels: classificationLabels({ ...result.page, typeLabels: result.typeLabels }) }
      : null;
  const picker = display?.page.fields.length ? (
    <DiscussionChoicePicker {...display} onChange={onChange} disabled={disabled} />
  ) : null;
  if (!promotion && !review && display)
    return (
      <NativeDisclosure
        ref={disclosure}
        className="border-t border-border [&_:focus]:scroll-mb-28"
        label={<ChoiceSummary {...display} />}
      >
        <p className="mb-3 text-muted-foreground">{m.rfc_description()}</p>
        {picker}
      </NativeDisclosure>
    );
  return (
    <section className="min-w-0 space-y-3 border-y border-border py-4" aria-label={m.rfm_title()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{m.rfm_title()}</h3>
        {refreshButton}
      </div>
      {review || result.kind !== 'ready' ? (
        <p
          ref={notice}
          role="alert"
          tabIndex={-1}
          className="scroll-mt-24 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
        >
          {result.kind === 'unavailable'
            ? m.rfc_unavailable()
            : result.kind === 'denied'
              ? m.board_start_unavailable()
              : review === 'changed'
                ? m.rfc_changed()
                : m.rfc_review()}
        </p>
      ) : null}
      {picker ? (
        <>
          <p className="text-sm text-muted-foreground">{promotion ? m.rfc_promotion() : m.rfc_description()}</p>
          {picker}
        </>
      ) : result.kind === 'ready' ? (
        <p className="text-sm">{m.rfc_none()}</p>
      ) : null}
      {confirmation ? (
        <Field orientation="horizontal" className="min-h-11 min-w-0 gap-2">
          <Checkbox
            id={confirmId}
            disabled={disabled || !confirmation.valid}
            checked={confirmation.confirmed}
            onCheckedChange={confirmation.confirm}
          />
          <FieldLabel htmlFor={confirmId} className="min-h-11 min-w-0 flex-1 whitespace-normal">
            {m.rfc_confirm()}
          </FieldLabel>
        </Field>
      ) : null}
    </section>
  );
}
