import type { VideoOccurrence } from '@rezics/definitions/video';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { Ellipsis, ExternalLink } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { videoProperty } from './model';
import { galleryItemHref } from './return';

const action =
  'ui-control inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-destination underline-offset-4 hover:underline';

export function GalleryTools({ locale, children }: { locale: string; children: ReactNode }) {
  const label = m.report_more({}, { locale: locale as never });
  return (
    <Menu
      title={label}
      closeOnNavigation
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          className="ui-control rounded-full bg-muted"
          aria-label={label}
        >
          <Ellipsis aria-hidden />
        </Button>
      }
      content={
        <div className="ui-menu-list grid min-w-0 gap-0.5 p-1 text-sm [&>a]:rounded-md [&>a]:px-3 [&>a]:text-foreground [&>a:hover]:bg-muted">
          {children}
        </div>
      }
    />
  );
}

export function AddGalleryVideo({
  holder,
  locale,
  via,
}: {
  holder: { id: string; label: string };
  locale: string;
  via: string;
}) {
  const edit = subjectViewHref(
    holder,
    locale,
    'relation-edit',
    new URLSearchParams({ property: videoProperty }).toString(),
  );
  return (
    <a className={action} href={withSubjectVisitReturn(edit, via, locale)}>
      {m.video_player_add({}, { locale: locale as never })}
    </a>
  );
}

export function studioVideoHref(locale: string, subjectId?: string, occurrence?: VideoOccurrence) {
  const path = '/' + locale + '/studio/video';
  if (!subjectId) return path;
  return (
    path +
    '?' +
    new URLSearchParams({
      subjectId,
      ...(occurrence && { galleryId: occurrence.subjectId, statementId: occurrence.statementId }),
    })
  );
}

/** Keep the original selection. A public placement lets Studio check eligibility but never opts the uploader in. */
export function StudioVideoLink({
  subjectId,
  locale,
  statement,
  galleryId,
}: {
  subjectId?: string | undefined;
  locale: string;
  statement?: string | undefined;
  galleryId?: string | undefined;
}) {
  const options = { locale: locale as never };
  const href = studioVideoHref(
    locale,
    subjectId,
    galleryId && statement ? { subjectId: galleryId, statementId: statement } : undefined,
  );
  function retainSelection() {
    if (!statement) return;
    const address = galleryItemHref(window.location.href, statement);
    if (address !== window.location.href) window.history.replaceState(window.history.state, '', address);
  }
  return (
    <a
      href={href}
      className={action}
      rel="noopener noreferrer"
      target="_blank"
      onClick={retainSelection}
      onAuxClick={retainSelection}
    >
      {m.video_player_studio({}, options)}
      <span className="sr-only"> · {m.catalogue_context_new_tab({}, options)}</span>
      <ExternalLink aria-hidden className="size-4 shrink-0" />
    </a>
  );
}
