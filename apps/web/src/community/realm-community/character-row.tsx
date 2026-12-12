import { Cover, usableCoverVariants } from '@rezics/ui/cover';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { ArrowRight, UserRound } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import type { CommunityVisitApplication } from '../contract/visit';
import type { PublishedSubject } from '../realm-page-model';

export function CharacterRow({
  application,
  subject,
  realmId,
  back,
  itemRef,
  current,
}: {
  application: Pick<CommunityVisitApplication, 'locale' | 'publicationHref' | 'coverSrc'>;
  subject: PublishedSubject;
  realmId: string;
  back: string;
  itemRef: ((node: HTMLElement | null) => void) | undefined;
  current: () => boolean;
}) {
  const label = useId();
  const { locale, publicationHref, coverSrc } = application;
  const title =
    subject.labels[locale] ||
    subject.label ||
    subject.labels.en ||
    Object.values(subject.labels)[0] ||
    m.library_subject_unavailable();
  const href = publicationHref({ id: subject.id, label: title }, realmId, back, locale, 'discussion');
  function guard(event: MouseEvent<HTMLElement>) {
    if (!current()) event.preventDefault();
  }

  return (
    <ListRow
      id={`realm-character-${subject.id}`}
      ref={itemRef}
      tabIndex={-1}
      className="flex min-w-0 scroll-my-24 items-center gap-3 rounded-lg px-2 py-3 focus-visible:outline-2 focus-visible:outline-ring"
      onClickCapture={guard}
      onAuxClickCapture={guard}
      onContextMenu={guard}
    >
      <ListRowLink href={href} aria-labelledby={label} aria-describedby={`${label}-action`} />
      {subject.cover && usableCoverVariants(subject.cover.variants).length ? (
        <Cover
          size="xs"
          className="pointer-events-none [&_button]:pointer-events-auto"
          ratio="1:1"
          decorative
          subject={{ id: subject.id, title, types: subject.types }}
          cover={subject.cover}
          src={coverSrc}
          labels={{ withheld: m.subject_cover_withheld(), reveal: m.subject_cover_reveal() }}
        />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
        >
          <UserRound className="size-6" strokeWidth={1.6} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h3 id={label} className="text-base leading-snug font-semibold wrap-anywhere">
          <bdi>{title}</bdi>
        </h3>
        <span id={`${label}-action`} className="text-sm text-muted-foreground">
          {m.subject_discussion()}
        </span>
      </div>
      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </ListRow>
  );
}
