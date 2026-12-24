import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { m } from './paraglide/messages.js';
import type { RenameHistory } from './rename-recovery';

/** Independent of current authority: these messages must never take private arguments. */
export function RenameRecoveryNotice({ history, observed = false }: { history: RenameHistory; observed?: boolean }) {
  if (history === 'none') return null;
  return (
    <Alert role="status" tabIndex={-1} data-rename-history>
      <AlertDescription>
        {history === 'unknown' ? m.auth_rename_unknown() : m.auth_rename_acknowledged()}
        {history === 'unknown' && observed ? <p>{m.auth_rename_observation()}</p> : null}
      </AlertDescription>
    </Alert>
  );
}
