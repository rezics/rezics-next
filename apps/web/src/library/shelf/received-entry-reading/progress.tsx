import { ProgressRow } from '@rezics/ui/progress-row';
import type { Locale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { shelfProgress, type ProgressLabelInput } from '../../activity/progress/progress-label';

export function ReceivedEntryProgress({ progress, locale }: { progress: ProgressLabelInput | null; locale: string }) {
  const options = { locale: locale as Locale };
  if (!progress) return null;
  const cursor = progress.mode === 'cursor_position';
  const amount = cursor
    ? progress.position
    : progress.mode === 'completed_units'
      ? progress.completedUnitCount
      : progress.amount;
  const reading = amount == null ? undefined : shelfProgress(progress, locale);
  const locator = cursor ? progress.locator : null;
  return (
    <section
      aria-labelledby="received-entry-progress"
      className="min-w-0 space-y-2 border-t pt-3"
      data-entry-reading-progress=""
    >
      <h3 id="received-entry-progress" className="font-medium">
        {m.library_entry_reading_progress_heading({}, options)}
      </h3>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 wrap-anywhere">
        {cursor ? (
          <span className="text-sm text-muted-foreground">{m.library_progress_position({}, options)}</span>
        ) : null}
        {progress.mode === 'completed_units' ? (
          <span className="text-sm text-muted-foreground">{m.library_entry_reading_completed_units({}, options)}</span>
        ) : null}
        {reading ? (
          <div className="min-w-0 flex-1 basis-40 text-lg font-semibold">
            <ProgressRow {...reading} />
          </div>
        ) : (
          <bdi className="whitespace-pre-wrap">{locator || m.library_entry_reading_value_unavailable({}, options)}</bdi>
        )}
      </div>
      {reading && cursor ? (
        <p className="text-sm whitespace-pre-wrap wrap-anywhere">
          <span className="text-muted-foreground">{m.library_progress_locator({}, options)} </span>
          <bdi>{locator || m.library_entry_reading_value_unavailable({}, options)}</bdi>
        </p>
      ) : null}
      {!reading && progress.total != null ? (
        <p className="text-sm wrap-anywhere">
          {m.library_entry_reading_total({}, options)} <bdi>{progress.total}</bdi>{' '}
          <span lang={progress.unitLabelLanguage}>
            {progress.unitLabel || m.library_progress_unit_unspecified({}, options)}
          </span>
        </p>
      ) : null}
    </section>
  );
}
