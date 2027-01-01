import type { Ref } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { Action, Intent, Outcome } from './data';
import { observationTime, type Group } from './availability';
import { exposureGroupName } from './groups';

export const actionLabel = (action: Action) => (action === 'open' ? m.exposure_open() : m.exposure_close());
export const controlClass = 'ui-control';

type ReviewProps = {
  ref: Ref<HTMLElement>;
  intent: Intent;
  outcome: Outcome | null;
  busy: boolean;
  selected: Group | undefined;
  onReturn?: () => void;
  canSend: boolean;
  onCancel(): void;
  onConfirm(): void;
};

export function ExposureReview({
  ref,
  intent,
  outcome,
  busy,
  selected,
  canSend,
  onCancel,
  onConfirm,
  onReturn,
}: ReviewProps) {
  const grantOnly = selected?.grantOnly === true;
  const recorded = outcome?.status === 'recorded';
  const uncertain = outcome?.status === 'uncertain';
  const Icon = recorded ? CheckCircle2 : TriangleAlert;
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="exposure-confirm-heading"
      className="mb-3 scroll-mt-24 scroll-mb-24 space-y-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring border-s-2 border-foreground ps-4 text-sm leading-relaxed sm:ps-5"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy && !outcome) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <h3 id="exposure-confirm-heading" className="flex items-start gap-2 text-base font-semibold">
        <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
        {recorded
          ? m.rw_staff_receipt()
          : uncertain
            ? m.exposure_uncertain()
            : grantOnly
              ? m.exposure_change_blocked()
              : m.exposure_confirm_title()}
      </h3>
      <p className="font-medium">
        {m.exposure_action_group({ action: actionLabel(intent.action), group: exposureGroupName(intent.group) })}
      </p>
      {recorded ? (
        <div role="status" className="max-w-prose space-y-1">
          <code className="block select-all" dir="ltr">
            {intent.group}
          </code>
          <p>{outcome.receipt.changed ? m.exposure_changed() : m.exposure_unchanged()}</p>
          {!selected && <p className="text-muted-foreground">{m.exposure_unknown()}</p>}
        </div>
      ) : (
        <>
          {grantOnly ? (
            <code className="block select-all" dir="ltr">
              {intent.group}
            </code>
          ) : (
            <>
              <p className="max-w-prose">
                {intent.action === 'open'
                  ? m.exposure_open_effect({ group: intent.group })
                  : m.exposure_close_effect({ group: intent.group })}
              </p>
              {!canSend && !busy && !onReturn && <p role="status">{m.rw_staff_recheck()}</p>}
            </>
          )}
        </>
      )}
      {selected && (recorded || uncertain) && (
        <p role="status" className="border-t pt-2">
          <span className="block font-medium">
            {grantOnly
              ? m.exposure_state_grant_only()
              : selected.open
                ? m.exposure_state_open()
                : m.exposure_state_closed()}
          </span>
          <span className="text-muted-foreground">
            {m.exposure_observed_at()} <time dateTime={selected.at}>{observationTime(selected.at)}</time>
          </span>
        </p>
      )}
      {onReturn && (
        <Button className={controlClass} type="button" disabled={busy} variant="outline" onClick={onReturn}>
          {m.exposure_review_page()}
        </Button>
      )}
      {!recorded && (
        <div className="flex flex-wrap gap-2">
          {!uncertain && (
            <Button variant="outline" className={controlClass} disabled={busy} onClick={onCancel}>
              {m.exposure_cancel()}
            </Button>
          )}
          {!grantOnly && !onReturn && (
            <Button
              variant={intent.action === 'close' ? 'destructive' : 'default'}
              className={controlClass}
              disabled={busy || !canSend}
              aria-describedby="exposure-confirm-heading"
              onClick={onConfirm}
            >
              {uncertain ? m.exposure_retry() : m.exposure_confirm()}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
