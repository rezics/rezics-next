import { Cover, usableCoverVariants } from '@rezics/ui/cover';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowRight } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { CoverCredit } from '../../shell/cover-credit';
import { m } from '../../paraglide/messages.js';
import type { CommunityVisitApplication, RealmPublicationCategory } from '../contract/visit';
import type { PublishedSubject } from '../realm-page-model';
import { realmShelfRow } from '../realm-reading-return';
import { categoryPresentation, subjectTitle } from './category-presentation';

export function CategoryRow({
  category,
  application,
  subject,
  realmId,
  back,
  itemRef,
  current,
}: {
  category: RealmPublicationCategory;
  application: Pick<CommunityVisitApplication, 'locale' | 'publicationHref' | 'coverSrc'>;
  subject: PublishedSubject;
  realmId: string;
  back: string;
  itemRef: ((node: HTMLElement | null) => void) | undefined;
  current: () => boolean;
}) {
  const label = useId();
  const { locale, publicationHref, coverSrc } = application;
  const title = subjectTitle(subject, locale) ?? m.library_subject_unavailable();
  const cover = subject.cover && usableCoverVariants(subject.cover.variants).length ? subject.cover : null;
  const { icon: Icon } = categoryPresentation[category];
  const publication = { id: subject.id, label: title };
  function guard(event: MouseEvent<HTMLElement>) {
    if (!current()) event.preventDefault();
  }

  return (
    <ListRow
      id={`realm-${realmShelfRow[category]}-${subject.id}`}
      ref={itemRef}
      tabIndex={-1}
      className="flex min-h-11 min-w-0 scroll-my-28 items-center gap-3 rounded-lg px-2 py-2 sm:min-h-14 focus-visible:outline-2 focus-visible:outline-ring"
      onClickCapture={guard}
      onAuxClickCapture={guard}
      onContextMenu={guard}
    >
      <ListRowLink
        className="inset-y-0 sm:inset-y-1"
        href={publicationHref(publication, realmId, back, locale, 'discussion')}
        aria-labelledby={label}
        aria-describedby={`${label}-action`}
      />
      {cover ? (
        <Cover
          size="xs"
          className="pointer-events-none [&_button]:pointer-events-auto"
          ratio={category === 'works' ? '2:3' : '1:1'}
          decorative
          subject={{ id: subject.id, title, types: subject.types }}
          cover={cover}
          src={coverSrc}
          labels={{ withheld: m.subject_cover_withheld(), reveal: m.subject_cover_reveal() }}
        />
      ) : (
        <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0 flex-1">
        <h3 id={label} className="text-base leading-snug font-semibold wrap-anywhere">
          <bdi>{title}</bdi>
        </h3>
        <span id={`${label}-action`} className="flex items-center gap-1 text-sm text-muted-foreground wrap-anywhere">
          {m.subject_discussion()}
          <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 rtl:rotate-180" />
        </span>
        <ListRowControl className="empty:hidden">
          <CoverCredit cover={cover} locale={locale} />
        </ListRowControl>
      </div>
      <ListRowControl className="flex min-w-0 max-w-[42%] shrink-0">
        <a
          href={publicationHref(publication, realmId, back, locale)}
          aria-label={m.rwcentry_read({ title })}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'h-auto min-h-8 max-w-full scroll-my-28 px-2 py-1 text-center leading-snug whitespace-normal wrap-anywhere pointer-coarse:min-h-11',
          )}
        >
          {m.rwcentry_open()}
        </a>
      </ListRowControl>
    </ListRow>
  );
}
