import { Cover, usableCoverVariants } from '@rezics/ui/cover';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { ArrowRight } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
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
  const { icon: Icon } = categoryPresentation[category];
  const href = publicationHref({ id: subject.id, label: title }, realmId, back, locale, 'discussion');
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
        href={href}
        aria-labelledby={label}
        aria-describedby={`${label}-action`}
      />
      {subject.cover && usableCoverVariants(subject.cover.variants).length ? (
        <Cover
          size="xs"
          className="pointer-events-none [&_button]:pointer-events-auto"
          ratio={category === 'works' ? '2:3' : '1:1'}
          decorative
          subject={{ id: subject.id, title, types: subject.types }}
          cover={subject.cover}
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
        <span id={`${label}-action`} className="sr-only">
          {m.subject_discussion()}
        </span>
      </div>
      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </ListRow>
  );
}
