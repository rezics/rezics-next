import { Children, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { overflowMark, useTextPreview } from '../hooks/use-text-preview';
import { cn } from '../utils';

const moreClass = 'ms-1.5 inline-block font-semibold whitespace-nowrap';
const previewLines = (width: number) => (width <= 512 ? 3 : 2);

type Props = {
  text: string;
  /** A plain opening that can include text from the formatted children. */
  preview?: string | undefined;
  language?: string | undefined;
  /** Short, non-interactive facts to show when the passage is empty. */
  fallback?: ReactNode;
  moreLabel: string;
  lessLabel: string;
  lines?: number;
  className?: string;
  toggleRef?: Ref<HTMLButtonElement> | undefined;
  /** Keep details and actions mounted outside the button so they retain their state on collapse. */
  children?: ReactNode;
};

/** The whole excerpt opens the passage. Only the trailing control closes it. */
export function ExpandableContent({
  text,
  preview,
  language,
  fallback,
  moreLabel,
  lessLabel,
  lines,
  className,
  toggleRef,
  children,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const from = useRef<number>(undefined);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const full = text.trim().replace(/\r\n?/g, '\n');
  const compact = (preview?.trim() || full).replace(/\n\s*\n/g, '\n');
  const continued = Children.toArray(children).length > 0;
  const end = useTextPreview(host, {
    text: compact,
    language,
    more: moreLabel,
    labelClass: moreClass,
    lines: lines ?? previewLines,
    continued,
  });
  const clipped = end !== undefined && end < compact.length;
  const prefix = compact.slice(0, end).trimEnd();
  const expandable = continued || clipped;
  const showFull = !expandable || expanded;

  useLayoutEffect(() => {
    const node = host.current;
    const start = from.current;
    if (!node || start === undefined) return;
    from.current = undefined;
    if (!expanded) node.scrollIntoView({ block: 'nearest' });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = node.animate(
      [
        { height: start + 'px', overflow: 'clip' },
        { height: node.offsetHeight + 'px', overflow: 'clip' },
      ],
      {
        duration: 160,
        easing: 'ease-out',
      },
    );
    return () => animation.cancel();
  }, [expanded]);

  return (
    <div
      ref={host}
      data-slot="expandable-content"
      className={cn(
        'relative flex min-w-0 scroll-my-20 flex-col items-start text-[15px] leading-6 wrap-anywhere whitespace-pre-line [overflow-anchor:none]',
        className,
      )}
    >
      {expandable && (
        <button
          type="button"
          ref={toggleRef}
          aria-expanded={expanded}
          aria-controls={id}
          className={cn(
            'ui-touch-target shrink-0 scroll-my-20 rounded-md text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            expanded
              ? 'order-last mt-2 min-h-7 font-semibold hover:underline'
              : 'w-full py-1 text-balance select-text hover:bg-foreground/[0.03] active:bg-foreground/[0.06]',
          )}
          onClick={(event) => {
            const button = event.currentTarget;
            const selection = button.ownerDocument.getSelection();
            if (
              !expanded &&
              event.detail &&
              selection &&
              !selection.isCollapsed &&
              selection.containsNode(button, true)
            )
              return;
            from.current = host.current?.getBoundingClientRect().height;
            setExpanded(!expanded);
          }}
        >
          <span className="block max-w-(--excerpt-width)">
            {!expanded && (compact || fallback) && (
              <bdi lang={language}>
                {compact ? prefix : fallback}
                {clipped && compact[prefix.length] !== '\n' && overflowMark(prefix)}
              </bdi>
            )}
            <span className={!expanded && (compact || fallback) ? moreClass : undefined}>
              {expanded ? lessLabel : moreLabel}
            </span>
          </span>
        </button>
      )}
      <div id={id} hidden={!showFull} className="w-full min-w-0 shrink-0 pt-1 whitespace-normal">
        {showFull && (full || fallback) && (
          <div lang={language} dir="auto" className="whitespace-pre-wrap">
            {full || fallback}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
