import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import {
  DiscussionChoiceLabel,
  DiscussionChoicePicker,
  validDiscussionChoices,
} from '../community/realm-community/discussion-choice-picker';
import { initialDiscussionChoices, discussionChoices } from '../community/realm-community/discussion-choices';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { readDiscussionForm, type FormResult } from './discussion-form-transport';

type State = { scope: string; attempt: number; result: FormResult; choices: string[]; changed: boolean };
type Options = {
  realmId: string | null | undefined;
  accountId: string;
  current: () => boolean;
  returnTo?: string | undefined;
  promotion?: boolean;
  disabled?: boolean;
};

export function useDiscussionForm({ realmId, accountId, current, returnTo, promotion, disabled }: Options) {
  const locale = getLocale();
  const scope =
    realmId && realmId !== PAGE_GLOBAL_CONTEXT ? JSON.stringify([realmId, accountId, locale, returnTo]) : null;
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<State>();
  const key = JSON.stringify([scope, attempt]);
  const active = useRef({ key, disabled });
  active.current = { key, disabled };
  const admitted = () => active.current.key === key && getLocale() === locale && current();
  useEffect(() => {
    if (!scope || !realmId || !admitted()) return;
    const controller = new AbortController();
    void readDiscussionForm({ data: { realmId, accountId, locale }, signal: controller.signal })
      .catch((): FormResult => ({ kind: 'unavailable' }))
      .then((result) => {
        if (controller.signal.aborted || !admitted()) return;
        setState((previous) => {
          const page = result.kind === 'ready' ? result.page : null;
          const edited = previous?.scope === scope && previous.changed ? previous : undefined;
          const choices = edited?.choices ?? (page ? initialDiscussionChoices(page, returnTo, locale) : []);
          return {
            scope,
            attempt,
            result,
            choices: page && discussionChoices(page).blocked(choices, choices) ? [] : choices,
            changed: !!edited,
          };
        });
      });
    return () => controller.abort();
  }, [key]);

  const view = state?.scope === scope && state.attempt === attempt ? state : undefined;
  const page = view?.result.kind === 'ready' ? view.result.page : undefined;
  const choices = view?.choices ?? [];
  const ready = !scope || view?.result.kind === 'protected' || (!!page && validDiscussionChoices(page, choices));
  const classification =
    page?.fields.length && ready ? { policyRevision: page.policyRevision, choices: [...choices] } : undefined;
  const change = (next: string[]) => {
    if (!active.current.disabled && admitted() && view && page && !discussionChoices(page).blocked(next, choices))
      setState((previous) => (previous === view ? { ...view, choices: next, changed: true } : previous));
  };
  const refresh = () => {
    if (!active.current.disabled && admitted()) retry(attempt + 1);
  };
  const control =
    !scope || view?.result.kind === 'protected' || page?.fields.length === 0 ? null : !view ? (
      <p role="status" className="text-sm text-muted-foreground">
        {m.rfc_loading()}
      </p>
    ) : (
      <DiscussionForm
        result={view.result}
        choices={choices}
        onChange={change}
        refresh={refresh}
        disabled={!!disabled}
        promotion={!!promotion}
      />
    );
  return { ready, classification, control, changed: state?.scope === scope && state.changed, observation: view };
}

type Ready = Extract<FormResult, { kind: 'ready' }>;

function ChoiceSummary({ page, typeLabels, choices }: Pick<Ready, 'page' | 'typeLabels'> & { choices: string[] }) {
  const fields = page.fields.map((field) => ({
    field,
    selected: field.options.filter((option) => choices.includes(option.id)),
  }));
  const preview = fields.flatMap(({ field, selected }) => selected.map((option) => ({ field, option }))).slice(0, 2);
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
      {preview.map(({ field, option }) => (
        <span key={option.id} className="line-clamp-2 min-w-0 font-normal">
          <bdi className="text-muted-foreground">{field.name}</bdi> ·{' '}
          <DiscussionChoiceLabel page={page} option={option} typeLabels={typeLabels} />
        </span>
      ))}
      {choices.length > preview.length ? (
        <span className="tabular-nums">+{choices.length - preview.length}</span>
      ) : null}
    </span>
  );
}

function DiscussionForm({
  result,
  choices,
  onChange,
  refresh,
  disabled,
  promotion,
}: {
  result: FormResult;
  choices: string[];
  onChange: (next: string[]) => void;
  refresh: () => void;
  disabled: boolean;
  promotion: boolean;
}) {
  const refreshButton = (
    <Button className="ui-control-sm" variant="outline" size="sm" type="button" onClick={refresh} disabled={disabled}>
      {m.rfc_refresh()}
    </Button>
  );
  const picker =
    result.kind === 'ready' ? (
      <DiscussionChoicePicker
        page={result.page}
        typeLabels={result.typeLabels}
        choices={choices}
        onChange={onChange}
        disabled={disabled}
      />
    ) : null;
  if (!promotion && result.kind === 'ready')
    return (
      <NativeDisclosure
        className="border-t border-border [&_:focus]:scroll-mb-28"
        label={<ChoiceSummary page={result.page} typeLabels={result.typeLabels} choices={choices} />}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-[1_1_18rem] text-muted-foreground">{m.rfc_description()}</p>
          {refreshButton}
        </div>
        {picker}
      </NativeDisclosure>
    );
  return (
    <section className="min-w-0 space-y-3 border-y border-border py-4" aria-label={m.rfm_title()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{m.rfm_title()}</h3>
        {refreshButton}
      </div>
      {picker ? (
        <>
          <p className="text-sm text-muted-foreground">{m.rfc_promotion()}</p>
          {picker}
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.rfc_unavailable()}
        </p>
      )}
    </section>
  );
}
