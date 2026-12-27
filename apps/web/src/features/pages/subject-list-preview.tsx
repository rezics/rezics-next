import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { cn } from '@rezics/ui/utils';
import { ChevronDown } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

type PreviewDisclosure = {
  moreLabel: string;
  lessLabel: string;
  controls: string;
  onKeyboardExpand: () => void;
};

/** Simple lists grow in place. A list needing its own reader links there from the same position. */
export function SubjectListPreview({
  locale,
  label,
  count,
  limit,
  fullHref,
  initiallyExpanded = false,
  disclosure,
  children,
}: {
  locale: string;
  label: string;
  count: number;
  limit: number;
  fullHref: string | undefined;
  initiallyExpanded?: boolean;
  disclosure?: PreviewDisclosure | undefined;
  children: (visible: number) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const button = trigger.current;
    trigger.current = null;
    if (!disclosure || !button) return;
    if (!expanded) button.scrollIntoView?.({ block: 'center' });
    else if (button.ownerDocument.activeElement === button) disclosure.onKeyboardExpand();
  }, [expanded, disclosure]);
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
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={disclosure?.controls}
            className={cn(control, disclosure && 'gap-1 text-start text-foreground')}
            onClick={(event) => {
              if (disclosure && (expanded || event.detail === 0)) trigger.current = event.currentTarget;
              setExpanded(!expanded);
            }}
          >
            <DisclosureLabels
              moreLabel={disclosure?.moreLabel ?? m.disclosure_more({}, o)}
              lessLabel={disclosure?.lessLabel ?? m.disclosure_less({}, o)}
            />
            {disclosure ? (
              <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0', expanded && 'rotate-180')} />
            ) : (
              <span className="sr-only"> {label}</span>
            )}
          </button>
        )
      )}
    </>
  );
}
