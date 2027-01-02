import { useGameText } from './game-text';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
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
import { type AriaAttributes, type ReactElement, useState } from 'react';
import { Failure, useAction } from './actions';

export function ConfirmAction({
  label,
  triggerProps,
  title,
  description,
  disabled,
  destructive,
  confirm,
}: {
  label: string;
  triggerProps?: Pick<AriaAttributes, 'aria-label' | 'aria-describedby'>;
  title: string | ReactElement;
  description: string | ReactElement;
  disabled?: boolean;
  destructive?: boolean;
  confirm: () => Promise<unknown>;
}) {
  const t = useGameText();
  const [open, setOpen] = useState(false);
  const action = useAction();
  useLoadingFeedback(open && action.pending, 'cover');
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!action.pending) setOpen(next);
      }}
    >
      <AlertDialogTrigger render={<Button variant="outline" size="sm" disabled={disabled} {...triggerProps} />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-auto wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <Failure error={action.error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={action.pending}>{t('Cancel', '取消', '取消')}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                await confirm();
                setOpen(false);
              })
            }
          >
            {action.pending ? t('Working…', '正在处理…', '正在處理…') : label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
