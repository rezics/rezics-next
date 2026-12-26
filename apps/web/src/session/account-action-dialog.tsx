import type { ReactElement, ReactNode } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref, websiteSignUpHref } from './return-target';

type AccountActionDialogProps = {
  returnTo: string;
  action?: { label: string; target: string; detail?: ReactNode };
} & (
  | { trigger: ReactElement; open?: never; onOpenChange?: never; finalFocus?: never }
  | {
      trigger?: never;
      open: boolean;
      onOpenChange: (open: boolean) => void;
      finalFocus?: () => HTMLElement | null;
    }
);

/** Protect a named action while keeping account creation and sign-in on the Auth service. */
export function AccountActionDialog({
  returnTo,
  action,
  trigger,
  open,
  onOpenChange,
  finalFocus,
}: AccountActionDialogProps) {
  return (
    <Dialog {...(open === undefined ? {} : { open, onOpenChange })}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent {...(finalFocus ? { finalFocus } : {})}>
        {action ? (
          <div className="min-w-0 space-y-2">
            <DialogTitle className="pe-8 leading-snug">{action.label}</DialogTitle>
            <DialogDescription className="max-h-[35dvh] overflow-auto wrap-anywhere">
              <bdi className={action.detail ? 'block font-medium text-foreground' : undefined}>{action.target}</bdi>
              {action.detail}
            </DialogDescription>
          </div>
        ) : (
          <DialogTitle>{m.account_action_dialog_title()}</DialogTitle>
        )}
        <DialogFooter className={action ? 'flex-col' : undefined}>
          <a
            href={websiteSignInHref(returnTo)}
            className={cn(buttonVariants({ variant: action ? 'default' : 'outline' }), 'ui-control')}
          >
            {m.account_sign_in()}
          </a>
          <a
            href={websiteSignUpHref(returnTo)}
            className={cn(buttonVariants({ variant: action ? 'outline' : 'default' }), 'ui-control')}
          >
            {m.account_action_create_account()}
          </a>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
