import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { UserRound } from 'lucide-react';
import { avatarSrc } from '../media/cover-src';
import { publicIdentity, type BylineAuthor } from './byline-identity';

export function BylinePortrait({ author, size }: { author: BylineAuthor | undefined; size: 'default' | 'sm' | 'lg' }) {
  const person = publicIdentity(author);
  if (!author || !person) {
    return (
      <AccountAvatar accountId={null} size={size}>
        <UserRound className="size-1/2" />
      </AccountAvatar>
    );
  }
  return (
    <AccountAvatar
      accountId={author.id}
      organization={author.kind === 'organization'}
      size={size}
      src={'avatar' in author ? avatarSrc(author.avatar) : undefined}
    >
      {initials(person.name)}
    </AccountAvatar>
  );
}
