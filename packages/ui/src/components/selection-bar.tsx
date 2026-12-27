import type { ReactNode } from 'react';
import { EllipsisIcon } from 'lucide-react';
import { Button } from '../shadcn/button.tsx';
import { useIsMobile } from '../hooks/use-mobile';
import { Menu } from './menu.tsx';

export interface SelectionBarProps {
  count: number;
  label: (count: number) => ReactNode;
  actions: ReactNode;
  primaryAction?: ReactNode;
  statusMessage?: ReactNode;
  onCancel: () => void;
  cancelLabel: string;
  moreLabel: string;
  ariaLabel?: string;
  bottomOffset?: string;
}
export function SelectionBar({
  count,
  label,
  actions,
  primaryAction,
  statusMessage,
  onCancel,
  cancelLabel,
  moreLabel,
  ariaLabel,
  bottomOffset,
}: SelectionBarProps) {
  const hasSecondaryActions = actions != null && typeof actions !== 'boolean';
  const mobile = useIsMobile();
  return (
    <div
      role={ariaLabel ? 'region' : undefined}
      aria-label={ariaLabel}
      data-slot="selection-bar"
      className="fixed inset-x-0 z-40 flex flex-wrap items-center justify-between gap-2 wrap-anywhere border-t bg-background p-3"
      style={{ bottom: bottomOffset ?? 'calc(env(safe-area-inset-bottom, 0px) + var(--bottom-nav-height, 0px))' }}
    >
      {statusMessage ? (
        <p role="status" className="w-full text-sm">
          {statusMessage}
        </p>
      ) : null}
      <span aria-live="polite" aria-atomic="true">
        {label(count)}
      </span>
      <div className="ms-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
        {primaryAction}
        {hasSecondaryActions &&
          (mobile ? (
            // A command can retire this whole selection, including its sheet.
            <Menu
              closeOnNavigation
              title={moreLabel}
              content={actions}
              trigger={
                <Button type="button" variant="outline" size="icon" className="ui-touch-target" aria-label={moreLabel}>
                  <EllipsisIcon aria-hidden="true" />
                </Button>
              }
            />
          ) : (
            actions
          ))}
        <Button type="button" variant="outline" className="ui-control" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}
