import { ArrowRight, LockKeyhole } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { RealmPolicy } from '../realm-policy';

/** The same public policy appears before and after a reader signs in. */
export function RealmListingStatus({
  visibility,
  joinPolicy,
  locale,
}: Pick<RealmPolicy, 'visibility' | 'joinPolicy'> & { locale: Locale }) {
  const options = { locale };
  const reading = visibility === 'protected' ? m.realm_policy_private({}, options) : m.realm_setup_public({}, options);
  const joining = {
    open: m.realm_policy_open,
    approval_required: m.realm_policy_approval,
    invite_only: m.realm_policy_invite,
    closed: m.realm_policy_closed,
  }[joinPolicy]({}, options);
  return (
    <span className="inline-flex max-w-full grow items-center justify-between gap-3 text-sm/5 text-muted-foreground">
      <span className="inline-flex max-w-full items-start gap-1.5">
        {visibility === 'protected' && <LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
        <span>
          {reading} · {joining}
        </span>
      </span>
      {visibility === 'protected' && (
        <span aria-hidden="true" className="inline-flex items-center gap-1 font-medium text-foreground">
          <span className="hidden sm:inline">{m.realm_entry_open({}, options)}</span>
          <ArrowRight className="size-4 shrink-0 rtl:rotate-180" />
        </span>
      )}
    </span>
  );
}
