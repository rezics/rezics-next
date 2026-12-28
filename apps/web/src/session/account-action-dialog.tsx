import type { ReactElement, ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import { AccountEntryActions } from './account-entry-actions';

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
          <DialogHeader className="min-w-0">
            <DialogTitle className="leading-snug">{action.label}</DialogTitle>
            <DialogDescription className="max-h-[35dvh] overflow-auto wrap-anywhere">
              <bdi className={action.detail ? 'block font-medium text-foreground' : undefined}>{action.target}</bdi>
              {action.detail}
            </DialogDescription>
          </DialogHeader>
        ) : (
          <DialogTitle>{m.account_action_dialog_title()}</DialogTitle>
        )}
        <DialogFooter className={action ? 'flex-col' : undefined}>
          <AccountEntryActions returnTo={returnTo} primary={action ? 'sign-in' : 'create'} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
