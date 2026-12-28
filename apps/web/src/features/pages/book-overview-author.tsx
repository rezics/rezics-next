import { AuthorPreview, useAuthorProfile } from './author-preview';
import { cn } from '@rezics/ui/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { FollowTargetControl } from '../../library/follow-target-control';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import type { Item, OverviewValue } from './overview-context';
import { statementItems } from './overview-statement-items';
import { OverviewSection, useOverview } from './overview-section';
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
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const { choice, biography, stats } = useAuthorProfile(author.id, value.locale, value.reader, realm === undefined);
  const o = { locale: value.locale as never };
  const title = m.subject_about_author({}, o);
  const href = subjectHref({ id: author.id, label: author.label.text }, value.locale).href;
  const destination = realm ? `${href}?realm=${encodeURIComponent(realm)}` : href;
  const portrait = author.summary?.cover;
  const variant = portrait?.variants[0];
  const thumbnail =
    portrait && !portrait.withheld && variant ? coverSrc(portrait.media, variant.format, variant.width) : undefined;
  const Link = value.link;
  return (
    <OverviewSection id={node} data-slot="book-about-author" headingId={`${node}-title`} title={title}>
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="size-14 sm:size-18">
          {thumbnail && <AvatarImage src={thumbnail} alt="" />}
          <AvatarFallback aria-hidden="true">{Array.from(author.label.text)[0]}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <AuthorPreview
            id={author.id}
            name={author.label.text}
            locale={value.locale}
            reader={value.reader}
            link={Link}
            href={destination}
          >
            <Link href={destination} lang={author.label.lang} className="font-semibold wrap-anywhere">
              {author.label.text}
            </Link>
          </AuthorPreview>
          {stats}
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
