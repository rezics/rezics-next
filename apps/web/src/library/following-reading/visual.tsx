import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { BookOpen, Folder, Globe, Layers, ListTree, Newspaper, ShieldQuestion, UserRound } from 'lucide-react';
import { SubjectCover } from '../subject-row';
import type { MineFollow } from '../mine-following';

export function followingVisual({ target, targetType }: MineFollow, inspecting = false) {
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
  if (target?.cover) return <SubjectCover subject={target} ratio="2:3" size={inspecting ? 'sm' : 'xs'} />;
  const Icon = !target
    ? ShieldQuestion
    : {
        subject: BookOpen,
        collection: Folder,
        realm: Layers,
        zone: Globe,
        page: Newspaper,
        realm_category: ListTree,
      }[targetType];
  return (
    <span aria-hidden className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
      <Icon className="size-5" />
    </span>
  );
}
