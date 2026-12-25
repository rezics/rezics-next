import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { UserRound } from 'lucide-react';
import { SubjectCover } from '../subject-row';
import type { MineFollow } from '../mine-following';

export function followingVisual(target: MineFollow['target'], inspecting = false) {
  if (target?.accountKind) {
    const name = (typeof target.label === 'string' && target.label.trim()) || target.accountHandle;
    return (
      <AccountAvatar
        accountId={target.avatarAccountId ?? null}
        organization={target.accountKind === 'organization'}
        size={inspecting ? 'xl' : 'lg'}
      >
        {name ? initials(name) : <UserRound aria-hidden />}
      </AccountAvatar>
    );
  }
  return target?.cover ? <SubjectCover subject={target} ratio="2:3" size="sm" /> : null;
}
