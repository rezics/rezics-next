import { useEffect, useEffectEvent, useRef, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../utils';

type NativeDisclosureProps = ComponentProps<'details'> & { label: ReactNode };
type DisclosureSectionProps = NativeDisclosureProps & { hint?: ReactNode };

type DisclosureLabelsProps = { moreLabel: string; lessLabel: ReactNode };

/** The text for a native summary or a button that supplies aria-expanded. */
export function DisclosureLabels({ moreLabel, lessLabel }: DisclosureLabelsProps) {
  return (
    <>
      <span data-disclosure-state="closed">{moreLabel}</span>
      <span data-disclosure-state="open">{lessLabel}</span>
    </>
  );
}

type NativeDisclosureSummaryProps = Omit<ComponentProps<'summary'>, 'children'> &
  ({ children: ReactNode; moreLabel?: never; lessLabel?: never } | ({ children?: never } & DisclosureLabelsProps));

/** Text control for a native details element. The browser owns focus and the open state. */
export function NativeDisclosureSummary({
  children,
  moreLabel,
  lessLabel,
  className,
  ...props
}: NativeDisclosureSummaryProps) {
  return (
    <summary {...props} data-slot="native-disclosure-summary" className={cn('ui-touch-target', className)}>
      {moreLabel === undefined ? children : <DisclosureLabels moreLabel={moreLabel} lessLabel={lessLabel} />}
    </summary>
  );
}

type NativeTextDisclosureProps = ComponentProps<'div'> &
  DisclosureLabelsProps & {
    preview?: ReactNode;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
  };

/** Holds the admitted preview and full text around a stable native text control. */
export function NativeTextDisclosure({
  preview,
  moreLabel,
  lessLabel,
  children,
  className,
  open,
  onOpenChange,
  ...props
}: NativeTextDisclosureProps) {
  const details = useRef<HTMLDetailsElement>(null);
  const restoreOpen = useEffectEvent(() => {
    if (open === undefined && details.current?.open) onOpenChange?.(true);
  });
  // The native summary may have been opened before React attached the toggle handler.
  useEffect(() => {
    restoreOpen();
  }, []);
  return (
    <div data-slot="native-text-disclosure" {...props} className={cn('min-w-0', className)}>
      {preview == null ? null : <div data-disclosure-preview>{preview}</div>}
      <details
        ref={details}
        className="open:flex open:flex-col"
        open={open}
        onToggle={onOpenChange ? (event) => onOpenChange(event.currentTarget.open) : undefined}
      >
        <NativeDisclosureSummary
          className="order-last mt-1 text-sm font-medium text-primary"
          moreLabel={moreLabel}
          lessLabel={lessLabel}
        />
        <div className="min-w-0">{children}</div>
      </details>
    </div>
  );
}

/** Optional supporting information next to the passage or field it explains. */
export function NativeDisclosure({ label, children, className, ...props }: NativeDisclosureProps) {
  return (
    <details {...props} data-slot="native-disclosure" className={cn('min-w-0 text-sm', className)}>
      <NativeDisclosureSummary className="min-h-8 w-fit max-w-full py-1 font-medium">{label}</NativeDisclosureSummary>
      <div className="min-w-0 pt-1 pb-2 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}

/** An independent titled section. Keep the current value or item count visible when closed. */
export function DisclosureSection({ label, hint, children, className, ...props }: DisclosureSectionProps) {
  return (
    <details {...props} data-slot="disclosure-section" className={cn('min-w-0', className)}>
      <NativeDisclosureSummary className="min-h-11 gap-3 py-2 text-start">
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <span className="min-w-0 text-base leading-6 font-medium">{label}</span>
          {hint == null ? null : <span className="min-w-0 text-sm text-muted-foreground">{hint}</span>}
        </span>
      </NativeDisclosureSummary>
      <div className="min-w-0 pt-1 pb-4 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}
