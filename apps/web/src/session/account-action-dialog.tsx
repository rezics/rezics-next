import type { ReactElement } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Dialog, DialogContent, DialogFooter, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref, websiteSignUpHref } from './return-target';

type AccountActionDialogProps = {
  returnTo: string;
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
export function AccountActionDialog({ returnTo, trigger, open, onOpenChange, finalFocus }: AccountActionDialogProps) {
  return (
    <Dialog {...(open === undefined ? {} : { open, onOpenChange })}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent {...(finalFocus ? { finalFocus } : {})}>
        <DialogTitle>{m.account_action_dialog_title()}</DialogTitle>
        <DialogFooter>
          <a
            href={websiteSignInHref(returnTo)}
            className={cn(buttonVariants({ variant: 'outline' }), 'pointer-coarse:min-h-11')}
          >
            {m.account_sign_in()}
          </a>
          <a href={websiteSignUpHref(returnTo)} className={cn(buttonVariants(), 'pointer-coarse:min-h-11')}>
            {m.account_action_create_account()}
          </a>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
