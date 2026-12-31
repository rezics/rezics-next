import { ChevronDownIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from '../shadcn/button.tsx';
import { cn } from '../utils.ts';

type BarProps = {
  label: string;
  className?: string;
};

/** Mixed links, forms and menus keep their own focus and keyboard behavior. */
export function ListToolbar({
  label,
  scope,
  scopeClassName,
  fields,
  sort,
  filters,
  view,
  actions,
  className,
}: BarProps & {
  scope?: ReactNode;
  scopeClassName?: string;
  /** Always visible inputs or choices precede the compact controls. */
  fields?: ReactNode;
  sort?: ReactNode;
  filters?: ReactNode;
  view?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="list-toolbar"
      className={cn('@container/toolbar flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5', className)}
    >
      {scope != null && (
        <div className={cn('me-auto flex min-w-0 flex-wrap items-center gap-2 empty:hidden', scopeClassName)}>
          {scope}
        </div>
      )}
      {fields}
      {sort}
      {filters}
      {view}
      {actions}
    </div>
  );
}

/** Keep the affected document or record next to its commands, with its main action last. */
export function ActionBar({
  label,
  context,
  children,
  primary,
  className,
}: BarProps & {
  context?: ReactNode;
  children?: ReactNode;
  primary?: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="action-bar"
      className={cn('@container/toolbar flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1', className)}
    >
      {context != null && (
        <div className="me-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere empty:hidden">
          {context}
        </div>
      )}
      {children}
      {primary}
    </div>
  );
}

type ToolbarButtonProps = Omit<ComponentProps<typeof Button>, 'children' | 'className'> & {
  label: string;
  icon?: ReactNode;
  disclosure?: boolean;
  compact?: boolean;
  className?: string | undefined;
};

/** Give the same trigger to an immediate command, a menu or a panel with an Apply step. */
export function ToolbarButton({ label, icon, disclosure, compact, className, ...props }: ToolbarButtonProps) {
  const collapse = compact && icon != null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={label}
      title={collapse ? label : undefined}
      {...props}
      className={cn(
        'ui-control-sm min-w-0 gap-1.5 rounded-lg px-2 text-start font-medium',
        collapse && 'max-sm:px-1.5 @max-[40rem]/toolbar:px-1.5',
        className,
      )}
    >
      {icon != null && (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {icon}
        </span>
      )}
      <span className={cn('min-w-0', collapse && 'max-sm:hidden @max-[40rem]/toolbar:hidden')}>{label}</span>
      {disclosure && (
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground',
            collapse && 'max-sm:hidden @max-[40rem]/toolbar:hidden',
          )}
        />
      )}
    </Button>
  );
}
