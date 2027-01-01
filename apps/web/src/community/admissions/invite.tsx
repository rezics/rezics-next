import { readSparseWindows } from '../../search/read-sparse-windows';
import type { Ref } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { CopyLink } from '../../media/copy-link';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { useAdmissionRead, type AdmissionOwner } from './operation';

export function InvitationLink({ realmId }: { realmId: string }) {
  const href = '/' + getLocale() + '/realms/' + encodeURIComponent(realmId);
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <p>{m.realm_entry_share()}</p>
      <CopyLink key={href} href={href} />
    </div>
  );
}

/** Invitation is a choice at the exact selected account, independent from immediate addition. */
export function InviteOption({
  owner,
  accountId,
  review,
  trigger,
}: {
  owner: AdmissionOwner;
  accountId: string;
  review: () => void;
  trigger: Ref<HTMLButtonElement>;
}) {
  const { observed, refresh } = useAdmissionRead(owner, accountId, async (signal) => {
    const page = await readSparseWindows({
      cursor: null,
      signal,
      current: owner.current,
      read: (cursor, request) => owner.source.queue(owner.realmId, cursor, request),
      next: (value) =>
        value.kind === 'ready' &&
        !value.value.items.length &&
        (value.value.joinPolicy === 'approval_required' || value.value.joinPolicy === 'invite_only')
          ? value.value.next
          : null,
    });
    return page.value;
  });
  if (owner.source.reader === accountId) return null;
  if (!observed) return <span role="status">{m.realm_membership_loading()}</span>;
  if (observed.kind !== 'ready')
    return (
      <Button type="button" variant="ghost" className="ui-control text-start" onClick={refresh}>
        {m.realm_entry_check_invite()}
      </Button>
    );
  const page = observed.value;
  if (page.joinPolicy !== 'approval_required' && page.joinPolicy !== 'invite_only') return null;
  const pending = page.items.find((entry) => entry.accountId === accountId);
  if (pending?.kind === 'invitation') return <InvitationLink realmId={owner.realmId} />;
  if (pending) return <p>{m.realm_entry_review_pending()}</p>;
  return (
    <Button ref={trigger} type="button" className="ui-control text-start" disabled={!owner.current()} onClick={review}>
      {m.realm_entry_invite()}
    </Button>
  );
}
