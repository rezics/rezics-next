import { createContext, useContext, useId } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { BookShareDialog } from '../../media/book-share-dialog';
import { AudienceAvatar, type AudiencePortrait } from './work-audience';
import { OverviewSection } from './overview-section';

type Friend = AudiencePortrait & { name: string; state: 'reading' | 'read' };

type AudienceLabels = {
  language: string;
  friends: string;
  emptyFriends: string;
  friendActivity: Record<Friend['state'], string>;
  recommend: string;
};

export type BookAudience = {
  subjectId: string;
  labels: AudienceLabels;
  friends: readonly Friend[];
  recommendation?: { href: string; title: string };
};

const BookAudienceContext = createContext<BookAudience | undefined>(undefined);
export const BookAudienceProvider = BookAudienceContext.Provider;

/** Undefined audience data carries no claim about whom the reader follows. */
export function BookFriendsFollowing({ subjectId }: { subjectId: string }) {
  const headingId = useId();
  const audience = useContext(BookAudienceContext);
  if (audience?.subjectId !== subjectId) return null;
  const { friends, labels, recommendation } = audience;

  return (
    <OverviewSection
      data-slot="book-friends-following"
      headingId={headingId}
      title={labels.friends}
      titleLang={labels.language}
      lang={labels.language}
      className="border-t border-border pt-5"
    >
      {friends.length ? (
        <ul className="divide-y text-sm">
          {friends.map((friend) => (
            <li key={friend.id} className="flex min-w-0 items-center gap-3 py-3 first:pt-0 last:pb-0">
              <AudienceAvatar compact portrait={friend} />
              <div className="min-w-0 wrap-break-word">
                <div className="font-medium">{friend.name}</div>
                <div className="text-muted-foreground">{labels.friendActivity[friend.state]}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-muted px-4 py-4 text-sm sm:px-5">
          <p>{labels.emptyFriends}</p>
          {recommendation && (
            <BookShareDialog
              key={recommendation.href}
              {...recommendation}
              trigger={
                <Button variant="link" className="ui-control min-w-0 justify-start px-0 text-start underline">
                  {labels.recommend}
                </Button>
              }
            />
          )}
        </div>
      )}
    </OverviewSection>
  );
}
