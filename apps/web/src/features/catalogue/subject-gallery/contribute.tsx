import { ExternalLink } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { videoProperty } from './model';
import { galleryItemHref } from './return';

const action =
  'ui-control inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-destination underline-offset-4 hover:underline';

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

/** The original tab keeps the selected appearance. Only an admitted work ID goes to Studio. */
export function StudioVideoLink({
  subjectId,
  locale,
  statement,
}: {
  subjectId?: string | undefined;
  locale: string;
  statement?: string | undefined;
}) {
  const options = { locale: locale as never };
  const href = '/' + locale + '/studio/video' + (subjectId ? '?' + new URLSearchParams({ subjectId }) : '');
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
