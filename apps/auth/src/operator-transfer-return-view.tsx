import { X } from 'lucide-react';
import type { RefObject } from 'react';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import type { TransferReturnEntry } from './operator-transfer-return';

const descriptions: Record<TransferReturnEntry, () => string> = {
  review: () => m.auth_transfer_return_review(),
  'saved-step': () => m.auth_transfer_return_saved(),
  'source-unknown': () => m.auth_transfer_return_unknown(),
  'source-acknowledged': () => m.auth_transfer_return_acknowledged(),
  'destination-accepted': () => m.auth_transfer_return_accepted(),
  unreadable: () => m.auth_transfer_recovery_unreadable(),
};

export function OperatorTransferReturnView({
  entries,
  focusRef,
  onDismiss,
}: {
  entries: TransferReturnEntry[];
  focusRef?: RefObject<HTMLHeadingElement | null>;
  onDismiss: () => void;
}) {
  if (!entries.length) return null;
  return (
    <section
      aria-labelledby="transfer-return-heading"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b pb-4 text-sm"
    >
      <h2
        id="transfer-return-heading"
        ref={focusRef}
        tabIndex={-1}
        className="min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        {m.auth_transfer_return_heading()}
      </h2>
      {entries.map((entry) => (
        <p className="col-span-full" key={entry}>
          {descriptions[entry]()}
        </p>
      ))}
      <p className="col-span-full text-muted-foreground">{m.auth_transfer_return_separate()}</p>
      <Button
        title={m.auth_transfer_return_dismiss()}
        className="col-start-2 row-start-1 max-sm:size-11 max-sm:p-0"
        type="button"
        variant="outline"
        onClick={onDismiss}
      >
        <X aria-hidden="true" className="sm:hidden" />
        <span className="max-sm:sr-only">{m.auth_transfer_return_dismiss()}</span>
      </Button>
    </section>
  );
}
