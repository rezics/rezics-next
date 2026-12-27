import type { DiscussionClassificationsPage } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { DiscussionChoicePicker, validDiscussionChoices } from '../community/realm-community/discussion-choice-picker';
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
    if (!active.current.disabled && admitted() && view)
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
        page={page}
        choices={choices}
        onChange={change}
        refresh={refresh}
        disabled={!!disabled}
        promotion={!!promotion}
      />
    );
  return { ready, classification, control, changed: state?.scope === scope && state.changed, observation: view };
}

function DiscussionForm({
  page,
  choices,
  onChange,
  refresh,
  disabled,
  promotion,
}: {
  page: DiscussionClassificationsPage | undefined;
  choices: string[];
  onChange: (next: string[]) => void;
  refresh: () => void;
  disabled: boolean;
  promotion: boolean;
}) {
  return (
    <section className="min-w-0 space-y-3 border-y border-border py-4" aria-label={m.realm_view_classification()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{m.realm_view_classification()}</h3>
        <Button
          className="ui-control-sm"
          variant="outline"
          size="sm"
          type="button"
          onClick={refresh}
          disabled={disabled}
        >
          {m.rfc_refresh()}
        </Button>
      </div>
      {page ? (
        <>
          <p className="text-sm text-muted-foreground">{promotion ? m.rfc_promotion() : m.rfc_description()}</p>
          <DiscussionChoicePicker page={page} choices={choices} onChange={onChange} disabled={disabled} />
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.rfc_unavailable()}
        </p>
      )}
    </section>
  );
}
