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
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type ReactElement, type ReactNode } from 'react';
import type { Labels } from './copy';

type Props = {
  title: ReactNode;
  explanation: string;
  action: string;
  t: Labels;
  confirm: () => void;
  cancel?: () => void;
  trigger?: ReactElement;
};

export function Confirm({ title, explanation, action, t, confirm, cancel, trigger }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog
      open={trigger ? open : true}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) cancel?.();
      }}
    >
      {trigger && <AlertDialogTrigger render={trigger} />}
      <AlertDialogContent className="wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{explanation}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="ui-control">{t.cancel}</AlertDialogCancel>
          <AlertDialogAction
            className="ui-control"
            onClick={() => {
              setOpen(false);
              confirm();
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Remove({ title, t, remove }: { title: ReactNode; t: Labels; remove: () => void }) {
  return (
    <Confirm
      t={t}
      title={title}
      explanation={t.remove}
      action={t.delete}
      confirm={remove}
      trigger={
        <Button className="ui-control-sm" variant="ghost" type="button">
          {t.delete}
        </Button>
      }
    />
  );
}
