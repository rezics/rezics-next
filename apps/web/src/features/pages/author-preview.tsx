import { LockKeyholeIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ProfilePreview } from '@rezics/ui/profile-preview';
import { ProfileCard } from '../../accounts/preview/profile-card';
import { useProfileArtwork } from '../../accounts/preview/artwork';
import { FollowTargetControl } from '../../library/follow-target-control';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session';
import { personalRead, publicRead } from '../../session/reading-policy';
import type { Reader } from '../../subject/reader';
import { formatCount } from '../count';
import { readBookOverviewAuthorCounts } from './book-overview-author-counts';
import { statementDocument } from './documents';
import { readPublicSubjectDocument, subjectCanonicalQuery } from './subject-queries';
import { selectedSummary } from './subject-summary-reading/model';
import { isRecord, spoilerLevel, pageText, type PageLink } from './shared';
import { documentExcerpt } from './document-excerpt';

export function useAuthorProfile(id: string, locale: string, reader: Reader, global: boolean) {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const profile = useQuery({
    ...subjectCanonicalQuery(id, locale),
    ...publicRead,
    enabled: global,
  }).data;
  const summary =
    global && profile?.kind === 'subject' && profile.value.id === id && 'subject' in profile.value
      ? profile.value.subject
      : undefined;
  const choice = summary && selectedSummary(summary, locale);
  const content = choice?.statement.value.type === 'value' ? choice.statement.value.content : null;
  const documentId =
    choice &&
    spoilerLevel(choice.statement) <= reader.spoilerLevel &&
    isRecord(content) &&
    typeof content.document === 'string'
      ? content.document
      : undefined;
  const digest = isRecord(content) ? content.digest : undefined;
  const observed = useQuery({
    ...publicRead,
    queryKey: ['book-about-author-document', id, documentId, digest, locale],
    enabled: global && !!documentId,
    queryFn: ({ signal }) => readPublicSubjectDocument({ data: { documentId: documentId!, locale }, signal }),
  }).data;
  const biography =
    observed?.ok && choice
      ? statementDocument(id, choice.statement, { [choice.statement.id]: observed.document })
      : undefined;
  const counts = useQuery({
    ...personalRead,
    queryKey: ['library-private-follow-counts', viewer, 'book-author', id, locale],
    enabled: global && personalRead.enabled,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => readBookOverviewAuthorCounts({ data: { id, locale, viewer }, signal }),
  }).data;

  const o = { locale: locale as never };
  const stats = global && (counts?.books || counts?.followers !== undefined) && (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground max-[360px]:flex-col max-[360px]:items-start">
      {counts.books && (
        <span>
          {(counts.books.value === 1 && counts.books.relation === 'exact'
            ? m.book_overview_author_book
            : m.book_overview_author_books)({ count: formatCount(counts.books, locale) }, o)}
        </span>
      )}
      {counts.books && counts.followers !== undefined && (
        <span aria-hidden="true" className="hidden sm:inline">
          ·
        </span>
      )}
      {counts.followers !== undefined && (
        <span title={m.library_follow_counts_description({}, o)}>
          <LockKeyholeIcon aria-label={m.library_visibility_private({}, o)} className="me-1 inline size-3" />
          {(counts.followers === 1 ? m.book_overview_author_follower : m.book_overview_author_followers)(
            { count: new Intl.NumberFormat(locale).format(counts.followers) },
            o,
          )}
        </span>
      )}
    </p>
  );
  return { choice, biography, stats, description: pageText(summary?.descriptions, locale) };
}

type Author = { id: string; name: string; href: string; locale: string; reader: Reader; link: PageLink };

export function AuthorPreview({ children, ...author }: Author & { children: ReactElement }) {
  return (
    <ProfilePreview name={author.name} card={<AuthorCard {...author} />}>
      {children}
    </ProfilePreview>
  );
}

function AuthorCard({ id, name, href, locale, reader, link }: Author) {
  // The link keeps the reading context. The card uses the author's own public profile.
  const { choice, biography, stats, description } = useAuthorProfile(id, locale, reader, true);
  const art = useProfileArtwork(id);
  const excerpt = biography && documentExcerpt(biography, 420, { plain: true });
  return (
    <ProfileCard
      id={id}
      name={name}
      href={href}
      link={link}
      avatar={art.avatar ?? art.cover}
      banner={art.banner}
      bio={excerpt?.text || description.text}
      bioLang={excerpt?.text ? choice?.language : description.lang}
      stats={stats}
      action={
        <div className="[&_button]:rounded-full [&_a]:rounded-full [&_button]:min-w-20 [&_button:not(:has(svg))]:bg-foreground [&_button:not(:has(svg))]:text-background">
          <FollowTargetControl targetId={id} panelTarget={name} chooseAudience />
        </div>
      }
    />
  );
}
