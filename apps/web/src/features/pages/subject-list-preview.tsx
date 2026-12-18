import { useState, type ReactNode } from 'react';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';

/** Simple lists grow in place. A list needing its own reader links there from the same position. */
export function SubjectListPreview({
  locale,
  label,
  count,
  limit,
  fullHref,
  initiallyExpanded = false,
  children,
}: {
  locale: string;
  label: string;
  count: number;
  limit: number;
  fullHref: string | undefined;
  initiallyExpanded?: boolean;
  children: (visible: number) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const o = { locale: locale as never };
  const control =
    'ui-touch-target inline-flex cursor-pointer items-center rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';
  return (
    <>
      {children(!fullHref && expanded ? count : limit)}
      {fullHref ? (
        <a href={fullHref} className={control}>
          {m.disclosure_more({}, o)}
          <span className="sr-only"> {label}</span>
        </a>
      ) : (
        count > limit && (
          <button type="button" aria-expanded={expanded} className={control} onClick={() => setExpanded(!expanded)}>
            <DisclosureLabels moreLabel={m.disclosure_more({}, o)} lessLabel={m.disclosure_less({}, o)} />
            <span className="sr-only"> {label}</span>
          </button>
        )
      )}
    </>
  );
}
