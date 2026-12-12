import { ContentActionMenu } from '@rezics/ui/content-actions';
import type { MenuEntry } from '@rezics/ui/menu';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { cn } from '@rezics/ui/utils';
import { InfoIcon } from 'lucide-react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from './paraglide/messages.js';
import type { Locale } from './paraglide/runtime.js';

type DetailsPanel = {
  label: string;
  locale?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
  triggerRef: RefObject<HTMLButtonElement | null>;
  finalFocus?: (() => HTMLElement | false) | undefined;
  open: boolean;
  onOpenChange(open: boolean): void;
};

export function ResourceDetailsDialog({
  label,
  locale,
  children,
  className,
  triggerRef,
  finalFocus,
  open,
  onOpenChange,
}: DetailsPanel) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={label}
      description={null}
      closeLabel={m.post_sections_close({}, locale ? { locale: locale as Locale } : undefined)}
      className="sm:max-w-3xl"
      finalFocus={finalFocus ?? (() => triggerRef.current ?? false)}
    >
      <div className={cn('min-w-0 space-y-3 [overflow-wrap:anywhere]', className)}>{children}</div>
    </ResponsiveDialog>
  );
}

/** Extend the resource's own menu when available. Read-only rows can use the default More trigger. */
export function ResourceDetails({
  label,
  locale,
  children,
  id,
  className,
  triggerLabel,
  finalFocus,
  triggerRef: externalTrigger,
  open: controlled,
  onOpenChange,
  renderMenu,
}: Pick<DetailsPanel, 'label' | 'locale' | 'children' | 'className' | 'finalFocus'> & {
  id?: string | undefined;
  triggerLabel?: string | undefined;
  triggerRef?: DetailsPanel['triggerRef'];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  renderMenu?: (entries: MenuEntry[], triggerRef: DetailsPanel['triggerRef']) => ReactNode;
}) {
  const localTrigger = useRef<HTMLButtonElement>(null);
  const triggerRef = externalTrigger ?? localTrigger;
  const [expanded, setExpanded] = useState<boolean>();
  const open = controlled ?? expanded ?? false;
  // Keep the shell through dismissal even when another entry opened the same dialog.
  if (controlled && expanded === undefined) setExpanded(true);
  function change(next: boolean) {
    setExpanded(next);
    onOpenChange?.(next);
  }
  const entries: MenuEntry[] = [{ type: 'item', label, icon: <InfoIcon />, onSelect: () => change(true) }];
  return (
    <>
      <span id={id} data-slot="resource-details" data-details-label={label} className="contents">
        {renderMenu ? (
          renderMenu(entries, triggerRef)
        ) : (
          <ContentActionMenu
            title={triggerLabel ?? m.report_more({}, locale ? { locale: locale as Locale } : undefined)}
            entries={entries}
            triggerRef={triggerRef}
            closeOnNavigation
          />
        )}
      </span>
      {open || expanded !== undefined ? (
        <ResourceDetailsDialog
          label={label}
          locale={locale}
          className={className}
          triggerRef={triggerRef}
          finalFocus={finalFocus}
          open={open}
          onOpenChange={change}
        >
          {children}
        </ResourceDetailsDialog>
      ) : null}
    </>
  );
}
