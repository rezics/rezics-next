import { ImportDeparture } from '../../features/import-review/departure';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { actionClass } from '../private-export/controls';
import { Button } from '@rezics/ui/shadcn/button';

export function ArchiveRecoveryDeparture({
  active,
  locked,
  busy,
  canCancel,
  onLeave,
  onCancel,
}: {
  active: boolean;
  locked: boolean;
  busy: boolean;
  canCancel: boolean;
  onLeave: () => void;
  onCancel: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  return (
    <div className="flex flex-wrap gap-3">
      {canCancel ? (
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={busy || locked}
          onClick={() => setConfirmCancel(true)}
        >
          {m.library_archive_recovery_cancel()}
        </Button>
      ) : null}
      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.library_archive_recovery_cancel_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.library_archive_recovery_cancel_help()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={actionClass} disabled={busy} onClick={() => setConfirmCancel(false)}>
              {m.library_archive_recovery_stay()}
            </AlertDialogCancel>
            <AlertDialogAction
              className={actionClass}
              disabled={busy || locked}
              onClick={() => {
                setConfirmCancel(false);
                onCancel();
              }}
            >
              {m.library_archive_recovery_confirm_cancel()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ImportDeparture
        active={active}
        locked={locked}
        title={m.library_archive_recovery_leave_title()}
        description={locked ? m.library_archive_recovery_leave_pending() : m.library_archive_recovery_leave_help()}
        stayLabel={m.library_archive_recovery_stay()}
        leaveLabel={m.library_archive_recovery_leave()}
        className={actionClass}
        onDiscard={onLeave}
      />
    </div>
  );
}
