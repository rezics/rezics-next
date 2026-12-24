import { LockKeyholeIcon } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { useQuery } from '@tanstack/react-query';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { FollowTargetControl } from '../../library/follow-target-control';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session';
import { personalRead, publicRead } from '../../session/reading-policy';
import { subjectHref } from '../../subject/subject-href';
import { formatCount } from '../count';
import { readBookOverviewAuthorCounts } from './book-overview-author-counts';
import { statementDocument } from './documents';
import { statementItems, type Item, type OverviewValue } from './overview';
import { OverviewSection, useOverview } from './overview-section';
import { readPublicSubjectDocument, subjectCanonicalQuery } from './subject-queries';
import { selectedSummary } from './subject-summary-reading/model';
import { isRecord, spoilerLevel } from './shared';
import { SubjectPassage } from './subject-passage';
import { documentExcerpt } from './document-excerpt';
import { DocumentValue } from './document-value';

export function BookOverviewAuthor({ node }: { node: string }) {
  const state = useOverview(node);
  if (!state) return null;
  const { section, value } = state;
  const author = statementItems(section, 'schema:author', 1, value)?.items[0];
  if (!author || author.gated || !author.label.text) return null;
  return <AuthorSection key={author.id} author={author} node={node} value={value} />;
}

function AuthorSection({ author, node, value }: { author: Item; node: string; value: OverviewValue }) {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? (session.subject ?? null) : null;
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const global = realm === undefined;
  const profile = useQuery({
    ...subjectCanonicalQuery(author.id, value.locale),
    ...publicRead,
    enabled: global,
  }).data;
  const summary =
    profile?.kind === 'subject' && profile.value.id === author.id && 'subject' in profile.value
      ? profile.value.subject
      : undefined;
  const choice = summary && selectedSummary(summary, value.locale);
  const content = choice?.statement.value.type === 'value' ? choice.statement.value.content : null;
  const documentId =
    choice &&
    spoilerLevel(choice.statement) <= value.reader.spoilerLevel &&
    isRecord(content) &&
    typeof content.document === 'string'
      ? content.document
      : undefined;
  const digest = isRecord(content) ? content.digest : undefined;
  const observed = useQuery({
    ...publicRead,
    queryKey: ['book-about-author-document', author.id, documentId, digest, value.locale],
    enabled: global && !!documentId,
    queryFn: ({ signal }) =>
      readPublicSubjectDocument({ data: { documentId: documentId!, locale: value.locale }, signal }),
  }).data;
  const biography =
    observed?.ok && choice
      ? statementDocument(author.id, choice.statement, { [choice.statement.id]: observed.document })
      : undefined;
  const counts = useQuery({
    ...personalRead,
    queryKey: ['book-about-author-counts', author.id, value.locale, viewer],
    enabled: global && personalRead.enabled,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      readBookOverviewAuthorCounts({ data: { id: author.id, locale: value.locale, viewer }, signal }),
  }).data;
  const o = { locale: value.locale as never };
  const title = m.subject_about_author({}, o);
  const href = subjectHref({ id: author.id, label: author.label.text }, value.locale).href;
  const portrait = author.summary?.cover;
  const variant = portrait?.variants[0];
  const thumbnail = portrait && variant ? coverSrc(portrait.media, variant.format, variant.width) : undefined;
  const Link = value.link;
  return (
    <OverviewSection id={node} data-slot="book-about-author" headingId={`${node}-title`} title={title}>
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="size-14 sm:size-18">
          {thumbnail && <AvatarImage src={thumbnail} alt="" />}
          <AvatarFallback aria-hidden="true">{Array.from(author.label.text)[0]}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <Link
            href={realm ? `${href}?realm=${encodeURIComponent(realm)}` : href}
            lang={author.label.lang}
            className="font-semibold wrap-anywhere"
          >
            {author.label.text}
          </Link>
          {(counts?.books || counts?.followers !== undefined) && (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground max-[360px]:flex-col max-[360px]:items-start">
              {counts.books && (
                <span>
                  {(counts.books.value === 1 && counts.books.relation === 'exact'
                    ? m.book_overview_author_book
                    : m.book_overview_author_books)({ count: formatCount(counts.books, value.locale) }, o)}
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
                    { count: new Intl.NumberFormat(value.locale).format(counts.followers) },
                    o,
                  )}
                </span>
              )}
            </p>
          )}
        </div>
        <div
          data-slot="book-author-follow"
          className={cn(
            'max-w-[55%] empty:hidden has-[>span[hidden]]:hidden [&_[data-slot=follow-control]]:justify-end',
            '[&_button]:min-h-11 max-sm:[&_button]:px-2 max-sm:[&_[role=combobox]>svg:first-child]:hidden sm:[&_[data-slot=skeleton]]:w-28',
          )}
        >
          <FollowTargetControl targetId={author.id} panelTarget={author.label.text} />
        </div>
      </div>
      {biography && choice && (
        <div data-slot="book-author-biography" className="text-base leading-7">
          <SubjectPassage
            book
            biography
            excerpt={documentExcerpt(biography, 900, { maxParagraphs: 3, paragraphSeparator: '\n', plain: true })}
            language={choice.language}
            locale={value.locale}
          >
            <DocumentValue
              fullWidth
              document={biography}
              lang={choice.language}
              locale={value.locale}
              labels={value.labels}
            />
          </SubjectPassage>
        </div>
      )}
    </OverviewSection>
  );
}
