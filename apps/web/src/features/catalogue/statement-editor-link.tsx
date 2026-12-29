import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import { useSession } from '../../session/query';
import { subjectHref } from '../../subject/subject-href';
import { withSubjectVisitReturn } from '../pages/subject-visit-navigation';

/** Insert-only join from a current selected fact. Relation, document and term editors keep their owners. */
export function StatementCorrectionLink({
  id,
  title,
  statement,
  property,
  datatype,
  locale,
  gallery = false,
  placement,
}: {
  id: string;
  title: string;
  statement: string;
  property: string;
  datatype: string;
  locale: string;
  gallery?: boolean;
  placement?: { target: string; key?: string; via: string };
}) {
  const { state } = useSession();
  const video = gallery && property === 'rezics:galleryVideo' && datatype === 'wikibase-item' && placement;
  if (
    (state !== 'signed-in' && !(gallery && state === 'signed-out')) ||
    (!video &&
      !(['schema:image', 'rezics:galleryImage'].includes(property) && datatype === 'media') &&
      !['string', 'external-id', 'url', 'monolingualtext', 'time', 'quantity'].includes(datatype)) ||
    ['schema:name', 'schema:alternateName', 'schema:description'].includes(property)
  )
    return null;
  const href = subjectHref({ id, label: title }, locale).href;
  // Image properties compares every adopted frame before choosing the specific crop to edit.
  const edit = video
    ? withSubjectVisitReturn(
        href +
          '/relation-edit?' +
          new URLSearchParams({
            property,
            target: video.target,
            ...(video.key && { key: video.key }),
          }),
        video.via,
        locale,
      )
    : href + '/edit?' + new URLSearchParams(property === 'schema:image' ? { property } : { property, statement });
  return (
    <a
      className={
        gallery
          ? 'ui-control inline-flex items-center text-sm font-medium underline-offset-4 hover:underline'
          : 'ms-2 inline-flex items-center text-sm text-primary underline-offset-4 hover:underline'
      }
      href={state === 'signed-out' ? websiteSignInHref(edit) : edit}
    >
      {video
        ? m.video_player_placement({}, { locale: locale as never })
        : datatype === 'media' && !gallery
          ? m.editor_media_image_properties({}, { locale: locale as never })
          : m.correction_title({}, { locale: locale as never })}
    </a>
  );
}
