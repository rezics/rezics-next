import type { Ref } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { Action, Intent, Outcome } from './data';
import { exposureGroupName } from './groups';

export const actionLabel = (action: Action) => (action === 'open' ? m.exposure_open() : m.exposure_close());
export const controlClass = 'ui-control';

type ReviewProps = {
  ref: Ref<HTMLElement>;
  intent: Intent;
  outcome: Outcome | null;
  busy: boolean;
  grantOnly: boolean;
  canSend: boolean;
  onCancel(): void;
  onConfirm(): void;
};

export function ExposureReview({ ref, intent, outcome, busy, grantOnly, canSend, onCancel, onConfirm }: ReviewProps) {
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
          <p className="text-muted-foreground">{m.exposure_recorded()}</p>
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
              {uncertain && <p role="status">{m.exposure_keep_operation()}</p>}
              {!canSend && !busy && <p role="status">{m.rw_staff_recheck()}</p>}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {!uncertain && (
              <Button variant="outline" className={controlClass} disabled={busy} onClick={onCancel}>
                {m.exposure_cancel()}
              </Button>
            )}
            {!grantOnly && (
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
        </>
      )}
    </section>
  );
}
