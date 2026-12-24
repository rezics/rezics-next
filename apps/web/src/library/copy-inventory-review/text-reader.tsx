import { useId, useLayoutEffect, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { Button } from '@rezics/ui/shadcn/button';

export const dateText = (value: string) =>
  value
    ? new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(`${value}T12:00:00Z`),
      )
    : '';

export function CopyTextReader({
  label,
  value,
  expandLabel,
  collapseLabel,
  layout = 'full',
}: {
  layout?: 'full' | 'location' | 'source' | 'note';
  label?: string;
  value: string;
  expandLabel: string;
  collapseLabel: string;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(true);
  const text = useRef<HTMLParagraphElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  function measure() {
    const node = text.current;
    // Hidden comparison panels and unmeasured text still need a way to open the full value.
    if (!node || !node.clientHeight || node.ownerDocument.activeElement === toggle.current) return;
    setTruncated(node.scrollHeight > node.clientHeight);
  }
  useLayoutEffect(() => {
    if (expanded || !text.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(text.current);
    return () => observer.disconnect();
  }, [expanded, value]);
  return (
    <div
      {...(label ? { role: 'group', 'aria-labelledby': `${id}-label` } : {})}
      className={
        layout === 'location'
          ? 'min-w-0 max-w-full text-sm font-medium text-foreground'
          : layout === 'source'
            ? 'flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1 text-sm text-muted-foreground'
            : 'min-w-0 max-w-full text-sm text-muted-foreground'
      }
    >
      {label ? (
        <p
          id={`${id}-label`}
          className={
            layout === 'full' ? 'font-medium text-foreground' : layout === 'source' ? 'after:content-[":"]' : 'sr-only'
          }
        >
          {label}
        </p>
      ) : null}
      <p
        ref={text}
        id={id}
        className={`min-w-0 max-w-full whitespace-break-spaces [overflow-wrap:anywhere] ${expanded ? '' : 'line-clamp-2'}`}
      >
        {value}
      </p>
      {truncated || expanded ? (
        <Button
          ref={toggle}
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          variant="link"
          className="ui-control px-0 text-start"
          onBlur={() => {
            if (!expanded) measure();
          }}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? collapseLabel : expandLabel}
        </Button>
      ) : null}
    </div>
  );
}
