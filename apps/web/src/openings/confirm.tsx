import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { action } from './shared';

export function Confirm({
  label,
  description,
  disabled,
  onConfirm,
  destructive = false,
}: {
  label: string;
  description: string;
  disabled: boolean;
  onConfirm: () => void;
  destructive?: boolean;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        disabled={disabled}
        render={<Button variant={destructive ? 'destructive' : 'default'} className={action} />}
      >
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent initialFocus={cancel} className="max-h-[85dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{label}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line wrap-anywhere">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} className={action}>
            {m.action_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            disabled={disabled}
            className={action}
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
