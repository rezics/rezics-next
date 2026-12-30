import { ProfilePreview } from '@rezics/ui/profile-preview';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PostAuthorFollow } from './post-author-follow';
import type { ReactElement } from 'react';
import { ProfileCard, type ProfileCardProps } from '../accounts/preview/profile-card';
import { readProfilePreview } from '../accounts/preview/read';
import { useProfileArtwork } from '../accounts/preview/artwork';
import { isCanonicalPublicHandle } from '../accounts/public-profile/handle';
import { AccountPresence } from '../presence/indicators';

type Props = ProfileCardProps & { handle: string; beside?: boolean; previewOnTouch?: boolean };

export function AccountPreview({ children, beside, previewOnTouch, ...props }: Props & { children: ReactElement }) {
  return (
    <ProfilePreview
      beside={!!beside}
      previewOnTouch={!!previewOnTouch}
      name={props.name}
      card={<AccountCard {...props} />}
    >
      {children}
    </ProfilePreview>
  );
}

function AccountCard({ handle, ...props }: Props) {
  const client = useQueryClient();
  const queryKey = ['profile-preview', handle];
  const result = useQuery({
    queryKey,
    queryFn: ({ signal }) => readProfilePreview({ data: handle, signal }),
    enabled: isCanonicalPublicHandle(handle),
    retry: false,
    gcTime: 0,
  }).data;
  const account =
    result && (props.id ? result.id === props.id : (result.name || '@' + handle) === props.name) ? result : null;
  const art = useProfileArtwork(account?.subject);
  // An explicit null from the reading window suppresses even the profile shortcut.
  const action =
    props.action === undefined && account?.subject ? (
      <PostAuthorFollow
        authorId={account.id}
        handle={handle}
        viewerId={null}
        isCurrent={() => client.getQueryData(queryKey) === account}
        render={(button) => button}
      />
    ) : (
      props.action
    );
  return (
    <ProfileCard
      {...props}
      action={action}
      subtitle={'@' + handle}
      status={
        account && !account.organization && !account.automated ? <AccountPresence accountId={account.id} /> : null
      }
      avatar={account?.avatar ?? props.avatar ?? art.avatar}
      banner={art.banner}
      bio={account?.bio ?? props.bio}
      verifiedAs={account?.verifiedAs}
      organization={account?.organization ?? !!props.organization}
    />
  );
}
