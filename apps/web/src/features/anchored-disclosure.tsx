import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { cn } from '@rezics/ui/utils';

/** Native navigation remains available before hydration. The positioned toolbar bounds the panel. */
export function AnchoredDisclosure({
  label,
  children,
  root,
  className,
  summaryClassName,
  panelClassName = 'start-0 w-full',
  title,
  'data-slot': slot,
}: {
  label: ReactNode;
  children: ReactNode;
  root?: RefObject<HTMLDetailsElement | null>;
  className?: string;
  summaryClassName?: string;
  panelClassName?: string;
  title?: string;
  'data-slot'?: string;
}) {
  const local = useRef<HTMLDetailsElement>(null);
  const tools = root ?? local;
  useEffect(() => {
    const panel = tools.current!;
    const document = panel.ownerDocument;
    function dismiss(event: Event) {
      const target = event.target;
      if (!(target instanceof Element) || panel.contains(target)) return;
      // Commands inside the panel can open their own portalled picker or dialog.
      const portal = target.closest('[data-base-ui-portal], [role="dialog"], [role="menu"]');
      if (portal && !portal.contains(panel)) return;
      panel.open = false;
    }
    function detach() {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss, true);
    }
    function observe() {
      if (!panel.open) return detach();
      document.addEventListener('pointerdown', dismiss, true);
      document.addEventListener('focusin', dismiss, true);
    }
    observe();
    panel.addEventListener('toggle', observe);
    return () => {
      detach();
      panel.removeEventListener('toggle', observe);
    };
  }, [tools]);
  return (
    <details
      ref={tools}
      data-slot={slot}
      className={cn('min-w-0 text-sm', className)}
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.key !== 'Escape' || !(event.target instanceof Element)) return;
        const panel = event.currentTarget;
        if (!panel.open || event.nativeEvent.isComposing || event.target.closest('details[open]') !== panel) return;
        event.preventDefault();
        panel.open = false;
        panel.querySelector('summary')?.focus({ preventScroll: true });
      }}
    >
      <NativeDisclosureSummary
        className={cn('min-h-9 cursor-pointer py-2 font-medium', summaryClassName)}
        title={title}
      >
        {label}
      </NativeDisclosureSummary>
      <div
        className={cn(
          'absolute z-30 mt-1 min-w-0 max-h-[min(65dvh,36rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg wrap-anywhere',
          panelClassName,
        )}
      >
        {children}
      </div>
    </details>
  );
}
