import { m } from '../paraglide/messages.js';
import { StaffDestination } from './destination';

export function RealmClaims() {
  return (
    <div className="max-w-xl space-y-2">
      <p className="text-sm text-muted-foreground">{m.realm_review_intro()}</p>
      <StaffDestination tool="claims" />
    </div>
  );
}
