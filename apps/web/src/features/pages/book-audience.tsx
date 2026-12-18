import { createContext, useContext, useId } from 'react';
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { BookShareDialog } from '../../media/book-share-dialog';
import { formatCount, type Count } from '../count';
import { OverviewSection } from './overview-section';

type ReaderPortrait = { id: string; initials: string; avatar?: string };
type ReadingGroup = { count: Count; portraits?: readonly ReaderPortrait[] };
type Friend = ReaderPortrait & { name: string; state: 'reading' | 'read' };

type CountLabel = (formatted: string, count: Count) => string;
type AudienceLabels = {
  language: string;
  readingSummary: string;
  reading: CountLabel;
  wantToRead: CountLabel;
  friends: string;
  emptyFriends: string;
  friendActivity: Record<Friend['state'], string>;
  recommend: string;
};

export type BookAudience = {
  subjectId: string;
  labels: AudienceLabels;
  reading?: ReadingGroup;
  wantToRead?: ReadingGroup;
  friends?: readonly Friend[];
  recommendation?: { href: string; title: string };
};

const BookAudienceContext = createContext<BookAudience | undefined>(undefined);
export const BookAudienceProvider = BookAudienceContext.Provider;

export function useBookAudience(subjectId: string) {
  const audience = useContext(BookAudienceContext);
  return audience?.subjectId === subjectId ? audience : undefined;
}

function ReaderAvatar({ reader, compact = false }: { reader: ReaderPortrait; compact?: boolean }) {
  return (
    <Avatar size={compact ? 'sm' : 'default'} className={compact ? undefined : 'sm:size-9'} aria-hidden="true">
      {reader.avatar && <AvatarImage src={reader.avatar} alt="" />}
      <AvatarFallback>{reader.initials}</AvatarFallback>
    </Avatar>
  );
}

function ReadingStatusItem({ group, label, locale }: { group: ReadingGroup; label: CountLabel; locale: string }) {
  return (
    <li className="flex min-w-0 items-center gap-3">
      {!!group.portraits?.length && (
        <AvatarGroup aria-hidden="true" className="shrink-0 -space-x-2.5">
          {group.portraits.slice(0, 3).map((reader) => (
            <ReaderAvatar key={reader.id} reader={reader} />
          ))}
        </AvatarGroup>
      )}
      <span className="min-w-0">{label(formatCount(group.count, locale), group.count)}</span>
    </li>
  );
}

type AudienceProps = { subjectId: string; locale: string };

/** The summary shows only status counts supplied for this Book. */
export function BookReadingStatus({ subjectId, locale }: AudienceProps) {
  const audience = useBookAudience(subjectId);
  if (!audience?.reading && !audience?.wantToRead) return null;
  const { reading, wantToRead, labels } = audience;

  return (
    <ul
      data-slot="book-reading-status"
      aria-label={labels.readingSummary}
      lang={labels.language}
      className="grid min-w-0 gap-4 border-y border-border py-4 text-sm sm:grid-cols-2 sm:py-5"
    >
      {reading && <ReadingStatusItem group={reading} label={labels.reading} locale={locale} />}
      {wantToRead && <ReadingStatusItem group={wantToRead} label={labels.wantToRead} locale={locale} />}
    </ul>
  );
}

/** Undefined audience data carries no claim about whom the reader follows. */
export function BookFriendsFollowing({ subjectId }: AudienceProps) {
  const headingId = useId();
  const audience = useBookAudience(subjectId);
  if (!audience?.friends) return null;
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
              <ReaderAvatar compact reader={friend} />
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
