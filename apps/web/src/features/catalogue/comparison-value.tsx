import type { ComponentProps } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { timePresentation } from '../../subject/time-presentation';
import { CandidateValue } from '../pages/scalar-value';
import { ReadingDate } from '../pages/reading-date';

/** Keep the calendar and source precision available by touch and keyboard during comparison. */
export function ComparisonValue(props: ComponentProps<typeof CandidateValue>) {
  const { snak, locale } = props;
  if (snak.property.data_type === 'time' && snak.value.type === 'value') {
    const date = timePresentation(snak.value.content, locale);
    if (date.state === 'supported' && date.structuredDate && !date.structuredDate.startsWith('+')) {
      return (
        <details className="min-w-0">
          <NativeDisclosureSummary className="ui-touch-target w-fit cursor-pointer font-medium">
            <ReadingDate value={snak.value.content} locale={locale} />
          </NativeDisclosureSummary>
          <p className="text-sm text-muted-foreground">{date.text}</p>
        </details>
      );
    }
  }
  return <CandidateValue {...props} />;
}
