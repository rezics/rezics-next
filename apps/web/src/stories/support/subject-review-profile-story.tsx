import { useState, type ReactNode } from 'react';
import { SubjectReviewProfileContext } from '../../features/pages/subject-review-row';
import { FollowControl } from '../../library/follow-control';
import { getLocale } from '../../paraglide/runtime.js';

/** The showcase supplies optional profile data and a visit-local Follow write. It makes no account or follow requests. */
export function SubjectReviewProfileStory({
  threadId,
  reviewer,
  reviewCount,
  followerCount,
  children,
}: {
  threadId: string;
  reviewer: { id: string; displayName: string };
  reviewCount: number;
  followerCount: number;
  children: ReactNode;
}) {
  const [following, setFollowing] = useState(false);
  return (
    <SubjectReviewProfileContext
      value={{
        [threadId]: {
          authorId: reviewer.id,
          reviewCount,
          followerCount: followerCount + Number(following),
          follow: (
            <FollowControl
              locale={getLocale()}
              targetId={reviewer.id}
              labelContext={reviewer.displayName}
              initial={{ state: 'ready', following }}
              canFollow
              canRemove
              ready
              write={async ({ following }) => ({ ok: true, following })}
              onChange={setFollowing}
            />
          ),
        },
      }}
    >
      {children}
    </SubjectReviewProfileContext>
  );
}
