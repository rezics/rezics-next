import { useEffect, type ReactNode } from 'react';
import { SubjectReviewProfileContext } from '../../features/pages/subject-review-row';
import { prepareReviewFollow } from '../../kernel/fake/account-follows';

/** The showcase supplies counts. The byline uses the actual on-demand account and Follow controls. */
export function SubjectReviewProfileStory({
  threadId,
  reviewer,
  reviewCount,
  followerCount,
  children,
}: {
  threadId: string;
  reviewer: { id: string; handle: string; displayName: string };
  reviewCount: number;
  followerCount: number;
  children: ReactNode;
}) {
  useEffect(() => prepareReviewFollow(reviewer), [reviewer]);
  return (
    <SubjectReviewProfileContext
      value={{
        [threadId]: {
          authorId: reviewer.id,
          reviewCount,
          followerCount: (following) => followerCount + Number(following),
        },
      }}
    >
      {children}
    </SubjectReviewProfileContext>
  );
}
