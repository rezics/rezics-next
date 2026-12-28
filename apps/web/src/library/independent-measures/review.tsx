import { measureText } from '../activity/progress/elapsed-time';
import { ResourceDetails } from '../../resource-details';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { IndependentMeasure, MeasureEdit } from './contract';

export function IndependentMeasuresReview({
  revision,
  measures,
  edits,
  busy,
  correction = false,
  onConfirm,
  onCancel,
}: {
  revision: number;
  measures: IndependentMeasure[];
  edits: MeasureEdit[];
  busy: boolean;
  correction?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
}) {
  return (
    <section className="space-y-4" aria-label={m.library_progress_measures_review()}>
      <h3 className="text-lg font-semibold">{m.library_progress_measures_review()}</h3>
      <p className="text-sm text-muted-foreground">{m.library_progress_measures_intro()}</p>
      {correction ? <p role="alert">{m.library_progress_measures_correction()}</p> : null}
      <dl className="divide-y divide-border">
        {measures.map((measure) => {
          const edit = edits.find((item) => item.unit === measure.unit);
          return (
            <div key={measure.unit} className="space-y-1 py-3">
              <dt className="h-auto font-medium [overflow-wrap:anywhere]">
                {edit
                  ? edit.kind === 'clear'
                    ? m.library_progress_measures_review_clear({ unit: measure.label })
                    : m.library_progress_measures_review_amount({
                        unit: measure.label,
                        amount: measureText(edit.amount ?? '', measure.dimension),
                      })
                  : onConfirm
                    ? m.library_progress_measures_review_unchanged({ unit: measure.label })
                    : measure.label}
              </dt>
              <dd className="text-sm text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
                {m.library_progress_current_total({
                  value:
                    measure.amount === null
                      ? m.library_progress_measure_absent()
                      : measureText(measure.amount, measure.dimension),
                })}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        {onConfirm ? (
          <Button type="button" className="ui-control" disabled={busy} onClick={onConfirm}>
            {m.library_progress_measure_confirm()}
          </Button>
        ) : null}
        {onCancel ? (
          <Button type="button" variant="outline" className="ui-control" disabled={busy} onClick={onCancel}>
            {m.library_progress_cancel()}
          </Button>
        ) : null}
        <ResourceDetails label={m.library_progress_details()} className="text-sm">
          <p>{m.library_progress_measures_shared_revision({ revision })}</p>
          <ul className="mt-2 space-y-1">
            {measures.map((measure) => (
              <li key={measure.unit}>
                <code className="break-all">{measure.unit}</code>
              </li>
            ))}
          </ul>
        </ResourceDetails>
      </div>
    </section>
  );
}
