import { useContext } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useReaderVisit } from '../../reader/lifetime/index';
import { CreatorCenter } from '../../studio/creator-center';
import { StudioMessage, StudioPreparing } from '../../studio/visit-state';
import { callInteractive } from '../client';
import type { Role, StudioAddress } from './address';
import { Queue } from './queue';
import { Session } from './session';
import { InteractiveClient } from '../context';

export default function InteractiveVisit({
  accountId,
  address,
  current,
}: {
  accountId: string;
  address: StudioAddress;
  current: () => boolean;
}) {
  const visit = useReaderVisit(JSON.stringify(address), getLocale(), getLocale);
  const call = useContext(InteractiveClient) ?? callInteractive;
  const author = useOperationAdmission('interactive_post.begin', undefined, true);
  const reviewer = useOperationAdmission('interactive_post.decide', undefined, true);
  if ([author, reviewer].includes('unknown')) return <StudioPreparing />;
  const roles: Role[] = [];
  if (author === 'available') roles.push('author');
  if (reviewer === 'available') roles.push('reviewer');
  const role = address.role ?? roles[0];
  if (!role || !roles.includes(role)) return <StudioMessage message={m.studio_interactive_unavailable()} />;

  return (
    <CreatorCenter section="interactive">
      <Session.Provider value={{ accountId, role, call, current: () => visit.current() && current() }}>
        <Queue key={role} roles={roles} approvalId={address.approvalId} />
      </Session.Provider>
    </CreatorCenter>
  );
}
