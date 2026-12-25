import { useId, type ReactNode } from 'react';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { RevisionScope } from './revision-scope';
import type { Appeal } from './appeals-read';

export function AppealDate({ value }: { value: string }) {
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  return <time dateTime={value}>{date.format(new Date(value))}</time>;
}

export function AppealEvidence({
  appeal,
  currentTarget,
}: {
  appeal: Pick<Appeal, 'statement' | 'decision'>;
  currentTarget: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-6 border-t pt-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section aria-labelledby={`${id}-statement`} className="min-w-0 space-y-3">
        <ContentItemHeading id={`${id}-statement`} level={3} className="text-sm font-semibold">
          {m.moderation_appeal_reason_label()}
        </ContentItemHeading>
        <p className="max-w-prose whitespace-pre-wrap text-base leading-7 wrap-anywhere">{appeal.statement}</p>
      </section>
      <div className="min-w-0 space-y-6">
        <section aria-labelledby={`${id}-decision`} className="min-w-0 space-y-3">
          <ContentItemHeading id={`${id}-decision`} level={3} className="text-sm font-semibold">
            {m.moderation_appeal_decision_label()}
          </ContentItemHeading>
          <RevisionScope decision={appeal.decision} />
          <p className="whitespace-pre-wrap text-sm leading-7 wrap-anywhere">
            {appeal.decision.statement || m.moderation_history_reason_unavailable()}
          </p>
        </section>
        <section aria-labelledby={`${id}-target`} className="min-w-0 space-y-3 border-t pt-4">
          <ContentItemHeading id={`${id}-target`} level={3} className="text-sm font-semibold">
            {m.moderation_current_target_label()}
          </ContentItemHeading>
          {currentTarget}
        </section>
      </div>
    </div>
  );
}
