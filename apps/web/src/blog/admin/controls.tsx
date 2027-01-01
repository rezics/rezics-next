import type { PageRole, PageVisibility } from '@rezics/blog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

export const frame = 'mx-auto w-full max-w-4xl min-w-0 space-y-6 px-4 py-5 wrap-anywhere md:px-8 md:py-8';
export const heading = 'text-2xl font-semibold tracking-tight text-balance sm:text-3xl';
export const subheading = 'text-lg font-semibold tracking-tight';
export const secondary = 'text-sm text-muted-foreground';
export const actions = 'flex min-w-0 flex-wrap items-center gap-2';
export const link =
  'inline-flex items-center gap-1 min-h-11 text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring';
export const primary = buttonVariants({ className: 'ui-control' });
export const outline = buttonVariants({ variant: 'outline', className: 'ui-control' });

export function roleLabel(role: PageRole) {
  return {
    owner: m.access_role_owner(),
    admin: m.blog_admin_administrator(),
    editor: m.blog_admin_editor(),
    designer: m.blog_admin_designer(),
    author: m.blog_admin_author(),
    analyst: m.blog_admin_analyst(),
  }[role];
}

export function audience(value: PageVisibility) {
  return {
    public: m.settings_privacy_public(),
    unlisted: m.settings_privacy_unlisted(),
    private: m.settings_privacy_private(),
  }[value];
}

export function Confirm({
  label,
  title,
  detail,
  disabled,
  confirm,
  destructive = false,
  compact = false,
  icon,
  children,
}: {
  label: string;
  title: string;
  detail: string;
  disabled: boolean;
  confirm: () => void;
  destructive?: boolean;
  compact?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            size={icon ? 'icon' : compact ? 'sm' : 'default'}
            className={compact ? 'ui-touch-target' : 'ui-control'}
            variant={compact ? 'ghost' : destructive ? 'destructive' : 'default'}
          />
        }
        disabled={disabled}
        title={icon ? label : undefined}
      >
        {icon ? (
          <>
            {icon}
            <span className="sr-only">
              {label} · {title}
            </span>
          </>
        ) : (
          label
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">{detail}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>{m.action_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            disabled={disabled}
            variant={destructive ? 'destructive' : 'default'}
            onClick={() => {
              setOpen(false);
              confirm();
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
